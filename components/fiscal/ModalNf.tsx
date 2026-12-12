"use client";
import OpcoesUnidade from "../OpcoesUnidade";
import { cstExibicaoPorCfop, OPCOES_CST_ICMS } from "../../lib/nfe/cst-por-cfop";
import { RETORNO_DE_REMESSA, finalidadeDoRetorno, naturezaDoRetorno } from "../../lib/fiscal/retorno-bem-terceiro";
import AvisoAdiantamentoFornecedor from "../financeiro/AvisoAdiantamentoFornecedor";
// ═══════════════════════════════════════════════════════════════════════════
// Modal de NF de Produtos (NF-e de entrada/compra) — extraído de
// app/compras/nf/page.tsx (01/10/2026, Fase 2 da unificação de Documentos
// Fiscais, núcleo apenas — ver decisão do dono: devolução, remessa logística,
// reclassificação pós-processamento e ações em lote NÃO foram migradas,
// continuam só em app/compras/nf/page.tsx, que segue existindo e
// funcionando sozinho, intocado).
//
// Núcleo migrado: wizard completo (cabeçalho + itens, incluindo importação
// por XML/chave de acesso/Sieg e todas as guards de validação), salvar
// rascunho, processar (estoque + CP + VEF + retorno de bem do imobilizado),
// excluir (com verificação de lançamento/conciliação) e estornar. Toda a
// lógica foi preservada EXATAMENTE como estava — só a casca mudou (recebe
// {id, onClose, onSaved} em vez de ser a página inteira).
// ═══════════════════════════════════════════════════════════════════════════
import styles from "./ModalNf.module.css";
import { fazendaDoProdutor } from "../../lib/fazenda-de";
import { hojeLocal } from "../../lib/data-local";
import { listarCartoesDaConta } from "../../lib/db";
import type { CartaoCredito } from "../../lib/supabase";
import SelectField from "../SelectField";
import InputData from "../../components/InputData";
import { confirmarAcao } from "../../components/ConfirmarAcao";
import ModalCadastroFornecedor from "./ModalCadastroFornecedor";
import { CFOPS_COMPRA_BEM, CFOPS_BEM_SEM_PAGAMENTO, CFOPS_RETORNO_DE_REMESSA, CFOPS_RETORNO_ARMAZENAGEM } from "../../lib/cfop-imobilizado";
import { useRouter } from "next/navigation";
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  criarNfEntrada, atualizarNfEntrada,
  listarNfEntradaItens, criarNfEntradaItem,
  processarNfEntrada, verificarMovimentoEmpresaNf, registrarAutorizacaoMovimentoEmpresa,
  limparMovimentacoesEFinanceiroDaNf,
  listarInsumosParaConta,
  criarInsumo,
  listarDepositosMulti,
  listarPessoasDaConta,
  criarPessoa,
  listarIEsDoProdutor,
  listarCentrosCustoGeralDaConta,
  listarOperacoesGerenciaisAtivasDaConta,
  verificarExclusaoNf,
  listarMaquinas, criarMaquina, ogDaLista, listarVeiculosUnificados, listarFuncionarios, type VeiculoUnificado,
  listarBombasDoCliente,
  listarAnosSafra,
  listarCiclosDoCliente,
  listarPedidoCompraItens,
  
  processarDevolucaoCompra, devolvidoPorItem, criarNotaFiscal, insumoAtivo, listarProdutoresDaConta } from "../../lib/db";
import type { ItemDevolucao } from "../../lib/db";
import { ieDaDevolucao, ieDoDestinatarioNoXml, itemDevolvivel, itensDoXmlNfe, municipioDoDestinatarioNoXml, podeDevolverNf, precoEDescontoDoItem, valoresDaDevolucao, type ValoresDevolucao } from "../../lib/fiscal/devolucao-compra";
import { SeletorIE, useDadosEmissao } from "./EmissaoNfe";
import { useAuth } from "../AuthProvider";
import type { NfEntrada, NfEntradaItem, Insumo, Deposito, BombaCombustivel, Pessoa, CentroCusto, OperacaoGerencial, Maquina, AnoSafra, Ciclo, ProdutorIE, PedidoCompraItem } from "../../lib/supabase";
import { supabase } from "../../lib/supabase";
import { regraParaItem, regraDoFornecedor, preenchimentoDoItem, ogDaNota, regraDoItemProcessado, mesmaChave, tipoDaNotaPelaCategoria, insumoDaCategoria, ROTULO_CATEGORIA_REGRA, type RegraNf } from "../../lib/fiscal/regras-classificacao";
import { tipoMaquinaDaDescricao, aquisicaoParaAtualizar } from "../../lib/maquinas/da-nf";
import InputNumerico from "../InputNumerico";
import SelectBusca from "../SelectBusca";
import { estornarNfComConfirmacao } from "../../lib/fiscal/estornar-nf-cliente";
import { cobrancaDaNf, motivoSemCp, CFOPS_ENTREGA_FUTURA, CFOPS_REMESSA_BEM, CFOPS_SIMPLES_FATURAMENTO } from "../../lib/fiscal/cfop-cobranca";
import { alocarRemessa } from "../../lib/estoque/entrega-futura";
import { chavesReferenciadas } from "../../lib/fiscal/retorno-rateio";
import { comJanelaEspelho, mostrarEspelhoNfe, type JanelaEspelho } from "../../lib/fiscal/espelho-cliente";

// ─────────────────────────────────────────────────────────────
// Estilos base
// ─────────────────────────────────────────────────────────────
const inp: React.CSSProperties = { width: "100%", padding: "8px 10px", border: "0.5px solid var(--border-table)", borderRadius: 8, fontSize: 13, color: "var(--text-1)", background: "var(--bg-input)", boxSizing: "border-box", outline: "none" };
const lbl: React.CSSProperties = { fontSize: 11, color: "var(--text-2)", marginBottom: 4, display: "block" };
const btnV: React.CSSProperties = { padding: "8px 20px", background: "#1A5C38", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, cursor: "pointer", fontSize: 13 };
const btnR: React.CSSProperties = { padding: "8px 18px", border: "0.5px solid var(--border-table)", borderRadius: 8, background: "transparent", cursor: "pointer", fontSize: 13, color: "var(--text-1)" };
const card: React.CSSProperties = { background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border-table)", padding: "18px 20px", marginBottom: 16 };

const fmtBRL = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
// Valor unitário aparece com 5 casas (preço de insumo/peça costuma ter mais que centavos); o total continua em centavos.
const fmtUnit = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 5, maximumFractionDigits: 5 });
const arred2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
const fmtData = (s?: string) => s ? new Date(s + "T12:00:00").toLocaleDateString("pt-BR") : "—";

const CFOP_NATUREZA: Record<string, string> = {
  "1101": "Compra para industrialização",
  "1102": "Compra para comercialização",
  "1113": "Compra de material para uso ou consumo",
  "1116": "Compra para industrialização originada de encomenda",
  "1201": "Devolução de venda de produção do estabelecimento",
  "1202": "Devolução de venda de mercadoria adquirida ou recebida de terceiros",
  "1551": "Compra de bem para o ativo imobilizado",
  "1552": "Transferência de bem do ativo imobilizado",
  "1554": "Retorno de bem do ativo imobilizado que tenha saído para uso fora do estabelecimento",
  "1555": "Entrada de bem do ativo imobilizado de terceiro, remetido para uso no estabelecimento",
  "2552": "Transferência de bem do ativo imobilizado",
  "2554": "Retorno de bem do ativo imobilizado que tenha saído para uso fora do estabelecimento",
  "2555": "Entrada de bem do ativo imobilizado de terceiro, remetido para uso no estabelecimento",
  "1556": "Compra de bem para o ativo imobilizado",
  "1652": "Compra de combustível e lubrificantes por consumidor ou usuário final",
  "1653": "Compra de combustível e lubrificantes para uso em processo de industrialização",
  "1654": "Compra de combustível para uso em transporte rodoviário de carga",
  "2101": "Compra para industrialização",
  "2102": "Compra para comercialização",
  "2113": "Compra de material para uso ou consumo",
  "2116": "Compra para industrialização originada de encomenda",
  "2551": "Compra de bem para o ativo imobilizado",
  "2556": "Compra de bem para o ativo imobilizado",
  "2652": "Compra de combustível e lubrificantes por consumidor ou usuário final",
  "2653": "Compra de combustível e lubrificantes para uso em processo de industrialização",
  "3101": "Compra para industrialização",
  "3102": "Compra para comercialização",
  "5101": "Venda de produção do estabelecimento",
  "5102": "Venda de mercadoria adquirida ou recebida de terceiros",
  "5554": "Remessa de bem do ativo imobilizado para uso fora do estabelecimento",
  "6101": "Venda de produção do estabelecimento",
  "6102": "Venda de mercadoria adquirida ou recebida de terceiros",
  "6554": "Remessa de bem do ativo imobilizado para uso fora do estabelecimento",
};

// CFOPs de compra/remessa de bem do ativo imobilizado — não é insumo de estoque nem despesa
// operacional, é investimento (CAPEX). Item nesse CFOP entra como "Direto" (sem mexer em estoque)
// e a Operação Gerencial vai pra "AQUISIÇÃO DE MAQ. / EQUIP. / IMPLEM." (2.03.01.003), que já é
// excluída do DRE — decisão do dono, 23/09/2026, pra não precisar classificar isso na mão toda vez.
const CFOPS_ATIVO_IMOBILIZADO = new Set([...Array.from(CFOPS_COMPRA_BEM), ...Array.from(CFOPS_REMESSA_BEM), ...Array.from(CFOPS_BEM_SEM_PAGAMENTO)]);
function tipoApropDeCfop(cfop: string | undefined, fallback: NfEntradaItem["tipo_apropiacao"]): NfEntradaItem["tipo_apropiacao"] {
  return CFOPS_ATIVO_IMOBILIZADO.has((cfop ?? "").trim()) ? "direto" : fallback;
}
const OG_ATIVO_IMOBILIZADO_CODIGO = "2.03.01.003";

function badge(texto: string, bg = "#E8E8E8", color = "#0D0D0D") {
  return <span style={{ fontSize: 10, background: bg, color, padding: "2px 7px", borderRadius: 8, fontWeight: 600, whiteSpace: "nowrap" }}>{texto}</span>;
}

const STATUS_META: Record<string, { bg: string; cl: string; label: string }> = {
  digitando:  { bg: "#FFF3E0", cl: "#7B4A00", label: "Digitando"  },
  pendente:   { bg: "#FBF3E0", cl: "#C9921B", label: "Pendente"   },
  processada: { bg: "#E8F5E9", cl: "#1A6B3C", label: "Processada" },
  cancelada:  { bg: "#FCEBEB", cl: "#791F1F", label: "Cancelada"  },
};
const TIPO_META: Record<string, { bg: string; cl: string; label: string }> = {
  consumo:          { bg: "#F3E8FF", cl: "#6B21A8", label: "Consumo"      },
  insumos:          { bg: "#E8E8E8", cl: "#0D0D0D", label: "Insumos"      },
  combustivel:      { bg: "#FFF0E0", cl: "#7C3A00", label: "Combustível"  },
  pecas:            { bg: "#E0F0FF", cl: "#0A4B8C", label: "Peças / Manut." },
  custo_direto:     { bg: "#E8F5E9", cl: "#1A6B3C", label: "Aprop. Direta" },
  imobilizado:      { bg: "#EDE9FB", cl: "#4B3B9B", label: "Imobilizado" },
  vef:              { bg: "#FAEEDA", cl: "#633806", label: "VEF"           },
  remessa:          { bg: "#E6F1FB", cl: "#0C447C", label: "Remessa"       },
  devolucao_compra: { bg: "#FCEBEB", cl: "#791F1F", label: "Devolução"     },
};
const ORIGEM_META: Record<string, { label: string }> = {
  manual: { label: "Manual"  },
  xml:    { label: "XML"     },
  sieg:   { label: "Sieg"    },
};

const MAN_CFG = [
  { tipo: 0, label: "Ciência",       cor: "#444444", bg: "#F2F2F2", status: "ciencia",        justObrig: false },
  { tipo: 1, label: "Confirmar",     cor: "#16A34A", bg: "#DCFCE7", status: "confirmada",      justObrig: false },
  { tipo: 2, label: "Desconhecer",   cor: "#C9921B", bg: "#FBF3E0", status: "desconhecimento", justObrig: true  },
  { tipo: 3, label: "Não Realizada", cor: "#E24B4A", bg: "#FFF0F0", status: "nao_realizada",   justObrig: true  },
] as const;
type ManStatus = "pendente"|"ciencia"|"confirmada"|"desconhecimento"|"nao_realizada";
const MAN_ST: Record<ManStatus, { label: string; short: string; cor: string; bg: string }> = {
  pendente:        { label: "Pendente",        short: "Pend.", cor: "var(--text-3)",    bg: "#F3F4F6" },
  ciencia:         { label: "Ciência",         short: "Ci.",   cor: "#444444", bg: "#F2F2F2" },
  confirmada:      { label: "Confirmada",      short: "Conf.", cor: "#16A34A", bg: "#DCFCE7" },
  desconhecimento: { label: "Desconhecimento", short: "Desc.", cor: "#C9921B", bg: "#FBF3E0" },
  nao_realizada:   { label: "Não Realizada",   short: "N.R.",  cor: "#E24B4A", bg: "#FFF0F0" },
};
const fmtDoc = (s: string) => s.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");

// ─────────────────────────────────────────────────────────────
// Tabela de conversão de unidades
// ─────────────────────────────────────────────────────────────
interface ConversaoConfig {
  key: string;          // "bag→kg", "ton→kg", etc.
  de: string;           // unidade NF normalizada (lowercase)
  para: string;         // unidade catálogo (lowercase)
  fator: number | null; // null = manual (usuário informa qtd total)
  tipo: "auto" | "manual";
  labelSelect: string;  // texto no <select>
  labelPara: string;    // rótulo da unidade destino no campo extra
}

const TABELA_CONVERSAO: ConversaoConfig[] = [
  { key: "bag→kg",    de: "bag",   para: "kg",    fator: null,    tipo: "manual", labelSelect: "Bag → Kg  (manual)",  labelPara: "kg"   },
  { key: "bag→g",     de: "bag",   para: "g",     fator: null,    tipo: "manual", labelSelect: "Bag → g   (manual)",  labelPara: "g"    },
  { key: "ton→kg",    de: "ton",   para: "kg",    fator: 1000,    tipo: "auto",   labelSelect: "Ton → Kg  (×1000)",   labelPara: "kg"   },
  { key: "kg→ton",    de: "kg",    para: "ton",   fator: 0.001,   tipo: "auto",   labelSelect: "Kg → Ton  (÷1000)",   labelPara: "ton"  },
  { key: "kg→g",      de: "kg",    para: "g",     fator: 1000,    tipo: "auto",   labelSelect: "Kg → g    (×1000)",   labelPara: "g"    },
  { key: "g→kg",      de: "g",     para: "kg",    fator: 0.001,   tipo: "auto",   labelSelect: "g → Kg    (÷1000)",   labelPara: "kg"   },
  { key: "l→ml",      de: "l",     para: "ml",    fator: 1000,    tipo: "auto",   labelSelect: "L → mL    (×1000)",   labelPara: "mL"   },
  { key: "ml→l",      de: "ml",    para: "l",     fator: 0.001,   tipo: "auto",   labelSelect: "mL → L    (÷1000)",   labelPara: "L"    },
  { key: "galao→l",   de: "galao", para: "l",     fator: null,    tipo: "manual", labelSelect: "Galão → L (manual)",  labelPara: "L"    },
  { key: "l→galao",   de: "l",     para: "galao", fator: null,    tipo: "manual", labelSelect: "L → Galão (manual)",  labelPara: "galão"},
  // Unidade (caixa/pacote/item) e Caixa não têm peso/volume fixo — sempre manual (depende do produto).
  { key: "un→l",      de: "un",    para: "l",     fator: null,    tipo: "manual", labelSelect: "Un → L    (manual)",  labelPara: "L"    },
  { key: "l→un",       de: "l",    para: "un",    fator: null,    tipo: "manual", labelSelect: "L → Un    (manual)",  labelPara: "un"   },
  { key: "un→kg",     de: "un",    para: "kg",    fator: null,    tipo: "manual", labelSelect: "Un → Kg   (manual)",  labelPara: "kg"   },
  { key: "kg→un",      de: "kg",   para: "un",    fator: null,    tipo: "manual", labelSelect: "Kg → Un   (manual)",  labelPara: "un"   },
  { key: "cx→kg",     de: "cx",    para: "kg",    fator: null,    tipo: "manual", labelSelect: "Caixa → Kg (manual)", labelPara: "kg"   },
  { key: "kg→cx",      de: "kg",   para: "cx",    fator: null,    tipo: "manual", labelSelect: "Kg → Caixa (manual)", labelPara: "cx"   },
];

// Deriva Insumo.tipo ("insumo" | "produto") a partir da categoria — mesmo critério do
// comentário no tipo Insumo (lib/supabase.ts): "insumo" = insumos agrícolas de verdade
// (inclusive os legados micronutriente/biologico/inoculante), "produto" = tudo o mais
// (peças, material, escritório, combustível, produto agrícola…). Nunca gravar "produto"
// fixo — categorias agrícolas cadastradas assim ficam invisíveis/erradas na Posição de
// Estoque e no Kardex.
const CATEGORIAS_INSUMO_AGRICOLA = new Set(["semente", "fertilizante", "defensivo", "corretivo", "micronutriente", "biologico", "inoculante"]);
function tipoPorCategoria(categoria: string): "insumo" | "produto" {
  return CATEGORIAS_INSUMO_AGRICOLA.has(categoria) ? "insumo" : "produto";
}

// Normaliza antes de resolver alias: minúsculas, sem acento, sem espaço/ponto — assim
// "Ton.", "TON", "Big Bag", "Kg." etc. caem todas na mesma chave de lookup.
function normUnidade(u: string) {
  return (u || "")
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[\s.]/g, "");
}

// Variações reais encontradas em XML de NF-e / digitação manual → forma canônica usada
// em TABELA_CONVERSAO.de/para. Cada unidade listada pelo usuário (e seus plurais/abreviações
// mais comuns) aponta para a mesma chave.
const UNIDADE_ALIASES: Record<string, string> = {
  // Tonelada
  ton: "ton", tn: "ton", t: "ton", tonelada: "ton", toneladas: "ton",
  // Kilo
  kg: "kg", ql: "kg", k: "kg", kilo: "kg", kilos: "kg", quilo: "kg", quilos: "kg",
  // Grama
  g: "g", grama: "g", gramas: "g",
  // Litro
  l: "l", lt: "l", litro: "l", litros: "l",
  // Mililitro
  ml: "ml", mililitro: "ml", mililitros: "ml",
  // Galão
  gl: "galao", drm: "galao", galao: "galao", galoes: "galao",
  // Bag / Big Bag
  bag: "bag", bigbag: "bag", bg: "bag", b: "bag",
  // Unidade
  un: "un", u: "un", unidade: "un", unidades: "un",
  // Caixa
  cx: "cx", caixa: "cx", caixas: "cx",
  // Dose
  ds: "dose", dz: "dose", dose: "dose", doses: "dose",
};

function canonUnidade(u: string) {
  const n = normUnidade(u);
  return UNIDADE_ALIASES[n] ?? n;
}

// "livre" — conversão manual sem par de unidades fixo: cobre qualquer unidade que chegue na NF
// (romaneio, fardo, galão de marca própria, etc.) convertendo direto pra unidade do insumo do
// catálogo. O destino (labelPara) é resolvido no local de uso, a partir do insumo escolhido.
const CONVERSAO_LIVRE: ConversaoConfig = { key: "livre", de: "", para: "", fator: null, tipo: "manual", labelSelect: "Conversão manual (livre)", labelPara: "" };

function getConversao(key: string): ConversaoConfig | undefined {
  if (key === "livre") return CONVERSAO_LIVRE;
  return TABELA_CONVERSAO.find(c => c.key === key);
}

// Calcula quantidade em unidade catálogo a partir de conversão automática
function calcQtdCatalogo(item: ItemRascunho): number {
  const conv = getConversao(item.conversao_key);
  if (!conv || conv.tipo !== "auto" || !conv.fator) return item.qtd_nf;
  return item.qtd_nf * conv.fator;
}

// ─────────────────────────────────────────────────────────────
// Tipos locais
// ─────────────────────────────────────────────────────────────
interface ItemRascunho {
  key: string;
  descricao_nf: string;
  ncm: string;
  cfop: string;
  // Valores originais do documento fiscal (sempre preservados)
  unidade_nf: string;        // unidade como consta na NF
  qtd_nf: number;            // quantidade como consta na NF
  vunit_nf: number;          // valor unitário como consta na NF
  valor_total: number;       // total da linha na NF
  // Conversão
  conversao_key: string;     // "" | "bag→kg" | "ton→kg" | ...
  // Valores catálogo (pós-conversão; o que entra no estoque)
  quantidade: number;        // qty em unidade catálogo
  valor_unitario: number;    // = vunit_nf (mantido para exibição; custo real = valor_total/quantidade)
  fator_conversao: number;   // fator derivado (apenas auditoria no DB)
  // Associação ao catálogo
  insumo_id: string;
  principio_ativo_id: string;
  nome_comercial_ref: string;
  // Linha específica do pedido vinculado — só relevante quando o pedido tem
  // o mesmo produto em mais de uma linha (embalagens/valores fiscais
  // diferentes); nesse caso a entrega não pode ser calculada só por produto.
  pedido_item_id: string;
  // Resolução via princípio ativo
  pa_nome?: string;
  pa_auto?: boolean;
  // Sementes — múltiplos lotes (insumo_id opcional por lote: permite variedades
  // diferentes dentro do mesmo item de NF — quando ausente, usa o insumo_id do item)
  lotes_semente: { numero: string; quantidade_kg?: number; insumo_id?: string }[];
  // Apropriação
  tipo_apropiacao: NfEntradaItem["tipo_apropiacao"];
  deposito_id: string;
  bomba_id: string;
  maquina_id: string;
  centro_custo_id: string;
  // Apropriação Direta — peça/serviço de manutenção ratado entre várias
  // máquinas (frotas) por percentual manual, em vez de uma máquina só.
  // (combustível não precisa de campo próprio — usa maquina_id acima; o modo
  // do item vem da Operação Gerencial do cabeçalho, não de um estado por item)
  maquinas_rateio: { maquina_id: string; percentual: number }[];
  veiculo_id: string;       // abastecimento em posto: veículo do cadastro de Transporte
  funcionario_id: string;   // abastecimento em posto: motorista/operador (funcionário)
  produtor_id: string;      // abastecimento em posto: produtor que abasteceu (no lugar do funcionário — Seção 449)
  // Apropriação Direta — hodômetro/horímetro do veículo, só no modo combustível.
  horimetro: number;
  // ICMS retido na origem (Substituição Tributária) — lido do XML, item a item (CST 10/30/60/70
  // no regime normal; CSOSN 201/202/203/500 no Simples Nacional). Informativo: o valor do ICMS-ST
  // já está embutido no valor_total do item (é isso que a NF do fornecedor cobra); não gera
  // lançamento nem cálculo próprio — só sinaliza pra quem está processando.
  cst_icms: string;
  icms_retido: boolean;
  valor_icms_st: number;
}

interface PedidoMin { id: string; nr_pedido?: string; numero?: string; nr_pedido_fornecedor?: string; fornecedor_id?: string; contato_fornecedor?: string; status: string; ano_safra_id?: string; ciclo_id?: string; data_vencimento?: string; }

const ITEM_VAZIO = (): ItemRascunho => ({
  key: crypto.randomUUID(),
  descricao_nf: "", ncm: "", cfop: "", unidade_nf: "UN",
  qtd_nf: 0, vunit_nf: 0, valor_total: 0,
  conversao_key: "",
  quantidade: 0, valor_unitario: 0, fator_conversao: 1,
  insumo_id: "", principio_ativo_id: "", nome_comercial_ref: "", pedido_item_id: "",
  lotes_semente: [],
  tipo_apropiacao: "estoque",
  deposito_id: "", bomba_id: "", maquina_id: "", centro_custo_id: "",
  maquinas_rateio: [], horimetro: 0, veiculo_id: "", funcionario_id: "", produtor_id: "",
  cst_icms: "", icms_retido: false, valor_icms_st: 0,
});

type Etapa = "cabecalho" | "itens";
type OrigEscolha = "manual" | "xml" | "sieg" | "leitor";
type TipoEntrada = "insumos" | "pecas" | "vef" | "remessa" | "custo_direto" | "imobilizado";

const TIPO_LABELS: Record<TipoEntrada, { label: string; desc: string; cor: string }> = {
  insumos:      { label: "Insumos/Combustíveis (Para Estoque)", desc: "Compra que gera entrada no estoque. Associe cada item da NF ao catálogo de insumos ou combustíveis.",          cor: "#E8E8E8" },
  pecas:        { label: "Peças / Manutenção",       desc: "Compra de peças, pneus ou serviços de manutenção. Cada item é vinculado à maquinário do cadastro.",                    cor: "#E0F0FF" },
  custo_direto: { label: "Apropriação Direta",       desc: "NF sem entrada em estoque. Cada item é apropriado diretamente a um centro de custo (mercado, energia, frete…).",       cor: "#E8F5E9" },
  imobilizado:  { label: "Máquinas e Equipamentos (Imobilizado)", desc: "Compra de máquina, veículo, implemento ou equipamento (investimento, fora da DRE). Não entra no estoque; gera o Contas a Pagar e cadastra/vincula a máquina com NF, data e valor de aquisição.", cor: "#EDE9FB" },
  vef:          { label: "Entrega Futura (VEF)",     desc: "Pago agora, produto entregue depois. Gera depósito em nome do fornecedor.",                                            cor: "#FAEEDA" },
  remessa:      { label: "Entrega de compra futura",desc: "Entrega de VEF anterior. Debita estoque do fornecedor e credita operacional.",                                         cor: "#E6F1FB" },
};

// ─────────────────────────────────────────────────────────────
// Componente principal
// ─────────────────────────────────────────────────────────────
// Número digitado/salvo em pt-BR OU ponto-decimal ("820,92" / "1.234,56" / "820.92"). parseFloat("820,92")
// devolve 820 — os campos de impostos/desconto perdiam os centavos e o total e as parcelas não fechavam
// (NF 207864: desconto 820,92 → 820,00; achado 25/09/2026).
const numBR = (v: unknown): number => {
  const t = String(v ?? "").trim();
  if (!t) return 0;
  return t.includes(",") ? (parseFloat(t.replace(/\./g, "").replace(",", ".")) || 0) : (parseFloat(t) || 0);
};

// CFOPs de devolução de compra oferecidos (cada item da NF de devolução escolhe o seu)
const CFOPS_DEVOLUCAO: { v: string; l: string }[] = [
  { v: "5410", l: "5410 — Dev. de compra p/ industrialização c/ substituição tributária" },
  { v: "6410", l: "6410 — Dev. de compra p/ industrialização c/ substituição tributária (interestadual)" },
  { v: "5411", l: "5411 — Dev. de compra p/ comercialização c/ substituição tributária" },
  { v: "6411", l: "6411 — Dev. de compra p/ comercialização c/ substituição tributária (interestadual)" },
  { v: "5201", l: "5201 — Dev. compra intraestadual" },
  { v: "6201", l: "6201 — Dev. compra interestadual" },
  { v: "5202", l: "5202 — Dev. compra c/ substituição" },
  { v: "6202", l: "6202 — Dev. compra c/ substituição interestadual" },
  { v: "5556", l: "5556 — Dev. compra de material de uso ou consumo" },
  { v: "6556", l: "6556 — Dev. compra de material de uso ou consumo (interestadual)" },
  { v: "5413", l: "5413 — Dev. material de uso ou consumo c/ substituição tributária" },
  { v: "6413", l: "6413 — Dev. material de uso ou consumo c/ substituição tributária (interestadual)" },
  // Bem de terceiro recebido (comodato, uso, demonstração, conserto): retorno ao dono, sem Conta a Receber
  { v: "5909", l: "5909 — Retorno de bem recebido em comodato" },
  { v: "6909", l: "6909 — Retorno de bem recebido em comodato (interestadual)" },
  { v: "5555", l: "5555 — Devolução de bem do ativo de terceiro recebido para uso" },
  { v: "6555", l: "6555 — Devolução de bem do ativo de terceiro recebido para uso (interestadual)" },
  { v: "5913", l: "5913 — Retorno de mercadoria recebida para demonstração" },
  { v: "6913", l: "6913 — Retorno de mercadoria recebida para demonstração (interestadual)" },
  { v: "5916", l: "5916 — Retorno de mercadoria recebida para conserto" },
  { v: "6916", l: "6916 — Retorno de mercadoria recebida para conserto (interestadual)" },
];

export default function ModalNf({
  id, onClose, onSaved, acaoInicial, onAbrirExistente,
}: {
  id: string | null;
  onClose: () => void;
  onSaved: () => void;
  /** Troca para a NF já existente (aviso de duplicada). Sem isso, vai para Documentos Fiscais com ?abrir=. */
  onAbrirExistente?: (id: string) => void;
  // Dispara uma ação assim que a NF carrega, sem exigir um segundo clique no
  // rodapé — usado pelo "⋮" do grid unificado (Documentos Fiscais) pra dar
  // acesso a Estornar/Devolver direto da lista, sem duplicar a lógica fiscal
  // aqui (ela continua existindo só uma vez, nas funções já extraídas).
  acaoInicial?: "devolver" | "estornar";
}) {
  const { fazendaId, fazendaIds, contaId, nomeUsuario, anoSafraVigenteId, contaModulosOverrides } = useAuth();
  // Enviar para Aprovação: CP agora, estoque só quando a entrega for confirmada. Só nas contas com a opção ligada; desmarcado por padrão.
  const confirmacaoEntregaAtiva = contaModulosOverrides["nf_confirmacao_entrega"] === true;
  const [enviarAprovacao, setEnviarAprovacao] = useState(false);
  // Cartões do cliente — forma de pagamento Cartão de Crédito na NF (Financeiro → Cartões de Crédito)
  const [cartoesConta, setCartoesConta] = useState<CartaoCredito[]>([]);
  useEffect(() => { if (contaId) listarCartoesDaConta(contaId).then(setCartoesConta).catch(() => setCartoesConta([])); }, [contaId]);
  const router = useRouter();
  const [nfExistente, setNfExistente] = useState<{ id: string; numero: string } | null>(null);

  // Dados mestre (apoio ao wizard — carregados pelo modal, não por uma lista)
  const [insumos, setInsumos]     = useState<Insumo[]>([]);
  const [depositos, setDepositos] = useState<Deposito[]>([]);
  const [pessoas, setPessoas]     = useState<Pessoa[]>([]);
  const [centros, setCentros]     = useState<CentroCusto[]>([]);
  const [maquinas, setMaquinas]   = useState<Maquina[]>([]);
  const [veiculosAbast, setVeiculosAbast] = useState<VeiculoUnificado[]>([]);
  const [motoristas, setMotoristas] = useState<{ id: string; nome: string }[]>([]);
  // Produtores também abastecem em posto: entram na mesma lista do motorista/operador
  const [produtoresAbast, setProdutoresAbast] = useState<{ id: string; nome: string }[]>([]);
  const [pedidos, setPedidos]     = useState<PedidoMin[]>([]);
  const [pedidoItensVinculado, setPedidoItensVinculado] = useState<PedidoCompraItem[]>([]);
  const [avisoPedidoItens, setAvisoPedidoItens] = useState("");
  // Regras de Classificação: aviso de itens preenchidos e "guardar como regra" ao processar (decisão do dono 11/12/2026)
  const [avisoRegras, setAvisoRegras] = useState("");
  const [guardarRegra, setGuardarRegra] = useState(false);
  const regrasAplicadasRef = useRef("");
  const [regrasClass, setRegrasClass] = useState<RegraNf[]>([]);
  // Dados do wizard — recarregados para a fazenda específica desta NF
  const [wCentros,    setWCentros]    = useState<CentroCusto[]>([]);
  const [wDepositos,  setWDepositos]  = useState<Deposito[]>([]);
  const [wBombas,     setWBombas]     = useState<(BombaCombustivel & { fazenda_nome?: string })[]>([]);
  // Bombas do cliente: pela conta, sem depender da fazenda da sessão (a NF nova só carregava se houvesse fazenda ativa)
  useEffect(() => {
    if (!contaId && !fazendaIds.length && !fazendaId) return;
    listarBombasDoCliente(contaId, fazendaIds.length ? fazendaIds : fazendaId ? [fazendaId] : []).then(setWBombas).catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contaId, fazendaIds.join(",")]);
  // IE do destinatário lida do XML (<dest><IE>) — escolhe sozinha a IE do produtor e, por ela, a fazenda que recebe.
  const [ieDestXml, setIeDestXml] = useState("");
  const [wPedidos,    setWPedidos]    = useState<PedidoMin[]>([]);
  const [wProdutores, setWProdutores] = useState<Array<{id: string; nome: string; cpf_cnpj?: string}>>([]);
  const [iesProdutor,  setIesProdutor]  = useState<ProdutorIE[]>([]);
  const [sugestaoNome, setSugestaoNome] = useState<string | null>(null);
  const [depFiltro, setDepFiltro] = useState<"proprio" | "terceiro">("proprio");

  // SIEG — consulta de 1 chave (não é o painel de sincronização em lote, que fica só na lista)
  const [siegChave, setSiegChave] = useState("");
  const [siegLoading, setSiegLoading] = useState(false);
  const [wizardResyncando,  setWizardResyncando]  = useState(false);
  const [xmlSemItens,       setXmlSemItens]       = useState(false);
  const xmlRawRef = useRef<string | null>(null);

  // Dropdown customizado de fornecedor (nome + CNPJ em colunas separadas)
  const [pessoaDropOpen, setPessoaDropOpen] = useState(false);
  const [pessoaBusca,    setPessoaBusca]    = useState("");

  // Wizard
  const [etapa,   setEtapa]   = useState<Etapa>("cabecalho");
  const [orig,    setOrig]    = useState<OrigEscolha>("manual");
  const [tipo,    setTipo]    = useState<TipoEntrada>("insumos");
  // Remessa de entrega futura: faturamentos (VEF) do fornecedor com saldo a entregar e os escolhidos para baixar
  type VefSaldo = { nf_id: string; numero: string | null; data: string | null; chave: string | null; itens: { id: string; insumo_id: string | null; descricao: string; saldo: number; original: number; created_at: string | null }[] };
  const [vefSaldos, setVefSaldos] = useState<VefSaldo[]>([]);
  const [vefSel, setVefSel] = useState<string[]>([]);
  const [saving,  setSaving]  = useState(false);
  const [err,     setErr]     = useState("");
  const [carregandoNf, setCarregandoNf] = useState(!!id);

  const [nfEdit, setNfEdit] = useState<NfEntrada | null>(null);
  // Retorno de bem do imobilizado: remessas abertas (Transferência de Máquinas) que esta NF pode baixar

  // Operações Gerenciais ativas — usado no select do cabeçalho e no cálculo
  // de modoDireto (combustível/manutenção/CC) em Apropriação Direta.
  const [reclassOps, setReclassOps] = useState<OperacaoGerencial[]>([]);
  // Máquinas e Equipamentos (Imobilizado): OG de aquisição (CAPEX, fora da DRE) e item sem estoque; cada item, por
  // padrão, cadastra uma máquina nova ("__nova__") — o usuário pode trocar por uma já cadastrada ou não vincular
  useEffect(() => {
    if (tipo !== "imobilizado") return;
    const ogCapex = reclassOps.find(o => o.classificacao === OG_ATIVO_IMOBILIZADO_CODIGO);
    if (ogCapex) setCab(p => (p.operacao_gerencial_id ? p : { ...p, operacao_gerencial_id: ogCapex.id }));
    // NF já gravada como imobilizado mantém a escolha feita ("" = não vincular)
    const jaGravada = nfEdit?.tipo_entrada === "imobilizado";
    setItens(prev => prev.map(it => ({ ...it, tipo_apropiacao: "direto", maquina_id: it.maquina_id || (jaGravada ? "" : "__nova__") })));
  }, [tipo, reclassOps]); // eslint-disable-line react-hooks/exhaustive-deps
  // Previsão de Gastos (Seção 352): NF que consome uma previsão em aberto ao ser processada
  type PrevAbertaNf = { id: string; og_classificacao: string; og_nome: string; pessoa_nome: string; descricao: string | null; saldo: number; data_vencimento: string };
  const [prevAbertasNf, setPrevAbertasNf] = useState<PrevAbertaNf[]>([]);
  const [prevNfSel, setPrevNfSel] = useState("");
  const apiPrevisoesNf = useCallback(async (body: Record<string, unknown>) => {
    const { data: { session } } = await supabase.auth.getSession();
    const r = await fetch("/api/financeiro/previsoes", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token ?? ""}` },
      body: JSON.stringify({ fazenda_id: fazendaId, ...body }),
    });
    const j = await r.json();
    if (!r.ok || !j.ok) throw new Error(j.error ?? "Erro na Previsão de Gastos");
    return j;
  }, [fazendaId]);

  // Cabeçalho da NF
  const [cab, setCab] = useState({
    numero: "", serie: "1", chave_acesso: "",
    emitente_nome: "", emitente_cnpj: "",
    emitente_municipio: "", emitente_estado: "",
    nome_destinatario: "", cnpj_destino: "",
    pessoa_id: "", cfop: "",
    data_emissao: "", data_entrada: hojeLocal(),
    valor_total: "", natureza: "",
    pedido_compra_id: "",
    operacao_gerencial_id: "",
    centro_custo_id: "",
    data_vencimento_cp: "",
    forma_pagamento: "",
    cartao_id: "",
    deposito_destino_id: "",
    bomba_destino_id: "",
    e_combustivel: false,
    observacao: "",
    ano_safra_id: "",
    ciclo_id: "",
    produtor_id: "",
    ie_produtor: "",
    vinculo_atividade: "rural" as "rural" | "pessoa_fisica" | "investimento" | "nao_tributavel",
    entidade_contabil: "pf" as "pf" | "pj",
    valor_ipi:     "",
    valor_st:      "",
    valor_fcp_st:  "",
    valor_difal:   "",
    valor_desconto:"",
    valor_icms_deson: "",
  });
  // NF gravada com a cópia da OG de outra fazenda (ou a global): aponta para a cópia que está na lista
  useEffect(() => {
    const atual = cab.operacao_gerencial_id;
    if (!atual || reclassOps.some(o => o.id === atual)) return;
    const eq = ogDaLista(reclassOps, atual);
    if (eq) setCab(p => (p.operacao_gerencial_id === atual ? { ...p, operacao_gerencial_id: eq.id } : p));
  }, [reclassOps, cab.operacao_gerencial_id]);
  useEffect(() => {
    if (!fazendaId || !nfEdit?.id || nfEdit.status === "processada") { setPrevAbertasNf([]); return; }
    setPrevNfSel("");
    apiPrevisoesNf({ operacao: "abertas" }).then(j => setPrevAbertasNf(j.previsoes as PrevAbertaNf[])).catch(() => setPrevAbertasNf([]));
  }, [fazendaId, nfEdit?.id, nfEdit?.status, apiPrevisoesNf]);
  const [anosSafra,   setAnosSafra]   = useState<AnoSafra[]>([]);
  const [ciclosNF,    setCiclosNF]    = useState<Ciclo[]>([]);
  const [cadFornAberto, setCadFornAberto] = useState(false);
  const [ccGlobalMaquinaId, setCcGlobalMaquinaId] = useState("");
  // Rateio de frota (manutenção, Apropriação Direta) montado uma vez e aplicado a todos os itens
  const [rateioGlobal, setRateioGlobal] = useState<{ maquina_id: string; percentual: number }[]>([]);

  // Itens
  const [itens, setItens] = useState<ItemRascunho[]>([ITEM_VAZIO()]);

  // Leitor de chave (código de barras → SEFAZ)
  const [leitorChave, setLeitorChave]     = useState("");
  const [leitorLoading, setLeitorLoading] = useState(false);
  const [leitorErro, setLeitorErro]       = useState<string | null>(null);
  const leitorRef = useRef<HTMLInputElement>(null);

  // Parcelamento da CP gerada pelo processamento da NF
  const [nfCondicao,    setNfCondicao]    = useState<"avista" | "prazo">("avista");
  const [nfQtdParcelas, setNfQtdParcelas] = useState("2");
  const [nfFreq,        setNfFreq]        = useState("1");
  const [nfParcelas,    setNfParcelas]    = useState<{ data: string; valorMask: string }[]>([]);

  // Modal: exclusão de NF com reversão
  const [modalExcluir, setModalExcluir] = useState<{
    nf: NfEntrada;
    lancamento: { id: string; status: string; lote_id: string | null; conta_bancaria: string | null } | null;
    verificando: boolean;
    excluindo: boolean;
    bloqueado: boolean;
  } | null>(null);

  // Modal: cadastro rápido de insumo dentro do wizard
  const [modalNovoInsumo, setModalNovoInsumo] = useState<{ itemKey: string; nome: string } | null>(null);
  const [formNovoInsumo, setFormNovoInsumo] = useState<{
    nome: string; categoria: Insumo["categoria"]; unidade: Insumo["unidade"];
  }>({ nome: "", categoria: "outros", unidade: "un" });
  const [novoInsumoSaving, setNovoInsumoSaving] = useState(false);
  const [novoInsumoErr,    setNovoInsumoErr]    = useState("");

  // ── Devolução de Compra — emite NF-e de devolução de verdade (saída,
  // volta ao fornecedor) antes de escriturar qualquer coisa no sistema.
  const [fiscalModulos, setFiscalModulos] = useState<Array<{ modulo: string; config: Record<string, string> }>>([]);
  interface DevItem extends ItemDevolucao {
    key: string;
    qtdOriginal: number;
    qtdOriginalNF?: number;
    unidadeOriginalNF?: string;
    ncm?: string;
    cfop: string;   // CFOP próprio do item na NF de devolução (a natureza da operação é única)
    pRedBC: string;  // CST 20 (CFOP 5556/6556): % de redução da base de cálculo do ICMS
    pICMS: string;   // CST 20: alíquota do ICMS (vazio = padrão: 17% interno, 12% interestadual)
    cstIcms: string; // CST do ICMS escolhido à mão (vazio = automático pelo CFOP; ex.: 5411 → 060)
    valor_unitario_bruto: number; // valor cheio por unidade, como na NF de origem (valor_unitario é o líquido, após o desconto)
  }
  const [devModal,   setDevModal]   = useState(false);
  const [devNfOrig,  setDevNfOrig]  = useState<NfEntrada | null>(null);
  const [devCpfHint, setDevCpfHint] = useState<string | undefined>(undefined);
  // IE emitente da devolução: a de quem comprou, lida do XML da NF de origem
  const [devIeOrigem, setDevIeOrigem] = useState<string | null>(null);
  const [devMunicipioOrigem, setDevMunicipioOrigem] = useState<string | null>(null);
  const [devIeId, setDevIeId] = useState("");
  const [devValores, setDevValores] = useState<Pick<ValoresDevolucao, "fonte" | "descontoNf" | "fatorAcrescimo">>({ fonte: "nenhum", descontoNf: 0, fatorAcrescimo: 1 });
  const [devItens,   setDevItens]   = useState<DevItem[]>([]);
  const [devCfop,    setDevCfop]    = useState("5201");
  const [devData,    setDevData]    = useState(hojeLocal());
  const [devVenc,    setDevVenc]    = useState("");
  const [devObs,     setDevObs]     = useState("");
  // Devolução já emitida em outro sistema: só registra (estoque, CR, Monitor de NF-e), sem transmitir à SEFAZ
  const [devExterna, setDevExterna] = useState(false);
  const [devExt, setDevExt] = useState({ numero: "", serie: "", chave: "" });
  // Devoluções já registradas desta NF (para explicar quando não sobra saldo a devolver)
  const [devAnteriores, setDevAnteriores] = useState<{ numero: string; data_emissao: string | null; valor_total: number }[]>([]);
  const [devSaving,  setDevSaving]  = useState(false);
  const [devErr,     setDevErr]     = useState("");

  // ── Reclassificação pós-processamento — só muda OG/CC, não mexe em
  // estoque/financeiro já lançado.
  const [modalReclass,  setModalReclass]  = useState<NfEntrada | null>(null);
  const [reclassOpId,   setReclassOpId]   = useState("");
  const [reclassCC,     setReclassCC]     = useState("");
  const [reclassSaving, setReclassSaving] = useState(false);
  const [reclassErr,    setReclassErr]    = useState("");

  const xmlInputRef = useRef<HTMLInputElement>(null);

  // ── Carregar cadastros de apoio (uma vez, ao montar) — substitui o
  // carregar() de lista da página original, que também alimentava esses
  // mesmos estados (insumos/depositos/pessoas/centros/maquinas/regrasClass/
  // anosSafra/pedidos) além dos estados só-de-grid que ficaram pra trás.
  const carregarApoio = useCallback(async () => {
    if (!fazendaId) return;
    const idsParaNf = fazendaIds.length > 1 ? fazendaIds : [fazendaId];
    const [insData, depData, pesData] = await Promise.all([
      listarInsumosParaConta(contaId, fazendaId),
      listarDepositosMulti(idsParaNf),
      listarPessoasDaConta(fazendaId),
    ]);
    setInsumos(insData);
    setDepositos(depData);
    setPessoas(pesData);
    try { setCentros(await listarCentrosCustoGeralDaConta(fazendaId)); } catch {}
    try { setMaquinas(await listarMaquinas(fazendaId)); } catch {}
    // Abastecimento em posto: máquinas e veículos (Transporte) de todas as fazendas do cliente, e os motoristas
    try { setVeiculosAbast(await listarVeiculosUnificados(idsParaNf, "todos")); } catch {}
    try { setMotoristas((await listarFuncionarios(idsParaNf)).filter(f => f.ativo !== false).map(f => ({ id: f.id, nome: f.nome }))); } catch {}
    if (contaId) { try { setProdutoresAbast((await listarProdutoresDaConta(contaId)).map(p => ({ id: p.id, nome: p.nome })).sort((a, b) => a.nome.localeCompare(b.nome))); } catch {} }
    // Regras de Classificação do cliente (todas as fazendas): preenchem insumo / centro de custo / OG (ver efeito abaixo)
    try {
      const { data: regrasRows } = await supabase.from("regras_classificacao_nf").select("*")
        .in("fazenda_id", idsParaNf).eq("ativo", true);
      setRegrasClass((regrasRows ?? []) as RegraNf[]);
    } catch {}
    // OGs marcadas para NF de Produtos (Seção 455; sem a marca vale a regra antiga: Notas Fiscais ou Contas a Pagar)
    try {
      const ogs = await listarOperacoesGerenciaisAtivasDaConta({ tipo: "despesa", permite: "nf_produtos" }, fazendaId).catch(() => [] as OperacaoGerencial[]);
      setReclassOps([...ogs].sort((a, b) => (a.classificacao ?? "").localeCompare(b.classificacao ?? "")));
    } catch {}
    try { setAnosSafra(await listarAnosSafra(fazendaId)); } catch {}
    try {
      const { data } = await supabase
        .from("pedidos_compra")
        .select("id, numero, nr_pedido, nr_pedido_fornecedor, fornecedor_id, contato_fornecedor, status, ano_safra_id, ciclo_id, data_vencimento")
        .in("fazenda_id", fazendaIds)
        .in("status", ["rascunho", "aprovado", "parcialmente_entregue", "entregue"])
        .order("created_at", { ascending: false });
      setPedidos((data ?? []) as PedidoMin[]);
    } catch {}
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fazendaId, fazendaIds, contaId]);

  useEffect(() => { carregarApoio(); }, [carregarApoio]);

  // ── Helpers ─────────────────────────────────────────────────
  const nomeDeposito   = (id: string) => depositos.find(d => d.id === id)?.nome ?? "—";
  const nomeInsumo     = (id: string) => insumos.find(i => i.id === id)?.nome ?? "—";
  // Linhas do pedido vinculado que correspondem a um produto — quando há mais
  // de uma (embalagens/valores fiscais diferentes do mesmo produto no mesmo
  // pedido), a entrega não pode ser calculada só pelo produto: precisa saber
  // qual linha exata está sendo atendida.
  const linhasPedidoDoProduto = (insumoId: string) =>
    pedidoItensVinculado.filter(pi => pi.insumo_id === insumoId);
  // ccOpts: usa wCentros (específico da fazenda da NF) com fallback para centros (da conta)
  // Garante que o dropdown de CC nunca fique vazio enquanto wCentros carrega
  const ccOpts = wCentros.length > 0 ? wCentros : centros;
  const ccManutencao   = (id: string) => !!ccOpts.find(c => c.id === id)?.manutencao_maquinas;
  // Ano Safra é obrigatório: NF editável sem ano safra recebe o vigente (o usuário pode trocar)
  useEffect(() => {
    if (anoSafraVigenteId && !cab.ano_safra_id && nfEdit?.status !== "processada") setCab(p => p.ano_safra_id ? p : { ...p, ano_safra_id: anoSafraVigenteId });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anoSafraVigenteId, cab.ano_safra_id, nfEdit?.status]);
  async function abrirNovo() {
    setNfEdit(null);
    setEtapa("cabecalho");
    setOrig("manual");
    setTipo("insumos");
    setCab({
      numero: "", serie: "1", chave_acesso: "",
      emitente_nome: "", emitente_cnpj: "",
      emitente_municipio: "", emitente_estado: "",
      nome_destinatario: "", cnpj_destino: "",
      pessoa_id: "", cfop: "",
      data_emissao: hojeLocal(),
      data_entrada: hojeLocal(),
      valor_total: "", natureza: "",
      pedido_compra_id: "",
      operacao_gerencial_id: "",
      centro_custo_id: "",
      data_vencimento_cp: "",
      forma_pagamento: "",
      cartao_id: "",
      deposito_destino_id: "",
      bomba_destino_id: "",
      e_combustivel: false,
      observacao: "",
      ano_safra_id: anoSafraVigenteId ?? "",
      ciclo_id: "",
      produtor_id: "",
      ie_produtor: "",
      vinculo_atividade: "rural" as const,
      entidade_contabil: "pf" as const,
      valor_ipi: "", valor_st: "", valor_fcp_st: "", valor_difal: "", valor_desconto: "", valor_icms_deson: "",
    });
    setItens([ITEM_VAZIO()]);
    setAvisoPedidoItens("");
    setAvisoRegras(""); setGuardarRegra(false); regrasAplicadasRef.current = "";
    setErr("");
    setXmlSemItens(false);
    setSiegChave("");
    setLeitorChave("");
    setLeitorErro(null);
    setNfCondicao("avista");
    setNfParcelas([]);
    setNfQtdParcelas("2");
    setNfFreq("1");
    // Carrega CC/depósitos frescos da fazenda ativa (evita race condition com centros ainda carregando)
    if (fazendaId) await carregarWizardData(fazendaId);
  }

  // ── Abrir edição ──────────────────────────────────────────
  async function abrirEditar(nf: NfEntrada) {
    // Garante wProdutores (e demais dados auxiliares) carregados antes de abrir —
    // achado real: abrir uma NF direto da lista (sem passar pelo fluxo de "nova NF")
    // nunca disparava esse carregamento, então produtorPorCnpj() abaixo rodava
    // contra um array vazio e nunca auto-preenchia o Produtor.
    await carregarWizardData(nf.fazenda_id ?? fazendaId ?? "");
    setNfEdit(nf);
    setAvisoPedidoItens("");
    setAvisoRegras(""); setGuardarRegra(false); regrasAplicadasRef.current = "";
    setOrig((nf.origem ?? "manual") as OrigEscolha);
    // "combustivel" não é um TipoEntrada base — mapeia para "insumos" + e_combustivel=true
    // Sem tipo gravado, o CFOP sugere: simples faturamento → Entrega Futura (VEF); remessa de entrega futura → Entrega
    const cfopNfAbrir = String(nf.cfop ?? "").replace(/\D/g, "");
    const tipoPeloCfop: TipoEntrada | null = CFOPS_SIMPLES_FATURAMENTO.has(cfopNfAbrir) ? "vef" : CFOPS_ENTREGA_FUTURA.has(cfopNfAbrir) ? "remessa" : CFOPS_COMPRA_BEM.has(cfopNfAbrir) || CFOPS_REMESSA_BEM.has(cfopNfAbrir) ? "imobilizado" : null;
    setTipo((nf.tipo_entrada === "combustivel" ? "insumos" : (nf.tipo_entrada ?? tipoPeloCfop ?? "insumos")) as TipoEntrada);
    // "pecas" é um TipoEntrada válido — não remapeia
    setCab({
      numero: nf.numero,
      serie: nf.serie,
      chave_acesso: nf.chave_acesso ?? "",
      emitente_nome: nf.emitente_nome,
      emitente_cnpj: nf.emitente_cnpj ?? "",
      emitente_municipio: "",
      emitente_estado: "",
      nome_destinatario: nf.nome_destinatario ?? "",
      cnpj_destino:      nf.cnpj_destino      ?? "",
      pessoa_id: nf.pessoa_id ?? pessoaPorCnpj(nf.emitente_cnpj ?? ""),
      cfop: nf.cfop ?? "",
      data_emissao: nf.data_emissao,
      data_entrada: nf.data_entrada ?? hojeLocal(),
      // "Valor Produtos" precisa ser o BRUTO (o painel de impostos soma/subtrai por cima pra
      // chegar no valor líquido salvo em nf.valor_total). NFs processadas depois da correção têm
      // valor_produtos salvo separadamente (bruto de verdade); NFs mais antigas ou importadas via
      // SIEG nunca tiveram esse campo preenchido — nesse caso cai em nf.valor_total (histórico:
      // podia já ser líquido), e é corrigido de novo abaixo assim que os itens carregam (a soma dos
      // itens é sempre bruta, não importa a origem). Achado real: reabrir uma NF assim e preencher
      // ICMS Deson subtraía o desconto DUAS vezes (nf.valor_total já vinha líquido).
      valor_total: String(nf.valor_produtos || nf.valor_total),
      natureza: nf.natureza ?? "",
      pedido_compra_id: nf.pedido_compra_id ?? "",
      operacao_gerencial_id: nf.operacao_gerencial_id ?? "",
      centro_custo_id: nf.centro_custo_id ?? "",
      data_vencimento_cp: nf.data_vencimento_cp ?? "",
      forma_pagamento: (nf as Record<string,unknown>).forma_pagamento as string ?? "",
      cartao_id: ((nf as Record<string,unknown>).cartao_id as string | null) ?? "",
      deposito_destino_id: nf.deposito_destino_id ?? "",
      bomba_destino_id: "",
      e_combustivel: nf.tipo_entrada === "combustivel",
      observacao: nf.observacao ?? "",
      ano_safra_id: nf.ano_safra_id ?? "",
      ciclo_id: nf.ciclo_id ?? "",
      // Produtor = destinatário da NF (nosso produtor, CPF no campo cnpj_destino)
      produtor_id: nf.produtor_id ?? produtorPorCnpj(nf.cnpj_destino ?? "", nf.nome_destinatario ?? undefined),
      ie_produtor: (nf as Record<string,unknown>).ie_produtor as string ?? "",
      vinculo_atividade: (nf.vinculo_atividade ?? "rural") as "rural" | "pessoa_fisica" | "investimento" | "nao_tributavel",
      entidade_contabil: (nf.entidade_contabil ?? "pf") as "pf" | "pj",
      valor_ipi:      String((nf as Record<string,unknown>).valor_ipi      ?? ""),
      valor_st:       String((nf as Record<string,unknown>).valor_st       ?? ""),
      valor_fcp_st:   String((nf as Record<string,unknown>).valor_fcp_st   ?? ""),
      valor_difal:    String((nf as Record<string,unknown>).valor_difal    ?? ""),
      valor_desconto: String((nf as Record<string,unknown>).valor_desconto ?? ""),
      valor_icms_deson: String((nf as Record<string,unknown>).valor_icms_deson ?? ""),
    });
    // Carregar itens existentes
    let itensCarregadosDoBd = false;
    try {
      const itensDB = await listarNfEntradaItens(nf.id);
      if (itensDB.length > 0) {
        itensCarregadosDoBd = true;
        setItens(itensDB.map(i => {
          const fator   = i.fator_conversao ?? 1;
          // Prefere a quantidade original persistida (qtd_nf) — só reverte por
          // fator_conversao em itens antigos, processados antes dessa coluna existir.
          const qtdNf   = i.qtd_nf ?? (fator > 0 ? i.quantidade / fator : i.quantidade);
          const convKey = fator !== 1
            ? (TABELA_CONVERSAO.find(c => Math.abs((c.fator ?? 1) - fator) < 0.00001)?.key ?? "")
            : "";
          return {
            key: i.id,
            descricao_nf:  i.descricao_nf ?? i.descricao_produto,
            ncm:  i.ncm  ?? "",
            cfop: i.cfop ?? "",
            unidade_nf:         i.unidade_nf ?? i.unidade,
            qtd_nf:             qtdNf,
            vunit_nf:           i.valor_unitario,
            valor_total:        i.valor_total,
            conversao_key:      convKey,
            quantidade:         i.quantidade,
            valor_unitario:     i.valor_unitario,
            fator_conversao:    fator,
            insumo_id:          i.insumo_id           ?? "",
            principio_ativo_id: i.principio_ativo_id  ?? "",
            nome_comercial_ref: i.nome_comercial_ref  ?? "",
            pedido_item_id:     i.pedido_item_id       ?? "",
            tipo_apropiacao:    i.tipo_apropiacao,
            deposito_id:        i.deposito_id         ?? "",
            bomba_id:           i.bomba_id            ?? "",
            maquina_id:         i.maquina_id          ?? "",
            centro_custo_id:    i.centro_custo_id     ?? "",
            maquinas_rateio:    Array.isArray(i.maquinas_rateio) ? i.maquinas_rateio : [],
            veiculo_id:         i.veiculo_id          ?? "",
            funcionario_id:     i.funcionario_id      ?? "",
            produtor_id:        i.produtor_id         ?? "",
            cst_icms:           (i as Record<string, unknown>).cst_icms as string ?? "",
            icms_retido:        !!(i as Record<string, unknown>).icms_retido,
            valor_icms_st:      (i as Record<string, unknown>).valor_icms_st as number ?? 0,
            horimetro:          i.horimetro ?? 0,
            lotes_semente:      Array.isArray(i.lotes_semente) ? i.lotes_semente : (i.lote_semente ? [{ numero: i.lote_semente }] : []),
            pa_nome:  i.principio_ativo_id ? i.descricao_produto : undefined,
            pa_auto:  !!i.principio_ativo_id,
          };
        }));
        // Sem valor_produtos confiável no cabeçalho (NF antiga ou importada via SIEG, que nunca
        // preencheu essa coluna): reconstrói o bruto pela soma dos itens, que é sempre o valor de
        // produto de cada linha — não importa a origem da NF.
        if (!nf.valor_produtos) {
          const somaItensBruto = itensDB.reduce((s, i) => s + (i.valor_total || 0), 0);
          if (somaItensBruto > 0) setCab(p => ({ ...p, valor_total: String(somaItensBruto) }));
        }
      }
    } catch { /* falha silenciosa — tenta XML abaixo */ }

    // Se BD não tem itens (NF importada via SIEG antes de salvar itens, ou erro no BD)
    // tenta carregar o XML do Storage (salvo pelo SIEG) ou da SEFAZ
    if (!itensCarregadosDoBd && nf.chave_acesso && nf.chave_acesso.replace(/\D/g,"").length === 44) {
      try {
        const xmlRes = await fetch("/api/nfe/xml-por-chave", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fazendaId: nf.fazenda_id ?? fazendaId, chaveAcesso: nf.chave_acesso, ambiente: "producao" }),
        });
        const xmlJson = await xmlRes.json();
        if (xmlJson.ok && xmlJson.xmlCompleto) parsearXml(xmlJson.xmlCompleto);
      } catch { /* sem XML disponível — usuário preenche manualmente */ }
    }
    // NF pendente que já tem itens no BD (importada via Sieg): o XML é a fonte dos totais e das parcelas.
    if (itensCarregadosDoBd && nf.status !== "processada" && nf.chave_acesso && nf.chave_acesso.replace(/\D/g,"").length === 44) {
      try {
        const xr = await fetch("/api/nfe/xml-por-chave", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fazendaId: nf.fazenda_id ?? fazendaId, chaveAcesso: nf.chave_acesso, ambiente: "producao" }) });
        const xj = await xr.json();
        if (xj.ok && xj.xmlCompleto) aplicarTotaisDoXml(xj.xmlCompleto);
      } catch { /* sem XML: mantém os valores do cadastro */ }
    }
    setEtapa("cabecalho");
    setErr("");
    // Carrega CC/depósitos/pedidos frescos para a fazenda desta NF (sempre fresh, sem cache)
    const nfFazId = nf.fazenda_id ?? fazendaId ?? "";
    await carregarWizardData(nfFazId || fazendaId || "");
  }

  // Re-sync de uma NF diretamente de dentro do wizard (sem fechar o modal)
  async function resyncWizard() {
    if (!nfEdit?.chave_acesso || !fazendaId) return;
    setWizardResyncando(true);
    try {
      const base  = nfEdit.data_emissao ?? hojeLocal();
      const dtIni = new Date(new Date(base).getTime() - 7 * 86_400_000).toISOString().slice(0, 10);
      const dtFim = new Date(new Date(base).getTime() + 7 * 86_400_000).toISOString().slice(0, 10);
      const res = await fetch("/api/integracoes/sieg-sync", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fazenda_id: nfEdit.fazenda_id ?? fazendaId,
          data_inicio: dtIni, data_fim: dtFim,
          force_reimport: true,
          chaves_acesso: [nfEdit.chave_acesso],
        }),
      });
      const d = await res.json() as Record<string, unknown>;
      if (d.erro) { alert(`Erro ao re-sincronizar: ${d.erro}`); return; }
      // Recarrega itens do banco (agora populados pelo re-sync)
      const novosItens = await listarNfEntradaItens(nfEdit.id);
      if (novosItens.length > 0) {
        setItens(novosItens.map(i => {
          const fator  = i.fator_conversao ?? 1;
          // Prefere a quantidade original persistida (qtd_nf) — só reverte por
          // fator_conversao em itens antigos, processados antes dessa coluna existir.
          const qtdNf  = i.qtd_nf ?? (fator > 0 ? i.quantidade / fator : i.quantidade);
          const convKey = fator !== 1
            ? (TABELA_CONVERSAO.find(c => Math.abs((c.fator ?? 1) - fator) < 0.00001)?.key ?? "")
            : "";
          return {
            key: i.id, descricao_nf: i.descricao_nf ?? i.descricao_produto,
            ncm: i.ncm ?? "", cfop: i.cfop ?? "",
            unidade_nf: i.unidade_nf ?? i.unidade, qtd_nf: qtdNf,
            vunit_nf: i.valor_unitario, valor_total: i.valor_total,
            conversao_key: convKey, quantidade: i.quantidade,
            valor_unitario: i.valor_unitario, fator_conversao: fator,
            insumo_id: i.insumo_id ?? "", principio_ativo_id: i.principio_ativo_id ?? "",
            nome_comercial_ref: i.nome_comercial_ref ?? "", pedido_item_id: i.pedido_item_id ?? "",
            tipo_apropiacao: i.tipo_apropiacao,
            deposito_id: i.deposito_id ?? "", bomba_id: i.bomba_id ?? "",
            maquina_id: i.maquina_id ?? "", centro_custo_id: i.centro_custo_id ?? "",
            maquinas_rateio: Array.isArray(i.maquinas_rateio) ? i.maquinas_rateio : [],
            horimetro: i.horimetro ?? 0, veiculo_id: i.veiculo_id ?? "", funcionario_id: i.funcionario_id ?? "", produtor_id: i.produtor_id ?? "",
            lotes_semente: Array.isArray(i.lotes_semente) ? i.lotes_semente : (i.lote_semente ? [{ numero: i.lote_semente }] : []),
            pa_nome: i.principio_ativo_id ? i.descricao_produto : undefined,
            pa_auto: !!i.principio_ativo_id,
            cst_icms: (i as Record<string, unknown>).cst_icms as string ?? "",
            icms_retido: !!(i as Record<string, unknown>).icms_retido,
            valor_icms_st: (i as Record<string, unknown>).valor_icms_st as number ?? 0,
          };
        }));
        // Atualiza nfEdit com destinatário preenchido pelo re-sync
        const { data: nfAtual } = await supabase.from("nf_entradas").select("cnpj_destino,nome_destinatario").eq("id", nfEdit.id).maybeSingle();
        if (nfAtual) {
          setNfEdit(p => p ? { ...p, nome_destinatario: nfAtual.nome_destinatario ?? p.nome_destinatario, cnpj_destino: nfAtual.cnpj_destino ?? p.cnpj_destino } : p);
        }
      } else {
        alert("Re-sincronização concluída, mas o XML do SIEG ainda não tem itens para esta NF.");
      }
    } catch (e) { alert(`Erro: ${e}`); }
    finally { setWizardResyncando(false); }
  }

  // Duplicatas do XML (<cobr><dup>) viram as parcelas do CP — o total das duplicatas é o valor LÍQUIDO da
  // nota (com desconto/impostos), não a divisão dos produtos.
  function aplicarDuplicatasXml(doc: Document) {
    const dups = Array.from(doc.getElementsByTagName("dup"));
    const lista = dups.map(d => ({
      data:  (d.getElementsByTagName("dVenc")[0]?.textContent ?? "").slice(0, 10),
      valor: parseFloat(d.getElementsByTagName("vDup")[0]?.textContent ?? "0") || 0,
    })).filter(d => d.data && d.valor > 0);
    if (lista.length > 1) {
      setNfCondicao("prazo");
      setNfQtdParcelas(String(lista.length));
      setNfParcelas(lista.map(d => ({ data: d.data, valorMask: d.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) })));
    }
  }

  // NF já importada (Sieg) reaberta no assistente: os TOTAIS da nota (desconto, IPI, ST, FCP-ST, DIFAL,
  // ICMS deson.) e as duplicatas vêm do XML — o cadastro guardava só o vNF. Só cabeçalho: itens não mudam.
  function aplicarTotaisDoXml(xmlText: string) {
    try {
      const doc = new DOMParser().parseFromString(xmlText, "text/xml");
      if (doc.querySelector("parsererror")) return;
      const tot = doc.getElementsByTagName("ICMSTot")[0];
      const g = (tag: string) => parseFloat(tot?.getElementsByTagName(tag)[0]?.textContent ?? "0") || 0;
      const vProd = g("vProd");
      if (vProd <= 0) return;
      const f = (n: number) => (n > 0 ? String(n) : "");
      setCab(p => ({
        ...p,
        valor_total: String(vProd),
        valor_ipi: f(g("vIPI")), valor_st: f(g("vST")), valor_fcp_st: f(g("vFCPST")),
        valor_difal: f(g("vICMSUFDest")), valor_desconto: f(g("vDesc")), valor_icms_deson: f(g("vICMSDeson")),
      }));
      aplicarDuplicatasXml(doc);
      setIeDestXml((doc.querySelector("dest")?.querySelector("IE")?.textContent ?? "").replace(/\D/g, ""));
    } catch { /* mantém o que já está */ }
  }

  // ── Parse XML ─────────────────────────────────────────────
  function parsearXml(xmlText: string) {
    // Armazena o XML bruto para upload no Storage em salvarRascunho()
    xmlRawRef.current = xmlText;
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(xmlText, "text/xml");
      const emit = doc.querySelector("emit");
      const dest = doc.querySelector("dest");
      const ide  = doc.querySelector("ide");
      const total = doc.querySelector("total ICMSTot, ICMSTot");

      const xNome   = emit?.querySelector("xNome")?.textContent ?? "";
      const cnpj    = emit?.querySelector("CNPJ")?.textContent ?? "";
      const nNF     = ide?.querySelector("nNF")?.textContent   ?? "";
      const serie   = ide?.querySelector("serie")?.textContent ?? "1";
      const dhEmi   = ide?.querySelector("dhEmi")?.textContent ?? "";
      const natOp   = ide?.querySelector("natOp")?.textContent ?? "";
      const vNF     = total?.querySelector("vNF")?.textContent ?? "0";
      // Totais de impostos do <ICMSTot> — hoje esses campos eram só manuais (o usuário tinha que
      // digitar), então uma NF com ICMS-ST/IPI/DIFAL processava sem esses valores se ninguém lembrasse.
      const getTot = (tag: string) => parseFloat(total?.querySelector(tag)?.textContent ?? "0") || 0;
      const vProdTot = getTot("vProd");   // total dos produtos, SEM os impostos — é o que preenche "Valor Total" (o painel de impostos soma por cima)
      const vSTTot   = getTot("vST");     // ICMS retido por Substituição Tributária
      const vIPITot  = getTot("vIPI");
      const vFCPSTTot = getTot("vFCPST");
      const vDifalTot = getTot("vICMSUFDest");  // DIFAL devido à UF de destino
      const vDescTot  = getTot("vDesc");
      const vIcmsDesonTot = getTot("vICMSDeson");
      const chNFe   = doc.querySelector("chNFe, infNFe")?.getAttribute("Id")?.replace(/^NFe/, "") ?? "";
      const enderEmit = emit?.querySelector("enderEmit");
      const xMun    = enderEmit?.querySelector("xMun")?.textContent ?? "";
      const ufEmit  = enderEmit?.querySelector("UF")?.textContent   ?? "";

      // Destinatário — campo <dest> presente na NF-e completa (não apenas no resumo SIEG)
      const destNome = dest?.querySelector("xNome")?.textContent ?? "";
      const destCnpj = (dest?.querySelector("CNPJ") ?? dest?.querySelector("CPF"))?.textContent ?? "";
      setIeDestXml((dest?.querySelector("IE")?.textContent ?? "").replace(/\D/g, ""));

      // Tenta classificação automática com o CNPJ/nome do emitente
      const regraHeader = regraDoFornecedor(regrasClass, cnpj);
      setSugestaoNome(regraHeader?.operacao_gerencial_id ? (regraHeader.nome_regra || "Regra do fornecedor") : null);

      // Pagamento — <pag><detPag><tPag>
      const TPAG_MAP: Record<string, string> = {
        "01": "Dinheiro", "02": "Cheque", "03": "Cartão de Crédito",
        "04": "Cartão de Débito", "05": "Crédito Loja",
        "14": "Duplicata / Boleto", "15": "Boleto Bancário",
        "17": "PIX", "18": "Transferência Bancária",
        "90": "Sem Pagamento", "99": "Outros",
      };
      const tPagEl  = doc.querySelector("pag detPag tPag") ?? doc.getElementsByTagName("tPag")[0];
      const tPagCod = tPagEl?.textContent ?? "";
      const formaPagXml = TPAG_MAP[tPagCod] || (tPagCod ? `Cód ${tPagCod}` : "");

      // Vencimento — <cobr><dup> (1ª duplicata) ou <cobr><fat>
      const cobr     = doc.querySelector("cobr") ?? doc.getElementsByTagName("cobr")[0];
      const dupEl    = cobr?.querySelector("dup") ?? cobr?.getElementsByTagName("dup")[0];
      const fatEl    = cobr?.querySelector("fat") ?? cobr?.getElementsByTagName("fat")[0];
      const dVencRaw = dupEl?.querySelector("dVenc")?.textContent
                    ?? dupEl?.getElementsByTagName("dVenc")[0]?.textContent
                    ?? fatEl?.querySelector("dVenc")?.textContent
                    ?? fatEl?.getElementsByTagName("dVenc")[0]?.textContent
                    ?? "";
      const vencISO = dVencRaw ? dVencRaw.substring(0, 10) : "";

      const pessoaAutoId = pessoaPorCnpj(cnpj);
      setCab(p => ({
        ...p,
        numero: nNF,
        serie,
        chave_acesso: chNFe,
        emitente_nome: xNome,
        emitente_cnpj: cnpj,
        emitente_municipio: xMun,
        emitente_estado: ufEmit,
        data_emissao: dhEmi ? dhEmi.substring(0, 10) : p.data_emissao,
        // Antes usava vNF (total FINAL, já com impostos embutidos) — o painel de "Impostos
        // Adicionados" soma por cima do Valor Total, então usar vNF fazia contar o ST/IPI/DIFAL
        // duas vezes na hora de salvar. vProd (produtos, sem impostos) é o valor certo aqui.
        valor_total: vProdTot > 0 ? String(vProdTot) : vNF,
        valor_ipi:     vIPITot   > 0 ? String(vIPITot)   : p.valor_ipi,
        valor_st:      vSTTot    > 0 ? String(vSTTot)    : p.valor_st,
        valor_fcp_st:  vFCPSTTot > 0 ? String(vFCPSTTot) : p.valor_fcp_st,
        valor_difal:   vDifalTot > 0 ? String(vDifalTot) : p.valor_difal,
        valor_desconto: vDescTot > 0 ? String(vDescTot)  : p.valor_desconto,
        valor_icms_deson: vIcmsDesonTot > 0 ? String(vIcmsDesonTot) : p.valor_icms_deson,
        natureza: natOp,
        // Destinatário da NF (nossa fazenda — preenchido se presente no XML)
        nome_destinatario: destNome || p.nome_destinatario,
        cnpj_destino:      destCnpj || p.cnpj_destino,
        // auto-preenche fornecedor se CNPJ bater com cadastro
        pessoa_id: pessoaAutoId || p.pessoa_id,
        // auto-preenche produtor pelo CPF/CNPJ do destinatário da NF
        produtor_id: produtorPorCnpj(destCnpj, destNome) || p.produtor_id,
        // aplica sugestão apenas se o campo ainda não foi preenchido
        operacao_gerencial_id: regraHeader?.operacao_gerencial_id ?? p.operacao_gerencial_id,
        // Pagamento extraído do XML
        forma_pagamento:   formaPagXml  || p.forma_pagamento,
        data_vencimento_cp: vencISO     || p.data_vencimento_cp,
      }));
      aplicarDuplicatasXml(doc);

      // Verifica se o DOMParser retornou um erro de parse
      if (doc.querySelector("parsererror")) {
        setErr("Erro ao ler o XML da NF-e. Verifique se o arquivo não está corrompido ou com encoding inválido.");
        return;
      }

      // Itens — querySelectorAll pode falhar com xmlns declarado; fallback para getElementsByTagName
      let dets = Array.from(doc.querySelectorAll("det"));
      if (dets.length === 0) dets = Array.from(doc.getElementsByTagName("det"));
      setXmlSemItens(dets.length === 0);
      if (dets.length > 0) {
        setItens(dets.map(det => {
          // getElementsByTagName é mais robusto que querySelector em XMLs com namespace
          const getTag = (parent: Element, tag: string) =>
            parent.querySelector(tag)?.textContent ?? parent.getElementsByTagName(tag)[0]?.textContent ?? "";
          const prod = det.querySelector("prod") ?? det.getElementsByTagName("prod")[0];
          if (!prod) return { ...ITEM_VAZIO() };
          const xProd  = getTag(prod, "xProd");
          const NCM    = getTag(prod, "NCM");
          const CFOP   = getTag(prod, "CFOP");
          const uCom   = getTag(prod, "uCom") || "UN";
          const qCom   = parseFloat(getTag(prod, "qCom")  || "0");
          const vUnCom = parseFloat(getTag(prod, "vUnCom") || "0");
          const vProd  = parseFloat(getTag(prod, "vProd")  || "0");
          // Unidade tributável — em sementes costuma ter qTrib em KG mesmo quando uCom = BAG
          const uTrib  = getTag(prod, "uTrib");
          const qTrib  = parseFloat(getTag(prod, "qTrib") || "0");

          // ── Detecção de conversão BAG → KG via campos da NF ─────────────────
          // Se uCom = BAG e uTrib tem o peso, pre-preenche conversão manual com o total.
          const uComCanon  = canonUnidade(uCom);
          const uTribCanon = canonUnidade(uTrib);
          const isBag      = uComCanon === "bag";

          let convKey    = "";
          let qtdCatalogo = qCom; // default = NF qty
          let qtdKgPreenchida = 0;

          if (isBag) {
            convKey = "bag→kg";
            if (uTribCanon === "kg" && qTrib > 0) {
              qtdCatalogo     = qTrib;
              qtdKgPreenchida = qTrib;
            } else if (uTribCanon === "ton" && qTrib > 0) {
              qtdCatalogo     = qTrib * 1000;
              qtdKgPreenchida = qTrib * 1000;
            }
            // Sem qTrib: conversão bag→kg selecionada mas qtd_catalogo = 0 (usuário digita)
          } else {
            // Tenta auto-matching: unidade NF bate com alguma conversão conhecida "de"
            const autoMatch = TABELA_CONVERSAO.find(
              c => c.tipo === "auto" && uComCanon === c.de
            );
            if (autoMatch && autoMatch.fator) {
              convKey     = autoMatch.key;
              qtdCatalogo = qCom * autoMatch.fator;
            } else {
              qtdCatalogo = qCom;
            }
          }

          const fatorDeriv = qCom > 0 ? qtdCatalogo / qCom : 1;

          // ICMS do item — o filho de <imposto><ICMS> tem nome dinâmico (ICMS00, ICMS10, ICMS60,
          // ICMSSN101, ICMSSN500...); CST é do regime normal, CSOSN do Simples Nacional. CSTs que
          // indicam ICMS já retido/recolhido por Substituição Tributária: 10, 30, 60, 70 (normal) e
          // 201, 202, 203, 500 (Simples). vICMSST é o valor do imposto retido, quando informado.
          const icmsBlock = det.querySelector("imposto ICMS") ?? det.getElementsByTagName("ICMS")[0];
          const icmsFilho = icmsBlock?.firstElementChild ?? null;
          const cstTxt   = icmsFilho ? getTag(icmsFilho, "CST") : "";
          const csosnTxt = icmsFilho ? getTag(icmsFilho, "CSOSN") : "";
          const cstIcms  = cstTxt || csosnTxt;
          const CSTS_ST_RETIDO = ["10", "30", "60", "70", "201", "202", "203", "500"];
          const icmsRetido = CSTS_ST_RETIDO.includes(cstIcms);
          const vIcmsSt = icmsFilho ? parseFloat(getTag(icmsFilho, "vICMSST") || "0") || 0 : 0;

          // insumo / centro de custo vindos das Regras de Classificação: efeito "aplicar regras aos itens"
          return {
            key: crypto.randomUUID(),
            descricao_nf: xProd, ncm: NCM, cfop: CFOP,
            unidade_nf:    uCom,       // original da NF sempre
            qtd_nf:        qCom,
            vunit_nf:      vUnCom,
            valor_total:   vProd,
            conversao_key: convKey,
            quantidade:    isBag && qtdKgPreenchida > 0 ? qtdKgPreenchida : (convKey && !isBag ? qtdCatalogo : qCom),
            valor_unitario: vUnCom,
            fator_conversao: fatorDeriv,
            insumo_id: "", principio_ativo_id: "", nome_comercial_ref: "", pedido_item_id: "",
            lotes_semente: [],
            tipo_apropiacao: tipoApropDeCfop(CFOP, "estoque"),
            deposito_id: "", bomba_id: "", maquina_id: "",
            centro_custo_id: "",
            maquinas_rateio: [], horimetro: 0, veiculo_id: "", funcionario_id: "", produtor_id: "",
            cst_icms: cstIcms, icms_retido: icmsRetido, valor_icms_st: vIcmsSt,
          };
        }));
      }
    } catch (e) {
      setErr("Erro ao processar XML. Verifique o arquivo.");
    }
  }

  // ── Busca Sieg ────────────────────────────────────────────
  async function buscarSieg() {
    if (!siegChave.trim()) return;
    setSiegLoading(true);
    setErr("");
    try {
      const res = await fetch(`/api/sieg?chave=${siegChave.trim()}&fazenda_id=${fazendaId ?? ""}`);
      const errText = !res.ok ? await res.text().catch(() => "Erro na consulta Sieg") : "";
      if (!res.ok) throw new Error(errText || "NF não encontrada no Sieg");
      const xml = await res.text();
      parsearXml(xml);
      setOrig("sieg");
      setEtapa("cabecalho");
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Erro na consulta Sieg");
    } finally {
      setSiegLoading(false);
    }
  }

  // ── Salvar rascunho (etapa cabeçalho → itens) ────────────
  async function salvarRascunho(): Promise<NfEntrada | null> {
    if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Salvar rascunho)", perigo: false }))) return null;
    if (!fazendaId) return null;
    setErr("");
    if (!cab.numero || !cab.emitente_nome || !cab.data_emissao) {
      setErr("Preencha Número, Emitente e Data de Emissão.");
      return null;
    }
    // Guard: uma NF já processada não pode ser editada por aqui — isso reabria o status dela
    // ("pendente") sem passar pelo Estornar, deixando estoque/financeiro já lançados enquanto o
    // cabeçalho mudava por baixo. Confere local e no banco (estado local pode estar desatualizado).
    if (nfEdit?.status === "processada") {
      setErr("Esta NF já foi processada. Estorne antes de editar (reverte estoque e financeiro), edite e processe de novo.");
      return null;
    }
    if (nfEdit) {
      const { data: nfAtual } = await supabase.from("nf_entradas").select("status").eq("id", nfEdit.id).single();
      if (nfAtual?.status === "processada") {
        setErr("Esta NF já foi processada. Estorne antes de editar (reverte estoque e financeiro), edite e processe de novo.");
        return null;
      }
    }
    // Guard: NF nova (manual/XML) com chave que já existe no sistema — normalmente a mesma nota já chegou
    // pelo Sieg e está pendente (ou já foi processada). Lançar de novo criava uma segunda NF, com estoque e
    // financeiro em dobro. Confere a conta inteira (a mesma nota pode estar em outra fazenda do cliente).
    if (!nfEdit) {
      const chaveNova = (cab.chave_acesso || "").replace(/\D/g, "");
      const cnpjNovo = (cab.emitente_cnpj || "").replace(/\D/g, "");
      // Duplicada = mesma chave de acesso OU mesmo número + série + CNPJ do fornecedor (quando as duas têm chave, a chave decide)
      let jaExiste: { id: string; numero: string; status: string; origem: string | null; chave_acesso: string | null; emitente_cnpj: string | null; serie: string | null; fazenda_id: string | null }[] = [];
      if (chaveNova.length === 44) {
        const { data } = await supabase.from("nf_entradas").select("id, numero, status, origem, chave_acesso, emitente_cnpj, serie, fazenda_id").eq("chave_acesso", chaveNova).neq("status", "cancelada").limit(3);
        jaExiste = data ?? [];
      }
      // Fornecedor sem CNPJ no cadastro (nota manual): compara pelo fornecedor escolhido (pessoa_id). Antes a conferência
      // era pulada e "Próximo: Itens" de novo na mesma nota criava outra pendente igual (Aula 24, 11/12/2026).
      if (!jaExiste.length && cab.numero && (cnpjNovo.length >= 11 || cab.pessoa_id)) {
        const { data } = await supabase.from("nf_entradas").select("id, numero, status, origem, chave_acesso, emitente_cnpj, serie, fazenda_id, pessoa_id").eq("numero", cab.numero).neq("status", "cancelada").limit(50);
        jaExiste = (data ?? []).filter(x =>
          (cnpjNovo.length >= 11 ? (x.emitente_cnpj ?? "").replace(/\D/g, "") === cnpjNovo : x.pessoa_id === cab.pessoa_id)
          && (x.serie ?? "") === (cab.serie ?? "")
          && (chaveNova.length !== 44 || (x.chave_acesso ?? "").replace(/\D/g, "").length !== 44));
      }
      if (jaExiste.length) {
        const x = jaExiste[0];
        // Diz em qual fazenda a nota está e oferece abrir direto: a NF existente costuma estar em outra fazenda do
        // cliente (ex.: chegou pelo Sieg na fazenda do CNPJ destinatário) e o usuário não a achava na lista.
        const { data: fzEx } = x.fazenda_id ? await supabase.from("fazendas").select("nome").eq("id", x.fazenda_id).maybeSingle() : { data: null };
        setNfExistente({ id: x.id, numero: x.numero });
        setErr(`Esta NF já está no sistema (nº ${x.numero}, ${x.status === "processada" ? "já processada" : "pendente"}, entrada via ${x.origem ?? "—"}${fzEx?.nome ? `, fazenda ${fzEx.nome}` : ""}). Mesma chave de acesso ou mesmo número, série e fornecedor. Abra a existente em vez de lançar de novo.`);
        return null;
      }
    }
    // NF nova fica na fazenda do produtor destinatário; NF existente nunca muda de fazenda ao salvar
    const fazNf = nfEdit?.fazenda_id || (await fazendaDoProdutor(cab.produtor_id)) || fazendaId;
    const payload: Omit<NfEntrada, "id" | "created_at"> = {
      fazenda_id:            fazNf,
      numero:                cab.numero,
      serie:                 cab.serie,
      chave_acesso:          cab.chave_acesso || undefined,
      emitente_nome:         cab.emitente_nome,
      emitente_cnpj:         cab.emitente_cnpj || undefined,
      nome_destinatario:     cab.nome_destinatario || undefined,
      cnpj_destino:          cab.cnpj_destino || undefined,
      pessoa_id:             cab.pessoa_id    || undefined,
      cfop:                  cab.cfop         || undefined,
      data_emissao:          cab.data_emissao,
      data_entrada:          cab.data_entrada || undefined,
      valor_total:           (numBR(cab.valor_total)||0) + (numBR(cab.valor_ipi)||0) + (numBR(cab.valor_st)||0) + (numBR(cab.valor_fcp_st)||0) + (numBR(cab.valor_difal)||0) - (numBR(cab.valor_desconto)||0) - (numBR(cab.valor_icms_deson)||0),
      natureza:              cab.natureza     || undefined,
      status:                "pendente",
      origem:                orig,
      tipo_entrada:          cab.e_combustivel ? "combustivel" : (nfEdit?.tipo_entrada ? tipo : (tipo !== "insumos" ? tipo : undefined)),
      pedido_compra_id:      cab.pedido_compra_id    || undefined,
      operacao_gerencial_id: cab.operacao_gerencial_id || undefined,
      centro_custo_id:       cab.centro_custo_id     || undefined,
      data_vencimento_cp:    cab.data_vencimento_cp  || undefined,
      forma_pagamento:       cab.forma_pagamento      || undefined,
      ...(cab.forma_pagamento === "cartao_credito" ? { cartao_id: cab.cartao_id || undefined } : {}),
      deposito_destino_id:   cab.deposito_destino_id || undefined,
      observacao:            cab.observacao           || undefined,
      ano_safra_id:          cab.ano_safra_id         || undefined,
      ciclo_id:              cab.ciclo_id             || undefined,
      produtor_id:           cab.produtor_id          || undefined,
      ie_produtor:           cab.ie_produtor           || undefined,
      vinculo_atividade:     cab.vinculo_atividade,
      entidade_contabil:     cab.entidade_contabil,
      valor_produtos:        numBR(cab.valor_total) || 0,
      valor_ipi:             numBR(cab.valor_ipi)    || 0,
      valor_st:              numBR(cab.valor_st)     || 0,
      valor_fcp_st:          numBR(cab.valor_fcp_st) || 0,
      valor_difal:           numBR(cab.valor_difal)  || 0,
      valor_desconto:        numBR(cab.valor_desconto) || 0,
      valor_icms_deson:      numBR(cab.valor_icms_deson) || 0,
    };
    try {
      let nf: NfEntrada;
      if (nfEdit) {
        await atualizarNfEntrada(nfEdit.id, payload);
        nf = { ...nfEdit, ...payload };
      } else {
        nf = await criarNfEntrada(payload);
      }
      setNfEdit(nf);

      // ── Persistência de itens + XML (imune a JWT expirado via API route) ──
      // Salva os itens brutos do estado atual e faz upload do XML no Storage.
      // Garante que reabrir a NF sempre mostre os itens corretamente.
      const itensPayload = itens
        .filter(i => i.descricao_nf?.trim())
        .map(i => ({
          descricao_nf:    i.descricao_nf,
          ncm:             i.ncm   || undefined,
          cfop:            i.cfop  || undefined,
          unidade_nf:      i.unidade_nf,
          quantidade:      i.quantidade,
          valor_unitario:  i.vunit_nf,
          valor_total:     i.valor_total,
          fator_conversao: i.fator_conversao ?? 1,
        }));

      const chaveRaw = (cab.chave_acesso || nf.chave_acesso || "").replace(/\D/g, "");
      fetch("/api/compras/nf-rascunho-itens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nf_id:        nf.id,
          fazenda_id:   nf.fazenda_id || fazendaId,
          chave_acesso: chaveRaw.length === 44 ? chaveRaw : undefined,
          xml_text:     xmlRawRef.current ?? undefined,
          itens:        itensPayload,
        }),
      }).catch(() => { /* falha silenciosa — itens ainda podem ser salvos em processarNF */ });

      return nf;
    } catch (e: unknown) {
      const err = e as { message?: string; details?: string; hint?: string; code?: string };
      const msg = [err.message, err.details, err.hint].filter(Boolean).join(" | ");
      setErr(msg || JSON.stringify(e));
      return null;
    }
  }

  // ── Gerar grid de parcelas para parcelamento ─────────────
  function gerarParcelasNf() {
    const venc = cab.data_vencimento_cp;
    if (!venc) { alert("Informe o 1º vencimento antes de gerar as parcelas."); return; }
    const qtd  = Math.max(2, parseInt(nfQtdParcelas) || 2);
    const freq = Math.max(1, parseInt(nfFreq) || 1);
    // Total LÍQUIDO do cabeçalho (produtos + IPI/ST/FCP/DIFAL − desconto − ICMS deson.) — antes usava o
    // valor salvo/bruto e as parcelas somavam os produtos sem o desconto.
    const totalVal = numBR(cab.valor_total) + numBR(cab.valor_ipi) + numBR(cab.valor_st) + numBR(cab.valor_fcp_st) + numBR(cab.valor_difal) - numBR(cab.valor_desconto) - numBR(cab.valor_icms_deson);
    const valorParc = totalVal > 0 ? totalVal / qtd : 0;
    const novas = Array.from({ length: qtd }, (_, i) => {
      const d = new Date(venc + "T12:00");
      d.setMonth(d.getMonth() + i * freq);
      return { data: d.toISOString().split("T")[0], valorMask: valorParc.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) };
    });
    setNfParcelas(novas);
  }

  // Saldos de entrega futura do fornecedor (para a remessa escolher quais faturamentos baixa)
  useEffect(() => {
    if (tipo !== "remessa" || !nfEdit) { setVefSaldos([]); setVefSel([]); return; }
    const raw = String(cab.emitente_cnpj || nfEdit.emitente_cnpj || "").replace(/\D/g, "");
    if (!raw) { setVefSaldos([]); return; }
    const fmt = raw.length === 14 ? raw.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : raw;
    (async () => {
      const ids = fazendaIds?.length ? fazendaIds : [fazendaId];
      const { data: ets } = await supabase.from("estoque_terceiros").select("id, nf_entrada_id, insumo_id, descricao, quantidade_saldo, quantidade_original, created_at")
        .in("fazenda_id", ids).in("status", ["aberto", "parcial"]).or(`terceiro_cnpj.eq.${raw},terceiro_cnpj.eq.${fmt}`).not("nf_entrada_id", "is", null);
      const nfIds = [...new Set((ets ?? []).map(e => e.nf_entrada_id as string))];
      const { data: nfs } = nfIds.length ? await supabase.from("nf_entradas").select("id, numero, data_emissao, chave_acesso").in("id", nfIds) : { data: [] };
      const lista: VefSaldo[] = nfIds.map(id => {
        const n = (nfs ?? []).find(x => x.id === id);
        return { nf_id: id, numero: (n?.numero as string) ?? null, data: (n?.data_emissao as string) ?? null, chave: (n?.chave_acesso as string) ?? null,
          itens: (ets ?? []).filter(e => e.nf_entrada_id === id).map(e => ({ id: e.id as string, insumo_id: e.insumo_id as string | null, descricao: e.descricao as string, saldo: Number(e.quantidade_saldo), original: Number(e.quantidade_original), created_at: e.created_at as string | null })) };
      }).sort((a, b) => (a.data ?? "").localeCompare(b.data ?? ""));
      setVefSaldos(lista);
      // Sugestão: os faturamentos cujas chaves a remessa referencia no XML; sem referência, todos do fornecedor
      const refs = chavesReferenciadas((nfEdit as unknown as { xml_content?: string }).xml_content);
      const porRef = lista.filter(v => v.chave && refs.includes(v.chave)).map(v => v.nf_id);
      setVefSel(porRef.length ? porRef : lista.map(v => v.nf_id));
    })().catch(() => setVefSaldos([]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipo, nfEdit?.id, cab.emitente_cnpj, fazendaIds]);

  // ── Processar NF (finalizar) ──────────────────────────────
  // Trava de clique: dois cliques seguidos em Processar disparavam dois processamentos ao mesmo tempo, e cada um criava
  // o seu título no CP (achado 30/10/2026, 5 NFs). O segundo clique é ignorado enquanto o primeiro não termina.
  const processandoRef = useRef(false);
  async function processarNF() {
    if (processandoRef.current) return;
    processandoRef.current = true;
    try { await processarNFInterno(); } finally { processandoRef.current = false; }
  }
  async function processarNFInterno() {
    if (!fazendaId || !nfEdit) return;
    // NF de retorno (armazém 5906/6906…, máquina 1554/1555…) não é compra: é processada na tela Retornos (liga à remessa, sem CP)
    const cfopDig = String(cab.cfop || nfEdit.cfop || "").replace(/\D/g, "");
    if (CFOPS_RETORNO_ARMAZENAGEM.has(cfopDig) || CFOPS_RETORNO_DE_REMESSA.has(cfopDig)) {
      if (window.confirm(`A NF ${nfEdit.numero} é RETORNO (CFOP ${cab.cfop || nfEdit.cfop}), não compra.\n\nEla é processada em Documentos Fiscais → Retornos, ligada à remessa e sem Contas a Pagar. Abrir agora?`)) {
        window.location.href = `/fiscal/retornos?nf=${nfEdit.id}`;
      }
      return;
    }
    // Guard local: evita duplo clique com estado local desatualizado
    if (nfEdit.status === "processada") {
      alert("Esta NF já foi processada. Para reprocessar, clique em 'Estornar' primeiro para reverter o estoque e o lançamento financeiro.");
      return;
    }
    // Guard DB: estado local pode estar desatualizado — verifica no banco antes de prosseguir
    const { data: nfAtual } = await supabase.from("nf_entradas").select("status").eq("id", nfEdit.id).single();
    if (nfAtual?.status === "processada") {
      alert("Esta NF já foi processada. Atualize a página para ver o estado atual.");
      return;
    }
    // Guard: operação gerencial é obrigatória.
    // Exceção: NF com classificação automática aplicada (sugestaoNome != null) —
    // a regra já carrega a informação gerencial e o bloqueio seria redundante.
    if (!cab.operacao_gerencial_id && !sugestaoNome && !CFOPS_BEM_SEM_PAGAMENTO.has((cab.cfop ?? "").trim()) && !CFOPS_REMESSA_BEM.has((cab.cfop ?? "").trim())) {
      setErr("Selecione uma Operação Gerencial antes de processar a NF.");
      return;
    }
    // Guard: Ano Safra é obrigatório (DRE por ano safra, rateio e relatórios dependem dele)
    if (!cab.ano_safra_id) {
      setErr("Selecione o Ano Safra (campo no topo da NF) antes de processar.");
      return;
    }
    // Guard: item de estoque/terceiro/VEF/remessa sem insumo ou princípio ativo associado
    // não pode ser processado — antes era só um aviso (⚠️ "não serão lançados no estoque")
    // e o item era silenciosamente ignorado, criando NF processada com valor de itens
    // maior que o efetivamente lançado. Item "C. Custo" (tipo_apropiacao "direto") é a
    // forma correta de lançar algo sem produto — continua permitido sem associação.
    for (const it of itens) {
      if (!it.descricao_nf.trim()) continue;
      if (tipo === "custo_direto" || tipo === "imobilizado" || it.tipo_apropiacao === "direto" || it.tipo_apropiacao === "maquinario") continue;
      if (!it.insumo_id && !it.principio_ativo_id) {
        setErr(`Item "${it.descricao_nf}": associe um insumo ou princípio ativo do catálogo antes de processar. Se não for um produto de estoque, lance-o numa NF do tipo "Apropriação Direta".`);
        return;
      }
    }
    // Guard: pedido vinculado tem o mesmo produto em mais de uma linha e o
    // item não diz qual linha está atendendo — sem isso a entrega do pedido
    // fica ambígua (o sistema não sabe se essa NF atende a linha de 760L ou
    // a de 560L, por exemplo, e a única saída seria adivinhar).
    if (cab.pedido_compra_id) {
      for (const it of itens) {
        if (!it.descricao_nf.trim() || !it.insumo_id) continue;
        if (linhasPedidoDoProduto(it.insumo_id).length > 1 && !it.pedido_item_id) {
          setErr(`Item "${it.descricao_nf}": o pedido vinculado tem "${nomeInsumo(it.insumo_id)}" em mais de uma linha — selecione qual linha do pedido este item está atendendo.`);
          return;
        }
      }
    }
    // Guard: NF com pedido vinculado — o item precisa ser o que foi pedido e não pode passar do
    // saldo da linha. Exceção só com justificativa no campo Observação do cabeçalho (fica gravada na NF).
    if (cab.pedido_compra_id) {
      const excecoes: string[] = [];
      for (const it of itens) {
        if (!it.descricao_nf.trim() || !it.insumo_id) continue;
        const linhas = linhasPedidoDoProduto(it.insumo_id);
        if (linhas.length === 0) {
          excecoes.push(`"${it.descricao_nf}" não consta no pedido vinculado`);
          continue;
        }
        const linha = linhas.length === 1 ? linhas[0] : linhas.find(l => l.id === it.pedido_item_id);
        if (!linha) continue; // o guard de "qual linha do pedido" já cobre este caso
        const insumoItem = insumos.find(i => i.id === it.insumo_id);
        // Só compara quantidade quando as unidades batem — senão a conversão ainda não é segura
        if (canonUnidade(linha.unidade) !== canonUnidade(insumoItem?.unidade ?? "")) continue;
        const saldo = linha.quantidade - (linha.qtd_cancelada ?? 0) - (linha.qtd_entregue ?? 0);
        if (it.quantidade > saldo + 0.001) {
          excecoes.push(`"${it.descricao_nf}": quantidade ${it.quantidade} acima do saldo do pedido (${Math.max(0, saldo)})`);
        }
      }
      if (excecoes.length > 0 && (cab.observacao ?? "").trim().length < 15) {
        setErr(`Divergência com o pedido de compra: ${excecoes.join("; ")}. Corrija o item, ou informe a justificativa da exceção (mínimo 15 caracteres) no campo Observação do cabeçalho.`);
        return;
      }
    }
    // Guard: lotes de semente com número mas sem peso — bloqueia (peso é obrigatório por lote)
    for (const it of itens) {
      if (!it.lotes_semente?.length || it.lotes_semente.length < 2) continue;
      const semPeso = it.lotes_semente.filter(l => l.numero && !(l.quantidade_kg ?? 0));
      if (semPeso.length > 0) {
        setErr(`Item "${it.descricao_nf || it.insumo_id}": lote(s) ${semPeso.map(l => l.numero || "sem número").join(", ")} sem peso informado. Preencha o peso de cada lote.`);
        return;
      }
      // Divergência de peso é permitida — o custo unitário será ajustado automaticamente
      // para manter o valor total da NF: custo/kg = valor_total / soma_lotes
    }
    // Guard: em Apropriação Direta, a Operação Gerencial escolhida no cabeçalho
    // decide o que cada item precisa — combustível pede o veículo, manutenção
    // pede rateio por frota somando 100%, qualquer outra OG pede o CC. Os três
    // são obrigatórios no seu respectivo modo (nenhum item passa em branco).
    // Máquinas e Equipamentos: precisa da Operação Gerencial (normalmente AQUISIÇÃO DE MAQ. / EQUIP. / IMPLEM., CAPEX)
    if (tipo === "imobilizado" && !cab.operacao_gerencial_id) {
      setErr("Máquinas e Equipamentos: escolha a Operação Gerencial (ex.: AQUISIÇÃO DE MAQ. / EQUIP. / IMPLEM.) no cabeçalho.");
      return;
    }
    if (tipo === "custo_direto") {
      for (const it of itens) {
        if (!it.descricao_nf.trim()) continue;
        // Achado real 29/09/2026 (pedido do dono): veículo deixou de ser obrigatório em
        // combustível — nem toda compra é abastecimento de um veículo específico (pode ser
        // reposição de tanque/bomba, ver o botão "É reposição de tanque" acima). Continua
        // disponível pra quem quer registrar no histórico de abastecimento. Máquina/veículo, horímetro/hodômetro e
        // motorista são independentes e todos opcionais (decisão do dono, 10/11/2026).
        if (modoDireto === "combustivel" && !cab.centro_custo_id) {
          setErr(`Item "${it.descricao_nf}": selecione o Centro de Custo do lançamento (campo no topo da NF).`);
          return;
        }
        if (modoDireto === "combustivel" && !cab.ano_safra_id) {
          setErr(`Item "${it.descricao_nf}": selecione o Ano Safra (campo no topo da NF).`);
          return;
        }
        // Manutenção: rateio por frota é opcional (critério do operador). Sem máquina,
        // o custo entra normalmente no CC de manutenção, só não aparece no relatório
        // de custo por frota. Linhas em branco são ignoradas; se houver máquina
        // informada, o rateio precisa somar 100%.
        if (modoDireto === "manutencao") {
          const preenchidas = it.maquinas_rateio.filter(r => r.maquina_id);
          if (preenchidas.length > 0) {
            const totalPct = preenchidas.reduce((s, r) => s + (r.percentual || 0), 0);
            if (Math.abs(totalPct - 100) > 0.01) {
              setErr(`Item "${it.descricao_nf}": o rateio por frota soma ${totalPct.toFixed(1)}% — precisa somar exatamente 100%, ou remova as máquinas (opcional).`);
              return;
            }
          }
        }
        if (modoDireto === "cc" && !it.centro_custo_id) {
          setErr(`Item "${it.descricao_nf}": selecione o Centro de Custo.`);
          return;
        }
      }
    }
    // Guard: unidade que vai para o estoque precisa bater com a unidade do cadastro do
    // insumo — senão a quantidade da NF é creditada silenciosamente na unidade errada
    // (ex: NF em kg, insumo cadastrado em L). "ton" e "t" são tratadas como sinônimos.
    if (tipo === "insumos") {
      for (const it of itens) {
        if (!it.insumo_id) continue;
        const insumo = insumos.find(i => i.id === it.insumo_id);
        if (!insumo) continue;
        const conv = getConversao(it.conversao_key);
        const unidadeEfetiva = it.conversao_key === "livre" ? insumo.unidade : (conv ? conv.para : it.unidade_nf);
        if (canonUnidade(unidadeEfetiva) !== canonUnidade(insumo.unidade)) {
          setErr(`Item "${it.descricao_nf || insumo.nome}": a unidade que vai para o estoque (${unidadeEfetiva || "—"}) não bate com a unidade cadastrada do insumo (${insumo.unidade}). Selecione uma conversão compatível em "Conversão de Unidade", ou corrija a unidade na NF. Se a conversão depender da densidade do produto (ex: L ↔ kg), calcule o fator manualmente fora do sistema e ajuste a quantidade antes de processar.`);
          return;
        }
      }
    }
    setSaving(true);
    setErr("");
    try {
      // 0. Persistir metadados críticos via API (service_role_key — imune a JWT expirado)
      //    Garante que data_vencimento_cp, produtor_id e tipo_entrada estejam no DB
      //    mesmo que salvarRascunho tenha falhado silenciosamente por JWT expirado.
      await fetch("/api/compras/nf-update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id:                    nfEdit.id,
          fazenda_id:            nfEdit.fazenda_id || fazendaId,
          data_vencimento_cp:    cab.data_vencimento_cp    || null,
          forma_pagamento:       cab.forma_pagamento       || null,
          ...(cab.forma_pagamento === "cartao_credito" || (nfEdit as Record<string,unknown>).cartao_id ? { cartao_id: cab.forma_pagamento === "cartao_credito" ? (cab.cartao_id || null) : null } : {}),
          tipo_entrada:          cab.e_combustivel ? "combustivel" : tipo,
          produtor_id:           cab.produtor_id           || null,
          ie_produtor:           cab.ie_produtor            || null,
          operacao_gerencial_id: cab.operacao_gerencial_id || null,
          centro_custo_id:       cab.centro_custo_id       || null,
          ano_safra_id:          cab.ano_safra_id          || null,
          ciclo_id:              cab.ciclo_id              || null,
          pedido_compra_id:      cab.pedido_compra_id      || null,
          observacao:            cab.observacao             || null,
        }),
      });

      // 0. Máquinas e Equipamentos (ANTES de apagar qualquer coisa — se falhar ou for cancelado, a NF fica como estava;
      //    achado real 29/10/2026: NF 158602 ficou sem itens e sem CP quando o cadastro da máquina não completou): cadastra a máquina dos itens marcados "nova" (descrição, NF, data e valor de
      //     aquisição) e completa NF/data/valor das já cadastradas que estiverem em branco. A máquina criada fica no
      //     item (maquina_id) — reprocessar a NF não cria de novo.
      if (tipo === "imobilizado") {
        for (const it of itens) {
          if (!it.descricao_nf.trim()) continue;
          if (it.maquina_id === "__nova__") {
            const nova = await criarMaquina({
              fazenda_id: fazendaId, nome: it.descricao_nf.trim().slice(0, 120), tipo: tipoMaquinaDaDescricao(it.descricao_nf),
              nr_nf_aquisicao: cab.numero || undefined, data_aquisicao: cab.data_emissao || undefined,
              valor_aquisicao: Math.round((it.valor_total || 0) * 100) / 100, status_financiamento: "proprio", ativa: true,
            } as Omit<Maquina, "id" | "created_at">);
            it.maquina_id = nova.id;
            setMaquinas(prev => [...prev, nova]);
          } else if (it.maquina_id) {
            const m = maquinas.find(x => x.id === it.maquina_id);
            const patch = m ? aquisicaoParaAtualizar(m, { numero: cab.numero, data: cab.data_emissao, valor: Math.round((it.valor_total || 0) * 100) / 100 }) : {};
            if (Object.keys(patch).length) await supabase.from("maquinas").update(patch).eq("id", it.maquina_id);
          }
        }
        setItens(prev => prev.map(p => itens.find(x => x.key === p.key) ?? p));
      }

      // 1. Limpar itens E movimentos/financeiro vinculados antes de recriar.
      //    Itens são recriados com novos UUIDs a cada tentativa. Usa a mesma função
      //    de lib/db.ts que o Estornar usa — reverte o saldo do insumo antes de
      //    apagar a movimentação (o delete direto daqui não revertia, o que por si
      //    já deixava o saldo furado a cada reprocessamento) e limpa pelo link
      //    direto nf_entrada_id, não mais só nf_entrada_item_id (que orfaniza e
      //    escapa da limpeza se uma tentativa anterior falhou no meio do processo —
      //    causa raiz real da duplicação de estoque/CP na NF 26967, set/2026).
      await limparMovimentacoesEFinanceiroDaNf(nfEdit.id);
      await supabase.from("nf_entrada_itens").delete().eq("nf_entrada_id", nfEdit.id);

      // 1b. Recriar todos os itens do estado atual
      for (const it of itens) {
        if (!it.descricao_nf.trim()) continue;
        // Insumo (tipo "insumos") é sempre "estoque" — não existe mais toggle
        // de custo direto por item dentro desse modo (isso agora só existe
        // como o tipo de entrada "Apropriação Direta", que troca a NF inteira).
        const tipoAprp: NfEntradaItem["tipo_apropiacao"] =
          tipo === "vef"          ? "vef"     :
          tipo === "remessa"      ? "remessa" :
          tipo === "custo_direto" ? "direto"  :
          tipo === "imobilizado"  ? "direto"  :
          it.tipo_apropiacao;
        // Insumo/estoque nunca leva centro de custo na entrada — a apropriação
        // de custo é no consumo (quando sai do estoque pra uma operação), não
        // na compra. Limpa aqui também pra reprocessar uma NF antiga (de antes
        // dessa mudança) já corrigir o dado, não só bloquear na tela nova.
        if (tipo === "insumos") { it.centro_custo_id = ""; it.maquina_id = ""; }
        // Apropriação Direta: a OG do cabeçalho já definiu o modo do item (combustível
        // → veículo, manutenção → rateio por frota, outra → CC) — limpa os campos que
        // não fazem sentido no modo atual, pra reprocessar uma NF antiga também corrigir
        // dado deixado de um modo anterior (ex: trocou a OG depois de já ter marcado).
        if (tipo === "custo_direto") {
          if (modoDireto !== "combustivel") { it.maquina_id = ""; it.horimetro = 0; }
          it.maquinas_rateio = modoDireto === "manutencao" ? it.maquinas_rateio.filter(r => r.maquina_id) : [];
          if (modoDireto !== "cc") it.centro_custo_id = "";
        }
        // Combustível: bomba vem do cabeçalho; deposito_id não se aplica
        if (cab.e_combustivel && cab.bomba_destino_id) {
          it.bomba_id    = cab.bomba_destino_id;
          it.deposito_id = "";
        }

        const isPAItem = !!it.principio_ativo_id;
        const itemPayload: Omit<NfEntradaItem, "id" | "created_at"> = {
          nf_entrada_id:       nfEdit.id,
          fazenda_id:          nfEdit.fazenda_id || fazendaId,
          insumo_id:           (!isPAItem && it.insumo_id) ? it.insumo_id : undefined,
          principio_ativo_id:  it.principio_ativo_id  || undefined,
          nome_comercial_ref:  it.nome_comercial_ref  || undefined,
          pedido_item_id:      it.pedido_item_id       || undefined,
          deposito_id:         it.deposito_id         || undefined,
          bomba_id:            it.bomba_id             || undefined,
          maquina_id:          (it.maquina_id && it.maquina_id !== "__nova__") ? it.maquina_id : undefined,
          descricao_produto:   isPAItem ? it.pa_nome! : (it.insumo_id ? nomeInsumo(it.insumo_id) : it.descricao_nf),
          descricao_nf:        it.descricao_nf,
          ncm:                 it.ncm   || undefined,
          cfop:                it.cfop  || undefined,
          unidade:             isPAItem ? it.unidade_nf : (it.insumo_id ? (insumos.find(i => i.id === it.insumo_id)?.unidade ?? it.unidade_nf) : it.unidade_nf),
          unidade_nf:          it.unidade_nf,
          fator_conversao:     it.fator_conversao ?? 1,
          quantidade:          it.quantidade,   // já em unidade catálogo (conversão aplicada no state)
          qtd_nf:              it.qtd_nf,       // quantidade como emitida na NF — nunca é alterada pela conversão
          valor_unitario:      it.vunit_nf,     // preço original da NF (custo real = valor_total/qtd em db.ts)
          valor_total:         it.valor_total,
          tipo_apropiacao:     tipoAprp,
          // Combustível não tem seletor de CC por item (usa o do cabeçalho, agora obrigatório
          // ali — veículo deixou de ser o campo obrigatório, ver guard acima).
          centro_custo_id:     it.centro_custo_id || (modoDireto === "combustivel" ? cab.centro_custo_id : undefined) || undefined,
          // Só envia quando usado (true / não-vazio) — evita mandar essas colunas em
          // toda NF de Apropriação Direta enquanto a Seção 271 (novas colunas) não
          // tiver sido executada no banco; item que não usa o recurso novo continua
          // processando normalmente mesmo antes da migration.
          e_combustivel:       (tipo === "custo_direto" && modoDireto === "combustivel") ? true : undefined,
          maquinas_rateio:     tipo === "custo_direto" && it.maquinas_rateio.length ? it.maquinas_rateio : undefined,
          horimetro:           (tipo === "custo_direto" && modoDireto === "combustivel" && it.horimetro) ? it.horimetro : undefined,
          // Só vão quando usados (Seção 426): sem a seção, NF que não aponta veículo da Transporte/motorista segue normal
          veiculo_id:          (tipo === "custo_direto" && modoDireto === "combustivel" && it.veiculo_id) ? it.veiculo_id : undefined,
          funcionario_id:      (tipo === "custo_direto" && modoDireto === "combustivel" && it.funcionario_id) ? it.funcionario_id : undefined,
          produtor_id:         (tipo === "custo_direto" && modoDireto === "combustivel" && it.produtor_id) ? it.produtor_id : undefined,
          lotes_semente:       it.lotes_semente?.length ? it.lotes_semente : undefined,
          lote_semente:        it.lotes_semente?.length === 1 ? it.lotes_semente[0].numero : undefined,
          alerta_preco:        false,
          // ICMS retido (ST) do XML — só enviado quando detectado, mesmo padrão de "não travar em
          // fazenda sem a migration nova" já usado acima pra maquinas_rateio/horimetro.
          cst_icms:            it.cst_icms || undefined,
          icms_retido:         it.icms_retido || undefined,
          valor_icms_st:       it.valor_icms_st || undefined,
        };
        await criarNfEntradaItem(itemPayload);
      }

      // 2. Processar: movimentações de estoque, CP, VEF etc.
      const itensDB = await listarNfEntradaItens(nfEdit.id);
      // Deriva a máquina do item de manutenção (primeiro item com maquina_id)
      const maquinaIdDominante = itensDB.find(i => i.maquina_id)?.maquina_id || undefined;
      // Achado real 28/09/2026: usava nfEdit.valor_total (o que foi salvo da ÚLTIMA vez que o
      // cabeçalho foi gravado) em vez do total calculado agora a partir de `cab` — se o usuário
      // ajustou Desconto ou ICMS Desonerado no cabeçalho e processou sem passar de novo pelo
      // "Avançar" (que é quem resalva o cabeçalho), o CP/estoque saíam com o total ANTIGO, sem o
      // ajuste, e por isso "o valor total da NF não bate". Agora recalcula sempre na hora de
      // processar, com a mesma fórmula usada no cabeçalho e nas parcelas (produtos + impostos −
      // desconto − ICMS deson.), e resalva o cabeçalho pra não ficar dessincronizado de novo.
      const totalLiquidoAgora = numBR(cab.valor_total) + numBR(cab.valor_ipi) + numBR(cab.valor_st)
        + numBR(cab.valor_fcp_st) + numBR(cab.valor_difal) - numBR(cab.valor_desconto) - numBR(cab.valor_icms_deson);
      if (Math.abs(totalLiquidoAgora - nfEdit.valor_total) > 0.01) {
        await atualizarNfEntrada(nfEdit.id, { valor_total: totalLiquidoAgora });
      }
      const movEmp = await verificarMovimentoEmpresaNf(nfEdit.id);
      if (movEmp) {
        const nCps = movEmp.cps_produtor.length;
        const valorCps = movEmp.cps_produtor.reduce((t, c) => t + (c.valor || 0), 0);
        const aviso = nCps > 0
          ? `\n\nHá ${nCps} CP(s) do produtor gerados por esta NF (R$ ${valorCps.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}). Eles serão cancelados e o pagamento passará para a empresa.`
          : "";
        const ok = window.confirm(`Esta NF está destinada à empresa ${movEmp.empresa} (CNPJ ${movEmp.cnpj}). O financeiro vai para o Contas a Pagar da EMPRESA, e não do produtor.${aviso}\n\nAutoriza esta movimentação? A decisão fica registrada no log.`);
        if (!ok) { setSaving(false); return; }
        registrarAutorizacaoMovimentoEmpresa(fazendaId, nfEdit.id, String(nfEdit.numero ?? ""), movEmp.empresa, movEmp.cps_produtor.map(c => c.id));
      }
      if ((cab.forma_pagamento || (nfEdit as Record<string,unknown>).forma_pagamento) === "cartao_credito"
          && !(cab.cartao_id || (nfEdit as Record<string,unknown>).cartao_id)) {
        setErr("Forma de pagamento Cartão de Crédito: escolha o cartão (aba Cabeçalho → Pagamento e Classificação).");
        setSaving(false); return;
      }
      // Remessa de entrega futura: avisa o que não tem saldo nos faturamentos escolhidos (entra no estoque mesmo assim)
      if (tipo === "remessa") {
        const saldos = vefSaldos.flatMap(v => v.itens.map(i => ({ id: i.id, nf_entrada_id: v.nf_id, insumo_id: i.insumo_id, quantidade_saldo: i.saldo, created_at: i.created_at })));
        const { sobras } = alocarRemessa(saldos, itensDB.filter(i => i.insumo_id).map(i => ({ item_id: i.id, insumo_id: i.insumo_id!, quantidade: Number(i.quantidade) })), vefSel);
        // Faturamento (5922/6922) do mesmo fornecedor ainda não processado: é ele que cria o saldo — diz qual processar antes
        let dicaVef = "";
        if (sobras.length) {
          const cnpjEmit = String(nfEdit.emitente_cnpj ?? "").replace(/\D/g, "");
          const { data: pend } = cnpjEmit ? await supabase.from("nf_entradas").select("id, numero, data_emissao, cfop")
            .in("fazenda_id", fazendaIds.length ? fazendaIds : [fazendaId]).eq("emitente_cnpj", cnpjEmit).eq("status", "pendente")
            .or("cfop.like.%5922%,cfop.like.%6922%").order("data_emissao") : { data: [] };
          const insSobra = new Set(sobras.map(x => x.insumo_id));
          const candidatos: { numero: string; data: string; produtos: number }[] = [];
          for (const n of (pend ?? []) as { id: string; numero: string; data_emissao: string }[]) {
            const { data: its } = await supabase.from("nf_entrada_itens").select("insumo_id").eq("nf_entrada_id", n.id);
            const produtos = (its ?? []).filter(x => x.insumo_id && insSobra.has(x.insumo_id as string)).length;
            if (produtos) candidatos.push({ numero: n.numero, data: n.data_emissao, produtos });
          }
          candidatos.sort((x, y) => y.produtos - x.produtos || y.data.localeCompare(x.data));
          if (candidatos.length) dicaVef = `\n\nEste fornecedor tem faturamento (CFOP 5922/6922) ainda NÃO processado com estes produtos: ${candidatos.slice(0, 3).map(c => `NF ${c.numero} de ${String(c.data).slice(0, 10).split("-").reverse().join("/")}`).join(", ")}. Processe o faturamento primeiro (tipo Faturamento para entrega futura) — é ele que cria o saldo — e depois esta remessa. Processando a remessa antes, o faturamento depois fica com saldo que nunca é baixado (como se ainda faltasse receber).`;
        }
        if (sobras.length && !(await confirmarAcao({ titulo: "Remessa sem saldo de entrega futura", perigo: false, textoConfirmar: "Processar mesmo assim",
          mensagem: `${sobras.map(x => { const it = itensDB.find(i => i.id === x.item_id); return `${it?.descricao_produto ?? it?.descricao_nf ?? "item"}: ${x.quantidade.toLocaleString("pt-BR")} sem saldo`; }).join("\n")}\n\n${vefSaldos.length ? "Os faturamentos escolhidos não cobrem toda a quantidade desta remessa." : "Não há faturamento (Entrega Futura/VEF) com saldo deste fornecedor."} O que passar do saldo entra no estoque sem baixar nenhum faturamento.${dicaVef}` }))) { setSaving(false); return; }
      }
      // Pelo CFOP: remessa de entrega futura / comodato / conserto… não geram CP; 5949 genérico: o usuário decide
      const cobranca = cobrancaDaNf(cab.cfop || nfEdit.cfop, itensDB.map(i => (i as { cfop?: string | null }).cfop));
      let gerarCp: boolean | undefined;
      // OG habilitada para Notas Fiscais mas NÃO para Contas a Pagar/Receber: a NF entra (estoque/custo) sem gerar CP
      const ogDaNf = ogDaLista(reclassOps, cab.operacao_gerencial_id || nfEdit.operacao_gerencial_id);
      if (ogDaNf && ogDaNf.permite_cp_cr === false) {
        if (!(await confirmarAcao({ titulo: "Processar sem Contas a Pagar?", perigo: false, textoConfirmar: "Processar sem CP",
          mensagem: `A operação gerencial "${ogDaNf.classificacao} — ${ogDaNf.descricao}" não está habilitada para Contas a Pagar/Receber. A NF ${nfEdit.numero} é processada normalmente (estoque e custos), mas NÃO nasce título no Contas a Pagar.` }))) { setSaving(false); return; }
        gerarCp = false;
      } else if (cobranca === "entrega_futura" || cobranca === "sem_cobranca") {
        if (!(await confirmarAcao({ titulo: "Processar sem Contas a Pagar?", perigo: false, textoConfirmar: "Processar sem CP",
          mensagem: `A NF ${nfEdit.numero} (CFOP ${cab.cfop || nfEdit.cfop}) é ${motivoSemCp(cobranca)}. Os itens são processados normalmente, mas NÃO nasce título no Contas a Pagar.` }))) { setSaving(false); return; }
      } else if ([cab.cfop || nfEdit.cfop, ...itensDB.map(i => (i as { cfop?: string | null }).cfop)].some(c => CFOPS_SIMPLES_FATURAMENTO.has(String(c ?? "").replace(/\D/g, "")))) {
        // Simples faturamento: o CP nasce aqui. Remessa de entrega futura do mesmo fornecedor processada antes da regra
        // nova pode ter gerado CP também — avisa para não pagar em dobro.
        const doc = String(nfEdit.emitente_cnpj ?? "").replace(/\D/g, "");
        const { data: rems } = doc ? await supabase.from("nf_entradas").select("id, numero, cfop").eq("status", "processada")
          .or(`emitente_cnpj.eq.${doc},emitente_cnpj.eq.${nfEdit.emitente_cnpj}`).in("fazenda_id", fazendaIds?.length ? fazendaIds : [fazendaId]) : { data: [] };
        const remFut = (rems ?? []).filter(r => CFOPS_ENTREGA_FUTURA.has(String(r.cfop ?? "").replace(/\D/g, "")));
        const { data: cpsRem } = remFut.length ? await supabase.from("lancamentos").select("nf_entrada_id, valor").in("nf_entrada_id", remFut.map(r => r.id))
          .eq("tipo", "pagar").in("status", ["em_aberto", "vencido", "vencendo"]) : { data: [] };
        if (cpsRem?.length) {
          const nums = [...new Set(cpsRem.map(c => remFut.find(r => r.id === c.nf_entrada_id)?.numero))].join(", ");
          const tot = cpsRem.reduce((t, c) => t + Number(c.valor ?? 0), 0);
          if (!(await confirmarAcao({ titulo: "Atenção: CP em dobro", perigo: true, textoConfirmar: "Processar mesmo assim",
            mensagem: `Este é o simples faturamento (o Contas a Pagar nasce aqui), mas remessas de entrega futura deste fornecedor (NF ${nums}) já têm ${cpsRem.length} título(s) em aberto, R$ ${tot.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}.\n\nSe forem do mesmo pedido, apague esses títulos das remessas para não pagar em dobro.` }))) { setSaving(false); return; }
        }
      } else if (cobranca === "remessa_bem") {
        // Remessa de bem normalmente não tem cobrança; só gera CP se o usuário disser que foi compra
        gerarCp = await confirmarAcao({ titulo: "Esta NF foi uma compra da máquina?", perigo: false, textoConfirmar: "Sim, foi compra: gerar Contas a Pagar",
          mensagem: `A NF ${nfEdit.numero} usa o CFOP ${cab.cfop || nfEdit.cfop}: remessa de bem para uso fora do estabelecimento, que normalmente não tem cobrança (o bem continua sendo do emitente).\n\nSó confirme se foi mesmo uma compra a pagar. Se não foi, clique em Cancelar e processe sem CP.` });
        if (gerarCp && !(cab.operacao_gerencial_id || nfEdit.operacao_gerencial_id)) { setErr("Compra a pagar: selecione a Operação Gerencial na aba Cabeçalho antes de processar."); setSaving(false); return; }
        if (!gerarCp && !(await confirmarAcao({ titulo: "Processar sem Contas a Pagar?", perigo: false, textoConfirmar: "Processar sem CP",
          mensagem: `A NF ${nfEdit.numero} será processada sem título no Contas a Pagar.` }))) { setSaving(false); return; }
      } else if (cobranca === "confirmar") {
        gerarCp = await confirmarAcao({ titulo: "Esta NF é uma compra a pagar?", perigo: false, textoConfirmar: "Sim, gerar Contas a Pagar",
          mensagem: `A NF ${nfEdit.numero} usa o CFOP genérico ${cab.cfop || nfEdit.cfop} ("outras entradas/saídas"), que serve tanto para compra quanto para garantia, bonificação ou remessa.\n\nÉ uma compra que vai ser paga? Se não for (garantia paga pela fábrica, brinde, troca), clique em Cancelar e escolha processar sem CP.` });
        if (!gerarCp && !(await confirmarAcao({ titulo: "Processar sem Contas a Pagar?", perigo: false, textoConfirmar: "Processar sem CP",
          mensagem: `A NF ${nfEdit.numero} será processada sem título no Contas a Pagar.` }))) { setSaving(false); return; }
      }
      const temItemFisico = itensDB.some(i => ["estoque", "remessa"].includes(i.tipo_apropiacao) || !!i.bomba_id);
      await processarNfEntrada(
        nfEdit.id,
        fazendaId,
        itensDB,
        totalLiquidoAgora,
        nfEdit.emitente_nome,
        // Bug real 02/10/2026: a ordem estava invertida (data_emissao primeiro) — como
        // data_emissao é sempre preenchida, a "Data de Entrada" digitada pelo usuário no
        // cabeçalho era sempre descartada e substituída pela emissão ao processar.
        nfEdit.data_entrada ?? nfEdit.data_emissao,
        nfEdit.emitente_cnpj,
        {
          nfeNumero:           nfEdit.numero,
          gerarCp,
          aguardarEntrega:     confirmacaoEntregaAtiva && enviarAprovacao && temItemFisico,
          vefNfIds:            tipo === "remessa" && vefSel.length ? vefSel : undefined,
          dataVencimentoCp:    cab.data_vencimento_cp || nfEdit.data_vencimento_cp,
          formaPagamento:      cab.forma_pagamento || (nfEdit as Record<string,unknown>).forma_pagamento as string | undefined,
          // Cartão de Crédito: os títulos nascem no cartão escolhido (na fatura do mês), não como CP em aberto.
          cartaoId:            (cab.forma_pagamento || (nfEdit as Record<string,unknown>).forma_pagamento) === "cartao_credito"
                                 ? (cab.cartao_id || ((nfEdit as Record<string,unknown>).cartao_id as string | undefined) || undefined) : undefined,
          tipoEntrada:         nfEdit.tipo_entrada,
          anoSafraId:          nfEdit.ano_safra_id,
          cicloId:             nfEdit.ciclo_id,
          operacaoGerencialId: cab.operacao_gerencial_id || nfEdit.operacao_gerencial_id || undefined,
          centroCustoId:       cab.centro_custo_id    || nfEdit.centro_custo_id    || undefined,
          pedidoCompraId:      cab.pedido_compra_id   || nfEdit.pedido_compra_id   || undefined,
          produtorId:          cab.produtor_id        || nfEdit.produtor_id        || undefined,
          maquinaId:           maquinaIdDominante,
          parcelas: (nfCondicao === "prazo" && nfParcelas.length > 1)
            ? nfParcelas.map(p => ({
                data:  p.data,
                valor: parseFloat(p.valorMask.replace(/\./g, "").replace(",", ".")) || 0,
              }))
            : undefined,
        },
      );

      // 2b. Verificação de integridade — confirma que o lançamento financeiro (CP)
      // foi realmente criado antes de marcar a NF como processada. Achado real:
      // uma NF ficou "processada", com estoque e itens ok, mas sem nenhum CP
      // vinculado — silenciosamente. NF só de remessa não gera CP (esperado);
      // qualquer outro caso sem CP/emp_lancamento agora é bloqueado aqui em vez
      // de deixar a NF marcada como concluída de forma enganosa.
      const temApenasRemessa = itensDB.length > 0 && itensDB.every(i => i.tipo_apropiacao === "remessa");
      const semPagamentoBem = CFOPS_BEM_SEM_PAGAMENTO.has(((cab.cfop || nfEdit.cfop) ?? "").trim());
      // NF que por regra não tem cobrança não pode acusar falta de CP
      const semCpEsperado = gerarCp === false || cobranca === "entrega_futura" || cobranca === "sem_cobranca" || (cobranca === "remessa_bem" && gerarCp !== true);
      if (!temApenasRemessa && !semPagamentoBem && !semCpEsperado) {
        const { data: nfPosProc } = await supabase
          .from("nf_entradas")
          .select("lancamento_id, emp_lancamento_id")
          .eq("id", nfEdit.id)
          .single();
        if (!nfPosProc?.lancamento_id && !nfPosProc?.emp_lancamento_id) {
          throw new Error("O estoque foi movimentado, mas o lançamento financeiro (CP) não foi criado. A NF NÃO foi marcada como processada — tente novamente; se o erro persistir, avise o suporte antes de reprocessar.");
        }
      }


      // 3. Marcar como processada
      await atualizarNfEntrada(nfEdit.id, { status: "processada", processado_por: nomeUsuario ?? undefined });

      // 3a. Previsão de Gastos escolhida: o total dos títulos gerados pela NF consome a previsão
      if (prevNfSel) {
        try {
          const r = await apiPrevisoesNf({ operacao: "consumir_nf", previsao_id: prevNfSel, nf_entrada_id: nfEdit.id });
          if (r.status === "pendente_decisao") window.alert("NF processada. A previsão foi consumida com valor diferente do previsto: a diferença foi para a Decisão do Gestor (Financeiro → Previsão de Gastos).");
        } catch (e) {
          window.alert(`NF processada, mas a previsão não foi consumida: ${e instanceof Error ? e.message : String(e)}. Consuma pela tela Previsão de Gastos.`);
        }
      }

      // 3b. Pedido vinculado que ainda não estava marcado "Fiscal" — achado real
      // 01/10/2026: um pedido criado sem marcar essa flag, mas que recebe uma NF
      // de verdade aqui, ficava com a tela de Entregas mostrando o formulário
      // manual errado e a quantidade entregue nunca batia (recalcularEntregaPedidoFiscal
      // já foi corrigido pra não depender só dessa flag, mas a tela de Entregas/
      // NFs Vinculadas ainda escolhe o layout certo por ela). Marca automaticamente
      // pra não precisar o usuário lembrar de ter marcado isso na criação do pedido.
      const pedidoVinculadoId = cab.pedido_compra_id || nfEdit.pedido_compra_id;
      if (pedidoVinculadoId) {
        const { data: pedAtual } = await supabase.from("pedidos_compra").select("fiscal").eq("id", pedidoVinculadoId).maybeSingle();
        if (pedAtual && !pedAtual.fiscal) {
          await supabase.from("pedidos_compra").update({ fiscal: true }).eq("id", pedidoVinculadoId);
        }
      }

      // 3c. "Guardar como regra" marcado: a classificação destes itens vale para as próximas notas do fornecedor
      if (guardarRegra) {
        try { await guardarItensComoRegra(); }
        catch (e) { window.alert(`NF processada, mas as regras não foram guardadas: ${e instanceof Error ? e.message : String(e)}`); }
      }

      onSaved();
      onClose();
    } catch (e: unknown) {
      // Erros do Supabase (PostgrestError) são objetos simples, não `instanceof Error` —
      // sem esse fallback pro .message, a causa real ficava escondida atrás de um
      // "Erro ao processar NF" genérico, impossível de diagnosticar pela tela.
      const msg = e instanceof Error
        ? e.message
        : (e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : null);
      setErr(msg || "Erro ao processar NF (sem detalhe do servidor — veja o console)");
      console.error("[processarNF] erro completo:", e);
    } finally {
      setSaving(false);
    }
  }

  // ── Excluir NF — API route com service_role_key ──────────
  async function chamarApiExcluir(nfId: string): Promise<void> {
    // Sem segunda confirmação: quem chama já confirmou (Excluir NF?/janela de exclusão). Cancelar esta segunda saía
    // em silêncio e a ficha fechava como se a NF tivesse sido excluída.
    const res = await fetch("/api/compras/excluir-nf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nf_id: nfId, fazenda_id: fazendaId }),
    });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      throw new Error((json as { error?: string }).error ?? `Erro HTTP ${res.status}`);
    }
  }

  async function iniciarExclusaoNf(nf: NfEntrada) {
    if (nf.status !== "processada") {
      // NF não processada: sem movimentações a reverter
      if (!confirm(`Excluir NF ${nf.numero}?\n\nEsta NF ainda não foi processada — nenhuma movimentação de estoque será revertida.`)) return;
      try {
        await chamarApiExcluir(nf.id);
        onSaved();
        onClose();
      } catch (e: unknown) { alert(e instanceof Error ? e.message : "Erro ao excluir"); }
      return;
    }
    // NF processada: verificar lancamento (lote = bloqueado)
    setModalExcluir({ nf, lancamento: null, verificando: true, excluindo: false, bloqueado: false });
    try {
      const { lancamento } = await verificarExclusaoNf(nf.id);
      const bloqueado = !!(lancamento?.lote_id);
      setModalExcluir({ nf, lancamento, verificando: false, excluindo: false, bloqueado });
    } catch {
      setModalExcluir(null);
    }
  }

  async function confirmarExclusao() {
    if (!modalExcluir || !fazendaId) return;
    setModalExcluir(p => p ? { ...p, excluindo: true } : null);
    try {
      await chamarApiExcluir(modalExcluir.nf.id);
      setModalExcluir(null);
      onSaved();
      onClose();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "Erro ao excluir NF");
      setModalExcluir(p => p ? { ...p, excluindo: false } : null);
    }
  }

  // ── Estornar processamento de NF ─────────────────────────
  async function estornarNFClick(nf: NfEntrada) {
    const ok = confirm(
      `Estornar NF ${nf.numero}?\n\n` +
      `Isso irá:\n• Reverter todo o estoque creditado por esta NF\n• Cancelar o lançamento financeiro (CP) associado\n• Retornar a NF para "Rascunho" para reprocessamento\n\n` +
      `Use isto se o estoque ficou duplicado ou incorreto.`
    );
    if (!ok) return;
    try {
      // Rota com service_role; NF paga no cartão pede a confirmação do estorno no cartão antes
      const r = await estornarNfComConfirmacao(nf.id);
      if (r.cancelado) return;
      if (!r.ok) throw new Error(r.error ?? "Erro ao estornar NF");
      alert(`NF ${nf.numero} estornada. O estoque foi revertido. Reabra a NF para corrigir os itens e reprocessar.`);
      onSaved();
      onClose();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "Erro ao estornar NF");
    }
  }

  const { inscricoes: inscricoesEmissao } = useDadosEmissao(fazendaIds?.length ? fazendaIds : fazendaId ? [fazendaId] : [], contaId);
  const iesDaDevolucao = inscricoesEmissao.filter(i => i.cpf === (devCpfHint ?? "").replace(/\D/g, ""));
  useEffect(() => {
    if (!devModal || devIeId) return;
    const ie = ieDaDevolucao(iesDaDevolucao, devIeOrigem, devMunicipioOrigem);
    if (ie) setDevIeId(ie.id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [devModal, devIeOrigem, devMunicipioOrigem, devCpfHint, inscricoesEmissao.length]);

  // ── Abrir modal de devolução ──────────────────────────────
  async function abrirDevolucao(nf: NfEntrada) {
    if (nf.entrega_status === "pendente") { alert(`A NF ${nf.numero} ainda aguarda a confirmação de entrega: não há estoque para devolver. Confirme a entrega em Notas Pendentes de Confirmação, ou estorne a NF.`); return; }
    setDevNfOrig(nf);
    setDevIeOrigem(nf.ie_produtor ?? null);
    setDevMunicipioOrigem(null);
    setDevIeId("");
    // XML da NF de origem: IE de quem comprou e o desconto de cada produto
    const xmlOrigem: Promise<string | null> = nf.xml_content
      ? Promise.resolve(nf.xml_content)
      : nf.xml_storage_path
        ? supabase.storage.from("arquivos").download(nf.xml_storage_path).then(({ data }) => data?.text() ?? null).catch(() => null)
        : Promise.resolve(null);
    if (!nf.ie_produtor) {
      xmlOrigem.then(xml => {
        if (!xml) return;
        setDevIeOrigem(ieDoDestinatarioNoXml(xml));
        setDevMunicipioOrigem(municipioDoDestinatarioNoXml(xml));
      });
    }
    setDevErr("");
    setDevObs("");
    setDevData(hojeLocal());
    setDevVenc("");
    // CFOP padrão sugerido pelo CFOP da compra (1xxx = dentro do estado, 2xxx = interestadual); sem correspondência,
    // 5201 — sempre ajustável pelo usuário
    const CFOP_DEV: Record<string, string> = {
      "1102": "5202", "2102": "6202", "1101": "5201", "2101": "6201", "1201": "5201", "2201": "6201",
      "1556": "5556", "2556": "6556", "1407": "5413", "2407": "6413", "1403": "5202", "2403": "6202",
      // CFOP de SAÍDA do fornecedor (como vem no XML recebido): 5xxx/6xxx → devolução de compra correspondente
      "5101": "5201", "5102": "5202", "5103": "5201", "5105": "5201", "5401": "5410", "5403": "5411", "5405": "5411",
      "6101": "6201", "6102": "6202", "6103": "6201", "6105": "6201", "6401": "6410", "6403": "6411", "6405": "6411",
      // Entrega de compra para entrega futura
      "5116": "5201", "5117": "5202", "6116": "6201", "6117": "6202", "1116": "5201", "1117": "5202", "2116": "6201", "2117": "6202",
      // Remessa de bem de terceiro recebida (comodato, uso, demonstração, conserto) → retorno correspondente
      ...RETORNO_DE_REMESSA,
    };
    const cfopPadrao = CFOP_DEV[(nf.cfop ?? "").replace(/\D/g, "").slice(0, 4)] ?? "5201";
    setDevCfop(cfopPadrao);
    // Configuração fiscal da fazenda de origem — a devolução emite uma NF-e de verdade (saída, de
    // volta ao fornecedor), não só um registro interno. Sem ela, a devolução fica bloqueada.
    supabase.from("configuracoes_modulo").select("modulo, config")
      .eq("fazenda_id", nf.fazenda_id).or("modulo.like.fiscal_pf_%,modulo.like.fiscal_emp_%")
      .then(r => setFiscalModulos((r.data ?? []) as Array<{ modulo: string; config: Record<string, string> }>));
    // CPF/CNPJ do produtor dono da NF de origem — quem responde fiscalmente pela devolução;
    // uma fazenda pode ter vários emitentes configurados, não vale pegar "o primeiro" ao acaso.
    setDevCpfHint(undefined);
    if (nf.produtor_id) {
      supabase.from("produtores").select("cpf_cnpj").eq("id", nf.produtor_id).maybeSingle()
        .then(r => setDevCpfHint(r.data?.cpf_cnpj ?? undefined));
    }
    setDevAnteriores([]);
    supabase.from("nf_entradas").select("numero, data_emissao, valor_total").eq("nf_origem_id", nf.id).eq("tipo_entrada", "devolucao_compra").neq("status", "cancelada")
      .order("data_emissao").then(({ data }) => setDevAnteriores((data ?? []) as { numero: string; data_emissao: string | null; valor_total: number }[]));
    // Carrega os itens da NF original
    try {
      const itensDB = await listarNfEntradaItens(nf.id);
      // O valor de cada item na NF é o BRUTO; o que volta ao produtor é o LÍQUIDO. A NF-e de devolução repete a de
      // origem: valor cheio do produto, desconto destacado e líquido (desconto do XML por item; sem ele, o do cabeçalho
      // rateado; sem nenhum, a diferença entre a soma dos itens e o total da NF). Ver lib/fiscal/devolucao-compra.ts.
      const valores = valoresDaDevolucao(itensDB, nf, itensDoXmlNfe(await xmlOrigem));
      setDevValores({ fonte: valores.fonte, descontoNf: valores.descontoNf, fatorAcrescimo: valores.fatorAcrescimo });
      // Estoque (com insumo) e Apropriação Direta entram; o que já foi devolvido antes sai do disponível
      const elegiveis = itensDB.filter(itemDevolvivel);
      const jaDevolvido = await devolvidoPorItem(elegiveis.map(i => i.id));
      const devs: DevItem[] = elegiveis
        .filter(i => i.quantidade - (jaDevolvido[i.id] ?? 0) > 0.0005)
        .map(i => ({
          key:                 i.id,
          insumo_id:           i.tipo_apropiacao === "direto" ? undefined : i.insumo_id!,
          // CFOP de cada produto: sugerido pelo CFOP que o PRÓPRIO item tinha na NF de compra; sem ele, o do cabeçalho
          cfop:                CFOP_DEV[(i.cfop ?? "").replace(/\D/g, "").slice(0, 4)] ?? cfopPadrao,
          pRedBC:              "",
          cstIcms:             "",
          pICMS:               "",
          origem_item_id:      i.id,
          tipo_apropiacao:     (i.tipo_apropiacao === "direto" ? "direto" : "estoque") as "estoque" | "direto",
          descricao_produto:   i.descricao_produto,
          unidade:             i.unidade,
          deposito_id:         i.deposito_id,
          qtdOriginal:         i.quantidade - (jaDevolvido[i.id] ?? 0),
          qtdOriginalNF:       i.qtd_nf ?? undefined,
          unidadeOriginalNF:   i.unidade_nf ?? undefined,
          ncm:                 i.ncm ?? undefined,
          quantidade_devolver: 0,
          valor_unitario:      valores.porItem[i.id]?.unitLiquido ?? 0,
          valor_unitario_bruto: valores.porItem[i.id]?.unitBruto ?? 0,
          valor_total:         0,
        }));
      setDevItens(devs);
    } catch {
      setDevItens([]);
    }
    setDevExterna(false); setDevExt({ numero: "", serie: "", chave: "" });
    setDevModal(true);
  }

  // ── Confirmar devolução ───────────────────────────────────
  // Emite a NF-e de devolução DE VERDADE na SEFAZ (saída, de volta ao fornecedor — CFOP 5201/6201)
  // antes de gravar qualquer coisa no sistema: sem NF-e autorizada não há como o caminhão sair com a
  // mercadoria de forma regular, então nada é escriturado se a SEFAZ rejeitar.
  // espelho: mesma NF-e de devolução, sem transmitir nem processar; abre o DANFE de conferência
  async function confirmarDevolucao(espelho?: JanelaEspelho) {
    if (!fazendaId || !devNfOrig) return;
    if (espelho && devExterna) return;
    const itensParaDevolver = devItens.filter(i => i.quantidade_devolver > 0);
    if (itensParaDevolver.length === 0) {
      setDevErr("Informe a quantidade a devolver em ao menos um item.");
      return;
    }
    for (const i of itensParaDevolver) {
      if (i.quantidade_devolver > i.qtdOriginal) {
        setDevErr(`Quantidade de "${i.descricao_produto}" excede o original (${i.qtdOriginal} ${i.unidade}).`);
        return;
      }
      if (!i.ncm && !devExterna) {
        setDevErr(`"${i.descricao_produto}" está sem NCM na NF original — corrija o cadastro do insumo (ou o item da NF) antes de devolver.`);
        return;
      }
    }
    // CFOP 5556/6556 usa CST 20 (base reduzida): a redução é obrigatória em cada item desse CFOP quando o Arato
    // emite a NF-e. Já emitida em outro sistema, só registra: o ICMS já foi calculado lá.
    for (const i of devExterna ? [] : itensParaDevolver) {
      if (["5556", "6556"].includes(i.cfop) && !(parseFloat(i.pRedBC.replace(",", ".")) > 0)) {
        setDevErr(`"${i.descricao_produto}": o CFOP ${i.cfop} usa CST 20 — informe o percentual de redução da base de cálculo.`);
        return;
      }
    }
    // Uma NF tem um só destino: todos os CFOPs dela precisam ser do mesmo grupo (5xxx dentro do estado ou 6xxx fora)
    if (new Set(itensParaDevolver.map(i => i.cfop.charAt(0))).size > 1) {
      setDevErr("Os itens misturam CFOP 5xxx (dentro do estado) e 6xxx (interestadual). Uma NF de devolução tem um só destino: use o mesmo grupo em todos.");
      return;
    }
    // Já emitida em outro sistema: registra no Arato com o número/série/chave informados, sem SEFAZ
    if (devExterna) {
      const chave = devExt.chave.replace(/\D/g, "");
      if (!devExt.numero.trim()) { setDevErr("Informe o número da NF de devolução emitida no outro sistema."); return; }
      if (chave && chave.length !== 44) { setDevErr("A chave de acesso tem 44 dígitos (ou deixe em branco)."); return; }
      const serie = devExt.serie.trim() || (chave ? (chave.substring(22, 25).replace(/^0+(?=\d)/, "") || "0") : "1");
      const cfopCab = [...itensParaDevolver].sort((a, b) => b.valor_total - a.valor_total)[0].cfop;
      setDevSaving(true); setDevErr("");
      try {
        const nfDevolucao = await processarDevolucaoCompra(
          devNfOrig.fazenda_id, devNfOrig.id, devExt.numero.trim(), serie, cfopCab,
          devNfOrig.emitente_nome, devNfOrig.emitente_cnpj, devNfOrig.pessoa_id, devData, devVenc || undefined,
          itensParaDevolver, chave ? { chave_acesso: chave } : undefined,
        );
        try {
          await criarNotaFiscal({
            fazenda_id: devNfOrig.fazenda_id, numero: devExt.numero.trim(), serie, tipo: "saida",
            cfop: cfopCab.length === 4 ? `${cfopCab.slice(0, 1)}.${cfopCab.slice(1)}` : cfopCab,
            natureza: naturezaDoRetorno(itensParaDevolver.map(i => i.cfop)) ?? "Devolução de Compra", destinatario: devNfOrig.emitente_nome,
            cnpj_destinatario: (devNfOrig.emitente_cnpj ?? "").replace(/\D/g, "") || undefined,
            valor_total: itensParaDevolver.reduce((t, i) => t + i.valor_total, 0), data_emissao: devData,
            status: "autorizada", chave_acesso: chave || undefined, auto: false, tipo_emissao: 1,
            observacao: `Devolução da NF ${devNfOrig.numero}/${devNfOrig.serie} — emitida em outro sistema${devObs ? ` — ${devObs}` : ""}`,
            itens_json: itensParaDevolver.map(i => ({ item: i.descricao_produto, ncm: i.ncm ?? "", cfop: i.cfop, unidade: i.unidade, quantidade: i.quantidade_devolver, ...precoEDescontoDoItem(i.quantidade_devolver, i.valor_unitario_bruto, i.valor_total) })),
            dados_nf_json: { origem_externa: true, devolucao_nf_entrada_id: nfDevolucao.id, nf_origem_id: devNfOrig.id },
          } as never);
        } catch (e) { console.error("[devolucao externa] não registrou no Monitor de NF-e:", e); }
        onSaved();
        setDevModal(false);
      } catch (e: unknown) {
        setDevErr(e instanceof Error ? e.message : "Erro ao registrar devolução");
      } finally { setDevSaving(false); }
      return;
    }
    if (!fiscalModulos[0]) {
      setDevErr("Nenhuma configuração fiscal encontrada para esta fazenda em Parâmetros → Fiscal. Configure o emitente antes de devolver.");
      return;
    }
    setDevSaving(true);
    setDevErr("");
    try {
      const ieDevolucao = inscricoesEmissao.find(i => i.id === devIeId);
      if (!ieDevolucao && iesDaDevolucao.length > 1) { setDevErr("Escolha a IE emitente da devolução."); return; }
      const itensNfe = itensParaDevolver.map(i => ({
        descricao:      i.descricao_produto,
        ncm:             i.ncm!,
        cfop:            i.cfop,
        ...((["5556", "6556"].includes(i.cfop)) ? { pRedBC: parseFloat(i.pRedBC.replace(",", ".")), ...(parseFloat(i.pICMS.replace(",", ".")) > 0 ? { pICMS: parseFloat(i.pICMS.replace(",", ".")) } : {}) } : {}),
        ...(i.cstIcms && !["5556", "6556"].includes(i.cfop) ? { cst_icms: i.cstIcms.slice(-2) } : {}),
        unidade:         i.unidade.toUpperCase(),
        quantidade:      i.quantidade_devolver,
        // valor cheio + desconto destacado, como na NF de origem (vProd − vDesc = líquido devolvido)
        ...precoEDescontoDoItem(i.quantidade_devolver, i.valor_unitario_bruto, i.valor_total),
      }));
      // A devolução enviava só nome+CPF/CNPJ do destinatário (o fornecedor da NF
      // original) — sem endereço/IBGE nenhum, sempre, pra toda devolução, não só
      // quando faltava no cadastro. A SEFAZ rejeita (505) sem o IBGE. Resolve o
      // cadastro completo da Pessoa aqui, e — mesmo padrão já usado na NF de
      // Remessa — completa pelo CEP via ViaCEP se faltar endereço/IBGE no cadastro.
      // Cadastro lido na hora (a lista da tela pode estar em cache, de antes do cadastro ser corrigido)
      const fornecedorPessoa = (devNfOrig.pessoa_id
        ? (await supabase.from("pessoas").select("*").eq("id", devNfOrig.pessoa_id).maybeSingle()).data as Pessoa | null
        : null) ?? pessoas.find(p => p.id === devNfOrig.pessoa_id);
      let destLogradouro     = fornecedorPessoa?.logradouro ?? "";
      let destBairro         = fornecedorPessoa?.bairro ?? "";
      let destMunicipioNome  = fornecedorPessoa?.municipio ?? "";
      let destUf             = fornecedorPessoa?.estado ?? "";
      let destMunicipioIbge  = fornecedorPessoa?.municipio_ibge ?? "";
      const destCep          = (fornecedorPessoa?.cep ?? "").replace(/\D/g, "");
      if (destCep.length === 8 && (!destMunicipioIbge || !destLogradouro)) {
        try {
          const r = await fetch(`https://viacep.com.br/ws/${destCep}/json/`);
          const d = await r.json();
          if (!d.erro) {
            destLogradouro    = destLogradouro    || d.logradouro || "";
            destBairro        = destBairro        || d.bairro     || "";
            destMunicipioNome = destMunicipioNome  || d.localidade || "";
            destUf            = destUf            || d.uf         || "";
            destMunicipioIbge = destMunicipioIbge  || d.ibge       || "";
          }
        } catch { /* segue sem — o erro da SEFAZ embaixo já orienta a corrigir o cadastro */ }
      }
      const corpo = {
          // A NF de origem pode ser de qualquer fazenda do cliente — nunca a "fazendaId" ativa da
          // sessão, senão o emissor busca config e cadastro de Pessoas na fazenda errada e falha.
          fazenda_id:   devNfOrig.fazenda_id,
          modulo_key:      fiscalModulos[0].modulo.split("__ie_")[0],
          produtor_id_hint: devNfOrig.produtor_id,
          cpf_cnpj_hint:   devCpfHint,
          emit_ie_override: ieDevolucao?.ie || undefined,
          destinatario: {
            nome:           devNfOrig.emitente_nome,
            cpf_cnpj:       (devNfOrig.emitente_cnpj ?? "").replace(/\D/g, "") || undefined,
            ie:             fornecedorPessoa?.inscricao_est || undefined,
            logradouro:     destLogradouro || undefined,
            numero:         fornecedorPessoa?.numero || undefined,
            bairro:         destBairro || undefined,
            municipio_ibge: destMunicipioIbge || undefined,
            municipio_nome: destMunicipioNome || undefined,
            uf:             destUf || undefined,
            cep:            destCep || undefined,
          },
          itens:    itensNfe,
          natureza: naturezaDoRetorno(itensParaDevolver.map(i => i.cfop)) ?? "Devolução de Compra",
          inf_cpl:  `Devolução referente à NF ${devNfOrig.numero}/${devNfOrig.serie}${devNfOrig.chave_acesso ? ` — chave ${devNfOrig.chave_acesso}` : ""}.${devObs ? ` ${devObs}` : ""}`,
          frete:    "9",
          nfe_ref:  devNfOrig.chave_acesso || undefined,
          tipo:     "1",
          // devolução: SEFAZ rejeita (328) CFOP de devolução sem finNFe 4; retorno de comodato/demonstração/conserto é NF normal
          fin_nfe:  finalidadeDoRetorno(itensParaDevolver.map(i => i.cfop)),
      };
      if (espelho) { await mostrarEspelhoNfe(corpo, espelho); return; }
      const resp = await fetch("/api/fiscal/emitir-nfe", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corpo),
      });
      const res = await resp.json() as { sucesso: boolean; chave?: string; numero?: string; protocolo?: string; cStat?: string; xMotivo?: string; xmlUrl?: string; emit_razao?: string; emit_cnpj?: string; emit_ie?: string; emit_endereco?: string; emit_numero?: string; emit_bairro?: string; emit_municipio?: string; emit_uf?: string; emit_cep?: string; emit_fone?: string };
      if (!res.sucesso || !res.chave) {
        setDevErr(`SEFAZ ${res.cStat}: ${res.xMotivo}`);
        return;
      }
      const serieReal = res.chave.substring(22, 25).replace(/^0+(?=\d)/, "") || "0";
      const nfDevolucao = await processarDevolucaoCompra(
        devNfOrig.fazenda_id,
        devNfOrig.id,
        res.numero ?? "",
        serieReal,
        // cabeçalho da NF no sistema: CFOP do item de maior valor (cada item da NF-e leva o seu)
        [...itensParaDevolver].sort((a, b) => b.valor_total - a.valor_total)[0].cfop,
        devNfOrig.emitente_nome,
        devNfOrig.emitente_cnpj,
        devNfOrig.pessoa_id,
        devData,
        devVenc || undefined,
        itensParaDevolver,
        { chave_acesso: res.chave, protocolo: res.protocolo },
      );
      // Registra a NF-e de devolução no Monitor de NF-e Emitidas (tabela notas_fiscais) — sem isso ela só existia como
      // lançamento de entrada e não dava para consultar o DANFE nem CANCELAR no Monitor.
      try {
        const cfopCab = [...itensParaDevolver].sort((a, b) => b.valor_total - a.valor_total)[0].cfop;
        await criarNotaFiscal({
          fazenda_id: devNfOrig.fazenda_id, numero: res.numero ?? "", serie: serieReal, tipo: "saida",
          cfop: cfopCab.length === 4 ? `${cfopCab.slice(0, 1)}.${cfopCab.slice(1)}` : cfopCab,
          natureza: naturezaDoRetorno(itensParaDevolver.map(i => i.cfop)) ?? "Devolução de Compra", destinatario: devNfOrig.emitente_nome,
          cnpj_destinatario: (devNfOrig.emitente_cnpj ?? "").replace(/\D/g, "") || undefined,
          valor_total: itensParaDevolver.reduce((s, i) => s + i.valor_total, 0), data_emissao: devData,
          status: "autorizada", chave_acesso: res.chave, xml_url: res.xmlUrl, auto: false, tipo_emissao: 1,
          observacao: `Devolução da NF ${devNfOrig.numero}/${devNfOrig.serie}${devObs ? ` — ${devObs}` : ""}`,
          itens_json: itensNfe.map(i => ({ item: i.descricao, ncm: i.ncm, cfop: i.cfop, unidade: i.unidade, quantidade: i.quantidade, valor_unitario: i.valor_unitario, valor_desconto: i.valor_desconto })),
          dados_nf_json: {
            modulo_key: fiscalModulos[0].modulo, protocolo_autorizacao: res.protocolo || undefined,
            emit_razao: res.emit_razao, emit_cnpj: res.emit_cnpj, emit_ie: res.emit_ie, emit_endereco: res.emit_endereco,
            emit_numero: res.emit_numero, emit_bairro: res.emit_bairro, emit_municipio: res.emit_municipio, emit_uf: res.emit_uf,
            emit_cep: res.emit_cep, emit_fone: res.emit_fone,
            devolucao_nf_entrada_id: nfDevolucao.id, nf_origem_id: devNfOrig.id,
          },
        } as never);
      } catch (e) {
        console.error("[devolucao] não registrou no Monitor de NF-e:", e);
      }
      onSaved();
      setDevModal(false);
    } catch (e: unknown) {
      setDevErr(e instanceof Error ? e.message : "Erro ao processar devolução");
    } finally {
      setDevSaving(false);
    }
  }

  // ── Reclassificação pós-processamento ───────────────────────────────────
  function abrirReclassificar(nf: NfEntrada) {
    setModalReclass(nf);
    setReclassOpId(nf.operacao_gerencial_id ?? "");
    setReclassCC(nf.centro_custo_id ?? "");
    setReclassErr("");
  }

  async function salvarReclassificacao() {
    if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Salvar reclassificacao)", perigo: false }))) return;
    if (!modalReclass) return;
    setReclassSaving(true);
    setReclassErr("");
    try {
      await atualizarNfEntrada(modalReclass.id, {
        operacao_gerencial_id: reclassOpId || undefined,
        centro_custo_id:       reclassCC   || undefined,
      });
      onSaved();
      setModalReclass(null);
    } catch (e: unknown) {
      setReclassErr(e instanceof Error ? e.message : "Erro ao salvar.");
    } finally {
      setReclassSaving(false);
    }
  }

  // ── Reparar NF: repopula destinatário + itens via XML da SEFAZ ─────────
  function abrirNovoInsumo(itemKey: string, descricaoNf: string) {
    setFormNovoInsumo({ nome: descricaoNf, categoria: "outros", unidade: "un" });
    setNovoInsumoErr("");
    setModalNovoInsumo({ itemKey, nome: descricaoNf });
  }

  async function salvarNovoInsumo() {
    if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Salvar novo insumo)", perigo: false }))) return;
    if (!fazendaId || !formNovoInsumo.nome.trim()) return;
    setNovoInsumoSaving(true);
    setNovoInsumoErr("");
    try {
      const criado = await criarInsumo({
        fazenda_id:      fazendaId,
        tipo:            tipoPorCategoria(formNovoInsumo.categoria),
        nome:            formNovoInsumo.nome.trim(),
        categoria:       formNovoInsumo.categoria,
        unidade:         formNovoInsumo.unidade,
        estoque:         0,
        estoque_minimo:  0,
        valor_unitario:  0,
      });
      setInsumos(prev => [...prev, criado]);
      if (modalNovoInsumo) {
        setItem(modalNovoInsumo.itemKey, { insumo_id: criado.id });
      }
      setModalNovoInsumo(null);
    } catch (e: unknown) {
      setNovoInsumoErr(e instanceof Error ? e.message : "Erro ao cadastrar");
    } finally {
      setNovoInsumoSaving(false);
    }
  }
  async function carregarProdutoresFiltro(fId: string) {
    const allFazIds = fazendaIds.length > 1 ? fazendaIds : (fId ? [fId] : []);
    try {
      const params = new URLSearchParams();
      if (contaId) params.set("conta_id", contaId);
      if (allFazIds.length > 0) params.set("fazenda_ids", allFazIds.join(","));
      if (contaId || allFazIds.length > 0) {
        const res = await fetch(`/api/produtores/listar?${params}`);
        const json = await res.json();
        setWProdutores((json.produtores ?? []) as Array<{id:string;nome:string;cpf_cnpj?:string}>);
      } else {
        setWProdutores([]);
      }
    } catch { setWProdutores([]); }
  }

  useEffect(() => {
    if (fazendaId) carregarProdutoresFiltro(fazendaId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fazendaId, fazendaIds, contaId]);

  // ── Helper: carrega dados do wizard para uma fazenda específica ──
  async function carregarWizardData(fId: string) {
    const allFazIds = fazendaIds.length > 1 ? fazendaIds : (fId ? [fId] : []);
    const [ccData, depData, bombaData] = await Promise.all([
      listarCentrosCustoGeralDaConta(fId).catch(() => [] as CentroCusto[]),
      listarDepositosMulti(allFazIds).catch(() => [] as Deposito[]),
      // Bombas de todas as fazendas do cliente (pela conta, sem depender da lista de fazendas já carregada): a lista na
      // tela é filtrada pela fazenda que recebe o combustível, que nem sempre é a fazenda onde a NF caiu na importação.
      listarBombasDoCliente(contaId, allFazIds).catch(() => [] as BombaCombustivel[]),
    ]);
    setWCentros(ccData);
    setWDepositos(depData);
    setWBombas(bombaData);
    await carregarProdutoresFiltro(fId);
    try {
      const allIds = fazendaIds.length > 0 ? fazendaIds : (fId ? [fId] : []);
      if (!allIds.length) { setWPedidos([]); return; }
      const { data } = await supabase
        .from("pedidos_compra")
        .select("id, numero, nr_pedido, nr_pedido_fornecedor, fornecedor_id, contato_fornecedor, status, ano_safra_id, ciclo_id, data_vencimento")
        .in("fazenda_id", allIds)
        .in("status", ["rascunho", "aprovado", "parcialmente_entregue", "entregue"])
        .order("created_at", { ascending: false });
      setWPedidos((data ?? []) as PedidoMin[]);
    } catch { setWPedidos([]); }
  }
  // Carrega os ciclos do cliente inteiro, com a fazenda no nome: filtrar pela fazenda da NF deixava
  // sem opção a NF do Armazém, que não planta mas compra insumo para a lavoura das outras fazendas.
  useEffect(() => {
    if (!cab.ano_safra_id) { setCiclosNF([]); return; }
    const fazCiclo = nfEdit?.fazenda_id ?? fazendaId;
    listarCiclosDoCliente(fazendaIds, fazCiclo, cab.ano_safra_id).then(setCiclosNF).catch(() => setCiclosNF([]));
  }, [cab.ano_safra_id, fazendaId, fazendaIds, nfEdit?.fazenda_id]);

  // Reforço do auto-preenchimento de Produtor: se wProdutores só termina de carregar
  // DEPOIS que a NF já foi aberta (abrirEditar roda antes do re-render refletir o
  // fetch), o cálculo original ficou com array vazio. Assim que wProdutores chega,
  // tenta de novo — só se o campo ainda estiver vazio, para não sobrescrever escolha manual.
  useEffect(() => {
    if (!nfEdit || cab.produtor_id || !cab.cnpj_destino || wProdutores.length === 0) return;
    const encontrado = produtorPorCnpj(cab.cnpj_destino, cab.nome_destinatario);
    if (encontrado) setCab(p => ({ ...p, produtor_id: encontrado }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wProdutores, nfEdit, cab.cnpj_destino]);

  // Carrega IEs do produtor selecionado
  useEffect(() => {
    if (!cab.produtor_id) { setIesProdutor([]); setCab(p => ({ ...p, ie_produtor: "" })); return; }
    listarIEsDoProdutor(cab.produtor_id)
      .then(list => {
        setIesProdutor(list.filter(ie => ie.ativa));
        // Auto-preenche se só houver 1 IE
        if (list.length === 1) setCab(p => ({ ...p, ie_produtor: list[0].inscricao_estadual }));
      })
      .catch(() => setIesProdutor([]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cab.produtor_id]);

  // IE da nota: a do destinatário no XML, quando está entre as IEs ativas do produtor. Achado real 23/10/2026
  // (NF 96.440 KIRST → DENIS OGLIARI, IE 13.772.197-8): o XML trazia a IE, mas o campo abria em "— selecionar IE —".
  // Escolha manual nunca é trocada.
  useEffect(() => {
    if (!ieDestXml || cab.ie_produtor || nfEdit?.status === "processada") return;
    const ie = iesProdutor.find(i => i.inscricao_estadual.replace(/\D/g, "") === ieDestXml);
    if (ie) setCab(p => (p.ie_produtor ? p : { ...p, ie_produtor: ie.inscricao_estadual }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ieDestXml, iesProdutor, cab.ie_produtor]);

  // Carrega os itens do pedido vinculado — usado pra detectar produto
  // duplicado (mais de uma linha do mesmo produto) e pedir pra escolher a
  // linha certa na associação de produtos.
  useEffect(() => {
    if (!cab.pedido_compra_id) { setPedidoItensVinculado([]); return; }
    listarPedidoCompraItens(cab.pedido_compra_id).then(setPedidoItensVinculado).catch(() => setPedidoItensVinculado([]));
  }, [cab.pedido_compra_id]);
  // Fornecedor já cadastrado: a NF abre antes de a lista de pessoas terminar de carregar, então o vínculo pelo CNPJ feito
  // na abertura falhava e o seletor ficava em "Selecionar do cadastro…" (com o botão Cadastro Fornecedor aparecendo para quem
  // já existe). Quando a lista chega, vincula pelo CNPJ da NF.
  useEffect(() => {
    if (cab.pessoa_id || !cab.emitente_cnpj || pessoas.length === 0) return;
    const id = pessoaPorCnpj(cab.emitente_cnpj);
    if (id) { setCab(p => (p.pessoa_id ? p : { ...p, pessoa_id: id })); return; }
    // Fornecedor cadastrado à mão SEM CNPJ e com o mesmo nome da NF: liga a ele e completa o CNPJ no cadastro.
    // Antes o vínculo era só pelo CNPJ e o "Cadastro Fornecedor" criava um segundo fornecedor igual (Aula 24, 11/12/2026).
    const porNome = pessoaSemDocPorNome(cab.emitente_nome);
    if (!porNome) return;
    const doc = cab.emitente_cnpj.replace(/\D/g, "");
    queueMicrotask(() => {
      setCab(p => (p.pessoa_id ? p : { ...p, pessoa_id: porNome }));
      if (doc.length === 11 || doc.length === 14) {
        setPessoas(prev => prev.map(x => x.id === porNome ? { ...x, cpf_cnpj: doc } : x));
        void supabase.from("pessoas").update({ cpf_cnpj: doc }).eq("id", porNome).then(() => undefined, () => undefined);
      }
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pessoas, cab.emitente_cnpj, cab.pessoa_id]);

  /** Único cadastro sem CPF/CNPJ com exatamente o mesmo nome (ignora caixa, acento e pontuação). */
  function pessoaSemDocPorNome(nome?: string | null): string {
    const norm = (t?: string | null) => (t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
    const alvo = norm(nome);
    if (!alvo) return "";
    const cand = pessoas.filter(p => !(p.cpf_cnpj ?? "").replace(/\D/g, "") && norm(p.nome) === alvo);
    return cand.length === 1 ? cand[0].id : "";
  }

  function pessoaPorCnpj(cnpj: string): string {
    if (!cnpj) return "";
    const norm = cnpj.replace(/\D/g, "");
    return pessoas.find(p => (p.cpf_cnpj ?? "").replace(/\D/g, "") === norm)?.id ?? "";
  }

  // Um mesmo CPF pode ter mais de um cadastro de Produtor (ex: "FULANO" solo e
  // "FULANO E OUTRO" numa exploração conjunta) — cada um com sua própria I.E. e
  // endereço. Achado real: o match só por CPF pegava o registro errado, o que
  // numa remessa emitiria com o endereço vinculado à I.E. errada. Quando há mais
  // de 1 candidato com o mesmo CPF, desempata pelo nome do destinatário da NF
  // (vem exatamente como está no cadastro certo, ex: "...E OUTRO"). Se mesmo
  // assim ficar ambíguo, não arrisca — deixa em branco para seleção manual.
  function produtorPorCnpj(cnpj: string, nomeDestino?: string): string {
    if (!cnpj) return "";
    const norm = cnpj.replace(/\D/g, "");
    const candidatos = wProdutores.filter(p => (p.cpf_cnpj ?? "").replace(/\D/g, "") === norm);
    if (candidatos.length <= 1) return candidatos[0]?.id ?? "";
    if (nomeDestino) {
      const normNome = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
      const alvo = normNome(nomeDestino);
      const porNome = candidatos.find(p => normNome(p.nome) === alvo);
      if (porNome) return porNome.id;
    }
    return ""; // ambíguo — melhor pedir seleção manual do que arriscar o produtor errado
  }

  // ── Auto-fill emitente quando pessoa selecionada ─────────
  // Alerta se a pessoa escolhida tiver CPF/CNPJ diferente do emitente já
  // capturado do XML — evita vincular a NF ao fornecedor errado (achado real:
  // NF de Luiz Fiorese ficou classificada como "Quati S.A." por seleção equivocada).
  function onPessoaChange(id: string) {
    const p = pessoas.find(x => x.id === id);
    if (p) {
      const cnpjXml = (cab.emitente_cnpj ?? "").replace(/\D/g, "");
      const cnpjPessoa = (p.cpf_cnpj ?? "").replace(/\D/g, "");
      if (cnpjXml && cnpjPessoa && cnpjXml !== cnpjPessoa) {
        const confirmado = confirm(
          `Atenção: o CPF/CNPJ do emitente capturado nesta NF (${cab.emitente_cnpj}) é diferente do CPF/CNPJ de "${p.nome}" (${p.cpf_cnpj}).\n\n` +
          `Selecionar esta pessoa vai vincular a NF a um fornecedor diferente do que realmente emitiu o documento.\n\n` +
          `Confirma mesmo assim?`
        );
        if (!confirmado) return;
      }
      setCab(prev => ({
        ...prev,
        pessoa_id:     id,
        emitente_nome: p.nome ?? prev.emitente_nome,
        emitente_cnpj: p.cpf_cnpj     ?? prev.emitente_cnpj,
      }));
    } else {
      setCab(prev => ({ ...prev, pessoa_id: id }));
    }
  }

  function onPedidoChange(pedidoId: string) {
    if (!pedidoId) {
      setCab(prev => ({ ...prev, pedido_compra_id: "" }));
      return;
    }
    const ped = pedidos.find(p => p.id === pedidoId);
    if (!ped) { setCab(prev => ({ ...prev, pedido_compra_id: pedidoId })); return; }
    const forn = pessoas.find(x => x.id === ped.fornecedor_id);
    // Pedido de outra empresa (raiz do CNPJ diferente da do emitente da NF): só com confirmação — é legítimo na
    // compra por conta e ordem (pedido com a revenda, NF da fábrica), mas foi também como NF de outro fornecedor
    // entrava em pedido errado. O emitente da NF (XML) nunca é trocado; só o fornecedor do título (pessoa_id).
    const raiz = (v?: string | null) => { const d = (v ?? "").replace(/\D/g, ""); return d.length === 14 ? d.slice(0, 8) : d; };
    const emitenteXml = (cab.emitente_cnpj ?? "").replace(/\D/g, "");
    if (emitenteXml && forn?.cpf_cnpj && raiz(emitenteXml) !== raiz(forn.cpf_cnpj)) {
      const ok = confirm(
        `O pedido ${ped.nr_pedido ?? ped.numero ?? ""} é de "${forn.nome}" (${forn.cpf_cnpj}), mas esta NF foi emitida por "${cab.emitente_nome}" (${cab.emitente_cnpj}).\n\n` +
        `Vincule só se for compra por conta e ordem (pedido com a revenda e NF emitida por outra empresa). O título a pagar fica com "${forn.nome}".\n\n` +
        `Vincular mesmo assim?`
      );
      if (!ok) return;
    }
    setCab(prev => ({
      ...prev,
      pedido_compra_id:   pedidoId,
      // Fornecedor do título = o do pedido; emitente continua o da NF
      pessoa_id:          ped.fornecedor_id    ?? prev.pessoa_id,
      emitente_nome:      prev.emitente_nome || forn?.nome || "",
      emitente_cnpj:      prev.emitente_cnpj || forn?.cpf_cnpj || "",
      // Classificação
      ano_safra_id:       ped.ano_safra_id     ?? prev.ano_safra_id,
      ciclo_id:           ped.ciclo_id         ?? prev.ciclo_id,
      // Vencimento
      data_vencimento_cp: ped.data_vencimento  ?? prev.data_vencimento_cp,
    }));
  }

  // Nota sem itens (manual) vinculada a pedido: o passo 2 já vem com as linhas do pedido que faltam entregar
  // (saldo = pedida − cancelada − entregue), cada uma ligada à sua linha (pedido_item_id) e ao insumo do pedido.
  // Antes o vínculo só preenchia fornecedor/safra/vencimento e o passo 2 abria com "0 item(s)" (Aula 24, 11/12/2026).
  // Nota com itens (XML, SIEG, leitor ou já digitados) nunca é tocada.
  async function trazerItensDoPedido() {
    setAvisoPedidoItens("");
    if (!cab.pedido_compra_id) return;
    if (itens.some(i => i.descricao_nf.trim() || i.insumo_id || i.valor_total)) return;
    let linhas: PedidoCompraItem[] = [];
    try { linhas = await listarPedidoCompraItens(cab.pedido_compra_id); }
    catch { setAvisoPedidoItens("Não foi possível ler as linhas do pedido. Lance os itens à mão ou volte e avance de novo."); return; }
    const novos = linhas.flatMap(l => {
      const saldo = arred2(Number(l.quantidade ?? 0) - Number(l.qtd_cancelada ?? 0) - Number(l.qtd_entregue ?? 0));
      if (saldo <= 0) return [];
      const vunit = Math.max(0, Number(l.valor_unitario ?? 0) - Number(l.desconto_unitario ?? 0));
      return [{
        ...ITEM_VAZIO(),
        descricao_nf:    l.nome_item ?? "",
        unidade_nf:      l.unidade || "UN",
        qtd_nf:          saldo,
        vunit_nf:        vunit,
        valor_total:     arred2(saldo * vunit),
        quantidade:      saldo,
        valor_unitario:  vunit,
        insumo_id:       l.insumo_id ?? "",
        pedido_item_id:  l.id,
        centro_custo_id: tipo !== "insumos" ? (l.centro_custo_id ?? "") : "",
        tipo_apropiacao: tipoAprpDefault(tipo),
      }];
    });
    if (novos.length) setItens(novos);
    // Diz o que aconteceu: sem isso, pedido já todo entregue (saldo zero) parecia "não trouxe os itens"
    setAvisoPedidoItens(novos.length
      ? `${novos.length} linha(s) do pedido trazida(s) com a quantidade em aberto. Confira com a nota e ajuste.`
      : linhas.length
        ? "O pedido vinculado não tem saldo em aberto (tudo entregue ou cancelado). Lance os itens à mão."
        : "O pedido vinculado não tem itens. Lance os itens à mão.");
  }

  // ── Atualizar item ─────────────────────────────────────────
  const setItem = (key: string, patch: Partial<ItemRascunho>) => {
    setItens(prev => prev.map(it => {
      if (it.key !== key) return it;
      const updated = { ...it, ...patch };

      // Recalcula valor_total a partir dos valores NF originais
      if (patch.qtd_nf !== undefined || patch.vunit_nf !== undefined) {
        updated.valor_total    = arred2((updated.qtd_nf || 0) * (updated.vunit_nf || 0));
        updated.valor_unitario = updated.vunit_nf;
        // Se não há conversão, quantidade catálogo acompanha qtd NF
        if (!updated.conversao_key) {
          updated.quantidade     = updated.qtd_nf;
          updated.fator_conversao = 1;
        }
      }

      // Seleção/mudança de conversão
      if (patch.conversao_key !== undefined) {
        const conv = getConversao(patch.conversao_key);
        if (!conv) {
          // Sem conversão — restaura quantidades NF
          updated.quantidade      = updated.qtd_nf;
          updated.fator_conversao = 1;
        } else if (conv.tipo === "auto" && conv.fator) {
          // Auto — calcula imediatamente
          updated.quantidade      = updated.qtd_nf * conv.fator;
          updated.fator_conversao = conv.fator;
        }
        // Manual — quantidade fica zerada; usuário preenche via campo extra
        if (conv?.tipo === "manual") {
          updated.quantidade      = 0;
          updated.fator_conversao = 1;
        }
      }

      // Atualização manual da quantidade catálogo (campo extra manual)
      if (patch.quantidade !== undefined && updated.conversao_key) {
        const qCat = patch.quantidade || 0;
        updated.fator_conversao = updated.qtd_nf > 0 ? qCat / updated.qtd_nf : 1;
      }

      return updated;
    }));
  };

  // ── Regras de Classificação → itens ─────────────────────────
  // Nota nova (XML/SIEG) ou pendente aberta: item ainda sem insumo e sem centro de custo recebe o que a regra mais
  // específica do fornecedor/NCM/descrição aponta. Nunca mexe em item já preenchido (pelo usuário, pedido ou import),
  // nem em ano-safra/ciclo. Roda uma vez por nota (quando regras, catálogo e itens estão carregados).
  useEffect(() => {
    if (nfEdit?.status === "processada" || nfEdit?.status === "transferencia") return;
    if (!regrasClass.length || !insumos.length || !itens.length) return;
    const cnpj = (cab.emitente_cnpj || "").replace(/\D/g, "");
    if (!cnpj) return;
    const chave = `${nfEdit?.id ?? "nova"}|${cnpj}|${itens.map(i => i.key).join(",")}`;
    if (regrasAplicadasRef.current === chave) return;
    regrasAplicadasRef.current = chave;
    const validosIns = new Set(insumos.map(i => i.id));
    const validosCc = new Set(centros.map(c => c.id));
    const livres = (it: ItemRascunho) => !it.insumo_id && !it.centro_custo_id && !it.pedido_item_id && !!it.descricao_nf;
    const regras = itens.map(it => livres(it) ? regraParaItem(regrasClass, cnpj, { ncm: it.ncm, descricao: it.descricao_nf }) : null);
    const pre = regras.map(r => preenchimentoDoItem(r, validosIns, validosCc));
    const livresIdx = itens.map((it, i) => livres(it) ? i : -1).filter(i => i >= 0);
    // Centro de custo da regra só vale em apropriação direta: quando a nota já é direta ou todos os itens livres são diretos
    const todosDiretos = livresIdx.length > 0 && livresIdx.every(i => pre[i].direto) && itens.every(it => livres(it) || it.tipo_apropiacao === "direto");
    const usaCc = tipo === "custo_direto" || (todosDiretos && tipo === "insumos" && itens.every(livres));
    let n = 0;
    const novos = itens.map((it, i) => {
      if (!livres(it)) return it;
      const p = pre[i];
      if (p.insumo_id && tipo !== "custo_direto") { n++; return { ...it, insumo_id: p.insumo_id }; }
      if (p.direto && usaCc) { n++; return { ...it, centro_custo_id: p.centro_custo_id ?? "", tipo_apropiacao: "direto" as const }; }
      return it;
    });
    const og = ogDaNota(regrasClass, cnpj, regras);
    const total = itens.length;
    // Tipo da nota pela categoria das regras (Padrões Arato): todos os itens combustível → Combustível; todos peças →
    // Peças/Manutenção. Só em nota ainda sem tipo gravado, como Insumos, e quando nada foi para apropriação direta.
    const regrasTodos = itens.map(it => regraParaItem(regrasClass, cnpj, { ncm: it.ncm, descricao: it.descricao_nf }));
    const pelaCategoria = !nfEdit?.tipo_entrada && tipo === "insumos" && !cab.e_combustivel && !(n && usaCc)
      ? tipoDaNotaPelaCategoria(itens.map(it => ({ ncm: it.ncm, descricao: it.descricao_nf })), regrasTodos, cab.cfop)
      : null;
    // Aplica fora do corpo do efeito (o ref acima garante que roda uma vez por nota)
    queueMicrotask(() => {
      if (og) setCab(p => p.operacao_gerencial_id ? p : { ...p, operacao_gerencial_id: og });
      if (pelaCategoria === "combustivel") setCab(p => (p.e_combustivel ? p : { ...p, e_combustivel: true, deposito_destino_id: "" }));
      if (pelaCategoria === "pecas") setTipo("pecas");
      const msgTipo = pelaCategoria === "combustivel" ? "Nota marcada como Combustível pelo NCM dos itens (Regras de Classificação)."
        : pelaCategoria === "pecas" ? "Nota marcada como Peças/Manutenção pelo NCM dos itens (Regras de Classificação)." : "";
      if (!n) { if (msgTipo) setAvisoRegras(`${msgTipo} Confira antes de processar.`); return; }
      if (usaCc && tipo === "insumos") setTipo("custo_direto");
      setItens(novos);
      setAvisoRegras(`${msgTipo ? msgTipo + " " : ""}${n} de ${total} item(ns) preenchido(s) pelas Regras de Classificação. Confira, aponte ano-safra/ciclo e processe.`);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regrasClass, insumos, centros, itens, cab.emitente_cnpj, cab.operacao_gerencial_id, tipo, nfEdit?.id, nfEdit?.status]);

  // Categoria que a regra aponta para cada item (ex.: NCM 3808.93 → defensivos): os insumos dessa categoria vão
  // para o topo da busca do catálogo na linha do item.
  const categoriaRegraDoItem = useMemo(() => {
    const m = new Map<string, string>();
    const cnpj = (cab.emitente_cnpj || "").replace(/\D/g, "");
    if (!regrasClass.length) return m;
    for (const it of itens) {
      const cat = regraParaItem(regrasClass, cnpj, { ncm: it.ncm, descricao: it.descricao_nf })?.categoria;
      if (cat && cat !== "outros") m.set(it.key, cat);
    }
    return m;
  }, [regrasClass, itens, cab.emitente_cnpj]);

  /** Opções do catálogo para a linha do item: com categoria pela regra, os insumos dessa categoria vêm primeiro (grupo
   *  "Sugeridos — Defensivos") e o resto do catálogo logo abaixo — nada fica escondido. */
  function opcoesInsumoDoItem(itemKey: string, insumoAtual: string) {
    const lista = insumos.filter(i => insumoAtivo(i) || i.id === insumoAtual);
    const cat = categoriaRegraDoItem.get(itemKey);
    const sugeridos = cat ? lista.filter(i => insumoDaCategoria(cat, i.categoria)) : [];
    if (!cat || !sugeridos.length) return lista.map(i => ({ value: i.id, label: `${i.nome} (${i.unidade})` }));
    const ids = new Set(sugeridos.map(i => i.id));
    const grupoSug = `Sugeridos pela regra — ${ROTULO_CATEGORIA_REGRA[cat] ?? cat}`;
    return [
      ...sugeridos.map(i => ({ value: i.id, label: `${i.nome} (${i.unidade})`, group: grupoSug })),
      ...lista.filter(i => !ids.has(i.id)).map(i => ({ value: i.id, label: `${i.nome} (${i.unidade})`, group: "Demais itens do catálogo" })),
    ];
  }


  /** "Guardar como regra": cada item classificado vira (ou atualiza) a regra fornecedor + descrição + NCM. */
  async function guardarItensComoRegra() {
    if (!nfEdit) return;
    const cnpj = (cab.emitente_cnpj || nfEdit.emitente_cnpj || "").replace(/\D/g, "");
    if (!cnpj) return;
    const fazRegra = nfEdit.fazenda_id ?? fazendaId ?? "";
    for (const it of itens) {
      const direto = it.tipo_apropiacao === "direto";
      const nova = regraDoItemProcessado({
        fazenda_id: fazRegra, cnpj, emitente: cab.emitente_nome, descricao: it.descricao_nf, ncm: it.ncm,
        insumo_id: it.insumo_id, centro_custo_id: it.centro_custo_id, direto, operacao_gerencial_id: cab.operacao_gerencial_id,
      });
      if (!nova) continue;
      const existente = regrasClass.find(r => mesmaChave(r, cnpj, it.descricao_nf, it.ncm));
      if (existente) {
        await supabase.from("regras_classificacao_nf").update({
          insumo_id: nova.insumo_id, centro_custo_id: nova.centro_custo_id, operacao_gerencial_id: nova.operacao_gerencial_id, ativo: true,
        }).eq("id", existente.id);
      } else {
        await supabase.from("regras_classificacao_nf").insert(nova);
      }
    }
  }

  // Associação automática por princípio ativo desligada (27/10/2026): casava a descrição da NF palavra por palavra com
  // nomes comerciais ("SOJA" → inoculante Bradyrhizobium) e mandava sementes e outros produtos para o estoque por
  // princípio ativo em vez do item do cadastro. Todo item de NF vai para um item do cadastro.


  // ── Auto-fill tipo_apropiacao por tipo de entrada ─────────
  const tipoAprpDefault = (t: TipoEntrada): NfEntradaItem["tipo_apropiacao"] =>
    tipoApropDeCfop(cab.cfop,
      t === "vef"          ? "vef"        :
      t === "remessa"      ? "remessa"    :
      t === "custo_direto" ? "direto"     :
      t === "imobilizado"  ? "direto"     :
      t === "pecas"        ? "maquinario" :
      "estoque"
    );

  // ── Totais ─────────────────────────────────────────────────
  const totalItens = itens.reduce((s, i) => s + i.valor_total, 0);


  // ── Carrega a NF (edição/visualização) ou abre em branco (nova) ──
  useEffect(() => {
    if (!fazendaId) return;
    if (!id) {
      abrirNovo();
      setCarregandoNf(false);
      return;
    }
    (async () => {
      setCarregandoNf(true);
      const { data } = await supabase.from("nf_entradas").select("*").eq("id", id).maybeSingle();
      const nf = data as NfEntrada | null;
      if (!nf) { setErr("NF não encontrada."); setCarregandoNf(false); return; }
      await abrirEditar(nf);
      setCarregandoNf(false);
      if (acaoInicial === "devolver" && nf.status === "processada" && (nf.tipo_entrada === "insumos" || nf.tipo_entrada === "pecas" || nf.tipo_entrada === "custo_direto" || nf.tipo_entrada === "imobilizado")) {
        abrirDevolucao(nf);
      } else if (acaoInicial === "estornar" && nf.status === "processada") {
        estornarNFClick(nf);
      }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, fazendaId]);


  // NF processada não pode ser editada por aqui — só via Estornar (reverte
  // estoque/financeiro) ou pelas ações dedicadas (Devolver/Reclassificar/
  // Remessa), que continuam funcionando normalmente por serem overlays
  // separados, fora da área travada abaixo. Sem toggle "Editar": editar de
  // verdade exige Estornar primeiro, não é uma trava que se destrava sozinha.
  const notaDeTransferencia = nfEdit?.status === "transferencia";
  const viewOnly = nfEdit?.status === "processada" || notaDeTransferencia;
  const lockStyle: React.CSSProperties = viewOnly ? { pointerEvents: "none", opacity: 0.6 } : {};

  // Apropriação Direta: a Operação Gerencial escolhida no cabeçalho decide como
  // cada item é lançado — nunca os dois ao mesmo tempo na mesma NF.
  const opSelecionada = reclassOps.find(o => o.id === cab.operacao_gerencial_id);
  const modoDireto: "combustivel" | "manutencao" | "cc" =
    opSelecionada?.permite_combustivel ? "combustivel" :
    opSelecionada?.permite_manutencao  ? "manutencao"  : "cc";
  // Todas as bombas do cliente numa lista só, agrupadas por fazenda (18/11/2026 — antes era preciso escolher a fazenda
  // antes, e o seletor de fazenda quase nunca aparecia: só se viam as bombas da fazenda da IE). A fazenda da IE do
  // produtor (sem IE ligada a fazenda, a da NF) vem primeiro, marcada; o local físico de descarga pode ser outro.
  const fazendaBombaSugerida = iesProdutor.find(i => i.inscricao_estadual === cab.ie_produtor)?.fazenda_id || nfEdit?.fazenda_id || fazendaId || "";
  const fazendasComBomba = wBombas.reduce<{ id: string; nome: string }[]>((acc, b) =>
    acc.some(f => f.id === b.fazenda_id) ? acc : [...acc, { id: b.fazenda_id, nome: b.fazenda_nome ?? "Fazenda" }], [])
    .sort((a, b) => (a.id === fazendaBombaSugerida ? -1 : b.id === fazendaBombaSugerida ? 1 : a.nome.localeCompare(b.nome, "pt-BR")));
  // OG de compra de combustível (permite_combustivel) em NF de Insumos/Combustíveis já é combustível: marca
  // "É Combustível" sozinho e mostra o seletor de bomba — antes dependia de achar e marcar a caixa à mão.
  useEffect(() => {
    if (tipo !== "insumos" || !opSelecionada?.permite_combustivel || nfEdit?.status === "processada") return;
    setCab(p => (p.e_combustivel ? p : { ...p, e_combustivel: true, deposito_destino_id: "" }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipo, cab.operacao_gerencial_id, opSelecionada?.permite_combustivel]);

  if (carregandoNf) {
    return (
      <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(11,45,80,0.32)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2000 }}>
        <div data-arato-dialog="confirmation" style={{ background: "var(--bg-card)", borderRadius: 14, padding: 40, color: "var(--text-2)", fontSize: 13 }}>Carregando NF…</div>
      </div>
    );
  }

  return (
    <>
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(11,45,80,0.32)", display: "flex", alignItems: "flex-start", justifyContent: "center", zIndex:2000, overflowY: "auto", padding: "24px 0" }}>
          <div className={styles.form} data-arato-compacto="true" data-arato-nf-form="true" data-arato-drawer-width="1480" data-arato-dialog="page" style={{ background: "var(--bg-card)", borderRadius: 14, width: "100%", maxWidth: 1480, margin: "0 16px", boxShadow: "0 4px 20px rgba(11,45,80,0.10)" }}>

            {/* Cabeçalho modal */}
            <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ padding: "12px 18px", borderBottom: "0.5px solid var(--bg-tag)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div data-arato-dialog-body="true">
                <div data-arato-dialog-body="true" style={{ fontSize: 16, fontWeight: 700, color: "var(--text-1)" }}>
                  {nfEdit ? `NF ${nfEdit.numero}/${nfEdit.serie}` : "Nova NF de Compra"}
                </div>
                <div data-arato-dialog-body="true" style={{ fontSize: 12, color: "var(--text-3)", marginTop: 2 }}>
                  {etapa === "cabecalho" ? "Passo 1 — Cabeçalho" : "Passo 2 — Itens & Processamento"}
                </div>
              </div>
              {/* Stepper */}
              <div data-arato-dialog-body="true" style={{ display: "flex", gap: 6, alignItems: "center" }}>
                {(["cabecalho", "itens"] as Etapa[]).map((e, i) => (
                  <div key={e} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <div style={{ width: 26, height: 26, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 700, background: etapa === e ? "#1A5C38" : etapa > e ? "#E8E8E8" : "var(--bg-page)", color: etapa === e ? "#fff" : etapa > e ? "#111111" : "var(--text-muted)" }}>
                      {i + 1}
                    </div>
                    {i < 1 && <div style={{ width: 20, height: 1, background: "var(--border-table)" }} />}
                  </div>
                ))}
              </div>
              <button data-arato-button="icon" onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 20, color: "var(--text-3)", lineHeight: 1 }}>×</button>
            </div>

            <div data-arato-dialog-body="true" style={{ padding: "12px 16px" }}>
              {err && <div style={{ background: "#FCEBEB", border: "0.5px solid #F5C6C6", borderRadius: 8, padding: "8px 12px", fontSize: 13, color: "#791F1F", marginBottom: 12 }}>
                {err}
                {nfExistente && err.startsWith("Esta NF já está no sistema") && (
                  <div style={{ marginTop: 8 }}>
                    <button type="button" onClick={() => { if (onAbrirExistente) onAbrirExistente(nfExistente.id); else { onClose(); router.push(`/fiscal/documentos?abrir=${nfExistente.id}`); } }}
                      style={{ padding: "6px 14px", background: "#1A4870", color: "#fff", border: "none", borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                      Abrir a NF {nfExistente.numero} existente
                    </button>
                  </div>
                )}
              </div>}
              {notaDeTransferencia && (
                <div style={{ padding: "8px 14px", marginBottom: 12, background: "#D5E8F5", border: "0.5px solid #1A487040", borderRadius: 8, fontSize: 12, color: "#0B2D50" }}>
                  🔁 Nota de transferência emitida no Arato. O estoque já foi movimentado pela transferência em Estoque → Transferências; esta nota não precisa ser processada.
                </div>
              )}
              {viewOnly && !notaDeTransferencia && (
                <div style={{ background: "#F4F6FA", border: "0.5px solid var(--border-table)", borderRadius: 8, padding: "8px 14px", fontSize: 12, color: "var(--text-2)", marginBottom: 12 }}>
                  🔒 NF já processada — somente leitura. Para editar cabeçalho/itens, use <strong>↺ Estornar</strong> primeiro (reverte estoque e financeiro); Devolver, Reclassificar e Emitir Remessa continuam disponíveis normalmente.
                </div>
              )}

              {/* ─── ETAPA 1: CABEÇALHO ──────────────────────── */}
              {etapa === "cabecalho" && (
                <>
                <div className={styles.headerFields} style={lockStyle}>

                  {/* ── Origem e consulta ao lado do tipo de entrada ── */}
                  <div className={`${styles.entryPanel} ${orig !== "manual" ? styles.withImport : ""}`} data-arato-panel="true" style={{ background: "var(--bg-page)", border: "0.5px solid var(--border)", borderRadius: 10, padding: "12px 14px", marginBottom: 16 }}>
                    <div style={{ display: "flex", gap: 16, alignItems: "flex-start", flexWrap: "wrap" }}>
                      {/* Como lançar */}
                      <div style={{ flex: "1 1 auto" }}>
                        <div style={{ fontSize: 10, fontWeight: 700, color: "var(--text-3)", textTransform: "uppercase", letterSpacing: ".08em", marginBottom: 6 }}>Como lançar</div>
                        <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                          {([
                            { v: "manual", label: "✏ Manual" },
                            { v: "xml",    label: "📄 XML" },
                            { v: "leitor", label: "▌▌ Chave / Leitor" },
                            { v: "sieg",   label: "🔗 Sieg / API" },
                          ] as { v: OrigEscolha; label: string }[]).map(({ v, label }) => (
                            <button data-arato-button="toggle" key={v}
                              onClick={() => { setOrig(v); setLeitorChave(""); setLeitorErro(null); if (v === "leitor") setTimeout(() => leitorRef.current?.focus(), 50); }}
                              style={{ padding: "5px 12px", border: `1.5px solid ${orig === v ? "#1A5C38" : "var(--border-table)"}`, borderRadius: 6, background: orig === v ? "#E8F5E9" : "var(--bg-card)", cursor: "pointer", fontSize: 12, fontWeight: orig === v ? 700 : 400, color: orig === v ? "#1A5C38" : "var(--text-2)", whiteSpace: "nowrap" }}>
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Tipo de entrada */}
                      <div style={{ flex: "1 1 200px" }}>
                        <div style={{ fontSize: 10, fontWeight: 700, color: "var(--text-3)", textTransform: "uppercase", letterSpacing: ".08em", marginBottom: 6 }}>Tipo de Entrada</div>
                        <SelectField value={tipo} onChange={e => setTipo(e.target.value as TipoEntrada)}
                          style={{ ...inp, fontWeight: 600, background: TIPO_LABELS[tipo]?.cor ?? "var(--bg-input)" }}>
                          {(Object.entries(TIPO_LABELS) as [TipoEntrada, typeof TIPO_LABELS[TipoEntrada]][]).map(([v, meta]) => (
                            <option key={v} value={v}>{meta.label}</option>
                          ))}
                        </SelectField>
                        {TIPO_LABELS[tipo] && (
                          <div style={{ fontSize: 11, color: "var(--text-3)", marginTop: 3 }}>{TIPO_LABELS[tipo].desc}</div>
                        )}
                        {(() => {
                          const c = String(cab.cfop || nfEdit?.cfop || "").replace(/\D/g, "");
                          const sug: TipoEntrada | null = CFOPS_SIMPLES_FATURAMENTO.has(c) ? "vef" : CFOPS_ENTREGA_FUTURA.has(c) ? "remessa" : CFOPS_COMPRA_BEM.has(c) || CFOPS_REMESSA_BEM.has(c) ? "imobilizado" : null;
                          if (!sug || sug === tipo) return null;
                          return (
                            <div style={{ fontSize: 11, color: "#7A5200", background: "#FBF3E0", borderRadius: 6, padding: "4px 8px", marginTop: 4 }}>
                              CFOP {c} é {sug === "vef" ? "simples faturamento de compra para entrega futura" : sug === "imobilizado" ? (CFOPS_REMESSA_BEM.has(c) ? "remessa de bem para uso fora do estabelecimento" : "compra de bem para o ativo imobilizado") : "remessa de compra para entrega futura"}.{" "}
                              <button type="button" onClick={() => setTipo(sug)} style={{ border: "none", background: "none", color: "#1A4870", fontWeight: 600, cursor: "pointer", padding: 0, fontSize: 11, textDecoration: "underline" }}>Usar &quot;{TIPO_LABELS[sug].label}&quot;</button>
                            </div>
                          );
                        })()}
                      </div>
                    </div>

                    {/* Painel de input por origem (colapsável) */}
                    {orig === "xml" && (
                      <div className={styles.importControls} style={{ marginTop: 10, paddingTop: 10, borderTop: "0.5px solid var(--border-table)" }}>
                        <label data-arato-label="true" style={lbl}>Arquivo XML da NF-e</label>
                        <input ref={xmlInputRef} type="file" accept=".xml"
                          onChange={e => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const reader = new FileReader();
                            reader.onload = ev => parsearXml(ev.target?.result as string);
                            reader.readAsText(f);
                          }}
                          style={{ display: "block", fontSize: 13 }}
                        />
                      </div>
                    )}

                    {orig === "leitor" && (
                      <div className={styles.importControls} style={{ marginTop: 10, paddingTop: 10, borderTop: "0.5px solid var(--border-table)" }}>
                        <label data-arato-label="true" style={lbl}>Chave de Acesso — 44 dígitos (escaneie ou digite)</label>
                        <div style={{ position: "relative" }}>
                          <input
                            ref={leitorRef}
                            value={leitorChave.replace(/(\d{9})(?=\d)/g, "$1 ").replace(/(\d{8})\s(\d{9})(?=\d)/g, "$1 $2 ").trim()}
                            onChange={e => {
                              const digits = e.target.value.replace(/\D/g, "").substring(0, 44);
                              setLeitorChave(digits);
                              setLeitorErro(null);
                              if (digits.length === 44) {
                                setLeitorLoading(true);
                                fetch("/api/nfe/xml-por-chave", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ fazendaId, chaveAcesso: digits }),
                                }).then(r => r.json()).then(json => {
                                  if (!json.ok || !json.xmlCompleto) { setLeitorErro(json.erro ?? "Não foi possível obter o XML da SEFAZ."); return; }
                                  parsearXml(json.xmlCompleto);
                                  setOrig("xml");
                                }).catch(() => setLeitorErro("Erro de rede ao consultar a SEFAZ."))
                                  .finally(() => setLeitorLoading(false));
                              }
                            }}
                            onPaste={e => {
                              const digits = e.clipboardData.getData("text").replace(/\D/g, "").substring(0, 44);
                              if (digits.length === 44) {
                                e.preventDefault();
                                setLeitorChave(digits);
                                setLeitorErro(null);
                                setLeitorLoading(true);
                                fetch("/api/nfe/xml-por-chave", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ fazendaId, chaveAcesso: digits }),
                                }).then(r => r.json()).then(json => {
                                  if (!json.ok || !json.xmlCompleto) { setLeitorErro(json.erro ?? "Não foi possível obter o XML."); return; }
                                  parsearXml(json.xmlCompleto);
                                  setOrig("xml");
                                }).catch(() => setLeitorErro("Erro de rede ao consultar a SEFAZ."))
                                  .finally(() => setLeitorLoading(false));
                              }
                            }}
                            disabled={leitorLoading}
                            placeholder="Posicione o cursor aqui e escaneie…"
                            style={{ ...inp, fontFamily: "monospace", fontSize: 13, letterSpacing: "0.05em", paddingRight: 100 }}
                            autoComplete="off"
                            autoFocus
                          />
                          <span style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", fontSize: 11, color: leitorChave.length === 44 ? "#16A34A" : "#888" }}>
                            {leitorLoading ? "Consultando…" : `${leitorChave.length}/44`}
                          </span>
                        </div>
                        <div style={{ marginTop: 4, height: 3, background: "#EEE", borderRadius: 2, overflow: "hidden" }}>
                          <div style={{ height: "100%", width: `${(leitorChave.length / 44) * 100}%`, background: leitorChave.length === 44 ? "#16A34A" : "#1A4870", transition: "width 0.1s" }} />
                        </div>
                        {leitorErro && (
                          <div style={{ marginTop: 8, padding: "8px 12px", background: "#FCEBEB", border: "0.5px solid #F5C6C6", borderRadius: 8, fontSize: 12, color: "#E24B4A" }}>
                            {leitorErro}
                            {leitorErro.includes("Certificado") && (
                              <div style={{ marginTop: 4, color: "#555" }}>Configure o certificado A1 em <strong>Configurações → Parâmetros do Sistema → Fiscal</strong>.</div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {orig === "sieg" && (
                      <div className={styles.importControls} style={{ marginTop: 10, paddingTop: 10, borderTop: "0.5px solid var(--border-table)" }}>
                        <label data-arato-label="true" style={lbl}>Chave de Acesso Sieg (44 dígitos)</label>
                        <div style={{ display: "flex", gap: 10 }}>
                          <input value={siegChave} onChange={e => setSiegChave(e.target.value.replace(/\D/g, ""))}
                            placeholder="00000000000000000000000000000000000000000000"
                            maxLength={44} style={{ ...inp, flex: 1, fontFamily: "monospace", fontSize: 12 }}
                          />
                          <button data-arato-button="primary" onClick={buscarSieg} disabled={siegLoading} style={{ ...btnV, whiteSpace: "nowrap" }}>
                            {siegLoading ? "Buscando…" : "Consultar"}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* ── Vínculo com Pedido de Compra — ao topo ── */}
                  <div data-arato-panel="true" style={{ background: cab.pedido_compra_id ? "#E8F5E9" : "var(--bg-page)", border: `0.5px solid ${cab.pedido_compra_id ? "#86EFAC" : "var(--border-table)"}`, borderRadius: 10, padding: "10px 14px", marginBottom: 14 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: cab.pedido_compra_id ? 8 : 0 }}>
                      <span style={{ fontSize: 12, fontWeight: 600, color: cab.pedido_compra_id ? "#1A6B3C" : "var(--text-1)" }}>
                        {cab.pedido_compra_id ? "✓ Vinculado ao Pedido de Compra" : "Vincular a um Pedido de Compra"}
                      </span>
                      <span style={{ fontSize: 11, color: "var(--text-3)" }}>{cab.pedido_compra_id ? "" : "— opcional. Ao selecionar, os campos serão preenchidos automaticamente."}</span>
                    </div>
                    <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                      <SelectBusca
                        value={cab.pedido_compra_id}
                        onChange={v => onPedidoChange(v)}
                        placeholder="— Sem pedido vinculado —"
                        style={{ ...inp, flex: 1, background: cab.pedido_compra_id ? "#F0FDF4" : "var(--bg-input)", fontWeight: cab.pedido_compra_id ? 600 : 400, color: cab.pedido_compra_id ? "#166534" : "var(--text-1)" }}
                        options={wPedidos.map(p => {
                          const forn = pessoas.find(x => x.id === p.fornecedor_id)?.nome ?? p.contato_fornecedor ?? "—";
                          const nr = p.nr_pedido ?? p.numero ?? p.id.substring(0, 8);
                          const cnpjNf = cab.emitente_cnpj?.replace(/\D/g, "") ?? "";
                          const fornCnpj = pessoas.find(x => x.id === p.fornecedor_id)?.cpf_cnpj?.replace(/\D/g, "") ?? "";
                          const match = cnpjNf && fornCnpj && (fornCnpj === cnpjNf || (fornCnpj.length === 14 && cnpjNf.length === 14 && fornCnpj.slice(0, 8) === cnpjNf.slice(0, 8)));
                          const nrForn = p.nr_pedido_fornecedor && p.nr_pedido_fornecedor !== nr ? ` · ped. fornecedor ${p.nr_pedido_fornecedor}` : "";
                          return { value: p.id, label: `${match ? "★ " : ""}${forn} — PC ${nr}${nrForn} (${p.status.replace("_", " ")})` };
                        })}
                      />
                      {cab.pedido_compra_id && (
                        <button data-arato-button="secondary" onClick={() => onPedidoChange("")} style={{ padding: "7px 12px", borderRadius: 7, border: "0.5px solid #86EFAC", background: "transparent", color: "#166534", cursor: "pointer", fontSize: 11, whiteSpace: "nowrap" as const }}>
                          ✕ Desvincular
                        </button>
                      )}
                    </div>
                    {cab.pedido_compra_id && (
                      <div style={{ marginTop: 8, fontSize: 11, color: "#1A6B3C", display: "flex", gap: 14 }}>
                        {cab.emitente_nome && <span>Fornecedor: <strong>{cab.emitente_nome}</strong></span>}
                        {cab.ano_safra_id && <span>Safra: <strong>{anosSafra.find(a => a.id === cab.ano_safra_id)?.descricao}</strong></span>}
                        {cab.data_vencimento_cp && <span>Vencimento: <strong>{fmtData(cab.data_vencimento_cp)}</strong></span>}
                      </div>
                    )}
                  </div>

                  <AvisoAdiantamentoFornecedor fazendaId={nfEdit?.fazenda_id || fazendaId} pessoaId={cab.pessoa_id} pedidoId={cab.pedido_compra_id} />

                  <div data-arato-nf-fields="identity" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 10 }}>
                    <div>
                      <label data-arato-label="true" style={lbl}>Número da NF *</label>
                      <input value={cab.numero} onChange={e => setCab(p=>({...p,numero:e.target.value}))} style={inp} />
                    </div>
                    <div>
                      <label data-arato-label="true" style={lbl}>Série</label>
                      <input value={cab.serie} onChange={e => setCab(p=>({...p,serie:e.target.value}))} style={inp} />
                    </div>
                    <div>
                      <label data-arato-label="true" style={lbl}>CFOP</label>
                      <input
                        value={cab.cfop}
                        onChange={e => setCab(p=>({...p,cfop:e.target.value}))}
                        onBlur={e => {
                          const cfop = e.target.value.trim();
                          const nat = CFOP_NATUREZA[cfop];
                          if (nat && !cab.natureza) setCab(p => ({ ...p, natureza: nat }));
                          // CFOP de ativo imobilizado — classifica sozinho pra CAPEX (fora do DRE),
                          // sem precisar escolher na mão toda vez.
                          if (CFOPS_ATIVO_IMOBILIZADO.has(cfop)) {
                            const ogCapex = reclassOps.find(o => o.classificacao === OG_ATIVO_IMOBILIZADO_CODIGO);
                            if (CFOPS_COMPRA_BEM.has(cfop) && ogCapex && !cab.operacao_gerencial_id) setCab(p => ({ ...p, operacao_gerencial_id: ogCapex.id }));
                            setItens(prev => prev.map(it => ({ ...it, tipo_apropiacao: "direto" })));
                          }
                        }}
                        placeholder="1101, 2101…"
                        style={inp}
                      />
                    </div>
                    <div>
                      <label data-arato-label="true" style={lbl}>Data de Emissão *</label>
                      <InputData type="date" value={cab.data_emissao} onChange={e => setCab(p=>({...p,data_emissao:e.target.value}))} style={inp} />
                    </div>
                    <div>
                      <label data-arato-label="true" style={lbl}>Data de Entrada</label>
                      <InputData type="date" value={cab.data_entrada} onChange={e => setCab(p=>({...p,data_entrada:e.target.value}))} style={inp} />
                    </div>
                    <div>
                      <label data-arato-label="true" style={lbl}>Natureza da Operação</label>
                      <input value={cab.natureza} onChange={e => setCab(p=>({...p,natureza:e.target.value}))} style={inp} />
                    </div>
                  </div>

                  {CFOPS_REMESSA_BEM.has((cab.cfop || "").trim()) && (
                    <div data-arato-panel="true" style={{ border: "0.5px solid #C9921B", background: "#FBF3E0", borderRadius: 10, padding: "12px 14px", marginBottom: 14 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: "#7A5500" }}>Remessa de bem do ativo para uso fora do estabelecimento</div>
                      <div style={{ fontSize: 11, color: "#7A5500", marginTop: 2 }}>Normalmente sem cobrança: o bem continua sendo do emitente. Ao processar, o sistema pergunta se foi compra; só então gera Contas a Pagar.</div>
                    </div>
                  )}
                  {CFOPS_BEM_SEM_PAGAMENTO.has((cab.cfop || "").trim()) && (
                    <div data-arato-panel="true" style={{ border: "0.5px solid #C9921B", background: "#FBF3E0", borderRadius: 10, padding: "12px 14px", marginBottom: 14 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: "#7A5500" }}>Bem do ativo imobilizado — {CFOPS_RETORNO_DE_REMESSA.has((cab.cfop || "").trim()) ? "retorno / entrada de bem" : "transferência de bem"}</div>
                      <div style={{ fontSize: 11, color: "#7A5500", marginTop: 2 }}>Sem cobrança: esta NF não gera Contas a Pagar nem movimenta estoque, e não exige Operação Gerencial.</div>
                    </div>
                  )}

                  <div data-arato-nf-fields="issuer" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 14 }}>
                    <div>
                      <div data-arato-dialog-heading="true" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 3 }}>
                        <label data-arato-label="true" style={{ ...lbl, marginBottom: 0 }}>Emitente (Fornecedor) *</label>
                        {!cab.pessoa_id && (cab.emitente_cnpj || cab.emitente_nome) && (
                          <button data-arato-button="secondary" type="button"
                            title="Abre o cadastro de fornecedor com os dados da NF e da consulta de CNPJ"
                            onClick={() => setCadFornAberto(true)}
                            style={{ fontSize: 10, padding: "2px 9px", borderRadius: 6, border: "0.5px solid #111111", background: "#E8E8E8", color: "#0D0D0D", cursor: "pointer", fontWeight: 600, whiteSpace: "nowrap" }}
                          >
                            Cadastro Fornecedor
                          </button>
                        )}
                      </div>
                      {/* Dropdown customizado — nome e CNPJ em colunas separadas */}
                      <div style={{ position: "relative" }} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) { setPessoaDropOpen(false); setPessoaBusca(""); } }}>
                        <div
                          className={styles.supplierControl}
                          tabIndex={0}
                          onClick={() => { setPessoaDropOpen(o => !o); setPessoaBusca(""); }}
                          style={{ ...inp, display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", userSelect: "none" as const }}
                        >
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: cab.pessoa_id ? "var(--text-1)" : "var(--text-3)" }}>
                            {cab.pessoa_id ? (pessoas.find(p => p.id === cab.pessoa_id)?.nome ?? "Selecionar…") : "Selecionar do cadastro…"}
                          </span>
                          <span style={{ fontSize: 10, marginLeft: 6, color: "var(--text-3)", flexShrink: 0 }}>▾</span>
                        </div>
                        {pessoaDropOpen && (
                          <div style={{ position: "absolute", top: "calc(100% + 2px)", left: 0, right: 0, zIndex: 900, background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 8, boxShadow: "0 6px 24px rgba(0,0,0,0.14)", overflow: "hidden" }}>
                            <div style={{ padding: "6px 8px", borderBottom: "0.5px solid var(--border-table)" }}>
                              <input
                                autoFocus
                                placeholder="Buscar por nome ou CNPJ/CPF…"
                                value={pessoaBusca}
                                onChange={e => setPessoaBusca(e.target.value)}
                                style={{ width: "100%", border: "none", outline: "none", fontSize: 12, background: "transparent", color: "var(--text-1)", boxSizing: "border-box" as const }}
                              />
                            </div>
                            <div style={{ maxHeight: 240, overflowY: "auto" }}>
                              <div
                                onMouseDown={e => e.preventDefault()}
                                onClick={() => { onPessoaChange(""); setPessoaDropOpen(false); setPessoaBusca(""); }}
                                style={{ display: "grid", gridTemplateColumns: "1fr 160px", gap: 0, padding: "7px 10px", cursor: "pointer", fontSize: 12, color: "var(--text-3)", borderBottom: "0.5px solid var(--border-table)" }}
                              >
                                <span>— Nenhum —</span><span />
                              </div>
                              {/* Cabeçalho das colunas */}
                              <div style={{ display: "grid", gridTemplateColumns: "1fr 160px", padding: "4px 10px", background: "var(--bg-page)", borderBottom: "0.5px solid var(--border-table)" }}>
                                <span style={{ fontSize: 10, fontWeight: 700, color: "var(--text-3)", textTransform: "uppercase", letterSpacing: "0.04em" }}>Nome</span>
                                <span style={{ fontSize: 10, fontWeight: 700, color: "var(--text-3)", textTransform: "uppercase", letterSpacing: "0.04em" }}>CNPJ / CPF</span>
                              </div>
                              {pessoas
                                .filter(p => {
                                  if (!pessoaBusca) return true;
                                  const q = pessoaBusca.toLowerCase();
                                  const qDigits = q.replace(/\D/g, "");
                                  return p.nome.toLowerCase().includes(q) || (qDigits.length > 0 && (p.cpf_cnpj ?? "").replace(/\D/g, "").includes(qDigits));
                                })
                                .map(p => (
                                  <div
                                    key={p.id}
                                    onMouseDown={e => e.preventDefault()}
                                    onClick={() => { onPessoaChange(p.id); setPessoaDropOpen(false); setPessoaBusca(""); }}
                                    style={{ display: "grid", gridTemplateColumns: "1fr 160px", padding: "7px 10px", cursor: "pointer", fontSize: 12, borderBottom: "0.5px solid var(--bg-page)", background: p.id === cab.pessoa_id ? "var(--bg-tag)" : undefined }}
                                  >
                                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "var(--text-1)", fontWeight: p.id === cab.pessoa_id ? 600 : 400 }}>
                                      {p.id === cab.pessoa_id && "✓ "}{p.nome}
                                    </span>
                                    <span style={{ fontFamily: "monospace", fontSize: 11, color: "var(--text-2)", whiteSpace: "nowrap" }}>
                                      {p.cpf_cnpj ?? "—"}
                                    </span>
                                  </div>
                                ))
                              }
                              {pessoas.filter(p => {
                                if (!pessoaBusca) return true;
                                const q = pessoaBusca.toLowerCase();
                                const qDigits = q.replace(/\D/g,"");
                                return p.nome.toLowerCase().includes(q) || (qDigits.length > 0 && (p.cpf_cnpj ?? "").replace(/\D/g,"").includes(qDigits));
                              }).length === 0 && (
                                <div style={{ padding: "12px 10px", fontSize: 12, color: "var(--text-3)", textAlign: "center" }}>Nenhum resultado</div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                    <div>
                      <label data-arato-label="true" style={lbl}>Nome do emitente *</label>
                      <input value={cab.emitente_nome} onChange={e => setCab(p=>({...p,emitente_nome:e.target.value}))} style={inp} />
                    </div>
                    <div>
                      <label data-arato-label="true" style={lbl}>CNPJ do Emitente</label>
                      <input
                        value={cab.emitente_cnpj}
                        onChange={e => setCab(p => ({ ...p, emitente_cnpj: e.target.value }))}
                        onBlur={e => {
                          // Classificação automática + match de fornecedor ao sair do campo CNPJ
                          const cnpj = e.target.value;
                          const pessoaId = pessoaPorCnpj(cnpj);
                          const regra = regraDoFornecedor(regrasClass, cnpj);
                          setCab(p => ({
                            ...p,
                            pessoa_id: pessoaId || p.pessoa_id,
                            operacao_gerencial_id: p.operacao_gerencial_id || regra?.operacao_gerencial_id || "",
                          }));
                          if (regra?.operacao_gerencial_id) setSugestaoNome(regra.nome_regra || "Regra do fornecedor");
                        }}
                        placeholder="00.000.000/0001-00"
                        style={inp}
                      />
                    </div>
                    <div>
                      <label data-arato-label="true" style={lbl}>Valor Produtos (R$) *</label>
                      <input value={cab.valor_total} onChange={e => setCab(p=>({...p,valor_total:e.target.value}))} placeholder="0,00" style={inp} />
                    </div>
                  </div>





                  {/* ── Impostos adicionados ao total ── */}
                  <div data-arato-panel="true" style={{ background: "#FFFBEB", border: "0.5px solid #FCD34D", borderRadius: 10, padding: 14, marginBottom: 14 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "#92400E", marginBottom: 10 }}>
                      Impostos Adicionados ao Total
                      <span style={{ fontWeight: 400, color: "var(--text-3)", marginLeft: 8 }}>Deixe em branco se não houver</span>
                    </div>
                    <div data-arato-nf-fields="taxes" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 10 }}>
                      {([
                        ["IPI",    "valor_ipi",     "Imp. Produtos Industrializados"],
                        ["ST",     "valor_st",      "Substituição Tributária ICMS"],
                        ["FCP-ST", "valor_fcp_st",  "Fundo de Combate à Pobreza"],
                        ["DIFAL",  "valor_difal",   "Diferencial de Alíquota"],
                        ["Desconto","valor_desconto","Desconto (−)"],
                        ["ICMS Deson.","valor_icms_deson","ICMS Desonerado (−) — redução/isenção reconhecida pelo emitente, comum em exportação/armazém alfandegado"],
                      ] as [string, keyof typeof cab, string][]).map(([label, field, tooltip]) => (
                        <div key={field} title={tooltip}>
                          <label data-arato-label="true" style={{ ...lbl, color: "#92400E" }}>{label}</label>
                          <input value={String((cab as Record<string, unknown>)[field] ?? "")} onChange={e => setCab(p=>({...p,[field]:e.target.value}))} placeholder="0,00" style={{ ...inp, borderColor: "#FCD34D" }} />
                        </div>
                      ))}
                    </div>
                    {(() => {
                      const vProd   = numBR(cab.valor_total)   || 0;
                      const vIpi    = numBR(cab.valor_ipi)      || 0;
                      const vSt     = numBR(cab.valor_st)       || 0;
                      const vFcp    = numBR(cab.valor_fcp_st)   || 0;
                      const vDifal  = numBR(cab.valor_difal)    || 0;
                      const vDesc   = numBR(cab.valor_desconto) || 0;
                      const vDeson  = numBR(cab.valor_icms_deson) || 0;
                      const total   = vProd + vIpi + vSt + vFcp + vDifal - vDesc - vDeson;
                      const temExtra = vIpi + vSt + vFcp + vDifal + vDesc + vDeson > 0;
                      if (!temExtra) return null;
                      return (
                        <div style={{ marginTop: 12, paddingTop: 10, borderTop: "0.5px solid #FCD34D", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <div style={{ fontSize: 12, color: "#92400E" }}>
                            Produtos {vProd.toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}
                            {vIpi   > 0 && ` + IPI ${vIpi.toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}`}
                            {vSt    > 0 && ` + ST ${vSt.toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}`}
                            {vFcp   > 0 && ` + FCP-ST ${vFcp.toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}`}
                            {vDifal > 0 && ` + DIFAL ${vDifal.toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}`}
                            {vDesc  > 0 && ` − Desconto ${vDesc.toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}`}
                            {vDeson > 0 && ` − ICMS Deson. ${vDeson.toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}`}
                          </div>
                          <div style={{ fontSize: 15, fontWeight: 700, color: "#92400E" }}>
                            = Total {total.toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  <div data-arato-panel="true" style={{ background: "var(--bg-page)", borderRadius: 10, padding: "10px 12px", marginBottom: 10 }}>
                    <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-1)", marginBottom: 8 }}>Pagamento e Classificação</div>
                    <div data-arato-nf-fields="payment" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                      <div>
                        <label data-arato-label="true" style={lbl}>Forma de Pagamento</label>
                        <SelectField value={cab.forma_pagamento} onChange={e => setCab(p => ({ ...p, forma_pagamento: e.target.value }))} style={inp}>
                          <option value="">— selecionar —</option>
                          <option value="a_vista">À Vista</option>
                          <option value="prazo_boleto">A Prazo — Boleto</option>
                          <option value="prazo_pix">A Prazo — PIX</option>
                          <option value="prazo_debito">A Prazo — Débito em Conta</option>
                          <option value="prazo_cheque">A Prazo — Cheque</option>
                          <option value="barter">Barter (troca por grãos)</option>
                          <option value="financiamento">Financiamento</option>
                          <option value="cartao_credito">Cartão de Crédito</option>
                          <option value="outros">Outros</option>
                        </SelectField>
                        {cab.forma_pagamento === "cartao_credito" && (
                          <div style={{ marginTop: 6 }}>
                            <SelectField value={cab.cartao_id} onChange={e => setCab(p => ({ ...p, cartao_id: e.target.value }))} style={{ ...inp, borderColor: cab.cartao_id ? undefined : "#E24B4A" }}>
                              <option value="">— escolher o cartão —</option>
                              {cartoesConta.map(c => <option key={c.id} value={c.id}>{c.titular}{c.bandeira ? ` · ${c.bandeira}` : ""}{c.numero_final ? ` final ${c.numero_final}` : ""}</option>)}
                            </SelectField>
                            <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 3 }}>
                              {cartoesConta.length === 0 ? "Nenhum cartão cadastrado — Financeiro → Cartões de Crédito." : "Os títulos entram na fatura do cartão (somem do Contas a Pagar até o Pagar Fatura)."}
                            </div>
                          </div>
                        )}
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Vencimento da CP {nfCondicao === "prazo" && <span style={{ fontWeight: 400, color: "var(--text-3)" }}>(1º vencimento)</span>}</label>
                        <InputData type="date" value={cab.data_vencimento_cp} onChange={e => { setCab(p=>({...p,data_vencimento_cp:e.target.value})); setNfParcelas([]); }} style={inp} />
                      </div>
                      <div>
                        <label data-arato-label="true" style={{ ...lbl, marginBottom: 6 }}>Condição de Pagamento</label>
                        <div style={{ display: "flex", gap: 6, marginBottom: nfCondicao === "prazo" ? 10 : 0 }}>
                          {(["avista", "prazo"] as const).map(v => (
                            <button data-arato-button="toggle" key={v} onClick={() => { setNfCondicao(v); setNfParcelas([]); }}
                              style={{ padding: "5px 14px", borderRadius: 8, border: `0.5px solid ${nfCondicao === v ? "#1A4870" : "var(--border-table)"}`, background: nfCondicao === v ? "#1A4870" : "var(--bg-card)", color: nfCondicao === v ? "#fff" : "var(--text-1)", cursor: "pointer", fontSize: 12, fontWeight: 600 }}>
                              {v === "avista" ? "À Vista" : "Parcelado"}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Operação Gerencial</label>
                        <SelectBusca
                          value={cab.operacao_gerencial_id}
                          onChange={id => setCab(p => ({ ...p, operacao_gerencial_id: id }))}
                          options={reclassOps.map(o => ({ aliases:o.ids_equivalentes,value: o.id, label: `${o.classificacao ? `${o.classificacao} — ` : ""}${o.descricao}`, group: (o.classificacao ?? "").split(".").slice(0, 3).join(".") || undefined }))}
                          placeholder="— nenhuma —"
                          style={inp}
                        />
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Produtor</label>
                        <SelectField value={cab.produtor_id} onChange={e => setCab(p=>({...p, produtor_id: e.target.value, ie_produtor: ""}))} style={inp}>
                          <option value="">— selecionar —</option>
                          {wProdutores.map(p => <option key={p.id} value={p.id}>{p.nome}{p.cpf_cnpj ? ` — ${p.cpf_cnpj}` : ""}</option>)}
                        </SelectField>
                      </div>
                      {cab.produtor_id && (
                        <div>
                          <label data-arato-label="true" style={lbl}>I.E. do Produtor</label>
                          {iesProdutor.length === 0 ? (
                            <input value={cab.ie_produtor} onChange={e => setCab(p => ({ ...p, ie_produtor: e.target.value }))} style={inp} placeholder="Sem IE cadastrada — digite manualmente" />
                          ) : (
                            <SelectField value={cab.ie_produtor} onChange={e => setCab(p => ({ ...p, ie_produtor: e.target.value }))} style={inp}>
                              <option value="">— selecionar IE —</option>
                              {iesProdutor.map(ie => (
                                <option key={ie.id} value={ie.inscricao_estadual}>
                                  {ie.inscricao_estadual}{ie.estado ? ` — ${ie.estado}` : ""}{ie.municipio ? ` / ${ie.municipio}` : ""}
                                </option>
                              ))}
                            </SelectField>
                          )}
                        </div>
                      )}
                      <div>
                        <label data-arato-label="true" style={lbl}>Ano Safra *</label>
                        <SelectField value={cab.ano_safra_id} onChange={e => setCab(p=>({...p, ano_safra_id: e.target.value, ciclo_id: ""}))} style={{ ...inp, borderColor: cab.ano_safra_id ? undefined : "#E24B4A" }}>
                          <option value="">— selecionar —</option>
                          {anosSafra.map(a => <option key={a.id} value={a.id}>{a.descricao}</option>)}
                        </SelectField>
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Ciclo</label>
                        <SelectField value={cab.ciclo_id} onChange={e => setCab(p=>({...p, ciclo_id: e.target.value}))} style={inp} disabled={!cab.ano_safra_id}>
                          <option value="">— selecione o ano safra —</option>
                          {ciclosNF.map(c => <option key={c.id} value={c.id}>{c.rotulo || c.descricao || c.cultura}</option>)}
                        </SelectField>
                      </div>
                      {nfCondicao === "prazo" && (
                        <div className={styles.installments} data-arato-panel="true" style={{ background: "#F6F9FF", border: "0.5px solid #B8D4F0", borderRadius: 10, padding: "12px 14px" }}>
                          <div style={{ display: "flex", gap: 10, alignItems: "flex-end", marginBottom: nfParcelas.length > 0 ? 12 : 0 }}>
                            <div>
                              <label data-arato-label="true" style={lbl}>Nº de Parcelas</label>
                              <input type="number" min="2" max="120" value={nfQtdParcelas}
                                onChange={e => { setNfQtdParcelas(e.target.value); setNfParcelas([]); }}
                                style={{ ...inp, width: 80 }} />
                            </div>
                            <div>
                              <label data-arato-label="true" style={lbl}>Intervalo (meses)</label>
                              <SelectField value={nfFreq} onChange={e => { setNfFreq(e.target.value); setNfParcelas([]); }} style={{ ...inp, width: 120 }}>
                                <option value="1">Mensal</option>
                                <option value="2">Bimestral</option>
                                <option value="3">Trimestral</option>
                                <option value="6">Semestral</option>
                                <option value="12">Anual</option>
                              </SelectField>
                            </div>
                            <button data-arato-button="primary" onClick={gerarParcelasNf}
                              style={{ padding: "7px 16px", background: "#C9921B", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, fontSize: 12, cursor: "pointer" }}>
                              Gerar parcelas
                            </button>
                          </div>
                          {nfParcelas.length > 0 && (
                            <div>
                              <div style={{ display: "grid", gridTemplateColumns: "110px 1fr 28px", gap: 4, marginBottom: 4, paddingBottom: 4, borderBottom: "0.5px solid #C5D9EE" }}>
                                <span style={{ fontSize: 10, fontWeight: 600, color: "var(--text-3)", textTransform: "uppercase" }}>Vencimento</span>
                                <span style={{ fontSize: 10, fontWeight: 600, color: "var(--text-3)", textTransform: "uppercase" }}>Valor (R$)</span>
                                <span />
                              </div>
                              {nfParcelas.map((p, i) => (
                                <div data-arato-item-grid="true" key={i} style={{ display: "grid", gridTemplateColumns: "110px 1fr 28px", gap: 4, marginBottom: 4, alignItems: "center" }}>
                                  <InputData type="date" value={p.data}
                                    onChange={e => setNfParcelas(prev => prev.map((x, j) => j === i ? { ...x, data: e.target.value } : x))}
                                    style={{ ...inp, fontSize: 12 }} />
                                  <input type="text" value={p.valorMask}
                                    onChange={e => setNfParcelas(prev => prev.map((x, j) => j === i ? { ...x, valorMask: e.target.value } : x))}
                                    style={{ ...inp, fontSize: 12, textAlign: "right" }} />
                                  <span style={{ fontSize: 10, color: "var(--text-3)", fontWeight: 600 }}>{i + 1}/{nfParcelas.length}</span>
                                </div>
                              ))}
                              {(() => {
                                const soma = nfParcelas.reduce((s, p) => s + (parseFloat(p.valorMask.replace(/\./g, "").replace(",", ".")) || 0), 0);
                                const total = parseFloat(nfEdit?.valor_total?.toString() ?? cab.valor_total) || 0;
                                const diff  = Math.abs(soma - total);
                                return diff > 0.01 ? (
                                  <div style={{ fontSize: 11, color: "#B91C1C", marginTop: 6 }}>
                                    ⚠ Soma das parcelas ({soma.toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}) difere do total da NF ({total.toLocaleString("pt-BR",{style:"currency",currency:"BRL"})})
                                  </div>
                                ) : (
                                  <div style={{ fontSize: 11, color: "#166534", marginTop: 6 }}>
                                    ✓ Soma confere: {soma.toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}
                                  </div>
                                );
                              })()}
                            </div>
                          )}
                          {nfParcelas.length === 0 && (
                            <div style={{ fontSize: 11, color: "var(--text-3)", marginTop: 4 }}>Clique em "Gerar parcelas" para criar o cronograma editável.</div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Campos específicos por tipo */}
                  {tipo === "remessa" && (
                    <div data-arato-panel="true" style={{ background: "#E6F1FB30", border: "0.5px solid #93C5FD", borderRadius: 10, padding: 14, marginBottom: 14 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: "#0C447C", marginBottom: 6 }}>Faturamento(s) que esta remessa entrega</div>
                      {vefSaldos.length === 0 ? (
                        <div style={{ fontSize: 11, color: "#7A5200", marginBottom: 10 }}>Nenhum faturamento (Entrega Futura/VEF) com saldo a entregar deste fornecedor. Processe antes a NF de simples faturamento como &quot;Entrega Futura (VEF)&quot;.</div>
                      ) : (
                        <div style={{ display: "grid", gap: 4, marginBottom: 10 }}>
                          {vefSaldos.map(v => (
                            <label key={v.nf_id} style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 12, cursor: "pointer" }}>
                              <input type="checkbox" checked={vefSel.includes(v.nf_id)} onChange={() => setVefSel(p => p.includes(v.nf_id) ? p.filter(x => x !== v.nf_id) : [...p, v.nf_id])} style={{ marginTop: 2 }} />
                              <span>NF {v.numero ?? "—"}{v.data ? ` de ${v.data.split("-").reverse().join("/")}` : ""}
                                <span style={{ color: "var(--text-3)" }}> · falta entregar: {v.itens.map(i => `${i.descricao} ${i.saldo.toLocaleString("pt-BR")} de ${i.original.toLocaleString("pt-BR")}`).join("; ")}</span></span>
                            </label>
                          ))}
                          <div style={{ fontSize: 10, color: "var(--text-3)" }}>A remessa baixa os marcados, do mais antigo para o mais novo. Já vêm marcados os referenciados no XML da remessa (ou todos, sem referência).</div>
                        </div>
                      )}
                      <div style={{ fontSize: 12, fontWeight: 600, color: "#0C447C", marginBottom: 10 }}>Remessa — Depósito Operacional de Destino</div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Depósito de destino (onde o insumo será armazenado)</label>
                        <SelectField value={cab.deposito_destino_id} onChange={e => setCab(p=>({...p,deposito_destino_id:e.target.value}))} style={inp}>
                          <option value="">Selecionar depósito…</option>
                          {wDepositos.filter(d => !["terceiro","armazem_terceiro"].includes(d.tipo)).length > 0 && (
                            <optgroup label="Depósitos Próprios">
                              {wDepositos.filter(d => !["terceiro","armazem_terceiro"].includes(d.tipo)).map(d => (
                                <option key={d.id} value={d.id}>{d.nome}</option>
                              ))}
                            </optgroup>
                          )}
                          {wDepositos.filter(d => ["terceiro","armazem_terceiro"].includes(d.tipo)).length > 0 && (
                            <optgroup label="Depósitos de Terceiro">
                              {wDepositos.filter(d => ["terceiro","armazem_terceiro"].includes(d.tipo)).map(d => (
                                <option key={d.id} value={d.id}>{d.nome}</option>
                              ))}
                            </optgroup>
                          )}
                        </SelectField>
                      </div>
                    </div>
                  )}

                  {tipo === "vef" && (
                    <div style={{ background: "#FAEEDA50", border: "0.5px solid #F6C87A", borderRadius: 10, padding: 14, marginBottom: 14 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: "#633806", marginBottom: 6 }}>VEF — Entrega Futura</div>
                      <div style={{ fontSize: 12, color: "#7A5A12" }}>
                        Um depósito de terceiro será criado automaticamente em nome do emitente ({cab.emitente_nome || "fornecedor"}).
                        Os itens ficarão com saldo em terceiro até a NF de Remessa/Entrega ser lançada.
                      </div>
                    </div>
                  )}

                  {tipo === "custo_direto" && (
                    <div style={{ background: "#E8F5E950", border: "0.5px solid #86EFAC", borderRadius: 10, padding: 14, marginBottom: 14 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: "#1A6B3C", marginBottom: 6 }}>Apropriação Direta — sem movimentação de estoque</div>
                      <div style={{ fontSize: 12, color: "#166534" }}>
                        Cada item desta NF será apropriado diretamente a um centro de custo. Nenhum produto será lançado no estoque.
                        Ideal para NFs de mercado, energia, combustível externo (abastecimento direto de um veículo, fora da fazenda), serviços, fretes e demais despesas operacionais.
                      </div>
                    </div>
                  )}

                  {tipo === "custo_direto" && modoDireto === "combustivel" && (
                    <div data-arato-dialog-heading="true" style={{ background: "#FBF3E0", border: "0.5px solid #C9921B", borderRadius: 10, padding: 14, marginBottom: 14, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                      <div data-arato-dialog-body="true" style={{ fontSize: 12, color: "#7A5800" }}>
                        Aqui só cabe abastecimento DIRETO de um veículo (posto de terceiro). Se esta NF é uma
                        <strong> compra de combustível para o tanque/bomba da fazenda</strong>, mude para Compra Normal —
                        aí aparece o catálogo do produto e o crédito na bomba, sem exigir veículo.
                      </div>
                      <button data-arato-button="toggle"
                        onClick={() => {
                          // Preserva descrição/quantidade/valor já digitados — só troca o tipo da NF
                          // (habilita o catálogo + bomba/tanque) e a apropriação de cada item, que
                          // ainda estava marcada "direto" (sem estoque) por ter sido criada em
                          // Apropriação Direta.
                          setTipo("insumos");
                          setCab(p => ({ ...p, e_combustivel: true }));
                          setItens(prev => prev.map(it => ({ ...it, tipo_apropiacao: "estoque" })));
                        }}
                        style={{ padding: "7px 14px", borderRadius: 8, border: "none", background: "#C9921B", color: "#fff", fontWeight: 700, fontSize: 12, cursor: "pointer", whiteSpace: "nowrap" }}
                      >
                        É reposição de tanque → Mudar para Compra Normal
                      </button>
                    </div>
                  )}

                  <div style={{ marginBottom: 8 }}>
                    <label data-arato-label="true" style={lbl}>Chave de Acesso NF-e (44 dígitos)</label>
                    <input value={cab.chave_acesso} onChange={e => setCab(p=>({...p,chave_acesso:e.target.value.replace(/\D/g,"")}))} maxLength={44} placeholder="Opcional — para rastreabilidade" style={{ ...inp, fontFamily: "monospace", fontSize: 12 }} />
                  </div>

                  {/* ── Classificação Contábil / LCDPR ── */}
                  <div data-arato-panel="true" style={{ background: "var(--bg-page)", border: "0.5px solid var(--border)", borderRadius: 8, padding: "8px 12px", marginBottom: 8 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "#111111", marginBottom: 7, textTransform: "uppercase" as const, letterSpacing: "0.05em" }}>
                      Classificação Contábil / LCDPR
                    </div>
                    <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px 12px" }}>
                      <div>
                        <label data-arato-label="true" style={lbl}>Vínculo de Atividade</label>
                        <SelectField style={inp} value={cab.vinculo_atividade} onChange={e => setCab(p => ({ ...p, vinculo_atividade: e.target.value as typeof cab.vinculo_atividade }))}>
                          <option value="rural">🌱 Atividade Rural (LCDPR)</option>
                          <option value="pessoa_fisica">👤 Pessoa Física (não rural)</option>
                          <option value="investimento">🏗 Investimento / Imobilizado</option>
                          <option value="nao_tributavel">— Não Tributável</option>
                        </SelectField>
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Entidade Contábil</label>
                        <SelectField style={inp} value={cab.entidade_contabil} onChange={e => setCab(p => ({ ...p, entidade_contabil: e.target.value as "pf" | "pj" }))}>
                          <option value="pf">PF — Produtor Rural (CPF)</option>
                          <option value="pj">PJ — Pessoa Jurídica (CNPJ)</option>
                        </SelectField>
                      </div>
                    </div>
                  </div>

                  <div style={{ marginBottom: 8 }}>
                    <label data-arato-label="true" style={lbl}>Observações</label>
                    <textarea value={cab.observacao} onChange={e => setCab(p=>({...p,observacao:e.target.value}))} rows={2} style={{ ...inp, resize: "vertical" }} />
                  </div>
                </div>

                  <div data-arato-dialog-actions="true" style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                    <button data-arato-button="secondary" style={btnR} onClick={onClose}>Cancelar</button>
                    <button data-arato-button="toggle" style={btnV} onClick={async () => {
                      // Em modo de visualização (NF processada), só navega — não tenta
                      // salvar (salvarRascunho() bloquearia com o guard de "já processada").
                      if (viewOnly) { setEtapa("itens"); return; }
                      // Apropriação Direta: a Operação Gerencial decide como cada item vai
                      // ser lançado (combustível → frota; manutenção → rateio por frota;
                      // outra → só CC) — sem ela escolhida ainda não dá pra montar a tela
                      // de itens direito, então trava aqui em vez de só no processamento.
                      if (tipo === "custo_direto" && !cab.operacao_gerencial_id && !sugestaoNome) {
                        setErr("Selecione uma Operação Gerencial antes de continuar para os itens — ela determina se cada item vai pedir veículo (combustível), rateio por frota (manutenção) ou centro de custo.");
                        return;
                      }
                      setErr("");
                      const nf = await salvarRascunho();
                      if (!nf) return;
                      await trazerItensDoPedido();
                      setEtapa("itens");
                    }}>
                      {viewOnly ? "Ver Itens →" : "Próximo: Itens →"}
                    </button>
                  </div>
                </>
              )}

              {/* ─── ETAPA 3: ITENS ──────────────────────────── */}
              {etapa === "itens" && (
                <>
                <div style={lockStyle}>
                  {/* Banner de re-sync para NFs do SIEG sem itens */}
                  {itens.length === 0 && nfEdit?.origem === "sieg" && nfEdit?.chave_acesso && (
                    <div style={{ background: "#FFF8E6", border: "0.5px solid #F0C040", borderRadius: 8, padding: "10px 14px", marginBottom: 14, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 13, color: "#7A5500" }}>
                        ⚠ Esta NF foi importada sem itens (possível contingência ou XML incompleto no SIEG).
                      </span>
                      <button data-arato-button="toggle"
                        onClick={resyncWizard}
                        disabled={wizardResyncando}
                        style={{ padding: "5px 14px", borderRadius: 7, border: "0.5px solid #C9921B", background: wizardResyncando ? "#f5e0a0" : "#FBF3E0", color: "#7A5500", fontSize: 12, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" }}
                      >
                        {wizardResyncando ? "Re-sincronizando…" : "🔄 Re-sincronizar do SIEG"}
                      </button>
                    </div>
                  )}
                  {/* Banner: XML carregado mas nenhum <det> encontrado */}
                  {xmlSemItens && (
                    <div style={{ background: "#FCEBEB", border: "0.5px solid #E24B4A50", borderRadius: 8, padding: "10px 14px", marginBottom: 14 }}>
                      <div style={{ fontSize: 13, color: "#791F1F", fontWeight: 600, marginBottom: 4 }}>
                        ⚠ O XML foi lido mas nenhum item ({"<det>"}) foi encontrado
                      </div>
                      <div style={{ fontSize: 12, color: "#791F1F" }}>
                        Isso pode ocorrer por encoding inválido, XML compactado ou NF-e de serviço (sem linha de produtos).
                        Tente: (1) voltar ao Cabeçalho e recarregar o XML, (2) adicionar os itens manualmente abaixo, ou
                        (3) buscar via Chave de Acesso no Cabeçalho.
                      </div>
                    </div>
                  )}
                  {/* Banner: itens zerados vindo de qualquer origem (apenas 1 item vazio gerado por padrão) */}
                  {!xmlSemItens && itens.length === 1 && !itens[0].descricao_nf && itens[0].valor_total === 0 && nfEdit?.chave_acesso && nfEdit?.chave_acesso.replace(/\D/g,"").length === 44 && (
                    <div style={{ background: "#FFF8E6", border: "0.5px solid #F0C040", borderRadius: 8, padding: "10px 14px", marginBottom: 14, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 13, color: "#7A5500" }}>
                        Nenhum item carregado. Volte ao Cabeçalho e importe o XML ou busque via Leitor de Chave.
                      </span>
                      {nfEdit?.origem === "sieg" && (
                        <button data-arato-button="toggle" onClick={resyncWizard} disabled={wizardResyncando}
                          style={{ padding: "5px 14px", borderRadius: 7, border: "0.5px solid #C9921B", background: wizardResyncando ? "#f5e0a0" : "#FBF3E0", color: "#7A5500", fontSize: 12, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" }}>
                          {wizardResyncando ? "Re-sincronizando…" : "🔄 Re-sincronizar do SIEG"}
                        </button>
                      )}
                    </div>
                  )}
                  {avisoRegras && !viewOnly && (
                    <div style={{ background: "#D5E8F5", border: "0.5px solid #1A487040", borderRadius: 8, padding: "8px 14px", marginBottom: 14, fontSize: 12, color: "#0B2D50" }}>
                      {avisoRegras}
                    </div>
                  )}
                  {avisoPedidoItens && !viewOnly && (
                    <div style={{ background: "#D5E8F5", border: "0.5px solid #1A487040", borderRadius: 8, padding: "8px 14px", marginBottom: 14, fontSize: 12, color: "#0B2D50" }}>
                      {avisoPedidoItens}
                    </div>
                  )}
                  {/* Cabeçalho da etapa */}
                  <div data-arato-dialog-heading="true" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
                    <div data-arato-dialog-body="true">
                      <span style={{ fontSize: 14, fontWeight: 600, color: "var(--text-1)" }}>
                        {tipo === "insumos"      ? "Associação de produtos" :
                         tipo === "custo_direto" ? "Itens — Apropriação Direta" :
                         tipo === "imobilizado"  ? "Itens — Máquinas e Equipamentos" :
                         tipo === "vef"          ? "Itens da VEF"           : "Itens da remessa"}
                      </span>
                      {tipo === "insumos" && (
                        <div style={{ fontSize: 12, color: "var(--text-2)", marginTop: 2 }}>
                          Associe cada item da NF ao insumo correspondente no catálogo. Sem centro de custo aqui — a apropriação de custo é no consumo do estoque, não na compra. Item que não é produto de estoque (frete, taxa, serviço) use o tipo de entrada "Apropriação Direta".
                        </div>
                      )}
                      {tipo === "custo_direto" && (
                        <div style={{ fontSize: 12, color: "var(--text-2)", marginTop: 2 }}>
                          Atribua cada item a um centro de custo. Nenhum insumo será lançado no estoque.
                        </div>
                      )}
                    </div>
                    <button data-arato-button="secondary"
                      onClick={() => setItens(p => [...p, { ...ITEM_VAZIO(), tipo_apropiacao: tipoAprpDefault(tipo) }])}
                      style={{ padding: "6px 14px", border: "0.5px solid #1A5C38", borderRadius: 8, background: "transparent", cursor: "pointer", fontSize: 12, color: "#1A5C38", fontWeight: 600 }}
                    >
                      + Item
                    </button>
                  </div>

                  {/* Centro de custo do lançamento (CP) — fica aqui, junto dos itens, pra dar
                      pra julgar se é apropriação direta vendo o que a NF traz. É só uma tag
                      financeira do pagamento (relatório de caixa por CC); itens de estoque
                      nunca levam CC. Sempre ativo — sem checkbox. */}
                  {tipo !== "insumos" && (
                    <div style={{ marginBottom: 16 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-1)", marginBottom: 8, display: "flex", alignItems: "center", gap: 10 }}>
                        Centro de custo do lançamento
                      </div>
                    <div data-arato-panel="true" style={{ background: "#F6F9FF", border: "0.5px solid #B8D4F0", borderRadius: 10, padding: "12px 14px" }}>
                      <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                        <div>
                          <label data-arato-label="true" style={{ ...lbl, marginBottom: 3 }}>Centro de Custo{sugestaoNome && <span style={{ marginLeft: 6, fontSize: 10, background: "#DCFCE7", color: "#166534", padding: "1px 7px", borderRadius: 10, fontWeight: 600 }}>✦ {sugestaoNome}</span>}</label>
                          <SelectField value={cab.centro_custo_id} onChange={e => { setSugestaoNome(null); setCab(p=>({...p,centro_custo_id:e.target.value})); setCcGlobalMaquinaId(""); }} style={inp}>
                            <option value="">— selecionar CC —</option>
                            {ccOpts.filter(c => !ccOpts.some(x => x.parent_id === c.id)).map(c => <option key={c.id} value={c.id}>{c.manutencao_maquinas ? "🔧 " : ""}{c.codigo ? `${c.codigo} — ` : ""}{c.nome}</option>)}
                          </SelectField>
                        </div>
                        {ccManutencao(cab.centro_custo_id) && (
                          <div>
                            <label data-arato-label="true" style={lbl}>Máquina (manutenção)</label>
                            <SelectField value={ccGlobalMaquinaId} onChange={e => setCcGlobalMaquinaId(e.target.value)} style={{ ...inp, background: "#FBF0D8", border: "0.5px solid #F6C87A" }}>
                              <option value="">🔧 Selecionar máquina</option>
                              {maquinas.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}
                            </SelectField>
                          </div>
                        )}
                      </div>
                      {/* Aplica o CC escolhido aqui a todos os itens de uma vez — evita
                          repetir a mesma seleção item a item quando a NF inteira (ex: NF de
                          mercado com 20+ itens) vai pro mesmo centro de custo. Item a item
                          continua disponível pra quando algum item precisa de um CC diferente. */}
                      {cab.centro_custo_id && itens.some(i => i.descricao_nf.trim()) && (
                        <button data-arato-button="secondary"
                          onClick={() => setItens(prev => prev.map(it => it.descricao_nf.trim() ? { ...it, centro_custo_id: cab.centro_custo_id, maquina_id: ccGlobalMaquinaId || it.maquina_id } : it))}
                          style={{ marginTop: 10, padding: "6px 12px", border: "0.5px solid #1A4870", borderRadius: 6, background: "#fff", color: "#1A4870", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                          ↓ Aplicar este centro de custo a todos os itens
                        </button>
                      )}
                    </div>
                    </div>
                  )}

                  {/* Rateio por frota para todos os itens de uma vez (mesma ideia do "aplicar centro de custo a todos") */}
                  {tipo === "custo_direto" && modoDireto === "manutencao" && itens.some(i => i.descricao_nf.trim()) && (() => {
                    const totalPct = rateioGlobal.reduce((s2, r) => s2 + (r.percentual || 0), 0);
                    const ok = rateioGlobal.length > 0 && rateioGlobal.every(r => r.maquina_id) && Math.abs(totalPct - 100) < 0.01;
                    return (
                      <div style={{ padding: "10px 14px", background: "#FBF0D8", border: "0.5px solid #F6C87A", borderRadius: 10, marginBottom: 12 }}>
                        <div style={{ fontSize: 12, fontWeight: 600, color: "#7A5A12", marginBottom: 6 }}>🔧 Máquina(s) para todos os itens — monte o rateio uma vez e aplique a todos</div>
                        {rateioGlobal.map((r, idx) => (
                          <div key={idx} style={{ display: "flex", gap: 8, marginBottom: 4, alignItems: "center" }}>
                            <SelectField value={r.maquina_id} onChange={e => setRateioGlobal(g => g.map((x, i) => i === idx ? { ...x, maquina_id: e.target.value } : x))} style={{ ...inp, fontSize: 12, flex: 1, background: "#fff" }}>
                              <option value="">— máquina —</option>
                              {maquinas.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}
                            </SelectField>
                            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                              <InputNumerico decimais={1} value={r.percentual || ""} onChange={v => setRateioGlobal(g => g.map((x, i) => i === idx ? { ...x, percentual: parseFloat(v) || 0 } : x))} style={{ ...inp, fontSize: 12, width: 70, background: "#fff" }} />
                              <span style={{ fontSize: 11, color: "#7A5A12" }}>%</span>
                            </div>
                            <button data-arato-button="icon" onClick={() => setRateioGlobal(g => g.filter((_, i) => i !== idx))} style={{ background: "none", border: "none", cursor: "pointer", color: "#E24B4A", fontSize: 14, lineHeight: 1 }}>×</button>
                          </div>
                        ))}
                        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                          <button data-arato-button="secondary" onClick={() => setRateioGlobal(g => [...g, { maquina_id: "", percentual: g.length === 0 ? 100 : 0 }])} style={{ fontSize: 11, padding: "4px 10px", borderRadius: 6, border: "0.5px solid #F6C87A", background: "#fff", cursor: "pointer", color: "#7A5A12" }}>+ Adicionar máquina</button>
                          {rateioGlobal.length > 0 && (
                            <span style={{ fontSize: 11, fontWeight: 600, color: ok ? "#166534" : "#B91C1C" }}>Total: {totalPct.toFixed(1)}%{!ok ? " — escolha as máquinas e some 100%" : ""}</span>
                          )}
                          {rateioGlobal.length > 0 && (
                            <button data-arato-button="secondary" disabled={!ok}
                              onClick={() => setItens(prev => prev.map(it => it.descricao_nf.trim() ? { ...it, maquinas_rateio: rateioGlobal.map(r => ({ ...r })) } : it))}
                              style={{ padding: "5px 12px", border: "0.5px solid #1A4870", borderRadius: 6, background: ok ? "#fff" : "#F4F6FA", color: ok ? "#1A4870" : "#888", fontSize: 12, fontWeight: 600, cursor: ok ? "pointer" : "not-allowed" }}>
                              ↓ Aplicar a todos os itens
                            </button>
                          )}
                        </div>
                        <div style={{ fontSize: 11, color: "#7A5A12", marginTop: 4 }}>Substitui o rateio de cada item; depois dá para ajustar item a item abaixo.</div>
                      </div>
                    );
                  })()}

                  {/* Grid de itens */}
                  <div style={{ border: "0.5px solid var(--border-table)", borderRadius: 10, overflow: "hidden", marginBottom: 16 }}>
                    {/* Cabeçalho */}
                    <div style={{
                      display: "grid",
                      gridTemplateColumns: tipo === "insumos"
                        ? "3fr 68px 90px 90px 110px 180px 28px"
                        : tipo === "custo_direto" || tipo === "imobilizado"
                        ? "2fr 80px 90px 100px 110px 1.5fr 32px"
                        : "2fr 80px 90px 100px 110px 1.5fr 90px 32px",
                      gap: 0, background: "var(--bg-page)", borderBottom: "0.5px solid var(--border-table)"
                    }}>
                      {(tipo === "insumos"
                        ? ["Descrição NF / Catálogo", "Un. NF", "Qtd NF", "Vl. Unit.", "Vl. Total", "Conversão de Unidade", ""]
                        : tipo === "custo_direto"
                        ? ["Descrição", "Unidade", "Quantidade", "Vl. Unit.", "Vl. Total", "Centro de Custo", ""]
                        : tipo === "imobilizado"
                        ? ["Descrição", "Unidade", "Quantidade", "Vl. Unit.", "Vl. Total", "Máquina / Equipamento (cadastro)", ""]
                        : ["Descrição", "Unidade", "Quantidade", "Vl. Unit.", "Vl. Total", "Centro Custo", "Apropriação", ""]
                      ).map((h, i) => (
                        <div key={i} style={{ padding: "7px 10px", fontSize: 10, fontWeight: 600, color: "var(--text-2)" }}>{h}</div>
                      ))}
                    </div>

                    {/* Linhas */}
                    {itens.map((it) => {
                      const conv      = getConversao(it.conversao_key);
                      const temConv   = !!conv;
                      const autoConv  = conv?.tipo === "auto";
                      const manualConv = conv?.tipo === "manual";
                      const insumoDoItem = insumos.find(i => i.id === it.insumo_id);
                      const labelParaEfetivo = it.conversao_key === "livre" ? (insumoDoItem?.unidade ?? "destino") : (conv?.labelPara ?? "");
                      // Conversões disponíveis para a unidade NF deste item
                      const convOptions = TABELA_CONVERSAO.filter(
                        c => canonUnidade(it.unidade_nf) === c.de
                      );
                      return (
                      <div key={it.key} style={{ borderBottom: "0.5px solid #F0F2F7" }}>
                        <div data-arato-item-grid="true" style={{
                          display: "grid",
                          gridTemplateColumns: tipo === "insumos"
                            ? "3fr 68px 90px 90px 110px 180px 28px"
                            : tipo === "custo_direto" || tipo === "imobilizado"
                            ? "2fr 80px 90px 100px 110px 1.5fr 32px"
                            : "2fr 80px 90px 100px 110px 1.5fr 90px 32px",
                          gap: 0, alignItems: "start"
                        }}>
                        {tipo === "insumos" ? (
                          <>
                            {/* Col 1 — Descrição NF + seletor de catálogo/CC integrado */}
                            <div style={{ padding: "7px 8px", display: "flex", flexDirection: "column", gap: 3 }}>
                              <input
                                value={it.descricao_nf}
                                onChange={e => setItem(it.key, { descricao_nf: e.target.value, pa_nome: undefined, pa_auto: false, principio_ativo_id: "", nome_comercial_ref: "" })}
                                placeholder="Descrição na NF"
                                style={{ ...inp, fontSize: 12, padding: "5px 8px" }}
                              />
                              {it.icms_retido && (
                                <div title={`CST/CSOSN ${it.cst_icms}${it.valor_icms_st ? ` · ICMS-ST na NF: ${it.valor_icms_st.toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}` : ""}`}
                                  style={{ fontSize: 10, display: "inline-flex", alignItems: "center", gap: 4, alignSelf: "flex-start", background: "#FEF3C7", color: "#92400E", padding: "1px 6px", borderRadius: 4, fontWeight: 600 }}>
                                  ICMS retido (ST) — CST {it.cst_icms}
                                </div>
                              )}
                              {it.pa_auto && it.pa_nome ? (
                                <div style={{ fontSize: 10, display: "flex", alignItems: "center", gap: 4, color: "#111111" }}>
                                  <span style={{ background: "#E8E8E8", padding: "1px 5px", borderRadius: 3, fontWeight: 600 }}>PA</span>
                                  <strong>{it.pa_nome}</strong>
                                  <span style={{ color: "#666" }}>← {it.nome_comercial_ref}</span>
                                </div>
                              ) : (
                                /* Item de estoque: só insumo do catálogo — sem centro de custo
                                   (a apropriação de custo é no consumo, não na compra). */
                                <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                                  <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                                    {/* Seletor com busca por texto (digite parte do nome) — catálogo grande ficava difícil de achar */}
                                    <SelectBusca value={it.insumo_id} placeholder="— catálogo —" onChange={nid => {
                                        const ins = insumos.find(i => i.id === nid);
                                        const autoLotes = ins?.categoria === "semente" && it.lotes_semente.length === 0
                                          ? [{ numero: "", quantidade_kg: undefined }]
                                          : it.lotes_semente;
                                        const linhas = linhasPedidoDoProduto(nid);
                                        // Reavalia a conversão ao (re)escolher o insumo — uma conversão auto-detectada
                                        // na importação (baseada só na unidade da NF, sem saber ainda qual catálogo
                                        // seria escolhido) pode não fazer sentido pro insumo selecionado agora. Ex:
                                        // NF em "L" bate com a regra "L→mL" e multiplica ×1000 mesmo quando o insumo
                                        // do catálogo também é "L" — sem conversão nenhuma sendo necessária de verdade.
                                        let patchConv: Partial<typeof it> = {};
                                        if (ins) {
                                          if (canonUnidade(it.unidade_nf) === canonUnidade(ins.unidade)) {
                                            // Mesma unidade dos dois lados — nunca deveria converter.
                                            patchConv = { conversao_key: "", quantidade: it.qtd_nf, fator_conversao: 1 };
                                          } else {
                                            // Unidades diferentes de verdade — só aplica automática se existir o
                                            // par exato (NF → catálogo); senão deixa sem conversão e o alerta
                                            // de unidade divergente orienta o usuário a escolher manualmente.
                                            const parExato = TABELA_CONVERSAO.find(
                                              c => c.tipo === "auto" && c.de === canonUnidade(it.unidade_nf) && c.para === canonUnidade(ins.unidade)
                                            );
                                            patchConv = parExato && parExato.fator
                                              ? { conversao_key: parExato.key, quantidade: it.qtd_nf * parExato.fator, fator_conversao: parExato.fator }
                                              : { conversao_key: "", quantidade: it.qtd_nf, fator_conversao: 1 };
                                          }
                                        }
                                        setItem(it.key, { insumo_id: nid, lotes_semente: autoLotes, pedido_item_id: linhas.length === 1 ? linhas[0].id : "", ...patchConv });
                                      }} style={{ ...inp, fontSize: 11, padding: "4px 8px", flex: 1 }}
                                      options={opcoesInsumoDoItem(it.key, it.insumo_id)} />
                                    <button data-arato-button="icon"
                                      onClick={() => abrirNovoInsumo(it.key, it.descricao_nf)}
                                      title="Cadastrar novo produto"
                                      style={{ flexShrink: 0, width: 22, height: 22, borderRadius: 5, border: "0.5px solid #C9921B", background: "#FBF0D8", color: "#7A5A12", cursor: "pointer", fontSize: 14, lineHeight: 1, padding: 0, fontWeight: 700 }}
                                    >+</button>
                                  </div>
                                  {it.insumo_id && linhasPedidoDoProduto(it.insumo_id).length > 1 && (
                                    <SelectField value={it.pedido_item_id} onChange={e => setItem(it.key, { pedido_item_id: e.target.value })}
                                      style={{ ...inp, fontSize: 10, padding: "3px 6px", background: it.pedido_item_id ? "#FFF8E6" : "#FEE2E2", border: `0.5px solid ${it.pedido_item_id ? "#F6C87A" : "#FCA5A5"}` }}>
                                      <option value="">⚠ qual linha do pedido?</option>
                                      {linhasPedidoDoProduto(it.insumo_id).map(pi => (
                                        <option key={pi.id} value={pi.id}>{pi.quantidade.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} {pi.unidade} (saldo {Math.max(0, pi.quantidade - (pi.qtd_cancelada ?? 0) - (pi.qtd_entregue ?? 0)).toLocaleString("pt-BR", { maximumFractionDigits: 3 })})</option>
                                      ))}
                                    </SelectField>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Col 2 — Un. NF (somente leitura quando há conversão) */}
                            <div style={{ padding: "7px 6px" }}>
                              <input
                                value={it.unidade_nf}
                                readOnly={temConv}
                                onChange={e => !temConv && setItem(it.key, { unidade_nf: e.target.value, conversao_key: "" })}
                                placeholder="UN"
                                style={{ ...inp, fontSize: 11, padding: "5px 6px", background: temConv ? "var(--bg-page)" : undefined, color: temConv ? "var(--text-3)" : undefined }}
                              />
                            </div>

                            {/* Col 4 — Qtd NF (travada quando há conversão) */}
                            <div style={{ padding: "7px 6px" }}>
                              {temConv ? (
                                <div style={{ padding: "5px 8px", fontSize: 12, color: "var(--text-3)", background: "var(--bg-page)", borderRadius: 8, border: "0.5px solid var(--border-table)", textAlign: "right" }}>
                                  {it.qtd_nf.toLocaleString("pt-BR", { maximumFractionDigits: 3 })}
                                </div>
                              ) : (
                                <InputNumerico decimais={3} value={it.qtd_nf || ""} onChange={v => setItem(it.key, { qtd_nf: parseFloat(v)||0 })} style={{ ...inp, fontSize: 12, padding: "5px 8px" }} />
                              )}
                            </div>

                            {/* Col 5 — Vl. Unit. NF (travado quando há conversão) */}
                            <div style={{ padding: "7px 6px" }}>
                              {temConv ? (
                                <div style={{ padding: "5px 8px", fontSize: 12, color: "var(--text-3)", background: "var(--bg-page)", borderRadius: 8, border: "0.5px solid var(--border-table)", textAlign: "right" }}>
                                  {fmtUnit(it.vunit_nf)}
                                </div>
                              ) : (
                                <InputNumerico decimais={5} value={it.vunit_nf || ""} onChange={v => { const n = parseFloat(v) || 0; setItem(it.key, { vunit_nf: n, valor_unitario: n }); }} style={{ ...inp, fontSize: 12, padding: "5px 8px" }} />
                              )}
                            </div>

                            {/* Col 6 — Vl. Total */}
                            <div style={{ padding: "7px 8px", fontSize: 12, fontWeight: 600, color: "var(--text-1)", paddingTop: 11 }}>
                              {fmtBRL(it.valor_total)}
                            </div>

                            {/* Col 7 — Conversão */}
                            <div style={{ padding: "7px 8px", display: "flex", flexDirection: "column", gap: 4 }}>
                              {it.tipo_apropiacao !== "direto" && (
                                <>
                                  {/* Select de conversão */}
                                  <SelectField
                                    value={it.conversao_key}
                                    onChange={e => setItem(it.key, { conversao_key: e.target.value })}
                                    style={{ ...inp, fontSize: 11, padding: "4px 7px",
                                      background: temConv ? (autoConv ? "#EAF5D5" : "#FFF8E6") : undefined,
                                      color: temConv ? (autoConv ? "#1A5C38" : "#7A5A12") : "var(--text-2)",
                                      border: temConv ? `0.5px solid ${autoConv ? "#B4E2A0" : "#F6C87A"}` : undefined,
                                    }}
                                  >
                                    <option value="">— sem conversão —</option>
                                    {convOptions.length > 0
                                      ? convOptions.map(c => <option key={c.key} value={c.key}>{c.labelSelect}</option>)
                                      : TABELA_CONVERSAO.map(c => <option key={c.key} value={c.key}>{c.labelSelect}</option>)
                                    }
                                    <option value="livre">Conversão manual (livre)</option>
                                  </SelectField>

                                  {/* AUTO: mostra resultado calculado */}
                                  {autoConv && conv && (
                                    <div style={{ fontSize: 11, color: "#1A5C38", background: "#EAF5D5", borderRadius: 6, padding: "3px 8px", fontWeight: 600 }}>
                                      = {it.quantidade.toLocaleString("pt-BR", { maximumFractionDigits: 4 })} {conv.labelPara}
                                    </div>
                                  )}

                                  {/* MANUAL: campo para qtd total na unidade destino */}
                                  {manualConv && conv && (
                                    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                                      <InputNumerico
                                        decimais={3}
                                        value={it.quantidade || ""}
                                        onChange={v => setItem(it.key, { quantidade: parseFloat(v)||0 })}
                                        placeholder={`Total em ${labelParaEfetivo}`}
                                        style={{ ...inp, fontSize: 11, padding: "4px 7px", flex: 1 }}
                                      />
                                      <span style={{ fontSize: 11, color: "var(--text-2)", whiteSpace: "nowrap" }}>{labelParaEfetivo}</span>
                                    </div>
                                  )}

                                  {/* Alerta: unidade que vai pro estoque não bate com a do cadastro */}
                                  {(() => {
                                    if (!insumoDoItem || it.conversao_key === "livre") return null;
                                    const unidadeEfetiva = conv ? conv.para : it.unidade_nf;
                                    if (canonUnidade(unidadeEfetiva) === canonUnidade(insumoDoItem.unidade)) return null;
                                    return (
                                      <div style={{ fontSize: 10, color: "#B91C1C", background: "#FEE2E2", borderRadius: 6, padding: "3px 8px", fontWeight: 600 }}>
                                        ⚠ NF em {unidadeEfetiva || "—"} ≠ cadastro em {insumoDoItem.unidade}
                                      </div>
                                    );
                                  })()}
                                </>
                              )}
                            </div>
                          </>
                        ) : tipo === "imobilizado" ? (
                          <>
                            <div style={{ padding: "6px 8px" }}>
                              <input value={it.descricao_nf} onChange={e => setItem(it.key, { descricao_nf: e.target.value })} placeholder="Descrição" style={{ ...inp, fontSize: 12, padding: "5px 8px" }} />
                            </div>
                            <div style={{ padding: "6px 8px" }}>
                              <input value={it.unidade_nf} onChange={e => setItem(it.key, { unidade_nf: e.target.value })} placeholder="UN" style={{ ...inp, fontSize: 12, padding: "5px 8px" }} />
                            </div>
                            <div style={{ padding: "6px 8px" }}>
                              <InputNumerico decimais={3} value={it.quantidade || ""} onChange={v => setItem(it.key, { quantidade: parseFloat(v)||0, qtd_nf: parseFloat(v)||0 })} style={{ ...inp, fontSize: 12, padding: "5px 8px" }} />
                            </div>
                            <div style={{ padding: "6px 8px" }}>
                              <InputNumerico decimais={5} value={it.valor_unitario || ""} onChange={v => { const n = parseFloat(v) || 0; setItem(it.key, { valor_unitario: n, vunit_nf: n }); }} style={{ ...inp, fontSize: 12, padding: "5px 8px" }} />
                            </div>
                            <div style={{ padding: "6px 8px", fontSize: 12, fontWeight: 600, color: "var(--text-1)" }}>
                              {fmtBRL(it.valor_total)}
                            </div>
                            <div style={{ padding: "6px 8px" }}>
                              {/* Máquina do cadastro: nova (criada ao processar, com a descrição do item, NF, data e valor de
                                  aquisição), uma já cadastrada (recebe NF/data/valor de aquisição) ou nenhuma */}
                              <SelectBusca value={it.maquina_id} onChange={v => setItem(it.key, { maquina_id: v })}
                                placeholder="— não vincular —"
                                style={{ ...inp, fontSize: 12, padding: "5px 8px", background: it.maquina_id === "__nova__" ? "#EDE9FB" : undefined }}
                                options={[
                                  { value: "__nova__", label: "➕ Cadastrar nova máquina com este item" },
                                  { value: "", label: "— não vincular a máquina —" },
                                  ...maquinas.map(m => ({ value: m.id, label: `${m.nome}${m.placa ? ` · ${m.placa}` : ""}${m.patrimonio ? ` · Pat. ${m.patrimonio}` : ""}` })),
                                ]} />
                            </div>
                          </>
                        ) : tipo === "custo_direto" ? (
                          <>
                            <div style={{ padding: "6px 8px" }}>
                              <input value={it.descricao_nf} onChange={e => setItem(it.key, { descricao_nf: e.target.value })} placeholder="Descrição" style={{ ...inp, fontSize: 12, padding: "5px 8px" }} />
                            </div>
                            <div style={{ padding: "6px 8px" }}>
                              <input value={it.unidade_nf} onChange={e => setItem(it.key, { unidade_nf: e.target.value })} placeholder="UN" style={{ ...inp, fontSize: 12, padding: "5px 8px" }} />
                            </div>
                            <div style={{ padding: "6px 8px" }}>
                              <InputNumerico decimais={3} value={it.quantidade || ""} onChange={v => setItem(it.key, { quantidade: parseFloat(v)||0, qtd_nf: parseFloat(v)||0 })} style={{ ...inp, fontSize: 12, padding: "5px 8px" }} />
                            </div>
                            <div style={{ padding: "6px 8px" }}>
                              <InputNumerico decimais={5} value={it.valor_unitario || ""} onChange={v => { const n = parseFloat(v) || 0; setItem(it.key, { valor_unitario: n, vunit_nf: n }); }} style={{ ...inp, fontSize: 12, padding: "5px 8px" }} />
                            </div>
                            <div style={{ padding: "6px 8px", fontSize: 12, fontWeight: 600, color: "var(--text-1)" }}>
                              {fmtBRL(it.valor_total)}
                            </div>
                            <div style={{ padding: "6px 8px" }}>
                              {/* A Operação Gerencial (escolhida no cabeçalho) já diz o que este
                                  item precisa: combustível pede só o veículo, manutenção permite
                                  ratear entre várias máquinas, qualquer outra OG pede só o CC —
                                  sem alternar manualmente, sem repetir a mesma classificação da
                                  OG dentro de cada item. */}
                              {modoDireto === "combustivel" ? (
                                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                  <SelectField value={it.veiculo_id ? `v:${it.veiculo_id}` : it.maquina_id ? `m:${it.maquina_id}` : ""}
                                    onChange={e => { const v = e.target.value; setItem(it.key, { maquina_id: v.startsWith("m:") ? v.slice(2) : "", veiculo_id: v.startsWith("v:") ? v.slice(2) : "" }); }}
                                    style={{ ...inp, fontSize: 12, padding: "5px 8px", background: "#FFF8E8" }}>
                                    <option value="">⛽ Máquina ou veículo que abasteceu —</option>
                                    {(veiculosAbast.length ? veiculosAbast : maquinas.map(m => ({ ref: `m:${m.id}`, label: m.nome } as VeiculoUnificado))).map(v => <option key={v.ref} value={v.ref}>{v.label}</option>)}
                                  </SelectField>
                                  <SelectField value={it.produtor_id ? `p:${it.produtor_id}` : it.funcionario_id ? `f:${it.funcionario_id}` : ""}
                                    onChange={e => { const v = e.target.value; setItem(it.key, { funcionario_id: v.startsWith("f:") ? v.slice(2) : "", produtor_id: v.startsWith("p:") ? v.slice(2) : "" }); }}
                                    style={{ ...inp, fontSize: 12, padding: "5px 8px", background: "#FFF8E8" }}>
                                    <option value="">👤 Quem abasteceu (motorista, operador ou produtor) —</option>
                                    {motoristas.length > 0 && <optgroup label="Funcionários">{motoristas.map(f => <option key={f.id} value={`f:${f.id}`}>{f.nome}</option>)}</optgroup>}
                                    {produtoresAbast.length > 0 && <optgroup label="Produtores">{produtoresAbast.map(p => <option key={p.id} value={`p:${p.id}`}>{p.nome}</option>)}</optgroup>}
                                  </SelectField>
                                  {/* Data, tipo de combustível, valor/L e valor total já vêm da NF —
                                      só falta o hodômetro/horímetro pra alimentar o histórico de
                                      abastecimento do veículo (mesmo registro que o abastecimento
                                      pela bomba em Estoque já cria). */}
                                  <InputNumerico decimais={1} value={it.horimetro || ""} onChange={v => setItem(it.key, { horimetro: parseFloat(v) || 0 })} placeholder={it.veiculo_id ? "Hodômetro (km)" : "Hodômetro/Horímetro"} style={{ ...inp, fontSize: 11, padding: "4px 8px", background: "#FFF0E0", border: "0.5px solid #F0B060" }} />
                                </div>
                              ) : modoDireto === "manutencao" ? (
                                <span style={{ fontSize: 11, color: "var(--text-3)" }}>🔧 Rateio por frota abaixo ↓</span>
                              ) : (
                                <SelectField value={it.centro_custo_id} onChange={e => setItem(it.key, { centro_custo_id: e.target.value })} style={{ ...inp, fontSize: 12, padding: "5px 8px" }}>
                                  <option value="">— selecionar CC —</option>
                                  {ccOpts.map(c => <option key={c.id} value={c.id}>{c.codigo ? `${c.codigo} ` : ""}{c.nome}</option>)}
                                </SelectField>
                              )}
                            </div>
                          </>
                        ) : (
                          <>
                            <div style={{ padding: "6px 8px", display: "flex", flexDirection: "column", gap: 3 }}>
                              <input value={it.descricao_nf} onChange={e => setItem(it.key, { descricao_nf: e.target.value })} placeholder="Descrição" style={{ ...inp, fontSize: 12, padding: "5px 8px" }} />
                              {/* Apropriação "Estoque" fora do fluxo tipo "insumos" (ex: Peças/
                                  Manutenção que entra em estoque em vez de ir direto pra uma
                                  máquina) também precisa associar um insumo do catálogo — sem
                                  isso o processamento bloqueia com erro mas não existia campo
                                  nenhum aqui pra resolver. Mesmo padrão simplificado do seletor
                                  da aba Insumos (catálogo + criar novo), sem a lógica de
                                  princípio ativo/lote de semente que só se aplica lá. */}
                              {it.tipo_apropiacao === "estoque" && (
                                <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                                  <SelectBusca value={it.insumo_id} placeholder="— catálogo —" onChange={v => setItem(it.key, { insumo_id: v })}
                                    style={{ ...inp, fontSize: 11, padding: "4px 8px", flex: 1, borderColor: it.insumo_id ? undefined : "#F6C87A" }}
                                    options={opcoesInsumoDoItem(it.key, it.insumo_id)} />
                                  <button data-arato-button="icon"
                                    onClick={() => abrirNovoInsumo(it.key, it.descricao_nf)}
                                    title="Cadastrar novo produto"
                                    style={{ flexShrink: 0, width: 22, height: 22, borderRadius: 5, border: "0.5px solid #C9921B", background: "#FBF0D8", color: "#7A5A12", cursor: "pointer", fontSize: 14, lineHeight: 1, padding: 0, fontWeight: 700 }}
                                  >+</button>
                                </div>
                              )}
                            </div>
                            <div style={{ padding: "6px 8px" }}>
                              <input value={it.unidade_nf} onChange={e => setItem(it.key, { unidade_nf: e.target.value })} placeholder="UN" style={{ ...inp, fontSize: 12, padding: "5px 8px" }} />
                            </div>
                            <div style={{ padding: "6px 8px" }}>
                              <InputNumerico decimais={3} value={it.quantidade || ""} onChange={v => setItem(it.key, { quantidade: parseFloat(v)||0, qtd_nf: parseFloat(v)||0 })} style={{ ...inp, fontSize: 12, padding: "5px 8px" }} />
                            </div>
                            <div style={{ padding: "6px 8px" }}>
                              <InputNumerico decimais={5} value={it.valor_unitario || ""} onChange={v => { const n = parseFloat(v) || 0; setItem(it.key, { valor_unitario: n, vunit_nf: n }); }} style={{ ...inp, fontSize: 12, padding: "5px 8px" }} />
                            </div>
                            <div style={{ padding: "6px 8px", fontSize: 12, fontWeight: 600, color: "var(--text-1)" }}>
                              {fmtBRL(it.valor_total)}
                            </div>
                            <div style={{ padding: "6px 8px" }}>
                              <SelectField value={it.centro_custo_id} onChange={e => setItem(it.key, { centro_custo_id: e.target.value })} style={{ ...inp, fontSize: 12, padding: "5px 8px" }}>
                                <option value="">—</option>
                                {ccOpts.filter(c => !ccOpts.some(x => x.parent_id === c.id)).map(c => <option key={c.id} value={c.id}>{c.codigo ? `${c.codigo} ` : ""}{c.nome}</option>)}
                              </SelectField>
                            </div>
                            <div style={{ padding: "6px 8px" }}>
                              <SelectField value={it.tipo_apropiacao} onChange={e => setItem(it.key, { tipo_apropiacao: e.target.value as NfEntradaItem["tipo_apropiacao"] })} style={{ ...inp, fontSize: 11, padding: "5px 6px" }}>
                                <option value="direto">Direto</option>
                                <option value="estoque">Estoque</option>
                                <option value="maquinario">Maquinário</option>
                                <option value="terceiro">Terceiro</option>
                                <option value="vef">VEF</option>
                                <option value="remessa">Entrega de compra futura (VEF)</option>
                              </SelectField>
                            </div>
                          </>
                        )}
                        <div style={{ padding: "6px 8px", textAlign: "center" }}>
                          {itens.length > 1 && (
                            <button data-arato-button="icon" onClick={() => setItens(p => p.filter(x => x.key !== it.key))} style={{ background: "none", border: "none", cursor: "pointer", color: "#E24B4A", fontSize: 16, lineHeight: 1 }}>×</button>
                          )}
                        </div>
                        </div>
                        {/* Aviso: bag sem peso informado ainda */}
                        {it.conversao_key === "bag→kg" && it.quantidade <= 0 && (
                          <div style={{ padding: "5px 12px", background: "#FEF3CD", borderTop: "0.5px solid #F6C87A", fontSize: 11, color: "#7A5A12" }}>
                            ⚠️ Informe o peso total em kg no campo de conversão.
                          </div>
                        )}
                        {/* Rateio de custo por frota — peça/serviço de manutenção (Apropriação Direta)
                            apropriado a mais de uma máquina, cada uma com seu percentual do valor do item */}
                        {tipo === "custo_direto" && modoDireto === "manutencao" && (() => {
                          const totalPct = it.maquinas_rateio.reduce((s, r) => s + (r.percentual || 0), 0);
                          const ok = it.maquinas_rateio.length > 0 && Math.abs(totalPct - 100) < 0.01;
                          return (
                            <div style={{ padding: "8px 12px", background: "#FBF0D8", borderTop: "0.5px solid #F6C87A" }}>
                              <div style={{ fontSize: 11, fontWeight: 600, color: "#7A5A12", marginBottom: 6 }}>🔧 Rateio de custo por frota (opcional) — se informar máquinas, some 100%</div>
                              {it.maquinas_rateio.map((r, idx) => (
                                <div key={idx} style={{ display: "flex", gap: 8, marginBottom: 4, alignItems: "center" }}>
                                  <SelectField value={r.maquina_id} onChange={e => {
                                    const novo = it.maquinas_rateio.map((x, i) => i === idx ? { ...x, maquina_id: e.target.value } : x);
                                    setItem(it.key, { maquinas_rateio: novo });
                                  }} style={{ ...inp, fontSize: 12, flex: 1, background: "#fff" }}>
                                    <option value="">— máquina —</option>
                                    {maquinas.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}
                                  </SelectField>
                                  <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                                    <InputNumerico decimais={1} value={r.percentual || ""} onChange={v => {
                                      const novo = it.maquinas_rateio.map((x, i) => i === idx ? { ...x, percentual: parseFloat(v) || 0 } : x);
                                      setItem(it.key, { maquinas_rateio: novo });
                                    }} style={{ ...inp, fontSize: 12, width: 70, background: "#fff" }} />
                                    <span style={{ fontSize: 11, color: "#7A5A12" }}>%</span>
                                  </div>
                                  <button data-arato-button="icon" onClick={() => setItem(it.key, { maquinas_rateio: it.maquinas_rateio.filter((_, i) => i !== idx) })} style={{ background: "none", border: "none", cursor: "pointer", color: "#E24B4A", fontSize: 14, lineHeight: 1 }}>×</button>
                                </div>
                              ))}
                              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                <button data-arato-button="secondary" onClick={() => setItem(it.key, { maquinas_rateio: [...it.maquinas_rateio, { maquina_id: "", percentual: it.maquinas_rateio.length === 0 ? 100 : 0 }] })} style={{ fontSize: 11, padding: "4px 10px", borderRadius: 6, border: "0.5px solid #F6C87A", background: "#fff", cursor: "pointer", color: "#7A5A12" }}>+ Adicionar máquina</button>
                                {it.maquinas_rateio.length > 0 && (
                                  <span style={{ fontSize: 11, fontWeight: 600, color: ok ? "#166534" : "#B91C1C" }}>Total: {totalPct.toFixed(1)}%{!ok ? " — deve somar 100%" : ""}</span>
                                )}
                              </div>
                            </div>
                          );
                        })()}
                        {/* Lotes de semente — aparece somente quando insumo é semente */}
                        {tipo === "insumos" && insumos.find(i => i.id === it.insumo_id)?.categoria === "semente" && (() => {
                          const unidadeItem = insumos.find(i => i.id === it.insumo_id)?.unidade ?? "kg";
                          const isBAG = String(unidadeItem).toLowerCase() === "bag";
                          const labelQtd = isBAG ? "Qtd (bags)*" : "Peso (kg)*";
                          const multiLote = it.lotes_semente.length > 1;
                          const totalLotes = it.lotes_semente.reduce((s, l) => s + (l.quantidade_kg ?? 0), 0);
                          const qtdTotal = it.quantidade;
                          const diff = totalLotes > 0 ? Math.abs(totalLotes - qtdTotal) : null;
                          const ok = diff !== null && diff <= 0.01;
                          const loteSemPeso = multiLote && it.lotes_semente.some(l => l.numero && !(l.quantidade_kg ?? 0));
                          return (
                          <div style={{ borderTop: "0.5px solid var(--border-table)", padding: "8px 12px", background: "#F0F7F1" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                              <span style={{ fontSize: 11, fontWeight: 700, color: "#1A5C38" }}>🌱 Lotes de Semente</span>
                              <button data-arato-button="secondary"
                                onClick={() => setItem(it.key, { lotes_semente: [...it.lotes_semente, { numero: "", quantidade_kg: undefined }] })}
                                style={{ fontSize: 11, padding: "2px 10px", borderRadius: 5, border: "0.5px solid #16A34A", background: "#E8F5E9", color: "#16A34A", cursor: "pointer", fontWeight: 700 }}
                              >+ Lote</button>
                              {it.lotes_semente.length === 0 && (
                                <span style={{ fontSize: 10, color: "#6B7A6E" }}>Adicione ao menos um lote para rastreabilidade</span>
                              )}
                              {multiLote && ok && (
                                <span style={{ fontSize: 10, fontWeight: 700, color: "#16A34A" }}>✓ {it.lotes_semente.length} lotes · totais conferem · cada lote terá entrada separada no estoque</span>
                              )}
                              {multiLote && !ok && totalLotes > 0 && (
                                <span style={{ fontSize: 10, fontWeight: 600, color: "#C9921B" }}>{it.lotes_semente.length} lotes</span>
                              )}
                            </div>
                            {multiLote && (
                              <div style={{ fontSize: 10, color: "#1A5C38", background: "#D8F0DC", border: "0.5px solid #A4D4AA", borderRadius: 6, padding: "4px 10px", marginBottom: 8 }}>
                                💡 Com múltiplos lotes, informe o peso de cada um — cada lote gerará uma entrada separada no estoque.
                              </div>
                            )}
                            {it.lotes_semente.length > 1 && (
                              <div style={{ fontSize: 10, color: "#1A5C38", background: "#D8F0DC", border: "0.5px solid #A4D4AA", borderRadius: 6, padding: "4px 10px", marginBottom: 8 }}>
                                🧬 Cada lote pode ser de uma variedade diferente — a NF pode trazer mais de uma. Deixe em branco se for a mesma variedade do item.
                              </div>
                            )}
                            {it.lotes_semente.length > 0 && (
                              <div style={{ display: "grid", gridTemplateColumns: "1fr 150px 100px 14px", gap: "0 6px", marginBottom: 4, padding: "0 2px" }}>
                                <span style={{ fontSize: 10, fontWeight: 600, color: "var(--text-3)" }}>Nº do Lote *</span>
                                <span style={{ fontSize: 10, fontWeight: 600, color: "var(--text-3)" }}>Variedade (se diferente)</span>
                                <span style={{ fontSize: 10, fontWeight: 600, color: "var(--text-3)" }}>{labelQtd}</span>
                                <span />
                              </div>
                            )}
                            {it.lotes_semente.map((lote, li) => {
                              const semPesoEste = multiLote && lote.numero && !(lote.quantidade_kg ?? 0);
                              return (
                              <div key={li} style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 4 }}>
                                <input
                                  placeholder="Ex: LS2025-001"
                                  value={lote.numero}
                                  onChange={e => {
                                    const novos = it.lotes_semente.map((l, i) => i === li ? { ...l, numero: e.target.value } : l);
                                    setItem(it.key, { lotes_semente: novos });
                                  }}
                                  style={{ ...inp, fontSize: 11, padding: "4px 8px", flex: 1 }}
                                />
                                <SelectField
                                  value={lote.insumo_id ?? ""}
                                  onChange={e => {
                                    const novos = it.lotes_semente.map((l, i) => i === li ? { ...l, insumo_id: e.target.value || undefined } : l);
                                    setItem(it.key, { lotes_semente: novos });
                                  }}
                                  title="Variedade deste lote, se diferente da variedade do item"
                                  style={{ ...inp, fontSize: 11, padding: "4px 8px", width: 150, flexShrink: 0, color: lote.insumo_id ? "#1A5C38" : "var(--text-3)" }}
                                >
                                  <option value="">— igual ao item —</option>
                                  {insumos.filter(i => i.categoria === "semente" && (insumoAtivo(i) || i.id === lote.insumo_id)).map(i => (
                                    <option key={i.id} value={i.id}>{i.nome}</option>
                                  ))}
                                </SelectField>
                                <input
                                  type="number"
                                  min={0}
                                  step={0.01}
                                  placeholder={isBAG ? "bags" : "kg"}
                                  value={lote.quantidade_kg ?? ""}
                                  onChange={e => {
                                    const v = parseFloat(e.target.value) || undefined;
                                    const novos = it.lotes_semente.map((l, i) => i === li ? { ...l, quantidade_kg: v } : l);
                                    setItem(it.key, { lotes_semente: novos });
                                  }}
                                  style={{ ...inp, fontSize: 11, padding: "4px 8px", width: 100, flexShrink: 0, borderColor: semPesoEste ? "#E24B4A" : undefined }}
                                />
                                <button data-arato-button="icon"
                                  onClick={() => setItem(it.key, { lotes_semente: it.lotes_semente.filter((_, i) => i !== li) })}
                                  style={{ background: "none", border: "none", cursor: "pointer", color: "#E24B4A", fontSize: 15, flexShrink: 0 }}
                                >×</button>
                              </div>
                              );
                            })}
                            {/* Barra de totais — só quando múltiplos lotes */}
                            {multiLote && totalLotes > 0 && (() => {
                              const valorTotalItem = it.valor_total ?? 0;
                              const precoAjustado = totalLotes > 0 && valorTotalItem > 0
                                ? valorTotalItem / totalLotes
                                : null;
                              const precoOriginal = it.quantidade > 0 && valorTotalItem > 0
                                ? valorTotalItem / it.quantidade
                                : null;
                              const divergeValor = precoAjustado !== null && precoOriginal !== null && Math.abs(precoAjustado - precoOriginal) > 0.001;
                              return (
                              <div style={{ marginTop: 6 }}>
                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: ok ? "#16A34A" : "#C9921B", marginBottom: 3 }}>
                                  <span>Total lotes: <strong>{totalLotes.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} {isBAG ? "bags" : "kg"}</strong></span>
                                  <span>Total NF: <strong>{qtdTotal.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} {isBAG ? "bags" : "kg"}</strong></span>
                                </div>
                                <div style={{ height: 4, background: "#D1E8D4", borderRadius: 4, overflow: "hidden" }}>
                                  <div style={{ height: "100%", width: `${Math.min((totalLotes / (qtdTotal || 1)) * 100, 100)}%`, background: ok ? "#16A34A" : "#C9921B", transition: "width 0.2s" }} />
                                </div>
                                {divergeValor && diff !== null && diff > 0.01 && (
                                  <div style={{ fontSize: 10, color: "#1A4870", background: "#E8F0FA", border: "0.5px solid #B0C8E0", borderRadius: 5, padding: "4px 8px", marginTop: 4 }}>
                                    ℹ️ Peso dos lotes difere da NF em {diff.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} {isBAG ? "bags" : "kg"}.<br />
                                    O valor total <strong>(R$ {valorTotalItem.toLocaleString("pt-BR", { minimumFractionDigits: 2 })})</strong> é mantido — o custo unitário será ajustado para <strong>R$ {precoAjustado!.toLocaleString("pt-BR", { minimumFractionDigits: 4, maximumFractionDigits: 4 })}/{isBAG ? "bag" : "kg"}</strong> (era R$ {precoOriginal!.toLocaleString("pt-BR", { minimumFractionDigits: 4, maximumFractionDigits: 4 })}/{isBAG ? "bag" : "kg"}).
                                  </div>
                                )}
                                {ok && (
                                  <div style={{ fontSize: 10, color: "#16A34A", marginTop: 3 }}>
                                    ✓ Totais conferem — cada lote entrará no estoque com R$ {precoOriginal?.toLocaleString("pt-BR", { minimumFractionDigits: 4, maximumFractionDigits: 4 })}/{isBAG ? "bag" : "kg"}.
                                  </div>
                                )}
                                {loteSemPeso && (
                                  <div style={{ fontSize: 10, color: "#E24B4A", marginTop: 3 }}>
                                    ⚠️ Há lotes sem peso informado — preencha ou remova-os.
                                  </div>
                                )}
                              </div>
                              );
                            })()}
                          </div>
                          );
                        })()}
                      </div>
                    );
                    })}

                    {/* Rodapé totais */}
                    <div style={{ display: "flex", justifyContent: "flex-end", padding: "10px 16px", background: "var(--bg-card)", borderTop: "0.5px solid var(--border-table)", gap: 24 }}>
                      <span style={{ fontSize: 12, color: "var(--text-2)" }}>Cabeçalho NF: <strong>{fmtBRL(numBR(cab.valor_total)||0)}</strong></span>
                      <span style={{ fontSize: 12, color: "var(--text-2)" }}>Total itens: <strong style={{ color: Math.abs(totalItens - (numBR(cab.valor_total)||0)) > 0.01 ? "#E24B4A" : "#1A5C38" }}>{fmtBRL(totalItens)}</strong></span>
                    </div>
                  </div>

                  {/* Aviso para item sem associação */}
                  {tipo === "insumos" && itens.some(it => !it.insumo_id && !it.principio_ativo_id && it.descricao_nf.trim()) && (
                    <div style={{ background: "#FBF3E0", border: "0.5px solid #F6C87A", borderRadius: 8, padding: "10px 14px", fontSize: 12, color: "#7A5A12", marginBottom: 14 }}>
                      ⚠️ Itens sem insumo ou princípio ativo associado impedem o processamento da NF. Associe um produto do catálogo ou remova o item — item que não é produto de estoque use o tipo de entrada "Apropriação Direta".
                    </div>
                  )}

                  {/* Resumo do processamento */}
                  <div style={{ background: "var(--bg-page)", borderRadius: 10, padding: 14, marginBottom: 16 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-1)", marginBottom: 10 }}>Resumo do processamento</div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
                      {[
                        { label: "Tipo",              value: TIPO_LABELS[tipo]?.label },
                        { label: "Emitente",          value: cab.emitente_nome || "—" },
                        { label: "Forma de pagamento",value: cab.forma_pagamento ? { a_vista: "À Vista", cartao_credito: "Cartão de Crédito", prazo_boleto: "A Prazo — Boleto", prazo_pix: "A Prazo — PIX", prazo_debito: "A Prazo — Débito", prazo_cheque: "A Prazo — Cheque", barter: "Barter", financiamento: "Financiamento", outros: "Outros" }[cab.forma_pagamento] ?? cab.forma_pagamento : "Não informado" },
                        { label: "Vencimento CP",     value: cab.data_vencimento_cp ? fmtData(cab.data_vencimento_cp) : "Não informado" },
                        { label: "Pedido vinculado",  value: cab.pedido_compra_id ? (pedidos.find(p=>p.id===cab.pedido_compra_id)?.nr_pedido ?? "Sim") : "Não" },
                        { label: "Itens",             value: `${itens.filter(i=>i.descricao_nf.trim()).length} item(s)` },
                        { label: "Valor produtos",    value: fmtBRL(numBR(cab.valor_total)||0) },
                      ].map(({ label, value }) => (
                        <div key={label}>
                          <div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 2 }}>{label}</div>
                          <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-1)" }}>{value}</div>
                        </div>
                      ))}
                    </div>
                    {tipo === "insumos" && (
                      <div style={{ marginTop: 10, paddingTop: 10, borderTop: "0.5px solid var(--border-table)" }}>
                        <div style={{ fontSize: 11, color: "var(--text-2)" }}>
                            {itens.filter(i => i.principio_ativo_id).length} item(s) → estoque PA ·{" "}
                          {itens.filter(i => i.insumo_id && !i.principio_ativo_id).length} item(s) → estoque insumo ·{" "}
                          {itens.filter(i => !i.insumo_id && !i.principio_ativo_id && i.descricao_nf.trim()).length} item(s) sem associação (ignorados)
                          {depositos.length > 0 && " · Depósito padrão: " + (nomeDeposito(itens.find(i => i.deposito_id)?.deposito_id ?? "") || "não definido")}
                        </div>
                      </div>
                    )}
                    {tipo === "custo_direto" && (
                      <div style={{ marginTop: 10, paddingTop: 10, borderTop: "0.5px solid var(--border-table)", fontSize: 11, color: "#1A6B3C" }}>
                        {modoDireto === "combustivel" && (
                          <>⛽ Combustível — {itens.filter(i => i.maquina_id && i.descricao_nf.trim()).length}/{itens.filter(i => i.descricao_nf.trim()).length} item(s) com veículo selecionado (opcional — obrigatório é Centro de Custo e Ano Safra, no topo da NF).</>
                        )}
                        {modoDireto === "manutencao" && (
                          <>🔧 Manutenção — {itens.filter(i => i.maquinas_rateio.length > 0 && i.descricao_nf.trim()).length}/{itens.filter(i => i.descricao_nf.trim()).length} item(s) com rateio por frota (opcional).</>
                        )}
                        {modoDireto === "cc" && (
                          <>{itens.filter(i => i.centro_custo_id && i.descricao_nf.trim()).length}/{itens.filter(i => i.descricao_nf.trim()).length} item(s) com centro de custo.</>
                        )}
                        {" "}Nenhuma movimentação de estoque será gerada.
                      </div>
                    )}
                    {tipo === "vef" && (
                      <div style={{ marginTop: 10, paddingTop: 10, borderTop: "0.5px solid var(--border-table)", fontSize: 11, color: "#7A5A12" }}>
                        Um depósito de terceiro será criado automaticamente para {cab.emitente_nome || "o fornecedor"}.
                        Use uma NF de Remessa quando o produto for entregue fisicamente.
                      </div>
                    )}
                    {tipo === "remessa" && (
                      <div style={{ marginTop: 10, paddingTop: 10, borderTop: "0.5px solid var(--border-table)", fontSize: 11, color: "#0C447C" }}>
                        O saldo de terceiro (VEF anterior) será debitado e creditado em: {cab.deposito_destino_id ? nomeDeposito(cab.deposito_destino_id) : "depósito não selecionado"}.
                      </div>
                    )}
                  </div>

                  {/* Checkbox É Combustível + seletores condicionais */}
                  {tipo === "insumos" && (
                    <div style={{ marginBottom: 16 }}>
                      {/* Checkbox */}
                      <label data-arato-label="true" style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", userSelect: "none", marginBottom: 12 }}>
                        <input
                          type="checkbox"
                          checked={cab.e_combustivel}
                          onChange={e => setCab(p => ({
                            ...p,
                            e_combustivel: e.target.checked,
                            bomba_destino_id:   e.target.checked ? p.bomba_destino_id : "",
                            deposito_destino_id: e.target.checked ? "" : p.deposito_destino_id,
                          }))}
                          style={{ width: 15, height: 15, accentColor: "#C9921B" }}
                        />
                        <span style={{ fontSize: 13, fontWeight: 600, color: "var(--text-1)" }}>É Combustível</span>
                        <span style={{ fontSize: 11, color: "var(--text-3)" }}>entra no estoque do combustível na fazenda da bomba / tanque</span>
                      </label>

                      {/* Seletor Bomba — visível quando É Combustível */}
                      {cab.e_combustivel && (
                        <div data-arato-panel="true" style={{ background: "#FBF3E0", border: "0.5px solid #C9921B", borderRadius: 10, padding: 14 }}>
                          <div style={{ fontSize: 12, fontWeight: 600, color: "#7A5800", marginBottom: 8 }}>
                            Bomba / Tanque destino (crédito de estoque)
                          </div>
                          <SelectField
                            value={cab.bomba_destino_id}
                            onChange={e => setCab(p => ({ ...p, bomba_destino_id: e.target.value }))}
                            style={{ ...inp, maxWidth: 380, borderColor: "#C9921B" }}
                          >
                            <option value="">Selecione a bomba ou tanque…</option>
                            {fazendasComBomba.map(f => (
                              <optgroup key={f.id} label={`${f.nome}${f.id === fazendaBombaSugerida ? " (fazenda da IE)" : ""}`}>
                                {wBombas.filter(b => b.fazenda_id === f.id).map(b => (
                                  <option key={b.id} value={b.id}>
                                    {b.nome} — {b.estoque_atual_l != null ? `${b.estoque_atual_l.toLocaleString("pt-BR")} L atual` : "sem estoque registrado"}
                                  </option>
                                ))}
                              </optgroup>
                            ))}
                          </SelectField>
                          {wBombas.length === 0 && (
                            <div style={{ fontSize: 11, color: "#888", marginTop: 6 }}>
                              Nenhuma bomba cadastrada. Acesse Cadastros → Combustíveis &amp; Lubrificantes.
                            </div>
                          )}
                        </div>
                      )}

                      {/* Seletor Depósito — visível quando NÃO é combustível */}
                      {!cab.e_combustivel && itens.some(i => i.tipo_apropiacao !== "direto") && (
                    <div data-arato-panel="true" style={{ background: "var(--bg-page)", borderRadius: 10, padding: 14, marginBottom: 16 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 8 }}>
                        <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-1)" }}>Depósito padrão para itens sem depósito individual</div>
                        <div style={{ display: "flex", gap: 4, background: "var(--bg-input)", borderRadius: 6, padding: 2, border: "0.5px solid var(--border-ui)" }}>
                          {(["proprio", "terceiro"] as const).map(t => (
                            <button data-arato-button="toggle" key={t} onClick={() => setDepFiltro(t)}
                              style={{ fontSize: 10, fontWeight: 600, padding: "2px 10px", borderRadius: 5, border: "none", cursor: "pointer",
                                background: depFiltro === t ? "#111111" : "transparent",
                                color: depFiltro === t ? "#fff" : "var(--text-3)" }}>
                              {t === "proprio" ? "Próprio" : "Terceiro"}
                            </button>
                          ))}
                        </div>
                      </div>
                      <SelectField
                        onChange={e => {
                          const dep = e.target.value;
                          setItens(p => p.map(it => it.deposito_id ? it : { ...it, deposito_id: dep }));
                        }}
                        style={{ ...inp, maxWidth: 380 }}
                      >
                        <option value="">Não definir padrão</option>
                        {depositos
                          .filter(d => depFiltro === "terceiro"
                            ? ["terceiro","armazem_terceiro"].includes(d.tipo)
                            : !["terceiro","armazem_terceiro"].includes(d.tipo))
                          .map(d => (
                            <option key={d.id} value={d.id}>{d.nome} — {d.tipo}</option>
                          ))}
                      </SelectField>
                    </div>
                  )}
                    </div>
                  )}
                </div>

                  {!viewOnly && prevAbertasNf.length > 0 && nfEdit?.status !== "processada" && (() => {
                    const clsOg = reclassOps.find(o => o.id === cab.operacao_gerencial_id)?.classificacao ?? "";
                    const casa = (c: string) => !!clsOg && (clsOg === c || clsOg.startsWith(c + "."));
                    const ordenadas = [...prevAbertasNf].sort((a, b) => Number(casa(b.og_classificacao)) - Number(casa(a.og_classificacao)) || a.data_vencimento.localeCompare(b.data_vencimento));
                    return (
                      <div style={{ background: "var(--bg-page)", border: "0.5px solid var(--border-table)", borderRadius: 8, padding: "10px 12px", marginBottom: 12 }}>
                        <label data-arato-label="true" style={lbl}>Consumir previsão (Previsão de Gastos) — opcional</label>
                        <SelectBusca
                          value={prevNfSel}
                          onChange={setPrevNfSel}
                          options={[{ value: "", label: "— Esta NF não consome previsão —" }, ...ordenadas.map(p => ({
                            value: p.id,
                            label: `${p.data_vencimento.split("-").reverse().join("/")} · ${p.og_classificacao} ${p.og_nome}${p.pessoa_nome ? ` · ${p.pessoa_nome}` : ""}${p.descricao ? ` · ${p.descricao}` : ""} · saldo ${p.saldo.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`,
                            group: casa(p.og_classificacao) ? "Mesma Operação Gerencial" : "Outras previsões",
                          }))]}
                          style={inp}
                        />
                        {prevNfSel && <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 4 }}>Ao processar, o total a pagar da NF consome esta previsão; diferença vai para a Decisão do Gestor.</div>}
                      </div>
                    );
                  })()}
                  <div data-arato-dialog-heading="true" style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                    <div data-arato-dialog-body="true" style={{ display: "flex", gap: 10 }}>
                      <button data-arato-button="toggle" style={btnR} onClick={() => setEtapa("cabecalho")}>← Voltar</button>
                      {/* Estornar/Excluir — ficam aqui dentro do modal (não há mais botões de
                          linha por tipo na grid unificada); mesmas condições de status do
                          dropdown de ações da tela antiga. */}
                      {nfEdit && nfEdit.status === "processada" && (
                        <button data-arato-button="secondary" onClick={() => estornarNFClick(nfEdit)} style={{ ...btnR, borderColor: "#F6C87A", background: "#FEF3E2", color: "#8A4A00" }}>↺ Estornar</button>
                      )}
                      {nfEdit && nfEdit.status === "processada" && nfEdit.entrega_status !== "pendente" && podeDevolverNf(nfEdit.tipo_entrada) && (
                        <button data-arato-button="secondary" onClick={() => abrirDevolucao(nfEdit)} style={{ ...btnR, borderColor: "#E24B4A50", color: "#791F1F" }}>↩ Devolver</button>
                      )}
                      {nfEdit && nfEdit.status === "processada" && nfEdit.tipo_entrada === "insumos" && (
                        <button data-arato-button="secondary" onClick={() => router.push(`/fiscal/remessas?nf_entrada_id=${nfEdit.id}`)} style={{ ...btnR, borderColor: "#1A487050", color: "#1A4870" }}>🚚 Emitir NF Remessa</button>
                      )}
                      {nfEdit && nfEdit.status === "processada" && (
                        <button data-arato-button="secondary" onClick={() => abrirReclassificar(nfEdit)} style={{ ...btnR, borderColor: "#C9921B50", color: "#7A5200" }}>🏷 Reclassificar</button>
                      )}
                      {nfEdit && nfEdit.status !== "cancelada" && (
                        <button data-arato-button="danger" onClick={() => iniciarExclusaoNf(nfEdit)} style={{ ...btnR, borderColor: "#E24B4A50", background: "#FCEBEB", color: "#791F1F" }}>🗑 Excluir</button>
                      )}
                    </div>
                    {!viewOnly && (
                      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                        {confirmacaoEntregaAtiva && nfEdit?.status !== "processada" && itens.some(i => i.tipo_apropiacao !== "vef") && (
                          <label title="A NF entra e vai para o Contas a Pagar, mas o estoque só é lançado depois de confirmar a entrega na fazenda (Documentos Fiscais → Notas Pendentes de Confirmação)."
                            style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: "#7A5200", cursor: "pointer" }}>
                            <input type="checkbox" checked={enviarAprovacao} onChange={e => setEnviarAprovacao(e.target.checked)} />
                            Enviar para Aprovação
                          </label>
                        )}
                        {nfEdit?.status !== "processada" && (cab.emitente_cnpj || "").replace(/\D/g, "") && (
                          <label title="Na próxima nota deste fornecedor, os mesmos produtos já vêm com o insumo (ou o centro de custo) que você escolheu aqui. A regra aparece em Configurações → Regras de Classificação."
                            style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: "#7A5200", cursor: "pointer" }}>
                            <input type="checkbox" checked={guardarRegra} onChange={e => setGuardarRegra(e.target.checked)} />
                            Guardar como regra
                          </label>
                        )}
                        <button data-arato-button="secondary" style={btnR} onClick={async () => {
                          // NF já processada NÃO volta a pendente direto (deixava título e estoque lançados): reabrir = estornar
                          if (nfEdit?.status === "processada") { await estornarNFClick(nfEdit); return; }
                          // Salvar como pendente sem processar
                          if (nfEdit) {
                            await atualizarNfEntrada(nfEdit.id, { status: "pendente" });
                            onSaved();
                            onClose();
                          }
                        }}>
                          {nfEdit?.status === "processada" ? "↺ Reabrir (estornar)" : "Salvar como Pendente"}
                        </button>
                        <button data-arato-button="toggle"
                          style={{ ...btnV, background: saving ? "#ccc" : "#1A5C38" }}
                          onClick={processarNF}
                          disabled={saving}
                        >
                          {saving ? "Processando…" : "✓ Processar NF"}
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      {modalExcluir && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(11,45,80,0.32)", display: "flex", alignItems: "center", justifyContent: "center", zIndex:2000 }}
         >
          <div data-arato-dialog="confirmation" style={{ background: "var(--bg-card)", borderRadius: 14, padding: 26, width: 480, maxWidth: "92vw" }}>

            {modalExcluir.verificando ? (
              <div style={{ textAlign: "center", padding: "20px 0", color: "var(--text-2)", fontSize: 13 }}>
                Verificando conciliações…
              </div>
            ) : modalExcluir.bloqueado ? (
              <>
                <div style={{ fontWeight: 600, fontSize: 16, color: "#791F1F", marginBottom: 8 }}>⛔ Exclusão bloqueada</div>
                <div style={{ fontSize: 13, color: "var(--text-2)", marginBottom: 20, lineHeight: 1.6 }}>
                  A NF <strong>{modalExcluir.nf.numero}</strong> possui um lançamento financeiro que foi incluído em um lote de pagamento (conciliação bancária). Não é possível excluir — desfaça a conciliação primeiro.
                </div>
                <div data-arato-dialog-actions="true" style={{ display: "flex", justifyContent: "flex-end" }}>
                  <button data-arato-button="secondary" style={btnR} onClick={() => setModalExcluir(null)}>Fechar</button>
                </div>
              </>
            ) : (
              <>
                <div style={{ fontWeight: 600, fontSize: 16, color: "var(--text-1)", marginBottom: 4 }}>Excluir NF de Entrada</div>
                <div style={{ fontSize: 12, color: "var(--text-2)", marginBottom: 20 }}>NF {modalExcluir.nf.numero} — {modalExcluir.nf.emitente_nome}</div>

                <div style={{ background: "#FCEBEB", border: "0.5px solid #E24B4A40", borderRadius: 10, padding: "14px 16px", marginBottom: 16 }}>
                  <div style={{ fontWeight: 600, fontSize: 13, color: "#791F1F", marginBottom: 8 }}>Esta ação irá reverter:</div>
                  <ul style={{ margin: 0, padding: "0 0 0 18px", fontSize: 12, color: "var(--text-2)", lineHeight: 1.8 }}>
                    <li>Movimentações de estoque geradas por esta NF</li>
                    <li>Histórico de manutenção de máquinas (se houver)</li>
                    <li>Registros de estoque de terceiros (VEF/remessa)</li>
                    {modalExcluir.lancamento && (
                      <li>
                        Lançamento financeiro (CP) de {modalExcluir.nf.emitente_nome}
                        {modalExcluir.lancamento.status === "baixado" && (
                          <span style={{ marginLeft: 6, background: "#FBF3E0", color: "#7A5200", padding: "1px 7px", borderRadius: 5, fontWeight: 600 }}>
                            ⚠ já baixado — reverterá o pagamento
                          </span>
                        )}
                      </li>
                    )}
                  </ul>
                </div>

                {modalExcluir.lancamento?.status === "baixado" && (
                  <div style={{ background: "#FFF3CD", border: "0.5px solid #F6C87A", borderRadius: 8, padding: "10px 14px", fontSize: 12, color: "#7A5200", marginBottom: 16 }}>
                    ⚠ O lançamento financeiro desta NF já foi marcado como <strong>baixado</strong> (pago). A exclusão irá remover o registro de pagamento e reverter o saldo da conta bancária <strong>{modalExcluir.lancamento.conta_bancaria || "informada"}</strong>.
                  </div>
                )}

                <div data-arato-dialog-actions="true" style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                  <button data-arato-button="secondary" style={btnR} onClick={() => setModalExcluir(null)} disabled={modalExcluir.excluindo}>Cancelar</button>
                  <button data-arato-button="toggle"
                    onClick={confirmarExclusao}
                    disabled={modalExcluir.excluindo}
                    style={{ padding: "8px 18px", background: modalExcluir.excluindo ? "var(--text-muted)" : "#E24B4A", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, cursor: modalExcluir.excluindo ? "default" : "pointer", fontSize: 13 }}
                  >
                    {modalExcluir.excluindo ? "Excluindo…" : "Confirmar Exclusão"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {modalNovoInsumo && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(11,45,80,0.32)", display: "flex", alignItems: "center", justifyContent: "center", zIndex:2000 }}
         >
          <div data-arato-dialog="form" style={{ background: "var(--bg-card)", borderRadius: 14, padding: 26, width: 480, maxWidth: "92vw" }}>
            <div data-arato-dialog-body="true" style={{ fontWeight: 600, fontSize: 16, color: "var(--text-1)", marginBottom: 4 }}>Cadastrar produto no catálogo</div>
            <div data-arato-dialog-body="true" style={{ fontSize: 12, color: "var(--text-2)", marginBottom: 20 }}>
              O produto será criado no catálogo de insumos e já vinculado ao item da NF.
            </div>

            <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gap: 14 }}>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Nome do produto *</label>
                <input
                  style={inp}
                  value={formNovoInsumo.nome}
                  onChange={e => setFormNovoInsumo(p => ({ ...p, nome: e.target.value }))}
                  placeholder="Nome conforme catálogo interno"
                  autoFocus
                />
                {formNovoInsumo.nome !== modalNovoInsumo.nome && (
                  <button data-arato-button="secondary"
                    onClick={() => setFormNovoInsumo(p => ({ ...p, nome: modalNovoInsumo.nome }))}
                    style={{ marginTop: 4, fontSize: 11, color: "var(--text-2)", background: "none", border: "none", cursor: "pointer", padding: 0 }}
                  >
                    ↩ Usar descrição da NF: &quot;{modalNovoInsumo.nome}&quot;
                  </button>
                )}
              </div>

              <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                <div>
                  <label data-arato-label="true" style={lbl}>Categoria *</label>
                  <SelectField style={inp} value={formNovoInsumo.categoria}
                    onChange={e => setFormNovoInsumo(p => ({ ...p, categoria: e.target.value as Insumo["categoria"] }))}>
                    <optgroup label="Insumos agrícolas">
                      <option value="semente">Semente</option>
                      <option value="fertilizante">Fertilizante</option>
                      <option value="defensivo">Defensivo</option>
                      <option value="inoculante">Inoculante</option>
                      <option value="combustivel">Combustível</option>
                      <option value="produto_agricola">Produto agrícola</option>
                    </optgroup>
                    <optgroup label="Produtos gerais">
                      <option value="peca">Peça</option>
                      <option value="material">Material</option>
                      <option value="uso_consumo">Uso e consumo</option>
                      <option value="escritorio">Escritório</option>
                      <option value="outros">Outros</option>
                    </optgroup>
                  </SelectField>
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Unidade de medida *</label>
                  <SelectField style={inp} value={formNovoInsumo.unidade}
                    onChange={e => setFormNovoInsumo(p => ({ ...p, unidade: e.target.value as Insumo["unidade"] }))}>
                    <OpcoesUnidade base={[["un", "Unidade (un)"], ["kg", "Quilograma (kg)"], ["g", "Grama (g)"], ["L", "Litro (L)"], ["mL", "Mililitro (mL)"], ["sc", "Saca (sc)"], ["bag", "Bag"], ["t", "Tonelada (t)"], ["m", "Metro (m)"], ["m2", "Metro² (m²)"], ["cx", "Caixa (cx)"], ["dose", "Dose"], ["pc", "Peça (pc)"], ["par", "Par"], ["outros", "Outros"]]} atual={formNovoInsumo.unidade} />
                  </SelectField>
                </div>
              </div>
            </div>

            {novoInsumoErr && (
              <div style={{ marginTop: 12, background: "#FCEBEB", borderRadius: 8, padding: "8px 12px", fontSize: 12, color: "#791F1F" }}>
                {novoInsumoErr}
              </div>
            )}

            <div data-arato-dialog-body="true" style={{ marginTop: 14, background: "#FBF0D8", borderRadius: 8, padding: "8px 12px", fontSize: 11, color: "#7A5A12" }}>
              ◈ Estoque, estoque mínimo e custo médio podem ser ajustados depois em Cadastros → Insumos.
            </div>

            <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 18 }}>
              <button data-arato-button="secondary" style={btnR} onClick={() => setModalNovoInsumo(null)}>Cancelar</button>
              <button data-arato-button="toggle"
                onClick={salvarNovoInsumo}
                disabled={!formNovoInsumo.nome.trim() || novoInsumoSaving}
                style={{ ...btnV, background: !formNovoInsumo.nome.trim() || novoInsumoSaving ? "var(--text-muted)" : "#C9921B", cursor: !formNovoInsumo.nome.trim() || novoInsumoSaving ? "default" : "pointer" }}
              >
                {novoInsumoSaving ? "Salvando…" : "◈ Cadastrar e vincular"}
              </button>
            </div>
          </div>
        </div>
      )}

      {cadFornAberto && (fazendaId ?? nfEdit?.fazenda_id) && (
        <ModalCadastroFornecedor
          fazendaId={(nfEdit?.fazenda_id ?? fazendaId)!}
          documento={cab.emitente_cnpj ?? ""}
          nome={cab.emitente_nome ?? ""}
          onClose={() => setCadFornAberto(false)}
          onSaved={nova => {
            setPessoas(prev => prev.some(x => x.id === nova.id) ? prev : [...prev, nova]);
            setCab(p => ({ ...p, pessoa_id: nova.id, emitente_nome: nova.nome ?? p.emitente_nome }));
            setCadFornAberto(false);
          }}
        />
      )}
      {devModal && devNfOrig && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(11,45,80,0.32)", display: "flex", alignItems: "center", justifyContent: "center", zIndex:2000, padding: 24 }}>
          <div data-arato-dialog="page" style={{ background: "var(--bg-card)", borderRadius: 14, width: "100%", maxWidth: 980, maxHeight: "90vh", overflowY: "auto", boxShadow: "0 4px 20px rgba(11,45,80,0.10)" }}>

            {/* Cabeçalho */}
            <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ padding: "20px 24px 16px", borderBottom: "0.5px solid var(--bg-tag)", display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
              <div data-arato-dialog-body="true">
                <div data-arato-dialog-body="true" style={{ fontSize: 15, fontWeight: 700, color: "var(--text-1)" }}>{devExterna ? "Registrar NF de Devolução de Compra (emitida em outro sistema)" : "Emitir NF de Devolução de Compra"}</div>
                <div data-arato-dialog-body="true" style={{ fontSize: 12, color: "#666", marginTop: 4 }}>
                  NF de origem: <strong>{devNfOrig.numero}/{devNfOrig.serie}</strong> · {devNfOrig.emitente_nome} · {fmtBRL(devNfOrig.valor_total)}
                </div>
                {devValores.descontoNf > 0.004 && (
                  <div style={{ fontSize: 11, color: "#7A4300", marginTop: 4 }}>
                    NF de origem com desconto de {fmtBRL(devValores.descontoNf)}: a devolução sai com o valor cheio de cada produto, o desconto destacado e o valor líquido
                    {devValores.fonte === "xml" ? " (desconto de cada item lido do XML)" : devValores.fonte === "cabecalho" ? " (desconto da nota rateado pelo valor dos itens)" : " (diferença entre a soma dos itens e o total da nota)"}
                  </div>
                )}
                {devValores.fatorAcrescimo > 1.001 && (
                  <div style={{ fontSize: 11, color: "#7A4300", marginTop: 4 }} title="O total da NF original fica acima da soma dos produtos (IPI, frete, ST): o valor devolvido por item sai ajustado nessa mesma proporção.">
                    Valor por item ajustado em {((devValores.fatorAcrescimo - 1) * 100).toFixed(1)}% pro rata do acréscimo da NF original
                  </div>
                )}
              </div>
              <button data-arato-button="icon" onClick={() => setDevModal(false)} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 20, color: "var(--text-3)", lineHeight: 1, marginLeft: 16 }}>×</button>
            </div>

            <div data-arato-dialog-body="true" style={{ padding: 24 }}>
              {devErr && (
                <div style={{ background: "#FCEBEB", border: "0.5px solid #F5C6C6", borderRadius: 8, padding: "10px 14px", fontSize: 13, color: "#791F1F", marginBottom: 16 }}>{devErr}</div>
              )}

              {/* Emitir pelo Arato × registrar NF já emitida em outro sistema */}
              <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center", marginBottom: 12, padding: "8px 12px", background: "var(--bg-page)", borderRadius: 8, fontSize: 12 }}>
                <label style={{ display: "flex", gap: 6, alignItems: "center", cursor: "pointer" }}><input type="radio" checked={!devExterna} onChange={() => setDevExterna(false)} /> Emitir a NF-e pelo Arato (SEFAZ)</label>
                <label style={{ display: "flex", gap: 6, alignItems: "center", cursor: "pointer" }}><input type="radio" checked={devExterna} onChange={() => setDevExterna(true)} /> Já emitida em outro sistema — só registrar</label>
              </div>
              {devExterna && (
                <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 2fr", gap: 12, marginBottom: 12 }}>
                  <div><label data-arato-label="true" style={lbl}>Nº da NF de devolução *</label><input value={devExt.numero} onChange={e => setDevExt(p => ({ ...p, numero: e.target.value.replace(/\D/g, "") }))} style={inp} /></div>
                  <div><label data-arato-label="true" style={lbl}>Série</label><input value={devExt.serie} onChange={e => setDevExt(p => ({ ...p, serie: e.target.value.replace(/\D/g, "") }))} placeholder="da chave, se vazio" style={inp} /></div>
                  <div><label data-arato-label="true" style={lbl}>Chave de acesso (44 dígitos)</label><input value={devExt.chave} onChange={e => setDevExt(p => ({ ...p, chave: e.target.value.replace(/\D/g, "").slice(0, 44) }))} placeholder="opcional" style={inp} /></div>
                </div>
              )}

              {/* Cabeçalho da devolução */}
              <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 12, marginBottom: 16 }}>
                <div>
                  <label data-arato-label="true" style={lbl}>Data de Emissão</label>
                  <InputData type="date" value={devData} onChange={e => setDevData(e.target.value)} style={inp} />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Vencimento da CR</label>
                  <InputData type="date" value={devVenc} onChange={e => setDevVenc(e.target.value)} placeholder="Opcional" style={inp} />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>CFOP padrão (vale para todos os itens; ajuste por item abaixo)</label>
                  <SelectField value={devCfop} onChange={e => { setDevCfop(e.target.value); setDevItens(prev => prev.map(x => ({ ...x, cfop: e.target.value }))); }} style={inp}>
                    {CFOPS_DEVOLUCAO.map(c => <option key={c.v} value={c.v}>{c.l}</option>)}
                  </SelectField>
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Observações</label>
                  <input value={devObs} onChange={e => setDevObs(e.target.value)} placeholder="Opcional" style={inp} />
                </div>
              </div>

              {/* Grid de itens */}
              {devItens.length === 0 ? (
                <div style={{ textAlign: "center", padding: "30px 20px", color: "var(--text-3)", fontSize: 13 }}>
                  {devAnteriores.length > 0 ? (
                    <>
                      <strong style={{ color: "var(--text-1)" }}>Esta NF já foi devolvida — não há saldo a devolver.</strong>
                      <div style={{ marginTop: 6 }}>{devAnteriores.map(d => `NF ${d.numero}${d.data_emissao ? ` de ${d.data_emissao.slice(0, 10).split("-").reverse().join("/")}` : ""} (${fmtBRL(Number(d.valor_total))})`).join(" · ")}</div>
                      <div style={{ marginTop: 6, fontSize: 12 }}>Para refazer, estorne a devolução em Documentos Fiscais (ela aparece como NF de devolução ligada a esta).</div>
                    </>
                  ) : "Nenhum item de estoque ou de Apropriação Direta com saldo a devolver na NF de origem."}
                </div>
              ) : (
                <div style={{ border: "0.5px solid var(--border-table)", borderRadius: 10, overflow: "hidden", marginBottom: 20 }}>
                  {!devExterna && <div style={{ padding: "10px 12px", borderBottom: "0.5px solid var(--border-table)", maxWidth: 420 }}><SeletorIE ies={iesDaDevolucao} value={devIeId} onChange={setDevIeId} inp={{ ...inp, width: "100%" }} lbl={lbl} /></div>}
                  <div style={{ display: "grid", gridTemplateColumns: "2fr 70px 90px 100px 110px 250px", background: "var(--bg-page)", borderBottom: "0.5px solid var(--border-table)" }}>
                    {["Produto", "Unidade", "Qtd Original", "Qtd Devolver", "Valor Devolução", "CFOP deste produto"].map((h, i) => (
                      <div key={i} style={{ padding: "7px 12px", fontSize: 10, fontWeight: 600, color: "var(--text-2)" }}>{h}</div>
                    ))}
                  </div>
                  {devItens.map(it => (
                    <div data-arato-item-grid="true" key={it.key} style={{ display: "grid", gridTemplateColumns: "2fr 70px 90px 100px 110px 250px", borderBottom: "0.5px solid #F0F2F7", alignItems: "center" }}>
                      <div style={{ padding: "8px 12px", fontSize: 13, color: "var(--text-1)" }}>
                        {it.descricao_produto}
                        {it.tipo_apropiacao === "direto" && <span style={{ marginLeft: 6, fontSize: 10, fontWeight: 600, color: "#7B4A00", background: "#FBF3E0", borderRadius: 4, padding: "1px 6px" }}>Aprop. Direta: reverte o custo</span>}
                        {it.qtdOriginalNF != null && it.unidadeOriginalNF && it.unidadeOriginalNF !== it.unidade && (
                          <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 2 }}>
                            NF original: {it.qtdOriginalNF.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} {it.unidadeOriginalNF}
                          </div>
                        )}
                      </div>
                      <div style={{ padding: "8px 12px", fontSize: 12, color: "var(--text-2)" }}>{it.unidade}</div>
                      <div style={{ padding: "8px 12px", fontSize: 12, color: "var(--text-3)", textAlign: "center" }}>
                        {it.qtdOriginal.toLocaleString("pt-BR", { maximumFractionDigits: 3 })}
                      </div>
                      <div style={{ padding: "6px 8px" }}>
                        <InputNumerico
                          decimais={3}
                          min={0}
                          max={it.qtdOriginal}
                          value={it.quantidade_devolver || ""}
                          onChange={v => {
                            const qtd = Math.min(parseFloat(v) || 0, it.qtdOriginal);
                            setDevItens(prev => prev.map(x =>
                              x.key === it.key
                                ? { ...x, quantidade_devolver: qtd, valor_total: qtd * x.valor_unitario }
                                : x
                            ));
                          }}
                          style={{ ...inp, padding: "5px 8px", fontSize: 12, border: it.quantidade_devolver > 0 ? "0.5px solid #E24B4A" : "0.5px solid var(--border-table)" }}
                        />
                      </div>
                      <div style={{ padding: "8px 12px", fontSize: 13, fontWeight: 600, color: it.quantidade_devolver > 0 ? "#E24B4A" : "var(--text-muted)", textAlign: "right" }}>
                        {it.quantidade_devolver > 0 ? fmtBRL(it.valor_total) : "—"}
                        {it.quantidade_devolver > 0 && (() => {
                          const pd = precoEDescontoDoItem(it.quantidade_devolver, it.valor_unitario_bruto, it.valor_total);
                          return pd.valor_desconto > 0 ? (
                            <div style={{ fontSize: 10, fontWeight: 400, color: "var(--text-3)", marginTop: 2 }} title="Na NF-e: valor cheio do produto, desconto e líquido, como na NF de origem">
                              cheio {fmtBRL(Math.round(it.quantidade_devolver * pd.valor_unitario * 100) / 100)} · desc. {fmtBRL(pd.valor_desconto)}
                            </div>
                          ) : null;
                        })()}
                      </div>
                      <div style={{ padding: "6px 8px" }}>
                        <select value={it.cfop} onChange={e => setDevItens(prev => prev.map(x => x.key === it.key ? { ...x, cfop: e.target.value } : x))} style={{ ...inp, padding: "5px 6px", fontSize: 12 }}>
                          {CFOPS_DEVOLUCAO.map(c => <option key={c.v} value={c.v}>{c.l}</option>)}
                        </select>
                      </div>
                      {!["5556", "6556"].includes(it.cfop) && !devExterna && it.quantidade_devolver > 0 && (
                        <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: 8, padding: "2px 12px 8px", fontSize: 11, color: "var(--text-2)" }}>
                          <label>CST do ICMS
                            <select value={it.cstIcms} onChange={e => setDevItens(prev => prev.map(x => x.key === it.key ? { ...x, cstIcms: e.target.value } : x))} style={{ ...inp, marginLeft: 6, padding: "3px 6px", fontSize: 12, width: "auto" }} title="Vazio = automático pelo CFOP">
                              <option value="">Automático ({cstExibicaoPorCfop(it.cfop)})</option>
                              {OPCOES_CST_ICMS.map(o => <option key={o.v} value={o.v}>{o.rotulo}</option>)}
                            </select>
                          </label>
                        </div>
                      )}
                      {["5556", "6556"].includes(it.cfop) && !devExterna && (
                        <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: 10, padding: "4px 12px 8px", fontSize: 11, color: "var(--text-2)", background: "#FBF3E0" }}>
                          <span><b>CST 20</b> (base reduzida) —</span>
                          <label>Redução da base %
                            <input value={it.pRedBC} onChange={e => setDevItens(prev => prev.map(x => x.key === it.key ? { ...x, pRedBC: e.target.value } : x))} style={{ ...inp, width: 70, marginLeft: 6, padding: "3px 6px", fontSize: 12 }} placeholder="obrig." />
                          </label>
                          <label>Alíquota ICMS %
                            <input value={it.pICMS} onChange={e => setDevItens(prev => prev.map(x => x.key === it.key ? { ...x, pICMS: e.target.value } : x))} style={{ ...inp, width: 70, marginLeft: 6, padding: "3px 6px", fontSize: 12 }} placeholder={it.cfop === "5556" ? "17" : "12"} />
                          </label>
                        </div>
                      )}
                    </div>
                  ))}
                  {/* Rodapé total */}
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 24, padding: "10px 16px", background: "var(--bg-card)", borderTop: "0.5px solid var(--border-table)" }}>
                    <span style={{ fontSize: 12, color: "var(--text-2)" }}>
                      Itens selecionados: <strong>{devItens.filter(i => i.quantidade_devolver > 0).length}</strong>
                    </span>
                    <span style={{ fontSize: 12, color: "var(--text-2)" }}>
                      Total da devolução: <strong style={{ color: "#E24B4A" }}>
                        {fmtBRL(devItens.reduce((s, i) => s + i.valor_total, 0))}
                      </strong>
                    </span>
                  </div>
                </div>
              )}

              {/* Ações */}
              <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <button data-arato-button="secondary" style={btnR} onClick={() => setDevModal(false)}>Cancelar</button>
                {!devExterna && (
                  <button data-arato-button="secondary" onClick={() => comJanelaEspelho(j => confirmarDevolucao(j))}
                    disabled={devSaving || devItens.filter(i => i.quantidade_devolver > 0).length === 0}
                    title="DANFE da devolução montado como será transmitido, marcado como espelho (sem valor fiscal). Nada é enviado à SEFAZ."
                    style={{ ...btnR, background: "#D5E8F5", color: "#0B2D50", borderColor: "#1A4870", fontWeight: 600 }}>📄 Espelho</button>
                )}
                <button data-arato-button="toggle"
                  onClick={() => confirmarDevolucao()}
                  disabled={devSaving || devItens.filter(i => i.quantidade_devolver > 0).length === 0}
                  style={{ ...btnV, background: devSaving ? "#ccc" : "#E24B4A", cursor: devSaving ? "default" : "pointer" }}
                >
                  {devSaving ? "Processando…" : devExterna ? "↩ Registrar Devolução" : "↩ Emitir Devolução"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {modalReclass && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex:2000 }}>
          <div data-arato-dialog="form" style={{ background: "var(--bg-card)", borderRadius: 14, width: "100%", maxWidth: 480, margin: "0 20px", boxShadow: "0 4px 20px rgba(11,45,80,0.10)" }}>
            {/* Cabeçalho */}
            <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ padding: "18px 22px 14px", borderBottom: "0.5px solid var(--bg-tag)", display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
              <div data-arato-dialog-body="true">
                <div data-arato-dialog-body="true" style={{ fontSize: 15, fontWeight: 700, color: "var(--text-1)" }}>Reclassificar NF</div>
                <div data-arato-dialog-body="true" style={{ fontSize: 12, color: "var(--text-3)", marginTop: 2 }}>
                  NF {modalReclass.numero}/{modalReclass.serie} — {modalReclass.emitente_nome}
                </div>
                <div data-arato-dialog-body="true" style={{ fontSize: 11, color: "#C9921B", marginTop: 4, background: "#FBF3E0", display: "inline-block", padding: "2px 8px", borderRadius: 6 }}>
                  Altera apenas a classificação. Os lançamentos financeiros gerados não são afetados.
                </div>
              </div>
              <button data-arato-button="icon" onClick={() => setModalReclass(null)} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 20, color: "var(--text-3)", lineHeight: 1, marginLeft: 12 }}>×</button>
            </div>
            <div data-arato-dialog-body="true" style={{ padding: "20px 22px" }}>
              {reclassErr && (
                <div style={{ background: "#FCEBEB", border: "0.5px solid #F5C6C6", borderRadius: 8, padding: "10px 14px", fontSize: 13, color: "#791F1F", marginBottom: 16 }}>
                  {reclassErr}
                </div>
              )}
              <div data-arato-dialog-body="true" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div>
                  <label data-arato-label="true" style={lbl}>Operação Gerencial</label>
                  <SelectBusca
                    value={reclassOpId}
                    onChange={setReclassOpId}
                    options={reclassOps.map(o => ({ aliases:o.ids_equivalentes,value: o.id, label: `${o.classificacao} — ${o.descricao}`, group: (o.classificacao ?? "").split(".").slice(0, 3).join(".") }))}
                    placeholder="— sem operação —"
                    style={inp}
                  />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Centro de Custo</label>
                  <SelectField value={reclassCC} onChange={e => setReclassCC(e.target.value)} style={inp}>
                    <option value="">— sem centro de custo —</option>
                    {centros.filter(c => !centros.some(x => x.parent_id === c.id)).map(cc => (
                      <option key={cc.id} value={cc.id}>{cc.nome}</option>
                    ))}
                  </SelectField>
                </div>
              </div>
            </div>
            {/* Rodapé */}
            <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ padding: "14px 22px 18px", borderTop: "0.5px solid var(--bg-tag)", display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button data-arato-button="secondary" style={btnR} onClick={() => setModalReclass(null)}>Cancelar</button>
              <button data-arato-button="toggle"
                onClick={salvarReclassificacao}
                disabled={reclassSaving}
                style={{ ...btnV, background: reclassSaving ? "var(--text-muted)" : "#C9921B", cursor: reclassSaving ? "default" : "pointer" }}
              >
                {reclassSaving ? "Salvando…" : "Salvar Reclassificação"}
              </button>
            </div>
          </div>
        </div>
      )}

    </>
  );
}
