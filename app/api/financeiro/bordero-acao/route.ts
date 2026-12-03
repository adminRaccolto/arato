import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "../../../../lib/supabase-servidor";
import { exigirAcessoRegistro } from "../../../../lib/api-auth";
import { recalcularBorderoNaCotacao, type TituloBordero } from "../../../../lib/financeiro/bordero-cotacao";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { acao, lote_id, data_pagamento, conta_bancaria } = body;
    if (!lote_id || !["confirmar", "estornar", "cancelar"].includes(acao))
      return NextResponse.json({ ok: false, error: "Informe o borderô e uma ação válida." }, { status: 400 });
    const negado = await exigirAcessoRegistro(req, "pagamento_lotes", lote_id);
    if (negado) return negado;
    const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { autoRefreshToken: false, persistSession: false } });
    // Título em dólar: grava a cotação do pagamento e refaz o total do borderô antes da baixa (lib/financeiro/bordero-cotacao.ts).
    const cotacao = Number(body.titulo?.cotacao_usd);
    if (acao === "confirmar" && body.titulo?.cotacao_usd != null) {
      const erroCot = await aplicarCotacaoBordero(sb as unknown as SupabaseClient, lote_id, cotacao);
      if (erroCot) return NextResponse.json({ ok: false, error: erroCot }, { status: 409 });
    }
    // Pagamento, composição, estorno e extrato são gravados na mesma transação no banco.
    const { data, error } = await sb.rpc("bordero_acao_atomica", {
      p_lote: lote_id, p_acao: acao, p_data: data_pagamento || null, p_conta: conta_bancaria || null,
      p_titulo: body.titulo ?? {},
    });
    if (error) {
      const migracao = error.code === "PGRST202" || error.code === "42883";
      return NextResponse.json({ ok: false, error: migracao
        ? "Execute a Seção 428 das migrações para ativar a baixa segura de borderôs."
        : error.message }, { status: migracao ? 503 : 409 });
    }
    return NextResponse.json(data);
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

/** null = ok; senão a mensagem de erro. Só borderô ainda sem pagamento: depois da 1ª baixa o total fica fixo. */
async function aplicarCotacaoBordero(sb: SupabaseClient, lote_id: string, cotacao: number): Promise<string | null> {
  const { data: lote, error: le } = await sb.from("pagamento_lotes").select("id, status, valor_pago").eq("id", lote_id).maybeSingle();
  if (le || !lote) return le?.message ?? "Borderô não encontrado.";
  if (Number(lote.valor_pago ?? 0) > 0 || lote.status === "pago") return null;
  const { data: itens, error: ie } = await sb.from("pagamento_lote_itens").select("id, lancamento_id, origem_tabela").eq("lote_id", lote_id).order("id");
  if (ie) return ie.message;
  const titulos: TituloBordero[] = [];
  for (const tabela of ["lancamentos", "empresa_lancamentos"] as const) {
    const ids = (itens ?? []).filter(i => (i.origem_tabela ?? "lancamentos") === tabela).map(i => i.lancamento_id as string);
    if (!ids.length) continue;
    const { data, error } = await sb.from(tabela).select("id, moeda, valor, valor_pago, valor_juros, valor_multa, valor_desconto, cotacao_usd").in("id", ids).order("id");
    if (error) return error.message;
    for (const t of data ?? []) titulos.push({ ...(t as Omit<TituloBordero, "tabela">), tabela });
  }
  let calc;
  try { calc = recalcularBorderoNaCotacao(titulos, cotacao); } catch (e) { return e instanceof Error ? e.message : String(e); }
  if (!calc.temUSD) return null;
  for (const t of calc.gravarCotacao) {
    const { error } = await sb.from(t.tabela).update({ cotacao_usd: cotacao }).eq("id", t.id);
    if (error) return error.message;
  }
  // O peso de cada item (valor_pago do item) e o total seguem o saldo em reais na nova cotação.
  for (const [n, t] of titulos.entries()) {
    const item = (itens ?? []).find(i => i.lancamento_id === t.id && (i.origem_tabela ?? "lancamentos") === t.tabela);
    if (item) await sb.from("pagamento_lote_itens").update({ valor_pago: calc.saldos[n] }).eq("id", item.id);
  }
  const { error: ue } = await sb.from("pagamento_lotes").update({ valor_total: calc.total }).eq("id", lote_id);
  return ue?.message ?? null;
}
