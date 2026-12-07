import { test } from "node:test";
import assert from "node:assert/strict";
import { totaisDaColheita } from "./totais.ts";

test("soma só os romaneios confirmados e aprovados", () => {
  const t = totaisDaColheita(100, [
    { status: "confirmado", sacas: 800, peso_bruto_kg: 60000, tara_kg: 12000, peso_classificado_kg: 48000, umidade_pct: 14 },
    { status: "confirmado", sacas: 700, peso_liquido_kg: 43000, peso_classificado_kg: 42000, umidade_pct: 16 },
    { status: "em_pesagem", sacas: 0, peso_bruto_kg: 55000, tara_kg: 0 },
    { status: "confirmado", status_campo: "pendente", sacas: 500, peso_liquido_kg: 30000 },
  ]);
  assert.equal(t.total_sacas, 1500);
  assert.equal(t.total_kg_bruto, 48000 + 43000);
  assert.equal(t.total_kg_classificado, 90000);
  assert.equal(t.umidade_media, 15);
  assert.equal(t.produtividade_sc_ha, 15);
  assert.equal(t.romaneios_confirmados, 2);
});

test("sem romaneio confirmado: tudo zero e sem produtividade nem médias", () => {
  const t = totaisDaColheita(50, [{ status: "em_pesagem", peso_bruto_kg: 40000 }]);
  assert.equal(t.total_sacas, 0);
  assert.equal(t.romaneios_confirmados, 0);
  assert.equal(t.produtividade_sc_ha, 0);
  assert.equal(t.umidade_media, null);
});

test("área zero ou ausente não calcula produtividade", () => {
  assert.equal(totaisDaColheita(0, [{ status: "confirmado", sacas: 10 }]).produtividade_sc_ha, null);
  assert.equal(totaisDaColheita(null, [{ status: "confirmado", sacas: 10 }]).produtividade_sc_ha, null);
});
