import { test } from "node:test";
import assert from "node:assert/strict";
import { ehTransferenciaEntreContas, fluxoSemTransferencias } from "./fluxo-transferencias.ts";

const T = "2026-11-10T12:00:00.123+00:00";
const perna = (id: string, conta: string, created_at: string | null = T, categoria = "Transferência entre Contas") =>
  ({ id, conta_bancaria: conta, categoria, origem_lancamento: "tesouraria", created_at, data_vencimento: "2026-11-10" });
const venda = { id: "v", conta_bancaria: "A", categoria: "Venda de Grãos", origem_lancamento: "contrato", created_at: T, data_vencimento: "2026-11-10" };
const ids = (l: { id: string }[]) => l.map(x => x.id).sort();

test("só movimento entre contas da Tesouraria é transferência; ajuste de saldo não", () => {
  assert.equal(ehTransferenciaEntreContas(perna("x", "A")), true);
  assert.equal(ehTransferenciaEntreContas(perna("x", "A", T, "Aporte em Aplicação Financeira")), true);
  assert.equal(ehTransferenciaEntreContas(perna("x", "A", T, "Resgate de Aplicação Financeira")), true);
  assert.equal(ehTransferenciaEntreContas(perna("x", "A", T, "Ajuste de Saldo")), false);
  assert.equal(ehTransferenciaEntreContas({ ...perna("x", "A"), origem_lancamento: "manual" }), false);
  assert.equal(ehTransferenciaEntreContas(venda), false);
});

test("todas as contas: as duas pernas saem do fluxo, o resto fica", () => {
  const l = [perna("s", "A"), perna("e", "B"), venda, perna("aj", "A", T, "Ajuste de Saldo")];
  assert.deepEqual(ids(fluxoSemTransferencias(l, [])), ["aj", "v"]);
  assert.deepEqual(ids(fluxoSemTransferencias(l, null)), ["aj", "v"]);
});

test("contas selecionadas: fica só a perna que cruza a seleção", () => {
  const l = [perna("s", "A"), perna("e", "B"), venda];
  assert.deepEqual(ids(fluxoSemTransferencias(l, ["A"])), ["s", "v"]);   // saiu de A para fora da seleção
  assert.deepEqual(ids(fluxoSemTransferencias(l, ["B"])), ["e", "v"]);   // entrou em B vindo de fora
  assert.deepEqual(ids(fluxoSemTransferencias(l, ["A", "B"])), ["v"]);   // entre duas contas escolhidas: neutro
  assert.deepEqual(ids(fluxoSemTransferencias(l, ["C"])), ["v"]);
});

test("pernas de operações diferentes não se misturam; perna sem par fica na conta selecionada", () => {
  const outra = "2026-11-10T15:00:00.000+00:00";
  const l = [perna("s1", "A"), perna("e1", "B"), perna("s2", "B", outra), perna("e2", "C", outra), perna("velha", "A", null)];
  assert.deepEqual(ids(fluxoSemTransferencias(l, ["A", "B"])), ["s2", "velha"]);
  assert.deepEqual(ids(fluxoSemTransferencias(l, [])), ["velha"]);   // sem par: o dinheiro entrou/saiu de verdade
});

test("perna com data editada continua casada pelo created_at", () => {
  const l = [perna("s", "A"), { ...perna("e", "B"), data_vencimento: "2026-11-12" }];
  assert.deepEqual(ids(fluxoSemTransferencias(l, [])), []);
});

test("aporte e resgate da tela Aplicações (origem aplicacao_financeira) também são movimento entre contas", () => {
  const l = [{ ...perna("s", "A", T, "Aporte em Aplicação Financeira"), origem_lancamento: "aplicacao_financeira" }, { ...perna("e", "B", T, "Aporte em Aplicação Financeira"), origem_lancamento: "aplicacao_financeira" }];
  assert.deepEqual(ids(fluxoSemTransferencias(l, [])), []);
});
