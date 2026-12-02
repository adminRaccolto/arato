// Posição por Conta (02/12/2026): quanto cada título movimentou de fato na conta bancária.
// Antes a posição somava o valor do título. Na baixa com juros, multa ou desconto, o que sai ou entra no banco é o valor
// pago (das 446 diferenças em títulos em reais, 412 eram juros/multa/desconto e a maior parte do resto já estava
// conciliada com o extrato). Baixa parcial já movimentou parte do dinheiro e o saldo continua projetado.

export type TituloPosicao = {
  tipo?: string | null;
  status?: string | null;
  moeda?: string | null;
  valor?: number | string | null;
  valor_pago?: number | string | null;
  valor_juros?: number | string | null;
  valor_multa?: number | string | null;
  valor_desconto?: number | string | null;
  cotacao_usd?: number | string | null;
};

const n = (v: unknown) => Number(v) || 0;

/**
 * Realizado (já passou pela conta) e projetado (ainda vai passar), em reais.
 *  - Cancelado e pago no cartão (o dinheiro sai quando a fatura é paga, em outro título): nada.
 *  - Em reais: baixado = valor pago (sem valor pago, o valor do título); em aberto com baixa parcial = o pago é realizado
 *    e o projetado é o que falta (mesma regra do saldo do CP/CR: pago − juros − multa + desconto abate o título).
 *  - Em dólar: valor × cotação, como antes — o valor pago de título em dólar foi gravado ora em US$, ora em R$.
 */
export function movimentoDoTituloNaConta(l: TituloPosicao, cotacaoUSD: number): { realizado: number; projetado: number } {
  if (l.status === "cancelado" || l.status === "cartao") return { realizado: 0, projetado: 0 };
  const valor = n(l.valor);
  if (l.moeda === "USD") {
    const brl = valor * (n(l.cotacao_usd) || cotacaoUSD);
    return l.status === "baixado" ? { realizado: brl, projetado: 0 } : { realizado: 0, projetado: brl };
  }
  const pago = n(l.valor_pago);
  if (l.status === "baixado") return { realizado: pago > 0 ? pago : valor, projetado: 0 };
  const abatido = pago - n(l.valor_juros) - n(l.valor_multa) + n(l.valor_desconto);
  return { realizado: Math.max(0, pago), projetado: Math.max(0, valor - Math.max(0, abatido)) };
}

export type PosicaoConta = { entradasReal: number; saidasReal: number; entradasProj: number; saidasProj: number };

export function posicaoDaConta(titulos: TituloPosicao[], cotacaoUSD: number): PosicaoConta {
  const p: PosicaoConta = { entradasReal: 0, saidasReal: 0, entradasProj: 0, saidasProj: 0 };
  for (const l of titulos) {
    if (l.moeda === "barter") continue;
    const m = movimentoDoTituloNaConta(l, cotacaoUSD);
    if (l.tipo === "receber") { p.entradasReal += m.realizado; p.entradasProj += m.projetado; }
    else if (l.tipo === "pagar") { p.saidasReal += m.realizado; p.saidasProj += m.projetado; }
  }
  return p;
}
