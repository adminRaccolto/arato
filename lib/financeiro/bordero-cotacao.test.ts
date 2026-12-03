import { test } from "node:test";
import assert from "node:assert/strict";
import { recalcularBorderoNaCotacao, type TituloBordero } from "./bordero-cotacao.ts";

const t = (p: Partial<TituloBordero>): TituloBordero => ({
  id: "x", tabela: "lancamentos", moeda: "USD", valor: 0, valor_pago: null, valor_juros: null, valor_multa: null, valor_desconto: null, cotacao_usd: null, ...p,
});

test("borderô em dólar: saldo e total pela cotação do pagamento, grava a cotação nos títulos sem pagamento", () => {
  const r = recalcularBorderoNaCotacao([t({ id: "a", valor: 38347.32 }), t({ id: "b", valor: 8160.31, cotacao_usd: 5.81 })], 5.4264);
  assert.deepEqual(r.saldos, [208087.90, 44281.11]);
  assert.equal(r.total, 252369.01);
  assert.deepEqual(r.gravarCotacao.map(x => x.id), ["a", "b"]);
  assert.equal(r.temUSD, true);
});

test("título em reais não muda; título em dólar já pago mantém a cotação histórica", () => {
  const r = recalcularBorderoNaCotacao([
    t({ id: "r", moeda: "BRL", valor: 1000, valor_pago: 200 }),
    t({ id: "u", valor: 100, valor_pago: 300, cotacao_usd: 5 }),
  ], 6);
  assert.deepEqual(r.saldos, [800, 200]);
  assert.equal(r.gravarCotacao.length, 0);
});

test("recusa cotação inválida e dólar pago sem cotação", () => {
  assert.throws(() => recalcularBorderoNaCotacao([t({ valor: 1 })], 0));
  assert.throws(() => recalcularBorderoNaCotacao([t({ valor: 1, valor_pago: 1 })], 5));
});
