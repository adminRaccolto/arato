import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

// Seção 468 — adiantamento do 13º: competência AAAA-13, fora das folhas mensais, travado depois da 2ª parcela.
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const source = readFileSync(new URL("../../supabase_migrations.sql", import.meta.url), "utf8");
const fatia = (n: number) => {
  const start = source.indexOf(`-- Seção ${n} —`);
  const end = source.indexOf("\n-- Seção ", start + 10);
  return source.slice(start, end < 0 ? undefined : end);
};
const sql = fatia(432);
const sql468 = fatia(468);

test("adiantamento do 13º fica na competência AAAA-13 e não entra na folha do mês", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE TABLE fazendas(id uuid PRIMARY KEY,conta_id uuid);
      CREATE TABLE funcionarios(id uuid PRIMARY KEY,fazenda_id uuid,nome text,empresa_id uuid,produtor_id uuid);
      CREATE TABLE contas_bancarias(id uuid PRIMARY KEY,fazenda_id uuid,conta_id uuid,ativa boolean,moeda text);
      CREATE TABLE operacoes_gerenciais(id uuid PRIMARY KEY,fazenda_id uuid,conta_id uuid,classificacao text,inativo boolean,descricao text,tipo text);
      CREATE TABLE lancamentos(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),fazenda_id uuid,empresa_id uuid,produtor_id uuid,funcionario_id uuid,
        tipo text,natureza text,descricao text,valor numeric,moeda text,status text,categoria text,origem_lancamento text,
        operacao_gerencial_id uuid,data_vencimento date,data_lancamento date,data_baixa date,valor_pago numeric,
        conta_bancaria uuid,previsao_gasto_id uuid,ano_safra_id uuid,conciliado boolean DEFAULT false,lote_id uuid,
        contrato_financeiro_id uuid,fatura_cartao_id uuid,titulo_origem_id uuid);
      CREATE TABLE folha_pagamento(id uuid PRIMARY KEY,fazenda_id uuid,empresa_id uuid,competencia text,status text,
        previsoes_sync_em timestamptz,data_vencimento date,valor_liquido numeric DEFAULT 0,cp_fgts_id uuid,cp_inss_patronal_id uuid);
      CREATE TABLE folha_funcionarios(id uuid PRIMARY KEY,folha_id uuid,funcionario_id uuid,nome_funcionario text,
        salario_bruto numeric DEFAULT 2000,inss_trabalhador numeric DEFAULT 200,irrf numeric DEFAULT 0,adiantamento numeric DEFAULT 0,
        outros_descontos numeric DEFAULT 0,vale_transporte numeric DEFAULT 0,vale_refeicao numeric DEFAULT 0,outros_beneficios numeric DEFAULT 0,
        complemento_salarial numeric DEFAULT 100,produtor_id uuid,cp_lancamento_id uuid,gratificacao numeric DEFAULT 0,
        salario_liquido numeric GENERATED ALWAYS AS (salario_bruto-inss_trabalhador-irrf-adiantamento-outros_descontos+vale_transporte+vale_refeicao+outros_beneficios+complemento_salarial) STORED);
      CREATE TABLE previsoes_gasto(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),conta_id uuid,fazenda_id uuid,produtor_id uuid,empresa_id uuid,
        operacao_gerencial_id uuid,og_classificacao text,ano_safra_id uuid,descricao text,valor numeric CHECK(valor>0),saldo numeric,
        data_vencimento date,status text,origem text,folha_id uuid,lancamento_previsao_id uuid,updated_at timestamptz DEFAULT now());
      CREATE TABLE adiantamentos_salario(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),fazenda_id uuid,funcionario_id uuid,data date,
        valor numeric CHECK(valor>0),competencia_ref text,descricao text,lancamento_id uuid,status text,tipo text DEFAULT 'salario',
        descontado_gratificacao_cp numeric NOT NULL DEFAULT 0,created_at timestamptz DEFAULT now());
      CREATE TABLE funcionarios_premiacoes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),fazenda_id uuid,funcionario_id uuid,mes_referencia text,
        valor numeric,descricao text,data_pagamento date,lancamento_id uuid,lancado_financeiro boolean,created_at timestamptz DEFAULT now());
      CREATE TABLE funcionario_premiacoes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),funcionario_id uuid,mes_referencia text,valor numeric);
      CREATE FUNCTION fn_ano_safra_da_data(uuid,date) RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;
      CREATE TABLE alterados(tabela text,id uuid,acao text);
      CREATE FUNCTION registrar_alterado() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        INSERT INTO alterados VALUES(TG_TABLE_NAME,coalesce(NEW.id,OLD.id),TG_OP); RETURN coalesce(NEW,OLD); END $$;
      CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON lancamentos FOR EACH ROW EXECUTE FUNCTION registrar_alterado();
      CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON folha_funcionarios FOR EACH ROW EXECUTE FUNCTION registrar_alterado();
    `);
    // Gatilhos reais das gratificações: o adiantamento abatido do CP não pode ser descontado duas vezes.
    const gratStart = source.indexOf("BEGIN;", source.indexOf("-- Seção 415 —"));
    const gratEnd = source.indexOf("-- Seção 416 —", gratStart);
    await db.exec(source.slice(gratStart, gratEnd));
    await db.exec(sql);
    await db.exec(`CREATE TABLE decimo_terceiro(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),funcionario_id uuid,ano integer,
      parcela1_lancamento_id uuid,parcela2_lancamento_id uuid)`);
    await db.exec(sql468); await db.exec(sql468);
    await db.exec(`
      INSERT INTO fazendas VALUES('${id(1)}','${id(10)}'),('${id(2)}','${id(11)}'),('${id(3)}','${id(10)}');
      INSERT INTO funcionarios VALUES('${id(20)}','${id(1)}','Ana','${id(15)}',NULL),('${id(21)}','${id(1)}','Bruno','${id(15)}',NULL);
      INSERT INTO contas_bancarias VALUES('${id(30)}','${id(1)}','${id(10)}',true,'BRL'),('${id(31)}','${id(2)}','${id(11)}',true,'BRL'),('${id(32)}','${id(3)}','${id(10)}',true,'BRL');
      INSERT INTO operacoes_gerenciais VALUES('${id(40)}','${id(1)}','${id(10)}','2.01.01.10.001',false,'Salário','despesa'),
        ('${id(41)}','${id(1)}','${id(10)}','2.01.01.09.002',false,'Adiantamento','despesa');
      INSERT INTO folha_pagamento(id,fazenda_id,empresa_id,competencia,status,valor_liquido,cp_fgts_id,cp_inss_patronal_id)
        VALUES('${id(50)}','${id(1)}','${id(15)}','2026-11','rascunho',3800,'${id(74)}','${id(75)}'),
        ('${id(51)}','${id(1)}','${id(15)}','2026-12','rascunho',1900,NULL,NULL);
      INSERT INTO lancamentos(id,fazenda_id,funcionario_id,valor,natureza,status,tipo,moeda,data_vencimento,operacao_gerencial_id,previsao_gasto_id)
        VALUES('${id(70)}','${id(1)}','${id(20)}',1900,'previsao','em_aberto','pagar','BRL','2026-12-05','${id(40)}','${id(80)}'),
        ('${id(71)}','${id(1)}','${id(21)}',1900,'previsao','em_aberto','pagar','BRL','2026-12-05','${id(40)}',NULL),
        ('${id(72)}','${id(1)}','${id(20)}',1900,'previsao','em_aberto','pagar','BRL','2027-01-05','${id(40)}',NULL),
        ('${id(74)}','${id(1)}',NULL,320,'previsao','em_aberto','pagar','BRL','2026-12-20','${id(40)}',NULL),
        ('${id(75)}','${id(1)}',NULL,800,'previsao','em_aberto','pagar','BRL','2026-12-20','${id(40)}',NULL);
      INSERT INTO folha_funcionarios(id,folha_id,funcionario_id,nome_funcionario,cp_lancamento_id)
        VALUES('${id(60)}','${id(50)}','${id(20)}','Ana','${id(70)}'),('${id(61)}','${id(50)}','${id(21)}','Bruno','${id(71)}'),
        ('${id(62)}','${id(51)}','${id(20)}','Ana','${id(72)}');
      INSERT INTO previsoes_gasto(id,conta_id,fazenda_id,valor,saldo,status,origem,folha_id,lancamento_previsao_id)
        VALUES('${id(80)}','${id(10)}','${id(1)}',1900,1900,'aberta','folha','${id(50)}','${id(70)}');
      DELETE FROM alterados;
    `);
    const criar = (extra: Record<string, unknown>, requisicao: number) => db.query<{ r: Record<string, unknown> }>(
      "SELECT folha_criar_adiantamento($1,$2,$3) r",
      [{ fazenda_id: id(1), funcionario_id: id(20), data: "2026-07-10", valor: 800, conta_bancaria: null, ...extra }, id(requisicao), id(100)]);

    const r = (await criar({ tipo: "decimo_terceiro", competencia_ref: "2026-13" }, 300)).rows[0].r;
    assert.equal(r.ok, true);
    const t = (await db.query<{ descricao: string; valor: number; status: string }>(
      "SELECT descricao, valor::float valor, status FROM lancamentos WHERE id = $1", [r.lancamento_id])).rows[0];
    assert.match(t.descricao, /Adiantamento do 13º 2026 — Ana/);
    assert.equal(t.valor, 800);
    assert.equal(t.status, "em_aberto");
    const adi = (await db.query<{ tipo: string; competencia_ref: string; status: string }>(
      "SELECT tipo, competencia_ref, status FROM adiantamentos_salario WHERE lancamento_id = $1", [r.lancamento_id])).rows[0];
    assert.deepEqual(adi, { tipo: "decimo_terceiro", competencia_ref: "2026-13", status: "pendente" });
    // As folhas em rascunho de Ana (nov e dez) não descontam o adiantamento do 13º
    const linhas = (await db.query<{ adiantamento: number }>(
      "SELECT adiantamento::float adiantamento FROM folha_funcionarios WHERE funcionario_id = $1", [id(20)])).rows;
    assert.ok(linhas.every(l => l.adiantamento === 0));

    // Competência errada para cada tipo é recusada
    await assert.rejects(criar({ tipo: "decimo_terceiro", competencia_ref: "2026-11" }, 301), /competência válida/);
    await assert.rejects(criar({ tipo: "decimo_terceiro", competencia_ref: null }, 302), /competência válida/);
    await assert.rejects(criar({ tipo: "salario", competencia_ref: "2026-13" }, 303), /competência válida/);
    await assert.rejects(db.exec(`INSERT INTO adiantamentos_salario(funcionario_id,valor,competencia_ref,status,tipo)
      VALUES('${id(20)}',10,'2026-13','pendente','salario')`), /comp13/);

    // Depois da 2ª parcela do ano, não aceita mais adiantamento do 13º daquele ano
    await db.exec(`INSERT INTO decimo_terceiro(funcionario_id,ano,parcela2_lancamento_id) VALUES('${id(20)}',2026,'${id(99)}')`);
    await assert.rejects(criar({ tipo: "decimo_terceiro", competencia_ref: "2026-13", valor: 100 }, 304), /2ª parcela do 13º de 2026/);
    const ok2027 = (await criar({ tipo: "decimo_terceiro", competencia_ref: "2027-13", valor: 100 }, 305)).rows[0].r;
    assert.equal(ok2027.ok, true);
  } finally {
    await db.close();
  }
});
