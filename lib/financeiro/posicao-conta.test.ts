import { test } from "node:test";
import assert from "node:assert/strict";
import { movimentoDoTituloNaConta as mov, posicaoDaConta } from "./posicao-conta.ts";

test("baixado em reais: vale o valor pago (juros, multa, desconto); sem valor pago, o valor do título", () => {
  assert.deepEqual(mov({ tipo: "pagar", status: "baixado", valor: 250000, valor_pago: 257000, valor_juros: 7000 }, 5), { realizado: 257000, projetado: 0 });
  assert.deepEqual(mov({ tipo: "pagar", status: "baixado", valor: 1000, valor_pago: 950, valor_desconto: 50 }, 5), { realizado: 950, projetado: 0 });
  assert.deepEqual(mov({ tipo: "receber", status: "baixado", valor: 1000, valor_pago: null }, 5), { realizado: 1000, projetado: 0 });
  assert.deepEqual(mov({ tipo: "receber", status: "baixado", valor: 1000, valor_pago: 0 }, 5), { realizado: 1000, projetado: 0 });
});

test("baixa parcial: o pago já é realizado e o projetado é o que falta", () => {
  assert.deepEqual(mov({ tipo: "pagar", status: "em_aberto", valor: 1000, valor_pago: 400 }, 5), { realizado: 400, projetado: 600 });
  assert.deepEqual(mov({ tipo: "pagar", status: "vencido", valor: 1000, valor_pago: 420, valor_juros: 20 }, 5), { realizado: 420, projetado: 600 });
  assert.deepEqual(mov({ tipo: "pagar", status: "em_aberto", valor: 1000 }, 5), { realizado: 0, projetado: 1000 });
});

test("dólar segue valor × cotação (do título ou a do dia); cancelado e cartão não movimentam a conta", () => {
  assert.deepEqual(mov({ tipo: "pagar", status: "baixado", moeda: "USD", valor: 100, valor_pago: 512, cotacao_usd: 5.12 }, 5), { realizado: 512, projetado: 0 });
  assert.deepEqual(mov({ tipo: "pagar", status: "em_aberto", moeda: "USD", valor: 100 }, 5), { realizado: 0, projetado: 500 });
  assert.deepEqual(mov({ tipo: "pagar", status: "cancelado", valor: 100 }, 5), { realizado: 0, projetado: 0 });
  assert.deepEqual(mov({ tipo: "pagar", status: "cartao", valor: 100 }, 5), { realizado: 0, projetado: 0 });
});

test("posição soma entradas e saídas, ignora barter", () => {
  const p = posicaoDaConta([
    { tipo: "receber", status: "baixado", valor: 1000, valor_pago: 1000 },
    { tipo: "pagar", status: "baixado", valor: 300, valor_pago: 310, valor_juros: 10 },
    { tipo: "pagar", status: "em_aberto", valor: 200, valor_pago: 50 },
    { tipo: "receber", status: "em_aberto", valor: 80 },
    { tipo: "receber", status: "baixado", moeda: "barter", valor: 9999 },
  ], 5);
  assert.deepEqual(p, { entradasReal: 1000, saidasReal: 360, entradasProj: 80, saidasProj: 150 });
});
