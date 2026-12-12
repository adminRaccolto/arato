import { createBrowserClient } from "@supabase/ssr";
import { protegerEscritas } from "./permissao-escrita";

const url  = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key  = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

// Gravações do navegador respeitam Criar/Editar/Excluir do grupo de usuários na tela aberta (lib/permissao-escrita.ts)
export const supabase = protegerEscritas(createBrowserClient(url, key));

// ————————————————————————————————————————
// Tipos do banco (espelham as tabelas abaixo)
// ————————————————————————————————————————

export type Parceiro = {
  id: string;
  nome: string;
  cnpj?: string;
  email_admin?: string;
  ativo: boolean;
  obs?: string;
  created_at?: string;
};

export type Conta = {
  id: string;
  nome: string;
  tipo: "pf" | "pj" | "grupo";
  logo_url?: string;
  onboarding_ativo?: boolean;
  created_at?: string;
  // ── Gestão SaaS ──
  status?: "trial" | "ativo" | "inativo" | "inadimplente" | "pro_bono" | "cancelado";
  pacote?: "essencial" | "gestao" | "performance";
  data_inicio?: string;
  data_vencimento?: string;
  valor_mensalidade?: number;
  pro_bono_motivo?: string;
  obs_admin?: string;
  email_contato?: string;
  telefone?: string;
  // ── BPO ──
  parceiro_id?: string;        // FK parceiros — se gerida por BPO
};

export type Fazenda = {
  id: string;
  nome: string;
  conta_id?: string;      // FK contas — tenant raiz
  // Vínculo: Fazenda pode pertencer a um Produtor diretamente (PF/parceria)
  // OU a uma Empresa (PJ). Preencha um ou ambos conforme a realidade do cliente.
  produtor_id?: string;   // FK produtores — vínculo direto (PF ou parceria sem empresa)
  empresa_id?: string;    // FK empresas — vínculo via entidade jurídica
  cnpj?: string;
  // Certidões / documentos rurais
  car?: string;
  car_vencimento?: string;
  itr?: string;
  itr_vencimento?: string;
  ccir?: string;
  ccir_vencimento?: string;
  nirf?: string;
  municipio: string;
  estado: string;
  area_total_ha: number;
  // Endereço
  cep?: string;
  logradouro?: string;
  numero_end?: string;
  complemento?: string;
  bairro?: string;
  // Legado — arrendamento simples (substituído por tabela arrendamentos)
  arrendada?: boolean;
  arrendamento_proprietario?: string;
  arrendamento_valor_sc_ha?: number;
  arrendamento_valor_brl_ha?: number;
  arrendamento_area_ha?: number;
  arrendamento_inicio?: string;
  arrendamento_vencimento?: string;
  arrendamento_renovacao_auto?: boolean;
  // Entidade fiscal — define o CPF/CNPJ que escritura esta fazenda no LCDPR e SPED
  entidade_contabil?: "pf" | "pj"; // pf = produtor rural PF; pj = empresa/SRL
  cpf_cnpj_fiscal?: string;        // CPF ou CNPJ do titular fiscal (propagado para lancamentos)
  // LCDPR — registro 0040 (Cadastro dos Imóveis Rurais), leiaute 1.3 (ADE COPES nº 1/2020)
  caepf?: string;                  // Cadastro de Atividade Econômica da PF (IN RFB 1.828/2018) — 14 dígitos
  tipo_exploracao?: number;        // 1=individual 2=condomínio 3=arrendado 4=parceria 5=comodato 6=outros
  participacao_lcdpr?: number;     // % de participação na exploração do imóvel — default 100
  municipio_ibge?: string;         // código IBGE do município, 7 dígitos (tabela SPED)
  owner_user_id?: string;
  created_at?: string;
};

export type Arrendamento = {
  id: string;
  fazenda_id: string;
  proprietario_id?: string;     // FK pessoas (arrendante/locador)
  proprietario_nome?: string;   // fallback textual
  area_ha: number;
  forma_pagamento: "sc_soja" | "sc_milho" | "sc_soja_milho" | "brl";
  sc_ha?: number;               // sacas soja/ha/ano (sc_soja e sc_soja_milho)
  sc_milho_ha?: number;         // sacas milho/ha/ano (sc_milho e sc_soja_milho)
  valor_brl?: number;           // R$/ha/ano — forma BRL
  ano_safra_id?: string;        // FK anos_safra (referência para cálculo)
  inicio?: string;
  vencimento?: string;
  renovacao_auto?: boolean;
  observacao?: string;
  // Agricultores responsáveis (locatários) — impacta LCDPR e split de lancamentos
  produtor_id?: string | null;  // FK produtores — agricultor principal
  produtor_id_2?: string | null;// FK produtores — segundo agricultor (contrato conjunto)
  ie_id?: string | null;        // FK produtor_inscricoes_estaduais — IE usada no LCDPR
  created_at?: string;
};

export type ArrendamentoMatricula = {
  id: string;
  arrendamento_id: string;
  fazenda_id: string;
  numero: string;
  area_ha?: number;
  cartorio?: string;
  created_at?: string;
};

export type Talhao = {
  id: string;
  fazenda_id: string;
  nome: string;
  area_ha: number;             // área total (física) do talhão
  area_plantada_ha?: number;   // área efetivamente plantada (pode ser menor que total por APPs, estradas, etc.)
  tipo_solo?: string;
  lat?: number;
  lng?: number;
  kml_url?: string;
  tipo_posse?: "proprio" | "arrendado";   // próprio ou arrendado
  arrendamento_id?: string;               // FK legado (mantido para compatibilidade); preferir talhao_arrendamentos
  created_at?: string;
};

export type TalhaoArrendamento = {
  id?: string;
  talhao_id: string;
  arrendamento_id: string;
  created_at?: string;
};

export type Safra = {
  id: string;
  fazenda_id: string;
  talhao_id?: string;
  cultura: string;
  ano_agricola: string;
  ano_safra_id?: string;   // FK anos_safra.id
  ciclo_id?: string;       // FK ciclos.id
  status: "planejada" | "em_andamento" | "colhida" | "cancelada";
  area_ha: number;
  data_plantio?: string;
  data_colheita?: string;
  produtividade_sc_ha?: number;
  created_at?: string;
};

export type Insumo = {
  id: string;
  fazenda_id: string;
  // "insumo" = insumos agrícolas; "produto" = peças, material, escritório, consumo geral
  tipo: "insumo" | "produto";
  nome: string;
  categoria:
    // insumos agrícolas (os 4 grupos principais)
    | "semente" | "fertilizante" | "defensivo" | "corretivo"
    // legado — ainda lidos do DB, mapeados para subgrupos nas novas telas
    | "micronutriente" | "biologico" | "inoculante"
    // combustíveis e lubrificantes — ambiente próprio
    | "combustivel" | "lubrificante"
    // itens gerais
    | "geral"
    // legado — ainda lidos do DB, exibidos em Gerais
    | "peca" | "material" | "uso_consumo" | "escritorio" | "outros"
    // produtos que a fazenda produz
    | "produto_agricola";
  subgrupo?: string;
  grupo_id?: string;     // FK grupos_insumos
  cultura_id?: string | null;  // FK culturas.id — só para categoria=produto_agricola
  ncm?: string | null;         // NCM do produto — herdado de culturas.ncm, editável para subprodutos
  unidade: "kg" | "g" | "L" | "mL" | "sc" | "bag" | "t" | "ton" | "un" | "m" | "m2" | "cx" | "dose" | "pc" | "par" | "outros";
  fabricante?: string;
  estoque: number;
  estoque_minimo: number;
  valor_unitario: number;
  custo_medio?: number;
  deposito_id?: string;  // depósito padrão onde este item é armazenado
  bomba_id?: string;     // bomba de combustível associada (só para categoria combustivel)
  principio_ativo_id?: string; // FK principios_ativos — para defensivos
  lote?: string;
  validade?: string;
  numero_serie?: string; // peças/equipamentos — nº de série do fabricante
  foto_url?: string;     // peças/equipamentos — foto do produto
  ativo?: boolean;       // false = desativado: some dos seletores (NF, pedido, lavoura), mas histórico/Kardex continuam
  created_at?: string;
};

export type MovimentacaoEstoque = {
  id: string;
  insumo_id: string;
  fazenda_id: string;
  tipo: "entrada" | "saida" | "ajuste";
  motivo?: "compra" | "ajuste_saldo" | "baixa_uso" | "baixa_perda" | "transferencia" | "inventario" | "outros" | "abastecimento";
  quantidade: number;
  valor_unitario?: number;
  custo_unitario_na_baixa?: number;
  data: string;
  talhao?: string;
  safra?: string;
  ciclo_id?: string | null;
  ciclos?: { descricao: string } | null;
  operacao?: string;
  nf_entrada?: string;
  // Link direto com a NF de origem — nunca depende do item ainda existir/ter id
  // válido (diferente de nf_entrada_item_id, que fica nulo/órfão se algo falhar
  // no meio do processamento). Toda limpeza de movimentações por NF deve usar
  // este campo, não nf_entrada_item_id sozinho.
  nf_entrada_id?: string | null;
  // Embed via nf_entrada_id — número real da NF (o que aparece impresso/no
  // sistema), pra nunca precisar exibir o UUID de nf_entrada_id na tela.
  nf_entradas?: { numero: string } | null;
  nf_entrada_item_id?: string | null;
  deposito_id?: string;
  observacao?: string;
  usuario_nome?: string;
  variedade?: string | null;
  lote_semente?: string | null;
  auto: boolean;
  created_at?: string;
};

// ── rel_movimentacoes_estoque — tabela de leitura física (trigger-sync),
// Seção 318. Mesmo padrão de rel_pedidos_compra/rel_lancamentos: já traz
// insumo/depósito/ciclo/ano-safra/NF resolvidos + valor_total calculado.
// Escrita continua 100% em movimentacoes_estoque — esta tabela é só leitura.
export type RelMovimentacaoEstoque = {
  id: string;
  fazenda_id: string | null;
  conta_id: string | null;
  insumo_id: string | null;
  insumo_nome: string | null;
  insumo_categoria: string | null;
  insumo_unidade: string | null;
  deposito_id: string | null;
  deposito_nome: string | null;
  tipo: "entrada" | "saida" | "ajuste";
  motivo?: MovimentacaoEstoque["motivo"];
  quantidade: number;
  valor_unitario: number | null;
  custo_unitario_na_baixa: number | null;
  valor_total: number | null;
  data: string;
  talhao: string | null;
  safra: string | null;
  ciclo_id: string | null;
  ciclo_descricao: string | null;
  ciclo_cultura: string | null;
  ano_safra_id: string | null;
  ano_safra_descricao: string | null;
  operacao: string | null;
  origem: string | null;
  nf_entrada_id: string | null;
  nf_entrada_numero: string | null;
  nf_entrada_item_id: string | null;
  romaneio_entrada_id: string | null;
  nota_propria_externa_id: string | null;
  observacao: string | null;
  usuario_nome: string | null;
  variedade: string | null;
  lote_semente: string | null;
  auto: boolean;
  updated_at?: string;
};

export type LogSistema = {
  id: string;
  fazenda_id: string;
  usuario_id?: string;
  usuario_nome?: string;
  usuario_email?: string;
  acao: "insert" | "update" | "delete" | "login" | "logout" | "export" | "view";
  modulo: string;
  entidade?: string;
  entidade_id?: string;
  descricao: string;
  dados_antes?: Record<string, unknown>;
  dados_depois?: Record<string, unknown>;
  ip?: string;
  created_at?: string;
};

export type Lancamento = {
  serie?: string;   // série do documento (NF/boleto)
  id: string;
  previsao_gasto_id?: string | null; // título de previsão ligado à tela Previsão de Gastos (Seção 352)
  fazenda_id: string;
  tipo: "receber" | "pagar";
  moeda: "BRL" | "USD" | "barter";
  descricao: string;
  categoria: string;
  data_lancamento: string;
  data_vencimento: string;
  data_baixa?: string;
  data_prorrogacao?: string;
  valor: number;
  valor_pago?: number;
  // "cartao": comprometido no cartão de crédito — não é saldo em aberto do
  // fornecedor/produtor nem dívida já quitada; o valor vive na fatura do
  // cartão (cartao_id/fatura_cartao_id) até a fatura ser paga de verdade
  // (aí sim nasce um lançamento próprio, esse sim baixado/com conta bancária).
  status: "previsto" | "em_aberto" | "vencido" | "vencendo" | "parcial" | "baixado" | "cancelado" | "cartao";
  auto: boolean;
  // Parcelamento
  num_parcela?: number;
  total_parcelas?: number;
  agrupador?: string;
  // LCDPR — Livro Caixa Digital do Produtor Rural
  tipo_documento_lcdpr?: "RECIBO" | "NF" | "FATURA" | "BOLETO" | "DUPLICATA" | "CHEQUE" | "PIX" | "TED" | "OUTROS";
  // Encargos — taxas PACTUADAS no cadastro do lançamento (não confundir com
  // os valores abaixo, que são o que foi de fato aplicado na baixa)
  juros_pct?: number;
  multa_pct?: number;
  desconto_pontualidade_pct?: number;
  // Encargos efetivamente aplicados na baixa (individual ou em lote) — em R$,
  // já o valor final, não a taxa. Só informativo/relatório.
  valor_multa?: number;
  valor_juros?: number;
  valor_desconto?: number;
  // Moedas / barter
  cotacao_usd?: number;
  sacas?: number;
  cultura_barter?: string;
  preco_saca_barter?: number;
  // Vínculos
  nfe_numero?: string;
  nf_entrada_id?: string;  // FK nf_entradas — vínculo fiscal real (LCDPR/SPED)
  chave_xml?: string;
  conta_bancaria?: string;
  safra_id?: string;
  ano_safra_id?: string;
  ciclo_id?: string;       // FK ciclos.id — ciclo/empreendimento vinculado
  produtor_id?: string;
  pessoa_id?: string;      // FK pessoas — cliente (CR) ou fornecedor (CP)
  operacao_id?: string;
  talhao?: string;
  centro_custo?: string;
  centro_custo_id?: string;    // FK centros_custo.id — centro de custo (UUID)
  observacao?: string;
  moeda_pagamento?: "BRL" | "USD";
  titulo_origem_id?: string | null;
  valor_titulo_origem?: number | null;
  pagamento_parcial?: boolean;
  lote_id?: string;           // FK pagamento_lotes.id — quando baixado em lote
  // Planejamento — Previsão vs Real
  natureza?: "real" | "previsao";   // "previsao" = rascunho de planejamento, pode ser confirmado
  // Contabilidade — LCDPR + SPED ECD
  vinculo_atividade?: "rural" | "pessoa_fisica" | "investimento" | "nao_tributavel";
  entidade_contabil?: "pf" | "pj";  // qual entidade contabiliza (PF/CNPJ ou PJ/CNPJ)
  // Rastreabilidade — de onde veio o lançamento
  numero_documento?: string;           // Nº do documento/contrato vinculado (usado por contratos_financeiros)
  origem_lancamento?: "nf_entrada" | "nf_saida" | "pedido_compra" | "arrendamento" | "tesouraria" | "plantio" | "contrato_financeiro" | "consorcio" | "manual" | "compra_terra" | "nf_servico" | "seguro" | "cartao_fatura" | "folha";
  pedido_compra_id?: string;          // FK pedidos_compra.id — quando gerado por pedido de compra
  consorcio_id?: string;              // FK consorcios.id — parcelas de consórcio
  operacao_gerencial_id?: string;     // FK operacoes_gerenciais.id — vínculo contábil (débito/crédito)
  forma_pagamento?: string;
  // Propriedade e talhão (análise por fazenda)
  talhao_id?: string;                 // FK talhoes.id — talhão vinculado ao custo/receita
  // Mão de obra
  funcionario_id?: string;            // FK funcionarios.id — funcionário vinculado
  tipo_mao_obra?: string;             // CLT | Temporário | Empreitada | Terceirizado
  unidade_mao_obra?: string;          // Hora | Dia | Ha | Sc | Tarefa
  quantidade_mao_obra?: number;       // qtd na unidade escolhida
  // Venda de grãos — rastreio do CR por contrato/romaneio
  contrato_id?: string;               // FK contratos.id — CR de pedido de venda ou entrega
  romaneio_id?: string;               // FK romaneios.id — CR gerado por romaneio/faturamento
  // Veículo vinculado (manutenção, multa de trânsito, etc.)
  maquina_id?: string;                // FK maquinas.id — máquina/veículo próprio da fazenda
  veiculo_id?: string;                // FK veiculos.id — veículo de transportadora
  numero?: number;                    // Número sequencial de lançamento (GENERATED ALWAYS AS IDENTITY)
  conciliado?: boolean;               // true = vinculado a uma linha OFX na Conciliação
  empresa_id?: string;                // FK empresas.id — vínculo com empresa não-rural (transportadora, trading, etc.)
  cartao_id?: string;                 // FK cartoes_credito.id — quando pago via cartão de crédito
  fatura_cartao_id?: string;          // FK faturas_cartao.id — fatura à qual este lançamento pertence
  created_at?: string;
};

// ── Lançamento Financeiro de Empresa (tabela isolada) ─────────
export type EmpresaLancamento = {
  maquina_id?: string | null;
  id: string;
  fazenda_id: string;
  empresa_id: string;
  empresa_nome?: string;          // join
  tipo: "pagar" | "receber";
  descricao: string;
  valor: number;
  moeda?: string;
  cotacao_usd?: number;
  status: "pendente" | "parcial" | "pago" | "cancelado";
  data_vencimento: string;
  data_pagamento?: string;
  valor_pago?: number;
  valor_multa?: number;
  valor_juros?: number;
  valor_desconto?: number;
  data_prorrogacao?: string;
  competencia?: string;           // YYYY-MM
  categoria?: string;
  centro_custo?: string;
  pessoa_id?: string;
  pessoa_nome?: string;           // join
  conta_bancaria?: string;
  forma_pagamento?: string;
  ano_safra_id?: string | null;          // safra — custo de empresa pode ser de lavoura
  ciclo_id?: string | null;              // ciclo — idem
  operacao_gerencial_id?: string | null; // OG — define débito/crédito
  centro_custo_id?: string | null;       // centro de custo cadastrado (FK)
  agrupador?: string | null;             // parcelamento: mesmo agrupador = mesmo título parcelado
  parcela_num?: number | null;
  parcelas_total?: number | null;
  numero_documento?: string;
  observacao?: string;
  origem?: "manual" | "folha" | "nf_servico" | "tesouraria" | "nf_entrada";
  folha_id?: string;
  nf_entrada_id?: string;
  numero?: number;
  conciliado?: boolean;
  created_at?: string;
};

// ── Pagamento em Lote (Borderô) ────────────────────────────
export type PagamentoLote = {
  id: string;
  fazenda_id: string;
  tipo: "pagar" | "receber";
  status?: "pendente" | "pago";   // pendente = ainda há saldo (inclusive parcial); pago = quitado. Use resumoBordero para a situação financeira.
  conta_bancaria?: string;
  data_pagamento?: string;         // preenchido só na confirmação
  data_vencimento?: string;        // data alvo do borderô, definida já na criação (opcional)
  // O borderô É o título (ex: boleto mensal de posto de combustível que
  // agrega várias NFs do mês) — as NFs dentro dele são só referência. Por
  // isso valor pago/juros/multa/desconto são do título inteiro, um valor
  // só, nunca por NF/item individual.
  numero_titulo?: string;          // referência do documento agregador (ex: nº do boleto)
  valor_total: number;             // soma informativa das NFs/itens incluídos
  valor_pago?: number;             // principal liquidado acumulado, incluindo descontos. Caixa = principal + juros + multa - desconto.
  valor_juros?: number;
  valor_multa?: number;
  valor_desconto?: number;
  descricao?: string;
  conciliado?: boolean;
  created_at?: string;
  // Pagamento parcial divide o borderô (Seção 379): a parte paga fica com pagamento_parcial = true e o saldo vira um
  // borderô novo; todas as partes apontam para o primeiro borderô (lote_origem_id) e guardam o valor original.
  lote_origem_id?: string | null;
  pagamento_parcial?: boolean;
  valor_lote_origem?: number | null;
  itens?: PagamentoLoteItem[];
};

export type PagamentoLoteItem = {
  id: string;
  lote_id: string;
  lancamento_id: string;
  origem_tabela?: "lancamentos" | "empresa_lancamentos"; // default 'lancamentos' (compat com lotes antigos, produtor-only)
  valor_pago: number;
  valor_multa?: number;
  valor_juros?: number;
  valor_desconto?: number;
  created_at?: string;
  lancamento?: { numero?: number; descricao?: string; pessoa_id?: string } | null;
};

export type Contrato = {
  id: string;
  valor_ajuste_aditivo?: number | null; // acerto do valor quando o preço muda por aditivo: NF emitida segue ao preço antigo
  contrato_origem_id?: string | null;   // contrato que passou o saldo para este
  fazenda_id: string;
  numero: string;
  num_lancamento?: number;
  // Cabeçalho
  safra?: string;          // descrição textual (ex: "25/26")
  ano_safra_id?: string;   // FK anos_safra.id
  ciclo_id?: string;       // FK ciclos.id — Empreendimento/Ciclo
  autorizacao?: "pendente" | "autorizada" | "recusada";
  confirmado?: boolean;
  a_fixar?: boolean;
  tipo?: "venda" | "compra" | "barter" | "troca";
  venda_a_ordem?: boolean;
  // Partes
  produtor_id?: string;
  produtor_nome?: string;
  pessoa_id?: string;        // cliente / comprador (FK pessoas)
  comprador: string;         // nome livre (compatibilidade)
  nr_contrato_cliente?: string;
  contato_broker?: string;
  grupo_vendedor?: string;
  vendedor?: string;
  // Produto principal (compatibilidade)
  produto: string;
  produto_agricola_id?: string | null;  // FK insumos.id (categoria=produto_agricola) — fonte do NCM
  modalidade: "fixo" | "a_fixar" | "barter";
  moeda: "BRL" | "USD";
  preco: number;
  quantidade_sc: number;
  entregue_sc: number;
  // Logística
  saldo_tipo?: "peso_saida" | "peso_entrada";
  frete?: "destinatario" | "remetente" | "cif" | "fob" | "sem_frete";
  valor_frete?: number;
  natureza_operacao?: string;
  cfop?: string;
  deposito_carregamento?: string;
  deposito_fiscal?: boolean;
  // Adicionais
  propriedade?: string;
  empreendimento?: string;
  seguradora?: string;
  corretora?: string;
  cte_numero?: string;
  terceiro?: string;
  observacao_interna?: string;  // não vai na NF
  // Datas / Status
  data_contrato?: string;
  data_entrega: string;
  data_pagamento?: string;      // prazo de pagamento → gera CR quando confirmado
  recebimento_por_carga?: boolean; // CR do contrato abatido a cada NF-e de venda vinculada (cada carga vira CR próprio) — Seção 388
  prazo_pagamento_dias?: number | null; // recebimento por carga: vencimento do CR da carga = data da NF + estes dias
  lancamento_cr_id?: string;    // FK lancamentos.id do CR gerado automaticamente
  cotacao_usd?: number | null;  // PTAX D-1 no momento do registro (só contratos USD)
  status: "aberto" | "parcial" | "encerrado" | "cancelado";
  observacao?: string;
  // Comprometimento de arrendamento (não gera financeiro)
  is_arrendamento?: boolean;    // true = comprometimento de grãos de arrendamento
  arrendamento_id?: string;     // FK arrendamentos.id
  // Comprometimento de compra de terra (parcela paga em sacas)
  is_compra_terra?: boolean;    // true = comprometimento de grãos de compra de terra
  cct_pagamento_id?: string;    // FK cct_pagamentos.id
  // Comprometimento de barter (insumos × sacas)
  is_barter?: boolean;          // true = comprometimento de grãos de barter
  pedido_compra_id?: string;    // FK pedidos_compra.id
  // Adiantamento de cliente
  adiantamento_total?:    number;   // valor acordado para adiantar
  adiantamento_recebido?: number;   // soma dos recebimentos registrados
  adiantamento_aplicado?: number;   // soma abatida nas entregas (romaneios)
  // IE do produtor selecionada para este contrato
  ie_id?: string | null;
  // Cessão — produtor cede o recebível a um fornecedor para quitar débito
  dado_em_cessao?: boolean;
  cessao_fornecedor_id?: string;   // FK pessoas.id (legado — campo único)
  cessao_fornecedor_nome?: string; // legado
  cessao_data?: string;            // legado
  cessao_obs?: string;             // legado
  // Novo: múltiplos beneficiários da cessão (substitui os campos legados)
  cessao_beneficiarios?: Array<{ fornecedor_id: string; fornecedor_nome: string; data?: string; obs?: string }>;
  // Triangulação Cooperativa — comprador fiscal ≠ comprador econômico
  is_triangulacao?: boolean;       // true = cooperativa faz a intermediação fiscal
  comprador_final_id?: string;     // FK pessoas — trading/destino final do grão
  comprador_final_nome?: string;   // desnormalizado para histórico
  // Local de Entrega — pode diferir do endereço do comprador
  local_entrega_pessoa_id?: string;   // FK pessoas — armazém/destino cadastrado
  local_entrega_nome?: string;         // razão social do local de entrega
  local_entrega_cnpj?: string;
  local_entrega_logradouro?: string;
  local_entrega_municipio?: string;
  local_entrega_uf?: string;
  local_entrega_cep?: string;
  // Documento físico — PDF do contrato no Supabase Storage
  pdf_url?: string | null;
  pdf_nome?: string | null;
  created_at?: string;
};

export type AdiantamentoCliente = {
  id: string;
  fazenda_id: string;
  contrato_id: string;
  data: string;
  valor: number;
  descricao?: string;
  lancamento_id?: string;
  valor_aplicado: number;
  status: "pendente" | "parcial" | "quitado";
  created_at?: string;
};

export type AplicacaoAdiantamento = {
  id: string;
  fazenda_id: string;
  adiantamento_id: string;
  lancamento_id?: string;
  romaneio_id?: string;
  data_aplicacao: string;
  valor_aplicado: number;
  observacao?: string;
  created_at?: string;
};

export type ContratoCessaoDebito = {
  id: string;
  contrato_id: string;
  fazenda_id: string;
  lancamento_id: string;
  valor_cessao: number;
  obs?: string;
  created_at?: string;
};

export type ContratoItem = {
  id: string;
  contrato_id: string;
  fazenda_id: string;
  tipo?: string;            // "Produto", "Serviço", etc.
  produto: string;
  unidade: "sc" | "kg" | "ton" | "@";
  quantidade: number;
  valor_unitario: number;
  valor_total?: number;
  moeda?: "BRL" | "USD";
  classificacao?: string;  // "Umid 14% / Impur 1% / Avar 0%"
  created_at?: string;
};

export type Romaneio = {
  id: string;
  contrato_id: string;
  fazenda_id: string;
  produtor_id?: string;
  numero: string;
  placa: string;
  peso_bruto_kg: number;
  tara_kg: number;
  peso_liquido_kg?: number;     // GENERATED ALWAYS no banco (peso_bruto - tara)
  // Classificação do grão no romaneio de expedição
  umidade_pct?: number;           // % umidade medida
  umidade_padrao_pct?: number;    // padrão: 14% soja, 14.5% milho, 12% algodão…
  desconto_umidade_kg?: number;   // PL × (U – Upad) / (100 – Upad)
  impureza_pct?: number;          // % impureza/sujeira medida
  impureza_padrao_pct?: number;   // tolerância padrão por commodity
  desconto_impureza_kg?: number;  // PL × (I – Ipad) / 100
  avariados_pct?: number;         // % grãos avariados medidos (total — soma dos sub)
  avariados_padrao_pct?: number;  // tolerância padrão por commodity
  desconto_avariados_kg?: number; // PL × (A – Apad) / 100
  peso_classificado_kg?: number;  // PL – total descontos (pode ser GENERATED no banco)
  sacas?: number;                 // GENERATED ALWAYS no banco (peso_classificado / kg_saca)
  data: string;
  nfe_numero?: string;
  nfe_status?: "gerando" | "autorizada" | "cancelada" | "rejeitada";
  nfe_chave?: string;
  nfe_serie?: string | null;      // Seção 485
  // Transporte e rota da carga (Expedição de Grãos — o romaneio é o registro único do caminhão)
  rota?: "direto_comprador" | "transbordo_com_remessa" | "transbordo_sem_nf" | null;   // Seção 485
  transportadora_id?: string | null;
  veiculo_id?: string | null;
  motorista_id?: string | null;
  motorista_nome?: string | null;
  // Classificação detalhada — sub-parâmetros de avariados
  ph_hl?: number;                 // Peso Hectolítrico (kg/hl)
  ardidos_pct?: number;           // ardidos / queimados (soja) ou ardidos+brotados (milho)
  mofados_pct?: number;
  fermentados_pct?: number;
  germinados_pct?: number;
  esverdeados_pct?: number;       // soja: grãos imaturos/esverdeados
  quebrados_pct?: number;
  carunchados_pct?: number;       // milho: carunchados e atacados por insetos
  outros_avariados_pct?: number;
  // CIF: sem balança na fazenda — peso declarado pelo produtor
  is_peso_estimado?: boolean;     // true = NF emitida com peso estimado, aguarda confirmação do destino
  // Peso recebido pelo comprador (pós-entrega)
  peso_liquido_destino?: number;  // balança do comprador (kg)
  peso_class_destino?: number;    // peso classificado pelo comprador (kg)
  sacas_faturadas?: number;       // sacas na NF do comprador
  diferenca_kg?: number;          // peso_class_saida − peso_class_destino
  diferenca_pct?: number;         // diferença percentual
  obs_divergencia?: string;       // justificativa para divergência
  created_at?: string;
};

export type RomaneioEntrada = {
  id: string;
  fazenda_id: string;
  tipo: "proprio" | "terceiro";
  modo_pesagem?: "balanca" | "manual" | null;
  ticket_numero?: string | null;
  ticket_terceiro?: string | null;
  emitido_por?: string | null;
  pessoa_id?: string | null;
  data: string;
  insumo_id?: string | null;
  produto_nome?: string | null;
  ciclo_id?: string | null;
  talhao_id?: string | null;
  contrato_id?: string | null;
  placa?: string | null;
  motorista?: string | null;
  peso_bruto_kg: number;
  tara_kg: number;
  peso_liquido_kg?: number | null;      // GENERATED
  umidade_pct?: number | null;
  umidade_padrao_pct?: number | null;
  desconto_umidade_kg?: number | null;
  impureza_pct?: number | null;
  impureza_padrao_pct?: number | null;
  desconto_impureza_kg?: number | null;
  avariados_pct?: number | null;
  avariados_padrao_pct?: number | null;
  desconto_avariados_kg?: number | null;
  ardidos_pct?: number | null;
  mofados_pct?: number | null;
  fermentados_pct?: number | null;
  germinados_pct?: number | null;
  esverdeados_pct?: number | null;
  quebrados_pct?: number | null;
  carunchados_pct?: number | null;
  outros_avariados_pct?: number | null;
  ph_hl?: number | null;
  peso_classificado_kg?: number | null;
  sacas?: number | null;
  deposito_id?: string | null;
  produtor_id?: string | null;
  ie_produtor?: string | null;
  ie_municipio?: string | null;
  colheita_id?: string | null;
  status: "rascunho" | "em_pesagem" | "confirmado";
  entrada_estoque?: boolean | null;
  obs?: string | null;
  created_at?: string;
};

export type Operacao = {
  id: string;
  safra_id: string;
  talhao_id?: string;
  nome: string;
  tipo: string;
  data_prev?: string;
  data_real?: string;
  status: "pendente" | "em_andamento" | "concluida" | "cancelada";
  custo_ha?: number;
  auto: boolean;
  created_at?: string;
};

export type NotaFiscal = {
  id: string;
  fazenda_id: string;
  numero: string;
  serie: string;
  tipo: "saida" | "entrada";
  cfop: string;
  natureza: string;
  destinatario: string;
  cnpj_destinatario?: string;
  valor_total: number;
  data_emissao: string;
  status: "autorizada" | "cancelada" | "rejeitada" | "denegada" | "em_digitacao" | "contingencia";
  tipo_emissao?: number;       // 1=Normal 5=SVC-AN 6=SVC-RS
  contingencia_dh?: string;    // dhCont ISO
  contingencia_motivo?: string; // xJust
  chave_acesso?: string;
  xml_url?: string;
  danfe_url?: string;
  observacao?: string;  // infCpl — Informações Complementares (textos legais: ICMS Diferido, Funrural, etc.)
  auto: boolean;
  // Dados completos para preview DANFE (salvos no momento da emissão)
  itens_json?: Array<{
    item: string; ncm: string; cfop: string; unidade: string;
    quantidade: number; valor_unitario: number; valor_total: number;
    valor_desconto?: number; // desconto do item (vDesc) — valor_total é o bruto
    cst?: string;            // CST do ICMS escolhido na emissão (3 dígitos, ex.: "051"); sem ele vale a regra do CFOP
  }>;
  dados_nf_json?: {
    // emitente
    emit_razao?: string; emit_cnpj?: string; emit_ie?: string;
    emit_endereco?: string; emit_numero?: string; emit_bairro?: string;
    emit_municipio?: string; emit_uf?: string; emit_cep?: string; emit_fone?: string;
    // destinatário
    dest_tipo_pessoa?: string; dest_ie?: string;
    dest_endereco?: string; dest_numero?: string; dest_cidade?: string; dest_uf?: string;
    // transporte
    frete_conta?: string; transportadora?: string; placa?: string; uf_placa?: string;
    peso_bruto?: number; peso_liquido?: number; especie?: string;
    // referências
    contrato_numero?: string; romaneio_numero?: string; romaneio_id?: string;
    data_saida?: string; hora_saida?: string;
    // NF referenciada (NFref — obrigatória em 6.923 e entrega futura 6.117)
    nf_ref_chave?: string; nf_ref_numero?: string;
    // local de entrega (informações complementares)
    local_entrega?: string;
    // campos adicionais do DANFE
    dest_razao?: string; motorista?: string;
    protocolo_autorizacao?: string; dup_numero?: string; dup_vencimento?: string; dup_valor?: number;
    emit_tipo_doc?: string;
    [key: string]: unknown;
  };
  created_at?: string;
};

export type Simulacao = {
  id: string;
  conta_id: string;
  fazenda_id?: string;
  tipo: "receber" | "pagar";
  descricao: string;
  fornecedor?: string;
  data: string;
  valor: number;
  ativa: boolean;
  created_at?: string;
};

export type Produtor = {
  id: string;
  fazenda_id: string;
  conta_id?: string;      // FK contas — usado para listar produtores de toda a conta
  nome: string;
  tipo: "pf" | "pj";
  cpf_cnpj?: string;
  incra?: string;         // Certificado INCRA (posse/assentamento)
  inscricao_est?: string;
  email?: string;
  telefone?: string;
  // Endereço
  cep?: string;
  logradouro?: string;
  numero?: string;
  complemento?: string;
  bairro?: string;
  municipio?: string;
  municipio_ibge?: string;   // código IBGE 7 dígitos — obrigatório para emissão de NF-e
  estado?: string;
  created_at?: string;
};

export type ProdutorIE = {
  id: string;
  produtor_id: string;
  fazenda_id?: string | null;
  // Alternativa a fazenda_id: a IE pode pertencer a uma Empresa (PJ) do
  // produtor em vez de a uma propriedade física — mutuamente exclusivos.
  empresa_id?: string | null;
  inscricao_estadual: string;
  municipio?: string | null;
  estado: string;
  ativa: boolean;
  // Endereço completo desta IE — o imóvel/estabelecimento dela pode ser diferente
  // do endereço geral do cadastro do produtor. Usado no emitente da NF-e/DANFE
  // e nos Parâmetros Fiscais (série/número/tributação são configurados por IE).
  cep?: string | null;
  logradouro?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  municipio_ibge?: string | null;
  created_at?: string;
};

export type MatriculaImovel = {
  id: string;
  fazenda_id: string;
  produtor_id?: string;
  numero: string;
  cartorio?: string;
  area_ha?: number;
  descricao?: string;
  municipio?: string;
  uf?: string;
  em_garantia: boolean;
  garantia_banco?: string;
  garantia_valor?: number;
  garantia_vencimento?: string;
  created_at?: string;
};

export type Pessoa = {
  id: string;
  fazenda_id: string;
  // Dono real do cadastro — Pessoa é do cliente, comum a todas as fazendas
  // dele, não de uma propriedade específica (decidido 22/set/2026, coluna
  // adicionada em 07/out/2026, Seção 240). fazenda_id continua existindo e
  // sendo gravado (é NOT NULL na tabela), mas não é mais o que define a quem
  // o cadastro pertence — conta_id é.
  conta_id?: string | null;
  nome: string;
  tipo: "pf" | "pj";
  cliente: boolean;
  fornecedor: boolean;
  cpf_cnpj?: string;
  inscricao_est?: string;
  email?: string;
  telefone?: string;
  // Endereço completo
  cep?: string;
  logradouro?: string;
  numero?: string;
  complemento?: string;
  bairro?: string;
  municipio?: string;
  municipio_ibge?: string;   // código IBGE 7 dígitos — obrigatório para emissão de NF-e
  estado?: string;
  // Contato adicional
  nome_contato?: string;
  telefone_contato?: string;
  // Pagamento (fornecedor)
  banco_nome?: string;
  banco_agencia?: string;
  banco_conta?: string;
  banco_tipo?: string;   // corrente | poupanca | pagamento
  pix_chave?: string;
  pix_tipo?: string;     // cpf | cnpj | email | telefone | aleatoria
  // Tributação
  regime_tributario?: string;
  cnae?: string;
  situacao_cadastral?: string;
  inscricao_mun?: string;   // Inscrição Municipal (ISS / NFSe)
  // Subcategorias de classificação (ex: "Fornecedor de Insumos", "Arrendante", custom...)
  subcategorias?: string[];
  created_at?: string;
};

export type AnoSafra = {
  id: string;
  fazenda_id: string;
  // Coluna técnica de armazenamento pro conta_id, único filtro real usado nas
  // leituras — ano safra é do cliente inteiro, não de uma fazenda (ver Seção 254).
  conta_id?: string | null;
  descricao: string;
  data_inicio: string;
  data_fim: string;
  status?: "ativa" | "encerrada";
  created_at?: string;
};

export type Ciclo = {
  id: string;
  rotulo?: string;   // só em memória: nome com a fazenda (listarCiclosDoCliente), não existe no banco
  ano_safra_id: string;
  fazenda_id: string;
  descricao: string;
  cultura: string;
  data_inicio: string;
  data_fim: string;
  produtividade_esperada_sc_ha?: number | null; // sc/ha esperado na colheita
  preco_esperado_sc?: number | null;            // R$/sc médio esperado na venda
  area_plantada_ha?: number | null;             // soma dos talhões vinculados (calculado)
  is_auxiliar?: boolean | null;                 // ciclo sem receita, custos absorvidos pelo pai
  ciclo_pai_id?: string | null;                 // ciclo principal que absorve os custos
  absorcao_pct?: number | null;                 // % dos custos absorvidos (default 100)
  motivo_auxiliar?: string | null;              // ex: "Milheto para cobertura de solo"
  is_consorcio?: boolean | null;                // auxiliar em consórcio com o ciclo principal — mesma área, mesmo período
  produto_agricola_id?: string | null;          // FK insumos.id — produto que este ciclo colhe (ex: Soja Convencional)
  produto_agricola_nome?: string | null;        // nome denormalizado para exibição rápida
  created_at?: string;
};

export type Cultura = {
  id: string;
  fazenda_id: string;
  nome: string;
  categoria: string;          // graos | fibra | hortifruti | pastagem | cobertura | outro
  unidade: string;            // sc | @ | kg | t | cx | fardo | outro
  ncm: string | null;
  observacao: string | null;
  ativa: boolean;
  ordem: number | null;
  fator_conversao_kg: number | null;   // kg ÷ fator = unidade comercial (60=sc, 15=@, 1=kg)
  created_at?: string;
};

export type CicloTalhao = {
  id: string;
  ciclo_id: string;
  talhao_id: string;
  fazenda_id: string;
  area_plantada_ha: number;
  created_at?: string;
};

export type Veiculo = {
  id: string;
  fazenda_id: string;
  placa: string;
  tipo?: "truck" | "bitruck" | "bitrem" | "rodotrem" | "van" | "outros";
  tara_kg?: number;
  cap_kg?: number;
  uf?: string;
  rntrc?: string;
  proprietario?: string;
  proprietario_tipo?: "proprio" | "terceiro";
  proprietario_id?: string;
  ativo: boolean;
  created_at?: string;
};

export type AcertoFrete = {
  id: string;
  fazenda_id: string;
  motorista_id?: string;
  motorista_nome?: string;
  periodo_mes: number;
  periodo_ano: number;
  status: "aberto" | "fechado" | "pago";
  valor_bruto: number;
  valor_combustivel: number;
  valor_adiantamentos: number;
  valor_outros_descontos: number;
  valor_liquido?: number;
  lancamento_id?: string;
  observacao?: string;
  created_at?: string;
  updated_at?: string;
};

export type AcertoFreteItem = {
  id: string;
  acerto_id: string;
  tipo: "cte" | "combustivel" | "adiantamento" | "desconto" | "bonus";
  descricao?: string;
  referencia_id?: string;
  data_ref?: string;
  valor: number;
  created_at?: string;
};

export type Maquina = {
  id: string;
  fazenda_id: string;
  nome: string;
  placa?: string;
  tipo: "trator" | "colheitadeira" | "pulverizador" | "plantadeira" | "caminhao" | "carreta" | "carro" | "implemento" | "outro";
  marca?: string;
  modelo?: string;
  ano?: number;
  patrimonio?: string;
  consome_combustivel?: boolean;
  chassi?: string;
  horimetro_atual?: number;
  // Aquisição
  proprietario_id?: string;
  nr_nf_aquisicao?: string;
  data_aquisicao?: string;
  valor_aquisicao?: number;
  // Financiamento
  contrato_financiamento_id?: string;
  status_financiamento?: "proprio" | "financiado" | "quitado";
  data_quitacao?: string;
  // Seguro
  seguro_seguradora?: string;
  seguro_corretora?: string;
  seguro_numero_apolice?: string;
  seguro_data_contratacao?: string;
  seguro_vencimento_apolice?: string;
  seguro_premio?: number;
  ativa: boolean;
  created_at?: string;
};

export type BombaCombustivel = {
  id: string;
  fazenda_id: string;
  nome: string;
  combustivel: "diesel_s10" | "diesel_s500" | "gasolina" | "etanol" | "arla";
  capacidade_l?: number;
  estoque_atual_l: number;
  consume_estoque: boolean;
  insumo_id?: string;
  ativa: boolean;
  created_at?: string;
};

export type Funcionario = {
  id: string;
  fazenda_id: string;
  nome: string;
  cpf?: string;
  rg?: string;
  data_nascimento?: string;
  pis_nis?: string;
  ctps_numero?: string;
  ctps_serie?: string;
  ctps_uf?: string;
  tipo: "clt" | "diarista" | "empreiteiro" | "outro";
  area_trabalho?: "operacional" | "administrativo";
  funcao?: string;              // função de contratação (lida pela folha e pelo eSocial)
  funcao_id?: string | null;
  funcoes_secundarias?: string[]; // uso interno; não entram na folha
  data_admissao?: string;
  data_demissao?: string;
  ativo: boolean;
  // Remuneração
  salario_base?: number;
  salario_liquido?: number;     // líquido do holerite (base − INSS/IRRF)
  valor_em_maos?: number;       // total líquido que o funcionário recebe (líquido da carteira + complemento)
  complemento_salarial?: number;
  piso_categoria?: number;
  // Benefícios (vêm do cadastro; propagados para a folha)
  vale_transporte?: number;
  vale_refeicao?: number;
  outros_beneficios?: number;
  // Encargos (%)
  fgts_pct?: number;
  inss_empregador_pct?: number;
  sat_rat_pct?: number;
  sistema_s_pct?: number;
  provisao_13_pct?: number;
  provisao_ferias_pct?: number;
  usar_funrural?: boolean;
  // Pagamento
  banco_pagamento?: string;
  agencia_pagamento?: string;
  conta_pagamento?: string;
  tipo_vinculo_esocial?: string;
  centro_custo_id?: string;
  produtor_id?: string;
  empresa_id?: string;
  created_at?: string;
};

export type Funcao = {
  id: string;
  conta_id: string;
  nome: string;
  descricao?: string | null;
  eh_motorista: boolean;        // quem tem a função aparece em Transporte → Motoristas
  created_at?: string;
};

export type FuncionarioPremiacao = {
  origem_tabela?: "funcionarios_premiacoes" | "funcionario_premiacoes";
  id: string;
  funcionario_id: string;
  fazenda_id: string;
  mes_referencia: string;   // YYYY-MM
  data_pagamento?: string;
  descricao: string;
  valor: number;
  lancado_financeiro?: boolean;
  lancamento_id?: string;
  created_at?: string;
};

export type FuncionarioFerias = {
  id: string;
  funcionario_id: string;
  fazenda_id: string;
  periodo_inicio: string;
  periodo_fim: string;
  status: "aquisindo" | "disponivel" | "concedido" | "gozado" | "vencido";
  data_inicio_gozo?: string;
  data_fim_gozo?: string;
  dias_gozados?: number;
  dias_direito?: number;
  data_solicitacao_abono?: string | null;
  abono_pecuniario?: boolean;
  dias_abono?: number;
  valor_ferias?: number;
  valor_abono?: number;
  lancado_financeiro?: boolean;
  lancamento_ids?: string[];
  data_pagamento?: string;
  obs?: string;
  created_at?: string;
};

export type GrupoUsuario = {
  id: string;
  nome: string;
  descricao?: string;
  permissoes: Record<string, string>;
  created_at?: string;
};

export type Usuario = {
  id: string;
  fazenda_id?: string;
  auth_user_id?: string;
  grupo_id?: string;
  nome: string;
  email: string;
  whatsapp?: string;
  ativo: boolean;
  created_at?: string;
  role?: string; // preenchido por join com perfis (não existe na tabela)
};

export type Empresa = {
  id: string;
  produtor_id?: string;        // FK produtores — proprietário/sócio principal
  fazenda_id: string;
  // Identificação
  nome: string;                // nome fantasia
  razao_social?: string;
  tipo: "pf" | "pj";
  /** @deprecated usar finalidades[] */
  tipo_empresa?: "fazenda_pj" | "transportadora" | "trading" | "prestadora_servicos" | "outros";
  finalidades?: string[];         // multi-select: produtor | holding | parceira | transportadora
  cpf_cnpj?: string;
  inscricao_est?: string;
  crt?: "1" | "2" | "3";      // 1=Simples, 2=Simples excesso, 3=Regime Normal
  regime_tributario?: string;
  // Endereço completo (obrigatório para NF-e/CT-e)
  cep?: string;
  logradouro?: string;
  numero?: string;
  complemento?: string;
  bairro?: string;
  municipio?: string;
  municipio_ibge?: string;     // código IBGE 7 dígitos
  estado?: string;
  // Dados fiscais de emissão
  ambiente_fiscal?: "homologacao" | "producao";
  serie_nfe?: string;
  serie_cte?: string;
  serie_mdfe?: string;
  // Certificado A1
  cert_a1_url?: string;        // path no Supabase Storage
  cert_a1_nome?: string;       // nome original do .pfx
  cert_a1_senha?: string;      // senha do .pfx (necessária para assinar XMLs)
  cert_a1_validade?: string;   // data de vencimento YYYY-MM-DD
  // ANTT (transportadora)
  rntrc?: string;              // Registro Nacional de Transportadores
  // Registros rurais
  car?: string;
  nirf?: string;
  itr?: string;
  // Contato
  email?: string;
  email_relatorios?: string;
  telefone?: string;
  created_at?: string;
};

export type Banco = {
  id: string;
  codigo_compe: string;   // "001", "237", etc. — código COMPE 3 dígitos (CNAB/OFX/LCDPR)
  nome: string;           // nome oficial completo
  nome_curto: string;     // nome comum: "BB", "Bradesco", "Sicredi"
  cnpj: string;           // 14 dígitos sem máscara — obrigatório LCDPR/SPED
  ispb?: string | null;   // 8 dígitos — roteamento TED/PIX
  ativo: boolean;
};

export type ContaBancaria = {
  id: string;
  empresa_id?: string | null;
  fazenda_id: string;
  nome: string;
  banco_id?: string | null;     // FK → bancos (resolve codigo_compe + cnpj)
  banco?: string;               // legado — mantido para retrocompatibilidade
  codigo_bacen?: string | null; // código de compensação BACEN, 3 dígitos (LCDPR registro 0050)
  agencia?: string;
  agencia_dv?: string | null;
  conta?: string;
  conta_dv?: string | null;
  moeda: "BRL" | "USD";
  ativa: boolean;
  tipo_conta: "corrente" | "poupanca" | "investimento" | "caixa" | "transitoria";
  saldo_inicial?: number;
  produtor_id?: string | null;  // FK produtores — titular principal da conta (LCDPR)
  conjunta?: boolean;            // conta conjunta com mais de um titular
  cotitulares?: { nome: string; cpf: string; produtor_id?: string }[];
  created_at?: string;
};

export type TransferenciaEstoque = {
  id: string;
  numero?: string;
  fazenda_origem_id: string;
  deposito_origem_id?: string | null;
  fazenda_destino_id: string;
  deposito_destino_id?: string | null;
  cfop: string;
  ie_origem?: string | null;           // editável — pode diferir da IE cadastrada pra fazenda de origem
  cpf_cnpj_origem?: string | null;     // editável — pode diferir do titular cadastrado pra fazenda de origem
  ie_destino?: string | null;          // editável — pode diferir da IE cadastrada pra fazenda de destino
  cpf_cnpj_destino?: string | null;    // editável — pode diferir do titular cadastrado pra fazenda de destino
  ie_diferentes: boolean;
  entrada_automatica: boolean;
  status: "solicitada" | "rascunho" | "emitida" | "entrada_confirmada" | "cancelada";
  data_transferencia: string;
  data_emissao?: string | null;
  nf_numero?: string | null;
  nf_chave?: string | null;
  nf_protocolo?: string | null;    // protocolo de autorização — necessário pro evento de cancelamento
  nf_modulo_key?: string | null;   // config fiscal usada na emissão — reusada no cancelamento
  nf_destino_numero?: string | null;
  nf_destino_chave?: string | null;
  observacao?: string | null;
  solicitante_nome?: string | null;
  via_app: boolean;
  urgencia: "programado" | "urgente";
  transportadora_id?: string | null;
  veiculo_id?: string | null;
  veiculo_placa?: string | null;      // texto livre — usado quando não bate com nenhum veículo do cadastro
  veiculo_uf_placa?: string | null;
  motorista_id?: string | null;
  motorista_nome?: string | null;     // texto livre — usado quando não bate com nenhum motorista do cadastro
  motorista_cpf?: string | null;
  frete_conta?: string | null;
  created_at?: string;
};

export type TransferenciaEstoqueItem = {
  id: string;
  transferencia_id: string;
  insumo_id: string;
  quantidade: number;
  unidade_medida: string;
  custo_unitario?: number | null;
  valor_total?: number;
  variedade?: string | null;
  lote_semente?: string | null;
  created_at?: string;
};

export type Benfeitoria = {
  id: string;
  fazenda_id: string;
  nome: string;
  tipo: "casa" | "barracao" | "cerca" | "silo_secador" | "escritorio" | "alojamento" | "outro";
  area_m2?: number;
  ano_construcao?: number;
  valor_aquisicao?: number;
  valor_atual?: number;
  vida_util_anos?: number;
  descricao?: string;
  localizacao?: string;
  ativa: boolean;
  created_at?: string;
};

export type Deposito = {
  id: string;
  fazenda_id: string;
  nome: string;
  tipo: "insumo_fazenda" | "armazem_fazenda" | "almoxarifado" | "oficina" | "terceiro" | "armazem_terceiro";
  capacidade_sc?: number;
  ativo: boolean;
  descricao?: string;   // texto livre — usado para depósitos de terceiro
  pessoa_id?: string;   // FK pessoas — vínculo com o cliente/fornecedor
  created_at?: string;
};

export type HistoricoManutencao = {
  id: string;
  fazenda_id: string;
  maquina_id: string;
  data: string;
  tipo: "preventiva" | "corretiva" | "revisao" | "outro";
  descricao: string;
  custo?: number;
  nf_entrada_item_id?: string;
  nf_servico_id?: string | null; // origem da apropriação de NFS-e
  created_at?: string;
};

export type NfEntrada = {
  id: string;
  fazenda_id: string;
  numero: string;
  serie: string;
  chave_acesso?: string;
  emitente_nome: string;
  emitente_cnpj?: string;
  pessoa_id?: string;             // vínculo ao cadastro de Pessoas
  data_emissao: string;
  data_entrada?: string;
  valor_total: number;
  natureza?: string;
  cfop?: string;
  // "transferencia": NF de transferência emitida no Arato; o estoque já foi movimentado pela transferência (Seção 414)
  status: "digitando" | "pendente" | "processada" | "cancelada" | "transferencia";
  transferencia_estoque_id?: string | null;
  xml_content?: string;
  lancamento_id?: string;
  emp_lancamento_id?: string;   // CP gerado em empresa_lancamentos (NF para CNPJ de empresa)
  observacao?: string;
  // Campos da v2
  origem?: "manual" | "xml" | "sieg" | "leitor";
  tipo_entrada?: "consumo" | "insumos" | "combustivel" | "pecas" | "custo_direto" | "imobilizado" | "vef" | "remessa" | "devolucao_compra";
  forma_pagamento?: string;
  nf_origem_id?: string;           // NF que está sendo devolvida (devolucao_compra)
  pedido_compra_id?: string;
  operacao_gerencial_id?: string; // para consumo direto
  centro_custo_id?: string;       // para consumo direto
  data_vencimento_cp?: string;    // vencimento da CP gerada
  duplicatas_xml?: { numero: string; data_vencimento: string; valor: number }[]; // parcelamento declarado no XML (cobr/dup)
  deposito_destino_id?: string;   // para remessa: depósito operacional destino
  // Safra e ciclo (classificação na entrada)
  ano_safra_id?: string;
  ciclo_id?: string;
  // Destinatário (exatamente como consta no XML <dest> — essencial para Manifestação SIEG)
  cnpj_destino?: string;
  nome_destinatario?: string;
  // Produtor vinculado (quem efetivamente incorreu no custo — propaga para o CP)
  produtor_id?: string;
  ie_produtor?: string | null;    // I.E. do produtor na operação (para LCDPR e NF-e)
  // Manifestação do Destinatário (SEFAZ)
  manifestacao_tipo?: number | null;
  manifestacao_data?: string | null;
  manifestacao_msg?:  string | null;
  // Contabilidade — LCDPR + SPED ECD
  vinculo_atividade?: "rural" | "pessoa_fisica" | "investimento" | "nao_tributavel";
  entidade_contabil?: "pf" | "pj";
  // Impostos adicionados ao total
  valor_produtos?: number;
  valor_ipi?: number;
  valor_st?: number;
  valor_fcp_st?: number;
  valor_difal?: number;
  valor_desconto?: number;
  valor_icms_deson?: number;   // ICMS desonerado (<ICMSTot><vICMSDeson>) — reduz o total abaixo do valor dos produtos
  xml_storage_path?: string;
  processado_por?: string;
  // Confirmação de entrega (Seção 409): pendente = CP lançado, estoque só depois de confirmar
  entrega_status?: "pendente" | "confirmada" | null;
  entrega_data?: string | null;
  entrega_confirmada_por?: string | null;
  entrega_opts?: { vefNfIds?: string[] } | null;
  created_at?: string;
};

// ── NF Remessas Logísticas ────────────────────────────────────
export type NfRemessaLogistica = {
  id: string;
  fazenda_id: string;
  conta_id?: string;
  nf_entrada_id?: string;
  nf_compra_chave?: string;
  nf_remessa_chave?: string;
  nf_remessa_numero?: string;
  nf_remessa_protocolo?: string;
  nf_remessa_data?: string;
  cfop_remessa: string;
  nf_retorno_chave?: string;
  nf_retorno_numero?: string;
  nf_retorno_protocolo?: string;
  nf_retorno_data?: string;
  cfop_retorno: string;
  destinatario_pessoa_id?: string;
  destinatario_nome: string;
  destinatario_uf?: string;
  itens_json?: unknown;
  valor_total: number;
  natureza_remessa: string;
  observacao?: string;
  status: "emitida" | "retornada" | "cancelada";
  valor_retornado?: number;   // Seção 377: soma das NFs de retorno (retorno parcial)
  deposito_origem_id?: string | null;    // Seção 378: de onde saiu (depósito próprio)
  deposito_terceiro_id?: string | null;  // Seção 378: depósito do armazém para onde foi
  emissao?: "arato" | "externa" | null;
  estoque_transferido?: boolean;
  retornos?: { numero: string; chave?: string | null; data?: string | null; valor: number; emitente?: string | null }[];
  created_at?: string;
};

// ── Transferência de Máquinas e Equipamentos (Remessa/Retorno) ────────────────
// comodato_recebido/terceiro_servico = bem de TERCEIRO chegando pra uso/serviço
// na nossa fazenda (direção invertida — ver `direcao`). Adicionado 23/09/2026.
export type MotivoTransferenciaMaquina = "conserto" | "transferencia_fazenda" | "comodato" | "comodato_recebido" | "terceiro_servico";
export type TransferenciaMaquina = {
  id: string;
  fazenda_id: string;
  numero?: string;
  maquina_id?: string;
  maquina_nome: string;
  motivo: MotivoTransferenciaMaquina;
  // "saida" (padrão/legado) = nosso bem sai; "entrada" = bem de terceiro chega
  // na fazenda (comodato recebido, ou equipamento de prestador de serviço).
  direcao: "saida" | "entrada";
  cfop_saida: string;
  cfop_retorno?: string;
  destinatario_pessoa_id?: string;
  destinatario_nome: string;
  destinatario_cnpj?: string;
  destinatario_ie?: string;
  destinatario_municipio?: string;
  destinatario_uf?: string;
  fazenda_destino_id?: string;
  motorista_id?: string;
  motorista_nome?: string;
  motorista_cpf?: string;
  ncm: string;
  valor_bem: number;
  data_retorno_prevista?: string;
  observacao?: string;
  status: "rascunho" | "emitida" | "retornada" | "cancelada";
  produtor_id?: string;
  emitente_cpf_cnpj?: string;
  nf_saida_chave?: string;
  nf_saida_numero?: string;
  nf_saida_protocolo?: string;
  nf_saida_data?: string;
  nf_retorno_chave?: string;
  nf_retorno_numero?: string;
  nf_retorno_protocolo?: string;
  nf_retorno_data?: string;
  created_at?: string;
};

// ── Configuração Contábil (SPED ECD) ─────────────────────────
// Uma configuração por entidade (PF/PJ) dentro da fazenda
export type ConfigContabilidade = {
  id: string;
  fazenda_id: string;
  entidade: "pf" | "pj";           // qual entidade este config descreve
  tipo_escrituracao: "G" | "R" | "B"; // G=Diário, R=Razão Auxiliar, B=Balancete
  nome_empresarial: string;
  cnpj?: string;
  cpf?: string;
  uf?: string;
  cod_municipio_ibge?: string;
  nome_municipio?: string;
  ie?: string;
  nire?: string;
  nr_livro?: string;
  nome_livro?: string;
  nr_tipo_livro?: "1" | "2" | "3"; // 1=Diário+Balancete, 2=Razão, 3=Razão+Balancete
  ind_sit_ini?: "0" | "1" | "2" | "3" | "4"; // 0=Normal, 1=Abertura, 2=Cisão, etc.
  // Responsável técnico (contador)
  resp_nome?: string;
  resp_cpf?: string;
  resp_crc?: string;
  resp_email?: string;
  // Termos
  termo_abertura?: string;
  termo_encerramento?: string;
  ativo: boolean;
  created_at?: string;
};

export type NfEntradaItem = {
  id: string;
  nf_entrada_id: string;
  fazenda_id: string;
  insumo_id?: string;
  principio_ativo_id?: string;    // preenchido quando o item é defensivo/fertilizante/inoculante
  nome_comercial_ref?: string;    // nome exato como veio na NF — auditoria
  pedido_item_id?: string;        // linha específica do pedido de compra atendida (necessário quando o pedido tem o mesmo produto em mais de uma linha — senão a entrega vira ambígua por insumo_id)
  deposito_id?: string;
  bomba_id?: string;
  maquina_id?: string;
  descricao_produto: string;
  descricao_nf?: string;          // descrição original da NF (antes da associação)
  ncm?: string;
  cfop?: string;
  unidade: string;
  unidade_nf?: string;            // unidade original da NF
  fator_conversao?: number;       // fator se unidade_nf ≠ unidade do cadastro
  quantidade: number;
  qtd_nf?: number;                 // quantidade original da NF (antes de qualquer conversão) — quantidade = qtd_nf já convertida
  valor_unitario: number;         // preço por unidade ORIGINAL da NF (não muda com a conversão — custo real por unidade de estoque = valor_total/quantidade)
  valor_total: number;
  variedade?: string | null;      // cultivar / variedade da semente
  lote_semente?: string | null;   // número do lote da semente (legado — único)
  lotes_semente?: { numero: string; quantidade_kg?: number; insumo_id?: string }[] | null; // múltiplos lotes por item — insumo_id opcional: permite variedades diferentes na mesma NF/item
  tipo_apropiacao: "estoque" | "maquinario" | "direto" | "terceiro" | "vef" | "remessa";
  centro_custo_id?: string;
  operacao_gerencial_id?: string;   // preenchido para itens direto — base da auditoria NCM×OG
  // Apropriação Direta — combustível abastecido direto no veículo (sem bomba/estoque
  // próprio): maquina_id acima guarda o veículo, só pra controle de custo por frota.
  e_combustivel?: boolean;
  // Apropriação Direta — peça/serviço de manutenção ratado entre várias máquinas
  // (frotas) por percentual manual — gera um historico_manutencao por máquina.
  maquinas_rateio?: { maquina_id: string; percentual: number }[];
  // Apropriação Direta — hodômetro/horímetro do veículo no momento do
  // abastecimento (item combustível) — alimenta abastecimentos.horimetro e
  // maquinas.horimetro_atual, igual ao abastecimento pela bomba em Estoque.
  horimetro?: number;
  // Abastecimento em posto (Apropriação Direta, Seção 426): veículo da Transporte e motorista do abastecimento
  veiculo_id?: string | null;
  funcionario_id?: string | null;
  produtor_id?: string | null;          // abastecimento em posto: produtor que abasteceu (Seção 449)
  alerta_preco: boolean;
  // ICMS retido na origem (Substituição Tributária), lido do XML da NF — CST/CSOSN do item e o
  // valor do ICMS-ST, quando informado pelo fornecedor. Informativo: o valor já está embutido em
  // valor_total (é o que a NF cobra); não gera lançamento próprio.
  cst_icms?: string;
  icms_retido?: boolean;
  valor_icms_st?: number;
  created_at?: string;
};

export type PASaldo = {
  id: string;
  fazenda_id: string;
  principio_ativo_id: string;
  saldo_atual: number;
  custo_medio: number;
  updated_at?: string;
  principio_ativo?: PrincipioAtivo;
};

export type MovimentacaoPA = {
  id: string;
  fazenda_id: string;
  principio_ativo_id: string;
  tipo: "entrada" | "saida";
  quantidade: number;
  custo_unitario?: number;
  data: string;
  nome_comercial_ref?: string;
  nf_entrada_id?: string;
  nf_entrada_item_id?: string;
  origem_tipo?: "nf_entrada" | "bot" | "manual" | "pulverizacao" | "adubacao" | "correcao_solo";
  obs?: string;
  created_at?: string;
  principio_ativo?: PrincipioAtivo;
  nf_entradas?: { numero: string } | null;
};

export type NfServico = {
  id: string;
  fazenda_id: string;
  numero_nf: string;
  serie: string;
  chave_nfse?: string;
  prestador_id?: string;
  prestador_nome: string;
  prestador_cnpj?: string;
  tomador_id?: string;        // FK pessoas — tomador do serviço (nossa fazenda ou cliente)
  tomador_nome?: string;
  tomador_cnpj?: string;
  empresa_id?: string;        // FK empresas — empresa tomadora (para vínculo na CP)
  municipio_prestacao?: string;
  data_prestacao: string;
  competencia?: string;           // YYYY-MM
  codigo_servico?: string;        // código LC 116/2003 ou municipal
  cnae?: string;
  discriminacao?: string;
  valor_servico: number;
  valor_deducoes: number;
  valor_base_iss: number;
  aliquota_iss: number;
  valor_iss: number;
  iss_retido: boolean;
  valor_inss: number;
  valor_ir: number;
  valor_outras_retencoes: number;
  valor_liquido: number;
  operacao_gerencial_id?: string;
  centro_custo_id?: string;
  ano_safra_id?: string;
  pedido_compra_id?: string;
  data_vencimento_cp?: string;
  status: "digitando" | "pendente" | "processada" | "cancelada";
  origem: "manual" | "xml" | "api";
  observacao?: string;
  lancamento_id?: string;
  processado_por?: string;
  created_at?: string;
};

export type PadraoClassificacao = {
  id: string;
  fazenda_id: string;
  commodity: string;
  nome_padrao: string;
  ativo: boolean;
  umidade_padrao: number;
  impureza_padrao: number;
  avariados_padrao: number;
  ardidos_max?: number;
  mofados_max?: number;
  esverdeados_max?: number;
  quebrados_max?: number;
  ph_minimo?: number;
  carunchados_max?: number;
  kg_saca: number;
  created_at?: string;
};

export type ContratoFinanceiro = {
  id: string;
  fazenda_id: string;
  codigo?: string;
  pessoa_id?: string;            // credor vinculado a cadastro de pessoas
  safra_id?: string;
  descricao: string;
  credor: string;                // nome livre (fallback quando pessoa_id não definido)
  tipo: "custeio" | "investimento" | "securitizacao" | "cpr" | "egf" | "outros";
  tipo_calculo: "sac" | "sac_crescente" | "price" | "outros";
  linha_credito?: string;        // PRONAF, PRONAMP, FCO, BNDES, Livre…
  moeda: "BRL" | "USD";
  valor_financiado: number;
  valor_cotacao?: number;
  valor_financiado_brl?: number;
  data_contrato: string;
  numero_documento?: string;
  taxa_tipo?: "fixa" | "variavel"; // tipo de remuneração
  indexador?: string;              // CDI, IPCA, SELIC, TR, TJLP, TLP, INPC, IGP-M, Outro
  taxa_variavel_ref?: number;      // valor do indexador na data de contratação (snapshot)
  spread_aa?: number;              // juros fixos sobre o indexador a.a. (%)
  spread_am?: number;              // juros fixos sobre o indexador a.m. (%)
  taxa_juros_aa?: number;          // taxa de juros anual — só para taxa fixa (%)
  taxa_juros_am?: number;          // taxa de juros mensal — só para taxa fixa (%)
  iof_pct?: number;              // IOF (%)
  iof_valor?: number;            // IOF em R$ financiado (embutido no valor financiado; Seção 349)
  tarifas_financiadas?: number;  // tarifas/seguro/despesas em R$ financiadas (Seção 349)
  tac_valor?: number;            // TAC — Tarifa de Abertura de Crédito (R$)
  outros_custos?: number;        // outros custos fixos da operação (R$)
  conta_liberacao_id?: string;   // FK contas_bancarias — onde cai o crédito
  conta_pagamento_id?: string;   // FK contas_bancarias — onde debitam as parcelas
  forma_pagamento?: string;
  local_pagamento?: string;
  carencia_meses?: number;
  periodicidade_meses?: number;          // 1=mensal, 6=semestral, 12=anual
  carencia_tipo?: "so_juros" | "total";  // so_juros: paga só juros; total: juros capitalizam
  crescimento_pct?: number;              // % de crescimento por período (null = parcelas fixas)
  rateio_por_vencimento: boolean;
  fiscal: boolean;
  observacao?: string;
  produtor_id?: string | null;   // FK produtores — agricultor responsável pelo contrato (LCDPR)
  status: "ativo" | "quitado" | "cancelado" | "refinanciado";
  refinanciado_por_id?: string | null; // FK → contrato que absorveu este (quando refinanciado)
  pdf_url?: string | null;       // URL do PDF da cédula no Supabase Storage
  pdf_nome?: string | null;      // Nome original do arquivo
  created_at?: string;
};

export type ContratoRefinanciamento = {
  id: string;
  fazenda_id: string;
  contrato_novo_id: string;       // o contrato que absorveu
  contrato_origem_id: string;     // o contrato que foi consolidado
  saldo_incorporado?: number | null;
  titulos_encerrados?: { interna?: boolean }[] | null;
  created_at?: string;
  // joins opcionais
  contrato_origem?: ContratoFinanceiro;
  contrato_novo?: ContratoFinanceiro;
};

export type ParcelaLiberacao = {
  id: string;
  contrato_id: string;
  fazenda_id: string;
  num_parcela: number;
  data_liberacao: string;
  valor_liberado: number;
  valor_liberado_brl?: number;
  lancamento_id?: string;
  tipo?: "capital" | "despesa_financiada" | "fornecedor" | "refinanciamento";   // despesa_financiada = IOF/tarifas embutidos (Seção 349); fornecedor = banco pagou direto o fornecedor, quitando CP (Seção 392)
  despesa_lancamento_id?: string;           // CP da despesa financiada
  created_at?: string;
};

export type ParcelaPagamento = {
  id: string;
  contrato_id: string;
  fazenda_id: string;
  num_parcela: number;
  data_vencimento: string;
  amortizacao: number;
  juros: number;
  despesas_acessorios: number;
  valor_parcela: number;
  saldo_devedor: number;
  juros_capitalizado?: number;   // juro do período sem pagamento (carência total): soma ao saldo, não gera CP — Seção 389
  juros_cap_pago?: number;       // parte de `juros` desta parcela que quita juro capitalizado (amortização = só principal)
  lancamento_id?: string;
  status: "em_aberto" | "pago" | "vencido";
  data_pagamento?: string | null;   // preenchido ao baixar (data efetiva do pagamento)
  created_at?: string;
};

export type GarantiaContrato = {
  id: string;
  contrato_id: string;
  fazenda_id: string;
  // Tipo jurídico da garantia
  tipo_garantia?: "alienacao_fiduciaria" | "hipoteca" | "penhor_rural" | "aval" | "nota_promissoria" | "cpr_garantia" | "cessao_recebiveis" | "outros";
  // Grau (relevante para hipoteca e alienação)
  grau?: "1_grau" | "2_grau" | "3_grau";
  // Tipo de bem oferecido como garantia
  tipo_bem?: "imovel" | "imovel_urbano" | "maquina" | "semovente" | "produto_agricola" | "outro";
  // Bem vinculado (rural, urbano ou máquina — mutuamente exclusivos)
  matricula_id?: string;
  imovel_urbano_id?: string;
  maquina_id?: string;
  descricao: string;
  valor_avaliacao?: number;
  // Percentual do bem oferecido como garantia (ex: 50% de uma matrícula)
  percentual_bem?: number;
  created_at?: string;
};

export type CentroCustoContrato = {
  id: string;
  contrato_id: string;
  descricao: string;
  ciclo_id?: string | null;
  centro_custo_id?: string | null;
  percentual: number;
  valor: number;
  created_at?: string;
};

export type AditivoContrato = {
  id: string;
  contrato_id: string;
  fazenda_id: string;
  data_aditivo: string;
  tipo: "prorrogacao" | "renegociacao" | "capitalizacao" | "reducao_taxa" | "ampliacao_valor" | "repactuacao" | "outros";
  descricao: string;
  periodos_deslocados?: number;   // repactuação: quantos períodos (na periodicidade do contrato) as parcelas em aberto foram adiadas
  nova_data_vencimento?: string;
  nova_taxa_aa?: number;
  nova_taxa_am?: number;
  novo_valor_financiado?: number;
  novo_num_parcelas?: number;
  obs?: string;
  created_at?: string;
};

// ─────────────────────────────────────────────────────────────
// MÓDULO LAVOURA — Plantio, Pulverização, Colheita
// ─────────────────────────────────────────────────────────────

export type CorrecaoSolo = {
  id: string;
  fazenda_id: string;
  ciclo_id: string;
  safra_id?: string;
  talhao_id?: string;
  finalidade: "calcario" | "gesso" | "micronutrientes" | "organico" | "outros";
  area_ha: number;
  data_aplicacao: string;
  observacao?: string;
  custo_total?: number;
  lancamento_id?: string;
  created_at?: string;
};

export type CorrecaoSoloItem = {
  id: string;
  correcao_id: string;
  fazenda_id: string;
  insumo_id?: string;
  produto_nome?: string;
  dose_ton_ha?: number;
  quantidade_ton?: number;
  valor_unitario?: number;
  custo_total?: number;
  created_at?: string;
};

export type AdubacaoBase = {
  id: string;
  fazenda_id: string;
  ciclo_id: string;
  safra_id?: string;
  talhao_id?: string;
  modalidade: "convencional" | "sulco" | "broadcast" | "foliar" | "fertirrigacao";
  area_ha: number;
  data_aplicacao: string;
  observacao?: string;
  custo_total?: number;
  lancamento_id?: string;
  created_at?: string;
};

export type AdubacaoBaseItem = {
  id: string;
  adubacao_id: string;
  fazenda_id: string;
  insumo_id?: string;
  produto_nome?: string;
  dose_kg_ha?: number;
  quantidade_kg?: number;
  valor_unitario?: number;
  custo_total?: number;
  created_at?: string;
};

export type Plantio = {
  id: string;
  fazenda_id: string;
  ciclo_id: string;
  safra_id?: string;
  talhao_id: string;
  insumo_id?: string;                   // semente (FK insumos)
  variedade?: string;                   // nome da cultivar
  lote_semente?: string;                // de qual lote em estoque a semente plantada saiu
  area_ha: number;
  dose_kg_ha?: number;                  // dose de semente kg/ha
  quantidade_kg?: number;               // total = dose_kg_ha × area_ha
  data_plantio: string;
  // Nomes das colunas do banco (plantios.data_colheita_prev / .produtividade_esperada). O tipo usava
  // data_colheita_prevista / produtividade_esperada_sc_ha, que não existem: gravar o plantio dava PGRST204 (04/12/2026).
  data_colheita_prev?: string;
  produtividade_esperada?: number;      // sc/ha
  preco_esperado_sc?: number;           // R$/sc (para faturamento esperado)
  moeda?: "BRL" | "USD";
  custo_sementes?: number;              // calculado: quantidade_kg × valor_unitario
  observacao?: string;
  lancamento_id?: string;              // CP gerado automaticamente
  created_at?: string;
};

export type PulverizacaoOp = {
  id: string;
  fazenda_id: string;
  ciclo_id: string;
  safra_id?: string;
  talhao_id?: string;
  tipo: "herbicida" | "fungicida" | "inseticida" | "nematicida" | "acaricida" | "fertilizante_foliar" | "regulador" | "dessecacao" | "outros";
  pre_pos?: "pre" | "pos" | "dessecacao" | null;
  estadio_fenologico?: string;          // V1, V2, R1, R3... ou BBCH
  data_inicio: string;
  data_fim?: string;
  area_ha: number;
  cap_tanque_l?: number;
  vazao_l_ha?: number;
  num_tanques?: number;
  calda_total_l?: number;               // calculado: cap_tanque × num_tanques
  custo_total?: number;                 // soma dos itens
  observacao?: string;
  fiscal: boolean;
  created_at?: string;
};

export type PulverizacaoItem = {
  id: string;
  pulverizacao_id: string;
  fazenda_id: string;
  insumo_id: string;
  nome_produto: string;                 // nome do insumo (obrigatório no banco)
  dose_ha: number;                      // dose por ha (L/ha, kg/ha, g/ha)
  unidade: string;
  total_consumido: number;              // dose_ha × area_ha
  valor_unitario: number;
  custo_ha: number;                     // valor_unitario × dose_ha
  custo_total: number;                  // custo_ha × area_ha
  created_at?: string;
};

// Talhões cobertos por uma pulverização que atende vários de uma vez (mesma
// calda/recomendação pra todos) — `pulverizacoes.talhao_id` guarda só o
// primeiro, por retrocompatibilidade com código que ainda lê um talhão só;
// esta tabela é a fonte real de quais talhões entraram no lançamento.
export type PulverizacaoTalhao = {
  id: string;
  pulverizacao_id: string;
  talhao_id: string;
  talhao_nome: string;
  area_ha: number;
};

export type ColheitaRegistro = {
  id: string;
  fazenda_id: string;
  ciclo_id: string;
  safra_id?: string;
  talhao_id?: string;
  data_colheita: string;
  deposito_id?: string;                 // armazém de destino
  produto: string;                      // soja, milho, algodao…
  insumo_id?: string | null;            // grão do cadastro (Seção 473) — o romaneio entra no estoque por ele
  variedade?: string;
  area_ha?: number;
  total_kg_bruto: number;               // soma romaneios peso_liquido_kg (antes classificação)
  total_kg_classificado: number;        // após descontos umidade/avariados/impureza
  total_sacas: number;                  // total_kg_classificado / 60
  umidade_media?: number;               // % média dos romaneios
  impureza_media?: number;              // % média
  avariados_media?: number;             // % média
  produtividade_sc_ha?: number;         // total_sacas / area_ha
  finalizada_em?: string | null;        // Seção 475 — colheita fechada para novos romaneios
  finalizada_por?: string | null;
  observacao?: string;
  created_at?: string;
};

export type ColheitaRomaneio = {
  id: string;
  colheita_id: string;
  fazenda_id: string;
  numero?: string;                      // nº do romaneio
  placa: string;                        // placa do caminhão
  peso_bruto_kg: number;
  tara_kg: number;
  peso_liquido_kg: number;              // bruto - tara
  // Classificação do grão
  umidade_pct?: number;                 // % umidade medida
  umidade_padrao_pct?: number;          // padrão: 14% soja, 15% milho
  desconto_umidade_kg?: number;         // ((U - U_pad) / (100 - U_pad)) × PL
  impureza_pct?: number;                // % impureza / sujeira
  desconto_impureza_kg?: number;        // impureza_pct/100 × PL
  avariados_pct?: number;               // % grãos avariados (soma dos sub-parâmetros)
  avariados_padrao_pct?: number;
  desconto_avariados_kg?: number;
  ph_hl?: number;                       // peso hectolítrico (kg/hl)
  // sub-parâmetros avariados
  ardidos_pct?: number;
  mofados_pct?: number;
  fermentados_pct?: number;
  germinados_pct?: number;
  esverdeados_pct?: number;
  quebrados_pct?: number;
  carunchados_pct?: number;
  outros_avariados_pct?: number;
  peso_classificado_kg: number;
  sacas: number;
  data?: string;
  created_at?: string;
};

export type EstoqueTerceiro = {
  id: string;
  fazenda_id: string;
  insumo_id?: string;
  descricao: string;
  terceiro_nome: string;
  terceiro_cnpj?: string;
  nf_entrada_id?: string;
  deposito_id?: string;   // FK depositos — depósito de terceiro vinculado ao fornecedor
  safra?: string;
  quantidade_original: number;
  quantidade_saldo: number;
  status: "aberto" | "parcial" | "encerrado";
  created_at?: string;
};

// ————————————————————————————————————————
// Tabelas Auxiliares (dados mestres)
// ————————————————————————————————————————

export type PrincipioAtivo = {
  id: string;
  nome: string;                            // "Glifosato 480 g/L"
  categoria: "herbicida" | "fungicida" | "inseticida" | "acaricida" | "fertilizante" | "inoculante" | "outro";
  unidade: "L" | "kg" | "g" | "mL" | "un" | "ton";
  observacao?: string;
  created_at?: string;
};

export type NomeComercial = {
  id: string;
  nome_comercial: string;                  // "Eficaz", "Roundup Transorb HC"
  principio_ativo_id: string;
  confirmado: boolean;
  criado_por?: string;
  fazenda_origem_id?: string;
  created_at?: string;
  // join
  principio_ativo?: PrincipioAtivo;
};

export type UnidadeMedida = {
  id: string;
  sigla: string;                              // "kg", "L", "sc", "un", "t", "ha", "@", "cx"
  nome: string;                               // "Quilograma", "Litro", "Saca (60 kg)"
  tipo: "massa" | "volume" | "area" | "comprimento" | "quantidade" | "outro";
  fator_base?: number | null;                 // fator para unidade base do tipo (ex: sc → 60)
  base_sigla?: string | null;                 // sigla da unidade base (ex: "kg")
  inativo?: boolean;
  created_at?: string;
};

export type GrupoInsumo = {
  id: string;
  fazenda_id: string;
  nome: string;
  cor?: string;        // hex para identificação visual
  created_at?: string;
};

export type SubgrupoInsumo = {
  id: string;
  fazenda_id: string;
  grupo_id: string;
  nome: string;
  created_at?: string;
};

export type TipoPessoa = {
  id: string;
  fazenda_id: string;
  nome: string;        // Cliente, Fornecedor, Transportador, Prestador, Banco…
  descricao?: string;
  created_at?: string;
};

export type CentroCusto = {
  id: string;
  fazenda_id: string;
  codigo?: string;     // ex: "1.1.01"
  nome: string;
  tipo: "receita" | "despesa" | "neutro";
  parent_id?: string;  // hierarquia: centro pai
  manutencao_maquinas?: boolean;
  created_at?: string;
};

export type CategoriaLancamento = {
  id: string;
  fazenda_id: string;
  nome: string;
  tipo: "pagar" | "receber" | "ambos";
  created_at?: string;
};

// ── Pedidos de Compra ──────────────────────────────────────────
export type PedidoCompra = {
  id: string;
  fazenda_id: string;
  numero?: number;
  operacao?: string;
  safra_texto?: string;
  ciclo_id?: string;
  aprovador?: string;
  nr_pedido?: string;
  nr_solicitacao?: string;
  data_registro: string;
  tipo?: string;
  fiscal?: boolean;
  fornecedor_id?: string;
  nr_pedido_fornecedor?: string;
  cotacao_moeda?: string;
  variacao_cambial?: number;
  deposito_previsao?: string;
  contato_fornecedor?: string;
  operacao_nf?: string;
  forma_pagamento_nf?: string;
  possui_ordem_compra?: boolean;
  // Desconto/Juros
  antecipacao_juros_pct?: number;
  desc_antecipacao_pct?: number;
  desc_pontualidade_pct?: number;
  acrescimos_valor?: number;
  desconto_pct?: number;
  desconto_valor?: number;
  frete_tipo?: string;
  frete_total?: number;
  comprador_id?: string;
  // Entrega
  entrega_unica?: boolean;
  previsao_entrega_unica?: string;
  data_entrega_total?: string;
  transportador?: string;
  propriedade_entrega?: string;
  endereco_entrega?: string;
  cidade_entrega?: string;
  // Safra e vencimento
  ano_safra_id?: string;
  data_vencimento?: string;
  // Meio de pagamento
  meio_pagamento?: "barter" | "pix" | "transferencia" | "boleto";
  barter_ciclo_id?: string;
  barter_ano_safra_id?: string;
  barter_volume_sc?: number;    // sacas fixas acordadas no barter (campo principal do usuário)
  barter_preco_saca?: number;   // R$/sc calculado = total_itens / barter_volume_sc
  // Status
  status: "rascunho" | "aprovado" | "parcialmente_entregue" | "entregue" | "cancelado";
  observacao?: string;
  total_financeiro?: number;
  total_produtos_servicos?: number;
  produtor_id?: string;
  ie_produtor?: string | null;
  lancamento_id?: string;
  created_at?: string;
};

// ── rel_pedidos_compra — tabela de leitura física (trigger-sync),
// Seções 310/311/320. Já traz fornecedor/produtor/ano-safra/ciclo/operação
// resolvidos + totais de NF calculados. É um SUBCONJUNTO de exibição de
// PedidoCompra (não tem os ~50 campos de escrita como desconto/barter/
// endereço de entrega) — usado na listagem/filtro da tela; editar um
// pedido sempre busca o registro completo fresco via
// buscarPedidoCompraPorId, nunca a partir desta tabela.
export type RelPedidoCompra = {
  id: string;
  fazenda_id: string | null;
  conta_id: string | null;
  numero: number | null;
  nr_pedido: string | null;
  nr_pedido_fornecedor: string | null;
  fornecedor_id: string | null;
  fornecedor_nome: string | null;
  fornecedor_cpf_cnpj: string | null;
  produtor_id: string | null;
  produtor_nome: string | null;
  ano_safra_id: string | null;
  ano_safra_descricao: string | null;
  ciclo_id: string | null;
  ciclo_descricao: string | null;
  operacao: string | null;
  operacao_nome: string | null;
  data_registro: string;
  moeda: string | null;          // já resolvido: 'R$' | 'USD' | 'barter'
  meio_pagamento: PedidoCompra["meio_pagamento"];
  status: PedidoCompra["status"];
  fiscal: boolean | null;
  total_financeiro: number | null;
  valor_entrada: number | null;
  valor_a_receber: number | null;
  qtd_nfs_vinculadas: number | null;
  qtd_nfs_processadas: number | null;
  pct_recebido: number | null;
  lancamento_id: string | null;
  updated_at?: string;
};

export type PedidoCompraItem = {
  id: string;
  pedido_id: string;
  fazenda_id: string;
  tipo_item: "produto" | "servico";
  insumo_id?: string;
  nome_item: string;
  unidade: string;
  quantidade: number;
  valor_unitario: number;
  desconto_unitario?: number;
  valor_total?: number;
  qtd_cancelada?: number;
  qtd_entregue?: number;
  centro_custo_id?: string;
  created_at?: string;
};

export type PedidoCompraEntrega = {
  id: string;
  pedido_id: string;
  item_id?: string;
  fazenda_id: string;
  nf_entrada_id?: string;
  data_entrega: string;
  quantidade_entregue: number;
  valor_entregue?: number;
  observacao?: string;
  created_at?: string;
};

// ── Regras de Rateio ──────────────────────────────────────────
export type RateioRegra = {
  id: string;
  fazenda_id: string;
  ano_safra_id: string;
  centro_custo_id: string;        // primeiro CC (retrocompat)
  centros_custo_ids?: string[];   // todos os CCs selecionados
  tipo?: "area_plantada" | "atribuido"; // modo de distribuição N2
  nome: string;
  descricao?: string;
  ativo?: boolean;
  created_at?: string;
  linhas?: RateioRegraLinha[];
};

export type RateioRegraLinha = {
  id: string;
  regra_id: string;
  ciclo_id?: string;          // null = overhead sem ciclo específico
  percentual: number;         // 0–100; soma das linhas deve ser 100
  descricao?: string;
  ordem?: number;
  created_at?: string;
};

// ── Rateio Global (inter-fazendas) ────────────────────────────
export type RateioGlobal = {
  id: string;
  conta_id: string;
  ano_safra_label: string;        // legado — label livre
  ano_safra_id?: string;          // FK preferida (Migration 158)
  tipo?: "area_ciclos" | "atribuido"; // modo de distribuição N1
  centro_custo_id?: string;
  nome: string;
  descricao?: string;
  ativo?: boolean;
  created_at?: string;
  // carregados em memória
  fazendas?: RateioGlobalFazenda[];
};

export type RateioGlobalFazenda = {
  id: string;
  regra_global_id: string;
  fazenda_id: string;
  percentual: number;
  ordem?: number;
  created_at?: string;
  // carregados em memória
  ciclos?: RateioGlobalCiclo[];
};

export type RateioGlobalCiclo = {
  id: string;
  rateio_fazenda_id: string;
  ciclo_id: string;
  percentual: number;
  descricao?: string;
  ordem?: number;
  created_at?: string;
};

// ── Operações Gerenciais / Plano de Contas ───────────────────
// Cadastro de Operações Gerenciais
export type OperacaoGerencial = {
  ids_equivalentes?: string[];   // listas deduplicadas: ids de todas as cópias (fazendas/global) desta classificação
  id: string;
  fazenda_id: string | null;
  conta_id?: string | null;     // NULL = padrão Raccotlo; NOT NULL = adição do cliente
  classificacao: string;        // ex: "1.01.01.01.001"
  descricao: string;
  tipo: "receita" | "despesa";
  parent_id?: string;           // hierarquia de plano de contas
  tipo_lcdpr?: string;          // "1-NF", "2-Recibo", "3-Folha", "4-Pró-Labore", "5-Outros"
  codigo_lcdpr?: string | null; // "101"-"199" receita, "201"-"299" despesa; null = não entra no LCDPR
  inativo?: boolean;
  informa_complemento?: boolean;
  escopo_cc?: "global" | "fazenda" | "ciclo" | null; // escopo de alocação de custo (Migration 158)

  // ── Aba Principal — Lançamentos nas telas ──
  permite_notas_fiscais?: boolean;
  // Seção 455: marca por documento de entrada (NULL = regra antiga, ver lib/og-documentos.ts)
  permite_nf_produtos?: boolean | null;
  permite_nfs?: boolean | null;
  permite_cte?: boolean | null;
  permite_cp_cr?: boolean;
  permite_adiantamentos?: boolean;
  permite_tesouraria?: boolean;
  permite_baixas?: boolean;
  permite_custo_produto?: boolean;
  permite_contrato_financeiro?: boolean;

  // ── Aba Principal — Lançamentos específicos ──
  permite_estoque?: boolean;
  permite_pedidos_venda?: boolean;
  permite_manutencao?: boolean;
  permite_combustivel?: boolean;
  marcar_fiscal_padrao?: boolean;
  permite_energia_eletrica?: boolean;

  // ── Aba Estoque ──
  operacao_estoque?: "entrada" | "saida" | "neutra";
  tipo_item_estoque?: string;
  tipo_custo_estoque?: "gasto" | "ajuste" | "contrato" | "nenhum";

  // ── Aba Fiscal ──
  obs_legal?: string;
  natureza_receita?: string;
  // Impostos: "icms","funrural","fethab1","fethab2","iagro","senar","cbs","ibs_estadual"
  impostos?: string[];

  // ── Aba Financeiro/Custos ──
  gerar_financeiro?: boolean;
  gerar_financeiro_gerencial?: boolean;
  valida_propriedade?: boolean;
  custo_absorcao?: boolean;
  custo_abc?: boolean;
  atualizar_custo_estoque?: boolean;
  manutencao_reparos?: boolean;
  gerar_depreciacao?: boolean;

  // ── Aba Configuração Plano de Contas ──
  tipo_formula?: "baixas" | "tesouraria" | "adiantamentos";
  modelo_contabil?: string;

  // ── Aba Contabilidade ──
  conta_debito?: string;    // código da conta contábil de débito
  conta_credito?: string;   // código da conta contábil de crédito

  // ── Histórico Tesouraria ──
  // Liga a operação ao tipo de movimentação na Tesouraria
  historico_tesouraria_id?: number;    // ex: 1=PAGAMENTO CONTAS, 3=RECEBIMENTO CONTAS, 345=TRANSF. VALORES
  historico_tesouraria_nome?: string;  // ex: "PAGAMENTO CONTAS"

  // ── Dados de referência internos ──
  ref_id?: number;

  created_at?: string;
};

// ── Histórico Fiscal (CFOP × Operação Gerencial) ─────────────
// Histórico Fiscal — define CFOPs e CSTs válidos por operação
export type OperacaoCfopFiscal = {
  id: string;
  operacao_gerencial_id: string;
  fazenda_id: string;
  cfop: string;                     // ex: "5101"
  descricao_cfop?: string;          // ex: "VENDA DE PRODUÇÃO DO ESTABELECIMENTO"
  cst_pis?: string;                 // ex: "08"
  cst_cofins?: string;              // ex: "08"
  tipo_pessoa?: string;             // "PF" | "PJ" | "Indiferente"
  ncm?: string;                     // NCM do produto (quando específico)
  operacao_nf?: string;             // ex: "Normal (Compra e Venda)"
  fins_exportacao?: boolean;
  compoe_faturamento?: boolean;
  ativo?: boolean;
  created_at?: string;
};

// ── Operações de Compra (simples) ────────────────────────────
// Campo "Operação" nos pedidos de compra — tipo simples, diferente do Plano de Contas
export type OperacaoCompra = {
  id: string;
  fazenda_id: string;
  nome: string;
  tipo: "pedido" | "nf" | "ambos";   // onde aparece: só pedido, só NF, ou ambos
  descricao?: string;
  ativo?: boolean;
  created_at?: string;
};

// ── Formas de Pagamento ───────────────────────────────────────
export type FormaPagamento = {
  id: string;
  fazenda_id: string;
  nome: string;      // "À Vista", "30 dias", "30/60 dias" …
  parcelas?: number;
  dias?: string;     // "30/60/90" — intervalo livre
  descricao?: string;
  ativo?: boolean;
  created_at?: string;
};

// ── Regras de Classificação Automática ───────────────────────
// Sugerem operação gerencial + CC quando uma NF é lançada
export type RegraClassificacao = {
  id: string;
  fazenda_id: string;
  nome: string;
  // Critérios de match — todos os preenchidos devem bater (AND)
  fornecedor_cnpj?: string;         // CNPJ exato (normalizado, só dígitos)
  fornecedor_nome_contem?: string;  // substring case-insensitive no nome
  ncm?: string;                     // começa com este código NCM
  cfop?: string;                    // começa com este CFOP
  descricao_contem?: string;        // item.descricao_nf contém (case-insensitive)
  // Sugestões aplicadas quando a regra bate
  operacao_gerencial_id?: string;
  centro_custo_id?: string;
  // Meta
  prioridade?: number;              // maior = mais alta; empate → created_at mais recente
  ativo?: boolean;
  created_at?: string;
};

// ── Learning / Aprendizagem ───────────────────────────────────
export type LearningProgress = {
  id: string;
  fazenda_id: string;
  user_id: string;
  lesson_id: string;
  completed: boolean;
  completed_at?: string;
  created_at?: string;
};

// ── Controller / Alertas ──────────────────────────────────────
export type ControllerAlerta = {
  id: string;
  fazenda_id: string;
  categoria: "Fiscal" | "Financeiro" | "Contratos" | "Lavoura" | "Cadastros" | "Estoque" | "Arrendamentos";
  severidade: "critico" | "alto" | "medio" | "baixo";
  titulo: string;
  descricao: string;
  affected_id?: string;
  affected_module?: string;
  suggested_action?: string;
  check_key: string;
  first_seen_at?: string;
  acknowledged_at?: string;
  acknowledged_by?: string;
  resolved_at?: string;
  created_at?: string;
};

// ── Suporte IA ────────────────────────────────────────────────
export type SuporteConversa = {
  id: string;
  fazenda_id: string;
  user_id: string;
  titulo?: string;
  created_at?: string;
  updated_at?: string;
};

export type SuporteMensagem = {
  id: string;
  conversa_id: string;
  fazenda_id: string;
  role: "user" | "assistant";
  content: string;
  created_at?: string;
};

// ── SIEG — Integração Fiscal Automática ──────────────────────
export type NfImportadaSieg = {
  id: string;
  fazenda_id: string;
  chave_acesso: string;
  numero?: string;
  serie?: string;
  data_emissao?: string;
  cnpj_emitente: string;
  nome_emitente?: string;
  valor_total?: number;
  xml_storage_path?: string;
  status: "pendente" | "classificada" | "ignorada" | "erro" | "cancelada";
  pessoa_id?: string;
  cp_id?: string;
  lancamento_id?: string;   // FK lancamentos.id — vínculo com previsão convertida em CP real
  classificada_em?: string;
  classificada_por?: string;
  obs?: string;
  erro_msg?: string;
  created_at?: string;
};

export type NfImportadaItemSieg = {
  id: string;
  nf_id: string;
  numero_item?: number;
  codigo_produto?: string;
  descricao: string;
  ncm?: string;
  cfop?: string;
  quantidade?: number;
  unidade?: string;
  valor_unitario?: number;
  valor_total?: number;
  insumo_id?: string;
  categoria?: string;
  centro_custo_id?: string;
  classificado_automaticamente?: boolean;
  regra_id?: string;
  og_id?: string;
  // Rastro de auditoria IA
  ia_classificado?: boolean;
  ia_confianca?: "alta" | "media" | "baixa";
  ia_motivo?: string;
  status_item: "pendente" | "classificado" | "sem_match" | "ignorado";
};

export type RegraClassificacaoNf = {
  id: string;
  fazenda_id: string;
  nome_regra?: string;
  tipo_nf?: "produto" | "servico";
  cnpj_emitente?: string;
  ncm?: string;
  descricao_contem?: string;
  insumo_id?: string;
  categoria?: string;
  centro_custo_id?: string;
  operacao_gerencial_id?: string;
  ativo: boolean;
  criada_por?: string;
  created_at?: string;
  ultima_aplicacao?: string;
  qtd_aplicacoes?: number;
};

export type ConfiguracaoAutomacao = {
  id: string;
  fazenda_id: string;
  automacao_id: string;
  ativa: boolean;
  config?: Record<string, unknown>;
  created_at?: string;
};

// ── Adiantamento a Fornecedores ───────────────────────────────
export type AdiantamentoFornecedor = {
  id: string;
  conta_id?: string | null;     // cliente dono do adiantamento (Seção 478) — escopo de listagem e acesso
  fazenda_id: string;           // só a fazenda do título no CP (LCDPR/SPED)
  pessoa_id?: string;           // FK pessoas — fornecedor
  descricao: string;
  nr_documento?: string;        // nº pedido, contrato, recibo
  data_emissao: string;
  data_previsao?: string;       // previsão de entrega / aplicação
  valor: number;
  moeda: "BRL" | "USD";
  cotacao_usd?: number;
  pagamentos?: import("./financeiro/adiantamentos-fornecedor").PagamentoAdiantamento[];
  saldo_a_pagar?: number | null; // na moeda do adiantamento; diferente do crédito ainda não compensado
  credito_disponivel?: number; // somente o principal efetivamente pago, na moeda do adiantamento
  pedido_numero?: string | null;
  valor_aplicado: number;       // total já aplicado (acumulado)
  status: "em_aberto" | "parcial" | "aplicado" | "cancelado";
  lancamento_id?: string;       // FK lancamentos — CP gerado
  pedido_compra_id?: string | null; // FK pedidos_compra — opcional: nem toda compra exige pedido (Seção 419)
  conta_bancaria_id?: string;
  ano_safra_id?: string;
  observacao?: string;
  created_at?: string;
};

export type AdiantamentoAplicacao = {
  id: string;
  adiantamento_id: string;
  fazenda_id: string;
  descricao: string;
  valor_aplicado: number;
  data_aplicacao: string;
  nf_entrada_id?: string;
  nr_nf?: string;
  lancamento_id?: string;  // FK lancamentos — CP abatido por esta aplicação
  created_at?: string;
};

// ── Pendências Operacionais (bot) ─────────────────────────────
export type ImovelUrbano = {
  id: string;
  fazenda_id: string;
  matricula?: string;
  tipo: "apartamento" | "casa" | "comercial" | "terreno" | "outro";
  descricao: string;
  logradouro?: string;
  numero_end?: string;
  complemento?: string;
  bairro?: string;
  cep?: string;
  municipio?: string;
  estado: string;
  area_m2?: number;
  valor_avaliacao?: number;
  observacao?: string;
  created_at?: string;
};

// ─── Parceria Agrícola & Grupo Econômico ─────────────────────────────────────

export type ParceriaTipo =
  | "parceria_agricola"   // Lei 4.504/1964 — contrato em que ambos arriscam na produção
  | "meacao"              // 50/50 clássico
  | "condominio_rural"    // múltiplos registros no mesmo NIRF
  | "grupo_economico"     // PJs sob mesmo controle (não é parceria em sentido estrito)
  | "barter";             // troca de produção por insumos (triangulação)

export type Parceria = {
  id: string;
  conta_id: string;
  nome: string;
  tipo: ParceriaTipo;
  descricao?: string;
  data_inicio?: string;
  data_fim?: string;
  ativa: boolean;
  produtor_responsavel_id?: string;
  modelo_nfe: "centralizado" | "fracionado";
  observacao?: string;
  created_at?: string;
};

export type PapelParceiro =
  | "parceiro"
  | "parceiro_terra"       // entra com a terra
  | "parceiro_maquinas"    // entra com implementos e mão de obra
  | "parceiro_capital"     // entra com insumos / financiamento
  | "administrador";       // gestão e operação sem ativo próprio

export type ParceriaParticipante = {
  id: string;
  parceria_id: string;
  produtor_id?: string;
  nome_override?: string;
  cpf_cnpj_override?: string;
  percentual: number;        // 0 < x ≤ 100
  papel: PapelParceiro;
  responsavel_nfe: boolean;
  conta_bancaria_id?: string;
  observacao?: string;
  created_at?: string;
  // joins
  produtor?: { nome: string; cpf_cnpj: string };
};

export type ParceriaArea = {
  id: string;
  parceria_id: string;
  talhao_id?: string;
  ciclo_id?: string;
  area_ha_override?: number;
  percentual_override?: number;
  created_at?: string;
  // joins
  talhao?: { nome: string; area_ha: number };
  ciclo?: { descricao: string };
};

export type TipoCusto =
  | "semente" | "fertilizante" | "defensivo" | "correcao_solo"
  | "operacao_mecanizada" | "arrendamento" | "mao_obra"
  | "combustivel" | "manutencao" | "administrativo" | "todos";

export type ParceriaDistribuicao = {
  id: string;
  parceria_id: string;
  participante_id: string;
  tipo_custo: TipoCusto;
  percentual: number;
  observacao?: string;
};

export type ParceriaApuracao = {
  id: string;
  parceria_id: string;
  ciclo_id?: string;
  ano_safra_id?: string;
  receita_total: number;
  custo_total: number;
  resultado_liquido: number;
  status: "rascunho" | "aprovada" | "lancada_sped";
  data_apuracao?: string;
  observacao?: string;
  created_at?: string;
};

export type ParceriaApuracaoCota = {
  id: string;
  apuracao_id: string;
  participante_id: string;
  receita_cota: number;
  custo_cota: number;
  resultado_cota: number;
  conta_debito?: string;
  conta_credito?: string;
  lancado_sped: boolean;
};

export type GrupoEconomicoTipo = "familiar" | "empresarial" | "cooperativa" | "condominio";

export type GrupoEconomico = {
  id: string;
  conta_id: string;
  nome: string;
  cnpj_controlador?: string;
  tipo: GrupoEconomicoTipo;
  created_at?: string;
};

export type PapelGrupo = "controladora" | "subsidiaria" | "coligada" | "equiparada";

export type GrupoEconomicoMembro = {
  id: string;
  grupo_id: string;
  fazenda_id?: string;
  produtor_id?: string;
  nome_entidade?: string;
  cpf_cnpj?: string;
  papel: PapelGrupo;
  percentual_participacao?: number;
  created_at?: string;
  // joins
  fazenda?: { nome: string };
  produtor?: { nome: string; cpf_cnpj: string };
};

// ─── Aplicação Aérea ─────────────────────────────────────────────────────────

export type TipoAeronave = "aviao" | "drone" | "helicoptero";
export type TipoAplicacaoAerea = "fungicida" | "inseticida" | "herbicida" | "fertilizante_foliar" | "dessecacao" | "bactericida" | "outros";

export type EmpresaAplicadora = {
  id: string;
  fazenda_id?: string | null;
  conta_id?: string | null;
  razao_social: string;
  cnpj?: string | null;
  cloa_numero?: string | null;
  cloa_vencimento?: string | null;
  responsavel_tecnico?: string | null;
  crea?: string | null;
  telefone?: string | null;
  email?: string | null;
  observacao?: string | null;
  ativo?: boolean;
  created_at?: string;
};

export type AplicacaoAerea = {
  id: string;
  fazenda_id: string;
  ciclo_id: string;
  empresa_aplicadora_id?: string | null;
  empresa_nome?: string | null;
  tipo_aeronave: TipoAeronave;
  aeronave_prefixo?: string | null;
  piloto?: string | null;
  tipo: TipoAplicacaoAerea;
  estadio_fenologico?: string | null;
  data_aplicacao: string;
  area_ha: number;
  volume_calda_l_ha?: number | null;
  altura_voo_m?: number | null;
  velocidade_vento_kmh?: number | null;
  temperatura_c?: number | null;
  umidade_rel_pct?: number | null;
  direcao_vento?: string | null;
  art_numero?: string | null;
  cloa_numero?: string | null;
  custo_ha?: number | null;
  custo_total?: number | null;
  observacao?: string | null;
  fiscal?: boolean;
  created_at?: string;
  // joins
  empresa_aplicadora?: { razao_social: string } | null;
  ciclo?: { cultura: string; descricao?: string } | null;
};

export type AplicacaoAereaTalhao = {
  id: string;
  aplicacao_id: string;
  talhao_id: string;
  area_ha?: number | null;
  // join
  talhao?: { nome: string; area_ha: number } | null;
};

export type AplicacaoAereaItem = {
  id: string;
  aplicacao_id: string;
  fazenda_id: string;
  insumo_id?: string | null;
  nome_produto: string;
  dose_ha: number;
  unidade: string;
  total_consumido?: number | null;
  valor_unitario?: number | null;
  custo_ha?: number | null;
  custo_total?: number | null;
};

export type PendenciaOperacional = {
  id: string;
  fazenda_id: string;
  tipo: string;
  subtipo?: string;
  status: "pendente" | "resolvida" | "cancelada";
  motivo?: string;
  descricao?: string;
  dados_originais: Record<string, unknown>;
  operacao_id?: string;
  produto_nome_pendente?: string;
  talhao_nome_pendente?: string;
  origem?: string;
  usuario_nome?: string;
  usuario_whatsapp?: string;
  criado_em?: string;
  resolvido_em?: string;
};

// ─── Tratamento de Sementes ───────────────────────────────────────────────────

export type TratamentoSementeStatus = "planejada" | "em_tratamento" | "concluida" | "cancelada";

export type TratamentoSemente = {
  id: string;
  fazenda_id: string;
  ciclo_id?: string | null;
  numero?: number | null;
  status: TratamentoSementeStatus;
  cultura?: string | null;
  cultivar?: string | null;
  lote_semente?: string | null;
  insumo_id?: string | null;          // semente crua do estoque
  deposito_origem_id?: string | null;
  deposito_destino_id?: string | null;
  quantidade_sc?: number | null;
  quantidade_kg?: number | null;       // quantidade_sc × 60
  volume_calda_ml_100kg?: number | null;
  data_planejada?: string | null;
  data_inicio?: string | null;
  data_conclusao?: string | null;
  operador?: string | null;
  equipamento?: string | null;
  observacao?: string | null;
  germinacao_pct?: number | null;
  vigor_pct?: number | null;
  umidade_pct?: number | null;
  created_at?: string;
  // joins
  tratamento_sementes_itens?: TratamentoSementeItem[];
};

export type TratamentoSementeItem = {
  id: string;
  tratamento_id: string;
  insumo_id?: string | null;
  produto_nome?: string | null;
  categoria?: string | null;           // fungicida | inseticida | inoculante | micronutriente | polimero | outro
  dose_100kg?: number | null;
  unidade?: string | null;             // mL | g | L | kg
  dose_total?: number | null;          // calculado
  consumo_real?: number | null;
  ordem?: number | null;
  created_at?: string;
};

export type TratamentoReceita = {
  id: string;
  fazenda_id: string;
  nome: string;
  cultura?: string | null;
  descricao?: string | null;
  created_at?: string;
  tratamento_receitas_itens?: TratamentoReceitaItem[];
};

export type TratamentoReceitaItem = {
  id: string;
  receita_id: string;
  insumo_id?: string | null;
  produto_nome?: string | null;
  categoria?: string | null;
  dose_100kg?: number | null;
  unidade?: string | null;
  ordem?: number | null;
  created_at?: string;
};

export type Ciot = {
  id: string;
  id_operacao: string;           // 12 dígitos — IdOperacaoTransporte da ANTT
  codigo_verificador: string;    // 4 dígitos — necessário para encerrar/cancelar
  protocolo?: string | null;
  cpf_cnpj_contratante: string;  // fazenda/embarcador
  cpf_cnpj_contratado: string;   // TAC
  valor_frete?: number | null;
  data_inicio?: string | null;
  data_fim?: string | null;
  placa?: string | null;
  mdfe_id?: string | null;
  ambiente?: "homologacao" | "producao";
  status?: "declarado" | "encerrado" | "cancelado";
  created_at?: string;
};

export type TaxaVariavelHistorico = {
  id?: string;
  indexador: string;   // CDI, IPCA, SELIC, TR, TJLP, TLP, INPC, IGP-M
  ano: number;
  mes: number;         // 1-12
  valor_pct: number;   // valor percentual anualizado (ex: 14.75 = 14,75% a.a.)
  fonte?: string;      // bcb, manual
  created_at?: string;
  updated_at?: string;
};

export type ConsorciRateio = {
  id?: string;
  consorcio_id: string;
  ciclo_id?: string | null;
  centro_custo_id?: string | null;
  percentual: number;
  created_at?: string;
  // join
  ciclo?: { id: string; descricao: string; cultura?: string | null };
};

export type TipoBem = "maquina_agricola" | "veiculo_leve" | "veiculo_pesado" | "imovel_rural" | "imovel_urbano" | "equipamento" | "outro";

export type Bem = {
  id: string;
  conta_id?: string | null;
  fazenda_id?: string | null;
  tipo: TipoBem;
  descricao: string;
  marca?: string | null;
  modelo?: string | null;
  ano_fabricacao?: number | null;
  placa?: string | null;
  numero_serie?: string | null;
  chassi?: string | null;
  matricula_imovel?: string | null;
  cartorio?: string | null;
  municipio?: string | null;
  estado?: string | null;
  area_ha?: number | null;
  valor_aquisicao?: number | null;
  data_aquisicao?: string | null;
  valor_mercado?: number | null;
  maquina_id?: string | null;
  observacao?: string | null;
  ativo: boolean;
  created_at?: string;
  // computed (joins)
  consorcios_vinculados?: BemConsorcioVinculo[];
};

export type BemConsorcioVinculo = {
  id: string;
  bem_id: string;
  consorcio_id: string;
  // join data
  consorcio?: {
    id: string;
    administradora: string;
    numero_cota: string;
    grupo?: string;
    tipo_bem: string;
    valor_credito: number;
    valor_parcela_mensal: number;
    total_parcelas: number;
    parcelas_pagas: number;
    status: string;
  };
};

export type ContratoCT = {
  id: string;
  fazenda_id: string;
  conta_id?: string | null;
  numero?: string | null;
  status: "negociacao" | "assinado" | "escriturado" | "registrado" | "encerrado" | "cancelado";
  // Imóvel
  imovel_nome: string;
  imovel_municipio?: string | null;
  imovel_uf?: string | null;
  imovel_area_total_ha?: number | null;
  imovel_area_terra_nua_ha?: number | null;
  imovel_matricula?: string | null;
  imovel_car?: string | null;
  imovel_nirf?: string | null;
  // Partes
  vendedor_id?: string | null;
  comprador_produtor_id?: string | null;
  corretor_id?: string | null;
  comissao_corretor_pct?: number | null;
  // Valor
  valor_total: number;
  valor_terra_nua?: number | null;
  valor_benfeitorias?: number | null;
  itbi_valor?: number | null;
  itbi_pago?: boolean | null;
  data_contrato?: string | null;
  data_previsao_escritura?: string | null;
  // Pagamento
  forma_pagamento?: "a_vista" | "financiamento" | "parcelado_vendedor" | "misto" | null;
  valor_entrada?: number | null;
  data_entrada?: string | null;
  contrato_financeiro_id?: string | null;
  num_parcelas_vendedor?: number | null;
  // Cartório
  cartorio_nome?: string | null;
  escritura_numero?: string | null;
  escritura_data?: string | null;
  registro_numero?: string | null;
  registro_data?: string | null;
  custo_cartorio?: number | null;
  observacoes?: string | null;
  created_at: string;
};

export type CctPagamento = {
  id: string;
  contrato_id: string;
  fazenda_id: string;
  data_vencimento: string;
  valor: number;
  status: "pendente" | "pago" | "atrasado";
  data_pagamento?: string | null;
  observacao?: string | null;
};

// ── Cartões de Crédito ────────────────────────────────────────────────────────
export type CartaoCredito = {
  id: string;
  conta_id: string;
  fazenda_id?: string | null;
  titular: string;
  banco?: string | null;
  bandeira: "visa" | "master" | "elo" | "amex" | "hipercard" | "outros";
  numero_final?: string | null;
  dia_fechamento: number;
  dia_vencimento: number;
  limite?: number | null;
  ativo: boolean;
  observacao?: string | null;
  created_at: string;
};

export type FaturaCartao = {
  id: string;
  cartao_id: string;
  conta_id?: string | null;
  fazenda_id?: string | null;
  mes: number;
  ano: number;
  data_fechamento: string;
  data_vencimento: string;
  valor_total: number;
  status: "aberta" | "fechada" | "paga";
  lancamento_cp_id?: string | null;
  created_at: string;
  // joins
  cartao?: CartaoCredito;
};

// ── Notas Próprias de Outro Sistema (Seção 316) ────────────────
// Documento onde o CLIENTE é o emitente, mas foi autorizado em outro
// sistema (ERP antigo, sistema paralelo) — só registro/arquivo, nunca
// gera financeiro; pode opcionalmente movimentar estoque (baixa de saída).
export type NotaPropriaExterna = {
  id: string;
  fazenda_id: string;
  conta_id?: string;
  numero?: string;
  serie?: string;
  chave_acesso?: string;
  natureza?: string;
  data_emissao?: string;
  cnpj_emitente?: string;
  nome_emitente?: string;
  cnpj_destinatario?: string;
  nome_destinatario?: string;
  valor_total?: number;
  origem_entrada?: "xml" | "chave" | "manual";
  movimenta_estoque: boolean;
  deposito_origem_id?: string;
  status: "registrada" | "processada" | "estornada" | "cancelada";
  xml_content?: string;
  observacao?: string;
  processado_por?: string;
  created_at?: string;
};

export type NotaPropriaExternaItem = {
  id: string;
  nota_id: string;
  insumo_id?: string;
  descricao_produto: string;
  unidade?: string;
  quantidade: number;
  valor_unitario?: number;
  valor_total?: number;
  created_at?: string;
};
