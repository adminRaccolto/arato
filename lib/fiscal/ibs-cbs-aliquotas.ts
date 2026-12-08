// Alíquotas nacionais de IBS/CBS por vigência (Seção 476, tabela ibs_cbs_aliquotas). Decisão do dono em 08/12/2026:
// as alíquotas são da lei, iguais para todos os clientes, e ficam numa tabela única editada pela equipe Raccolto
// (Gestão Arato → Alíquotas IBS/CBS). NF-e, CT-e e o simulador leem daqui; NCM e operação fiscal definem só CST,
// cClassTrib e redução. Antes cada NCM guardava os números de 2026 e a NF-e de 2027 sairia com CBS 0,9%.
import type { SupabaseClient } from "@supabase/supabase-js";

export type AliquotaIbsCbs = {
  id?: string;
  vigencia_inicio: string;          // AAAA-MM-DD
  vigencia_fim: string | null;      // null = sem fim
  ibs_uf_aliq: number;
  ibs_mun_aliq: number;
  cbs_aliq: number;
  cbs_referencia?: number | null;   // alíquota de referência (CBS cobrada em 2027/2028 = referência − 0,1 ponto)
  fonte: string;
  observacao?: string | null;
};

/** Ano de teste fixado na própria lei: vale mesmo antes de a Seção 476 rodar, para a emissão de 2026 não parar. */
export const ALIQUOTAS_2026_LEI: AliquotaIbsCbs = {
  vigencia_inicio: "2026-01-01", vigencia_fim: "2026-12-31",
  ibs_uf_aliq: 0.1, ibs_mun_aliq: 0, cbs_aliq: 0.9, cbs_referencia: null,
  fonte: "LC 214/2025, art. 343 — ano de teste",
};

const n = (v: unknown) => Number(v ?? 0);

export function normalizarAliquota(r: Record<string, unknown>): AliquotaIbsCbs {
  return {
    id: r.id as string | undefined,
    vigencia_inicio: String(r.vigencia_inicio ?? "").slice(0, 10),
    vigencia_fim: r.vigencia_fim ? String(r.vigencia_fim).slice(0, 10) : null,
    ibs_uf_aliq: n(r.ibs_uf_aliq), ibs_mun_aliq: n(r.ibs_mun_aliq), cbs_aliq: n(r.cbs_aliq),
    cbs_referencia: r.cbs_referencia == null ? null : n(r.cbs_referencia),
    fonte: String(r.fonte ?? ""), observacao: (r.observacao as string | null) ?? null,
  };
}

/** Linha vigente na data (AAAA-MM-DD). Mais de uma vigente é erro de cadastro: nunca escolhe uma às cegas. */
export function aliquotaNaData(linhas: AliquotaIbsCbs[], data: string): AliquotaIbsCbs | null {
  const d = data.slice(0, 10);
  const vig = linhas.filter(l => l.vigencia_inicio <= d && (!l.vigencia_fim || l.vigencia_fim >= d));
  if (vig.length > 1) throw new Error(`Há ${vig.length} alíquotas de IBS/CBS vigentes em ${dataBR(d)}. Corrija a tabela em Gestão Arato → Alíquotas IBS/CBS.`);
  return vig[0] ?? null;
}

export const dataBR = (d: string) => d.slice(0, 10).split("-").reverse().join("/");

/** Erros de uma linha antes de gravar (vigência, faixa das alíquotas, fonte). */
export function errosAliquota(l: AliquotaIbsCbs): string[] {
  const erros: string[] = [];
  const dataOk = (s: string | null) => !s || /^\d{4}-\d{2}-\d{2}$/.test(s);
  if (!l.vigencia_inicio || !dataOk(l.vigencia_inicio)) erros.push("Informe o início da vigência.");
  if (!dataOk(l.vigencia_fim)) erros.push("Fim da vigência inválido.");
  if (l.vigencia_fim && l.vigencia_inicio && l.vigencia_fim < l.vigencia_inicio) erros.push("O fim da vigência é anterior ao início.");
  for (const [rot, v] of [["IBS estadual", l.ibs_uf_aliq], ["IBS municipal", l.ibs_mun_aliq], ["CBS", l.cbs_aliq]] as const)
    if (!Number.isFinite(v) || v < 0 || v > 100) erros.push(`Alíquota de ${rot} fora de 0 a 100%.`);
  if (l.cbs_referencia != null && (!Number.isFinite(l.cbs_referencia) || l.cbs_referencia < 0 || l.cbs_referencia > 100)) erros.push("Referência da CBS fora de 0 a 100%.");
  if (!l.fonte.trim()) erros.push("Informe a fonte (lei, resolução, acórdão).");
  return erros;
}

/** Outra linha cujo período cruza com o desta (ignora a própria, pelo id). */
export function sobreposicao(linhas: AliquotaIbsCbs[], l: AliquotaIbsCbs): AliquotaIbsCbs | null {
  const fim = (x: AliquotaIbsCbs) => x.vigencia_fim ?? "9999-12-31";
  return linhas.find(o => o.id !== l.id && o.vigencia_inicio <= fim(l) && l.vigencia_inicio <= fim(o)) ?? null;
}

const TABELA_FALTANDO = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || /ibs_cbs_aliquotas/.test(e.message ?? ""));

/** Lê a tabela nacional. Sem a Seção 476: só o ano de teste da lei (2026). Erro de leitura nunca vira alíquota zero. */
export async function lerAliquotasIbsCbs(db: SupabaseClient): Promise<{ linhas: AliquotaIbsCbs[]; tabelaExiste: boolean }> {
  const { data, error } = await db.from("ibs_cbs_aliquotas").select("*").order("vigencia_inicio");
  if (error) {
    if (TABELA_FALTANDO(error)) return { linhas: [ALIQUOTAS_2026_LEI], tabelaExiste: false };
    throw new Error(`Não foi possível ler as alíquotas de IBS/CBS: ${error.message}`);
  }
  return { linhas: (data ?? []).map(r => normalizarAliquota(r as Record<string, unknown>)), tabelaExiste: true };
}

/** Alíquota da data da nota, ou erro claro (nunca emite com alíquota inventada). */
export function exigirAliquotaNaData(base: { linhas: AliquotaIbsCbs[]; tabelaExiste: boolean }, data: string): AliquotaIbsCbs {
  const a = aliquotaNaData(base.linhas, data);
  if (a) return a;
  // 2026 é fixado na própria lei: sem linha cadastrada para a data, vale o ano de teste (a emissão não para)
  const d = data.slice(0, 10);
  if (d >= ALIQUOTAS_2026_LEI.vigencia_inicio && d <= ALIQUOTAS_2026_LEI.vigencia_fim!) return ALIQUOTAS_2026_LEI;
  if (!base.tabelaExiste) throw new Error(`Falta a tabela nacional de alíquotas de IBS/CBS para notas de ${dataBR(data)}: rode a Seção 476 do supabase_migrations.sql no Supabase.`);
  throw new Error(`Não há alíquota de IBS/CBS cadastrada para ${dataBR(data)}. A equipe Raccolto cadastra em Gestão Arato → Alíquotas IBS/CBS.`);
}
