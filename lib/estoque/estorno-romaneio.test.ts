import { test } from "node:test";
import assert from "node:assert/strict";
import { deltaDoEstorno, statusAposEstorno } from "./estorno-romaneio.ts";

test("romaneio da colheita volta para Em Pesagem; o avulso volta para rascunho", () => {
  assert.equal(statusAposEstorno({ colheita_id: "c1" }), "em_pesagem");
  assert.equal(statusAposEstorno({ colheita_id: null }), "rascunho");
  assert.equal(statusAposEstorno({}), "rascunho");
});

test("estorno tira a entrada do saldo e devolve eventual saída", () => {
  assert.equal(deltaDoEstorno([{ tipo: "entrada", quantidade: 512.5 }]), -512.5);
  assert.equal(deltaDoEstorno([{ tipo: "entrada", quantidade: 100 }, { tipo: "saida", quantidade: 10 }]), -90);
  assert.equal(deltaDoEstorno([{ tipo: "entrada", quantidade: null }]), 0);
  assert.equal(deltaDoEstorno([]), 0);
});
