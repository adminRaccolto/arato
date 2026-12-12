import test from "node:test";
import assert from "node:assert/strict";
import { chaveFiltroSalvo, gravarFiltroSalvo, lerFiltroSalvo } from "./filtro-salvo.ts";

function armazem() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); }, m };
}

test("filtro de produtor fica salvo por tela e por cliente", () => {
  const a = armazem();
  const cpA = chaveFiltroSalvo("cp", "produtor", "conta-a");
  gravarFiltroSalvo(a, cpA, new Set(["Agropecuária Boa Esperança"]));
  assert.deepEqual([...lerFiltroSalvo(a, cpA)], ["Agropecuária Boa Esperança"]);
  assert.equal(lerFiltroSalvo(a, chaveFiltroSalvo("cp", "produtor", "conta-b")).size, 0);
  assert.equal(lerFiltroSalvo(a, chaveFiltroSalvo("cr", "produtor", "conta-a")).size, 0);
});

test("limpar o filtro apaga o salvo; conteúdo estragado ou sem armazenamento vira filtro vazio", () => {
  const a = armazem();
  const k = chaveFiltroSalvo("cr", "produtor", "c");
  gravarFiltroSalvo(a, k, new Set(["X"]));
  gravarFiltroSalvo(a, k, new Set());
  assert.equal(a.m.has(k), false);
  a.setItem(k, "{não é json");
  assert.equal(lerFiltroSalvo(a, k).size, 0);
  a.setItem(k, JSON.stringify(["Y", 3, ""]));
  assert.deepEqual([...lerFiltroSalvo(a, k)], ["Y"]);
  assert.equal(lerFiltroSalvo(null, k).size, 0);
  gravarFiltroSalvo(null, k, new Set(["Z"]));
});
