# Histórico das sessões de desenvolvimento

> Movido do CLAUDE.md em 06/12/2026. O CLAUDE.md aponta para cá; abra quando a tarefa tocar este assunto.
> As regras de arquitetura que nasciam no meio das sessões ficam em `docs/claude/arquitetura.md`.
> Novas sessões: acrescentar no fim deste arquivo.

### Sessão 1 — 9 de abril de 2026
- Analisado pacote ERP de referência RAR 260MB (5.747 arquivos via leitura binária)
- Identificados 9 executáveis, 30+ BPLs, esquema fiscal completo
- Log de acesso do próprio dia confirmado — sistema em produção ativa
- Definido nome RacTech e filosofia de automação máxima
- Dashboard v1 e v2 criados
- Next.js 16 rodando em localhost:3000 ✅
- app/page.tsx funcionando ✅
- CLAUDE.md criado ✅

### Sessão 2 — 9 de abril de 2026
- `components/Sidebar.tsx` criado — reutilizável, roteamento real via Next.js Link + usePathname
- `app/page.tsx` refatorado para usar o componente Sidebar
- `app/propriedades/page.tsx` criado — fazendas + talhões, modais de cadastro, stats, GPS
- `app/layout.tsx` atualizado — título RacTech, sem Tailwind no body

### Sessão 3 — 9 de abril de 2026
- `app/lavoura/page.tsx` criado — safras, operações, cronograma automático, filtros, modais
- Automação: ao criar safra, `gerarCronograma()` gera 7-8 operações com datas e insumos
- 4 safras reais de MT (Soja ×2 colhidas, Milho 2ª e Algodão em andamento)

### Sessão 4 — 9 de abril de 2026
- `app/fiscal/page.tsx` criado — NF-e completo com tabela, alertas, certificado A1, modal emissão
- `app/[modulo]/page.tsx` criado — catch-all para módulos em construção (financeiro, estoque, etc.)
- Corrigido bug de Fragment key na tabela de NF-e
- Dono autorizou autonomia total para edições — sem pedir permissão

### Sessão 5 — 9 de abril de 2026
- Sistema renomeado de AgroField para **RacTech**
- `app/financeiro/page.tsx` ✅ — CP/CR (14 lançamentos mock), fluxo de caixa 8 semanas, conciliação OFX
- `app/contratos/page.tsx` ✅ — 6 contratos (Bunge/Amaggi/Cargill/ADM/LDC), romaneio com peso bruto/tara/líquido→sacas, NF-e automática, posição de estoque soja+milho

### Sessão 6 — 9 de abril de 2026
- `app/financeiro/page.tsx` melhorado — data livre na simulação, colunas CR/CP separadas, coluna Status, labels "Débito (saída)"/"Crédito (entrada)", botão único de simulação
- `app/relatorios/page.tsx` — aba Fluxo de Caixa com filtros (empresa, conta, moeda, período), separação realizado/projetado, saldo acumulado por lançamento e por dia, exportação PDF retrato
- `lib/supabase.ts` — tipos adicionados: Produtor, MatriculaImovel, Pessoa, AnoSafra, Ciclo, Maquina, BombaCombustivel, Funcionario, GrupoUsuario, Usuario, Empresa, ContaBancaria
- `lib/db.ts` — CRUD completo para todas as novas entidades
- `components/Sidebar.tsx` — dropdown "Cadastros" com 8 sub-itens, navegação por URL ?tab=xxx
- `app/propriedades/page.tsx` — simplificado para leitura (cadastro movido para Cadastros)
- `app/cadastros/page.tsx` ✅ — módulo completo com 8 abas: Produtores, Fazendas, Pessoas, Safras & Ciclos, Máquinas, Combustíveis, Funcionários, Usuários
- Supabase: 12 novas tabelas criadas (produtores, matriculas_imoveis, pessoas, anos_safra, ciclos, maquinas, bombas_combustivel, funcionarios, grupos_usuarios, usuarios, empresas, contas_bancarias, perfis)

### Sessão 7 — 9 de abril de 2026
- Autenticação completa com Supabase Auth — `app/login/page.tsx`, `middleware.ts`, `components/AuthProvider.tsx`
- `fazenda_id` agora dinâmico via perfil do usuário logado (tabela `perfis`)
- Todos os módulos atualizados para usar `useAuth()` em vez de `FAZENDA_ID` hardcoded
- `components/Sidebar.tsx` — mostra fazenda e usuário reais, botão de logout
- `app/layout.tsx` — envolve toda a app com `AuthProvider`
- `lib/supabase.ts` — migrado para `createBrowserClient` (@supabase/ssr) para suporte a cookies
- `app/api/precos/route.ts` ✅ — API interna com cache 15 min: USD/BRL (AwesomeAPI) + CBOT Soja/Milho/Algodão (Yahoo Finance), conversão para R$/sc e R$/@
- Dashboard atualizado com preços reais de mercado ao vivo

### Sessão 8 — 9 de abril de 2026
- `lib/supabase.ts` — novos tipos: `Deposito`, `HistoricoManutencao`, `NfEntrada`, `NfEntradaItem`, `EstoqueTerceiro`
- `lib/db.ts` — CRUD para depositos, historico_manutencao, nf_entradas, nf_entrada_itens, estoque_terceiros + `processarNfEntrada` (custo médio ponderado, movimentação estoque, histórico máquina, estoque terceiro, lança CP)
- `app/cadastros/page.tsx` — aba Depósitos completa (armazéns, silos, tulhas, galpões)
- `app/estoque/page.tsx` ✅ redesenhado — 4 abas:
  - **Posição**: filtros por categoria + busca, badge mínimo, valor total em estoque
  - **NF Entrada**: lista com status, modal 2 passos (XML parser DOMParser ou manual), distribuição por item (estoque/maquinário/terceiro/direto), preview custo médio, alerta preço +10%
  - **Terceiros**: saldo por fornecedor com barra de progresso
  - **Movimentações**: histórico completo com filtro entrada/saída

### Sessão 9 — 10 de abril de 2026
- `app/lavoura/colheita/page.tsx` ✅ — romaneio completo com classificação ao vivo (umidade/impureza/avariados), finalização com entrada automática em estoque
- `app/financeiro/receber/page.tsx` ✅ — Contas a Receber dedicado (separado do financeiro principal)
- `app/financeiro/pagar/page.tsx` ✅ — Contas a Pagar dedicado com parcelamento
- `app/financeiro/page.tsx` — header renomeado para "Fluxo de Caixa"
- `components/Sidebar.tsx` — grupo Financeiro expandido com 4 sub-itens; Cadastros expandido com Tabelas Auxiliares, Insumos e Depósitos
- `lib/supabase.ts` — novos tipos: `GrupoInsumo`, `SubgrupoInsumo`, `TipoPessoa`, `CentroCusto`, `CategoriaLancamento`
- `lib/db.ts` — CRUD completo para os 5 tipos auxiliares; `atualizarInsumo` e `excluirInsumo` adicionados
- `app/cadastros/page.tsx` — 2 novas abas: **Tabelas Auxiliares** (grupos/subgrupos insumo, tipos pessoa, centros de custo hierárquico, categorias financeiras) e **Insumos** (7 categorias, badge mínimo, custo médio, tabela completa)
- `supabase_migrations.sql` ✅ — arquivo com todas as migrations pendentes para executar no Supabase SQL Editor

### Sessão 10 — 11 de abril de 2026
- Todos os modais de `app/cadastros/page.tsx` alargados (720–960px) com grids 3 colunas — sem rolagem vertical nem horizontal
- `app/contratos/page.tsx` ✅ reescrito — Módulo de Comercialização de Grãos fiel ao ERP de referência:
  - Aba **Principal**: Nº Lançamento, Nº Contrato, Safra, Autorização, Tipo, flags Confirmado/À Fixar/Venda a Ordem, Produtor, Cliente, Nr. Contrato Cliente, Contato Broker, Grupo Vendedor, Vendedor, Modalidade Preço, Natureza Operação, CFOP, Saldo Tipo, Frete, Valor Frete
  - Aba **Adicionais**: Propriedade, Empreendimento, Seguradora, Corretora, CT-e, Terceiro, Depósito Carregamento, Depósito Fiscal, Obs., Obs. Interna
  - Grid de itens editável com add/remove e cálculo automático de totais
  - Footer com Valor Financeiro + Valor Total
- `lib/supabase.ts` — tipo `Contrato` expandido com todos os campos + tipo `ContratoItem` adicionado
- `lib/db.ts` — `atualizarContrato`, `listarItensContrato`, `salvarItensContrato` adicionados
- `supabase_migrations.sql` — tabela `contrato_itens` + novos campos em `contratos` adicionados

### Sessão 11 — 11 de abril de 2026
- `app/contratos/page.tsx` — Safra sempre como select; Natureza da Operação com CFOP auto-fill (14 opções incluindo 6501 VFE); Depósito e Ciclo/Empreendimento dos cadastros; Classificação só no romaneio; Romaneio com classificação ABIOVE por commodity
- `app/fiscal/page.tsx` — CFOP auto-fill com textos legais obrigatórios (infCpl), campo Observações visível
- `app/cadastros/page.tsx` — Modal Produtor com CEP → ViaCEP; Modal Fazenda reescrito com 4 abas:
  - **Dados Gerais**: identificação + endereço + CEP → ViaCEP
  - **Matrículas**: gestão inline com comparativo de área (matriculado vs total, status verde/amarelo/vermelho)
  - **Certidões**: CAR, ITR, CCIR com vencimentos e badges de alerta
  - **Arrendamentos**: múltiplos por fazenda, cada um com proprietário (select Pessoas), área, forma de pagamento (sc_soja/sc_milho/sc_soja_milho/brl), valor, datas, e múltiplas matrículas vinculadas
- Business logic: sc* → "Gera contrato de grãos" (compromete volume, DRE); brl → "Impacta fluxo de caixa" (gera financeiro)
- `lib/supabase.ts` — `Fazenda` com endereço + certidões; tipos `Arrendamento` e `ArrendamentoMatricula`
- `lib/db.ts` — CRUD arrendamentos, arrendamento_matriculas, `salvarArrendamentos` (bulk)
- `supabase_migrations.sql` — seção 9: ALTER fazendas + CREATE arrendamentos + CREATE arrendamento_matriculas

### Sessão 12 — 16 de abril de 2026
- Todas as páginas de operações de lavoura refatoradas para usar `ciclo_id` (plantio, pulverização, colheita, correção de solo, adubação de base) — `safras` estava vazio, `ciclos` é a tabela real
- `app/compras/page.tsx` ✅ — Pedidos de Compra completo: rascunho→aprovado→entregue, modal 5 abas (Principal/Desconto/Entrega/Cobrança/Obs), grid de itens+serviços, controle de entrega por item com progress bar, histórico
- `app/configuracoes/rateio/page.tsx` ✅ — Regras de Rateio por Ano Safra: uma regra cobre múltiplos tipos de custo (checkboxes), proporção 50/50 com barra visual em tempo real, cria regra de exceção separada para tipos com proporção diferente
- `components/TopNav.tsx` — item Compras adicionado entre Estoque e Comercial; Regras de Rateio adicionado em Configurações
- `lib/supabase.ts` — tipos `PedidoCompra`, `PedidoCompraItem`, `PedidoCompraEntrega`, `RateioRegra` (com `ano_safra_id` e `tipos: string[]`)
- `lib/db.ts` — CRUD completo para pedidos de compra (com auto-update de status por entrega) e regras de rateio
- `supabase_migrations.sql` — seções 19 (correcoes_solo, adubacoes_base), 20 (ADD ciclo_id nas operações), 21 (pedidos_compra, regras_rateio), 22 (ano_safra_id + tipos array em regras_rateio)
- `proxy.ts` — função renomeada de `middleware` para `proxy` (Next.js 16)
- `next.config.ts` — revertido para config vazia (turbopack.root causava consumo de 87GB de RAM)
- `app/globals.css` — removido `@import "tailwindcss"` (resíduo do template)

### Arquitetura importante — ciclos vs safras
→ movido para `docs/claude/arquitetura.md` (Arquitetura importante — ciclos vs safras).

### Sessão 13 — 16 de abril de 2026
- `app/configuracoes/rateio/page.tsx` — `ano_safra_id` adicionado como campo obrigatório; filtro de lista por ano safra; ciclos filtrados por ano no modal
- `components/TopNav.tsx` — Lavoura virou painel duplo (`panel: true`) com dois grupos: **Lançamentos** e **Relatórios**
- `app/lavoura/relatorios/aplicacoes/page.tsx` ✅ — Relatório de Aplicações por Safra/Ciclo:
  - Fase 1: filtros (ano safra, ciclos, talhões, tipos de op, período, produto, agrupamento)
  - Fase 2: 4 stat cards + 5 agrupamentos (detalhado / por insumo / por grupo+subgrupo / por talhão / por tipo de op)
  - **PDF**: layout dedicado `@media print` com logo fazenda, cabeçalho estruturado, filtros aplicados, tabela zebrada, rodapé, orientação A4 paisagem
  - **XLSX**: `xlsx` (SheetJS) instalado; exporta 2 abas (Resumo + Aplicações com 15 colunas); nome de arquivo com fazenda + data
  - **WhatsApp**: gera XLSX → upload Supabase Storage → abre `wa.me` com mensagem pré-formatada incluindo link de download; modal com info sobre Z-API, Evolution API e Meta Business API para envio automático

### Padrão de exportação (aplicar em todos os relatórios)
→ movido para `docs/claude/arquitetura.md` (Padrão de exportação (aplicar em todos os relatórios)).

### Sessão 14 — 17 de abril de 2026
- Bug fix: PIX auto-fill em `app/cadastros/page.tsx` — campo `pix_chave` agora usa `cpf_cnpj` unificado (não `p.cpf`/`p.cnpj` separados)
- `app/compras/nf/page.tsx` — separado completamente de NF de Serviços: removido tipo "consumo", CFOP sempre visível, campos consumo removidos
- `app/compras/nf-servico/page.tsx` ✅ — NFS-e completamente independente: wizard 3 passos (Prestador/Serviço/Tributação), 13 códigos LC 116/2003, cálculo ISS, retenções federais, valor líquido
- `components/TopNav.tsx` — "NF de Produtos" e "NF de Serviços" como itens separados em Compras & Estoque; "Padrões de Classificação" adicionado em Cadastros
- `lib/supabase.ts` — tipo `NfServico` adicionado; tipo `Romaneio` expandido com 14 campos de classificação detalhada + 5 campos de peso recebido; tipo `PadraoClassificacao` adicionado
- `app/contratos/page.tsx` — romaneio expandido: classificação detalhada por commodity (Soja: 7 sub-parâmetros ABIOVE; Milho: 6 sub-parâmetros IN MAPA 60/2011), peso balança vs peso faturado/recebido, divergência automática
- `app/cadastros/page.tsx` — aba **Padrões de Classificação** completa: tabelas configuráveis por commodity, agrupamento por commodity, botão "Carregar Padrões Oficiais" (ABIOVE Soja + IN MAPA 60/2011 Milho), modal com sub-parâmetros condicionais por commodity
- `supabase_migrations.sql` — Seção 30 (nf_servicos) + Seção 31 (padroes_classificacao + ALTER romaneios)

### Arquitetura — NF de Produtos vs NF de Serviços
→ movido para `docs/claude/arquitetura.md` (Arquitetura — NF de Produtos vs NF de Serviços).

### Arquitetura — Classificação de Grãos
→ movido para `docs/claude/arquitetura.md` (Arquitetura — Classificação de Grãos).

### Sessão 15 — 17 de abril de 2026
- `app/lavoura/planejamento/page.tsx` ✅ — Planejamento de Safra reescrito com 4 abas:
  - **Orçamento**: por ciclo, itens agrupados por categoria (sementes/fertilizantes/defensivos/correcao_solo/operacoes/arrendamento/outros), totais, custo/ha, receita bruta esperada, margem estimada
  - **Comparativo Planejado×Realizado**: busca custos reais das tabelas de operações; desvio por categoria com barra de progresso
  - **Agenda**: cronograma de operações do ciclo selecionado
  - **Recomendações**: sugestões de produtividade e custo
- `app/contratos/arrendamento/page.tsx` ✅ — Contratos de Arrendamento com 3 abas:
  - **Lista**: cards expansíveis por arrendamento com tabela de pagamentos inline
  - **Pagamentos**: filtro por ano safra + status, baixa individual
  - **Próximos Vencimentos**: calendário 12 meses, urgente se ≤15 dias
  - Suporta sc_soja / sc_milho / sc_soja_milho / brl com colunas condicionais
  - `gerarParcelas()`: gera parcelas anuais automaticamente
  - `baixarPagamento()`: registro rápido via prompts
- `app/relatorios/dre/page.tsx` ✅ — DRE Agrícola completo:
  - Filtros: ano safra + seleção de ciclos por botões toggle + modo consolidado/por cultura
  - 6 KPI cards: Receita Total, Custo Total, Resultado Líquido, Margem, Produtividade, EBITDA
  - Tabela DRE com 5 blocos: Receita Bruta → Deduções → CPV → Desp. Operacionais → Desp. Financeiras
  - Colunas opcionais: % Receita Líquida + R$/ha
  - Análise visual: composição de custos (barras), ponto de equilíbrio (PE em sc/ha com barra), ROI da safra
  - Comparativo lado a lado quando múltiplos ciclos em modo individual
  - Ponto de equilíbrio: `PE = custo_total / preco_medio_sc`, folga acima do PE em sc/ha
  - Impressão: `@media print` A4 landscape
- `components/TopNav.tsx` — novos links: Contratos de Arrendamento (Comercial), Planejamento de Safra (Lavoura/Planejamento), Relatórios virou grupo com DRE Agrícola + Relatórios Gerais + Aplicações por Ciclo
- `supabase_migrations.sql` — Seção 32 (orcamentos + orcamento_itens) + Seção 33 (arrendamento_pagamentos)

### Arquitetura — DRE Agrícola
→ movido para `docs/claude/arquitetura.md` (Arquitetura — DRE Agrícola).

### Sessão 16 — 18 de abril de 2026
- `app/api/cron/alertas-vencimento/route.ts` ✅ — Cron diário 7h BRT: verifica CP/CR/arrendamentos vencendo em ≤7 dias + certificado A1 vencendo em ≤30 dias; agrupa por fazenda; envia e-mail HTML via Resend com tabelas por nível de urgência (crítico/alto/médio)
- `app/api/cron/relatorio-semanal/route.ts` ✅ — Cron toda segunda 7h BRT: CP/CR a vencer na semana, vencidos em atraso, saldo projetado, preços de mercado (via `/api/precos`), contratos ativos e operações de lavoura; e-mail HTML completo via Resend
- `vercel.json` ✅ — Cron jobs configurados: alertas `0 10 * * *` + relatório `0 10 * * 1` (10h UTC = 7h BRT)
- `app/configuracoes/automacoes/page.tsx` ✅ — Painel de Automações: cards por categoria, botão "Executar" para testar manualmente, status em tempo real (running/ok/error), configuração de e-mail, tabela de variáveis de ambiente necessárias
- `resend` instalado (v6.12.0) — `npm install resend`
- `components/TopNav.tsx` — link Automações atualizado para `/configuracoes/automacoes`

### Arquitetura — Automações (Cron Jobs)
→ movido para `docs/claude/arquitetura.md` (Arquitetura — Automações (Cron Jobs)).

### Próximos passos
- **Executar Seções 32 e 33** no Supabase SQL Editor (orcamentos + arrendamento_pagamentos)
- **Configurar variáveis de ambiente na Vercel**: `RESEND_API_KEY`, `RESEND_FROM`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`
- **Verificar domínio no Resend** para o remetente configurado (RESEND_FROM)
- Cadastrar usuários reais para clientes fazendeiros

### Sessão 17 — 18 de abril de 2026
- `components/TopNav.tsx` — "Expedição de Grãos" adicionado em Comercial; "Parâmetros do Sistema" adicionado em Configurações (remove "Nota Fiscal (NF-e)" individual); `grupoAtivo` comercial inclui `/expedicao`
- `app/configuracoes/modulos/page.tsx` ✅ — Central de Parâmetros do Sistema:
  - **Aba Fiscal**: 20 campos (ambiente, série, CNPJ emitente, IE, IM, UF, IBGE, CRT, CFOPs venda/remessa, CSTs, NCMs por commodity, caminho certificado A1)
  - **Aba MDF-e**: 7 campos (ambiente, série, RNTRC emitente, tipo emitente, UFs padrão)
  - **Aba Transportes**: CRUD completo de Transportadoras, Veículos (tipos de caminhão), Motoristas (com alerta vencimento CNH)
  - **Aba Integrações**: Resend API Key/From, WhatsApp URL/Token/Instância
  - **Aba Expedição**: peso aproximado padrão %, tolerância divergência, geração automática NF Remessa, bucket Supabase
  - Armazenamento: tabela `configuracoes_modulo` — chave `(fazenda_id, modulo)`, valor JSONB
- `app/expedicao/page.tsx` ✅ — Módulo de Expedição de Grãos:
  - **KPI cards**: Em Trânsito, Entregues, Correção de Peso, Total Embarcado (sc)
  - **Lista de cargas**: filtros por status/rota/busca, ações inline por card
  - **Rota visual**: 3 opções com ícones — Transbordo s/NF, Transbordo c/Remessa 5905, Direto Comprador 6101
  - **Pipeline de status**: rascunho → em_transito → entregue → corrigindo_peso → encerrada (visual com bolinhas)
  - **NF-e**: botão "Gerar NF-e" por rota (CFOP 5905 ou 6101), resultado inline
  - **MDF-e**: modal com UF início/fim, percurso, CIOT — emissão autoriza e muda status para em_transito
  - **Correção de Peso**: modal com peso destino, cálculo automático de divergência, alerta se >1% (NF Complementar)
  - **Modal Detalhe**: pipeline visual completo, documentos fiscais lado a lado
  - **Aba MDF-e emitidos**: lista de todos os manifestos emitidos
- `supabase_migrations.sql` — Migration 39: adiciona `mdfe_numero`, `mdfe_chave`, `mdfe_status`, `contrato_numero`, `destino_razao_social`, `peso_bruto_origem_kg`, `tara_origem_kg`, `peso_liquido_destino_kg`, `peso_aproximado_kg` em `cargas_expedicao`

### Arquitetura — Parâmetros do Sistema
→ movido para `docs/claude/arquitetura.md` (Arquitetura — Parâmetros do Sistema).

### Arquitetura — Expedição de Grãos
→ movido para `docs/claude/arquitetura.md` (Arquitetura — Expedição de Grãos).

### Sessão 18 — 22 de abril de 2026
- `app/financeiro/tesouraria/page.tsx` ✅ — Mútuo entre Empresas + Taxas Bancárias
- `app/financeiro/seguros/page.tsx` ✅ — Apólices, Prêmios, Sinistros
- `app/financeiro/consorcios/page.tsx` ✅ — Consórcios com contemplação e migração para financiamento
- `app/compras/nf/page.tsx` — botão "Reclassificar" para NFs processadas (altera operação gerencial sem tocar lançamentos)
- `app/transporte/cte/page.tsx` ✅ — CT-e para frota própria (motoristas CLT, sem CIOT)
- `app/transporte/mdfe/page.tsx` ✅ — MDF-e com seleção de CT-e autorizados e NF-e avulsas
- `components/TopNav.tsx` — grupo Transporte adicionado; Tesouraria/Seguros/Consórcios no Financeiro
- `supabase_migrations.sql` — Migrations 51–56 (mutuos, taxas_bancarias, apolices_seguro, consorcios, ctes, mdfes)
- `lib/supabase.ts` — `vinculo_atividade` + `entidade_contabil` em `Lancamento` e `NfEntrada`; novo tipo `ConfigContabilidade`
- `app/configuracoes/contabilidade/page.tsx` ✅ — Parâmetros contábeis por entidade (PF/PJ): método G/R/B, dados do livro, responsável técnico, termos de abertura/encerramento
- `app/fiscal/sped-contabil/page.tsx` ✅ — Gerador SPED ECD Leiaute 10:
  - Lê `lancamentos` filtrados por `entidade_contabil` + `vinculo_atividade` + exercício
  - Deriva lançamentos contábeis via `lancamentos.operacao_id → operacoes_gerenciais.conta_debito/conta_credito`
  - Gera arquivo pipe-delimited `.txt` compatível com Domínio e PGE Receita Federal
  - Preview antes de baixar: quantos lançamentos incluídos + quais ignoraram (sem conta configurada)
- `app/compras/nf/page.tsx` — seletor "Vínculo de Atividade" (rural/PF/investimento/não tributável) + "Entidade Contábil" (PF/PJ) no cabeçalho do wizard
- `supabase_migrations.sql` — Migrations 57–58 (vinculo_atividade+entidade_contabil em lancamentos+nf_entradas; config_contabilidade)

### Arquitetura — LCDPR + SPED ECD
→ movido para `docs/claude/arquitetura.md` (Arquitetura — LCDPR + SPED ECD).

### Sessão 19 — 28 de abril de 2026

**Refatoração de segurança (continuação) + Arquitetura Conta**

#### Fase 1 — Correção de segurança multi-tenant (sessão anterior)
- Bug crítico resolvido: fazendas de clientes diferentes apareciam umas para as outras
- Adicionado `owner_user_id` na tabela `fazendas` + RLS v4 com bypass raccotlo
- Removido fallback perigoso no `AuthProvider` que atribuía a primeira fazenda do banco a novos usuários
- `api/admin/novo-cliente` corrigido: `owner_user_id` agora é setado após criação do usuário (antes ficava NULL)

#### Fase 2 — Arquitetura Conta (multi-fazenda por produtor)
- **Problema motivador:** produtores reais têm múltiplas fazendas — o modelo `perfis.fazenda_id` como tenant não suportava isso
- **Solução:** nova entidade `contas` como raiz do tenant SaaS

**Tabelas alteradas:**
- `contas` (nova): `{ id, nome, tipo (pf/pj/grupo), created_at }`
- `fazendas.conta_id` FK → contas
- `produtores.conta_id` FK → contas
- `perfis.conta_id` FK → contas + `perfis.fazenda_id` agora é a "fazenda ativa" (farm switcher)

**RLS atualizado:**
- `fazendas`: `conta_id IN (SELECT conta_id FROM perfis WHERE user_id = auth.uid())` + raccotlo bypass
- `produtores`: mesmo padrão + `OR conta_id IS NULL` (dados legados)

**Código alterado:**
- `lib/supabase.ts` — tipo `Conta` adicionado; `Fazenda.conta_id` e `Produtor.conta_id` adicionados
- `lib/db.ts` — `listarFazendas()` busca por `conta_id` (via perfil do usuário); nova função `listarProdutoresDaConta(conta_id)`; `criarContaTenant()` e `listarContasTenant()`
- `components/AuthProvider.tsx` — expõe `contaId`; nova função `setFazendaAtiva(id, nome)` que atualiza `perfis.fazenda_id` no banco + localStorage
- `components/TopNav.tsx` — farm switcher: dropdown aparece quando conta tem >1 fazenda; clique chama `setFazendaAtiva()`
- `app/cadastros/page.tsx` — usa `listarProdutoresDaConta(contaId)` na aba Produtores; usa `conta_id` para listar fazendas no modo raccotlo; `salvarFaz` define `conta_id` nas novas fazendas; bootstrap cria conta automaticamente para novo usuário
- `app/api/admin/novo-cliente/route.ts` — passo 0: cria conta antes da fazenda; produtor e perfil recebem `conta_id`

**Backfill automático (Migration v5):**
- Para cada `owner_user_id` distinto em `fazendas`, cria uma `conta` usando o nome do `perfil` do usuário
- Vincula todas as fazendas, produtores e perfis desse usuário à conta criada

### Arquitetura — Conta (tenant raiz)
→ movido para `docs/claude/arquitetura.md` (Arquitetura — Conta (tenant raiz)).

### Próximos passos
- **Configurar variáveis de ambiente na Vercel**: `RESEND_API_KEY`, `RESEND_FROM`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`
- Integração real com SEFAZ para NF-e e MDF-e
- Cadastrar usuários reais para clientes fazendeiros

---

### Sessão 20 — 2 de junho de 2026

#### Melhorias no Endividamento e BI

**`app/financeiro/endividamento/page.tsx`**
- Colunas baseadas em `data_vencimento` das parcelas (não mais `data_contrato`) — agora mostra 2027, 2028, etc.
- Filtro De/Até com atalhos: Próx. 12 meses / 3 anos / 5 anos / Tudo
- N2 clicável abre N3 (contratos individuais) sem fechar N1 — `expandido` mudou de `string|null` para `Set<string>`
- Print multi-página: `thead{display:table-header-group}`, `tbody tr{page-break-inside:avoid}`, `table{page-break-inside:auto}`
- Novos tipos em `TIPO_LABEL`: `compra_terra`, `compra_imovel`, `consorcio_contemplado`, `consorcio_nao_contemplado`

**`app/bi/page.tsx`**
- Aba "Evolução de Endividamento" redesenhada: usa `contratos_financeiros` + `parcelas_pagamento` (não mais `lancamentos`)
  - 4 linhas: Endividamento total acumulado · Captação · Amortização · Juros e encargos
  - Colunas = (anoAtual-3) → último vencimento de parcela
  - Coluna atual destacada em azul; futuras em cinza com label "proj."
  - Painel de análise automático: tendência, custo financeiro %, pico de desembolso, quitação projetada
- Painel "Saldo por Categoria" adicionado em Recursos de Terceiros e Evolução:
  - 4 grupos com checkbox: Linhas de Crédito · Consórcio Contemplado · Consórcio Não Contemplado · Compra de Imóvel
  - Estado `cfGruposFiltro` compartilhado entre as duas abas
- `carregarCF()` dispara tanto para aba "terceiros" quanto "evolucao"
- Detecção RT expandida: consórcio, compra de terra/imóvel
- Constante `CF_GRUPOS` define os 4 grupos com tipos, cores e backgrounds

#### Scripts de importação — Rancho Alegre
Criados em `scripts/`:
- **`import-produtores-rancho-alegre.sql`** — 7 produtores (família Costa Beber + empresas)
  Tabela: `produtores` | Lookup por fazenda_id dinâmico
- **`import-compradores-rancho-alegre.sql`** — 12 compradores de grãos + 5 bancos
  Tabela: `pessoas` | Inclui AMAGGI, BUNGE, CARGILL, LDC, ADM, ENGELHART, BTG, INPASA×2, FS, MTCOTTON, BERTUOL
- **`import-contratos-rancho-alegre.sql`** — 8 contratos ativos/parciais (safra 2025/2026 pra frente)
  - 7 milho (BRL, todos abertos, 0% entregue)
  - 1 soja BTG P 32460.000 (USD, parcial — 412.860 kg a entregar)
  - Associa `ano_safra_id` (descricao = '2025/2026'), `ciclo_id` ('Ciclo Soja/Milho 2025/2026'), `produtor_id`, `pessoa_id`
  - Preço em R$/sc ou US$/sc = valor_pdf_por_kg × 60
  - Quantidade em KG (padrão do sistema)

#### Tarefa em andamento — PENDENTE para próxima sessão
**Adicionar novas abas na página de importação** `app/configuracoes/importacao/page.tsx`:
- **Contratos de Venda** (nova aba `contratos_venda`) — tabela `contratos`
  - Colunas: `numero*`, `produto*`, `safra*`, `ciclo`, `modalidade*`, `moeda*`, `preco_por_kg*`, `quantidade_kg*`, `entregue_kg`, `data_contrato*`, `data_entrega*`, `comprador*`, `comprador_cpf_cnpj`, `produtor_cpf_cnpj*`, `frete`, `observacao`
  - Lookups: `ano_safra_id` por descricao, `ciclo_id` por descricao, `pessoa_id` por cpf_cnpj, `produtor_id` por cpf_cnpj
  - `quantidade_sc` e `entregue_sc` armazenam em KG; preço convertido para /sc
- **Produtores** (nova aba `produtores`) — tabela `produtores`
  - Colunas: `nome*`, `tipo*` (pf/pj), `cpf_cnpj*`, `inscricao_est`, `email`, `telefone`, `cep`, `logradouro`, `municipio`, `estado*`
  - Máscaras: CPF 000.000.000-00, CNPJ 00.000.000/0000-00, CEP 00000-000, IE apenas dígitos
- **Fazendas** (nova aba `fazendas`) — tabela `fazendas`
  - Colunas: `nome*`, `municipio*`, `estado*`, `area_total_ha*`, `cep`, `logradouro`, `car`, `nirf`, `itr_area_ha`
- **Talhões** (nova aba `talhoes`) — tabela `talhoes`
  - Colunas: `nome*`, `fazenda_nome*`, `area_ha*`, `cultura_predominante`, `tipo_solo`, `latitude`, `longitude`
  - Lookup: `fazenda_id` por nome da fazenda

#### Padrão da página de importação (para referência)
→ movido para `docs/claude/arquitetura.md` (Padrão da página de importação (para referência)).

---

### Sessão julho/2026 — Módulo Algodão (Add-on)

#### Arquitetura de Add-ons Opcionais
→ movido para `docs/claude/arquitetura.md` (Arquitetura de Add-ons Opcionais).

#### `app/algodao/page.tsx` ✅ — Módulo de Algodão completo (6 abas)
- **Safra & Operações**: stat cards (área/módulos/fardos/rendimento), operações especiais (defolhação + regulador crescimento com NAWF / % abertura maçãs)
- **Bicudo**: armadilhas por talhão, leituras semanais, alerta automático ≥ 8 capturas/armadilha/semana, histórico
- **Colheita & Módulos**: rastreamento campo→transporte→algodoeira, peso estimado, romaneio
- **Algodoeira / Beneficiamento**: lotes com rendimento pluma (semáforo <38%/38-40%/≥40%), fardos, caroço, custo beneficiamento
- **HVI & Qualidade**: laudo por lote com semáforo por parâmetro vs referências MT; prêmio/desconto
- **Posição (cockpit)**: preço ICE/CBOT ao vivo (¢/lb + R$/@), valor do estoque de pluma, fluxo de produção, posição por algodoeira

#### Tabelas criadas (Seção 62, já executada)
```
bicudo_armadilhas         armadilhas por fazenda/ciclo/talhão
bicudo_capturas           UNIQUE(armadilha_id, data_leitura) — upsert por semana
algodao_modulos           status: campo | em_transporte | entregue
algodao_operacoes_especiais tipo: regulador_crescimento | defoliacao
algodao_beneficiamentos   por algodoeira — rendimento, fardos, caroço
algodao_laudos_hvi        por beneficiamento — 11 parâmetros USDA/HVI
```

#### Padrão do módulo algodão
→ movido para `docs/claude/arquitetura.md` (Padrão do módulo algodão).

### Sessão julho/2026 — Add-on IA Cédula, correções contábeis e performance

#### Add-on IA — Extração de Cédula (ia_cedula)
- `lib/extrair-cedula.ts` — usa `claude-haiku-4-5-20251001` com `type: "document"` para extrair campos de PDFs de cédulas de crédito rural
- `app/api/ai/extrair-cedula/route.ts` — API route que aceita multipart PDF e retorna JSON com campos extraídos
- Banner em `app/financeiro/contratos/page.tsx` — aparece **somente** quando `contaModulosOverrides["ia_cedula"] === true` (sem bypass raccotlo); texto usa "Arato", nunca "Claude"
- `app/admin/modulos/page.tsx` — add-on listado em "Add-ons Opcionais"
- `supabase_migrations.sql` Seção 75 — `pdf_url` e `pdf_nome` em `contratos_financeiros`

#### Correção contábil — DGA e grupos DRE (padrão CPC/IFRS)
- `lib/seedOperacoesGerenciais.ts` — grupo `2.02` renomeado de "DESPESAS NÃO OPERACIONAIS" para "DESPESAS GERAIS E ADMINISTRATIVAS" (DGA)
- DGA inclui: RH Administrativo, Serviços de Terceiros, Despesas Administrativas — são **despesas operacionais**, não financeiras
- `DRE_GRUPOS`: `2.03.02.01` → grupo `investimentos` (CAPEX, não impacta DRE); `2.03.02.02` → grupo `depreciacao` (operacional, reduz EBITDA→EBIT); `2.03.02.04` novo → grupo `desp_financeira` (Juros sobre Patrimônio)
- `app/relatorios/dre/page.tsx` — depreciação incluída no bloco operacional (DGA); CAPEX excluído do DRE; linha DGA renomeada para "DGA — Adm. / RH / Serv. Terceiros"

#### Performance — eliminação de waterfalls
- `lib/onboarding.ts` — `calcularStepsCompletos`: 7 queries sequenciais → `Promise.all` paralelo (7× mais rápido)
- `components/TopNav.tsx` — fazenda+produtor colapsados em 1 query com JOIN (era waterfall); `pendencias_operacionais` throttled a 60s (era disparado em cada navegação)

#### Entidade Contábil por Fazenda (Opção A — LCDPR/SPED)
- `supabase_migrations.sql` Seção 76:
  - `fazendas.entidade_contabil` (`pf`/`pj`) e `fazendas.cpf_cnpj_fiscal`
  - Trigger `trg_lancamentos_entidade` e `trg_nf_entradas_entidade`: todo `INSERT` herda `entidade_contabil` da fazenda automaticamente
  - Backfill para lançamentos existentes
- `lib/supabase.ts` — tipo `Fazenda` atualizado
- `app/cadastros/page.tsx` — seção "Escrituração Fiscal" no modal Fazenda → Dados Gerais

#### Arquitetura — Entidade Contábil
→ movido para `docs/claude/arquitetura.md` (Arquitetura — Entidade Contábil).

#### Navegação — ajustes TopNav
- "App de Campo (Mobile)" movido de Monitoramento para abaixo de Relatórios no menu Lavoura
- `moduleId: "conf_raccotlo"` → invisível para usuários cliente

#### Migration pendente — Seção 76
Executar no Supabase SQL Editor (adiciona entidade_contabil em fazendas + triggers de propagação).

---

### Sessão julho/2026 — Melhorias IA Cédula (Add-on)

#### `lib/extrair-cedula.ts` — Reescrita completa
- Interface `CedulaExtraida` expandida com novos campos:
  - `data_liberacao` (quando banco liberou o dinheiro; "imediata" → usa data_contrato)
  - `credor_nome` e `credor_cnpj` (separados — antes só tinha `credor` como string única)
  - `produtor_nome` e `produtor_cpf` (emitente/tomador do crédito — CPF de quem toma o financiamento)
  - `valor_liberado` (apenas o que o banco libera — sem recursos próprios/contrapartida)
  - `num_parcelas` (conta linhas do cronograma de reembolso)
  - `parcelas_cronograma: [{data_vencimento, valor}]` (todos os vencimentos somados por data)
- Prompt completamente reescrito com instruções explícitas por campo (seção do documento onde procurar)
- `max_tokens` aumentado de 1024 → 4096 (suporte ao cronograma completo)
- Retrocompatibilidade: se a IA ainda retornar campo antigo `credor`, ele é mapeado para `credor_nome`
- Campo `aditivos` **removido** — nunca extrair aditivos (não existem na maioria das cédulas)

#### `app/financeiro/contratos/page.tsx` — Melhorias no modal
- **Produtor / Tomador do Crédito**: nova seção no formulário Principal com select de `produtores`
  - Vincula o CPF do emitente ao contrato para LCDPR
  - Auto-preenchido pela IA quando `produtor_cpf` bate com um produtor cadastrado (normaliza CPF)
- **Credor automático**: quando IA extrai `credor_cnpj`, o sistema busca em `pessoas` cadastradas e auto-preenche `pessoa_id`
- **Linha de Crédito**: campo mudado de `<select>` fixo para `<input list="datalist">` — aceita qualquer texto (ex: "Obrigatórios - MCR 6.2") mantendo sugestões pré-definidas
- **Cronograma do PDF** → aba Pagamento:
  - `parcelasIAPdf` state armazena o cronograma extraído
  - `fCalc` auto-preenchido com `nParcelas`, `dataPrimeiro` e `periodicidade`
  - Banner verde: "✅ Cronograma extraído do PDF: X parcelas — Usar cronograma ou Calcular"
  - Botão "📄 Usar cronograma do PDF" (verde) → salva parcelas diretamente sem recalcular
  - Função `aplicarCronogramaIAPdf()`: insere parcelas com valor total (amort=valor, juros=0) + CP lançamentos
- **`produtor_id`** incluído no payload de `salvarContrato`
- **`produtores`** carregados da conta no useEffect (`conta_id`)

#### `lib/whatsapp-inserir.ts`
- `inserirContratoFinanceiro`: aceita `credor_nome` (novo) ou `credor` (legado) para retrocompatibilidade

#### `app/api/whatsapp/webhook/route.ts`
- Verifica `extraido.credor_nome` (não mais `extraido.credor`) para detectar extração válida
- `descricao` usa `extraido.credor_nome` como fallback

#### Arquitetura — IA Cédula (Add-on ia_cedula)
→ movido para `docs/claude/arquitetura.md` (Arquitetura — IA Cédula (Add-on ia_cedula)).

---

### Sessão agosto/2026 — Compromissos em Grãos + fix Endividamento PTAX

#### Fix Endividamento — PTAX para contratos USD
- `app/financeiro/endividamento/page.tsx` — contratos USD agora aplicam `fatorCambio = ptax` em saldoDevedor, totalPago, jurosAcumulados e nos buckets N1/N2/N3
- Badge PTAX exibido no cabeçalho da página e no print

#### Arquitetura definitiva — Compromissos em Grãos
→ movido para `docs/claude/arquitetura.md` (Arquitetura definitiva — Compromissos em Grãos).

#### Migration Seção 178 (executada)
- `ALTER TABLE contratos ADD COLUMN is_compra_terra boolean, cct_pagamento_id uuid, is_barter boolean, pedido_compra_id uuid`
- Retroativo: INSERT em `contratos` para `cct_pagamentos` com moeda_parcela em sacas (`tipo='venda'`, `modalidade='fixo'`, `is_compra_terra=true`)
- Retroativo: UPDATE `is_barter=true` em contratos `tipo='barter'` já existentes

#### Arquivos alterados
- `app/contratos/compromissos-graos/page.tsx` ✅ — reescrito como relatório read-only puro:
  - Lê `contratos` WHERE `is_arrendamento OR is_compra_terra OR is_barter`
  - KPI cards totais + KPI por commodity com barra de progresso e valor estimado do saldo
  - Tabela com filtros (status, commodity, origem, safra, busca), total no rodapé, impressão
  - Zero ações — sem botões de baixar, sem novo barter, sem nada
- `app/api/contratos/compra-terra/parcelas/route.ts` — melhorias:
  - OG 2.03.01.001 (COMPRA DE IMÓVEIS RURAIS) agora filtrada por `fazenda_id` — fix da amarração contábil
  - `cct_pagamentos` inseridos individualmente (para capturar IDs)
  - Para parcelas em sacas: gera contrato de grãos automaticamente (`is_compra_terra=true`, `cct_pagamento_id`)
  - DELETE remove contratos de grãos vinculados antes de deletar cct_pagamentos
- `app/compras/page.tsx` — barter: `criarContrato()` agora inclui `is_barter=true`, `pedido_compra_id` e `safra`
- `lib/supabase.ts` — tipo `Contrato` atualizado com `is_compra_terra`, `cct_pagamento_id`, `is_barter`, `pedido_compra_id`

#### Colunas NOT NULL em `contratos` (aprendido na migration)
→ movido para `docs/claude/arquitetura.md` (Colunas NOT NULL em `contratos` (aprendido na migration)).

---

### Sessão setembro/2026 — Correções DRE, App Campo e Unificação Romaneio

#### Correções DRE Agrícola + App Campo (commit 4e5c6d7)
- **Bug DRE zero CPV campo**: `consumir-estoque/route.ts` tinha `safra_id: ciclo_id` (campo errado). DRE filtra `contas_pagar` por `ciclo_id`, então o lançamento nunca aparecia. Corrigido para `ciclo_id: ciclo_id`.
- **DRE exibia "Safrinha"**: `cultLabel = d.ciclo.cultura` retornava o enum (ex: "milho_2"). Corrigido para `d.ciclo.descricao || d.ciclo.cultura` → exibe "MILHO 26/27".
- **App campo auto-sugere ciclo ativo**: plantio, pulverização, adubação e aérea detectam o ciclo com `data_inicio <= hoje <= data_fim` e pré-selecionam automaticamente.
- **CascadeSelector** também auto-seleciona ciclo ativo por data.
- **Movimentações de estoque**: nova coluna "Safra / Ciclo" via JOIN `ciclos(descricao)`. Migration adicionou `ciclo_id` na tabela `movimentacoes_estoque`.
- **DRE mapas de categoria campo**: adicionados mapeamentos "Insumos — Fertilizantes/Defensivos/Sementes" → grupos DRE.

#### Unificação do sistema de Romaneio (commit 23255f4)
- **Problema**: dois sistemas de romaneio coexistiam — botão `+ Romaneio` dentro de cada colheita escrevia em `colheita_romaneios`; botão "Romaneio de Entrada" no cabeçalho escrevia em `romaneios_entrada`. Dados não se comunicavam.
- **Solução**: tudo passa pelo `romaneios_entrada` com `colheita_id` vinculando à colheita de origem.
- **Fluxo dois passos**:
  1. Caminhão chega carregado → "⚖ Registrar Peso Bruto" → `status: "em_pesagem"`, `tara_kg: 0`, sem movimentação de estoque
  2. Caminhão descarrega e retorna vazio → "⚖ Capturar Tara" (botão na expansão ▼) → preenche tara + classificação + depósito → "✓ Confirmar Entrada" → `status: "confirmado"` + `movimentacoes_estoque` criada
- **Expansão ▼** da colheita mostra dois grupos: "Em Pesagem — Aguardando Tara" (laranja) e "Entrada Confirmada" (verde) com total de sacas
- **Tela `/estoque/romaneio-entrada`** virou relatório read-only — botão "+ Novo Romaneio" removido; filtro de status inclui "Em Pesagem"
- **`romaneios_entrada`**: novo campo `colheita_id UUID REFERENCES colheitas(id)`, novo status `"em_pesagem"` (sem CHECK constraint, campo TEXT)
- **`lib/db.ts`**: nova função `listarRomaneiosEntradaDaColheita(colheita_id)`

#### Arquitetura — Romaneio de Colheita Própria
→ movido para `docs/claude/arquitetura.md` (Arquitetura — Romaneio de Colheita Própria).

#### Migration pendente — executar no Supabase SQL Editor
```sql
ALTER TABLE romaneios_entrada
  ADD COLUMN IF NOT EXISTS colheita_id UUID REFERENCES colheitas(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_rom_entrada_colheita ON romaneios_entrada(colheita_id)
  WHERE colheita_id IS NOT NULL;
NOTIFY pgrst, 'reload schema';
```

---

### Sessão setembro/2026 (2) — Auditoria Rotas/Fluxos, Estoque e Reconstrução do LCDPR (commit 64ff53b)

Sessão longa em duas auditorias sequenciais, cada uma executada fase a fase mediante aprovação explícita.

#### Auditoria "Rotas, Fluxos e Desmembramento de Informação" — 13 fases + 2 adendos
- Removidas rotas órfãs `app/configuracoes/nfe` e `app/configuracoes/admin` (duplicavam telas já existentes em `configuracoes/modulos`/`usuarios`)
- `Migração de NF entre Contratos` relinkada para o grupo Comercial (`contratos/migrar-nf`)
- `Folha de Pagamento — Empresa` relinkada para o menu Financeiro → Empresa
- **3 bugs de estoque corrigidos**: duplicação de reprocessamento de NF-entrada; bug sistêmico de backfill duplicando saldo em 116 insumos (6 contas de clientes reais); erro de escala decimal (÷1000) em 3 insumos
- **5 casos de NF-entrada duplicada** corrigidos com impacto financeiro/estoque real; 3 clusters maiores (337 grupos de lançamento, 5 contratos financeiros, 19 contratos) documentados como dívida técnica conhecida, não corrigidos
- **Adendo SIEG**: corrigido bug de sincronização duplicada
- **Adendo financeiro**: auditoria de timestamps suspeitos em tabelas financeiras (parcial)
- **Lição registrada**: Supabase pagina em 1.000 linhas por padrão — pelo menos 2 diagnósticos nesta sessão subestimaram contagens reais até a correção com `.range()` em loop. Qualquer consulta que possa passar de 1.000 linhas precisa de paginação explícita.

#### Auditoria "LCDPR, Fiscal, CFOPs e Operações Gerenciais"
- **Achado central**: o gerador de LCDPR usava um esquema de classificação (`codigo_lcdpr`/`tipo_lcdpr`, ~10 categorias "101"–"299") e um layout de registros (`LC01/LC10/LC20/LC99`) que **não correspondem ao arquivo real** exigido pela Receita Federal. Confirmado lendo por completo o Manual de Preenchimento oficial (Anexo ao Ato Declaratório Executivo COPES nº 1/2020, leiaute 1.3).
- **3 buracos no filtro de elegibilidade** corrigidos em `app/lcdpr/page.tsx`: `vinculo_atividade` nulo tratado como "incluir" (não como excluir — zeraria o LCDPR de todo cliente hoje); lançamentos `natureza: "previsao"` não baixados removidos do filtro; `entidade_contabil` agora exige `=== "pf"` explicitamente
- **Backfill de `entidade_contabil`**: 1.584 lançamentos corrigidos em 19 fazendas PF (medido com paginação correta — a primeira tentativa bateu no limite de 1.000 linhas)
- **Reconstrução completa de `app/lcdpr/page.tsx`**: reescrito do zero para emitir a sequência real de registros — `0000` (abertura), `0010` (forma de apuração), `0030` (dados cadastrais), `0040` (imóveis rurais, 1 por fazenda), `0050` (contas bancárias reais — contas do tipo caixa/trânsito viram os códigos especiais `000`/`999`, sancionados pelo próprio manual), `Q100` (1 por lançamento, com `TIPO_LANC` derivado de `tipo`/`moeda` — só 3 valores possíveis: 1=receita, 2=despesa, 3=adiantamento em produto), `Q200` (resumo mensal, novo), `9999` (identificação do contador + contagem total de linhas)
- **Registro `0045`** (parceiros/condôminos em exploração coletiva) foi deliberadamente **deixado de fora** desta reconstrução — sinalizado na tela quando aplicável, mas não implementado
- Nova aba "Cadastro LCDPR": CAEPF, tipo de exploração e % de participação por fazenda; dados do contador responsável (tabela nova `lcdpr_contador`)
- **Migration Seção 244** (executada e confirmada contra o banco de produção): `fazendas.caepf`, `fazendas.tipo_exploracao`, `fazendas.participacao_lcdpr`, `fazendas.municipio_ibge`, `contas_bancarias.codigo_bacen`, tabela `lcdpr_contador`
- **Fase 2 do roadmap original (migrar `tipo_lcdpr` → `codigo_lcdpr`) tornou-se moot**: o esquema de 10 categorias que ela ia alimentar não existe no arquivo real, então a migração não teria valor
- **Fase 5 (CFOP fragmentado em 4 lugares — `configuracoes/modulos` "Operações Fiscais" não alimenta a NF-e real)** permanece em aberto, aguardando decisão de produto

#### Arquitetura — LCDPR reconstruído (leiaute 1.3)
→ movido para `docs/claude/arquitetura.md` (Arquitetura — LCDPR reconstruído (leiaute 1.3)).

#### `lib/suporte-manual.ts` (Olívia) — atualização profunda
- Seção 21.1 (LCDPR) reescrita por completo para refletir o novo gerador, as novas abas e os códigos especiais 000/999
- 2 novas perguntas frequentes sobre LCDPR (como gerar o arquivo; por que um lançamento aparece com conta "999")

---

### Sessão setembro/2026 (3) — Modelagem do App Campo (projeto novo, separado)

Sessão de modelagem de produto, sem código novo neste repo além de uma migration de suporte
(schema). O trabalho de aplicação em si acontece no repo novo `/Users/ginomigotto/arato-campo`
(git próprio, GitHub `adminRaccolto/arato_campo`, Vercel `arato-campo`) — contexto completo,
decisões e histórico ficam no `CLAUDE.md` desse repo, não duplicados aqui.

#### Decisão de produto
- App Campo (operadores de campo — tratorista/encarregado, não os gestores que já usam o Arato)
  vira produto **separado**: repositório e deploy próprios, mas **compartilhando o mesmo banco
  Supabase**; vendido separadamente (cobrança manual, como o padrão `ia_cedula`), sempre como
  upsell de uma conta Arato já existente; administrado pelo mesmo time Raccolto, em área dedicada
  (`/admin/campo`, a construir)
- Modo offline obrigatório desde a v1 (fila local + PWA + sync idempotente)
- Fluxo de aprovação obrigatório: lançamento do operador não é definitivo até um gestor aprovar
  dentro do Arato principal

#### Achado importante — módulo `app/campo` já existente, mantido intocado
Durante a modelagem, foi descoberto que **já existe um módulo `app/campo` inteiro e funcional**
neste repo (~3.660 linhas: 8 telas de operação, PWA, fila offline via `lib/offline-store.ts`,
sync idempotente via `origem_op_id` da Seção 242) — construído em sessões anteriores
(`app/campo`, `lib/offline-store.ts`, `components/campo/SyncButton.tsx`, `app/api/campo/*`,
`public/sw.js`), mas **nunca usado por nenhum cliente real** (confirmado no banco: 0 perfis com
`role='campo'`, 0 registros sincronizados). Por instrução explícita do dono, **esse módulo
permanece intocado** — o projeto novo (`arato-campo`) é construído em paralelo, sem substituí-lo;
o código existente é usado como referência/ponto de partida (copiado, não linkado) pro projeto
novo. Substituição é decisão futura, condicionada ao projeto novo atender à expectativa.

#### Migration Seção 246 (adicionada, status de execução não confirmado)
- `perfis.produto` (`'arato'`/`'campo'` — conceito **novo**, distinto do `role='campo'` já
  existente usado pelo `app/campo` embutido) + `perfis.fazendas_permitidas uuid[]`
- `status_campo`/`origem_lancamento`/`lancado_por_perfil_id`/`aprovado_por_perfil_id`/`aprovado_em`
  em `plantios`, `pulverizacoes`, `colheitas`, `adubacoes_base`, `correcoes_solo`,
  `romaneios_entrada`, `abastecimentos` — defaults `'aprovado'`/`'arato'` preservam 100% do
  comportamento atual (DRE/Custos/Kardex não mudam de resultado até o App Campo novo existir)
- `origem_op_id` (padrão de idempotência da Seção 242) estendido a `romaneios_entrada` e
  `correcoes_solo`, que tinham ficado de fora daquela migration

---

### Sessão de 17 de setembro de 2026 — App Campo vira self-service em Configurações > Usuários

`/admin/campo` (Raccolto) existia com CRUD completo de operador — o dono percebeu que isso obriga
o cliente a pedir pra Raccolto toda vez que precisa adicionar/editar um operador do App Campo, o
que não escala e não é como o resto do produto funciona. Decisão: **Admin Raccolto cuida só de
assinatura/liberação** (`conta_modulos`, mantido) — gestão de operador (criar, editar, resetar PIN)
passou a ser **self-service**, feita pelo próprio gestor da fazenda dentro do Arato Web, em
Configurações > Usuários e Permissões (`app/configuracoes/usuarios/page.tsx`), no mesmo modal onde
ele já cadastra o resto da equipe — nova seção "Acesso ao App Campo" (toggle + papel Operador/
Gerente Campo), só visível se a conta tiver o módulo habilitado. Só 2 papéis por enquanto
(Apontador, que existia na modelagem original, ficou de fora — pode voltar se precisar).

Mecanismo: continua sendo um perfil paralelo (tabela `perfis`, `produto='campo'`, e-mail sintético +
PIN — não dá pra unificar com o login normal do Arato Web porque são modelos de auth diferentes),
só que agora criado/editado via rota nova `app/api/campo/operador-conta` (self-service, autentica o
chamador com `validateFazendaAccess` + confere `conta_modulos.app_campo.habilitado`) em vez da rota
Raccolto-only `app/api/admin/campo/operador` (mantida, sem UI própria, só como via de suporte). Novo
campo `perfis.usuario_vinculado_id` (migration rascunho no repo `arato-campo`, ainda não aplicada
no momento deste commit) liga o perfil de campo ao registro em `usuarios` que o originou, pra tela
de edição saber se aquela pessoa já tem acesso ao Campo ao reabrir o cadastro. Detalhe completo,
raciocínio e histórico da decisão: `CLAUDE.md` do repo `arato-campo`, seção 7/8.

---

### Sessão de 02 de outubro de 2026 — Documentos Fiscais: as 4 lacunas da NF de Produtos fechadas

Continuação direta da unificação de Documentos Fiscais (Suprimentos → Documentos Fiscais, sessão
de 01/10/2026). O banner "em construção" da tela `/fiscal/documentos` listava 4 funções da NF de
Produtos antiga (`app/compras/nf/page.tsx`) que não tinham sido extraídas pro `ModalNf.tsx` novo:
Devolução de Compra, Reclassificação pós-processamento, Remessa Logística e Ações em Lote. As 4
foram fechadas nesta sessão, uma de cada vez, sempre com a mesma disciplina: extrair a lógica
EXATA da tela antiga (nunca reescrever do zero), rodar `tsc` + `eslint` (checando especificamente
por função extraída mas nunca chamada — bug real encontrado 3x em sessões anteriores) antes de
declarar pronto, e manter a tela antiga 100% intocada como fallback.

- **Reclassificação** (`components/fiscal/ModalNf.tsx`): botão "🏷 Reclassificar" em qualquer NF
  processada — troca Operação Gerencial/Centro de Custo sem tocar em estoque ou financeiro.
- **Remessa Logística**: achado interessante — o código `remessaModal`/`emitirRemessaLogistica` na
  tela antiga era código morto (`abrirRemessa` sem nenhum call site). O fluxo real sempre foi
  `router.push("/fiscal?aba=venda&modo=remessa&nf_entrada_id=X")`, que pré-preenche o wizard de
  Notas de Venda. Botão "🚚 Emitir NF Remessa" no `ModalNf` replica exatamente esse `router.push` —
  não reimplementa o wizard de venda dentro do modal.
- **Ações em Lote**: a única das 4 que não cabia dentro do `ModalNf` (é uma feature de GRID, não de
  wizard de uma NF só). Criado `components/fiscal/ModalProcessarLote.tsx` — componente novo e
  auto-contido que recebe a lista de NFs selecionadas e carrega seu próprio apoio (centros, OGs,
  depósitos, ciclos, pedidos). `app/fiscal/documentos/page.tsx` ganhou checkbox por linha (restrito
  a `tipo_doc === "NF"` — NFS/CT-e nunca tiveram essa ação) e a barra preta de ações (Processar em
  Lote + Imprimir + Limpar seleção), mesmo padrão visual da tela antiga.

Com isso, `/fiscal/documentos` → Notas de Terceiro cobre 100% do que a NF de Produtos antiga fazia.
Única pendência restante da unificação: **CT-e** ainda não tem modal nesta tela (frente separada,
a construir do zero — não é extração, continua em Fretes e Transporte → CT-e por ora).

---

### Sessão de 08 de outubro de 2026 — Cartão de Crédito integrado ao Contas a Pagar

Módulo de Cartões de Crédito (`cartoes_credito`/`faturas_cartao`, criado 03/09/2026) existia isolado
— nunca tinha sido ligado ao fluxo real de CP. Dono trouxe a especificação completa, confirmada
contra o histórico de commits (achado real: o modal de "Novo Lançamento" foi reconstruído fiel ao
legado em 02/10/2026 e deixou essa integração de fora, documentado na própria mensagem do commit).

**Desenho acordado**: lançamento pago no cartão não é saldo em aberto do fornecedor nem dívida já
quitada — "mora" na fatura até ela ser paga de verdade. Por isso, novo status `'cartao'` em
`lancamentos` (Seção 335) — um terceiro estado fora do fluxo normal pendente→baixado:
- some do grid de Contas a Pagar (`lib/financeiro/cp-grid.ts` exclui `status_normalizado === "cartao"`
  incondicionalmente, mesmo sem filtro nenhum marcado)
- não movimenta conta bancária/conciliação agora
- ainda conta pro DRE normalmente, pela OG/ciclo do lançamento original, na data da compra —
  regime de competência não muda, só o de caixa fica represado

**"Pagar Fatura"** (Financeiro → Cartões de Crédito, só em fatura Fechada) é o único evento que move
dinheiro de verdade — gera UM lançamento consolidado já baixado (mesmo padrão já usado no Borderô:
um título agregando vários itens por trás), com `origem_lancamento: 'cartao_fatura'`. Os lançamentos
individuais continuam intocados, servindo de detalhe/auditoria.

Fatura fecha sozinha quando a data de fechamento passa — checado ao abrir a tela de Cartões
(`autoFecharFaturasVencidas`), sem cron.

**Arquivos**: `lib/db.ts` (`criarLancamentoNoCartao`, `pagarFaturaCartao`, `autoFecharFaturasVencidas`,
`vincularLancamentoFatura` limpo do RPC morto), `app/financeiro/pagar/page.tsx` (seletor de cartão
condicional à Forma de Pagamento), `app/financeiro/cartoes/page.tsx` (botão Pagar Fatura + modal),
`lib/financeiro/cp-grid.ts`, `lib/supabase.ts` (`Lancamento.status` + `origem_lancamento` ampliados).

**Migration pendente — Seção 335**: precisa ser executada no Supabase SQL Editor antes de usar esse
fluxo em produção (amplia os `CHECK` constraints de `lancamentos.status` e `.origem_lancamento`).

**Deliberadamente fora desta sessão** (extensões futuras mencionadas pelo dono, não pedidas ainda):
- NF de Produtos: selecionar Cartão de Crédito como forma de pagamento na NF e pular a criação do
  CP normal, alimentando a fatura direto (hoje a NF nem tem essa opção no dropdown).
- Conciliação bancária do cartão: hoje é só uma comparação na tela (`app/financeiro/cartoes/page.tsx`
  aba Conciliação) — nada é persistido, perde tudo ao sair da aba. Precisaria de tabela própria.
- Suporte a Cartão de Crédito no lado Empresa do modal de CP (`empresa_lancamentos` não tem
  `cartao_id`/`fatura_cartao_id` no schema — ficou de fora, só o lado Produtor foi integrado).

---

### Sessão de 21 de outubro de 2026 — Previsão de Gastos (Previsto × Realizado)

Módulo novo `app/financeiro/previsoes/page.tsx` (Financeiro → Previsão de Gastos), API `app/api/financeiro/previsoes/route.ts`,
regras puras `lib/financeiro/previsoes.ts` (+ testes) e operações de banco `lib/financeiro/previsoes-server.ts`.
Migration **Seção 352** (`previsoes_gasto`, `previsoes_gasto_consumos`, `previsoes_config`, `lancamentos.previsao_gasto_id`,
origem `'previsao'` no CHECK de `lancamentos.origem_lancamento`).

#### Arquitetura — Previsão de Gastos
→ movido para `docs/claude/arquitetura.md` (Arquitetura — Previsão de Gastos).

---

### Sessão de 08 de dezembro de 2026 — Alíquotas IBS/CBS definitivas

Pedido do dono: trocar as alíquotas especuladas de IBS/CBS pelas definitivas. Decisões dele: tabela nacional única
(editada pela Raccolto) e CBS 2027 = 11,2% (referência TCU 11,3% − 0,1; aguardando resolução do Senado, prevista até 15/12/2026).
Antes: NF-e e CT-e fixavam 0,1/0/0,9 em 2026 e, de 2027 em diante, liam o NCM / a config do CT-e (os 269 NCMs tinham os valores
de 2026 — a NF-e de 2027 sairia com CBS 0,9%). Simulador `/ibs` tinha CBS 7,6–8,8%, insumos e máquinas com "alíquota zero".
Feito: Seção 476, `lib/fiscal/ibs-cbs-aliquotas.ts` (+ testes), `app/admin/ibs-cbs`, NF-e/CT-e ligados à tabela, Parâmetros
mostrando a alíquota nacional (só leitura), simulador corrigido. Ver `arquitetura.md` (Alíquotas IBS/CBS).

### Sessão de 08 de dezembro de 2026 — Vencimentos de CAR, CCIR, ITR e NIRF no Início

Pedido do dono: vencimentos dos documentos rurais na tela de resumo (Início). Entraram no Quadro de Avisos já existente
(`components/painel/QuadroAvisos.tsx`, mesma régua das CND: vencido / 15 / 30 dias), regras em `lib/fazendas/documentos-rurais.ts`
(+ testes): CAR/NIRF cancelados fora, ITR pago fora, CCIR só do exercício mais recente; sem data → contador no rodapé.
NIRF não tinha vencimento: **Seção 477** (`fazenda_nirfs.vencimento`) + campo na aba NIRF de Cadastros → Fazendas
(o salvar só envia o campo quando foi preenchido, para não quebrar antes da migration).

### Sessão de 09 de dezembro de 2026 — Adiantamento a fornecedor por conta_id

Dono: "os adiantamentos de fornecedor estão ficando vinculados à fazenda em vez de cliente". A tabela só tinha fazenda_id;
a tela já somava as fazendas da conta, mas o aviso da NF (`AvisoAdiantamentoFornecedor`) filtrava pela fazenda da NF, a RLS
era por fazenda e o pedido tinha de ser da mesma fazenda. Seção 478 (conta_id + gatilho + backfill de 22 adiantamentos e
10 aplicações, funções e RLS por conta); código com fallback por fazenda enquanto a seção não roda.


### Sessão de 10 de dezembro de 2026 — Pedido de compra volta de Entregue após estorno da NF

Dono: pedido continuava Entregue com a NF estornada. O estorno já desligava e recalculava; o furo era salvar de novo a NF
pendente (religava o pedido sem recalcular — caso 207556). `criarNfEntrada`/`atualizarNfEntrada` (`lib/db.ts`) agora
recalculam o pedido antigo e o novo sempre que a NF é ligada, trocada, desligada ou volta a pendente; NF ligada ainda não
processada mantém as entregas manuais (`decidirEntregaPedido`). Dados: 207556 (Habio/SIPCAM) e PNH007 (Ogliari/CJ Selecta)
ficaram Entregue/Parcial só com NF pendente — backup em `backup/pedidos-207556-PNH007-2026-12-10.json`, corrigidos em 11/12 com aprovação do dono (recalcularEntregaPedido: entregue 0, status Aprovado).
Outros 4 divergentes (29435, 519, 499, 77160) são quantidade de NF × pedido, caso a caso.

### Sessão de 10 de dezembro de 2026 — Bot IA — WhatsApp para a Gestão Arato

Dono: a configuração do Bot ficava em Configurações (seção Raccolto) dentro de cada cliente. A tela é global — uma instância
Evolution, uma chave de IA, lista de usuários de todos os clientes — então foi para `app/admin/bot-whatsapp` (item na faixa
"Sistema" da Gestão Arato); `/configuracoes/bot` só redireciona. Dono pediu mover **só o Bot**: Log do Sistema e Manual do
Proprietário continuam também em Configurações.

### Sessão de 11 de dezembro de 2026 — Relatório das aulas (Bloco 2): gravação, campos e limpeza

Relatório colado pelo dono (gravação das aulas na conta Raccolto). Feito:
- **Seção 479** — `monitoramento_pragas`, `recomendacoes`, `tratamento_sementes`, `tratamento_receitas` e filhas no padrão
  da Seção 403. Não deu para confirmar a regra viva (teste com login do usuário foi bloqueado pelo classificador de
  permissões); a seção apaga todas as regras dessas tabelas e cria a padrão, então resolve qualquer que seja a antiga.
- Pluviometria: Fonte virou lista com os valores do CHECK; erro do insert aparece na janela; botão Excluir.
- Tratamento de Sementes: `TabelaProdutos` (componente definido dentro da página) passou a ser chamado como função — como
  tag remontava a cada tecla e o InputNumerico perdia o foco ("200" → "2,000"); campo Fazenda na Nova Ordem.
- Colheita: Produto só com grãos cadastrados, sugerido pelo ciclo / grão único (lista Padrão saiu do seletor).
- Cadastros: bomba com "Bomba ativa" + mensagem quando a exclusão falha; ano da máquina sem milhar; conta bancária com
  confirmarAcao; ano safra valida ano 2000–2100 e fim > início.
- Automações: sem textos técnicos; bloco de e-mail (não salvava nada) e de variáveis de ambiente removidos; horários certos.
- Dados (pedido no relatório): 2 leituras de chuva de teste apagadas e Safra 2030/2031 da conta Raccolto com início
  0001-08-01 → 2030-08-01. Backup: `backup/limpeza-raccolto-chuva-safra-2026-12-11.json`.
Não feito: card do ponto de equilíbrio no layout 2 (frente de layouts do dono); chave SIEG da conta demo (credencial).

### Sessão de 11 de dezembro de 2026 — MDF-e pelo produtor pessoa física

Dono: produtor PF manifesta a carga e o sistema só aceitava empresa. O builder e o certificado (fiscal_pf_) já aceitavam
CPF; travavam a lista de Parâmetros → MDF-e, o seletor da tela e os dados do emitente. Feito:
- Parâmetros → MDF-e lista produtores (um por CPF) com `mdfe_emp_<cpf>` (mesma chave das empresas) e `carga_propria`
  fixo "true"; sem RNTRC/seguro.
- Tela do MDF-e: seletor com optgroup "Produtores — carga própria" (valor `pf:<cpf>`; `mdfes.emitente_id` tem FK para
  empresas, então o produtor grava só `emitente_cnpj`/`emitente_razao_social`). Sem CT-e e com NF-e do mesmo CPF
  configurado, o emitente é derivado (`emitenteAutoPf`, sem efeito).
- `lib/mdfe/index.ts`: auto-emitente pelas chaves das NF-e (`lib/mdfe/emitente-pf.ts`) só se o CPF tiver parâmetros de
  MDF-e (não muda quem já usava a empresa da conta); IE via `selecionarInscricaoFiscal` (IE gravada em
  `notas_fiscais.dados_nf_json.emit_ie` → fazenda do MDF-e → única) + `aplicarInscricaoFiscal`; tpEmit 2 forçado p/ CPF;
  grava o emitente automático no MDF-e antes de transmitir (DAMDFE).
- Descarga só com NF-e (antes falhava sempre — vinha só do CT-e): informado na tela (`documentos[].descarga_ibge`) →
  `<entrega>`/`<enderDest>` do XML no Storage (`lib/mdfe/descarga-nfe.ts`) → `dest_cidade/dest_uf` + `ibgeDoMunicipio`.
- Não testado na SEFAZ: primeiro MDF-e de produtor deve ir em homologação.

### Sessão de 11 de dezembro de 2026 — Abastecimentos, saldo inicial por fazenda e operador sem e-mail

Relatório de aula (conta Raccolto):
- Abastecimento de Máquinas mostrava "0 registros" com o lançamento gravado (o de hoje estava no banco, Boa Esperança,
  e a mesma consulta com service_role trazia). A gravação já ia pelo servidor (`abastecimento-acao`) por causa de RLS
  com sessão vencida; a leitura ficava no navegador e voltava vazia sem erro. Nova rota
  `app/api/estoque/abastecimentos-lista` (exigirAcessoFazendas + `buscarAbastecimentos`), usada pela tela.
- Saldo inicial do cadastro do item caía na fazenda do contexto (Raccolto) mesmo com depósito da Boa Esperança →
  Adubo/Calcário/Herbicida/Semente negativos lá. Seção 480: gatilho usa a fazenda do depósito e acerta as 4 entradas
  (todas da conta Raccolto; backup `backup/estoque-inicial-fazenda-deposito-2026-12-11.json`). Cadastros: depósito com
  "· Fazenda" e campo "Fazenda do saldo inicial" quando há mais de uma fazenda e não há depósito (sempre no combustível).
  Diesel S10 Exemplo (sem depósito, 10.000 L na Raccolto) não foi mexido: não há como saber a fazenda.
- Janela de movimentação/ajuste do estoque: rodapé Operador só com o nome (sem e-mail; sem nome → "Usuário conectado").

### Sessão de 11 de dezembro de 2026 — Notas de Fornecedores: nota pendente pela lista (Aula 24)

Relatório: "Próximo: Itens →" gravou duas NF nº 1234 (Agro Insumos Exemplo, R$ 6.500, pedido #645) e a lista não abria
nem excluía nota pendente. Conferido: sem itens, sem CP, sem previsão (a chamada de previsões ao abrir a ficha é só a
leitura das abertas; consumo só ao processar). O título de R$ 6.500 do dia é o do próprio pedido #645. Os 2 rascunhos
foram apagados a pedido (backup `backup/nf-rascunhos-1234-raccolto-2026-12-11.json`); pedido segue Aprovado.
- Lista (`app/fiscal/documentos`): duplo clique abre; barra de seleção com Abrir (1 marcada) e 🗑 Excluir pendente;
  resumo da pendente com 🗑 Excluir rascunho (rota `/api/compras/excluir-nf`, que recalcula a entrega do pedido).
  O clique simples já abria o resumo no código; não reproduzi o "nada acontece" (sem login de teste) — o duplo clique e a
  barra não dependem do resumo.
- Duplicidade (ModalNf): fornecedor sem CNPJ pulava a conferência; agora compara por `pessoa_id` + número + série.
- Parcelamento: Seção 481 leva `forma_pagamento` para `rel_documentos_fiscais`; sem duplicatas no XML, a lista mostra
  a forma lançada. CNPJ da AGB na lista: é a coluna Emitente, comportamento normal (dono borra nas gravações).
- Continuação (mesmo dia): mais 2 rascunhos nº 1234 (12h17, antes do deploy das 12h34 — duplicidade e Parcelamento
  ainda eram a versão antiga). Apagados (backup `...-2026-12-11-b.json`; sem itens; pedido #645 Aprovado).
  Causa do "🗑 Excluir confirma e a nota fica": `/api/compras/excluir-nf` apagava com `.eq("fazenda_id", <fazenda do
  contexto>)`; NF na Boa Esperança com a Raccolto ativa → 0 linhas, resposta ok. Pior em NF processada: estoque e
  títulos desfeitos antes e a NF ficava "processada". Agora apaga por id (acesso pela fazenda da NF) e falha se 0 linhas;
  sem a 2ª confirmação genérica (cancelar fechava a ficha como se excluísse). Auditoria: nenhuma NF processada com
  título apagado (6 sem itens/título são da LUFT, sem título desde a origem). Lista: Abrir e 🗑 na coluna Status.
  Clique simples na linha "não faz nada" não reproduzido (sem sessão de navegador).
  Anotados no relatório, não feitos: itens do pedido não vêm para o passo 2; Valor Unitário junta com o conteúdo
  ("20.032,50"); "Consumir previsão" lista salários com nome de funcionário.
- Terceira rodada (mesmo dia): excluir dava HTTP 500 "column pendencias_fiscais.nf_entrada_id does not exist". A tabela
  nunca teve essa coluna; o filtro era engolido até 907eb8cb (14/10, falharSeErro) e desde então derrubava toda exclusão
  de NF pela rota — depois de já desfazer estoque e títulos. Removido. Auditoria: 330 NFs processadas sem lancamento_id,
  nenhuma com item de insumo sem movimentação → nenhuma ficou pela metade. Itens do pedido: o vínculo nunca trazia
  linhas (só fornecedor/safra/vencimento; as linhas eram só para conferir associação de XML). Agora "Próximo: Itens →"
  em nota sem itens com pedido preenche as linhas com saldo (pedida − cancelada − entregue), insumo, pedido_item_id e
  preço líquido de desconto. Rascunho nº 1234 de 16h17 UTC (04a93eaa) ficou para o dono excluir pela 🗑 após o deploy.
- Quarta rodada: "itens do pedido continuam não vindo". NF 5afa7990 criada 18h07 UTC, deploy pronto ~18h02; o item foi
  digitado à mão ("HERBICIDA EXEMPLO 480") e a nota processada (pedido #645 agora entregue 200/200). Código do
  preenchimento conferido (nenhum efeito sobrescreve os itens depois); causa mais provável: aba aberta antes do deploy
  com o JS antigo. Não reproduzido em navegador. Acrescentada faixa azul no passo 2 com o resultado (n linhas trazidas /
  pedido sem saldo / sem itens / falha de leitura) para o próximo teste dizer o que aconteceu. A exclusão (🗑) funcionou:
  o rascunho 04a93eaa saiu.

### Sessão de 11 de dezembro de 2026 — Baixar XML das NF-e de fornecedores

Pedido do dono: baixar o XML das NF-e no grid de Notas de Fornecedores. Rota nova `POST /api/fiscal/xml-nf-entrada`
`{ids}` (exigirAcessoRegistros + service_role): xml_content da NF, senão Storage (`xml_storage_path`,
`nfs-sieg/{fazenda}/{chave}.xml`, `{fazenda}/nfe_entradas/{chave}.xml`). 1 nota → .xml (nome = chave); várias → .zip
(adm-zip) com SEM-XML.txt das sem arquivo; até 500 por vez. Grid: botão XML na coluna Status (NF com chave de 44
dígitos; coluna 150 → 190 px) e ⬇ XML na barra de seleção. Conferido no banco: as 40 NFs mais recentes com chave têm o
XML no Storage (nenhuma com xml_content).

### Sessão de 11 de dezembro de 2026 — Valor Unitário da NF juntava os números

Relato da Aula 24: o Valor Unitário do passo 2 "já vem com conteúdo e junta com o que se digita" ("20.032,50"). Causa:
`InputMonetario` é máscara de caixa registradora (dígitos entram pela direita, vírgula ignorada) e com `decimais={5}`
qualquer conteúdo no campo vira prefixo do que se digita. ModalNf: os 4 campos de valor unitário passaram para
`InputNumerico decimais={5}` (digitação natural, esquerda→direita, vírgula respeitada). `InputMonetario` e
`InputNumerico` (todo o sistema) selecionam o conteúdo ao receber foco (mouseup seguinte ignorado uma vez, senão o
Chrome/Safari desfaz a seleção) — digitar substitui. Não testado em navegador.

### Sessão de 11 de dezembro de 2026 — Kardex, saldo por depósito e custo na transferência (banco de dúvidas 49–52)

Diagnóstico (conta Raccolto, só leitura) aprovado pelo dono; aplicado:
- 49 Kardex: `app/estoque/kardex` travava saldo em 0 (Math.max/min) e valia a saída a R$ 0 — Herbicida: saída 200 L em
  05/11, saldo inicial 200 L em 10/12, NF 200 L em 11/12 → Kardex 400 × Posição 200. Agora saldo negativo permitido,
  saída sem saldo vale `custo_unitario_na_baixa`; consultas paginadas (`.range` + `order("id")`). Saldo inicial do
  cadastro saía com `current_date`: Cadastros pergunta "Data do saldo inicial" e, se ≠ hoje, a rota nova
  `/api/estoque/data-saldo-inicial` corrige a data da entrada `estoque_inicial` (sem coluna nova no banco).
- 50 Depósito: as operações gravam saída sem `deposito_id` (946 no sistema: 195 com depósito do item na mesma fazenda,
  516 com depósito em outra fazenda, 235 item sem depósito). Seção 484: gatilho BEFORE INSERT
  `trg_mov_estoque_deposito_do_item` (saída e `estorno%` sem depósito → depósito do item, se da mesma fazenda).
  Só daqui em diante — backfill das 195 fica para decisão do dono (adiado em 04/11).
- 51 Custo: transferência usava só `insumos.custo_medio`; item com saldo inicial pelo cadastro não tem custo médio
  (89 no sistema). Tela usa custo médio || valor do cadastro e grava esse custo no item quando em branco; Seção 484
  faz o gatilho do saldo inicial gravar `custo_medio` vazio = `valor_unitario`.
- 52 (transferência só mexe no estoque ao emitir NF): comportamento previsto, documentado na Olívia.


### Sessão de 11 de dezembro de 2026 — Reteste 50/51 (depósito e custo na transferência)

Reteste: "Neste depósito" da Semente de Soja Exemplo continua 144.000 kg e o custo "vem vazio". Banco: a saída de
72.000 kg (mov 7c149c7d, criada 11/12 01:03 UTC) é anterior ao gatilho da Seção 484 e tem `deposito_id` nulo — só o
backfill das saídas antigas resolve (aguarda dono). Custo: o valor aparecia apenas como placeholder cinza no campo
(o item da TRF-019656 até gravou custo 6). `updateItem` agora preenche `custo_unitario` com custo médio || valor do
cadastro ao escolher o item.

### Sessão de 11 de dezembro de 2026 — Backfill do depósito nas baixas antigas (aprovado pelo dono)

Prévia: 199 movimentos sem `deposito_id` com depósito do item (`deposito_id ?? deposito_padrao_id`) na mesma fazenda
(195 saídas + 4 estornos). Em 17 dos 31 pares item×depósito o saldo do depósito ficaria negativo (item só tem saída
naquela fazenda/depósito — quase todos Ogliari: TOPINAM, Dual Gold, FIX OIL, GUNTER PRO…) → ficaram de fora (130
movimentos). Aplicado só nos 14 pares que ficam ≥ 0: 69 movimentos (Raccolto 4, DEMO 50, Ogliari 15), UPDATE
`deposito_id` com guarda `deposito_id IS NULL`; 69/69. Conferência: Semente de Soja Exemplo no Barracão = 74.000 kg.
Prévia `relatorios/backfill-deposito-saidas-2026-12-11.xlsx`; backup `backup/mov_estoque_deposito_backfill_2026-12-11.json`
(desfazer = `deposito_id = null` nesses ids).

### Sessão de 11 de dezembro de 2026 — Regras de Classificação passam a valer (pré-lançamento)

Pergunta do dono: a regra de classificação funciona? Diagnóstico: 169 regras, 0 aplicações. Só `/api/cron/sieg-sync`
(painel antigo `nf_importadas_sieg`, 0 notas, nenhuma config ativa) lia `regras_classificacao_nf` — e comparava NCM por
igualdade ("3808.93" ≠ "38089329"). A importação real (`/api/cron/sieg-auto` → `/api/integracoes/sieg-sync`, 1.217 NFs/mês
em `nf_entradas`) não usava regra; o ModalNf lia a tabela `regras_classificacao`, que não existe (erro engolido).
Decisões do dono: sem "aprender sozinho" (vale o seletor explícito); centro de custo na regra; ano-safra/ciclo sempre
manuais (apropriação direta sugere o vigente, com confirmação); tudo fica em pré-lançamento — nada processa sozinho.
Feito: `lib/fiscal/regras-classificacao.ts` (+ teste) — regra mais específica (CNPJ > descrição > NCM por prefixo),
preenchimento (insumo → estoque; só CC → direto), OG da nota, "guardar como regra". sieg-sync aplica no insert dos
itens (regras de todas as fazendas da conta; insumo/CC validados; CC só quando a nota inteira é direta →
`tipo_entrada = custo_direto`; contador `qtd_aplicacoes`). ModalNf: efeito aplica nos itens vazios (nota nova e
pendente aberta), aviso azul, checkbox "Guardar como regra" ao processar. Documentos: selo "Pré-lançada" (itens com
insumo ou direto+CC). Tela de regras: insumo/CC em NF Produto, textos. Automações: card do SIEG real (pausar =
`config.pausado` respeitado pelo sieg-auto), card/modal antigos removidos; cron `sieg-sync` fora do vercel.json.
Simulação (só leitura, 300 NFs pendentes do SIEG, 902 itens): 71 batem por NCM, 0 preenchidos — as regras atuais
só têm categoria; o ganho vem das regras com insumo (Guardar como regra). Tela antiga /compras/nf não mexida. NFS-e
não recebe regras (fica para depois). Não testado em navegador.

### Sessão de 11 de dezembro de 2026 — Relatório da aula: CFOP 5.101, destinatário, preço 4 casas, ciclo, fornecedor, compra de terra

- **5.101 com duas operações:** 8 de 9 fazendas têm os dois presets (Venda para Industrialização e Venda com Fixação —
  Mercado a Termo, mesma CST 051, textos diferentes) — cadastro correto. No faturamento por contrato
  (`preencherDoContrato`), depois do `ieAlvo`, carrega as operações ativas do CFOP (vigência, preferindo a fazenda
  ativa) e, se houver mais de uma, escolhe pela modalidade: a_fixar/barter → nome com fixação/a fixar/a termo; fixo → a
  outra. Só grava `operacaoFiscalId` quando sobra exatamente uma. Venda avulsa continua exigindo a escolha.
- **Destinatário em branco:** o comprador do CTR-2026/006 (Trading Exemplo S.A.) não tem CNPJ, IE nem endereço no
  cadastro. Agora o comprador é buscado no banco quando não está na lista, e o aviso `avisoDestinatario` diz o que falta
  (abaixo da referência do contrato e na aba Destinatário). O seletor de cliente mostra a pessoa atual.
- **Preço com 4 casas:** `InputMonetario decimais={4}` (máscara de caixa registradora) trocado por `InputNumerico` no
  item do contrato, no aditivo, na cotação do dólar do CP/CR e no contrato financeiro.
- **Contrato sem ciclo:** ao salvar contrato que não é de compra, `ciclo_id` = o do formulário, ou o único ciclo da
  mesma cultura base no ano-safra, ou o único dessa cultura na fazenda do contrato. Vai no payload e no
  `/api/contratos/confirmar`.
- **Fornecedor duplicado pelo XML:** o vínculo era só por CNPJ; o cadastro manual sem CNPJ não batia e "Cadastro
  Fornecedor" criou outro. ModalNf agora liga ao único cadastro sem documento com nome normalizado igual e grava o CNPJ.
- **Compra de terra:** `safraCicloDaParcela` dá a cada parcela o ano-safra cujo período contém o vencimento (e o ciclo
  da mesma cultura, se único); fallback = ano-safra do contrato.
- Dados de teste da Raccolto não corrigidos (aguardam o dono): fornecedores f81ba71c/0a6d4a1a duplicados, cadastro da
  Trading sem CNPJ/IE/endereço, CTR-2026/006 sem ciclo e compra de terra 3c57465a com parcelas na mesma safra.

### Sessão de 11 de dezembro de 2026 — Padrões Arato com função real

Dono: "na prática o padrão é inútil" (169 regras só com categoria, 2 contas, 0 aplicações; histórico de
fornecedor+descrição→insumo preencheria só 26 de 902 linhas pendentes). Aprovado fazer: (1) categoria define o tipo da
nota e ordena a busca do insumo; (2) a tela explicar isso. `lib/fiscal/regras-classificacao.ts`:
`tipoDaNotaPelaCategoria` (todos os itens combustível pela regra E pelo NCM — 2710.19.2x, 2710.12, 2207.10/20, 3826 —
ou todos peças; só CFOP de compra comum 1/2/5/6 101/102, 402–405, 652/653/655/656, 5/6667), `insumoDaCategoria`,
`CATEGORIAS_INSUMO_DA_REGRA` (+ 2 testes). sieg-sync grava `tipo_entrada` combustivel/pecas quando não é direta (conta
aplicação). ModalNf: no efeito das regras, nota sem tipo gravado e em Insumos → `e_combustivel` ou `tipo = "pecas"`
com aviso; `opcoesInsumoDoItem` agrupa "Sugeridos pela regra — X" / "Demais itens do catálogo" nos dois seletores de
insumo (SelectBusca com group: todas as opções precisam de grupo, senão as sem grupo somem). Tela de regras: textos;
preset diesel 2710.19 → 2710.19.2 e novo 2710.19.3 Óleos Lubrificantes (pecas). Regras já gravadas com 2710.19 não
foram alteradas (a trava por NCM cobre). Também corrigidos 2 caminhos da Olívia do commit anterior (teste mapa-menu).

### Sessão de 11 de dezembro de 2026 — Banco de Dúvidas 59–62 (aula)

- **59 Mensagens sem caminho:** caminhos aproximados ("Parâmetros → Fiscal", "Cadastros → Pessoas/Produtores/Empresas",
  "Cadastros → Produtos Agrícolas/Insumos") trocados pelos reais do `lib/navigation.ts` em 56 pontos (lib/nfe, lib/mdfe,
  lib/cte, api/fiscal, faturamento, Painel, Remessas, Retornos, EmissaoNfe, RemessasMaquinas, ncm-*); mensagens sem
  caminho (IE do emitente, titular da IE, IBGE do destinatário no faturamento) ganharam o caminho.
- **60 Preencher do Cadastro:** pedia "Salvar?" com a tela vazia e gravava vazio por cima (empresa 98.765.432/0001-98 da
  Raccolto não tem endereço; o produtor de mesmo CNPJ tem). Agora mostra na tela, depois confirma (lista o que falta e onde
  completar); só campos não vazios; endereço do outro cadastro de mesmo documento; grava `municipio` (campo da tela) e
  `municipio_nome` (o que a emissão lê) e IBGE pelo CEP.
- **61 Origem "manual":** Painel mostrava só `nota.auto`; nota com `dados_nf_json.contrato_id/contrato_numero` agora
  mostra "⟳ contrato CTR-…" (tooltip com romaneio).
- **62 Ambiente SEFAZ da Raccolto:** `fiscal_global` (fazenda 5cb6e014) está `producao` desde 08/07/2026 e sobrepõe o
  emitente (homologação). Aprovado pelo dono e aplicado em 11/12: `config.ambiente = homologacao` (guarda: só se estava
  `producao`); backup `backup/raccolto_fiscal_global_ambiente_2026-12-11.json`. Conta Raccolto toda em Homologação.

### Sessão de 11 de dezembro de 2026 — Expedição de Grãos como tela única

Dono: Venda por Contrato "ridiculamente incompleto", três caminhos para a mesma carga (Contratos → romaneio → faturar;
Expedição; Documentos Fiscais) "absurdamente confuso". Diagnóstico: duas fichas do caminhão (`cargas_expedicao` × `romaneios`),
NF não voltava à carga, saldo contava romaneios duas vezes, transbordo ia para a venda, correção de peso só marcava texto.
Aprovado: Expedição como tela única, em cima do romaneio de saída.
- Achados no banco: `romaneios.is_peso_estimado` e `nfe_serie` não existem (Seção 123 nunca rodou) → romaneio com "Peso
  Estimado" não salvava e as três gravações NF→romaneio falhavam. Seção 485: `is_peso_estimado`, `nfe_serie`, `rota` (CHECK).
  O modal grava sem essas colunas enquanto a seção não roda (aviso).
- Novos: `lib/contratos/romaneio-nota.ts`, `lib/contratos/classificacao-graos.ts`, `lib/expedicao/etapas.ts` (+5 testes),
  `components/expedicao/ModalRomaneioSaida.tsx` (portado de `app/contratos/page.tsx`: pesagem/balança, peso estimado,
  classificação, CR, adiantamento FIFO, NF aproximada + complementar; novos rota, transportadora, veículo, motorista, data).
- `app/expedicao/page.tsx` reescrita: abas Cargas / Contratos a entregar, quadros por etapa, botão do próximo passo,
  quadro de NF aproximada sem romaneio ("Registrar romaneio do destino"), excluir só sem NF, cargas antigas só consulta.
- Contratos: modal de romaneio, `gerarRomaneio`, `abrirEditarRomaneio` e cópias da classificação removidos; botões levam à
  Expedição. Faturamento: `?remessa_romaneio=` e "+ Nova venda (na Expedição)" no modo contrato.
- Pendente com o dono: rodar Seção 485. Decidido 12/12: as 3 cargas antigas de `cargas_expedicao` ficam só como consulta (não migrar).

### Sessão de 12 de dezembro de 2026 — Cadastros sumido em 10 clientes
Relato: no José Pirani (e outros) o menu Cadastros só mostrava Fazendas e Talhões e Máquinas e Veículos.
Causa: em 11/12 às 16h22 (MT) a composição dos pacotes (`gestao_editar_composicao_planos`, chamada pelo sistema de
gestão via `/api/gestao/v1/catalogo`) gravou `cadastros=false` e `empresas=false` nos três pacotes (e `automacoes=false`
em Essencial e Gestão) e espalhou em `conta_modulos` com motivo "Composição do pacote". Itens com `moduleId: "cadastros"`
sumiram; Fazendas (`propriedades`) e Máquinas (`maquinas`) ficaram. Ogliari escapou por ter chave manual `true`.
- `lib/modulos.ts`: Cadastros `contratavel: false` + `ehModuloBase()`; `AuthProvider.podeAcessarPlano` libera módulo base
  antes de ler `conta_modulos`. A composição não aceita mais `cadastros` (fora de `RECURSOS_EDITAVEIS`).
- Seção 486: backup + apaga as 18 chaves "Composição do pacote" de cadastros/empresas e tira as duas da composição.
- Teste novo em `lib/modulos.test.ts`.
- Seção 486 executada e conferida em 12/12: nenhuma chave "Composição do pacote" de cadastros/empresas restou (backup 18), composição só com automacoes=false em Essencial/Gestão; o único Empresas desligado é o manual do Habio (25/08), que fica.
  Automações fora de Essencial/Gestão: o dono decidiu deixar desligado (12/12), não religar.

### Sessão de 12 de dezembro de 2026 — Banco de Dúvidas 68–69 (aula de Contas a Pagar)
- 68: a janela de baixa do CP e do CR mostrava "Rota: /api/... (mesma da tela real)" — removido.
- 69: o filtro Produtor do CP/CR sumia ao recarregar. Novo `lib/ui/filtro-salvo.ts` (`useFiltroSalvo`): guarda no
  localStorage por tela e por cliente (`arato:filtro:<tela>:<filtro>:<conta>`); produtor salvo que não tem título no
  período continua listado no seletor para não filtrar "às escondidas". Teste `lib/ui/filtro-salvo.test.ts`.
- Folha de teste do produtor TESTE (conta Raccolto) com nomes de pessoas reais aparecia no CP sem filtro. O dono aprovou
  apagar tudo do produtor: Seção 487 (backup em `backup_produtor_teste_20261212`, prévia, exclusão numa transação só) —
  14 títulos, 2 folhas, 5 funcionários, 12 previsões, 1 adiantamento, 1 contrato financeiro de teste e o produtor.
  Executada em 12/12 às 13:39 UTC: backup com 102 linhas (bate com a prévia) e nenhuma delas restou nas tabelas de origem.
  O erro "relation t_lanc does not exist" que o editor mostrou deve ter vindo de rodar de novo só um trecho, já sem as tabelas
  temporárias; não afetou nada.

### Sessão de 12 de dezembro de 2026 — Aula 37 (recebimento no CR) e títulos órfãos de carga
- Título 64090 (R$ 15.000, José Antônio Ribeiro) baixado e certo no banco (conta BANCO DO BRASIL), mas sumia de todas as abas do CR.
  Causa: o CR abria em "Em aberto" e mandava o status (e a origem) para a consulta; as abas só refiltram em memória, então o título
  recém-baixado não voltava até clicar Atualizar. Status e origem saíram da consulta, como no CP; guarda em `guarda-telas.test.ts`.
- "Não achei os R$ 15.000 na Tesouraria nem na Conciliação": a Tesouraria lista só lançamentos `origem_lancamento = 'tesouraria'` e a
  Conciliação compara com extrato importado. Para conferir o saldo: Posição Bancária ou Fluxo de Caixa Realizado (Olívia atualizada).
- Excluir carga deixava o CR "Receita Grãos (ROM-…)" órfão (Aula 35, título 64086 — já excluído pela tela às 14:45 UTC).
  `DELETE /api/romaneios` agora apaga o título intocado junto e recusa se houver recebimento/borderô/conciliação/adiantamento abatido.
- Levantamento dos títulos órfãos (pedido do dono, 12/12), nada alterado:
  - Ogliari / CJ Selecta: 19828, 19852, 19853 (R$ 61.124,84) — 3 cargas ROM-0001 criadas e apagadas em minutos em 03/09 no contrato
    barter BRT-2026-085877, que segue com 0 sc entregue. Sobras puras.
  - Ogliari / BRF: 1799 (R$ 3.559,97, carga do CTR-2026/131) e 1801 (R$ 720.000, Pedido de Venda do CTR-2026/132): os contratos
    131/132 foram apagados em 25/09 e refeitos como 152/153, que têm os próprios títulos (23928/23929). 1801 duplica o 23929.
  - Varredura no sistema todo achou mais 2 Pedidos de Venda de contrato apagado: Flávio 18595 (R$ 1.357.104, BRT-2026-FF1D34
    apagado 12/11; o contrato atual de mesmo número não tem título) e Anderson Matte 21761 (R$ 2.411.308,34, CTR-2026/068 criado e
    apagado em 9 min em 11/09, sem comprador).
  - Mesma causa em contratos: `excluirContrato` (lib/db.ts) apagava itens e contrato e deixava o CR "Pedido de Venda" órfão.
    Dono aprovou: nova rota `DELETE /api/contratos` com `planoExclusaoContrato` (mesma regra da carga; recusa com carga,
    adiantamento do cliente ou faturamento por carga). Simulada em contratos reais sem gravar.
  - Seção 489 (488 já era da Gestão, sessão paralela): apaga 19828, 19852, 19853, 1799, 1801 (Ogliari) e 21761 (Anderson),
    R$ 3.195.993,15, num bloco DO só (sem tabela temporária) com guarda "6 títulos em aberto e intocados" e backup em
    `backup_titulos_orfaos_20261212`. 18595 do Flávio fora até a equipe dele confirmar.

