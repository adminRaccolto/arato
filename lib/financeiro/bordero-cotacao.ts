// Cotação do dólar na confirmação do borderô (03/12/2026).
// Caso real: borderô da Stara (contrato financeiro em US$) guardou o total em reais pela PTAX do dia da criação, sem
// gravar a cotação nos títulos; a baixa atômica (bordero_acao_atomica) exige a cotação de cada título em dólar e que a
// soma dos saldos em reais bata com o total do borderô, então a confirmação era recusada ("Confira a cotação do título
// em dólar") sem campo para informá-la. Agora a cotação do pagamento é informada na janela, gravada nos títulos em
// dólar ainda sem pagamento e o total do borderô é refeito com ela, exatamente como o banco calcula.

export type TituloBordero = {
  id: string; tabela: "lancamentos" | "empresa_lancamentos"; moeda: string | null; valor: number | null;
  valor_pago: number | null; valor_juros: number | null; valor_multa: number | null; valor_desconto: number | null;
  cotacao_usd: number | null;
};

const r2 = (v: number) => Math.round(v * 100) / 100;
const ehUSD = (m: string | null) => (m ?? "BRL").toUpperCase() === "USD";

/** Saldo em reais de cada título na cotação informada, pela mesma conta do banco (valor × cotação − pago líquido). */
export function recalcularBorderoNaCotacao(titulos: TituloBordero[], cotacao: number) {
  if (!(cotacao > 0 && cotacao < 100)) throw new Error("Cotação do dólar inválida.");
  const gravarCotacao: TituloBordero[] = [];
  const saldos = titulos.map(t => {
    const pagoLiquido = r2((t.valor_pago ?? 0) - (t.valor_juros ?? 0) - (t.valor_multa ?? 0) + (t.valor_desconto ?? 0));
    let cot = 1;
    if (ehUSD(t.moeda)) {
      // Título em dólar já pago em parte mantém a cotação histórica; só o ainda sem pagamento recebe a do dia.
      if (pagoLiquido > 0 || (t.valor_pago ?? 0) > 0) {
        if (!(Number(t.cotacao_usd) > 0)) throw new Error("Título em dólar com pagamento anterior sem cotação gravada. Confira o título antes de pagar o borderô.");
        cot = Number(t.cotacao_usd);
      } else {
        cot = cotacao;
        if (Number(t.cotacao_usd) !== cotacao) gravarCotacao.push(t);
      }
    }
    return Math.max(0, r2(r2((t.valor ?? 0) * cot) - pagoLiquido));
  });
  return { saldos, total: r2(saldos.reduce((s, v) => s + v, 0)), gravarCotacao, temUSD: titulos.some(t => ehUSD(t.moeda)) };
}
