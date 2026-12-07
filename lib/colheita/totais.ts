// Totais da colheita a partir dos romaneios de entrada confirmados (romaneios_entrada.colheita_id).
// Mesma regra do gatilho do banco (Seção 474, fn_colheita_recalcular_totais): a tela usa esta função para mostrar os
// totais certos mesmo antes de a migration rodar, e o banco grava os mesmos números para o DRE.
// Achado 06/12/2026: os totais eram recalculados só pela tabela antiga colheita_romaneios — com 49 romaneios
// confirmados, o card dizia "Aguardando pesagem", Finalizar mostrava 0 sc e o DRE, produção 0.

export type RomaneioParaTotal = {
  status?: string | null;
  status_campo?: string | null;
  sacas?: number | null;
  peso_bruto_kg?: number | null;
  tara_kg?: number | null;
  peso_liquido_kg?: number | null;
  peso_classificado_kg?: number | null;
  umidade_pct?: number | null;
  impureza_pct?: number | null;
  avariados_pct?: number | null;
};

export type TotaisColheita = {
  total_kg_bruto: number;
  total_kg_classificado: number;
  total_sacas: number;
  umidade_media: number | null;
  impureza_media: number | null;
  avariados_media: number | null;
  produtividade_sc_ha: number | null;
  romaneios_confirmados: number;
};

/** Conta só romaneio confirmado e aprovado (o do App Campo pendente de aprovação fica fora). */
export function romaneioContaNaColheita(r: RomaneioParaTotal): boolean {
  return r.status === "confirmado" && (r.status_campo ?? "aprovado") === "aprovado";
}

const media = (vs: (number | null | undefined)[]): number | null => {
  const ok = vs.map(v => Number(v ?? 0)).filter(v => v !== 0);
  return ok.length ? ok.reduce((s, v) => s + v, 0) / ok.length : null;
};

export function totaisDaColheita(area_ha: number | null | undefined, romaneios: RomaneioParaTotal[]): TotaisColheita {
  const rs = romaneios.filter(romaneioContaNaColheita);
  const n = (v: number | null | undefined) => Number(v ?? 0);
  const total_sacas = rs.reduce((s, r) => s + n(r.sacas), 0);
  const area = n(area_ha);
  return {
    total_kg_bruto: rs.reduce((s, r) => s + (r.peso_liquido_kg != null ? n(r.peso_liquido_kg) : n(r.peso_bruto_kg) - n(r.tara_kg)), 0),
    total_kg_classificado: rs.reduce((s, r) => s + n(r.peso_classificado_kg), 0),
    total_sacas,
    umidade_media: media(rs.map(r => r.umidade_pct)),
    impureza_media: media(rs.map(r => r.impureza_pct)),
    avariados_media: media(rs.map(r => r.avariados_pct)),
    produtividade_sc_ha: area > 0 ? total_sacas / area : null,
    romaneios_confirmados: rs.length,
  };
}
