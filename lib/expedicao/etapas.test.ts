import test from "node:test";
import assert from "node:assert/strict";
import { etapaDaCarga, notaAguardaComplemento, saldoDoContrato, cargaTemNota } from "./etapas.ts";

const CHAVE = "5".repeat(44);

test("venda direta: carregada → NF → MDF-e → peso no destino → encerrada", () => {
  assert.deepEqual(etapaDaCarga({}, false, false), { etapa: "carregada", proximo: "emitir_nf" });
  assert.deepEqual(etapaDaCarga({ nfe_chave: CHAVE }, false, false), { etapa: "nf_emitida", proximo: "emitir_mdfe" });
  assert.deepEqual(etapaDaCarga({ nfe_chave: CHAVE }, true, false), { etapa: "em_transito", proximo: "peso_destino" });
  assert.deepEqual(etapaDaCarga({ nfe_chave: CHAVE, peso_liquido_destino: 30000 }, true, false), { etapa: "encerrada", proximo: null });
  // MDF-e não trava: com o peso do destino informado, encerra mesmo sem MDF-e
  assert.deepEqual(etapaDaCarga({ nfe_chave: CHAVE, peso_liquido_destino: 30000 }, false, false), { etapa: "encerrada", proximo: null });
});

test("NF aproximada com mais peso no destino pede a complementar", () => {
  assert.deepEqual(etapaDaCarga({ nfe_status: "autorizada", peso_liquido_destino: 31000 }, false, true), { etapa: "complementar", proximo: "emitir_complementar" });
});

test("transbordo: com remessa pede NF de remessa; sem NF vai direto ao peso do destino", () => {
  assert.deepEqual(etapaDaCarga({ rota: "transbordo_com_remessa" }, false, false), { etapa: "carregada", proximo: "emitir_remessa" });
  assert.deepEqual(etapaDaCarga({ rota: "transbordo_sem_nf" }, false, false), { etapa: "carregada", proximo: "peso_destino" });
  assert.deepEqual(etapaDaCarga({ rota: "transbordo_sem_nf", peso_liquido_destino: 1 }, false, false), { etapa: "encerrada", proximo: null });
});

test("nota: autorizada ou chave de 44 dígitos; 'gerando' sem chave não conta", () => {
  assert.ok(cargaTemNota({ nfe_status: "autorizada" }));
  assert.ok(cargaTemNota({ nfe_chave: CHAVE }));
  assert.ok(!cargaTemNota({ nfe_status: "gerando", nfe_numero: "12" }));
});

test("complementar pendente e saldo sem contar o romaneio duas vezes", () => {
  assert.ok(notaAguardaComplemento({ diferenca_kg: 420 }));
  assert.ok(!notaAguardaComplemento({ diferenca_kg: 420, complemento_numero: "88" }));
  assert.ok(!notaAguardaComplemento({ diferenca_kg: -50 }));
  assert.equal(saldoDoContrato(1000, 400), 600);
  assert.equal(saldoDoContrato(1000, 1200), 0);
});
