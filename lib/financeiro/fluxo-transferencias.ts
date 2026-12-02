// Transferência entre contas do próprio cliente no Fluxo de Caixa e no DFC (02/12/2026).
// A Tesouraria e a Conciliação gravam cada transferência como títulos baixados: saída na conta de origem e entrada
// na de destino. Somados no fluxo, os dois inflam Entradas e Saídas pelo valor da transferência, e o fluxo filtrado
// por conta mostra dinheiro que só mudou de conta como se fosse recebimento ou pagamento. Este arquivo decide quais
// pernas ficam no relatório. O extrato da conta (Posição por Conta) continua mostrando as duas.
import { ehMovimentoEntreContas, parearMovimentos } from "./tesouraria-relatorio.ts";

export type PernaTransferencia = {
  id: string;
  tipo?: string | null;
  valor?: number | string | null;
  origem_lancamento?: string | null;
  categoria?: string | null;
  conta_bancaria?: string | null;
  created_at?: string | null;
  data_vencimento?: string | null;
  data_lancamento?: string | null;
  data_baixa?: string | null;
};

/**
 * Transferência, aplicação e resgate: dinheiro mudando de conta dentro do grupo, sem entrar nem sair do cliente.
 * Vale qualquer que seja a origem (Tesouraria, Conciliação, Aplicações ou título antigo "manual"): o que define é a
 * categoria escolhida pelo usuário. PIX e TED são só o meio — transferência para conta do grupo em outro banco chega no
 * extrato como PIX/TED e é lançada como Transferência entre Contas. Ajuste de Saldo não entra: corrige o saldo da conta.
 */
export function ehTransferenciaEntreContas(l: { origem_lancamento?: string | null; categoria?: string | null }): boolean {
  return ehMovimentoEntreContas(l.categoria);
}

/**
 * Tira do fluxo as pernas de transferência entre contas.
 *  - Sem conta selecionada (todas as contas): sai tudo, inclusive o lado sozinho — a outra conta pode ser do grupo e não
 *    estar no Arato, ou estar e não ter o lado lançado; nos dois casos o dinheiro não saiu do grupo. Lado sozinho e
 *    transferência classificada por engano aparecem em Movimentos de Tesouraria para conferir.
 *  - Com contas selecionadas: fica só a perna de uma conta selecionada cuja outra ponta está numa conta fora da seleção
 *    ou que não tem par (o dinheiro entrou ou saiu do conjunto escolhido). Transferência entre duas selecionadas sai.
 *    As pontas são casadas como em Movimentos de Tesouraria: mesmo lançamento, ou mesmo valor em datas próximas.
 */
export function fluxoSemTransferencias<T extends PernaTransferencia>(lancamentos: T[], contasSelecionadas?: Iterable<string> | null): T[] {
  const sel = new Set(contasSelecionadas ?? []);
  const pernas = lancamentos.filter(ehTransferenciaEntreContas);
  if (!pernas.length) return lancamentos;
  if (!sel.size) return lancamentos.filter(l => !ehTransferenciaEntreContas(l));
  const par = parearMovimentos(pernas);
  const manter = new Set<string>();
  for (const p of pernas) {
    if (!p.conta_bancaria || !sel.has(p.conta_bancaria)) continue;
    const outra = par.get(p.id);
    // Perna sem par conhecido: a conta selecionada mexeu e não dá para saber a outra ponta — fica.
    if (!outra || !outra.conta_bancaria || !sel.has(outra.conta_bancaria)) manter.add(p.id);
  }
  return lancamentos.filter(l => !ehTransferenciaEntreContas(l) || manter.has(l.id));
}
