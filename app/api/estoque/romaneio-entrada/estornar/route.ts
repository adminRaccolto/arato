import { NextRequest, NextResponse } from "next/server";
import { exigirAcessoRegistro } from "../../../../../lib/api-auth";
import { createClient } from "../../../../../lib/supabase-servidor";
import { deltaDoEstorno, statusAposEstorno } from "../../../../../lib/estoque/estorno-romaneio";

// POST /api/estoque/romaneio-entrada/estornar  { id, aceitar_saldo_negativo? }
// Desfaz a entrada no estoque de um romaneio confirmado e devolve o romaneio para edição (rascunho, ou "Em Pesagem"
// quando é de colheita). Usa service_role — imune a JWT expirado e RLS. Pode ser repetido: sem movimentação, só
// acerta o status.
export async function POST(req: NextRequest) {
  try {
    const { id, aceitar_saldo_negativo } = (await req.json()) as { id: string; aceitar_saldo_negativo?: boolean };
    const negado = await exigirAcessoRegistro(req, "romaneios_entrada", id);
    if (negado) return negado;

    const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

    const { data: rom, error: errRom } = await sb.from("romaneios_entrada")
      .select("id, status, entrada_estoque, colheita_id, insumo_id, sacas, ticket_numero").eq("id", id).maybeSingle();
    if (errRom) throw errRom;
    if (!rom) return NextResponse.json({ error: "Romaneio não encontrado" }, { status: 404 });
    if (rom.status !== "confirmado" && !rom.entrada_estoque) {
      return NextResponse.json({ error: "Este romaneio não está confirmado: não há entrada no estoque para estornar." }, { status: 400 });
    }

    const { data: movs, error: errMov } = await sb.from("movimentacoes_estoque")
      .select("id, insumo_id, tipo, quantidade").eq("romaneio_entrada_id", id);
    if (errMov) throw errMov;
    const lista = (movs ?? []) as { id: string; insumo_id: string | null; tipo: string | null; quantidade: number | null }[];

    // Grão que já saiu (venda, expedição, transferência): o saldo ficaria negativo — pergunta antes
    const porInsumo = new Map<string, typeof lista>();
    for (const m of lista) if (m.insumo_id) porInsumo.set(m.insumo_id, [...(porInsumo.get(m.insumo_id) ?? []), m]);
    if (!aceitar_saldo_negativo) {
      for (const [insumoId, ms] of porInsumo) {
        const { data: ins } = await sb.from("insumos").select("nome, estoque, unidade").eq("id", insumoId).maybeSingle();
        const depois = Number(ins?.estoque ?? 0) + deltaDoEstorno(ms);
        if (ins && depois < -0.001) {
          const fmt = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
          return NextResponse.json({
            codigo: "SALDO_NEGATIVO",
            error: `O saldo de ${ins.nome} é ${fmt(Number(ins.estoque ?? 0))} ${ins.unidade ?? "sc"} e ficará em ${fmt(depois)} com o estorno — parte desses grãos já saiu do estoque (venda, expedição ou transferência). Estornar mesmo assim?`,
          }, { status: 409 });
        }
      }
    }

    // 1. Apaga as movimentações do romaneio. O saldo do item é recalculado pelo gatilho do banco (Seção 365); a
    //    gravação direta abaixo vale para banco sem esse gatilho (com ele, é ignorada) — mesmo padrão do estorno de NF.
    if (lista.length) {
      const { error } = await sb.from("movimentacoes_estoque").delete().eq("romaneio_entrada_id", id);
      if (error) throw error;
      for (const [insumoId, ms] of porInsumo) {
        const { data: ins } = await sb.from("insumos").select("estoque").eq("id", insumoId).maybeSingle();
        if (ins) await sb.from("insumos").update({ estoque: Number(ins.estoque ?? 0) + deltaDoEstorno(ms) }).eq("id", insumoId);
      }
    }

    // 2. Romaneio volta a ser editável. Se falhar aqui, repetir o estorno só acerta o status (não há mais movimentação).
    const status = statusAposEstorno(rom);
    const { error: errUpd } = await sb.from("romaneios_entrada").update({ status, entrada_estoque: false }).eq("id", id);
    if (errUpd) throw new Error(`A entrada no estoque foi desfeita, mas o romaneio não voltou para edição: ${errUpd.message}. Clique em estornar de novo.`);

    const sacas = lista.filter(m => m.tipo !== "saida").reduce((s, m) => s + Number(m.quantidade ?? 0), 0);
    return NextResponse.json({ ok: true, status, sacas });
  } catch (e) {
    const msg = (e as { message?: string })?.message ?? String(e);
    console.error("[estornar romaneio de entrada]", msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
