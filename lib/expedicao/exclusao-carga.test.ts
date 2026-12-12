import test from "node:test";
import assert from "node:assert/strict";
import { planoExclusaoCarga, type TituloDaCarga } from "./exclusao-carga";

const t = (x: Partial<TituloDaCarga>): TituloDaCarga =>
  ({ id: "a", numero: 64086, status: "em_aberto", valor: 59000, valor_pago: null, lote_id: null, conciliado: false, ...x });

test("título intocado sai junto com a carga; cancelado fica como histórico", () => {
  assert.deepEqual(planoExclusaoCarga([t({}), t({ id: "b", status: "cancelado", valor: 10 })], 0), { ok: true, apagar: ["a"], valorApagado: 59000 });
  assert.deepEqual(planoExclusaoCarga([], 0), { ok: true, apagar: [], valorApagado: 0 });
});

test("recebimento, borderô, conciliação ou adiantamento abatido travam a exclusão", () => {
  for (const x of [{ status: "baixado" }, { status: "parcial" }, { valor_pago: 100 }, { lote_id: "l" }, { conciliado: true }]) {
    const r = planoExclusaoCarga([t(x)], 0);
    assert.equal(r.ok, false, JSON.stringify(x));
    if (!r.ok) assert.match(r.motivo, /64086/);
  }
  assert.equal(planoExclusaoCarga([t({})], 1).ok, false);
});

test("contrato: títulos intocados saem junto; carga, adiantamento ou faturamento travam", async () => {
  const { planoExclusaoContrato } = await import("./exclusao-carga");
  const sem = { cargas: 0, adiantamentos: 0, faturamentos: 0 };
  assert.deepEqual(planoExclusaoContrato([t({ id: "p", numero: 1801, valor: 720000 })], sem), { ok: true, apagar: ["p"], valorApagado: 720000 });
  for (const d of [{ cargas: 1 }, { adiantamentos: 1 }, { faturamentos: 2 }]) assert.equal(planoExclusaoContrato([], { ...sem, ...d }).ok, false);
  const r = planoExclusaoContrato([t({ numero: 23928, status: "baixado", valor_pago: 10 })], sem);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.motivo, /23928.*deste contrato.*excluir o contrato/);
});
