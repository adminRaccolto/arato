import test from "node:test";
import assert from "node:assert/strict";
import { MODULOS, MODULOS_PERMISSAO, ehAddon, ehExclusivoRaccolto, ehModuloBase, gruposContrataveis, modulosDoPlano } from "./modulos";
import { RECURSOS_EDITAVEIS, montarCatalogo } from "./gestao/api-gestao";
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

test("Cadastros é base: fora de Módulos do Sistema e da composição dos pacotes, e chave antiga não o desliga (12/12/2026)", () => {
  assert.ok(ehModuloBase("cadastros"));
  assert.ok(ehModuloBase("folha"));
  for (const id of ["empresas", "automacoes", "algodao", "bi"]) assert.ok(!ehModuloBase(id), id);
  assert.ok(!gruposContrataveis().some(g => g.modulos.some(x => x.id === "cadastros")));
  assert.ok(!RECURSOS_EDITAVEIS.some(x => x.id === "cadastros"));
  // A regra gravada em 11/12 (cadastros: false nos três pacotes) não tira mais Cadastros do catálogo
  const cat = montarCatalogo({ essencial: { cadastros: false }, gestao: { cadastros: false }, performance: { cadastros: false } });
  for (const p of cat.pacotes) assert.ok(p.modulos.some(x => x.id === "cadastros"), p.id);
});
