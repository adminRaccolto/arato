// Expedição de Grãos — etapa de cada carga (romaneio de saída) e o próximo passo que a tela oferece.
// Decisão do dono (11/12/2026): a Expedição é a tela única da saída de grãos; o romaneio é o registro único do caminhão.
//
//   Carregada → NF emitida → Em trânsito (MDF-e) → Entregue (peso no destino) → Encerrada
//                                                                   ↳ Complementar (destino pesou mais que a NF aproximada)

export type RotaCarga = "direto_comprador" | "transbordo_com_remessa" | "transbordo_sem_nf";
export type EtapaCarga = "carregada" | "nf_emitida" | "em_transito" | "complementar" | "encerrada";
export type ProximoPasso = "emitir_nf" | "emitir_remessa" | "emitir_mdfe" | "peso_destino" | "emitir_complementar" | null;

export const ROTA_LABEL: Record<RotaCarga, string> = {
  direto_comprador: "Direto ao comprador (NF de venda)",
  transbordo_com_remessa: "Transbordo / armazém (NF de remessa)",
  transbordo_sem_nf: "Transbordo sem NF",
};

export const ETAPA_LABEL: Record<EtapaCarga, string> = {
  carregada: "Carregada",
  nf_emitida: "NF emitida",
  em_transito: "Em trânsito",
  complementar: "Falta complementar",
  encerrada: "Encerrada",
};

export const PASSO_LABEL: Record<Exclude<ProximoPasso, null>, string> = {
  emitir_nf: "Emitir NF-e",
  emitir_remessa: "Emitir NF de remessa",
  emitir_mdfe: "Emitir MDF-e",
  peso_destino: "Informar peso no destino",
  emitir_complementar: "Emitir complementar",
};

export type CargaParaEtapa = {
  rota?: RotaCarga | null;
  nfe_chave?: string | null;
  nfe_numero?: string | null;
  nfe_status?: string | null;
  peso_liquido_destino?: number | null;
};

export const cargaTemNota = (c: CargaParaEtapa) =>
  c.nfe_status === "autorizada" || !!(c.nfe_chave && c.nfe_chave.replace(/\D/g, "").length === 44);

/**
 * Etapa da carga e o próximo passo.
 * temMdfe: há MDF-e autorizado com a chave da NF desta carga.
 * aguardaComplemento: a NF aproximada desta carga foi conferida com o peso do destino, veio mais peso e a complementar
 * ainda não foi emitida.
 */
export function etapaDaCarga(c: CargaParaEtapa, temMdfe: boolean, aguardaComplemento: boolean): { etapa: EtapaCarga; proximo: ProximoPasso } {
  const rota: RotaCarga = c.rota ?? "direto_comprador";
  const temPesoDestino = Number(c.peso_liquido_destino) > 0;
  if (rota === "transbordo_sem_nf") {
    return temPesoDestino ? { etapa: "encerrada", proximo: null } : { etapa: "carregada", proximo: "peso_destino" };
  }
  if (!cargaTemNota(c)) return { etapa: "carregada", proximo: rota === "transbordo_com_remessa" ? "emitir_remessa" : "emitir_nf" };
  if (temPesoDestino) {
    return aguardaComplemento ? { etapa: "complementar", proximo: "emitir_complementar" } : { etapa: "encerrada", proximo: null };
  }
  if (!temMdfe) return { etapa: "nf_emitida", proximo: "emitir_mdfe" };
  return { etapa: "em_transito", proximo: "peso_destino" };
}

/** Nota aproximada já conferida com o romaneio do destino, que pesou mais, sem complementar emitida. */
export function notaAguardaComplemento(dados: unknown): boolean {
  const dj = (dados ?? {}) as { diferenca_kg?: number | string | null; complemento_numero?: string | null };
  return Number(dj.diferenca_kg) > 0 && !dj.complemento_numero;
}

/** Saldo do contrato na Expedição: contratado − entregue (o entregue já soma os romaneios; não somar de novo). */
export function saldoDoContrato(quantidadeSc?: number | null, entregueSc?: number | null): number {
  return Math.max(0, (Number(quantidadeSc) || 0) - (Number(entregueSc) || 0));
}
