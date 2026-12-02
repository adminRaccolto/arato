// Transferência entre contas do próprio cliente no Fluxo de Caixa e no DFC (02/12/2026).
// A Tesouraria e a Conciliação gravam cada transferência como dois títulos baixados: saída na conta de origem e entrada
// na de destino. Somados no fluxo, os dois inflam Entradas e Saídas pelo valor da transferência, e o fluxo filtrado
// por conta mostra dinheiro que só mudou de conta como se fosse recebimento ou pagamento. Este arquivo decide quais
// pernas ficam no relatório. O extrato da conta (Posição por Conta) continua mostrando as duas.
import { movimentoEntreContas } from "./visibilidade-cp.ts";

export type PernaTransferencia = {
  id: string;
  origem_lancamento?: string | null;
  categoria?: string | null;
  conta_bancaria?: string | null;
  created_at?: string | null;
  data_vencimento?: string | null;
  data_lancamento?: string | null;
};

/**
 * Transferência, aplicação e resgate da Tesouraria: dinheiro mudando de conta, sem entrar nem sair do cliente.
 * Ajuste de Saldo não entra: é uma perna só, que corrige o saldo da conta.
 */
export function ehTransferenciaEntreContas(l: { origem_lancamento?: string | null; categoria?: string | null }): boolean {
  return movimentoEntreContas(l) && String(l.categoria ?? "").trim() !== "Ajuste de Saldo";
}

/**
 * As duas pernas de uma transferência nascem no mesmo INSERT: mesmo created_at (a data pode ter sido editada depois numa
 * perna só). Sem created_at (registro antigo ou vindo de outra tabela), a perna fica sozinha no grupo.
 */
function chaveDaOperacao(l: PernaTransferencia): string {
  return l.created_at ? `c|${l.created_at}` : `sozinha|${l.id}`;
}

/**
 * Tira do fluxo as pernas de transferência entre contas.
 *  - Sem conta selecionada (todas as contas do cliente): sai a transferência com as duas pontas lançadas — para o cliente
 *    como um todo ela não é entrada nem saída. A perna sem par fica: o dinheiro de fato entrou ou saiu das contas
 *    cadastradas (ex.: PIX de uma conta que não está no sistema) e o extrato do banco mostra esse valor. O relatório
 *    Movimentos de Tesouraria acusa essas pernas como pendência.
 *  - Com contas selecionadas: fica só a perna de uma conta selecionada cuja outra ponta está numa conta fora da seleção
 *    (o dinheiro entrou ou saiu do conjunto escolhido), ou que não tem par. Transferência entre duas selecionadas sai.
 */
export function fluxoSemTransferencias<T extends PernaTransferencia>(lancamentos: T[], contasSelecionadas?: Iterable<string> | null): T[] {
  const sel = new Set(contasSelecionadas ?? []);
  const pernas = lancamentos.filter(ehTransferenciaEntreContas);
  if (!pernas.length) return lancamentos;
  const grupos = new Map<string, T[]>();
  for (const p of pernas) {
    const k = chaveDaOperacao(p);
    grupos.set(k, [...(grupos.get(k) ?? []), p]);
  }
  const manter = new Set<string>();
  for (const g of grupos.values()) {
    for (const p of g) {
      const outras = g.filter(x => x.id !== p.id);
      if (!sel.size) { if (!outras.length) manter.add(p.id); continue; }
      if (!p.conta_bancaria || !sel.has(p.conta_bancaria)) continue;
      // Perna sem par conhecido: a conta selecionada mexeu e não dá para saber a outra ponta — fica.
      if (!outras.length || outras.some(x => !x.conta_bancaria || !sel.has(x.conta_bancaria))) manter.add(p.id);
    }
  }
  return lancamentos.filter(l => !ehTransferenciaEntreContas(l) || manter.has(l.id));
}
