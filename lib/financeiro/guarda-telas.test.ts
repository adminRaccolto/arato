// Guarda contra regressão silenciosa: recursos que o dono já usava em Contas a Pagar/Receber e que
// sumiram uma vez ao trocar a tela (01/10/2026). Se um destes marcadores sair do arquivo, o teste
// falha ANTES do push — remover um recurso passa a exigir decisão explícita (editar este teste).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const TELAS = ["app/financeiro/pagar/page.tsx", "app/financeiro/receber/page.tsx"];
const MARCADORES: [string, string][] = [
  ["filtrosCol", "linha de filtros por coluna sob o cabeçalho do grid"],
  ["casaFiltroNumero", "filtro de valores por coluna (exato, >n, <n, faixa)"],
  ["fmtUSDn", "valor em US$ exibido no grid de lançamentos em dólar"],
  ["valorEmReais", "conversão do dólar em reais (cotação do lançamento ou PTAX)"],
  ["carregarCotacoesUSD", "cotação gravada em cada título USD"],
  ["saldoBRL", "saldo/baixa de título em dólar calculado em reais (valor_pago é sempre em R$)"],
];

// Recursos restaurados em 19/10/2026 após a comparação com a tela anterior (page.legado.tsx)
const MARCADORES_POR_TELA: Record<string, [string, string][]> = {
  "app/financeiro/pagar/page.tsx": [
    ["fProdutor", "filtro e coluna de Produtor"], ["Efetivar", "botão Efetivar previsão"], ["ModalVincularNf", "vincular NF à baixa"], ["bClass", "classificação e salvar padrão do fornecedor na baixa"],
    ["bNovaData", "nova data do saldo em baixa parcial"], ["juros_pct", "% juros, multa e desconto de pontualidade do título"],
    ["funcionario_id", "mão de obra (funcionário/prestador)"], ["veiculo_sel", "veículo/máquina vinculado"],
    ["ciclosPorSafra", "rateio por vencimento (safra e ciclo por parcela)"], ["fAtalho", "atalhos de status"], ["Confirmar entrega (barter)", "baixa barter"],
  ],
  "app/financeiro/contratos/page.tsx": [
    ["lancarDespesasFinanciadas", "IOF/tarifas financiados lançados separados do capital na liberação"], ["repartirCronograma", "cronograma da cédula separa juros e amortização (não lança a prestação toda como amortização)"], ["repartirJurosAmortizacao", "botão para repartir juros × amortização de contratos existentes"], ["derivarDespesasFinanciadas", "IA preenche valor liberado e despesas financiadas"],
  ],
  "app/financeiro/conciliacao/page.tsx": [
    ["popupDetalhe", "produtor e documento de origem no popup do extrato vinculado"], ["produtorDoTitulo", "coluna Produtor na lista de títulos da conciliação"],
  ],
  "app/financeiro/relatorios/page.tsx": [
    ["ogExtra", "operação gerencial dos títulos resolvida por id também no grid do relatório CP/CR"], ["ogPorTitulo", "título sem operação gerencial herda a da NF de origem no relatório CP/CR"], ["resolverExtras", "Nº da NF e operação gerencial resolvidos do banco na exportação/impressão CP/CR"], ["enriquecer-titulos", "exportação CP/CR usa a rota de servidor que resolve NF e operação gerencial"],
    ["printCpcrRef", "impressão limpa do relatório CP/CR (sem filtros da tela)"], ["cpcrEmitir", "relatório CP/CR emitido por janela de filtro (PDF/XLSX direto, sem abrir a tela)"], ["salvarRelCols", "colunas personalizadas do relatório CP/CR escolhidas na janela de filtro"], ["montarLinhas", "agrupamento com subtotais e total geral no relatório CP/CR"], ["contasCPCR", "filtro por conta bancária no relatório CP/CR"], ["pessoasCPCR", "seletor de fornecedor/cliente do cadastro no relatório CP/CR"], ["printOutrosRef", "impressão própria de DFC e Posição por Conta"], ["considerarAtrasados", "fluxo de caixa diário: seletor Considerar atrasados? compõe o saldo inicial"], ["listarEmpresasDaConta", "empresas de toda a conta no relatório (produtor de título de PJ)"], ["escopoImpressao", "cabeçalho do relatório mostra o escopo real (conta/produtor), não a fazenda ativa"],
  ],
  "app/financeiro/receber/page.tsx": [
    ["fProdutor", "filtro e coluna de Produtor"], ["Efetivar", "botão Efetivar previsão"], ["bClass", "classificação na baixa"], ["bNovaData", "nova data do saldo em recebimento parcial"],
    ["fAtalho", "atalhos de status"], ["Confirmar entrega (barter)", "baixa barter"],
  ],
};
for (const [tela, lista] of Object.entries(MARCADORES_POR_TELA)) {
  const src = readFileSync(new URL(`../../${tela}`, import.meta.url), "utf8");
  for (const [marcador, o_que] of lista) {
    test(`${tela} mantém: ${o_que}`, () => assert.ok(src.includes(marcador), `${tela} perdeu "${marcador}" (${o_que})`));
  }
}

for (const tela of TELAS) {
  const src = readFileSync(new URL(`../../${tela}`, import.meta.url), "utf8");
  for (const [marcador, o_que] of MARCADORES) {
    test(`${tela} mantém: ${o_que}`, () => assert.ok(src.includes(marcador), `${tela} perdeu "${marcador}" (${o_que})`));
  }
}

// Aula 37 (12/12/2026): o CR buscava no banco só os títulos do status da aba aberta ("Em aberto"); depois da baixa o
// título sumia de Todos/Baixados, que só refiltram o que já foi carregado. Status e origem ficam fora da consulta.
test("CP/CR não filtram status nem origem na consulta ao banco (as abas refiltram em memória)", () => {
  for (const tela of TELAS) {
    const src = readFileSync(new URL(`../../${tela}`, import.meta.url), "utf8");
    assert.ok(!src.includes('q.in("status_normalizado"'), `${tela}: status voltou para a consulta ao banco`);
    assert.ok(!src.includes('q.in("origem_tabela"'), `${tela}: origem voltou para a consulta ao banco`);
  }
});

// Sincronização automática do SIEG (19/10/2026): sem este cron nenhuma conta atualiza NFs sozinha
test("vercel.json agenda a sincronização automática do SIEG", () => {
  const v = readFileSync(new URL("../../vercel.json", import.meta.url), "utf8");
  assert.ok(v.includes("/api/cron/sieg-auto"), "vercel.json perdeu o cron /api/cron/sieg-auto");
});
test("sincronização SIEG grava a marca pelo fim da janela consultada, não por 'agora'", () => {
  const src = readFileSync(new URL("../../app/api/integracoes/sieg-sync/route.ts", import.meta.url), "utf8");
  assert.ok(src.includes("avancaMarca") && src.includes("marcaTs"), "a marca de última sincronização voltou a usar o horário do fim do processamento");
});

// NF de entrada (20/10/2026): reabrir NF processada exige estorno; limpeza de duplicadas usa a regra testada
test("Salvar como Pendente de NF processada passa pelo estorno (modal da NF e tela antiga)", () => {
  for (const f of ["components/fiscal/ModalNf.tsx", "app/compras/nf/page.tsx"]) {
    const src = readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
    assert.ok(src.includes('Reabrir (estornar)'), `${f} voltou a reabrir NF processada sem estornar`);
  }
});
test("limpeza de NF duplicada usa planejarLimpeza e a migration de bloqueio existe", () => {
  const rota = readFileSync(new URL("../../app/api/integracoes/sieg-dedup/route.ts", import.meta.url), "utf8");
  assert.ok(rota.includes("planejarLimpeza"));
  const mig = readFileSync(new URL("../../supabase_migrations.sql", import.meta.url), "utf8");
  assert.ok(mig.includes("trg_nf_entradas_bloqueia_duplicada") && mig.includes("trg_nf_entradas_reabrir_exige_estorno"));
});

// NFS-e repetida (20/10/2026): regra única no SIEG, no lançamento manual, na limpeza e no banco
test("NFS-e repetida: SIEG, tela manual, limpeza e migration usam a regra", () => {
  const le = (f: string) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
  assert.ok(le("app/api/integracoes/sieg-sync-nfse/route.ts").includes("mesmaNfse"));
  assert.ok(le("components/fiscal/ModalNfServico.tsx").includes("buscarNfseExistente"));
  assert.ok(le("app/compras/nf-servico/page.tsx").includes("buscarNfseExistente") && le("app/compras/nf-servico/page.tsx").includes("limparDuplicatasNfse"));
  assert.ok(le("app/api/integracoes/nfse-dedup/route.ts").includes("planejarLimpezaNfse"));
  assert.ok(le("supabase_migrations.sql").includes("trg_nf_servicos_bloqueia_duplicada"));
});

// NFS-e de Empresa (22/10/2026): CP já existente só conta se for do mesmo prestador (mesmo nº entre prestadores diferentes)
test("NFS-e de Empresa: checagem de CP existente compara o prestador, não só o número", () => {
  const le = (f: string) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
  for (const f of ["components/fiscal/ModalNfServico.tsx", "app/compras/nf-servico/page.tsx"])
    assert.ok(le(f).includes(`qJaEmp.eq("pessoa_id", cab.prestador_id)`), f);
});

// Achado 04/11/2026: seletores que liam operacoes_gerenciais direto mostravam cada OG duas vezes (cópia do cliente + modelo global)
test("seletores de OG usam a lista com uma OG por classificação", () => {
  for (const tela of ["app/financeiro/tesouraria/page.tsx", "app/financeiro/tesouraria/operacoes/page.tsx", "app/estoque/page.tsx", "app/auditoria/classificacao/panel.tsx"]) {
    const src = readFileSync(tela, "utf8");
    assert.ok(src.includes("listarOperacoesGerenciais("), `${tela}: deve usar listarOperacoesGerenciais`);
    assert.ok(!/from\("operacoes_gerenciais"\)\s*\.select\([^)]*\)\s*\.or\(/.test(src), `${tela}: não deve listar OGs com consulta direta`);
  }
});

// Comercial, financeiro e notas mostram os ciclos do cliente inteiro. Filtrar pela fazenda do usuário ou do documento
// escondia ciclos (reclamação Fazenda Sapezal, 04/11/2026) e deixava o Armazém, que não tem ciclo, sem opção.
test("telas comerciais, financeiras e de notas não filtram ciclo por uma fazenda só", () => {
  for (const tela of ["app/contratos/page.tsx", "app/financeiro/pagar/page.tsx", "app/financeiro/receber/page.tsx", "app/financeiro/previsoes/page.tsx",
    "app/financeiro/apoio/page.tsx", "app/compras/nf/page.tsx", "app/estoque/graos/page.tsx", "components/fiscal/ModalNf.tsx", "components/fiscal/ModalProcessarLote.tsx"]) {
    const codigo = readFileSync(tela, "utf8");
    assert.ok(codigo.includes("listarCiclosDoCliente("), `${tela} deve usar listarCiclosDoCliente`);
    assert.ok(!/listarCiclos\(/.test(codigo), `${tela} voltou a filtrar ciclo por fazenda com listarCiclos`);
    assert.ok(!/listarTodosCiclos\(/.test(codigo), `${tela} voltou a filtrar ciclo por fazenda com listarTodosCiclos`);
  }
});

test("produto agrícola só nasce pelo botão Carregar Padrões: abrir tela não cria cadastro", () => {
  const cadastros = readFileSync("app/cadastros/page.tsx", "utf8");
  assert.doesNotMatch(cadastros, /await seederProdutosAgricolas\(fazendaId\)/);
  assert.doesNotMatch(cadastros, /nome: "Algodão em Pluma", categoria: "produto_agricola"/);
  assert.doesNotMatch(readFileSync("app/api/culturas-seed/route.ts", "utf8"), /produto_agricola/);
});
