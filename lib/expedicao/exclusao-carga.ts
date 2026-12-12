// Exclusão de carga (romaneio de saída) ou de contrato de grãos e os títulos que eles geraram (12/12/2026).
// Antes a carga/contrato era apagado e o título ("Receita Grãos (ROM-…)" ou "Pedido de Venda") ficava no Contas a Receber
// sem vínculo (FK ON DELETE SET NULL) — Aula 35 (título 64086) e o levantamento de 12/12 (Ogliari, Anderson: R$ 3,2 mi
// em títulos órfãos). Agora o título intocado sai junto; título já recebido, em borderô ou conciliado trava a exclusão,
// para ninguém perder um recebimento real sem estornar antes.

export type TituloDaCarga = {
  id: string;
  numero: number | null;
  status: string | null;
  valor: number | null;
  valor_pago: number | null;
  lote_id: string | null;
  conciliado: boolean | null;
};

const ABERTOS = new Set(["em_aberto", "vencido", "vencendo", "previsto"]);

export type PlanoExclusao = { ok: true; apagar: string[]; valorApagado: number } | { ok: false; motivo: string };

/** Títulos gerados por um registro que vai ser excluído ("desta carga", "deste contrato"). Cancelados ficam como histórico. */
export function planoExclusaoTitulos(titulos: TituloDaCarga[], deQuem: string, oQue: string): PlanoExclusao {
  const nome = (t: TituloDaCarga) => (t.numero ? `nº ${t.numero}` : "");
  for (const t of titulos) {
    if (t.status === "cancelado") continue;
    if (!ABERTOS.has(String(t.status ?? "")) || (t.valor_pago ?? 0) > 0) {
      return { ok: false, motivo: `O título a receber ${nome(t)} ${deQuem} já tem recebimento. Estorne o recebimento no Contas a Receber antes de excluir ${oQue}.` };
    }
    if (t.lote_id) return { ok: false, motivo: `O título a receber ${nome(t)} ${deQuem} está em um borderô. Tire-o do borderô antes de excluir ${oQue}.` };
    if (t.conciliado) return { ok: false, motivo: `O título a receber ${nome(t)} ${deQuem} está conciliado com o extrato. Desfaça a conciliação antes de excluir ${oQue}.` };
  }
  const apagar = titulos.filter(t => t.status !== "cancelado");
  return { ok: true, apagar: apagar.map(t => t.id), valorApagado: +apagar.reduce((s, t) => s + (t.valor ?? 0), 0).toFixed(2) };
}

export function planoExclusaoCarga(titulos: TituloDaCarga[], aplicacoesAdiantamento: number): PlanoExclusao {
  if (aplicacoesAdiantamento > 0) {
    return { ok: false, motivo: "Esta carga abateu adiantamento do cliente. Excluir a carga não devolve o adiantamento: fale com o suporte para desfazer o abatimento antes." };
  }
  return planoExclusaoTitulos(titulos, "desta carga", "a carga");
}

/** Contrato de grãos: com carga, adiantamento do cliente ou faturamento por carga, a exclusão é recusada (apagar o contrato
 *  levaria junto, por cascata, adiantamentos e faturamentos). Sem nada disso, os títulos intocados saem junto. */
export function planoExclusaoContrato(titulos: TituloDaCarga[], dependentes: { cargas: number; adiantamentos: number; faturamentos: number }): PlanoExclusao {
  if (dependentes.cargas > 0) return { ok: false, motivo: `Este contrato tem ${dependentes.cargas} carga(s). Exclua as cargas na Expedição de Grãos antes de excluir o contrato.` };
  if (dependentes.adiantamentos > 0) return { ok: false, motivo: "Este contrato tem adiantamento do cliente lançado. Excluir o contrato apagaria o adiantamento: fale com o suporte." };
  if (dependentes.faturamentos > 0) return { ok: false, motivo: "Este contrato já tem faturamento por carga (NF de venda). Cancele as notas antes de excluir o contrato." };
  return planoExclusaoTitulos(titulos, "deste contrato", "o contrato");
}
