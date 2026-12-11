import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { createClient } from "../../../../lib/supabase-servidor";
import { exigirAcessoFazendas } from "../../../../lib/api-auth";
import { buscarAbastecimentos } from "../../../../lib/estoque/abastecimentos-leitura";

export const dynamic = "force-dynamic";

// Lista de abastecimentos do mês. Lida pelo servidor (service_role) depois de conferir que o usuário tem acesso a
// todas as fazendas pedidas: pelo navegador, com a sessão vencida, a RLS devolvia lista vazia SEM erro — o lançamento
// gravava (rota abastecimento-acao, também no servidor) e a tela seguia em "0 registros".
export async function POST(request: NextRequest) {
  try {
    const { fazenda_ids, mes, bomba_id } = await request.json() as { fazenda_ids?: string[]; mes?: string; bomba_id?: string };
    const fazendas = Array.from(new Set((fazenda_ids ?? []).filter(Boolean)));
    if (!fazendas.length) return NextResponse.json({ ok: true, data: [] });
    const negado = await exigirAcessoFazendas(request, fazendas);
    if (negado) return negado;
    const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const data = await buscarAbastecimentos<Record<string, unknown>>(sb, fazendas, String(mes ?? ""), bomba_id || undefined);
    return NextResponse.json({ ok: true, data });
  } catch (e) {
    const msg = e instanceof Error ? e.message : (e as { message?: string })?.message ?? String(e);
    return NextResponse.json({ ok: false, error: msg }, { status: 400 });
  }
}
