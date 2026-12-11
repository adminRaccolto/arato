import test from "node:test";
import assert from "node:assert/strict";
import { MODULOS, MODULOS_PERMISSAO, ehAddon, ehExclusivoRaccolto, gruposContrataveis, modulosDoPlano } from "./modulos";
import { PLANOS_DEFAULT } from "./planos";

test("planos incluem a operação completa e o Performance inclui o agente do WhatsApp", () => {
  const operacionais = modulosDoPlano("essencial");
  for (const id of ["estoque", "fiscal_nfe", "fin_tesouraria", "empresas", "automacoes"]) {
    assert.ok(operacionais.includes(id), id);
  }
  assert.ok(!operacionais.includes("whatsapp_agente"));
  assert.deepEqual(modulosDoPlano("gestao"), operacionais);
  assert.deepEqual(new Set(modulosDoPlano("performance")), new Set([...operacionais, "whatsapp_agente"]));
  for (const pid of ["essencial", "gestao", "performance"] as const) {
    assert.deepEqual(PLANOS_DEFAULT[pid].modulos, modulosDoPlano(pid));
  }
});

test("catálogo: ids únicos; add-on e exclusivo Raccolto nunca vêm em plano", () => {
  const ids = MODULOS.map(x => x.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const x of MODULOS) {
    if (x.addon || x.exclusivoRaccolto) assert.equal(x.planos.length, 0, x.id);
    assert.ok(x.acoes.includes("visualizar"), x.id);
  }
});

test("decisões de 16/11/2026: BI exclusivo da Raccolto, Apoio Financeiro e Proteção de Margem são add-on", () => {
  assert.ok(ehExclusivoRaccolto("bi"));
  assert.ok(!MODULOS_PERMISSAO.some(x => x.id === "bi"));
  assert.ok(ehAddon("apoio_financeiro"));
  assert.ok(ehAddon("protecao_margem"));
  assert.ok(!ehAddon("empresas"), "Empresas é operacional");
});

test("Módulos do Sistema mostra os módulos de plano e os add-ons, nunca configuração nem exclusivo Raccolto", () => {
  const ids = gruposContrataveis().flatMap(g => g.modulos.map(x => x.id));
  for (const id of ["automacoes", "whatsapp_agente", "apoio_financeiro", "ia_apolice", "fiscal_nfe"]) assert.ok(ids.includes(id), id);
  for (const id of ["bi", "conf_fiscal", "conf_raccotlo", "configuracoes", "folha"]) assert.ok(!ids.includes(id), id);
  assert.equal(gruposContrataveis().at(-1)?.label, "Sistema");
});
