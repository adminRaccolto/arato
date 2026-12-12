import test from "node:test";
import assert from "node:assert/strict";
import { regraParaItem, regraDoFornecedor, preenchimentoDoItem, ogDaNota, regraDoItemProcessado, mesmaChave, tipoDaNotaPelaCategoria, insumoDaCategoria, ncmDeCombustivel, type RegraNf } from "./regras-classificacao.ts";

const r = (o: Partial<RegraNf>): RegraNf => ({ id: Math.random().toString(36).slice(2), ativo: true, tipo_nf: "produto", ...o });

test("NCM da regra com ponto casa por prefixo com o NCM de 8 dígitos do XML", () => {
  const herb = r({ ncm: "3808.93", categoria: "defensivos" });
  assert.equal(regraParaItem([herb], "1", { ncm: "38089329", descricao: "GLIFOSATO" })?.id, herb.id);
  assert.equal(regraParaItem([herb], "1", { ncm: "38089199", descricao: "X" }), null);
});

test("regra do fornecedor + descrição vence a regra só por NCM", () => {
  const ncm = r({ ncm: "3808.93" });
  const forn = r({ cnpj_emitente: "12.345.678/0001-90", descricao_contem: "roundup", insumo_id: "i1" });
  assert.equal(regraParaItem([ncm, forn], "12345678000190", { ncm: "38089329", descricao: "ROUNDUP ORIGINAL 20L" })?.id, forn.id);
  // outro fornecedor: só a de NCM
  assert.equal(regraParaItem([ncm, forn], "99999999000199", { ncm: "38089329", descricao: "ROUNDUP" })?.id, ncm.id);
});

test("descrição ignora acento, caixa e espaços repetidos", () => {
  const x = r({ descricao_contem: "óleo  diesel" });
  assert.ok(regraParaItem([x], "1", { descricao: "OLEO DIESEL S10" }));
});

test("regra inativa, de serviço ou sem critério nunca vale", () => {
  assert.equal(regraParaItem([r({ ncm: "3102", ativo: false })], "1", { ncm: "31021010" }), null);
  assert.equal(regraParaItem([r({ ncm: "3102", tipo_nf: "servico" })], "1", { ncm: "31021010" }), null);
  assert.equal(regraParaItem([r({ insumo_id: "i" })], "1", { ncm: "31021010" }), null);
});

test("empate de especificidade: a mais recente", () => {
  const velha = r({ ncm: "3102", created_at: "2026-01-01" });
  const nova = r({ ncm: "3102", created_at: "2026-12-01" });
  assert.equal(regraParaItem([velha, nova], "1", { ncm: "31021010" })?.id, nova.id);
});

test("preenchimento: insumo do cliente → estoque; só centro de custo → apropriação direta; insumo de fora não vale", () => {
  assert.deepEqual(preenchimentoDoItem(r({ id: "a", insumo_id: "i1", centro_custo_id: "c1" }), new Set(["i1"])), { insumo_id: "i1", centro_custo_id: null, direto: false, regra_id: "a" });
  assert.deepEqual(preenchimentoDoItem(r({ id: "b", centro_custo_id: "c1" }), undefined, new Set(["c1"])), { insumo_id: null, centro_custo_id: "c1", direto: true, regra_id: "b" });
  assert.equal(preenchimentoDoItem(r({ insumo_id: "outro" }), new Set(["i1"])).insumo_id, null);
  assert.equal(preenchimentoDoItem(r({ categoria: "defensivos", ncm: "3808" })).regra_id, null);
});

test("OG da nota: a do fornecedor; senão a única comum aos itens", () => {
  const forn = r({ cnpj_emitente: "11", operacao_gerencial_id: "og-f" });
  assert.equal(ogDaNota([forn], "11", []), "og-f");
  const a = r({ ncm: "31", operacao_gerencial_id: "og1" }), b = r({ ncm: "38", operacao_gerencial_id: "og2" });
  assert.equal(ogDaNota([a, b], "22", [a, a]), "og1");
  assert.equal(ogDaNota([a, b], "22", [a, b]), null);
  assert.equal(regraDoFornecedor([a, b], "22"), null);
});

test("guardar como regra: fornecedor + descrição exata + NCM; sem CNPJ ou sem classificação não grava", () => {
  const nova = regraDoItemProcessado({ fazenda_id: "f", cnpj: "12.345.678/0001-90", emitente: "AGRO X", descricao: " UREIA 45% ", ncm: "3102.10.10", insumo_id: "i1", direto: false });
  assert.equal(nova?.cnpj_emitente, "12345678000190");
  assert.equal(nova?.descricao_contem, "UREIA 45%");
  assert.equal(nova?.ncm, "31021010");
  assert.equal(nova?.insumo_id, "i1");
  assert.equal(regraDoItemProcessado({ fazenda_id: "f", cnpj: "", emitente: "", descricao: "X", insumo_id: "i", direto: false }), null);
  assert.equal(regraDoItemProcessado({ fazenda_id: "f", cnpj: "1", emitente: "", descricao: "X", direto: true }), null);
  assert.ok(mesmaChave(r({ cnpj_emitente: "12345678000190", descricao_contem: "ureia 45%", ncm: "31021010" }), "12.345.678/0001-90", "UREIA 45%", "3102.10.10"));
});

test("categoria define o tipo da nota só quando todos os itens são combustível/peças e a compra é comum", () => {
  const comb = r({ ncm: "2710.19", categoria: "combustivel" });
  const peca = r({ ncm: "8708.99", categoria: "pecas_manutencao" });
  const defe = r({ ncm: "3808.93", categoria: "defensivos" });
  assert.equal(tipoDaNotaPelaCategoria([{ ncm: "27101921" }], [comb], "5656"), "combustivel");
  // óleo lubrificante bate no padrão 2710.19, mas não é combustível
  assert.equal(tipoDaNotaPelaCategoria([{ ncm: "27101932" }], [comb], "5102"), null);
  assert.equal(tipoDaNotaPelaCategoria([{ ncm: "87089990" }, { ncm: "87089990" }], [peca, peca], "6102"), "pecas");
  assert.equal(tipoDaNotaPelaCategoria([{ ncm: "87089990" }, { ncm: "38089329" }], [peca, defe], "5102"), null);
  assert.equal(tipoDaNotaPelaCategoria([{ ncm: "87089990" }, { ncm: "1" }], [peca, null], "5102"), null);
  // simples faturamento / entrega futura: o CFOP decide
  assert.equal(tipoDaNotaPelaCategoria([{ ncm: "87089990" }], [peca], "5922"), null);
  assert.equal(tipoDaNotaPelaCategoria([{ ncm: "87089990" }], [peca], "5117"), null);
  assert.equal(tipoDaNotaPelaCategoria([{ ncm: "38089329" }], [defe], "5102"), null);
  assert.ok(ncmDeCombustivel("2710.12.59") && !ncmDeCombustivel("27101931"));
});

test("categoria da regra casa com a categoria do insumo do catálogo", () => {
  assert.ok(insumoDaCategoria("defensivos", "Herbicida"));
  assert.ok(insumoDaCategoria("fertilizantes", "nutrição foliar"));
  assert.ok(!insumoDaCategoria("defensivos", "fertilizante"));
  assert.ok(!insumoDaCategoria("outros", "outros"));
  assert.ok(!insumoDaCategoria(null, "defensivo"));
});
