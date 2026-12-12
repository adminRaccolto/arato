# Arquitetura e padrões do sistema

> Movido do CLAUDE.md em 06/12/2026. O CLAUDE.md aponta para cá; abra quando a tarefa tocar este assunto.
> Cada bloco foi definido na sessão indicada (ver `docs/claude/historico.md`). Regra nova de arquitetura: acrescentar aqui.

## Índice

- Arquitetura importante — ciclos vs safras
- Padrão de exportação (aplicar em todos os relatórios)
- Arquitetura — NF de Produtos vs NF de Serviços
- Arquitetura — Classificação de Grãos
- Arquitetura — DRE Agrícola
- Arquitetura — Automações (Cron Jobs)
- Arquitetura — Parâmetros do Sistema
- Arquitetura — Expedição de Grãos
- Arquitetura — LCDPR + SPED ECD
- Arquitetura — Conta (tenant raiz)
- Padrão da página de importação (para referência)
- Arquitetura de Add-ons Opcionais
- Padrão do módulo algodão
- Arquitetura — Entidade Contábil
- Arquitetura — IA Cédula (Add-on ia_cedula)
- Arquitetura definitiva — Compromissos em Grãos
- Colunas NOT NULL em `contratos` (aprendido na migration)
- Arquitetura — Romaneio de Colheita Própria
- Arquitetura — LCDPR reconstruído (leiaute 1.3)
- Arquitetura — Previsão de Gastos
- Arquitetura — Alíquotas IBS/CBS (tabela nacional)
- Arquitetura — Adiantamento a fornecedor por cliente

## Arquitetura importante — ciclos vs safras
_Origem: Sessão 12 — 16 de abril de 2026_

- `safras` está vazio — não usar
- `ciclos` é a tabela real, populada em Cadastros; tem `cultura` + `ano_safra_id`
- Todas as operações (plantio, pulv, colheita, etc.) usam `ciclo_id NOT NULL REFERENCES ciclos`
- Modal de operação: select de Ano Safra filtra o select de Ciclo

## Padrão de exportação (aplicar em todos os relatórios)
_Origem: Sessão 13 — 16 de abril de 2026_

- **PDF**: `@media print` com layout dedicado (logo fazenda, filtros, usuário, data, tabela, rodapé)
- **XLSX**: `import("xlsx")` dinâmico; aba Resumo + aba Dados; `XLSX.writeFile(wb, nome)`
- **WhatsApp**: upload Storage → link + wa.me; modal com opções de API para automação
- Bucket Supabase necessário: `arquivos` (público) — criar em Storage → New Bucket

## Arquitetura — NF de Produtos vs NF de Serviços
_Origem: Sessão 14 — 17 de abril de 2026_

- NF de Produtos: `app/compras/nf/page.tsx` — tem CFOP, NCM, itens, movimentação estoque, SEFAZ
- NF de Serviços: `app/compras/nf-servico/page.tsx` — tem LC 116, ISS, CNAE, discriminação, Prefeitura
- São documentos completamente diferentes — nunca misturar em um único componente

## Arquitetura — Classificação de Grãos
_Origem: Sessão 14 — 17 de abril de 2026_

- `padroes_classificacao` (DB) = tabela auxiliar configurável por fazenda+commodity — carregada em Cadastros
- No romaneio: todos os sub-parâmetros são informados individualmente; `avariados_pct` é calculado automaticamente como soma
- Dois pesos: `peso_classificado_kg` (balança saída fazenda) vs `peso_liquido_destino` (balança comprador) — divergência em kg e %

## Arquitetura — DRE Agrícola
_Origem: Sessão 15 — 17 de abril de 2026_

- Receitas: contratos confirmados/encerrados; fallback sacas × preço do orçamento
- CPV: plantios (sementes), adubações_base (fertilizantes), pulverizações (defensivos), correcoes_solo, + contas_pagar por categoria
- Deduções automáticas: Funrural 1,5% + SENAR 0,2%
- Ponto de equilíbrio calculado como `custo_total / preco_medio_sc`
- ROI = `resultado_liquido / custo_total × 100`
- Todas as métricas disponíveis por ha e por saca

## Arquitetura — Automações (Cron Jobs)
_Origem: Sessão 16 — 18 de abril de 2026_

- Segurança: header `Authorization: Bearer <CRON_SECRET>` — Vercel injeta automaticamente; sem secret em local → permite
- Service Role Key: crons usam `SUPABASE_SERVICE_ROLE_KEY` (não anon key) para ignorar RLS e ler todas as fazendas
- Destinatários: lidos da tabela `perfis` (campo `email`) — um e-mail por fazenda com todos os usuários em cópia
- Horário: UTC+0 10h = BRT 7h — `0 10 * * *` (diário) e `0 10 * * 1` (segunda)
- Variáveis obrigatórias: `RESEND_API_KEY`, `RESEND_FROM`, `SUPABASE_SERVICE_ROLE_KEY`
- Variáveis opcionais: `CRON_SECRET`, `NEXT_PUBLIC_APP_URL`
- Painel em `/configuracoes/automacoes` para disparar manualmente e verificar status

## Arquitetura — Parâmetros do Sistema
_Origem: Sessão 17 — 18 de abril de 2026_

- Todos os parâmetros externos (fiscal, MDF-e, integrações) ficam em `configuracoes_modulo` — JSONB por `(fazenda_id, modulo)`
- Nova implantação: entra no Supabase, abre Parâmetros do Sistema, preenche 1 vez, pronto
- Sem variáveis de ambiente hardcoded para dados de clientes
- Transportadoras/Veículos/Motoristas cadastrados aqui são selecionáveis na Expedição

## Arquitetura — Expedição de Grãos
_Origem: Sessão 17 — 18 de abril de 2026 · refeita em 11 de dezembro de 2026 (tela única)_

- **Romaneio de saída (`romaneios`) = registro único do caminhão.** Nasce só na Expedição (`components/expedicao/ModalRomaneioSaida.tsx`);
  Contratos de Grãos e Venda por Contrato só têm atalhos (`/expedicao?contrato=<id>&nova=1` / `&editar=<rid>`, `?aba=contratos`).
  `cargas_expedicao` é legado (3 linhas): só leitura na Expedição ("Cargas do registro anterior"); não criar mais. Decisão do dono 12/12/2026: manter como consulta, não migrar.
- Rotas por carga (`romaneios.rota`, Seção 485): `direto_comprador` (NF de venda), `transbordo_com_remessa` (NF de remessa —
  `/comercial/faturamento?remessa_romaneio=<id>` abre a remessa com `romaneio_id`), `transbordo_sem_nf` (sem documento, sem MDF-e).
- Etapa e próximo passo calculados, nunca gravados: `lib/expedicao/etapas.ts` (`etapaDaCarga`). NF = `nfe_status autorizada` ou chave
  de 44 dígitos; MDF-e = chave da NF em `mdfes.documentos` (status autorizado/encerrado); peso no destino = `peso_liquido_destino`;
  complementar pendente = nota aproximada ligada ao romaneio com `diferenca_kg > 0` e sem `complemento_numero`.
- Saldo do contrato = `quantidade_sc − entregue_sc` (`saldoDoContrato`). O gatilho já soma os romaneios em `entregue_sc`: nunca somar de novo.
- Toda gravação de NF no romaneio passa por `gravarNotaNoRomaneio` (`lib/contratos/romaneio-nota.ts`): chave, número, série e status;
  tenta de novo sem `nfe_serie` se a coluna faltar.
- Classificação (padrões ABIOVE/MAPA, kg/saca, Operação Gerencial da receita) em `lib/contratos/classificacao-graos.ts`, usada pela
  Expedição e pelo Contratos.
- Regras financeiras do romaneio (iguais às de antes, só mudaram de tela): CR "Receita Grãos" na criação, salvo `recebimento_por_carga`
  (CR nasce da NF) ou adiantamento abatido (FIFO em `adiantamentos_cliente` + `aplicacoes_adiantamento`); reduz o CR previsto do contrato.
- Excluir carga (`DELETE /api/romaneios`) apaga junto o CR com `romaneio_id` dela e devolve o valor ao CR previsto do contrato.
  Regra em `lib/expedicao/exclusao-carga.ts` (`planoExclusaoCarga`): título com recebimento, borderô ou conciliado, ou carga com
  `aplicacoes_adiantamento`, recusa a exclusão (409). A FK `lancamentos.romaneio_id` é ON DELETE SET NULL: sem isso o título ficava órfão.
- Excluir contrato de grãos = `DELETE /api/contratos` (`excluirContrato` em lib/db.ts chama a rota): recusa com carga (`romaneios` ou
  `cargas_expedicao`), `adiantamentos_cliente` ou `contrato_faturamentos` (apagar o contrato os levaria por cascata); senão apaga
  itens, contrato e depois os títulos intocados com `contrato_id` (`planoExclusaoContrato`). `lancamentos.contrato_id` também é SET NULL.
- MDF-e real só em Transporte (`/transporte/mdfe?from_carga=1` + `sessionStorage mdfe_prefill_nfe_chave`).

## Arquitetura — LCDPR + SPED ECD
_Origem: Sessão 18 — 22 de abril de 2026_

- `vinculo_atividade`: campo em `lancamentos` e `nf_entradas` — classifica se o lançamento é rural, PF, investimento ou não tributável
- `entidade_contabil`: `'pf'` (produtor, CPF) ou `'pj'` (empresa, CNPJ) — permite PF e PJ coexistir na mesma fazenda
- `config_contabilidade`: uma linha por entidade; armazena dados do livro, método, responsável técnico e termos
- Cadeia contábil: `lancamentos.operacao_id` → `operacoes_gerenciais.conta_debito/conta_credito` → SPED ECD
- Método de escrituração (G/R/B) é parâmetrizável — decisão do contador, não do sistema
- LCDPR filtra lançamentos com `vinculo_atividade = 'rural'`
- SPED ECD gera blocos 0, I e 9 (leiaute 10); transmissão via PGE da Receita Federal

## Arquitetura — Conta (tenant raiz)
_Origem: Sessão 19 — 28 de abril de 2026_

- `contas` é a raiz do SaaS: um produtor com 3 fazendas tem 1 conta + 3 fazendas
- `perfis.conta_id` = tenant do usuário. `perfis.fazenda_id` = fazenda ativa no momento
- Farm switcher: `TopNav` busca todas as fazendas da `conta_id` atual; >1 fazenda exibe dropdown
- Troca de fazenda: `setFazendaAtiva()` atualiza `perfis.fazenda_id` no banco e em memória
- Raccotlo admin: `conta_id = NULL` no perfil deles; bypass via `role = 'raccotlo'`
- Novos clientes via `novo-cliente`: conta criada automaticamente no onboarding

## Padrão da página de importação (para referência)
_Origem: Sessão 20 — 2 de junho de 2026_

```
Aba = "pessoas" | "cp" | "cr" | "insumos" | "produtos" | "maquinas" | "contratos_fin" | "arrendamentos"
Padrão de cada aba:
  1. type XxxRow = { colunas + _status + _msg }
  2. TEMPLATE_XXX = [[header], [exemplo1], [exemplo2]]
  3. INSTRUCOES_XXX = [[linha instrução], ...]
  4. validarXxx(r) → XxxRow com _status "ok"|"erro"|"duplicado"
  5. importarXxx() → supabase insert com upsert/verificação
  6. UI: UploadZone → parseXlsx → validar → PreviewTable → botão Importar → Resultado
```

## Arquitetura de Add-ons Opcionais
_Origem: Sessão julho/2026 — Módulo Algodão (Add-on)_

- `conta_modulos` (tabela existente): `(conta_id, modulo, habilitado)` — override por conta
- `AuthProvider.podeAcessarPlano(modulo)` agora lê os overrides **primeiro**, antes de verificar o plano
- **Módulo base** (`ehModuloBase` em `lib/modulos.ts`: em todo plano, `contratavel: false`, não add-on — Cadastros, Folha, Auditoria, Configurações) ignora `conta_modulos`: `podeAcessarPlano` libera antes de ler a chave. Cadastros virou base em 12/12/2026, depois que a composição dos pacotes (Gestão → `/api/gestao/v1/catalogo`) gravou `cadastros=false` nos três pacotes e o menu de 10 clientes ficou só com Fazendas e Máquinas (Seção 486). Módulo que sustenta o resto do sistema nunca pode ser `contratavel`.
- `/admin/modulos` — grupo "Add-ons Opcionais": algodao, cerealista, sementes, pecuaria
- TopNav: grupo Algodão condicional via `NAV_MODULE_MAP["algodao"] = ["algodao"]`

## Padrão do módulo algodão
_Origem: Sessão julho/2026 — Módulo Algodão (Add-on)_

- Ciclos filtrados por `cultura ILIKE '%algodão%'` da fazenda selecionada
- Algodoeira = pessoa do cadastro `pessoas` (tipo comprador/algodoeira)
- 1 fardo pluma ≈ 220 kg · 14,67 @ · preco_arroba via `/api/precos` (CT=F Yahoo Finance)
- Threshold bicudo configurável como constante `THRESHOLD_BICUDO = 8`

## Arquitetura — Entidade Contábil
_Origem: Sessão julho/2026 — Add-on IA Cédula, correções contábeis e performance_

- Estoque continua por `fazenda_id` — não muda
- A entidade fiscal fica na `fazendas` e propaga via trigger para `lancamentos` e `nf_entradas`
- LCDPR filtra `entidade_contabil = 'pf'`; SPED ECD filtra `entidade_contabil = 'pj'`
- Um produtor com fazendas em CPF e CNPJ distintos tem os livros separados automaticamente
- Campos manuais `entidade_contabil` em `lancamentos` têm precedência (trigger só preenche se NULL)

## Arquitetura — IA Cédula (Add-on ia_cedula)
_Origem: Sessão julho/2026 — Melhorias IA Cédula (Add-on)_

- Fluxo: PDF enviado → IA extrai → cliente faz matching (CNPJ vs pessoas, CPF vs produtores) sem API route adicional
- `data_liberacao`: se o campo na cédula diz "imediata/imediato" → usar data_contrato
- `valor_liberado` ≠ `valor_financiado` quando há recursos próprios: a IA extrai só o que o banco financia
- Para múltiplos empreendimentos (ex: 2 em uma cédula CAIXA): valor e parcelas são somados por data
- Cronograma do PDF tem precedência sobre cálculo SAC/PRICE — mais preciso que a estimativa

## Arquitetura definitiva — Compromissos em Grãos
_Origem: Sessão agosto/2026 — Compromissos em Grãos + fix Endividamento PTAX_

- **Barter não existe de forma autônoma** — sempre vinculado a pedido de compra, compra de terra ou arrendamento
- **Um contrato de grãos por parcela** de compra de terra paga em sacas (moeda_parcela != 'BRL')
- **Um contrato de grãos por pedido de compra** com pagamento barter
- Tudo em `contratos` com flags: `is_arrendamento`, `is_compra_terra`, `is_barter`

## Colunas NOT NULL em `contratos` (aprendido na migration)
_Origem: Sessão agosto/2026 — Compromissos em Grãos + fix Endividamento PTAX_

- `safra` — texto da descrição do ano safra (ex: "2025/2026") — obrigatório, usar `COALESCE(asf.descricao, '')`
- `preco` — usar `COALESCE(cct.preco_sc_ref, 0)`
- `modalidade` — CHECK IN ('fixo','a_fixar','barter') — nunca inserir 'compra_terra'
- `tipo` — CHECK IN ('venda','compra','barter','troca') — nunca inserir 'compra_terra'
- Para contratos de grãos originados de compra de terra: `tipo='venda'`, `modalidade='fixo'`

## Arquitetura — Romaneio de Colheita Própria
_Origem: Sessão setembro/2026 — Correções DRE, App Campo e Unificação Romaneio_

- `colheita_romaneios` (tabela antiga): não mais usada no frontend. Dados históricos permanecem.
- `romaneios_entrada` (tabela principal): único sistema de romaneio. `colheita_id` é o elo com a colheita.
- Fluxo obrigatório: Peso Bruto (`em_pesagem`) → Tara + Depósito (`confirmado`) = entrada no estoque
- `confirmarRomaneioEntrada()` em `lib/db.ts` cria `movimentacoes_estoque` e marca `entrada_estoque: true` — idempotente
- Tela Colheita Própria: `+ Romaneio` no card e `+ Novo Romaneio` na expansão expandem o mesmo modal completo
- Modal detecta modo: cabeçalho "Romaneio de Entrada — Colheita" (novo) vs "Capturar Tara — [PLACA]" (edição de em_pesagem)

## Arquitetura — LCDPR reconstruído (leiaute 1.3)
_Origem: Sessão setembro/2026 (2) — Auditoria Rotas/Fluxos, Estoque e Reconstrução do LCDPR (commit 64ff53b)_

- O único campo de classificação real do arquivo é `Q100.TIPO_LANC` (1/2/3) — não existe hierarquia de categorias tipo plano de contas dentro do LCDPR em si
- Contas bancárias do tipo `"caixa"` e `"transitoria"` (enum já existente em `contas_bancarias.tipo_conta`) mapeiam direto para os códigos especiais 000/999 do registro Q100 — não entram no registro 0050
- `lancamentos` não tem CPF/CNPJ direto — resolvido via `pessoa_id → pessoas.cpf_cnpj`
- O gerador é só leitura/exportação: nunca altera `lancamentos`; não corrige declarações de anos anteriores já entregues

## Arquitetura — Previsão de Gastos
_Origem: Sessão de 21 de outubro de 2026 — Previsão de Gastos (Previsto × Realizado)_

- Linha de previsão = OG (obrigatória, pode ser grupo; casa com OGs filhas por prefixo de `og_classificacao`) + valor + vencimento
  (+ fornecedor, ciclo, centro de custo, produtor/empresa opcionais). Nunca é apagada (cancelar = status `cancelada`).
- Enquanto tem saldo, mantém um título `natureza='previsao'` em `lancamentos` (`previsao_gasto_id`) → aparece no CP e no fluxo.
- Consumo (NF de entrada, CP manual, Efetivar no CP, fechar folha) → `consumirPrevisao`: previsão fica `cumprida`; diferença
  acima da tolerância → `pendente_decisao` (aba Decisão do Gestor: efetivar = desvio / manter saldo = volta a `aberta`).
  Sobra pendente continua prevista no caixa até o gestor decidir.
- Vencida (aberta, saldo > 0, vencimento < hoje) → aba Vencidas: nova data ou efetivar (`vencida_efetivada`).
- Desvio do relatório é sempre calculado (Previsto − Realizado); Realizado = todos os títulos reais da OG (lancamentos +
  empresa_lancamentos), não só os vindos de previsão.
- Folha: rascunho cria linhas `origem='folha'` (`folha_id`); fechar consome; reabrir/excluir apaga e refaz.
- Contratos financeiros e arrendamentos ficam fora (decisão do dono).

## Arquitetura — Alíquotas IBS/CBS (tabela nacional)
_Origem: sessão de 08 de dezembro de 2026_
- Alíquotas de IBS (UF e municipal) e CBS são nacionais: tabela única `ibs_cbs_aliquotas` por vigência (Seção 476),
  editada só pela equipe Raccolto em Gestão Arato → Alíquotas IBS/CBS (`/api/admin/ibs-cbs`, service role).
- NF-e (`lib/fiscal/tributacao-nfe.ts`) e CT-e (`lib/cte/index.ts`) usam `exigirAliquotaNaData` (`lib/fiscal/ibs-cbs-aliquotas.ts`):
  linha vigente na data da nota; sem linha → erro claro, nunca alíquota zero ou chutada. 2026 (ano de teste da lei) vale mesmo sem tabela.
- NCM (`ncm_tributacoes`) e operação fiscal definem só CST, cClassTrib e redução. As colunas de alíquota do NCM e
  `ibs_uf_aliq`/`ibs_mun_aliq`/`cbs_aliq` da config do CT-e ficaram sem uso na emissão.
- Duas linhas vigentes na mesma data são erro de cadastro (a API recusa sobreposição).
- 2027–2028: CBS = referência − 0,1 ponto; IBS 0,05% + 0,05%. Linha semeada com a referência do TCU (11,3%) — trocar se o Senado fixar outra.

## Arquitetura — Adiantamento a fornecedor por cliente
_Origem: sessão de 09 de dezembro de 2026_
- `adiantamentos_fornecedor.conta_id` e `adiantamentos_aplicacoes.conta_id` (Seção 478), preenchidos por gatilho a partir da
  fazenda. Escopo de listagem (`listar_creditos_fornecedor_conta`), aviso na NF, créditos na baixa do CP
  (`adiantamentos_disponiveis_cp`) e RLS = conta. `fazenda_id` = só a fazenda do título no CP (LCDPR/SPED).
- Pedido ligado: mesmo cliente (não mais mesma fazenda).


### Regra de acesso (RLS) de tabela nova — padrão da Seção 403

Toda tabela de dados do cliente usa uma regra só, `FOR ALL TO authenticated`, com USING e WITH CHECK iguais:
`(SELECT public.rls_sou_raccotlo()) OR fazenda_id IN (SELECT public.rls_minhas_fazendas())` (ou `conta_id IN
(SELECT public.rls_minhas_contas())` quando a tabela é do cliente). Tabela-filha sem dono próprio:
`rls_sou_raccotlo() OR EXISTS (SELECT 1 FROM mae m WHERE m.id = filha.fk)`. Não usar `JOIN perfis p ON p.conta_id`
nem `role = 'raccotlo'` exato: deixam de fora raccotlo_gestor/seletor e BPO. As três tabelas da lavoura que tinham
ficado no padrão antigo (pragas, recomendações, tratamento de sementes) foram alinhadas na Seção 479 (11/12/2026).

### Lista que a tela grava pelo servidor também se lê pelo servidor

Se a gravação de uma tela passa por rota com service_role (porque o insert pelo navegador batia em RLS com a sessão
vencida), a leitura da lista dessa tela também precisa passar por rota com `exigirAcessoFazendas` + service_role.
Pelo navegador, sessão vencida não dá erro na leitura: volta lista vazia, e o usuário vê "grava mas não aparece".
Exemplo: Abastecimento (`/api/campo/abastecimento-acao` grava, `/api/estoque/abastecimentos-lista` lê — 11/12/2026).

### Saldo inicial do item vai para a fazenda do depósito

O gatilho `fn_insumos_saldo_inicial` (Seção 365, corrigido na 480) lança o `estoque_inicial` na fazenda do
`deposito_id` do item; sem depósito, na `insumos.fazenda_id`. Em Cadastros, item novo com saldo grava `fazenda_id` = a
fazenda do depósito ou a "Fazenda do saldo inicial" perguntada (cliente com mais de uma fazenda), nunca só a do contexto.

### Filtro em coluna inexistente: com falharSeErro, a exclusão inteira cai

PostgREST recusa `.eq("coluna_que_nao_existe", …)` com 42703. Enquanto o erro era ignorado, o passo "não fazia nada";
desde `falharSeErro` (14/10) ele derruba a rota no meio — e numa exclusão em cascata os passos anteriores (estoque,
títulos) já foram feitos. Ao escrever uma exclusão em cascata, conferir cada par tabela/coluna no banco (select
`coluna` limit 1 com service role). Caso: `/api/compras/excluir-nf` filtrava `pendencias_fiscais.nf_entrada_id`
(a tabela só tem `lancamento_id`, `movimentacao_id`, `abastecimento_id`) — corrigido 11/12/2026.

### Nota manual com pedido traz as linhas do pedido

ModalNf, "Próximo: Itens →": se a nota tem pedido vinculado e nenhum item preenchido, o passo 2 recebe as linhas do
pedido com saldo (quantidade − qtd_cancelada − qtd_entregue), com `insumo_id`, `pedido_item_id` e preço líquido do
desconto. Nota com itens (XML, SIEG, leitor ou digitados) nunca é sobrescrita.

### Valor com mais de 2 casas: InputNumerico, não InputMonetario

`InputMonetario` é máscara de caixa registradora (dígitos entram pela direita, vírgula ignorada): serve para moeda com
2 casas. Preço unitário com 4–6 casas usa `InputNumerico decimais={n}` (digitação natural, retorna string → parseFloat).
Os dois selecionam o conteúdo ao receber foco (11/12/2026).

### Saída de estoque herda o depósito do item (Seção 484)

`trg_mov_estoque_deposito_do_item` (BEFORE INSERT em `movimentacoes_estoque`): saída ou `estorno%` sem `deposito_id`
recebe `coalesce(insumos.deposito_id, insumos.deposito_padrao_id)` quando esse depósito é da mesma fazenda da
movimentação. Writers novos não precisam passar depósito para a baixa entrar no saldo do depósito; se a operação tem
depósito próprio, passe-o (o gatilho só preenche vazio).

### Kardex permite saldo negativo

O Kardex reproduz a Posição: saída maior que o saldo deixa saldo negativo (não trava em 0); sem saldo, a saída vale
`custo_unitario_na_baixa`. Entrada que só cobre saldo negativo redefine o custo médio pelo custo da entrada.


## Regras de Classificação de NF (11/12/2026)

- Tabela única: `regras_classificacao_nf` (a `regras_classificacao` não existe). Lógica em `lib/fiscal/regras-classificacao.ts`;
  usada por `/api/integracoes/sieg-sync` (importação real do SIEG) e pelo `ModalNf`. Regras valem para todas as fazendas
  da conta (carregar com `in("fazenda_id", fazendas da conta)`).
- Regra mais específica vence: CNPJ (1000) > descrição (100 + tamanho) > NCM por prefixo de dígitos (10 + dígitos); empate
  = mais recente. Regra sem critério é ignorada. Só categoria = não preenche item.
- Regra só PREENCHE: insumo (item de estoque) ou centro de custo (apropriação direta, só se a nota inteira for direta).
  Nunca ano-safra/ciclo. Nunca processa: a nota fica pendente ("Pré-lançada" na lista) até o usuário processar.
- Item já preenchido (usuário, pedido, import) nunca é sobrescrito.
- "Guardar como regra" (checkbox no passo 2) cria/atualiza regra fornecedor + descrição exata + NCM.
- `/api/cron/sieg-sync` e `nf_importadas_sieg` são legado desligado — não religar. Pausa do SIEG automático =
  `configuracoes_modulo(sieg).config.pausado = true` (sieg-auto pula; sincronização manual segue).

### Ano-safra/ciclo automáticos em contratos (11/12/2026)

- Contrato de grãos (não compra) salvo sem ciclo: `ciclo_id` = único ciclo da mesma `culturaBase` no ano-safra; se houver
  um por fazenda, o da fazenda do contrato; senão fica nulo (não chutar).
- Parcelas de compra de terra: ano-safra pela data de vencimento dentro de `anos_safra.data_inicio`–`data_fim`; ciclo só
  se único da mesma cultura nesse ano-safra; fallback = ano-safra do contrato.
- Faturamento por contrato com várias `operacoes_fiscais` no mesmo CFOP: escolhe pela modalidade (a_fixar/barter →
  fixação/a termo; fixo → a outra) e só grava quando resta exatamente uma.

### Categoria das Regras de Classificação (11/12/2026)

- Regra só com categoria não escolhe insumo. Usos: `tipoDaNotaPelaCategoria` (todos os itens combustível — também pelo
  NCM — ou todos peças; só compra comum pelo CFOP) e ordenação da busca do insumo (`insumoDaCategoria`,
  `CATEGORIAS_INSUMO_DA_REGRA` → `insumos.categoria`). Nunca sobrescreve tipo já gravado nem a apropriação direta.
- `SelectBusca` com `group`: se alguma opção tem grupo, as sem grupo não aparecem — dar grupo a todas.
