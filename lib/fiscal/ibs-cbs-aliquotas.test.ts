import { test } from "node:test";
import assert from "node:assert/strict";
import { aliquotaNaData, errosAliquota, exigirAliquotaNaData, sobreposicao, ALIQUOTAS_2026_LEI, type AliquotaIbsCbs } from "./ibs-cbs-aliquotas.ts";

const t2027: AliquotaIbsCbs = { id: "b", vigencia_inicio: "2027-01-01", vigencia_fim: "2028-12-31", ibs_uf_aliq: 0.05, ibs_mun_aliq: 0.05, cbs_aliq: 11.2, cbs_referencia: 11.3, fonte: "TCU" };
const linhas = [{ ...ALIQUOTAS_2026_LEI, id: "a" }, t2027];

test("escolhe a linha vigente na data da nota", () => {
  assert.equal(aliquotaNaData(linhas, "2026-12-31")?.cbs_aliq, 0.9);
  assert.equal(aliquotaNaData(linhas, "2027-01-01")?.cbs_aliq, 11.2);
  assert.equal(aliquotaNaData(linhas, "2028-12-31T10:00:00")?.ibs_mun_aliq, 0.05);
  assert.equal(aliquotaNaData(linhas, "2029-01-01"), null);
});

test("duas linhas vigentes na mesma data é erro, não escolha às cegas", () => {
  assert.throws(() => aliquotaNaData([...linhas, { ...t2027, id: "c", vigencia_inicio: "2028-06-01", vigencia_fim: null }], "2028-07-01"), /2 alíquotas/);
});

test("sem alíquota para a data: erro claro (com e sem a Seção 476)", () => {
  assert.throws(() => exigirAliquotaNaData({ linhas, tabelaExiste: true }, "2029-02-01"), /Não há alíquota de IBS\/CBS cadastrada para 01\/02\/2029/);
  assert.throws(() => exigirAliquotaNaData({ linhas: [ALIQUOTAS_2026_LEI], tabelaExiste: false }, "2027-01-05"), /Seção 476/);
  assert.equal(exigirAliquotaNaData({ linhas: [ALIQUOTAS_2026_LEI], tabelaExiste: false }, "2026-08-01").cbs_aliq, 0.9);
  assert.equal(exigirAliquotaNaData({ linhas: [], tabelaExiste: true }, "2026-03-10").ibs_uf_aliq, 0.1);
});

test("validação da linha e sobreposição de períodos", () => {
  assert.deepEqual(errosAliquota(t2027), []);
  assert.ok(errosAliquota({ ...t2027, vigencia_fim: "2026-01-01" }).some(e => /anterior/.test(e)));
  assert.ok(errosAliquota({ ...t2027, cbs_aliq: 120 }).some(e => /CBS/.test(e)));
  assert.ok(errosAliquota({ ...t2027, fonte: " " }).some(e => /fonte/.test(e)));
  assert.equal(sobreposicao(linhas, t2027), null);
  assert.equal(sobreposicao(linhas, { ...t2027, id: undefined, vigencia_inicio: "2026-06-01" })?.id, "a");
  assert.equal(sobreposicao(linhas, { ...t2027, id: undefined, vigencia_inicio: "2029-01-01", vigencia_fim: null }), null);
});
