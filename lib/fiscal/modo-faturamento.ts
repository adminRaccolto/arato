// Tela de venda da produção (/comercial/faturamento) aberta pelo menu Documentos Fiscais → Saídas:
// "Venda por Contrato" (?modo=contrato), "Venda Avulsa" (?modo=avulsa) ou, a partir da tela Remessas, a remessa de
// grãos e o retorno de armazém geral (?modo=remessa). Cada modo mostra só as suas notas e já abre a emissão certa.

export type ModoFaturamento = "contrato" | "avulsa" | "remessa" | "devolucao";

export const MODOS_FATURAMENTO: Record<ModoFaturamento, { titulo: string; subtitulo: string; botao: string }> = {
  contrato: { titulo: "Venda de Produção — Por Contrato", subtitulo: "Notas de venda de grãos ligadas a contrato. A emissão começa na Expedição de Grãos: carga → NF-e → MDF-e → peso no destino.", botao: "+ Nova venda (na Expedição)" },
  avulsa:   { titulo: "Venda de Produção — Avulsa", subtitulo: "NF-e de venda de produção agrícola sem contrato", botao: "+ Nova NF-e Avulsa" },
  remessa:  { titulo: "Remessa de Grãos e Retorno de Armazém", subtitulo: "Depósito em armazém geral, entrega futura, venda à ordem e retorno de armazém geral", botao: "+ Nova Remessa / Retorno" },
  devolucao: { titulo: "Devoluções", subtitulo: "Retorno de bem de terceiro: comodato (5.909/6.909), bem recebido para uso (5.555/6.555), demonstração (5.913) ou conserto (5.916), referenciando a NF de remessa recebida", botao: "+ Nova Devolução" },
};

export function lerModoFaturamento(v: string | null | undefined): ModoFaturamento | null {
  return v === "contrato" || v === "avulsa" || v === "remessa" || v === "devolucao" ? v : null;
}

const so = (cfop: string | null | undefined) => String(cfop ?? "").replace(/\D/g, "").slice(0, 4);
// Remessa/retorno: toda 59xx/69xx (armazém, simbólica, outras saídas) + faturamento antecipado e venda à ordem
const REMESSA_EXTRA = new Set(["5117", "6117", "5119", "6119"]);
// Devolução emitida pela fazenda: de compra (52xx, 5410-5412, 5553, 5556) e de bem de terceiro recebido para uso (5555)
// Retorno de bem de terceiro recebido em comodato, demonstração ou conserto: fica com as devoluções
const RETORNO_BEM = new Set(["5909", "6909", "5913", "6913", "5916", "6916"]);
const DEVOLUCAO = /^[56](2\d\d|41[0-3]|55[356])$/;

/** Em qual modo da tela uma NF de saída aparece. */
export function modoDaNota(n: { cfop?: string | null; natureza?: string | null; dados_nf_json?: unknown }): ModoFaturamento | null {
  // Remessa registrada de outro sistema sem CFOP gravado (ex.: Cleber, 28/10/2026): o CFOP vem do início da natureza
  // ("5934 - REMESSA…") ou, sem número, a palavra remessa basta — antes elas caíam em Notas de Venda e no faturamento.
  const nat = String(n.natureza ?? "");
  const c = so(n.cfop) || (/^\s*([1-7])\.?(\d{3})\b/.exec(nat)?.slice(1).join("") ?? "");
  if (!c) return /remessa/i.test(nat) ? "remessa" : null;
  if (DEVOLUCAO.test(c) || RETORNO_BEM.has(c)) return "devolucao";
  if (c[1] === "9" || REMESSA_EXTRA.has(c)) return "remessa";
  const dj = (n.dados_nf_json ?? {}) as { contrato_id?: string | null };
  return dj.contrato_id ? "contrato" : "avulsa";
}
