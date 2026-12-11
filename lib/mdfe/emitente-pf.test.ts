import { test } from "node:test";
import assert from "node:assert/strict";
import { documentoEmitenteDaChave, emitenteUnicoDasNfes, ieUnicaDasNfes, tpEmitDoEmitente } from "./emitente-pf";

// Chave = cUF(2) + AAMM(4) + CPF/CNPJ(14) + modelo(2) + série(3) + número(9) + tpEmis(1) + código(8) + DV(1)
const chave = (doc14: string, numero = "000000123") => `512612${doc14}55001${numero}1123456789`;
const CPF = "52998224725";          // CPF de teste válido
const CNPJ = "11222333000181";      // CNPJ de teste válido

test("chave de NF-e de produtor: CPF com três zeros na frente", () => {
  assert.equal(chave(`000${CPF}`).length, 44);
  assert.equal(documentoEmitenteDaChave(chave(`000${CPF}`)), CPF);
});

test("chave de NF-e de empresa: CNPJ", () => {
  assert.equal(documentoEmitenteDaChave(chave(CNPJ)), CNPJ);
});

test("chave inválida ou incompleta não identifica emitente", () => {
  assert.equal(documentoEmitenteDaChave("123"), "");
  assert.equal(documentoEmitenteDaChave(chave("00012345678900")), "");
  assert.equal(documentoEmitenteDaChave(null), "");
});

test("emitente comum: só quando todas as NF-e são do mesmo titular", () => {
  assert.equal(emitenteUnicoDasNfes([chave(`000${CPF}`), chave(`000${CPF}`, "000000124")]), CPF);
  assert.equal(emitenteUnicoDasNfes([chave(`000${CPF}`), chave(CNPJ)]), "");
  assert.equal(emitenteUnicoDasNfes([]), "");
});

test("produtor pessoa física é sempre carga própria; empresa segue o parâmetro", () => {
  assert.equal(tpEmitDoEmitente(CPF, undefined), "2");
  assert.equal(tpEmitDoEmitente(CPF, "false"), "2");
  assert.equal(tpEmitDoEmitente(CNPJ, "true"), "2");
  assert.equal(tpEmitDoEmitente(CNPJ, "false"), "1");
  assert.equal(tpEmitDoEmitente(CNPJ, undefined), "1");
});

test("IE das NF-e: usa quando todas trazem a mesma", () => {
  assert.equal(ieUnicaDasNfes(["13.272.513-4", "132725134"]), "132725134");
  assert.equal(ieUnicaDasNfes(["132725134", "139999999"]), "");
  assert.equal(ieUnicaDasNfes([null, ""]), "");
});
