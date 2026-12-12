// Exclusão de carga (romaneio de saída) e o título a receber que ela gerou (12/12/2026).
// Antes a carga era apagada e o título "Receita Grãos (ROM-…)" ficava no Contas a Receber sem carga (FK ON DELETE SET
// NULL) — Aula 35, título 64086. Agora o título intocado sai junto; título já recebido, em borderô ou conciliado trava
// a exclusão, para ninguém perder um recebimento real sem estornar antes.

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

export function planoExclusaoCarga(titulos: TituloDaCarga[], aplicacoesAdiantamento: number):
  { ok: true; apagar: string[]; valorApagado: number } | { ok: false; motivo: string } {
  if (aplicacoesAdiantamento > 0) {
    return { ok: false, motivo: "Esta carga abateu adiantamento do cliente. Excluir a carga não devolve o adiantamento: fale com o suporte para desfazer o abatimento antes." };
  }
  const nome = (t: TituloDaCarga) => (t.numero ? `nº ${t.numero}` : "da carga");
  for (const t of titulos) {
    if (t.status === "cancelado") continue;
    if (!ABERTOS.has(String(t.status ?? "")) || (t.valor_pago ?? 0) > 0) {
      return { ok: false, motivo: `O título a receber ${nome(t)} desta carga já tem recebimento. Estorne o recebimento no Contas a Receber antes de excluir a carga.` };
    }
    if (t.lote_id) return { ok: false, motivo: `O título a receber ${nome(t)} desta carga está em um borderô. Tire-o do borderô antes de excluir a carga.` };
    if (t.conciliado) return { ok: false, motivo: `O título a receber ${nome(t)} desta carga está conciliado com o extrato. Desfaça a conciliação antes de excluir a carga.` };
  }
  const apagar = titulos.filter(t => t.status !== "cancelado");
  return { ok: true, apagar: apagar.map(t => t.id), valorApagado: +apagar.reduce((s, t) => s + (t.valor ?? 0), 0).toFixed(2) };
}
