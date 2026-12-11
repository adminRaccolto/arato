/**
 * POST /api/estoque/data-saldo-inicial  { insumo_id, data }
 * Data do saldo inicial informado no cadastro do item. O gatilho fn_insumos_saldo_inicial grava a entrada de
 * "estoque_inicial" com a data do dia; quando o usuário informa outra data (implantação com operações retroativas),
 * a tela chama esta rota logo depois de criar o item. Sem isso, o saldo inicial caía depois das saídas já lançadas e o
 * Kardex/estoque por data ficava errado (relatório de aula, 11/12/2026).
 * service_role + exigirAcessoRegistro: imune a JWT expirado e restrito às fazendas do usuário.
 */
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "../../../../lib/supabase-servidor";
import { exigirAcessoRegistro } from "../../../../lib/api-auth";

export async function POST(req: NextRequest) {
  let body: { insumo_id?: string; data?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: "Body inválido" }, { status: 400 }); }
  const { insumo_id, data } = body;
  if (!data || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return NextResponse.json({ ok: false, error: "Data inválida" }, { status: 400 });

  const negado = await exigirAcessoRegistro(req, "insumos", insumo_id);
  if (negado) return negado;

  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const { data: alteradas, error } = await sb.from("movimentacoes_estoque")
    .update({ data })
    .eq("insumo_id", insumo_id!)
    .eq("motivo", "estoque_inicial")
    .select("id");
  if (error) return NextResponse.json({ ok: false, error: `Erro ao gravar a data do saldo inicial: ${error.message}` }, { status: 500 });
  return NextResponse.json({ ok: true, alteradas: alteradas?.length ?? 0 });
}
