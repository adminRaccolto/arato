import { test } from "node:test";
import assert from "node:assert/strict";
import { ehTransferenciaEntreContas, fluxoSemTransferencias } from "./fluxo-transferencias.ts";

const T = "2026-11-10T12:00:00.123+00:00";
const perna = (id: string, tipo: "pagar" | "receber", conta: string, extra: Record<string, unknown> = {}) =>
  ({ id, tipo, valor: 1000, conta_bancaria: conta, categoria: "Transferência entre Contas", origem_lancamento: "tesouraria", created_at: T, data_vencimento: "2026-11-10", ...extra });
const venda = { id: "v", tipo: "receber", valor: 500, conta_bancaria: "A", categoria: "Venda de Grãos", origem_lancamento: "contrato", created_at: T, data_vencimento: "2026-11-10" };
const ids = (l: { id: string }[]) => l.map(x => x.id).sort();

test("transferência, aplicação e resgate são movimento entre contas qualquer que seja a origem; ajuste de saldo não", () => {
  assert.equal(ehTransferenciaEntreContas(perna("x", "pagar", "A")), true);
  assert.equal(ehTransferenciaEntreContas(perna("x", "pagar", "A", { categoria: "Aporte em Aplicação Financeira" })), true);
  assert.equal(ehTransferenciaEntreContas(perna("x", "pagar", "A", { categoria: "Resgate de Aplicação Financeira" })), true);
  assert.equal(ehTransferenciaEntreContas(perna("x", "pagar", "A", { categoria: "Ajuste de Saldo" })), false);
  // PIX/TED de conta do grupo em outro banco, conciliado como transferência (origem antiga "manual")
  assert.equal(ehTransferenciaEntreContas(perna("x", "receber", "A", { origem_lancamento: "manual" })), true);
  assert.equal(ehTransferenciaEntreContas(perna("x", "receber", "A", { origem_lancamento: "aplicacao_financeira", categoria: "Aporte em Aplicação Financeira" })), true);
  assert.equal(ehTransferenciaEntreContas(venda), false);
});

test("todas as contas: sai toda perna de transferência, inclusive o lado sozinho; o resto fica", () => {
  const l = [perna("s", "pagar", "A"), perna("e", "receber", "B"), venda, perna("aj", "receber", "A", { categoria: "Ajuste de Saldo" }),
    perna("pix", "receber", "A", { created_at: null, origem_lancamento: "manual", valor: 50000 })];
  assert.deepEqual(ids(fluxoSemTransferencias(l, [])), ["aj", "v"]);
  assert.deepEqual(ids(fluxoSemTransferencias(l, null)), ["aj", "v"]);
});

test("contas selecionadas: fica só a perna que cruza a seleção", () => {
  const l = [perna("s", "pagar", "A"), perna("e", "receber", "B"), venda];
  assert.deepEqual(ids(fluxoSemTransferencias(l, ["A"])), ["s", "v"]);   // saiu de A para fora da seleção
  assert.deepEqual(ids(fluxoSemTransferencias(l, ["B"])), ["e", "v"]);   // entrou em B vindo de fora
  assert.deepEqual(ids(fluxoSemTransferencias(l, ["A", "B"])), ["v"]);   // entre duas contas escolhidas: neutro
  assert.deepEqual(ids(fluxoSemTransferencias(l, ["C"])), ["v"]);
});

test("lados gravados separadamente (PIX/TED conciliado em cada extrato) se casam por valor e data próxima", () => {
  const l = [
    perna("s", "pagar", "A", { created_at: "2026-11-10T09:00:00Z", origem_lancamento: "manual" }),
    perna("e", "receber", "B", { created_at: "2026-11-12T15:00:00Z", data_vencimento: "2026-11-11" }),
  ];
  assert.deepEqual(ids(fluxoSemTransferencias(l, ["A", "B"])), []);
  assert.deepEqual(ids(fluxoSemTransferencias(l, ["A"])), ["s"]);
  // datas longe demais: não casam, cada lado fica na sua conta
  const longe = [l[0], { ...l[1], data_vencimento: "2026-11-20" }];
  assert.deepEqual(ids(fluxoSemTransferencias(longe, ["A", "B"])), ["e", "s"]);
});

test("pernas de operações diferentes não se misturam; perna sem par fica na conta selecionada", () => {
  const outra = "2026-11-10T15:00:00.000+00:00";
  const l = [perna("s1", "pagar", "A"), perna("e1", "receber", "B"), perna("s2", "pagar", "B", { created_at: outra, valor: 700 }),
    perna("e2", "receber", "C", { created_at: outra, valor: 700 }), perna("velha", "receber", "A", { created_at: null, valor: 40 })];
  assert.deepEqual(ids(fluxoSemTransferencias(l, ["A", "B"])), ["s2", "velha"]);
});
