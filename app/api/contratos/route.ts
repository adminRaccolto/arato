import { NextRequest, NextResponse } from "next/server";
import { createClient } from "../../../lib/supabase-servidor";
import { exigirAcessoRegistro } from "../../../lib/api-auth";
import { planoExclusaoContrato, type TituloDaCarga } from "../../../lib/expedicao/exclusao-carga";

// DELETE /api/contratos?id=<contrato_id> — exclui o contrato de grãos e os títulos intocados que ele gerou (Pedido de
// Venda, Receita Grãos). Antes a tela apagava só itens + contrato e o título ficava órfão no Contas a Receber
// (levantamento de 12/12/2026: R$ 3,2 mi em títulos assim na Ogliari e no Anderson Matte).
export async function DELETE(req: NextRequest) {
  const admin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id obrigatório" }, { status: 400 });
  const negado = await exigirAcessoRegistro(req, "contratos", id);
  if (negado) return negado;

  const conta = (tabela: string) => admin.from(tabela).select("id", { count: "exact", head: true }).eq("contrato_id", id);
  const [tit, rom, legado, adi, fat] = await Promise.all([
    admin.from("lancamentos").select("id, numero, status, valor, valor_pago, lote_id, conciliado").eq("contrato_id", id),
    conta("romaneios"), conta("cargas_expedicao"), conta("adiantamentos_cliente"), conta("contrato_faturamentos"),
  ]);
  for (const r of [tit, rom, adi]) if (r.error) return NextResponse.json({ error: r.error.message }, { status: 500 });
  const plano = planoExclusaoContrato((tit.data ?? []) as TituloDaCarga[], {
    cargas: (rom.count ?? 0) + (legado.error ? 0 : legado.count ?? 0),
    adiantamentos: adi.count ?? 0,
    faturamentos: fat.error ? 0 : fat.count ?? 0,   // tabela da Seção de recebimento por carga pode faltar em banco antigo
  });
  if (!plano.ok) return NextResponse.json({ error: plano.motivo }, { status: 409 });

  const { error: eItens } = await admin.from("contrato_itens").delete().eq("contrato_id", id);
  if (eItens) return NextResponse.json({ error: `Itens do contrato não foram excluídos: ${eItens.message}` }, { status: 500 });
  const { error: eCtr } = await admin.from("contratos").delete().eq("id", id);
  if (eCtr) return NextResponse.json({ error: eCtr.message }, { status: 500 });
  if (plano.apagar.length) {
    const { error: eLanc } = await admin.from("lancamentos").delete().in("id", plano.apagar);
    if (eLanc) return NextResponse.json({ error: `Contrato excluído, mas o título a receber dele não: ${eLanc.message}. Exclua o título no Contas a Receber.` }, { status: 500 });
  }
  return NextResponse.json({ ok: true, titulos_excluidos: plano.apagar.length });
}
