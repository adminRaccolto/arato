import { test } from "node:test";
import assert from "node:assert/strict";
import { lerCoordenada, separarParColado } from "./coordenada.ts";

test("coordenada negativa com ponto ou vírgula (caso 04/12/2026: -13.8283 virava 138.283)", () => {
  assert.equal(lerCoordenada("-13.8283", "lat").valor, -13.8283);
  assert.equal(lerCoordenada("-13,8283", "lat").valor, -13.8283);
  assert.equal(lerCoordenada("−56.0801", "lng").valor, -56.0801);
  assert.equal(lerCoordenada("-13.6296064", "lat").valor, -13.6296064);
});

test("vazio não é erro", () => {
  assert.deepEqual(lerCoordenada("", "lat"), { valor: null });
  assert.deepEqual(lerCoordenada(null, "lng"), { valor: null });
});

test("longitude sem o sinal aponta a falta do menos", () => {
  const r = lerCoordenada("52.2143633", "lng");
  assert.equal(r.valor, null);
  assert.match(r.erro ?? "", /Faltou o sinal de menos/);
});

test("latitude positiva do extremo norte é aceita; fora do Brasil não", () => {
  assert.equal(lerCoordenada("4.5", "lat").valor, 4.5);
  assert.ok(lerCoordenada("-40", "lat").erro);
  assert.ok(lerCoordenada("13.8.283", "lat").erro);
  assert.ok(lerCoordenada("abc", "lng").erro);
});

test("par colado do mapa", () => {
  assert.deepEqual(separarParColado("-13.8283, -56.0801"), { lat: "-13.8283", lng: "-56.0801" });
  assert.deepEqual(separarParColado("-13,8283; -56,0801"), { lat: "-13,8283", lng: "-56,0801" });
  assert.deepEqual(separarParColado("-13.8283 -56.0801"), { lat: "-13.8283", lng: "-56.0801" });
  assert.equal(separarParColado("-13,8283"), null);
  assert.equal(separarParColado("-13.8283"), null);
});
