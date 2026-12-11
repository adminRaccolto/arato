import { exigirAcessoRegistro } from "../../../../lib/api-auth";
import { titulosBloqueiamEstorno, excluirTitulosDaNf } from "../../../../lib/financeiro/titulos-nf";
import { bloqueioVefComRemessas, desfazerVinculosDaNf } from "../../../../lib/fiscal/estorno-vinculos";
import { ajustarSaldoPedidoNoFC } from "../../../../lib/financeiro/saldo-pedido";
import { ptaxDoDia } from "../../../../lib/financeiro/ptax";
import { falharSeErro } from "../../../../lib/db-util";
import { NextRequest, NextResponse } from "next/server";
import { recalcularEntregaPedido } from "../../../../lib/compras/recalcular-entrega-pedido";
import { createClient } from "../../../../lib/supabase-servidor";


// POST /api/compras/excluir-nf
// Exclusão total e segura de uma NF de entrada + todos os registros dependentes.
// Usa service_role_key — imune a JWT expirado e RLS.
export async function POST(req: NextRequest) {
  try {
    // fazenda_id do corpo não é usado: a NF é apagada pelo id, e o acesso é conferido pela fazenda da própria NF
    // (exigirAcessoRegistro). Antes o DELETE final filtrava pela fazenda enviada — a ficha mandava a fazenda do
    // contexto, a NF era de outra fazenda do cliente, nada era apagado e a rota respondia ok (Aula 24, 11/12/2026);
    // com NF processada, estoque e títulos já tinham sido desfeitos e a NF ficava "processada" sem nada.
    const { nf_id } = (await req.json()) as { nf_id: string; fazenda_id?: string };

    const negado = await exigirAcessoRegistro(req, "nf_entradas", nf_id);
    if (negado) return negado;
    if (!nf_id) {
      return NextResponse.json({ error: "nf_id obrigatório" }, { status: 400 });
    }

    const sb = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
    );

    // 0. Título pago/conciliado/em borderô (produtor ou Empresa) impede a exclusão — checado ANTES de reverter qualquer coisa
    const bloqueioExcl = await titulosBloqueiamEstorno(sb, nf_id);
    if (bloqueioExcl) return NextResponse.json({ error: bloqueioExcl }, { status: 409 });
    // Vínculos fora do estoque/CP (retorno na remessa de armazém, saldo de entrega futura) — mesmo do estorno
    const bloqVefExcl = await bloqueioVefComRemessas(sb, nf_id);
    if (bloqVefExcl) return NextResponse.json({ error: bloqVefExcl }, { status: 409 });
    const { data: nfVincE } = await sb.from("nf_entradas").select("id, numero, chave_acesso, fazenda_id, status").eq("id", nf_id).maybeSingle();
    // Só NF processada mexeu em remessa/saldo — cópia pendente (duplicada do SIEG, mesma chave) não desfaz nada
    if (nfVincE && nfVincE.status === "processada") await desfazerVinculosDaNf(sb, nfVincE as { id: string; numero: string | null; chave_acesso: string | null; fazenda_id: string });

    // 1. Buscar itens da NF
    const { data: itens } = await sb
      .from("nf_entrada_itens")
      .select("id, insumo_id, quantidade")
      .eq("nf_entrada_id", nf_id);

    const itemIds = (itens ?? []).map(i => i.id as string);

    // 2. Reverter movimentações de estoque de insumos
    if (itemIds.length > 0) {
      const { data: movs } = await sb
        .from("movimentacoes_estoque")
        .select("insumo_id, quantidade")
        .in("nf_entrada_item_id", itemIds)
        .eq("tipo", "entrada");

      for (const mov of movs ?? []) {
        const { data: ins } = await sb
          .from("insumos")
          .select("estoque")
          .eq("id", mov.insumo_id)
          .single();
        if (ins) {
          await sb
            .from("insumos")
            .update({ estoque: Math.max(0, (ins.estoque as number) - (mov.quantidade as number)) })
            .eq("id", mov.insumo_id);
        }
      }
      await falharSeErro(sb.from("movimentacoes_estoque").delete().in("nf_entrada_item_id", itemIds), "excluir movimentacoes_estoque");
      await falharSeErro(sb.from("historico_manutencao").delete().in("nf_entrada_item_id", itemIds), "excluir historico_manutencao");
    }

    // 3. Reverter movimentações PA (Princípios Ativos)
    const { data: movsPA } = await sb
      .from("movimentacoes_pa")
      .select("*")
      .eq("nf_entrada_id", nf_id)
      .eq("tipo", "entrada");

    if (movsPA?.length) {
      for (const m of movsPA) {
        const { data: s } = await sb
          .from("pa_saldos")
          .select("saldo_atual")
          .eq("fazenda_id", m.fazenda_id)
          .eq("principio_ativo_id", m.principio_ativo_id)
          .maybeSingle();
        await sb.from("pa_saldos").upsert(
          {
            fazenda_id: m.fazenda_id,
            principio_ativo_id: m.principio_ativo_id,
            saldo_atual: Math.max(0, Number(s?.saldo_atual ?? 0) - Number(m.quantidade)),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "fazenda_id,principio_ativo_id" },
        );
      }
      await falharSeErro(sb.from("movimentacoes_pa").delete().eq("nf_entrada_id", nf_id), "excluir movimentacoes_pa");
    }

    // 4. Estoque de terceiros
    await falharSeErro(sb.from("estoque_terceiros").delete().eq("nf_entrada_id", nf_id), "excluir estoque_terceiros");
    // 5. Lançamento financeiro (CP)
    const { data: nfRow } = await sb
      .from("nf_entradas")
      .select("lancamento_id, pedido_compra_id")
      .eq("id", nf_id)
      .single();

    // Todos os títulos da NF (parcelas e Empresa), não só o primeiro — a checagem de bloqueio já foi feita no início
    await excluirTitulosDaNf(sb, nf_id);

    // 6. Pendências fiscais (criadas pelo fluxo WhatsApp)
    // Só quando a NF tinha título: .eq("lancamento_id", "") quebrava (uuid inválido) e a exclusão parava no meio,
    // depois de já ter apagado estoque e títulos — a NF ficava "processada" sem nada.
    if (nfRow?.lancamento_id) await falharSeErro(sb.from("pendencias_fiscais").delete().eq("lancamento_id", nfRow.lancamento_id), "excluir pendencias_fiscais");
    // pendencias_fiscais não tem nf_entrada_id (só lancamento_id/movimentacao_id/abastecimento_id): o filtro antigo por
    // nf_entrada_id era engolido até 14/10; com falharSeErro passou a derrubar toda exclusão com HTTP 500 (Aula 24, 11/12/2026).
    // 7. Itens da NF
    await falharSeErro(sb.from("nf_entrada_itens").delete().eq("nf_entrada_id", nf_id), "excluir nf_entrada_itens");
    // 8. Registro da NF
    const { data: apagadas, error: errDel } = await sb
      .from("nf_entradas")
      .delete()
      .eq("id", nf_id)
      .select("id");

    if (errDel) throw new Error(`Erro ao excluir NF: ${errDel.message}`);
    if (!apagadas?.length) throw new Error("A NF não foi excluída (não encontrada). Atualize a lista e tente de novo.");

    // NF excluída pode ter sido a única entrega de um pedido fiscal —
    // recalcula pra não ficar "entregue" fantasma.
    // perdeuNf: a NF acabou de sair do pedido; se era a única, o pedido volta para Aprovado (ou para as entregas manuais).
    if (nfRow?.pedido_compra_id) await recalcularEntregaPedido(sb, nfRow.pedido_compra_id, { perdeuNf: true }).catch(e => console.error("[entrega-pedido]", e));
    if (nfRow?.pedido_compra_id) await ajustarSaldoPedidoNoFC(sb, nfRow.pedido_compra_id, ptaxDoDia).catch(() => {});

    return NextResponse.json({ ok: true });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Erro desconhecido";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
