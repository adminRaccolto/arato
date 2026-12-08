// /api/admin/ibs-cbs — Gestão Arato → Alíquotas IBS/CBS. Só equipe Raccolto (role raccotlo/raccotlo_gestor).
//   GET                                   → linhas da tabela nacional (por início de vigência)
//   POST { operacao: "salvar", linha }    → cria ou altera (valida faixa, vigência e sobreposição)
//   POST { operacao: "excluir", id }      → apaga a linha
// Tabela ibs_cbs_aliquotas (Seção 476): leitura liberada a usuário logado; gravação só aqui, pelo service role.
import { NextResponse } from "next/server";
import { createClient } from "../../../../lib/supabase-servidor";
import { exigirRaccoltoAdmin, getRequestUser } from "../../../../lib/api-auth";
import { errosAliquota, normalizarAliquota, sobreposicao, dataBR, type AliquotaIbsCbs } from "../../../../lib/fiscal/ibs-cbs-aliquotas";

export const runtime = "nodejs";

function db() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } });
}

const TABELA_FALTANDO = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42P01" || e.code === "PGRST205" || /ibs_cbs_aliquotas/.test(e.message ?? ""));
const erroTabela = () => NextResponse.json({ ok: false, error: "A tabela de alíquotas ainda não existe: rode a Seção 476 do supabase_migrations.sql no Supabase." }, { status: 500 });

async function listar(sb: ReturnType<typeof db>) {
  const { data, error } = await sb.from("ibs_cbs_aliquotas").select("*").order("vigencia_inicio");
  return { data: (data ?? []).map(r => ({ ...normalizarAliquota(r as Record<string, unknown>), atualizado_por: (r as { atualizado_por?: string }).atualizado_por ?? null, updated_at: (r as { updated_at?: string }).updated_at ?? null })), error };
}

export async function GET(req: Request) {
  const neg = await exigirRaccoltoAdmin(req);
  if (neg) return neg;
  const { data, error } = await listar(db());
  if (error) return TABELA_FALTANDO(error) ? erroTabela() : NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, linhas: data });
}

export async function POST(req: Request) {
  const neg = await exigirRaccoltoAdmin(req);
  if (neg) return neg;
  const corpo = await req.json().catch(() => ({})) as { operacao?: string; linha?: Record<string, unknown>; id?: string };
  const sb = db();

  if (corpo.operacao === "excluir") {
    if (!corpo.id) return NextResponse.json({ ok: false, error: "id obrigatório" }, { status: 400 });
    const { error } = await sb.from("ibs_cbs_aliquotas").delete().eq("id", corpo.id);
    if (error) return TABELA_FALTANDO(error) ? erroTabela() : NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (corpo.operacao === "salvar" && corpo.linha) {
    const linha: AliquotaIbsCbs = normalizarAliquota(corpo.linha);
    if (corpo.linha.vigencia_fim === "" ) linha.vigencia_fim = null;
    const erros = errosAliquota(linha);
    if (erros.length) return NextResponse.json({ ok: false, error: erros.join(" ") }, { status: 400 });
    const { data: existentes, error: eL } = await listar(sb);
    if (eL) return TABELA_FALTANDO(eL) ? erroTabela() : NextResponse.json({ ok: false, error: eL.message }, { status: 500 });
    const cruza = sobreposicao(existentes, linha);
    if (cruza) return NextResponse.json({ ok: false, error: `O período cruza com a vigência de ${dataBR(cruza.vigencia_inicio)} a ${cruza.vigencia_fim ? dataBR(cruza.vigencia_fim) : "sem fim"}. Encerre a outra antes (ajuste o fim dela).` }, { status: 400 });
    const u = await getRequestUser(req.headers.get("authorization"));
    const registro = {
      vigencia_inicio: linha.vigencia_inicio, vigencia_fim: linha.vigencia_fim,
      ibs_uf_aliq: linha.ibs_uf_aliq, ibs_mun_aliq: linha.ibs_mun_aliq, cbs_aliq: linha.cbs_aliq,
      cbs_referencia: linha.cbs_referencia ?? null, fonte: linha.fonte.trim(), observacao: linha.observacao?.trim() || null,
      atualizado_por: u?.email ?? null, updated_at: new Date().toISOString(),
    };
    const { error } = linha.id
      ? await sb.from("ibs_cbs_aliquotas").update(registro).eq("id", linha.id)
      : await sb.from("ibs_cbs_aliquotas").insert(registro);
    if (error) return TABELA_FALTANDO(error) ? erroTabela() : NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ ok: false, error: "Operação inválida" }, { status: 400 });
}
