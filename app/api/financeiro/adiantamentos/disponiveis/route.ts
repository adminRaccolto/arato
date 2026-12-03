import { NextRequest, NextResponse } from "next/server";
import { exigirAcessoRegistro } from "../../../../../lib/api-auth";
import { createClient } from "../../../../../lib/supabase-servidor";

// Adiantamentos do fornecedor com crédito pago, oferecidos na baixa de um título do CP (Seção 421).
// Roda no servidor: consultado direto do navegador, a função do banco devolvia lista vazia, sem erro,
// para quem estava com a sessão vencida, e o usuário não via o adiantamento para usar.
export async function POST(req: NextRequest) {
  try {
    const p = await req.json() as { lancamento_id?: string };
    if (!p.lancamento_id) return NextResponse.json({ ok: false, error: "Informe o título do CP." }, { status: 400 });
    const negado = await exigirAcessoRegistro(req, "lancamentos", p.lancamento_id);
    if (negado) return negado;
    const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
    const { data, error } = await sb.rpc("adiantamentos_disponiveis_cp", { p_cp: p.lancamento_id });
    if (error) return NextResponse.json({ ok: false, error: error.code === "PGRST202" ? "Execute a Seção 421 do supabase_migrations.sql para consultar os créditos pagos." : error.message }, { status: 400 });
    return NextResponse.json({ ok: true, adiantamentos: data ?? [] });
  } catch (e: unknown) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "Erro ao consultar adiantamentos." }, { status: 500 });
  }
}
