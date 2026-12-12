import { test } from "node:test";
import assert from "node:assert/strict";
import { montarCatalogo, validarAtualizacaoConta, validarModulos, validarNovoCliente, chaveConfere, modulosVendaveisAParte, validarMudancasCatalogo, validarComposicaoConta, RECURSOS_EDITAVEIS } from "./api-gestao.ts";

test("catálogo: três pacotes com preço do código, sem módulo exclusivo Raccolto; vagas e Arato Campo por nível", () => {
  const c = montarCatalogo();
  assert.deepEqual(c.pacotes.map(p => [p.id, p.preco_mensal, p.limite_usuarios]), [["essencial", 1190, 3], ["gestao", 1590, 5], ["performance", 1890, null]]);
  assert.ok(c.pacotes.every(p => !p.modulos.some(m => m.id === "bi" || m.id === "conf_raccotlo")));
  assert.ok(c.pacotes.find(p => p.id === "performance")!.modulos.some(m => m.id === "fiscal_nfe"));
  assert.ok(c.pacotes.find(p => p.id === "essencial")!.modulos.some(m => m.id === "fiscal_nfe"));
  assert.deepEqual(c.pacotes.filter(p => p.modulos.some(m => m.id === "app_campo")).map(p => p.id), ["gestao", "performance"]);
  assert.deepEqual(c.add_ons.find(a => a.id === "app_campo")?.vendido_em, ["essencial"]);
  assert.equal(c.add_ons.find(a => a.id === "app_campo")?.preco_mensal, 360);
  assert.equal(c.add_ons.find(a => a.id === "usuarios_adicionais")?.preco_mensal, 50);
  assert.equal(c.add_ons.find(a => a.id === "ia_cedula")?.preco_mensal, 50);
  assert.equal(c.add_ons.find(a => a.id === "algodao")?.preco_mensal, 340);
  assert.equal(c.add_ons.find(a => a.id === "pecuaria")?.preco_mensal, 340);
  assert.equal(c.add_ons.find(a => a.id === "pecuaria")?.em_breve, true);
  const ids = c.add_ons.map(a => a.id);
  for (const id of ["algodao", "ia_cedula", "empresas", "app_campo", "cerealista"]) assert.ok(ids.includes(id), id);
  assert.equal(c.add_ons.find(a => a.id === "cerealista")!.em_breve, true);
});

test("edição de pacotes atualiza os adicionais incluídos e protege os recursos internos", () => {
  const catalogo = montarCatalogo({ essencial: { ia_apolice: true }, gestao: { app_campo: false, estoque: false } });
  assert.ok(catalogo.pacotes[0].modulos.some(item => item.id === "ia_apolice"));
  assert.deepEqual(catalogo.add_ons.find(item => item.id === "ia_apolice")?.incluido_em, ["essencial"]);
  assert.ok(!catalogo.pacotes[1].modulos.some(item => ["app_campo", "estoque"].includes(item.id)));
  const pedido = { pacote: "gestao", modulo: "app_campo", habilitado: false };
  assert.deepEqual(validarMudancasCatalogo([pedido]), [pedido]);
  assert.equal(validarMudancasCatalogo([pedido, pedido]), null);
  for (const id of ["bi", "pecuaria", "conf_fiscal"]) {
    assert.equal(validarMudancasCatalogo([{ ...pedido, modulo: id }]), null);
  }
});

test("atualização da conta: só campos permitidos e valores válidos", () => {
  assert.deepEqual(validarAtualizacaoConta({ pacote: "gestao", status: "ativo", valor_mensalidade: 1197, data_vencimento: "2027-01-10" }),
    { ok: true, campos: { pacote: "gestao", status: "ativo", valor_mensalidade: 1197, data_vencimento: "2027-01-10" } });
  assert.equal(validarAtualizacaoConta({ nome: "Outro" }).ok, false);
  assert.equal(validarAtualizacaoConta({ pacote: "premium" }).ok, false);
  assert.equal(validarAtualizacaoConta({ status: "bloqueado" }).ok, false);
  assert.equal(validarAtualizacaoConta({ data_inicio: "10/01/2027" }).ok, false);
  assert.equal(validarAtualizacaoConta({ valor_mensalidade: -1 }).ok, false);
  assert.equal(validarAtualizacaoConta({}).ok, false);
  assert.equal(validarAtualizacaoConta({ status: "pro_bono", pro_bono: false }).ok, false);
  const pb = validarAtualizacaoConta({ status: "pro_bono" });
  assert.ok(pb.ok && pb.campos.pro_bono === true);
});

test("módulos: só itens vendidos à parte; módulo de pacote e 'em breve' recusados", () => {
  assert.equal(validarModulos({ modulos: [{ modulo: "ia_cedula", habilitado: true }, { modulo: "app_campo", habilitado: false }] }).ok, true);
  assert.equal(validarModulos({ modulos: [{ modulo: "fiscal_nfe", habilitado: true }] }).ok, false);
  assert.equal(validarModulos({ modulos: [{ modulo: "pecuaria", habilitado: true }] }).ok, false);
  assert.equal(validarModulos({ modulos: [{ modulo: "algodao", habilitado: "sim" }] }).ok, false);
  assert.equal(validarModulos({ modulos: [] }).ok, false);
  assert.ok(!modulosVendaveisAParte().includes("bi"));
});

test("novo cliente: pacote obrigatório, sem senha, add-ons válidos", () => {
  const base = { tipo: "pf", nome: "João", fazenda_nome: "Faz. Boa Vista", user_nome: "João", user_email: "Joao@Ex.com", pacote: "essencial" };
  const ok = validarNovoCliente({ ...base, add_ons: ["ia_cedula"], status: "trial" });
  assert.ok(ok.ok);
  if (ok.ok) { assert.equal(ok.dados.user_email, "joao@ex.com"); assert.deepEqual(ok.conta, { pacote: "essencial", status: "trial" }); }
  assert.equal(validarNovoCliente({ ...base, pacote: undefined }).ok, false);
  assert.equal(validarNovoCliente({ ...base, user_senha: "123" }).ok, false);
  assert.equal(validarNovoCliente({ ...base, add_ons: ["estoque"] }).ok, false);
  assert.equal(validarNovoCliente({ ...base, user_email: "sem-arroba" }).ok, false);
  assert.equal(validarNovoCliente({ ...base, tipo: "x" }).ok, false);
});

test("chave: exige chave configurada com 32+ caracteres e igual à enviada", () => {
  const k = "a".repeat(40);
  assert.equal(chaveConfere(k, k), true);
  assert.equal(chaveConfere("b".repeat(40), k), false);
  assert.equal(chaveConfere(null, k), false);
  assert.equal(chaveConfere("curta", "curta"), false);
});

test("composição por contrato: só recursos editáveis, valores true/false, lista ordenada", () => {
  const ok = validarComposicaoConta({ modulos: { estoque: false, app_campo: true, ia_cedula: true } });
  assert.deepEqual(ok, { ok: true, modulos: [{ modulo: "app_campo", habilitado: true }, { modulo: "estoque", habilitado: false }, { modulo: "ia_cedula", habilitado: true }] });
  const todos = validarComposicaoConta({ modulos: Object.fromEntries(RECURSOS_EDITAVEIS.map(r => [r.id, true])) });
  assert.ok(todos.ok && todos.modulos.length === RECURSOS_EDITAVEIS.length, "mapa completo é aceito");
  for (const ruim of [null, {}, { modulos: [] }, { modulos: {} }, { modulos: { estoque: "sim" } }]) assert.equal(validarComposicaoConta(ruim).ok, false);
  const fora = validarComposicaoConta({ modulos: { cadastros: false, bi: true, cerealista: true } });
  assert.ok(!fora.ok && /cadastros/.test(fora.erro) && /bi/.test(fora.erro) && /cerealista/.test(fora.erro), "módulo base, exclusivo Raccolto e em breve ficam de fora");
});
