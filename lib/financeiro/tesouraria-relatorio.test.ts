import { test } from "node:test";
import assert from "node:assert/strict";
import {
  montarOperacoes, filtrarOperacoes, resumoPorConta, resumoPorTipo, tipoDaCategoria, filtroOrPernasTesouraria, type PernaTesouraria,
} from "./tesouraria-relatorio.ts";

const T1 = "2026-11-13T10:00:00.000+00:00";
const T2 = "2026-11-14T10:00:00.000+00:00";
const perna = (id: string, tipo: "pagar" | "receber", conta: string | null, valor: number, extra: Partial<PernaTesouraria> = {}): PernaTesouraria => ({
  id, tipo, conta_bancaria: conta, valor, status: "baixado", categoria: "Transferência entre Contas", origem_lancamento: "tesouraria",
  created_at: T1, data_vencimento: "2026-11-13", data_baixa: "2026-11-13", conciliado: false, ...extra,
});
const codigos = (o: { pendencias: { codigo: string }[] }) => o.pendencias.map(p => p.codigo).sort();

test("categoria → tipo de movimento", () => {
  assert.equal(tipoDaCategoria("Transferência entre Contas"), "transferencia");
  assert.equal(tipoDaCategoria("Aporte em Aplicação Financeira"), "aplicacao");
  assert.equal(tipoDaCategoria("Resgate de Aplicação"), "resgate");
  assert.equal(tipoDaCategoria("IOF — Aplicação Financeira"), "iof_ir");
  assert.equal(tipoDaCategoria("IR — Rendimentos Financeiros"), "iof_ir");
  assert.equal(tipoDaCategoria("Taxa Bancária"), "taxa");
  assert.equal(tipoDaCategoria("Ajuste de Saldo"), "ajuste");
  assert.equal(tipoDaCategoria("Mútuo entre Empresas"), "mutuo");
  assert.equal(tipoDaCategoria("Consórcio"), "consorcio");
  assert.equal(tipoDaCategoria("Qualquer coisa"), "outros");
});

test("transferência completa vira uma operação sem pendência", () => {
  const ops = montarOperacoes([perna("s", "pagar", "BB", 1000), perna("e", "receber", "ITAU", 1000)]);
  assert.equal(ops.length, 1);
  assert.equal(ops[0].saida?.id, "s");
  assert.equal(ops[0].entrada?.id, "e");
  assert.deepEqual(codigos(ops[0]), []);
});

test("caso de 13/11: saída em aberto e sem conta é acusada", () => {
  const ops = montarOperacoes([perna("s", "pagar", null, 1_000_000, { status: "vencido", data_baixa: null }), perna("e", "receber", "ITAU", 1_000_000, { conciliado: true })]);
  assert.deepEqual(codigos(ops[0]), ["ponta_aberta", "sem_conta"]);
});

test("ponta sozinha (sem par) é acusada; pernas de outro INSERT não se misturam", () => {
  const ops = montarOperacoes([perna("s1", "pagar", "BB", 500), perna("e2", "receber", "ITAU", 500, { created_at: T2 }), perna("velha", "receber", "CRESOL", 312, { created_at: null })]);
  assert.equal(ops.length, 3);
  for (const o of ops) assert.deepEqual(codigos(o), ["sem_par"]);
});

test("resgate: entrada líquida = bruto − IOF − IR não é divergência; diferença real é", () => {
  const res = (liq: number) => [
    perna("s", "pagar", "APLIC", 10_000, { categoria: "Resgate de Aplicação Financeira" }),
    perna("e", "receber", "CC", liq, { categoria: "Resgate de Aplicação Financeira" }),
    perna("iof", "pagar", "CC", 30, { categoria: "IOF — Aplicação Financeira" }),
    perna("ir", "pagar", "CC", 70, { categoria: "IR — Rendimentos Financeiros" }),
  ];
  const ok = montarOperacoes(res(9_900));
  assert.equal(ok.length, 1);
  assert.equal(ok[0].encargos.length, 2);
  assert.deepEqual(codigos(ok[0]), []);
  assert.deepEqual(codigos(montarOperacoes(res(9_800))[0]), ["valor_diferente"]);
});

test("datas diferentes, mesma conta e não conciliada com extrato já importado", () => {
  const ops = montarOperacoes(
    [perna("s", "pagar", "BB", 100, { data_baixa: "2026-11-10" }), perna("e", "receber", "BB", 100)],
    { ultimoExtratoPorConta: new Map([["BB", "2026-11-30"]]) },
  );
  assert.deepEqual(codigos(ops[0]), ["data_diferente", "mesma_conta", "nao_conciliada", "nao_conciliada"]);
  // extrato que ainda não chegou na data, ou conta de caixa: não acusa
  const semExtrato = montarOperacoes([perna("s", "pagar", "BB", 100), perna("e", "receber", "CX", 100)],
    { ultimoExtratoPorConta: new Map([["BB", "2026-11-01"], ["CX", "2026-12-01"]]), contasSemConciliacao: new Set(["CX"]) });
  assert.deepEqual(codigos(semExtrato[0]), []);
});

test("taxa e ajuste viram uma operação cada, sem conferência de pontas", () => {
  const ops = montarOperacoes([
    perna("t", "pagar", "BB", 12, { categoria: "Taxa Bancária", created_at: T2 }),
    perna("a", "receber", "BB", 50, { categoria: "Ajuste de Saldo", created_at: null }),
  ]);
  assert.equal(ops.length, 2);
  for (const o of ops) assert.deepEqual(o.pendencias, []);
});

test("filtros, resumo por conta e por tipo", () => {
  const ops = montarOperacoes([
    perna("s", "pagar", "BB", 1000), perna("e", "receber", "ITAU", 1000),
    perna("t", "pagar", "BB", 12, { categoria: "Taxa Bancária", created_at: T2, data_baixa: "2026-11-14" }),
    perna("x", "receber", "ITAU", 40, { created_at: null, data_baixa: "2026-10-01" }),
  ]);
  assert.equal(filtrarOperacoes(ops, { contas: ["BB"] }).length, 2);
  assert.equal(filtrarOperacoes(ops, { de: "2026-11-01" }).length, 2);
  assert.equal(filtrarOperacoes(ops, { situacao: "pendente" }).length, 1);
  assert.equal(filtrarOperacoes(ops, { tipos: ["taxa"] }).length, 1);
  const rc = new Map(resumoPorConta(ops).map(l => [l.conta, l]));
  assert.deepEqual([rc.get("BB")!.transfSaida, rc.get("BB")!.encargos, rc.get("BB")!.liquido], [1000, -12, -1012]);
  assert.deepEqual([rc.get("ITAU")!.transfEntrada, rc.get("ITAU")!.liquido], [1040, 1040]);
  assert.deepEqual(resumoPorConta(ops, ["BB"]).map(l => l.conta), ["BB"]);
  const rt = resumoPorTipo(ops);
  assert.deepEqual(rt.map(l => [l.tipo, l.operacoes, l.valor, l.comPendencia]), [["transferencia", 2, 1040, 1], ["taxa", 1, 12, 0]]);
});

test("filtro da consulta pega as duas origens e as categorias de movimento antigas", () => {
  const f = filtroOrPernasTesouraria();
  assert.match(f, /^origem_lancamento\.in\.\(tesouraria,aplicacao_financeira\),categoria\.in\.\(/);
  assert.match(f, /"Transferência entre Contas"/);
  assert.match(f, /"Resgate de Aplicação"/);
});
