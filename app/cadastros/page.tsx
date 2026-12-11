"use client";
import { bancoTemMarcasPorDocumento, ogAceitaDocumento } from "../../lib/og-documentos";
import OpcoesUnidade from "../../components/OpcoesUnidade";
import {useOperationalPresentation} from '../../components/arato-layout/presentation-mode';
import NativeRowActions from '../../components/arato-layout/NativeRowActions';
import NativeCadastroDialog from '../../components/arato-layout/NativeCadastroDialog';

import { aplicarPadraoRelatorio } from "../../lib/relatorios/layout";
import { hojeLocal } from "../../lib/data-local";
import { OperationalButton, OperationalFilters, OperationalGrid, OperationalHeading } from "../../components/OperationalUI";
import SelectField from "../../components/SelectField";
import InputData from "../../components/InputData";
import { confirmarAcao } from "../../components/ConfirmarAcao";
import { useState, useEffect, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { SemPermissao, usePodeAbrir } from "../../components/GuardRota";
import { modulosDaRota } from "../../lib/rotas-permissao";
import TopNav from "../../components/TopNav";
import {
  listarFazendas, criarFazenda, atualizarFazenda, excluirFazenda,
  listarTalhoes, criarTalhao, atualizarTalhao,
  listarProdutores, listarProdutoresDaConta, criarProdutor, atualizarProdutor, excluirProdutor,
  criarContaTenant,
  listarEmpresas, criarEmpresa, atualizarEmpresa, excluirEmpresa,
  listarMatriculas, criarMatricula, atualizarMatricula, excluirMatricula,
  listarArrendamentos, salvarArrendamentos,
  listarPessoas, listarPessoasDaConta, criarPessoa, atualizarPessoa, excluirPessoa,
  listarAnosSafra, criarAnoSafra, atualizarAnoSafra, excluirAnoSafra, encerrarAnoSafra, reabrirAnoSafra,
  listarCiclos, criarCiclo, atualizarCiclo, excluirCiclo,
  listarMaquinas, criarMaquina, atualizarMaquina, excluirMaquina, excluirMaquinas,
  listarContratosFinanceiros,
  listarBombas, criarBomba, atualizarBomba, excluirBomba,
  listarFuncionarios, criarFuncionario, atualizarFuncionario, excluirFuncionario, listarFuncoes, salvarFuncao, excluirFuncao,
  listarPremiacoesFuncionario, criarPremiacao, excluirPremiacao, criarLancamento,
  listarFeriasFuncionario, sincronizarPeriodosFerias, processarFolhaMensal,
  listarGrupos, criarGrupo, atualizarGrupo, excluirGrupo,
  listarUsuarios, criarUsuario, atualizarUsuario, excluirUsuario,
  listarDepositos, criarDeposito, atualizarDeposito, excluirDeposito,
  listarBenfeitorias, criarBenfeitoria, atualizarBenfeitoria, excluirBenfeitoria,
  listarBens, criarBem, atualizarBem, excluirBem, vincularConsorciosBem, listarConsorciosContemplados,
  listarGruposInsumo, listarGruposInsumoDaConta, criarGrupoInsumo, atualizarGrupoInsumo, excluirGrupoInsumo,
  listarSubgruposInsumo, listarSubgruposInsumoDaConta, criarSubgrupoInsumo, atualizarSubgrupoInsumo, excluirSubgrupoInsumo,
  seederGruposInsumo,
  seederProdutosAgricolas,
  listarTiposPessoa, listarTiposPessoaDaConta, criarTipoPessoa, atualizarTipoPessoa, excluirTipoPessoa,
  listarCentrosCustoGeral, listarCentrosCustoGeralDaConta, criarCentroCusto, atualizarCentroCusto, excluirCentroCusto,
  listarCategoriasLancamento, criarCategoriaLancamento, atualizarCategoriaLancamento, excluirCategoriaLancamento,
  listarInsumosParaConta, criarInsumo, atualizarInsumo, excluirInsumo,
  listarFormasPagamento, listarFormasPagamentoDaConta, criarFormaPagamento, atualizarFormaPagamento, excluirFormaPagamento,
  listarOperacoesGerenciais, criarOperacaoGerencial, atualizarOperacaoGerencial, excluirOperacaoGerencial,
  listarBancos, listarContas, criarConta, atualizarContaBancaria, excluirConta,
  listarPlanoContas,
  listarPrincipiosAtivos, criarPrincipioAtivo, atualizarPrincipioAtivo, excluirPrincipioAtivo,
  listarNomesComerciais, salvarNomeComercial, excluirNomeComercial,
  listarIEsDoProdutor, salvarIEsDoProdutor, listarEmpresasDoProdutor,
  listarImoveisUrbanos, criarImovelUrbano, atualizarImovelUrbano, excluirImovelUrbano,
  excluirTalhao, listarArrendamentosTalhao, salvarArrendamentosTalhao, listarArrendamentosUsadosFazenda,
  listarDocumentacaoTalhao, salvarDocumentacaoTalhao, insumoTemMovimento,
} from "../../lib/db";
import { useAuth } from "../../components/AuthProvider";
import { supabase } from "../../lib/supabase";
import { planoContasPadrao, labelConta, type ContaContabil } from "../../lib/planoContas";
import { seedOperacoesGerenciais } from "../../lib/seedOperacoesGerenciais";
import InputMonetario from "../../components/InputMonetario";
import InputNumerico from "../../components/InputNumerico";
import { lerCoordenada, separarParColado } from "../../lib/geo/coordenada";
import ProdutorCombo from "../../components/ProdutorCombo";
import SelectBusca from "../../components/SelectBusca";
import { liquidoCarteira } from "../../lib/folha-calculo";
import ConcederFeriasModal from "../../components/ConcederFeriasModal";
import RescisaoFuncionario from "../../components/RescisaoFuncionario";
import { cancelarConcessaoFerias, marcarFeriasGozada } from "../../lib/rh-financeiro";
import { ncmPadraoDoProduto, fmtNcm } from "../../lib/fiscal/ncm-produtos";
import type {
  Fazenda as FazendaDB, Talhao, Arrendamento,
  Produtor, ProdutorIE, Empresa, MatriculaImovel, Pessoa,
  AnoSafra, Ciclo, CicloTalhao, Maquina, BombaCombustivel,
  Funcionario, FuncionarioPremiacao, FuncionarioFerias, GrupoUsuario, Usuario, Deposito,
  GrupoInsumo, SubgrupoInsumo, TipoPessoa, CentroCusto, CategoriaLancamento, Funcao,
  Insumo, OperacaoGerencial, FormaPagamento, PadraoClassificacao, ContaBancaria, Banco,
  PrincipioAtivo, NomeComercial, ContratoFinanceiro, UnidadeMedida, Cultura as CulturaItem,
  ImovelUrbano, Benfeitoria, Bem, TipoBem,
} from "../../lib/supabase";

// ── Local types for inline editing ──────────────────────────
type ArrFaz = {
  _key: string;
  id?: string;
  proprietario_id: string;
  proprietario_nome: string;
  area_ha: string;
  forma_pagamento: "sc_soja" | "sc_milho" | "sc_soja_milho" | "brl";
  sc_ha: string;         // sacas soja/ha (sc_soja e sc_soja_milho)
  sc_milho_ha: string;   // sacas milho/ha (sc_milho e sc_soja_milho)
  valor_brl: string;
  ano_safra_id: string;
  inicio: string;
  vencimento: string;
  renovacao_auto: boolean;
  observacao: string;
  produtor_id: string;
  produtor_id_2: string;
  ie_id: string;
  aberto: boolean;
  mats: { _key: string; id?: string; numero: string; area_ha: string; cartorio: string }[];
};
type FazMatLocal = {
  _key: string;
  id?: string;
  produtor_id: string;
  numero: string;
  cartorio: string;
  area_ha: string;
  descricao: string;
  em_garantia: boolean;
  garantia_banco: string;
  garantia_valor: string;
  garantia_vencimento: string;
};

type TabCad = "produtores" | "empresas" | "fazendas" | "funcionarios" | "pessoas" | "safras" | "insumos" | "produtos" | "itens" | "depositos" | "maquinas" | "benfeitorias" | "bens" | "combustivel" | "grupos_insumo" | "centros_custo" | "formas_pagamento" | "operacoes_gerenciais" | "padroes_classificacao" | "contas_bancarias" | "historico_fiscal" | "principios_ativos" | "unidades_medida" | "culturas" | "imoveis_urbanos" | "cartoes_credito";

type TabGroup = { group: string; tabs: { key: TabCad; label: string }[] };

const TAB_GROUPS: TabGroup[] = [
  { group: "Cadastros Gerais", tabs: [
    { key: "produtores",      label: "Produtores"      },
    { key: "empresas",        label: "Empresas"        },
    { key: "fazendas",        label: "Fazendas"        },
    { key: "funcionarios",    label: "Funcionários"    },
    { key: "pessoas",         label: "Pessoas"         },
    { key: "imoveis_urbanos", label: "Imóveis Urbanos" },
  ]},
  { group: "Cadastros Técnicos", tabs: [
    { key: "safras",                  label: "Safras"                    },
    { key: "insumos",                 label: "Insumos"                   },
    { key: "produtos",                label: "Produtos Agrícolas"        },
    { key: "itens",                   label: "Itens Gerais"              },
    { key: "depositos",               label: "Depósitos & Armazéns"      },
    { key: "combustivel",             label: "Combustíveis & Lubrificantes" },
    { key: "grupos_insumo",           label: "Grupos de Insumos"         },
    { key: "culturas",                 label: "Culturas"                  },
    { key: "padroes_classificacao",   label: "Padrões de Classificação"  },
    { key: "principios_ativos",       label: "Princípios Ativos (BOT)"   },
    { key: "unidades_medida",         label: "Unidades de Medida"        },
  ]},
  { group: "Patrimônio", tabs: [
    { key: "maquinas",     label: "Máquinas e Veículos" },
    { key: "benfeitorias", label: "Benfeitorias"        },
    { key: "bens",         label: "Bens (Alienação)"   },
  ]},
  { group: "Financeiro", tabs: [
    { key: "centros_custo",        label: "Centros de Custo"     },
    { key: "operacoes_gerenciais", label: "Operações Gerenciais" },
    { key: "historico_fiscal",     label: "Histórico Fiscal (CFOPs)" },
    { key: "formas_pagamento",     label: "Formas de Pagamento"  },
    { key: "contas_bancarias",     label: "Contas Bancárias"     },
    { key: "cartoes_credito",      label: "Cartões de Crédito"   },
  ]},
];

const ESTADOS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];
const SOLOS   = ["LVdf","LAd","LVd","NVef","CXbd","PVAd","RQo"];
const CULTURAS = ["Soja","Milho","Algodão","Trigo","Sorgo","Feijão","Arroz"];
const MODULOS_GRUPOS = [
  { grupo: "Geral",          modulos: [
    { id: "dashboard",            label: "Dashboard"                        },
    { id: "mapa",                 label: "Mapa de Propriedades"             },
  ]},
  { grupo: "Lavoura",        modulos: [
    { id: "lavoura",              label: "Operações de Lavoura"             },
    { id: "lavoura_planejamento", label: "Planejamento de Safra"            },
    { id: "lavoura_relatorios",   label: "Relatórios de Lavoura"           },
  ]},
  { grupo: "Comercial",      modulos: [
    { id: "contratos",            label: "Contratos de Grãos"              },
    { id: "expedicao",            label: "Expedição de Grãos"              },
    { id: "arrendamento",         label: "Contratos de Arrendamento"       },
  ]},
  { grupo: "Compras",        modulos: [
    { id: "compras",              label: "Pedidos de Compra"               },
    { id: "nf_entrada",           label: "NF de Produtos (Entrada)"        },
    { id: "nf_servico",           label: "NF de Serviços (Entrada)"        },
  ]},
  { grupo: "Estoque",        modulos: [
    { id: "estoque",              label: "Posição & Movimentações"         },
    { id: "romaneio_entrada",     label: "Romaneio de Entrada"             },
  ]},
  { grupo: "Financeiro",     modulos: [
    { id: "fin_pagar",            label: "Contas a Pagar"                  },
    { id: "fin_receber",          label: "Contas a Receber"                },
    { id: "fin_contratos",        label: "Contratos Financeiros"           },
    { id: "apoio_financeiro",     label: "Apoio Financeiro"                },
    { id: "fin_seguros",          label: "Seguros & Consórcios"            },
    { id: "fin_tesouraria",       label: "Tesouraria"                      },
    { id: "fin_relatorios",       label: "Relatórios Financeiros"          },
  ]},
  { grupo: "Transporte",     modulos: [
    { id: "transporte",           label: "CT-e & MDF-e"                    },
  ]},
  { grupo: "Fiscal",         modulos: [
    { id: "fiscal_nfe",           label: "Monitor NF-e"                    },
    { id: "fiscal_sped",          label: "LCDPR / SPED Contábil"           },
  ]},
  { grupo: "Custos & BI",   modulos: [
    { id: "custos",               label: "DRE & Custo / ha"                },
    { id: "bi",                   label: "BI & Indicadores"                },
  ]},
  { grupo: "Algodão",        modulos: [
    { id: "algodao",              label: "Módulo Algodão (add-on)"         },
  ]},
  { grupo: "Configurações",  modulos: [
    { id: "cadastros",            label: "Cadastros"                       },
    { id: "conf_fiscal",          label: "Parâmetros Fiscais / NF-e"       },
    { id: "conf_financeiro",      label: "Plano de Contas / Operações"     },
    { id: "conf_contabilidade",   label: "Contabilidade"                   },
    { id: "usuarios",             label: "Usuários & Permissões"           },
  ]},
];
const MODULOS = MODULOS_GRUPOS.flatMap(g => g.modulos.map(m => m.id));

const inp: React.CSSProperties = { width: "100%", padding: "8px 10px", border: "0.5px solid var(--border-table)", borderRadius: 8, fontSize: 13, color: "var(--text-1)", background: "var(--bg-card)", boxSizing: "border-box", outline: "none" };
const lbl: React.CSSProperties = { fontSize: 11, color: "var(--text-2)", marginBottom: 4, display: "block" };
const btnV: React.CSSProperties = { padding: "8px 18px", background: "#1A5C38", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, cursor: "pointer", fontSize: 13 };
const btnR: React.CSSProperties = { padding: "8px 18px", border: "0.5px solid var(--border-table)", borderRadius: 8, background: "transparent", cursor: "pointer", fontSize: 13, color: "var(--text-1)" };
const btnX: React.CSSProperties = { padding: "4px 10px", border: "0.5px solid #E24B4A50", borderRadius: 6, background: "#FCEBEB", cursor: "pointer", fontSize: 11, color: "#791F1F" };
const btnE: React.CSSProperties = { padding: "4px 10px", border: "0.5px solid var(--border-table)", borderRadius: 6, background: "transparent", cursor: "pointer", fontSize: 11, color: "#666" };

function diasAteDate(d: string): number {
  return Math.ceil((new Date(d).getTime() - Date.now()) / 86400000);
}

function badge(texto: string, bg = "#E8E8E8", color = "#0D0D0D") {
  return <span style={{ fontSize: 10, background: bg, color, padding: "2px 7px", borderRadius: 8, fontWeight: 600 }}>{texto}</span>;
}

function maskCpfCnpj(v: string, tipo: "pf" | "pj") {
  const d = v.replace(/\D/g, "");
  if (tipo === "pf") {
    if (d.length <= 3)  return d;
    if (d.length <= 6)  return d.replace(/(\d{3})(\d+)/, "$1.$2");
    if (d.length <= 9)  return d.replace(/(\d{3})(\d{3})(\d+)/, "$1.$2.$3");
    return d.slice(0, 11).replace(/(\d{3})(\d{3})(\d{3})(\d{1,2})/, "$1.$2.$3-$4");
  }
  if (d.length <= 2)  return d;
  if (d.length <= 5)  return d.replace(/(\d{2})(\d+)/, "$1.$2");
  if (d.length <= 8)  return d.replace(/(\d{2})(\d{3})(\d+)/, "$1.$2.$3");
  if (d.length <= 12) return d.replace(/(\d{2})(\d{3})(\d{3})(\d+)/, "$1.$2.$3/$4");
  // Com 13 dígitos (ainda digitando o 2º dígito verificador), o regex antigo exigia
  // os 14 completos e não formatava nada — o campo ficava sem pontuação por um instante
  // ("0000000000019"), confundindo quem está digitando e levando a erros de dígito.
  const dd = d.slice(0, 14);
  const base = dd.slice(0, 12).replace(/(\d{2})(\d{3})(\d{3})(\d+)/, "$1.$2.$3/$4");
  const resto = dd.slice(12);
  return resto ? `${base}-${resto}` : base;
}

function maskPhone(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length === 0) return "";
  if (d.length <= 2)  return `(${d}`;
  if (d.length <= 6)  return `(${d.slice(0,2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0,2)}) ${d.slice(2,6)}-${d.slice(6)}`;
  return `(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}`;
}

function maskCep(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 8);
  if (d.length <= 5) return d;
  return `${d.slice(0,5)}-${d.slice(5)}`;
}

// ── Modal wrapper ──────────────────────────────────────
function Modal({ titulo, subtitulo, onClose, children, width = 860 }: { titulo: string; subtitulo?: string; onClose: () => void; children: React.ReactNode; width?: number }) {
  const nativePresentation=useOperationalPresentation();if(nativePresentation)return <NativeCadastroDialog titulo={titulo} subtitulo={subtitulo} onClose={onClose} width={width}>{children}</NativeCadastroDialog>;return (
    <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex:2000 }}
      >
      <div data-arato-dialog={width >= 680 ? "page" : "form"} style={{ background: "var(--bg-card)", borderRadius: 14, padding: 28, width, maxWidth: "96vw", maxHeight: "94vh", overflowY: "auto" }}>
        <div data-arato-dialog-body="true" style={{ fontWeight: 600, fontSize: 15, color: "var(--text-1)", marginBottom: subtitulo ? 2 : 18 }}>{titulo}</div>
        {subtitulo && <div style={{ fontSize: 12, color: "var(--text-2)", marginBottom: 18 }}>{subtitulo}</div>}
        {children}
      </div>
    </div>
  );
}

// ── Linha de tabela padrão ──────────────────────────────
function TH({ cols }: { cols: string[] }) {
  return (
    <thead>
      <tr style={{ background: "var(--bg-page)" }}>
        {cols.map((c, i) => (
          <th key={i} style={{ padding: "8px 14px", textAlign: i === 0 ? "left" : "center", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)", whiteSpace: "nowrap" }}>{c}</th>
        ))}
      </tr>
    </thead>
  );
}

// ══════════════════════════════════════════════════════
// PÁGINA PRINCIPAL
// ══════════════════════════════════════════════════════
function CadastrosInner() {
  const params = useSearchParams();
  const router = useRouter();
  const { fazendaId, fazendaIds, contaId, userRole } = useAuth();
  const [aba, setAba] = useState<TabCad>((params.get("tab") as TabCad) ?? "produtores");
  // Cada aba pertence a um módulo do grupo de usuários (Máquinas, Fazendas, Safras, Classificação × Cadastros)
  const modulosAba = modulosDaRota("/cadastros", "?tab=" + aba);
  const podeAba = usePodeAbrir(modulosAba);

  // Sincroniza a aba sempre que o query param ?tab= mudar na URL
  useEffect(() => {
    const tab = params.get("tab") as TabCad | null;
    // A aba antiga de Usuários & Permissões gravava os grupos no formato antigo (desfazia a regra de 16/11/2026):
    // grupos e usuários ficam só em Configurações → Usuários e Permissões.
    if ((tab as string) === "usuarios") { router.replace("/configuracoes/usuarios"); return; }
    if (tab) setAba(tab);
  }, [params, router]);

  // ── Estado global ──
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro]         = useState<string | null>(null);
  const [erroModal, setErroModal] = useState("");

  // ── Produtores ──
  const [produtores, setProdutores]   = useState<Produtor[]>([]);
  const [modalProd, setModalProd]     = useState(false);
  const [editProd, setEditProd]       = useState<Produtor | null>(null);
  const [fProd, setFProd]             = useState({ nome: "", tipo: "pf" as "pf"|"pj", incra: "", cpf_cnpj: "", inscricao_est: "", email: "", telefone: "", cep: "", logradouro: "", numero: "", complemento: "", bairro: "", municipio: "", municipio_ibge: "", estado: "MT", razao_social: "", regime_tributario: "", car: "", nirf: "", itr: "", email_relatorios: "", _empresaId: "" });
  // Mapa produtor_id → empresa_id para Produtores PJ (preenchido ao salvar/carregar)
  const [prodEmpresaMap, setProdEmpresaMap] = useState<Record<string, string>>({});
  const [buscandoCep, setBuscandoCep] = useState(false);
  const [escolhaSintegra, setEscolhaSintegra] = useState<{ opcoes: OpcaoSintegra[]; aoEscolher: (o: OpcaoSintegra) => void } | null>(null);
  const [consultandoSintegra, setConsultandoSintegra] = useState<string | null>(null); // "new" | `existing-${idx}` | null
  const [tabProd, setTabProd]         = useState<"dados"|"ies">("dados");
  const [prodIEs, setProdIEs]         = useState<ProdutorIE[]>([]);
  const [prodEmpresas, setProdEmpresas] = useState<Empresa[]>([]); // empresas (PJ) deste produtor — IE pode vincular a uma delas em vez de a uma fazenda
  const [newIE, setNewIE]             = useState({ inscricao_estadual: "", municipio: "", estado: "MT", fazenda_id: "", empresa_id: "", cep: "", logradouro: "", numero: "", complemento: "", bairro: "", municipio_ibge: "" });
  const [ieEditandoEndereco, setIeEditandoEndereco] = useState<number | null>(null);

  // ── Fazendas ──
  const [fazendas, setFazendas]       = useState<FazendaDB[]>([]);
  const fazIdEff: string | null = fazendaId ?? (fazendas.length > 0 ? fazendas[0].id : null);
  // Fazenda de trabalho — seletor explícito no topo da página, usado em todos os modais
  const [talhoes, setTalhoes]         = useState<Record<string, Talhao[]>>({});
  const [matriculas, setMatriculas]   = useState<Record<string, MatriculaImovel[]>>({});
  const [expandFaz, setExpandFaz]     = useState<Set<string>>(new Set());
  const [modalFaz, setModalFaz]       = useState(false);
  // Documentos das abas CAR/NIRF/ITR/CCIR por fazenda, para o resumo do card. O card lia só os campos antigos da
  // fazenda (car/itr/nirf) e mostrava "—" com os documentos cadastrados nas abas (achado 04/12/2026).
  const [docsFaz, setDocsFaz]         = useState<Record<string, { car: string[]; nirf: string[]; itr: string[]; ccir: string[] }>>({});
  const [editFaz, setEditFaz]         = useState<FazendaDB | null>(null);
  const [tabFaz, setTabFaz]           = useState<"geral"|"matriculas"|"cars"|"nirfs"|"itrs"|"ccirs"|"arrendamentos">("geral");
  type FazCar  = { _key: string; id?: string; numero: string; status: string; area_ha: string; vencimento: string; observacao: string; mats_vinculadas: string[] };
  type FazNirf = { _key: string; id?: string; numero: string; situacao: string; area_ha: string; vencimento: string; vencimento_salvo: string; observacao: string; mats_vinculadas: string[] };
  type FazItr  = { _key: string; id?: string; exercicio: string; numero_declaracao: string; nirf_numero: string; vencimento: string; area_tributavel_ha: string; valor_apurado: string; status_pagamento: string; observacao: string; mats_vinculadas: string[] };
  type FazCcir = { _key: string; id?: string; numero: string; exercicio: string; vencimento: string; area_ha: string; modulo_fiscal: string; situacao: string; observacao: string; mats_vinculadas: string[] };
  const [fazCars,  setFazCars]  = useState<FazCar[]>([]);
  const [fazNirfs, setFazNirfs] = useState<FazNirf[]>([]);
  const [fazItrs,  setFazItrs]  = useState<FazItr[]>([]);
  const [fazCcirs, setFazCcirs] = useState<FazCcir[]>([]);
  const [buscandoCepFaz, setBuscandoCepFaz] = useState(false);
  const [cepAutoOk, setCepAutoOk]           = useState(false);
  const [fazArrendamentos, setFazArrendamentos] = useState<ArrFaz[]>([]);
  const [iesMapArr,        setIesMapArr]        = useState<Record<string, ProdutorIE[]>>({});
  const [fazMatsLocal, setFazMatsLocal] = useState<FazMatLocal[]>([]);
  const [fFaz, setFFaz]               = useState({
    nome: "", municipio: "", estado: "MT", area: "", cnpj: "",
    produtor_id: "", empresa_id: "",
    cep: "", logradouro: "", numero_end: "", complemento: "", bairro: "",
    entidade_contabil: "pf" as "pf" | "pj", cpf_cnpj_fiscal: "",
  });
  const [modalTalhao, setModalTalhao] = useState<string | null>(null); // fazenda_id
  const [editTalhao, setEditTalhao]   = useState<Talhao | null>(null);
  const [fTalhao, setFTalhao]         = useState({ nome: "", area: "", area_plantada: "", solo: "LVdf", lat: "", lng: "", tipo_posse: "proprio" as "proprio"|"arrendado", arrendamento_ids: [] as string[], matricula_ids: [] as string[], car_ids: [] as string[] });
  const [talhaoArrs, setTalhaoArrs]   = useState<Arrendamento[]>([]); // arrendamentos da fazenda no modal talhão
  const [talhaoArrsUsados, setTalhaoArrsUsados] = useState<string[]>([]); // ids já vinculados a outros talhões
  const [talhaoMatsFaz, setTalhaoMatsFaz] = useState<{ id: string; numero: string; cartorio?: string; area_ha?: number }[]>([]);
  const [talhaoCarsFaz, setTalhaoCarsFaz] = useState<{ id: string; numero: string; status: string; area_ha?: number }[]>([]);
  const [modalMatricula, setModalMatricula] = useState<string | null>(null); // fazenda_id
  const [editMatricula, setEditMatricula]   = useState<MatriculaImovel | null>(null);
  const [fMat, setFMat]               = useState({ produtor_id: "", numero: "", cartorio: "", area_ha: "", descricao: "", em_garantia: false, garantia_banco: "", garantia_valor: "", garantia_vencimento: "" });

  // ── Empresas ──
  const [empresas, setEmpresas]       = useState<Empresa[]>([]);
  const [modalEmp, setModalEmp]       = useState(false);
  const [editEmp, setEditEmp]         = useState<Empresa | null>(null);
  const [abaEmp, setAbaEmp]           = useState<"geral"|"endereco"|"fiscal"|"registros">("geral");
  const [certFile, setCertFile]       = useState<File | null>(null);
  const EMP_VAZIO = { nome: "", razao_social: "", tipo: "pj" as "pf"|"pj", finalidades: [] as string[], cpf_cnpj: "", inscricao_est: "", crt: "3" as Empresa["crt"], regime_tributario: "", produtor_id: "", cep: "", logradouro: "", numero: "", complemento: "", bairro: "", municipio: "", municipio_ibge: "", estado: "MT", ambiente_fiscal: "homologacao" as Empresa["ambiente_fiscal"], serie_nfe: "1", serie_cte: "1", serie_mdfe: "1", rntrc: "", car: "", nirf: "", itr: "", email: "", email_relatorios: "", telefone: "" };
  const [fEmp, setFEmp]               = useState({ ...EMP_VAZIO });

  // ── Pessoas ──
  const [pessoas, setPessoas]         = useState<Pessoa[]>([]);
  const [modalPes, setModalPes]       = useState(false);
  const [editPes, setEditPes]         = useState<Pessoa | null>(null);
  const [fPes, setFPes]               = useState({ nome: "", tipo: "pj" as "pf"|"pj", cliente: true, fornecedor: false, cpf_cnpj: "", inscricao_est: "", inscricao_mun: "", email: "", telefone: "", cep: "", logradouro: "", numero: "", complemento: "", bairro: "", municipio: "", municipio_ibge: "", estado: "MT", nome_contato: "", telefone_contato: "", banco_nome: "", banco_agencia: "", banco_conta: "", banco_tipo: "", pix_chave: "", pix_tipo: "", regime_tributario: "", cnae: "", situacao_cadastral: "", subcategorias: [] as string[], criar_deposito_terceiro: false });
  const [novaSubcat, setNovaSubcat]   = useState("");
  const [filtroPes,  setFiltroPes]    = useState({ busca: "", subcat: "", cpf: "", municipio: "", tipo: "", papel: "" });
  const [buscandoCnpj, setBuscandoCnpj] = useState(false);

  // ── Safras ──
  const [anosSafra, setAnosSafra]     = useState<AnoSafra[]>([]);
  const [ciclos, setCiclos]           = useState<Ciclo[]>([]);
  const [anoSel, setAnoSel]           = useState<string | null>(null);
  const [modalAno, setModalAno]       = useState(false);
  const [editAno, setEditAno]         = useState<AnoSafra | null>(null);
  const [fAno, setFAno]               = useState({ descricao: "", data_inicio: "", data_fim: "" });
  const [modalCiclo, setModalCiclo]   = useState(false);
  const [editCiclo, setEditCiclo]     = useState<Ciclo | null>(null);
  const [cicloFazendaId, setCicloFazendaId] = useState<string>("");
  const [fCiclo, setFCiclo]           = useState({ descricao: "", cultura: "Soja", data_inicio: "", data_fim: "", produtividade_esperada_sc_ha: "", preco_esperado_sc: "", is_auxiliar: false, ciclo_pai_id: "", absorcao_pct: "100", motivo_auxiliar: "", is_consorcio: false, produto_agricola_id: "" });
  // talhões vinculados ao ciclo: { talhao_id -> area_plantada_ha (string para input) }
  const [cicloTalhoes, setCicloTalhoes] = useState<Record<string, string>>({});
  // área já comprometida por OUTROS ciclos que se sobrepõem no tempo: { talhao_id -> ha }
  const [ocupadoEmOutrosCiclos, setOcupado] = useState<Record<string, number>>({});

  // ── Máquinas ──
  const [maquinas, setMaquinas]       = useState<Maquina[]>([]);
  const [selMaquinas, setSelMaquinas] = useState<Set<string>>(new Set());
  const [contratsFinanc, setContratsFinanc] = useState<ContratoFinanceiro[]>([]);
  const [modalMaq, setModalMaq]       = useState(false);
  const [editMaq, setEditMaq]         = useState<Maquina | null>(null);
  const [fMaq, setFMaq]               = useState({ fazenda_id: "", nome: "", tipo: "trator" as Maquina["tipo"], marca: "", modelo: "", ano: "", patrimonio: "", chassi: "", horimetro_atual: "", consome_combustivel: true, proprietario_id: "", nr_nf_aquisicao: "", data_aquisicao: "", valor_aquisicao: "", contrato_financiamento_id: "", status_financiamento: "proprio" as NonNullable<Maquina["status_financiamento"]>, data_quitacao: "" });
  const [tabMaq, setTabMaq]           = useState<"geral" | "aquisicao">("geral");

  // ── Benfeitorias ──
  const [benfeitorias, setBenfeitorias] = useState<Benfeitoria[]>([]);
  const [modalBenf, setModalBenf]       = useState(false);
  const [editBenf, setEditBenf]         = useState<Benfeitoria | null>(null);
  const [fBenf, setFBenf]               = useState({ fazenda_id: "", nome: "", tipo: "barracao" as Benfeitoria["tipo"], area_m2: "", ano_construcao: "", valor_aquisicao: "", valor_atual: "", vida_util_anos: "25", descricao: "", localizacao: "", ativa: true });

  // ── Bens (Alienação Fiduciária) ──
  const [bens, setBens]                         = useState<Bem[]>([]);
  const [modalBem, setModalBem]                 = useState(false);
  const [editBem, setEditBem]                   = useState<Bem | null>(null);
  const [tabBem, setTabBem]                     = useState<"identificacao" | "alienacao">("identificacao");
  const [fBem, setFBem]                         = useState<{ tipo: TipoBem; descricao: string; fazenda_id: string; marca: string; modelo: string; ano_fabricacao: string; placa: string; numero_serie: string; chassi: string; matricula_imovel: string; cartorio: string; municipio: string; estado: string; area_ha: string; valor_aquisicao: string; data_aquisicao: string; valor_mercado: string; observacao: string; ativo: boolean }>({ tipo: "maquina_agricola", descricao: "", fazenda_id: "", marca: "", modelo: "", ano_fabricacao: "", placa: "", numero_serie: "", chassi: "", matricula_imovel: "", cartorio: "", municipio: "", estado: "MT", area_ha: "", valor_aquisicao: "", data_aquisicao: "", valor_mercado: "", observacao: "", ativo: true });
  const [bemConsorciosSel, setBemConsorciosSel] = useState<Set<string>>(new Set());
  const [consorciosContemplados, setConsorciosContemplados] = useState<{ id: string; administradora: string; numero_cota: string; grupo: string; tipo_bem: string; valor_credito: number; total_parcelas: number; parcelas_pagas: number; fazenda_id: string }[]>([]);

  // ── Bombas ──
  const [bombas, setBombas]             = useState<BombaCombustivel[]>([]);
  const [modalBomba, setModalBomba]     = useState(false);
  const [editBomba, setEditBomba]       = useState<BombaCombustivel | null>(null);
  const [fBomba, setFBomba]             = useState({ fazenda_id: "", nome: "", combustivel: "diesel_s10" as BombaCombustivel["combustivel"], capacidade_l: "", estoque_atual_l: "0", consume_estoque: true, insumo_id: "", ativa: true });
  const [insumosComb, setInsumosComb]   = useState<{ id: string; nome: string }[]>([]);
  // Fazenda que a LISTA de bombas mostra — independente da "fazenda ativa" global do TopNav.

  // ── Funcionários ──
  const [funcs, setFuncs]                   = useState<Funcionario[]>([]);
  const [buscaFunc, setBuscaFunc]           = useState("");
  const [modalFunc, setModalFunc]           = useState(false);
  const [editFunc, setEditFunc]             = useState<Funcionario | null>(null);
  const [abaFunc, setAbaFunc]               = useState<"dados"|"remuneracao"|"premiacoes"|"ferias"|"rescisao">("dados");
  const [subAbaFunc, setSubAbaFunc]         = useState<"funcionarios"|"funcoes">("funcionarios");
  const [funcoes, setFuncoes]               = useState<Funcao[]>([]);
  const [modalFuncao, setModalFuncao]       = useState(false);
  const [editFuncao, setEditFuncao]         = useState<Funcao | null>(null);
  const [fFuncao, setFFuncao]               = useState({ nome: "", descricao: "", eh_motorista: false });
  const [fFunc, setFFunc]                   = useState({
    nome: "", cpf: "", rg: "", data_nascimento: "", pis_nis: "",
    ctps_numero: "", ctps_serie: "", ctps_uf: "",
    tipo: "clt" as Funcionario["tipo"], tipo_vinculo_esocial: "",
    area_trabalho: "operacional" as Funcionario["area_trabalho"],
    funcao: "", funcao_id: "", funcoes_secundarias: [] as string[], data_admissao: "", data_demissao: "", ativo: true,
    salario_base: "", salario_liquido: "", valor_em_maos: "", complemento_salarial: "", piso_categoria: "",
    vale_transporte: "", vale_refeicao: "", outros_beneficios: "",
    fgts_pct: "8", inss_empregador_pct: "20", sat_rat_pct: "1", sistema_s_pct: "5.8",
    provisao_13_pct: "8.33", provisao_ferias_pct: "11.11", usar_funrural: false,
    banco_pagamento: "", agencia_pagamento: "", conta_pagamento: "",
    centro_custo_id: "", produtor_id: "", empresa_id: "",
  });
  const [premiacoes, setPremiacoes]         = useState<FuncionarioPremiacao[]>([]);
  const [ferias, setFerias]                 = useState<FuncionarioFerias[]>([]);
  const [modalPremiacao, setModalPremiacao] = useState(false);
  const [fPremiacao, setFPremiacao]         = useState({ mes_referencia: "", data_pagamento: "", descricao: "", valor: "" });
  const [modalGozo, setModalGozo]           = useState<FuncionarioFerias | null>(null);
  const [vendaDiasFerias, setVendaDiasFerias] = useState(false);
  const abrirConcessaoFerias = (periodo: FuncionarioFerias, venda = false) => { setVendaDiasFerias(venda); setModalGozo(periodo); };
  const [mesProcessar, setMesProcessar]     = useState(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`; });
  const [processando, setProcessando]       = useState(false);

  // ── Imóveis Urbanos ──
  const [imoveisUrbanos, setImoveisUrbanos]   = useState<ImovelUrbano[]>([]);
  const [modalIU, setModalIU]                 = useState(false);
  const [editIU, setEditIU]                   = useState<ImovelUrbano | null>(null);
  const [fIU, setFIU]                         = useState({ matricula: "", tipo: "outro" as ImovelUrbano["tipo"], descricao: "", logradouro: "", numero_end: "", complemento: "", bairro: "", cep: "", municipio: "", estado: "MT", area_m2: "", valor_avaliacao: "", observacao: "" });

  // ── Depósitos ──
  const [depositos, setDepositos]     = useState<Deposito[]>([]);
  const [modalDep, setModalDep]       = useState(false);
  const [editDep, setEditDep]         = useState<Deposito | null>(null);
  const [fDep, setFDep]               = useState({ fazenda_id: "", nome: "", tipo: "insumo_fazenda" as Deposito["tipo"], capacidade_sc: "", pessoa_id: "", ativo: true });

  // ── Contas Bancárias ──
  const [contas, setContas]           = useState<ContaBancaria[]>([]);
  const [bancos, setBancos]           = useState<Banco[]>([]);
  const [modalConta, setModalConta]   = useState(false);
  const [editConta, setEditConta]     = useState<ContaBancaria | null>(null);
  const [fConta, setFConta]           = useState({ fazenda_id: "", nome: "", banco_id: "", banco: "", agencia: "", agencia_dv: "", conta: "", conta_dv: "", moeda: "BRL" as "BRL"|"USD", ativa: true, empresa_id: "", tipo_conta: "corrente" as "corrente"|"poupanca"|"investimento"|"caixa"|"transitoria", saldo_inicial: "", titular_produtor_id: "", conjunta: false, cotitulares: [] as { nome: string; cpf: string; produtor_id?: string }[] });

  // ── Insumos ──
  const [insumos, setInsumos]         = useState<Insumo[]>([]);
  const [filtroIns, setFiltroIns]     = useState("todos");
  const [buscaIns, setBuscaIns]       = useState("");
  const [subAbaComb, setSubAbaComb]   = useState<"bombas"|"combustiveis"|"lubrificantes">("bombas");
  const [filtroComb, setFiltroComb]   = useState("todos");
  const [buscaComb, setBuscaComb]     = useState("");
  const [filtroLubri, setFiltroLubri] = useState("todos");
  const [buscaLubri, setBuscaLubri]   = useState("");
  const [filtroCult, setFiltroCult]   = useState("todos");
  const [buscaProd, setBuscaProd]     = useState("");
  const [filtroIt, setFiltroIt]       = useState("todos");
  const [buscaIt, setBuscaIt]         = useState("");
  const [buscaMaq, setBuscaMaq]       = useState("");
  const [modalIns, setModalIns]       = useState(false);
  const [editIns, setEditIns]         = useState<Insumo | null>(null);
  const [unidadeTravada, setUnidadeTravada] = useState(false); // insumo já movimentado: unidade não muda
  const [fIns, setFIns]               = useState({
    nome: "", categoria: "defensivo" as Insumo["categoria"],
    subgrupo: "", unidade: "L" as Insumo["unidade"],
    fabricante: "", estoque: "0", estoque_minimo: "0",
    valor_unitario: "0", lote: "", validade: "",
    deposito_id: "", bomba_id: "", principio_ativo_id: "",
    cultura_id: "", ncm: "", numero_serie: "", foto_url: "",
  });
  // Saldo inicial de item novo: entra no estoque da fazenda do depósito escolhido. Sem depósito (ou combustível, que não
  // tem depósito) e com mais de uma fazenda no cliente, a tela pergunta a fazenda — antes caía sempre na fazenda do
  // contexto e a operação feita na outra fazenda deixava o saldo dela negativo (relatório de aula, 11/12/2026).
  const [fFazSaldo, setFFazSaldo] = useState("");
  // Data do saldo inicial: a entrada de "estoque_inicial" nascia com a data do cadastro, depois das operações retroativas
  // já lançadas (aula 11/12/2026: Kardex do Herbicida fechava 400 L com a Posição em 200 L). Padrão: hoje.
  const [fDataSaldo, setFDataSaldo] = useState("");
  const pedeDataSaldo = () => !editIns && (parseFloat(fIns.estoque) || 0) !== 0;
  async function gravarDataSaldoInicial(insumoId: string) {
    if (!fDataSaldo || fDataSaldo === hojeLocal() || !insumoId) return;
    const res = await fetch("/api/estoque/data-saldo-inicial", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ insumo_id: insumoId, data: fDataSaldo }),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({})) as { error?: string };
      alert(`Item salvo, mas a data do saldo inicial ficou como hoje: ${j.error ?? `erro ${res.status}`}. Ajuste em Estoque → Kardex.`);
    }
  }
  const rotuloDeposito = (d: Deposito) => fazendas.length > 1 ? `${d.nome} · ${fazendas.find(f => f.id === d.fazenda_id)?.nome ?? ""}` : d.nome;
  const pedeFazendaSaldo = (semDeposito = false) => !editIns && fazendas.length > 1 && (parseFloat(fIns.estoque) || 0) > 0 && (semDeposito || !fIns.deposito_id);
  const fazendaDoItemNovo = (semDeposito = false) =>
    (!semDeposito && depositos.find(d => d.id === fIns.deposito_id)?.fazenda_id) || (pedeFazendaSaldo(semDeposito) ? fFazSaldo : "") || fazIdEff!;
  const faltaFazendaSaldo = (semDeposito = false) => pedeFazendaSaldo(semDeposito) && !fFazSaldo;
  const campoFazendaSaldo = (semDeposito = false) => <>
    {pedeDataSaldo() && (
      <div>
        <label data-arato-label="true" style={lbl}>Data do saldo inicial</label>
        <input type="date" style={inp} value={fDataSaldo || hojeLocal()} max={hojeLocal()} onChange={e => setFDataSaldo(e.target.value)} />
        <div style={{ fontSize: 10, color: "#666", marginTop: 3 }}>Dia em que o estoque tinha esse saldo. Operações lançadas com data anterior saem antes dele.</div>
      </div>
    )}
    {campoFazendaSaldoSo(semDeposito)}
  </>;
  const campoFazendaSaldoSo = (semDeposito = false) => pedeFazendaSaldo(semDeposito) ? (
    <div>
      <label data-arato-label="true" style={lbl}>Fazenda do saldo inicial *</label>
      <SelectField style={inp} value={fFazSaldo} onChange={e => setFFazSaldo(e.target.value)}>
        <option value="">— Selecione —</option>
        {fazendas.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}
      </SelectField>
      <div style={{ fontSize: 10, color: "#666", marginTop: 3 }}>O cliente tem mais de uma fazenda: o saldo informado entra no estoque desta{semDeposito ? "" : " (ou escolha um depósito padrão)"}.</div>
    </div>
  ) : null;
  const [fotoItUploading, setFotoItUploading] = useState(false);

  // ── Tabelas Auxiliares ──
  type SubAbaAux = "grupos_insumo" | "tipos_pessoa" | "centros_custo" | "categorias";
  const [subAbaAux, setSubAbaAux]             = useState<SubAbaAux>("grupos_insumo");
  const [gruposInsumo, setGruposInsumo]       = useState<GrupoInsumo[]>([]);
  const [subgruposInsumo, setSubgruposInsumo] = useState<SubgrupoInsumo[]>([]);
  const [seedingGrupos, setSeedingGrupos]       = useState(false);
  const [seedingSafras, setSeedingSafras]       = useState(false);
  const [seedingProdutos, setSeedingProdutos]   = useState(false);
  const [tiposPessoa, setTiposPessoa]         = useState<TipoPessoa[]>([]);
  const [centrosCusto, setCentrosCusto]       = useState<CentroCusto[]>([]);
  const [categoriasLanc, setCategoriasLanc]   = useState<CategoriaLancamento[]>([]);
  // modais aux
  const [modalGrupoIns, setModalGrupoIns]     = useState(false);
  const [editGrupoIns, setEditGrupoIns]       = useState<GrupoInsumo | null>(null);
  const [fGrupoIns, setFGrupoIns]             = useState({ nome: "", cor: "#111111" });
  const [modalSubgIns, setModalSubgIns]       = useState(false);
  const [editSubgIns, setEditSubgIns]         = useState<SubgrupoInsumo | null>(null);
  const [fSubgIns, setFSubgIns]               = useState({ nome: "", grupo_id: "" });
  const [modalTipoPes, setModalTipoPes]       = useState(false);
  const [editTipoPes, setEditTipoPes]         = useState<TipoPessoa | null>(null);
  const [fTipoPes, setFTipoPes]               = useState({ nome: "", descricao: "" });
  const [modalCC, setModalCC]                 = useState(false);
  const [editCC, setEditCC]                   = useState<CentroCusto | null>(null);
  const [fCC, setFCC]                         = useState({ fazenda_id: "", codigo: "", nome: "", tipo: "despesa" as CentroCusto["tipo"], parent_id: "", manutencao_maquinas: false });
  const [modalCatLanc, setModalCatLanc]       = useState(false);
  const [editCatLanc, setEditCatLanc]         = useState<CategoriaLancamento | null>(null);
  const [fCatLanc, setFCatLanc]               = useState({ nome: "", tipo: "ambos" as CategoriaLancamento["tipo"] });

  // ── Operações Gerenciais / Plano de Contas ──
  const [opGers, setOpGers]           = useState<OperacaoGerencial[]>([]);
  const [planoContasDB, setPlanoContasDB] = useState<ContaContabil[]>([]);
  const [modalOpGer, setModalOpGer]   = useState(false);
  const [editOpGer, setEditOpGer]     = useState<OperacaoGerencial | null>(null);
  const [abaOpGer, setAbaOpGer]       = useState<"principal"|"estoque"|"fiscal"|"financeiro"|"contabilidade"|"cfop">("principal");
  const [erroOpGer, setErroOpGer]     = useState<string | null>(null);
  const [cfopsOp, setCfopsOp]         = useState<import("../../lib/supabase").OperacaoCfopFiscal[]>([]);
  const [loadingCfops, setLoadingCfops] = useState(false);
  const [modalCfop, setModalCfop]     = useState(false);
  const [fCfop, setFCfop]             = useState({ cfop: "", descricao_cfop: "", cst_pis: "08", cst_cofins: "08", tipo_pessoa: "Indiferente", ncm: "", fins_exportacao: false, compoe_faturamento: true });
  const OG_VAZIO = {
    parent_id: "",
    classificacao: "", descricao: "", tipo: "despesa" as OperacaoGerencial["tipo"],
    tipo_lcdpr: "",
    permite_notas_fiscais: false, permite_cp_cr: false, permite_adiantamentos: false,
    permite_nf_produtos: false, permite_nfs: false, permite_cte: false,
    permite_tesouraria: false, permite_baixas: false, permite_custo_produto: false,
    permite_contrato_financeiro: false, permite_estoque: false, permite_pedidos_venda: false,
    permite_manutencao: false, marcar_fiscal_padrao: false, permite_energia_eletrica: false,
    operacao_estoque: "" as OperacaoGerencial["operacao_estoque"] | "",
    tipo_custo_estoque: "nenhum" as OperacaoGerencial["tipo_custo_estoque"],
    obs_legal: "", natureza_receita: "", impostos: [] as string[],
    gerar_financeiro: false, gerar_financeiro_gerencial: false, valida_propriedade: false,
    custo_absorcao: false, custo_abc: false, atualizar_custo_estoque: false,
    manutencao_reparos: false, gerar_depreciacao: false,
    tipo_formula: "" as OperacaoGerencial["tipo_formula"] | "", modelo_contabil: "",
    inativo: false, informa_complemento: false,
    conta_debito: "", conta_credito: "",
    historico_tesouraria_id: "" as number | "",
    historico_tesouraria_nome: "",
  };
  const [fOG, setFOG] = useState({ ...OG_VAZIO });

  const [seedingOpGer, setSeedingOpGer] = useState(false);
  const [seedingCfop, setSeedingCfop] = useState(false);

  // ── Histórico Fiscal (leitura) ──
  type HisFiscalRow = {
    id: string; cfop: string; descricao_cfop: string | null;
    operacao_nf: string | null; tipo_pessoa: string | null;
    cst_pis: string | null; cst_cofins: string | null;
    ncm: string | null; fins_exportacao: boolean; compoe_faturamento: boolean;
    op_classificacao: string; op_descricao: string; op_tipo: string;
  };
  const [hisFiscal, setHisFiscal]           = useState<HisFiscalRow[]>([]);
  const [loadingHisFiscal, setLoadingHisFiscal] = useState(false);
  const [hfBusca, setHfBusca]               = useState("");
  const [hfFiltroCfop, setHfFiltroCfop]     = useState("");
  const [hfFiltroTipo, setHfFiltroTipo]     = useState<""|"receita"|"despesa">("");
  const [hfFiltroNf, setHfFiltroNf]         = useState("");

  // ── Formas de Pagamento ──
  const [formasPagamento, setFormasPagamento] = useState<FormaPagamento[]>([]);
  const [modalFP, setModalFP]                 = useState(false);
  const [editFP, setEditFP]                   = useState<FormaPagamento | null>(null);
  const [fFP, setFFP]                         = useState({ nome: "", parcelas: "", dias: "", descricao: "" });

  // ── Usuários ──
  const [grupos, setGrupos]           = useState<GrupoUsuario[]>([]);
  const [usuarios, setUsuarios]       = useState<Usuario[]>([]);
  const [subAbaUser, setSubAbaUser]   = useState<"grupos"|"usuarios">("grupos");
  const [modalGrupo, setModalGrupo]   = useState(false);
  const [editGrupo, setEditGrupo]     = useState<GrupoUsuario | null>(null);
  const [fGrupo, setFGrupo]           = useState({ nome: "", descricao: "", permissoes: {} as Record<string, string> });
  const [modalUser, setModalUser]     = useState(false);
  const [campoResult, setCampoResult] = useState<{ nome: string; email: string; senha: string } | null>(null);
  const [editUser, setEditUser]       = useState<Usuario | null>(null);
  const [fUser, setFUser]             = useState({ nome: "", email: "", grupo_id: "", whatsapp: "", tipo_acesso: "completo" as "completo" | "campo", senha_campo: "" });

  // ── Princípios Ativos ──
  const [principios, setPrincipios]         = useState<PrincipioAtivo[]>([]);
  const [nomesComerciais, setNomesComerciais] = useState<NomeComercial[]>([]);
  const [paBusca, setPaBusca]               = useState("");
  const [paCategoria, setPaCategoria]       = useState("");
  const [paExpandido, setPaExpandido]       = useState<string | null>(null); // id do PA expandido
  const [modalPA, setModalPA]               = useState(false);
  const [editPA, setEditPA]                 = useState<PrincipioAtivo | null>(null);
  const [fPA, setFPA]                       = useState({ nome: "", categoria: "herbicida" as PrincipioAtivo["categoria"], unidade: "L" as PrincipioAtivo["unidade"], observacao: "" });
  const [modalNC, setModalNC]               = useState<string | null>(null); // principio_ativo_id
  const [fNC, setFNC]                       = useState({ nome_comercial: "" });
  const [salvandobotPA, setSalvandoPA]      = useState(false);

  // ── Unidades de Medida ──
  const [unidades, setUnidades]           = useState<UnidadeMedida[]>([]);
  const [modalUM, setModalUM]             = useState(false);
  const [editUM, setEditUM]               = useState<UnidadeMedida | null>(null);
  const [fUM, setFUM]                     = useState({ sigla: "", nome: "", tipo: "quantidade" as UnidadeMedida["tipo"], fator_base: "", base_sigla: "", inativo: false });
  const [salvandoUM, setSalvandoUM]       = useState(false);
  const [umBusca, setUmBusca]             = useState("");
  const [umTipo, setUmTipo]               = useState("");

  // ── Culturas ──
  const [culturasList, setCulturasList]   = useState<CulturaItem[]>([]);
  const [insumosPA, setInsumosPA]         = useState<Insumo[]>([]);   // produto_agricola para vínculo
  const [modalCultura, setModalCultura]   = useState(false);
  const [editCultura, setEditCultura]     = useState<CulturaItem | null>(null);
  const [fCultura, setFCultura]           = useState({ nome: "", categoria: "graos", unidade: "sc", ncm: "", observacao: "", ativa: true, ordem: "", fator_conversao_kg: "60" });
  const [salvandoCultura, setSalvandoCultura] = useState(false);
  const [culturaBusca, setCulturaBusca]   = useState("");

  // ── Padrões de Classificação ──
  const [padroesCls, setPadroesCls]     = useState<PadraoClassificacao[]>([]);
  const [modalPCls, setModalPCls]       = useState(false);
  const [editPCls, setEditPCls]         = useState<PadraoClassificacao | null>(null);
  const [fPCls, setFPCls]               = useState({
    commodity: "Soja", nome_padrao: "", ativo: true,
    umidade_padrao: "14", impureza_padrao: "1", avariados_padrao: "8",
    ardidos_max: "8", mofados_max: "", esverdeados_max: "8",
    quebrados_max: "30", ph_minimo: "78",
    carunchados_max: "3", kg_saca: "60",
  });

  // ── Carregar fazendas da conta na inicialização (necessário para seletores em todos os modais) ──
  useEffect(() => {
    if (!fazendaId && !contaId) return;
    const carregarFazendasConta = () => {
      if (userRole === "raccotlo" && (contaId || fazendaId)) {
        fetch("/api/fazenda/da-conta", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ conta_id: contaId, fazenda_id: fazendaId }),
        }).then(r => r.json()).then(json => {
          if (json.ok) {
            const fzs = json.fazendas ?? [];
            setFazendas(fzs);
          }
        }).catch(() => {});
      } else {
        listarFazendas().then(fzs => {
          setFazendas(fzs);
        }).catch(() => {});
      }
    };
    carregarFazendasConta();
  }, [fazendaId, contaId, userRole]);

  // ── Carregar dados conforme aba ──
  useEffect(() => {
    if (!fazendaId) return;
    setErro(null);
    const carregarProdutores = () => contaId
      ? listarProdutoresDaConta(contaId, fazendaId ?? undefined).then(setProdutores).catch(e => setErro(e.message))
      : listarProdutores(fazendaIds.length ? fazendaIds : fazendaId).then(setProdutores).catch(e => setErro(e.message));
    const carregarProdutoresSilencioso = () => contaId
      ? listarProdutoresDaConta(contaId, fazendaId ?? undefined).then(setProdutores).catch(() => {})
      : listarProdutores(fazendaIds.length ? fazendaIds : fazendaId).then(setProdutores).catch(() => {});

    if (aba === "produtores")  carregarProdutores();
    if (aba === "empresas") {
      // empresas carregadas pelo useEffect separado abaixo (multi-fazenda)
      carregarProdutoresSilencioso();
    }
    if (aba === "fazendas") {
      if (userRole === "raccotlo" && (contaId || fazendaId)) {
        // Raccotlo admin: usa endpoint server-side (service role) para listar todas as fazendas da conta do cliente
        fetch("/api/fazenda/da-conta", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ conta_id: contaId, fazenda_id: fazendaId }),
        })
          .then(r => r.json())
          .then(json => {
            if (json.ok) {
              const fzs = json.fazendas ?? [];
              setFazendas(fzs);
              } else setErro(json.error ?? "Erro ao carregar fazendas");
          })
          .catch(e => setErro(e.message));
      } else {
        listarFazendas().then(fzs => {
          setFazendas(fzs);
        }).catch(e => setErro(e.message));
      }
      carregarProdutoresSilencioso();
      listarEmpresas(fazendaIds.length ? fazendaIds : fazendaId).then(emps => {
        setEmpresas(emps);
        // Rebuild mapa produtor → empresa para Produtores PJ
        const map: Record<string, string> = {};
        emps.forEach(e => { if (e.produtor_id) map[e.produtor_id] = e.id; });
        setProdEmpresaMap(map);
      }).catch(() => {});
      listarPessoasDaConta(fazendaId).then(setPessoas).catch(() => {});
    }
    if (aba === "pessoas")     listarPessoasDaConta(fazendaId).then(setPessoas).catch(e => setErro(e.message));
    if (aba === "safras")      listarAnosSafra(fazendaId).then(setAnosSafra).catch(e => setErro(e.message));
    if (aba === "maquinas") {
      listarMaquinas(fazendaId).then(setMaquinas).catch(e => setErro(e.message));
      listarPessoasDaConta(fazendaId).then(setPessoas).catch(() => {});
      listarContratosFinanceiros(fazendaIds.length ? fazendaIds : fazendaId).then(setContratsFinanc).catch(() => {});
    }
    if (aba === "benfeitorias") listarBenfeitorias(fazendaIds.length ? fazendaIds : fazendaId).then(setBenfeitorias).catch(e => setErro(e.message));
    if (aba === "bens" && contaId) {
      listarBens(contaId).then(setBens).catch(e => setErro(e.message));
      listarConsorciosContemplados(contaId).then(setConsorciosContemplados).catch(() => {});
    }
    if (aba === "combustivel") {
      // Todas as bombas do cliente, com a coluna Fazenda (18/11/2026). Antes a lista seguia uma fazenda por vez (seletor
      // da aba) e bombas de outra fazenda pareciam não existir.
      listarBombas(fazendaIds.length ? fazendaIds : fazendaId).then(setBombas).catch(e => setErro(e.message));
      // A sub-aba "Combustíveis" (dentro de Combustíveis & Bombas) lista o
      // catálogo de insumos categoria=combustivel, mas o estado `insumos` só
      // era carregado nas abas Insumos/Produtos/Itens — abrir esta aba direto
      // (sem ter passado por uma daquelas antes na mesma sessão) mostrava a
      // lista de combustíveis sempre vazia, mesmo com cadastro existente.
      // Achado real 23/09/2026 — varredura de estabilidade (cliente Habio
      // Pereira Marciano / Fazenda J7).
      listarInsumosParaConta(contaId, fazendaId ?? undefined).then(setInsumos).catch(() => {});
    }
    if (aba === "insumos" || aba === "produtos" || aba === "itens") {
      listarInsumosParaConta(contaId, fazendaId ?? undefined).then(setInsumos).catch(e => setErro(e.message));
      listarGruposInsumoDaConta(fazendaId).then(setGruposInsumo).catch(() => {});
      listarSubgruposInsumoDaConta(fazendaId).then(setSubgruposInsumo).catch(() => {});
      listarDepositos(fazendaIds.length ? fazendaIds : fazendaId).then(setDepositos).catch(() => {});
      listarBombas(fazendaIds.length ? fazendaIds : fazendaId).then(setBombas).catch(() => {});
      listarPrincipiosAtivos().then(setPrincipios).catch(() => {});
    }
    if (aba === "depositos") {
      listarPessoasDaConta(fazendaId).then(setPessoas).catch(() => {});
    }
    if (aba === "imoveis_urbanos") listarImoveisUrbanos(fazendaIds.length ? fazendaIds : fazendaId).then(setImoveisUrbanos).catch(e => setErro(e.message));
    if (aba === "contas_bancarias") {
      listarContas(fazendaIds.length ? fazendaIds : fazendaId).then(setContas).catch(e => setErro(e.message));
      if (bancos.length === 0) listarBancos().then(setBancos).catch(() => {});
      if (produtores.length === 0) carregarProdutoresSilencioso();
    }
    if (aba === "funcionarios") {
      listarFuncionarios(fazendaIds?.length ? fazendaIds : [fazendaId]).then(setFuncs).catch(e => setErro(e.message));
      if (contaId) listarFuncoes(contaId).then(setFuncoes).catch(e => setErro(e.message));
      if (produtores.length === 0) carregarProdutoresSilencioso();
      if (centrosCusto.length === 0) listarCentrosCustoGeralDaConta(fazendaId).then(setCentrosCusto).catch(() => {});
    }
    if (aba === "grupos_insumo") {
      listarGruposInsumoDaConta(fazendaId).then(async lista => {
        if (lista.length === 0) {
          // Auto-seed na primeira vez que o usuário abre a aba sem grupos
          await seederGruposInsumo(fazendaId);
          const [g, s] = await Promise.all([listarGruposInsumoDaConta(fazendaId), listarSubgruposInsumoDaConta(fazendaId)]);
          setGruposInsumo(g);
          setSubgruposInsumo(s);
        } else {
          setGruposInsumo(lista);
          listarSubgruposInsumoDaConta(fazendaId).then(setSubgruposInsumo).catch(() => {});
        }
      }).catch(e => setErro(e.message));
    }
    if (aba === "centros_custo")    listarCentrosCustoGeralDaConta(fazendaId).then(setCentrosCusto).catch(e => setErro(e.message));
    if (aba === "formas_pagamento") listarFormasPagamentoDaConta(fazendaId).then(setFormasPagamento).catch(e => setErro(e.message));
    if (aba === "operacoes_gerenciais") {
      listarOperacoesGerenciais(fazendaId).then(setOpGers).catch(e => setErro(e.message));
      listarPlanoContas(fazendaId).then(r => setPlanoContasDB(r.length > 0 ? r : planoContasPadrao)).catch(() => setPlanoContasDB(planoContasPadrao));
    }
    if (aba === "padroes_classificacao") supabase.from("padroes_classificacao").select("*").in("fazenda_id", fazendaIds).order("commodity").order("nome_padrao").then(({ data, error }) => { if (error) setErro(error.message); else setPadroesCls((data ?? []) as PadraoClassificacao[]); });
    if (aba === "principios_ativos") {
      listarPrincipiosAtivos().then(setPrincipios).catch(e => setErro(e.message));
      listarNomesComerciais().then(setNomesComerciais).catch(() => {});
    }
    if (aba === "unidades_medida") {
      supabase.from("unidades_medida").select("*").order("tipo").order("sigla")
        .then(({ data, error }) => { if (error) setErro(error.message); else setUnidades((data ?? []) as UnidadeMedida[]); });
    }
    if (aba === "culturas" || aba === "safras" || aba === "produtos") {
      // Produto agrícola só nasce por "Carregar Padrões" ou "+ Novo Produto": nada é criado ao abrir a tela
      supabase.from("insumos").select("id,nome,unidade").in("fazenda_id", fazendaIds).eq("categoria","produto_agricola").or("ativo.is.null,ativo.eq.true").order("nome")
        .then(({ data }) => setInsumosPA((data ?? []) as Insumo[]));
      supabase.from("culturas").select("*").in("fazenda_id", fazendaIds).order("ordem").order("nome")
        .then(async ({ data, error }) => {
          if (error) return;
          if (!data || data.length === 0) {
            // Auto-seed via API route com service_role_key (bypass RLS para admin Raccotlo)
            const res = await fetch("/api/culturas-seed", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ fazenda_id: fazendaId }),
            });
            if (res.ok) {
              const json = await res.json();
              setCulturasList((json.culturas ?? []) as CulturaItem[]);
            }
          } else {
            setCulturasList(data as CulturaItem[]);
          }
        });
    }
    if (aba === "historico_fiscal") {
      setLoadingHisFiscal(true);
      supabase
        .from("operacao_cfop_fiscal")
        .select("*, operacoes_gerenciais(classificacao, descricao, tipo)")
        .in("fazenda_id", fazendaIds)
        .eq("ativo", true)
        .order("cfop")
        .then(({ data, error }) => {
          setLoadingHisFiscal(false);
          if (error) { setErro(error.message); return; }
          setHisFiscal((data ?? []).map((r: Record<string, unknown>) => {
            const op = (r.operacoes_gerenciais as Record<string, string> | null) ?? {};
            return {
              id:               String(r.id),
              cfop:             String(r.cfop ?? ""),
              descricao_cfop:   r.descricao_cfop as string | null,
              operacao_nf:      r.operacao_nf as string | null,
              tipo_pessoa:      r.tipo_pessoa as string | null,
              cst_pis:          r.cst_pis as string | null,
              cst_cofins:       r.cst_cofins as string | null,
              ncm:              r.ncm as string | null,
              fins_exportacao:  Boolean(r.fins_exportacao),
              compoe_faturamento: Boolean(r.compoe_faturamento),
              op_classificacao: op.classificacao ?? "—",
              op_descricao:     op.descricao ?? "—",
              op_tipo:          op.tipo ?? "",
            };
          }));
        });
    }
  }, [aba, fazendaId, contaId, fazendaIds]);

  // Depósitos: useEffect separado que observa `fazendas` para evitar race condition
  // (aba=depositos pode estar ativa antes de fazendas terminar de carregar)
  useEffect(() => {
    if (aba !== "depositos") return;
    const fzIds = fazendas.length > 0 ? fazendas : (fazendaId ? [{ id: fazendaId }] : []);
    if (fzIds.length === 0) return;
    Promise.all(fzIds.map(f => listarDepositos(f.id!)))
      .then(resultados => setDepositos(resultados.flat()))
      .catch(() => {});
  }, [aba, fazendas, fazendaId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Empresas: carrega de todas as fazendas da conta para não perder registros criados em outras fazendas
  useEffect(() => {
    if (aba !== "empresas") return;
    const ids = fazendas.length > 0 ? fazendas.map(f => f.id!) : fazendaId ? [fazendaId] : [];
    if (ids.length === 0) return;
    Promise.all(ids.map(id => listarEmpresas(id).catch(() => [] as Empresa[])))
      .then(resultados => {
        const todas = resultados.flat();
        // Deduplicar por CNPJ/CPF — mesmo CNPJ = mesma empresa; prefere o registro mais completo
        const score = (x: Empresa) =>
          (x.finalidades?.length ?? 0) * 10 +
          (x.inscricao_est ? 5 : 0) +
          (x.regime_tributario ? 3 : 0) +
          (x.produtor_id ? 2 : 0) +
          (x.email ? 1 : 0);
        const byCnpj = new Map<string, Empresa>();
        todas.forEach(e => {
          const chave = (e.cpf_cnpj ?? "").replace(/\D/g, "") || e.id;
          const atual = byCnpj.get(chave);
          if (!atual || score(e) > score(atual)) byCnpj.set(chave, e);
        });
        const unicas = Array.from(byCnpj.values())
          .sort((a, b) => (a.nome ?? "").localeCompare(b.nome ?? ""));
        setEmpresas(unicas);
        const map: Record<string, string> = {};
        unicas.forEach(e => { if (e.produtor_id) map[e.produtor_id] = e.id; });
        setProdEmpresaMap(map);
      }).catch(() => {});
  }, [aba, fazendas, fazendaId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (modalFaz || !fazendas.length) return;
    const ids = fazendas.map(f => f.id);
    let vivo = true;
    (async () => {
      const [cars, nirfs, itrs, ccirs] = await Promise.all([
        supabase.from("fazenda_cars").select("fazenda_id, numero").in("fazenda_id", ids).order("created_at"),
        supabase.from("fazenda_nirfs").select("fazenda_id, numero").in("fazenda_id", ids).order("created_at"),
        supabase.from("fazenda_itrs").select("fazenda_id, exercicio, numero_declaracao").in("fazenda_id", ids).order("exercicio", { ascending: false }),
        supabase.from("fazenda_ccirs").select("fazenda_id, numero").in("fazenda_id", ids).order("exercicio", { ascending: false }),
      ]);
      if (!vivo) return;
      const mapa: Record<string, { car: string[]; nirf: string[]; itr: string[]; ccir: string[] }> = {};
      const doc = (fid: string) => (mapa[fid] ??= { car: [], nirf: [], itr: [], ccir: [] });
      for (const r of cars.data ?? []) doc(r.fazenda_id as string).car.push(String(r.numero ?? ""));
      for (const r of nirfs.data ?? []) doc(r.fazenda_id as string).nirf.push(String(r.numero ?? ""));
      for (const r of itrs.data ?? []) doc(r.fazenda_id as string).itr.push(r.numero_declaracao ? `${r.exercicio} · ${r.numero_declaracao}` : String(r.exercicio ?? ""));
      for (const r of ccirs.data ?? []) doc(r.fazenda_id as string).ccir.push(String(r.numero ?? ""));
      setDocsFaz(mapa);
    })().catch(() => {});
    return () => { vivo = false; };
  }, [fazendas, modalFaz]);

  // Carrega talhões/matrículas ao expandir fazenda
  const toggleFaz = async (id: string) => {
    setExpandFaz(prev => { const s = new Set(prev); s.has(id) ? s.delete(id) : s.add(id); return s; });
    if (!talhoes[id]) {
      const [t, m] = await Promise.all([listarTalhoes(id), listarMatriculas(id).catch(() => [] as MatriculaImovel[])]);
      setTalhoes(prev => ({ ...prev, [id]: t }));
      setMatriculas(prev => ({ ...prev, [id]: m }));
    }
  };

  // Carrega TODOS os ciclos do ano safra — a safra já é conta-wide
  // (listarAnosSafra resolve por conta_id), então um ciclo cadastrado em
  // qualquer fazenda da mesma conta deve aparecer, não só o da fazenda
  // ativa. `listarCiclos(id, null)` já vem restrito a essa safra/conta —
  // não há necessidade de filtrar de novo por fazenda no cliente.
  const selecionarAno = async (id: string) => {
    setAnoSel(id);
    const todos = await listarCiclos(id, null).catch(() => [] as Ciclo[]);
    setCiclos(todos);
  };

  // ── Helpers de save ──
  async function salvar(fn: () => Promise<void>) {
    if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Salvar)", perigo: false }))) return;
    try {
      setSalvando(true);
      await fn();
    } catch (e: unknown) {
      // Extrai detalhes do erro Supabase (PostgrestError) ou erro padrão
      let msg = "Erro desconhecido";
      if (e && typeof e === "object") {
        const pe = e as Record<string, unknown>;
        const parts: string[] = [];
        if (pe.message)  parts.push(String(pe.message));
        if (pe.details)  parts.push("Detalhe: " + String(pe.details));
        if (pe.hint)     parts.push("Dica: " + String(pe.hint));
        if (pe.code)     parts.push("Código: " + String(pe.code));
        if (parts.length) msg = parts.join("\n");
      }
      console.error("Erro ao salvar:", e);
      alert(msg);
    } finally {
      setSalvando(false);
    }
  }

  // ─────────────── PRODUTORES ───────────────
  const abrirModalProd = async (p?: Produtor) => {
    setEditProd(p ?? null);
    // Para Produtor PJ em edição, carrega dados da empresa vinculada
    let empVinculada: Empresa | null = null;
    if (p?.tipo === "pj") {
      const empList = await listarEmpresas(p.fazenda_id);
      empVinculada = empList.find(e => e.produtor_id === p.id) ?? null;
    }
    setFProd(p ? {
      nome: p.nome, tipo: p.tipo, incra: p.incra ?? "", cpf_cnpj: p.cpf_cnpj ?? "",
      inscricao_est: p.inscricao_est ?? "", email: p.email ?? "", telefone: p.telefone ?? "",
      cep: p.cep ?? "", logradouro: p.logradouro ?? "", numero: p.numero ?? "",
      complemento: p.complemento ?? "", bairro: p.bairro ?? "",
      municipio: p.municipio ?? "", municipio_ibge: p.municipio_ibge ?? "", estado: p.estado ?? "MT",
      razao_social: empVinculada?.razao_social ?? "",
      regime_tributario: empVinculada?.regime_tributario ?? "",
      car: empVinculada?.car ?? "", nirf: empVinculada?.nirf ?? "", itr: empVinculada?.itr ?? "",
      email_relatorios: empVinculada?.email_relatorios ?? "",
      _empresaId: empVinculada?.id ?? "",
    } : {
      nome: "", tipo: "pf", incra: "", cpf_cnpj: "", inscricao_est: "", email: "", telefone: "",
      cep: "", logradouro: "", numero: "", complemento: "", bairro: "", municipio: "", municipio_ibge: "", estado: "MT",
      razao_social: "", regime_tributario: "", car: "", nirf: "", itr: "", email_relatorios: "", _empresaId: "",
    });
    setTabProd("dados");
    setNewIE({ inscricao_estadual: "", municipio: "", estado: "MT", fazenda_id: "", empresa_id: "", cep: "", logradouro: "", numero: "", complemento: "", bairro: "", municipio_ibge: "" });
    // Sem filtro de fazenda — a aba Inscrições Estaduais é do produtor inteiro,
    // não só da fazenda ativa. Filtrar aqui escondia IEs vinculadas a outra
    // fazenda (ou sem fazenda) depois de salvas, parecendo que não tinham salvado.
    setProdIEs(p ? await listarIEsDoProdutor(p.id) : []);
    setProdEmpresas(p ? await listarEmpresasDoProdutor(p.id).catch(() => []) : []);
    setModalProd(true);
  };

  // "Fazenda vinculada" da IE aceita Fazenda OU Empresa (PJ) — mutuamente
  // exclusivos — codificados num só valor de <select> como "faz:<id>"/"emp:<id>".
  const vincIEValue = (o: { fazenda_id?: string | null; empresa_id?: string | null }) =>
    o.empresa_id ? `emp:${o.empresa_id}` : o.fazenda_id ? `faz:${o.fazenda_id}` : "";
  const parseVincIE = (v: string): { fazenda_id: string; empresa_id: string } =>
    v.startsWith("emp:") ? { fazenda_id: "", empresa_id: v.slice(4) } :
    v.startsWith("faz:") ? { fazenda_id: v.slice(4), empresa_id: "" } :
    { fazenda_id: "", empresa_id: "" };
  const nomeVincIE = (o: { fazenda_id?: string | null; empresa_id?: string | null }) =>
    o.empresa_id ? (prodEmpresas.find(e => e.id === o.empresa_id)?.nome ?? o.empresa_id)
    : o.fazenda_id ? (fazendas.find(f => f.id === o.fazenda_id)?.nome ?? o.fazenda_id)
    : "—";

  const buscarCepProd = async (cep: string) => {
    const limpo = cep.replace(/\D/g, "");
    if (limpo.length !== 8) return;
    setBuscandoCep(true);
    try {
      const res = await fetch(`https://viacep.com.br/ws/${limpo}/json/`);
      const d = await res.json();
      if (!d.erro) {
        setFProd(p => ({
          ...p,
          logradouro:      d.logradouro ?? p.logradouro,
          bairro:          d.bairro     ?? p.bairro,
          municipio:       d.localidade ?? p.municipio,
          municipio_ibge:  d.ibge       ?? p.municipio_ibge ?? "",
          estado:          d.uf         ?? p.estado,
        }));
      } else if (fProd.municipio) {
        const ibge = await resolverIbgePorMunicipio(fProd.municipio, fProd.estado);
        if (ibge) setFProd(p => ({ ...p, municipio_ibge: ibge }));
      }
    } catch { /* silencioso — usuário preenche manualmente */ }
    finally { setBuscandoCep(false); }
  };

  // Mesma busca de CEP (ViaCEP) já usada no cadastro do produtor, reaproveitada
  // pro endereço de cada Inscrição Estadual — inclusive o código IBGE, que era
  // digitado à mão até aqui.
  const buscarCepNewIE = async (cep: string) => {
    const limpo = cep.replace(/\D/g, "");
    if (limpo.length !== 8) return;
    try {
      const res = await fetch(`https://viacep.com.br/ws/${limpo}/json/`);
      const d = await res.json();
      if (!d.erro) {
        setNewIE(p => ({
          ...p,
          logradouro:     d.logradouro ?? p.logradouro,
          bairro:         d.bairro     ?? p.bairro,
          municipio:      d.localidade ?? p.municipio,
          municipio_ibge: d.ibge       ?? p.municipio_ibge ?? "",
          estado:         d.uf         ?? p.estado,
        }));
      } else if (newIE.municipio) {
        const ibge = await resolverIbgePorMunicipio(newIE.municipio, newIE.estado);
        if (ibge) setNewIE(p => ({ ...p, municipio_ibge: ibge }));
      }
    } catch { /* silencioso — usuário preenche manualmente */ }
  };

  const buscarCepIeExistente = async (cep: string, idx: number) => {
    const limpo = cep.replace(/\D/g, "");
    if (limpo.length !== 8) return;
    try {
      const res = await fetch(`https://viacep.com.br/ws/${limpo}/json/`);
      const d = await res.json();
      if (!d.erro) {
        setProdIEs(prev => prev.map((x, j) => j === idx ? {
          ...x,
          logradouro:     d.logradouro ?? x.logradouro,
          bairro:         d.bairro     ?? x.bairro,
          municipio:      d.localidade ?? x.municipio,
          municipio_ibge: d.ibge       ?? x.municipio_ibge ?? "",
          estado:         d.uf         ?? x.estado,
        } : x));
      } else {
        const atual = prodIEs[idx];
        if (atual?.municipio) {
          const ibge = await resolverIbgePorMunicipio(atual.municipio, atual.estado);
          if (ibge) setProdIEs(prev => prev.map((x, j) => j === idx ? { ...x, municipio_ibge: ibge } : x));
        }
      }
    } catch { /* silencioso — usuário preenche manualmente */ }
  };

  const formatCep = (v: string) => {
    const d = v.replace(/\D/g, "").slice(0, 8);
    return d.length > 5 ? `${d.slice(0,5)}-${d.slice(5)}` : d;
  };

  // "Sintegra" — consulta cadastro de contribuintes na SEFAZ pela IE e
  // preenche endereço + nome automaticamente, igual ao ícone de Sintegra do
  // sistema de referência ao lado da Inscrição Estadual.
  const consultarSintegraNewIE = async () => {
    if (!newIE.inscricao_estadual.trim()) return;
    setConsultandoSintegra("new");
    try {
      const res = await fetch("/api/fiscal/consultar-cadastro", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fazenda_id: newIE.fazenda_id || fazendaId, uf: newIE.estado, ie: newIE.inscricao_estadual }),
      });
      const d = await res.json().catch(() => ({ error: `Resposta inválida do servidor (HTTP ${res.status}).` }));
      if (!res.ok || d.error) { alert(d.error || "Falha ao consultar Sintegra"); return; }
      if (!d.encontrados) { alert(d.xMotivo || "Nenhum cadastro encontrado para essa IE."); return; }
      const aplicar = (d: OpcaoSintegra) => {
      setNewIE(p => ({
        ...p,
        municipio:      d.municipio      || p.municipio,
        municipio_ibge: d.municipio_ibge || p.municipio_ibge,
        estado:         d.uf             || p.estado,
        logradouro:     d.logradouro     || p.logradouro,
        numero:         d.numero         || p.numero,
        complemento:    d.complemento    || p.complemento,
        bairro:         d.bairro         || p.bairro,
        cep:            d.cep ? formatCep(d.cep) : p.cep,
      }));
      if (d.nome && !fProd.nome.trim()) setFProd(p => ({ ...p, nome: d.nome ?? p.nome }));
      };
      if (d.opcoes && d.opcoes.length > 1) { setEscolhaSintegra({ opcoes: d.opcoes, aoEscolher: aplicar }); return; }
      aplicar(d);
    } catch (e) {
      alert(`Falha ao consultar Sintegra: ${e}`);
    } finally {
      setConsultandoSintegra(null);
    }
  };

  const consultarSintegraIeExistente = async (idx: number) => {
    const ie = prodIEs[idx];
    if (!ie?.inscricao_estadual?.trim()) return;
    setConsultandoSintegra(`existing-${idx}`);
    try {
      const res = await fetch("/api/fiscal/consultar-cadastro", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fazenda_id: ie.fazenda_id || fazendaId, uf: ie.estado, ie: ie.inscricao_estadual }),
      });
      const d = await res.json().catch(() => ({ error: `Resposta inválida do servidor (HTTP ${res.status}).` }));
      if (!res.ok || d.error) { alert(d.error || "Falha ao consultar Sintegra"); return; }
      if (!d.encontrados) { alert(d.xMotivo || "Nenhum cadastro encontrado para essa IE."); return; }
      const aplicar = (d: OpcaoSintegra) => {
      setProdIEs(prev => prev.map((x, j) => j === idx ? {
        ...x,
        municipio:      d.municipio      || x.municipio,
        municipio_ibge: d.municipio_ibge || x.municipio_ibge,
        estado:         d.uf             || x.estado,
        logradouro:     d.logradouro     || x.logradouro,
        numero:         d.numero         || x.numero,
        complemento:    d.complemento    || x.complemento,
        bairro:         d.bairro         || x.bairro,
        cep:            d.cep ? formatCep(d.cep) : x.cep,
      } : x));
      if (d.nome && !fProd.nome.trim()) setFProd(p => ({ ...p, nome: d.nome ?? p.nome }));
      };
      if (d.opcoes && d.opcoes.length > 1) { setEscolhaSintegra({ opcoes: d.opcoes, aoEscolher: aplicar }); return; }
      aplicar(d);
    } catch (e) {
      alert(`Falha ao consultar Sintegra: ${e}`);
    } finally {
      setConsultandoSintegra(null);
    }
  };

  const salvarProd = () => salvar(async () => {
    const erros: string[] = [];
    if (!fProd.nome.trim()) erros.push("Nome");
    if (erros.length) { setErroModal(`Preencha: ${erros.join(", ")}`); return; }
    setErroModal("");
    // Resolve fazenda_id — obrigatório no DB
    let fazIdProd = fazendaId;
    if (!fazIdProd) {
      // Tenta a primeira fazenda da lista carregada (raccotlo acessando cliente ou cliente com múltiplas fazendas)
      fazIdProd = fazendas[0]?.id ?? null;
    }
    if (!fazIdProd) {
      alert("Cadastre uma fazenda antes de adicionar um produtor.");
      return;
    }
    const pp: Omit<Produtor, "id" | "created_at"> = {
      fazenda_id: fazIdProd,
      conta_id: contaId ?? undefined,
      nome: fProd.nome.trim(), tipo: fProd.tipo,
      incra: fProd.incra || undefined,
      cpf_cnpj: fProd.cpf_cnpj || undefined,
      inscricao_est: fProd.inscricao_est || undefined,
      email: fProd.email || undefined,
      telefone: fProd.telefone || undefined,
      cep: fProd.cep || undefined,
      logradouro: fProd.logradouro || undefined,
      numero: fProd.numero || undefined,
      complemento: fProd.complemento || undefined,
      bairro: fProd.bairro || undefined,
      municipio: fProd.municipio || undefined,
      municipio_ibge: fProd.municipio_ibge || undefined,
      estado: fProd.estado || undefined,
    };
    let prodId: string;
    if (editProd) {
      await atualizarProdutor(editProd.id, pp);
      setProdutores(p => p.map(x => x.id === editProd.id ? { ...x, ...pp } : x));
      prodId = editProd.id;
    } else {
      const n = await criarProdutor(pp);
      setProdutores(p => [...p, n]);
      prodId = n.id;
    }
    // Se PJ → sincronizar/criar Empresa vinculada automaticamente
    if (fProd.tipo === "pj") {
      const empPayload: Omit<Empresa, "id" | "created_at"> = {
        fazenda_id: fazIdProd,
        produtor_id: prodId,
        nome: fProd.nome.trim(),
        razao_social: fProd.razao_social || fProd.nome.trim(),
        tipo: "pj",
        cpf_cnpj: fProd.cpf_cnpj || undefined,
        inscricao_est: fProd.inscricao_est || undefined,
        regime_tributario: fProd.regime_tributario || undefined,
        municipio: fProd.municipio || undefined,
        estado: fProd.estado || undefined,
        car: fProd.car || undefined,
        nirf: fProd.nirf || undefined,
        itr: fProd.itr || undefined,
        email: fProd.email || undefined,
        email_relatorios: fProd.email_relatorios || undefined,
        telefone: fProd.telefone || undefined,
      };
      let empId = fProd._empresaId;
      if (empId) {
        await atualizarEmpresa(empId, empPayload);
        setEmpresas(prev => prev.map(x => x.id === empId ? { ...x, ...empPayload } : x));
      } else {
        const nova = await criarEmpresa(empPayload);
        empId = nova.id;
        setEmpresas(prev => [...prev, nova]);
      }
      setProdEmpresaMap(prev => ({ ...prev, [prodId]: empId }));
    }
    // Sem o 3º argumento (fazenda_id) — salvarIEsDoProdutor então apaga/recria só
    // por produtor_id, respeitando a "Fazenda vinculada" própria de cada IE (antes
    // isso era sobrescrito à força pela fazenda ativa geral, em todas as IEs).
    await salvarIEsDoProdutor(prodId, prodIEs.map(ie => ({
      id: ie.id,
      produtor_id: prodId,
      // "|| null", não "?? null": parseVincIE (edição de IE existente) usa "" pra
      // "Nenhuma", e "" não é UUID válido pro Postgres — precisa virar NULL também.
      fazenda_id: ie.fazenda_id || null,
      empresa_id: ie.empresa_id || null,
      inscricao_estadual: ie.inscricao_estadual,
      municipio: ie.municipio ?? null,
      estado: ie.estado,
      ativa: ie.ativa,
      cep: ie.cep ?? null,
      logradouro: ie.logradouro ?? null,
      numero: ie.numero ?? null,
      complemento: ie.complemento ?? null,
      bairro: ie.bairro ?? null,
      municipio_ibge: ie.municipio_ibge ?? null,
    })));
    setModalProd(false);
  });

  // ─────────────── FAZENDAS ───────────────
  const buscarCepIU = async (cep: string) => {
    const limpo = cep.replace(/\D/g, "");
    if (limpo.length !== 8) return;
    try {
      const res = await fetch(`https://viacep.com.br/ws/${limpo}/json/`);
      const d = await res.json();
      if (!d.erro) setFIU(p => ({ ...p, logradouro: d.logradouro ?? p.logradouro, bairro: d.bairro ?? p.bairro, municipio: d.localidade ?? p.municipio, estado: d.uf ?? p.estado }));
    } catch { /* silencioso */ }
  };

  const buscarCepFaz = async (cep: string) => {
    const limpo = cep.replace(/\D/g, "");
    if (limpo.length !== 8) return;
    setBuscandoCepFaz(true);
    try {
      const res = await fetch(`https://viacep.com.br/ws/${limpo}/json/`);
      const d = await res.json();
      if (!d.erro) {
        setFFaz(p => ({
          ...p,
          logradouro: d.logradouro ?? p.logradouro,
          bairro:     d.bairro     ?? p.bairro,
          municipio:  d.localidade ?? p.municipio,
          estado:     d.uf         ?? p.estado,
        }));
        setCepAutoOk(true);
        setTimeout(() => setCepAutoOk(false), 3000);
      }
    } catch { /* silencioso */ }
    finally { setBuscandoCepFaz(false); }
  };

  const _fFazVazio = () => ({
    nome: "", municipio: "", estado: "MT", area: "", cnpj: "",
    produtor_id: "", empresa_id: "",
    cep: "", logradouro: "", numero_end: "", complemento: "", bairro: "",
    entidade_contabil: "pf" as "pf" | "pj", cpf_cnpj_fiscal: "",
  });

  const abrirModalFaz = async (f?: FazendaDB) => {
    setEditFaz(f ?? null);
    setTabFaz("geral");
    setCepAutoOk(false);
    if (f) {
      // Deriva CPF fiscal do produtor se não estiver preenchido no banco
      const prodDaFaz = produtores.find(x => x.id === f.produtor_id);
      const cpfFiscalDeriv = f.cpf_cnpj_fiscal ?? prodDaFaz?.cpf_cnpj ?? "";
      const entidadeDeriv = (f.entidade_contabil as "pf" | "pj") ?? (prodDaFaz?.tipo === "pj" ? "pj" : "pf");
      setFFaz({
        nome: f.nome, municipio: f.municipio, estado: f.estado,
        area: String(f.area_total_ha), cnpj: f.cnpj ?? "",
        produtor_id: f.produtor_id ?? "", empresa_id: f.empresa_id ?? "",
        cep: f.cep ?? "", logradouro: f.logradouro ?? "",
        numero_end: f.numero_end ?? "", complemento: f.complemento ?? "",
        bairro: f.bairro ?? "",
        entidade_contabil: entidadeDeriv,
        cpf_cnpj_fiscal: cpfFiscalDeriv,
      });
    } else {
      setFFaz(_fFazVazio());
    }
    // Carrega matrículas da fazenda para edição inline — sempre do banco. Antes vinham do card, que só as busca ao
    // expandir: abrir "Editar" com o card fechado mostrava a aba vazia e quem cadastrava de novo duplicava a matrícula
    // (achado 04/12/2026). O estado do card também é atualizado, porque o salvar compara com ele para excluir as removidas.
    if (f) {
      const mats = await listarMatriculas(f.id).catch(() => matriculas[f.id] ?? []);
      setMatriculas(prev => ({ ...prev, [f.id]: mats }));
      setFazMatsLocal(mats.map(m => ({
        _key: m.id, id: m.id,
        produtor_id: m.produtor_id ?? "", numero: m.numero,
        cartorio: m.cartorio ?? "", area_ha: String(m.area_ha ?? ""),
        descricao: m.descricao ?? "", em_garantia: m.em_garantia ?? false,
        garantia_banco: m.garantia_banco ?? "", garantia_valor: String(m.garantia_valor ?? ""),
        garantia_vencimento: m.garantia_vencimento ?? "",
      })));
      // Carrega arrendamentos
      try {
        const arrs = await listarArrendamentos(f.id);
        setFazArrendamentos(arrs.map(a => ({
          _key: a.id, id: a.id,
          proprietario_id: a.proprietario_id ?? "",
          proprietario_nome: a.proprietario_nome ?? "",
          area_ha: String(a.area_ha),
          forma_pagamento: a.forma_pagamento,
          sc_ha: String(a.sc_ha ?? ""),
          sc_milho_ha: String((a as { sc_milho_ha?: number | null }).sc_milho_ha ?? ""),
          valor_brl: String(a.valor_brl ?? ""),
          ano_safra_id: a.ano_safra_id ?? "",
          inicio: a.inicio ?? "",
          vencimento: a.vencimento ?? "",
          renovacao_auto: a.renovacao_auto ?? false,
          observacao: a.observacao ?? "",
          produtor_id: (a as { produtor_id?: string | null }).produtor_id ?? "",
          produtor_id_2: (a as { produtor_id_2?: string | null }).produtor_id_2 ?? "",
          ie_id: (a as { ie_id?: string | null }).ie_id ?? "",
          aberto: false,
          mats: [],
        })));
        // Pré-carrega IEs dos produtores já associados
        const mapped = arrs.filter(a => (a as { produtor_id?: string | null }).produtor_id);
        const iesInit: Record<string, ProdutorIE[]> = {};
        await Promise.allSettled(mapped.map(async a => {
          const pid = (a as { produtor_id?: string | null }).produtor_id!;
          const key = a.id;
          const ies = await listarIEsDoProdutor(pid, f.id).catch(() => []);
          iesInit[key] = ies;
        }));
        setIesMapArr(iesInit);
      } catch { setFazArrendamentos([]); }
      // Carrega CARs múltiplos
      try {
        const { data: carsData } = await supabase.from("fazenda_cars").select("*, car_matriculas(matricula_id)").eq("fazenda_id", f.id).order("created_at");
        setFazCars((carsData ?? []).map((c: Record<string, unknown>) => ({
          _key: String(c.id), id: String(c.id),
          numero: String(c.numero ?? ""), status: String(c.status ?? "ativo"),
          area_ha: String(c.area_ha ?? ""), vencimento: String(c.vencimento ?? ""),
          observacao: String(c.observacao ?? ""),
          mats_vinculadas: ((c.car_matriculas as Array<{ matricula_id: string }>) ?? []).map((m) => m.matricula_id),
        })));
      } catch { setFazCars([]); }
      // Carrega NIRFs múltiplos
      try {
        const { data: nirfsData } = await supabase.from("fazenda_nirfs").select("*, nirf_matriculas(matricula_id)").eq("fazenda_id", f.id).order("created_at");
        setFazNirfs((nirfsData ?? []).map((n: Record<string, unknown>) => ({
          _key: String(n.id), id: String(n.id),
          numero: String(n.numero ?? ""), situacao: String(n.situacao ?? "ativo"),
          area_ha: String(n.area_ha ?? ""), observacao: String(n.observacao ?? ""),
          vencimento: String(n.vencimento ?? ""), vencimento_salvo: String(n.vencimento ?? ""),
          mats_vinculadas: ((n.nirf_matriculas as Array<{ matricula_id: string }>) ?? []).map((m) => m.matricula_id),
        })));
      } catch { setFazNirfs([]); }
      // Carrega ITRs múltiplos
      try {
        const { data: itrsData } = await supabase.from("fazenda_itrs").select("*, itr_matriculas(matricula_id)").eq("fazenda_id", f.id).order("exercicio", { ascending: false });
        setFazItrs((itrsData ?? []).map((t: Record<string, unknown>) => ({
          _key: String(t.id), id: String(t.id),
          exercicio: String(t.exercicio ?? ""), numero_declaracao: String(t.numero_declaracao ?? ""),
          nirf_numero: String(t.nirf_numero ?? ""), vencimento: String(t.vencimento ?? ""),
          area_tributavel_ha: String(t.area_tributavel_ha ?? ""), valor_apurado: String(t.valor_apurado ?? ""),
          status_pagamento: String(t.status_pagamento ?? "pendente"), observacao: String(t.observacao ?? ""),
          mats_vinculadas: ((t.itr_matriculas as Array<{ matricula_id: string }>) ?? []).map((m) => m.matricula_id),
        })));
      } catch { setFazItrs([]); }
      // Carrega CCIRs múltiplos
      try {
        const { data: ccirsData } = await supabase.from("fazenda_ccirs").select("*, ccir_matriculas(matricula_id)").eq("fazenda_id", f.id).order("exercicio", { ascending: false });
        setFazCcirs((ccirsData ?? []).map((c: Record<string, unknown>) => ({
          _key: String(c.id), id: String(c.id),
          numero: String(c.numero ?? ""), exercicio: String(c.exercicio ?? ""),
          vencimento: String(c.vencimento ?? ""), area_ha: String(c.area_ha ?? ""),
          modulo_fiscal: String(c.modulo_fiscal ?? ""), situacao: String(c.situacao ?? "regular"),
          observacao: String(c.observacao ?? ""),
          mats_vinculadas: ((c.ccir_matriculas as Array<{ matricula_id: string }>) ?? []).map((m) => m.matricula_id),
        })));
      } catch { setFazCcirs([]); }
    } else {
      setFazMatsLocal([]);
      setFazArrendamentos([]);
      setFazCars([]);
      setFazNirfs([]);
      setFazItrs([]);
      setFazCcirs([]);
    }
    setModalFaz(true);
  };

  const salvarFaz = async () => salvar(async () => {
    const erros: string[] = [];
    if (!fFaz.nome.trim()) erros.push("Nome da Fazenda");
    if (!fFaz.area) erros.push("Área (ha)");
    if (erros.length) { setErroModal(`Preencha: ${erros.join(", ")}`); return; }
    setErroModal("");
    const { data: { user } } = await supabase.auth.getUser();

    // Campos de formulário — nunca incluem owner_user_id/conta_id (imutáveis)
    const camposForm = {
      nome: fFaz.nome.trim(), municipio: fFaz.municipio.trim(), estado: fFaz.estado,
      area_total_ha: Number(fFaz.area), cnpj: fFaz.cnpj || undefined,
      produtor_id: fFaz.produtor_id || undefined, empresa_id: fFaz.empresa_id || undefined,
      cep: fFaz.cep || undefined, logradouro: fFaz.logradouro || undefined,
      numero_end: fFaz.numero_end || undefined, complemento: fFaz.complemento || undefined,
      bairro: fFaz.bairro || undefined,
      entidade_contabil: fFaz.entidade_contabil,
      cpf_cnpj_fiscal: fFaz.cpf_cnpj_fiscal || undefined,
    };

    let fazId: string;
    if (editFaz) {
      // Edição: atualiza apenas campos de formulário — owner_user_id e conta_id são imutáveis
      await atualizarFazenda(editFaz.id, camposForm);
      setFazendas(p => p.map(x => x.id === editFaz.id ? { ...x, ...camposForm } : x));
      fazId = editFaz.id;
    } else {
      // Nova fazenda: determina conta_id pelo contexto (conta, não usuário individual)
      let contaIdParaFaz: string | undefined = contaId ?? undefined;

      let ownerUserId: string | undefined = user?.id;

      if (userRole === "raccotlo" && fazendaId) {
        // Raccotlo criando fazenda para o cliente ativo — resolve conta_id e owner via API (service role)
        const r = await fetch("/api/fazenda/da-conta", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fazenda_id: fazendaId }),
        });
        const j = await r.json();
        if (j.conta_id) contaIdParaFaz = j.conta_id;
        // Busca owner via perfis do cliente (anon consegue ler perfis com user_id próprio)
        const { data: cp } = await supabase.from("perfis").select("user_id")
          .eq("conta_id", j.conta_id ?? "").neq("role", "raccotlo").limit(1).maybeSingle();
        if (cp?.user_id) ownerUserId = cp.user_id;
      }

      const novaFazPayload: Omit<FazendaDB, "id" | "created_at"> = {
        ...camposForm,
        conta_id: contaIdParaFaz,
        owner_user_id: ownerUserId,
      };

      let n: FazendaDB;
      if (userRole === "raccotlo") {
        // Usa API com service role para contornar RLS no INSERT (owner_user_id ≠ raccotlo uid)
        const res = await fetch("/api/fazenda/criar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(novaFazPayload),
        });
        const json = await res.json();
        if (!json.ok) throw new Error(json.error ?? "Erro ao criar fazenda");
        n = json.fazenda;
      } else {
        n = await criarFazenda(novaFazPayload);
      }
      setFazendas(p => [...p, n]);
      fazId = n.id;
      // Bootstrap: se ainda não há fazendaId no contexto (primeiro login do cliente)
      // Usa API server-side para contornar RLS no INSERT em contas
      if (!fazendaId && user) {
        const bsRes = await fetch("/api/conta/bootstrap", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fazenda_id: fazId, nome: user.email }),
        });
        const bsJson = await bsRes.json();
        if (!bsJson.ok) throw new Error(bsJson.error ?? "Erro ao configurar conta");
        alert("Fazenda criada com sucesso! Recarregue a página (Cmd+R) para ativar o sistema.");
      }
    }
    // Salva matrículas inline
    const matsExist = matriculas[fazId] ?? [];
    const matsNovosIds = new Set(fazMatsLocal.filter(m => m.id).map(m => m.id as string));
    for (const ex of matsExist) { if (!matsNovosIds.has(ex.id)) await excluirMatricula(ex.id); }
    for (const m of fazMatsLocal) {
      const mp = { fazenda_id: fazId, produtor_id: m.produtor_id || undefined, numero: m.numero, cartorio: m.cartorio || undefined, area_ha: m.area_ha ? Number(m.area_ha) : undefined, descricao: m.descricao || undefined, em_garantia: m.em_garantia, garantia_banco: m.em_garantia ? m.garantia_banco || undefined : undefined, garantia_valor: m.em_garantia && m.garantia_valor ? Number(m.garantia_valor) : undefined, garantia_vencimento: m.em_garantia ? m.garantia_vencimento || undefined : undefined };
      if (m.id) await atualizarMatricula(m.id, mp);
      else await criarMatricula(mp);
    }
    // Salva arrendamentos múltiplos
    await salvarArrendamentos(fazId, fazArrendamentos.map(a => ({
      id: a.id,
      proprietario_id: a.proprietario_id || undefined,
      proprietario_nome: a.proprietario_nome || undefined,
      area_ha: Number(a.area_ha) || 0,
      forma_pagamento: a.forma_pagamento,
      sc_ha: a.sc_ha ? Number(a.sc_ha) : undefined,
      sc_milho_ha: a.sc_milho_ha ? Number(a.sc_milho_ha) : undefined,
      valor_brl: a.valor_brl ? Number(a.valor_brl) : undefined,
      ano_safra_id: a.ano_safra_id || undefined,
      inicio: a.inicio || undefined,
      vencimento: a.vencimento || undefined,
      renovacao_auto: a.renovacao_auto,
      observacao: a.observacao || undefined,
      produtor_id: a.produtor_id || undefined,
      produtor_id_2: a.produtor_id_2 || undefined,
      ie_id: a.ie_id || undefined,
      mats: a.mats.map(m => ({ id: m.id, numero: m.numero, area_ha: m.area_ha ? Number(m.area_ha) : undefined, cartorio: m.cartorio || undefined })),
    })));
    // Salva CARs múltiplos
    const { data: existingCars } = await supabase.from("fazenda_cars").select("id").eq("fazenda_id", fazId);
    const existIds = new Set((existingCars ?? []).map((c: { id: string }) => c.id));
    const keptIds  = new Set(fazCars.filter(c => c.id).map(c => c.id as string));
    for (const eid of existIds) { if (!keptIds.has(eid)) await supabase.from("fazenda_cars").delete().eq("id", eid); }
    for (const c of fazCars) {
      const payload = { fazenda_id: fazId, numero: c.numero.trim(), status: c.status, area_ha: c.area_ha ? Number(c.area_ha) : null, vencimento: c.vencimento || null, observacao: c.observacao || null };
      let carId = c.id;
      if (c.id) {
        const { error: upErr } = await supabase.from("fazenda_cars").update(payload).eq("id", c.id);
        if (upErr) throw new Error("Erro ao salvar CAR: " + upErr.message);
      } else {
        const { data: nc, error: insErr } = await supabase.from("fazenda_cars").insert(payload).select("id").single();
        if (insErr) throw new Error("Erro ao inserir CAR: " + insErr.message);
        carId = nc?.id;
      }
      if (carId) {
        await supabase.from("car_matriculas").delete().eq("car_id", carId);
        for (const matId of c.mats_vinculadas) {
          const { error: mErr } = await supabase.from("car_matriculas").insert({ car_id: carId, matricula_id: matId });
          if (mErr) throw new Error("Erro ao vincular matrícula ao CAR: " + mErr.message);
        }
      }
    }
    // Salva NIRFs múltiplos
    const { data: existingNirfs } = await supabase.from("fazenda_nirfs").select("id").eq("fazenda_id", fazId);
    const existNirfIds = new Set((existingNirfs ?? []).map((n: { id: string }) => n.id));
    const keptNirfIds  = new Set(fazNirfs.filter(n => n.id).map(n => n.id as string));
    for (const eid of existNirfIds) { if (!keptNirfIds.has(eid)) await supabase.from("fazenda_nirfs").delete().eq("id", eid); }
    for (const n of fazNirfs) {
      // vencimento (Seção 477) só vai ao banco quando o usuário mexeu nele — antes da migration o salvar não quebra
      const payload = { fazenda_id: fazId, numero: n.numero.trim(), situacao: n.situacao, area_ha: n.area_ha ? Number(n.area_ha) : null, observacao: n.observacao || null,
        ...(n.vencimento || n.vencimento_salvo ? { vencimento: n.vencimento || null } : {}) };
      let nirfId = n.id;
      if (n.id) {
        const { error: upErr } = await supabase.from("fazenda_nirfs").update(payload).eq("id", n.id);
        if (upErr) throw new Error("Erro ao salvar NIRF: " + upErr.message);
      } else {
        const { data: nn, error: insErr } = await supabase.from("fazenda_nirfs").insert(payload).select("id").single();
        if (insErr) throw new Error("Erro ao inserir NIRF: " + insErr.message);
        nirfId = nn?.id;
      }
      if (nirfId) {
        await supabase.from("nirf_matriculas").delete().eq("nirf_id", nirfId);
        for (const matId of n.mats_vinculadas) {
          const { error: mErr } = await supabase.from("nirf_matriculas").insert({ nirf_id: nirfId, matricula_id: matId });
          if (mErr) throw new Error("Erro ao vincular matrícula ao NIRF: " + mErr.message);
        }
      }
    }
    // Salva ITRs múltiplos
    const { data: existingItrs } = await supabase.from("fazenda_itrs").select("id").eq("fazenda_id", fazId);
    const existItrIds = new Set((existingItrs ?? []).map((t: { id: string }) => t.id));
    const keptItrIds  = new Set(fazItrs.filter(t => t.id).map(t => t.id as string));
    for (const eid of existItrIds) { if (!keptItrIds.has(eid)) await supabase.from("fazenda_itrs").delete().eq("id", eid); }
    for (const t of fazItrs) {
      const payload = { fazenda_id: fazId, exercicio: t.exercicio, numero_declaracao: t.numero_declaracao || null, nirf_numero: t.nirf_numero || null, vencimento: t.vencimento || null, area_tributavel_ha: t.area_tributavel_ha ? Number(t.area_tributavel_ha) : null, valor_apurado: t.valor_apurado ? Number(t.valor_apurado) : null, status_pagamento: t.status_pagamento, observacao: t.observacao || null };
      let itrId = t.id;
      if (t.id) {
        const { error: upErr } = await supabase.from("fazenda_itrs").update(payload).eq("id", t.id);
        if (upErr) throw new Error("Erro ao salvar ITR: " + upErr.message);
      } else {
        const { data: nt, error: insErr } = await supabase.from("fazenda_itrs").insert(payload).select("id").single();
        if (insErr) throw new Error("Erro ao inserir ITR: " + insErr.message);
        itrId = nt?.id;
      }
      if (itrId) {
        await supabase.from("itr_matriculas").delete().eq("itr_id", itrId);
        for (const matId of t.mats_vinculadas) {
          const { error: mErr } = await supabase.from("itr_matriculas").insert({ itr_id: itrId, matricula_id: matId });
          if (mErr) throw new Error("Erro ao vincular matrícula ao ITR: " + mErr.message);
        }
      }
    }
    // Salva CCIRs múltiplos
    const { data: existingCcirs } = await supabase.from("fazenda_ccirs").select("id").eq("fazenda_id", fazId);
    const existCcirIds = new Set((existingCcirs ?? []).map((c: { id: string }) => c.id));
    const keptCcirIds  = new Set(fazCcirs.filter(c => c.id).map(c => c.id as string));
    for (const eid of existCcirIds) { if (!keptCcirIds.has(eid)) await supabase.from("fazenda_ccirs").delete().eq("id", eid); }
    for (const c of fazCcirs) {
      const payload = { fazenda_id: fazId, numero: c.numero.trim(), exercicio: c.exercicio || null, vencimento: c.vencimento || null, area_ha: c.area_ha ? Number(c.area_ha) : null, modulo_fiscal: c.modulo_fiscal ? Number(c.modulo_fiscal) : null, situacao: c.situacao, observacao: c.observacao || null };
      let ccirId = c.id;
      if (c.id) {
        const { error: upErr } = await supabase.from("fazenda_ccirs").update(payload).eq("id", c.id);
        if (upErr) throw new Error("Erro ao salvar CCIR: " + upErr.message);
      } else {
        const { data: nc, error: insErr } = await supabase.from("fazenda_ccirs").insert(payload).select("id").single();
        if (insErr) throw new Error("Erro ao inserir CCIR: " + insErr.message);
        ccirId = nc?.id;
      }
      if (ccirId) {
        await supabase.from("ccir_matriculas").delete().eq("ccir_id", ccirId);
        for (const matId of c.mats_vinculadas) {
          const { error: mErr } = await supabase.from("ccir_matriculas").insert({ ccir_id: ccirId, matricula_id: matId });
          if (mErr) throw new Error("Erro ao vincular matrícula ao CCIR: " + mErr.message);
        }
      }
    }
    setModalFaz(false);
  });

  const abrirModalTalhao = async (fid: string, t?: Talhao) => {
    setModalTalhao(fid); setEditTalhao(t ?? null);
    // Carrega tudo em paralelo: arrendamentos, ids vinculados, ids usados por outros talhões, documentação (mats/CARs)
    const [arrFaz, arrIds, usados, docIds, fazDocs] = await Promise.all([
      fetch(`/api/fazenda/arrendamentos?fazenda_id=${fid}`).then(r => r.ok ? r.json() : { arrendamentos: [] }).catch(() => ({ arrendamentos: [] })),
      t ? listarArrendamentosTalhao(t.id).catch(() => [] as string[]) : Promise.resolve([] as string[]),
      listarArrendamentosUsadosFazenda(fid, t?.id).catch(() => [] as string[]),
      t ? listarDocumentacaoTalhao(t.id).catch(() => ({ matricula_ids: [] as string[], car_ids: [] as string[] })) : Promise.resolve({ matricula_ids: [] as string[], car_ids: [] as string[] }),
      fetch(`/api/talhao-documentacao?fazenda_id=${fid}`).then(r => r.ok ? r.json() : { matriculas: [], cars: [] }).catch(() => ({ matriculas: [], cars: [] })),
    ]);
    setTalhaoArrs(arrFaz.arrendamentos ?? []);
    setTalhaoArrsUsados(usados);
    setTalhaoMatsFaz(fazDocs.matriculas ?? []);
    setTalhaoCarsFaz(fazDocs.cars ?? []);
    setFTalhao({
      nome: t?.nome ?? "", area: String(t?.area_ha ?? ""), area_plantada: String(t?.area_plantada_ha ?? ""),
      solo: t?.tipo_solo ?? "LVdf",
      lat: String(t?.lat ?? ""), lng: String(t?.lng ?? ""),
      tipo_posse: t?.tipo_posse ?? "proprio",
      arrendamento_ids: arrIds,
      matricula_ids: docIds.matricula_ids,
      car_ids: docIds.car_ids,
    });
  };
  const salvarTalhao = async () => salvar(async () => {
    if (!modalTalhao) return;
    const erros: string[] = [];
    if (!fTalhao.nome.trim()) erros.push("Nome do Talhão");
    if (!fTalhao.area) erros.push("Área (ha)");
    if (erros.length) { setErroModal(`Preencha: ${erros.join(", ")}`); return; }
    setErroModal("");
    const novaArea = Number(fTalhao.area);
    const faz = fazendas.find(f => f.id === modalTalhao);
    const talsExist = talhoes[modalTalhao] ?? [];
    // Soma área dos outros talhões (excluindo o que está sendo editado)
    const areaOutros = talsExist
      .filter(t => t.id !== editTalhao?.id)
      .reduce((s, t) => s + (t.area_ha ?? 0), 0);
    if (faz && (areaOutros + novaArea) > faz.area_total_ha) {
      const disponivel = faz.area_total_ha - areaOutros;
      throw new Error(
        `Área excedida! Esta fazenda tem ${faz.area_total_ha.toLocaleString("pt-BR")} ha no total.\n` +
        `Já cadastrado: ${areaOutros.toLocaleString("pt-BR")} ha · Disponível: ${disponivel.toLocaleString("pt-BR")} ha.\n` +
        `Reduza a área deste talhão para no máximo ${disponivel.toLocaleString("pt-BR")} ha.`
      );
    }
    const lat = lerCoordenada(fTalhao.lat, "lat"), lng = lerCoordenada(fTalhao.lng, "lng");
    if (lat.erro || lng.erro) throw new Error([lat.erro, lng.erro].filter(Boolean).join("\n"));
    const payload = { fazenda_id: modalTalhao, nome: fTalhao.nome.trim(), area_ha: novaArea, area_plantada_ha: fTalhao.area_plantada ? Number(fTalhao.area_plantada) : undefined, tipo_solo: fTalhao.solo || undefined, lat: lat.valor ?? undefined, lng: lng.valor ?? undefined, tipo_posse: fTalhao.tipo_posse };
    const idsVinculados = fTalhao.tipo_posse === "arrendado" ? fTalhao.arrendamento_ids : [];
    if (editTalhao) {
      await atualizarTalhao(editTalhao.id, payload);
      await Promise.all([
        salvarArrendamentosTalhao(editTalhao.id, idsVinculados),
        salvarDocumentacaoTalhao(editTalhao.id, fTalhao.matricula_ids, fTalhao.car_ids),
      ]);
      setTalhoes(prev => ({ ...prev, [modalTalhao]: (prev[modalTalhao] ?? []).map(x => x.id === editTalhao.id ? { ...x, ...payload } : x) }));
    } else {
      const n = await criarTalhao(payload);
      await Promise.all([
        salvarArrendamentosTalhao(n.id, idsVinculados),
        salvarDocumentacaoTalhao(n.id, fTalhao.matricula_ids, fTalhao.car_ids),
      ]);
      setTalhoes(prev => ({ ...prev, [modalTalhao]: [...(prev[modalTalhao] ?? []), n] }));
    }
    setModalTalhao(null);
  });

  const abrirModalMatricula = (fid: string, m?: MatriculaImovel) => {
    setModalMatricula(fid); setEditMatricula(m ?? null);
    setFMat(m ? { produtor_id: m.produtor_id ?? "", numero: m.numero, cartorio: m.cartorio ?? "", area_ha: String(m.area_ha ?? ""), descricao: m.descricao ?? "", em_garantia: m.em_garantia, garantia_banco: m.garantia_banco ?? "", garantia_valor: String(m.garantia_valor ?? ""), garantia_vencimento: m.garantia_vencimento ?? "" } : { produtor_id: "", numero: "", cartorio: "", area_ha: "", descricao: "", em_garantia: false, garantia_banco: "", garantia_valor: "", garantia_vencimento: "" });
  };
  const salvarMatricula = async () => salvar(async () => {
    if (!modalMatricula) return;
    const erros: string[] = [];
    if (!fMat.numero.trim()) erros.push("Número da Matrícula");
    if (erros.length) { setErroModal(`Preencha: ${erros.join(", ")}`); return; }
    setErroModal("");
    const payload: Omit<MatriculaImovel, "id"|"created_at"> = { fazenda_id: modalMatricula, produtor_id: fMat.produtor_id, numero: fMat.numero.trim(), cartorio: fMat.cartorio || undefined, area_ha: fMat.area_ha ? Number(fMat.area_ha) : undefined, descricao: fMat.descricao || undefined, em_garantia: fMat.em_garantia, garantia_banco: fMat.em_garantia ? fMat.garantia_banco || undefined : undefined, garantia_valor: fMat.em_garantia && fMat.garantia_valor ? Number(fMat.garantia_valor) : undefined, garantia_vencimento: fMat.em_garantia ? fMat.garantia_vencimento || undefined : undefined };
    if (editMatricula) {
      await atualizarMatricula(editMatricula.id, payload);
      setMatriculas(prev => ({ ...prev, [modalMatricula]: (prev[modalMatricula] ?? []).map(x => x.id === editMatricula.id ? { ...x, ...payload } : x) }));
    } else {
      const n = await criarMatricula(payload);
      setMatriculas(prev => ({ ...prev, [modalMatricula]: [...(prev[modalMatricula] ?? []), n] }));
    }
    setModalMatricula(null);
  });

  // ─────────────── EMPRESAS ───────────────
  const abrirModalEmp = (e?: Empresa) => {
    setEditEmp(e ?? null);
    setAbaEmp("geral");
    setCertFile(null);
    setFEmp(e ? {
      nome: e.nome, razao_social: e.razao_social ?? "", tipo: e.tipo,
      finalidades: e.finalidades ?? [],
      cpf_cnpj: e.cpf_cnpj ?? "", inscricao_est: e.inscricao_est ?? "",
      crt: e.crt ?? "3", regime_tributario: e.regime_tributario ?? "",
      produtor_id: e.produtor_id ?? "",
      cep: e.cep ?? "", logradouro: e.logradouro ?? "", numero: e.numero ?? "",
      complemento: e.complemento ?? "", bairro: e.bairro ?? "",
      municipio: e.municipio ?? "", municipio_ibge: e.municipio_ibge ?? "", estado: e.estado ?? "MT",
      ambiente_fiscal: e.ambiente_fiscal ?? "homologacao",
      serie_nfe: e.serie_nfe ?? "1", serie_cte: e.serie_cte ?? "1", serie_mdfe: e.serie_mdfe ?? "1",
      rntrc: e.rntrc ?? "",
      car: e.car ?? "", nirf: e.nirf ?? "", itr: e.itr ?? "",
      email: e.email ?? "", email_relatorios: e.email_relatorios ?? "", telefone: e.telefone ?? "",
    } : { ...EMP_VAZIO });
    setModalEmp(true);
  };

  const buscarCepEmp = async (cep: string) => {
    const raw = cep.replace(/\D/g, "");
    if (raw.length !== 8) return;
    try {
      const r = await fetch(`https://viacep.com.br/ws/${raw}/json/`);
      const d = await r.json();
      if (!d.erro) setFEmp(p => ({ ...p, logradouro: d.logradouro ?? p.logradouro, bairro: d.bairro ?? p.bairro, municipio: d.localidade ?? p.municipio, municipio_ibge: d.ibge ?? p.municipio_ibge, estado: d.uf ?? p.estado }));
    } catch { /* silencioso */ }
  };
  const salvarEmp = async () => salvar(async () => {
    if (!fEmp.nome.trim() && !fEmp.razao_social.trim()) { setErroModal("Preencha: Razão Social ou Nome"); return; }
    setErroModal("");
    const fazId = (fazIdEff)!;
    const payload: Omit<Empresa, "id"|"created_at"> = {
      fazenda_id: fazId,
      nome: fEmp.nome.trim() || fEmp.razao_social.trim(),
      razao_social: fEmp.razao_social || undefined, tipo: fEmp.tipo,
      finalidades: fEmp.finalidades ?? [],
      cpf_cnpj: fEmp.cpf_cnpj || undefined, inscricao_est: fEmp.inscricao_est || undefined,
      crt: fEmp.crt || undefined, regime_tributario: fEmp.regime_tributario || undefined,
      produtor_id: fEmp.produtor_id || undefined,
      cep: fEmp.cep || undefined, logradouro: fEmp.logradouro || undefined,
      numero: fEmp.numero || undefined, complemento: fEmp.complemento || undefined,
      bairro: fEmp.bairro || undefined, municipio: fEmp.municipio || undefined,
      municipio_ibge: fEmp.municipio_ibge || undefined, estado: fEmp.estado || undefined,
      ambiente_fiscal: fEmp.ambiente_fiscal ?? "homologacao",
      serie_nfe: fEmp.serie_nfe || "1", serie_cte: fEmp.serie_cte || "1", serie_mdfe: fEmp.serie_mdfe || "1",
      rntrc: fEmp.rntrc || undefined,
      car: fEmp.car || undefined, nirf: fEmp.nirf || undefined, itr: fEmp.itr || undefined,
      email: fEmp.email || undefined, email_relatorios: fEmp.email_relatorios || undefined,
      telefone: fEmp.telefone || undefined,
    };
    let empresaId: string;
    if (editEmp) {
      await atualizarEmpresa(editEmp.id, payload);
      empresaId = editEmp.id;
      setEmpresas(p => p.map(x => x.id === editEmp.id ? { ...x, ...payload } : x));
    } else {
      const n = await criarEmpresa(payload);
      empresaId = n.id;
      setEmpresas(p => [...p, n]);
    }
    setModalEmp(false);
  });

  // ─────────────── PESSOAS ───────────────
  const abrirModalPes = (p?: Pessoa) => {
    setEditPes(p ?? null);
    setNovaSubcat("");
    setFPes(p ? {
      nome: p.nome, tipo: p.tipo, cliente: p.cliente, fornecedor: p.fornecedor,
      cpf_cnpj: p.cpf_cnpj ?? "", inscricao_est: p.inscricao_est ?? "", inscricao_mun: p.inscricao_mun ?? "",
      email: p.email ?? "", telefone: p.telefone ?? "",
      cep: p.cep ?? "", logradouro: p.logradouro ?? "", numero: p.numero ?? "",
      complemento: p.complemento ?? "", bairro: p.bairro ?? "",
      municipio: p.municipio ?? "", municipio_ibge: p.municipio_ibge ?? "", estado: p.estado ?? "MT",
      nome_contato: p.nome_contato ?? "", telefone_contato: p.telefone_contato ?? "",
      banco_nome: p.banco_nome ?? "", banco_agencia: p.banco_agencia ?? "",
      banco_conta: p.banco_conta ?? "", banco_tipo: p.banco_tipo ?? "",
      pix_chave: p.pix_chave ?? "", pix_tipo: p.pix_tipo ?? "",
      regime_tributario: p.regime_tributario ?? "", cnae: p.cnae ?? "", situacao_cadastral: p.situacao_cadastral ?? "",
      subcategorias: p.subcategorias ?? [],
      criar_deposito_terceiro: false,
    } : {
      nome: "", tipo: "pj", cliente: true, fornecedor: false,
      cpf_cnpj: "", inscricao_est: "", inscricao_mun: "", email: "", telefone: "",
      cep: "", logradouro: "", numero: "", complemento: "", bairro: "", municipio: "", municipio_ibge: "", estado: "MT",
      nome_contato: "", telefone_contato: "",
      banco_nome: "", banco_agencia: "", banco_conta: "", banco_tipo: "",
      pix_chave: "", pix_tipo: "",
      regime_tributario: "", cnae: "", situacao_cadastral: "",
      subcategorias: [],
      criar_deposito_terceiro: false,
    });
    setModalPes(true);
  };
  const salvarPes = async () => salvar(async () => {
    if (!fPes.nome.trim()) { setErroModal("Preencha: Nome"); return; }
    // Valida CPF/CNPJ duplicado
    if (fPes.cpf_cnpj.trim()) {
      const docNovo = fPes.cpf_cnpj.replace(/\D/g, "");
      const duplicado = pessoas.find(p => {
        if (editPes && p.id === editPes.id) return false; // ignora o próprio registro ao editar
        return p.cpf_cnpj && p.cpf_cnpj.replace(/\D/g, "") === docNovo;
      });
      if (duplicado) {
        setErroModal(`CPF/CNPJ já cadastrado para: ${duplicado.nome}`);
        return;
      }
    }
    setErroModal("");
    // Não salvar o campo de controle de UI no banco
    const { criar_deposito_terceiro, ...pesPayload } = fPes;
    if (editPes) {
      await atualizarPessoa(editPes.id, pesPayload);
      setPessoas(p => p.map(x => x.id === editPes.id ? { ...x, ...pesPayload } : x));
    } else {
      const n = await criarPessoa({ ...pesPayload, fazenda_id: (fazIdEff)! });
      setPessoas(p => [...p, n]);
      // Cria depósito de armazém terceiro vinculado automaticamente
      if (criar_deposito_terceiro) {
        const endereco = [fPes.logradouro, fPes.numero, fPes.bairro, fPes.municipio, fPes.estado]
          .filter(Boolean).join(", ");
        const dep = await criarDeposito({
          fazenda_id: (fazIdEff)!,
          nome: fPes.nome.trim(),
          tipo: "armazem_terceiro" as const,
          capacidade_sc: undefined,
          ativo: true,
          descricao: `Armazém terceiro — ${fPes.nome.trim()}${endereco ? ` · ${endereco}` : ""}`,
          pessoa_id: n.id,
        });
        setDepositos(p => [...p, dep]);
      }
    }
    setModalPes(false);
  });
  // Fallback quando o CEP não resolve o IBGE (CEP inexistente/errado na base dos Correios, mas o
  // nome do município veio certo — ex: da Receita Federal): consulta a API oficial do IBGE por
  // nome + UF. Usado depois de qualquer tentativa por CEP falhar.
  async function resolverIbgePorMunicipio(municipio: string, uf: string): Promise<string | null> {
    if (!municipio.trim() || !uf.trim()) return null;
    try {
      const r = await fetch(`https://servicodados.ibge.gov.br/api/v1/localidades/estados/${uf}/municipios`);
      if (!r.ok) return null;
      const lista = await r.json() as { id: number; nome: string }[];
      const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
      const alvo = norm(municipio);
      const achado = lista.find(m => norm(m.nome) === alvo);
      return achado ? String(achado.id) : null;
    } catch { return null; }
  }

  const buscarCnpjPes = async () => {
    const raw = fPes.cpf_cnpj.replace(/\D/g, "");
    if (raw.length !== 14) return;
    setBuscandoCnpj(true);
    try {
      // Rota própria (servidor), não mais fetch direto do navegador pra BrasilAPI/
      // ReceitaWS — achado real 08/10/2026: o fallback pra ReceitaWS direto do
      // navegador sempre falhava silenciosamente (ela não manda header CORS), mesmo
      // com a consulta indo bem no servidor deles. Rodando no servidor (servidor-a-
      // servidor) não tem essa restrição.
      const r = await fetch(`/api/cadastros/consultar-cnpj?cnpj=${raw}`);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const d: any = await r.json().catch(() => null);
      if (!r.ok || !d || d.error) {
        alert(d?.error || `Falha ao consultar a Receita Federal (HTTP ${r.status}).`);
        return;
      }
      const cepRaw = (d.cep ?? "").replace(/\D/g, "");
      // IE: BrasilAPI retorna em inscricoes_estaduais[] ou inscricao_estadual
      const ie = d.inscricao_estadual
        || (Array.isArray(d.inscricoes_estaduais) && d.inscricoes_estaduais[0]?.numero)
        || "";
      const im = d.inscricao_municipal || d.im || "";
      // BrasilAPI (Receita Federal) não devolve o código IBGE — resolve pelo CEP (ViaCEP) e,
      // se o CEP não existir na base dos Correios, pelo nome do município (API do IBGE).
      let ibgeResolvido = "";
      if (cepRaw.length === 8) {
        try {
          const rv = await fetch(`https://viacep.com.br/ws/${cepRaw}/json/`);
          const dv = await rv.json();
          if (!dv.erro && dv.ibge) ibgeResolvido = dv.ibge;
        } catch { /* segue pro fallback por nome */ }
      }
      if (!ibgeResolvido && d.municipio) {
        ibgeResolvido = (await resolverIbgePorMunicipio(d.municipio, d.uf || "MT")) ?? "";
      }
      setFPes(p => ({
        ...p,
        nome: d.razao_social || p.nome,
        logradouro: d.logradouro || "",
        numero: d.numero || "",
        complemento: d.complemento || "",
        bairro: d.bairro || "",
        municipio: d.municipio || "",
        municipio_ibge: ibgeResolvido || p.municipio_ibge,
        estado: d.uf || "MT",
        cep: cepRaw.length === 8 ? `${cepRaw.slice(0,5)}-${cepRaw.slice(5)}` : cepRaw,
        email: d.email || p.email,
        telefone: d.ddd_telefone_1 ? maskPhone(d.ddd_telefone_1) : p.telefone,
        regime_tributario: d.descricao_porte || "",
        cnae: d.cnae_fiscal_descricao || "",
        situacao_cadastral: d.descricao_situacao_cadastral || "",
        inscricao_est: ie || p.inscricao_est,
        inscricao_mun: im || p.inscricao_mun,
      }));
    } catch { alert("Erro ao consultar CNPJ. Tente novamente."); }
    finally { setBuscandoCnpj(false); }
  };
  const buscarCepPes = async (cep: string) => {
    const raw = cep.replace(/\D/g, "");
    if (raw.length !== 8) return;
    try {
      const r = await fetch(`https://viacep.com.br/ws/${raw}/json/`);
      if (!r.ok) return;
      const d = await r.json();
      if (d.erro) {
        // CEP não existe na base dos Correios (acontece com CEPs genéricos/antigos vindos da Receita
        // Federal) — se já houver um município digitado, tenta resolver o IBGE só pelo nome.
        if (fPes.municipio) {
          const ibge = await resolverIbgePorMunicipio(fPes.municipio, fPes.estado);
          if (ibge) setFPes(p => ({ ...p, municipio_ibge: ibge }));
        }
        return;
      }
      setFPes(p => ({ ...p, logradouro: d.logradouro || "", bairro: d.bairro || "", municipio: d.localidade || "", municipio_ibge: d.ibge || "", estado: d.uf || "MT" }));
    } catch {}
  };

  // ─────────────── SAFRAS ───────────────
  const seederSafras = async () => {
    if (!fazendaId) return;
    setSeedingSafras(true);
    try {
      const safrasPadrao = [
        { descricao: "SAFRA 2026/2027", data_inicio: "2026-07-01", data_fim: "2027-06-30" },
        { descricao: "SAFRA 2027/2028", data_inicio: "2027-07-01", data_fim: "2028-06-30" },
        { descricao: "SAFRA 2028/2029", data_inicio: "2028-07-01", data_fim: "2029-06-30" },
        { descricao: "SAFRA 2029/2030", data_inicio: "2029-07-01", data_fim: "2030-06-30" },
        { descricao: "SAFRA 2030/2031", data_inicio: "2030-07-01", data_fim: "2031-06-30" },
        { descricao: "SAFRA 2031/2032", data_inicio: "2031-07-01", data_fim: "2032-06-30" },
        { descricao: "SAFRA 2032/2033", data_inicio: "2032-07-01", data_fim: "2033-06-30" },
        { descricao: "SAFRA 2033/2034", data_inicio: "2033-07-01", data_fim: "2034-06-30" },
        { descricao: "SAFRA 2034/2035", data_inicio: "2034-07-01", data_fim: "2035-06-30" },
      ];
      // Compara só o intervalo de anos (ex: "2026/2027"), não a descrição inteira —
      // registros antigos podem estar como "Safra 2026/2027" e o literal aqui como
      // "SAFRA 2026/2027"; comparar a string exata deixava passar duplicata por
      // causa só da caixa/prefixo (causou duplicação real numa fazenda em set/2026).
      const anoRange = (s: string) => s.match(/\d{4}\/\d{4}/)?.[0] ?? s;
      const existentes = new Set(anosSafra.map(a => anoRange(a.descricao)));
      for (const s of safrasPadrao) {
        if (!existentes.has(anoRange(s.descricao))) {
          const n = await criarAnoSafra({ ...s, fazenda_id: fazendaId, conta_id: contaId });
          setAnosSafra(p => [...p, n]);
        }
      }
    } finally {
      setSeedingSafras(false);
    }
  };
  const abrirModalAno = (a?: AnoSafra) => {
    setEditAno(a ?? null);
    setFAno(a ? { descricao: a.descricao, data_inicio: a.data_inicio, data_fim: a.data_fim } : { descricao: "", data_inicio: "", data_fim: "" });
    setModalAno(true);
  };
  const salvarAno = async () => salvar(async () => {
    const erros: string[] = [];
    if (!fAno.descricao.trim()) erros.push("Descrição");
    if (!fAno.data_inicio) erros.push("Data Início");
    if (!fAno.data_fim) erros.push("Data Fim");
    if (erros.length) { setErroModal(`Preencha: ${erros.join(", ")}`); return; }
    // Ano digitado errado (ex.: "0001-08-01" numa Safra 2030/2031) passava direto
    const anoDe = (d: string) => Number(d.slice(0, 4));
    if ([fAno.data_inicio, fAno.data_fim].some(d => anoDe(d) < 2000 || anoDe(d) > 2100)) { setErroModal("Confira o ano das datas de início e fim."); return; }
    if (fAno.data_fim <= fAno.data_inicio) { setErroModal("A data de fim precisa ser depois da data de início."); return; }
    setErroModal("");
    if (editAno) { await atualizarAnoSafra(editAno.id, fAno); setAnosSafra(p => p.map(x => x.id === editAno.id ? { ...x, ...fAno } : x)); }
    else { const n = await criarAnoSafra({ ...fAno, fazenda_id: (fazIdEff)!, conta_id: contaId }); setAnosSafra(p => [...p, n]); }
    setModalAno(false);
  });
  // Calcula quantos ha cada talhão já tem comprometido em ciclos que se sobrepõem
  // ao intervalo [inicio, fim], excluindo o próprio ciclo em edição (excluirCicloId)
  const calcularOcupacao = async (inicio: string, fim: string, excluirCicloId?: string, fazendaCicloId?: string, excluirCicloPaiId?: string) => {
    if (!inicio || !fim) { setOcupado({}); return; }
    // Busca todos os ciclos da fazenda cujas datas se sobrepõem com [inicio, fim]
    const { data: ciclosOverlap } = await supabase
      .from("ciclos")
      .select("id")
      .eq("fazenda_id", fazendaCicloId ?? fazendaId)
      .lte("data_inicio", fim)   // ciclo começa antes do fim do atual
      .gte("data_fim",    inicio); // ciclo termina depois do início do atual
    if (!ciclosOverlap || ciclosOverlap.length === 0) { setOcupado({}); return; }
    // Auxiliar em consórcio: a área do Ciclo Principal não entra como "ocupada" pra ele —
    // os dois usam a mesma terra ao mesmo tempo, de propósito (ver Seção 336).
    const ids = ciclosOverlap
      .map((c: { id: string }) => c.id)
      .filter(id => id !== excluirCicloId && id !== excluirCicloPaiId);
    if (ids.length === 0) { setOcupado({}); return; }
    const { data: cts } = await supabase
      .from("ciclo_talhoes")
      .select("talhao_id,area_plantada_ha")
      .in("ciclo_id", ids);
    const soma: Record<string, number> = {};
    (cts ?? []).forEach((r: { talhao_id: string; area_plantada_ha: number }) => {
      soma[r.talhao_id] = (soma[r.talhao_id] ?? 0) + (r.area_plantada_ha ?? 0);
    });
    setOcupado(soma);
  };

  const carregarTalhoesDeFazenda = async (fid: string) => {
    if (!fid) return;
    if (!talhoes[fid]) {
      const t = await listarTalhoes(fid);
      setTalhoes(prev => ({ ...prev, [fid]: t }));
    }
  };

  const abrirModalCiclo = async (c?: Ciclo) => {
    if (!anoSel) return;
    setOcupado({});
    setEditCiclo(c ?? null);
    const fid = c?.fazenda_id ?? fazIdEff ?? "";
    setCicloFazendaId(fid);
    await carregarTalhoesDeFazenda(fid);
    const inicio = c?.data_inicio ?? "";
    const fim    = c?.data_fim    ?? "";
    // Garante que insumosPA esteja carregado (pode chegar vazio se modal abrir antes do fetch async)
    let paList = insumosPA;
    if (paList.length === 0) {
      const { data: paData } = await supabase.from("insumos").select("id,nome,unidade")
        .eq("fazenda_id", fid).eq("categoria", "produto_agricola").or("ativo.is.null,ativo.eq.true").order("nome");
      paList = (paData ?? []) as Insumo[];
      if (paList.length > 0) setInsumosPA(paList);
    }
    const autoPA = (cultura: string) => {
      const base = cultura.split(/[\s,]+/)[0].toLowerCase();
      return paList.find(i => i.nome.toLowerCase().startsWith(base))?.id ?? "";
    };
    setFCiclo(c ? {
      descricao: c.descricao, cultura: c.cultura,
      data_inicio: inicio, data_fim: fim,
      produtividade_esperada_sc_ha: c.produtividade_esperada_sc_ha != null ? String(c.produtividade_esperada_sc_ha) : "",
      preco_esperado_sc: c.preco_esperado_sc != null ? String(c.preco_esperado_sc) : "",
      is_auxiliar: c.is_auxiliar ?? false,
      ciclo_pai_id: c.ciclo_pai_id ?? "",
      absorcao_pct: c.absorcao_pct != null ? String(c.absorcao_pct) : "100",
      motivo_auxiliar: c.motivo_auxiliar ?? "",
      is_consorcio: c.is_consorcio ?? false,
      produto_agricola_id: c.produto_agricola_id ?? autoPA(c.cultura),
    } : { descricao: "", cultura: "Soja", data_inicio: "", data_fim: "", produtividade_esperada_sc_ha: "", preco_esperado_sc: "", is_auxiliar: false, ciclo_pai_id: "", absorcao_pct: "100", motivo_auxiliar: "", is_consorcio: false, produto_agricola_id: autoPA("Soja") });
    // carrega talhões vinculados se editando
    if (c) {
      const { data: ct } = await supabase.from("ciclo_talhoes").select("talhao_id,area_plantada_ha").eq("ciclo_id", c.id);
      const mapa: Record<string, string> = {};
      (ct ?? []).forEach((r: { talhao_id: string; area_plantada_ha: number }) => { mapa[r.talhao_id] = String(r.area_plantada_ha); });
      setCicloTalhoes(mapa);
      if (inicio && fim) await calcularOcupacao(inicio, fim, c.id, fid, c.is_consorcio ? (c.ciclo_pai_id ?? undefined) : undefined);
    } else {
      setCicloTalhoes({});
    }
    setModalCiclo(true);
  };
  const salvarCiclo = async () => salvar(async () => {
    const erros: string[] = [];
    if (!cicloFazendaId) erros.push("Fazenda");
    if (!fCiclo.descricao.trim()) erros.push("Descrição");
    if (!fCiclo.data_inicio) erros.push("Data Início");
    if (!fCiclo.data_fim) erros.push("Data Fim");
    if (erros.length) { setErroModal(`Preencha: ${erros.join(", ")}`); return; }
    setErroModal("");
    // Validar travas de área
    const todosTalhoes = Object.values(talhoes).flat();
    const errosArea: string[] = [];
    Object.entries(cicloTalhoes).forEach(([tid, areaStr]) => {
      const area = parseFloat(areaStr) || 0;
      if (area <= 0) return;
      const talhao = todosTalhoes.find(t => t.id === tid);
      if (!talhao) return;
      const ocupado = ocupadoEmOutrosCiclos[tid] ?? 0;
      const disponivel = talhao.area_ha - ocupado;
      if (area > talhao.area_ha) {
        errosArea.push(`"${talhao.nome}": ${area}ha informado mas área total é ${talhao.area_ha}ha`);
      } else if (area > disponivel) {
        errosArea.push(`"${talhao.nome}": ${area}ha informado mas disponível é ${disponivel.toFixed(2)}ha (${ocupado.toFixed(2)}ha já comprometido em ciclos sobrepostos)`);
      }
    });
    if (errosArea.length > 0) { alert("Área excedida:\n\n" + errosArea.join("\n")); return; }
    // Todo ciclo produz um produto agrícola (regra do dono, 10/11/2026): é ele que liga o ciclo à colheita, aos contratos
    // de venda e aos filtros. Sem ele o ciclo não é salvo.
    if (!fCiclo.produto_agricola_id) { alert("Escolha o Produto Agrícola que este ciclo produz. Se ele não existir, cadastre em Cadastros → Produtos Agrícolas (Carregar Padrões)."); return; }
    const payload = {
      descricao: fCiclo.descricao, cultura: fCiclo.cultura,
      data_inicio: fCiclo.data_inicio, data_fim: fCiclo.data_fim,
      produtividade_esperada_sc_ha: fCiclo.produtividade_esperada_sc_ha ? parseFloat(fCiclo.produtividade_esperada_sc_ha) : null,
      preco_esperado_sc: fCiclo.preco_esperado_sc ? parseFloat(fCiclo.preco_esperado_sc) : null,
      is_auxiliar: fCiclo.is_auxiliar,
      ciclo_pai_id: fCiclo.is_auxiliar && fCiclo.ciclo_pai_id ? fCiclo.ciclo_pai_id : null,
      absorcao_pct: fCiclo.is_auxiliar ? (parseFloat(fCiclo.absorcao_pct) || 100) : null,
      motivo_auxiliar: fCiclo.is_auxiliar && fCiclo.motivo_auxiliar.trim() ? fCiclo.motivo_auxiliar.trim() : null,
      is_consorcio: fCiclo.is_auxiliar && fCiclo.ciclo_pai_id ? fCiclo.is_consorcio : false,
      produto_agricola_id: fCiclo.produto_agricola_id || null,
    };
    const fazCiclo = cicloFazendaId || (fazIdEff)!;
    let cicloId: string;
    if (editCiclo) {
      await atualizarCiclo(editCiclo.id, payload);
      const upd = (x: Ciclo) => x.id === editCiclo.id ? { ...x, ...payload } : x;
      setCiclos(p => p.map(upd));
      cicloId = editCiclo.id;
    } else {
      const n = await criarCiclo({ ...payload, ano_safra_id: anoSel!, fazenda_id: fazCiclo });
      setCiclos(p => [...p, n]);
      cicloId = n.id;
    }
    // salva talhões vinculados
    await supabase.from("ciclo_talhoes").delete().eq("ciclo_id", cicloId);
    const rows = Object.entries(cicloTalhoes)
      .filter(([, area]) => parseFloat(area) > 0)
      .map(([talhao_id, area]) => ({ ciclo_id: cicloId, talhao_id, area_plantada_ha: parseFloat(area), fazenda_id: fazCiclo }));
    if (rows.length > 0) await supabase.from("ciclo_talhoes").insert(rows);
    setModalCiclo(false);
  });

  // ─────────────── MÁQUINAS ───────────────
  const isVeiculo = (tipo: string) => ["carro", "caminhao"].includes(tipo);
  const abrirModalMaq = (m?: Maquina) => {
    setEditMaq(m ?? null);
    setTabMaq("geral");
    setFMaq(m ? {
      fazenda_id: m.fazenda_id ?? fazIdEff ?? "",
      nome: m.nome, tipo: m.tipo, marca: m.marca ?? "", modelo: m.modelo ?? "",
      ano: String(m.ano ?? ""), patrimonio: m.patrimonio ?? "", chassi: m.chassi ?? "",
      horimetro_atual: String(m.horimetro_atual ?? ""),
      proprietario_id: m.proprietario_id ?? "",
      nr_nf_aquisicao: m.nr_nf_aquisicao ?? "", data_aquisicao: m.data_aquisicao ?? "",
      valor_aquisicao: String(m.valor_aquisicao ?? ""),
      contrato_financiamento_id: m.contrato_financiamento_id ?? "",
      status_financiamento: m.status_financiamento ?? "proprio",
      data_quitacao: m.data_quitacao ?? "",
      consome_combustivel: m.consome_combustivel !== false,
    } : { fazenda_id: fazIdEff ?? "", nome: "", tipo: "trator", marca: "", modelo: "", ano: "", patrimonio: "", chassi: "", horimetro_atual: "", consome_combustivel: true, proprietario_id: "", nr_nf_aquisicao: "", data_aquisicao: "", valor_aquisicao: "", contrato_financiamento_id: "", status_financiamento: "proprio" as const, data_quitacao: "" });
    setModalMaq(true);
  };
  const salvarMaq = async () => salvar(async () => {
    if (!fMaq.nome.trim()) { setErroModal("Preencha: Nome"); return; }
    if (!fMaq.fazenda_id) { setErroModal("Selecione a fazenda"); return; }
    setErroModal("");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const payload: any = {
      fazenda_id: fMaq.fazenda_id, nome: fMaq.nome.trim(), tipo: fMaq.tipo,
      marca: fMaq.marca || undefined, modelo: fMaq.modelo || undefined,
      ano: fMaq.ano ? Number(fMaq.ano) : undefined, patrimonio: fMaq.patrimonio || undefined,
      chassi: fMaq.chassi || undefined,
      horimetro_atual: fMaq.horimetro_atual ? Number(fMaq.horimetro_atual) : undefined,
      proprietario_id: fMaq.proprietario_id || undefined,
      nr_nf_aquisicao: fMaq.nr_nf_aquisicao || undefined,
      data_aquisicao: fMaq.data_aquisicao || undefined,
      valor_aquisicao: fMaq.valor_aquisicao ? Number(fMaq.valor_aquisicao) : undefined,
      contrato_financiamento_id: fMaq.contrato_financiamento_id || undefined,
      status_financiamento: fMaq.status_financiamento || "proprio",
      data_quitacao: fMaq.status_financiamento === "quitado" ? (fMaq.data_quitacao || undefined) : undefined,
      consome_combustivel: fMaq.consome_combustivel,
      ativa: true,
    };
    if (editMaq) { await atualizarMaquina(editMaq.id, payload); setMaquinas(p => p.map(x => x.id === editMaq.id ? { ...x, ...payload } : x)); }
    else { const n = await criarMaquina(payload); setMaquinas(p => [...p, n]); }
    setModalMaq(false);
  });

  // ─────────────── BOMBAS ───────────────
  // Insumo da bomba = cadastro geral do cliente (não por fazenda), pré-filtrado pelos combustíveis: categoria
  // "combustivel" (Catálogo Combustíveis, sem grupo) ou grupo de insumo "Combustíveis…" (30/11/2026)
  const carregarInsumosCombDaFazenda = async (fazId: string, vinculadoId?: string | null) => {
    if (!fazId) { setInsumosComb([]); return; }
    const catalogo = await listarInsumosParaConta(contaId, fazId).catch(() => [] as Insumo[]);
    const fazConta = [...new Set(catalogo.map(i => i.fazenda_id).filter(Boolean))] as string[];
    const { data: grupos } = fazConta.length
      ? await supabase.from("grupos_insumos").select("id").in("fazenda_id", fazConta).ilike("nome", "%combust%")
      : { data: [] as { id: string }[] };
    const idsGrupo = new Set((grupos ?? []).map(g => g.id as string));
    const lista = catalogo
      .filter(i => i.id === vinculadoId || ((i.categoria === "combustivel" || (!!i.grupo_id && idsGrupo.has(i.grupo_id))) && (i as { ativo?: boolean | null }).ativo !== false))
      .map(i => ({ id: i.id!, nome: i.nome }))
      .sort((a, b) => a.nome.localeCompare(b.nome));
    setInsumosComb(lista);
  };
  const abrirModalBomba = async (b?: BombaCombustivel, fazendaPadrao?: string) => {
    setEditBomba(b ?? null);
    const fazId = b?.fazenda_id ?? fazendaPadrao ?? fazIdEff ?? "";
    setFBomba(b ? { fazenda_id: fazId, nome: b.nome, combustivel: b.combustivel, capacidade_l: String(b.capacidade_l ?? ""), estoque_atual_l: String(b.estoque_atual_l), consume_estoque: b.consume_estoque !== false, insumo_id: b.insumo_id ?? "", ativa: b.ativa !== false } : { fazenda_id: fazId, nome: "", combustivel: "diesel_s10", capacidade_l: "", estoque_atual_l: "0", consume_estoque: true, insumo_id: "", ativa: true });
    await carregarInsumosCombDaFazenda(fazId, b?.insumo_id);
    setModalBomba(true);
  };
  const salvarBomba = async () => salvar(async () => {
    if (!fBomba.nome.trim()) { setErroModal("Preencha: Nome"); return; }
    if (!fBomba.fazenda_id) { setErroModal("Selecione a fazenda"); return; }
    setErroModal("");
    const payload = { fazenda_id: fBomba.fazenda_id, nome: fBomba.nome.trim(), combustivel: fBomba.combustivel, capacidade_l: fBomba.capacidade_l ? Number(fBomba.capacidade_l) : undefined, estoque_atual_l: Number(fBomba.estoque_atual_l) || 0, consume_estoque: fBomba.consume_estoque, insumo_id: fBomba.insumo_id || undefined, ativa: fBomba.ativa };
    if (editBomba) { await atualizarBomba(editBomba.id, payload); setBombas(p => p.map(x => x.id === editBomba.id ? { ...x, ...payload } : x)); }
    else { const n = await criarBomba(payload); setBombas(p => [...p, n]); }
    setModalBomba(false);
  });

  // ─────────────── DEPÓSITOS ───────────────
  const abrirModalDep = (d?: Deposito) => {
    setEditDep(d ?? null);
    setFDep(d
      ? { fazenda_id: d.fazenda_id, nome: d.nome, tipo: d.tipo, capacidade_sc: String(d.capacidade_sc ?? ""), pessoa_id: d.pessoa_id ?? "", ativo: d.ativo ?? true }
      : { fazenda_id: fazIdEff || "", nome: "", tipo: "insumo_fazenda", capacidade_sc: "", pessoa_id: "", ativo: true });
    setModalDep(true);
  };
  const salvarDep = async () => salvar(async () => {
    const erros: string[] = [];
    if (!fDep.nome.trim()) erros.push("Nome");
    if (!fDep.fazenda_id) erros.push("Fazenda");
    if (erros.length) { setErroModal(`Preencha: ${erros.join(", ")}`); return; }
    setErroModal("");
    const fazDepId = fDep.fazenda_id || fazIdEff;
    if (!fazDepId) return;
    const isTerceiro = fDep.tipo === "armazem_terceiro" || fDep.tipo === "terceiro";
    const payload = {
      fazenda_id: fazDepId, nome: fDep.nome.trim(), tipo: fDep.tipo,
      capacidade_sc: fDep.capacidade_sc ? Number(fDep.capacidade_sc) : undefined,
      ativo: fDep.ativo,
      pessoa_id: isTerceiro && fDep.pessoa_id ? fDep.pessoa_id : undefined,
    };
    if (editDep) { await atualizarDeposito(editDep.id, payload); setDepositos(p => p.map(x => x.id === editDep.id ? { ...x, ...payload } : x)); }
    else { const n = await criarDeposito(payload); setDepositos(p => [...p, n]); }
    setModalDep(false);
  });

  // ─────────────── FUNCIONÁRIOS ───────────────
  const abrirModalFunc = async (f?: Funcionario) => {
    setEditFunc(f ?? null);
    setAbaFunc("dados");
    // Garante que empresas esteja carregada (pode não ter sido se a aba Empresas não foi visitada)
    if (empresas.length === 0 && fazendaId) {
      const ids = fazendas.length > 0 ? fazendas.map(fz => fz.id!) : [fazendaId];
      const resultados = await Promise.all(ids.map(id => listarEmpresas(id).catch(() => [] as Empresa[])));
      const todas = resultados.flat();
      const seen = new Set<string>();
      setEmpresas(todas.filter(e => { const k = (e.cpf_cnpj ?? "").replace(/\D/g, "") || e.id; if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => (a.nome ?? "").localeCompare(b.nome ?? "")));
    }
    setFFunc(f ? {
      nome: f.nome, cpf: f.cpf ?? "", rg: f.rg ?? "", data_nascimento: f.data_nascimento ?? "",
      pis_nis: f.pis_nis ?? "", ctps_numero: f.ctps_numero ?? "", ctps_serie: f.ctps_serie ?? "", ctps_uf: f.ctps_uf ?? "",
      tipo: f.tipo, tipo_vinculo_esocial: f.tipo_vinculo_esocial ?? "",
      area_trabalho: f.area_trabalho ?? "operacional",
      funcao: f.funcao ?? "", funcao_id: f.funcao_id ?? "", funcoes_secundarias: f.funcoes_secundarias ?? [],
      data_admissao: f.data_admissao ?? "", data_demissao: f.data_demissao ?? "", ativo: f.ativo,
      salario_base: f.salario_base ? String(f.salario_base) : "",
      salario_liquido: f.salario_liquido ? String(f.salario_liquido) : (f.salario_base ? String(liquidoCarteira(Number(f.salario_base))) : ""),
      valor_em_maos: f.valor_em_maos ? String(f.valor_em_maos) : "",
      // com valor em mãos informado, o complemento é sempre em mãos − líquido da carteira
      complemento_salarial: f.valor_em_maos && f.salario_base
        ? String(Math.max(0, Math.round((Number(f.valor_em_maos) - Number(f.salario_liquido || liquidoCarteira(Number(f.salario_base)))) * 100) / 100))
        : (f.complemento_salarial ? String(f.complemento_salarial) : ""),
      piso_categoria: f.piso_categoria ? String(f.piso_categoria) : "",
      vale_transporte: f.vale_transporte ? String(f.vale_transporte) : "",
      vale_refeicao: f.vale_refeicao ? String(f.vale_refeicao) : "",
      outros_beneficios: f.outros_beneficios ? String(f.outros_beneficios) : "",
      fgts_pct: String(f.fgts_pct ?? 8), inss_empregador_pct: String(f.inss_empregador_pct ?? (f.usar_funrural ? 1.5 : 20)),
      sat_rat_pct: String(f.sat_rat_pct ?? 1), sistema_s_pct: String(f.sistema_s_pct ?? (f.usar_funrural ? 0.2 : 5.8)),
      provisao_13_pct: String(f.provisao_13_pct ?? 8.33), provisao_ferias_pct: String(f.provisao_ferias_pct ?? 11.11),
      usar_funrural: f.usar_funrural ?? false,
      banco_pagamento: f.banco_pagamento ?? "", agencia_pagamento: f.agencia_pagamento ?? "", conta_pagamento: f.conta_pagamento ?? "",
      centro_custo_id: f.centro_custo_id ?? "", produtor_id: f.produtor_id ?? "", empresa_id: f.empresa_id ?? "",
    } : {
      nome: "", cpf: "", rg: "", data_nascimento: "", pis_nis: "",
      ctps_numero: "", ctps_serie: "", ctps_uf: "",
      tipo: "clt" as Funcionario["tipo"], tipo_vinculo_esocial: "",
      area_trabalho: "operacional" as Funcionario["area_trabalho"],
      funcao: "", funcao_id: "", funcoes_secundarias: [] as string[], data_admissao: "", data_demissao: "", ativo: true,
      salario_base: "", salario_liquido: "", valor_em_maos: "", complemento_salarial: "", piso_categoria: "",
      vale_transporte: "", vale_refeicao: "", outros_beneficios: "",
      fgts_pct: "8", inss_empregador_pct: "20", sat_rat_pct: "1", sistema_s_pct: "5.8",
      provisao_13_pct: "8.33", provisao_ferias_pct: "11.11", usar_funrural: false,
      banco_pagamento: "", agencia_pagamento: "", conta_pagamento: "",
      centro_custo_id: "", produtor_id: "", empresa_id: "",
    });
    if (f) {
      const [p, fer] = await Promise.all([listarPremiacoesFuncionario(f.id), listarFeriasFuncionario(f.id)]);
      setPremiacoes(p); setFerias(fer);
    } else { setPremiacoes([]); setFerias([]); }
    setModalFunc(true);
  };

  const nomesSecundarias = (f: Funcionario) => (f.funcoes_secundarias ?? []).map(id => funcoes.find(fn => fn.id === id)?.nome).filter(Boolean).join(", ");

  const abrirNovaFuncao = () => { setEditFuncao(null); setFFuncao({ nome: "", descricao: "", eh_motorista: false }); setErroModal(""); setModalFuncao(true); };

  const gravarFuncao = async () => {
    const nome = fFuncao.nome.trim();
    if (!nome) { setErroModal("Preencha: Nome"); return; }
    if (!contaId) { setErroModal("Cliente não identificado."); return; }
    setErroModal("");
    setSalvando(true);
    try {
      const n = await salvarFuncao({ conta_id: contaId, nome, descricao: fFuncao.descricao.trim() || null, eh_motorista: fFuncao.eh_motorista }, editFuncao?.id);
      setFuncoes(x => [...x.filter(r => r.id !== n.id), n].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")));
      if (editFuncao) setFuncs(x => x.map(r => r.funcao_id === n.id ? { ...r, funcao: n.nome } : r));
      setFFunc(p => p.funcao_id === n.id ? { ...p, funcao: n.nome } : p);
      setModalFuncao(false);
    } catch (e: unknown) { setErroModal((e as { message?: string })?.message || "Não foi possível salvar."); }
    finally { setSalvando(false); }
  };

  const salvarFunc = async () => salvar(async () => {
    if (!fFunc.nome.trim()) { setErroModal("Preencha: Nome do Funcionário"); return; }
    setErroModal("");
    const payload: Omit<Funcionario, "id" | "created_at"> = {
      fazenda_id: (fazIdEff)!, nome: fFunc.nome.trim(), cpf: fFunc.cpf || undefined,
      rg: fFunc.rg || undefined, data_nascimento: fFunc.data_nascimento || undefined,
      pis_nis: fFunc.pis_nis || undefined, ctps_numero: fFunc.ctps_numero || undefined,
      ctps_serie: fFunc.ctps_serie || undefined, ctps_uf: fFunc.ctps_uf || undefined,
      tipo: fFunc.tipo, tipo_vinculo_esocial: fFunc.tipo_vinculo_esocial || undefined,
      area_trabalho: fFunc.area_trabalho ?? "operacional",
      funcao: fFunc.funcao,
      funcao_id: fFunc.funcao_id || null,
      funcoes_secundarias: fFunc.funcoes_secundarias,
      data_admissao: fFunc.data_admissao || undefined, data_demissao: fFunc.data_demissao || undefined,
      ativo: fFunc.ativo,
      salario_base: fFunc.salario_base ? Number(fFunc.salario_base) : undefined,
      salario_liquido: fFunc.salario_liquido ? Number(fFunc.salario_liquido) : undefined,
      valor_em_maos: fFunc.valor_em_maos ? Number(fFunc.valor_em_maos) : undefined,
      complemento_salarial: fFunc.complemento_salarial ? Number(fFunc.complemento_salarial) : undefined,
      piso_categoria: fFunc.piso_categoria ? Number(fFunc.piso_categoria) : undefined,
      vale_transporte: fFunc.vale_transporte ? Number(fFunc.vale_transporte) : undefined,
      vale_refeicao: fFunc.vale_refeicao ? Number(fFunc.vale_refeicao) : undefined,
      outros_beneficios: fFunc.outros_beneficios ? Number(fFunc.outros_beneficios) : undefined,
      // Zero é valor válido (encargo zerado para lançamento manual); o padrão só vale com o campo vazio
      fgts_pct: (String(fFunc.fgts_pct ?? "").trim() === "" ? 8 : Number(fFunc.fgts_pct)),
      inss_empregador_pct: (String(fFunc.inss_empregador_pct ?? "").trim() === "" ? (fFunc.usar_funrural ? 1.5 : 20) : Number(fFunc.inss_empregador_pct)),
      sat_rat_pct: (String(fFunc.sat_rat_pct ?? "").trim() === "" ? 1 : Number(fFunc.sat_rat_pct)),
      sistema_s_pct: (String(fFunc.sistema_s_pct ?? "").trim() === "" ? (fFunc.usar_funrural ? 0.2 : 5.8) : Number(fFunc.sistema_s_pct)),
      provisao_13_pct: (String(fFunc.provisao_13_pct ?? "").trim() === "" ? 8.33 : Number(fFunc.provisao_13_pct)),
      provisao_ferias_pct: (String(fFunc.provisao_ferias_pct ?? "").trim() === "" ? 11.11 : Number(fFunc.provisao_ferias_pct)),
      usar_funrural: fFunc.usar_funrural,
      banco_pagamento: fFunc.banco_pagamento || undefined,
      agencia_pagamento: fFunc.agencia_pagamento || undefined,
      conta_pagamento: fFunc.conta_pagamento || undefined,
      centro_custo_id: fFunc.centro_custo_id || undefined,
      produtor_id: fFunc.produtor_id || undefined,
      empresa_id: fFunc.empresa_id || undefined,
    };
    let funcId: string;
    if (editFunc) {
      await atualizarFuncionario(editFunc.id, payload);
      setFuncs(p => p.map(x => x.id === editFunc.id ? { ...x, ...payload } : x));
      funcId = editFunc.id;
    } else {
      const n = await criarFuncionario(payload);
      setFuncs(p => [...p, n]);
      funcId = n.id;
    }
    if (fFunc.data_admissao) {
      await sincronizarPeriodosFerias(funcId, (fazIdEff)!, fFunc.data_admissao);
    }
    setModalFunc(false);
  });

  const salvarPremiacao = async () => salvar(async () => {
    if (!editFunc) return;
    const erros: string[] = [];
    if (!fPremiacao.descricao) erros.push("Descrição");
    if (!(Number(fPremiacao.valor) > 0)) erros.push("Valor positivo");
    if (!fPremiacao.mes_referencia) erros.push("Competência");
    if (erros.length) { setErroModal(`Preencha: ${erros.join(", ")}`); return; }
    setErroModal("");
    const mesRef = fPremiacao.mes_referencia; // YYYY-MM
    const p = await criarPremiacao({
      funcionario_id: editFunc.id, fazenda_id: (fazIdEff)!,
      mes_referencia: mesRef,
      data_pagamento: fPremiacao.data_pagamento || undefined,
      descricao: fPremiacao.descricao, valor: Number(fPremiacao.valor),
      lancado_financeiro: true,
    });
    // A mesma rotina da folha cria e vincula o CP na transação do banco.
    setPremiacoes(prev => [p, ...prev]);
    setModalPremiacao(false);
    setFPremiacao({ mes_referencia: "", data_pagamento: "", descricao: "", valor: "" });
  });

  // "+ Lançar férias": abre a concessão no período mais antigo ainda em aberto; se o funcionário não tem nenhum
  // período (sem data de admissão, por exemplo), cria um período avulso para a concessão poder ser lançada.
  const lancarFeriasAvulsa = async (venda = false) => {
    if (!editFunc || !fazIdEff) return;
    const abertos = ferias.filter(f => f.status !== "concedido" && f.status !== "gozado")
      .sort((a, b) => a.periodo_inicio.localeCompare(b.periodo_inicio));
    if (abertos.length) { abrirConcessaoFerias(abertos[0], venda); return; }
    if (venda && ferias.length) { alert("Não há período disponível para vender dias. Confira as concessões já registradas na aba Férias."); return; }
    const fim = new Date(); fim.setDate(fim.getDate() - 1);
    const ini = new Date(fim); ini.setFullYear(ini.getFullYear() - 1); ini.setDate(ini.getDate() + 1);
    const adm = editFunc.data_admissao;
    const periodoInicio = adm ? adm.slice(0, 10) : ini.toISOString().slice(0, 10);
    const pf = adm ? new Date(adm.slice(0, 10) + "T12:00:00") : ini;
    const periodoFim = new Date(pf); periodoFim.setFullYear(periodoFim.getFullYear() + 1); periodoFim.setDate(periodoFim.getDate() - 1);
    const { data, error } = await supabase.from("funcionario_ferias").insert({
      funcionario_id: editFunc.id, fazenda_id: (editFunc as { fazenda_id?: string | null }).fazenda_id || fazIdEff, periodo_inicio: periodoInicio,
      periodo_fim: periodoFim.toISOString().slice(0, 10), status: "disponivel",
    }).select().single();
    if (error || !data) { alert("Não foi possível criar o período de férias: " + (error?.message ?? "erro desconhecido")); return; }
    setFerias(prev => [...prev, data as FuncionarioFerias]);
    abrirConcessaoFerias(data as FuncionarioFerias, venda);
  };

  async function processarFolha() {
    if (!fazendaId) return;
    setProcessando(true);
    try {
      const { gerados } = await processarFolhaMensal(fazendaId, mesProcessar);
      alert(`${gerados} lançamento(s) gerado(s) em Contas a Pagar para ${mesProcessar}.`);
    } catch (e: unknown) {
      alert("Erro: " + (e instanceof Error ? e.message : String(e)));
    } finally { setProcessando(false); }
  }

  // ─────────────── GRUPOS ───────────────
  const abrirModalGrupo = (g?: GrupoUsuario) => {
    setEditGrupo(g ?? null);
    const perms: Record<string, string> = {};
    MODULOS.forEach(m => perms[m] = g?.permissoes?.[m] ?? "leitura");
    setFGrupo({ nome: g?.nome ?? "", descricao: g?.descricao ?? "", permissoes: perms });
    setModalGrupo(true);
  };
  const salvarGrupo = async () => salvar(async () => {
    if (!fGrupo.nome.trim()) { setErroModal("Preencha: Nome"); return; }
    setErroModal("");
    if (editGrupo) { await atualizarGrupo(editGrupo.id, fGrupo); setGrupos(p => p.map(x => x.id === editGrupo.id ? { ...x, ...fGrupo } : x)); }
    else { const n = await criarGrupo(fGrupo); setGrupos(p => [...p, n]); }
    setModalGrupo(false);
  });

  // ─────────────── USUÁRIOS ───────────────
  const abrirModalUser = (u?: Usuario) => {
    setEditUser(u ?? null);
    setFUser(u
      ? { nome: u.nome, email: u.email, grupo_id: u.grupo_id ?? "", whatsapp: u.whatsapp ?? "", tipo_acesso: u.role === "campo" ? "campo" : "completo", senha_campo: "" }
      : { nome: "", email: "", grupo_id: "", whatsapp: "", tipo_acesso: "completo", senha_campo: "" }
    );
    setModalUser(true);
  };
  const salvarUser = async () => salvar(async () => {
    const erros: string[] = [];
    if (!fUser.nome.trim()) erros.push("Nome");
    if (!fUser.email.trim()) erros.push("Email");
    if (!editUser && fUser.tipo_acesso === "campo" && !fUser.senha_campo.trim()) erros.push("Senha de Campo");
    if (erros.length) { setErroModal(`Preencha: ${erros.join(", ")}`); return; }
    setErroModal("");
    const fazId = fazIdEff;
    if (!fazId) throw new Error("Selecione uma fazenda antes de cadastrar usuários.");
    const whatsapp = fUser.whatsapp.trim() || undefined;

    if (!editUser && fUser.tipo_acesso === "campo") {
      // Usuário de campo: cria Auth + perfis via API route
      if (!fUser.senha_campo.trim()) throw new Error("Informe uma senha provisória para o usuário de campo.");
      const fazInfo = fazendas.find(f => f.id === fazId);
      const res = await fetch("/api/admin/criar-usuario", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fazenda_id: fazId,
          conta_id: contaId,
          user_nome: fUser.nome.trim(),
          user_email: fUser.email.trim(),
          user_senha: fUser.senha_campo.trim(),
          grupo_id: fUser.grupo_id || null,
          whatsapp: whatsapp ?? null,
          fazenda_nome: fazInfo?.nome,
          hub_acesso: "campo",
          enviar_email: true,
        }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error ?? "Erro ao criar usuário de campo");
      // Recarregar lista e exibir credenciais
      const lista = await import("../../lib/db").then(m => m.listarUsuarios(fazendaIds.length > 0 ? fazendaIds : [fazId]));
      setUsuarios(lista);
      setModalUser(false);
      setCampoResult({ nome: fUser.nome.trim(), email: fUser.email.trim(), senha: fUser.senha_campo.trim() });
      return;
    }

    const payload = { fazenda_id: fazId, nome: fUser.nome.trim(), email: fUser.email.trim(), grupo_id: fUser.grupo_id || undefined, whatsapp, ativo: true };
    if (editUser) {
      await atualizarUsuario(editUser.id, payload);
      // Sincroniza role no perfis quando tipo_acesso foi alterado na edição.
      // Se auth_user_id não está na tabela usuarios, busca pelo email via API.
      let authUserId = editUser.auth_user_id;
      if (!authUserId) {
        const res = await fetch("/api/admin/buscar-auth-user", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: editUser.email }),
        });
        const json = await res.json();
        if (json.auth_user_id) {
          authUserId = json.auth_user_id;
          // Persiste para consultas futuras
          await atualizarUsuario(editUser.id, { auth_user_id: authUserId });
        }
      }
      if (authUserId) {
        const novoRole = fUser.tipo_acesso === "campo" ? "campo" : "client";
        const roleAtual = editUser.role ?? "client";
        if (novoRole !== roleAtual) {
          await fetch("/api/admin/atualizar-role-usuario", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ auth_user_id: authUserId, role: novoRole }),
          });
        }
      }
      setUsuarios(p => p.map(x => x.id === editUser.id ? { ...x, ...payload, role: fUser.tipo_acesso === "campo" ? "campo" : "client" } : x));
    } else {
      const n = await criarUsuario(payload);
      setUsuarios(p => [...p, n]);
    }
    setModalUser(false);
  });

  // ══════ RENDER ══════
  if (podeAba === false && modulosAba) return <SemPermissao modulos={modulosAba} />;
  return (
    <div data-arato-page="true" style={{ display: "flex", flexDirection: "column", minHeight: "100vh", background: "var(--bg-page)", fontFamily: "system-ui, sans-serif", fontSize: 13 }}>
      <TopNav />
      <main style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>

        <OperationalHeading as="header" data-arato-page-heading="true" style={{ background: "var(--bg-card)", borderBottom: "0.5px solid var(--border-table)", padding: "10px 22px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16 }}>
          <div>
            <h1 data-arato-h1="true" style={{ margin: 0, fontSize: 17, color: "var(--text-1)", fontWeight: 600 }}>
              {TAB_GROUPS.flatMap(g => g.tabs).find(t => t.key === aba)?.label ?? "Cadastros"}
            </h1>
          </div>
        </OperationalHeading>

        <div style={{ padding: "20px 22px", flex: 1, overflowY: "auto" }}>
          {erro && <div style={{ background: "#FCEBEB", borderRadius: 8, padding: "10px 14px", marginBottom: 14, fontSize: 12, color: "#791F1F" }}>⚠ {erro}</div>}

          {/* ══ PRODUTORES ══ */}
          {aba === "produtores" && (
            <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
              <div style={{ padding: "14px 18px", borderBottom: "0.5px solid var(--border-row)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 14 }}>Produtores <span style={{ fontSize: 11, color: "#444", fontWeight: 400 }}>({produtores.length})</span></div>
                <OperationalButton data-arato-button="primary" style={btnV} onClick={() => abrirModalProd()}>+ Novo Produtor</OperationalButton>
              </div>
              <OperationalGrid data-native-cadastro-grid="true" data-op-title="Produtores" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                <TH cols={["Nome", "Tipo", "CPF / CNPJ", "Município / Estado", "Contato", ""]} />
                <tbody>
                  {produtores.length === 0 && <tr><td colSpan={6} style={{ padding: 32, textAlign: "center", color: "#444" }}>Nenhum produtor cadastrado</td></tr>}
                  {produtores.map((p, i) => (
                    <tr key={p.id} style={{ borderBottom: i < produtores.length - 1 ? "0.5px solid var(--border-row)" : "none" }}>
                      <td style={{ padding: "10px 14px", color: "var(--text-1)", fontWeight: 600 }}>{p.nome}</td>
                      <td style={{ padding: "10px 14px", textAlign: "center" }}>{badge(p.tipo.toUpperCase(), p.tipo === "pj" ? "#E6F1FB" : "#FBF0D8", p.tipo === "pj" ? "#0C447C" : "#7A5A12")}</td>
                      <td style={{ padding: "10px 14px", textAlign: "center", color: "var(--text-1)" }}>{p.cpf_cnpj || "—"}</td>
                      <td style={{ padding: "10px 14px", textAlign: "center", color: "var(--text-1)" }}>{p.municipio ? `${p.municipio} · ${p.estado}` : "—"}</td>
                      <td style={{ padding: "10px 14px", textAlign: "center", color: "var(--text-1)" }}>{p.email || p.telefone || "—"}</td>
                      <td style={{ padding: "10px 14px", textAlign: "right" }}><NativeRowActions>
                        <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                          <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => abrirModalProd(p)}>Editar</OperationalButton>
                          <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="danger" style={btnX} onClick={() => { if (confirm("Excluir produtor?")) excluirProdutor(p.id).then(() => setProdutores(x => x.filter(r => r.id !== p.id))); }}>✕</OperationalButton>
                        </div>
                      </NativeRowActions></td>
                    </tr>
                  ))}
                </tbody>
              </OperationalGrid>
            </div>
          )}

          {/* ══ EMPRESAS ══ */}
          {aba === "empresas" && (
            <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
              <div style={{ padding: "14px 18px", borderBottom: "0.5px solid var(--border-row)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 14 }}>Empresas <span style={{ fontSize: 11, color: "#444", fontWeight: 400 }}>({empresas.length})</span></div>
                <OperationalButton data-arato-button="primary" style={btnV} onClick={() => abrirModalEmp()}>+ Nova Empresa</OperationalButton>
              </div>
              <OperationalGrid data-native-cadastro-grid="true" data-op-title="Empresas" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                <TH cols={["Empresa / Razão Social", "Tipo", "CNPJ / CPF", "IE", "Regime", "Produtor vinculado", ""]} />
                <tbody>
                  {empresas.length === 0 && (
                    <tr><td colSpan={7} style={{ padding: 32, textAlign: "center", color: "#444" }}>Nenhuma empresa cadastrada</td></tr>
                  )}
                  {empresas.map((e, i) => (
                    <tr key={e.id} style={{ borderBottom: i < empresas.length - 1 ? "0.5px solid var(--border-row)" : "none" }}>
                      <td style={{ padding: "10px 14px" }}>
                        <div style={{ fontWeight: 600, color: "var(--text-1)" }}>{e.razao_social || e.nome}</div>
                        {e.razao_social && e.nome !== e.razao_social && <div style={{ fontSize: 11, color: "var(--text-3)" }}>{e.nome}</div>}
                      </td>
                      <td style={{ padding: "10px 14px", textAlign: "center" }}>
                        <div style={{ display: "flex", gap: 4, flexWrap: "wrap", justifyContent: "center" }}>
                          {badge(e.tipo.toUpperCase(), e.tipo === "pj" ? "#E6F1FB" : "#FBF0D8", e.tipo === "pj" ? "#0C447C" : "#7A5A12")}
                          {(e.finalidades ?? []).map(f => {
                            const FIN_COLOR: Record<string, [string, string]> = { produtor: ["#F0FDF4","#166534"], holding: ["#F5F3FF","#6D28D9"], parceira: ["#FEF3C7","#92400E"], transportadora: ["#FFF7ED","#9A3412"] };
                            const [bg,cl] = FIN_COLOR[f] ?? ["#F4F6FA","#555"];
                            const FIN_LABEL: Record<string,string> = { produtor:"Produtor", holding:"Holding", parceira:"Parceira", transportadora:"Transp." };
                            return badge(FIN_LABEL[f] ?? f, bg, cl);
                          })}
                        </div>
                      </td>
                      <td style={{ padding: "10px 14px", textAlign: "center", fontFamily: "monospace", fontSize: 12 }}>{e.cpf_cnpj || "—"}</td>
                      <td style={{ padding: "10px 14px", textAlign: "center", fontFamily: "monospace", fontSize: 12 }}>{e.inscricao_est || "—"}</td>
                      <td style={{ padding: "10px 14px", textAlign: "center", fontSize: 11, color: "var(--text-2)" }}>{e.regime_tributario || "—"}</td>
                      <td style={{ padding: "10px 14px", textAlign: "center", fontSize: 12 }}>{produtores.find(p => p.id === e.produtor_id)?.nome || "—"}</td>
                      <td style={{ padding: "10px 14px", textAlign: "right" }}><NativeRowActions>
                        <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                          <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => abrirModalEmp(e)}>Editar</OperationalButton>
                          <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="danger" style={btnX} onClick={() => { if (confirm("Excluir empresa?")) excluirEmpresa(e.id).then(() => setEmpresas(x => x.filter(r => r.id !== e.id))); }}>✕</OperationalButton>
                        </div>
                      </NativeRowActions></td>
                    </tr>
                  ))}
                </tbody>
              </OperationalGrid>
            </div>
          )}

          {/* ══ FAZENDAS ══ */}
          {aba === "fazendas" && (
            <div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginBottom: 12 }}>
                <OperationalButton data-arato-button="secondary" style={{ padding: "7px 14px", background: "white", border: "0.5px solid #111111", borderRadius: 8, color: "#111111", fontSize: 13, fontWeight: 600, cursor: "pointer" }} onClick={() => router.push("/configuracoes/importacao?aba=fazendas_imp")}>⬆ Importar em lote</OperationalButton>
                <OperationalButton data-arato-button="primary" style={btnV} onClick={() => abrirModalFaz()}>+ Nova Fazenda</OperationalButton>
              </div>
              {fazendas.length === 0 && <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, padding: 32, textAlign: "center", color: "#444" }}>Nenhuma fazenda cadastrada</div>}
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {fazendas.map(f => {
                  const exp  = expandFaz.has(f.id);
                  const tals = talhoes[f.id] ?? [];
                  const mats = matriculas[f.id] ?? [];
                  return (
                    <div key={f.id} style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                      {/* Cabeçalho da fazenda */}
                      <div style={{ padding: "13px 16px", display: "flex", alignItems: "center", gap: 12 }}>
                        <div style={{ width: 38, height: 38, background: "#E8E8E8", borderRadius: 9, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 17, flexShrink: 0 }}>⬡</div>
                        <div style={{ flex: 1, minWidth: 0, cursor: "pointer" }} onClick={() => toggleFaz(f.id)} role="button">
                          <div style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 14 }}>{f.nome}</div>
                          <div style={{ fontSize: 11, color: "var(--text-2)" }}>{f.municipio} · {f.estado} · {(f.area_total_ha ?? 0).toLocaleString("pt-BR")} ha
                            {f.arrendada && f.arrendamento_area_ha ? ` · ${f.arrendamento_area_ha.toLocaleString("pt-BR")} ha arrendados` : ""}
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 6, flexShrink: 0, alignItems: "center" }}>
                          {f.arrendada && (() => {
                            if (!f.arrendamento_vencimento) return badge("Arrendada", "#FBF3E0", "#7A5A12");
                            const dias = Math.ceil((new Date(f.arrendamento_vencimento).getTime() - Date.now()) / 86400000);
                            if (dias < 0)   return badge("Arrendamento vencido", "#FCEBEB", "#791F1F");
                            if (dias <= 60) return badge(`Arrendamento vence em ${dias}d`, "#FCEBEB", "#791F1F");
                            if (dias <= 180) return badge(`Arrendamento vence em ${dias}d`, "#FBF3E0", "#7A5A12");
                            return badge("Arrendada", "#FBF3E0", "#7A5A12");
                          })()}
                          {(f.car  || docsFaz[f.id]?.car.length)  ? badge("CAR")  : null}
                          {(f.itr  || docsFaz[f.id]?.itr.length)  ? badge("ITR")  : null}
                          {(f.nirf || docsFaz[f.id]?.nirf.length) ? badge("NIRF") : null}
                          {docsFaz[f.id]?.ccir.length ? badge("CCIR") : null}
                          <OperationalButton data-arato-button="secondary" style={{ ...btnE, fontSize: 12, border: "0.5px solid #111111", color: "#0D0D0D", background: "#E8E8E8" }} onClick={() => { if (!exp) toggleFaz(f.id); abrirModalTalhao(f.id); }}>+ Talhão</OperationalButton>
                          <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => abrirModalFaz(f)}>Editar</OperationalButton>
                          <OperationalButton data-arato-button="danger" style={btnX} onClick={() => { if (confirm(`Excluir "${f.nome}" e todos os seus talhões?`)) excluirFazenda(f.id).then(() => setFazendas(p => p.filter(x => x.id !== f.id))).catch(e => alert(e.message)); }}>✕</OperationalButton>
                          <OperationalButton data-arato-button="toggle" onClick={() => toggleFaz(f.id)} style={{ padding: "5px 12px", border: "0.5px solid var(--border-table)", borderRadius: 8, background: exp ? "var(--bg-page)" : "var(--bg-card)", cursor: "pointer", fontSize: 12, color: "#444", display: "flex", alignItems: "center", gap: 5 }}>
                            {exp ? "▲ Recolher" : "▼ Talhões / Matrículas"}
                          </OperationalButton>
                        </div>
                      </div>

                      {exp && (
                        <div style={{ borderTop: "0.5px solid var(--border-row)" }}>
                          {/* Dados fiscais */}
                          <div style={{ padding: "8px 16px", background: "var(--bg-page)", display: "flex", flexWrap: "wrap", gap: "6px 24px", fontSize: 11, color: "#666", borderBottom: "0.5px solid var(--border-row)" }}>
                            {(() => {
                              const d = docsFaz[f.id];
                              // Primeiro documento da aba; "+N" quando há mais de um. Sem nada nas abas, vale o campo antigo da fazenda.
                              const resumo = (lista: string[] | undefined, antigo: string | null | undefined) =>
                                lista?.length ? lista[0] + (lista.length > 1 ? ` (+${lista.length - 1})` : "") : antigo ?? null;
                              const car = resumo(d?.car, f.car);
                              return [["CNPJ", f.cnpj],["CAR", car && car.length > 24 ? car.substring(0,24)+"…" : car],["ITR", resumo(d?.itr, f.itr)],["NIRF", resumo(d?.nirf, f.nirf)],["CCIR", resumo(d?.ccir, null)]] as [string, string | null | undefined][];
                            })().map(([k,v]) => (
                              <span key={k}>{k}: <strong style={{ color: "var(--text-1)" }}>{v || "—"}</strong></span>
                            ))}
                          </div>

                          {/* Arrendamento */}
                          {f.arrendada && (
                            <div style={{ padding: "8px 16px", background: "#FBF3E0", display: "flex", flexWrap: "wrap", gap: "6px 24px", fontSize: 11, color: "#7A5A12", borderBottom: "0.5px solid #C9921B30" }}>
                              <span style={{ fontWeight: 600 }}>◈ Área Arrendada</span>
                              {f.arrendamento_proprietario && <span>Proprietário: <strong>{f.arrendamento_proprietario}</strong></span>}
                              {f.arrendamento_area_ha && <span>Área: <strong>{f.arrendamento_area_ha.toLocaleString("pt-BR")} ha</strong></span>}
                              {f.arrendamento_valor_sc_ha && <span>Valor: <strong>{f.arrendamento_valor_sc_ha} sc/ha/ano</strong></span>}
                              {f.arrendamento_valor_brl_ha && <span>Valor: <strong>R$ {f.arrendamento_valor_brl_ha.toLocaleString("pt-BR")}/ano</strong></span>}
                              {f.arrendamento_inicio && <span>Início: <strong>{f.arrendamento_inicio}</strong></span>}
                              {f.arrendamento_vencimento && <span>Vencimento: <strong>{f.arrendamento_vencimento}</strong></span>}
                              {f.arrendamento_renovacao_auto && <span style={{ background: "#E8E8E8", color: "#0D0D0D", padding: "1px 7px", borderRadius: 6, fontWeight: 600 }}>Renovação automática</span>}
                            </div>
                          )}

                          {/* Matrículas */}
                          <div style={{ padding: "10px 16px", borderBottom: "0.5px solid var(--border-row)" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-2)" }}>Matrículas de Imóvel ({mats.length})</div>
                              <OperationalButton data-arato-button="secondary" style={{ ...btnE, fontSize: 12, border: "0.5px solid #C9921B", color: "#C9921B", background: "#FBF0D8" }} onClick={() => abrirModalMatricula(f.id)}>+ Nova Matrícula</OperationalButton>
                            </div>
                            {mats.length === 0 ? <div style={{ fontSize: 12, color: "#444", padding: "6px 0" }}>Nenhuma matrícula vinculada</div> : (
                              <OperationalGrid data-native-cadastro-grid="true" data-op-title="Matrículas de Imóvel" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                                <TH cols={["Nº Matrícula", "Cartório", "Área (ha)", "Produtor", "Garantia", ""]} />
                                <tbody>
                                  {mats.map((m, mi) => {
                                    const prod = produtores.find(p => p.id === m.produtor_id);
                                    return (
                                      <tr key={m.id} style={{ borderBottom: mi < mats.length - 1 ? "0.5px solid var(--border-row)" : "none" }}>
                                        <td style={{ padding: "8px 14px", color: "var(--text-1)", fontWeight: 600 }}>{m.numero}</td>
                                        <td style={{ padding: "8px 14px", color: "var(--text-1)" }}>{m.cartorio || "—"}</td>
                                        <td style={{ padding: "8px 14px", textAlign: "center" }}>{m.area_ha?.toLocaleString("pt-BR") ?? "—"}</td>
                                        <td style={{ padding: "8px 14px", color: "var(--text-1)" }}>{prod?.nome ?? "—"}</td>
                                        <td style={{ padding: "8px 14px", textAlign: "center" }}>
                                          {m.em_garantia ? badge("⚠ Em garantia", "#FCEBEB", "#791F1F") : badge("Livre", "#E8E8E8", "#0D0D0D")}
                                          {m.em_garantia && m.garantia_banco && <div style={{ fontSize: 10, color: "#444", marginTop: 2 }}>{m.garantia_banco}</div>}
                                        </td>
                                        <td style={{ padding: "8px 14px", textAlign: "right" }}><NativeRowActions>
                                          <div style={{ display: "flex", gap: 5, justifyContent: "flex-end" }}>
                                            <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => abrirModalMatricula(f.id, m)}>Editar</OperationalButton>
                                            <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="danger" style={btnX} onClick={() => { if (confirm("Excluir matrícula?")) excluirMatricula(m.id).then(() => setMatriculas(prev => ({ ...prev, [f.id]: (prev[f.id] ?? []).filter(x => x.id !== m.id) }))); }}>✕</OperationalButton>
                                          </div>
                                        </NativeRowActions></td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </OperationalGrid>
                            )}
                          </div>

                          {/* Talhões */}
                          <div style={{ padding: "10px 16px" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-2)" }}>Talhões ({tals.length})</div>
                              <OperationalButton data-arato-button="secondary" style={{ ...btnE, fontSize: 12, border: "0.5px solid #111111", color: "#0D0D0D", background: "#E8E8E8" }} onClick={() => abrirModalTalhao(f.id)}>+ Novo Talhão</OperationalButton>
                            </div>
                            {(() => {
                              const totalTal = tals.reduce((s, t) => s + (t.area_ha ?? 0), 0);
                              const totalFaz = f.area_total_ha ?? 0;
                              const diff = totalTal - totalFaz;
                              const pct = totalFaz > 0 ? Math.min(100, (totalTal / totalFaz) * 100) : 0;
                              const cor = Math.abs(diff) < 0.01 ? "#16A34A" : diff > 0 ? "#E24B4A" : "#C9921B";
                              const bgCor = Math.abs(diff) < 0.01 ? "#DCF5E8" : diff > 0 ? "#FCEBEB" : "#FEF3CD";
                              if (tals.length === 0) return null;
                              return (
                                <div style={{ padding: "8px 12px", borderRadius: 8, background: bgCor, border: `0.5px solid ${cor}40`, marginBottom: 10, display: "flex", alignItems: "center", gap: 16, fontSize: 12 }}>
                                  <div style={{ flex: 1 }}>
                                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                                      <span style={{ color: "var(--text-2)" }}>Área cadastrada em talhões</span>
                                      <span style={{ fontWeight: 600, color: cor }}>{totalTal.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} / {totalFaz.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} ha</span>
                                    </div>
                                    <div style={{ height: 6, background: "#E0E0E0", borderRadius: 3, overflow: "hidden" }}>
                                      <div style={{ height: "100%", width: `${pct}%`, background: cor, borderRadius: 3, transition: "width 0.3s" }} />
                                    </div>
                                  </div>
                                  <div style={{ whiteSpace: "nowrap", fontWeight: 600, color: cor }}>
                                    {Math.abs(diff) < 0.01 ? "✓ Completo" : diff < 0 ? `${Math.abs(diff).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} ha disponível` : `⚠ ${diff.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} ha excedido`}
                                  </div>
                                </div>
                              );
                            })()}
                            {tals.length === 0 ? <div style={{ fontSize: 12, color: "#444", padding: "6px 0" }}>Nenhum talhão cadastrado</div> : (
                              <OperationalGrid data-native-cadastro-grid="true" data-op-title="Talhões" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                                <TH cols={["Talhão", "Área Total (ha)", "Área Plantada (ha)", "Posse", "Solo", "Latitude", "Longitude", ""]} />
                                <tbody>
                                  {tals.map((t, ti) => (
                                    <tr key={t.id} style={{ borderBottom: ti < tals.length - 1 ? "0.5px solid var(--border-row)" : "none" }}>
                                      <td style={{ padding: "8px 14px", color: "var(--text-1)", fontWeight: 600 }}>{t.nome}</td>
                                      <td style={{ padding: "8px 14px", textAlign: "center" }}>{(t.area_ha ?? 0).toLocaleString("pt-BR")}</td>
                                      <td style={{ padding: "8px 14px", textAlign: "center" }}>
                                        {t.area_plantada_ha != null
                                          ? <span style={{ fontWeight: 600, color: "#16A34A" }}>{t.area_plantada_ha.toLocaleString("pt-BR")}</span>
                                          : <span style={{ color: "var(--text-muted)" }}>—</span>}
                                      </td>
                                      <td style={{ padding: "8px 14px", textAlign: "center" }}>
                                        {t.tipo_posse === "arrendado"
                                          ? <span style={{ fontSize: 11, background: "#FBF3E0", color: "#7A4300", padding: "2px 7px", borderRadius: 5, fontWeight: 600 }}>🤝 Arrendado</span>
                                          : <span style={{ fontSize: 11, background: "#DCF5E8", color: "#14532D", padding: "2px 7px", borderRadius: 5, fontWeight: 600 }}>🏡 Próprio</span>
                                        }
                                      </td>
                                      <td style={{ padding: "8px 14px", textAlign: "center" }}><span style={{ fontSize: 11, background: "#F1EFE8", color: "var(--text-2)", padding: "2px 7px", borderRadius: 5 }}>{t.tipo_solo || "—"}</span></td>
                                      <td style={{ padding: "8px 14px", textAlign: "center", color: "var(--text-1)", fontSize: 12 }}>{t.lat ?? "—"}</td>
                                      <td style={{ padding: "8px 14px", textAlign: "center", color: "var(--text-1)", fontSize: 12 }}>{t.lng ?? "—"}</td>
                                      <td style={{ padding: "8px 14px", textAlign: "right" }}><NativeRowActions>
                                        <div style={{ display: "flex", gap: 5, justifyContent: "flex-end" }}>
                                          <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => abrirModalTalhao(f.id, t)}>Editar</OperationalButton>
                                          <OperationalButton data-arato-button="secondary"
                                            style={{ ...btnE, color: "#E24B4A", border: "0.5px solid #E24B4A" }}
                                            onClick={async () => {
                                              if (!confirm(`Excluir talhão "${t.nome}"? Esta ação não pode ser desfeita.`)) return;
                                              await excluirTalhao(t.id);
                                              setTalhoes(prev => ({ ...prev, [f.id]: (prev[f.id] ?? []).filter(x => x.id !== t.id) }));
                                            }}
                                          >Excluir</OperationalButton>
                                        </div>
                                      </NativeRowActions></td>
                                    </tr>
                                  ))}
                                </tbody>
                              </OperationalGrid>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ══ PESSOAS ══ */}
          {aba === "pessoas" && (() => {
            const SUBCATS_PADRAO = [
              "Prestador de Serviço",
              "Loja de Peças, Acessórios e Ferramentas",
              "Instituição Financeira",
              "Arrendante",
              "Loja de Máquinas e Implementos",
              "Mercado / Supermercado",
              "Fornecedor de Insumos",
              "Fornecedor de Combustíveis",
              "Adm Consórcios",
            ];
            // Coletar todas as subcategorias existentes (padrão + custom) para o filtro
            const todasSubcats = Array.from(new Set([
              ...SUBCATS_PADRAO,
              ...pessoas.flatMap(p => p.subcategorias ?? []),
            ]));
            const pessoasFilt = pessoas.filter(p => {
              if (filtroPes.busca && !p.nome.toLowerCase().includes(filtroPes.busca.toLowerCase())) return false;
              if (filtroPes.subcat && !(p.subcategorias ?? []).includes(filtroPes.subcat)) return false;
              if (filtroPes.cpf) {
                const q = filtroPes.cpf.replace(/\D/g, "");
                const docDigits = (p.cpf_cnpj ?? "").replace(/\D/g, "");
                if (q && !docDigits.includes(q)) return false;
                if (!q && !(p.cpf_cnpj ?? "").toLowerCase().includes(filtroPes.cpf.toLowerCase())) return false;
              }
              if (filtroPes.municipio && !(p.municipio ?? "").toLowerCase().includes(filtroPes.municipio.toLowerCase())) return false;
              if (filtroPes.tipo && p.tipo !== filtroPes.tipo) return false;
              if (filtroPes.papel === "cliente" && !p.cliente) return false;
              if (filtroPes.papel === "fornecedor" && !p.fornecedor) return false;
              return true;
            });
            const temFiltro = !!(filtroPes.busca || filtroPes.subcat || filtroPes.cpf || filtroPes.municipio || filtroPes.tipo || filtroPes.papel);
            const thFilt: React.CSSProperties = { padding: "4px 8px", borderBottom: "0.5px solid var(--border-row)", background: "#F8F9FC" };
            const inpFilt: React.CSSProperties = { width: "100%", padding: "4px 7px", border: "0.5px solid var(--border-table)", borderRadius: 5, fontSize: 11, background: "var(--bg-card)", color: "var(--text-1)", boxSizing: "border-box" as const };
            return (
              <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                <div style={{ padding: "14px 18px", borderBottom: "0.5px solid var(--border-row)", display: "flex", gap: 12, alignItems: "center" }}>
                  <div style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 14, flexShrink: 0 }}>
                    Pessoas <span style={{ fontSize: 11, color: "#444", fontWeight: 400 }}>({pessoasFilt.length}{temFiltro ? `/${pessoas.length}` : ""})</span>
                  </div>
                  <SelectField style={{ ...inp, width: 220, padding: "6px 10px", fontSize: 12 }} value={filtroPes.subcat} onChange={e => setFiltroPes(f => ({ ...f, subcat: e.target.value }))}>
                    <option value="">Todas as subcategorias</option>
                    {todasSubcats.map(s => <option key={s} value={s}>{s}</option>)}
                  </SelectField>
                  {temFiltro && (
                    <OperationalButton data-arato-button="secondary" style={{ ...btnE, fontSize: 11, whiteSpace: "nowrap" }} onClick={() => setFiltroPes({ busca: "", subcat: "", cpf: "", municipio: "", tipo: "", papel: "" })}>✕ Limpar filtros</OperationalButton>
                  )}
                  <OperationalButton data-arato-button="primary" style={{ ...btnV, marginLeft: "auto" }} onClick={() => abrirModalPes()}>+ Nova Pessoa</OperationalButton>
                </div>
                <div data-arato-grid-container="true" style={{ overflowX: "auto" }}>
                <OperationalGrid data-native-cadastro-grid="true" data-op-title="Pessoas" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", minWidth: 900 }}>
                  <thead>
                    <tr style={{ background: "var(--bg-page)" }}>
                      {["Nome", "Subcategorias", "Tipo", "CPF / CNPJ", "Papel", "Município", "Contato", ""].map((h, i) => (
                        <th key={i} style={{ padding: "8px 14px", textAlign: i === 0 ? "left" : "center", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)", whiteSpace: "nowrap" }}>{h}</th>
                      ))}
                    </tr>
                    {/* Linha de filtros por coluna */}
                    <tr>
                      <th style={thFilt}>
                        <input style={inpFilt} placeholder="Filtrar nome…" value={filtroPes.busca} onChange={e => setFiltroPes(f => ({ ...f, busca: e.target.value }))} />
                      </th>
                      <th style={thFilt} />
                      <th style={thFilt}>
                        <SelectField style={inpFilt} value={filtroPes.tipo} onChange={e => setFiltroPes(f => ({ ...f, tipo: e.target.value }))}>
                          <option value="">Todos</option>
                          <option value="pf">PF</option>
                          <option value="pj">PJ</option>
                        </SelectField>
                      </th>
                      <th style={thFilt}>
                        <input style={inpFilt} placeholder="Filtrar CPF/CNPJ…" value={filtroPes.cpf} onChange={e => setFiltroPes(f => ({ ...f, cpf: e.target.value }))} />
                      </th>
                      <th style={thFilt}>
                        <SelectField style={inpFilt} value={filtroPes.papel} onChange={e => setFiltroPes(f => ({ ...f, papel: e.target.value }))}>
                          <option value="">Todos</option>
                          <option value="cliente">Cliente</option>
                          <option value="fornecedor">Fornecedor</option>
                        </SelectField>
                      </th>
                      <th style={thFilt}>
                        <input style={inpFilt} placeholder="Filtrar município…" value={filtroPes.municipio} onChange={e => setFiltroPes(f => ({ ...f, municipio: e.target.value }))} />
                      </th>
                      <th style={thFilt} />
                      <th style={thFilt} />
                    </tr>
                  </thead>
                  <tbody>
                    {pessoasFilt.length === 0 && <tr><td colSpan={8} style={{ padding: 32, textAlign: "center", color: "#444" }}>Nenhuma pessoa encontrada</td></tr>}
                    {pessoasFilt.map((p, i) => (
                      <tr key={p.id} style={{ borderBottom: i < pessoasFilt.length - 1 ? "0.5px solid var(--border-row)" : "none" }}>
                        <td style={{ padding: "10px 14px", color: "var(--text-1)", fontWeight: 600 }}>{p.nome}</td>
                        <td style={{ padding: "10px 14px", maxWidth: 260 }}>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                            {(p.subcategorias ?? []).length === 0
                              ? <span style={{ fontSize: 11, color: "var(--text-muted)" }}>—</span>
                              : (p.subcategorias ?? []).map(s => (
                                <span key={s} style={{
                                  fontSize: 10, padding: "2px 7px", borderRadius: 10,
                                  background: SUBCATS_PADRAO.includes(s) ? "#EBF3FC" : "#FBF3E0",
                                  color: SUBCATS_PADRAO.includes(s) ? "#0C447C" : "#7A5A12",
                                  fontWeight: 600, whiteSpace: "nowrap",
                                }}>{s}</span>
                              ))
                            }
                          </div>
                        </td>
                        <td style={{ padding: "10px 14px", textAlign: "center" }}>{badge(p.tipo.toUpperCase(), p.tipo === "pj" ? "#E6F1FB" : "#FBF0D8", p.tipo === "pj" ? "#0C447C" : "#7A5A12")}</td>
                        <td style={{ padding: "10px 14px", textAlign: "center", color: "var(--text-1)", fontFamily: "monospace", fontSize: 12 }}>{p.cpf_cnpj || "—"}</td>
                        <td style={{ padding: "10px 14px", textAlign: "center" }}>
                          <div style={{ display: "flex", gap: 4, justifyContent: "center" }}>
                            {p.cliente    && badge("Cliente", "#E8E8E8", "#0D0D0D")}
                            {p.fornecedor && badge("Fornecedor", "#E6F1FB", "#0C447C")}
                          </div>
                        </td>
                        <td style={{ padding: "10px 14px", textAlign: "center", color: "var(--text-1)" }}>{p.municipio ? `${p.municipio} · ${p.estado}` : "—"}</td>
                        <td style={{ padding: "10px 14px", textAlign: "center", color: "var(--text-1)" }}>{p.email || p.telefone || "—"}</td>
                        <td style={{ padding: "10px 14px", textAlign: "right" }}><NativeRowActions>
                          <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                            <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => abrirModalPes(p)}>Editar</OperationalButton>
                            <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="danger" style={btnX} onClick={() => { if (confirm("Excluir pessoa?")) excluirPessoa(p.id).then(() => setPessoas(x => x.filter(r => r.id !== p.id))).catch(e => alert("Não foi possível excluir: " + (e?.message ?? e))); }}>✕</OperationalButton>
                          </div>
                        </NativeRowActions></td>
                      </tr>
                    ))}
                  </tbody>
                </OperationalGrid>
                </div>
              </div>
            );
          })()}

          {/* ══ SAFRAS & CICLOS ══ */}
          {aba === "safras" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1.5fr", gap: 16, alignItems: "start" }}>
              {/* Anos Safra */}
              <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                <div style={{ padding: "13px 16px", borderBottom: "0.5px solid var(--border-row)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 13 }}>Anos Safra</div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <OperationalButton data-arato-button="secondary" style={{ ...btnE, padding: "6px 12px", fontSize: 12, opacity: seedingSafras ? 0.6 : 1 }} disabled={seedingSafras} onClick={seederSafras}>
                      {seedingSafras ? "Carregando…" : "↺ Pré-carregar safras"}
                    </OperationalButton>
                    <OperationalButton data-arato-button="primary" style={{ ...btnV, padding: "6px 12px", fontSize: 12 }} onClick={() => abrirModalAno()}>+ Novo</OperationalButton>
                  </div>
                </div>
                {anosSafra.length === 0 && <div style={{ padding: 24, textAlign: "center", color: "#444", fontSize: 12 }}>Nenhum ano safra cadastrado</div>}
                {anosSafra.map(a => {
                  const encerrada = a.status === "encerrada";
                  return (
                    <div key={a.id} onClick={() => selecionarAno(a.id)}
                      style={{ padding: "11px 16px", borderBottom: "0.5px solid var(--border-row)", cursor: "pointer", background: anoSel === a.id ? "#E8E8E8" : "transparent", borderLeft: anoSel === a.id ? "3px solid #111111" : encerrada ? "3px solid #ccc" : "3px solid transparent", opacity: encerrada ? 0.75 : 1 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                        <span style={{ fontWeight: 600, fontSize: 13, color: anoSel === a.id ? "#0D0D0D" : "var(--text-1)" }}>{a.descricao}</span>
                        {encerrada
                          ? <span style={{ fontSize: 10, background: "#EEE", color: "var(--text-2)", borderRadius: 5, padding: "2px 7px", fontWeight: 700 }}>ENCERRADA</span>
                          : <span style={{ fontSize: 10, background: "#D5F5E3", color: "#14532D", borderRadius: 5, padding: "2px 7px", fontWeight: 700 }}>ATIVA</span>
                        }
                      </div>
                      <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>{a.data_inicio} → {a.data_fim}</div>
                      <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                        <OperationalButton data-arato-button="secondary" style={btnE} onClick={e => { e.stopPropagation(); abrirModalAno(a); }}>Editar</OperationalButton>
                        {encerrada ? (
                          <OperationalButton data-arato-button="secondary" style={{ ...btnE, background: "var(--bg-card)", color: "#111111", borderColor: "#111111" }} onClick={e => {
                            e.stopPropagation();
                            if (!confirm(`Reabrir a safra "${a.descricao}"?\n\nA safra voltará a aceitar novos lançamentos.`)) return;
                            reabrirAnoSafra(a.id).then(() => setAnosSafra(p => p.map(x => x.id === a.id ? { ...x, status: "ativa" as const } : x)));
                          }}>↩ Reabrir</OperationalButton>
                        ) : (
                          <OperationalButton data-arato-button="secondary" style={{ ...btnE, color: "#8B1A1A", borderColor: "#E24B4A60" }} onClick={e => {
                            e.stopPropagation();
                            if (!confirm(`Encerrar a safra "${a.descricao}"?\n\nA safra não aceitará mais novos contratos, romaneios ou operações de lavoura.\nOs contratos abertos serão mantidos (use Comercialização para encerrá-los em lote).`)) return;
                            encerrarAnoSafra(a.id, (fazIdEff)!).then(n => {
                              setAnosSafra(p => p.map(x => x.id === a.id ? { ...x, status: "encerrada" as const } : x));
                              if (n > 0) alert(`Safra encerrada. ${n} contrato(s) foram encerrados.`);
                            });
                          }}>⊘ Encerrar</OperationalButton>
                        )}
                        <OperationalButton data-arato-button="danger" style={btnX} onClick={e => { e.stopPropagation(); if (confirm("Excluir ano safra?")) excluirAnoSafra(a.id).then(() => { setAnosSafra(x => x.filter(r => r.id !== a.id)); if (anoSel === a.id) { setAnoSel(null); setCiclos([]); } }); }}>✕</OperationalButton>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Ciclos */}
              <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                <div style={{ padding: "13px 16px", borderBottom: "0.5px solid var(--border-row)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <span style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 13 }}>
                      Ciclos {anoSel && <span style={{ fontSize: 11, color: "var(--text-2)", fontWeight: 400 }}>— {anosSafra.find(a => a.id === anoSel)?.descricao}</span>}
                    </span>
                  </div>
                  {anoSel && <OperationalButton data-arato-button="primary" style={{ ...btnV, padding: "6px 12px", fontSize: 12 }} onClick={() => abrirModalCiclo()}>+ Novo Ciclo</OperationalButton>}
                </div>
                {!anoSel && <div style={{ padding: 24, textAlign: "center", color: "#444", fontSize: 12 }}>Selecione um Ano Safra para ver os ciclos</div>}
                {anoSel && ciclos.length === 0 && <div style={{ padding: 24, textAlign: "center", color: "#444", fontSize: 12 }}>Nenhum ciclo cadastrado para este ano safra</div>}
                {ciclos.map((c, ci) => {
                  const prod = c.produtividade_esperada_sc_ha;
                  const preco = c.preco_esperado_sc;
                  const area = c.area_plantada_ha;
                  const sacasEsp = prod && area ? area * prod : null;
                  const receitaEsp = sacasEsp && preco ? sacasEsp * preco : null;
                  const cultL = (c.cultura ?? "").toLowerCase();
                  const unidC = cultL.includes("algod") ? "@" : cultL.includes("cana") ? "t" : cultL.includes("café") || cultL.includes("cafe") ? "sc (60kg)" : "sc";
                  const isAux = c.is_auxiliar;
                  const nomePai = isAux && c.ciclo_pai_id ? ciclos.find(x => x.id === c.ciclo_pai_id)?.descricao : null;
                  const auxiliaresDeste = ciclos.filter(x => x.ciclo_pai_id === c.id);
                  return (
                    <div key={c.id} style={{ padding: "11px 16px", borderBottom: ci < ciclos.length - 1 ? "0.5px solid var(--border-row)" : "none", background: isAux ? "#FFFBF3" : "transparent", borderLeft: isAux ? "3px solid #C9921B" : "3px solid transparent", paddingLeft: isAux ? 13 : 16 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                        <div>
                          <div style={{ fontSize: 10, color: "var(--text-3)", fontWeight: 600, marginBottom: 2, letterSpacing: ".02em", textTransform: "uppercase" }}>
                            {fazendas.find(f => f.id === c.fazenda_id)?.nome ?? "—"}
                          </div>
                          <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                            {isAux && <span style={{ fontSize:9, fontWeight:700, background:"#C9921B", color:"#fff", borderRadius:4, padding:"2px 6px", textTransform:"uppercase", letterSpacing:".04em" }}>AUX</span>}
                            <div style={{ color: isAux ? "#7A5200" : "var(--text-1)", fontWeight: 600, fontSize: 13 }}>{c.descricao}</div>
                          </div>
                          {isAux && nomePai && (
                            <div style={{ fontSize:11, color:"#C9921B", marginTop:2, display:"flex", alignItems:"center", gap:4 }}>
                              ↳ Custos absorvidos por: <strong>{nomePai}</strong>
                              {c.absorcao_pct != null && c.absorcao_pct !== 100 && <span style={{ background:"#FDE9BB", color:"#7A5200", borderRadius:4, padding:"1px 5px", fontSize:10 }}>{c.absorcao_pct}%</span>}
                              {c.motivo_auxiliar && <span style={{ color:"var(--text-3)", marginLeft:4 }}>· {c.motivo_auxiliar}</span>}
                            </div>
                          )}
                          <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>{c.data_inicio} → {c.data_fim}</div>
                          <div style={{ marginTop: 4, display: "flex", gap: 6, flexWrap: "wrap" }}>
                            {badge(c.cultura, isAux ? "#FDE9BB" : "#E8E8E8", isAux ? "#7A5200" : "#0D0D0D")}
                            {area != null && <span style={{ fontSize: 10, background: "#F0FDF7", color: "#14532D", borderRadius: 5, padding: "2px 7px", fontWeight: 600 }}>{area.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ha plantados</span>}
                            {!isAux && prod != null && <span style={{ fontSize: 10, background: "#FBF3E0", color: "#7A5A12", borderRadius: 5, padding: "2px 7px", fontWeight: 600 }}>Prod. esp.: {prod.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} {unidC}/ha</span>}
                            {!isAux && preco != null && <span style={{ fontSize: 10, background: "#FBF3E0", color: "#7A5A12", borderRadius: 5, padding: "2px 7px", fontWeight: 600 }}>Preço esp.: R${preco.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}/{unidC}</span>}
                            {auxiliaresDeste.length > 0 && <span style={{ fontSize:10, background:"#FBF3E0", color:"#C9921B", borderRadius:5, padding:"2px 7px", fontWeight:600 }}>{auxiliaresDeste.length} auxiliar{auxiliaresDeste.length > 1 ? "es" : ""} vinculado{auxiliaresDeste.length > 1 ? "s" : ""}</span>}
                          </div>
                          {!isAux && receitaEsp != null && (
                            <div style={{ fontSize: 11, color: "#14532D", marginTop: 4, fontWeight: 600 }}>
                              Receita bruta estimada: {receitaEsp.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                              <span style={{ fontWeight: 400, color: "var(--text-2)", marginLeft: 6 }}>({sacasEsp!.toLocaleString("pt-BR", { maximumFractionDigits: 0 })} {unidC} esperadas)</span>
                            </div>
                          )}
                        </div>
                        <div style={{ display: "flex", gap: 5 }}>
                          <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => abrirModalCiclo(c)}>Editar</OperationalButton>
                          <OperationalButton data-arato-button="danger" style={btnX} onClick={() => { if (confirm("Excluir ciclo?")) excluirCiclo(c.id).then(() => { setCiclos(x => x.filter(r => r.id !== c.id)); }); }}>✕</OperationalButton>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ══ MÁQUINAS E VEÍCULOS ══ */}
          {aba === "maquinas" && (() => {
            const todosMaqSel = maquinas.length > 0 && maquinas.every(m => selMaquinas.has(m.id));
            const algumMaqSel = maquinas.some(m => selMaquinas.has(m.id));
            const thS: React.CSSProperties = { padding: "8px 14px", textAlign: "center" as const, fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)", whiteSpace: "nowrap" as const };
            return (
            <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
              <div style={{ padding: "14px 18px", borderBottom: "0.5px solid var(--border-row)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <div style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 14 }}>Máquinas e Veículos <span style={{ fontSize: 11, color: "#444", fontWeight: 400 }}>({maquinas.length})</span></div>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input
                    type="search"
                    placeholder="Buscar por nome, patrimônio, tipo ou marca/modelo…"
                    value={buscaMaq}
                    onChange={e => setBuscaMaq(e.target.value)}
                    style={{ ...inp, width: 280, fontSize: 12, padding: "6px 10px" }}
                  />
                  {selMaquinas.size > 0 && (
                    <OperationalButton data-arato-button="danger"
                      style={{ padding: "7px 14px", background: "#E24B4A", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, cursor: "pointer", fontSize: 13 }}
                      onClick={async () => {
                        const ids = Array.from(selMaquinas);
                        if (!confirm(`Excluir ${ids.length} máquina${ids.length > 1 ? "s" : ""}? Esta ação não pode ser desfeita.`)) return;
                        try {
                          await excluirMaquinas(ids);
                          setMaquinas(p => p.filter(m => !selMaquinas.has(m.id)));
                          setSelMaquinas(new Set());
                        } catch { alert("Erro ao excluir. Verifique se as máquinas possuem registros vinculados."); }
                      }}
                    >
                      Excluir {selMaquinas.size} selecionada{selMaquinas.size > 1 ? "s" : ""}
                    </OperationalButton>
                  )}
                  <OperationalButton data-arato-button="primary" style={btnV} onClick={() => abrirModalMaq()}>+ Nova Máquina / Veículo</OperationalButton>
                </div>
              </div>
              <OperationalGrid data-native-cadastro-grid="true" data-op-title="Máquinas e Veículos" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ background: "var(--bg-page)" }}>
                    <th style={{ ...thS, width: 40, padding: "8px 12px" }}>
                      <input type="checkbox" checked={todosMaqSel} ref={el => { if (el) el.indeterminate = algumMaqSel && !todosMaqSel; }}
                        onChange={e => setSelMaquinas(e.target.checked ? new Set(maquinas.map(m => m.id)) : new Set())}
                        style={{ cursor: "pointer", width: 15, height: 15 }} />
                    </th>
                    {["Nome", "Proprietário", "Patrimônio", "Tipo", "Marca / Modelo", "Ano", "Km / Horímetro", "Apólice", "Financiamento", ""].map((c, i) => (
                      <th key={i} style={{ ...thS, textAlign: i === 0 ? "left" : "center" }}>{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {maquinas.length === 0 && <tr><td colSpan={10} style={{ padding: 32, textAlign: "center", color: "#444" }}>Nenhuma máquina ou veículo cadastrado</td></tr>}
                  {(() => {
                    const maquinasFiltradas = maquinas.filter(m => {
                      if (!buscaMaq.trim()) return true;
                      const q = buscaMaq.toLowerCase();
                      return m.nome.toLowerCase().includes(q) ||
                        (m.patrimonio ?? "").toLowerCase().includes(q) ||
                        m.tipo.toLowerCase().includes(q) ||
                        (m.marca ?? "").toLowerCase().includes(q) ||
                        (m.modelo ?? "").toLowerCase().includes(q) ||
                        (m.placa ?? "").toLowerCase().includes(q);
                    });
                    if (maquinasFiltradas.length === 0) return <tr><td colSpan={10} style={{ padding: 32, textAlign: "center", color: "#444" }}>Nenhuma máquina encontrada para essa busca</td></tr>;
                    return maquinasFiltradas.map((m, i) => {
                    const sel = selMaquinas.has(m.id);
                    return (
                      <tr key={m.id} style={{ borderBottom: i < maquinasFiltradas.length - 1 ? "0.5px solid var(--border-row)" : "none", background: sel ? "#EEEEEE" : "transparent" }}>
                        <td style={{ padding: "10px 12px", textAlign: "center" }}>
                          <input type="checkbox" checked={sel}
                            onChange={e => setSelMaquinas(prev => { const s = new Set(prev); e.target.checked ? s.add(m.id) : s.delete(m.id); return s; })}
                            style={{ cursor: "pointer", width: 15, height: 15 }} />
                        </td>
                        <td style={{ padding: "10px 14px", color: "var(--text-1)", fontWeight: 600 }}>
                          {m.nome}
                          {m.nr_nf_aquisicao && <div style={{ fontSize: 10, color: "var(--text-3)", fontWeight: 400 }}>NF: {m.nr_nf_aquisicao}</div>}
                        </td>
                        <td style={{ padding: "10px 14px", textAlign: "center", color: "#444", fontSize: 12 }}>
                          {m.proprietario_id ? (pessoas.find(p => p.id === m.proprietario_id)?.nome ?? "—") : <span style={{ color: "var(--text-muted)" }}>—</span>}
                        </td>
                        <td style={{ padding: "10px 14px", textAlign: "center", fontWeight: 600, color: "#111111", fontFamily: "monospace", fontSize: 12 }}>{m.patrimonio || "—"}</td>
                        <td style={{ padding: "10px 14px", textAlign: "center" }}>{badge(m.tipo === "carro" ? "Carro" : m.tipo, "#F1EFE8", "var(--text-2)")}</td>
                        <td style={{ padding: "10px 14px", textAlign: "center", color: "var(--text-1)" }}>{[m.marca, m.modelo].filter(Boolean).join(" ") || "—"}</td>
                        <td style={{ padding: "10px 14px", textAlign: "center", color: "var(--text-1)" }}>{m.ano ?? "—"}</td>
                        <td style={{ padding: "10px 14px", textAlign: "center", color: "var(--text-1)", fontVariantNumeric: "tabular-nums" }}>
                          {m.horimetro_atual != null
                            ? <>{m.horimetro_atual.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} {isVeiculo(m.tipo) ? "km" : "h"}</>
                            : "—"}
                        </td>
                        <td style={{ padding: "10px 14px", textAlign: "center" }}>
                          <a href="/financeiro/seguros" style={{ fontSize: 11, color: "#1A4870", textDecoration: "underline" }}>Ver apólices</a>
                        </td>
                        <td style={{ padding: "10px 14px", textAlign: "center" }}>
                          {!m.status_financiamento || m.status_financiamento === "proprio"
                            ? badge("Próprio", "#F1EFE8", "var(--text-2)")
                            : m.status_financiamento === "financiado"
                            ? badge("Financiado", "#FBF3E0", "#7A5520")
                            : badge("Quitado", "#D5F0DD", "#1A5C38")}
                        </td>
                        <td style={{ padding: "10px 14px", textAlign: "right" }}><NativeRowActions>
                          <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                            <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => abrirModalMaq(m)}>Editar</OperationalButton>
                            <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="danger" style={btnX} onClick={() => { if (confirm("Excluir?")) excluirMaquina(m.id).then(() => setMaquinas(x => x.filter(r => r.id !== m.id))); }}>✕</OperationalButton>
                          </div>
                        </NativeRowActions></td>
                      </tr>
                    );
                  });
                  })()}
                </tbody>
              </OperationalGrid>
            </div>
            );
          })()}

          {/* ══ BENFEITORIAS ══ */}
          {aba === "benfeitorias" && (() => {
            const TIPO_BENF: Record<Benfeitoria["tipo"], string> = {
              casa:          "Casa / Residência",
              barracao:      "Barracão / Galpão",
              cerca:         "Cerca / Divisa",
              silo_secador:  "Silo / Secador",
              escritorio:    "Escritório / Sede",
              alojamento:    "Alojamento",
              outro:         "Outro",
            };
            const COR_TIPO: Record<string, [string,string]> = {
              casa:         ["#FBF3E0","#C9921B"],
              barracao:     ["#E8E8E8","#0D0D0D"],
              cerca:        ["#F1EFE8","#555"],
              silo_secador: ["#E6F1FB","#0C447C"],
              escritorio:   ["#EEEEEE","#111111"],
              alojamento:   ["#F5F3FF","#7C3AED"],
              outro:        ["#F5F5F5","#666"],
            };
            const abrirBenf = (b?: Benfeitoria) => {
              setEditBenf(b ?? null);
              setFBenf(b ? {
                fazenda_id: b.fazenda_id, nome: b.nome, tipo: b.tipo,
                area_m2: b.area_m2 != null ? String(b.area_m2) : "",
                ano_construcao: b.ano_construcao != null ? String(b.ano_construcao) : "",
                valor_aquisicao: b.valor_aquisicao != null ? String(b.valor_aquisicao) : "",
                valor_atual: b.valor_atual != null ? String(b.valor_atual) : "",
                vida_util_anos: b.vida_util_anos != null ? String(b.vida_util_anos) : "25",
                descricao: b.descricao ?? "", localizacao: b.localizacao ?? "", ativa: b.ativa,
              } : { fazenda_id: fazendaId ?? "", nome: "", tipo: "barracao", area_m2: "", ano_construcao: "", valor_aquisicao: "", valor_atual: "", vida_util_anos: "25", descricao: "", localizacao: "", ativa: true });
              setModalBenf(true);
            };
            const salvarBenf = async () => {
              if (!fBenf.nome.trim()) { setErroModal("Preencha: Nome"); return; }
              setErroModal("");
              const payload: Omit<Benfeitoria, "id" | "created_at"> = {
                fazenda_id: fBenf.fazenda_id || fazendaId || "",
                nome: fBenf.nome.trim(),
                tipo: fBenf.tipo,
                area_m2: fBenf.area_m2 ? parseFloat(fBenf.area_m2.replace(",",".")) : undefined,
                ano_construcao: fBenf.ano_construcao ? parseInt(fBenf.ano_construcao) : undefined,
                valor_aquisicao: fBenf.valor_aquisicao ? parseFloat(fBenf.valor_aquisicao.replace(/[^0-9,.]/g,"").replace(",",".")) : undefined,
                valor_atual: fBenf.valor_atual ? parseFloat(fBenf.valor_atual.replace(/[^0-9,.]/g,"").replace(",",".")) : undefined,
                vida_util_anos: fBenf.vida_util_anos ? parseInt(fBenf.vida_util_anos) : 25,
                descricao: fBenf.descricao || undefined,
                localizacao: fBenf.localizacao || undefined,
                ativa: fBenf.ativa,
              };
              if (editBenf) {
                await atualizarBenfeitoria(editBenf.id, payload);
                setBenfeitorias(x => x.map(r => r.id === editBenf.id ? { ...r, ...payload } : r));
              } else {
                const novo = await criarBenfeitoria(payload);
                setBenfeitorias(x => [...x, novo]);
              }
              setModalBenf(false);
            };
            const ativas = benfeitorias.filter(b => b.ativa);
            const fmtBRL = (v?: number) => v != null ? v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "—";
            return (
            <div>
              {/* KPI row */}
              <div data-arato-kpis="true" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginBottom: 14 }}>
                {[
                  { label: "Total cadastrado", value: benfeitorias.length, unit: "itens" },
                  { label: "Área total",        value: benfeitorias.reduce((s,b) => s + (b.area_m2 ?? 0), 0).toLocaleString("pt-BR", { maximumFractionDigits: 0 }), unit: "m²" },
                  { label: "Valor de aquisição", value: fmtBRL(benfeitorias.reduce((s,b) => s + (b.valor_aquisicao ?? 0), 0)), unit: "" },
                  { label: "Valor atual",        value: fmtBRL(benfeitorias.reduce((s,b) => s + (b.valor_atual ?? 0), 0)), unit: "" },
                ].map((k, i) => (
                  <div data-arato-statistic="display" key={i} style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, padding: "14px 18px" }}>
                    <div style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 4 }}>{k.label}</div>
                    <div style={{ fontSize: 20, fontWeight: 700, color: "var(--text-1)", fontVariantNumeric: "tabular-nums" }}>{k.value} <span style={{ fontSize: 12, fontWeight: 400, color: "var(--text-2)" }}>{k.unit}</span></div>
                  </div>
                ))}
              </div>

              <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                <div style={{ padding: "14px 18px", borderBottom: "0.5px solid var(--border-row)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <div style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 14 }}>Benfeitorias <span style={{ fontSize: 11, color: "#444", fontWeight: 400 }}>({ativas.length} ativas)</span></div>
                    <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>Casas, barracões, cercas, silos, escritórios e alojamentos</div>
                  </div>
                  <OperationalButton data-arato-button="primary" style={btnV} onClick={() => abrirBenf()}>+ Nova Benfeitoria</OperationalButton>
                </div>
                <OperationalGrid data-native-cadastro-grid="true" data-op-title="Benfeitorias" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                  <TH cols={["Fazenda", "Nome", "Tipo", "Localização", "Área (m²)", "Ano", "Valor Atual", "Vida Útil", "Status", ""]} />
                  <tbody>
                    {benfeitorias.length === 0 && (
                      <tr><td colSpan={10} style={{ padding: 32, textAlign: "center", color: "#888" }}>
                        Nenhuma benfeitoria cadastrada.<br/>
                        <span style={{ fontSize: 11, color: "#aaa" }}>Cadastre casas, barracões, silos, cercas e outras estruturas fixas da propriedade.</span>
                      </td></tr>
                    )}
                    {benfeitorias.map((b, i) => {
                      const [bg, cl] = COR_TIPO[b.tipo] ?? ["#F5F5F5","#666"];
                      const fazNome = fazendas.find(f => f.id === b.fazenda_id)?.nome ?? "—";
                      return (
                        <tr key={b.id} style={{ borderBottom: i < benfeitorias.length - 1 ? "0.5px solid var(--border-row)" : "none", opacity: b.ativa ? 1 : 0.55 }}>
                          <td style={{ padding: "10px 14px", fontSize: 12, color: "var(--text-2)" }}>{fazNome}</td>
                          <td style={{ padding: "10px 14px", color: "var(--text-1)", fontWeight: 600 }}>{b.nome}</td>
                          <td style={{ padding: "10px 14px", textAlign: "center" }}>{badge(TIPO_BENF[b.tipo], bg, cl)}</td>
                          <td style={{ padding: "10px 14px", fontSize: 12, color: "var(--text-2)" }}>{b.localizacao ?? "—"}</td>
                          <td style={{ padding: "10px 14px", textAlign: "right", fontVariantNumeric: "tabular-nums", fontSize: 13 }}>{b.area_m2 != null ? b.area_m2.toLocaleString("pt-BR") : "—"}</td>
                          <td style={{ padding: "10px 14px", textAlign: "center", fontSize: 12, color: "var(--text-2)" }}>{b.ano_construcao ?? "—"}</td>
                          <td style={{ padding: "10px 14px", textAlign: "right", fontVariantNumeric: "tabular-nums", fontSize: 13 }}>{fmtBRL(b.valor_atual)}</td>
                          <td style={{ padding: "10px 14px", textAlign: "center", fontSize: 12, color: "var(--text-2)" }}>{b.vida_util_anos != null ? `${b.vida_util_anos} anos` : "—"}</td>
                          <td style={{ padding: "10px 14px", textAlign: "center" }}>{badge(b.ativa ? "Ativa" : "Inativa", b.ativa ? "#E8E8E8" : "#F1EFE8", b.ativa ? "#0D0D0D" : "var(--text-2)")}</td>
                          <td style={{ padding: "10px 14px", textAlign: "right" }}><NativeRowActions>
                            <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                              <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => abrirBenf(b)}>Editar</OperationalButton>
                              <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="danger" style={btnX} onClick={() => { if (confirm(`Excluir "${b.nome}"?`)) excluirBenfeitoria(b.id).then(() => setBenfeitorias(x => x.filter(r => r.id !== b.id))); }}>✕</OperationalButton>
                            </div>
                          </NativeRowActions></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </OperationalGrid>
              </div>

              {/* ── Modal Benfeitoria ── */}
              {modalBenf && (
                <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", zIndex: 9000, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
                  <div data-arato-dialog="page" style={{ background: "var(--bg-card)", borderRadius: 16, width: "100%", maxWidth: 640, maxHeight: "90vh", overflowY: "auto", boxShadow: "0 8px 40px rgba(0,0,0,.22)" }}>
                    <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ padding: "20px 24px", borderBottom: "0.5px solid var(--border-table)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <div data-arato-dialog-body="true" style={{ fontWeight: 700, fontSize: 16, color: "var(--text-1)" }}>{editBenf ? "Editar Benfeitoria" : "Nova Benfeitoria"}</div>
                      <OperationalButton data-arato-button="icon" style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "var(--text-2)" }} onClick={() => setModalBenf(false)}>✕</OperationalButton>
                    </div>
                    <div data-arato-dialog-body="true" style={{ padding: "20px 24px", display: "flex", flexDirection: "column", gap: 16 }}>
                      {/* Fazenda */}
                      <div data-arato-dialog-body="true">
                        <label data-arato-label="true" style={lbl}>Fazenda *</label>
                        <SelectBusca style={inp} value={fBenf.fazenda_id} onChange={v => setFBenf(x => ({ ...x, fazenda_id: v }))}
                          placeholder="— Selecionar —" options={fazendas.map(f => ({ value: f.id!, label: f.nome }))} />
                      </div>
                      {/* Nome e Tipo */}
                      <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                        <div>
                          <label data-arato-label="true" style={lbl}>Nome / Identificação *</label>
                          <input style={inp} placeholder="Ex: Casa Sede, Barracão Norte, Silo 1" value={fBenf.nome} onChange={e => setFBenf(x => ({ ...x, nome: e.target.value }))} />
                        </div>
                        <div>
                          <label data-arato-label="true" style={lbl}>Tipo *</label>
                          <SelectField style={inp} value={fBenf.tipo} onChange={e => setFBenf(x => ({ ...x, tipo: e.target.value as Benfeitoria["tipo"] }))}>
                            <option value="casa">Casa / Residência</option>
                            <option value="barracao">Barracão / Galpão</option>
                            <option value="cerca">Cerca / Divisa</option>
                            <option value="silo_secador">Silo / Secador</option>
                            <option value="escritorio">Escritório / Sede Administrativa</option>
                            <option value="alojamento">Alojamento de Funcionários</option>
                            <option value="outro">Outro</option>
                          </SelectField>
                        </div>
                      </div>
                      {/* Localização */}
                      <div data-arato-dialog-body="true">
                        <label data-arato-label="true" style={lbl}>Localização na Fazenda</label>
                        <input style={inp} placeholder="Ex: Porteira principal, Talhão 3, Sede" value={fBenf.localizacao} onChange={e => setFBenf(x => ({ ...x, localizacao: e.target.value }))} />
                      </div>
                      {/* Medidas */}
                      <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
                        <div>
                          <label data-arato-label="true" style={lbl}>Área (m²)</label>
                          <input style={inp} type="number" min="0" placeholder="0" value={fBenf.area_m2} onChange={e => setFBenf(x => ({ ...x, area_m2: e.target.value }))} />
                        </div>
                        <div>
                          <label data-arato-label="true" style={lbl}>Ano de Construção</label>
                          <input style={inp} type="number" min="1900" max={new Date().getFullYear()} placeholder={String(new Date().getFullYear())} value={fBenf.ano_construcao} onChange={e => setFBenf(x => ({ ...x, ano_construcao: e.target.value }))} />
                        </div>
                        <div>
                          <label data-arato-label="true" style={lbl}>Vida Útil (anos)</label>
                          <input style={inp} type="number" min="1" placeholder="25" value={fBenf.vida_util_anos} onChange={e => setFBenf(x => ({ ...x, vida_util_anos: e.target.value }))} />
                        </div>
                      </div>
                      {/* Valores */}
                      <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                        <div>
                          <label data-arato-label="true" style={lbl}>Valor de Aquisição / Construção (R$)</label>
                          <input style={inp} type="text" inputMode="decimal" placeholder="R$ 0,00" value={fBenf.valor_aquisicao} onChange={e => setFBenf(x => ({ ...x, valor_aquisicao: e.target.value }))} />
                        </div>
                        <div>
                          <label data-arato-label="true" style={lbl}>Valor Atual (R$)</label>
                          <input style={inp} type="text" inputMode="decimal" placeholder="R$ 0,00" value={fBenf.valor_atual} onChange={e => setFBenf(x => ({ ...x, valor_atual: e.target.value }))} />
                        </div>
                      </div>
                      {/* Descrição */}
                      <div data-arato-dialog-body="true">
                        <label data-arato-label="true" style={lbl}>Descrição / Observações</label>
                        <textarea style={{ ...inp, minHeight: 70, resize: "vertical" }} placeholder="Características, estado de conservação, observações..." value={fBenf.descricao} onChange={e => setFBenf(x => ({ ...x, descricao: e.target.value }))} />
                      </div>
                      {/* Status */}
                      <div data-arato-dialog-body="true" style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <input type="checkbox" id="benf-ativa" checked={fBenf.ativa} onChange={e => setFBenf(x => ({ ...x, ativa: e.target.checked }))} style={{ width: 16, height: 16 }} />
                        <label data-arato-label="true" htmlFor="benf-ativa" style={{ fontSize: 13, color: "var(--text-1)", cursor: "pointer" }}>Benfeitoria ativa</label>
                      </div>
                    </div>
                    <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ padding: "16px 24px", borderTop: "0.5px solid var(--border-table)", display: "flex", justifyContent: "flex-end", gap: 8 }}>
                      <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalBenf(false); setErroModal(""); }}>Cancelar</OperationalButton>
                      {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
                      <OperationalButton data-arato-button="primary" style={btnV} onClick={salvarBenf}>{editBenf ? "Salvar" : "Cadastrar"}</OperationalButton>
                    </div>
                  </div>
                </div>
              )}
            </div>
            );
          })()}

          {/* ══ BENS (ALIENAÇÃO FIDUCIÁRIA) ══ */}
          {aba === "bens" && (() => {
            const TIPO_BEM_LABEL: Record<TipoBem, string> = {
              maquina_agricola: "Máquina Agrícola",
              veiculo_leve:     "Veículo Leve",
              veiculo_pesado:   "Veículo Pesado",
              imovel_rural:     "Imóvel Rural",
              imovel_urbano:    "Imóvel Urbano",
              equipamento:      "Equipamento",
              outro:            "Outro",
            };
            const TIPO_BEM_COR: Record<TipoBem, [string,string]> = {
              maquina_agricola: ["#E6F1FB","#0C447C"],
              veiculo_leve:     ["#FBF3E0","#C9921B"],
              veiculo_pesado:   ["#E8E8E8","#0D0D0D"],
              imovel_rural:     ["#E8F5E9","#16A34A"],
              imovel_urbano:    ["#F3E8FF","#7C3AED"],
              equipamento:      ["#FFF3E0","#E65100"],
              outro:            ["#F5F5F5","#666"],
            };
            const ehVeiculo = (t: TipoBem) => ["maquina_agricola","veiculo_leve","veiculo_pesado","equipamento"].includes(t);
            const ehImovel  = (t: TipoBem) => ["imovel_rural","imovel_urbano"].includes(t);
            const fmtBRL = (v?: number | null) => v != null ? v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "—";
            const fld = (label: string, children: React.ReactNode, span?: number) => (
              <div style={{ gridColumn: span ? `span ${span}` : undefined, display: "flex", flexDirection: "column", gap: 4 }}>
                <label data-arato-label="true" style={{ fontSize: 11, color: "var(--text-2)", fontWeight: 600 }}>{label}</label>
                {children}
              </div>
            );
            const inp = { border: "0.5px solid var(--border-table)", borderRadius: 8, padding: "8px 10px", fontSize: 13, width: "100%", background: "var(--bg-page)", color: "var(--text-1)", boxSizing: "border-box" as const };

            const abrirBem = (b?: Bem) => {
              setEditBem(b ?? null);
              setTabBem("identificacao");
              if (b) {
                setFBem({
                  tipo: b.tipo, descricao: b.descricao,
                  fazenda_id: b.fazenda_id ?? "", marca: b.marca ?? "", modelo: b.modelo ?? "",
                  ano_fabricacao: b.ano_fabricacao != null ? String(b.ano_fabricacao) : "",
                  placa: b.placa ?? "", numero_serie: b.numero_serie ?? "", chassi: b.chassi ?? "",
                  matricula_imovel: b.matricula_imovel ?? "", cartorio: b.cartorio ?? "",
                  municipio: b.municipio ?? "", estado: b.estado ?? "MT", area_ha: b.area_ha != null ? String(b.area_ha) : "",
                  valor_aquisicao: b.valor_aquisicao != null ? String(b.valor_aquisicao) : "",
                  data_aquisicao: b.data_aquisicao ?? "", valor_mercado: b.valor_mercado != null ? String(b.valor_mercado) : "",
                  observacao: b.observacao ?? "", ativo: b.ativo,
                });
                setBemConsorciosSel(new Set((b.consorcios_vinculados ?? []).map(v => v.consorcio_id)));
              } else {
                setFBem({ tipo: "maquina_agricola", descricao: "", fazenda_id: fazendaId ?? "", marca: "", modelo: "", ano_fabricacao: "", placa: "", numero_serie: "", chassi: "", matricula_imovel: "", cartorio: "", municipio: "", estado: "MT", area_ha: "", valor_aquisicao: "", data_aquisicao: "", valor_mercado: "", observacao: "", ativo: true });
                setBemConsorciosSel(new Set());
              }
              setModalBem(true);
            };

            const salvarBem = async () => {
              if (!fBem.descricao.trim()) { setErroModal("Preencha: Descrição"); return; }
              if (!contaId) { setErroModal("Conta não identificada"); return; }
              setErroModal("");
              const payload: Omit<Bem, "id" | "created_at" | "consorcios_vinculados"> = {
                conta_id: contaId,
                fazenda_id: fBem.fazenda_id || null,
                tipo: fBem.tipo,
                descricao: fBem.descricao.trim(),
                marca: fBem.marca || null,
                modelo: fBem.modelo || null,
                ano_fabricacao: fBem.ano_fabricacao ? parseInt(fBem.ano_fabricacao) : null,
                placa: fBem.placa || null,
                numero_serie: fBem.numero_serie || null,
                chassi: fBem.chassi || null,
                matricula_imovel: fBem.matricula_imovel || null,
                cartorio: fBem.cartorio || null,
                municipio: fBem.municipio || null,
                estado: fBem.estado || null,
                area_ha: fBem.area_ha ? parseFloat(fBem.area_ha.replace(",",".")) : null,
                valor_aquisicao: fBem.valor_aquisicao ? parseFloat(fBem.valor_aquisicao.replace(/[^0-9,.]/g,"").replace(",",".")) : null,
                data_aquisicao: fBem.data_aquisicao || null,
                valor_mercado: fBem.valor_mercado ? parseFloat(fBem.valor_mercado.replace(/[^0-9,.]/g,"").replace(",",".")) : null,
                observacao: fBem.observacao || null,
                ativo: fBem.ativo,
              };
              let bemId: string;
              if (editBem) {
                await atualizarBem(editBem.id, payload);
                bemId = editBem.id;
              } else {
                const novo = await criarBem(payload);
                bemId = novo.id;
              }
              await vincularConsorciosBem(bemId, Array.from(bemConsorciosSel));
              await listarBens(contaId).then(setBens);
              setModalBem(false);
            };

            // Valor total alienado por bem
            const saldoBem = (b: Bem) => {
              const vins = b.consorcios_vinculados ?? [];
              return vins.reduce((s, v) => {
                const c = v.consorcio;
                if (!c) return s;
                const restantes = c.total_parcelas - c.parcelas_pagas;
                return s + restantes * c.valor_parcela_mensal;
              }, 0);
            };

            const totalBens = bens.length;
            const totalValor = bens.reduce((s, b) => s + (b.valor_aquisicao ?? 0), 0);
            const totalAlienados = bens.filter(b => (b.consorcios_vinculados ?? []).length > 0).length;
            const totalSaldoAlienacao = bens.reduce((s, b) => s + saldoBem(b), 0);

            return (
            <div>
              {/* KPI */}
              <div data-arato-kpis="true" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginBottom: 14 }}>
                {[
                  { label: "Total de bens",        value: totalBens,                                                               unit: "bens" },
                  { label: "Valor de aquisição",   value: fmtBRL(totalValor),                                                     unit: "" },
                  { label: "Com alienação ativa",  value: totalAlienados,                                                         unit: "bens" },
                  { label: "Saldo alienado total", value: fmtBRL(totalSaldoAlienacao),                                            unit: "" },
                ].map((k, i) => (
                  <div data-arato-statistic="display" key={i} style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, padding: "14px 18px" }}>
                    <div style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 4 }}>{k.label}</div>
                    <div style={{ fontSize: 20, fontWeight: 700, color: "var(--text-1)", fontVariantNumeric: "tabular-nums" }}>{k.value} <span style={{ fontSize: 12, fontWeight: 400, color: "var(--text-2)" }}>{k.unit}</span></div>
                  </div>
                ))}
              </div>

              <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                <div style={{ padding: "14px 18px", borderBottom: "0.5px solid var(--border-row)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <div style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 14 }}>Bens com Alienação Fiduciária <span style={{ fontSize: 11, color: "#444", fontWeight: 400 }}>({totalBens} cadastrados)</span></div>
                    <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>Máquinas, veículos e imóveis vinculados a cotas de consórcio contempladas</div>
                  </div>
                  <OperationalButton data-arato-button="primary" style={btnV} onClick={() => abrirBem()}>+ Novo Bem</OperationalButton>
                </div>
                <OperationalGrid data-native-cadastro-grid="true" data-op-title="Bens com Alienação Fiduciária" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                  <TH cols={["Tipo", "Descrição", "Marca / Modelo", "Ano", "Valor Aquisição", "Cartas Alienadas", "Saldo Alienado", ""]} />
                  <tbody>
                    {bens.length === 0 && (
                      <tr><td colSpan={8} style={{ padding: 32, textAlign: "center", color: "#888" }}>
                        Nenhum bem cadastrado.<br/>
                        <span style={{ fontSize: 11, color: "#aaa" }}>Cadastre os bens adquiridos com cartas de crédito de consórcios contemplados.</span>
                      </td></tr>
                    )}
                    {bens.map((b, i) => {
                      const [bg, cl] = TIPO_BEM_COR[b.tipo] ?? ["#F5F5F5","#666"];
                      const vins = b.consorcios_vinculados ?? [];
                      const saldo = saldoBem(b);
                      return (
                        <tr key={b.id} style={{ borderBottom: i < bens.length - 1 ? "0.5px solid var(--border-row)" : "none" }}>
                          <td style={{ padding: "10px 14px", textAlign: "center" }}>{badge(TIPO_BEM_LABEL[b.tipo], bg, cl)}</td>
                          <td style={{ padding: "10px 14px", color: "var(--text-1)", fontWeight: 600 }}>{b.descricao}</td>
                          <td style={{ padding: "10px 14px", fontSize: 12, color: "var(--text-2)" }}>{[b.marca, b.modelo].filter(Boolean).join(" ") || "—"}</td>
                          <td style={{ padding: "10px 14px", textAlign: "center", fontSize: 12, color: "var(--text-2)" }}>{b.ano_fabricacao ?? "—"}</td>
                          <td style={{ padding: "10px 14px", textAlign: "right", fontVariantNumeric: "tabular-nums", fontSize: 13 }}>{fmtBRL(b.valor_aquisicao)}</td>
                          <td style={{ padding: "10px 14px" }}>
                            {vins.length === 0 ? <span style={{ color: "#aaa", fontSize: 11 }}>Sem alienação</span> :
                              <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                                {vins.map(v => v.consorcio && (
                                  <span key={v.id} style={{ background: "#E6F1FB", color: "#0C447C", borderRadius: 6, padding: "2px 8px", fontSize: 11, fontWeight: 600 }}>
                                    {v.consorcio.administradora} #{v.consorcio.numero_cota}
                                  </span>
                                ))}
                              </div>
                            }
                          </td>
                          <td style={{ padding: "10px 14px", textAlign: "right", fontVariantNumeric: "tabular-nums", fontSize: 13, color: saldo > 0 ? "#E24B4A" : "var(--text-2)" }}>{saldo > 0 ? fmtBRL(saldo) : "—"}</td>
                          <td style={{ padding: "10px 14px", textAlign: "right" }}><NativeRowActions>
                            <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                              <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => abrirBem(b)}>Editar</OperationalButton>
                              <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="danger" style={btnX} onClick={() => { if (confirm(`Excluir "${b.descricao}"?`)) excluirBem(b.id).then(() => setBens(x => x.filter(r => r.id !== b.id))); }}>✕</OperationalButton>
                            </div>
                          </NativeRowActions></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </OperationalGrid>
              </div>

              {/* ── Modal Bem ── */}
              {modalBem && (
                <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", zIndex: 9000, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
                  <div data-arato-dialog="page" style={{ background: "var(--bg-card)", borderRadius: 16, width: "100%", maxWidth: 760, maxHeight: "90vh", overflowY: "auto", boxShadow: "0 8px 40px rgba(0,0,0,.22)" }}>
                    <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ padding: "20px 24px", borderBottom: "0.5px solid var(--border-table)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <div data-arato-dialog-body="true" style={{ fontWeight: 700, fontSize: 16, color: "var(--text-1)" }}>{editBem ? "Editar Bem" : "Novo Bem"}</div>
                      <OperationalButton data-arato-button="icon" style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "var(--text-2)" }} onClick={() => setModalBem(false)}>✕</OperationalButton>
                    </div>

                    {/* Abas do modal */}
                    <div data-arato-tabs="true" data-arato-dialog-body="true" style={{ display: "flex", borderBottom: "0.5px solid var(--border-table)", padding: "0 24px" }}>
                      {(["identificacao","alienacao"] as const).map(t => (
                        <OperationalButton data-arato-tab-active={tabBem === (t)} data-arato-tab="true" data-arato-button="toggle" key={t} onClick={() => setTabBem(t)} style={{ background: "none", border: "none", borderBottom: tabBem === t ? "2px solid #1A4870" : "2px solid transparent", padding: "10px 16px", fontWeight: tabBem === t ? 700 : 400, color: tabBem === t ? "#1A4870" : "var(--text-2)", cursor: "pointer", fontSize: 13 }}>
                          {t === "identificacao" ? "Identificação" : `Alienação Fiduciária${bemConsorciosSel.size > 0 ? ` (${bemConsorciosSel.size})` : ""}`}
                        </OperationalButton>
                      ))}
                    </div>

                    <div data-arato-dialog-body="true" style={{ padding: "20px 24px" }}>
                      {tabBem === "identificacao" && (
                        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                          <div data-arato-item-grid="true" style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 12 }}>
                            {fld("Tipo *", <SelectField style={inp} value={fBem.tipo} onChange={e => setFBem(p => ({ ...p, tipo: e.target.value as TipoBem }))}>
                              {(Object.keys(TIPO_BEM_LABEL) as TipoBem[]).map(t => <option key={t} value={t}>{TIPO_BEM_LABEL[t]}</option>)}
                            </SelectField>)}
                            {fld("Descrição *", <input style={inp} value={fBem.descricao} onChange={e => setFBem(p => ({ ...p, descricao: e.target.value }))} placeholder="Ex: John Deere 6M 165cv — nº série 123456" />)}
                          </div>

                          {ehVeiculo(fBem.tipo) && (
                            <div data-arato-item-grid="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 80px 1fr 1fr", gap: 12 }}>
                              {fld("Marca", <input style={inp} value={fBem.marca} onChange={e => setFBem(p => ({ ...p, marca: e.target.value }))} placeholder="Ex: John Deere" />)}
                              {fld("Modelo", <input style={inp} value={fBem.modelo} onChange={e => setFBem(p => ({ ...p, modelo: e.target.value }))} placeholder="Ex: 6M 165cv" />)}
                              {fld("Ano", <input style={inp} type="number" value={fBem.ano_fabricacao} onChange={e => setFBem(p => ({ ...p, ano_fabricacao: e.target.value }))} placeholder="2024" />)}
                              {fld("Placa", <input style={inp} value={fBem.placa} onChange={e => setFBem(p => ({ ...p, placa: e.target.value.toUpperCase() }))} placeholder="ABC1D23" />)}
                              {fld("Nº Série / Chassi", <input style={inp} value={fBem.numero_serie} onChange={e => setFBem(p => ({ ...p, numero_serie: e.target.value }))} />)}
                            </div>
                          )}

                          {ehImovel(fBem.tipo) && (
                            <div data-arato-item-grid="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 80px 120px", gap: 12 }}>
                              {fld("Matrícula", <input style={inp} value={fBem.matricula_imovel} onChange={e => setFBem(p => ({ ...p, matricula_imovel: e.target.value }))} />)}
                              {fld("Cartório", <input style={inp} value={fBem.cartorio} onChange={e => setFBem(p => ({ ...p, cartorio: e.target.value }))} />)}
                              {fld("Município", <input style={inp} value={fBem.municipio} onChange={e => setFBem(p => ({ ...p, municipio: e.target.value }))} />)}
                              {fld("UF", <input style={inp} value={fBem.estado} onChange={e => setFBem(p => ({ ...p, estado: e.target.value.toUpperCase().slice(0,2) }))} maxLength={2} />)}
                              {fld("Área (ha)", <input style={inp} type="number" value={fBem.area_ha} onChange={e => setFBem(p => ({ ...p, area_ha: e.target.value }))} />)}
                            </div>
                          )}

                          <div data-arato-item-grid="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
                            {fld("Valor de Aquisição (R$)", <InputMonetario style={inp} value={fBem.valor_aquisicao ? parseFloat(fBem.valor_aquisicao.replace(/[^0-9,.]/g,"").replace(",",".")) || 0 : 0} onChange={v => setFBem(p => ({ ...p, valor_aquisicao: String(v) }))} />)}
                            {fld("Data de Aquisição", <InputData style={inp} type="date" value={fBem.data_aquisicao} onChange={e => setFBem(p => ({ ...p, data_aquisicao: e.target.value }))} />)}
                            {fld("Valor de Mercado Estimado (R$)", <InputMonetario style={inp} value={fBem.valor_mercado ? parseFloat(fBem.valor_mercado.replace(/[^0-9,.]/g,"").replace(",",".")) || 0 : 0} onChange={v => setFBem(p => ({ ...p, valor_mercado: String(v) }))} />)}
                          </div>

                          <div data-arato-item-grid="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                            {fld("Fazenda vinculada", <SelectBusca style={inp} value={fBem.fazenda_id} onChange={v => setFBem(p => ({ ...p, fazenda_id: v }))}
                              placeholder="— Selecione —" options={fazendas.map(f => ({ value: f.id!, label: f.nome }))} />)}
                            {fld("Observações", <input style={inp} value={fBem.observacao} onChange={e => setFBem(p => ({ ...p, observacao: e.target.value }))} />)}
                          </div>

                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <input type="checkbox" id="bem-ativo" checked={fBem.ativo} onChange={e => setFBem(p => ({ ...p, ativo: e.target.checked }))} />
                            <label data-arato-label="true" htmlFor="bem-ativo" style={{ fontSize: 13, cursor: "pointer" }}>Bem ativo</label>
                          </div>
                        </div>
                      )}

                      {tabBem === "alienacao" && (
                        <div>
                          <div style={{ fontSize: 12, color: "var(--text-2)", marginBottom: 14 }}>
                            Selecione as cotas de consórcio <strong>contempladas</strong> que têm este bem como garantia (alienação fiduciária). Um bem pode estar alienado a mais de uma cota.
                          </div>
                          {consorciosContemplados.length === 0 ? (
                            <div style={{ textAlign: "center", padding: 32, color: "#aaa", fontSize: 13 }}>
                              Nenhum consórcio contemplado encontrado na conta.<br/>
                              <span style={{ fontSize: 11 }}>Registre a contemplação em Financeiro → Consórcios primeiro.</span>
                            </div>
                          ) : (
                            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                              {consorciosContemplados.map(c => {
                                const sel = bemConsorciosSel.has(c.id);
                                const faz = fazendas.find(f => f.id === c.fazenda_id);
                                const saldo = (c.total_parcelas - c.parcelas_pagas) * (consorciosContemplados.find(x => x.id === c.id) as typeof c)?.valor_credito / c.total_parcelas;
                                return (
                                  <label data-arato-label="true" key={c.id} style={{ display: "flex", alignItems: "flex-start", gap: 12, padding: "12px 14px", borderRadius: 8, border: `0.5px solid ${sel ? "#1A4870" : "var(--border-table)"}`, background: sel ? "#D5E8F5" : "var(--bg-page)", cursor: "pointer" }}>
                                    <input type="checkbox" checked={sel} onChange={() => setBemConsorciosSel(prev => { const s = new Set(prev); sel ? s.delete(c.id) : s.add(c.id); return s; })} style={{ marginTop: 2 }} />
                                    <div style={{ flex: 1 }}>
                                      <div style={{ fontWeight: 600, fontSize: 13, color: "var(--text-1)" }}>{c.administradora} — Cota {c.numero_cota}{c.grupo ? ` / Grupo ${c.grupo}` : ""}</div>
                                      <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>
                                        {faz?.nome ?? "—"} · {c.tipo_bem} · Crédito: {c.valor_credito.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} · {c.parcelas_pagas}/{c.total_parcelas} pagas
                                      </div>
                                    </div>
                                    {sel && <span style={{ background: "#1A4870", color: "#fff", borderRadius: 6, padding: "2px 8px", fontSize: 11, fontWeight: 600, whiteSpace: "nowrap" }}>Alienado</span>}
                                  </label>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ padding: "16px 24px", borderTop: "0.5px solid var(--border-table)", display: "flex", justifyContent: "flex-end", gap: 10 }}>
                      <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalBem(false); setErroModal(""); }}>Cancelar</OperationalButton>
                      {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
                      <OperationalButton data-arato-button="primary" style={btnV} onClick={salvarBem}>Salvar Bem</OperationalButton>
                    </div>
                  </div>
                </div>
              )}
            </div>
            );
          })()}

          {/* ══ COMBUSTÍVEIS & LUBRIFICANTES ══ */}
          {aba === "combustivel" && (() => {
            const combBase  = insumos.filter(i => i.categoria === "combustivel");
            const lubriBase = insumos.filter(i => i.categoria === "lubrificante");

            const combFiltr  = combBase.filter(i => {
              const matchSub  = filtroComb  === "todos" || i.subgrupo === filtroComb;
              const matchBusca = !buscaComb  || i.nome.toLowerCase().includes(buscaComb.toLowerCase());
              return matchSub && matchBusca;
            });
            const lubriFiltr = lubriBase.filter(i => {
              const matchSub  = filtroLubri === "todos" || i.subgrupo === filtroLubri;
              const matchBusca = !buscaLubri || i.nome.toLowerCase().includes(buscaLubri.toLowerCase());
              return matchSub && matchBusca;
            });

            const abrirModalComb = (cat: "combustivel"|"lubrificante", ins?: Insumo) => {
              setEditIns(ins ?? null);
              const defaultUnit = cat === "lubrificante" ? "L" : "L";
              setFIns(ins ? {
                nome: ins.nome, categoria: ins.categoria, subgrupo: ins.subgrupo ?? "",
                cultura_id: "", ncm: "", unidade: ins.unidade, fabricante: ins.fabricante ?? "",
                estoque: String(ins.estoque), estoque_minimo: String(ins.estoque_minimo),
                valor_unitario: String(ins.valor_unitario), lote: "", validade: "",
                deposito_id: ins.deposito_id ?? "", bomba_id: "", principio_ativo_id: "",
                numero_serie: "", foto_url: "",
              } : { nome: "", categoria: cat, subgrupo: "", cultura_id: "", ncm: "", unidade: defaultUnit as Insumo["unidade"], fabricante: "", estoque: "0", estoque_minimo: "0", valor_unitario: "0", lote: "", validade: "", deposito_id: "", bomba_id: "", principio_ativo_id: "", numero_serie: "", foto_url: "" });
              setFFazSaldo(""); setFDataSaldo(""); setModalIns(true);
            };

            const salvarCombLubri = async () => {
              if (!fIns.nome.trim()) { setErroModal("Preencha: Nome"); return; }
              if (faltaFazendaSaldo()) { setErroModal("Escolha a fazenda do saldo inicial (ou um depósito padrão)."); return; }
              setErroModal("");
              setSalvando(true);
              try {
                const payload: Omit<Insumo,"id"|"created_at"> = {
                  fazenda_id:     editIns ? (fazIdEff)! : fazendaDoItemNovo(),
                  nome:           fIns.nome.trim(),
                  categoria:      fIns.categoria,
                  subgrupo:       fIns.subgrupo || undefined,
                  unidade:        fIns.unidade,
                  fabricante:     fIns.fabricante || undefined,
                  estoque:        parseFloat(fIns.estoque)       || 0,
                  estoque_minimo: parseFloat(fIns.estoque_minimo)|| 0,
                  valor_unitario: parseFloat(fIns.valor_unitario)|| 0,
                  deposito_id:    fIns.deposito_id || undefined,
                  tipo:           "produto",
                };
                if (editIns) {
                  // Estoque não se altera pelo cadastro (só por Ajuste de Estoque): o valor do formulário pode estar
                  // desatualizado (achado 30/10/2026: salvar depois de estornar a NF recriou o saldo como "ajuste")
                  const semEstoque: Partial<typeof payload> = { ...payload };
                  delete semEstoque.estoque;
                  await atualizarInsumo(editIns.id, semEstoque);
                  setInsumos(x => x.map(r => r.id === editIns.id ? { ...r, ...semEstoque } : r));
                } else {
                  const n = await criarInsumo(payload);
                  await gravarDataSaldoInicial(n.id);
                  setInsumos(x => [...x, n].sort((a,b) => a.nome.localeCompare(b.nome)));
                }
                setModalIns(false);
              } catch (e: unknown) { setErroModal((e as {message?:string})?.message || JSON.stringify(e)); }
              finally { setSalvando(false); }
            };

            const SUBG_COMB  = ["Diesel S10","Diesel S500","Gasolina Comum","Gasolina Aditivada","Etanol","ARLA 32"];
            const SUBG_LUBRI = ["Óleo Motor","Óleo Hidráulico","Óleo Câmbio","Óleo Diferencial","Graxa","Fluido de Freio","Óleo 2T"];

            const SUB_ABAS_COMB = [
              { key: "bombas",       label: "Bombas & Tanques" },
              { key: "combustiveis", label: `Catálogo Combustíveis (${combBase.length})`  },
              { key: "lubrificantes",label: `Lubrificantes (${lubriBase.length})` },
            ] as const;

            return (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>

                {/* Sub-abas */}
                <div data-arato-tabs="true" style={{ display: "flex", gap: 0, background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                  {SUB_ABAS_COMB.map(a => (
                    <OperationalButton data-arato-tab-active={subAbaComb === (a.key)} data-arato-tab="true" data-arato-button="toggle" key={a.key} onClick={() => setSubAbaComb(a.key)}
                      style={{ flex: 1, padding: "11px 16px", border: "none", borderBottom: subAbaComb === a.key ? "2px solid #111111" : "2px solid transparent", background: "transparent", fontSize: 13, fontWeight: subAbaComb === a.key ? 600 : 400, color: subAbaComb === a.key ? "#111111" : "var(--text-2)", cursor: "pointer" }}>
                      {a.label}
                    </OperationalButton>
                  ))}
                </div>

                {/* ─── Bombas & Tanques ─── */}
                {subAbaComb === "bombas" && (
                  <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                    <OperationalFilters data-arato-filters="true" style={{ padding: "14px 18px", borderBottom: "0.5px solid var(--border-row)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                      <div style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 14 }}>Bombas de Combustível <span style={{ fontSize: 11, color: "#444", fontWeight: 400 }}>({bombas.length})</span></div>
                      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                        <OperationalButton data-arato-button="primary" style={btnV} onClick={() => abrirModalBomba()}>+ Nova Bomba</OperationalButton>
                      </div>
                    </OperationalFilters>
                    <OperationalGrid data-native-cadastro-grid="true" data-op-title="Bombas de Combustível" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                      <TH cols={["Nome / Localização", "Fazenda", "Combustível", "Capacidade (L)", "Estoque atual (L)", "% Cheio", "Controle", "Status", ""]} />
                      <tbody>
                        {bombas.length === 0 && <tr><td colSpan={9} style={{ padding: 32, textAlign: "center", color: "#444" }}>Nenhuma bomba cadastrada</td></tr>}
                        {bombas.slice().sort((a, b) => (fazendas.find(f => f.id === a.fazenda_id)?.nome ?? "").localeCompare(fazendas.find(f => f.id === b.fazenda_id)?.nome ?? "", "pt-BR") || a.nome.localeCompare(b.nome, "pt-BR")).map((b, i) => {
                          const pct = b.capacidade_l ? Math.round(b.estoque_atual_l / b.capacidade_l * 100) : null;
                          const corComb: Record<string, [string,string]> = { diesel_s10: ["#E6F1FB","#0C447C"], diesel_s500: ["#E6F1FB","#0D0D0D"], gasolina: ["#FAEEDA","#633806"], etanol: ["#E8E8E8","#0D0D0D"], arla: ["#FBF0D8","#7A5A12"] };
                          const [bg, cl] = corComb[b.combustivel] ?? ["#F1EFE8","var(--text-2)"];
                          return (
                            <tr key={b.id} style={{ borderBottom: i < bombas.length - 1 ? "0.5px solid var(--border-row)" : "none" }}>
                              <td style={{ padding: "10px 14px", color: "var(--text-1)", fontWeight: 600 }}>{b.nome}</td>
                              <td style={{ padding: "10px 14px", color: "var(--text-2)", fontSize: 12 }}>{fazendas.find(f => f.id === b.fazenda_id)?.nome ?? "—"}</td>
                              <td style={{ padding: "10px 14px", textAlign: "center" }}>{badge(b.combustivel.replace("_"," ").toUpperCase(), bg, cl)}</td>
                              <td style={{ padding: "10px 14px", textAlign: "center", color: "var(--text-1)" }}>{b.capacidade_l?.toLocaleString("pt-BR") ?? "—"}</td>
                              <td style={{ padding: "10px 14px", textAlign: "center", color: "var(--text-1)", fontWeight: 600 }}>{b.estoque_atual_l.toLocaleString("pt-BR")}</td>
                              <td style={{ padding: "10px 14px", textAlign: "center" }}>
                                {pct !== null ? (
                                  <div style={{ display: "flex", alignItems: "center", gap: 6, justifyContent: "center" }}>
                                    <div style={{ width: 60, height: 6, background: "var(--border-row)", borderRadius: 3, overflow: "hidden" }}>
                                      <div style={{ height: "100%", width: `${pct}%`, background: pct < 20 ? "#E24B4A" : pct < 40 ? "#EF9F27" : "#111111", borderRadius: 3 }} />
                                    </div>
                                    <span style={{ fontSize: 11, color: "var(--text-2)" }}>{pct}%</span>
                                  </div>
                                ) : "—"}
                              </td>
                              <td style={{ padding: "10px 14px", textAlign: "center" }}>{badge(b.consume_estoque !== false ? "Estoque" : "Posto externo", b.consume_estoque !== false ? "#E8E8E8" : "#FBF3E0", b.consume_estoque !== false ? "#0D0D0D" : "#7A5A12")}</td>
                              <td style={{ padding: "10px 14px", textAlign: "center" }}>{badge(b.ativa ? "Ativa" : "Inativa", b.ativa ? "#E8E8E8" : "#F1EFE8", b.ativa ? "#0D0D0D" : "var(--text-2)")}</td>
                              <td style={{ padding: "10px 14px", textAlign: "right" }}><NativeRowActions>
                                <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                                  <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => abrirModalBomba(b)}>Editar</OperationalButton>
                                  <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="danger" style={btnX} onClick={() => { if (confirm("Excluir bomba?")) excluirBomba(b.id).then(() => setBombas(x => x.filter(r => r.id !== b.id))).catch(() => alert("Esta bomba não pode ser excluída porque já tem abastecimentos ou movimentações. Para tirá-la de uso, clique em Editar e desmarque \"Bomba ativa\".")); }}>✕</OperationalButton>
                                </div>
                              </NativeRowActions></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </OperationalGrid>
                  </div>
                )}

                {/* ─── Catálogo Combustíveis ─── */}
                {subAbaComb === "combustiveis" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    <OperationalFilters data-arato-panel="true" data-arato-filters="true" style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, padding: "12px 16px", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                      <input style={{ ...inp, width: 200 }} placeholder="Buscar…" value={buscaComb} onChange={e => setBuscaComb(e.target.value)} />
                      <div style={{ display: "flex", gap: 6, flex: 1, flexWrap: "wrap" }}>
                        <OperationalButton data-arato-button="toggle" onClick={() => setFiltroComb("todos")} style={{ padding: "5px 12px", borderRadius: 20, border: "0.5px solid", borderColor: filtroComb === "todos" ? "#0C447C" : "var(--border-table)", background: filtroComb === "todos" ? "#E6F1FB" : "transparent", color: filtroComb === "todos" ? "#0C447C" : "#666", fontSize: 12, cursor: "pointer", fontWeight: filtroComb === "todos" ? 600 : 400 }}>Todos ({combBase.length})</OperationalButton>
                        {SUBG_COMB.filter(s => combBase.some(i => i.subgrupo === s)).map(s => (
                          <OperationalButton data-arato-button="toggle" key={s} onClick={() => setFiltroComb(s)} style={{ padding: "5px 12px", borderRadius: 20, border: "0.5px solid", borderColor: filtroComb === s ? "#0C447C" : "var(--border-table)", background: filtroComb === s ? "#E6F1FB" : "transparent", color: filtroComb === s ? "#0C447C" : "#666", fontSize: 12, cursor: "pointer", fontWeight: filtroComb === s ? 600 : 400 }}>
                            {s} ({combBase.filter(i => i.subgrupo === s).length})
                          </OperationalButton>
                        ))}
                      </div>
                      <OperationalButton data-arato-button="primary" style={btnV} onClick={() => abrirModalComb("combustivel")}>+ Novo Combustível</OperationalButton>
                    </OperationalFilters>
                    <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                      {combFiltr.length === 0 ? (
                        <div style={{ padding: 40, textAlign: "center", color: "#444", fontSize: 13 }}>Nenhum combustível cadastrado. Ex: Diesel S10, Gasolina, ARLA 32.</div>
                      ) : (
                        <OperationalGrid data-native-cadastro-grid="true" data-op-title="Combustíveis & Lubrificantes" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                          <TH cols={["Nome", "Tipo", "Unid.", "Estoque (L)", "Mín.", "Valor (R$/L)", "Total", ""]} />
                          <tbody>
                            {combFiltr.map((ins, i) => {
                              const abaixo = ins.estoque < ins.estoque_minimo;
                              return (
                                <tr key={ins.id} style={{ borderBottom: i < combFiltr.length - 1 ? "0.5px solid var(--border-row)" : "none", background: abaixo ? "#FFFAF5" : "transparent" }}>
                                  <td style={{ padding: "10px 14px", fontWeight: 600 }}>{ins.nome}</td>
                                  <td style={{ padding: "10px 14px", textAlign: "center" }}>{ins.subgrupo ? badge(ins.subgrupo, "#E6F1FB","#0C447C") : "—"}</td>
                                  <td style={{ padding: "10px 14px", textAlign: "center", fontSize: 12 }}>{ins.unidade}</td>
                                  <td style={{ padding: "10px 14px", textAlign: "right", fontWeight: 600, color: abaixo ? "#E24B4A" : "var(--text-1)" }}>
                                    {ins.estoque.toLocaleString("pt-BR",{maximumFractionDigits:1})}
                                    {abaixo && <span style={{ marginLeft:5,fontSize:9,background:"#FCEBEB",color:"#791F1F",padding:"1px 5px",borderRadius:6 }}>⚠ baixo</span>}
                                  </td>
                                  <td style={{ padding: "10px 14px", textAlign: "right", fontSize: 12 }}>{ins.estoque_minimo.toLocaleString("pt-BR",{maximumFractionDigits:1})}</td>
                                  <td style={{ padding: "10px 14px", textAlign: "right", fontSize: 12 }}>{ins.valor_unitario.toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}</td>
                                  <td style={{ padding: "10px 14px", textAlign: "right", fontWeight: 700, fontSize: 12 }}>{(ins.estoque*ins.valor_unitario).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}</td>
                                  <td style={{ padding: "10px 14px", textAlign: "right" }}><NativeRowActions>
                                    <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                                      <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => abrirModalComb("combustivel", ins)}>Editar</OperationalButton>
                                      <OperationalButton data-arato-button="secondary" style={btnE} title={ins.ativo === false ? "Voltar a aparecer nos seletores" : "Esconder dos seletores (NF, pedido, lavoura); histórico e Kardex continuam"} onClick={async () => { const novo = ins.ativo === false; try { await atualizarInsumo(ins.id, { ativo: novo }); setInsumos(x => x.map(r => r.id === ins.id ? { ...r, ativo: novo } : r)); } catch (e) { alert((e as { message?: string })?.message || "Falha ao alterar. A coluna ativo existe no banco? (Seção 337)"); } }}>{ins.ativo === false ? "Reativar" : "Desativar"}</OperationalButton>
                                  <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="danger" style={btnX} onClick={() => { if (confirm(`Excluir "${ins.nome}"?`)) excluirInsumo(ins.id).then(() => setInsumos(x => x.filter(r => r.id !== ins.id))); }}>✕</OperationalButton>
                                    </div>
                                  </NativeRowActions></td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </OperationalGrid>
                      )}
                    </div>
                  </div>
                )}

                {/* ─── Lubrificantes ─── */}
                {subAbaComb === "lubrificantes" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    <OperationalFilters data-arato-panel="true" data-arato-filters="true" style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, padding: "12px 16px", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                      <input style={{ ...inp, width: 200 }} placeholder="Buscar…" value={buscaLubri} onChange={e => setBuscaLubri(e.target.value)} />
                      <div style={{ display: "flex", gap: 6, flex: 1, flexWrap: "wrap" }}>
                        <OperationalButton data-arato-button="toggle" onClick={() => setFiltroLubri("todos")} style={{ padding: "5px 12px", borderRadius: 20, border: "0.5px solid", borderColor: filtroLubri === "todos" ? "#7A4300" : "var(--border-table)", background: filtroLubri === "todos" ? "#FEF3E2" : "transparent", color: filtroLubri === "todos" ? "#7A4300" : "#666", fontSize: 12, cursor: "pointer", fontWeight: filtroLubri === "todos" ? 600 : 400 }}>Todos ({lubriBase.length})</OperationalButton>
                        {SUBG_LUBRI.filter(s => lubriBase.some(i => i.subgrupo === s)).map(s => (
                          <OperationalButton data-arato-button="toggle" key={s} onClick={() => setFiltroLubri(s)} style={{ padding: "5px 12px", borderRadius: 20, border: "0.5px solid", borderColor: filtroLubri === s ? "#7A4300" : "var(--border-table)", background: filtroLubri === s ? "#FEF3E2" : "transparent", color: filtroLubri === s ? "#7A4300" : "#666", fontSize: 12, cursor: "pointer", fontWeight: filtroLubri === s ? 600 : 400 }}>
                            {s} ({lubriBase.filter(i => i.subgrupo === s).length})
                          </OperationalButton>
                        ))}
                      </div>
                      <OperationalButton data-arato-button="primary" style={btnV} onClick={() => abrirModalComb("lubrificante")}>+ Novo Lubrificante</OperationalButton>
                    </OperationalFilters>
                    <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                      {lubriFiltr.length === 0 ? (
                        <div style={{ padding: 40, textAlign: "center", color: "#444", fontSize: 13 }}>Nenhum lubrificante cadastrado. Ex: Óleo Motor, Óleo Hidráulico, Graxa.</div>
                      ) : (
                        <OperationalGrid data-native-cadastro-grid="true" data-op-title="Combustíveis & Lubrificantes" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                          <TH cols={["Nome / Fabricante", "Tipo", "Unid.", "Estoque", "Mín.", "Valor Unit.", "Total", ""]} />
                          <tbody>
                            {lubriFiltr.map((ins, i) => {
                              const abaixo = ins.estoque < ins.estoque_minimo;
                              return (
                                <tr key={ins.id} style={{ borderBottom: i < lubriFiltr.length - 1 ? "0.5px solid var(--border-row)" : "none", background: abaixo ? "#FFFAF5" : "transparent" }}>
                                  <td style={{ padding: "10px 14px" }}>
                                    <div style={{ fontWeight: 600 }}>{ins.nome}</div>
                                    {ins.fabricante && <div style={{ fontSize: 11, color: "var(--text-2)" }}>{ins.fabricante}</div>}
                                  </td>
                                  <td style={{ padding: "10px 14px", textAlign: "center" }}>{ins.subgrupo ? badge(ins.subgrupo, "#FEF3E2","#7A4300") : "—"}</td>
                                  <td style={{ padding: "10px 14px", textAlign: "center", fontSize: 12 }}>{ins.unidade}</td>
                                  <td style={{ padding: "10px 14px", textAlign: "right", fontWeight: 600, color: abaixo ? "#E24B4A" : "var(--text-1)" }}>
                                    {ins.estoque.toLocaleString("pt-BR",{maximumFractionDigits:2})}
                                    {abaixo && <span style={{ marginLeft:5,fontSize:9,background:"#FCEBEB",color:"#791F1F",padding:"1px 5px",borderRadius:6 }}>⚠ baixo</span>}
                                  </td>
                                  <td style={{ padding: "10px 14px", textAlign: "right", fontSize: 12 }}>{ins.estoque_minimo.toLocaleString("pt-BR",{maximumFractionDigits:2})}</td>
                                  <td style={{ padding: "10px 14px", textAlign: "right", fontSize: 12 }}>{ins.valor_unitario.toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}</td>
                                  <td style={{ padding: "10px 14px", textAlign: "right", fontWeight: 700, fontSize: 12 }}>{(ins.estoque*ins.valor_unitario).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}</td>
                                  <td style={{ padding: "10px 14px", textAlign: "right" }}><NativeRowActions>
                                    <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                                      <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => abrirModalComb("lubrificante", ins)}>Editar</OperationalButton>
                                      <OperationalButton data-arato-button="secondary" style={btnE} title={ins.ativo === false ? "Voltar a aparecer nos seletores" : "Esconder dos seletores (NF, pedido, lavoura); histórico e Kardex continuam"} onClick={async () => { const novo = ins.ativo === false; try { await atualizarInsumo(ins.id, { ativo: novo }); setInsumos(x => x.map(r => r.id === ins.id ? { ...r, ativo: novo } : r)); } catch (e) { alert((e as { message?: string })?.message || "Falha ao alterar. A coluna ativo existe no banco? (Seção 337)"); } }}>{ins.ativo === false ? "Reativar" : "Desativar"}</OperationalButton>
                                  <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="danger" style={btnX} onClick={() => { if (confirm(`Excluir "${ins.nome}"?`)) excluirInsumo(ins.id).then(() => setInsumos(x => x.filter(r => r.id !== ins.id))); }}>✕</OperationalButton>
                                    </div>
                                  </NativeRowActions></td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </OperationalGrid>
                      )}
                    </div>
                  </div>
                )}

                {/* Modal Combustível / Lubrificante */}
                {modalIns && (fIns.categoria === "combustivel" || fIns.categoria === "lubrificante") && (() => {
                  const isLubri = fIns.categoria === "lubrificante";
                  const sugestoes = isLubri ? SUBG_LUBRI : SUBG_COMB;
                  return (
                    <Modal titulo={editIns ? `Editar: ${editIns.nome}` : isLubri ? "Novo Lubrificante" : "Novo Combustível"} onClose={() => setModalIns(false)} width={680}>
                      <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                        <div>
                          <label data-arato-label="true" style={lbl}>Nome *</label>
                          <input style={inp} placeholder={isLubri ? "Ex: Shell Helix HX7 15W40" : "Ex: Diesel S10"} value={fIns.nome} onChange={e => setFIns(p => ({ ...p, nome: e.target.value }))} />
                        </div>
                        <div>
                          <label data-arato-label="true" style={lbl}>{isLubri ? "Tipo" : "Tipo de Combustível"}</label>
                          <input list={`subg-comb-list-${fIns.categoria}`} style={inp} placeholder={`Ex: ${sugestoes[0]}`} value={fIns.subgrupo} onChange={e => setFIns(p => ({ ...p, subgrupo: e.target.value }))} />
                          <datalist id={`subg-comb-list-${fIns.categoria}`}>{sugestoes.map(s => <option key={s} value={s} />)}</datalist>
                        </div>
                        {isLubri && (
                          <div>
                            <label data-arato-label="true" style={lbl}>Fabricante / Marca</label>
                            <input style={inp} placeholder="Ex: Shell, Mobil, Castrol" value={fIns.fabricante} onChange={e => setFIns(p => ({ ...p, fabricante: e.target.value }))} />
                          </div>
                        )}
                        <div>
                          <label data-arato-label="true" style={lbl}>Unidade</label>
                          <SelectField style={inp} value={fIns.unidade} onChange={e => setFIns(p => ({ ...p, unidade: e.target.value as Insumo["unidade"] }))}>
                            <OpcoesUnidade base={[["L", "L (litros)"], ["kg", "kg (graxas em kg)"], ["un", "un (galões/latas)"]]} atual={fIns.unidade} />
                          </SelectField>
                        </div>
                        <div>
                          <label data-arato-label="true" style={lbl}>Estoque atual ({fIns.unidade})</label>
                          {editIns ? (
                            <div style={{ padding: "8px 10px", background: "var(--bg-page)", borderRadius: 7, border: "0.5px solid var(--border)", fontSize: 13, color: "var(--text-3)" }}>
                              {fIns.estoque} {fIns.unidade} — altere via Ajuste de Estoque
                            </div>
                          ) : (
                            <InputMonetario style={inp} value={fIns.estoque} onChange={v => setFIns(p => ({ ...p, estoque: String(v) }))} />
                          )}
                        </div>
                        {campoFazendaSaldo()}
                        <div>
                          <label data-arato-label="true" style={lbl}>Estoque mínimo (alerta)</label>
                          <InputMonetario style={inp} value={fIns.estoque_minimo} onChange={v => setFIns(p => ({ ...p, estoque_minimo: String(v) }))} />
                        </div>
                        <div>
                          <label data-arato-label="true" style={lbl}>Valor unitário (R$/{fIns.unidade})</label>
                          <InputMonetario style={inp} value={fIns.valor_unitario} onChange={v => setFIns(p => ({ ...p, valor_unitario: String(v) }))} />
                        </div>
                        <div>
                          <label data-arato-label="true" style={lbl}>Depósito padrão</label>
                          <SelectBusca style={inp} value={fIns.deposito_id} onChange={v => setFIns(p => ({ ...p, deposito_id: v }))}
                            placeholder="— Selecione —" options={depositos.filter(d => d.ativo).map(d => ({ value: d.id, label: rotuloDeposito(d) }))} />
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 20 }}>
                        <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalIns(false); setErroModal(""); }}>Cancelar</OperationalButton>
                        {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
                        <OperationalButton data-arato-button="primary" style={{ ...btnV, opacity: salvando ? 0.5 : 1 }} disabled={salvando} onClick={salvarCombLubri}>
                          {salvando ? "Salvando…" : "Salvar"}
                        </OperationalButton>
                      </div>
                    </Modal>
                  );
                })()}

              </div>
            );
          })()}

          {/* ══ GRUPOS DE INSUMOS ══ */}
          {aba === "grupos_insumo" && (
            <div style={{ display: "flex", gap: 16 }}>
              {/* Grupos */}
              <div style={{ flex: 1, background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                <div style={{ padding: "14px 18px", borderBottom: "0.5px solid var(--border-row)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <div style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 14 }}>Grupos de Insumos</div>
                    <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>Sementes · Fertilizantes · Defensivos · Inoculantes · Combustíveis…</div>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <OperationalButton data-arato-button="secondary" style={{ ...btnE, fontSize: 12 }} disabled={seedingGrupos} onClick={async () => {
                      if (!confirm("Isso apagará todos os grupos e subgrupos existentes e carregará os padrões do sistema. Confirmar?")) return;
                      setSeedingGrupos(true);
                      try {
                        // Remove todos os existentes e re-seed
                        for (const g of gruposInsumo) await excluirGrupoInsumo(g.id);
                        await seederGruposInsumo((fazIdEff)!);
                        const [gs, ss] = await Promise.all([listarGruposInsumo((fazIdEff)!), listarSubgruposInsumo((fazIdEff)!)]);
                        setGruposInsumo(gs);
                        setSubgruposInsumo(ss);
                      } catch (e) { alert((e as {message?:string})?.message || JSON.stringify(e)); }
                      finally { setSeedingGrupos(false); }
                    }}>{seedingGrupos ? "Carregando…" : "↺ Restaurar padrões"}</OperationalButton>
                    <OperationalButton data-arato-button="primary" style={btnV} onClick={() => { setEditGrupoIns(null); setFGrupoIns({ nome: "", cor: "#111111" }); setModalGrupoIns(true); }}>+ Novo Grupo</OperationalButton>
                  </div>
                </div>
                <OperationalGrid data-native-cadastro-grid="true" data-op-title="Grupos de Insumos" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                  <TH cols={["Cor", "Nome", ""]} />
                  <tbody>
                    {seedingGrupos && <tr><td colSpan={3} style={{ padding: 24, textAlign: "center", color: "#111111", fontSize: 12 }}>Carregando grupos padrão…</td></tr>}
                    {!seedingGrupos && gruposInsumo.length === 0 && <tr><td colSpan={3} style={{ padding: 24, textAlign: "center", color: "#444", fontSize: 12 }}>Nenhum grupo cadastrado</td></tr>}
                    {gruposInsumo.map((g, i) => (
                      <tr key={g.id} style={{ borderBottom: i < gruposInsumo.length - 1 ? "0.5px solid var(--border-row)" : "none" }}>
                        <td style={{ padding: "10px 14px", width: 40 }}><div style={{ width: 18, height: 18, borderRadius: 4, background: g.cor ?? "#666" }} /></td>
                        <td style={{ padding: "10px 14px", color: "var(--text-1)", fontWeight: 600 }}>{g.nome}</td>
                        <td style={{ padding: "10px 14px", textAlign: "right" }}><NativeRowActions>
                          <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                            <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => { setEditGrupoIns(g); setFGrupoIns({ nome: g.nome, cor: g.cor ?? "#111111" }); setModalGrupoIns(true); }}>Editar</OperationalButton>
                            <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="danger" style={btnX} onClick={() => { if (confirm("Excluir grupo?")) excluirGrupoInsumo(g.id).then(() => setGruposInsumo(x => x.filter(r => r.id !== g.id))); }}>✕</OperationalButton>
                          </div>
                        </NativeRowActions></td>
                      </tr>
                    ))}
                  </tbody>
                </OperationalGrid>
              </div>
              {/* Subgrupos */}
              <div style={{ flex: 1, background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                <div style={{ padding: "14px 18px", borderBottom: "0.5px solid var(--border-row)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <div style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 14 }}>Subgrupos de Insumos</div>
                    <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>Ex: Herbicidas, Fungicidas, NPK, Micronutrientes</div>
                  </div>
                  <OperationalButton data-arato-button="primary" style={btnV} onClick={() => { setEditSubgIns(null); setFSubgIns({ nome: "", grupo_id: gruposInsumo[0]?.id ?? "" }); setModalSubgIns(true); }}>+ Novo Subgrupo</OperationalButton>
                </div>
                <div style={{ overflowY: "auto", maxHeight: 520 }}>
                  {subgruposInsumo.length === 0 && !seedingGrupos && (
                    <div style={{ padding: 24, textAlign: "center", color: "#444", fontSize: 12 }}>Nenhum subgrupo cadastrado</div>
                  )}
                  {gruposInsumo.map(g => {
                    const subs = subgruposInsumo.filter(s => s.grupo_id === g.id);
                    if (subs.length === 0) return null;
                    return (
                      <div key={g.id}>
                        <div style={{ padding: "7px 14px", background: "var(--bg-page)", borderBottom: "0.5px solid var(--border-row)", display: "flex", alignItems: "center", gap: 8 }}>
                          <div style={{ width: 10, height: 10, borderRadius: 3, background: g.cor ?? "#666", flexShrink: 0 }} />
                          <span style={{ fontSize: 11, fontWeight: 700, color: "var(--text-1)", textTransform: "uppercase", letterSpacing: "0.04em" }}>{g.nome}</span>
                          <span style={{ fontSize: 11, color: "var(--text-3)", marginLeft: "auto" }}>{subs.length}</span>
                        </div>
                        {subs.map((s, i) => (
                          <div key={s.id} style={{ display: "flex", alignItems: "center", padding: "8px 14px 8px 32px", borderBottom: i < subs.length - 1 ? "0.5px solid #F0F3F8" : "0.5px solid var(--border-row)" }}>
                            <span style={{ flex: 1, fontSize: 13, color: "var(--text-1)" }}>{s.nome}</span>
                            <div style={{ display: "flex", gap: 6 }}>
                              <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => { setEditSubgIns(s); setFSubgIns({ nome: s.nome, grupo_id: s.grupo_id }); setModalSubgIns(true); }}>Editar</OperationalButton>
                              <OperationalButton data-arato-button="danger" style={btnX} onClick={() => { if (confirm("Excluir subgrupo?")) excluirSubgrupoInsumo(s.id).then(() => setSubgruposInsumo(x => x.filter(r => r.id !== s.id))); }}>✕</OperationalButton>
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ══ TABELAS AUXILIARES (oculto da nav — acessível via URL direta) ══ */}
          {(aba as string) === "auxiliares" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

              {/* Sub-abas */}
              <div data-arato-tabs="true" style={{ display: "flex", gap: 0, background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 8, overflow: "hidden", width: "fit-content" }}>
                {([
                  { key: "grupos_insumo", label: "Grupos de Insumos" },
                  { key: "tipos_pessoa",  label: "Tipos de Pessoa"   },
                  { key: "centros_custo", label: "Centros de Custo"  },
                  { key: "categorias",    label: "Categorias Financeiras" },
                ] as { key: SubAbaAux; label: string }[]).map(s => (
                  <OperationalButton data-arato-tab-active={subAbaAux === (s.key)} data-arato-tab="true" data-arato-button="toggle" key={s.key} onClick={() => setSubAbaAux(s.key)} style={{
                    padding: "8px 18px", border: "none",
                    background: subAbaAux === s.key ? "#111111" : "transparent",
                    color: subAbaAux === s.key ? "#fff" : "#666",
                    fontWeight: subAbaAux === s.key ? 600 : 400,
                    cursor: "pointer", fontSize: 13, whiteSpace: "nowrap",
                  }}>
                    {s.label}
                  </OperationalButton>
                ))}
              </div>

              {/* ── Grupos de Insumos ── */}
              {subAbaAux === "grupos_insumo" && (
                <div style={{ display: "flex", gap: 16 }}>
                  {/* Grupos */}
                  <div style={{ flex: 1, background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                    <div style={{ padding: "14px 18px", borderBottom: "0.5px solid var(--border-row)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <div>
                        <div style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 14 }}>Grupos</div>
                        <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>Ex: Sementes, Fertilizantes, Defensivos, Produtos Agrícolas</div>
                      </div>
                      <OperationalButton data-arato-button="primary" style={btnV} onClick={() => { setEditGrupoIns(null); setFGrupoIns({ nome: "", cor: "#111111" }); setModalGrupoIns(true); }}>+ Novo</OperationalButton>
                    </div>
                    <OperationalGrid data-native-cadastro-grid="true" data-op-title="Grupos" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                      <TH cols={["Cor", "Nome", ""]} />
                      <tbody>
                        {gruposInsumo.length === 0 && <tr><td colSpan={3} style={{ padding: 24, textAlign: "center", color: "#444", fontSize: 12 }}>Nenhum grupo cadastrado</td></tr>}
                        {gruposInsumo.map((g, i) => (
                          <tr key={g.id} style={{ borderBottom: i < gruposInsumo.length - 1 ? "0.5px solid var(--border-row)" : "none" }}>
                            <td style={{ padding: "10px 14px", width: 40 }}>
                              <div style={{ width: 18, height: 18, borderRadius: 4, background: g.cor ?? "#666" }} />
                            </td>
                            <td style={{ padding: "10px 14px", color: "var(--text-1)", fontWeight: 600 }}>{g.nome}</td>
                            <td style={{ padding: "10px 14px", textAlign: "right" }}><NativeRowActions>
                              <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                                <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => { setEditGrupoIns(g); setFGrupoIns({ nome: g.nome, cor: g.cor ?? "#111111" }); setModalGrupoIns(true); }}>Editar</OperationalButton>
                                <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="danger" style={btnX} onClick={() => { if (confirm("Excluir grupo?")) excluirGrupoInsumo(g.id).then(() => setGruposInsumo(x => x.filter(r => r.id !== g.id))); }}>✕</OperationalButton>
                              </div>
                            </NativeRowActions></td>
                          </tr>
                        ))}
                      </tbody>
                    </OperationalGrid>
                  </div>

                  {/* Subgrupos */}
                  <div style={{ flex: 1, background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                    <div style={{ padding: "14px 18px", borderBottom: "0.5px solid var(--border-row)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <div>
                        <div style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 14 }}>Subgrupos</div>
                        <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>Ex: Herbicidas, Fungicidas, NPK, Micronutrientes</div>
                      </div>
                      <OperationalButton data-arato-button="primary" style={btnV} onClick={() => { setEditSubgIns(null); setFSubgIns({ nome: "", grupo_id: gruposInsumo[0]?.id ?? "" }); setModalSubgIns(true); }}>+ Novo</OperationalButton>
                    </div>
                    <OperationalGrid data-native-cadastro-grid="true" data-op-title="Subgrupos" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                      <TH cols={["Nome", "Grupo", ""]} />
                      <tbody>
                        {subgruposInsumo.length === 0 && <tr><td colSpan={3} style={{ padding: 24, textAlign: "center", color: "#444", fontSize: 12 }}>Nenhum subgrupo cadastrado</td></tr>}
                        {subgruposInsumo.map((s, i) => {
                          const g = gruposInsumo.find(x => x.id === s.grupo_id);
                          return (
                            <tr key={s.id} style={{ borderBottom: i < subgruposInsumo.length - 1 ? "0.5px solid var(--border-row)" : "none" }}>
                              <td style={{ padding: "10px 14px", color: "var(--text-1)", fontWeight: 600 }}>{s.nome}</td>
                              <td style={{ padding: "10px 14px" }}>
                                {g && <span style={{ fontSize: 11, background: g.cor ?? "#E8E8E8", color: "#0D0D0D", padding: "2px 8px", borderRadius: 8 }}>{g.nome}</span>}
                              </td>
                              <td style={{ padding: "10px 14px", textAlign: "right" }}><NativeRowActions>
                                <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                                  <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => { setEditSubgIns(s); setFSubgIns({ nome: s.nome, grupo_id: s.grupo_id }); setModalSubgIns(true); }}>Editar</OperationalButton>
                                  <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="danger" style={btnX} onClick={() => { if (confirm("Excluir subgrupo?")) excluirSubgrupoInsumo(s.id).then(() => setSubgruposInsumo(x => x.filter(r => r.id !== s.id))); }}>✕</OperationalButton>
                                </div>
                              </NativeRowActions></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </OperationalGrid>
                  </div>
                </div>
              )}

              {/* ── Tipos de Pessoa ── */}
              {subAbaAux === "tipos_pessoa" && (
                <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                  <div style={{ padding: "14px 18px", borderBottom: "0.5px solid var(--border-row)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <div style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 14 }}>Tipos de Pessoa</div>
                      <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>Ex: Cliente, Fornecedor, Transportador, Prestador de Serviço, Banco, Instituição Financeira, Produtor</div>
                    </div>
                    <OperationalButton data-arato-button="primary" style={btnV} onClick={() => { setEditTipoPes(null); setFTipoPes({ nome: "", descricao: "" }); setModalTipoPes(true); }}>+ Novo Tipo</OperationalButton>
                  </div>
                  <OperationalGrid data-native-cadastro-grid="true" data-op-title="Tipos de Pessoa" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                    <TH cols={["Nome", "Descrição", ""]} />
                    <tbody>
                      {tiposPessoa.length === 0 && <tr><td colSpan={3} style={{ padding: 32, textAlign: "center", color: "#444" }}>Nenhum tipo cadastrado</td></tr>}
                      {tiposPessoa.map((t, i) => (
                        <tr key={t.id} style={{ borderBottom: i < tiposPessoa.length - 1 ? "0.5px solid var(--border-row)" : "none" }}>
                          <td style={{ padding: "10px 14px", color: "var(--text-1)", fontWeight: 600 }}>{t.nome}</td>
                          <td style={{ padding: "10px 14px", color: "var(--text-1)", fontSize: 12 }}>{t.descricao || "—"}</td>
                          <td style={{ padding: "10px 14px", textAlign: "right" }}><NativeRowActions>
                            <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                              <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => { setEditTipoPes(t); setFTipoPes({ nome: t.nome, descricao: t.descricao ?? "" }); setModalTipoPes(true); }}>Editar</OperationalButton>
                              <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="toggle" style={btnX} onClick={() => { if (confirm("Excluir tipo?")) excluirTipoPessoa(t.id).then(() => setTiposPessoa(x => x.filter(r => r.id !== t.id))); }}>✕</OperationalButton>
                            </div>
                          </NativeRowActions></td>
                        </tr>
                      ))}
                    </tbody>
                  </OperationalGrid>
                </div>
              )}

              {/* ── Centros de Custo ── */}
              {subAbaAux === "centros_custo" && (
                <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                  <div style={{ padding: "14px 18px", borderBottom: "0.5px solid var(--border-row)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <div style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 14 }}>Centros de Custo</div>
                      <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>Estrutura hierárquica para rateio de receitas e despesas por área, safra ou atividade</div>
                    </div>
                    <OperationalButton data-arato-button="primary" style={btnV} onClick={() => { setEditCC(null); setFCC({ fazenda_id: fazIdEff || "", codigo: "", nome: "", tipo: "despesa", parent_id: "", manutencao_maquinas: false }); setModalCC(true); }}>+ Novo</OperationalButton>
                  </div>
                  <OperationalGrid data-native-cadastro-grid="true" data-op-title="Centros de Custo" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                    <TH cols={["Código", "Nome", "Tipo", "Centro Pai", ""]} />
                    <tbody>
                      {centrosCusto.length === 0 && <tr><td colSpan={5} style={{ padding: 32, textAlign: "center", color: "#444" }}>Nenhum centro de custo cadastrado</td></tr>}
                      {centrosCusto.map((c, i) => {
                        const pai = centrosCusto.find(x => x.id === c.parent_id);
                        const corTipo: Record<string, [string,string]> = {
                          receita: ["#E8E8E8","#0D0D0D"],
                          despesa: ["#FCEBEB","#791F1F"],
                          neutro:  ["#F1EFE8","#666"],
                        };
                        const [bg, cl] = corTipo[c.tipo] ?? ["#F1EFE8","#666"];
                        return (
                          <tr key={c.id} style={{ borderBottom: i < centrosCusto.length - 1 ? "0.5px solid var(--border-row)" : "none" }}>
                            <td style={{ padding: "10px 14px", color: "var(--text-1)", fontSize: 12, whiteSpace: "nowrap" }}>{c.codigo || "—"}</td>
                            <td style={{ padding: "10px 14px", color: "var(--text-1)", fontWeight: 600 }}>{c.nome}</td>
                            <td style={{ padding: "10px 14px", textAlign: "center" }}>{badge(c.tipo, bg, cl)}</td>
                            <td style={{ padding: "10px 14px", fontSize: 12, color: "var(--text-1)" }}>{pai?.nome || "—"}</td>
                            <td style={{ padding: "10px 14px", textAlign: "right" }}><NativeRowActions>
                              <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                                <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => { setEditCC(c); setFCC({ fazenda_id: c.fazenda_id, codigo: c.codigo ?? "", nome: c.nome, tipo: c.tipo, parent_id: c.parent_id ?? "", manutencao_maquinas: c.manutencao_maquinas ?? false }); setModalCC(true); }}>Editar</OperationalButton>
                                <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="danger" style={btnX} onClick={() => { if (confirm("Excluir?")) excluirCentroCusto(c.id).then(() => setCentrosCusto(x => x.filter(r => r.id !== c.id))); }}>✕</OperationalButton>
                              </div>
                            </NativeRowActions></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </OperationalGrid>
                </div>
              )}

              {/* ── Categorias de Lançamento ── */}
              {subAbaAux === "categorias" && (
                <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                  <div style={{ padding: "14px 18px", borderBottom: "0.5px solid var(--border-row)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <div style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 14 }}>Categorias Financeiras</div>
                      <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>Categorias usadas em Contas a Pagar, Contas a Receber e Fluxo de Caixa</div>
                    </div>
                    <OperationalButton data-arato-button="primary" style={btnV} onClick={() => { setEditCatLanc(null); setFCatLanc({ nome: "", tipo: "ambos" }); setModalCatLanc(true); }}>+ Nova Categoria</OperationalButton>
                  </div>
                  <OperationalGrid data-native-cadastro-grid="true" data-op-title="Categorias Financeiras" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                    <TH cols={["Nome", "Uso", ""]} />
                    <tbody>
                      {categoriasLanc.length === 0 && <tr><td colSpan={3} style={{ padding: 32, textAlign: "center", color: "#444" }}>Nenhuma categoria cadastrada</td></tr>}
                      {categoriasLanc.map((c, i) => {
                        const corTipo: Record<string,[string,string]> = {
                          pagar:   ["#FCEBEB","#791F1F"],
                          receber: ["#E8E8E8","#0D0D0D"],
                          ambos:   ["#E6F1FB","#0C447C"],
                        };
                        const [bg, cl] = corTipo[c.tipo] ?? ["#F1EFE8","#666"];
                        const labelTipo = { pagar: "CP — A Pagar", receber: "CR — A Receber", ambos: "CP e CR" }[c.tipo];
                        return (
                          <tr key={c.id} style={{ borderBottom: i < categoriasLanc.length - 1 ? "0.5px solid var(--border-row)" : "none" }}>
                            <td style={{ padding: "10px 14px", color: "var(--text-1)", fontWeight: 600 }}>{c.nome}</td>
                            <td style={{ padding: "10px 14px", textAlign: "center" }}>{badge(labelTipo ?? c.tipo, bg, cl)}</td>
                            <td style={{ padding: "10px 14px", textAlign: "right" }}><NativeRowActions>
                              <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                                <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => { setEditCatLanc(c); setFCatLanc({ nome: c.nome, tipo: c.tipo }); setModalCatLanc(true); }}>Editar</OperationalButton>
                                <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="danger" style={btnX} onClick={() => { if (confirm("Excluir?")) excluirCategoriaLancamento(c.id).then(() => setCategoriasLanc(x => x.filter(r => r.id !== c.id))); }}>✕</OperationalButton>
                              </div>
                            </NativeRowActions></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </OperationalGrid>
                </div>
              )}
            </div>
          )}

          {/* ══ CENTROS DE CUSTO (aba dedicada) ══ */}
          {aba === "centros_custo" && (
            <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
              <div style={{ padding: "14px 18px", borderBottom: "0.5px solid var(--border-row)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <div>
                  <div style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 14 }}>Centros de Custo</div>
                  <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>Estrutura hierárquica para rateio de receitas e despesas por área, safra ou atividade</div>
                </div>
                <OperationalButton data-arato-button="primary" style={btnV} onClick={() => { setEditCC(null); setFCC({ fazenda_id: fazIdEff || "", codigo: "", nome: "", tipo: "despesa", parent_id: "", manutencao_maquinas: false }); setModalCC(true); }}>+ Novo</OperationalButton>
              </div>
              <OperationalGrid data-native-cadastro-grid="true" data-op-title="Centros de Custo" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                <TH cols={["Código", "Nome", "Tipo", "Centro Pai", "Fazenda", ""]} />
                <tbody>
                  {(() => {
                    const lista = centrosCusto;
                    if (lista.length === 0) return <tr><td colSpan={6} style={{ padding: 32, textAlign: "center", color: "#444" }}>Nenhum centro de custo cadastrado</td></tr>;
                    return lista.map((c, i) => {
                      const pai = centrosCusto.find(x => x.id === c.parent_id);
                      const fazNome = fazendas.find(f => f.id === c.fazenda_id)?.nome ?? "—";
                      const corTipo: Record<string, [string,string]> = {
                        receita: ["#E8E8E8","#0D0D0D"],
                        despesa: ["#FCEBEB","#791F1F"],
                        neutro:  ["#F1EFE8","#666"],
                      };
                      const [bg, cl] = corTipo[c.tipo] ?? ["#F1EFE8","#666"];
                      return (
                        <tr key={c.id} style={{ borderBottom: i < lista.length - 1 ? "0.5px solid var(--border-row)" : "none" }}>
                          <td style={{ padding: "10px 14px", fontSize: 12, color: "var(--text-1)", whiteSpace: "nowrap" }}>{c.codigo || "—"}</td>
                          <td style={{ padding: "10px 14px", color: "var(--text-1)", fontWeight: 600 }}>{c.nome}</td>
                          <td style={{ padding: "10px 14px", textAlign: "center" }}>{badge(c.tipo, bg, cl)}</td>
                          <td style={{ padding: "10px 14px", fontSize: 12, color: "var(--text-1)" }}>{pai?.nome || "—"}</td>
                          <td style={{ padding: "10px 14px", fontSize: 12, color: "var(--text-2)" }}>{fazNome}</td>
                          <td style={{ padding: "10px 14px", textAlign: "right" }}><NativeRowActions>
                            <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                              <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => { setEditCC(c); setFCC({ fazenda_id: c.fazenda_id, codigo: c.codigo ?? "", nome: c.nome, tipo: c.tipo, parent_id: c.parent_id ?? "", manutencao_maquinas: c.manutencao_maquinas ?? false }); setModalCC(true); }}>Editar</OperationalButton>
                              <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="danger" style={btnX} onClick={() => { if (confirm("Excluir?")) excluirCentroCusto(c.id).then(() => setCentrosCusto(x => x.filter(r => r.id !== c.id))); }}>✕</OperationalButton>
                            </div>
                          </NativeRowActions></td>
                        </tr>
                      );
                    });
                  })()}
                </tbody>
              </OperationalGrid>
            </div>
          )}

          {/* ══ OPERAÇÕES GERENCIAIS / PLANO DE CONTAS ══ */}
          {aba === "operacoes_gerenciais" && (
            <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
              <div style={{ padding: "14px 18px", borderBottom: "0.5px solid var(--border-row)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <div style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 14 }}>Operações Gerenciais — Plano de Contas</div>
                  <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>Classificação hierárquica de receitas e despesas com configurações fiscal, estoque e financeiro</div>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <OperationalButton data-arato-button="secondary"
                    style={{ padding: "8px 16px", border: "0.5px solid #C9921B", borderRadius: 8, background: "#FBF3E0", color: "#7A5A10", fontWeight: 600, cursor: seedingOpGer ? "not-allowed" : "pointer", fontSize: 13, opacity: seedingOpGer ? 0.6 : 1 }}
                    disabled={seedingOpGer}
                    onClick={async () => {
                      if (!confirm("Completar as operações gerenciais do cliente com o plano padrão? Só entram as classificações que ainda não existem — nada é apagado nem alterado.")) return;
                      setSeedingOpGer(true);
                      try {
                        const { inseridos } = await seedOperacoesGerenciais((fazIdEff)!);
                        const lista = await listarOperacoesGerenciais((fazIdEff)!);
                        setOpGers(lista);
                        alert(`Plano importado com sucesso! ${inseridos} operações criadas.`);
                      } catch (e: unknown) {
                        const msg = e instanceof Error
                          ? e.message
                          : (e && typeof e === "object" && "message" in e)
                            ? String((e as Record<string, unknown>).message)
                            : JSON.stringify(e);
                        alert("Erro ao importar:\n" + msg);
                      } finally {
                        setSeedingOpGer(false);
                      }
                    }}
                  >{seedingOpGer ? "Importando…" : "↓ Importar Plano Padrão"}</OperationalButton>
                  <OperationalButton data-arato-button="secondary"
                    style={{ padding: "8px 16px", border: "0.5px solid #111111", borderRadius: 8, background: "#E8E8E8", color: "#0D0D0D", fontWeight: 600, cursor: seedingCfop ? "not-allowed" : "pointer", fontSize: 13, opacity: seedingCfop ? 0.6 : 1 }}
                    disabled={seedingCfop}
                    onClick={async () => {
                      if (!confirm("Isso vai substituir TODOS os CFOPs vinculados às operações pelo padrão do sistema (352 registros). Continuar?")) return;
                      setSeedingCfop(true);
                      try {
                        const res = await fetch("/api/seed-cfops", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ fazenda_id: fazIdEff }),
                        });
                        const json = await res.json();
                        if (!res.ok) throw new Error(json.error ?? "Erro desconhecido");
                        const { inseridos, ignorados } = json as { inseridos: number; ignorados: number };
                        alert(`CFOPs importados com sucesso!\n${inseridos} registros inseridos${ignorados > 0 ? `\n${ignorados} ignorados (operações sem ref_id correspondente)` : ""}.`);
                      } catch (e: unknown) {
                        const msg = e instanceof Error ? e.message : JSON.stringify(e);
                        alert("Erro ao importar CFOPs:\n" + msg);
                      } finally {
                        setSeedingCfop(false);
                      }
                    }}
                  >{seedingCfop ? "Importando CFOPs…" : "↓ Importar CFOPs Padrão"}</OperationalButton>
                  <OperationalButton data-arato-button="secondary"
                    onClick={() => {
                      const sorted = [...opGers].sort((a, b) => a.classificacao.localeCompare(b.classificacao, "pt-BR", { numeric: false }));
                      const linhas = sorted.map(o => {
                        const nivel = (o.classificacao.match(/\./g) || []).length;
                        const telas = [o.permite_notas_fiscais && "NF", o.permite_cp_cr && "CP/CR", o.permite_tesouraria && "Tesouraria", o.permite_baixas && "Baixas", o.permite_adiantamentos && "Adiant.", o.permite_pedidos_venda && "Ped.Venda", o.permite_estoque && "Estoque"].filter(Boolean).join(" · ");
                        const pad = "&nbsp;".repeat(nivel * 4);
                        return `<tr style="background:${nivel===0?"#F0F4FA":"#fff"};border-bottom:0.5px solid var(--border)">
                          <td style="padding:6px 10px;font-family:monospace;font-size:11px;color:#555;white-space:nowrap">${o.classificacao}</td>
                          <td style="padding:6px 10px;font-size:12px">${pad}${nivel>0?"└ ":""}${o.descricao}</td>
                          <td style="padding:6px 10px;text-align:center;font-size:11px;color:${o.tipo==="receita"?"#1A5C1A":"#791F1F"};font-weight:600">${o.tipo==="receita"?"Receita":"Despesa"}</td>
                          <td style="padding:6px 10px;font-size:10px;color:#555">${telas}</td>
                          <td style="padding:6px 10px;font-size:11px;color:#555">${o.historico_tesouraria_nome||"—"}</td>
                        </tr>`;
                      }).join("");
                      const w = window.open("", "_blank", "width=900,height=700");
                      if (!w) return;
                      w.document.write(aplicarPadraoRelatorio(`<!DOCTYPE html><html><head><title>Plano de Contas Gerencial</title>
                        <style>body{font-family:Arial,sans-serif;margin:20px;font-size:12px}
                        h2{color:#111111;margin-bottom:4px}p{color:#888;font-size:11px;margin:0 0 14px}
                        table{width:100%;border-collapse:collapse}th{background:#111111;color:#fff;padding:7px 10px;text-align:left;font-size:11px}
                        @media print{@page{size:A4 landscape;margin:15mm}}</style></head>
                        <body><h2>Plano de Contas Gerencial</h2>
                        <p>Emitido em ${new Date().toLocaleDateString("pt-BR")} — ${sorted.length} operações</p>
                        <table><thead><tr><th>Código</th><th>Descrição</th><th>Tipo</th><th>Telas</th><th>Tesouraria</th></tr></thead>
                        <tbody>${linhas}</tbody></table>
                        <script>window.onload=function(){window.print();}<\/script></body></html>`, window.location.origin));
                      w.document.close();
                    }}
                    style={{ fontSize: 13, padding: "8px 14px", border: "0.5px solid var(--border)", borderRadius: 8, background: "var(--bg-page)", color: "var(--text-2)", cursor: "pointer", fontWeight: 600 }}
                  >🖨 Imprimir</OperationalButton>
                  <OperationalButton data-arato-button="secondary"
                    onClick={async () => {
                      const XLSX = await import("xlsx");
                      const sorted = [...opGers].sort((a, b) => a.classificacao.localeCompare(b.classificacao, "pt-BR", { numeric: false }));
                      const dados = sorted.map(o => ({
                        "Código":          o.classificacao,
                        "Descrição":       o.descricao,
                        "Tipo":            o.tipo === "receita" ? "Receita" : "Despesa",
                        "NF":              o.permite_notas_fiscais ? "Sim" : "",
                        "CP/CR":           o.permite_cp_cr ? "Sim" : "",
                        "Tesouraria":      o.permite_tesouraria ? "Sim" : "",
                        "Baixas":          o.permite_baixas ? "Sim" : "",
                        "Pedido Venda":    o.permite_pedidos_venda ? "Sim" : "",
                        "Estoque":         o.permite_estoque ? "Sim" : "",
                        "Conta Débito":    o.conta_debito || "",
                        "Conta Crédito":   o.conta_credito || "",
                        "Tesouraria Hist.":o.historico_tesouraria_nome || "",
                        "Inativo":         o.inativo ? "Sim" : "Não",
                      }));
                      const ws = XLSX.utils.json_to_sheet(dados);
                      // Larguras das colunas
                      ws["!cols"] = [
                        { wch: 18 }, { wch: 45 }, { wch: 10 }, { wch: 6 }, { wch: 7 }, { wch: 10 },
                        { wch: 8 }, { wch: 12 }, { wch: 8 }, { wch: 16 }, { wch: 16 }, { wch: 20 }, { wch: 8 },
                      ];
                      const wb = XLSX.utils.book_new();
                      XLSX.utils.book_append_sheet(wb, ws, "Plano de Contas");
                      XLSX.writeFile(wb, `plano_gerencial_${hojeLocal()}.xlsx`);
                    }}
                    style={{ fontSize: 13, padding: "8px 14px", border: "0.5px solid #16A34A", borderRadius: 8, background: "#F0FDF4", color: "#16A34A", cursor: "pointer", fontWeight: 600 }}
                  >⬇ XLSX</OperationalButton>
                  <OperationalButton data-arato-button="toggle" style={btnV} onClick={() => { setEditOpGer(null); setFOG({ ...OG_VAZIO }); setAbaOpGer("principal"); setModalOpGer(true); }}>+ Nova Operação</OperationalButton>
                </div>
              </div>
              <OperationalGrid data-native-cadastro-grid="true" data-op-title="Operações Gerenciais — Plano de Contas" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                <TH cols={["Código / Descrição", "Tipo", "Telas", "Tesouraria", "Escopo CC", "Ativo", ""]} />
                <tbody>
                  {opGers.length === 0 && <tr><td colSpan={4} style={{ padding: 32, textAlign: "center", color: "var(--text-3)" }}>Nenhuma operação cadastrada. Clique em "+ Nova Operação" para começar.</td></tr>}
                  {[...opGers].sort((a, b) => a.classificacao.localeCompare(b.classificacao, "pt-BR", { numeric: false })).map((o, i, arr) => {
                    const nivel = (o.classificacao.match(/\./g) || []).length;
                    const telas: string[] = [];
                    if (bancoTemMarcasPorDocumento(opGers)) {
                      if (ogAceitaDocumento(o, "nf_produtos")) telas.push("NF");
                      if (ogAceitaDocumento(o, "nfs"))         telas.push("NFS");
                      if (ogAceitaDocumento(o, "cte"))         telas.push("CT-e");
                    } else if (o.permite_notas_fiscais)  telas.push("NF");
                    if (o.permite_cp_cr)          telas.push("CP/CR");
                    if (o.permite_tesouraria)     telas.push("Tesouraria");
                    if (o.permite_baixas)         telas.push("Baixas");
                    if (o.permite_adiantamentos)  telas.push("Adiant.");
                    if (o.permite_pedidos_venda)  telas.push("Ped.Venda");
                    if (o.permite_estoque)        telas.push("Estoque");
                    return (
                      <tr key={o.id} style={{ borderBottom: i < arr.length - 1 ? "0.5px solid var(--border-row)" : "none", opacity: o.inativo ? 0.5 : 1, background: nivel === 0 ? "var(--bg-card)" : "var(--bg-card)" }}>
                        <td style={{ padding: "9px 14px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, paddingLeft: nivel * 20 }}>
                            {nivel > 0 && <span style={{ color: "#BCC8D8", fontSize: 11, userSelect: "none" }}>{"└─"}</span>}
                            <span style={{ fontSize: 11, color: "var(--text-3)", fontFamily: "monospace", minWidth: 80 }}>{o.classificacao}</span>
                            <span style={{ color: "var(--text-1)", fontWeight: nivel === 0 ? 600 : 400, fontSize: 13 }}>{o.descricao}</span>
                            {o.inativo && <span style={{ fontSize: 10, color: "var(--text-3)", background: "#F3F3F3", padding: "1px 5px", borderRadius: 4 }}>inativo</span>}
                          </div>
                        </td>
                        <td style={{ padding: "9px 14px", textAlign: "center", whiteSpace: "nowrap" }}>
                          {badge(o.tipo === "receita" ? "Receita" : "Despesa",
                            o.tipo === "receita" ? "#EBF5EB" : "#FCEBEB",
                            o.tipo === "receita" ? "#1A5C1A" : "#791F1F")}
                        </td>
                        <td style={{ padding: "9px 14px" }}>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                            {telas.map(t => <span key={t} style={{ fontSize: 10, background: "var(--bg-page)", color: "var(--text-2)", padding: "2px 6px", borderRadius: 4 }}>{t}</span>)}
                          </div>
                        </td>
                        <td style={{ padding: "9px 14px", fontSize: 11, color: "var(--text-2)", whiteSpace: "nowrap" }}>
                          {o.historico_tesouraria_nome
                            ? <span style={{ fontSize: 10, background: "#E8E8E8", color: "#0D0D0D", padding: "2px 6px", borderRadius: 4 }}>{o.historico_tesouraria_nome}</span>
                            : <span style={{ color: "#ccc" }}>—</span>}
                        </td>
                        <td style={{ padding: "7px 14px" }}>
                          <SelectField
                            value={o.escopo_cc ?? ""}
                            onChange={async e => {
                              const val = e.target.value as "global" | "fazenda" | "ciclo" | "";
                              await atualizarOperacaoGerencial(o.id, { escopo_cc: val || null });
                              setOpGers(x => x.map(r => r.id === o.id ? { ...r, escopo_cc: val || null } : r));
                            }}
                            style={{ padding: "3px 7px", border: "0.5px solid var(--border-table)", borderRadius: 6, fontSize: 11, background: o.escopo_cc === "global" ? "#FBF3E0" : o.escopo_cc === "fazenda" ? "#F2F2F2" : o.escopo_cc === "ciclo" ? "#DCFCE7" : "var(--bg-page)", color: o.escopo_cc ? "var(--text-1)" : "var(--text-3)", cursor: "pointer", outline: "none" }}
                          >
                            <option value="">— não classif. —</option>
                            <option value="global">Global (conta)</option>
                            <option value="fazenda">Fazenda</option>
                            <option value="ciclo">Ciclo</option>
                          </SelectField>
                        </td>
                        <td style={{ padding: "9px 14px", textAlign: "center" }}>
                          <OperationalButton data-arato-button="toggle"
                            onClick={() => {
                              const novo = !o.inativo;
                              atualizarOperacaoGerencial(o.id, { inativo: novo })
                                .then(() => setOpGers(x => x.map(r => r.id === o.id ? { ...r, inativo: novo } : r)))
                                .catch(e => alert(e.message));
                            }}
                            title={o.inativo ? "Clique para ativar" : "Clique para desativar"}
                            style={{
                              padding: "3px 10px", borderRadius: 12, border: "0.5px solid",
                              cursor: "pointer", fontSize: 11, fontWeight: 600,
                              background: o.inativo ? "#F3F3F3" : "#EBF5EB",
                              color:      o.inativo ? "var(--text-3)"    : "#1A5C1A",
                              borderColor: o.inativo ? "#CCC"   : "#A3D9A3",
                            }}
                          >{o.inativo ? "Inativo" : "Ativo"}</OperationalButton>
                        </td>
                        <td style={{ padding: "9px 14px", textAlign: "right" }}><NativeRowActions>
                          <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                            <OperationalButton data-arato-button="toggle" style={btnE} onClick={() => {
                              setEditOpGer(o);
                              setFOG({
                                parent_id: o.parent_id ?? "",
                                classificacao: o.classificacao, descricao: o.descricao, tipo: o.tipo,
                                tipo_lcdpr: o.tipo_lcdpr ?? "",
                                permite_notas_fiscais: o.permite_notas_fiscais ?? false,
                                // Valor efetivo (Seção 455): sem marca própria, o que a tela do documento mostra hoje
                                permite_nf_produtos: ogAceitaDocumento(o, "nf_produtos"),
                                permite_nfs: ogAceitaDocumento(o, "nfs"),
                                permite_cte: ogAceitaDocumento(o, "cte"),
                                permite_cp_cr: o.permite_cp_cr ?? false,
                                permite_adiantamentos: o.permite_adiantamentos ?? false,
                                permite_tesouraria: o.permite_tesouraria ?? false,
                                permite_baixas: o.permite_baixas ?? false,
                                permite_custo_produto: o.permite_custo_produto ?? false,
                                permite_contrato_financeiro: o.permite_contrato_financeiro ?? false,
                                permite_estoque: o.permite_estoque ?? false,
                                permite_pedidos_venda: o.permite_pedidos_venda ?? false,
                                permite_manutencao: o.permite_manutencao ?? false,
                                marcar_fiscal_padrao: o.marcar_fiscal_padrao ?? false,
                                permite_energia_eletrica: o.permite_energia_eletrica ?? false,
                                operacao_estoque: o.operacao_estoque ?? "",
                                tipo_custo_estoque: o.tipo_custo_estoque ?? "nenhum",
                                obs_legal: o.obs_legal ?? "", natureza_receita: o.natureza_receita ?? "",
                                impostos: o.impostos ?? [],
                                gerar_financeiro: o.gerar_financeiro ?? false,
                                gerar_financeiro_gerencial: o.gerar_financeiro_gerencial ?? false,
                                valida_propriedade: o.valida_propriedade ?? false,
                                custo_absorcao: o.custo_absorcao ?? false,
                                custo_abc: o.custo_abc ?? false,
                                atualizar_custo_estoque: o.atualizar_custo_estoque ?? false,
                                manutencao_reparos: o.manutencao_reparos ?? false,
                                gerar_depreciacao: o.gerar_depreciacao ?? false,
                                tipo_formula: o.tipo_formula ?? "", modelo_contabil: o.modelo_contabil ?? "",
                                inativo: o.inativo ?? false, informa_complemento: o.informa_complemento ?? false,
                                conta_debito: o.conta_debito ?? "", conta_credito: o.conta_credito ?? "",
                                historico_tesouraria_id: o.historico_tesouraria_id ?? "",
                                historico_tesouraria_nome: o.historico_tesouraria_nome ?? "",
                              });
                              setAbaOpGer("principal");
                              setCfopsOp([]);
                              setModalOpGer(true);
                            }}>Editar</OperationalButton>
                            <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="danger" style={btnX} onClick={() => { if (confirm("Excluir operação?")) excluirOperacaoGerencial(o.id).then(() => setOpGers(x => x.filter(r => r.id !== o.id))); }}>✕</OperationalButton>
                          </div>
                        </NativeRowActions></td>
                      </tr>
                    );
                  })}
                </tbody>
              </OperationalGrid>
            </div>
          )}

          {/* ══ HISTÓRICO FISCAL (CFOPs) ══ */}
          {aba === "historico_fiscal" && (() => {
            const opNfOptions = Array.from(new Set(hisFiscal.map(r => r.operacao_nf).filter(Boolean))).sort() as string[];
            const linhas = hisFiscal.filter(r => {
              const buscaOk = !hfBusca || r.op_classificacao.includes(hfBusca) || r.op_descricao.toLowerCase().includes(hfBusca.toLowerCase()) || r.cfop.includes(hfBusca) || (r.descricao_cfop ?? "").toLowerCase().includes(hfBusca.toLowerCase());
              const cfopOk  = !hfFiltroCfop || r.cfop.startsWith(hfFiltroCfop);
              const tipoOk  = !hfFiltroTipo || r.op_tipo === hfFiltroTipo;
              const nfOk    = !hfFiltroNf   || r.operacao_nf === hfFiltroNf;
              return buscaOk && cfopOk && tipoOk && nfOk;
            });

            // Agrupar por operação
            const grupos = new Map<string, { classificacao: string; descricao: string; tipo: string; rows: typeof linhas }>();
            for (const r of linhas) {
              const key = r.op_classificacao;
              if (!grupos.has(key)) grupos.set(key, { classificacao: r.op_classificacao, descricao: r.op_descricao, tipo: r.op_tipo, rows: [] });
              grupos.get(key)!.rows.push(r);
            }
            const gruposArr = Array.from(grupos.values()).sort((a, b) => a.classificacao.localeCompare(b.classificacao));

            return (
              <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                {/* Cabeçalho */}
                <div style={{ padding: "14px 18px", borderBottom: "0.5px solid var(--border-row)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                    <div>
                      <div style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 14 }}>Histórico Fiscal — CFOPs vinculados às Operações Gerenciais</div>
                      <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>
                        {loadingHisFiscal ? "Carregando…" : `${hisFiscal.length} registros · ${grupos.size || gruposArr.length} operações · ${linhas.length} exibidos`}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <OperationalButton data-arato-button="secondary"
                        disabled={seedingCfop}
                        onClick={async () => {
                          if (!confirm("Isso vai substituir TODOS os CFOPs vinculados às operações pelo padrão do sistema (352 registros). Continuar?")) return;
                          setSeedingCfop(true);
                          try {
                            const res = await fetch("/api/seed-cfops", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ fazenda_id: fazIdEff }),
                            });
                            const json = await res.json();
                            if (!res.ok) throw new Error(json.error ?? "Erro desconhecido");
                            const { inseridos, ignorados } = json as { inseridos: number; ignorados: number };
                            alert(`CFOPs importados com sucesso!\n${inseridos} registros inseridos${ignorados > 0 ? `\n${ignorados} ignorados` : ""}.`);
                            // Recarregar
                            setLoadingHisFiscal(true);
                            const { data } = await supabase.from("operacao_cfop_fiscal").select("*, operacoes_gerenciais(classificacao, descricao, tipo)").eq("fazenda_id", (fazIdEff)!).eq("ativo", true).order("cfop");
                            setLoadingHisFiscal(false);
                            setHisFiscal((data ?? []).map((r: Record<string, unknown>) => { const op = (r.operacoes_gerenciais as Record<string, string> | null) ?? {}; return { id: String(r.id), cfop: String(r.cfop ?? ""), descricao_cfop: r.descricao_cfop as string | null, operacao_nf: r.operacao_nf as string | null, tipo_pessoa: r.tipo_pessoa as string | null, cst_pis: r.cst_pis as string | null, cst_cofins: r.cst_cofins as string | null, ncm: r.ncm as string | null, fins_exportacao: Boolean(r.fins_exportacao), compoe_faturamento: Boolean(r.compoe_faturamento), op_classificacao: op.classificacao ?? "—", op_descricao: op.descricao ?? "—", op_tipo: op.tipo ?? "" }; }));
                          } catch (e: unknown) {
                            alert("Erro: " + (e instanceof Error ? e.message : JSON.stringify(e)));
                          } finally {
                            setSeedingCfop(false);
                          }
                        }}
                        style={{ fontSize: 12, padding: "7px 14px", border: "0.5px solid #C9921B", borderRadius: 8, background: "#FBF3E0", color: "#7A5A10", cursor: seedingCfop ? "not-allowed" : "pointer", fontWeight: 600, opacity: seedingCfop ? 0.6 : 1 }}
                      >{seedingCfop ? "Importando…" : "↓ Importar CFOPs Padrão"}</OperationalButton>
                      <OperationalButton data-arato-button="secondary"
                        onClick={() => { setLoadingHisFiscal(true); supabase.from("operacao_cfop_fiscal").select("*, operacoes_gerenciais(classificacao, descricao, tipo)").eq("fazenda_id", (fazIdEff)!).eq("ativo", true).order("cfop").then(({ data }) => { setLoadingHisFiscal(false); setHisFiscal((data ?? []).map((r: Record<string, unknown>) => { const op = (r.operacoes_gerenciais as Record<string, string> | null) ?? {}; return { id: String(r.id), cfop: String(r.cfop ?? ""), descricao_cfop: r.descricao_cfop as string | null, operacao_nf: r.operacao_nf as string | null, tipo_pessoa: r.tipo_pessoa as string | null, cst_pis: r.cst_pis as string | null, cst_cofins: r.cst_cofins as string | null, ncm: r.ncm as string | null, fins_exportacao: Boolean(r.fins_exportacao), compoe_faturamento: Boolean(r.compoe_faturamento), op_classificacao: op.classificacao ?? "—", op_descricao: op.descricao ?? "—", op_tipo: op.tipo ?? "" }; })); }); }}
                        style={{ fontSize: 12, padding: "7px 14px", border: "0.5px solid var(--border)", borderRadius: 8, background: "var(--bg-page)", color: "var(--text-2)", cursor: "pointer" }}
                      >↺ Atualizar</OperationalButton>
                    </div>
                  </div>
                  {/* Filtros */}
                  <OperationalFilters data-arato-filters="true" style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                    <input
                      value={hfBusca} onChange={e => setHfBusca(e.target.value)}
                      placeholder="Buscar operação, CFOP ou descrição…"
                      style={{ flex: "1 1 220px", minWidth: 180, padding: "7px 10px", border: "0.5px solid var(--border-table)", borderRadius: 8, fontSize: 13 }}
                    />
                    <input
                      value={hfFiltroCfop} onChange={e => setHfFiltroCfop(e.target.value)}
                      placeholder="Filtra por CFOP ex: 5101"
                      style={{ width: 130, padding: "7px 10px", border: "0.5px solid var(--border-table)", borderRadius: 8, fontSize: 13 }}
                    />
                    <SelectField value={hfFiltroTipo} onChange={e => setHfFiltroTipo(e.target.value as ""| "receita"|"despesa")}
                      style={{ padding: "7px 10px", border: "0.5px solid var(--border-table)", borderRadius: 8, fontSize: 13 }}>
                      <option value="">Receita + Despesa</option>
                      <option value="receita">Receitas</option>
                      <option value="despesa">Despesas</option>
                    </SelectField>
                    <SelectField value={hfFiltroNf} onChange={e => setHfFiltroNf(e.target.value)}
                      style={{ padding: "7px 10px", border: "0.5px solid var(--border-table)", borderRadius: 8, fontSize: 13, maxWidth: 220 }}>
                      <option value="">Todas as operações NF</option>
                      {opNfOptions.map(o => <option key={o} value={o}>{o}</option>)}
                    </SelectField>
                    {(hfBusca || hfFiltroCfop || hfFiltroTipo || hfFiltroNf) && (
                      <OperationalButton data-arato-button="secondary" onClick={() => { setHfBusca(""); setHfFiltroCfop(""); setHfFiltroTipo(""); setHfFiltroNf(""); }}
                        style={{ padding: "7px 12px", border: "0.5px solid #E24B4A", borderRadius: 8, background: "#FFF0F0", color: "#E24B4A", fontSize: 12, cursor: "pointer" }}>
                        ✕ Limpar filtros
                      </OperationalButton>
                    )}
                  </OperationalFilters>
                </div>

                {/* Corpo */}
                <div style={{ padding: "12px 18px" }}>
                  {loadingHisFiscal && <div style={{ textAlign: "center", padding: 40, color: "var(--text-3)" }}>Carregando…</div>}
                  {!loadingHisFiscal && hisFiscal.length === 0 && (
                    <div style={{ textAlign: "center", padding: 32, color: "var(--text-3)", fontSize: 13 }}>
                      Nenhum CFOP vinculado. Clique em <strong>"↓ Importar CFOPs Padrão"</strong> acima para carregar os 352 registros padrão do sistema.
                    </div>
                  )}
                  {!loadingHisFiscal && hisFiscal.length > 0 && gruposArr.length === 0 && (
                    <div style={{ textAlign: "center", padding: 24, color: "var(--text-3)", fontSize: 13 }}>Nenhum resultado para os filtros aplicados.</div>
                  )}
                  {gruposArr.map(g => (
                    <div key={g.classificacao} style={{ marginBottom: 20 }}>
                      {/* Cabeçalho do grupo */}
                      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6, padding: "6px 0" }}>
                        <span style={{ fontFamily: "monospace", fontSize: 11, color: "var(--text-3)", minWidth: 90 }}>{g.classificacao}</span>
                        <span style={{ fontWeight: 600, fontSize: 13, color: "var(--text-1)" }}>{g.descricao}</span>
                        {badge(g.tipo === "receita" ? "Receita" : "Despesa",
                          g.tipo === "receita" ? "#EBF5EB" : "#FCEBEB",
                          g.tipo === "receita" ? "#1A5C1A" : "#791F1F")}
                        <span style={{ fontSize: 11, color: "var(--text-3)" }}>{g.rows.length} CFOP{g.rows.length !== 1 ? "s" : ""}</span>
                      </div>
                      {/* Tabela de CFOPs */}
                      <OperationalGrid data-native-cadastro-grid="true" data-op-title="Histórico Fiscal — CFOPs vinculados às Operações Gerenciais" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, background: "var(--bg-card)", borderRadius: 8, overflow: "hidden" }}>
                        <thead>
                          <tr style={{ background: "#EEF3FA" }}>
                            {["CFOP","Descrição do CFOP","Operação NF","CST PIS","CST COFINS","NCM","Fins Exp.","Comp. Fat."].map(h => (
                              <th key={h} style={{ padding: "6px 10px", textAlign: "left", fontWeight: 600, color: "var(--text-2)", fontSize: 11, whiteSpace: "nowrap" }}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {g.rows.sort((a, b) => a.cfop.localeCompare(b.cfop)).map((r, i) => (
                            <tr key={r.id} style={{ borderTop: i > 0 ? "0.5px solid #DDE5EF" : "none", background: i % 2 === 0 ? "var(--bg-card)" : "var(--bg-card)" }}>
                              <td style={{ padding: "6px 10px", fontFamily: "monospace", fontWeight: 700, color: "#111111" }}>{r.cfop}</td>
                              <td style={{ padding: "6px 10px", color: "#333", maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.descricao_cfop ?? "—"}</td>
                              <td style={{ padding: "6px 10px", color: "var(--text-2)", whiteSpace: "nowrap" }}>{r.operacao_nf ?? "—"}</td>
                              <td style={{ padding: "6px 10px", textAlign: "center" }}>
                                {r.cst_pis ? <span style={{ fontFamily: "monospace", background: "#E8E8E8", color: "#0D0D0D", padding: "2px 6px", borderRadius: 4 }}>{r.cst_pis}</span> : <span style={{ color: "#ccc" }}>—</span>}
                              </td>
                              <td style={{ padding: "6px 10px", textAlign: "center" }}>
                                {r.cst_cofins ? <span style={{ fontFamily: "monospace", background: "#E8E8E8", color: "#0D0D0D", padding: "2px 6px", borderRadius: 4 }}>{r.cst_cofins}</span> : <span style={{ color: "#ccc" }}>—</span>}
                              </td>
                              <td style={{ padding: "6px 10px", fontFamily: "monospace", color: "#666" }}>{r.ncm ?? "—"}</td>
                              <td style={{ padding: "6px 10px", textAlign: "center" }}>
                                {r.fins_exportacao
                                  ? <span style={{ fontSize: 10, background: "#FBF3E0", color: "#7A5A10", padding: "2px 6px", borderRadius: 4 }}>Sim</span>
                                  : <span style={{ color: "#ccc", fontSize: 11 }}>—</span>}
                              </td>
                              <td style={{ padding: "6px 10px", textAlign: "center" }}>
                                {r.compoe_faturamento
                                  ? <span style={{ fontSize: 10, background: "#EBF5EB", color: "#1A5C1A", padding: "2px 6px", borderRadius: 4 }}>Sim</span>
                                  : <span style={{ fontSize: 10, background: "#F3F3F3", color: "var(--text-3)", padding: "2px 6px", borderRadius: 4 }}>Não</span>}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </OperationalGrid>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* ══ FORMAS DE PAGAMENTO ══ */}
          {aba === "formas_pagamento" && (
            <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
              <div style={{ padding: "14px 18px", borderBottom: "0.5px solid var(--border-row)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <div style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 14 }}>Formas de Pagamento</div>
                  <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>Condições de pagamento usadas em Pedidos de Compra, Contratos e lançamentos financeiros</div>
                </div>
                <OperationalButton data-arato-button="primary" style={btnV} onClick={() => { setEditFP(null); setFFP({ nome: "", parcelas: "", dias: "", descricao: "" }); setModalFP(true); }}>+ Nova Forma</OperationalButton>
              </div>
              <OperationalGrid data-native-cadastro-grid="true" data-op-title="Formas de Pagamento" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                <TH cols={["Nome", "Parcelas", "Intervalo (dias)", "Descrição", ""]} />
                <tbody>
                  {formasPagamento.length === 0 && <tr><td colSpan={5} style={{ padding: 32, textAlign: "center", color: "#444" }}>Nenhuma forma de pagamento cadastrada</td></tr>}
                  {formasPagamento.map((fp, i) => (
                    <tr key={fp.id} style={{ borderBottom: i < formasPagamento.length - 1 ? "0.5px solid var(--border-row)" : "none" }}>
                      <td style={{ padding: "10px 14px", color: "var(--text-1)", fontWeight: 600 }}>{fp.nome}</td>
                      <td style={{ padding: "10px 14px", textAlign: "center" }}>
                        {fp.parcelas ? badge(String(fp.parcelas) + "x", "#E8E8E8", "#0D0D0D") : <span style={{ color: "var(--text-3)", fontSize: 12 }}>—</span>}
                      </td>
                      <td style={{ padding: "10px 14px", fontSize: 12, color: "var(--text-1)" }}>{fp.dias || "—"}</td>
                      <td style={{ padding: "10px 14px", fontSize: 12, color: "var(--text-2)" }}>{fp.descricao || "—"}</td>
                      <td style={{ padding: "10px 14px", textAlign: "right" }}><NativeRowActions>
                        <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                          <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => { setEditFP(fp); setFFP({ nome: fp.nome, parcelas: String(fp.parcelas ?? ""), dias: fp.dias ?? "", descricao: fp.descricao ?? "" }); setModalFP(true); }}>Editar</OperationalButton>
                          <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="danger" style={btnX} onClick={() => { if (confirm("Excluir?")) excluirFormaPagamento(fp.id).then(() => setFormasPagamento(x => x.filter(r => r.id !== fp.id))); }}>✕</OperationalButton>
                        </div>
                      </NativeRowActions></td>
                    </tr>
                  ))}
                </tbody>
              </OperationalGrid>
            </div>
          )}

          {/* ══ INSUMOS ══ */}
          {aba === "insumos" && (() => {
            // Os 4 grupos canônicos de insumos
            const CATS: { key: Insumo["categoria"]; label: string; bg: string; cl: string }[] = [
              { key: "semente",      label: "Sementes",      bg: "#E8E8E8", cl: "#0D0D0D" },
              { key: "fertilizante", label: "Fertilizantes", bg: "#E6F1FB", cl: "#0C447C" },
              { key: "defensivo",    label: "Defensivos",    bg: "#FAEEDA", cl: "#633806" },
              { key: "corretivo",    label: "Corretivos",    bg: "#E8F5EB", cl: "#1A5C35" },
            ];
            // Legado: micronutriente/biologico/inoculante mapeados para o grupo pai
            const LEGACY_CAT_MAP: Record<string, Insumo["categoria"]> = {
              micronutriente: "fertilizante",
              biologico:      "defensivo",
              inoculante:     "semente",
            };
            const catMap: Record<string, { label: string; bg: string; cl: string }> = {
              ...Object.fromEntries(CATS.map(c => [c.key, c])),
              micronutriente: { label: "Fertilizante ↩",  bg: "#E6F1FB", cl: "#0C447C" },
              biologico:      { label: "Defensivo ↩",     bg: "#FAEEDA", cl: "#633806" },
              inoculante:     { label: "Semente ↩",       bg: "#E8E8E8", cl: "#0D0D0D" },
            };

            const CATS_INSUMO_KEYS = [...CATS.map(c => c.key), "micronutriente", "biologico", "inoculante"];
            const insBase = insumos.filter(i => CATS_INSUMO_KEYS.includes(i.categoria));
            const insFiltr = insBase.filter(i => {
              const catEfetiva = LEGACY_CAT_MAP[i.categoria] ?? i.categoria;
              const matchCat   = filtroIns === "todos" || catEfetiva === filtroIns || i.categoria === filtroIns;
              const matchBusca = !buscaIns || i.nome.toLowerCase().includes(buscaIns.toLowerCase()) || (i.fabricante ?? "").toLowerCase().includes(buscaIns.toLowerCase());
              return matchCat && matchBusca;
            });

            const totalValor = insFiltr.reduce((s, i) => s + (i.estoque * i.valor_unitario), 0);
            const abaixoMin  = insBase.filter(i => i.estoque < i.estoque_minimo).length;

            const abrirModalIns = (ins?: Insumo) => {
              setEditIns(ins ?? null);
              setUnidadeTravada(false);
              if (ins) insumoTemMovimento(ins.id).then(setUnidadeTravada).catch(() => setUnidadeTravada(true));
              setFIns(ins ? {
                nome: ins.nome, categoria: ins.categoria, subgrupo: ins.subgrupo ?? "",
                // NCM digitado nessa tela nunca era carregado de volta ao editar (hardcoded "" aqui) —
                // reabrir um insumo que já tinha NCM mostrava o campo vazio, e salvar de novo apagava
                // o que já estava no banco. Achado real 23/09/2026, junto com o bug irmão abaixo (o
                // NCM nunca era enviado no payload do salvarIns — os dois juntos explicam por que
                // 1.929 dos 1.959 insumos cadastrados (98%) estavam sem NCM nenhum).
                cultura_id: "", ncm: ins.ncm ?? "",
                unidade: ins.unidade, fabricante: ins.fabricante ?? "",
                estoque: String(ins.estoque), estoque_minimo: String(ins.estoque_minimo),
                valor_unitario: String(ins.valor_unitario), lote: ins.lote ?? "", validade: ins.validade ?? "",
                deposito_id: ins.deposito_id ?? "", bomba_id: ins.bomba_id ?? "",
                principio_ativo_id: ins.principio_ativo_id ?? "",
                numero_serie: "", foto_url: "",
              } : { nome: "", categoria: "defensivo", subgrupo: "", cultura_id: "", ncm: "", unidade: "L", fabricante: "", estoque: "0", estoque_minimo: "0", valor_unitario: "0", lote: "", validade: "", deposito_id: "", bomba_id: "", principio_ativo_id: "", numero_serie: "", foto_url: "" });
              setFFazSaldo(""); setFDataSaldo(""); setModalIns(true);
            };

            const salvarIns = async () => {
              if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Salvar ins)", perigo: false }))) return;
              if (!fIns.nome.trim()) { setErroModal("Preencha: Nome"); return; }
              if (faltaFazendaSaldo(fIns.categoria === "combustivel")) { setErroModal("Escolha a fazenda do saldo inicial (ou um depósito padrão)."); return; }
              setErroModal("");
              setSalvando(true);
              try {
                const isComb = fIns.categoria === "combustivel";
                const payload: Omit<Insumo, "id" | "created_at"> = {
                  fazenda_id:          editIns ? (fazIdEff)! : fazendaDoItemNovo(isComb),
                  nome:                fIns.nome.trim(),
                  categoria:           fIns.categoria,
                  subgrupo:            fIns.subgrupo || undefined,
                  // NCM — o campo existia na tela (linha "para match automático de NF") mas nunca
                  // era enviado aqui, então tudo digitado nele era descartado silenciosamente em
                  // todo "Salvar". Achado real 23/09/2026.
                  ncm:                 fIns.ncm.trim() || undefined,
                  unidade:             isComb ? "L" : fIns.unidade,
                  fabricante:          isComb ? undefined : (fIns.fabricante || undefined),
                  estoque:             parseFloat(fIns.estoque) || 0,
                  estoque_minimo:      parseFloat(fIns.estoque_minimo) || 0,
                  valor_unitario:      parseFloat(fIns.valor_unitario) || 0,
                  lote:                isComb ? undefined : (fIns.lote || undefined),
                  validade:            isComb ? undefined : (fIns.validade || undefined),
                  deposito_id:         isComb ? undefined : (fIns.deposito_id || undefined),
                  principio_ativo_id:  (!isComb && fIns.principio_ativo_id) ? fIns.principio_ativo_id : undefined,
                  tipo:                (["produto_agricola","peca","material","uso_consumo","escritorio","combustivel","lubrificante","geral","outros"] as string[]).includes(fIns.categoria) ? "produto" as const : "insumo" as const,
                };
                if (editIns) {
                  const res = await fetch("/api/insumos", {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ id: editIns.id, ...payload }),
                  });
                  if (!res.ok) { const j = await res.json(); setErroModal(j.erro || "Erro ao salvar insumo"); return; }
                  setInsumos(x => x.map(r => r.id === editIns.id ? { ...r, ...payload } : r));
                } else {
                  const res = await fetch("/api/insumos", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(payload),
                  });
                  if (!res.ok) { const j = await res.json(); setErroModal(j.erro || "Erro ao salvar insumo"); return; }
                  const n = await res.json() as Insumo;
                  await gravarDataSaldoInicial(n.id);
                  setInsumos(x => [...x, n].sort((a, b) => a.nome.localeCompare(b.nome)));
                }
                setModalIns(false);
              } catch (e: unknown) { setErroModal((e as {message?:string})?.message || JSON.stringify(e)); }
              finally { setSalvando(false); }
            };

            // Subgrupos filtrados pela categoria selecionada no form (via gruposInsumo)
            const gruposDaCategoria = gruposInsumo; // pode filtrar por nome se quiser
            const subgruposDoCadastro = subgruposInsumo;

            return (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>

                {/* Stats */}
                <div data-arato-kpis="true" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 }}>
                  {[
                    { label: "Total de insumos",    valor: insBase.length.toString(),        cor: "var(--text-1)" },
                    { label: "Abaixo do mínimo",    valor: abaixoMin.toString(),             cor: abaixoMin > 0 ? "#E24B4A" : "#444" },
                    { label: "Valor em estoque",    valor: totalValor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }), cor: "#111111" },
                    { label: "Itens no filtro",     valor: insFiltr.length.toString(),       cor: "#444444" },
                  ].map((s, i) => (
                    <div data-arato-statistic="display" key={i} style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 10, padding: "12px 16px" }}>
                      <div style={{ fontSize: 11, color: "#444", marginBottom: 4 }}>{s.label}</div>
                      <div style={{ fontSize: 18, fontWeight: 700, color: s.cor }}>{s.valor}</div>
                    </div>
                  ))}
                </div>

                {/* Toolbar */}
                <OperationalFilters data-arato-panel="true" data-arato-filters="true" style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, padding: "12px 16px", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                  <input
                    style={{ ...inp, width: 220, flex: "0 0 220px" }}
                    placeholder="Buscar por nome ou fabricante…"
                    value={buscaIns}
                    onChange={e => setBuscaIns(e.target.value)}
                  />
                  <div style={{ display: "flex", gap: 6, flex: 1, flexWrap: "wrap" }}>
                    <OperationalButton data-arato-button="toggle" onClick={() => setFiltroIns("todos")} style={{ padding: "5px 12px", borderRadius: 20, border: "0.5px solid", borderColor: filtroIns === "todos" ? "#111111" : "var(--border-table)", background: filtroIns === "todos" ? "#E8E8E8" : "transparent", color: filtroIns === "todos" ? "#0D0D0D" : "#666", fontSize: 12, cursor: "pointer", fontWeight: filtroIns === "todos" ? 600 : 400 }}>
                      Todos ({insBase.length})
                    </OperationalButton>
                    {CATS.map(c => {
                      // Conta itens do grupo + legados mapeados para ele
                      const qtd = insBase.filter(i => {
                        const ef = LEGACY_CAT_MAP[i.categoria] ?? i.categoria;
                        return ef === c.key;
                      }).length;
                      if (qtd === 0) return null;
                      return (
                        <OperationalButton data-arato-button="toggle" key={c.key} onClick={() => setFiltroIns(c.key)} style={{ padding: "5px 12px", borderRadius: 20, border: "0.5px solid", borderColor: filtroIns === c.key ? c.cl : "var(--border-table)", background: filtroIns === c.key ? c.bg : "transparent", color: filtroIns === c.key ? c.cl : "#666", fontSize: 12, cursor: "pointer", fontWeight: filtroIns === c.key ? 600 : 400 }}>
                          {c.label} ({qtd})
                        </OperationalButton>
                      );
                    })}
                  </div>
                  <OperationalButton data-arato-button="secondary"
                    onClick={async () => {
                      const XLSX = await import("xlsx");
                      const dados = insFiltr.map(ins => ({
                        "fazenda_nome":    fazendas.find(f => f.id === ins.fazenda_id)?.nome ?? "",
                        "deposito_nome":   depositos.find(d => d.id === ins.deposito_id)?.nome ?? "",
                        "nome":            ins.nome,
                        "categoria":       ins.categoria,
                        "unidade":         ins.unidade,
                        "estoque":         ins.estoque,
                        "estoque_minimo":  ins.estoque_minimo,
                        "valor_unitario":  ins.valor_unitario,
                        "fabricante":      ins.fabricante ?? "",
                        "subgrupo":        ins.subgrupo ?? "",
                      }));
                      const ws = XLSX.utils.json_to_sheet(dados);
                      ws["!cols"] = [
                        { wch: 22 }, { wch: 20 }, { wch: 35 }, { wch: 14 }, { wch: 8 },
                        { wch: 10 }, { wch: 12 }, { wch: 14 }, { wch: 20 }, { wch: 18 },
                      ];
                      const wb = XLSX.utils.book_new();
                      XLSX.utils.book_append_sheet(wb, ws, "Insumos");
                      XLSX.writeFile(wb, `insumos_export_${hojeLocal()}.xlsx`);
                    }}
                    style={{ fontSize: 13, padding: "7px 14px", border: "0.5px solid #16A34A", borderRadius: 8, background: "#F0FDF4", color: "#16A34A", cursor: "pointer", fontWeight: 600 }}
                  >⬇ Exportar XLSX</OperationalButton>
                  <OperationalButton data-arato-button="primary" style={btnV} onClick={() => { setFIns(p => ({ ...p, categoria: "defensivo" as Insumo["categoria"] })); abrirModalIns(); }}>+ Novo Insumo</OperationalButton>
                </OperationalFilters>

                {/* Tabela */}
                <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                  {insFiltr.length === 0 ? (
                    <div style={{ padding: 40, textAlign: "center", color: "#444", fontSize: 13 }}>
                      {buscaIns ? `Nenhum insumo encontrado para "${buscaIns}"` : "Nenhum insumo cadastrado. Use '+ Novo Insumo' para cadastrar Sementes, Fertilizantes, Defensivos ou Corretivos."}
                    </div>
                  ) : (
                    <OperationalGrid data-native-cadastro-grid="true" data-op-title="Insumos" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                      <TH cols={["Nome / Fabricante", "Categoria", "Subgrupo", "Unid.", "Estoque", "Mín.", "Valor Unit.", "Total", "Validade", ""]} />
                      <tbody>
                        {insFiltr.map((ins, i) => {
                          const cat = catMap[ins.categoria];
                          const abaixo = ins.estoque < ins.estoque_minimo;
                          const total  = ins.estoque * ins.valor_unitario;
                          return (
                            <tr key={ins.id} style={{ borderBottom: i < insFiltr.length - 1 ? "0.5px solid var(--border-row)" : "none", background: abaixo ? "#FFFAF5" : "transparent" }}>
                              <td style={{ padding: "10px 14px" }}>
                                <div style={{ fontWeight: 600, fontSize: 13, color: "var(--text-1)" }}>{ins.nome}</div>
                                {ins.fabricante && <div style={{ fontSize: 11, color: "var(--text-2)" }}>{ins.fabricante}</div>}
                                {ins.lote && <div style={{ fontSize: 10, color: "#444" }}>Lote: {ins.lote}</div>}
                              </td>
                              <td style={{ padding: "10px 14px", textAlign: "center" }}>
                                {cat && <span style={{ fontSize: 10, background: cat.bg, color: cat.cl, padding: "2px 8px", borderRadius: 8, fontWeight: 600 }}>{cat.label}</span>}
                              </td>
                              <td style={{ padding: "10px 14px", textAlign: "center", fontSize: 12, color: "var(--text-1)" }}>
                                {ins.subgrupo || "—"}
                              </td>
                              <td style={{ padding: "10px 14px", textAlign: "center", fontSize: 12, color: "var(--text-1)" }}>{ins.unidade}</td>
                              <td style={{ padding: "10px 14px", textAlign: "right", fontWeight: 600, color: abaixo ? "#E24B4A" : "var(--text-1)" }}>
                                {ins.estoque.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}
                                {abaixo && <span style={{ marginLeft: 5, fontSize: 9, background: "#FCEBEB", color: "#791F1F", padding: "1px 5px", borderRadius: 6 }}>⚠ baixo</span>}
                              </td>
                              <td style={{ padding: "10px 14px", textAlign: "right", fontSize: 12, color: "var(--text-1)" }}>
                                {ins.estoque_minimo.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}
                              </td>
                              <td style={{ padding: "10px 14px", textAlign: "right", fontSize: 12, color: "var(--text-1)" }}>
                                {ins.valor_unitario.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                              </td>
                              <td style={{ padding: "10px 14px", textAlign: "right", fontWeight: 700, color: "var(--text-1)", fontSize: 12 }}>
                                {total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                              </td>
                              <td style={{ padding: "10px 14px", textAlign: "center", fontSize: 11, color: ins.validade && ins.validade < hojeLocal() ? "#E24B4A" : "var(--text-2)" }}>
                                {ins.validade ? new Date(ins.validade + "T12:00").toLocaleDateString("pt-BR") : "—"}
                              </td>
                              <td style={{ padding: "10px 14px", textAlign: "right" }}><NativeRowActions>
                                <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                                  <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => abrirModalIns(ins)}>Editar</OperationalButton>
                                  <OperationalButton data-arato-button="secondary" style={btnE} title={ins.ativo === false ? "Voltar a aparecer nos seletores" : "Esconder dos seletores (NF, pedido, lavoura); histórico e Kardex continuam"} onClick={async () => { const novo = ins.ativo === false; try { await atualizarInsumo(ins.id, { ativo: novo }); setInsumos(x => x.map(r => r.id === ins.id ? { ...r, ativo: novo } : r)); } catch (e) { alert((e as { message?: string })?.message || "Falha ao alterar. A coluna ativo existe no banco? (Seção 337)"); } }}>{ins.ativo === false ? "Reativar" : "Desativar"}</OperationalButton>
                                  <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="danger" style={btnX} onClick={() => { if (confirm(`Excluir "${ins.nome}"?`)) excluirInsumo(ins.id).then(() => setInsumos(x => x.filter(r => r.id !== ins.id))); }}>✕</OperationalButton>
                                </div>
                              </NativeRowActions></td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr style={{ background: "var(--bg-page)" }}>
                          <td colSpan={7} style={{ padding: "8px 14px", fontSize: 11, color: "var(--text-2)" }}>{insFiltr.length} itens</td>
                          <td style={{ padding: "8px 14px", textAlign: "right", fontWeight: 700, color: "#111111" }}>
                            {totalValor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                          </td>
                          <td colSpan={2} />
                        </tr>
                      </tfoot>
                    </OperationalGrid>
                  )}
                </div>

                {/* Modal Insumo */}
                {modalIns && (() => {
                  // Subgrupos sugeridos por categoria
                  const SUBGRUPOS_SUGERIDOS: Record<string, string[]> = {
                    defensivo:    ["Herbicida","Fungicida","Inseticida","Nematicida","Biológico","Adjuvante","Regulador de Crescimento"],
                    fertilizante: ["NPK Simples","NPK Complexo","Organomineral","Micronutriente","Inoculante","Líquido / Foliar","Orgânico"],
                    semente:      ["Convencional","Certificada","Híbrida","Tratada"],
                    corretivo:    ["Calcário Calcítico","Calcário Dolomítico","Gesso Agrícola","Silicato de Cálcio"],
                  };
                  const sugestoes = SUBGRUPOS_SUGERIDOS[fIns.categoria] ?? [];
                  const isComb = fIns.categoria === "combustivel";
                  return (
                  <Modal titulo={editIns ? `Editar: ${editIns.nome}` : "Novo Insumo"} onClose={() => setModalIns(false)} width={720}>
                    <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                      {/* Categoria */}
                      <div>
                        <label data-arato-label="true" style={lbl}>Grupo *</label>
                        <SelectField style={inp} value={fIns.categoria} onChange={e => {
                          const cat = e.target.value as Insumo["categoria"];
                          setFIns(p => ({ ...p, categoria: cat, subgrupo: "", unidade: cat === "semente" ? "kg" : p.unidade, principio_ativo_id: "", nome: "" }));
                        }}>
                          <option value="defensivo">Defensivos</option>
                          <option value="fertilizante">Fertilizantes</option>
                          <option value="corretivo">Corretivos de Solo</option>
                          <option value="semente">Sementes</option>
                        </SelectField>
                      </div>
                      {/* Subgrupo com sugestões contextuais */}
                      <div>
                        <label data-arato-label="true" style={lbl}>Subgrupo</label>
                        <input
                          list={`subgrupo-sugestoes-${fIns.categoria}`}
                          style={inp}
                          placeholder={`Ex: ${sugestoes[0] ?? "Herbicida"}`}
                          value={fIns.subgrupo}
                          onChange={e => setFIns(p => ({ ...p, subgrupo: e.target.value }))}
                        />
                        {sugestoes.length > 0 && (
                          <datalist id={`subgrupo-sugestoes-${fIns.categoria}`}>
                            {sugestoes.map(s => <option key={s} value={s} />)}
                          </datalist>
                        )}
                      </div>

                      {/* ── Defensivos / Fertilizantes exigem Princípio Ativo ── */}
                      {/* Nome comercial — sempre editável */}
                      <div style={{ gridColumn: "1/-1" }}>
                        <label data-arato-label="true" style={lbl}>Nome *</label>
                        <input style={inp}
                          placeholder={
                            fIns.categoria === "semente"     ? "Ex: Soja TMG 3770 IPRO" :
                            fIns.categoria === "defensivo"   ? "Ex: Roundup Transorb HC, Eficaz" :
                            fIns.categoria === "fertilizante"? "Ex: Urea 46%, MAP Yara" :
                            "Ex: Calcário Dolomítico AG"
                          }
                          value={fIns.nome}
                          onChange={e => setFIns(p => ({ ...p, nome: e.target.value }))} />
                      </div>
                      {!isComb && (
                        <div>
                          <label data-arato-label="true" style={lbl}>Fabricante / Marca</label>
                          <input style={inp} placeholder="Ex: Bayer, Syngenta, Yara" value={fIns.fabricante} onChange={e => setFIns(p => ({ ...p, fabricante: e.target.value }))} />
                        </div>
                      )}
                      {/* Princípio Ativo — opcional, apenas para defensivos e fertilizantes */}
                      {["defensivo","fertilizante"].includes(fIns.categoria) && principios.length > 0 && (
                        <div>
                          <label data-arato-label="true" style={lbl}>Princípio Ativo <span style={{ fontWeight: 400, color: "var(--text-3)" }}>(opcional)</span></label>
                          <SelectField style={inp} value={fIns.principio_ativo_id} onChange={e => {
                            const paId = e.target.value;
                            const pa = principios.find(p => p.id === paId);
                            setFIns(prev => ({ ...prev, principio_ativo_id: paId, unidade: paId && pa?.unidade ? pa.unidade : prev.unidade }));
                          }}>
                            <option value="">— Sem vínculo —</option>
                            {principios
                              .filter(pa => {
                                if (fIns.categoria === "defensivo") return ["herbicida","fungicida","inseticida","acaricida","outro"].includes(pa.categoria);
                                if (fIns.categoria === "fertilizante") return ["fertilizante","inoculante","outro"].includes(pa.categoria);
                                return true;
                              })
                              .map(pa => <option key={pa.id} value={pa.id}>{pa.nome}</option>)}
                          </SelectField>
                        </div>
                      )}
                      {/* Unidade */}
                      <div>
                        <label data-arato-label="true" style={lbl}>Unidade *</label>
                        {unidadeTravada ? (
                          <div>
                            <input style={{ ...inp, background: "var(--bg-page)", color: "var(--text-2)" }} value={fIns.unidade} readOnly />
                            <div style={{ fontSize: 10, color: "#666", marginTop: 3 }}>Bloqueada: este insumo já tem movimentação de estoque ou NF lançada.</div>
                          </div>
                        ) : isComb ? (
                          <input style={{ ...inp, background: "var(--bg-page)", color: "var(--text-2)" }} value="L (litros)" readOnly />
                        ) : fIns.categoria === "semente" ? (
                          <div>
                            <SelectField style={inp} value={fIns.unidade === "bag" ? "bag" : "kg"} onChange={e => setFIns(p => ({ ...p, unidade: e.target.value as Insumo["unidade"] }))}>
                              <option value="kg">kg (quilogramas)</option>
                              <option value="bag">bag</option>
                            </SelectField>
                            <div style={{ fontSize: 10, color: "#666", marginTop: 3 }}>
                              Sementes podem ser controladas em <strong>kg</strong> ou <strong>bag</strong>. Entradas em bag pedem o peso do bag ao lançar a NF.
                            </div>
                          </div>
                        ) : (
                          <SelectField style={inp} value={fIns.unidade} onChange={e => setFIns(p => ({ ...p, unidade: e.target.value as Insumo["unidade"] }))}>
                            <OpcoesUnidade base={["kg", ["g", "g (gramas)"], ["L", "L (litros)"], ["mL", "mL (mililitros)"], ["sc", "sc (sacas 60kg)"], "bag", ["t", "t (tonelada)"], ["un", "un (unidade)"], ["m", "m (metro)"], ["m2", "m² (metro quadrado)"], ["cx", "cx (caixa)"], "dose", ["pc", "pc (peça)"], "par", "outros"]} atual={fIns.unidade} />
                          </SelectField>
                        )}
                      </div>
                      {/* NCM — presente em todos os tipos para matching automático na NF */}
                      <div>
                        <label data-arato-label="true" style={lbl}>NCM <span style={{ fontWeight: 400, color: "var(--text-3)" }}>(para match automático de NF)</span></label>
                        <input style={inp} value={fIns.ncm} onChange={e => setFIns(p => ({ ...p, ncm: e.target.value }))} placeholder="Ex: 3808.93.11" maxLength={12} />
                      </div>
                      {/* Depósito padrão */}
                      {!isComb && (
                        <div>
                          <label data-arato-label="true" style={lbl}>Depósito padrão</label>
                          <SelectBusca style={inp} value={fIns.deposito_id} onChange={v => setFIns(p => ({ ...p, deposito_id: v }))}
                            placeholder="— Selecione —" options={depositos.filter(d => d.ativo).map(d => ({ value: d.id, label: rotuloDeposito(d) }))} />
                        </div>
                      )}
                      {/* Estoque atual — bloqueado em edição */}
                      <div>
                        <label data-arato-label="true" style={lbl}>Estoque atual ({isComb ? "L" : fIns.unidade})</label>
                        {editIns ? (
                          <div style={{ padding: "8px 10px", background: "var(--bg-card)", borderRadius: 7, border: "0.5px solid var(--border)", fontSize: 13, color: "var(--text-3)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <span>{fIns.estoque} {isComb ? "L" : fIns.unidade}</span>
                            <span style={{ fontSize: 11, color: "#C9921B" }}>Altere via Ajuste de Estoque</span>
                          </div>
                        ) : (
                          <InputMonetario style={inp} min="0" value={fIns.estoque} onChange={v => setFIns(p => ({ ...p, estoque: String(v) }))} />
                        )}
                      </div>
                      {campoFazendaSaldo(isComb)}
                      {/* Estoque mínimo */}
                      <div>
                        <label data-arato-label="true" style={lbl}>Estoque mínimo (alerta)</label>
                        <InputMonetario style={inp} min="0" value={fIns.estoque_minimo} onChange={v => setFIns(p => ({ ...p, estoque_minimo: String(v) }))} />
                      </div>
                      {/* Valor unitário */}
                      <div>
                        <label data-arato-label="true" style={lbl}>Valor unitário (R$/{isComb ? "L" : fIns.unidade})</label>
                        <InputMonetario style={inp} min="0" value={fIns.valor_unitario} onChange={v => setFIns(p => ({ ...p, valor_unitario: String(v) }))} />
                      </div>
                      {/* Lote e Validade — apenas para não-combustível */}
                      {!isComb && (
                        <>
                          <div>
                            <label data-arato-label="true" style={lbl}>Lote</label>
                            <input style={inp} placeholder="Opcional" value={fIns.lote} onChange={e => setFIns(p => ({ ...p, lote: e.target.value }))} />
                          </div>
                          <div>
                            <label data-arato-label="true" style={lbl}>Validade</label>
                            <InputData style={inp} type="date" value={fIns.validade} onChange={e => setFIns(p => ({ ...p, validade: e.target.value }))} />
                          </div>
                        </>
                      )}
                    </div>

                    {/* Preview valor total */}
                    {parseFloat(fIns.estoque) > 0 && parseFloat(fIns.valor_unitario) > 0 && (
                      <div style={{ marginTop: 14, background: "#E8E8E8", borderRadius: 8, padding: "8px 12px", fontSize: 12, color: "#0D0D0D" }}>
                        Valor em estoque: <strong>{(parseFloat(fIns.estoque) * parseFloat(fIns.valor_unitario)).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</strong>
                      </div>
                    )}

                    <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 20 }}>
                      <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalIns(false); setErroModal(""); }}>Cancelar</OperationalButton>
                      {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
                      <OperationalButton data-arato-button="primary" style={{ ...btnV, opacity: salvando ? 0.5 : 1 }} disabled={salvando} onClick={salvarIns}>
                        {salvando ? "Salvando…" : "Salvar"}
                      </OperationalButton>
                    </div>
                  </Modal>
                  );
                })()}
              </div>
            );
          })()}

          {/* ══ PRODUTOS AGRÍCOLAS ══ */}
          {aba === "produtos" && (() => {
            const CULTURAS = [
              { key: "soja",          label: "Soja",          bg: "#E8E8E8", cl: "#0D0D0D" },
              { key: "milho",         label: "Milho",         bg: "#FEF3C7", cl: "#78350F" },
              { key: "algodao",       label: "Algodão",       bg: "#F1F0FB", cl: "#4B3B9B" },
              { key: "milho_pipoca",  label: "Milho Pipoca",  bg: "#FEF9C3", cl: "#713F12" },
              { key: "trigo",         label: "Trigo",         bg: "#FEF3E2", cl: "#7A4300" },
              { key: "sorgo",         label: "Sorgo",         bg: "#FDE8D8", cl: "#7C3D12" },
              { key: "milheto",       label: "Milheto",       bg: "#DCFCE7", cl: "#14532D" },
              { key: "gergelim",      label: "Gergelim",      bg: "#FFF7ED", cl: "#7C2D12" },
              { key: "girassol",      label: "Girassol",      bg: "#FEFCE8", cl: "#713F12" },
              { key: "brachiaria",    label: "Brachiaria",    bg: "#ECFDF5", cl: "#065F46" },
              { key: "eucalipto",     label: "Eucalipto",     bg: "#E8F5EB", cl: "#1A5C35" },
              { key: "outros",        label: "Outros",        bg: "#F1EFE8", cl: "var(--text-2)"    },
            ];
            const cultMap = Object.fromEntries(CULTURAS.map(c => [c.key, c]));

            const prodBase = insumos.filter(i => i.categoria === "produto_agricola");

            const prodFiltr = prodBase.filter(i => {
              // filtroCult agora pode ser cultura_id (novo) ou subgrupo key (legado)
              const cultNome  = culturasList.find(c => c.id === i.cultura_id)?.nome ?? i.subgrupo ?? "";
              const matchCult = filtroCult === "todos"
                || i.cultura_id === filtroCult
                || cultNome.toLowerCase() === filtroCult.toLowerCase()
                || i.subgrupo === filtroCult;
              const matchBusca = !buscaProd || i.nome.toLowerCase().includes(buscaProd.toLowerCase());
              return matchCult && matchBusca;
            });

            const totalValorProd = prodFiltr.reduce((s, i) => s + (i.estoque * i.valor_unitario), 0);

            const abrirModalProd = (ins?: Insumo) => {
              setEditIns(ins ?? null);
              const primeiraCultura = culturasList.find(c => c.ativa);
              setFIns(ins ? {
                nome: ins.nome, categoria: "produto_agricola",
                subgrupo: ins.subgrupo ?? "",
                cultura_id: ins.cultura_id ?? "",
                ncm: ins.ncm ?? "",
                unidade: ins.unidade,
                fabricante: ins.fabricante ?? "",
                estoque: String(ins.estoque), estoque_minimo: String(ins.estoque_minimo),
                valor_unitario: String(ins.valor_unitario), lote: ins.lote ?? "", validade: ins.validade ?? "",
                deposito_id: ins.deposito_id ?? "", bomba_id: "", principio_ativo_id: "",
                numero_serie: "", foto_url: "",
              } : {
                nome: "", categoria: "produto_agricola" as Insumo["categoria"],
                subgrupo: primeiraCultura?.nome ?? "Soja",
                cultura_id: primeiraCultura?.id ?? "",
                ncm: primeiraCultura?.ncm ?? "",
                unidade: "sc" as Insumo["unidade"],
                fabricante: "", estoque: "0", estoque_minimo: "0", valor_unitario: "0",
                lote: "", validade: "", deposito_id: "", bomba_id: "", principio_ativo_id: "",
                numero_serie: "", foto_url: "",
              });
              setFFazSaldo(""); setFDataSaldo(""); setModalIns(true);
            };

            const salvarProd = async () => {
              if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados do insumo antes de salvar.", perigo: false }))) return;
              const erros: string[] = [];
              if (!fIns.nome.trim()) erros.push("Nome");
              if (!fIns.cultura_id) erros.push("Cultura");
              // O NCM vai na NF de venda: obrigatório (do produto, da cultura ou, sem eles, o de referência para grão)
              const ncmFinal = (fIns.ncm.trim() || culturasList.find(c => c.id === fIns.cultura_id)?.ncm || ncmPadraoDoProduto(fIns.nome)?.ncm || "").trim();
              if (ncmFinal.replace(/\D/g, "").length !== 8) erros.push("NCM (8 dígitos)");
              if (erros.length) { setErroModal(`Preencha: ${erros.join(", ")}`); return; }
              if (faltaFazendaSaldo()) { setErroModal("Escolha a fazenda do saldo inicial (ou um depósito padrão)."); return; }
              setErroModal("");
              setSalvando(true);
              try {
                const cultSel = culturasList.find(c => c.id === fIns.cultura_id);
                const payload: Omit<Insumo, "id" | "created_at"> = {
                  fazenda_id: editIns ? (fazIdEff)! : fazendaDoItemNovo(), nome: fIns.nome.trim(),
                  categoria: "produto_agricola",
                  subgrupo: (cultSel?.nome ?? fIns.subgrupo) || undefined,
                  cultura_id: fIns.cultura_id || undefined,
                  ncm: (fIns.ncm.trim() || cultSel?.ncm || ncmPadraoDoProduto(fIns.nome)?.ncm || "").replace(/\D/g, "") || undefined,
                  unidade: fIns.unidade,
                  estoque: parseFloat(fIns.estoque) || 0,
                  estoque_minimo: parseFloat(fIns.estoque_minimo) || 0,
                  valor_unitario: parseFloat(fIns.valor_unitario) || 0,
                  lote: fIns.lote || undefined, validade: fIns.validade || undefined,
                  deposito_id: fIns.deposito_id || undefined, tipo: "produto",
                };
                if (editIns) {
                  // Estoque não se altera pelo cadastro (só por Ajuste de Estoque): o valor do formulário pode estar
                  // desatualizado (achado 30/10/2026: salvar depois de estornar a NF recriou o saldo como "ajuste")
                  const semEstoque: Partial<typeof payload> = { ...payload };
                  delete semEstoque.estoque;
                  await atualizarInsumo(editIns.id, semEstoque);
                  setInsumos(x => x.map(r => r.id === editIns.id ? { ...r, ...semEstoque } : r));
                } else {
                  const n = await criarInsumo(payload);
                  await gravarDataSaldoInicial(n.id);
                  setInsumos(x => [...x, n].sort((a, b) => a.nome.localeCompare(b.nome)));
                }
                setModalIns(false);
              } catch (e: unknown) { setErroModal((e as {message?:string})?.message || JSON.stringify(e)); }
              finally { setSalvando(false); }
            };

            return (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div data-arato-kpis="true" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 }}>
                  {[
                    { label: "Culturas cadastradas", valor: prodBase.length.toString(),       cor: "var(--text-1)" },
                    { label: "Valor em estoque",     valor: totalValorProd.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }), cor: "#111111" },
                    { label: "Culturas distintas",   valor: [...new Set(prodBase.map(i => i.cultura_id ?? i.subgrupo ?? "outros"))].length.toString(), cor: "#16A34A" },
                    { label: "No filtro",            valor: prodFiltr.length.toString(),       cor: "#444444" },
                  ].map((s, i) => (
                    <div data-arato-statistic="display" key={i} style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 10, padding: "12px 16px" }}>
                      <div style={{ fontSize: 11, color: "#444", marginBottom: 4 }}>{s.label}</div>
                      <div style={{ fontSize: 18, fontWeight: 700, color: s.cor }}>{s.valor}</div>
                    </div>
                  ))}
                </div>

                <OperationalFilters data-arato-panel="true" data-arato-filters="true" style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, padding: "12px 16px", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                  <input style={{ ...inp, width: 220 }} placeholder="Buscar produto…" value={buscaProd} onChange={e => setBuscaProd(e.target.value)} />
                  <div style={{ display: "flex", gap: 6, flex: 1, flexWrap: "wrap" }}>
                    <OperationalButton data-arato-button="toggle" onClick={() => setFiltroCult("todos")} style={{ padding: "5px 12px", borderRadius: 20, border: "0.5px solid", borderColor: filtroCult === "todos" ? "#111111" : "var(--border-table)", background: filtroCult === "todos" ? "#E8E8E8" : "transparent", color: filtroCult === "todos" ? "#0D0D0D" : "#666", fontSize: 12, cursor: "pointer", fontWeight: filtroCult === "todos" ? 600 : 400 }}>
                      Todos ({prodBase.length})
                    </OperationalButton>
                    {/* Filtros pelas culturas reais da fazenda */}
                    {culturasList.filter(c => c.ativa).map(c => {
                      const qtd = prodBase.filter(i =>
                        i.cultura_id === c.id ||
                        (i.subgrupo ?? "").toLowerCase() === c.nome.toLowerCase()
                      ).length;
                      if (qtd === 0) return null;
                      return (
                        <OperationalButton data-arato-button="toggle" key={c.id} onClick={() => setFiltroCult(c.id)}
                          style={{ padding: "5px 12px", borderRadius: 20, border: "0.5px solid",
                            borderColor: filtroCult === c.id ? "#111111" : "var(--border-table)",
                            background: filtroCult === c.id ? "#E8E8E8" : "transparent",
                            color: filtroCult === c.id ? "#0D0D0D" : "#666",
                            fontSize: 12, cursor: "pointer", fontWeight: filtroCult === c.id ? 600 : 400 }}>
                          {c.nome} ({qtd})
                        </OperationalButton>
                      );
                    })}
                  </div>
                  <OperationalButton data-arato-button="secondary"
                    style={{ ...btnE, padding: "6px 12px", fontSize: 12, opacity: seedingProdutos ? 0.6 : 1 }}
                    disabled={seedingProdutos}
                    title="Cadastra os produtos agrícolas padrão que ainda não existem e preenche o NCM vazio dos produtos (NCM de grão para venda)"
                    onClick={async () => {
                      if (!fazIdEff) return;
                      setSeedingProdutos(true);
                      try {
                        const r = await seederProdutosAgricolas(fazIdEff);
                        const lista = await listarInsumosParaConta(contaId, fazIdEff ?? undefined);
                        setInsumos(lista);
                        setInsumosPA(lista.filter(i => i.categoria === "produto_agricola"));
                        const partes = [r.novos ? `${r.novos} produto(s) padrão cadastrado(s)` : "", r.ncmPreenchidos ? `NCM preenchido em ${r.ncmPreenchidos} produto(s)` : ""].filter(Boolean);
                        alert(partes.length
                          ? `${partes.join(" e ")}. O NCM é o de grão para venda (não semente) — confira com o contador e ajuste no Editar se precisar.`
                          : "Todos os produtos padrão já estão cadastrados e com NCM.");
                      } catch (e: unknown) {
                        alert("Erro: " + ((e as {message?:string})?.message ?? String(e)));
                      } finally {
                        setSeedingProdutos(false);
                      }
                    }}
                  >
                    {seedingProdutos ? "Carregando…" : "↺ Carregar Padrões"}
                  </OperationalButton>
                  <OperationalButton data-arato-button="primary" style={btnV} onClick={() => abrirModalProd()}>+ Novo Produto</OperationalButton>
                </OperationalFilters>

                <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                  {prodFiltr.length === 0 ? (
                    <div style={{ padding: 40, textAlign: "center", color: "#444", fontSize: 13 }}>
                      {buscaProd ? `Nenhum produto encontrado para "${buscaProd}"` : "Nenhum produto agrícola cadastrado. Clique em '↺ Carregar Padrões' ou use '+ Novo Produto'."}
                    </div>
                  ) : (
                    <>
                    {/* Ativos e inativos em blocos separados: inativo não aparece nos seletores (NF, pedido, lavoura) */}
                    {([["Ativos", prodFiltr.filter(x => x.ativo !== false), false], ["Inativos", prodFiltr.filter(x => x.ativo === false), true]] as [string, Insumo[], boolean][])
                      .filter(([, l, inativos]) => !inativos || l.length > 0)
                      .map(([titulo, lista, inativos]) => (
                      <details key={titulo} open={!inativos} style={{ marginBottom: inativos ? 0 : 14 }}>
                        <summary style={{ cursor: "pointer", padding: "8px 14px", fontSize: 12, fontWeight: 700, color: inativos ? "var(--text-3)" : "#0B2D50", textTransform: "uppercase", letterSpacing: "0.04em", listStyle: inativos ? undefined : "none" }}>
                          {titulo} ({lista.length}){inativos ? " — não aparecem nos seletores; clique para ver" : ""}
                        </summary>
                        {lista.length === 0 ? (
                          <div style={{ padding: "16px 14px", fontSize: 12, color: "var(--text-3)" }}>Nenhum produto ativo{buscaProd ? ` para "${buscaProd}"` : ""}.</div>
                        ) : (
                    <div style={{ opacity: inativos ? 0.75 : 1 }}>
                    <OperationalGrid data-native-cadastro-grid="true" data-op-title="Produtos Agrícolas" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                      <TH cols={["Nome do Produto", "Cultura", "NCM", "Unid.", "Estoque", "Valor Unit.", "Total em Estoque", ""]} />
                      <tbody>
                        {lista.map((ins, i) => {
                          const cultVinc = culturasList.find(c => c.id === ins.cultura_id);
                          const cultLeg  = cultMap[ins.subgrupo ?? "outros"] ?? cultMap["outros"];
                          const cultLabel = cultVinc?.nome ?? cultLeg?.label ?? ins.subgrupo ?? "—";
                          const cultBg    = cultVinc ? "#E8E8E8" : (cultLeg?.bg ?? "#F1EFE8");
                          const cultCl    = cultVinc ? "#0D0D0D" : (cultLeg?.cl ?? "var(--text-2)");
                          const ncmFinal  = fmtNcm(ins.ncm || cultVinc?.ncm) || "—";
                          const total = ins.estoque * ins.valor_unitario;
                          return (
                            <tr key={ins.id} style={{ borderBottom: i < lista.length - 1 ? "0.5px solid var(--border-row)" : "none" }}>
                              <td style={{ padding: "10px 14px" }}>
                                <div style={{ fontWeight: 600, fontSize: 13, color: "var(--text-1)" }}>{ins.nome}</div>
                              </td>
                              <td style={{ padding: "10px 14px", textAlign: "center" }}>
                                <span style={{ fontSize: 10, background: cultBg, color: cultCl, padding: "2px 8px", borderRadius: 8, fontWeight: 600 }}>{cultLabel}</span>
                              </td>
                              <td style={{ padding: "10px 10px", textAlign: "center", fontSize: 11, fontFamily: "monospace", color: ncmFinal === "—" ? "#aaa" : "var(--text-2)" }}>{ncmFinal}</td>
                              <td style={{ padding: "10px 14px", textAlign: "center", fontSize: 12 }}>{ins.unidade}</td>
                              <td style={{ padding: "10px 14px", textAlign: "right", fontWeight: 600 }}>{ins.estoque.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}</td>
                              <td style={{ padding: "10px 14px", textAlign: "right", fontSize: 12 }}>{ins.valor_unitario.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</td>
                              <td style={{ padding: "10px 14px", textAlign: "right", fontWeight: 700, color: "#111111" }}>{total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</td>
                              <td style={{ padding: "10px 14px", textAlign: "right" }}><NativeRowActions>
                                <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                                  <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => abrirModalProd(ins)}>Editar</OperationalButton>
                                  <OperationalButton data-arato-button="secondary" style={btnE} title={ins.ativo === false ? "Voltar a aparecer nos seletores" : "Esconder dos seletores (NF, pedido, lavoura); histórico e Kardex continuam"} onClick={async () => { const novo = ins.ativo === false; try { await atualizarInsumo(ins.id, { ativo: novo }); setInsumos(x => x.map(r => r.id === ins.id ? { ...r, ativo: novo } : r)); } catch (e) { alert((e as { message?: string })?.message || "Falha ao alterar. A coluna ativo existe no banco? (Seção 337)"); } }}>{ins.ativo === false ? "Reativar" : "Desativar"}</OperationalButton>
                                  <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="danger" style={btnX} onClick={() => { if (confirm(`Excluir "${ins.nome}"?`)) excluirInsumo(ins.id).then(() => setInsumos(x => x.filter(r => r.id !== ins.id))); }}>✕</OperationalButton>
                                </div>
                              </NativeRowActions></td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr style={{ background: "var(--bg-page)" }}>
                          <td colSpan={6} style={{ padding: "8px 14px", fontSize: 11, color: "var(--text-2)" }}>{lista.length} produto{lista.length === 1 ? "" : "s"}{inativos ? " inativo" + (lista.length === 1 ? "" : "s") : ""}</td>
                          <td style={{ padding: "8px 14px", textAlign: "right", fontWeight: 700, color: "#111111" }}>
                            {lista.reduce((t, x) => t + x.estoque * x.valor_unitario, 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                          </td>
                          <td />
                        </tr>
                      </tfoot>
                    </OperationalGrid>
                    </div>
                        )}
                      </details>
                    ))}
                    </>
                  )}
                </div>

                {modalIns && editIns?.categoria === "produto_agricola" || (modalIns && fIns.categoria === "produto_agricola") ? (
                  <Modal titulo={editIns ? `Editar: ${editIns.nome}` : "Novo Produto Agrícola"} onClose={() => setModalIns(false)} width={720}>
                    <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14 }}>
                      {/* Cultura — fonte do NCM padrão */}
                      <div>
                        <label data-arato-label="true" style={lbl}>Cultura *</label>
                        <SelectField style={inp} value={fIns.cultura_id}
                          onChange={e => {
                            const cult = culturasList.find(c => c.id === e.target.value);
                            setFIns(p => ({ ...p, cultura_id: e.target.value, ncm: cult?.ncm ?? p.ncm, subgrupo: cult?.nome ?? p.subgrupo, unidade: (cult?.unidade ?? p.unidade) as Insumo["unidade"] }));
                          }}>
                          <option value="">— Selecione —</option>
                          {culturasList.filter(c => c.ativa).map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                        </SelectField>
                      </div>
                      {/* NCM — auto-preenchido da cultura, editável para subprodutos (ex: Caroço de Algodão) */}
                      <div>
                        <label data-arato-label="true" style={lbl}>NCM * <span style={{ fontWeight: 400, color: "var(--text-3)" }}>(vai na NF de venda)</span></label>
                        <input style={inp} value={fIns.ncm}
                          onChange={e => setFIns(p => ({ ...p, ncm: e.target.value }))}
                          placeholder={ncmPadraoDoProduto(fIns.nome)?.ncm ? `Sugestão: ${ncmPadraoDoProduto(fIns.nome)!.ncm}` : "Ex: 1201.90.00"} maxLength={12} />
                        {!fIns.ncm.trim() && ncmPadraoDoProduto(fIns.nome) && (
                          <button type="button" onClick={() => setFIns(p => ({ ...p, ncm: ncmPadraoDoProduto(p.nome)!.ncm }))} style={{ marginTop: 3, border: "none", background: "none", padding: 0, color: "#1A4870", fontSize: 10, cursor: "pointer", textDecoration: "underline" }}>
                            Usar {ncmPadraoDoProduto(fIns.nome)!.ncm} — {ncmPadraoDoProduto(fIns.nome)!.descricao}
                          </button>
                        )}
                        {fIns.ncm && fIns.ncm !== (culturasList.find(c => c.id === fIns.cultura_id)?.ncm ?? "") && (
                          <div style={{ fontSize: 10, color: "#C9921B", marginTop: 2 }}>NCM diferente do padrão da cultura — verifique se é intencional</div>
                        )}
                      </div>
                      {/* Unidade */}
                      <div>
                        <label data-arato-label="true" style={lbl}>Unidade *</label>
                        <SelectField style={inp} value={fIns.unidade} onChange={e => setFIns(p => ({ ...p, unidade: e.target.value as Insumo["unidade"] }))}>
                          <OpcoesUnidade base={[["sc", "sc (sacas 60kg)"], ["@", "@ (arrobas 15kg)"], "kg", ["t", "t (tonelada)"], "fardo", "cx", "outros"]} atual={fIns.unidade} />
                        </SelectField>
                      </div>
                      {/* Nome do produto */}
                      <div style={{ gridColumn: "1/-1" }}>
                        <label data-arato-label="true" style={lbl}>Nome do Produto *</label>
                        <input style={inp}
                          placeholder="Ex: Soja em Grão, Soja Convencional, Milho em Grão, Algodão em Pluma, Caroço de Algodão"
                          value={fIns.nome} onChange={e => setFIns(p => ({ ...p, nome: e.target.value }))} />
                        <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 3 }}>
                          Este nome, o NCM e a unidade vão na NF-e de venda (Faturamento e venda avulsa).
                        </div>
                      </div>
                      {/* Depósito e estoque */}
                      <div>
                        <label data-arato-label="true" style={lbl}>Depósito / Armazém padrão</label>
                        <SelectBusca style={inp} value={fIns.deposito_id} onChange={v => setFIns(p => ({ ...p, deposito_id: v }))}
                          placeholder="— Selecione —" options={depositos.filter(d => d.ativo).map(d => ({ value: d.id, label: rotuloDeposito(d) }))} />
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Estoque atual</label>
                        <InputNumerico style={inp} decimais={3} value={fIns.estoque} onChange={v => setFIns(p => ({ ...p, estoque: v }))} />
                      </div>
                      {campoFazendaSaldo()}
                      <div>
                        <label data-arato-label="true" style={lbl}>Valor unitário (R$/{fIns.unidade})</label>
                        <InputMonetario style={inp} value={fIns.valor_unitario} onChange={v => setFIns(p => ({ ...p, valor_unitario: String(v) }))} />
                      </div>
                      {parseFloat(fIns.estoque) > 0 && parseFloat(fIns.valor_unitario) > 0 && (
                        <div style={{ gridColumn: "1/-1", background: "#E8E8E8", borderRadius: 8, padding: "8px 12px", fontSize: 12, color: "#0D0D0D" }}>
                          Valor em estoque: <strong>{(parseFloat(fIns.estoque) * parseFloat(fIns.valor_unitario)).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</strong>
                        </div>
                      )}
                      <div style={{ gridColumn: "1/-1", display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 4 }}>
                        <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalIns(false); setErroModal(""); }}>Cancelar</OperationalButton>
                        {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6, gridColumn: "1/-1" }}>{erroModal}</div>}
                        <OperationalButton data-arato-button="primary" style={{ ...btnV, opacity: salvando ? 0.5 : 1 }}
                          disabled={salvando} onClick={salvarProd}>
                          {salvando ? "Salvando…" : "Salvar"}
                        </OperationalButton>
                      </div>
                    </div>
                  </Modal>
                ) : null}
              </div>
            );
          })()}

          {/* ══ ITENS GERAIS ══ */}
          {aba === "itens" && (() => {
            // Categorias canônicas — "geral" é a nova padrão; legados continuam exibidos
            const CATS_IT: { key: Insumo["categoria"]; label: string; bg: string; cl: string }[] = [
              { key: "geral",       label: "Geral",         bg: "#F1F5F9", cl: "#475569" },
              { key: "peca",        label: "Peça",          bg: "#EDE9FB", cl: "#4B3B9B" },
              { key: "material",    label: "Material",      bg: "#FEF3E2", cl: "#7A4300" },
              { key: "uso_consumo", label: "Uso/Consumo",   bg: "#FBF3E0", cl: "#8B5E14" },
              { key: "escritorio",  label: "Escritório",    bg: "#F0F9F2", cl: "#167A3C" },
              { key: "outros",      label: "Outros",        bg: "#F1EFE8", cl: "#666"    },
            ];
            const catItMap = Object.fromEntries(CATS_IT.map(c => [c.key, c]));
            // inclui legados no filtro — combustivel está na própria aba, não aparece aqui
            const CATS_IT_KEYS: Insumo["categoria"][] = ["geral","peca","material","uso_consumo","escritorio","outros"];

            const itBase = insumos.filter(i => CATS_IT_KEYS.includes(i.categoria));

            const itFiltr = itBase.filter(i => {
              const matchCat   = filtroIt === "todos" || i.categoria === filtroIt;
              const matchBusca = !buscaIt || i.nome.toLowerCase().includes(buscaIt.toLowerCase()) || (i.fabricante ?? "").toLowerCase().includes(buscaIt.toLowerCase());
              return matchCat && matchBusca;
            });

            const totalValorIt = itFiltr.reduce((s, i) => s + (i.estoque * i.valor_unitario), 0);
            const abaixoMinIt  = itBase.filter(i => i.estoque < i.estoque_minimo).length;

            const SUBCAT_GERAIS = ["Peças e Manutenção","Materiais de Obra","Uso e Consumo","Escritório e Papelaria","Ferramentas","EPI / Segurança","Outros"];

            const abrirModalIt = (ins?: Insumo) => {
              setEditIns(ins ?? null);
              setFIns(ins ? {
                nome: ins.nome, categoria: ins.categoria, subgrupo: ins.subgrupo ?? "",
                cultura_id: "", ncm: ins.ncm ?? "",
                unidade: ins.unidade, fabricante: ins.fabricante ?? "",
                estoque: String(ins.estoque), estoque_minimo: String(ins.estoque_minimo),
                valor_unitario: String(ins.valor_unitario), lote: ins.lote ?? "", validade: ins.validade ?? "",
                deposito_id: ins.deposito_id ?? "", bomba_id: ins.bomba_id ?? "", principio_ativo_id: "",
                numero_serie: ins.numero_serie ?? "", foto_url: ins.foto_url ?? "",
              } : { nome: "", categoria: "geral" as Insumo["categoria"], subgrupo: "", cultura_id: "", ncm: "", unidade: "un", fabricante: "", estoque: "0", estoque_minimo: "0", valor_unitario: "0", lote: "", validade: "", deposito_id: "", bomba_id: "", principio_ativo_id: "", numero_serie: "", foto_url: "" });
              setFFazSaldo(""); setFDataSaldo(""); setModalIns(true);
            };

            const salvarIt = async () => {
              if (!fIns.nome.trim()) { setErroModal("Preencha: Nome"); return; }
              if (faltaFazendaSaldo()) { setErroModal("Escolha a fazenda do saldo inicial (ou um depósito padrão)."); return; }
              setErroModal("");
              setSalvando(true);
              try {
                const payload: Omit<Insumo, "id" | "created_at"> = {
                  fazenda_id: editIns ? (fazIdEff)! : fazendaDoItemNovo(), nome: fIns.nome.trim(),
                  categoria: fIns.categoria,
                  subgrupo: fIns.subgrupo || undefined,
                  unidade: fIns.unidade,
                  fabricante: fIns.fabricante || undefined,
                  estoque: parseFloat(fIns.estoque) || 0,
                  estoque_minimo: parseFloat(fIns.estoque_minimo) || 0,
                  valor_unitario: parseFloat(fIns.valor_unitario) || 0,
                  lote: fIns.lote || undefined, validade: fIns.validade || undefined,
                  deposito_id: fIns.deposito_id || undefined,
                  numero_serie: fIns.numero_serie || undefined,
                  foto_url: fIns.foto_url || undefined,
                  ncm: fIns.ncm.trim() || undefined,
                  tipo: "produto",
                };
                if (editIns) {
                  // Estoque não se altera pelo cadastro (só por Ajuste de Estoque): o valor do formulário pode estar
                  // desatualizado (achado 30/10/2026: salvar depois de estornar a NF recriou o saldo como "ajuste")
                  const semEstoque: Partial<typeof payload> = { ...payload };
                  delete semEstoque.estoque;
                  await atualizarInsumo(editIns.id, semEstoque);
                  setInsumos(x => x.map(r => r.id === editIns.id ? { ...r, ...semEstoque } : r));
                } else {
                  const n = await criarInsumo(payload);
                  await gravarDataSaldoInicial(n.id);
                  setInsumos(x => [...x, n].sort((a, b) => a.nome.localeCompare(b.nome)));
                }
                setModalIns(false);
              } catch (e: unknown) { setErroModal((e as {message?:string})?.message || JSON.stringify(e)); }
              finally { setSalvando(false); }
            };

            return (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div data-arato-kpis="true" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 }}>
                  {[
                    { label: "Total de itens",   valor: itBase.length.toString(),       cor: "var(--text-1)" },
                    { label: "Abaixo do mínimo", valor: abaixoMinIt.toString(),          cor: abaixoMinIt > 0 ? "#E24B4A" : "#444" },
                    { label: "Valor em estoque", valor: totalValorIt.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }), cor: "#111111" },
                    { label: "No filtro",        valor: itFiltr.length.toString(),       cor: "#444444" },
                  ].map((s, i) => (
                    <div data-arato-statistic="display" key={i} style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 10, padding: "12px 16px" }}>
                      <div style={{ fontSize: 11, color: "#444", marginBottom: 4 }}>{s.label}</div>
                      <div style={{ fontSize: 18, fontWeight: 700, color: s.cor }}>{s.valor}</div>
                    </div>
                  ))}
                </div>

                <OperationalFilters data-arato-panel="true" data-arato-filters="true" style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, padding: "12px 16px", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                  <input style={{ ...inp, width: 220 }} placeholder="Buscar item…" value={buscaIt} onChange={e => setBuscaIt(e.target.value)} />
                  <div style={{ display: "flex", gap: 6, flex: 1, flexWrap: "wrap" }}>
                    <OperationalButton data-arato-button="toggle" onClick={() => setFiltroIt("todos")} style={{ padding: "5px 12px", borderRadius: 20, border: "0.5px solid", borderColor: filtroIt === "todos" ? "#111111" : "var(--border-table)", background: filtroIt === "todos" ? "#E8E8E8" : "transparent", color: filtroIt === "todos" ? "#0D0D0D" : "#666", fontSize: 12, cursor: "pointer", fontWeight: filtroIt === "todos" ? 600 : 400 }}>
                      Todos ({itBase.length})
                    </OperationalButton>
                    {CATS_IT.map(c => {
                      const qtd = itBase.filter(i => i.categoria === c.key).length;
                      if (qtd === 0) return null;
                      return (
                        <OperationalButton data-arato-button="toggle" key={c.key} onClick={() => setFiltroIt(c.key)} style={{ padding: "5px 12px", borderRadius: 20, border: "0.5px solid", borderColor: filtroIt === c.key ? c.cl : "var(--border-table)", background: filtroIt === c.key ? c.bg : "transparent", color: filtroIt === c.key ? c.cl : "#666", fontSize: 12, cursor: "pointer", fontWeight: filtroIt === c.key ? 600 : 400 }}>
                          {c.label} ({qtd})
                        </OperationalButton>
                      );
                    })}
                  </div>
                  <OperationalButton data-arato-button="primary" style={btnV} onClick={() => abrirModalIt()}>+ Novo Item</OperationalButton>
                </OperationalFilters>

                <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                  {itFiltr.length === 0 ? (
                    <div style={{ padding: 40, textAlign: "center", color: "#444", fontSize: 13 }}>
                      {buscaIt ? `Nenhum item encontrado para "${buscaIt}"` : "Nenhum item geral cadastrado. Use '+ Novo Item' para peças, materiais, escritório, ferramentas, etc."}
                    </div>
                  ) : (
                    <OperationalGrid data-native-cadastro-grid="true" data-op-title="Itens Gerais" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                      <TH cols={["Nome / Fabricante", "Subcategoria", "Unid.", "Estoque", "Mín.", "Valor Unit.", "Total", ""]} />
                      <tbody>
                        {itFiltr.map((ins, i) => {
                          const cat = catItMap[ins.categoria] ?? { label: ins.categoria, bg: "#F1F5F9", cl: "#475569" };
                          const abaixo = ins.estoque < ins.estoque_minimo;
                          const total  = ins.estoque * ins.valor_unitario;
                          return (
                            <tr key={ins.id} style={{ borderBottom: i < itFiltr.length - 1 ? "0.5px solid var(--border-row)" : "none", background: abaixo ? "#FFFAF5" : "transparent" }}>
                              <td style={{ padding: "10px 14px" }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                  {ins.foto_url && <img src={ins.foto_url} alt="" style={{ width: 32, height: 32, objectFit: "cover", borderRadius: 5, border: "0.5px solid var(--border-table)", flexShrink: 0 }} />}
                                  <div>
                                    <div style={{ fontWeight: 600, fontSize: 13 }}>{ins.nome}</div>
                                    {ins.fabricante && <div style={{ fontSize: 11, color: "var(--text-2)" }}>{ins.fabricante}</div>}
                                    {ins.numero_serie && <div style={{ fontSize: 10, color: "var(--text-2)" }}>Nº série: {ins.numero_serie}</div>}
                                  </div>
                                </div>
                              </td>
                              <td style={{ padding: "10px 14px", textAlign: "center" }}>
                                {ins.subgrupo
                                  ? <span style={{ fontSize: 11, background: "#F1F5F9", color: "#475569", padding: "2px 8px", borderRadius: 8 }}>{ins.subgrupo}</span>
                                  : <span style={{ fontSize: 10, background: cat.bg, color: cat.cl, padding: "2px 8px", borderRadius: 8, fontWeight: 600 }}>{cat.label}</span>}
                              </td>
                              <td style={{ padding: "10px 14px", textAlign: "center", fontSize: 12 }}>{ins.unidade}</td>
                              <td style={{ padding: "10px 14px", textAlign: "right", fontWeight: 600, color: abaixo ? "#E24B4A" : "var(--text-1)" }}>
                                {ins.estoque.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}
                                {abaixo && <span style={{ marginLeft: 5, fontSize: 9, background: "#FCEBEB", color: "#791F1F", padding: "1px 5px", borderRadius: 6 }}>⚠ baixo</span>}
                              </td>
                              <td style={{ padding: "10px 14px", textAlign: "right", fontSize: 12 }}>{ins.estoque_minimo.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}</td>
                              <td style={{ padding: "10px 14px", textAlign: "right", fontSize: 12 }}>{ins.valor_unitario.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</td>
                              <td style={{ padding: "10px 14px", textAlign: "right", fontWeight: 700, color: "var(--text-1)", fontSize: 12 }}>{total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</td>
                              <td style={{ padding: "10px 14px", textAlign: "right" }}><NativeRowActions>
                                <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                                  <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => abrirModalIt(ins)}>Editar</OperationalButton>
                                  <OperationalButton data-arato-button="secondary" style={btnE} title={ins.ativo === false ? "Voltar a aparecer nos seletores" : "Esconder dos seletores (NF, pedido, lavoura); histórico e Kardex continuam"} onClick={async () => { const novo = ins.ativo === false; try { await atualizarInsumo(ins.id, { ativo: novo }); setInsumos(x => x.map(r => r.id === ins.id ? { ...r, ativo: novo } : r)); } catch (e) { alert((e as { message?: string })?.message || "Falha ao alterar. A coluna ativo existe no banco? (Seção 337)"); } }}>{ins.ativo === false ? "Reativar" : "Desativar"}</OperationalButton>
                                  <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="danger" style={btnX} onClick={() => { if (confirm(`Excluir "${ins.nome}"?`)) excluirInsumo(ins.id).then(() => setInsumos(x => x.filter(r => r.id !== ins.id))); }}>✕</OperationalButton>
                                </div>
                              </NativeRowActions></td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr style={{ background: "var(--bg-page)" }}>
                          <td colSpan={6} style={{ padding: "8px 14px", fontSize: 11, color: "var(--text-2)" }}>{itFiltr.length} itens</td>
                          <td style={{ padding: "8px 14px", textAlign: "right", fontWeight: 700, color: "#111111" }}>
                            {totalValorIt.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                          </td>
                          <td />
                        </tr>
                      </tfoot>
                    </OperationalGrid>
                  )}
                </div>

                {modalIns && CATS_IT_KEYS.includes(fIns.categoria) && (
                  <Modal titulo={editIns ? `Editar: ${editIns.nome}` : "Novo Item Geral"} onClose={() => setModalIns(false)} width={680}>
                    <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                      <div style={{ gridColumn: "1/-1" }}>
                        <label data-arato-label="true" style={lbl}>Nome *</label>
                        <input style={inp} placeholder="Ex: Filtro de óleo, Graxeira, Resma de papel" value={fIns.nome} onChange={e => setFIns(p => ({ ...p, nome: e.target.value }))} />
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Subcategoria</label>
                        <input list="subcat-gerais-list" style={inp} placeholder="Ex: Peças e Manutenção" value={fIns.subgrupo} onChange={e => setFIns(p => ({ ...p, subgrupo: e.target.value }))} />
                        <datalist id="subcat-gerais-list">{SUBCAT_GERAIS.map(s => <option key={s} value={s} />)}</datalist>
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Unidade *</label>
                        <SelectField style={inp} value={fIns.unidade} onChange={e => setFIns(p => ({ ...p, unidade: e.target.value as Insumo["unidade"] }))}>
                          <OpcoesUnidade base={[["un", "un (unidade)"], "kg", "bag", ["L", "L (litros)"], ["m", "m (metro)"], ["m2", "m² (metro quadrado)"], ["cx", "cx (caixa)"], "dose", ["pc", "pc (peça)"], "par", "outros"]} atual={fIns.unidade} />
                        </SelectField>
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Fabricante / Marca</label>
                        <input style={inp} placeholder="Ex: Bosch, 3M" value={fIns.fabricante} onChange={e => setFIns(p => ({ ...p, fabricante: e.target.value }))} />
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>NCM</label>
                        <input style={inp} value={fIns.ncm} onChange={e => setFIns(p => ({ ...p, ncm: e.target.value }))} placeholder="Ex: 8421.23.00" maxLength={12} />
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Estoque atual</label>
                        <InputNumerico style={inp} decimais={3} value={fIns.estoque} onChange={v => setFIns(p => ({ ...p, estoque: v }))} />
                      </div>
                      {campoFazendaSaldo()}
                      <div>
                        <label data-arato-label="true" style={lbl}>Estoque mínimo</label>
                        <InputNumerico style={inp} decimais={3} value={fIns.estoque_minimo} onChange={v => setFIns(p => ({ ...p, estoque_minimo: v }))} />
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Valor unitário (R$)</label>
                        <InputMonetario style={inp} value={fIns.valor_unitario} onChange={v => setFIns(p => ({ ...p, valor_unitario: String(v) }))} />
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Depósito padrão</label>
                        <SelectBusca style={inp} value={fIns.deposito_id} onChange={v => setFIns(p => ({ ...p, deposito_id: v }))}
                          placeholder="— Selecione —" options={depositos.filter(d => d.ativo).map(d => ({ value: d.id, label: rotuloDeposito(d) }))} />
                      </div>
                      {fIns.subgrupo === "Peças e Manutenção" && (
                        <>
                          <div>
                            <label data-arato-label="true" style={lbl}>Número de Série</label>
                            <input style={inp} placeholder="Ex: SN-2024-88231" value={fIns.numero_serie} onChange={e => setFIns(p => ({ ...p, numero_serie: e.target.value }))} />
                          </div>
                          <div>
                            <label data-arato-label="true" style={lbl}>Foto do Produto</label>
                            <input type="file" accept="image/*" style={{ ...inp, padding: 6 }}
                              onChange={async e => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                setFotoItUploading(true);
                                try {
                                  const ext  = file.name.split(".").pop() ?? "jpg";
                                  const path = `itens-gerais/${fazIdEff}/${Date.now()}.${ext}`;
                                  const { data: up, error: upErr } = await supabase.storage.from("arquivos").upload(path, file, { upsert: true });
                                  if (upErr) throw upErr;
                                  const { data: { publicUrl } } = supabase.storage.from("arquivos").getPublicUrl(up.path);
                                  setFIns(p => ({ ...p, foto_url: publicUrl }));
                                } catch (err) { setErroModal(`Erro no upload: ${(err as Error).message}`); }
                                setFotoItUploading(false);
                              }} />
                            {fotoItUploading && <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 4 }}>Enviando…</div>}
                            {fIns.foto_url && !fotoItUploading && (
                              <div style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 8 }}>
                                <img src={fIns.foto_url} alt="Foto do produto" style={{ width: 48, height: 48, objectFit: "cover", borderRadius: 6, border: "0.5px solid var(--border-table)" }} />
                                <OperationalButton data-arato-button="secondary" style={{ ...btnR, padding: "4px 8px", fontSize: 11 }} onClick={() => setFIns(p => ({ ...p, foto_url: "" }))}>Remover</OperationalButton>
                              </div>
                            )}
                          </div>
                        </>
                      )}
                      {parseFloat(fIns.estoque) > 0 && parseFloat(fIns.valor_unitario) > 0 && (
                        <div style={{ gridColumn: "1/-1", background: "#E8E8E8", borderRadius: 8, padding: "8px 12px", fontSize: 12, color: "#0D0D0D" }}>
                          Valor em estoque: <strong>{(parseFloat(fIns.estoque) * parseFloat(fIns.valor_unitario)).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</strong>
                        </div>
                      )}
                      <div style={{ gridColumn: "1/-1", display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 4 }}>
                        <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalIns(false); setErroModal(""); }}>Cancelar</OperationalButton>
                        {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
                        <OperationalButton data-arato-button="primary" style={{ ...btnV, opacity: salvando ? 0.5 : 1 }} disabled={salvando} onClick={salvarIt}>
                          {salvando ? "Salvando…" : "Salvar"}
                        </OperationalButton>
                      </div>
                    </div>
                  </Modal>
                )}
              </div>
            );
          })()}

          {/* ══ DEPÓSITOS ══ */}
          {aba === "depositos" && (
            <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
              <div style={{ padding: "14px 18px", borderBottom: "0.5px solid var(--border-row)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <div style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 14 }}>Depósitos e Armazéns <span style={{ fontSize: 11, color: "#444", fontWeight: 400 }}>({depositos.filter(d => d.ativo).length} ativos)</span></div>
                  <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>Armazéns, silos e galpões para estoque de grãos e insumos</div>
                </div>
                <OperationalButton data-arato-button="primary" style={btnV} onClick={() => abrirModalDep()}>+ Novo Depósito</OperationalButton>
              </div>
              <OperationalGrid data-native-cadastro-grid="true" data-op-title="Depósitos e Armazéns" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                <TH cols={["Fazenda", "Nome", "Tipo", "Pessoa/Armazém", "Capacidade (sc)", "Status", ""]} />
                <tbody>
                  {depositos.length === 0 && <tr><td colSpan={7} style={{ padding: 32, textAlign: "center", color: "#444" }}>Nenhum depósito cadastrado</td></tr>}
                  {depositos.map((d, i, arr) => {
                    const corTipo: Record<string, [string,string]> = {
                      insumo_fazenda:   ["#E8E8E8","#0D0D0D"],
                      armazem_fazenda:  ["#E6F1FB","#0C447C"],
                      almoxarifado:     ["#FAEEDA","#633806"],
                      oficina:          ["#F1EFE8","var(--text-2)"],
                      terceiro:         ["#FBF3E0","#C9921B"],
                      armazem_terceiro: ["#F5F3FF","#7C3AED"],
                    };
                    const labelTipoDep: Record<string,string> = {
                      insumo_fazenda:   "Insumo - Fazenda",
                      armazem_fazenda:  "Armazém/Silo - Fazenda",
                      almoxarifado:     "Almoxarifado - Fazenda",
                      oficina:          "Oficina - Fazenda",
                      terceiro:         "Depósito de Terceiros",
                      armazem_terceiro: "Armazém Terceiro",
                    };
                    const [bg, cl] = corTipo[d.tipo] ?? ["#F1EFE8","var(--text-2)"];
                    const pessoaVinc = d.pessoa_id ? pessoas.find(p => p.id === d.pessoa_id)?.nome : null;
                    const fazendaNomeDep = fazendas.find(f => f.id === d.fazenda_id)?.nome ?? "—";
                    return (
                      <tr key={d.id} style={{ borderBottom: i < arr.length - 1 ? "0.5px solid var(--border-row)" : "none" }}>
                        <td style={{ padding: "10px 14px", fontSize: 12, color: "var(--text-2)" }}>{fazendaNomeDep}</td>
                        <td style={{ padding: "10px 14px", color: "var(--text-1)", fontWeight: 600 }}>{d.nome}</td>
                        <td style={{ padding: "10px 14px", textAlign: "center" }}>{badge(labelTipoDep[d.tipo] ?? d.tipo, bg, cl)}</td>
                        <td style={{ padding: "10px 14px", fontSize: 12, color: pessoaVinc ? "#7C3AED" : "var(--text-3)" }}>{pessoaVinc ?? "—"}</td>
                        <td style={{ padding: "10px 14px", textAlign: "center", color: "var(--text-1)" }}>{d.capacidade_sc ? d.capacidade_sc.toLocaleString("pt-BR") + " sc" : "—"}</td>
                        <td style={{ padding: "10px 14px", textAlign: "center" }}>{badge(d.ativo ? "Ativo" : "Inativo", d.ativo ? "#E8E8E8" : "#F1EFE8", d.ativo ? "#0D0D0D" : "var(--text-2)")}</td>
                        <td style={{ padding: "10px 14px", textAlign: "right" }}><NativeRowActions>
                          <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                            <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => abrirModalDep(d)}>Editar</OperationalButton>
                            <OperationalButton data-arato-button="toggle"
                              style={{ padding: "4px 10px", fontSize: 11, background: d.ativo ? "#FBF3E0" : "#DCFCE7", color: d.ativo ? "#C9921B" : "#16A34A", border: `0.5px solid ${d.ativo ? "#C9921B50" : "#16A34A50"}`, borderRadius: 6, cursor: "pointer" }}
                              onClick={async () => {
                                const novoAtivo = !d.ativo;
                                await atualizarDeposito(d.id, { ativo: novoAtivo });
                                setDepositos(x => x.map(r => r.id === d.id ? { ...r, ativo: novoAtivo } : r));
                              }}>
                              {d.ativo ? "Desativar" : "Ativar"}
                            </OperationalButton>
                            <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="danger" style={btnX} onClick={async () => {
                              if (!confirm("Excluir depósito? Esta ação não pode ser desfeita.")) return;
                              try {
                                await excluirDeposito(d.id);
                                setDepositos(x => x.filter(r => r.id !== d.id));
                              } catch (err: unknown) {
                                const msg = String((err as {message?: string}).message ?? err);
                                if (msg.includes("foreign key") || msg.includes("violates") || msg.includes("FK")) {
                                  alert("Não é possível excluir: este depósito está vinculado a insumos ou movimentações de estoque.\n\nClique em 'Desativar' para ocultá-lo dos seletores sem perder o histórico.");
                                } else {
                                  alert(`Erro ao excluir depósito:\n${msg}`);
                                }
                              }
                            }}>✕</OperationalButton>
                          </div>
                        </NativeRowActions></td>
                      </tr>
                    );
                  })}
                </tbody>
              </OperationalGrid>
            </div>
          )}

          {/* ══ FUNCIONÁRIOS ══ */}
          {aba === "funcionarios" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div data-arato-tabs="true" style={{ display: "flex", gap: 0, background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 8, overflow: "hidden", alignSelf: "flex-start" }}>
                {([{ k: "funcionarios", label: "Funcionários" }, { k: "funcoes", label: "Funções" }] as { k: "funcionarios" | "funcoes"; label: string }[]).map(s => (
                  <OperationalButton data-arato-tab-active={subAbaFunc === s.k} data-arato-tab="true" data-arato-button="toggle" key={s.k} onClick={() => setSubAbaFunc(s.k)} style={{ padding: "8px 18px", border: "none", cursor: "pointer", fontSize: 12, background: subAbaFunc === s.k ? "#111111" : "transparent", color: subAbaFunc === s.k ? "#fff" : "#666", fontWeight: subAbaFunc === s.k ? 600 : 400 }}>{s.label}</OperationalButton>
                ))}
              </div>

              {subAbaFunc === "funcoes" && (
                <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                  <div style={{ padding: "14px 18px", borderBottom: "0.5px solid var(--border-row)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <div style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 14 }}>Funções</div>
                      <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>Ex: Operador de Máquinas, Tratorista, Motorista, Mecânico</div>
                    </div>
                    <OperationalButton data-arato-button="primary" style={btnV} onClick={abrirNovaFuncao}>+ Nova Função</OperationalButton>
                  </div>
                  <OperationalGrid data-native-cadastro-grid="true" data-op-title="Funções" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                    <TH cols={["Nome", "Descrição", "Motorista", ""]} />
                    <tbody>
                      {funcoes.length === 0 && <tr><td colSpan={4} style={{ padding: 32, textAlign: "center", color: "#444" }}>Nenhuma função cadastrada</td></tr>}
                      {funcoes.map((fn, i) => (
                        <tr key={fn.id} style={{ borderBottom: i < funcoes.length - 1 ? "0.5px solid var(--border-row)" : "none" }}>
                          <td style={{ padding: "10px 14px", color: "var(--text-1)", fontWeight: 600 }}>{fn.nome}</td>
                          <td style={{ padding: "10px 14px", color: "var(--text-1)", fontSize: 12 }}>{fn.descricao || "—"}</td>
                          <td style={{ padding: "10px 14px", textAlign: "center" }}>{fn.eh_motorista ? badge("Sim", "#E6F1FB", "#0C447C") : <span style={{ color: "var(--text-3)" }}>—</span>}</td>
                          <td style={{ padding: "10px 14px", textAlign: "right" }}><NativeRowActions>
                            <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                              <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => { setEditFuncao(fn); setFFuncao({ nome: fn.nome, descricao: fn.descricao ?? "", eh_motorista: fn.eh_motorista }); setErroModal(""); setModalFuncao(true); }}>Editar</OperationalButton>
                              <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="danger" style={btnX} onClick={() => { if (confirm("Excluir função?")) excluirFuncao(fn.id).then(() => setFuncoes(x => x.filter(r => r.id !== fn.id))).catch(e => setErro(e.message)); }}>✕</OperationalButton>
                            </div>
                          </NativeRowActions></td>
                        </tr>
                      ))}
                    </tbody>
                  </OperationalGrid>
                </div>
              )}

              {subAbaFunc === "funcionarios" && <>
              {/* Cabeçalho + controles */}
              <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                <OperationalFilters data-arato-filters="true" style={{ padding: "14px 18px", borderBottom: "0.5px solid var(--border-row)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                  <div style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 14 }}>
                    Funcionários <span style={{ fontSize: 11, color: "#444", fontWeight: 400 }}>({funcs.filter(f => f.ativo).length} ativos)</span>
                  </div>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <input
                      type="search"
                      placeholder="Buscar por nome, função ou área…"
                      value={buscaFunc}
                      onChange={e => setBuscaFunc(e.target.value)}
                      style={{ ...inp, width: 260, fontSize: 12, padding: "6px 10px" }}
                    />
                    <OperationalButton data-arato-button="primary" style={btnV} onClick={() => abrirModalFunc()}>+ Novo</OperationalButton>
                  </div>
                </OperationalFilters>
                <OperationalGrid data-native-cadastro-grid="true" data-op-title="Funcionários" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                  <TH cols={["Nome", "Vínculo", "Produtor / Empresa", "Função", "Admissão", "Salário Base", "Custo Total Est.", "Status", ""]} />
                  <tbody>
                    {funcs.length === 0 && <tr><td colSpan={9} style={{ padding: 32, textAlign: "center", color: "#444" }}>Nenhum funcionário cadastrado</td></tr>}
                    {funcs.filter(f => {
                      if (!buscaFunc.trim()) return true;
                      const q = buscaFunc.toLowerCase();
                      const empregador = (produtores.find(p => p.id === f.produtor_id)?.nome ?? empresas.find(e => e.id === f.empresa_id)?.nome ?? "").toLowerCase();
                      return f.nome.toLowerCase().includes(q) ||
                        empregador.includes(q) ||
                        (f.funcao ?? "").toLowerCase().includes(q) ||
                        nomesSecundarias(f).toLowerCase().includes(q) ||
                        f.tipo.toLowerCase().includes(q) ||
                        (f.area_trabalho ?? "").toLowerCase().includes(q);
                    }).map((f, i) => {
                      const corVinc: Record<string, [string,string]> = { clt: ["#E8E8E8","#0D0D0D"], diarista: ["#FAEEDA","#633806"], empreiteiro: ["#E6F1FB","#0C447C"], outro: ["#F1EFE8","var(--text-2)"] };
                      const [bg, cl] = corVinc[f.tipo] ?? ["#F1EFE8","var(--text-2)"];
                      const sal  = f.salario_base ?? 0;
                      const comp = f.complemento_salarial ?? 0;
                      const encargos = sal > 0 ? sal * (
                        (Number(f.fgts_pct ?? 8) + Number(f.inss_empregador_pct ?? (f.usar_funrural ? 1.5 : 20)) +
                         Number(f.sat_rat_pct ?? 1) + Number(f.sistema_s_pct ?? (f.usar_funrural ? 0.2 : 5.8)) +
                         Number(f.provisao_13_pct ?? 8.33) + Number(f.provisao_ferias_pct ?? 11.11)) / 100
                      ) : 0;
                      // Encargos incidem só sobre o salário base (carteira) — o
                      // complemento salarial (por fora) entra como custo real da
                      // empresa, mas sem gerar encargo nenhum sobre ele mesmo.
                      const custoTotal = sal + encargos + comp;
                      return (
                        <tr key={f.id} style={{ borderBottom: i < funcs.length - 1 ? "0.5px solid var(--border-row)" : "none" }}>
                          <td style={{ padding: "10px 14px", color: "var(--text-1)", fontWeight: 600 }}>{f.nome}</td>
                          <td style={{ padding: "10px 14px", textAlign: "center" }}>{badge(f.tipo.toUpperCase(), bg, cl)}</td>
                          <td style={{ padding: "10px 14px", textAlign: "left", color: "var(--text-1)" }}>
                            {produtores.find(p => p.id === f.produtor_id)?.nome ?? empresas.find(e => e.id === f.empresa_id)?.nome ?? <span style={{ color: "var(--text-3)" }}>—</span>}
                            {f.empresa_id && !f.produtor_id && <div style={{ fontSize: 10, color: "var(--text-3)" }}>Empresa</div>}
                          </td>
                          <td style={{ padding: "10px 14px", textAlign: "center", color: "var(--text-1)" }}>
                            {f.funcao || "—"}
                            {nomesSecundarias(f) && <div style={{ fontSize: 10, color: "var(--text-3)" }}>+ {nomesSecundarias(f)}</div>}
                          </td>
                          <td style={{ padding: "10px 14px", textAlign: "center", color: "var(--text-1)" }}>{f.data_admissao || "—"}</td>
                          <td style={{ padding: "10px 14px", textAlign: "right", color: "var(--text-1)" }}>{sal > 0 ? `R$ ${sal.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}` : "—"}</td>
                          <td style={{ padding: "10px 14px", textAlign: "right", color: custoTotal > 0 ? "#C9921B" : "var(--text-3)", fontWeight: custoTotal > 0 ? 600 : 400 }}>{custoTotal > 0 ? `R$ ${custoTotal.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}` : "—"}</td>
                          <td style={{ padding: "10px 14px", textAlign: "center" }}>{badge(f.ativo ? "Ativo" : "Inativo", f.ativo ? "#E8E8E8" : "#F1EFE8", f.ativo ? "#0D0D0D" : "var(--text-2)")}</td>
                          <td style={{ padding: "10px 14px", textAlign: "right" }}><NativeRowActions>
                            <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                              <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => abrirModalFunc(f)}>Editar</OperationalButton>
                              <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="danger" style={btnX} onClick={() => { if (confirm("Excluir?")) excluirFuncionario(f.id).then(() => setFuncs(x => x.filter(r => r.id !== f.id))); }}>✕</OperationalButton>
                            </div>
                          </NativeRowActions></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </OperationalGrid>
              </div>
              </>}
            </div>
          )}

          {/* ══ PADRÕES DE CLASSIFICAÇÃO ══ */}
          {aba === "padroes_classificacao" && (() => {
            const COMMODITIES = ["Soja","Milho","Algodão","Sorgo","Trigo"];
            const isSoja  = (c: string) => c === "Soja";
            const isMilho = (c: string) => c.startsWith("Milho");

            const abrirModalPCls = (p?: PadraoClassificacao) => {
              setEditPCls(p ?? null);
              setFPCls(p ? {
                commodity: p.commodity, nome_padrao: p.nome_padrao, ativo: p.ativo,
                umidade_padrao: String(p.umidade_padrao),
                impureza_padrao: String(p.impureza_padrao),
                avariados_padrao: String(p.avariados_padrao),
                ardidos_max: p.ardidos_max != null ? String(p.ardidos_max) : "",
                mofados_max: p.mofados_max != null ? String(p.mofados_max) : "",
                esverdeados_max: p.esverdeados_max != null ? String(p.esverdeados_max) : "",
                quebrados_max: p.quebrados_max != null ? String(p.quebrados_max) : "",
                ph_minimo: p.ph_minimo != null ? String(p.ph_minimo) : "",
                carunchados_max: p.carunchados_max != null ? String(p.carunchados_max) : "",
                kg_saca: String(p.kg_saca),
              } : {
                commodity: "Soja", nome_padrao: "", ativo: true,
                umidade_padrao: "14", impureza_padrao: "1", avariados_padrao: "8",
                ardidos_max: "8", mofados_max: "", esverdeados_max: "8",
                quebrados_max: "30", ph_minimo: "78", carunchados_max: "", kg_saca: "60",
              });
              setModalPCls(true);
            };

            const salvarPCls = async () => {
              await salvar(async () => {
                if (!fPCls.nome_padrao.trim()) { setErroModal("Preencha: Nome do Padrão"); return; }
                setErroModal("");
                const payload = {
                  fazenda_id: (fazIdEff)!,
                  commodity: fPCls.commodity,
                  nome_padrao: fPCls.nome_padrao.trim(),
                  ativo: fPCls.ativo,
                  umidade_padrao: parseFloat(fPCls.umidade_padrao) || 0,
                  impureza_padrao: parseFloat(fPCls.impureza_padrao) || 0,
                  avariados_padrao: parseFloat(fPCls.avariados_padrao) || 0,
                  ardidos_max: fPCls.ardidos_max ? parseFloat(fPCls.ardidos_max) : null,
                  mofados_max: fPCls.mofados_max ? parseFloat(fPCls.mofados_max) : null,
                  esverdeados_max: fPCls.esverdeados_max ? parseFloat(fPCls.esverdeados_max) : null,
                  quebrados_max: fPCls.quebrados_max ? parseFloat(fPCls.quebrados_max) : null,
                  ph_minimo: fPCls.ph_minimo ? parseFloat(fPCls.ph_minimo) : null,
                  carunchados_max: fPCls.carunchados_max ? parseFloat(fPCls.carunchados_max) : null,
                  kg_saca: parseFloat(fPCls.kg_saca) || 60,
                };
                if (editPCls) {
                  const { data } = await supabase.from("padroes_classificacao").update(payload).eq("id", editPCls.id).select().single();
                  setPadroesCls(x => x.map(r => r.id === editPCls.id ? (data as PadraoClassificacao) : r));
                } else {
                  const { data } = await supabase.from("padroes_classificacao").insert(payload).select().single();
                  setPadroesCls(x => [...x, data as PadraoClassificacao]);
                }
                setModalPCls(false);
              });
            };

            const excluirPCls = async (id: string) => {
              if (!confirm("Excluir padrão de classificação?")) return;
              await supabase.from("padroes_classificacao").delete().eq("id", id);
              setPadroesCls(x => x.filter(r => r.id !== id));
            };

            // Agrupa por commodity
            const porComm: Record<string, PadraoClassificacao[]> = {};
            for (const p of padroesCls) {
              if (!porComm[p.commodity]) porComm[p.commodity] = [];
              porComm[p.commodity].push(p);
            }

            const fmt = (v?: number | null) => v != null ? `${v}%` : "—";
            const fmtN = (v?: number | null) => v != null ? `${v}` : "—";

            return (
              <div>
                {/* Cabeçalho */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14, color: "var(--text-1)" }}>Padrões de Classificação</div>
                    <div style={{ fontSize: 11, color: "#666", marginTop: 2 }}>Tabelas de referência para cálculo de desconto por commodity — ABIOVE / IN MAPA 11/2007 (Soja) / IN MAPA 60/2011 (Milho)</div>
                  </div>
                  <OperationalButton data-arato-button="primary" style={btnV} onClick={() => abrirModalPCls()}>+ Novo Padrão</OperationalButton>
                </div>

                {/* Seed com padrões oficiais */}
                {padroesCls.length === 0 && (
                  <div style={{ background: "#FBF3E0", border: "0.5px solid #F0D090", borderRadius: 10, padding: "14px 18px", marginBottom: 16, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13, color: "#633806" }}>Nenhum padrão cadastrado</div>
                      <div style={{ fontSize: 11, color: "#633806", marginTop: 3 }}>Clique em "Carregar Padrões Oficiais" para pré-cadastrar ABIOVE (Soja) e IN MAPA 60/2011 (Milho).</div>
                    </div>
                    <OperationalButton data-arato-button="primary" style={{ padding: "8px 16px", background: "#C9921B", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, cursor: "pointer", fontSize: 13, whiteSpace: "nowrap" }}
                      onClick={async () => {
                        const defaults = [
                          { commodity: "Soja", nome_padrao: "ABIOVE 2025", ativo: true, umidade_padrao: 14, impureza_padrao: 1, avariados_padrao: 8, ardidos_max: 8, mofados_max: null, esverdeados_max: 8, quebrados_max: 30, ph_minimo: 78, carunchados_max: null, kg_saca: 60 },
                          { commodity: "Milho", nome_padrao: "IN MAPA 60/2011", ativo: true, umidade_padrao: 14.5, impureza_padrao: 1, avariados_padrao: 6, ardidos_max: 3, mofados_max: null, esverdeados_max: null, quebrados_max: null, ph_minimo: 74, carunchados_max: 3, kg_saca: 60 },
                        ].map(d => ({ ...d, fazenda_id: (fazIdEff)! }));
                        const { data } = await supabase.from("padroes_classificacao").insert(defaults).select();
                        if (data) setPadroesCls(data as PadraoClassificacao[]);
                      }}>
                      Carregar Padrões Oficiais
                    </OperationalButton>
                  </div>
                )}

                {/* Tabelas por commodity */}
                {Object.entries(porComm).map(([comm, lista]) => (
                  <div key={comm} style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden", marginBottom: 14 }}>
                    <div style={{ padding: "10px 16px", background: "var(--bg-page)", borderBottom: "0.5px solid var(--border-table)", display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontWeight: 700, fontSize: 13, color: "#111111" }}>{comm}</span>
                      <span style={{ fontSize: 11, color: "#666" }}>{lista.length} padrão{lista.length !== 1 ? "s" : ""}</span>
                    </div>
                    <OperationalGrid data-native-cadastro-grid="true" data-op-title="Padrões de Classificação" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                      <thead>
                        <tr style={{ background: "var(--bg-card)" }}>
                          <th style={{ padding: "8px 14px", textAlign: "left", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>Nome do Padrão</th>
                          <th style={{ padding: "8px 10px", textAlign: "center", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>Umidade</th>
                          <th style={{ padding: "8px 10px", textAlign: "center", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>Impureza</th>
                          <th style={{ padding: "8px 10px", textAlign: "center", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>Avariados</th>
                          {isSoja(comm) && <>
                            <th style={{ padding: "8px 10px", textAlign: "center", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>Ardidos</th>
                            <th style={{ padding: "8px 10px", textAlign: "center", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>Esverdeados</th>
                            <th style={{ padding: "8px 10px", textAlign: "center", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>Quebrados</th>
                            <th style={{ padding: "8px 10px", textAlign: "center", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>PH mín.</th>
                          </>}
                          {isMilho(comm) && <>
                            <th style={{ padding: "8px 10px", textAlign: "center", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>Ardidos+Brot.</th>
                            <th style={{ padding: "8px 10px", textAlign: "center", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>Carunchados</th>
                            <th style={{ padding: "8px 10px", textAlign: "center", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>PH mín.</th>
                          </>}
                          <th style={{ padding: "8px 10px", textAlign: "center", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>Kg/sc</th>
                          <th style={{ padding: "8px 10px", textAlign: "center", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>Status</th>
                          <th style={{ padding: "8px 10px", borderBottom: "0.5px solid var(--border-table)" }}></th>
                        </tr>
                      </thead>
                      <tbody>
                        {lista.map((p, pi) => (
                          <tr key={p.id} style={{ borderBottom: pi < lista.length - 1 ? "0.5px solid var(--border-row)" : "none" }}>
                            <td style={{ padding: "10px 14px", fontWeight: 600, color: "var(--text-1)" }}>{p.nome_padrao}</td>
                            <td style={{ padding: "10px 10px", textAlign: "center", color: "var(--text-1)" }}>{fmt(p.umidade_padrao)}</td>
                            <td style={{ padding: "10px 10px", textAlign: "center", color: "var(--text-1)" }}>{fmt(p.impureza_padrao)}</td>
                            <td style={{ padding: "10px 10px", textAlign: "center", color: "var(--text-1)" }}>{fmt(p.avariados_padrao)}</td>
                            {isSoja(comm) && <>
                              <td style={{ padding: "10px 10px", textAlign: "center", color: "var(--text-1)" }}>{fmt(p.ardidos_max)}</td>
                              <td style={{ padding: "10px 10px", textAlign: "center", color: "var(--text-1)" }}>{fmt(p.esverdeados_max)}</td>
                              <td style={{ padding: "10px 10px", textAlign: "center", color: "var(--text-1)" }}>{fmt(p.quebrados_max)}</td>
                              <td style={{ padding: "10px 10px", textAlign: "center", color: "var(--text-1)" }}>{fmtN(p.ph_minimo)}</td>
                            </>}
                            {isMilho(comm) && <>
                              <td style={{ padding: "10px 10px", textAlign: "center", color: "var(--text-1)" }}>{fmt(p.ardidos_max)}</td>
                              <td style={{ padding: "10px 10px", textAlign: "center", color: "var(--text-1)" }}>{fmt(p.carunchados_max)}</td>
                              <td style={{ padding: "10px 10px", textAlign: "center", color: "var(--text-1)" }}>{fmtN(p.ph_minimo)}</td>
                            </>}
                            <td style={{ padding: "10px 10px", textAlign: "center", color: "var(--text-1)" }}>{p.kg_saca}</td>
                            <td style={{ padding: "10px 10px", textAlign: "center" }}>{badge(p.ativo ? "Ativo" : "Inativo", p.ativo ? "#E8E8E8" : "#F1EFE8", p.ativo ? "#0D0D0D" : "var(--text-2)")}</td>
                            <td style={{ padding: "10px 10px", textAlign: "right" }}><NativeRowActions>
                              <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                                <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => abrirModalPCls(p)}>Editar</OperationalButton>
                                <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="danger" style={btnX} onClick={() => excluirPCls(p.id)}>✕</OperationalButton>
                              </div>
                            </NativeRowActions></td>
                          </tr>
                        ))}
                      </tbody>
                    </OperationalGrid>
                  </div>
                ))}

                {/* Modal Padrão de Classificação */}
                {modalPCls && (
                  <Modal titulo={editPCls ? "Editar Padrão de Classificação" : "Novo Padrão de Classificação"} subtitulo="Parâmetros de referência para cálculo de descontos no romaneio" onClose={() => setModalPCls(false)} width={860}>
                    {/* Identificação */}
                    <div style={{ fontSize: 11, fontWeight: 600, color: "#111111", marginBottom: 8, paddingBottom: 4, borderBottom: "0.5px solid var(--border-table)" }}>Identificação</div>
                    <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14, marginBottom: 18 }}>
                      <div>
                        <label data-arato-label="true" style={lbl}>Commodity *</label>
                        <SelectField style={inp} value={fPCls.commodity} onChange={e => {
                          const c = e.target.value;
                          setFPCls(p => ({
                            ...p, commodity: c,
                            ardidos_max: isSoja(c) ? "8" : "3",
                            esverdeados_max: isSoja(c) ? "8" : "",
                            quebrados_max: isSoja(c) ? "30" : "",
                            ph_minimo: isSoja(c) ? "78" : "74",
                            carunchados_max: isMilho(c) ? "3" : "",
                            umidade_padrao: isMilho(c) ? "14.5" : "14",
                            avariados_padrao: isMilho(c) ? "6" : "8",
                          }));
                        }}>
                          {COMMODITIES.map(c => <option key={c} value={c}>{c}</option>)}
                        </SelectField>
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Nome do Padrão *</label>
                        <input style={inp} placeholder="Ex: ABIOVE 2025, Padrão Bunge" value={fPCls.nome_padrao} onChange={e => setFPCls(p => ({ ...p, nome_padrao: e.target.value }))} />
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Peso da Saca (kg)</label>
                        <InputMonetario style={inp} min="50" max="70" value={fPCls.kg_saca} onChange={v => setFPCls(p => ({ ...p, kg_saca: String(v) }))} />
                      </div>
                    </div>

                    {/* Padrões base */}
                    <div style={{ fontSize: 11, fontWeight: 600, color: "#111111", marginBottom: 8, paddingBottom: 4, borderBottom: "0.5px solid var(--border-table)" }}>Parâmetros Base (acima do limite = desconto)</div>
                    <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14, marginBottom: 18 }}>
                      <div>
                        <label data-arato-label="true" style={lbl}>Umidade máx. (%)</label>
                        <InputMonetario style={inp} placeholder={isMilho(fPCls.commodity) ? "14,5%" : "14%"} value={fPCls.umidade_padrao} onChange={v => setFPCls(p => ({ ...p, umidade_padrao: String(v) }))} />
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Impureza máx. (%)</label>
                        <InputMonetario style={inp} placeholder="1%" value={fPCls.impureza_padrao} onChange={v => setFPCls(p => ({ ...p, impureza_padrao: String(v) }))} />
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Avariados totais máx. (%)</label>
                        <InputMonetario style={inp} value={fPCls.avariados_padrao} onChange={v => setFPCls(p => ({ ...p, avariados_padrao: String(v) }))} />
                      </div>
                    </div>

                    {/* Sub-parâmetros — Soja */}
                    {isSoja(fPCls.commodity) && <>
                      <div style={{ fontSize: 11, fontWeight: 600, color: "#111111", marginBottom: 8, paddingBottom: 4, borderBottom: "0.5px solid var(--border-table)" }}>Sub-parâmetros Soja (ABIOVE / IN MAPA 11/2007)</div>
                      <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 14, marginBottom: 18 }}>
                        <div>
                          <label data-arato-label="true" style={lbl}>Ardidos máx. (%)</label>
                          <InputMonetario style={inp} placeholder="8%" value={fPCls.ardidos_max} onChange={v => setFPCls(p => ({ ...p, ardidos_max: String(v) }))} />
                        </div>
                        <div>
                          <label data-arato-label="true" style={lbl}>Mofados máx. (%)</label>
                          <InputMonetario style={inp} placeholder="Incluso nos ardidos" value={fPCls.mofados_max} onChange={v => setFPCls(p => ({ ...p, mofados_max: String(v) }))} />
                        </div>
                        <div>
                          <label data-arato-label="true" style={lbl}>Esverdeados máx. (%)</label>
                          <InputMonetario style={inp} placeholder="8%" value={fPCls.esverdeados_max} onChange={v => setFPCls(p => ({ ...p, esverdeados_max: String(v) }))} />
                        </div>
                        <div>
                          <label data-arato-label="true" style={lbl}>Quebrados máx. (%)</label>
                          <InputMonetario style={inp} placeholder="30%" value={fPCls.quebrados_max} onChange={v => setFPCls(p => ({ ...p, quebrados_max: String(v) }))} />
                        </div>
                        <div>
                          <label data-arato-label="true" style={lbl}>PH mínimo (kg/hl)</label>
                          <InputMonetario style={inp} placeholder="78" value={fPCls.ph_minimo} onChange={v => setFPCls(p => ({ ...p, ph_minimo: String(v) }))} />
                        </div>
                      </div>
                    </>}

                    {/* Sub-parâmetros — Milho */}
                    {isMilho(fPCls.commodity) && <>
                      <div style={{ fontSize: 11, fontWeight: 600, color: "#111111", marginBottom: 8, paddingBottom: 4, borderBottom: "0.5px solid var(--border-table)" }}>Sub-parâmetros Milho (IN MAPA 60/2011)</div>
                      <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 14, marginBottom: 18 }}>
                        <div>
                          <label data-arato-label="true" style={lbl}>Ardidos+Brotados máx. (%)</label>
                          <InputMonetario style={inp} placeholder="3%" value={fPCls.ardidos_max} onChange={v => setFPCls(p => ({ ...p, ardidos_max: String(v) }))} />
                        </div>
                        <div>
                          <label data-arato-label="true" style={lbl}>Carunchados máx. (%)</label>
                          <InputMonetario style={inp} placeholder="3%" value={fPCls.carunchados_max} onChange={v => setFPCls(p => ({ ...p, carunchados_max: String(v) }))} />
                        </div>
                        <div>
                          <label data-arato-label="true" style={lbl}>PH mínimo (kg/hl)</label>
                          <InputMonetario style={inp} placeholder="74" value={fPCls.ph_minimo} onChange={v => setFPCls(p => ({ ...p, ph_minimo: String(v) }))} />
                        </div>
                      </div>
                    </>}

                    {/* Status e ações */}
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
                      <label data-arato-label="true" style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, cursor: "pointer" }}>
                        <input type="checkbox" checked={fPCls.ativo} onChange={e => setFPCls(p => ({ ...p, ativo: e.target.checked }))} />
                        Padrão ativo
                      </label>
                      <div style={{ display: "flex", gap: 8 }}>
                        <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalPCls(false); setErroModal(""); }}>Cancelar</OperationalButton>
                        {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
                        <OperationalButton data-arato-button="primary" style={{ ...btnV, opacity: salvando ? 0.5 : 1 }} disabled={salvando} onClick={salvarPCls}>
                          {salvando ? "Salvando…" : "Salvar Padrão"}
                        </OperationalButton>
                      </div>
                    </div>
                  </Modal>
                )}
              </div>
            );
          })()}

          {/* ══ USUÁRIOS (movido para Configurações) ══ */}
          {(aba as string) === "usuarios" && (
            <div>
              <div data-arato-tabs="true" style={{ display: "flex", gap: 0, marginBottom: 14, background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 8, overflow: "hidden", width: "fit-content" }}>
                {(["grupos","usuarios"] as const).map(s => (
                  <OperationalButton data-arato-tab-active={subAbaUser === (s)} data-arato-tab="true" data-arato-button="toggle" key={s} onClick={() => setSubAbaUser(s)} style={{ padding: "8px 20px", border: "none", background: subAbaUser === s ? "#111111" : "transparent", color: subAbaUser === s ? "#fff" : "#666", fontWeight: subAbaUser === s ? 600 : 400, cursor: "pointer", fontSize: 13 }}>
                    {s === "grupos" ? "Grupos" : "Usuários"}
                  </OperationalButton>
                ))}
              </div>

              {subAbaUser === "grupos" && (
                <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                  <div style={{ padding: "14px 18px", borderBottom: "0.5px solid var(--border-row)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 14 }}>Grupos de Usuários</div>
                    <OperationalButton data-arato-button="primary" style={btnV} onClick={() => abrirModalGrupo()}>+ Novo Grupo</OperationalButton>
                  </div>
                  {grupos.length === 0 && <div style={{ padding: 32, textAlign: "center", color: "#444" }}>Nenhum grupo cadastrado</div>}
                  {grupos.map((g, gi) => (
                    <div key={g.id} style={{ padding: "12px 18px", borderBottom: gi < grupos.length - 1 ? "0.5px solid var(--border-row)" : "none", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <div>
                        <div style={{ color: "var(--text-1)", fontWeight: 600 }}>{g.nome}</div>
                        {g.descricao && <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>{g.descricao}</div>}
                        <div style={{ display: "flex", gap: 4, marginTop: 6, flexWrap: "wrap" }}>
                          {MODULOS_GRUPOS.map(gr => {
                            const total  = gr.modulos.length;
                            const ativos = gr.modulos.filter(m => (g.permissoes[m.id] ?? "leitura") !== "nenhum").length;
                            const bg = ativos === 0 ? "#F1EFE8" : ativos === total ? "#E8E8E8" : "#FBF3E0";
                            const cor = ativos === 0 ? "var(--text-2)" : ativos === total ? "#0D0D0D" : "#7A5A12";
                            return <span key={gr.grupo} style={{ fontSize: 9, background: bg, color: cor, padding: "1px 6px", borderRadius: 5 }}>{gr.grupo} {ativos}/{total}</span>;
                          })}
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 6 }}>
                        <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => abrirModalGrupo(g)}>Editar permissões</OperationalButton>
                        <OperationalButton data-arato-button="danger" style={btnX} onClick={() => { if (confirm("Excluir grupo?")) excluirGrupo(g.id).then(() => setGrupos(x => x.filter(r => r.id !== g.id))); }}>✕</OperationalButton>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {subAbaUser === "usuarios" && (
                <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                  <div style={{ padding: "14px 18px", borderBottom: "0.5px solid var(--border-row)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 14 }}>Usuários</div>
                    <OperationalButton data-arato-button="primary" style={btnV} onClick={() => abrirModalUser()}>+ Novo Usuário</OperationalButton>
                  </div>
                  <OperationalGrid data-native-cadastro-grid="true" data-op-title="Usuários" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                    <TH cols={["Nome", "E-mail", "Acesso", "Grupo", "Status", ""]} />
                    <tbody>
                      {usuarios.length === 0 && <tr><td colSpan={6} style={{ padding: 32, textAlign: "center", color: "#444" }}>Nenhum usuário cadastrado</td></tr>}
                      {usuarios.map((u, i) => {
                        const gr = grupos.find(g => g.id === u.grupo_id);
                        const isCampo = u.role === "campo";
                        return (
                          <tr key={u.id} style={{ borderBottom: i < usuarios.length - 1 ? "0.5px solid var(--border-row)" : "none" }}>
                            <td style={{ padding: "10px 14px", color: "var(--text-1)", fontWeight: 600 }}>{u.nome}</td>
                            <td style={{ padding: "10px 14px", color: "var(--text-1)" }}>{u.email}</td>
                            <td style={{ padding: "10px 14px", textAlign: "center" }}>
                              {isCampo
                                ? badge("App Campo", "#E8E8E8", "#0D0D0D")
                                : badge("ERP", "#F1EFE8", "var(--text-2)")}
                            </td>
                            <td style={{ padding: "10px 14px", textAlign: "center" }}>{gr ? badge(gr.nome, "#FBF0D8", "#7A5A12") : <span style={{ color: "#444" }}>—</span>}</td>
                            <td style={{ padding: "10px 14px", textAlign: "center" }}>{badge(u.ativo ? "Ativo" : "Inativo", u.ativo ? "#E8E8E8" : "#F1EFE8", u.ativo ? "#0D0D0D" : "var(--text-2)")}</td>
                            <td style={{ padding: "10px 14px", textAlign: "right" }}><NativeRowActions>
                              <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                                <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => abrirModalUser(u)}>Editar</OperationalButton>
                                <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="danger" style={btnX} onClick={() => { if (confirm("Excluir usuário?")) excluirUsuario(u.id).then(() => setUsuarios(x => x.filter(r => r.id !== u.id))); }}>✕</OperationalButton>
                              </div>
                            </NativeRowActions></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </OperationalGrid>
                </div>
              )}
            </div>
          )}
          {/* ── ABA: CONTAS BANCÁRIAS ── */}
          {aba === "contas_bancarias" && (
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14, color: "var(--text-1)" }}>Contas Bancárias <span style={{ fontSize: 11, color: "var(--text-2)", fontWeight: 400 }}>({contas.filter(c => c.ativa).length} ativas)</span></div>
                  <div style={{ fontSize: 11, color: "#666", marginTop: 2 }}>Contas utilizadas no Fluxo de Caixa, CP/CR e LCDPR</div>
                </div>
                <OperationalButton data-arato-button="primary" style={btnV} onClick={() => { setEditConta(null); setFConta({ fazenda_id: fazIdEff ?? "", nome: "", banco_id: "", banco: "", agencia: "", agencia_dv: "", conta: "", conta_dv: "", moeda: "BRL", ativa: true, empresa_id: "", tipo_conta: "corrente", saldo_inicial: "", titular_produtor_id: "", conjunta: false, cotitulares: [] }); if (bancos.length === 0) listarBancos().then(setBancos).catch(() => {}); setModalConta(true); }}>+ Nova Conta</OperationalButton>
              </div>
              {contas.length === 0 ? (
                <div style={{ textAlign: "center", padding: "48px 0", color: "var(--text-3)", fontSize: 13 }}>Nenhuma conta bancária cadastrada</div>
              ) : (
                <div style={{ border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                  <OperationalGrid data-native-cadastro-grid="true" data-op-title="Contas Bancárias" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                    <thead>
                      <tr style={{ background: "var(--bg-page)" }}>
                        {["Nome / Apelido", "Tipo", "Banco", "Conta", "Saldo Inicial", "Moeda", "Status", ""].map(h => (
                          <th key={h} style={{ padding: "10px 14px", textAlign: h === "Saldo Inicial" ? "right" : "left", fontWeight: 600, fontSize: 11, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {contas.map((c, i) => {
                        const tipoCor: Record<string, { bg: string; color: string; label: string }> = {
                          corrente:    { bg: "#E8E8E8", color: "#0D0D0D", label: "Corrente" },
                          investimento:{ bg: "#DCF5E8", color: "#14532D", label: "Investimento" },
                          caixa:       { bg: "#FBF3E0", color: "#7A5A12", label: "Caixa" },
                          transitoria: { bg: "var(--bg-page)", color: "var(--text-2)",    label: "Transitória" },
                        };
                        const tp = tipoCor[c.tipo_conta ?? "corrente"] ?? tipoCor.corrente;
                        return (
                        <tr key={c.id} style={{ borderBottom: i < contas.length - 1 ? "0.5px solid #EEF1F7" : "none", background: i % 2 === 0 ? "#fff" : "#FAFBFD" }}>
                          <td style={{ padding: "10px 14px" }}>
                            <div style={{ fontWeight: 600, color: "var(--text-1)" }}>{c.nome}</div>
                            {(() => {
                              const tit = produtores.find(p => p.id === c.produtor_id);
                              if (!tit) return null;
                              const doc = (tit.cpf_cnpj ?? "").replace(/\D/g, "");
                              const docFmt = doc.length === 11 ? doc.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : doc.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
                              return (
                                <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>
                                  {tit.nome}{doc ? <span style={{ marginLeft: 6, fontFamily: "monospace", color: "#444444" }}>{docFmt}</span> : null}
                                  {c.conjunta && <span style={{ marginLeft: 6, background: "#FBF3E0", color: "#C9921B", padding: "1px 6px", borderRadius: 4, fontWeight: 600 }}>Conjunta</span>}
                                </div>
                              );
                            })()}
                          </td>
                          <td style={{ padding: "10px 14px" }}>
                            <span style={{ background: tp.bg, color: tp.color, borderRadius: 6, padding: "2px 8px", fontSize: 11, fontWeight: 600 }}>{tp.label}</span>
                          </td>
                          <td style={{ padding: "10px 14px", color: "var(--text-2)" }}>
                            {(() => {
                              const b = bancos.find(x => x.id === c.banco_id);
                              const nome = b ? `${b.nome_curto} (${b.codigo_compe})` : (c.banco || "—");
                              const ag = c.agencia ? [c.agencia, c.agencia_dv].filter(Boolean).join("-") : "";
                              return ag ? `${nome} · Ag. ${ag}` : nome;
                            })()}
                          </td>
                          <td style={{ padding: "10px 14px", color: "var(--text-2)" }}>
                            {c.conta ? [c.conta, c.conta_dv].filter(Boolean).join("-") : "—"}
                          </td>
                          <td style={{ padding: "10px 14px", textAlign: "right", color: (c.saldo_inicial ?? 0) >= 0 ? "#111111" : "#E24B4A", fontWeight: 600, fontSize: 12 }}>
                            {(c.saldo_inicial ?? 0) !== 0 ? (c.saldo_inicial! < 0 ? "− " : "") + Math.abs(c.saldo_inicial!).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "—"}
                          </td>
                          <td style={{ padding: "10px 14px" }}>
                            <span style={{ background: c.moeda === "USD" ? "#FBF3E0" : "#E8E8E8", color: c.moeda === "USD" ? "#7A5A12" : "#0D0D0D", borderRadius: 6, padding: "2px 8px", fontSize: 11, fontWeight: 600 }}>{c.moeda}</span>
                          </td>
                          <td style={{ padding: "10px 14px" }}>
                            <span style={{ background: c.ativa ? "#DCF5E8" : "var(--bg-page)", color: c.ativa ? "#14532D" : "var(--text-3)", borderRadius: 6, padding: "2px 8px", fontSize: 11, fontWeight: 600 }}>{c.ativa ? "Ativa" : "Inativa"}</span>
                          </td>
                          <td style={{ padding: "10px 14px", textAlign: "right" }}><NativeRowActions>
                            <OperationalButton data-arato-button="danger" style={btnX} onClick={() => { setEditConta(c); setFConta({ fazenda_id: c.fazenda_id ?? fazIdEff ?? "", nome: c.nome, banco_id: c.banco_id ?? "", banco: c.banco ?? "", agencia: c.agencia ?? "", agencia_dv: c.agencia_dv ?? "", conta: c.conta ?? "", conta_dv: c.conta_dv ?? "", moeda: c.moeda, ativa: c.ativa, empresa_id: c.empresa_id ?? "", tipo_conta: (c.tipo_conta ?? "corrente") as "corrente"|"poupanca"|"investimento"|"caixa"|"transitoria", saldo_inicial: String(c.saldo_inicial ?? ""), titular_produtor_id: c.produtor_id ?? "", conjunta: c.conjunta ?? false, cotitulares: c.cotitulares ?? [] }); if (bancos.length === 0) listarBancos().then(setBancos).catch(() => {}); setModalConta(true); }}>Editar</OperationalButton>
                            <OperationalButton data-arato-button="danger" style={{ ...btnX, marginLeft: 6, color: "#E24B4A" }} onClick={async () => { if (!confirm("Excluir esta conta?")) return; await excluirConta(c.id); setContas(x => x.filter(r => r.id !== c.id)); }}>Excluir</OperationalButton>
                          </NativeRowActions></td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </OperationalGrid>
                </div>
              )}
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════════════
              ABA — CARTÕES DE CRÉDITO
          ══════════════════════════════════════════════════════════════════ */}
          {aba === "cartoes_credito" && (
            <CartoesCreditoCadastro contaId={contaId ?? ""} fazendaId={fazendaId ?? ""} />
          )}

          {/* ══════════════════════════════════════════════════════════════════
              ABA — IMÓVEIS URBANOS
          ══════════════════════════════════════════════════════════════════ */}
          {aba === "imoveis_urbanos" && (
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 15 }}>Imóveis Urbanos</div>
                  <div style={{ fontSize: 12, color: "var(--text-2)", marginTop: 2 }}>Apartamentos, casas, salas comerciais e terrenos usados como garantia em operações financeiras.</div>
                </div>
                <OperationalButton data-arato-button="primary" style={{ ...btnV, background: "#111111" }} onClick={() => { setEditIU(null); setFIU({ matricula: "", tipo: "outro", descricao: "", logradouro: "", numero_end: "", complemento: "", bairro: "", cep: "", municipio: "", estado: "MT", area_m2: "", valor_avaliacao: "", observacao: "" }); setModalIU(true); }}>+ Cadastrar Imóvel</OperationalButton>
              </div>

              {imoveisUrbanos.length === 0 ? (
                <div style={{ textAlign: "center", padding: "40px 0", color: "var(--text-3)", fontSize: 13 }}>Nenhum imóvel urbano cadastrado.</div>
              ) : (
                <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border)", borderRadius: 10, overflow: "hidden" }}>
                  <OperationalGrid data-native-cadastro-grid="true" data-op-title="Imóveis Urbanos" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                    <TH cols={["Descrição", "Tipo", "Matrícula", "Município / UF", "Área (m²)", "Valor Avaliação", ""]} />
                    <tbody>
                      {imoveisUrbanos.map((u, i) => {
                        const TIPO_IU: Record<ImovelUrbano["tipo"], string> = { apartamento: "Apto.", casa: "Casa", comercial: "Comercial", terreno: "Terreno", outro: "Outro" };
                        return (
                          <tr key={u.id} style={{ borderBottom: i < imoveisUrbanos.length - 1 ? "0.5px solid var(--bg-tag)" : "none" }}>
                            <td style={{ padding: "10px 14px", fontWeight: 600 }}>{u.descricao}</td>
                            <td style={{ padding: "10px 14px", textAlign: "center" }}><span style={{ fontSize: 11, background: "#EFF4FA", color: "#111111", padding: "2px 8px", borderRadius: 8, fontWeight: 600 }}>{TIPO_IU[u.tipo]}</span></td>
                            <td style={{ padding: "10px 14px", color: "var(--text-2)" }}>{u.matricula || "—"}</td>
                            <td style={{ padding: "10px 14px", color: "var(--text-2)" }}>{u.municipio ? `${u.municipio} — ${u.estado}` : u.estado}</td>
                            <td style={{ padding: "10px 14px", textAlign: "center" }}>{u.area_m2 ? `${Number(u.area_m2).toLocaleString("pt-BR")} m²` : "—"}</td>
                            <td style={{ padding: "10px 14px", textAlign: "center", fontWeight: 600, color: u.valor_avaliacao ? "var(--text-1)" : "var(--text-muted)" }}>{u.valor_avaliacao ? `R$ ${Number(u.valor_avaliacao).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}` : "—"}</td>
                            <td style={{ padding: "10px 14px", textAlign: "right", display: "flex", gap: 6 }}><NativeRowActions>
                              <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => { setEditIU(u); setFIU({ matricula: u.matricula ?? "", tipo: u.tipo, descricao: u.descricao, logradouro: u.logradouro ?? "", numero_end: u.numero_end ?? "", complemento: u.complemento ?? "", bairro: u.bairro ?? "", cep: u.cep ?? "", municipio: u.municipio ?? "", estado: u.estado, area_m2: String(u.area_m2 ?? ""), valor_avaliacao: String(u.valor_avaliacao ?? ""), observacao: u.observacao ?? "" }); setModalIU(true); }}>Editar</OperationalButton>
                              <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="danger" style={btnX} onClick={() => { if (confirm("Excluir este imóvel?")) excluirImovelUrbano(u.id).then(() => setImoveisUrbanos(p => p.filter(x => x.id !== u.id))); }}>✕</OperationalButton>
                            </NativeRowActions></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </OperationalGrid>
                </div>
              )}

              {modalIU && (
                <Modal titulo={editIU ? "Editar Imóvel Urbano" : "Novo Imóvel Urbano"} subtitulo="Imóvel usado como garantia em operações financeiras" onClose={() => setModalIU(false)} width={760}>
                  <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14 }}>
                    <div style={{ gridColumn: "1/-1" }}>
                      <label data-arato-label="true" style={lbl}>Descrição *</label>
                      <input style={inp} placeholder="Ex: Apto 302 — Ed. Vida Nova" value={fIU.descricao} onChange={e => setFIU(p => ({ ...p, descricao: e.target.value }))} />
                    </div>
                    <div>
                      <label data-arato-label="true" style={lbl}>Tipo</label>
                      <SelectField style={inp} value={fIU.tipo} onChange={e => setFIU(p => ({ ...p, tipo: e.target.value as ImovelUrbano["tipo"] }))}>
                        <option value="apartamento">Apartamento</option>
                        <option value="casa">Casa</option>
                        <option value="comercial">Sala / Loja Comercial</option>
                        <option value="terreno">Terreno</option>
                        <option value="outro">Outro</option>
                      </SelectField>
                    </div>
                    <div>
                      <label data-arato-label="true" style={lbl}>Matrícula (CRI)</label>
                      <input style={inp} placeholder="Ex: 12.345" value={fIU.matricula} onChange={e => setFIU(p => ({ ...p, matricula: e.target.value }))} />
                    </div>
                    <div>
                      <label data-arato-label="true" style={lbl}>Área (m²)</label>
                      <InputNumerico style={inp} placeholder="0,00" value={fIU.area_m2} onChange={v => setFIU(p => ({ ...p, area_m2: v }))} />
                    </div>
                    <div style={{ gridColumn: "1/-1" }}><hr style={{ border: "none", borderTop: "0.5px solid var(--border)", margin: "4px 0 6px" }} /></div>
                    <div>
                      <label data-arato-label="true" style={lbl}>CEP</label>
                      <input style={inp} placeholder="00000-000" value={fIU.cep} onChange={e => { const v = maskCep(e.target.value); setFIU(p => ({ ...p, cep: v })); buscarCepIU(v); }} />
                    </div>
                    <div style={{ gridColumn: "span 2" }}>
                      <label data-arato-label="true" style={lbl}>Logradouro</label>
                      <input style={inp} placeholder="Rua, Av., Alameda…" value={fIU.logradouro} onChange={e => setFIU(p => ({ ...p, logradouro: e.target.value }))} />
                    </div>
                    <div>
                      <label data-arato-label="true" style={lbl}>Número</label>
                      <input style={inp} placeholder="Nº" value={fIU.numero_end} onChange={e => setFIU(p => ({ ...p, numero_end: e.target.value }))} />
                    </div>
                    <div>
                      <label data-arato-label="true" style={lbl}>Complemento</label>
                      <input style={inp} placeholder="Apto, Sala…" value={fIU.complemento} onChange={e => setFIU(p => ({ ...p, complemento: e.target.value }))} />
                    </div>
                    <div>
                      <label data-arato-label="true" style={lbl}>Bairro</label>
                      <input style={inp} value={fIU.bairro} onChange={e => setFIU(p => ({ ...p, bairro: e.target.value }))} />
                    </div>
                    <div style={{ gridColumn: "span 2" }}>
                      <label data-arato-label="true" style={lbl}>Município</label>
                      <input style={inp} value={fIU.municipio} onChange={e => setFIU(p => ({ ...p, municipio: e.target.value }))} />
                    </div>
                    <div>
                      <label data-arato-label="true" style={lbl}>UF</label>
                      <SelectField style={inp} value={fIU.estado} onChange={e => setFIU(p => ({ ...p, estado: e.target.value }))}>
                        {["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"].map(uf => <option key={uf} value={uf}>{uf}</option>)}
                      </SelectField>
                    </div>
                    <div style={{ gridColumn: "1/-1" }}><hr style={{ border: "none", borderTop: "0.5px solid var(--border)", margin: "4px 0 6px" }} /></div>
                    <div style={{ gridColumn: "span 3" }}>
                      <label data-arato-label="true" style={lbl}>Valor de Avaliação (R$)</label>
                      <InputMonetario style={inp} value={fIU.valor_avaliacao} onChange={v => setFIU(p => ({ ...p, valor_avaliacao: String(v) }))} />
                    </div>
                    <div style={{ gridColumn: "1/-1" }}>
                      <label data-arato-label="true" style={lbl}>Observações</label>
                      <textarea style={{ ...inp, height: 60, resize: "vertical" }} value={fIU.observacao} onChange={e => setFIU(p => ({ ...p, observacao: e.target.value }))} placeholder="Laudo de avaliação, matrícula com ônus, etc." />
                    </div>
                  </div>
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 20 }}>
                    <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalIU(false); setErroModal(""); }}>Cancelar</OperationalButton>
                    {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
                    <OperationalButton data-arato-button="primary" style={btnV} onClick={async () => {
                      if (!fIU.descricao.trim()) { setErroModal("Preencha: Descrição"); return; }
                      setErroModal("");
                      const payload = { fazenda_id: fazendaId!, matricula: fIU.matricula || undefined, tipo: fIU.tipo, descricao: fIU.descricao.trim(), logradouro: fIU.logradouro || undefined, numero_end: fIU.numero_end || undefined, complemento: fIU.complemento || undefined, bairro: fIU.bairro || undefined, cep: fIU.cep || undefined, municipio: fIU.municipio || undefined, estado: fIU.estado, area_m2: fIU.area_m2 ? Number(fIU.area_m2) : undefined, valor_avaliacao: fIU.valor_avaliacao ? Number(fIU.valor_avaliacao) : undefined, observacao: fIU.observacao || undefined };
                      if (editIU) {
                        await atualizarImovelUrbano(editIU.id, payload);
                        setImoveisUrbanos(p => p.map(x => x.id === editIU.id ? { ...x, ...payload } : x));
                      } else {
                        const n = await criarImovelUrbano(payload);
                        setImoveisUrbanos(p => [...p, n]);
                      }
                      setModalIU(false);
                    }}>Salvar</OperationalButton>
                  </div>
                </Modal>
              )}
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════════════
              ABA — PRINCÍPIOS ATIVOS (BOT + NF de Entrada)
          ══════════════════════════════════════════════════════════════════ */}
          {aba === "principios_ativos" && (() => {
            const CATEGORIAS_PA: PrincipioAtivo["categoria"][] = ["herbicida","fungicida","inseticida","acaricida","fertilizante","inoculante","outro"];
            const COR_CAT: Record<string, { bg: string; color: string }> = {
              herbicida:    { bg: "#DCF5E8", color: "#14532D" },
              fungicida:    { bg: "#E8E8E8", color: "#0D0D0D" },
              inseticida:   { bg: "#FBF3E0", color: "#7A5A12" },
              acaricida:    { bg: "#F5E8F5", color: "#5B1B8A" },
              fertilizante: { bg: "#E8F5DC", color: "#2D5314" },
              inoculante:   { bg: "#DCF5F0", color: "#0B4D3A" },
              outro:        { bg: "var(--bg-page)", color: "var(--text-2)"    },
            };

            const paFiltrados = principios
              .filter(p => !paCategoria || p.categoria === paCategoria)
              .filter(p => !paBusca || p.nome.toLowerCase().includes(paBusca.toLowerCase()));

            const ncsPorPA = (paId: string) => nomesComerciais.filter(n => n.principio_ativo_id === paId);

            const preCarregarPA = async () => {
              if (!confirm("Isso irá adicionar os princípios ativos registrados no MAPA + principais nomes comerciais usados no Brasil. Continuar?")) return;
              setSalvandoPA(true);
              try {
                const precarga: Array<{ nome: string; categoria: PrincipioAtivo["categoria"]; unidade: PrincipioAtivo["unidade"]; nomes: string[] }> = [
                  // Herbicidas
                  { nome: "Glifosato 480 g/L",       categoria: "herbicida",    unidade: "L",  nomes: ["Eficaz","Roundup Transorb","Roundup Original","Zapp Qi 480","Trop","Glifosato Nortox","Roundup WG","Kilo","GT Plus","Agrisato"] },
                  { nome: "Glifosato 720 g/L",        categoria: "herbicida",    unidade: "L",  nomes: ["Roundup Original DI","Roundup Ultramax","Zapp Qi 620"] },
                  { nome: "Atrazina 500 g/L",         categoria: "herbicida",    unidade: "L",  nomes: ["Gesaprim 500","Atrazina Nortox","Primoleo","Atranex"] },
                  { nome: "Clomazone 500 g/L",        categoria: "herbicida",    unidade: "L",  nomes: ["Gamit 360","Clomazone Nortox","Range"] },
                  { nome: "Haloxifope-P 120 g/L",     categoria: "herbicida",    unidade: "L",  nomes: ["Verdict","Haloxifope Nortox"] },
                  { nome: "Imazetapir 100 g/L",       categoria: "herbicida",    unidade: "L",  nomes: ["Pivot H","Imazo","Imazetapir Nortox"] },
                  { nome: "Lactofen 240 g/L",         categoria: "herbicida",    unidade: "L",  nomes: ["Cobra","Lactofen Nortox"] },
                  { nome: "Diclosulam 840 g/kg",      categoria: "herbicida",    unidade: "kg", nomes: ["Spider","Diclosulam Nortox"] },
                  { nome: "Flumioxazina 500 g/kg",    categoria: "herbicida",    unidade: "kg", nomes: ["Flumyzin 500","Stag"] },
                  { nome: "Clorimurom-etílico 250 g/kg", categoria: "herbicida", unidade: "kg", nomes: ["Classic","Clorimurom Nortox"] },
                  { nome: "S-Metolacloro 960 g/L",    categoria: "herbicida",    unidade: "L",  nomes: ["Dual Gold","Pampa Gold"] },
                  // Fungicidas
                  { nome: "Azoxistrobina+Ciproconazol 200+80 g/L", categoria: "fungicida", unidade: "L", nomes: ["Priori Xtra","Opera Ultra","Cypress","Ativum"] },
                  { nome: "Piraclostrobina+Epoxiconazol 133+50 g/L", categoria: "fungicida", unidade: "L", nomes: ["Opera","Fusão"] },
                  { nome: "Carbendazim 500 g/L",      categoria: "fungicida",    unidade: "L",  nomes: ["Derosal 500","Benzamin","Carbendazim Nortox"] },
                  { nome: "Tebuconazol 200 g/L",      categoria: "fungicida",    unidade: "L",  nomes: ["Folicur","Triade","Tebuconazol Nortox","Elite"] },
                  { nome: "Mancozebe 800 g/kg",       categoria: "fungicida",    unidade: "kg", nomes: ["Manzate 800","Dithane NT","Unizeb Gold"] },
                  { nome: "Trifloxistrobina+Protioconazol 150+175 g/L", categoria: "fungicida", unidade: "L", nomes: ["Fox","Fox Xpro"] },
                  { nome: "Fluxapiroxade+Piraclostrobina 50+100 g/L", categoria: "fungicida", unidade: "L", nomes: ["Orkestra SC"] },
                  { nome: "Benzovindiflupir+Azoxistrobina 75+300 g/kg", categoria: "fungicida", unidade: "kg", nomes: ["Elatus"] },
                  // Inseticidas
                  { nome: "Imidacloprido 700 g/kg",   categoria: "inseticida",   unidade: "kg", nomes: ["Gaucho 700","Imidacloprid Nortox","Nipsit Inside"] },
                  { nome: "Lambdacialotrina 50 g/L",  categoria: "inseticida",   unidade: "L",  nomes: ["Karate Zeon","Karis","Lambda-Cy","Kaiso"] },
                  { nome: "Tiametoxam 250 g/L",       categoria: "inseticida",   unidade: "L",  nomes: ["Actara","Engeo Pleno S"] },
                  { nome: "Clorpirifós 480 g/L",      categoria: "inseticida",   unidade: "L",  nomes: ["Lorsban 480 BR","Clorpirifós Nortox","Pirinex"] },
                  { nome: "Acefato 750 g/kg",         categoria: "inseticida",   unidade: "kg", nomes: ["Orthene 750","Acefato Nortox","Staron"] },
                  { nome: "Metamidofós 600 g/L",      categoria: "inseticida",   unidade: "L",  nomes: ["Hamidop","Tamaron BR","Metamidofós Nortox"] },
                  { nome: "Beta-Ciflutrina+Imidacloprido 12.5+100 g/L", categoria: "inseticida", unidade: "L", nomes: ["Connect"] },
                  { nome: "Espinosade 480 g/L",       categoria: "inseticida",   unidade: "L",  nomes: ["Tracer","Spinoace"] },
                  // Acaricidas
                  { nome: "Abamectina 18 g/L",        categoria: "acaricida",    unidade: "L",  nomes: ["Vertimec","Avert","Abamex"] },
                  { nome: "Espirodiclofeno 240 g/L",  categoria: "acaricida",    unidade: "L",  nomes: ["Envidor"] },
                  // Fertilizantes foliares
                  { nome: "Boro 150 g/L",             categoria: "fertilizante", unidade: "L",  nomes: ["Borogran","Solubor","Bórax Nortox"] },
                  { nome: "Molibdênio+Cobalto",       categoria: "fertilizante", unidade: "L",  nomes: ["CoMo","Vital Micro","Metalosate Combi"] },
                  // Inoculantes
                  { nome: "Bradyrhizobium japonicum",  categoria: "inoculante",  unidade: "L",  nomes: ["Masterfix Soja","Nitrobacter","Cell Tech","Gelfix Super"] },
                  { nome: "Azospirillum brasilense",   categoria: "inoculante",  unidade: "L",  nomes: ["Nitragin AZ","Masterfix Gramíneas"] },
                ];
                for (const item of precarga) {
                  let pa: PrincipioAtivo;
                  const existente = principios.find(p => p.nome === item.nome);
                  if (existente) {
                    pa = existente;
                  } else {
                    pa = await criarPrincipioAtivo({ nome: item.nome, categoria: item.categoria, unidade: item.unidade });
                  }
                  for (const nc of item.nomes) {
                    const jaExiste = nomesComerciais.find(n => n.nome_comercial.toLowerCase() === nc.toLowerCase());
                    if (!jaExiste) {
                      await salvarNomeComercial({ nome_comercial: nc, principio_ativo_id: pa.id, confirmado: true });
                    }
                  }
                }
                const [pas, ncs] = await Promise.all([listarPrincipiosAtivos(), listarNomesComerciais()]);
                setPrincipios(pas);
                setNomesComerciais(ncs);
              } catch(e: unknown) { alert((e as Error).message); }
              finally { setSalvandoPA(false); }
            };

            return (
              <div>
                {/* Cabeçalho */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16, gap: 12, flexWrap: "wrap" }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14, color: "var(--text-1)" }}>
                      Princípios Ativos
                      <span style={{ fontSize: 11, color: "var(--text-2)", fontWeight: 400, marginLeft: 6 }}>
                        ({principios.length} cadastrados · {nomesComerciais.length} nomes comerciais mapeados)
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: "#666", marginTop: 2 }}>
                      Mapeamento nome comercial → princípio ativo. Usado pelo BOT e na entrada de NF para deduzir o estoque correto.
                      Sementes <strong>não</strong> usam este mapeamento — cada variedade é um produto distinto.
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <OperationalButton data-arato-button="primary" style={{ ...btnV, background: "var(--bg-page)", color: "var(--text-2)", border: "0.5px solid var(--border-table)" }}
                      onClick={preCarregarPA} disabled={salvandobotPA}>
                      {salvandobotPA ? "Carregando..." : "Pré-carregar (MAPA)"}
                    </OperationalButton>
                    <OperationalButton data-arato-button="primary" style={btnV} onClick={() => { setEditPA(null); setFPA({ nome: "", categoria: "herbicida", unidade: "L", observacao: "" }); setModalPA(true); }}>
                      + Novo Princípio Ativo
                    </OperationalButton>
                  </div>
                </div>

                {/* Filtros */}
                <OperationalFilters data-arato-filters="true" style={{ display: "flex", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
                  <input
                    placeholder="Buscar por nome..."
                    value={paBusca} onChange={e => setPaBusca(e.target.value)}
                    style={{ ...inp, width: 240, fontSize: 12, padding: "6px 10px" }}
                  />
                  <SelectField value={paCategoria} onChange={e => setPaCategoria(e.target.value)} style={{ ...inp, fontSize: 12, padding: "6px 10px" }}>
                    <option value="">Todas as categorias</option>
                    {CATEGORIAS_PA.map(c => <option key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</option>)}
                  </SelectField>
                </OperationalFilters>

                {/* Lista */}
                {paFiltrados.length === 0 ? (
                  <div style={{ textAlign: "center", padding: "56px 0", color: "var(--text-3)", fontSize: 13 }}>
                    {principios.length === 0
                      ? <span>Nenhum princípio ativo cadastrado. Clique em <strong>Pré-carregar (MAPA)</strong> para adicionar os defensivos registrados no Brasil.</span>
                      : "Nenhum resultado para os filtros selecionados"}
                  </div>
                ) : (
                  <div style={{ border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                    {paFiltrados.map((pa, idx) => {
                      const cor = COR_CAT[pa.categoria] ?? COR_CAT.outro;
                      const ncs = ncsPorPA(pa.id);
                      const expandido = paExpandido === pa.id;
                      return (
                        <div key={pa.id} style={{ borderBottom: idx < paFiltrados.length - 1 ? "0.5px solid #EEF1F7" : "none" }}>
                          {/* Linha principal */}
                          <div style={{ display: "flex", alignItems: "center", padding: "10px 14px", background: expandido ? "var(--bg-card)" : idx % 2 === 0 ? "#fff" : "#FAFBFD", gap: 12 }}>
                            <OperationalButton data-arato-button="secondary"
                              onClick={() => setPaExpandido(expandido ? null : pa.id)}
                              style={{ background: "none", border: "none", cursor: "pointer", fontSize: 14, color: "var(--text-3)", width: 20, flexShrink: 0 }}>
                              {expandido ? "▼" : "▶"}
                            </OperationalButton>
                            <div style={{ flex: 1, fontWeight: 600, color: "var(--text-1)", fontSize: 13 }}>{pa.nome}</div>
                            <span style={{ ...cor, borderRadius: 6, padding: "2px 10px", fontSize: 11, fontWeight: 600 }}>{pa.categoria}</span>
                            <span style={{ background: "var(--bg-page)", color: "var(--text-2)", borderRadius: 6, padding: "2px 8px", fontSize: 11, fontWeight: 600 }}>{pa.unidade}</span>
                            <span style={{ fontSize: 11, color: "var(--text-3)" }}>
                              {ncs.length} {ncs.length === 1 ? "nome" : "nomes"}
                            </span>
                            <OperationalButton data-arato-button="danger" style={btnX} onClick={() => setModalNC(pa.id)}>+ Nome Comercial</OperationalButton>
                            <OperationalButton data-arato-button="danger" style={btnX} onClick={() => {
                              setEditPA(pa);
                              setFPA({ nome: pa.nome, categoria: pa.categoria, unidade: pa.unidade, observacao: pa.observacao ?? "" });
                              setModalPA(true);
                            }}>Editar</OperationalButton>
                            <OperationalButton data-arato-button="danger" style={{ ...btnX, color: "#E24B4A" }} onClick={async () => {
                              if (!confirm(`Excluir "${pa.nome}" e todos os seus nomes comerciais?`)) return;
                              await excluirPrincipioAtivo(pa.id);
                              setPrincipios(x => x.filter(r => r.id !== pa.id));
                              setNomesComerciais(x => x.filter(r => r.principio_ativo_id !== pa.id));
                            }}>Excluir</OperationalButton>
                          </div>

                          {/* Nomes comerciais expandidos */}
                          {expandido && (
                            <div style={{ background: "var(--bg-page)", borderTop: "0.5px solid #E5E9F2", padding: "10px 14px 14px 48px" }}>
                              {ncs.length === 0 ? (
                                <div style={{ fontSize: 12, color: "var(--text-3)", fontStyle: "italic" }}>
                                  Nenhum nome comercial cadastrado. Clique em "+ Nome Comercial" para adicionar.
                                </div>
                              ) : (
                                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                                  {ncs.map(nc => (
                                    <div key={nc.id} style={{
                                      display: "flex", alignItems: "center", gap: 6,
                                      background: nc.confirmado ? "#fff" : "#FBF3E0",
                                      border: `0.5px solid ${nc.confirmado ? "var(--border-table)" : "#F6C87A"}`,
                                      borderRadius: 8, padding: "4px 10px", fontSize: 12
                                    }}>
                                      <span style={{ fontWeight: 600, color: "var(--text-1)" }}>{nc.nome_comercial}</span>
                                      {!nc.confirmado && <span style={{ fontSize: 10, color: "#C9921B" }}>pendente</span>}
                                      <OperationalButton data-arato-button="icon"
                                        onClick={async () => {
                                          if (!confirm(`Remover "${nc.nome_comercial}"?`)) return;
                                          await excluirNomeComercial(nc.id);
                                          setNomesComerciais(x => x.filter(r => r.id !== nc.id));
                                        }}
                                        style={{ background: "none", border: "none", cursor: "pointer", color: "#E24B4A", fontSize: 14, lineHeight: 1, padding: 0 }}>×</OperationalButton>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* ══════ ABA: UNIDADES DE MEDIDA ══════ */}
          {aba === "unidades_medida" && (() => {
            const TIPOS_UM: UnidadeMedida["tipo"][] = ["massa","volume","area","comprimento","quantidade","outro"];
            const TIPO_LABEL: Record<UnidadeMedida["tipo"], string> = {
              massa:       "Massa",
              volume:      "Volume",
              area:        "Área",
              comprimento: "Comprimento",
              quantidade:  "Quantidade",
              outro:       "Outro",
            };
            const TIPO_COR: Record<UnidadeMedida["tipo"], { bg: string; color: string }> = {
              massa:       { bg: "#E8E8E8", color: "#0D0D0D" },
              volume:      { bg: "#DCF5F0", color: "#0B4D3A" },
              area:        { bg: "#DCF5E8", color: "#14532D" },
              comprimento: { bg: "#FBF3E0", color: "#7A5A12" },
              quantidade:  { bg: "var(--bg-page)", color: "var(--text-2)"    },
              outro:       { bg: "#F0F2F7", color: "var(--text-3)"    },
            };

            const umFiltradas = unidades.filter(u => {
              if (umTipo && u.tipo !== umTipo) return false;
              if (umBusca) {
                const b = umBusca.toLowerCase();
                return u.sigla.toLowerCase().includes(b) || u.nome.toLowerCase().includes(b);
              }
              return true;
            });

            const abrirNovaUM = () => {
              setEditUM(null);
              setFUM({ sigla: "", nome: "", tipo: "quantidade", fator_base: "", base_sigla: "", inativo: false });
              setModalUM(true);
            };
            const abrirEditarUM = (u: UnidadeMedida) => {
              setEditUM(u);
              setFUM({ sigla: u.sigla, nome: u.nome, tipo: u.tipo, fator_base: u.fator_base != null ? String(u.fator_base) : "", base_sigla: u.base_sigla ?? "", inativo: u.inativo ?? false });
              setModalUM(true);
            };
            const excluirUM = async (id: string) => {
              if (!confirm("Excluir esta unidade de medida? Ela pode estar em uso em insumos e NFs.")) return;
              await supabase.from("unidades_medida").delete().eq("id", id);
              setUnidades(x => x.filter(u => u.id !== id));
            };

            // Agrupar por tipo para exibição
            const porTipo = TIPOS_UM.map(t => ({
              tipo: t,
              label: TIPO_LABEL[t],
              cor: TIPO_COR[t],
              items: umFiltradas.filter(u => u.tipo === t),
            })).filter(g => g.items.length > 0);

            return (
              <div>
                {/* Cabeçalho */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16, gap: 12, flexWrap: "wrap" }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14, color: "var(--text-1)" }}>
                      Unidades de Medida
                      <span style={{ fontSize: 11, color: "var(--text-2)", fontWeight: 400, marginLeft: 6 }}>
                        ({unidades.length} cadastradas · compartilhadas com todos os clientes)
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: "#666", marginTop: 2 }}>
                      Usadas em insumos, produtos, notas fiscais e operações. Alterações aqui refletem imediatamente para todos.
                    </div>
                  </div>
                  <OperationalButton data-arato-button="primary" style={btnV} onClick={abrirNovaUM}>+ Nova Unidade</OperationalButton>
                </div>

                {/* Filtros */}
                <OperationalFilters data-arato-filters="true" style={{ display: "flex", gap: 10, marginBottom: 14, flexWrap: "wrap", alignItems: "center" }}>
                  <input placeholder="Buscar sigla ou nome…" value={umBusca} onChange={e => setUmBusca(e.target.value)}
                    style={{ ...inp, width: 220, fontSize: 12, padding: "6px 10px" }} />
                  <SelectField value={umTipo} onChange={e => setUmTipo(e.target.value)}
                    style={{ ...inp, width: 160, fontSize: 12, padding: "6px 10px" }}>
                    <option value="">Todos os tipos</option>
                    {TIPOS_UM.map(t => <option key={t} value={t}>{TIPO_LABEL[t]}</option>)}
                  </SelectField>
                  <span style={{ fontSize: 11, color: "var(--text-3)" }}>{umFiltradas.length} resultado(s)</span>
                </OperationalFilters>

                {/* Tabela agrupada por tipo */}
                {unidades.length === 0 ? (
                  <div style={{ textAlign: "center", padding: "48px 0", color: "var(--text-3)" }}>
                    <div style={{ fontSize: 14, marginBottom: 8 }}>Nenhuma unidade cadastrada</div>
                    <div style={{ fontSize: 12, marginBottom: 16 }}>Execute a migration no Supabase para carregar as unidades padrão.</div>
                    <OperationalButton data-arato-button="primary" style={btnV} onClick={abrirNovaUM}>+ Cadastrar primeira unidade</OperationalButton>
                  </div>
                ) : porTipo.length === 0 ? (
                  <div style={{ textAlign: "center", padding: 32, color: "var(--text-3)", fontSize: 13 }}>Nenhum resultado para o filtro aplicado.</div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                    {porTipo.map(grupo => (
                      <div key={grupo.tipo} style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 10, overflow: "hidden" }}>
                        {/* Header do grupo */}
                        <div style={{ background: grupo.cor.bg, padding: "8px 14px", display: "flex", alignItems: "center", gap: 8, borderBottom: "0.5px solid var(--border-table)" }}>
                          <span style={{ fontSize: 12, fontWeight: 700, color: grupo.cor.color, textTransform: "uppercase", letterSpacing: "0.05em" }}>{grupo.label}</span>
                          <span style={{ fontSize: 11, color: grupo.cor.color, opacity: 0.7 }}>({grupo.items.length})</span>
                        </div>
                        {/* Tabela de itens */}
                        <OperationalGrid data-native-cadastro-grid="true" data-op-title="Unidades de Medida" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                          <thead>
                            <tr style={{ background: "#FAFBFC" }}>
                              {["Sigla", "Nome", "Conversão", "Status", ""].map((h, i) => (
                                <th key={i} style={{ padding: "7px 14px", textAlign: i >= 3 ? "center" : "left", fontSize: 10, fontWeight: 600, color: "var(--text-3)", borderBottom: "0.5px solid var(--bg-tag)" }}>{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {grupo.items.map(u => (
                              <tr key={u.id} style={{ borderBottom: "0.5px solid #F0F2F7", background: u.inativo ? "#FAFAFA" : "white" }}>
                                <td style={{ padding: "8px 14px" }}>
                                  <span style={{ fontFamily: "monospace", fontSize: 13, fontWeight: 700, color: u.inativo ? "var(--text-muted)" : "#111111", background: "#EEF5FD", padding: "2px 8px", borderRadius: 5 }}>
                                    {u.sigla}
                                  </span>
                                </td>
                                <td style={{ padding: "8px 14px", fontSize: 13, color: u.inativo ? "var(--text-muted)" : "var(--text-1)" }}>
                                  {u.nome}
                                  {u.inativo && <span style={{ marginLeft: 8, fontSize: 9, background: "#F3F3F3", color: "#999", padding: "1px 5px", borderRadius: 4, fontWeight: 600 }}>INATIVO</span>}
                                </td>
                                <td style={{ padding: "8px 14px", fontSize: 11, color: "var(--text-2)" }}>
                                  {u.fator_base != null && u.base_sigla
                                    ? `1 ${u.sigla} = ${u.fator_base} ${u.base_sigla}`
                                    : <span style={{ color: "#ccc" }}>—</span>}
                                </td>
                                <td style={{ padding: "8px 14px", textAlign: "center" }}>
                                  {u.inativo
                                    ? <span style={{ fontSize: 10, background: "#F3F3F3", color: "var(--text-3)", padding: "2px 7px", borderRadius: 8 }}>Inativo</span>
                                    : <span style={{ fontSize: 10, background: "#DCF5E8", color: "#14532D", padding: "2px 7px", borderRadius: 8 }}>Ativo</span>}
                                </td>
                                <td style={{ padding: "8px 10px", textAlign: "right", whiteSpace: "nowrap" }}><NativeRowActions>
                                  <OperationalButton data-arato-button="secondary" onClick={() => abrirEditarUM(u)} style={{ fontSize: 11, padding: "3px 10px", border: "0.5px solid var(--border-table)", borderRadius: 6, background: "transparent", color: "var(--text-2)", cursor: "pointer", marginRight: 4 }}>
                                    Editar
                                  </OperationalButton>
                                  <OperationalButton data-native-command-label="true" aria-label="Excluir" data-arato-button="icon" onClick={() => excluirUM(u.id)} style={{ fontSize: 11, padding: "3px 8px", border: "0.5px solid #E24B4A50", borderRadius: 6, background: "transparent", color: "#E24B4A", cursor: "pointer" }}>
                                    ✕
                                  </OperationalButton>
                                </NativeRowActions></td>
                              </tr>
                            ))}
                          </tbody>
                        </OperationalGrid>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {aba === "culturas" && (() => {
            const CAT_LABEL: Record<string, string> = {
              graos:     "Grãos",
              fibra:     "Fibra",
              hortifruti:"Hortifrúti",
              pastagem:  "Pastagem",
              cobertura: "Cobertura de Solo",
              outro:     "Outro",
            };
            const CAT_COR: Record<string, { bg: string; color: string }> = {
              graos:     { bg: "#E8E8E8", color: "#0D0D0D"  },
              fibra:     { bg: "#FBF3E0", color: "#7A5A12"  },
              hortifruti:{ bg: "#DCF5E8", color: "#14532D"  },
              pastagem:  { bg: "#EAFFE6", color: "#166534"  },
              cobertura: { bg: "#F0F2F7", color: "#444"     },
              outro:     { bg: "var(--bg-page)", color: "var(--text-3)"     },
            };
            const UN_LABEL: Record<string, string> = { sc: "Saca (60 kg)", "@": "Arroba (15 kg)", kg: "Quilograma", t: "Tonelada", cx: "Caixa", fardo: "Fardo", outro: "Outro" };

            const filtradas = culturasList.filter(c =>
              !culturaBusca || c.nome.toLowerCase().includes(culturaBusca.toLowerCase())
            );

            // Fator padrão por unidade
            const fatorPorUnidade = (un: string): string => {
              if (un === "@") return "15";
              if (un === "kg") return "1";
              if (un === "t")  return "1000";
              return "60";
            };

            const abrirModal = (c?: CulturaItem) => {
              if (c) {
                setEditCultura(c);
                setFCultura({
                  nome: c.nome, categoria: c.categoria, unidade: c.unidade,
                  ncm: c.ncm ?? "", observacao: c.observacao ?? "", ativa: c.ativa,
                  ordem: c.ordem != null ? String(c.ordem) : "",
                  fator_conversao_kg: c.fator_conversao_kg != null ? String(c.fator_conversao_kg) : fatorPorUnidade(c.unidade),
                });
              } else {
                setEditCultura(null);
                setFCultura({ nome: "", categoria: "graos", unidade: "sc", ncm: "", observacao: "", ativa: true, ordem: "", fator_conversao_kg: "60" });
              }
              setModalCultura(true);
            };

            const salvar = async () => {
              if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de salvar.", perigo: false }))) return;
              if (!fCultura.nome.trim()) { setErroModal("Preencha: Nome"); return; }
              setErroModal("");
              setSalvandoCultura(true);
              const payload = {
                fazenda_id:          fazendaId,
                nome:                fCultura.nome.trim(),
                categoria:           fCultura.categoria,
                unidade:             fCultura.unidade,
                ncm:                 fCultura.ncm.trim() || null,
                observacao:          fCultura.observacao.trim() || null,
                ativa:               fCultura.ativa,
                ordem:               fCultura.ordem !== "" ? parseInt(fCultura.ordem) : null,
                fator_conversao_kg:  parseFloat(fCultura.fator_conversao_kg) || 60,
              };
              if (editCultura) {
                await supabase.from("culturas").update(payload).eq("id", editCultura.id);
              } else {
                await supabase.from("culturas").insert(payload);
              }
              const { data } = await supabase.from("culturas").select("*").in("fazenda_id", fazendaIds).order("ordem").order("nome");
              setCulturasList((data ?? []) as CulturaItem[]);
              setModalCultura(false);
              setSalvandoCultura(false);
            };

            const excluir = async (id: string) => {
              if (!confirm("Excluir esta cultura?")) return;
              await supabase.from("culturas").delete().eq("id", id);
              setCulturasList(prev => prev.filter(c => c.id !== id));
            };

            return (
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <input style={{ ...inp, width: 260 }} placeholder="Buscar cultura…" value={culturaBusca} onChange={e => setCulturaBusca(e.target.value)} />
                    <span style={{ fontSize: 12, color: "var(--text-3)" }}>{filtradas.length} cultura{filtradas.length !== 1 ? "s" : ""}</span>
                  </div>
                  <OperationalButton data-arato-button="primary" style={{ ...btnV, background: "#111111" }} onClick={() => abrirModal()}>+ Nova Cultura</OperationalButton>
                </div>

                <OperationalGrid data-native-cadastro-grid="true" data-op-title="Culturas" data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: "0.5px solid var(--border)" }}>
                      {["Nome","Categoria","Unidade","NCM","Ordem","Status",""].map((h, i) => (
                        <th key={i} style={{ textAlign: i === 6 ? "right" : "left", padding: "6px 10px", fontSize: 11, color: "var(--text-3)", fontWeight: 600 }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filtradas.length === 0 && (
                      <tr><td colSpan={7} style={{ textAlign: "center", padding: 32, color: "var(--text-3)", fontSize: 13 }}>
                        Nenhuma cultura cadastrada. Clique em "Nova Cultura" para começar.
                      </td></tr>
                    )}
                    {filtradas.map(c => {
                      const cc = CAT_COR[c.categoria] ?? CAT_COR.outro;
                      return (
                        <tr key={c.id} style={{ borderBottom: "0.5px solid #F0F2F7" }}>
                          <td style={{ padding: "10px 10px", fontWeight: 600 }}>{c.nome}</td>
                          <td style={{ padding: "10px 10px" }}>
                            <span style={{ fontSize: 11, background: cc.bg, color: cc.color, padding: "2px 8px", borderRadius: 8, fontWeight: 600 }}>
                              {CAT_LABEL[c.categoria] ?? c.categoria}
                            </span>
                          </td>
                          <td style={{ padding: "10px 10px", color: "var(--text-2)" }}>{UN_LABEL[c.unidade] ?? c.unidade}</td>
                          <td style={{ padding: "10px 10px", color: "var(--text-3)", fontFamily: "monospace", fontSize: 12 }}>{c.ncm || "—"}</td>
                          <td style={{ padding: "10px 10px", color: "var(--text-3)", textAlign: "center" }}>{c.ordem ?? "—"}</td>
                          <td style={{ padding: "10px 10px" }}>
                            {c.ativa
                              ? <span style={{ fontSize: 11, background: "#EAFFE6", color: "#14532D", padding: "2px 8px", borderRadius: 8 }}>Ativa</span>
                              : <span style={{ fontSize: 11, background: "var(--bg-page)", color: "var(--text-3)", padding: "2px 8px", borderRadius: 8 }}>Inativa</span>}
                          </td>
                          <td style={{ padding: "10px 10px", textAlign: "right" }}><NativeRowActions>
                            <OperationalButton data-arato-button="secondary" style={btnE} onClick={() => abrirModal(c)}>Editar</OperationalButton>
                            {" "}
                            <OperationalButton data-arato-button="danger" style={btnX} onClick={() => excluir(c.id)}>Excluir</OperationalButton>
                          </NativeRowActions></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </OperationalGrid>

                {modalCultura && (
                  <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(11,45,80,0.28)", display: "flex", alignItems: "center", justifyContent: "center", zIndex:2000 }}>
                    <div data-arato-dialog="page" style={{ background: "var(--bg-card)", borderRadius: 12, padding: 32, width: 560, maxHeight: "90vh", overflowY: "auto" }}>
                      <div data-arato-dialog-body="true" style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>{editCultura ? "Editar Cultura" : "Nova Cultura"}</div>
                      <div data-arato-dialog-body="true" style={{ fontSize: 12, color: "var(--text-3)", marginBottom: 20 }}>Culturas disponíveis nos ciclos de safra</div>

                      <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 16 }}>
                        <div data-arato-dialog-body="true" style={{ gridColumn: "1/-1" }}>
                          <label data-arato-label="true" style={lbl}>Nome *</label>
                          <input style={inp} value={fCultura.nome} onChange={e => setFCultura(p => ({ ...p, nome: e.target.value }))} placeholder="Ex: Soja, Milho 2ª, Algodão…" autoFocus />
                        </div>
                        <div data-arato-dialog-body="true">
                          <label data-arato-label="true" style={lbl}>Categoria *</label>
                          <SelectField style={inp} value={fCultura.categoria} onChange={e => setFCultura(p => ({ ...p, categoria: e.target.value }))}>
                            <option value="graos">Grãos</option>
                            <option value="fibra">Fibra</option>
                            <option value="hortifruti">Hortifrúti</option>
                            <option value="pastagem">Pastagem</option>
                            <option value="cobertura">Cobertura de Solo</option>
                            <option value="outro">Outro</option>
                          </SelectField>
                        </div>
                        <div data-arato-dialog-body="true">
                          <label data-arato-label="true" style={lbl}>Unidade de Medida *</label>
                          <SelectField style={inp} value={fCultura.unidade} onChange={e => setFCultura(p => ({ ...p, unidade: e.target.value }))}>
                            <OpcoesUnidade base={[["sc", "Saca (60 kg)"], ["@", "Arroba (15 kg)"], ["kg", "Quilograma"], ["t", "Tonelada"], ["cx", "Caixa"], ["fardo", "Fardo"], ["outro", "Outro"]]} atual={fCultura.unidade} />
                          </SelectField>
                        </div>
                        <div data-arato-dialog-body="true">
                          <label data-arato-label="true" style={lbl}>NCM</label>
                          <input style={inp} value={fCultura.ncm} onChange={e => setFCultura(p => ({ ...p, ncm: e.target.value }))} placeholder="Ex: 1201.10.00" maxLength={10} />
                        </div>
                        <div data-arato-dialog-body="true">
                          <label data-arato-label="true" style={lbl}>Ordem de exibição</label>
                          <InputNumerico style={inp} decimais={0} value={fCultura.ordem} onChange={v => setFCultura(p => ({ ...p, ordem: v }))} placeholder="1, 2, 3…" />
                        </div>
                        <div data-arato-dialog-body="true" style={{ gridColumn: "1/-1" }}>
                          <label data-arato-label="true" style={lbl}>Fator de conversão (kg ÷ fator = unidade comercial)</label>
                          <InputNumerico style={inp} decimais={3} value={fCultura.fator_conversao_kg}
                            onChange={v => setFCultura(p => ({ ...p, fator_conversao_kg: v }))}
                            placeholder="60 = sc, 15 = @, 1 = kg" />
                          <div style={{ fontSize: 11, color: "var(--text-3)", marginTop: 3 }}>Soja/Milho = 60 · Algodão = 15 · kg puro = 1</div>
                        </div>
                        <div data-arato-dialog-body="true" style={{ gridColumn: "1/-1" }}>
                          <label data-arato-label="true" style={lbl}>Observação</label>
                          <input style={inp} value={fCultura.observacao} onChange={e => setFCultura(p => ({ ...p, observacao: e.target.value }))} />
                        </div>
                        <div data-arato-dialog-body="true" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <input type="checkbox" checked={fCultura.ativa} onChange={e => setFCultura(p => ({ ...p, ativa: e.target.checked }))} id="culturaAtiva" />
                          <label data-arato-label="true" htmlFor="culturaAtiva" style={{ fontSize: 13, cursor: "pointer" }}>Cultura ativa (aparece nos ciclos)</label>
                        </div>
                      </div>

                      <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 8 }}>
                        <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalCultura(false); setErroModal(""); }}>Cancelar</OperationalButton>
                        {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
                        <OperationalButton data-arato-button="primary" style={{ ...btnV, background: "#111111", opacity: salvandoCultura ? 0.6 : 1 }} onClick={salvar} disabled={salvandoCultura}>
                          {salvandoCultura ? "Salvando…" : editCultura ? "Salvar alterações" : "Criar cultura"}
                        </OperationalButton>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

        </div>
      </main>

      {/* ══════ MODAIS ══════ */}

      {/* Modal Conta Bancária */}
      {modalConta && (
        <Modal titulo={editConta ? "Editar Conta Bancária" : "Nova Conta Bancária"} onClose={() => setModalConta(false)} width={720}>
          {(() => {
            const bancoDados = bancos.find(b => b.id === fConta.banco_id);
            const fmtCnpj = (s: string) => s.length === 14 ? `${s.slice(0,2)}.${s.slice(2,5)}.${s.slice(5,8)}/${s.slice(8,12)}-${s.slice(12)}` : s;
            return (
              <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14, marginBottom: 14 }}>

                {/* Fazenda */}
                <div style={{ gridColumn: "1 / -1" }}>
                  <label data-arato-label="true" style={lbl}>Fazenda *</label>
                  <SelectBusca style={inp} value={fConta.fazenda_id} onChange={v => setFConta(p => ({ ...p, fazenda_id: v }))}
                    placeholder="— Selecionar —" options={fazendas.map(f => ({ value: f.id!, label: f.nome }))} />
                </div>

                {/* Nome */}
                <div style={{ gridColumn: "1 / -1" }}>
                  <label data-arato-label="true" style={lbl}>Nome / Apelido *</label>
                  <input style={inp} placeholder="Ex: Bradesco PJ Rural, Sicredi Conta Movimento" value={fConta.nome} onChange={e => setFConta(p => ({ ...p, nome: e.target.value }))} />
                </div>

                {/* Empresa */}
                {empresas.length > 0 && (
                  <div style={{ gridColumn: "1 / -1" }}>
                    <label data-arato-label="true" style={lbl}>Empresa vinculada</label>
                    <SelectBusca style={inp} value={fConta.empresa_id} onChange={v => setFConta(p => ({ ...p, empresa_id: v }))}
                      placeholder="— Sem vínculo (fazenda) —" options={empresas.map(e => ({ value: e.id, label: e.razao_social ?? e.nome ?? e.id }))} />
                  </div>
                )}

                {/* ── Titularidade ──────────────────────────────── */}
                <div data-arato-panel="true" style={{ gridColumn: "1 / -1", background: "var(--bg-card)", border: "0.5px solid var(--border)", borderRadius: 8, padding: "14px 16px" }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-2)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 12 }}>Titularidade</div>
                  <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    <div style={{ gridColumn: "1 / -1" }}>
                      <label data-arato-label="true" style={lbl}>Titular Principal (Produtor) *</label>
                      <SelectBusca style={inp} value={fConta.titular_produtor_id} onChange={v => setFConta(p => ({ ...p, titular_produtor_id: v }))}
                        placeholder="— Selecione o titular —"
                        options={produtores.map(p => {
                          const doc = (p.cpf_cnpj ?? "").replace(/\D/g, "");
                          const docFmt = doc.length === 11
                            ? doc.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4")
                            : doc.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
                          return { value: p.id, label: `${p.nome}${doc ? ` — ${docFmt}` : ""}` };
                        })} />
                      {fConta.titular_produtor_id && (() => {
                        const prod = produtores.find(p => p.id === fConta.titular_produtor_id);
                        const doc = (prod?.cpf_cnpj ?? "").replace(/\D/g, "");
                        return doc ? (
                          <div style={{ marginTop: 6, fontSize: 11, color: "#444444" }}>
                            CPF/CNPJ: <strong style={{ fontFamily: "monospace" }}>{doc.length === 11 ? doc.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : doc.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5")}</strong>
                          </div>
                        ) : null;
                      })()}
                    </div>

                    {/* Conta Conjunta */}
                    <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: 8 }}>
                      <input type="checkbox" id="contaConjunta" checked={fConta.conjunta}
                        onChange={e => setFConta(p => ({ ...p, conjunta: e.target.checked, cotitulares: e.target.checked ? p.cotitulares : [] }))} />
                      <label data-arato-label="true" htmlFor="contaConjunta" style={{ fontSize: 13, cursor: "pointer", color: "var(--text-1)" }}>Conta conjunta (mais de um titular)</label>
                    </div>

                    {/* Co-titulares */}
                    {fConta.conjunta && (
                      <div style={{ gridColumn: "1 / -1" }}>
                        <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-2)", marginBottom: 8 }}>Co-titulares</div>

                        {/* Adicionar co-titular a partir dos produtores */}
                        <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
                          <SelectField style={{ ...inp, flex: 1 }} defaultValue=""
                            onChange={e => {
                              const pid = e.target.value;
                              if (!pid) return;
                              const prod = produtores.find(p => p.id === pid);
                              if (!prod) return;
                              if (fConta.cotitulares.some(c => c.produtor_id === pid)) return;
                              const doc = (prod.cpf_cnpj ?? "").replace(/\D/g, "");
                              setFConta(p => ({ ...p, cotitulares: [...p.cotitulares, { nome: prod.nome, cpf: doc, produtor_id: pid }] }));
                              e.target.value = "";
                            }}>
                            <option value="">+ Adicionar produtor cadastrado…</option>
                            {produtores
                              .filter(p => p.id !== fConta.titular_produtor_id && !fConta.cotitulares.some(c => c.produtor_id === p.id))
                              .map(p => {
                                const doc = (p.cpf_cnpj ?? "").replace(/\D/g, "");
                                const docFmt = doc.length === 11 ? doc.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : doc.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
                                return <option key={p.id} value={p.id}>{p.nome}{doc ? ` — ${docFmt}` : ""}</option>;
                              })}
                          </SelectField>
                        </div>

                        {/* Lista de co-titulares */}
                        {fConta.cotitulares.length > 0 && (
                          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 10 }}>
                            {fConta.cotitulares.map((ct, idx) => {
                              const cpfFmt = ct.cpf.length === 11 ? ct.cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : ct.cpf.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
                              return (
                                <div key={idx} style={{ display: "flex", alignItems: "center", gap: 8, background: "#F2F2F2", border: "0.5px solid #444444", borderRadius: 6, padding: "6px 10px" }}>
                                  <div style={{ flex: 1 }}>
                                    <span style={{ fontWeight: 600, fontSize: 13, color: "#0D0D0D" }}>{ct.nome}</span>
                                    {ct.cpf && <span style={{ marginLeft: 8, fontSize: 11, color: "var(--text-2)", fontFamily: "monospace" }}>{cpfFmt}</span>}
                                    {ct.produtor_id && <span style={{ marginLeft: 6, fontSize: 10, background: "#E8E8E8", color: "#111111", padding: "1px 6px", borderRadius: 4, fontWeight: 600 }}>Cadastrado</span>}
                                  </div>
                                  <OperationalButton data-arato-button="icon" onClick={() => setFConta(p => ({ ...p, cotitulares: p.cotitulares.filter((_, i) => i !== idx) }))}
                                    style={{ background: "none", border: "none", cursor: "pointer", color: "#E24B4A", fontSize: 16, lineHeight: 1, padding: 0 }}>×</OperationalButton>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Co-titular externo (não cadastrado) */}
                        {(() => {
                          type ExtState = { nome: string; cpf: string };
                          return null; // campo inline abaixo
                        })()}
                        <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 8, alignItems: "end" }}>
                          <div>
                            <label data-arato-label="true" style={{ ...lbl, fontSize: 10 }}>Nome (externo)</label>
                            <input style={inp} placeholder="Nome completo"
                              id="coNome" />
                          </div>
                          <div>
                            <label data-arato-label="true" style={{ ...lbl, fontSize: 10 }}>CPF/CNPJ (externo)</label>
                            <input style={{ ...inp, fontFamily: "monospace" }} placeholder="000.000.000-00"
                              id="coCpf" />
                          </div>
                          <OperationalButton data-arato-button="primary" style={{ ...btnV, padding: "8px 14px", fontSize: 12, whiteSpace: "nowrap" }}
                            onClick={() => {
                              const nomeEl = document.getElementById("coNome") as HTMLInputElement | null;
                              const cpfEl  = document.getElementById("coCpf")  as HTMLInputElement | null;
                              const nome = nomeEl?.value.trim() ?? "";
                              const cpf  = (cpfEl?.value ?? "").replace(/\D/g, "");
                              if (!nome) return;
                              setFConta(p => ({ ...p, cotitulares: [...p.cotitulares, { nome, cpf }] }));
                              if (nomeEl) nomeEl.value = "";
                              if (cpfEl)  cpfEl.value  = "";
                            }}>
                            + Adicionar
                          </OperationalButton>
                        </div>
                        <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 4 }}>Use este campo para titulares que não estão cadastrados como produtores no sistema.</div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Banco select */}
                <div style={{ gridColumn: "1 / 3" }}>
                  <label data-arato-label="true" style={lbl}>Banco *</label>
                  <SelectBusca style={inp} value={fConta.banco_id}
                    onChange={v => {
                      const b = bancos.find(x => x.id === v);
                      setFConta(p => ({ ...p, banco_id: v, banco: b?.nome_curto ?? "" }));
                    }}
                    placeholder="— Selecione o banco —"
                    options={bancos.map(b => ({ value: b.id, label: `${b.codigo_compe} · ${b.nome_curto} — ${b.nome}` }))} />
                </div>

                {/* Código COMPE */}
                <div>
                  <label data-arato-label="true" style={lbl}>Cód. COMPE</label>
                  <input style={{ ...inp, background: "var(--bg-page)", color: "var(--text-2)", cursor: "default" }} readOnly
                    value={bancoDados?.codigo_compe ?? "—"} />
                </div>

                {/* CNPJ do banco */}
                {bancoDados && (
                  <div style={{ gridColumn: "1 / -1" }}>
                    <label data-arato-label="true" style={lbl}>CNPJ do Banco</label>
                    <input style={{ ...inp, background: "var(--bg-page)", color: "var(--text-2)", cursor: "default" }} readOnly
                      value={fmtCnpj(bancoDados.cnpj)} />
                  </div>
                )}

                {/* Agência + DV + Conta + DV */}
                <div data-arato-fields="true" style={{ gridColumn: "1 / -1", display: "grid", gridTemplateColumns: "2fr 1fr 2fr 1fr", gap: 10 }}>
                  <div>
                    <label data-arato-label="true" style={lbl}>Agência</label>
                    <input style={inp} placeholder="0000" value={fConta.agencia}
                      onChange={e => setFConta(p => ({ ...p, agencia: e.target.value.replace(/\D/g, "") }))} maxLength={6} />
                  </div>
                  <div>
                    <label data-arato-label="true" style={lbl}>Dígito Ag.</label>
                    <input style={inp} placeholder="0" value={fConta.agencia_dv}
                      onChange={e => setFConta(p => ({ ...p, agencia_dv: e.target.value.replace(/[^0-9xX]/g, "").slice(0,1) }))} maxLength={1} />
                  </div>
                  <div>
                    <label data-arato-label="true" style={lbl}>Conta</label>
                    <input style={inp} placeholder="000000" value={fConta.conta}
                      onChange={e => setFConta(p => ({ ...p, conta: e.target.value.replace(/\D/g, "") }))} maxLength={12} />
                  </div>
                  <div>
                    <label data-arato-label="true" style={lbl}>Dígito Cta.</label>
                    <input style={inp} placeholder="0" value={fConta.conta_dv}
                      onChange={e => setFConta(p => ({ ...p, conta_dv: e.target.value.replace(/[^0-9xX]/g, "").slice(0,1) }))} maxLength={1} />
                  </div>
                </div>

                {/* Tipo / Saldo / Moeda */}
                <div>
                  <label data-arato-label="true" style={lbl}>Tipo de Conta *</label>
                  <SelectField style={inp} value={fConta.tipo_conta} onChange={e => setFConta(p => ({ ...p, tipo_conta: e.target.value as typeof fConta.tipo_conta }))}>
                    <option value="corrente">Conta Corrente</option>
                    <option value="poupanca">Conta Poupança</option>
                    <option value="investimento">Conta Investimento</option>
                    <option value="caixa">Caixa</option>
                    <option value="transitoria">Transitória</option>
                  </SelectField>
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Saldo Inicial (R$)</label>
                  <InputMonetario style={inp} placeholder="0,00" value={fConta.saldo_inicial} onChange={v => setFConta(p => ({ ...p, saldo_inicial: String(v) }))} />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Moeda</label>
                  <SelectField style={inp} value={fConta.moeda} onChange={e => setFConta(p => ({ ...p, moeda: e.target.value as "BRL"|"USD" }))}>
                    <option value="BRL">BRL — Real</option>
                    <option value="USD">USD — Dólar</option>
                  </SelectField>
                </div>

                {/* Ativa */}
                <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: 8 }}>
                  <input type="checkbox" id="contaAtiva" checked={fConta.ativa} onChange={e => setFConta(p => ({ ...p, ativa: e.target.checked }))} />
                  <label data-arato-label="true" htmlFor="contaAtiva" style={{ fontSize: 13, color: "var(--text-1)", cursor: "pointer" }}>Conta ativa</label>
                </div>
              </div>
            );
          })()}

          <div style={{ fontSize: 11, color: "var(--text-3)", marginBottom: 12 }}>
            Código COMPE e CNPJ são usados automaticamente em <strong>CNAB/Borderô</strong>, <strong>OFX/Conciliação</strong>, <strong>LCDPR</strong> e <strong>SPED ECD</strong>.
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 8 }}>
            <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalConta(false); setErroModal(""); }}>Cancelar</OperationalButton>
            {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
            <OperationalButton data-arato-button="primary" style={{ ...btnV, opacity: salvando ? 0.5 : 1 }} disabled={salvando}
              onClick={async () => {
                const erros: string[] = [];
                if (!fConta.nome.trim()) erros.push("Nome");
                if (!fConta.fazenda_id) erros.push("Fazenda");
                if (erros.length) { setErroModal(`Preencha: ${erros.join(", ")}`); return; }
                setErroModal("");
                // Mesma confirmação das outras fichas do Cadastro (função salvar)
                if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Salvar)", perigo: false }))) return;
                setSalvando(true);
                try {
                  const saldoIni = fConta.saldo_inicial !== "" ? parseFloat(fConta.saldo_inicial) : 0;
                  const banco = bancos.find(b => b.id === fConta.banco_id);
                  const payload = {
                    fazenda_id: fConta.fazenda_id,
                    empresa_id: fConta.empresa_id || empresas[0]?.id || null,
                    nome: fConta.nome.trim(),
                    banco_id: fConta.banco_id || null,
                    banco: banco?.nome_curto || fConta.banco || undefined,
                    agencia: fConta.agencia || undefined,
                    agencia_dv: fConta.agencia_dv || null,
                    conta: fConta.conta || undefined,
                    conta_dv: fConta.conta_dv || null,
                    moeda: fConta.moeda,
                    ativa: fConta.ativa,
                    tipo_conta: fConta.tipo_conta,
                    saldo_inicial: isNaN(saldoIni) ? 0 : saldoIni,
                    produtor_id: fConta.titular_produtor_id || null,
                    ...(fConta.conjunta ? {
                      conjunta: true,
                      cotitulares: fConta.cotitulares.length > 0 ? fConta.cotitulares : undefined,
                    } : {}),
                  };
                  if (editConta) {
                    await atualizarContaBancaria(editConta.id, payload);
                    setContas(x => x.map(r => r.id === editConta.id ? { ...r, ...payload } : r));
                  } else {
                    const nova = await criarConta(payload);
                    setContas(x => [...x, nova]);
                  }
                  setModalConta(false);
                } catch (e: unknown) { setErro((e as {message?:string})?.message || JSON.stringify(e)); }
                finally { setSalvando(false); }
              }}>
              {salvando ? "Salvando…" : "Salvar"}
            </OperationalButton>
          </div>
        </Modal>
      )}

      {/* Modal Produtor */}
      {escolhaSintegra && (
        <div data-arato-overlay="true" onClick={() => setEscolhaSintegra(null)} style={{ position: "fixed", inset: 0, background: "rgba(11,45,80,0.35)", zIndex: 2100, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div data-arato-dialog="confirmation" onClick={e => e.stopPropagation()} style={{ background: "#fff", borderRadius: 14, width: "100%", maxWidth: 560, padding: "18px 20px", boxShadow: "0 8px 32px rgba(11,45,80,0.25)" }}>
            <div data-arato-dialog-body="true" style={{ fontSize: 15, fontWeight: 700, color: "#0B2D50", marginBottom: 4 }}>Escolha o cadastro</div>
            <div data-arato-dialog-body="true" style={{ fontSize: 12, color: "#555", marginBottom: 12 }}>A SEFAZ devolveu {escolhaSintegra.opcoes.length} cadastros para esta IE. Escolha o que corresponde ao estabelecimento.</div>
            <div data-arato-dialog-body="true" style={{ display: "grid", gap: 8, maxHeight: "60vh", overflowY: "auto" }}>
              {escolhaSintegra.opcoes.map((o, k) => (
                <OperationalButton data-arato-button="secondary" key={k} onClick={() => { const f = escolhaSintegra.aoEscolher; setEscolhaSintegra(null); f(o); }}
                  style={{ textAlign: "left", padding: "10px 12px", borderRadius: 8, border: "0.5px solid #DDE2EE", background: "#fff", cursor: "pointer" }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "#1a1a1a" }}>{o.nome || "—"}</div>
                  <div style={{ fontSize: 11, color: "#555", marginTop: 2 }}>
                    IE {o.ie || "—"} · {o.cnpj ? `CNPJ ${o.cnpj}` : o.cpf ? `CPF ${o.cpf}` : "sem CNPJ/CPF"} · {o.situacao ?? "situação não informada"}
                  </div>
                  <div style={{ fontSize: 11, color: "#666", marginTop: 2 }}>
                    {[o.logradouro, o.numero, o.bairro, o.municipio && `${o.municipio}${o.uf ? `/${o.uf}` : ""}`, o.cep].filter(Boolean).join(" · ") || "endereço não informado"}
                  </div>
                </OperationalButton>
              ))}
            </div>
            <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
              <OperationalButton data-arato-button="secondary" onClick={() => setEscolhaSintegra(null)} style={{ padding: "7px 14px", borderRadius: 8, border: "0.5px solid #DDE2EE", background: "#fff", cursor: "pointer", fontSize: 12 }}>Cancelar</OperationalButton>
            </div>
          </div>
        </div>
      )}
      {modalProd && (
        <Modal titulo={editProd ? "Editar Produtor" : "Novo Produtor"} onClose={() => setModalProd(false)} width={960}>
          {/* Abas */}
          <div data-arato-tabs="true" style={{ display: "flex", gap: 0, borderBottom: "0.5px solid var(--border)", marginBottom: 20 }}>
            {([["dados","Dados Cadastrais"],["ies",`Inscrições Estaduais${prodIEs.length > 0 ? ` (${prodIEs.length})` : ""}`]] as [string,string][]).map(([k,l]) => (
              <OperationalButton data-arato-tab-active={tabProd === (k as "dados"|"ies")} data-arato-tab="true" data-arato-button="toggle" key={k} onClick={() => setTabProd(k as "dados"|"ies")} style={{ padding: "8px 18px", fontSize: 13, fontWeight: tabProd === k ? 600 : 400, color: tabProd === k ? "#111111" : "#666", background: "none", border: "none", borderBottom: tabProd === k ? "2px solid #111111" : "2px solid transparent", cursor: "pointer", marginBottom: -1 }}>{l}</OperationalButton>
            ))}
          </div>

          {tabProd === "dados" && (<>
            {/* Identificação */}
            <div style={{ fontSize: 11, fontWeight: 600, color: "#111111", marginBottom: 8, paddingBottom: 4, borderBottom: "0.5px solid var(--border-table)" }}>Identificação</div>
            <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14, marginBottom: 16 }}>
              <div style={{ gridColumn: "1/-1" }}><label data-arato-label="true" style={lbl}>Nome completo / Razão Social *</label><input style={inp} value={fProd.nome} onChange={e => setFProd(p => ({ ...p, nome: e.target.value }))} /></div>
              <div>
                <label data-arato-label="true" style={lbl}>Tipo *</label>
                <SelectField style={inp} value={fProd.tipo} onChange={e => setFProd(p => ({ ...p, tipo: e.target.value as "pf"|"pj", cpf_cnpj: "" }))}>
                  <option value="pf">Pessoa Física (CPF)</option>
                  <option value="pj">Pessoa Jurídica (CNPJ)</option>
                </SelectField>
              </div>
              <div><label data-arato-label="true" style={lbl}>{fProd.tipo === "pf" ? "CPF" : "CNPJ"}</label><input style={inp} value={fProd.cpf_cnpj} onChange={e => setFProd(p => ({ ...p, cpf_cnpj: maskCpfCnpj(e.target.value, p.tipo) }))} placeholder={fProd.tipo === "pf" ? "000.000.000-00" : "00.000.000/0001-00"} /></div>
              <div><label data-arato-label="true" style={lbl}>INCRA</label><input style={inp} value={fProd.incra} onChange={e => setFProd(p => ({ ...p, incra: e.target.value }))} placeholder="Nº certificado INCRA" /></div>
              <div><label data-arato-label="true" style={lbl}>E-mail</label><input style={inp} type="email" value={fProd.email} onChange={e => setFProd(p => ({ ...p, email: e.target.value }))} /></div>
              <div><label data-arato-label="true" style={lbl}>Telefone</label><input style={inp} value={fProd.telefone} onChange={e => setFProd(p => ({ ...p, telefone: e.target.value }))} /></div>
            </div>

            {/* Dados PJ — exibidos somente quando tipo = pj */}
            {fProd.tipo === "pj" && (<>
              <div style={{ fontSize: 11, fontWeight: 600, color: "#111111", marginBottom: 8, marginTop: 16, paddingBottom: 4, borderBottom: "0.5px solid var(--border-table)" }}>Dados da Empresa (PJ)</div>
              <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14, marginBottom: 16 }}>
                <div style={{ gridColumn: "1/3" }}>
                  <label data-arato-label="true" style={lbl}>Razão Social</label>
                  <input style={inp} value={fProd.razao_social} onChange={e => setFProd(p => ({ ...p, razao_social: e.target.value }))} placeholder="Razão social registrada" />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Regime Tributário</label>
                  <SelectField style={inp} value={fProd.regime_tributario} onChange={e => setFProd(p => ({ ...p, regime_tributario: e.target.value }))}>
                    <option value="">Selecione…</option>
                    <option value="Produtor Rural PJ">Produtor Rural PJ</option>
                    <option value="Simples Nacional">Simples Nacional</option>
                    <option value="Lucro Presumido">Lucro Presumido</option>
                    <option value="Lucro Real">Lucro Real</option>
                    <option value="MEI">MEI</option>
                  </SelectField>
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>CAR — Cadastro Ambiental Rural</label>
                  <input style={inp} value={fProd.car} onChange={e => setFProd(p => ({ ...p, car: e.target.value }))} placeholder="MT-XXXXXXXX-XXXXXXXXXXXXX" />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>NIRF</label>
                  <input style={inp} value={fProd.nirf} onChange={e => setFProd(p => ({ ...p, nirf: e.target.value }))} />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>ITR</label>
                  <input style={inp} value={fProd.itr} onChange={e => setFProd(p => ({ ...p, itr: e.target.value }))} />
                </div>
                <div style={{ gridColumn: "1/-1" }}>
                  <label data-arato-label="true" style={lbl}>E-mail para relatórios automáticos</label>
                  <input style={inp} type="email" value={fProd.email_relatorios} onChange={e => setFProd(p => ({ ...p, email_relatorios: e.target.value }))} placeholder="Receberá DRE semanal, alertas de vencimento, etc." />
                </div>
              </div>
            </>)}

            {/* Endereço */}
            <div style={{ fontSize: 11, fontWeight: 600, color: "#111111", marginBottom: 8, paddingBottom: 4, borderBottom: "0.5px solid var(--border-table)" }}>Endereço</div>
            <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "140px 1fr 1fr", gap: 14, marginBottom: 12 }}>
              <div>
                <label data-arato-label="true" style={lbl}>CEP</label>
                <div style={{ position: "relative" }}>
                  <input style={{ ...inp, paddingRight: 32 }} value={fProd.cep} placeholder="00000-000" maxLength={9}
                    onChange={e => {
                      const v = e.target.value.replace(/\D/g, "").slice(0, 8);
                      const masked = v.length > 5 ? `${v.slice(0,5)}-${v.slice(5)}` : v;
                      setFProd(p => ({ ...p, cep: masked }));
                      if (v.length === 8) buscarCepProd(v);
                    }}
                  />
                  {buscandoCep && <span style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", fontSize: 11, color: "#111111" }}>⟳</span>}
                </div>
              </div>
              <div style={{ gridColumn: "2/-1" }}>
                <label data-arato-label="true" style={lbl}>Logradouro</label>
                <input style={inp} value={fProd.logradouro} onChange={e => setFProd(p => ({ ...p, logradouro: e.target.value }))} placeholder="Rua, Avenida, Rodovia…" />
              </div>
            </div>
            <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "80px 1fr 1fr 1fr 80px", gap: 14 }}>
              <div><label data-arato-label="true" style={lbl}>Número</label><input style={inp} value={fProd.numero} onChange={e => setFProd(p => ({ ...p, numero: e.target.value }))} placeholder="S/N" /></div>
              <div><label data-arato-label="true" style={lbl}>Complemento</label><input style={inp} value={fProd.complemento} onChange={e => setFProd(p => ({ ...p, complemento: e.target.value }))} placeholder="Sala, Bloco…" /></div>
              <div><label data-arato-label="true" style={lbl}>Bairro</label><input style={inp} value={fProd.bairro} onChange={e => setFProd(p => ({ ...p, bairro: e.target.value }))} /></div>
              <div><label data-arato-label="true" style={lbl}>Município</label><input style={inp} value={fProd.municipio} onChange={e => setFProd(p => ({ ...p, municipio: e.target.value }))} /></div>
              <div><label data-arato-label="true" style={lbl}>UF</label><SelectField style={inp} value={fProd.estado} onChange={e => setFProd(p => ({ ...p, estado: e.target.value }))}>{ESTADOS.map(s => <option key={s}>{s}</option>)}</SelectField></div>
            </div>
          </>)}

          {tabProd === "ies" && (<>
            <div style={{ fontSize: 12, color: "var(--text-2)", marginBottom: 16, background: "var(--bg-page)", border: "0.5px solid var(--border)", borderRadius: 8, padding: "10px 14px" }}>
              Cada Inscrição Estadual corresponde a um imóvel rural em um município específico.
              O sistema usará automaticamente a IE da fazenda de origem ao emitir NF-e.
            </div>

            {/* Tabela de IEs existentes */}
            {prodIEs.length > 0 && (
              <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", marginBottom: 16, fontSize: 13 }}>
                <thead>
                  <tr style={{ background: "var(--bg-page)" }}>
                    {["Inscrição Estadual","Município","UF","Endereço","Fazenda vinculada","Ativa",""].map(h => (
                      <th key={h} style={{ padding: "7px 10px", textAlign: "left", fontWeight: 600, fontSize: 11, color: "var(--text-2)", borderBottom: "0.5px solid var(--border)" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {prodIEs.map((ie, i) => {
                    const enderecoResumo = [ie.logradouro, ie.numero].filter(Boolean).join(", ");
                    const editando = ieEditandoEndereco === i;
                    return (
                    <>
                    <tr key={ie.id ?? i} style={{ borderBottom: editando ? "none" : "0.5px solid #EEF1F7" }}>
                      <td style={{ padding: "7px 10px", fontWeight: 600, color: "#111111" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <span>{ie.inscricao_estadual}</span>
                          <OperationalButton data-arato-button="secondary"
                            type="button"
                            title="Consultar Sintegra (SEFAZ) e preencher nome/endereço automaticamente"
                            onClick={() => consultarSintegraIeExistente(i)}
                            disabled={consultandoSintegra === `existing-${i}`}
                            style={{ background: "none", border: "none", cursor: "pointer", fontSize: 13, padding: 0, color: "#1A4870", fontWeight: 400 }}
                          >{consultandoSintegra === `existing-${i}` ? "⟳" : "🔎"}</OperationalButton>
                        </div>
                      </td>
                      <td style={{ padding: "7px 10px" }}>{ie.municipio ?? "—"}</td>
                      <td style={{ padding: "7px 10px" }}>{ie.estado}</td>
                      <td style={{ padding: "7px 10px" }}>
                        <OperationalButton data-arato-button="secondary" onClick={() => setIeEditandoEndereco(editando ? null : i)} style={{ background: "none", border: "none", color: enderecoResumo ? "var(--text-1)" : "#1A4870", cursor: "pointer", fontSize: 12, padding: 0, textAlign: "left" }}>
                          {enderecoResumo || "+ endereço"} {editando ? "▲" : "✎"}
                        </OperationalButton>
                      </td>
                      <td style={{ padding: "7px 10px", color: "var(--text-3)" }}>
                        {nomeVincIE(ie)}{ie.empresa_id ? " (PJ)" : ""}
                      </td>
                      <td style={{ padding: "7px 10px" }}>
                        <input type="checkbox" checked={ie.ativa} onChange={e => setProdIEs(p => p.map((x,j) => j===i ? {...x, ativa: e.target.checked} : x))} />
                      </td>
                      <td style={{ padding: "7px 10px" }}>
                        <OperationalButton data-arato-button="icon" onClick={() => setProdIEs(p => p.filter((_,j) => j!==i))} style={{ background: "none", border: "none", color: "#E24B4A", cursor: "pointer", fontSize: 16, lineHeight: 1 }}>×</OperationalButton>
                      </td>
                    </tr>
                    {editando && (
                      <tr style={{ borderBottom: "0.5px solid #EEF1F7" }}>
                        <td colSpan={7} style={{ padding: "4px 10px 14px", background: "var(--bg-page)" }}>
                          <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "90px 1fr 70px 1fr 1fr", gap: 8 }}>
                            <div><label data-arato-label="true" style={lbl}>CEP</label><input style={inp} value={ie.cep ?? ""} onChange={e => setProdIEs(p => p.map((x,j) => j===i ? {...x, cep: e.target.value} : x))} onBlur={e => buscarCepIeExistente(e.target.value, i)} /></div>
                            <div><label data-arato-label="true" style={lbl}>Logradouro</label><input style={inp} value={ie.logradouro ?? ""} onChange={e => setProdIEs(p => p.map((x,j) => j===i ? {...x, logradouro: e.target.value} : x))} /></div>
                            <div><label data-arato-label="true" style={lbl}>Número</label><input style={inp} value={ie.numero ?? ""} onChange={e => setProdIEs(p => p.map((x,j) => j===i ? {...x, numero: e.target.value} : x))} /></div>
                            <div><label data-arato-label="true" style={lbl}>Complemento</label><input style={inp} value={ie.complemento ?? ""} onChange={e => setProdIEs(p => p.map((x,j) => j===i ? {...x, complemento: e.target.value} : x))} /></div>
                            <div><label data-arato-label="true" style={lbl}>Bairro</label><input style={inp} value={ie.bairro ?? ""} onChange={e => setProdIEs(p => p.map((x,j) => j===i ? {...x, bairro: e.target.value} : x))} /></div>
                          </div>
                          <div data-arato-fields="true" style={{ marginTop: 8, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                            <div><label data-arato-label="true" style={lbl}>Código IBGE do município (obrigatório pra emitir NF-e com essa IE)</label><input style={inp} value={ie.municipio_ibge ?? ""} onChange={e => setProdIEs(p => p.map((x,j) => j===i ? {...x, municipio_ibge: e.target.value} : x))} placeholder="7 dígitos" /></div>
                            <div>
                              <label data-arato-label="true" style={lbl}>Fazenda ou Empresa vinculada</label>
                              <SelectBusca style={inp} value={vincIEValue(ie)} onChange={v => setProdIEs(p => p.map((x,j) => j===i ? {...x, ...parseVincIE(v)} : x))}
                                placeholder="Nenhuma"
                                options={[
                                  ...fazendas.map(f => ({ value: `faz:${f.id}`, label: f.nome, group: "Fazendas" })),
                                  ...prodEmpresas.map(e => ({ value: `emp:${e.id}`, label: e.nome, group: "Empresas (PJ)" })),
                                ]} />
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                    </>
                    );
                  })}
                </tbody>
              </OperationalGrid>
            )}
            {prodIEs.length === 0 && (
              <div style={{ textAlign: "center", color: "var(--text-3)", fontSize: 13, padding: "20px 0 16px" }}>Nenhuma inscrição estadual cadastrada</div>
            )}

            {/* Linha para adicionar nova IE */}
            <div data-arato-panel="true" style={{ background: "var(--bg-page)", border: "0.5px solid var(--border)", borderRadius: 8, padding: "14px 16px" }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: "#111111", marginBottom: 10 }}>Adicionar Inscrição Estadual</div>
              <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 80px 1fr auto", gap: 10, alignItems: "flex-end" }}>
                <div>
                  <label data-arato-label="true" style={lbl}>IE *</label>
                  <div style={{ display: "flex", gap: 4 }}>
                    <input style={{ ...inp, flex: 1 }} value={newIE.inscricao_estadual} onChange={e => setNewIE(p => ({ ...p, inscricao_estadual: e.target.value.replace(/\D/g,"") }))} placeholder="Apenas dígitos" />
                    <OperationalButton data-arato-button="secondary"
                      type="button"
                      title="Consultar Sintegra (SEFAZ) e preencher endereço/nome automaticamente"
                      disabled={!newIE.inscricao_estadual.trim() || consultandoSintegra === "new"}
                      onClick={consultarSintegraNewIE}
                      style={{ ...btnR, padding: "0 10px", opacity: !newIE.inscricao_estadual.trim() ? 0.5 : 1 }}
                    >{consultandoSintegra === "new" ? "⟳" : "🔎"}</OperationalButton>
                  </div>
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Município</label>
                  <input style={inp} value={newIE.municipio} onChange={e => setNewIE(p => ({ ...p, municipio: e.target.value }))} />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>UF</label>
                  <SelectField style={inp} value={newIE.estado} onChange={e => setNewIE(p => ({ ...p, estado: e.target.value }))}>
                    {ESTADOS.map(s => <option key={s}>{s}</option>)}
                  </SelectField>
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Fazenda ou Empresa vinculada</label>
                  <SelectBusca style={inp} value={vincIEValue(newIE)} onChange={v => setNewIE(p => ({ ...p, ...parseVincIE(v) }))}
                    placeholder="Nenhuma"
                    options={[
                      ...fazendas.map(f => ({ value: `faz:${f.id}`, label: f.nome, group: "Fazendas" })),
                      ...prodEmpresas.map(e => ({ value: `emp:${e.id}`, label: e.nome, group: "Empresas (PJ)" })),
                    ]} />
                </div>
                <OperationalButton data-arato-button="primary"
                  disabled={!newIE.inscricao_estadual.trim()}
                  onClick={() => {
                    if (!newIE.inscricao_estadual.trim()) return;
                    setProdIEs(p => [...p, {
                      id: crypto.randomUUID(),
                      produtor_id: editProd?.id ?? "",
                      fazenda_id: newIE.fazenda_id || null,
                      empresa_id: newIE.empresa_id || null,
                      inscricao_estadual: newIE.inscricao_estadual.trim(),
                      municipio: newIE.municipio.trim() || null,
                      estado: newIE.estado,
                      ativa: true,
                      cep: newIE.cep.trim() || null,
                      logradouro: newIE.logradouro.trim() || null,
                      numero: newIE.numero.trim() || null,
                      complemento: newIE.complemento.trim() || null,
                      bairro: newIE.bairro.trim() || null,
                      municipio_ibge: newIE.municipio_ibge.trim() || null,
                    }]);
                    setNewIE({ inscricao_estadual: "", municipio: "", estado: "MT", fazenda_id: "", empresa_id: "", cep: "", logradouro: "", numero: "", complemento: "", bairro: "", municipio_ibge: "" });
                  }}
                  style={{ ...btnV, padding: "8px 16px", opacity: !newIE.inscricao_estadual.trim() ? 0.5 : 1, whiteSpace: "nowrap" }}
                >+ Adicionar</OperationalButton>
              </div>
              <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "90px 1fr 70px 1fr 1fr 1fr", gap: 10, marginTop: 10 }}>
                <div><label data-arato-label="true" style={lbl}>CEP</label><input style={inp} value={newIE.cep} onChange={e => setNewIE(p => ({ ...p, cep: e.target.value }))} onBlur={e => buscarCepNewIE(e.target.value)} /></div>
                <div><label data-arato-label="true" style={lbl}>Logradouro</label><input style={inp} value={newIE.logradouro} onChange={e => setNewIE(p => ({ ...p, logradouro: e.target.value }))} /></div>
                <div><label data-arato-label="true" style={lbl}>Número</label><input style={inp} value={newIE.numero} onChange={e => setNewIE(p => ({ ...p, numero: e.target.value }))} /></div>
                <div><label data-arato-label="true" style={lbl}>Complemento</label><input style={inp} value={newIE.complemento} onChange={e => setNewIE(p => ({ ...p, complemento: e.target.value }))} /></div>
                <div><label data-arato-label="true" style={lbl}>Bairro</label><input style={inp} value={newIE.bairro} onChange={e => setNewIE(p => ({ ...p, bairro: e.target.value }))} /></div>
                <div><label data-arato-label="true" style={lbl}>Código IBGE</label><input style={inp} value={newIE.municipio_ibge} onChange={e => setNewIE(p => ({ ...p, municipio_ibge: e.target.value }))} placeholder="7 dígitos" /></div>
              </div>
            </div>
          </>)}

          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 20 }}>
            <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalProd(false); setErroModal(""); }}>Cancelar</OperationalButton>
            {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
            <OperationalButton data-arato-button="primary" style={{ ...btnV, opacity: salvando ? 0.5 : 1 }} disabled={salvando} onClick={salvarProd}>{salvando ? "Salvando…" : "Salvar"}</OperationalButton>
          </div>
        </Modal>
      )}



      {/* Modal Fazenda */}
      {modalFaz && (() => {
        const totalMatHA = fazMatsLocal.reduce((s, m) => s + (Number(m.area_ha) || 0), 0);
        const totalFazHA = Number(fFaz.area) || 0;
        const diffHA = totalMatHA - totalFazHA;
        const matStatus = totalMatHA === 0 ? (fazMatsLocal.length ? "sem_area" : "vazio") : Math.abs(diffHA) < 0.01 ? "ok" : diffHA < 0 ? "deficit" : "sobreposicao";
        const totalArrHA = fazArrendamentos.reduce((s, a) => s + (Number(a.area_ha) || 0), 0);
        const hoje = hojeLocal();
        const diasAte = (d?: string) => d ? Math.ceil((new Date(d).getTime() - Date.now()) / 86400000) : null;
        const certBadge = (venc?: string) => {
          const d = diasAte(venc);
          if (!venc) return null;
          if (d !== null && d < 0) return <span style={{ fontSize: 10, background: "#FCEBEB", color: "#791F1F", padding: "2px 7px", borderRadius: 8, fontWeight: 600, marginLeft: 8 }}>VENCIDO</span>;
          if (d !== null && d <= 30) return <span style={{ fontSize: 10, background: "#FEF3CD", color: "#7A5A12", padding: "2px 7px", borderRadius: 8, fontWeight: 600, marginLeft: 8 }}>vence em {d}d</span>;
          return <span style={{ fontSize: 10, background: "#DCF5E8", color: "#14532D", padding: "2px 7px", borderRadius: 8, fontWeight: 600, marginLeft: 8 }}>OK</span>;
        };
        return (
          <Modal titulo={editFaz ? "Editar Fazenda" : "Nova Fazenda"} subtitulo="Uma fazenda pode pertencer a um Produtor (PF/parceria) ou a uma Empresa (PJ)" onClose={() => setModalFaz(false)} width={1100}>
            {/* ── Tab navigation ── */}
            <div data-arato-tabs="true" style={{ display: "flex", borderBottom: "0.5px solid var(--border-table)", marginBottom: 22, gap: 0 }}>
              {([["geral","Dados Gerais"],["matriculas",`Matrículas${fazMatsLocal.length > 0 ? ` (${fazMatsLocal.length})` : ""}`],["cars",`CAR${fazCars.length > 0 ? ` (${fazCars.length})` : ""}`],["nirfs",`NIRF${fazNirfs.length > 0 ? ` (${fazNirfs.length})` : ""}`],["itrs",`ITR${fazItrs.length > 0 ? ` (${fazItrs.length})` : ""}`],["ccirs",`CCIR${fazCcirs.length > 0 ? ` (${fazCcirs.length})` : ""}`],["arrendamentos",`Arrendamentos${fazArrendamentos.length > 0 ? ` (${fazArrendamentos.length})` : ""}`]] as [string,string][]).map(([k, l]) => (
                <OperationalButton data-arato-tab-active={tabFaz === (k as typeof tabFaz)} data-arato-tab="true" data-arato-button="toggle" key={k} onClick={() => setTabFaz(k as typeof tabFaz)} style={{ padding: "10px 18px", border: "none", borderBottom: tabFaz === k ? "2px solid #111111" : "2px solid transparent", background: "none", cursor: "pointer", fontSize: 13, color: tabFaz === k ? "#111111" : "var(--text-2)", fontWeight: tabFaz === k ? 600 : 400 }}>{l}</OperationalButton>
              ))}
            </div>

            {/* ════ TAB: DADOS GERAIS ════ */}
            {tabFaz === "geral" && (
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#111111", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 10 }}>Identificação</div>
                <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14, marginBottom: 20 }}>
                  <div style={{ gridColumn: "1/-1" }}><label data-arato-label="true" style={lbl}>Nome da fazenda *</label><input style={inp} value={fFaz.nome} onChange={e => setFFaz(p => ({ ...p, nome: e.target.value }))} /></div>
                  <div style={{ gridColumn: "1/-1" }}>
                    <label data-arato-label="true" style={lbl}>Produtor / Empresa responsável *</label>
                    <ProdutorCombo
                      produtores={produtores}
                      value={fFaz.produtor_id}
                      onChange={pid => {
                        const prod = produtores.find(x => x.id === pid);
                        const empId = prod?.tipo === "pj" ? (prodEmpresaMap[pid] ?? "") : "";
                        setFFaz(p => ({
                          ...p,
                          produtor_id: pid,
                          empresa_id: empId,
                          ...(prod?.cpf_cnpj ? { cnpj: prod.cpf_cnpj } : {}),
                          // Auto-deriva CPF/CNPJ fiscal do produtor selecionado
                          ...(prod?.cpf_cnpj ? { cpf_cnpj_fiscal: prod.cpf_cnpj } : {}),
                          // Entidade contábil derivada do tipo do produtor
                          entidade_contabil: prod?.tipo === "pj" ? "pj" : "pf",
                        }));
                      }}
                      placeholder="Selecione…"
                    />
                  </div>
                  <div><label data-arato-label="true" style={lbl}>Área total (ha) *</label><InputMonetario style={inp} value={fFaz.area} onChange={v => setFFaz(p => ({ ...p, area: String(v) }))} /></div>
                  <div>
                    <label data-arato-label="true" style={lbl}>CNPJ / CPF</label>
                    <input style={inp} value={fFaz.cnpj} onChange={e => setFFaz(p => ({ ...p, cnpj: e.target.value }))} placeholder="Preenchido automaticamente ao selecionar produtor/empresa" />
                  </div>
                  <div />
                </div>

                {/* ── Escrituração Fiscal (LCDPR / SPED) — destacado para visibilidade ── */}
                <div data-arato-panel="true" style={{ background: "#EBF3FE", border: "0.5px solid #1A4870", borderRadius: 10, padding: "14px 16px", marginBottom: 20 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: "#1A4870", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12 }}>Escrituração Fiscal (LCDPR / SPED)</div>
                  <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                    <div>
                      <label data-arato-label="true" style={{ ...lbl, color: "#1A4870" }}>Entidade contábil *</label>
                      <SelectField style={inp} value={fFaz.entidade_contabil} onChange={e => setFFaz(p => ({ ...p, entidade_contabil: e.target.value as "pf" | "pj" }))}>
                        <option value="pf">PF — Produtor Rural (CPF)</option>
                        <option value="pj">PJ — Empresa / SRL (CNPJ)</option>
                      </SelectField>
                    </div>
                    <div>
                      <label data-arato-label="true" style={{ ...lbl, color: "#1A4870" }}>
                        {fFaz.entidade_contabil === "pf" ? "CPF do titular fiscal (LCDPR)" : "CNPJ da entidade fiscal (SPED)"}
                        {fFaz.produtor_id && fFaz.cpf_cnpj_fiscal && (
                          <span style={{ marginLeft: 6, fontSize: 10, color: "#1A5C38", fontWeight: 600 }}>↑ do produtor</span>
                        )}
                      </label>
                      <input
                        style={{
                          ...inp,
                          ...(fFaz.produtor_id && fFaz.cpf_cnpj_fiscal
                            ? { background: "#EAF3DE", borderColor: "#16A34A", color: "#14532D" }
                            : {}),
                        }}
                        value={fFaz.cpf_cnpj_fiscal}
                        onChange={e => setFFaz(p => ({ ...p, cpf_cnpj_fiscal: e.target.value }))}
                        placeholder={fFaz.entidade_contabil === "pf" ? "000.000.000-00" : "00.000.000/0000-00"}
                      />
                    </div>
                  </div>
                  <div style={{ fontSize: 11, color: "#1A4870", marginTop: 10, lineHeight: 1.5 }}>
                    ℹ️ O CPF fiscal identifica o produtor para o LCDPR. Propaga automaticamente para todos os lançamentos desta fazenda.
                  </div>
                </div>

                <div style={{ fontSize: 11, fontWeight: 700, color: "#111111", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 10, paddingTop: 4, borderTop: "0.5px solid var(--border-table)" }}>Endereço</div>
                <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "160px 1fr", gap: 14, marginBottom: 14 }}>
                  <div>
                    <label data-arato-label="true" style={lbl}>CEP{buscandoCepFaz && <span style={{ marginLeft: 6, color: "var(--text-3)", fontSize: 11 }}>⟳ buscando…</span>}{cepAutoOk && <span style={{ marginLeft: 6, color: "#16A34A", fontSize: 11, fontWeight: 600 }}>✓ endereço preenchido</span>}</label>
                    <input style={inp} value={fFaz.cep} placeholder="00000-000" onChange={e => { const v = maskCep(e.target.value); setFFaz(p => ({ ...p, cep: v })); if (v.replace(/\D/g,"").length === 8) buscarCepFaz(v); }} />
                  </div>
                  <div><label data-arato-label="true" style={lbl}>Logradouro</label><input style={inp} value={fFaz.logradouro} onChange={e => setFFaz(p => ({ ...p, logradouro: e.target.value }))} /></div>
                </div>
                <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "80px 1fr 1fr 1fr 80px", gap: 14, marginBottom: 4 }}>
                  <div><label data-arato-label="true" style={lbl}>Número</label><input style={inp} value={fFaz.numero_end} onChange={e => setFFaz(p => ({ ...p, numero_end: e.target.value }))} /></div>
                  <div><label data-arato-label="true" style={lbl}>Complemento</label><input style={inp} value={fFaz.complemento} onChange={e => setFFaz(p => ({ ...p, complemento: e.target.value }))} /></div>
                  <div><label data-arato-label="true" style={lbl}>Bairro</label><input style={inp} value={fFaz.bairro} onChange={e => setFFaz(p => ({ ...p, bairro: e.target.value }))} /></div>
                  <div>
                    <label data-arato-label="true" style={lbl}>Município</label>
                    <input style={{ ...inp, ...(cepAutoOk ? { borderColor: "#16A34A" } : {}) }} value={fFaz.municipio} onChange={e => setFFaz(p => ({ ...p, municipio: e.target.value }))} />
                  </div>
                  <div>
                    <label data-arato-label="true" style={lbl}>UF</label>
                    <SelectField style={{ ...inp, ...(cepAutoOk ? { borderColor: "#16A34A" } : {}) }} value={fFaz.estado} onChange={e => setFFaz(p => ({ ...p, estado: e.target.value }))}>{ESTADOS.map(s => <option key={s}>{s}</option>)}</SelectField>
                  </div>
                </div>
              </div>
            )}

            {/* ════ TAB: MATRÍCULAS ════ */}
            {tabFaz === "matriculas" && (
              <div>
                {/* Comparativo de área */}
                <div style={{ padding: "12px 16px", borderRadius: 10, background: matStatus === "ok" ? "#DCF5E8" : matStatus === "deficit" ? "#FEF3CD" : matStatus === "sobreposicao" ? "#FCEBEB" : "var(--bg-page)", border: `0.5px solid ${matStatus === "ok" ? "#86EFAC" : matStatus === "deficit" ? "#FDE68A" : matStatus === "sobreposicao" ? "#FCA5A5" : "var(--border-table)"}`, marginBottom: 16, display: "flex", alignItems: "center", gap: 20 }}>
                  <div><span style={{ fontSize: 12, color: "var(--text-2)" }}>Área fazenda:</span> <strong>{totalFazHA.toFixed(2)} ha</strong></div>
                  <div><span style={{ fontSize: 12, color: "var(--text-2)" }}>Área matriculada:</span> <strong>{totalMatHA.toFixed(2)} ha</strong></div>
                  {matStatus === "deficit" && <span style={{ fontSize: 12, color: "#7A5A12", fontWeight: 600 }}>⚠ Faltam {Math.abs(diffHA).toFixed(2)} ha sem matrícula</span>}
                  {matStatus === "sobreposicao" && <span style={{ fontSize: 12, color: "#791F1F", fontWeight: 600 }}>⚠ Sobreposição de {diffHA.toFixed(2)} ha</span>}
                  {matStatus === "ok" && <span style={{ fontSize: 12, color: "#14532D", fontWeight: 600 }}>✓ Área completamente matriculada</span>}
                  {matStatus === "vazio" && <span style={{ fontSize: 12, color: "var(--text-3)" }}>Nenhuma matrícula cadastrada</span>}
                  {matStatus === "sem_area" && <span style={{ fontSize: 12, color: "var(--text-3)" }}>Informe a área das matrículas para comparar com a da fazenda</span>}
                </div>

                {/* Tabela inline de matrículas */}
                <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, marginBottom: 14 }}>
                  <thead><tr style={{ background: "var(--bg-page)" }}>{["N° Matrícula","Cartório","Área (ha)","Produtor","Garantia",""].map(h => <th key={h} style={{ padding: "7px 10px", textAlign: "left", fontSize: 11, color: "var(--text-2)", fontWeight: 600, borderBottom: "0.5px solid var(--border-table)" }}>{h}</th>)}</tr></thead>
                  <tbody>
                    {fazMatsLocal.map((m, i) => (
                      <tr key={m._key} style={{ borderBottom: "0.5px solid #F0F2F8" }}>
                        <td style={{ padding: "6px 10px" }}><input style={{ ...inp, padding: "5px 8px", fontSize: 12 }} value={m.numero} onChange={e => setFazMatsLocal(p => p.map((x,j) => j===i ? {...x,numero:e.target.value} : x))} placeholder="Nº" /></td>
                        <td style={{ padding: "6px 10px" }}><input style={{ ...inp, padding: "5px 8px", fontSize: 12 }} value={m.cartorio} onChange={e => setFazMatsLocal(p => p.map((x,j) => j===i ? {...x,cartorio:e.target.value} : x))} placeholder="Cartório" /></td>
                        <td style={{ padding: "6px 10px", width: 100 }}><InputNumerico style={{ ...inp, padding: "5px 8px", fontSize: 12 }} decimais={4} value={m.area_ha} onChange={v => setFazMatsLocal(p => p.map((x,j) => j===i ? {...x,area_ha:v} : x))} placeholder="0,0000" /></td>
                        <td style={{ padding: "6px 10px", minWidth: 200 }}>
                          <ProdutorCombo
                            produtores={produtores}
                            value={m.produtor_id}
                            onChange={id => setFazMatsLocal(p => p.map((x,j) => j===i ? {...x,produtor_id:id} : x))}
                            placeholder="—"
                            dropdownMinWidth={420}
                          />
                        </td>
                        <td style={{ padding: "6px 10px" }}>
                          <label data-arato-label="true" style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: 12 }}><input type="checkbox" checked={m.em_garantia} onChange={e => setFazMatsLocal(p => p.map((x,j) => j===i ? {...x,em_garantia:e.target.checked} : x))} />Em garantia</label>
                        </td>
                        <td style={{ padding: "6px 10px" }}><OperationalButton data-arato-button="danger" style={btnX} onClick={() => setFazMatsLocal(p => p.filter((_,j) => j!==i))}>Remover</OperationalButton></td>
                      </tr>
                    ))}
                    {fazMatsLocal.length === 0 && <tr><td colSpan={6} style={{ padding: 20, textAlign: "center", color: "var(--text-3)", fontSize: 12 }}>Nenhuma matrícula cadastrada. Clique em "+ Adicionar" abaixo.</td></tr>}
                  </tbody>
                </OperationalGrid>
                <OperationalButton data-arato-button="primary" style={{ ...btnV, background: "#C9921B", fontSize: 12, padding: "7px 14px" }} onClick={() => setFazMatsLocal(p => [...p, { _key: `new_${Date.now()}`, produtor_id: "", numero: "", cartorio: "", area_ha: "", descricao: "", em_garantia: false, garantia_banco: "", garantia_valor: "", garantia_vencimento: "" }])}>+ Adicionar Matrícula</OperationalButton>
              </div>
            )}

            {/* ════ TAB: CARs MÚLTIPLOS ════ */}
            {tabFaz === "cars" && (
              <div>
                <div style={{ fontSize: 12, color: "var(--text-2)", marginBottom: 14 }}>Uma fazenda pode ter múltiplos CARs — por exemplo, quando há gleba destacada, desmembramento ou diferentes módulos fiscais. Cada CAR pode ser vinculado a uma ou mais Matrículas.</div>
                <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
                  <OperationalButton data-arato-button="primary" style={{ padding: "7px 16px", background: "#111111", color: "#fff", border: "none", borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: "pointer" }}
                    onClick={() => setFazCars(p => [...p, { _key: `new_${Date.now()}`, numero: "", status: "ativo", area_ha: "", vencimento: "", observacao: "", mats_vinculadas: [] }])}>
                    + Adicionar CAR
                  </OperationalButton>
                </div>
                {fazCars.length === 0 ? (
                  <div style={{ textAlign: "center", padding: "30px 20px", color: "var(--text-3)", fontSize: 13, border: "1.5px dashed var(--border-table)", borderRadius: 10 }}>
                    Nenhum CAR cadastrado. Clique em "+ Adicionar CAR".
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    {fazCars.map((c, ci) => (
                      <div key={c._key} style={{ border: "0.5px solid var(--border-table)", borderRadius: 10, background: "#FAFBFC", overflow: "hidden" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", background: "var(--bg-page)", borderBottom: "0.5px solid var(--border-table)" }}>
                          <span style={{ fontWeight: 700, fontSize: 13, color: "#111111", flex: 1 }}>
                            {c.numero || "CAR sem número"}
                          </span>
                          <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 8, fontWeight: 600, background: c.status === "ativo" ? "#DCFCE7" : "#FEE2E2", color: c.status === "ativo" ? "#166534" : "#991B1B" }}>
                            {c.status === "ativo" ? "Ativo" : "Cancelado"}
                          </span>
                          <OperationalButton data-arato-button="danger" style={{ padding: "3px 10px", background: "#E24B4A", color: "#fff", border: "none", borderRadius: 6, fontSize: 11, cursor: "pointer" }}
                            onClick={() => setFazCars(p => p.filter((_,j) => j !== ci))}>Remover</OperationalButton>
                        </div>
                        <div data-arato-fields="true" style={{ padding: "14px 16px", display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr", gap: 12 }}>
                          <div>
                            <label data-arato-label="true" style={lbl}>Número do CAR *</label>
                            <input style={inp} value={c.numero} placeholder="MT-XXXXXXXX-XXXXXXXXXXXXXXXXXXXX" onChange={e => setFazCars(p => p.map((x,j) => j===ci ? {...x,numero:e.target.value} : x))} />
                          </div>
                          <div>
                            <label data-arato-label="true" style={lbl}>Status</label>
                            <SelectField style={inp} value={c.status} onChange={e => setFazCars(p => p.map((x,j) => j===ci ? {...x,status:e.target.value} : x))}>
                              <option value="ativo">Ativo</option>
                              <option value="cancelado">Cancelado</option>
                              <option value="pendente">Pendente análise</option>
                            </SelectField>
                          </div>
                          <div>
                            <label data-arato-label="true" style={lbl}>Área declarada (ha)</label>
                            <InputNumerico style={inp} value={c.area_ha} onChange={v => setFazCars(p => p.map((x,j) => j===ci ? {...x,area_ha:v} : x))} />
                          </div>
                          <div>
                            <label data-arato-label="true" style={lbl}>Vencimento</label>
                            <InputData style={inp} type="date" value={c.vencimento} onChange={e => setFazCars(p => p.map((x,j) => j===ci ? {...x,vencimento:e.target.value} : x))} />
                          </div>
                          <div style={{ gridColumn: "1/-1" }}>
                            <label data-arato-label="true" style={lbl}>Matrículas vinculadas a este CAR</label>
                            {fazMatsLocal.length === 0 ? (
                              <div style={{ fontSize: 11, color: "var(--text-3)" }}>Cadastre matrículas na aba Matrículas primeiro.</div>
                            ) : (
                              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
                                {fazMatsLocal.map(m => {
                                  const sel = c.mats_vinculadas.includes(m._key);
                                  return (
                                    <OperationalButton data-arato-button="toggle" key={m._key} type="button"
                                      onClick={() => setFazCars(p => p.map((x,j) => j!==ci ? x : { ...x, mats_vinculadas: sel ? x.mats_vinculadas.filter(id => id !== m._key) : [...x.mats_vinculadas, m._key] }))}
                                      style={{ padding: "4px 10px", borderRadius: 8, border: `0.5px solid ${sel ? "#111111" : "var(--border-table)"}`, background: sel ? "#EFF4FA" : "var(--bg-card)", fontSize: 11, color: sel ? "#111111" : "var(--text-2)", cursor: "pointer", fontWeight: sel ? 700 : 400 }}>
                                      {m.numero || "Matr. sem número"}
                                    </OperationalButton>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                          <div style={{ gridColumn: "1/-1" }}>
                            <label data-arato-label="true" style={lbl}>Observações</label>
                            <input style={inp} value={c.observacao} onChange={e => setFazCars(p => p.map((x,j) => j===ci ? {...x,observacao:e.target.value} : x))} placeholder="Ex: CAR da gleba destacada (loteamento 2019)" />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ════ TAB: NIRFs MÚLTIPLOS ════ */}
            {tabFaz === "nirfs" && (
              <div>
                <div style={{ fontSize: 12, color: "var(--text-2)", marginBottom: 14 }}>NIRF — Número do Imóvel na Receita Federal. Uma fazenda pode ter múltiplos NIRFs quando há glebas registradas separadamente. Cada NIRF pode ser vinculado a uma ou mais Matrículas.</div>
                <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
                  <OperationalButton data-arato-button="primary" style={{ padding: "7px 16px", background: "#111111", color: "#fff", border: "none", borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: "pointer" }}
                    onClick={() => setFazNirfs(p => [...p, { _key: `new_${Date.now()}`, numero: "", situacao: "ativo", area_ha: "", vencimento: "", vencimento_salvo: "", observacao: "", mats_vinculadas: [] }])}>
                    + Adicionar NIRF
                  </OperationalButton>
                </div>
                {fazNirfs.length === 0 ? (
                  <div style={{ textAlign: "center", padding: "30px 20px", color: "var(--text-3)", fontSize: 13, border: "1.5px dashed var(--border-table)", borderRadius: 10 }}>
                    Nenhum NIRF cadastrado. Clique em "+ Adicionar NIRF".
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    {fazNirfs.map((n, ni) => (
                      <div key={n._key} style={{ border: "0.5px solid var(--border-table)", borderRadius: 10, background: "#FAFBFC", overflow: "hidden" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", background: "var(--bg-page)", borderBottom: "0.5px solid var(--border-table)" }}>
                          <span style={{ fontWeight: 700, fontSize: 13, color: "#111111", flex: 1 }}>
                            {n.numero || "NIRF sem número"}
                          </span>
                          <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 8, fontWeight: 600, background: n.situacao === "ativo" ? "#DCFCE7" : n.situacao === "suspenso" ? "#FEF3CD" : "#FEE2E2", color: n.situacao === "ativo" ? "#166534" : n.situacao === "suspenso" ? "#7A5A12" : "#991B1B" }}>
                            {n.situacao === "ativo" ? "Ativo" : n.situacao === "suspenso" ? "Suspenso" : "Cancelado"}
                          </span>
                          <OperationalButton data-arato-button="danger" style={{ padding: "3px 10px", background: "#E24B4A", color: "#fff", border: "none", borderRadius: 6, fontSize: 11, cursor: "pointer" }}
                            onClick={() => setFazNirfs(p => p.filter((_,j) => j !== ni))}>Remover</OperationalButton>
                        </div>
                        <div data-arato-fields="true" style={{ padding: "14px 16px", display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr", gap: 12 }}>
                          <div>
                            <label data-arato-label="true" style={lbl}>Número do NIRF *</label>
                            <input style={inp} value={n.numero} placeholder="Ex: 1234567" onChange={e => setFazNirfs(p => p.map((x,j) => j===ni ? {...x,numero:e.target.value} : x))} />
                          </div>
                          <div>
                            <label data-arato-label="true" style={lbl}>Situação</label>
                            <SelectField style={inp} value={n.situacao} onChange={e => setFazNirfs(p => p.map((x,j) => j===ni ? {...x,situacao:e.target.value} : x))}>
                              <option value="ativo">Ativo</option>
                              <option value="suspenso">Suspenso</option>
                              <option value="cancelado">Cancelado</option>
                            </SelectField>
                          </div>
                          <div>
                            <label data-arato-label="true" style={lbl}>Área declarada (ha)</label>
                            <InputNumerico style={inp} decimais={4} value={n.area_ha} placeholder="0,0000" onChange={v => setFazNirfs(p => p.map((x,j) => j===ni ? {...x,area_ha:v} : x))} />
                          </div>
                          <div>
                            <label data-arato-label="true" style={lbl}>Vencimento</label>
                            <InputData style={inp} type="date" value={n.vencimento} onChange={e => setFazNirfs(p => p.map((x,j) => j===ni ? {...x,vencimento:e.target.value} : x))} />
                          </div>
                          <div style={{ gridColumn: "1/-1" }}>
                            <label data-arato-label="true" style={lbl}>Matrículas vinculadas a este NIRF</label>
                            {fazMatsLocal.length === 0 ? (
                              <div style={{ fontSize: 11, color: "var(--text-3)" }}>Cadastre matrículas na aba Matrículas primeiro.</div>
                            ) : (
                              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
                                {fazMatsLocal.map(m => {
                                  const sel = n.mats_vinculadas.includes(m._key);
                                  return (
                                    <OperationalButton data-arato-button="toggle" key={m._key} type="button"
                                      onClick={() => setFazNirfs(p => p.map((x,j) => j!==ni ? x : { ...x, mats_vinculadas: sel ? x.mats_vinculadas.filter(id => id !== m._key) : [...x.mats_vinculadas, m._key] }))}
                                      style={{ padding: "4px 10px", borderRadius: 8, border: `0.5px solid ${sel ? "#111111" : "var(--border-table)"}`, background: sel ? "#EFF4FA" : "var(--bg-card)", fontSize: 11, color: sel ? "#111111" : "var(--text-2)", cursor: "pointer", fontWeight: sel ? 700 : 400 }}>
                                      {m.numero || "Matr. sem número"}
                                    </OperationalButton>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                          <div style={{ gridColumn: "1/-1" }}>
                            <label data-arato-label="true" style={lbl}>Observações</label>
                            <input style={inp} value={n.observacao} onChange={e => setFazNirfs(p => p.map((x,j) => j===ni ? {...x,observacao:e.target.value} : x))} placeholder="Ex: NIRF da gleba destacada" />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ════ TAB: ITRs MÚLTIPLOS ════ */}
            {tabFaz === "itrs" && (
              <div>
                <div style={{ fontSize: 12, color: "var(--text-2)", marginBottom: 14 }}>ITR — Imposto Territorial Rural (DITR). Registro por exercício. Cada DITR pode ser vinculado a um NIRF e a uma ou mais Matrículas.</div>
                <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
                  <OperationalButton data-arato-button="primary" style={{ padding: "7px 16px", background: "#111111", color: "#fff", border: "none", borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: "pointer" }}
                    onClick={() => setFazItrs(p => [...p, { _key: `new_${Date.now()}`, exercicio: String(new Date().getFullYear()), numero_declaracao: "", nirf_numero: "", vencimento: "", area_tributavel_ha: "", valor_apurado: "", status_pagamento: "pendente", observacao: "", mats_vinculadas: [] }])}>
                    + Adicionar ITR
                  </OperationalButton>
                </div>
                {fazItrs.length === 0 ? (
                  <div style={{ textAlign: "center", padding: "30px 20px", color: "var(--text-3)", fontSize: 13, border: "1.5px dashed var(--border-table)", borderRadius: 10 }}>
                    Nenhum ITR cadastrado. Clique em "+ Adicionar ITR".
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    {fazItrs.map((t, ti) => (
                      <div key={t._key} style={{ border: "0.5px solid var(--border-table)", borderRadius: 10, background: "#FAFBFC", overflow: "hidden" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", background: "var(--bg-page)", borderBottom: "0.5px solid var(--border-table)" }}>
                          <span style={{ fontWeight: 700, fontSize: 13, color: "#111111", flex: 1 }}>
                            ITR {t.exercicio || "—"}{t.numero_declaracao ? ` · DITR ${t.numero_declaracao}` : ""}
                          </span>
                          <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 8, fontWeight: 600, background: t.status_pagamento === "pago" ? "#DCFCE7" : t.status_pagamento === "parcelado" ? "#EFF4FA" : "#FEE2E2", color: t.status_pagamento === "pago" ? "#166534" : t.status_pagamento === "parcelado" ? "#0D0D0D" : "#991B1B" }}>
                            {t.status_pagamento === "pago" ? "Pago" : t.status_pagamento === "parcelado" ? "Parcelado" : "Pendente"}
                          </span>
                          {t.vencimento && certBadge(t.vencimento)}
                          <OperationalButton data-arato-button="danger" style={{ padding: "3px 10px", background: "#E24B4A", color: "#fff", border: "none", borderRadius: 6, fontSize: 11, cursor: "pointer" }}
                            onClick={() => setFazItrs(p => p.filter((_,j) => j !== ti))}>Remover</OperationalButton>
                        </div>
                        <div data-arato-fields="true" style={{ padding: "14px 16px", display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 12 }}>
                          <div>
                            <label data-arato-label="true" style={lbl}>Exercício (ano) *</label>
                            <input style={inp} value={t.exercicio} placeholder="2025" onChange={e => setFazItrs(p => p.map((x,j) => j===ti ? {...x,exercicio:e.target.value} : x))} />
                          </div>
                          <div>
                            <label data-arato-label="true" style={lbl}>Nº Declaração (DITR)</label>
                            <input style={inp} value={t.numero_declaracao} placeholder="Nº da DITR" onChange={e => setFazItrs(p => p.map((x,j) => j===ti ? {...x,numero_declaracao:e.target.value} : x))} />
                          </div>
                          <div>
                            <label data-arato-label="true" style={lbl}>NIRF vinculado</label>
                            <input style={inp} value={t.nirf_numero} placeholder="Nº do NIRF" onChange={e => setFazItrs(p => p.map((x,j) => j===ti ? {...x,nirf_numero:e.target.value} : x))} />
                          </div>
                          <div>
                            <label data-arato-label="true" style={lbl}>Vencimento</label>
                            <InputData style={inp} type="date" value={t.vencimento} onChange={e => setFazItrs(p => p.map((x,j) => j===ti ? {...x,vencimento:e.target.value} : x))} />
                          </div>
                          <div>
                            <label data-arato-label="true" style={lbl}>Área tributável (ha)</label>
                            <InputNumerico style={inp} decimais={4} value={t.area_tributavel_ha} placeholder="0,0000" onChange={v => setFazItrs(p => p.map((x,j) => j===ti ? {...x,area_tributavel_ha:v} : x))} />
                          </div>
                          <div>
                            <label data-arato-label="true" style={lbl}>Valor apurado (R$)</label>
                            <InputNumerico style={inp} value={t.valor_apurado} placeholder="0,00" onChange={v => setFazItrs(p => p.map((x,j) => j===ti ? {...x,valor_apurado:v} : x))} />
                          </div>
                          <div>
                            <label data-arato-label="true" style={lbl}>Status pagamento</label>
                            <SelectField style={inp} value={t.status_pagamento} onChange={e => setFazItrs(p => p.map((x,j) => j===ti ? {...x,status_pagamento:e.target.value} : x))}>
                              <option value="pendente">Pendente</option>
                              <option value="pago">Pago</option>
                              <option value="parcelado">Parcelado</option>
                            </SelectField>
                          </div>
                          <div style={{ gridColumn: "1/-1" }}>
                            <label data-arato-label="true" style={lbl}>Matrículas vinculadas a este ITR</label>
                            {fazMatsLocal.length === 0 ? (
                              <div style={{ fontSize: 11, color: "var(--text-3)" }}>Cadastre matrículas na aba Matrículas primeiro.</div>
                            ) : (
                              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
                                {fazMatsLocal.map(m => {
                                  const sel = t.mats_vinculadas.includes(m._key);
                                  return (
                                    <OperationalButton data-arato-button="toggle" key={m._key} type="button"
                                      onClick={() => setFazItrs(p => p.map((x,j) => j!==ti ? x : { ...x, mats_vinculadas: sel ? x.mats_vinculadas.filter(id => id !== m._key) : [...x.mats_vinculadas, m._key] }))}
                                      style={{ padding: "4px 10px", borderRadius: 8, border: `0.5px solid ${sel ? "#111111" : "var(--border-table)"}`, background: sel ? "#EFF4FA" : "var(--bg-card)", fontSize: 11, color: sel ? "#111111" : "var(--text-2)", cursor: "pointer", fontWeight: sel ? 700 : 400 }}>
                                      {m.numero || "Matr. sem número"}
                                    </OperationalButton>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                          <div style={{ gridColumn: "1/-1" }}>
                            <label data-arato-label="true" style={lbl}>Observações</label>
                            <input style={inp} value={t.observacao} onChange={e => setFazItrs(p => p.map((x,j) => j===ti ? {...x,observacao:e.target.value} : x))} placeholder="Ex: Pagamento parcelado em 2x" />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ════ TAB: CCIRs MÚLTIPLOS ════ */}
            {tabFaz === "ccirs" && (
              <div>
                <div style={{ fontSize: 12, color: "var(--text-2)", marginBottom: 14 }}>CCIR — Certidão de Cadastro de Imóvel Rural (INCRA). Renovada anualmente. Cada CCIR pode ser vinculado a uma ou mais Matrículas.</div>
                <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
                  <OperationalButton data-arato-button="primary" style={{ padding: "7px 16px", background: "#111111", color: "#fff", border: "none", borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: "pointer" }}
                    onClick={() => setFazCcirs(p => [...p, { _key: `new_${Date.now()}`, numero: "", exercicio: String(new Date().getFullYear()), vencimento: "", area_ha: "", modulo_fiscal: "", situacao: "regular", observacao: "", mats_vinculadas: [] }])}>
                    + Adicionar CCIR
                  </OperationalButton>
                </div>
                {fazCcirs.length === 0 ? (
                  <div style={{ textAlign: "center", padding: "30px 20px", color: "var(--text-3)", fontSize: 13, border: "1.5px dashed var(--border-table)", borderRadius: 10 }}>
                    Nenhum CCIR cadastrado. Clique em "+ Adicionar CCIR".
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    {fazCcirs.map((c, ci) => (
                      <div key={c._key} style={{ border: "0.5px solid var(--border-table)", borderRadius: 10, background: "#FAFBFC", overflow: "hidden" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", background: "var(--bg-page)", borderBottom: "0.5px solid var(--border-table)" }}>
                          <span style={{ fontWeight: 700, fontSize: 13, color: "#111111", flex: 1 }}>
                            {c.numero || "CCIR sem número"}{c.exercicio ? ` · ${c.exercicio}` : ""}
                          </span>
                          <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 8, fontWeight: 600, background: c.situacao === "regular" ? "#DCFCE7" : c.situacao === "pendente" ? "#FEF3CD" : "#FEE2E2", color: c.situacao === "regular" ? "#166534" : c.situacao === "pendente" ? "#7A5A12" : "#991B1B" }}>
                            {c.situacao === "regular" ? "Regular" : c.situacao === "pendente" ? "Pendente" : "Irregular"}
                          </span>
                          {c.vencimento && certBadge(c.vencimento)}
                          <OperationalButton data-arato-button="danger" style={{ padding: "3px 10px", background: "#E24B4A", color: "#fff", border: "none", borderRadius: 6, fontSize: 11, cursor: "pointer" }}
                            onClick={() => setFazCcirs(p => p.filter((_,j) => j !== ci))}>Remover</OperationalButton>
                        </div>
                        <div data-arato-fields="true" style={{ padding: "14px 16px", display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr", gap: 12 }}>
                          <div>
                            <label data-arato-label="true" style={lbl}>Número do CCIR *</label>
                            <input style={inp} value={c.numero} placeholder="Nº do CCIR (INCRA)" onChange={e => setFazCcirs(p => p.map((x,j) => j===ci ? {...x,numero:e.target.value} : x))} />
                          </div>
                          <div>
                            <label data-arato-label="true" style={lbl}>Exercício (ano)</label>
                            <input style={inp} value={c.exercicio} placeholder="2025" onChange={e => setFazCcirs(p => p.map((x,j) => j===ci ? {...x,exercicio:e.target.value} : x))} />
                          </div>
                          <div>
                            <label data-arato-label="true" style={lbl}>Vencimento</label>
                            <InputData style={inp} type="date" value={c.vencimento} onChange={e => setFazCcirs(p => p.map((x,j) => j===ci ? {...x,vencimento:e.target.value} : x))} />
                          </div>
                          <div>
                            <label data-arato-label="true" style={lbl}>Situação</label>
                            <SelectField style={inp} value={c.situacao} onChange={e => setFazCcirs(p => p.map((x,j) => j===ci ? {...x,situacao:e.target.value} : x))}>
                              <option value="regular">Regular</option>
                              <option value="pendente">Pendente</option>
                              <option value="irregular">Irregular</option>
                            </SelectField>
                          </div>
                          <div>
                            <label data-arato-label="true" style={lbl}>Área (ha)</label>
                            <InputNumerico style={inp} decimais={4} value={c.area_ha} placeholder="0,0000" onChange={v => setFazCcirs(p => p.map((x,j) => j===ci ? {...x,area_ha:v} : x))} />
                          </div>
                          <div>
                            <label data-arato-label="true" style={lbl}>Módulo fiscal (ha)</label>
                            <InputNumerico style={inp} value={c.modulo_fiscal} placeholder="Ex: 55,00" onChange={v => setFazCcirs(p => p.map((x,j) => j===ci ? {...x,modulo_fiscal:v} : x))} />
                          </div>
                          <div style={{ gridColumn: "1/-1" }}>
                            <label data-arato-label="true" style={lbl}>Matrículas vinculadas a este CCIR</label>
                            {fazMatsLocal.length === 0 ? (
                              <div style={{ fontSize: 11, color: "var(--text-3)" }}>Cadastre matrículas na aba Matrículas primeiro.</div>
                            ) : (
                              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
                                {fazMatsLocal.map(m => {
                                  const sel = c.mats_vinculadas.includes(m._key);
                                  return (
                                    <OperationalButton data-arato-button="toggle" key={m._key} type="button"
                                      onClick={() => setFazCcirs(p => p.map((x,j) => j!==ci ? x : { ...x, mats_vinculadas: sel ? x.mats_vinculadas.filter(id => id !== m._key) : [...x.mats_vinculadas, m._key] }))}
                                      style={{ padding: "4px 10px", borderRadius: 8, border: `0.5px solid ${sel ? "#111111" : "var(--border-table)"}`, background: sel ? "#EFF4FA" : "var(--bg-card)", fontSize: 11, color: sel ? "#111111" : "var(--text-2)", cursor: "pointer", fontWeight: sel ? 700 : 400 }}>
                                      {m.numero || "Matr. sem número"}
                                    </OperationalButton>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                          <div style={{ gridColumn: "1/-1" }}>
                            <label data-arato-label="true" style={lbl}>Observações</label>
                            <input style={inp} value={c.observacao} onChange={e => setFazCcirs(p => p.map((x,j) => j===ci ? {...x,observacao:e.target.value} : x))} placeholder="Ex: CCIR referente à gleba norte" />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ════ TAB: ARRENDAMENTOS ════ */}
            {tabFaz === "arrendamentos" && (
              <div>
                {fazArrendamentos.length > 0 && (
                  <div style={{ padding: "10px 14px", background: "var(--bg-page)", borderRadius: 8, marginBottom: 16, fontSize: 12, color: "var(--text-2)" }}>
                    Total arrendado: <strong>{totalArrHA.toFixed(2)} ha</strong> em {fazArrendamentos.length} contrato(s) · {totalFazHA > 0 ? ((totalArrHA/totalFazHA)*100).toFixed(0) : 0}% da área total
                  </div>
                )}
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  {fazArrendamentos.map((a, ai) => {
                    const ehSacas = a.forma_pagamento !== "brl";
                    const ehMisto = a.forma_pagamento === "sc_soja_milho";
                    const label = { sc_soja: "Sacas de soja", sc_milho: "Sacas de milho", sc_soja_milho: "Sc soja + milho", brl: "Valor em R$" }[a.forma_pagamento];
                    const totalScsSoja = ((Number(a.area_ha)||0) * (Number(a.sc_ha)||0)).toFixed(1);
                    const totalScsMilho = ((Number(a.area_ha)||0) * (Number(a.sc_milho_ha)||0)).toFixed(1);
                    const totalScs = ehSacas && !ehMisto ? ((Number(a.area_ha)||0) * (Number(a.sc_ha)||0)).toFixed(1) : null;
                    const brlPorHa = !ehSacas && Number(a.area_ha) > 0 ? (Number(a.valor_brl) / Number(a.area_ha)).toFixed(2) : null;
                    return (
                      <div key={a._key} style={{ border: "0.5px solid var(--border-table)", borderRadius: 10, background: "#FAFBFC", overflow: "hidden" }}>
                        {/* Card header */}
                        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", background: "var(--bg-page)", borderBottom: "0.5px solid var(--border-table)" }}>
                          <span style={{ fontWeight: 600, fontSize: 13, flex: 1 }}>
                            {a.proprietario_nome || a.proprietario_id && pessoas.find(p => p.id === a.proprietario_id)?.nome || "Proprietário não definido"}
                            {a.produtor_id && (() => {
                              const p1 = produtores.find(p => p.id === a.produtor_id);
                              const p2 = a.produtor_id_2 ? produtores.find(p => p.id === a.produtor_id_2) : null;
                              if (!p1) return null;
                              return <span style={{ fontWeight: 400, fontSize: 11, color: "#111111", marginLeft: 8 }}>({p1.nome}{p2 ? ` + ${p2.nome}` : ""})</span>;
                            })()}
                          </span>
                          {a.area_ha && <span style={{ fontSize: 12, color: "var(--text-2)" }}>{Number(a.area_ha).toFixed(2)} ha</span>}
                          {ehMisto && Number(a.sc_ha) > 0 && <span style={{ fontSize: 10, background: "#DCF5E8", color: "#14532D", padding: "2px 8px", borderRadius: 8, fontWeight: 600 }}>Sc soja + milho</span>}
                          {!ehMisto && ehSacas && <span style={{ fontSize: 10, background: "#DCF5E8", color: "#14532D", padding: "2px 8px", borderRadius: 8, fontWeight: 600 }}>Gera contrato grãos</span>}
                          {!ehSacas && Number(a.valor_brl) > 0 && <span style={{ fontSize: 10, background: "#FBF3E0", color: "#7A5A12", padding: "2px 8px", borderRadius: 8, fontWeight: 600 }}>R$ {Number(a.valor_brl).toLocaleString("pt-BR",{minimumFractionDigits:2})}/ano</span>}
                          {!ehSacas && <span style={{ fontSize: 10, background: "#FBF3E0", color: "#7A5A12", padding: "2px 8px", borderRadius: 8, fontWeight: 600 }}>Impacta fluxo de caixa</span>}
                          <span style={{ fontSize: 10, background: "#E8E8E8", color: "#0D0D0D", padding: "2px 8px", borderRadius: 8, fontWeight: 600 }}>{label}</span>
                          <OperationalButton data-arato-button="danger" style={{ ...btnX, marginLeft: 4 }} onClick={() => setFazArrendamentos(p => p.filter((_,j) => j!==ai))}>Remover</OperationalButton>
                        </div>
                        {/* Card body */}
                        <div style={{ padding: "14px 16px" }}>
                          <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, marginBottom: 12 }}>
                            <div>
                              <label data-arato-label="true" style={lbl}>Proprietário / Locador</label>
                              <SelectBusca style={inp} value={a.proprietario_id} onChange={pid => {
                                const pnome = pessoas.find(p => p.id === pid)?.nome ?? "";
                                setFazArrendamentos(p => p.map((x,j) => j===ai ? {...x,proprietario_id:pid,proprietario_nome:pnome} : x));
                              }}
                                placeholder="Selecione a pessoa…"
                                options={pessoas
                                  .filter(p => p.subcategorias?.includes("Arrendante"))
                                  .map(p => ({ value: p.id, label: `${p.cpf_cnpj ? `${p.cpf_cnpj} — ` : ""}${p.nome} (${p.tipo.toUpperCase()})` }))} />
                            </div>
                            <div>
                              <label data-arato-label="true" style={lbl}>Área arrendada (ha)</label>
                              <InputMonetario style={inp} value={a.area_ha} onChange={v => setFazArrendamentos(p => p.map((x,j) => j===ai ? {...x,area_ha:String(v)} : x))} />
                            </div>
                            <div>
                              <label data-arato-label="true" style={lbl}>Forma de pagamento</label>
                              <SelectField style={inp} value={a.forma_pagamento} onChange={e => setFazArrendamentos(p => p.map((x,j) => j===ai ? {...x,forma_pagamento:e.target.value as ArrFaz["forma_pagamento"]} : x))}>
                                <option value="sc_soja">Sacas de soja / ha / ano</option>
                                <option value="sc_milho">Sacas de milho / ha / ano</option>
                                <option value="sc_soja_milho">Sc soja + milho (misto)</option>
                                <option value="brl">Valor em R$ (total ano)</option>
                              </SelectField>
                            </div>
                            {/* Sc soja (único ou parte do misto) */}
                            {ehSacas && !ehMisto && (
                              <div>
                                <label data-arato-label="true" style={lbl}>Sacas / ha / ano</label>
                                <InputNumerico style={inp} placeholder="ex: 12" value={a.sc_ha} onChange={v => setFazArrendamentos(p => p.map((x,j) => j===ai ? {...x,sc_ha:v} : x))} />
                                {totalScs && <div style={{ fontSize: 10, color: "#14532D", marginTop: 3 }}>Total: {totalScs} sc comprometidas</div>}
                              </div>
                            )}
                            {/* Misto: dois campos separados */}
                            {ehMisto && (
                              <>
                                <div>
                                  <label data-arato-label="true" style={lbl}>Soja (sc/ha/ano) <span style={{ fontSize: 9, color: "#16A34A", fontWeight: 600 }}>SOJA</span></label>
                                  <InputNumerico style={inp} placeholder="ex: 8" value={a.sc_ha} onChange={v => setFazArrendamentos(p => p.map((x,j) => j===ai ? {...x,sc_ha:v} : x))} />
                                  {Number(a.sc_ha) > 0 && <div style={{ fontSize: 10, color: "#14532D", marginTop: 3 }}>Total: {totalScsSoja} sc soja comprometidas</div>}
                                </div>
                                <div>
                                  <label data-arato-label="true" style={lbl}>Milho (sc/ha/ano) <span style={{ fontSize: 9, color: "#C9921B", fontWeight: 600 }}>MILHO</span></label>
                                  <InputNumerico style={inp} placeholder="ex: 20" value={a.sc_milho_ha} onChange={v => setFazArrendamentos(p => p.map((x,j) => j===ai ? {...x,sc_milho_ha:v} : x))} />
                                  {Number(a.sc_milho_ha) > 0 && <div style={{ fontSize: 10, color: "#7A5200", marginTop: 3 }}>Total: {totalScsMilho} sc milho comprometidas</div>}
                                </div>
                              </>
                            )}
                            {!ehSacas && (
                              <div>
                                <label data-arato-label="true" style={lbl}>Valor total do arrendamento (R$/ano)</label>
                                <InputMonetario style={inp} value={a.valor_brl} onChange={v => setFazArrendamentos(p => p.map((x,j) => j===ai ? {...x,valor_brl:String(v)} : x))} />
                                {brlPorHa && <div style={{ fontSize: 10, color: "#C9921B", marginTop: 3 }}>Equivale a R$ {Number(brlPorHa).toLocaleString("pt-BR",{minimumFractionDigits:2})}/ha · Impacta fluxo de caixa</div>}
                              </div>
                            )}
                            <div><label data-arato-label="true" style={lbl}>Início</label><InputData style={inp} type="date" value={a.inicio} onChange={e => setFazArrendamentos(p => p.map((x,j) => j===ai ? {...x,inicio:e.target.value} : x))} /></div>
                            <div><label data-arato-label="true" style={lbl}>Vencimento</label><InputData style={inp} type="date" value={a.vencimento} onChange={e => setFazArrendamentos(p => p.map((x,j) => j===ai ? {...x,vencimento:e.target.value} : x))} /></div>
                            <div style={{ display: "flex", alignItems: "flex-end", paddingBottom: 2 }}>
                              <label data-arato-label="true" style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 13 }}>
                                <input type="checkbox" checked={a.renovacao_auto} onChange={e => setFazArrendamentos(p => p.map((x,j) => j===ai ? {...x,renovacao_auto:e.target.checked} : x))} />
                                Renovação automática
                              </label>
                            </div>
                            <div style={{ gridColumn: "1/3" }}><label data-arato-label="true" style={lbl}>Observação</label><input style={inp} value={a.observacao} onChange={e => setFazArrendamentos(p => p.map((x,j) => j===ai ? {...x,observacao:e.target.value} : x))} /></div>
                            <div>
                              <label data-arato-label="true" style={lbl}>Agricultor Responsável (LCDPR)</label>
                              <ProdutorCombo
                                produtores={produtores}
                                value={a.produtor_id}
                                onChange={id => {
                                  setFazArrendamentos(p => p.map((x,j) => j===ai ? {...x,produtor_id:id,ie_id:""} : x));
                                  if (id) {
                                    listarIEsDoProdutor(id, fazendaId ?? undefined).then(ies => {
                                      setIesMapArr(prev => ({ ...prev, [a._key]: ies }));
                                      if (ies.length === 1) setFazArrendamentos(p => p.map((x,j) => j===ai ? {...x,ie_id:ies[0].id} : x));
                                    }).catch(() => setIesMapArr(prev => ({ ...prev, [a._key]: [] })));
                                  } else {
                                    setIesMapArr(prev => ({ ...prev, [a._key]: [] }));
                                  }
                                }}
                                placeholder="Não especificado"
                              />
                              {a.produtor_id && (() => {
                                const ies = iesMapArr[a._key] ?? [];
                                return (
                                  <div style={{ marginTop: 6 }}>
                                    <label data-arato-label="true" style={{ ...lbl, color: "#C9921B" }}>
                                      Inscrição Estadual (IE)
                                      {ies.length > 1 && <span style={{ fontWeight: 400, color: "#888" }}> — {ies.length} registradas</span>}
                                    </label>
                                    {ies.length > 1 ? (
                                      <SelectField
                                        style={{ ...inp, borderColor: !a.ie_id ? "#E24B4A" : undefined }}
                                        value={a.ie_id}
                                        onChange={e => setFazArrendamentos(p => p.map((x,j) => j===ai ? {...x,ie_id:e.target.value} : x))}
                                      >
                                        <option value="">— selecione a IE —</option>
                                        {ies.map(ie => (
                                          <option key={ie.id} value={ie.id}>
                                            {ie.inscricao_estadual}{ie.municipio ? ` — ${ie.municipio}/${ie.estado}` : ` — ${ie.estado}`}{ie.ativa ? "" : " (inativa)"}
                                          </option>
                                        ))}
                                      </SelectField>
                                    ) : ies.length === 1 ? (
                                      <input style={{ ...inp, background: "var(--bg-page)", color: "#555", cursor: "default" }}
                                        value={`${ies[0].inscricao_estadual} — ${ies[0].municipio ? `${ies[0].municipio}/` : ""}${ies[0].estado}`} readOnly />
                                    ) : (
                                      <input style={{ ...inp, color: "#888" }} value="IE não cadastrada" readOnly />
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
                            <div>
                              <label data-arato-label="true" style={lbl}>2º Agricultor (contrato conjunto)</label>
                              <ProdutorCombo
                                produtores={produtores}
                                value={a.produtor_id_2}
                                onChange={id => setFazArrendamentos(p => p.map((x,j) => j===ai ? {...x,produtor_id_2:id} : x))}
                                placeholder="—"
                                excludeId={a.produtor_id || undefined}
                              />
                            </div>
                          </div>
                          {/* Matrículas do arrendamento */}
                          <div style={{ paddingTop: 10, borderTop: "0.5px solid #EEF1F8" }}>
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                              <span style={{ fontSize: 11, fontWeight: 700, color: "var(--text-2)", textTransform: "uppercase", letterSpacing: 0.5 }}>Matrículas vinculadas a este arrendamento ({a.mats.length})</span>
                              <OperationalButton data-arato-button="primary" style={{ ...btnV, background: "#C9921B", fontSize: 11, padding: "5px 10px" }} onClick={() => setFazArrendamentos(p => p.map((x,j) => j===ai ? {...x, mats:[...x.mats,{_key:`m_${Date.now()}`,numero:"",area_ha:"",cartorio:""}]} : x))}>+ Matrícula</OperationalButton>
                            </div>
                            {a.mats.map((m, mi) => (
                              <div data-arato-item-grid="true" key={m._key} style={{ display: "grid", gridTemplateColumns: "1fr 100px 1fr auto", gap: 8, marginBottom: 8 }}>
                                <div><input style={{ ...inp, padding: "6px 8px", fontSize: 12 }} value={m.numero} onChange={e => setFazArrendamentos(p => p.map((x,j) => j===ai ? {...x, mats: x.mats.map((mm,k) => k===mi ? {...mm,numero:e.target.value} : mm)} : x))} placeholder="N° matrícula" /></div>
                                <div><InputMonetario style={{ ...inp, padding: "6px 8px", fontSize: 12 }} value={m.area_ha} onChange={v => setFazArrendamentos(p => p.map((x,j) => j===ai ? {...x, mats: x.mats.map((mm,k) => k===mi ? {...mm,area_ha:String(v)} : mm)} : x))} placeholder="ha" /></div>
                                <div><input style={{ ...inp, padding: "6px 8px", fontSize: 12 }} value={m.cartorio} onChange={e => setFazArrendamentos(p => p.map((x,j) => j===ai ? {...x, mats: x.mats.map((mm,k) => k===mi ? {...mm,cartorio:e.target.value} : mm)} : x))} placeholder="Cartório" /></div>
                                <OperationalButton data-arato-button="danger" style={btnX} onClick={() => setFazArrendamentos(p => p.map((x,j) => j===ai ? {...x, mats: x.mats.filter((_,k) => k!==mi)} : x))}>✕</OperationalButton>
                              </div>
                            ))}
                            {a.mats.length === 0 && <div style={{ fontSize: 12, color: "var(--text-3)", padding: "8px 0" }}>Nenhuma matrícula vinculada a este arrendamento.</div>}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {fazArrendamentos.length === 0 && (
                    <div style={{ textAlign: "center", padding: 40, color: "var(--text-3)", fontSize: 13, border: "0.5px dashed var(--border-table)", borderRadius: 10 }}>
                      Nenhuma área arrendada cadastrada.<br /><span style={{ fontSize: 12 }}>Clique em "+ Novo Arrendamento" abaixo.</span>
                    </div>
                  )}
                </div>
                <OperationalButton data-arato-button="primary" style={{ ...btnV, background: "#C9921B", marginTop: 14 }} onClick={() => setFazArrendamentos(p => [...p, { _key: `arr_${Date.now()}`, proprietario_id: "", proprietario_nome: "", area_ha: "", forma_pagamento: "sc_soja", sc_ha: "", sc_milho_ha: "", valor_brl: "", ano_safra_id: "", inicio: "", vencimento: "", renovacao_auto: false, observacao: "", produtor_id: fFaz.produtor_id, produtor_id_2: "", ie_id: "", aberto: true, mats: [] }])}>+ Novo Arrendamento</OperationalButton>
                {!fFaz.area && <div style={{ fontSize: 11, color: "var(--text-3)", marginTop: 8 }}>Dica: preencha a Área total na aba Dados Gerais para calcular percentuais.</div>}
              </div>
            )}

            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 24, paddingTop: 16, borderTop: "0.5px solid var(--border-table)" }}>
              <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalFaz(false); setErroModal(""); }}>Cancelar</OperationalButton>
              {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
              <OperationalButton data-arato-button="primary" style={{ ...btnV, opacity: salvando ? 0.5 : 1 }} disabled={salvando} onClick={salvarFaz}>{salvando ? "Salvando…" : "Salvar Fazenda"}</OperationalButton>
            </div>
          </Modal>
        );
      })()}

      {/* Modal Talhão */}
      {modalTalhao && (
        <Modal titulo={editTalhao ? "Editar Talhão" : "Novo Talhão"} subtitulo={fazendas.find(f => f.id === modalTalhao)?.nome} onClose={() => setModalTalhao(null)} width={760}>

          {/* Linha 1: Nome + Áreas + Tipo de Posse */}
          <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 140px 140px 220px", gap: 14, marginBottom: 14 }}>
            <div><label data-arato-label="true" style={lbl}>Nome *</label><input style={inp} value={fTalhao.nome} onChange={e => setFTalhao(p => ({ ...p, nome: e.target.value }))} /></div>
            <div>
              <label data-arato-label="true" style={lbl}>Área Total (ha) *</label>
              <InputNumerico style={inp} value={fTalhao.area} onChange={v => setFTalhao(p => ({ ...p, area: v }))} />
            </div>
            <div>
              <label data-arato-label="true" style={lbl}>Área Plantada (ha)</label>
              <InputNumerico style={inp} placeholder={fTalhao.area || "—"} value={fTalhao.area_plantada} onChange={v => setFTalhao(p => ({ ...p, area_plantada: v }))} />
            </div>
            <div>
              <label data-arato-label="true" style={lbl}>Tipo de Posse</label>
              <div style={{ display: "flex", border: "0.5px solid var(--border-table)", borderRadius: 8, overflow: "hidden" }}>
                {(["proprio", "arrendado"] as const).map(v => (
                  <OperationalButton data-arato-button="toggle" key={v} type="button"
                    onClick={() => setFTalhao(p => ({ ...p, tipo_posse: v, arrendamento_ids: v === "proprio" ? [] : p.arrendamento_ids }))}
                    style={{ flex: 1, padding: "8px 0", border: "none", cursor: "pointer", fontSize: 13, fontWeight: fTalhao.tipo_posse === v ? 700 : 400,
                      background: fTalhao.tipo_posse === v ? (v === "arrendado" ? "#C9921B" : "#111111") : "#fff",
                      color: fTalhao.tipo_posse === v ? "#fff" : "var(--text-2)" }}>
                    {v === "proprio" ? "🏡 Próprio" : "🤝 Arrendado"}
                  </OperationalButton>
                ))}
              </div>
            </div>
          </div>

          {/* Arrendamentos vinculados — múltiplos, só quando arrendado */}
          {fTalhao.tipo_posse === "arrendado" && (
            <div style={{ marginBottom: 14, padding: "14px 16px", background: "#FBF3E0", border: "0.5px solid #C9921B40", borderRadius: 10 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                <label data-arato-label="true" style={{ ...lbl, color: "#7A4300", marginBottom: 0 }}>
                  Contratos de Arrendamento vinculados
                  {fTalhao.arrendamento_ids.length > 0 && (
                    <span style={{ marginLeft: 6, background: "#C9921B", color: "#fff", borderRadius: 10, padding: "0 7px", fontSize: 11, fontWeight: 700 }}>
                      {fTalhao.arrendamento_ids.length}
                    </span>
                  )}
                </label>
                {fTalhao.arrendamento_ids.length > 0 && (
                  <OperationalButton data-arato-button="secondary" type="button" onClick={() => setFTalhao(p => ({ ...p, arrendamento_ids: [] }))}
                    style={{ fontSize: 11, color: "#7A4300", background: "none", border: "none", cursor: "pointer", textDecoration: "underline" }}>
                    Limpar seleção
                  </OperationalButton>
                )}
              </div>
              {talhaoArrs.length === 0 ? (
                <div style={{ fontSize: 12, color: "#7A4300" }}>
                  Nenhum arrendamento cadastrado para esta fazenda. Cadastre em Fazendas › aba Arrendamentos primeiro.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {talhaoArrs.filter(a => !talhaoArrsUsados.includes(a.id)).map(a => {
                    const prop = pessoas.find(p => p.id === a.proprietario_id);
                    const proprietario = prop?.nome ?? a.proprietario_nome ?? "Proprietário não informado";
                    const valorLabel = a.forma_pagamento === "sc_soja_milho"
                      ? `${a.sc_ha ?? 0} sc soja + ${a.sc_milho_ha ?? 0} sc milho/ha`
                      : a.forma_pagamento === "brl"
                        ? `R$ ${(a.valor_brl ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}/ano`
                        : `${(a.sc_ha ?? 0).toLocaleString("pt-BR")} sc ${{ sc_soja: "soja", sc_milho: "milho" }[a.forma_pagamento] ?? ""}/ha`;
                    const checked = fTalhao.arrendamento_ids.includes(a.id);
                    const toggle = () => setFTalhao(p => ({
                      ...p,
                      arrendamento_ids: checked
                        ? p.arrendamento_ids.filter(id => id !== a.id)
                        : [...p.arrendamento_ids, a.id],
                    }));
                    return (
                      <label data-arato-label="true" key={a.id} onClick={toggle} style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer",
                        padding: "8px 10px", borderRadius: 7, border: `0.5px solid ${checked ? "#C9921B" : "#DDD"}`,
                        background: checked ? "#FFF7E8" : "var(--bg-card)", transition: "all .15s" }}>
                        <div style={{ marginTop: 2, width: 16, height: 16, flexShrink: 0, borderRadius: 4,
                          border: `2px solid ${checked ? "#C9921B" : "#ccc"}`,
                          background: checked ? "#C9921B" : "var(--bg-card)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                          {checked && <span style={{ color: "#fff", fontSize: 11, fontWeight: 700, lineHeight: 1 }}>✓</span>}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 600, fontSize: 13, color: "#3A2000" }}>{proprietario}</div>
                          <div style={{ fontSize: 11, color: "#7A4300", marginTop: 2, display: "flex", gap: 12, flexWrap: "wrap" }}>
                            {a.area_ha && <span>📐 {a.area_ha.toLocaleString("pt-BR")} ha</span>}
                            <span>💰 {valorLabel}</span>
                            {a.inicio && <span>Início: {new Date(a.inicio + "T12:00").toLocaleDateString("pt-BR")}</span>}
                            {a.vencimento && <span>Venc.: {new Date(a.vencimento + "T12:00").toLocaleDateString("pt-BR")}</span>}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Documentação — Matrículas e CARs */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 14 }}>

            {/* Matrículas */}
            <div style={{ padding: "12px 14px", background: "#EEF5FF", border: "0.5px solid #11111140", borderRadius: 10 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                <label data-arato-label="true" style={{ ...lbl, color: "#0D0D0D", marginBottom: 0 }}>
                  Matrículas de Imóvel
                  {fTalhao.matricula_ids.length > 0 && (
                    <span style={{ marginLeft: 6, background: "#111111", color: "#fff", borderRadius: 10, padding: "0 7px", fontSize: 11, fontWeight: 700 }}>
                      {fTalhao.matricula_ids.length}
                    </span>
                  )}
                </label>
                {fTalhao.matricula_ids.length > 0 && (
                  <OperationalButton data-arato-button="secondary" type="button" onClick={() => setFTalhao(p => ({ ...p, matricula_ids: [] }))}
                    style={{ fontSize: 11, color: "#0D0D0D", background: "none", border: "none", cursor: "pointer", textDecoration: "underline" }}>
                    Limpar
                  </OperationalButton>
                )}
              </div>
              {talhaoMatsFaz.length === 0 ? (
                <div style={{ fontSize: 12, color: "#5A7090" }}>
                  Nenhuma matrícula cadastrada nesta fazenda. Cadastre em Fazendas › aba Matrículas primeiro.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 5, maxHeight: 180, overflowY: "auto" }}>
                  {talhaoMatsFaz.map(m => {
                    const checked = fTalhao.matricula_ids.includes(m.id);
                    const toggle = () => setFTalhao(p => ({
                      ...p,
                      matricula_ids: checked ? p.matricula_ids.filter(id => id !== m.id) : [...p.matricula_ids, m.id],
                    }));
                    return (
                      <label data-arato-label="true" key={m.id} onClick={toggle} style={{ display: "flex", alignItems: "flex-start", gap: 8, cursor: "pointer",
                        padding: "6px 8px", borderRadius: 7, border: `0.5px solid ${checked ? "#111111" : "#C5D8EE"}`,
                        background: checked ? "#E8E8E8" : "var(--bg-card)", transition: "all .15s" }}>
                        <div style={{ marginTop: 1, width: 15, height: 15, flexShrink: 0, borderRadius: 3,
                          border: `2px solid ${checked ? "#111111" : "#9AB5CC"}`,
                          background: checked ? "#111111" : "var(--bg-card)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                          {checked && <span style={{ color: "#fff", fontSize: 10, fontWeight: 700, lineHeight: 1 }}>✓</span>}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, fontSize: 12, color: "#0D0D0D" }}>Matrícula {m.numero}</div>
                          {(m.cartorio || m.area_ha) && (
                            <div style={{ fontSize: 11, color: "#5A7090", marginTop: 1 }}>
                              {m.cartorio && <span>{m.cartorio}</span>}
                              {m.area_ha && <span style={{ marginLeft: m.cartorio ? 8 : 0 }}>📐 {Number(m.area_ha).toLocaleString("pt-BR")} ha</span>}
                            </div>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {/* CARs */}
            <div style={{ padding: "12px 14px", background: "#F0FAF0", border: "0.5px solid #16A34A40", borderRadius: 10 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                <label data-arato-label="true" style={{ ...lbl, color: "#14532D", marginBottom: 0 }}>
                  CAR — Cadastro Ambiental Rural
                  {fTalhao.car_ids.length > 0 && (
                    <span style={{ marginLeft: 6, background: "#16A34A", color: "#fff", borderRadius: 10, padding: "0 7px", fontSize: 11, fontWeight: 700 }}>
                      {fTalhao.car_ids.length}
                    </span>
                  )}
                </label>
                {fTalhao.car_ids.length > 0 && (
                  <OperationalButton data-arato-button="secondary" type="button" onClick={() => setFTalhao(p => ({ ...p, car_ids: [] }))}
                    style={{ fontSize: 11, color: "#14532D", background: "none", border: "none", cursor: "pointer", textDecoration: "underline" }}>
                    Limpar
                  </OperationalButton>
                )}
              </div>
              {talhaoCarsFaz.length === 0 ? (
                <div style={{ fontSize: 12, color: "#3D7A3D" }}>
                  Nenhum CAR cadastrado nesta fazenda. Cadastre em Fazendas › aba CAR primeiro.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 5, maxHeight: 180, overflowY: "auto" }}>
                  {talhaoCarsFaz.map(c => {
                    const checked = fTalhao.car_ids.includes(c.id);
                    const toggle = () => setFTalhao(p => ({
                      ...p,
                      car_ids: checked ? p.car_ids.filter(id => id !== c.id) : [...p.car_ids, c.id],
                    }));
                    const statusColor = c.status === "ativo" ? "#16A34A" : c.status === "pendente" ? "#EF9F27" : "var(--text-3)";
                    return (
                      <label data-arato-label="true" key={c.id} onClick={toggle} style={{ display: "flex", alignItems: "flex-start", gap: 8, cursor: "pointer",
                        padding: "6px 8px", borderRadius: 7, border: `0.5px solid ${checked ? "#16A34A" : "#B8DDB8"}`,
                        background: checked ? "#DCFCE7" : "var(--bg-card)", transition: "all .15s" }}>
                        <div style={{ marginTop: 1, width: 15, height: 15, flexShrink: 0, borderRadius: 3,
                          border: `2px solid ${checked ? "#16A34A" : "#8FBF8F"}`,
                          background: checked ? "#16A34A" : "var(--bg-card)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                          {checked && <span style={{ color: "#fff", fontSize: 10, fontWeight: 700, lineHeight: 1 }}>✓</span>}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, fontSize: 12, color: "#14532D", wordBreak: "break-all" }}>
                            {c.numero}
                            <span style={{ marginLeft: 6, fontSize: 10, color: statusColor, fontWeight: 700, textTransform: "uppercase" }}>{c.status}</span>
                          </div>
                          {c.area_ha && (
                            <div style={{ fontSize: 11, color: "#3D7A3D", marginTop: 1 }}>📐 {Number(c.area_ha).toLocaleString("pt-BR")} ha</div>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Linha 2: Solo + GPS */}
          <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14 }}>
            <div><label data-arato-label="true" style={lbl}>Tipo de Solo</label><SelectField style={inp} value={fTalhao.solo} onChange={e => setFTalhao(p => ({ ...p, solo: e.target.value }))}>{SOLOS.map(s => <option key={s}>{s}</option>)}</SelectField></div>
            {/* Texto livre: aceita o sinal de menos e ponto ou vírgula decimal; colar "lat, lng" de um mapa preenche os dois */}
            <div><label data-arato-label="true" style={lbl}>Latitude GPS</label><input style={inp} inputMode="decimal" placeholder="-13.8283" value={fTalhao.lat} onChange={e => { const par = separarParColado(e.target.value); setFTalhao(p => par ? { ...p, ...par } : { ...p, lat: e.target.value }); }} /></div>
            <div><label data-arato-label="true" style={lbl}>Longitude GPS</label><input style={inp} inputMode="decimal" placeholder="-56.0801" value={fTalhao.lng} onChange={e => { const par = separarParColado(e.target.value); setFTalhao(p => par ? { ...p, ...par } : { ...p, lng: e.target.value }); }} /></div>
          </div>

          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 20 }}>
            <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalTalhao(null); setErroModal(""); }}>Cancelar</OperationalButton>
            {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
            <OperationalButton data-arato-button="primary" style={{ ...btnV, background: "#C9921B", opacity: salvando ? 0.5 : 1 }} disabled={salvando} onClick={salvarTalhao}>{salvando ? "Salvando…" : "Salvar Talhão"}</OperationalButton>
          </div>
        </Modal>
      )}

      {/* Modal Matrícula */}
      {modalMatricula && (
        <Modal titulo={editMatricula ? "Editar Matrícula" : "Nova Matrícula"} subtitulo={fazendas.find(f => f.id === modalMatricula)?.nome} onClose={() => setModalMatricula(null)} width={760}>
          <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14 }}>
            <div><label data-arato-label="true" style={lbl}>Nº Matrícula *</label><input style={inp} value={fMat.numero} onChange={e => setFMat(p => ({ ...p, numero: e.target.value }))} /></div>
            <div><label data-arato-label="true" style={lbl}>Cartório</label><input style={inp} value={fMat.cartorio} onChange={e => setFMat(p => ({ ...p, cartorio: e.target.value }))} /></div>
            <div><label data-arato-label="true" style={lbl}>Área registrada (ha)</label><InputNumerico style={inp} decimais={4} value={fMat.area_ha} onChange={v => setFMat(p => ({ ...p, area_ha: v }))} /></div>
            <div style={{ gridColumn: "1/3" }}>
              <label data-arato-label="true" style={lbl}>Produtor vinculado</label>
              <ProdutorCombo
                produtores={produtores}
                value={fMat.produtor_id}
                onChange={id => setFMat(p => ({ ...p, produtor_id: id }))}
                placeholder="Selecione…"
              />
            </div>
            <div />
            <div style={{ gridColumn: "1/-1" }}><label data-arato-label="true" style={lbl}>Descrição</label><input style={inp} value={fMat.descricao} onChange={e => setFMat(p => ({ ...p, descricao: e.target.value }))} /></div>
            <div style={{ gridColumn: "1/-1" }}>
              <label data-arato-label="true" style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 13, color: "var(--text-1)" }}>
                <input type="checkbox" checked={fMat.em_garantia} onChange={e => setFMat(p => ({ ...p, em_garantia: e.target.checked }))} />
                Matrícula dada em garantia em operação financeira
              </label>
            </div>
            {fMat.em_garantia && (
              <>
                <div><label data-arato-label="true" style={lbl}>Banco / Instituição</label><input style={inp} value={fMat.garantia_banco} onChange={e => setFMat(p => ({ ...p, garantia_banco: e.target.value }))} /></div>
                <div><label data-arato-label="true" style={lbl}>Valor da garantia (R$)</label><InputMonetario style={inp} value={fMat.garantia_valor} onChange={v => setFMat(p => ({ ...p, garantia_valor: String(v) }))} /></div>
                <div><label data-arato-label="true" style={lbl}>Vencimento da garantia</label><InputData style={inp} type="date" value={fMat.garantia_vencimento} onChange={e => setFMat(p => ({ ...p, garantia_vencimento: e.target.value }))} /></div>
              </>
            )}
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 20 }}>
            <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalMatricula(null); setErroModal(""); }}>Cancelar</OperationalButton>
            {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
            <OperationalButton data-arato-button="primary" style={{ ...btnV, background: "#C9921B", opacity: salvando ? 0.5 : 1 }} disabled={salvando} onClick={salvarMatricula}>{salvando ? "Salvando…" : "Salvar Matrícula"}</OperationalButton>
          </div>
        </Modal>
      )}

      {/* Modal Pessoa */}
      {modalPes && (
        <Modal titulo={editPes ? "Editar Pessoa" : "Nova Pessoa"} onClose={() => setModalPes(false)} width={960}>
          <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 0, columnGap: 16, rowGap: 0 }}>

            {/* ── Seção 1: Identificação ── */}
            <div style={{ gridColumn: "1/-1", fontSize: 11, fontWeight: 700, color: "#111111", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 10 }}>Identificação</div>
            <div style={{ gridColumn: "1/-1", marginBottom: 14 }}><label data-arato-label="true" style={lbl}>Nome / Razão Social *</label><input style={inp} value={fPes.nome} onChange={e => setFPes(p => ({ ...p, nome: e.target.value }))} /></div>
            <div style={{ marginBottom: 14 }}>
              <label data-arato-label="true" style={lbl}>Tipo</label>
              <SelectField style={inp} value={fPes.tipo} onChange={e => setFPes(p => ({ ...p, tipo: e.target.value as "pf"|"pj", cpf_cnpj: "" }))}>
                <option value="pj">Pessoa Jurídica (CNPJ)</option>
                <option value="pf">Pessoa Física (CPF)</option>
              </SelectField>
            </div>
            <div style={{ marginBottom: 14 }}>
              <label data-arato-label="true" style={lbl}>{fPes.tipo === "pf" ? "CPF" : "CNPJ"}</label>
              <div style={{ display: "flex", gap: 6 }}>
                <input style={{ ...inp, flex: 1 }} value={fPes.cpf_cnpj} onChange={e => setFPes(p => ({ ...p, cpf_cnpj: maskCpfCnpj(e.target.value, p.tipo) }))} placeholder={fPes.tipo === "pf" ? "000.000.000-00" : "00.000.000/0001-00"} />
                {fPes.tipo === "pj" && <OperationalButton data-arato-button="secondary" style={{ ...btnR, padding: "7px 10px", fontSize: 11, whiteSpace: "nowrap" }} onClick={buscarCnpjPes} disabled={buscandoCnpj}>{buscandoCnpj ? "…" : "Buscar"}</OperationalButton>}
              </div>
            </div>
            <div data-arato-fields="true" style={{ marginBottom: 14, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div><label data-arato-label="true" style={lbl}>Inscrição Estadual (IE)</label><input style={inp} value={fPes.inscricao_est} onChange={e => setFPes(p => ({ ...p, inscricao_est: e.target.value }))} placeholder="Preenche automaticamente ao buscar CNPJ" /></div>
              <div><label data-arato-label="true" style={lbl}>Inscrição Municipal (IM)</label><input style={inp} value={fPes.inscricao_mun} onChange={e => setFPes(p => ({ ...p, inscricao_mun: e.target.value }))} placeholder="Preenche automaticamente ao buscar CNPJ" /></div>
            </div>
            <div data-arato-panel="true" style={{ gridColumn: "1/-1", display: "flex", gap: 24, padding: "8px 12px", background: "var(--bg-page)", borderRadius: 8, marginBottom: 14 }}>
              <label data-arato-label="true" style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: 13 }}><input type="checkbox" checked={fPes.cliente} onChange={e => setFPes(p => ({ ...p, cliente: e.target.checked, criar_deposito_terceiro: e.target.checked ? p.criar_deposito_terceiro : false }))} />Cliente comprador</label>
              <label data-arato-label="true" style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: 13 }}><input type="checkbox" checked={fPes.fornecedor} onChange={e => setFPes(p => ({ ...p, fornecedor: e.target.checked }))} />Fornecedor</label>
              {!editPes && (
                <label data-arato-label="true" style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: 13, color: "#7C3AED", fontWeight: 500 }}>
                  <input type="checkbox" checked={fPes.criar_deposito_terceiro} onChange={e => setFPes(p => ({ ...p, criar_deposito_terceiro: e.target.checked }))} />
                  Criar depósito de armazém vinculado
                  <span style={{ fontSize: 11, color: "var(--text-3)", fontWeight: 400 }}>(para registrar produção guardada neste local)</span>
                </label>
              )}
              {editPes && (() => {
                const depExiste = depositos.some(d => d.pessoa_id === editPes.id);
                return !depExiste ? (
                  <OperationalButton data-arato-button="secondary" type="button" style={{ fontSize: 12, padding: "4px 12px", borderRadius: 6, border: "0.5px solid #7C3AED", background: "#F5F3FF", color: "#7C3AED", cursor: "pointer", fontWeight: 600 }}
                    onClick={async () => {
                      const endereco = [fPes.logradouro, fPes.numero, fPes.bairro, fPes.municipio, fPes.estado].filter(Boolean).join(", ");
                      const dep = await criarDeposito({
                        fazenda_id: (fazIdEff)!,
                        nome: editPes.nome,
                        tipo: "armazem_terceiro" as const,
                        capacidade_sc: undefined,
                        ativo: true,
                        descricao: `Armazém terceiro — ${editPes.nome}${endereco ? ` · ${endereco}` : ""}`,
                        pessoa_id: editPes.id,
                      });
                      setDepositos(p => [...p, dep]);
                      alert(`Depósito "${dep.nome}" criado com sucesso.`);
                    }}>
                    + Criar depósito de armazém vinculado
                  </OperationalButton>
                ) : <span style={{ fontSize: 11, color: "#16A34A", fontWeight: 500 }}>✓ Depósito vinculado já existe</span>;
              })()}
            </div>
            <div style={{ marginBottom: 14 }}><label data-arato-label="true" style={lbl}>E-mail</label><input style={inp} type="email" value={fPes.email} onChange={e => setFPes(p => ({ ...p, email: e.target.value }))} /></div>
            <div style={{ marginBottom: 14 }}><label data-arato-label="true" style={lbl}>Telefone</label><input style={inp} value={fPes.telefone} onChange={e => setFPes(p => ({ ...p, telefone: maskPhone(e.target.value) }))} placeholder="(00) 00000-0000" /></div>
            <div style={{ marginBottom: 14 }}><label data-arato-label="true" style={lbl}>Nome do Contato</label><input style={inp} value={fPes.nome_contato} onChange={e => setFPes(p => ({ ...p, nome_contato: e.target.value }))} /></div>
            <div style={{ marginBottom: 20 }}><label data-arato-label="true" style={lbl}>Telefone WhatsApp (contato)</label><input style={inp} value={fPes.telefone_contato} onChange={e => setFPes(p => ({ ...p, telefone_contato: maskPhone(e.target.value) }))} placeholder="(00) 00000-0000" /></div>

            {/* ── Seção 2: Endereço ── */}
            <div style={{ gridColumn: "1/-1", fontSize: 11, fontWeight: 700, color: "#111111", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 10, paddingTop: 4, borderTop: "0.5px solid var(--border-table)" }}>Endereço</div>
            <div style={{ marginBottom: 14 }}>
              <label data-arato-label="true" style={lbl}>CEP</label>
              <input style={inp} value={fPes.cep} placeholder="00000-000" onChange={e => { const v = maskCep(e.target.value); setFPes(p => ({ ...p, cep: v })); buscarCepPes(v); }} />
            </div>
            <div style={{ gridColumn: "2/4", marginBottom: 14 }}><label data-arato-label="true" style={lbl}>Logradouro</label><input style={inp} value={fPes.logradouro} onChange={e => setFPes(p => ({ ...p, logradouro: e.target.value }))} /></div>
            <div style={{ marginBottom: 14 }}><label data-arato-label="true" style={lbl}>Número</label><input style={inp} value={fPes.numero} onChange={e => setFPes(p => ({ ...p, numero: e.target.value }))} /></div>
            <div style={{ marginBottom: 14 }}><label data-arato-label="true" style={lbl}>Complemento</label><input style={inp} value={fPes.complemento} onChange={e => setFPes(p => ({ ...p, complemento: e.target.value }))} /></div>
            <div style={{ marginBottom: 14 }}><label data-arato-label="true" style={lbl}>Bairro</label><input style={inp} value={fPes.bairro} onChange={e => setFPes(p => ({ ...p, bairro: e.target.value }))} /></div>
            <div style={{ marginBottom: 20 }}><label data-arato-label="true" style={lbl}>Município</label><input style={inp} value={fPes.municipio} onChange={e => setFPes(p => ({ ...p, municipio: e.target.value }))} /></div>
            <div style={{ marginBottom: 20 }}><label data-arato-label="true" style={lbl}>Cód. IBGE Município</label><input style={{ ...inp, fontFamily: "monospace" }} placeholder="5106224" value={fPes.municipio_ibge} onChange={e => setFPes(p => ({ ...p, municipio_ibge: e.target.value.replace(/\D/g, "") }))} /></div>
            <div style={{ marginBottom: 20 }}><label data-arato-label="true" style={lbl}>Estado</label><SelectField style={inp} value={fPes.estado} onChange={e => setFPes(p => ({ ...p, estado: e.target.value }))}>{ESTADOS.map(s => <option key={s}>{s}</option>)}</SelectField></div>

            {/* ── Seção 3: Tributação ── */}
            <div style={{ gridColumn: "1/-1", fontSize: 11, fontWeight: 700, color: "#111111", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 10, paddingTop: 4, borderTop: "0.5px solid var(--border-table)" }}>Tributação</div>
            <div style={{ marginBottom: fPes.situacao_cadastral ? 14 : 20 }}>
              <label data-arato-label="true" style={lbl}>Regime Tributário</label>
              <SelectField style={inp} value={fPes.regime_tributario} onChange={e => setFPes(p => ({ ...p, regime_tributario: e.target.value }))}>
                <option value="">Não informado</option>
                <option value="simples">Simples Nacional</option>
                <option value="presumido">Lucro Presumido</option>
                <option value="real">Lucro Real</option>
                <option value="mei">MEI</option>
                <option value="produtor_rural">Produtor Rural (PF)</option>
                <option value="isento">Isento / Não contribuinte</option>
              </SelectField>
            </div>
            <div style={{ marginBottom: fPes.situacao_cadastral ? 14 : 20 }}><label data-arato-label="true" style={lbl}>CNAE Principal</label><input style={inp} value={fPes.cnae} onChange={e => setFPes(p => ({ ...p, cnae: e.target.value }))} placeholder="0000-0/00" /></div>
            {fPes.situacao_cadastral
              ? <div style={{ marginBottom: 20 }}><label data-arato-label="true" style={lbl}>Situação Cadastral</label><input style={{ ...inp, background: "var(--bg-page)", color: "var(--text-2)" }} value={fPes.situacao_cadastral} readOnly /></div>
              : <div />
            }

            {/* ── Seção 4: Subcategorias ── */}
            {(() => {
              const SUBCATS_PADRAO = [
                "Prestador de Serviço",
                "Loja de Peças, Acessórios e Ferramentas",
                "Instituição Financeira",
                "Arrendante",
                "Loja de Máquinas e Implementos",
                "Mercado / Supermercado",
                "Fornecedor de Insumos",
                "Fornecedor de Combustíveis",
                "Adm Consórcios",
              ];
              const toggle = (v: string) => setFPes(p => ({
                ...p,
                subcategorias: p.subcategorias.includes(v)
                  ? p.subcategorias.filter(x => x !== v)
                  : [...p.subcategorias, v],
              }));
              const adicionarCustom = () => {
                const v = novaSubcat.trim();
                if (!v || fPes.subcategorias.includes(v)) { setNovaSubcat(""); return; }
                setFPes(p => ({ ...p, subcategorias: [...p.subcategorias, v] }));
                setNovaSubcat("");
              };
              return (
                <div style={{ gridColumn: "1/-1", marginBottom: 20, paddingTop: 4, borderTop: "0.5px solid var(--border-table)" }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: "#111111", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12 }}>Subcategorias</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                    {SUBCATS_PADRAO.map(s => {
                      const ativo = fPes.subcategorias.includes(s);
                      return (
                        <OperationalButton data-arato-button="toggle" key={s} onClick={() => toggle(s)} style={{
                          padding: "5px 12px", border: `0.5px solid ${ativo ? "#111111" : "var(--border-table)"}`,
                          borderRadius: 20, fontSize: 12, cursor: "pointer", userSelect: "none",
                          background: ativo ? "#E8E8E8" : "var(--bg-card)",
                          color: ativo ? "#0D0D0D" : "var(--text-2)",
                          fontWeight: ativo ? 600 : 400,
                        }}>{ativo ? "✓ " : ""}{s}</OperationalButton>
                      );
                    })}
                    {/* Subcategorias customizadas (não padrão) */}
                    {fPes.subcategorias.filter(s => !SUBCATS_PADRAO.includes(s)).map(s => (
                      <span key={s} style={{ display: "flex", alignItems: "center", gap: 4, padding: "5px 10px", border: "0.5px solid #C9921B", borderRadius: 20, fontSize: 12, background: "#FBF3E0", color: "#7A5A12", fontWeight: 600 }}>
                        {s}
                        <OperationalButton data-arato-button="icon" onClick={() => toggle(s)} style={{ border: "none", background: "transparent", cursor: "pointer", color: "#C9921B", fontSize: 13, lineHeight: 1, padding: "0 0 0 2px" }}>×</OperationalButton>
                      </span>
                    ))}
                  </div>
                  {/* Adicionar subcategoria personalizada */}
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <input style={{ ...inp, width: 260, fontSize: 12 }}
                      value={novaSubcat}
                      onChange={e => setNovaSubcat(e.target.value)}
                      onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); adicionarCustom(); } }}
                      placeholder="Adicionar subcategoria personalizada…" />
                    <OperationalButton data-arato-button="secondary" onClick={adicionarCustom} style={{ padding: "7px 14px", border: "0.5px solid #C9921B", borderRadius: 8, background: "#FBF3E0", color: "#7A5A12", cursor: "pointer", fontSize: 12, fontWeight: 600, whiteSpace: "nowrap" }}>+ Adicionar</OperationalButton>
                  </div>
                </div>
              );
            })()}

            {/* ── Seção 5: Pagamento (somente fornecedor) ── */}
            {fPes.fornecedor && (
              <>
                <div style={{ gridColumn: "1/-1", fontSize: 11, fontWeight: 700, color: "#111111", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 10, paddingTop: 4, borderTop: "0.5px solid var(--border-table)" }}>Dados de Pagamento</div>
                <div style={{ marginBottom: 14 }}><label data-arato-label="true" style={lbl}>Banco</label><input style={inp} value={fPes.banco_nome} onChange={e => setFPes(p => ({ ...p, banco_nome: e.target.value }))} placeholder="Ex: Banco do Brasil" /></div>
                <div style={{ marginBottom: 14 }}>
                  <label data-arato-label="true" style={lbl}>Tipo de Conta</label>
                  <SelectField style={inp} value={fPes.banco_tipo} onChange={e => setFPes(p => ({ ...p, banco_tipo: e.target.value }))}>
                    <option value="">Selecione</option>
                    <option value="corrente">Corrente</option>
                    <option value="poupanca">Poupança</option>
                    <option value="pagamento">Conta Pagamento</option>
                  </SelectField>
                </div>
                <div style={{ marginBottom: 14 }}><label data-arato-label="true" style={lbl}>Agência</label><input style={inp} value={fPes.banco_agencia} onChange={e => setFPes(p => ({ ...p, banco_agencia: e.target.value }))} placeholder="0000" /></div>
                <div style={{ marginBottom: 14 }}><label data-arato-label="true" style={lbl}>Conta</label><input style={inp} value={fPes.banco_conta} onChange={e => setFPes(p => ({ ...p, banco_conta: e.target.value }))} placeholder="00000-0" /></div>
                <div style={{ marginBottom: 14 }}>
                  <label data-arato-label="true" style={lbl}>Tipo de Chave PIX</label>
                  <SelectField style={inp} value={fPes.pix_tipo} onChange={e => {
                    const tipo = e.target.value;
                    setFPes(p => ({
                      ...p,
                      pix_tipo: tipo,
                      pix_chave: (tipo === "cpf" || tipo === "cnpj") ? (p.cpf_cnpj ?? "") : p.pix_chave,
                    }));
                  }}>
                    <option value="">Sem PIX</option>
                    <option value="cpf">CPF</option>
                    <option value="cnpj">CNPJ</option>
                    <option value="email">E-mail</option>
                    <option value="telefone">Telefone</option>
                    <option value="aleatoria">Chave Aleatória</option>
                  </SelectField>
                </div>
                <div style={{ marginBottom: 14 }}><label data-arato-label="true" style={lbl}>Chave PIX</label><input style={{ ...inp, background: fPes.pix_tipo ? "#fff" : "var(--bg-page)" }} value={fPes.pix_chave} disabled={!fPes.pix_tipo} onChange={e => setFPes(p => ({ ...p, pix_chave: e.target.value }))} /></div>
              </>
            )}
          </div>

          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 8 }}>
            <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalPes(false); setErroModal(""); }}>Cancelar</OperationalButton>
            {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
            <OperationalButton data-arato-button="primary" style={{ ...btnV, opacity: salvando ? 0.5 : 1 }} disabled={salvando} onClick={salvarPes}>{salvando ? "Salvando…" : "Salvar"}</OperationalButton>
          </div>
        </Modal>
      )}

      {/* Modal Ano Safra */}
      {modalAno && (
        <Modal titulo={editAno ? "Editar Ano Safra" : "Novo Ano Safra"} onClose={() => setModalAno(false)}>
          <div data-arato-fields="true" style={{ display: "grid", gap: 14 }}>
            <div><label data-arato-label="true" style={lbl}>Descrição * (ex: 2026/2027)</label><input style={inp} placeholder="2026/2027" value={fAno.descricao} onChange={e => setFAno(p => ({ ...p, descricao: e.target.value }))} /></div>
            <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
              <div><label data-arato-label="true" style={lbl}>Início *</label><InputData style={inp} type="date" value={fAno.data_inicio} onChange={e => setFAno(p => ({ ...p, data_inicio: e.target.value }))} /></div>
              <div><label data-arato-label="true" style={lbl}>Fim *</label><InputData style={inp} type="date" value={fAno.data_fim} onChange={e => setFAno(p => ({ ...p, data_fim: e.target.value }))} /></div>
            </div>
            <div style={{ fontSize: 11, color: "var(--text-2)", background: "var(--bg-page)", padding: "8px 10px", borderRadius: 6 }}>Ex: Ano Safra 2026/2027 → início 01/08/2026, fim 31/07/2027</div>
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 20 }}>
            <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalAno(false); setErroModal(""); }}>Cancelar</OperationalButton>
            {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
            <OperationalButton data-arato-button="primary" style={{ ...btnV, opacity: salvando ? 0.5 : 1 }} disabled={salvando} onClick={salvarAno}>{salvando ? "Salvando…" : "Salvar"}</OperationalButton>
          </div>
        </Modal>
      )}

      {/* Modal Ciclo */}
      {modalCiclo && (
        <Modal titulo={editCiclo ? "Editar Ciclo" : "Novo Ciclo"} subtitulo={anosSafra.find(a => a.id === anoSel)?.descricao} onClose={() => setModalCiclo(false)} width={860}>
          {/* Toggle Auxiliar */}
          <div data-arato-panel="true" style={{ display:"flex", alignItems:"center", gap:12, marginBottom:18, padding:"10px 14px", background:fCiclo.is_auxiliar?"#FBF3E0":"var(--bg-card)", borderRadius:10, border:`0.5px solid ${fCiclo.is_auxiliar?"#C9921B":"var(--border-table)"}` }}>
            <label data-arato-label="true" style={{ display:"flex", alignItems:"center", gap:8, cursor:"pointer", userSelect:"none" }}>
              <input type="checkbox" checked={fCiclo.is_auxiliar} onChange={e => setFCiclo(p => ({ ...p, is_auxiliar: e.target.checked, ciclo_pai_id: "", absorcao_pct: "100", is_consorcio: false, cultura: "" }))} style={{ width:16, height:16, cursor:"pointer" }} />
              <span style={{ fontSize:13, fontWeight:700, color:fCiclo.is_auxiliar?"#7A5200":"var(--text-1)" }}>Ciclo Auxiliar</span>
            </label>
            <span style={{ fontSize:11, color:"var(--text-3)" }}>
              {fCiclo.is_auxiliar
                ? "Sem receita própria — custos absorvidos pelo ciclo principal vinculado"
                : "Ciclo produtivo com receita (soja, milho, algodão…). Marque como auxiliar para culturas de cobertura, adubação verde, etc."}
            </span>
          </div>

          {/* Seção Auxiliar — ciclo pai + absorção */}
          {fCiclo.is_auxiliar && (
            <div data-arato-panel="true" data-arato-fields="true" style={{ display:"grid", gridTemplateColumns:"2fr 1fr", gap:14, marginBottom:18, padding:"14px 16px", background:"#FFFBF3", borderRadius:10, border:"0.5px solid #EDD8A0" }}>
              <div>
                <label data-arato-label="true" style={lbl}>Ciclo Principal (absorve os custos) *</label>
                <SelectField style={inp} value={fCiclo.ciclo_pai_id} onChange={e => {
                  const paiId = e.target.value;
                  const pai = ciclos.find(c => c.id === paiId);
                  const novoInicio = pai && !fCiclo.data_inicio && !fCiclo.data_fim ? pai.data_inicio : fCiclo.data_inicio;
                  const novoFim    = pai && !fCiclo.data_inicio && !fCiclo.data_fim ? pai.data_fim    : fCiclo.data_fim;
                  setFCiclo(p => ({
                    ...p, ciclo_pai_id: paiId,
                    // Consórcio: o auxiliar normalmente ocorre na MESMA janela do ciclo
                    // principal (mesma área, ao mesmo tempo) — herda as datas dele como
                    // sugestão, editável logo abaixo se o caso real for diferente.
                    data_inicio: novoInicio, data_fim: novoFim,
                  }));
                  if (novoInicio && novoFim) calcularOcupacao(novoInicio, novoFim, editCiclo?.id, cicloFazendaId, fCiclo.is_consorcio ? paiId : undefined);
                }}>
                  <option value="">— selecione —</option>
                  {ciclos.filter(c => !c.is_auxiliar && c.id !== editCiclo?.id).map(c => (
                    <option key={c.id} value={c.id}>{c.descricao}</option>
                  ))}
                </SelectField>
              </div>
              <div>
                <label data-arato-label="true" style={lbl}>% de Absorção dos Custos</label>
                <InputNumerico style={inp} decimais={0} min="1" max="100" placeholder="100"
                  value={fCiclo.absorcao_pct}
                  onChange={v => setFCiclo(p => ({ ...p, absorcao_pct: v }))} />
              </div>
              <div style={{ gridColumn:"1/-1", display:"flex", alignItems:"center", gap:8 }}>
                <label data-arato-label="true" style={{ display:"flex", alignItems:"center", gap:8, cursor:"pointer", userSelect:"none" }}>
                  <input type="checkbox" checked={fCiclo.is_consorcio} style={{ width:15, height:15, cursor:"pointer" }}
                    onChange={e => {
                      const marcado = e.target.checked;
                      setFCiclo(p => ({ ...p, is_consorcio: marcado }));
                      if (fCiclo.data_inicio && fCiclo.data_fim) {
                        calcularOcupacao(fCiclo.data_inicio, fCiclo.data_fim, editCiclo?.id, cicloFazendaId, marcado ? fCiclo.ciclo_pai_id : undefined);
                      }
                    }} />
                  <span style={{ fontSize:12, fontWeight:600, color:"var(--text-1)" }}>Consórcio — ocupa a mesma área do ciclo principal, ao mesmo tempo</span>
                </label>
              </div>
              {fCiclo.ciclo_pai_id && (
                <div style={{ gridColumn:"1/-1", background:"#FDE9BB", borderRadius:8, padding:"8px 12px", fontSize:11, color:"#7A5200" }}>
                  Os custos deste ciclo serão somados ao DRE do ciclo <strong>{ciclos.find(c => c.id === fCiclo.ciclo_pai_id)?.descricao}</strong>{fCiclo.absorcao_pct !== "100" ? ` (${fCiclo.absorcao_pct}% de absorção)` : ""}.
                  A cultura principal continua com suas próprias receitas e operações.
                  {fCiclo.is_consorcio && " Como é consórcio, os talhões do ciclo principal não contam como \"ocupados\" pra este ciclo — os dois usam a mesma área."}
                </div>
              )}
            </div>
          )}

          {/* Dados básicos */}
          <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14, marginBottom: 20 }}>
            <div style={{ gridColumn: "1/-1" }}><label data-arato-label="true" style={lbl}>Descrição * (ex: Soja 2026/2027)</label><input style={inp} placeholder={fCiclo.is_auxiliar ? "Ex: Milheto 2025/2026" : "Soja 2026/2027"} value={fCiclo.descricao} onChange={e => setFCiclo(p => ({ ...p, descricao: e.target.value }))} /></div>
            <div>
              <label data-arato-label="true" style={lbl}>Cultura *</label>
              {(() => {
                // Auxiliar (cobertura de solo, adubação verde) nunca mistura com as culturas
                // comerciais principais (soja, milho…) e vice-versa — cada ciclo só pode
                // apontar pra uma cultura do grupo certo, vindas do cadastro real de
                // Cadastros → Culturas (categoria "Cobertura de Solo" x as demais).
                const ativas = culturasList.filter(c => c.ativa);
                const filtradas = fCiclo.is_auxiliar
                  ? ativas.filter(c => c.categoria === "cobertura")
                  : ativas.filter(c => c.categoria !== "cobertura");
                const opcoes = filtradas.length > 0 ? filtradas.map(c => c.nome) : (fCiclo.is_auxiliar ? [] : CULTURAS);
                return opcoes.length === 0 ? (
                  <div style={{ fontSize: 11, color: "#C9921B" }}>
                    Nenhuma cultura de cobertura cadastrada ainda. Vá em Cadastros → Culturas → &quot;+ Nova Cultura&quot; e crie uma com categoria <strong>Cobertura de Solo</strong> (ex: Milheto, Crotalária, Braquiária).
                  </div>
                ) : (
                  <SelectField style={inp} value={fCiclo.cultura} onChange={e => {
                    const nome = e.target.value;
                    const base = nome.split(/[\s,]+/)[0].toLowerCase();
                    const match = insumosPA.find(i => i.nome.toLowerCase().startsWith(base));
                    setFCiclo(p => ({ ...p, cultura: nome, produto_agricola_id: match?.id ?? p.produto_agricola_id }));
                  }}>
                    <option value="">— selecione —</option>
                    {opcoes.map(c => <option key={c}>{c}</option>)}
                  </SelectField>
                );
              })()}
            </div>
            {!fCiclo.is_auxiliar && (
              <div style={{ gridColumn: "1/-1" }}>
                <label data-arato-label="true" style={lbl}>Produto colhido neste ciclo *</label>
                <SelectBusca style={inp} value={fCiclo.produto_agricola_id} onChange={v => setFCiclo(p => ({ ...p, produto_agricola_id: v }))}
                  placeholder="— selecione o produto que vai para o estoque —" options={insumosPA.map(i => ({ value: i.id, label: `${i.nome} (${i.unidade})` }))} />
                {insumosPA.length === 0 && (
                  <div style={{ fontSize:11, color:"#C9921B", marginTop:4 }}>
                    Nenhum produto agrícola cadastrado. Vá em Cadastros → Produtos Agrícolas e clique em Carregar Padrões ou + Novo Produto.
                  </div>
                )}
                {fCiclo.produto_agricola_id && (
                  <div style={{ fontSize:11, color:"#111111", marginTop:4 }}>
                    ⚡ A colheita deste ciclo dará entrada de <strong>{insumosPA.find(i => i.id === fCiclo.produto_agricola_id)?.nome}</strong> no estoque automaticamente.
                  </div>
                )}
              </div>
            )}
            <div>
              <label data-arato-label="true" style={lbl}>Início *</label>
              <InputData style={{ ...inp, borderColor: !fCiclo.data_inicio ? "#E24B4A" : "var(--border-table)" }} type="date" value={fCiclo.data_inicio}
                onChange={e => { const v = e.target.value; setFCiclo(p => ({ ...p, data_inicio: v })); if (v && fCiclo.data_fim) calcularOcupacao(v, fCiclo.data_fim, editCiclo?.id, cicloFazendaId, fCiclo.is_consorcio ? fCiclo.ciclo_pai_id : undefined); }} />
              {!fCiclo.data_inicio && <div style={{ fontSize: 10, color: "#E24B4A", marginTop: 3 }}>Data obrigatória</div>}
            </div>
            <div>
              <label data-arato-label="true" style={lbl}>Fim *</label>
              <InputData style={{ ...inp, borderColor: !fCiclo.data_fim ? "#E24B4A" : "var(--border-table)" }} type="date" value={fCiclo.data_fim}
                onChange={e => { const v = e.target.value; setFCiclo(p => ({ ...p, data_fim: v })); if (fCiclo.data_inicio && v) calcularOcupacao(fCiclo.data_inicio, v, editCiclo?.id, cicloFazendaId, fCiclo.is_consorcio ? fCiclo.ciclo_pai_id : undefined); }} />
              {!fCiclo.data_fim && <div style={{ fontSize: 10, color: "#E24B4A", marginTop: 3 }}>Data obrigatória</div>}
            </div>
            {!fCiclo.is_auxiliar && (() => {
              const cult = (fCiclo.cultura ?? "").toLowerCase();
              const unid = cult.includes("algod") ? "@" : cult.includes("cana") ? "t" : cult.includes("café") || cult.includes("cafe") ? "sc (60kg)" : "sc";
              const placeholderProd = cult.includes("algod") ? "Ex: 320,00" : cult.includes("cana") ? "Ex: 80,00" : "Ex: 62,00";
              const placeholderPreco = cult.includes("algod") ? "Ex: 9,20 (R$/@)" : cult.includes("cana") ? "Ex: 120,00 (R$/t)" : "Ex: 118,50";
              const talhoesSel = Object.entries(cicloTalhoes).filter(([, a]) => parseFloat(a) > 0);
              const areaTotal = talhoesSel.reduce((s, [, a]) => s + parseFloat(a), 0);
              const prod = parseFloat(fCiclo.produtividade_esperada_sc_ha) || 0;
              const preco = parseFloat(fCiclo.preco_esperado_sc) || 0;
              const qtd = areaTotal * prod;
              const receita = qtd * preco;
              return (<>
                <div>
                  <label data-arato-label="true" style={lbl}>Produtividade esperada ({unid}/ha)</label>
                  <InputMonetario style={inp} placeholder={placeholderProd} value={fCiclo.produtividade_esperada_sc_ha}
                    onChange={v => setFCiclo(p => ({ ...p, produtividade_esperada_sc_ha: String(v) }))} />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Preço de venda esperado (R$/{unid})</label>
                  <InputMonetario style={inp} placeholder={placeholderPreco} value={fCiclo.preco_esperado_sc}
                    onChange={v => setFCiclo(p => ({ ...p, preco_esperado_sc: String(v) }))} />
                </div>
                {areaTotal > 0 && prod > 0 && (
                  <div style={{ gridColumn: "1/-1", background: "#ECFDF5", borderRadius: 8, padding: "10px 14px", fontSize: 12, color: "#14532D" }}>
                    <strong>{areaTotal.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ha</strong> plantados ·{" "}
                    <strong>{qtd.toLocaleString("pt-BR", { maximumFractionDigits: 0 })} {unid}</strong> esperadas
                    {preco > 0 && <> · Receita bruta estimada: <strong>{receita.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</strong></>}
                  </div>
                )}
              </>);
            })()}
          </div>

          {/* Fazenda do ciclo — seletor SEMPRE visível */}
          <div data-arato-panel="true" style={{ background: "#F2F2F2", border: "1.5px solid #2A2A2A", borderRadius: 10, padding: "10px 16px", marginBottom: 16 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: "#111111", textTransform: "uppercase", letterSpacing: 1, marginBottom: 6 }}>
              Fazenda *
            </div>
            <SelectBusca
              style={{ width: "100%", padding: "9px 12px", borderRadius: 7, border: "1px solid #93C5FD", fontSize: 14, fontWeight: 600, color: "#0D0D0D", background: "var(--bg-card)" }}
              value={cicloFazendaId}
              disabled={!!editCiclo}
              placeholder="— selecionar fazenda —"
              options={fazendas.map(fz => ({ value: fz.id!, label: fz.nome }))}
              onChange={async fid => {
                setCicloFazendaId(fid);
                setCicloTalhoes({});
                setOcupado({});
                await carregarTalhoesDeFazenda(fid);
                if (fCiclo.data_inicio && fCiclo.data_fim) await calcularOcupacao(fCiclo.data_inicio, fCiclo.data_fim, editCiclo?.id, fid, fCiclo.is_consorcio ? fCiclo.ciclo_pai_id : undefined);
              }}
            />
            {editCiclo
              ? <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 4 }}>Fazenda não pode ser alterada em um ciclo existente.</div>
              : !cicloFazendaId && <div style={{ fontSize: 11, color: "#E24B4A", marginTop: 4 }}>Selecione a fazenda antes de continuar.</div>}
          </div>

          {/* Talhões do ciclo */}
          <div style={{ marginBottom: 20 }}>
            <div style={{ fontWeight: 600, fontSize: 13, color: "var(--text-1)", marginBottom: 6, display: "flex", alignItems: "center", gap: 10 }}>
              Talhões Plantados neste Ciclo
              <span style={{ fontSize: 11, fontWeight: 400, color: "var(--text-2)" }}>
                (informe a área efetivamente plantada — usada para rateio de custos por ha)
              </span>
              {cicloFazendaId && (
                <span style={{ fontSize: 10, background: "#E8E8E8", color: "#0D0D0D", padding: "2px 8px", borderRadius: 6, fontWeight: 600 }}>
                  {fazendas.find(f => f.id === cicloFazendaId)?.nome ?? "—"}
                </span>
              )}
            </div>
            {(() => {
              const talhoesFazenda = cicloFazendaId ? (talhoes[cicloFazendaId] ?? []) : [];
              return talhoesFazenda.length === 0 ? (
              <div style={{ fontSize: 12, color: "var(--text-3)", padding: "10px 0" }}>Nenhum talhão cadastrado para esta fazenda. Cadastre talhões primeiro.</div>
            ) : (
              <div style={{ border: "0.5px solid var(--border-table)", borderRadius: 8, overflow: "hidden" }}>
                <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ background: "var(--bg-page)" }}>
                      <th style={{ padding: "7px 12px", textAlign: "left",   fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>Talhão</th>
                      <th style={{ padding: "7px 12px", textAlign: "center", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>Área total (ha)</th>
                      <th style={{ padding: "7px 12px", textAlign: "center", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>Disponível (ha)</th>
                      <th style={{ padding: "7px 12px", textAlign: "center", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>Área plantada (ha)</th>
                      <th style={{ padding: "7px 12px", textAlign: "center", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>Incluir</th>
                    </tr>
                  </thead>
                  <tbody>
                    {talhoesFazenda.map((t, ti, arr) => {
                      const areaSel   = cicloTalhoes[t.id] ?? "";
                      const marcado   = parseFloat(areaSel) > 0;
                      const ocupado   = ocupadoEmOutrosCiclos[t.id] ?? 0;
                      const disponivel = Math.max(0, t.area_ha - ocupado);
                      const areaNum   = parseFloat(areaSel) || 0;
                      const excede    = areaNum > disponivel || areaNum > t.area_ha;
                      const temConflito = ocupado > 0;
                      return (
                        <tr key={t.id} style={{ borderBottom: ti < arr.length - 1 ? "0.5px solid var(--bg-tag)" : "none", background: excede ? "#FFF5F5" : marcado ? "#FAFEF8" : "transparent" }}>
                          <td style={{ padding: "7px 12px", fontSize: 12, fontWeight: marcado ? 600 : 400, color: "var(--text-1)" }}>{t.nome}</td>
                          <td style={{ padding: "7px 12px", textAlign: "center", fontSize: 12, color: "var(--text-2)" }}>{t.area_ha.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ha</td>
                          <td style={{ padding: "7px 12px", textAlign: "center", fontSize: 12 }}>
                            {temConflito ? (
                              <span style={{ color: disponivel === 0 ? "#E24B4A" : "#C9921B", fontWeight: 600 }}>
                                {disponivel.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ha
                                <span style={{ fontSize: 10, fontWeight: 400, color: "var(--text-3)", display: "block" }}>
                                  {ocupado.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}ha em uso
                                </span>
                              </span>
                            ) : (
                              <span style={{ color: "#16A34A", fontWeight: 600 }}>
                                {disponivel.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ha
                              </span>
                            )}
                          </td>
                          <td style={{ padding: "7px 12px", textAlign: "center" }}>
                            {marcado && (
                              <div>
                                <InputMonetario
                                  style={{ width: 90, padding: "4px 8px", border: `0.5px solid ${excede ? "#E24B4A" : "var(--border-table)"}`, borderRadius: 6, fontSize: 12, textAlign: "right", outline: "none", background: excede ? "#FFF5F5" : "var(--bg-card)" }} min="0" max={disponivel}
                                  value={areaSel}
                                  onChange={v => {
                                    setCicloTalhoes(p => ({ ...p, [t.id]: String(v) }));
                                  }}
                                />
                                {excede && (
                                  <div style={{ fontSize: 10, color: "#E24B4A", marginTop: 2 }}>
                                    máx {disponivel.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ha
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                          <td style={{ padding: "7px 12px", textAlign: "center" }}>
                            <input type="checkbox" checked={marcado} disabled={disponivel === 0}
                              onChange={e => setCicloTalhoes(p => {
                                if (e.target.checked) {
                                  // Usa área plantada do talhão (se informada), caso contrário área total — mas nunca excede o disponível
                                  const areaDefault = Math.min(t.area_plantada_ha ?? t.area_ha, disponivel);
                                  return { ...p, [t.id]: String(areaDefault) };
                                }
                                const n = { ...p }; delete n[t.id]; return n;
                              })} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </OperationalGrid>
              </div>
            );
            })()}
          </div>

          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
            <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalCiclo(false); setErroModal(""); }}>Cancelar</OperationalButton>
            {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
            <OperationalButton data-arato-button="primary" style={{ ...btnV, opacity: salvando ? 0.5 : 1 }} disabled={salvando} onClick={salvarCiclo}>{salvando ? "Salvando…" : "Salvar"}</OperationalButton>
          </div>
        </Modal>
      )}

      {/* Modal Máquina / Veículo */}
      {modalMaq && (
        <Modal titulo={editMaq ? "Editar Máquina / Veículo" : "Nova Máquina / Veículo"} onClose={() => setModalMaq(false)} width={820}>
          {/* Abas internas */}
          <div data-arato-tabs="true" style={{ display: "flex", gap: 0, borderBottom: "0.5px solid var(--border-row)", marginBottom: 18 }}>
            {(["geral", "aquisicao"] as const).map(t => (
              <OperationalButton data-arato-tab-active={tabMaq === (t)} data-arato-tab="true" data-arato-button="toggle" key={t} onClick={() => setTabMaq(t)} style={{ padding: "8px 20px", border: "none", borderBottom: tabMaq === t ? "2px solid #2A2A2A" : "2px solid transparent", background: "transparent", fontWeight: tabMaq === t ? 600 : 400, color: tabMaq === t ? "#2A2A2A" : "var(--text-2)", cursor: "pointer", fontSize: 13 }}>
                {t === "geral" ? "Dados Gerais" : "Aquisição / Financiamento"}
              </OperationalButton>
            ))}
          </div>

          {/* Aba Dados Gerais */}
          {tabMaq === "geral" && (
            <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14 }}>
              <div style={{ gridColumn: "1/-1" }}>
                <label data-arato-label="true" style={lbl}>Fazenda *</label>
                <SelectBusca style={inp} value={fMaq.fazenda_id} onChange={v => setFMaq(p => ({ ...p, fazenda_id: v }))}
                  placeholder="— Selecionar —" options={fazendas.map(f => ({ value: f.id!, label: f.nome }))} />
              </div>
              <div style={{ gridColumn: "1/-1" }}><label data-arato-label="true" style={lbl}>Nome *</label><input style={inp} value={fMaq.nome} onChange={e => setFMaq(p => ({ ...p, nome: e.target.value }))} /></div>
              <div>
                <label data-arato-label="true" style={lbl}>Tipo *</label>
                <SelectField style={inp} value={fMaq.tipo} onChange={e => setFMaq(p => ({ ...p, tipo: e.target.value as Maquina["tipo"] }))}>
                  <option value="trator">Trator</option>
                  <option value="colheitadeira">Colheitadeira</option>
                  <option value="pulverizador">Pulverizador</option>
                  <option value="plantadeira">Plantadeira</option>
                  <option value="caminhao">Caminhão</option>
                  <option value="carro">Carro / Veículo Leve</option>
                  <option value="implemento">Implemento</option>
                  <option value="outro">Outro</option>
                </SelectField>
              </div>
              <div><label data-arato-label="true" style={lbl}>Marca</label><input style={inp} value={fMaq.marca} onChange={e => setFMaq(p => ({ ...p, marca: e.target.value }))} /></div>
              <div><label data-arato-label="true" style={lbl}>Modelo</label><input style={inp} value={fMaq.modelo} onChange={e => setFMaq(p => ({ ...p, modelo: e.target.value }))} /></div>
              <div><label data-arato-label="true" style={lbl}>Ano de fabricação</label><input style={inp} inputMode="numeric" maxLength={4} placeholder="2020" value={fMaq.ano ?? ""} onChange={e => setFMaq(p => ({ ...p, ano: e.target.value.replace(/\D/g, "").slice(0, 4) }))} /></div>
              <div><label data-arato-label="true" style={lbl}>Patrimônio / Placa</label><input style={inp} placeholder="Ex: FAZ-0001 ou ABC-1234" value={fMaq.patrimonio} onChange={e => setFMaq(p => ({ ...p, patrimonio: e.target.value }))} /></div>
              <div>
                <label data-arato-label="true" style={lbl}>Chassi / Nº de Série</label>
                <input style={{ ...inp, fontFamily: "monospace", letterSpacing: 1 }} placeholder="Ex: 9BW258090B3128765" value={fMaq.chassi} onChange={e => setFMaq(p => ({ ...p, chassi: e.target.value.toUpperCase() }))} />
              </div>
              <div>
                <label data-arato-label="true" style={lbl}>{isVeiculo(fMaq.tipo) ? "Odômetro atual (km)" : "Horímetro atual (h)"}</label>
                <InputNumerico style={inp} min="0" placeholder={isVeiculo(fMaq.tipo) ? "Ex: 125000" : "Ex: 4320"} value={fMaq.horimetro_atual} onChange={v => setFMaq(p => ({ ...p, horimetro_atual: v }))} />
              </div>
              <div data-arato-panel="true" style={{ gridColumn: "1/-1", display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", background: fMaq.consome_combustivel ? "#F0FFF4" : "var(--bg-page)", border: `0.5px solid ${fMaq.consome_combustivel ? "#BBF7D0" : "var(--border)"}`, borderRadius: 8 }}>
                <input type="checkbox" id="consome_combustivel" checked={fMaq.consome_combustivel} onChange={e => setFMaq(p => ({ ...p, consome_combustivel: e.target.checked }))} style={{ width: 18, height: 18, cursor: "pointer" }} />
                <div>
                  <label data-arato-label="true" htmlFor="consome_combustivel" style={{ fontSize: 13, color: "var(--text-1)", cursor: "pointer", fontWeight: 700, display: "block" }}>⛽ Consome combustível</label>
                  <span style={{ fontSize: 11, color: "#666" }}>Máquinas e veículos que consomem combustível aparecem na tela de Abastecimento. Implementos não consomem — desmarque para escondê-los.</span>
                </div>
              </div>
            </div>
          )}

          {/* Aba Aquisição / Financiamento */}
          {tabMaq === "aquisicao" && (
            <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14 }}>
              <div style={{ gridColumn: "1/-1", fontSize: 11, fontWeight: 600, color: "#111111", textTransform: "uppercase", letterSpacing: "0.06em", paddingBottom: 4, borderBottom: "0.5px solid var(--border-table)" }}>Proprietário e Aquisição</div>
              <div style={{ gridColumn: "1/-1" }}>
                <label data-arato-label="true" style={lbl}>Proprietário (para o IR)</label>
                <SelectBusca style={inp} value={fMaq.proprietario_id} onChange={v => setFMaq(p => ({ ...p, proprietario_id: v }))}
                  placeholder="— selecione —" options={pessoas.map(p => ({ value: p.id, label: `${p.nome}${p.cpf_cnpj ? ` — ${p.cpf_cnpj}` : ""}` }))} />
              </div>
              <div><label data-arato-label="true" style={lbl}>Nº da NF de Aquisição</label><input style={inp} placeholder="Ex: 000.123456" value={fMaq.nr_nf_aquisicao} onChange={e => setFMaq(p => ({ ...p, nr_nf_aquisicao: e.target.value }))} /></div>
              <div><label data-arato-label="true" style={lbl}>Data de Aquisição</label><InputData style={inp} type="date" value={fMaq.data_aquisicao} onChange={e => setFMaq(p => ({ ...p, data_aquisicao: e.target.value }))} /></div>
              <div>
                <label data-arato-label="true" style={lbl}>Valor de Aquisição (R$)</label>
                <InputMonetario style={inp} min="0" placeholder="0,00" value={fMaq.valor_aquisicao} onChange={v => setFMaq(p => ({ ...p, valor_aquisicao: String(v) }))} />
              </div>

              <div style={{ gridColumn: "1/-1", borderTop: "0.5px solid var(--border)", paddingTop: 14, marginTop: 4 }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: "#111111", textTransform: "uppercase", letterSpacing: "0.06em", paddingBottom: 4, borderBottom: "0.5px solid var(--border-table)", marginBottom: 6 }}>Financiamento</div>
              </div>
              <div>
                <label data-arato-label="true" style={lbl}>Status</label>
                <SelectField style={inp} value={fMaq.status_financiamento} onChange={e => setFMaq(p => ({ ...p, status_financiamento: e.target.value as NonNullable<Maquina["status_financiamento"]> }))}>
                  <option value="proprio">Próprio (sem financiamento)</option>
                  <option value="financiado">Financiamento Ativo</option>
                  <option value="quitado">Quitado</option>
                </SelectField>
              </div>
              <div style={{ gridColumn: "2/4" }}>
                <label data-arato-label="true" style={lbl}>Contrato de Financiamento</label>
                <SelectBusca style={inp} value={fMaq.contrato_financiamento_id} onChange={v => setFMaq(p => ({ ...p, contrato_financiamento_id: v }))}
                  placeholder="— selecione —"
                  options={contratsFinanc.map(c => ({ value: c.id, label: `${c.descricao}${c.numero_documento ? ` — Nº ${c.numero_documento}` : ""} (${c.credor})` }))} />
              </div>
              {fMaq.status_financiamento === "quitado" && (
                <div>
                  <label data-arato-label="true" style={lbl}>Data de Quitação</label>
                  <InputData style={inp} type="date" value={fMaq.data_quitacao} onChange={e => setFMaq(p => ({ ...p, data_quitacao: e.target.value }))} />
                </div>
              )}
              {fMaq.status_financiamento === "financiado" && fMaq.contrato_financiamento_id && (
                <div style={{ gridColumn: "1/-1", background: "#FBF3E0", border: "0.5px solid #C9921B30", borderRadius: 8, padding: "10px 14px", fontSize: 12, color: "#7A5520" }}>
                  ⚠ O status muda automaticamente para <strong>Quitado</strong> quando a última parcela do contrato vinculado for baixada.
                </div>
              )}
            </div>
          )}

          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 20 }}>
            <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalMaq(false); setErroModal(""); }}>Cancelar</OperationalButton>
            {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
            <OperationalButton data-arato-button="primary" style={{ ...btnV, opacity: salvando ? 0.5 : 1 }} disabled={salvando} onClick={salvarMaq}>{salvando ? "Salvando…" : "Salvar"}</OperationalButton>
          </div>
        </Modal>
      )}

      {/* Modal Bomba */}
      {modalBomba && (
        <Modal titulo={editBomba ? "Editar Bomba" : "Nova Bomba de Combustível"} onClose={() => setModalBomba(false)} width={720}>
          <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14 }}>
            <div style={{ gridColumn: "1/-1" }}>
              <label data-arato-label="true" style={lbl}>Fazenda *</label>
              <SelectBusca style={inp} value={fBomba.fazenda_id} onChange={v => { setFBomba(p => ({ ...p, fazenda_id: v, insumo_id: "" })); carregarInsumosCombDaFazenda(v); }}
                placeholder="— Selecionar —" options={fazendas.map(f => ({ value: f.id!, label: f.nome }))} />
            </div>
            <div style={{ gridColumn: "1/-1" }}><label data-arato-label="true" style={lbl}>Nome / Localização *</label><input style={inp} placeholder="Ex: Bomba 1 — Pátio Principal" value={fBomba.nome} onChange={e => setFBomba(p => ({ ...p, nome: e.target.value }))} /></div>
            <div>
              <label data-arato-label="true" style={lbl}>Combustível *</label>
              <SelectField style={inp} value={fBomba.combustivel} onChange={e => setFBomba(p => ({ ...p, combustivel: e.target.value as BombaCombustivel["combustivel"] }))}>
                <option value="diesel_s10">Diesel S-10</option>
                <option value="diesel_s500">Diesel S-500</option>
                <option value="gasolina">Gasolina</option>
                <option value="etanol">Etanol</option>
                <option value="arla">Arla 32</option>
              </SelectField>
            </div>
            <div><label data-arato-label="true" style={lbl}>Capacidade do tanque (L)</label><InputNumerico style={inp} decimais={0} value={fBomba.capacidade_l} onChange={v => setFBomba(p => ({ ...p, capacidade_l: v }))} /></div>
            <div>
              <label data-arato-label="true" style={lbl}>Estoque atual (L)</label>
              {/* Saldo da bomba = estoque do combustível vinculado na fazenda da bomba (Seção 467) — não se digita aqui */}
              <div title="Saldo do combustível vinculado nesta fazenda. Entra pela NF de combustível, sai pelos abastecimentos; corrige-se pelo Ajuste de Estoque do combustível." style={{ padding: "8px 10px", background: "var(--bg-card)", borderRadius: 7, border: "0.5px solid var(--border)", fontSize: 13, color: "var(--text-3)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span>{editBomba && fBomba.insumo_id ? `${Number(fBomba.estoque_atual_l || 0).toLocaleString("pt-BR")} L` : "—"}</span>
                <span style={{ fontSize: 11, color: "#C9921B" }}>{fBomba.consume_estoque && !fBomba.insumo_id ? "Vem do combustível vinculado" : "Estoque do combustível · Ajuste de Estoque"}</span>
              </div>
            </div>
            <div data-arato-panel="true" style={{ gridColumn: "1/-1", display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", background: "var(--bg-page)", borderRadius: 8, border: "0.5px solid var(--border)" }}>
              <input type="checkbox" id="consume_estoque" checked={fBomba.consume_estoque} onChange={e => setFBomba(p => ({ ...p, consume_estoque: e.target.checked }))} style={{ width: 16, height: 16, cursor: "pointer" }} />
              <label data-arato-label="true" htmlFor="consume_estoque" style={{ fontSize: 13, color: "var(--text-1)", cursor: "pointer", fontWeight: 600 }}>Controla estoque interno</label>
              <span style={{ fontSize: 12, color: "#666" }}>— Marque para bombas físicas da fazenda (tanques próprios). Desmarque para postos externos ou despesas diretas sem controle de estoque.</span>
            </div>
            {editBomba && (
              <div data-arato-panel="true" style={{ gridColumn: "1/-1", display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", background: "var(--bg-page)", borderRadius: 8, border: "0.5px solid var(--border)" }}>
                <input type="checkbox" id="bomba_ativa" checked={fBomba.ativa} onChange={e => setFBomba(p => ({ ...p, ativa: e.target.checked }))} style={{ width: 16, height: 16, cursor: "pointer" }} />
                <label data-arato-label="true" htmlFor="bomba_ativa" style={{ fontSize: 13, color: "var(--text-1)", cursor: "pointer", fontWeight: 600 }}>Bomba ativa</label>
                <span style={{ fontSize: 12, color: "#666" }}>— Desmarque para tirar a bomba de uso sem perder o histórico de abastecimentos.</span>
              </div>
            )}
            <div style={{ gridColumn: "1/-1" }}>
              <label data-arato-label="true" style={lbl}>Insumo vinculado (almoxarifado)</label>
              <SelectBusca style={inp} value={fBomba.insumo_id} onChange={v => setFBomba(p => ({ ...p, insumo_id: v }))}
                placeholder="— Sem vínculo —" options={insumosComb.map(i => ({ value: i.id, label: i.nome }))} />
              <div style={{ fontSize: 11, color: "#555", marginTop: 4 }}>
                Ao abastecer com esta bomba, o sistema debitará automaticamente o estoque do insumo selecionado. A lista mostra os combustíveis do cadastro geral do cliente (Catálogo Combustíveis ou grupo Combustíveis).
              </div>
              {insumosComb.length === 0 && (
                <div role="alert" style={{ fontSize: 12, color: "#92400E", background: "#FBF3E0", border: "0.5px solid #C9921B", borderRadius: 8, padding: "8px 10px", marginTop: 6 }}>
                  Nenhum combustível aparece para vincular. Confira se o combustível está cadastrado em Combustíveis &amp; Bombas → Catálogo Combustíveis, ou, em Cadastros → Insumos, com o grupo Combustíveis.
                </div>
              )}
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 20 }}>
            <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalBomba(false); setErroModal(""); }}>Cancelar</OperationalButton>
            {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
            <OperationalButton data-arato-button="primary" style={{ ...btnV, opacity: salvando ? 0.5 : 1 }} disabled={salvando} onClick={salvarBomba}>{salvando ? "Salvando…" : "Salvar"}</OperationalButton>
          </div>
        </Modal>
      )}

      {/* ── Modais Tabelas Auxiliares ── */}

      {/* Modal Grupo Insumo */}
      {modalGrupoIns && (
        <Modal titulo={editGrupoIns ? "Editar Grupo" : "Novo Grupo de Insumo"} onClose={() => setModalGrupoIns(false)}>
          <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 80px", gap: 14 }}>
            <div><label data-arato-label="true" style={lbl}>Nome *</label><input style={inp} placeholder="Ex: Defensivos" value={fGrupoIns.nome} onChange={e => setFGrupoIns(p => ({ ...p, nome: e.target.value }))} /></div>
            <div>
              <label data-arato-label="true" style={lbl}>Cor</label>
              <input type="color" value={fGrupoIns.cor} onChange={e => setFGrupoIns(p => ({ ...p, cor: e.target.value }))}
                style={{ ...inp, padding: 4, height: 36, cursor: "pointer" }} />
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 20 }}>
            <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalGrupoIns(false); setErroModal(""); }}>Cancelar</OperationalButton>
            {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
            <OperationalButton data-arato-button="primary" style={{ ...btnV, opacity: salvando ? 0.5 : 1 }} disabled={salvando}
              onClick={async () => {
                if (!fGrupoIns.nome.trim()) { setErroModal("Preencha: Nome"); return; }
                setErroModal("");
                setSalvando(true);
                try {
                  if (editGrupoIns) {
                    await atualizarGrupoInsumo(editGrupoIns.id, fGrupoIns);
                    setGruposInsumo(x => x.map(r => r.id === editGrupoIns.id ? { ...r, ...fGrupoIns } : r));
                  } else {
                    const n = await criarGrupoInsumo({ fazenda_id: (fazIdEff)!, ...fGrupoIns });
                    setGruposInsumo(x => [...x, n]);
                  }
                  setModalGrupoIns(false);
                } catch (e: unknown) { setErro((e as {message?:string})?.message || JSON.stringify(e)); }
                finally { setSalvando(false); }
              }}>
              {salvando ? "Salvando…" : "Salvar"}
            </OperationalButton>
          </div>
        </Modal>
      )}

      {/* Modal Subgrupo Insumo */}
      {modalSubgIns && (
        <Modal titulo={editSubgIns ? "Editar Subgrupo" : "Novo Subgrupo de Insumo"} onClose={() => setModalSubgIns(false)}>
          <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
            <div><label data-arato-label="true" style={lbl}>Nome *</label><input style={inp} placeholder="Ex: Herbicida" value={fSubgIns.nome} onChange={e => setFSubgIns(p => ({ ...p, nome: e.target.value }))} /></div>
            <div>
              <label data-arato-label="true" style={lbl}>Grupo *</label>
              <SelectField style={inp} value={fSubgIns.grupo_id} onChange={e => setFSubgIns(p => ({ ...p, grupo_id: e.target.value }))}>
                <option value="">Selecione o grupo…</option>
                {gruposInsumo.map(g => <option key={g.id} value={g.id}>{g.nome}</option>)}
              </SelectField>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 20 }}>
            <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalSubgIns(false); setErroModal(""); }}>Cancelar</OperationalButton>
            {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
            <OperationalButton data-arato-button="primary" style={{ ...btnV, opacity: salvando ? 0.5 : 1 }}
              disabled={salvando}
              onClick={async () => {
                const erros: string[] = [];
                if (!fSubgIns.nome.trim()) erros.push("Nome");
                if (!fSubgIns.grupo_id) erros.push("Grupo");
                if (erros.length) { setErroModal(`Preencha: ${erros.join(", ")}`); return; }
                setErroModal("");
                setSalvando(true);
                try {
                  if (editSubgIns) {
                    await atualizarSubgrupoInsumo(editSubgIns.id, fSubgIns);
                    setSubgruposInsumo(x => x.map(r => r.id === editSubgIns.id ? { ...r, ...fSubgIns } : r));
                  } else {
                    const n = await criarSubgrupoInsumo({ fazenda_id: (fazIdEff)!, ...fSubgIns });
                    setSubgruposInsumo(x => [...x, n]);
                  }
                  setModalSubgIns(false);
                } catch (e: unknown) { setErro((e as {message?:string})?.message || JSON.stringify(e)); }
                finally { setSalvando(false); }
              }}>
              {salvando ? "Salvando…" : "Salvar"}
            </OperationalButton>
          </div>
        </Modal>
      )}

      {/* Modal Tipo Pessoa */}
      {modalTipoPes && (
        <Modal titulo={editTipoPes ? "Editar Tipo de Pessoa" : "Novo Tipo de Pessoa"} onClose={() => setModalTipoPes(false)}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div><label data-arato-label="true" style={lbl}>Nome *</label><input style={inp} placeholder="Ex: Fornecedor de Insumos" value={fTipoPes.nome} onChange={e => setFTipoPes(p => ({ ...p, nome: e.target.value }))} /></div>
            <div><label data-arato-label="true" style={lbl}>Descrição</label><input style={inp} placeholder="Ex: Revendas agrícolas e distribuidores" value={fTipoPes.descricao} onChange={e => setFTipoPes(p => ({ ...p, descricao: e.target.value }))} /></div>
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 20 }}>
            <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalTipoPes(false); setErroModal(""); }}>Cancelar</OperationalButton>
            {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
            <OperationalButton data-arato-button="toggle" style={{ ...btnV, opacity: salvando ? 0.5 : 1 }} disabled={salvando}
              onClick={async () => {
                if (!fTipoPes.nome.trim()) { setErroModal("Preencha: Nome"); return; }
                setErroModal("");
                setSalvando(true);
                try {
                  if (editTipoPes) {
                    await atualizarTipoPessoa(editTipoPes.id, fTipoPes);
                    setTiposPessoa(x => x.map(r => r.id === editTipoPes.id ? { ...r, ...fTipoPes } : r));
                  } else {
                    const n = await criarTipoPessoa({ fazenda_id: (fazIdEff)!, ...fTipoPes });
                    setTiposPessoa(x => [...x, n]);
                  }
                  setModalTipoPes(false);
                } catch (e: unknown) { setErro((e as {message?:string})?.message || JSON.stringify(e)); }
                finally { setSalvando(false); }
              }}>
              {salvando ? "Salvando…" : "Salvar"}
            </OperationalButton>
          </div>
        </Modal>
      )}

      {/* Modal Centro de Custo */}
      {modalCC && (
        <Modal titulo={editCC ? "Editar Centro de Custo" : "Novo Centro de Custo"} onClose={() => setModalCC(false)}>
          <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
            <div style={{ gridColumn: "1/-1" }}>
              <label data-arato-label="true" style={lbl}>Fazenda *</label>
              <SelectBusca style={inp} value={fCC.fazenda_id} onChange={v => setFCC(p => ({ ...p, fazenda_id: v }))}
                placeholder="— selecionar —" options={fazendas.map(f => ({ value: f.id!, label: f.nome }))} />
            </div>
            <div><label data-arato-label="true" style={lbl}>Código</label><input style={inp} placeholder="Ex: 1.1.01" value={fCC.codigo} onChange={e => setFCC(p => ({ ...p, codigo: e.target.value }))} /></div>
            <div>
              <label data-arato-label="true" style={lbl}>Tipo *</label>
              <SelectField style={inp} value={fCC.tipo} onChange={e => setFCC(p => ({ ...p, tipo: e.target.value as CentroCusto["tipo"] }))}>
                <option value="despesa">Despesa</option>
                <option value="receita">Receita</option>
                <option value="neutro">Neutro</option>
              </SelectField>
            </div>
            <div style={{ gridColumn: "1/-1" }}><label data-arato-label="true" style={lbl}>Nome *</label><input style={inp} placeholder="Ex: Lavoura — Soja — Talhão 3" value={fCC.nome} onChange={e => setFCC(p => ({ ...p, nome: e.target.value }))} /></div>
            <div style={{ gridColumn: "1/-1" }}>
              <label data-arato-label="true" style={lbl}>Centro Pai (opcional)</label>
              <SelectBusca style={inp} value={fCC.parent_id} onChange={v => setFCC(p => ({ ...p, parent_id: v }))}
                placeholder="— Nenhum (raiz) —"
                options={centrosCusto.filter(c => (!editCC || c.id !== editCC.id) && (!fCC.fazenda_id || c.fazenda_id === fCC.fazenda_id)).map(c => ({ value: c.id, label: `${c.codigo ? `${c.codigo} — ` : ""}${c.nome}` }))} />
            </div>
            <div style={{ gridColumn: "1/-1" }}>
              <label data-arato-label="true" style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer", padding: "10px 12px", background: fCC.manutencao_maquinas ? "#E8F5E9" : "var(--bg-page)", border: `0.5px solid ${fCC.manutencao_maquinas ? "#86EFAC" : "var(--border)"}`, borderRadius: 8 }}>
                <input
                  type="checkbox"
                  checked={fCC.manutencao_maquinas}
                  onChange={e => setFCC(p => ({ ...p, manutencao_maquinas: e.target.checked }))}
                  style={{ marginTop: 2, flexShrink: 0, accentColor: "#1A5C38", width: 15, height: 15 }}
                />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-1)" }}>Centro de Custo destinado a Manutenção de Máquinas</div>
                  <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>
                    Ao apropriar custo a este CC, o sistema oferecerá vincular também à máquina específica.
                    Permite rastrear custo total no CC e custo por máquina individualmente.
                  </div>
                </div>
              </label>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 20 }}>
            <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalCC(false); setErroModal(""); }}>Cancelar</OperationalButton>
            {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
            <OperationalButton data-arato-button="primary" style={{ ...btnV, opacity: salvando ? 0.5 : 1 }} disabled={salvando}
              onClick={async () => {
                const erros: string[] = [];
                if (!fCC.nome.trim()) erros.push("Nome");
                if (!fCC.fazenda_id) erros.push("Fazenda");
                if (erros.length) { setErroModal(`Preencha: ${erros.join(", ")}`); return; }
                setErroModal("");
                setSalvando(true);
                try {
                  const payload = { fazenda_id: fCC.fazenda_id || (fazIdEff)!, codigo: fCC.codigo || undefined, nome: fCC.nome, tipo: fCC.tipo, parent_id: fCC.parent_id || undefined, manutencao_maquinas: fCC.manutencao_maquinas };
                  if (editCC) {
                    await atualizarCentroCusto(editCC.id, payload);
                    setCentrosCusto(x => x.map(r => r.id === editCC.id ? { ...r, ...payload } : r));
                  } else {
                    const n = await criarCentroCusto(payload);
                    setCentrosCusto(x => [...x, n]);
                  }
                  setModalCC(false);
                } catch (e: unknown) { setErro((e as {message?:string})?.message || JSON.stringify(e)); }
                finally { setSalvando(false); }
              }}>
              {salvando ? "Salvando…" : "Salvar"}
            </OperationalButton>
          </div>
        </Modal>
      )}

      {/* Modal Categoria de Lançamento */}
      {modalCatLanc && (
        <Modal titulo={editCatLanc ? "Editar Categoria" : "Nova Categoria Financeira"} onClose={() => setModalCatLanc(false)}>
          <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
            <div style={{ gridColumn: "1/-1" }}><label data-arato-label="true" style={lbl}>Nome *</label><input style={inp} placeholder="Ex: Insumos — Defensivos" value={fCatLanc.nome} onChange={e => setFCatLanc(p => ({ ...p, nome: e.target.value }))} /></div>
            <div style={{ gridColumn: "1/-1" }}>
              <label data-arato-label="true" style={lbl}>Uso *</label>
              <SelectField style={inp} value={fCatLanc.tipo} onChange={e => setFCatLanc(p => ({ ...p, tipo: e.target.value as CategoriaLancamento["tipo"] }))}>
                <option value="pagar">Somente Contas a Pagar (CP)</option>
                <option value="receber">Somente Contas a Receber (CR)</option>
                <option value="ambos">CP e CR</option>
              </SelectField>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 20 }}>
            <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalCatLanc(false); setErroModal(""); }}>Cancelar</OperationalButton>
            {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
            <OperationalButton data-arato-button="primary" style={{ ...btnV, opacity: salvando ? 0.5 : 1 }} disabled={salvando}
              onClick={async () => {
                if (!fCatLanc.nome.trim()) { setErroModal("Preencha: Nome"); return; }
                setErroModal("");
                setSalvando(true);
                try {
                  if (editCatLanc) {
                    await atualizarCategoriaLancamento(editCatLanc.id, fCatLanc);
                    setCategoriasLanc(x => x.map(r => r.id === editCatLanc.id ? { ...r, ...fCatLanc } : r));
                  } else {
                    const n = await criarCategoriaLancamento({ fazenda_id: (fazIdEff)!, ...fCatLanc });
                    setCategoriasLanc(x => [...x, n]);
                  }
                  setModalCatLanc(false);
                } catch (e: unknown) { setErro((e as {message?:string})?.message || JSON.stringify(e)); }
                finally { setSalvando(false); }
              }}>
              {salvando ? "Salvando…" : "Salvar"}
            </OperationalButton>
          </div>
        </Modal>
      )}

      {/* ══ Modal Operações Gerenciais / Plano de Contas ══ */}
      {modalOpGer && (
        <Modal titulo={editOpGer ? "Editar Operação Gerencial" : "Nova Operação Gerencial"} onClose={() => setModalOpGer(false)} width={820}>

          {/* Cabeçalho fixo — campos sempre visíveis */}
          <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 12, marginBottom: 10 }}>
            <div>
              <label data-arato-label="true" style={lbl}>Operação Pai (hierarquia)</label>
              <SelectField style={inp} value={fOG.parent_id} onChange={e => setFOG(p => ({ ...p, parent_id: e.target.value }))}>
                <option value="">— Nível raiz (sem pai) —</option>
                {opGers
                  .filter(o => !editOpGer || o.id !== editOpGer.id)
                  .sort((a, b) => a.classificacao.localeCompare(b.classificacao))
                  .map(o => <option key={o.id} value={o.id}>{o.classificacao} — {o.descricao}</option>)
                }
              </SelectField>
            </div>
            <div>
              <label data-arato-label="true" style={lbl}>Descrição *</label>
              <input style={inp} placeholder="Ex: Compra de Defensivos" value={fOG.descricao}
                onChange={e => setFOG(p => ({ ...p, descricao: e.target.value }))} />
            </div>
          </div>
          <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "140px 1fr 160px 200px", gap: 12, marginBottom: 14 }}>
            <div>
              <label data-arato-label="true" style={lbl}>Classificação *</label>
              <input style={{ ...inp, fontFamily: "monospace" }} placeholder="1.01.001" value={fOG.classificacao}
                onChange={e => setFOG(p => ({ ...p, classificacao: e.target.value }))} />
            </div>
            <div style={{ display: "flex", gap: 14, alignItems: "flex-end", paddingBottom: 2 }}>
              <label data-arato-label="true" style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 6 }}>Tipo</label>
              {(["receita","despesa"] as const).map(t => (
                <label data-arato-label="true" key={t} style={{ display: "flex", alignItems: "center", gap: 5, cursor: "pointer", fontSize: 13 }}>
                  <input type="radio" checked={fOG.tipo === t} onChange={() => setFOG(p => ({ ...p, tipo: t }))} />
                  {t === "receita" ? "Receita" : "Despesa"}
                </label>
              ))}
            </div>
            <div>
              <label data-arato-label="true" style={lbl}>Tipo Doc. LCDPR</label>
              <SelectField style={inp} value={fOG.tipo_lcdpr} onChange={e => setFOG(p => ({ ...p, tipo_lcdpr: e.target.value }))}>
                <option value="">— Nenhum —</option>
                <option value="1">1 — Nota Fiscal</option>
                <option value="2">2 — Recibo</option>
                <option value="3">3 — Folha de Pagamento</option>
                <option value="4">4 — Pró-Labore</option>
                <option value="5">5 — Outros</option>
              </SelectField>
            </div>
            <div style={{ display: "flex", gap: 16, alignItems: "flex-end", paddingBottom: 6 }}>
              {([
                { key: "inativo",             label: "Inativo"             },
                { key: "informa_complemento", label: "Inf. Complemento"   },
              ] as { key: keyof typeof fOG; label: string }[]).map(({ key, label }) => (
                <label data-arato-label="true" key={key} style={{ display: "flex", alignItems: "center", gap: 5, cursor: "pointer", fontSize: 12 }}>
                  <input type="checkbox" checked={!!fOG[key]} onChange={e => setFOG(p => ({ ...p, [key]: e.target.checked }))} />
                  {label}
                </label>
              ))}
            </div>
          </div>

          {/* Sub-abas */}
          <div data-arato-tabs="true" style={{ display: "flex", gap: 0, borderBottom: "0.5px solid var(--border-table)", marginBottom: 16 }}>
            {([
              { key: "principal",     label: "Principal"         },
              { key: "estoque",       label: "Estoque"           },
              { key: "fiscal",        label: "Fiscal"            },
              { key: "financeiro",    label: "Financeiro/Custos" },
              { key: "contabilidade", label: "Contabilidade"     },
              { key: "cfop",          label: "Histórico Fiscal"  },
            ] as { key: typeof abaOpGer; label: string }[]).map(a => (
              <OperationalButton data-arato-tab-active={abaOpGer === (a.key)} data-arato-tab="true" data-arato-button="toggle" key={a.key} onClick={() => {
                setAbaOpGer(a.key);
                if (a.key === "cfop" && editOpGer && cfopsOp.length === 0 && !loadingCfops) {
                  setLoadingCfops(true);
                  import("../../lib/db").then(m => m.listarCfopsPorOperacao(editOpGer.id))
                    .then(d => { setCfopsOp(d); setLoadingCfops(false); })
                    .catch(() => setLoadingCfops(false));
                }
              }} style={{
                padding: "7px 18px", border: "none", cursor: "pointer", fontSize: 13, background: "transparent",
                borderBottom: abaOpGer === a.key ? "2px solid #2A2A2A" : "2px solid transparent",
                color: abaOpGer === a.key ? "#2A2A2A" : "var(--text-2)",
                fontWeight: abaOpGer === a.key ? 600 : 400,
              }}>{a.label}</OperationalButton>
            ))}
          </div>

          {/* ── Aba Principal ── */}
          {abaOpGer === "principal" && (
            <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 600, color: "#111111", marginBottom: 8, textTransform: "uppercase" }}>Lançamentos nas Telas</div>
                {/* Documentos de entrada (Seção 455). NF de Produtos acompanha a marca antiga "Notas Fiscais" (Pedido de Compra e classificador). */}
                {bancoTemMarcasPorDocumento(opGers) && (
                  <div style={{ border: "0.5px solid var(--border)", borderRadius: 8, padding: "6px 10px 0", marginBottom: 8 }}>
                    <div style={{ fontSize: 10, fontWeight: 600, color: "var(--text-3)", marginBottom: 6, textTransform: "uppercase" }}>Documentos de entrada</div>
                    {([
                      { key: "permite_nf_produtos", label: "NF de Produtos" },
                      { key: "permite_nfs",         label: "NF de Serviços (NFS-e)" },
                      { key: "permite_cte",         label: "CT-e (Frete)" },
                    ] as const).map(({ key, label }) => (
                      <label data-arato-label="true" key={key} style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 7, cursor: "pointer", fontSize: 13 }}>
                        <input type="checkbox" checked={!!fOG[key]} onChange={e => { const v = e.target.checked; setFOG(p => ({ ...p, [key]: v, ...(key === "permite_nf_produtos" ? { permite_notas_fiscais: v } : {}) })); }} />
                        {label}
                      </label>
                    ))}
                  </div>
                )}
                {([
                  ...(bancoTemMarcasPorDocumento(opGers) ? [] : [{ key: "permite_notas_fiscais" as keyof typeof fOG, label: "Notas Fiscais" }]),
                  { key: "permite_cp_cr",              label: "Contas a Pagar/Receber" },
                  { key: "permite_adiantamentos",      label: "Adiantamentos"          },
                  { key: "permite_tesouraria",         label: "Tesouraria"             },
                  { key: "permite_baixas",             label: "Baixas"                 },
                  { key: "permite_custo_produto",      label: "Custo de Produto"       },
                  { key: "permite_contrato_financeiro",label: "Contrato Financeiro"    },
                ] as { key: keyof typeof fOG; label: string }[]).map(({ key, label }) => (
                  <label data-arato-label="true" key={key} style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 7, cursor: "pointer", fontSize: 13 }}>
                    <input type="checkbox" checked={!!fOG[key]} onChange={e => setFOG(p => ({ ...p, [key]: e.target.checked }))} />
                    {label}
                  </label>
                ))}
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 600, color: "#111111", marginBottom: 8, textTransform: "uppercase" }}>Lançamentos Específicos</div>
                {([
                  { key: "permite_estoque",          label: "Estoque"                               },
                  { key: "permite_pedidos_venda",    label: "Pedidos de Venda"                      },
                  { key: "permite_manutencao",       label: "Manutenção e Reparos"                  },
                  { key: "marcar_fiscal_padrao",     label: "Marcar como Fiscal por Padrão"         },
                  { key: "permite_energia_eletrica", label: "Importação de Energia Elétrica"        },
                ] as { key: keyof typeof fOG; label: string }[]).map(({ key, label }) => (
                  <label data-arato-label="true" key={key} style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 7, cursor: "pointer", fontSize: 13 }}>
                    <input type="checkbox" checked={!!fOG[key]} onChange={e => setFOG(p => ({ ...p, [key]: e.target.checked }))} />
                    {label}
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* ── Aba Estoque ── */}
          {abaOpGer === "estoque" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 600, color: "#111111", marginBottom: 8, textTransform: "uppercase" }}>Operação de Estoque</div>
                <div style={{ display: "flex", gap: 24 }}>
                  {(["entrada","saida","neutra"] as const).map(v => (
                    <label data-arato-label="true" key={v} style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: 13 }}>
                      <input type="radio" checked={fOG.operacao_estoque === v} onChange={() => setFOG(p => ({ ...p, operacao_estoque: v }))} />
                      {v === "entrada" ? "Entrada" : v === "saida" ? "Saída" : "Neutra"}
                    </label>
                  ))}
                  <label data-arato-label="true" style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: 13 }}>
                    <input type="radio" checked={!fOG.operacao_estoque} onChange={() => setFOG(p => ({ ...p, operacao_estoque: "" }))} />
                    Não Aplica
                  </label>
                </div>
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 600, color: "#111111", marginBottom: 8, textTransform: "uppercase" }}>Tipo de Custo no Estoque</div>
                <div style={{ display: "flex", gap: 24 }}>
                  {(["gasto","ajuste","contrato","nenhum"] as const).map(v => (
                    <label data-arato-label="true" key={v} style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: 13 }}>
                      <input type="radio" checked={fOG.tipo_custo_estoque === v} onChange={() => setFOG(p => ({ ...p, tipo_custo_estoque: v }))} />
                      {v.charAt(0).toUpperCase() + v.slice(1)}
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ── Aba Fiscal ── */}
          {abaOpGer === "fiscal" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div>
                  <label data-arato-label="true" style={lbl}>OBS Legal (texto padrão na NF-e)</label>
                  <input style={inp} placeholder="Texto que aparece no campo infCpl da NF-e" value={fOG.obs_legal}
                    onChange={e => setFOG(p => ({ ...p, obs_legal: e.target.value }))} />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Natureza da Receita</label>
                  <input style={inp} value={fOG.natureza_receita}
                    onChange={e => setFOG(p => ({ ...p, natureza_receita: e.target.value }))} />
                </div>
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 600, color: "#111111", marginBottom: 10, textTransform: "uppercase" }}>Impostos / Retenções</div>
                <OperationalFilters data-arato-filters="true" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {[
                    { key: "icms",         label: "ICMS"         },
                    { key: "funrural",     label: "FUNRURAL"     },
                    { key: "fethab1",      label: "FETHAB 1"     },
                    { key: "fethab2",      label: "FETHAB 2"     },
                    { key: "iagro",        label: "IAGRO"        },
                    { key: "senar",        label: "SENAR"        },
                    { key: "cbs",          label: "CBS"          },
                    { key: "ibs_estadual", label: "IBS Estadual" },
                  ].map(({ key, label }) => (
                    <label data-arato-label="true" key={key} style={{
                      display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: 13,
                      padding: "6px 12px", border: "0.5px solid var(--border-table)", borderRadius: 6,
                      background: fOG.impostos.includes(key) ? "#E8E8E8" : "var(--bg-card)",
                    }}>
                      <input type="checkbox" checked={fOG.impostos.includes(key)}
                        onChange={e => setFOG(p => ({
                          ...p, impostos: e.target.checked ? [...p.impostos, key] : p.impostos.filter(x => x !== key)
                        }))} />
                      {label}
                    </label>
                  ))}
                </OperationalFilters>
              </div>
            </div>
          )}

          {/* ── Aba Financeiro/Custos ── */}
          {abaOpGer === "financeiro" && (
            <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 600, color: "#111111", marginBottom: 8, textTransform: "uppercase" }}>Financeiro</div>
                {([
                  { key: "gerar_financeiro",           label: "Gerar Financeiro"                  },
                  { key: "gerar_financeiro_gerencial",  label: "Gerar Financeiro Gerencial"        },
                  { key: "valida_propriedade",         label: "Valida Propriedade no Lançamento"  },
                ] as { key: keyof typeof fOG; label: string }[]).map(({ key, label }) => (
                  <label data-arato-label="true" key={key} style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 8, cursor: "pointer", fontSize: 13 }}>
                    <input type="checkbox" checked={!!fOG[key]} onChange={e => setFOG(p => ({ ...p, [key]: e.target.checked }))} />
                    {label}
                  </label>
                ))}
                <div style={{ fontSize: 11, fontWeight: 600, color: "#111111", marginBottom: 8, marginTop: 16, textTransform: "uppercase" }}>Custos</div>
                {([
                  { key: "custo_absorcao",          label: "Custo por Absorção"            },
                  { key: "custo_abc",               label: "Custo ABC"                     },
                  { key: "atualizar_custo_estoque", label: "Atualizar Custo do Estoque"    },
                ] as { key: keyof typeof fOG; label: string }[]).map(({ key, label }) => (
                  <label data-arato-label="true" key={key} style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 8, cursor: "pointer", fontSize: 13 }}>
                    <input type="checkbox" checked={!!fOG[key]} onChange={e => setFOG(p => ({ ...p, [key]: e.target.checked }))} />
                    {label}
                  </label>
                ))}
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 600, color: "#111111", marginBottom: 8, textTransform: "uppercase" }}>Patrimonial</div>
                {([
                  { key: "manutencao_reparos", label: "Manutenção e Reparos" },
                  { key: "gerar_depreciacao",  label: "Gerar Depreciação"    },
                ] as { key: keyof typeof fOG; label: string }[]).map(({ key, label }) => (
                  <label data-arato-label="true" key={key} style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 8, cursor: "pointer", fontSize: 13 }}>
                    <input type="checkbox" checked={!!fOG[key]} onChange={e => setFOG(p => ({ ...p, [key]: e.target.checked }))} />
                    {label}
                  </label>
                ))}
                <div style={{ fontSize: 11, color: "var(--text-3)", marginTop: 12, fontStyle: "italic" }}>
                  Tipo de Fórmula e Modelo Contábil → aba Contabilidade
                </div>
              </div>
            </div>
          )}

          {/* ── Aba Contabilidade ── */}
          {abaOpGer === "contabilidade" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                <div>
                  <label data-arato-label="true" style={lbl}>Conta Contábil — Débito</label>
                  <SelectField style={{ ...inp, fontFamily: "monospace" }} value={fOG.conta_debito}
                    onChange={e => setFOG(p => ({ ...p, conta_debito: e.target.value }))}>
                    <option value="">— Selecione a conta de débito —</option>
                    {planoContasDB.map(c => {
                      const d = c.codigo ? c.codigo.split('.').length - 1 : 0;
                      return (
                        <option key={c.codigo} value={c.codigo}
                          style={{ paddingLeft: d * 12, fontWeight: d <= 1 ? 600 : 400 }}>
                          {"\u00A0".repeat(d * 3)}{labelConta(c)}
                        </option>
                      );
                    })}
                  </SelectField>
                  <div style={{ fontSize: 11, color: "var(--text-3)", marginTop: 4 }}>Conta de débito no razão contábil</div>
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Conta Contábil — Crédito</label>
                  <SelectField style={{ ...inp, fontFamily: "monospace" }} value={fOG.conta_credito}
                    onChange={e => setFOG(p => ({ ...p, conta_credito: e.target.value }))}>
                    <option value="">— Selecione a conta de crédito —</option>
                    {planoContasDB.map(c => {
                      const d = c.codigo ? c.codigo.split('.').length - 1 : 0;
                      return (
                        <option key={c.codigo} value={c.codigo}
                          style={{ paddingLeft: d * 12, fontWeight: d <= 1 ? 600 : 400 }}>
                          {"\u00A0".repeat(d * 3)}{labelConta(c)}
                        </option>
                      );
                    })}
                  </SelectField>
                  <div style={{ fontSize: 11, color: "var(--text-3)", marginTop: 4 }}>Conta de crédito no razão contábil</div>
                </div>
              </div>
              <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                <div>
                  <label data-arato-label="true" style={lbl}>Tipo de Fórmula</label>
                  <SelectField style={inp} value={fOG.tipo_formula} onChange={e => setFOG(p => ({ ...p, tipo_formula: e.target.value as OperacaoGerencial["tipo_formula"] | "" }))}>
                    <option value="">— Nenhuma —</option>
                    <option value="baixas">Baixas</option>
                    <option value="tesouraria">Tesouraria</option>
                    <option value="adiantamentos">Adiantamentos</option>
                  </SelectField>
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Modelo Contábil</label>
                  <input style={inp} placeholder="Código do modelo de lançamento contábil" value={fOG.modelo_contabil}
                    onChange={e => setFOG(p => ({ ...p, modelo_contabil: e.target.value }))} />
                </div>
              </div>
              <div style={{ padding: "12px 16px", background: "var(--bg-card)", borderRadius: 8, border: "0.5px solid var(--border-table)" }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: "#111111", marginBottom: 6 }}>COMO FUNCIONA</div>
                <div style={{ fontSize: 12, color: "var(--text-2)", lineHeight: 1.6 }}>
                  Ao lançar uma despesa ou receita nesta operação, o sistema gera automaticamente a partida contábil:<br />
                  <strong>Débito</strong> na conta informada acima → <strong>Crédito</strong> na contra-partida.<br />
                  Deixe em branco se a operação não gera lançamento contábil automático.
                </div>
              </div>
            </div>
          )}

          {/* ── Aba Histórico Fiscal (CFOPs) ── */}
          {abaOpGer === "cfop" && (
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <div style={{ fontSize: 12, color: "var(--text-2)" }}>CFOPs e CSTs PIS/COFINS válidos para esta operação</div>
                {editOpGer && (
                  <OperationalButton data-arato-button="primary" style={{ ...btnV, fontSize: 12, padding: "6px 14px" }} onClick={() => {
                    setFCfop({ cfop: "", descricao_cfop: "", cst_pis: "08", cst_cofins: "08", tipo_pessoa: "Indiferente", ncm: "", fins_exportacao: false, compoe_faturamento: true });
                    setModalCfop(true);
                  }}>+ Adicionar CFOP</OperationalButton>
                )}
              </div>
              {!editOpGer && <div style={{ padding: 16, background: "#FBF3E0", borderRadius: 8, color: "#7A5A10", fontSize: 12 }}>Salve a operação primeiro para adicionar CFOPs.</div>}
              {loadingCfops && <div style={{ textAlign: "center", padding: 20, color: "var(--text-3)" }}>Carregando…</div>}
              {!loadingCfops && cfopsOp.length === 0 && editOpGer && <div style={{ textAlign: "center", padding: 20, color: "var(--text-3)", fontSize: 12 }}>Nenhum CFOP cadastrado. Adicione para habilitar preenchimento automático nas NFs.</div>}
              {cfopsOp.length > 0 && (
                <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                  <thead>
                    <tr style={{ background: "var(--bg-card)", borderBottom: "0.5px solid var(--border-table)" }}>
                      {["CFOP","Descrição","CST PIS","CST COFINS","Tipo Pessoa","Fins Exp.","Comp. Fat.",""].map(h => (
                        <th key={h} style={{ padding: "8px 10px", textAlign: "left", fontSize: 11, color: "var(--text-2)", fontWeight: 600 }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {cfopsOp.map((c, i) => (
                      <tr key={c.id} style={{ borderBottom: "0.5px solid #F0F0F0" }}>
                        <td style={{ padding: "7px 10px", fontFamily: "monospace", fontWeight: 600 }}>{c.cfop}</td>
                        <td style={{ padding: "7px 10px", maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.descricao_cfop ?? "—"}</td>
                        <td style={{ padding: "7px 10px", textAlign: "center" }}>{c.cst_pis ?? "—"}</td>
                        <td style={{ padding: "7px 10px", textAlign: "center" }}>{c.cst_cofins ?? "—"}</td>
                        <td style={{ padding: "7px 10px" }}>{c.tipo_pessoa ?? "Indiferente"}</td>
                        <td style={{ padding: "7px 10px", textAlign: "center" }}>{c.fins_exportacao ? "Sim" : "Não"}</td>
                        <td style={{ padding: "7px 10px", textAlign: "center" }}>{c.compoe_faturamento ? "Sim" : "Não"}</td>
                        <td style={{ padding: "7px 10px" }}>
                          <OperationalButton data-arato-button="danger" style={btnX} onClick={() => {
                            if (!confirm("Remover este CFOP?")) return;
                            import("../../lib/db").then(m => m.excluirCfopFiscal(c.id))
                              .then(() => setCfopsOp(x => x.filter(r => r.id !== c.id)));
                          }}>✕</OperationalButton>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </OperationalGrid>
              )}
              {/* Campo Tesouraria na mesma aba */}
              <div style={{ marginTop: 16, borderTop: "0.5px solid var(--border-table)", paddingTop: 14 }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: "#111111", marginBottom: 10 }}>HISTÓRICO TESOURARIA</div>
                <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "160px 1fr", gap: 12 }}>
                  <div>
                    <label data-arato-label="true" style={lbl}>ID Tesouraria</label>
                    <SelectField style={inp} value={String(fOG.historico_tesouraria_id ?? "")}
                      onChange={e => {
                        const id = e.target.value;
                        const nomes: Record<string,string> = { "1": "PAGAMENTO CONTAS", "2": "COMPENSAÇÃO CHEQUE PRÓPRIO", "3": "RECEBIMENTO CONTAS", "4": "DEPÓSITO BANCÁRIO", "345": "TRANSF. VALORES", "386": "IMPLANTAÇÃO DE SALDO D", "387": "IMPLANTAÇÃO DE SALDO C" };
                        setFOG(p => ({ ...p, historico_tesouraria_id: id ? Number(id) : "", historico_tesouraria_nome: nomes[id] ?? "" }));
                      }}>
                      <option value="">— Nenhum —</option>
                      <option value="1">1 — PAGAMENTO CONTAS</option>
                      <option value="2">2 — COMPENSAÇÃO CHEQUE PRÓPRIO</option>
                      <option value="3">3 — RECEBIMENTO CONTAS</option>
                      <option value="4">4 — DEPÓSITO BANCÁRIO</option>
                      <option value="345">345 — TRANSF. VALORES</option>
                      <option value="386">386 — IMPLANTAÇÃO DE SALDO D</option>
                      <option value="387">387 — IMPLANTAÇÃO DE SALDO C</option>
                    </SelectField>
                  </div>
                  <div>
                    <label data-arato-label="true" style={lbl}>Nome Histórico</label>
                    <input style={inp} readOnly value={fOG.historico_tesouraria_nome} placeholder="Preenchido automaticamente" />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── Modal CFOP ── */}
          {modalCfop && editOpGer && (
            <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "#00000060", zIndex:2000, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <div data-arato-dialog="page" style={{ background: "var(--bg-card)", borderRadius: 12, padding: 24, width: 520, boxShadow: "0 8px 32px #0003" }}>
                <div data-arato-dialog-body="true" style={{ fontWeight: 600, fontSize: 15, marginBottom: 16 }}>Adicionar CFOP — {fOG.classificacao} {fOG.descricao}</div>
                <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 12, marginBottom: 12 }}>
                  <div data-arato-dialog-body="true">
                    <label data-arato-label="true" style={lbl}>CFOP *</label>
                    <input style={{ ...inp, fontFamily: "monospace" }} maxLength={4} placeholder="5101"
                      value={fCfop.cfop} onChange={e => setFCfop(p => ({ ...p, cfop: e.target.value.replace(/\D/g, "") }))} />
                  </div>
                  <div data-arato-dialog-body="true">
                    <label data-arato-label="true" style={lbl}>Descrição CFOP</label>
                    <input style={inp} placeholder="Ex: VENDA DE PRODUÇÃO DO ESTABELECIMENTO"
                      value={fCfop.descricao_cfop} onChange={e => setFCfop(p => ({ ...p, descricao_cfop: e.target.value }))} />
                  </div>
                </div>
                <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, marginBottom: 12 }}>
                  <div data-arato-dialog-body="true">
                    <label data-arato-label="true" style={lbl}>CST PIS</label>
                    <SelectField style={inp} value={fCfop.cst_pis} onChange={e => setFCfop(p => ({ ...p, cst_pis: e.target.value }))}>
                      <option value="07">07 — Isenta</option>
                      <option value="08">08 — Sem incidência</option>
                      <option value="49">49 — Outras saídas</option>
                      <option value="50">50 — Com crédito básico</option>
                      <option value="70">70 — Aquisição suspenção</option>
                      <option value="99">99 — Outras operações</option>
                    </SelectField>
                  </div>
                  <div data-arato-dialog-body="true">
                    <label data-arato-label="true" style={lbl}>CST COFINS</label>
                    <SelectField style={inp} value={fCfop.cst_cofins} onChange={e => setFCfop(p => ({ ...p, cst_cofins: e.target.value }))}>
                      <option value="07">07 — Isenta</option>
                      <option value="08">08 — Sem incidência</option>
                      <option value="49">49 — Outras saídas</option>
                      <option value="50">50 — Com crédito básico</option>
                      <option value="70">70 — Aquisição suspenção</option>
                      <option value="99">99 — Outras operações</option>
                    </SelectField>
                  </div>
                  <div data-arato-dialog-body="true">
                    <label data-arato-label="true" style={lbl}>Tipo Pessoa</label>
                    <SelectField style={inp} value={fCfop.tipo_pessoa} onChange={e => setFCfop(p => ({ ...p, tipo_pessoa: e.target.value }))}>
                      <option value="Indiferente">Indiferente</option>
                      <option value="PF">PF</option>
                      <option value="PJ">PJ</option>
                    </SelectField>
                  </div>
                </div>
                <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 16 }}>
                  <div data-arato-dialog-body="true">
                    <label data-arato-label="true" style={lbl}>NCM (opcional)</label>
                    <input style={inp} placeholder="Ex: 12019000" value={fCfop.ncm}
                      onChange={e => setFCfop(p => ({ ...p, ncm: e.target.value }))} />
                  </div>
                  <div data-arato-dialog-body="true" style={{ display: "flex", gap: 20, alignItems: "flex-end", paddingBottom: 4 }}>
                    <label data-arato-label="true" style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}>
                      <input type="checkbox" checked={fCfop.fins_exportacao} onChange={e => setFCfop(p => ({ ...p, fins_exportacao: e.target.checked }))} />
                      Fins Exportação
                    </label>
                    <label data-arato-label="true" style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}>
                      <input type="checkbox" checked={fCfop.compoe_faturamento} onChange={e => setFCfop(p => ({ ...p, compoe_faturamento: e.target.checked }))} />
                      Compõe Faturamento
                    </label>
                  </div>
                </div>
                <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                  <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalCfop(false); setErroModal(""); }}>Cancelar</OperationalButton>
                  {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
                  <OperationalButton data-arato-button="primary" style={btnV} disabled={false} onClick={async () => {
                    if (!fCfop.cfop) { setErroModal("Preencha: CFOP"); return; }
                    setErroModal("");
                    if (!fazendaId) return;
                    const novo = await import("../../lib/db").then(m => m.salvarCfopFiscal({
                      operacao_gerencial_id: editOpGer.id,
                      fazenda_id: fazendaId,
                      cfop: fCfop.cfop,
                      descricao_cfop: fCfop.descricao_cfop || undefined,
                      cst_pis: fCfop.cst_pis || undefined,
                      cst_cofins: fCfop.cst_cofins || undefined,
                      tipo_pessoa: fCfop.tipo_pessoa,
                      ncm: fCfop.ncm || undefined,
                      fins_exportacao: fCfop.fins_exportacao,
                      compoe_faturamento: fCfop.compoe_faturamento,
                      ativo: true,
                    }));
                    setCfopsOp(x => [...x, novo]);
                    setModalCfop(false);
                  }}>Salvar CFOP</OperationalButton>
                </div>
              </div>
            </div>
          )}

          {/* Footer */}
          {erroOpGer && (
            <div style={{ margin: "0 0 10px", padding: "8px 14px", background: "#FCEBEB", border: "0.5px solid #E24B4A50", borderRadius: 8, color: "#791F1F", fontSize: 12 }}>
              {erroOpGer}
            </div>
          )}
          <div style={{ marginTop: 20, paddingTop: 14, borderTop: "0.5px solid var(--border-table)", display: "flex", gap: 8, justifyContent: "flex-end" }}>
            <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalOpGer(false); setErroOpGer(null); setErroModal(""); }}>Cancelar</OperationalButton>
            {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
            <OperationalButton data-arato-button="primary" style={btnV} disabled={salvando}
              onClick={async () => {
                const erros: string[] = [];
                if (!fOG.classificacao.trim()) erros.push("Classificação");
                if (!fOG.descricao.trim()) erros.push("Descrição");
                if (erros.length) { setErroModal(`Preencha: ${erros.join(", ")}`); return; }
                setErroModal("");
                setErroOpGer(null);
                await salvar(async () => {
                  const payload: Omit<OperacaoGerencial, "id" | "created_at"> = {
                    fazenda_id: (fazIdEff)!,
                    parent_id: fOG.parent_id || undefined,
                    classificacao: fOG.classificacao, descricao: fOG.descricao, tipo: fOG.tipo,
                    tipo_lcdpr: fOG.tipo_lcdpr || undefined,
                    inativo: fOG.inativo, informa_complemento: fOG.informa_complemento,
                    permite_notas_fiscais: fOG.permite_notas_fiscais,
                    // Marcas por documento só depois da Seção 455 (antes a coluna não existe e a gravação falharia)
                    ...(bancoTemMarcasPorDocumento(opGers) ? { permite_nf_produtos: fOG.permite_nf_produtos, permite_nfs: fOG.permite_nfs, permite_cte: fOG.permite_cte } : {}),
                    permite_cp_cr: fOG.permite_cp_cr,
                    permite_adiantamentos: fOG.permite_adiantamentos,
                    permite_tesouraria: fOG.permite_tesouraria,
                    permite_baixas: fOG.permite_baixas,
                    permite_custo_produto: fOG.permite_custo_produto,
                    permite_contrato_financeiro: fOG.permite_contrato_financeiro,
                    permite_estoque: fOG.permite_estoque,
                    permite_pedidos_venda: fOG.permite_pedidos_venda,
                    permite_manutencao: fOG.permite_manutencao,
                    marcar_fiscal_padrao: fOG.marcar_fiscal_padrao,
                    permite_energia_eletrica: fOG.permite_energia_eletrica,
                    operacao_estoque: fOG.operacao_estoque || undefined,
                    tipo_custo_estoque: fOG.tipo_custo_estoque,
                    obs_legal: fOG.obs_legal || undefined,
                    natureza_receita: fOG.natureza_receita || undefined,
                    impostos: fOG.impostos.length > 0 ? fOG.impostos : undefined,
                    gerar_financeiro: fOG.gerar_financeiro,
                    gerar_financeiro_gerencial: fOG.gerar_financeiro_gerencial,
                    valida_propriedade: fOG.valida_propriedade,
                    custo_absorcao: fOG.custo_absorcao,
                    custo_abc: fOG.custo_abc,
                    atualizar_custo_estoque: fOG.atualizar_custo_estoque,
                    manutencao_reparos: fOG.manutencao_reparos,
                    gerar_depreciacao: fOG.gerar_depreciacao,
                    tipo_formula: fOG.tipo_formula || undefined,
                    modelo_contabil: fOG.modelo_contabil || undefined,
                    conta_debito: fOG.conta_debito || undefined,
                    conta_credito: fOG.conta_credito || undefined,
                    historico_tesouraria_id: fOG.historico_tesouraria_id !== "" ? Number(fOG.historico_tesouraria_id) : undefined,
                    historico_tesouraria_nome: fOG.historico_tesouraria_nome || undefined,
                  };
                  if (editOpGer) {
                    await atualizarOperacaoGerencial(editOpGer.id, payload);
                    setOpGers(x => x.map(r => r.id === editOpGer.id ? { ...r, ...payload } : r));
                  } else {
                    const n = await criarOperacaoGerencial(payload);
                    setOpGers(x => [...x, n]);
                  }
                  setErroOpGer(null);
                  setModalOpGer(false);
                }).catch((e: unknown) => {
                  const msg = (e instanceof Error ? e.message : String(e)) ?? "Erro ao salvar";
                  setErroOpGer(msg);
                });
              }}>{salvando ? "Salvando…" : "Salvar Operação"}</OperationalButton>
          </div>
        </Modal>
      )}

      {/* Modal Forma de Pagamento */}
      {modalFP && (
        <Modal titulo={editFP ? "Editar Forma de Pagamento" : "Nova Forma de Pagamento"} onClose={() => setModalFP(false)}>
          <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
            <div style={{ gridColumn: "1/-1" }}>
              <label data-arato-label="true" style={lbl}>Nome *</label>
              <input style={inp} placeholder="Ex: 30/60/90 dias" value={fFP.nome} onChange={e => setFFP(p => ({ ...p, nome: e.target.value }))} />
            </div>
            <div>
              <label data-arato-label="true" style={lbl}>Nº de Parcelas</label>
              <InputNumerico style={inp} decimais={0} min="1" placeholder="Ex: 3" value={fFP.parcelas} onChange={v => setFFP(p => ({ ...p, parcelas: v }))} />
            </div>
            <div>
              <label data-arato-label="true" style={lbl}>Intervalo (dias)</label>
              <input style={inp} placeholder="Ex: 30/60/90" value={fFP.dias} onChange={e => setFFP(p => ({ ...p, dias: e.target.value }))} />
            </div>
            <div style={{ gridColumn: "1/-1" }}>
              <label data-arato-label="true" style={lbl}>Descrição</label>
              <input style={inp} value={fFP.descricao} onChange={e => setFFP(p => ({ ...p, descricao: e.target.value }))} />
            </div>
            {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6, gridColumn: "1/-1" }}>{erroModal}</div>}
            <OperationalButton data-arato-button="primary" style={{ ...btnV, gridColumn: "1/-1" }} disabled={salvando} onClick={async () => {
              if (!fFP.nome.trim()) { setErroModal("Preencha: Nome"); return; }
              setErroModal("");
              await salvar(async () => {
                const payload = {
                  nome: fFP.nome, descricao: fFP.descricao || undefined,
                  parcelas: fFP.parcelas ? parseInt(fFP.parcelas) : undefined,
                  dias: fFP.dias || undefined,
                };
                if (editFP) {
                  await atualizarFormaPagamento(editFP.id, payload);
                  setFormasPagamento(x => x.map(r => r.id === editFP.id ? { ...r, ...payload } : r));
                } else {
                  const n = await criarFormaPagamento({ fazenda_id: (fazIdEff)!, ...payload });
                  setFormasPagamento(x => [...x, n]);
                }
                setModalFP(false);
              });
            }}>{salvando ? "Salvando…" : "Salvar"}</OperationalButton>
          </div>
        </Modal>
      )}

      {/* Modal Depósito */}
      {modalDep && (
        <Modal titulo={editDep ? "Editar Depósito" : "Novo Depósito"} onClose={() => setModalDep(false)}>
          <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
            <div style={{ gridColumn: "1/-1" }}>
              <label data-arato-label="true" style={lbl}>Fazenda *</label>
              <SelectBusca style={inp} value={fDep.fazenda_id} onChange={v => setFDep(p => ({ ...p, fazenda_id: v }))}
                placeholder="— Selecione a fazenda —" options={fazendas.map(f => ({ value: f.id!, label: f.nome }))} />
            </div>
            <div style={{ gridColumn: "1/-1" }}><label data-arato-label="true" style={lbl}>Nome *</label><input style={inp} placeholder="Ex: Armazém 1 — Sede" value={fDep.nome} onChange={e => setFDep(p => ({ ...p, nome: e.target.value }))} /></div>
            <div>
              <label data-arato-label="true" style={lbl}>Tipo *</label>
              <SelectField style={inp} value={fDep.tipo} onChange={e => setFDep(p => ({ ...p, tipo: e.target.value as Deposito["tipo"] }))}>
                <option value="insumo_fazenda">Depósito de Insumo — Fazenda</option>
                <option value="armazem_fazenda">Armazém / Silo — Fazenda</option>
                <option value="almoxarifado">Almoxarifado — Fazenda</option>
                <option value="oficina">Oficina — Fazenda</option>
                <option value="terceiro">Depósito de Terceiros (legado)</option>
                <option value="armazem_terceiro">Armazém / Silo Terceiros</option>
              </SelectField>
            </div>
            <div><label data-arato-label="true" style={lbl}>Capacidade (sacas)</label><InputNumerico style={inp} decimais={0} placeholder="Ex: 50000" value={fDep.capacidade_sc} onChange={v => setFDep(p => ({ ...p, capacidade_sc: v }))} /></div>
            {(fDep.tipo === "armazem_terceiro" || fDep.tipo === "terceiro") && (
              <div style={{ gridColumn: "1/-1" }}>
                <label data-arato-label="true" style={lbl}>Pessoa vinculada (armazém/cooperativa)</label>
                <SelectBusca style={inp} value={fDep.pessoa_id} onChange={v => setFDep(p => ({ ...p, pessoa_id: v }))}
                  placeholder="— sem vínculo —" options={pessoas.map(p => ({ value: p.id, label: p.nome }))} />
                <div style={{ fontSize: 11, color: "#666", marginTop: 4 }}>Vinculando a uma pessoa, o depósito aparece automaticamente ao selecioná-la no Romaneio de Entrada.</div>
              </div>
            )}
          </div>
          {/* Toggle Ativo */}
          <div style={{ marginTop: 8 }}>
            <label data-arato-label="true" style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={fDep.ativo}
                onChange={e => setFDep(p => ({ ...p, ativo: e.target.checked }))}
                style={{ width: 16, height: 16, accentColor: "#111111" }}
              />
              <span style={{ fontSize: 13, fontWeight: 600, color: fDep.ativo ? "#16A34A" : "#888" }}>
                {fDep.ativo ? "Depósito ativo — aparece nos seletores" : "Depósito inativo — oculto nos seletores"}
              </span>
            </label>
            {!fDep.ativo && <div style={{ fontSize: 11, color: "#888", marginTop: 4, marginLeft: 26 }}>Depósitos inativos não aparecem para seleção em Estoque, Insumos e outras telas, mas o histórico é preservado.</div>}
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 20 }}>
            <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalDep(false); setErroModal(""); }}>Cancelar</OperationalButton>
            {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
            <OperationalButton data-arato-button="primary" style={{ ...btnV, opacity: salvando ? 0.5 : 1 }} disabled={salvando} onClick={salvarDep}>{salvando ? "Salvando…" : "Salvar"}</OperationalButton>
          </div>
        </Modal>
      )}

      {/* Modal Funcionário — 4 abas */}
      {modalFunc && (() => {
        const sal   = Number(fFunc.salario_base) || 0;
        const comp  = Number(fFunc.complemento_salarial) || 0;
        const funrural = fFunc.usar_funrural;
        const encFgts    = sal * (Number(fFunc.fgts_pct) / 100);
        const encInss    = sal * (Number(fFunc.inss_empregador_pct) / 100);
        const encSat     = sal * (Number(fFunc.sat_rat_pct) / 100);
        const encSistS   = sal * (Number(fFunc.sistema_s_pct) / 100);
        const encProv13  = sal * (Number(fFunc.provisao_13_pct) / 100);
        const encProvFer = sal * (Number(fFunc.provisao_ferias_pct) / 100);
        const totalEncargos = encFgts + encInss + encSat + encSistS + encProv13 + encProvFer;
        const custoTotal = sal + totalEncargos;
        const R = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

        const hoje = new Date();
        const ferDisp = ferias.filter(f => f.status === "disponivel" || f.status === "vencido").length;

        return (
          <Modal titulo={editFunc ? `Funcionário — ${editFunc.nome}` : "Novo Funcionário"} onClose={() => setModalFunc(false)} width={920}>
            {/* Tabs */}
            <div data-arato-tabs="true" style={{ display: "flex", borderBottom: "0.5px solid var(--border-row)", marginBottom: 20, gap: 0 }}>
              {((["dados","remuneracao","premiacoes","ferias", ...(editFunc ? ["rescisao"] : [])]) as ("dados"|"remuneracao"|"premiacoes"|"ferias"|"rescisao")[]).map(t => {
                const labels: Record<string, string> = { dados: "Dados Pessoais", remuneracao: "Remuneração", premiacoes: `Premiações (${premiacoes.length})`, ferias: `Férias${ferDisp > 0 ? ` ⚠ ${ferDisp}` : ""}`, rescisao: editFunc?.ativo === false ? "Rescisão ✓" : "Rescisão" };
                return (
                  <OperationalButton data-arato-tab-active={abaFunc === (t)} data-arato-tab="true" data-arato-button="toggle" key={t} onClick={() => setAbaFunc(t)} style={{ padding: "8px 18px", fontSize: 12, fontWeight: abaFunc === t ? 700 : 400, color: abaFunc === t ? "#111111" : "#666", background: "none", border: "none", borderBottom: abaFunc === t ? "2px solid #111111" : "2px solid transparent", cursor: "pointer", whiteSpace: "nowrap" }}>
                    {labels[t]}
                  </OperationalButton>
                );
              })}
            </div>

            {/* ABA DADOS */}
            {abaFunc === "dados" && (
              <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14 }}>
                <div style={{ gridColumn: "1/-1" }}><label data-arato-label="true" style={lbl}>Nome completo *</label><input style={inp} value={fFunc.nome} onChange={e => setFFunc(p => ({ ...p, nome: e.target.value }))} /></div>
                <div><label data-arato-label="true" style={lbl}>CPF</label><input style={inp} value={fFunc.cpf} onChange={e => setFFunc(p => ({ ...p, cpf: maskCpfCnpj(e.target.value, "pf") }))} placeholder="000.000.000-00" /></div>
                <div><label data-arato-label="true" style={lbl}>RG</label><input style={inp} value={fFunc.rg} onChange={e => setFFunc(p => ({ ...p, rg: e.target.value }))} placeholder="00.000.000-0" /></div>
                <div><label data-arato-label="true" style={lbl}>Data de nascimento</label><InputData style={inp} type="date" value={fFunc.data_nascimento} onChange={e => setFFunc(p => ({ ...p, data_nascimento: e.target.value }))} /></div>
                <div><label data-arato-label="true" style={lbl}>PIS / NIS</label><input style={inp} value={fFunc.pis_nis} onChange={e => setFFunc(p => ({ ...p, pis_nis: e.target.value }))} placeholder="000.00000.00-0" /></div>
                <div><label data-arato-label="true" style={lbl}>CTPS Número</label><input style={inp} value={fFunc.ctps_numero} onChange={e => setFFunc(p => ({ ...p, ctps_numero: e.target.value }))} /></div>
                <div><label data-arato-label="true" style={lbl}>CTPS Série</label><input style={inp} value={fFunc.ctps_serie} onChange={e => setFFunc(p => ({ ...p, ctps_serie: e.target.value }))} /></div>
                <div><label data-arato-label="true" style={lbl}>CTPS UF</label>
                  <SelectField style={inp} value={fFunc.ctps_uf} onChange={e => setFFunc(p => ({ ...p, ctps_uf: e.target.value }))}>
                    <option value="">—</option>
                    {["AC","AL","AM","AP","BA","CE","DF","ES","GO","MA","MG","MS","MT","PA","PB","PE","PI","PR","RJ","RN","RO","RR","RS","SC","SE","SP","TO"].map(uf => <option key={uf} value={uf}>{uf}</option>)}
                  </SelectField>
                </div>
                <div><label data-arato-label="true" style={lbl}>Vínculo *</label>
                  <SelectField style={inp} value={fFunc.tipo} onChange={e => setFFunc(p => ({ ...p, tipo: e.target.value as Funcionario["tipo"] }))}>
                    <option value="clt">CLT</option>
                    <option value="diarista">Diarista / Volante</option>
                    <option value="empreiteiro">Empreiteiro</option>
                    <option value="outro">Outro</option>
                  </SelectField>
                </div>
                <div><label data-arato-label="true" style={lbl}>Vínculo eSocial</label>
                  <SelectField style={inp} value={fFunc.tipo_vinculo_esocial} onChange={e => setFFunc(p => ({ ...p, tipo_vinculo_esocial: e.target.value }))}>
                    <option value="">— (automático pelo vínculo)</option>
                    <option value="clt">CLT</option>
                    <option value="avulso_rural">Avulso Rural</option>
                    <option value="tsve">TSVE (Trab. Sem Vínculo Empregatício)</option>
                    <option value="meeiro">Meeiro</option>
                    <option value="parceiro">Parceiro</option>
                    <option value="estagiario">Estagiário</option>
                  </SelectField>
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Função de contratação</label>
                  <SelectBusca style={inp} value={fFunc.funcao_id} placeholder={fFunc.funcao || "— selecionar —"}
                    onChange={v => setFFunc(p => ({ ...p, funcao_id: v, funcao: funcoes.find(fn => fn.id === v)?.nome ?? "", funcoes_secundarias: p.funcoes_secundarias.filter(id => id !== v) }))}
                    options={[{ value: "", label: "— sem função —" }, ...funcoes.map(fn => ({ value: fn.id, label: fn.nome }))]} />
                </div>
                <div style={{ gridColumn: "1/-1" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <label data-arato-label="true" style={lbl}>Funções secundárias <span style={{ fontWeight: 400, color: "#888" }}>(uso interno, não entram na folha)</span></label>
                    <OperationalButton data-arato-button="secondary" type="button" style={{ ...btnE, fontSize: 11 }} onClick={abrirNovaFuncao}>+ Nova função</OperationalButton>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {funcoes.filter(fn => fn.id !== fFunc.funcao_id).map(fn => {
                      const marcada = fFunc.funcoes_secundarias.includes(fn.id);
                      return <OperationalButton data-arato-button="toggle" type="button" key={fn.id} aria-pressed={marcada} onClick={() => setFFunc(p => ({ ...p, funcoes_secundarias: marcada ? p.funcoes_secundarias.filter(id => id !== fn.id) : [...p.funcoes_secundarias, fn.id] }))}
                        style={{ padding: "5px 11px", borderRadius: 7, fontSize: 11, fontWeight: 600, cursor: "pointer", border: marcada ? "1.5px solid #2A2A2A" : "0.5px solid #DDE2EE", background: marcada ? "#2A2A2A" : "#fff", color: marcada ? "#fff" : "#555" }}>{fn.nome}</OperationalButton>;
                    })}
                    {funcoes.length === 0 && <span style={{ fontSize: 12, color: "#888" }}>Nenhuma função cadastrada.</span>}
                  </div>
                  {funcoes.some(fn => fn.eh_motorista && (fn.id === fFunc.funcao_id || fFunc.funcoes_secundarias.includes(fn.id))) && (
                    <div style={{ fontSize: 11, color: "#0C447C", marginTop: 6 }}>Ao salvar, aparece em Transporte → Motoristas como pré-cadastro. A CNH é preenchida lá.</div>
                  )}
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Área de Trabalho *</label>
                  <SelectField style={{ ...inp, background: fFunc.area_trabalho === "administrativo" ? "#EBF3FE" : "#F0FBF0" }} value={fFunc.area_trabalho ?? "operacional"} onChange={e => setFFunc(p => ({ ...p, area_trabalho: e.target.value as Funcionario["area_trabalho"] }))}>
                    <option value="operacional">Operacional (Campo / Fazenda)</option>
                    <option value="administrativo">Administrativo (Escritório / Gestão)</option>
                  </SelectField>
                  <div style={{ fontSize: 11, color: "#888", marginTop: 3 }}>
                    {fFunc.area_trabalho === "administrativo" ? "OG: 2.01.02.01.03 — DGA (Desp. Administrativas)" : "OG: 2.01.01.10 — CPV (Custo de Produção)"}
                  </div>
                </div>
                <div><label data-arato-label="true" style={lbl}>Data de admissão</label><InputData style={inp} type="date" value={fFunc.data_admissao} onChange={e => setFFunc(p => ({ ...p, data_admissao: e.target.value }))} /></div>
                <div><label data-arato-label="true" style={lbl}>Data de demissão</label><InputData style={inp} type="date" value={fFunc.data_demissao} onChange={e => setFFunc(p => ({ ...p, data_demissao: e.target.value }))} /></div>
                <div style={{ gridColumn: "1/-1" }}>
                  <label data-arato-label="true" style={lbl}>Banco para pagamento</label>
                  <div data-arato-item-grid="true" style={{ display: "grid", gridTemplateColumns: "2fr 1fr 2fr", gap: 10 }}>
                    <input style={inp} value={fFunc.banco_pagamento} onChange={e => setFFunc(p => ({ ...p, banco_pagamento: e.target.value }))} placeholder="Banco" />
                    <input style={inp} value={fFunc.agencia_pagamento} onChange={e => setFFunc(p => ({ ...p, agencia_pagamento: e.target.value }))} placeholder="Agência" />
                    <input style={inp} value={fFunc.conta_pagamento} onChange={e => setFFunc(p => ({ ...p, conta_pagamento: e.target.value }))} placeholder="Conta" />
                  </div>
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Produtor vinculado</label>
                  <ProdutorCombo
                    produtores={produtores}
                    value={fFunc.produtor_id}
                    onChange={id => setFFunc(p => ({ ...p, produtor_id: id }))}
                    placeholder="— Sem vínculo —"
                  />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Empresa vinculada</label>
                  <SelectBusca style={inp} value={fFunc.empresa_id} onChange={v => setFFunc(p => ({ ...p, empresa_id: v }))}
                    placeholder="— Produtor rural (sem empresa) —" options={empresas.map(e => ({ value: e.id, label: e.razao_social ?? e.nome ?? e.id }))} />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Centro de Custo</label>
                  <SelectBusca style={inp} value={fFunc.centro_custo_id} onChange={v => setFFunc(p => ({ ...p, centro_custo_id: v }))}
                    placeholder="— Sem vínculo —"
                    options={centrosCusto.filter(c => !centrosCusto.some(x => x.parent_id === c.id)).map(c => ({ value: c.id, label: `${c.codigo ? `${c.codigo} — ` : ""}${c.nome}` }))} />
                </div>
                <div style={{ gridColumn: "1/-1", display: "flex", alignItems: "center", gap: 8 }}>
                  <input type="checkbox" id="funcAtivo" checked={fFunc.ativo} onChange={e => setFFunc(p => ({ ...p, ativo: e.target.checked }))} />
                  <label data-arato-label="true" htmlFor="funcAtivo" style={{ fontSize: 12, color: "var(--text-2)" }}>Funcionário ativo</label>
                </div>
                {!fFunc.ativo && <p style={{ gridColumn: "1/-1", fontSize: 12, color: "var(--text-2)", margin: "4px 0 0" }}>Ao salvar, as previsões não movimentadas serão retiradas dos rascunhos da folha, inclusive do mês atual. Depois, lance a demissão/rescisão na rotina própria. Títulos reais e pagamentos são preservados.</p>}
              </div>
            )}

            {/* ABA REMUNERAÇÃO */}
            {abaFunc === "remuneracao" && (
              <div>
                <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14, marginBottom: 16 }}>
                  <div>
                    <label data-arato-label="true" style={lbl}>Salário base — bruto da carteira (R$)</label>
                    <InputMonetario style={inp} value={fFunc.salario_base} onChange={v => setFFunc(p => {
                      const liq = liquidoCarteira(Number(v) || 0), maos = Number(p.valor_em_maos) || 0;
                      return { ...p, salario_base: String(v), salario_liquido: liq > 0 ? String(liq) : "", ...(maos > 0 ? { complemento_salarial: String(Math.max(0, Math.round((maos - liq) * 100) / 100)) } : {}) };
                    })} placeholder="0,00" />
                    <div style={{ fontSize: 10, color: "#888", marginTop: 3 }}>Base dos encargos e do Livro Caixa</div>
                  </div>
                  <div>
                    <label data-arato-label="true" style={lbl}>Líquido da carteira (base − INSS − IRRF) (R$)</label>
                    <InputMonetario style={inp} value={fFunc.salario_liquido} onChange={v => setFFunc(p => {
                      const liq = Number(v) || 0, maos = Number(p.valor_em_maos) || 0;
                      return { ...p, salario_liquido: String(v), ...(maos > 0 ? { complemento_salarial: String(Math.max(0, Math.round((maos - liq) * 100) / 100)) } : {}) };
                    })} placeholder="0,00" />
                    <div style={{ fontSize: 10, color: "#888", marginTop: 3 }}>Calculado sozinho a partir do salário base{sal > 0 && Number(fFunc.salario_liquido) > 0 ? ` (deduções do funcionário: R$ ${R(sal - Number(fFunc.salario_liquido))})` : ""}; corrija se o holerite for diferente</div>
                  </div>
                  <div>
                    <label data-arato-label="true" style={lbl}>Valor que recebe em mãos (R$)</label>
                    <InputMonetario style={inp} value={fFunc.valor_em_maos} onChange={v => setFFunc(p => {
                      const maos = Number(v) || 0, liq = Number(p.salario_liquido) || 0;
                      return { ...p, valor_em_maos: String(v), ...(maos > 0 ? { complemento_salarial: String(Math.max(0, Math.round((maos - liq) * 100) / 100)) } : {}) };
                    })} placeholder="0,00" />
                    <div style={{ fontSize: 10, color: "#888", marginTop: 3 }}>Total líquido pago ao funcionário — o complemento é preenchido pela diferença</div>
                  </div>
                  <div>
                    <label data-arato-label="true" style={lbl}>Complemento Salarial (R$)</label>
                    <InputMonetario style={inp} value={fFunc.complemento_salarial} onChange={v => setFFunc(p => ({ ...p, complemento_salarial: String(v) }))} placeholder="0,00" />
                    <div style={{ fontSize: 10, color: "#888", marginTop: 3 }}>Por fora — sem encargos, sem Livro Caixa{Number(fFunc.valor_em_maos) > 0 ? " (calculado: em mãos − líquido da carteira)" : ""}</div>
                  </div>
                  <div>
                    <label data-arato-label="true" style={lbl}>Piso da categoria (R$)</label>
                    <InputMonetario style={inp} value={fFunc.piso_categoria} onChange={v => setFFunc(p => ({ ...p, piso_categoria: String(v) }))} placeholder="referência" />
                  </div>
                  {comp > 0 && (
                    <div style={{ gridColumn: "1/-1", background: "#FBF3E0", border: "0.5px solid #C9921B", borderRadius: 8, padding: "8px 14px", fontSize: 12, color: "#7A5A12" }}>
                      <strong>Salário total pago ao funcionário: R$ {R(sal + comp)}</strong>
                      {" "}(R$ {R(sal)} base + R$ {R(comp)} complemento) — encargos incidem somente sobre R$ {R(sal)}
                    </div>
                  )}
                </div>

                <div data-arato-panel="true" style={{ background: "#F0FAF4", border: "0.5px solid #86EFAC", borderRadius: 10, padding: "14px 16px", marginBottom: 16 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: "#15803D", marginBottom: 10 }}>Benefícios mensais <span style={{ fontWeight: 400, color: "#888" }}>— propagados automaticamente para a folha</span></div>
                  <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14 }}>
                    <div>
                      <label data-arato-label="true" style={lbl}>Vale Transporte (R$)</label>
                      <InputMonetario style={inp} value={fFunc.vale_transporte} onChange={v => setFFunc(p => ({ ...p, vale_transporte: String(v) }))} placeholder="0,00" />
                    </div>
                    <div>
                      <label data-arato-label="true" style={lbl}>Vale Refeição / Alimentação (R$)</label>
                      <InputMonetario style={inp} value={fFunc.vale_refeicao} onChange={v => setFFunc(p => ({ ...p, vale_refeicao: String(v) }))} placeholder="0,00" />
                    </div>
                    <div>
                      <label data-arato-label="true" style={lbl}>Outros Benefícios (R$)</label>
                      <InputMonetario style={inp} value={fFunc.outros_beneficios} onChange={v => setFFunc(p => ({ ...p, outros_beneficios: String(v) }))} placeholder="0,00" />
                    </div>
                  </div>
                  <div style={{ fontSize: 11, color: "#16A34A", marginTop: 8 }}>
                    Benefícios não geram lançamento financeiro — aparecem na folha como crédito ao funcionário e no custo estimado abaixo.
                  </div>
                </div>

                <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14, marginBottom: 16 }}>
                  <div style={{ display: "flex", alignItems: "flex-end", paddingBottom: 4 }}>
                    <label data-arato-label="true" style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--text-2)", cursor: "pointer" }}>
                      <input type="checkbox" checked={fFunc.usar_funrural} onChange={e => {
                        const v = e.target.checked;
                        setFFunc(p => ({ ...p, usar_funrural: v, inss_empregador_pct: v ? "1.5" : "20", sistema_s_pct: v ? "0.2" : "5.8" }));
                      }} />
                      Empregador rural (Funrural)
                    </label>
                  </div>
                </div>

                <div data-arato-panel="true" style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 10, padding: "14px 16px", marginBottom: 20 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: "#111111", marginBottom: 12 }}>Encargos trabalhistas — valores editáveis</div>
                  <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
                    {[
                      { key: "fgts_pct", label: "FGTS (%)", valor: encFgts },
                      { key: "inss_empregador_pct", label: funrural ? "Funrural (%)" : "INSS Empregador (%)", valor: encInss },
                      { key: "sat_rat_pct", label: "SAT / RAT (%)", valor: encSat },
                      { key: "sistema_s_pct", label: funrural ? "SENAR (%)" : "Sistema S (%)", valor: encSistS },
                      { key: "provisao_13_pct", label: "Provisão 13º (%)", valor: encProv13 },
                      { key: "provisao_ferias_pct", label: "Provisão Férias + 1/3 (%)", valor: encProvFer },
                    ].map(({ key, label, valor }) => (
                      <div key={key}>
                        <label data-arato-label="true" style={lbl}>{label}</label>
                        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                          <InputMonetario style={{ ...inp, width: 80 }} value={(fFunc as unknown as Record<string,string>)[key]} onChange={v => setFFunc(p => ({ ...p, [key]: String(v) }))} />
                          <span style={{ fontSize: 11, color: "var(--text-3)" }}>{sal > 0 ? `= R$ ${R(valor)}` : ""}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {sal > 0 && (
                  <div style={{ background: "#EDF4FB", border: "0.5px solid #B0CEEA", borderRadius: 10, padding: "14px 18px" }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "#111111", marginBottom: 10 }}>Custo mensal estimado</div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, fontSize: 12 }}>
                      <div><span style={{ color: "var(--text-2)" }}>Salário base (carteira):</span> <strong>R$ {R(sal)}</strong></div>
                      {comp > 0 && <div><span style={{ color: "var(--text-2)" }}>Complemento (por fora):</span> <strong>R$ {R(comp)}</strong></div>}
                      <div><span style={{ color: "var(--text-2)" }}>Total pago ao func.:</span> <strong>R$ {R(sal + comp)}</strong></div>
                      <div><span style={{ color: "var(--text-2)" }}>Encargos (sobre base):</span> <strong>R$ {R(totalEncargos)}</strong></div>
                      <div><span style={{ color: "#C9921B" }}>Custo total empresa:</span> <strong style={{ color: "#C9921B", fontSize: 14 }}>R$ {R(custoTotal + comp)}</strong></div>
                    </div>
                    <div style={{ marginTop: 8, fontSize: 11, color: "#666" }}>
                      Encargos sobre salário base: {sal > 0 ? ((totalEncargos/sal)*100).toFixed(1) : 0}% — Custo/hora (220h): R$ {R((custoTotal + comp)/220)}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ABA PREMIAÇÕES */}
            {abaFunc === "premiacoes" && (
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                  <span style={{ fontSize: 12, color: "var(--text-2)" }}>Prêmios e gratificações variáveis (não ocorrem todo mês)</span>
                  {editFunc && <OperationalButton data-arato-button="primary" style={btnV} onClick={() => setModalPremiacao(true)}>+ Registrar Premiação</OperationalButton>}
                </div>
                {!editFunc && <div style={{ padding: "20px", textAlign: "center", color: "var(--text-3)", fontSize: 12 }}>Salve o funcionário primeiro para registrar premiações.</div>}
                {editFunc && premiacoes.length === 0 && <div style={{ padding: "20px", textAlign: "center", color: "var(--text-3)", fontSize: 12 }}>Nenhuma premiação registrada.</div>}
                {premiacoes.length > 0 && (
                  <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                    <thead>
                      <tr style={{ background: "var(--bg-page)" }}>
                        {["Mês ref.", "Descrição", "Dt. Pagamento", "Valor", ""].map((h, i) => (
                          <th key={i} style={{ padding: "8px 12px", textAlign: i > 2 ? "right" : "left", fontWeight: 600, color: "var(--text-2)", fontSize: 11, borderBottom: "0.5px solid var(--border-row)" }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {premiacoes.map((p, i) => (
                        <tr key={p.id} style={{ borderBottom: i < premiacoes.length-1 ? "0.5px solid #F0F2F6" : "none" }}>
                          <td style={{ padding: "8px 12px", color: "var(--text-2)" }}>{p.mes_referencia}</td>
                          <td style={{ padding: "8px 12px", color: "var(--text-1)" }}>{p.descricao}</td>
                          <td style={{ padding: "8px 12px", color: "var(--text-2)" }}>{p.data_pagamento || "—"}</td>
                          <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 600, color: "#111111" }}>R$ {R(p.valor)}</td>
                          <td style={{ padding: "8px 12px", textAlign: "right" }}>
                            <OperationalButton data-arato-button="danger" style={btnX} disabled={p.origem_tabela === "funcionario_premiacoes"} title={p.origem_tabela === "funcionario_premiacoes" ? "Registro histórico: preservar até conciliar o CP existente" : "Excluir premiação"} onClick={() => { if (confirm("Excluir?")) excluirPremiacao(p.id, p.origem_tabela).then(() => setPremiacoes(x => x.filter(r => r.id !== p.id))).catch(e => setErroModal(e.message)); }}>✕</OperationalButton>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </OperationalGrid>
                )}
                {premiacoes.length > 0 && (
                  <div style={{ marginTop: 12, padding: "10px 14px", background: "var(--bg-card)", borderRadius: 8, display: "flex", justifyContent: "flex-end", fontSize: 12 }}>
                    <span>Total premiações: <strong>R$ {R(premiacoes.reduce((s,p) => s + p.valor, 0))}</strong></span>
                  </div>
                )}
              </div>
            )}

            {/* ABA FÉRIAS */}
            {abaFunc === "ferias" && (
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                  <span style={{ fontSize: 12, color: "var(--text-2)" }}>Férias e venda de dias: descanso, abono pecuniário e pagamento no Contas a Pagar</span>
                  {editFunc && <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><OperationalButton data-arato-button="secondary" style={btnR} onClick={() => lancarFeriasAvulsa(true)}>Venda de dias</OperationalButton><OperationalButton data-arato-button="primary" style={btnV} onClick={() => lancarFeriasAvulsa()}>+ Lançar férias</OperationalButton></div>}
                </div>
                {ferias.length === 0 && <div style={{ padding: "20px", textAlign: "center", color: "var(--text-3)", fontSize: 12 }}>{editFunc ? "Nenhum período aquisitivo encontrado (preencha a data de admissão para calculá-los automaticamente). Você pode lançar as férias mesmo assim em + Lançar férias." : "Salve o funcionário com data de admissão para calcular períodos de férias."}</div>}
                {ferias.length > 0 && (
                  <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                    <thead>
                      <tr style={{ background: "var(--bg-page)" }}>
                        {["Período aquisitivo", "Vencimento", "Status", "Descanso", "Dias de descanso", "Dias vendidos", "Abono no CP", "Total lançado", ""].map((h, i) => (
                          <th key={i} style={{ padding: "8px 12px", textAlign: "left", fontWeight: 600, color: "var(--text-2)", fontSize: 11, borderBottom: "0.5px solid var(--border-row)" }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {ferias.map((fer, i) => {
                        const vencConc = new Date(fer.periodo_fim);
                        vencConc.setFullYear(vencConc.getFullYear() + 1);
                        const diasRestVenc = Math.ceil((vencConc.getTime() - hoje.getTime()) / 86400000);
                        const corStatus: Record<string, [string,string]> = {
                          aquisindo: ["#EDF4FB","#0B3A6B"], disponivel: ["#D5F0E0","#145C33"],
                          concedido: ["#FBF3E0","#7A5000"], gozado: ["var(--bg-page)","var(--text-2)"], vencido: ["#FDECEA","#8B1A1A"],
                        };
                        const [bgS, clS] = corStatus[fer.status] ?? ["var(--bg-page)","var(--text-2)"];
                        return (
                          <tr key={fer.id} style={{ borderBottom: i < ferias.length-1 ? "0.5px solid #F0F2F6" : "none" }}>
                            <td style={{ padding: "10px 12px", color: "var(--text-1)" }}>{fer.periodo_inicio} → {fer.periodo_fim}</td>
                            <td style={{ padding: "10px 12px", color: diasRestVenc < 60 && fer.status !== "gozado" ? "#C9331B" : "var(--text-2)" }}>
                              {vencConc.toISOString().slice(0,10)}
                              {fer.status === "disponivel" && diasRestVenc < 60 && <span style={{ marginLeft: 4, fontSize: 10, color: "#C9331B", fontWeight: 700 }}> ⚠ {diasRestVenc}d</span>}
                            </td>
                            <td style={{ padding: "10px 12px" }}>{badge(fer.status.toUpperCase(), bgS, clS)}</td>
                            <td style={{ padding: "10px 12px", color: "var(--text-2)" }}>
                              {fer.data_inicio_gozo ? `${fer.data_inicio_gozo} → ${fer.data_fim_gozo || "?"}` : "—"}
                            </td>
                            <td style={{ padding: "10px 12px", color: "var(--text-1)" }}>
                              {fer.dias_gozados ? `${fer.dias_gozados}d` : "—"}
                            </td>
                            <td style={{ padding: "10px 12px", color: "var(--text-1)" }}>{fer.abono_pecuniario ? `${fer.dias_abono ?? 0}d` : "—"}</td>
                            <td style={{ padding: "10px 12px", color: "var(--text-1)" }}>
                              {fer.abono_pecuniario && fer.lancado_financeiro ? `R$ ${(fer.valor_abono ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}` : "—"}
                              {fer.data_solicitacao_abono && <div style={{ fontSize: 10, color: "var(--text-2)" }}>Solicitado em {fer.data_solicitacao_abono.split("-").reverse().join("/")}</div>}
                            </td>
                            <td style={{ padding: "10px 12px", color: "var(--text-1)" }}>
                              {fer.lancado_financeiro ? `R$ ${((fer.valor_ferias ?? 0) + (fer.valor_abono ?? 0)).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}` : "—"}
                            </td>
                            <td style={{ padding: "10px 12px", textAlign: "right", whiteSpace: "nowrap" }}>
                              {fer.status !== "concedido" && fer.status !== "gozado" && (
                                <><OperationalButton data-arato-button="secondary" style={btnE} onClick={() => abrirConcessaoFerias(fer)}>Conceder</OperationalButton>
                                <OperationalButton data-arato-button="secondary" style={{ ...btnE, marginLeft: 6 }} onClick={() => abrirConcessaoFerias(fer, true)}>Vender dias</OperationalButton></>
                              )}
                              {fer.status === "concedido" && (
                                <>
                                  <OperationalButton data-arato-button="secondary" style={{ ...btnE, marginRight: 6 }} onClick={async () => { try { await marcarFeriasGozada(fer.id); setFerias(prev => prev.map(x => x.id === fer.id ? { ...x, status: "gozado" } : x)); } catch (e) { alert("Erro: " + (e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e))); } }}>Marcar gozada</OperationalButton>
                                  <OperationalButton data-arato-button="secondary" style={btnE} title="Desfaz a concessão e exclui o lançamento em aberto do Contas a Pagar" onClick={async () => { if (!confirm("Cancelar esta concessão de férias? O lançamento em aberto no Contas a Pagar será excluído.")) return; try { const n = await cancelarConcessaoFerias(fer); setFerias(prev => prev.map(x => x.id === fer.id ? n : x)); } catch (e) { alert("Erro: " + (e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e))); } }}>Cancelar</OperationalButton>
                                </>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </OperationalGrid>
                )}
              </div>
            )}

            {abaFunc === "rescisao" && editFunc && (
              <RescisaoFuncionario func={editFunc} fazendaId={fazIdEff!} ferias={ferias}
                onChanged={(p) => { setEditFunc(prev => prev ? { ...prev, ...p } as typeof prev : prev); setFFunc(prev => ({ ...prev, ativo: p.ativo ?? prev.ativo, data_demissao: p.data_demissao ?? "" })); setFuncs(prev => prev.map(x => x.id === editFunc.id ? { ...x, ...p } as typeof x : x)); }} />
            )}

            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 20, borderTop: "0.5px solid var(--bg-tag)", paddingTop: 16 }}>
              <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalFunc(false); setErroModal(""); }}>Cancelar</OperationalButton>
              {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
              <OperationalButton data-arato-button="primary" style={{ ...btnV, opacity: salvando ? 0.5 : 1 }} disabled={salvando} onClick={salvarFunc}>{salvando ? "Salvando…" : "Salvar Funcionário"}</OperationalButton>
            </div>
          </Modal>
        );
      })()}

      {/* Modal Função (depois do modal do funcionário, para abrir por cima dele) */}
      {modalFuncao && (
        <Modal titulo={editFuncao ? "Editar Função" : "Nova Função"} onClose={() => { setModalFuncao(false); setErroModal(""); }} width={520}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div><label data-arato-label="true" style={lbl}>Nome *</label><input style={inp} placeholder="Ex: Operador de Máquinas" value={fFuncao.nome}
              onChange={e => { const nome = e.target.value; setFFuncao(p => ({ ...p, nome, eh_motorista: p.eh_motorista || /motorista/i.test(nome) })); }} /></div>
            <div><label data-arato-label="true" style={lbl}>Descrição</label><input style={inp} value={fFuncao.descricao} onChange={e => setFFuncao(p => ({ ...p, descricao: e.target.value }))} /></div>
            <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 12, color: "var(--text-1)", cursor: "pointer" }}>
              <input type="checkbox" checked={fFuncao.eh_motorista} onChange={e => setFFuncao(p => ({ ...p, eh_motorista: e.target.checked }))} />
              <span>Esta função dirige caminhão. Quem tem esta função, principal ou secundária, aparece em Transporte → Motoristas.</span>
            </label>
          </div>
          {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginTop: 12 }}>{erroModal}</div>}
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 20 }}>
            <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalFuncao(false); setErroModal(""); }}>Cancelar</OperationalButton>
            <OperationalButton data-arato-button="primary" style={{ ...btnV, opacity: salvando ? 0.5 : 1 }} disabled={salvando} onClick={gravarFuncao}>{salvando ? "Salvando…" : "Salvar"}</OperationalButton>
          </div>
        </Modal>
      )}

      {/* Modal Nova Premiação */}
      {modalPremiacao && (
        <Modal titulo="Registrar Premiação" onClose={() => setModalPremiacao(false)} width={500}>
          <div data-arato-fields="true" style={{ display: "grid", gap: 14 }}>
            <div>
              <label data-arato-label="true" style={lbl}>Mês de referência</label>
              <div data-arato-item-grid="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <SelectField style={inp} value={fPremiacao.mes_referencia.split("-")[1] ?? ""} onChange={e => {
                  const mes = e.target.value;
                  const ano = fPremiacao.mes_referencia.split("-")[0] || new Date().getFullYear().toString();
                  setFPremiacao(p => ({ ...p, mes_referencia: mes && ano ? `${ano}-${mes}` : "" }));
                }}>
                  <option value="">Mês</option>
                  {["01","02","03","04","05","06","07","08","09","10","11","12"].map((m,i) => (
                    <option key={m} value={m}>{["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"][i]}</option>
                  ))}
                </SelectField>
                <SelectField style={inp} value={fPremiacao.mes_referencia.split("-")[0] ?? ""} onChange={e => {
                  const ano = e.target.value;
                  const mes = fPremiacao.mes_referencia.split("-")[1] || "";
                  setFPremiacao(p => ({ ...p, mes_referencia: mes && ano ? `${ano}-${mes}` : "" }));
                }}>
                  <option value="">Ano</option>
                  {Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - 1 + i).map(a => (
                    <option key={a} value={String(a)}>{a}</option>
                  ))}
                </SelectField>
              </div>
            </div>
            <div><label data-arato-label="true" style={lbl}>Descrição *</label><input style={inp} value={fPremiacao.descricao} onChange={e => setFPremiacao(p => ({ ...p, descricao: e.target.value }))} placeholder="Prêmio produtividade, gratificação safra…" /></div>
            <div><label data-arato-label="true" style={lbl}>Valor (R$) *</label><InputMonetario style={inp} value={fPremiacao.valor} onChange={v => setFPremiacao(p => ({ ...p, valor: String(v) }))} /></div>
            <div><label data-arato-label="true" style={lbl}>Data de pagamento</label><InputData style={inp} type="date" value={fPremiacao.data_pagamento} onChange={e => setFPremiacao(p => ({ ...p, data_pagamento: e.target.value }))} /></div>
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 20 }}>
            <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalPremiacao(false); setErroModal(""); }}>Cancelar</OperationalButton>
            {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
            <OperationalButton data-arato-button="primary" style={{ ...btnV, opacity: salvando ? 0.5 : 1 }} disabled={salvando} onClick={salvarPremiacao}>{salvando ? "Salvando…" : "Salvar"}</OperationalButton>
          </div>
        </Modal>
      )}

      {/* Modal Concessão de Férias */}
      {modalGozo && editFunc && (
        <ConcederFeriasModal key={`${modalGozo.id}:${vendaDiasFerias}`} vendaInicial={vendaDiasFerias} func={editFunc} fazendaId={fazIdEff!} fer={modalGozo} onClose={() => setModalGozo(null)}
          onDone={(n) => { setFerias(prev => prev.map(f => f.id === n.id ? n : f)); setModalGozo(null); }} />
      )}

      {/* Modal Grupo */}
      {modalGrupo && (
        <Modal titulo={editGrupo ? "Editar Grupo de Usuários" : "Novo Grupo de Usuários"} onClose={() => setModalGrupo(false)} width={860}>
          <div data-arato-fields="true" style={{ display: "grid", gap: 14 }}>
            <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div><label data-arato-label="true" style={lbl}>Nome do grupo *</label><input style={inp} value={fGrupo.nome} onChange={e => setFGrupo(p => ({ ...p, nome: e.target.value }))} /></div>
              <div><label data-arato-label="true" style={lbl}>Descrição</label><input style={inp} value={fGrupo.descricao} onChange={e => setFGrupo(p => ({ ...p, descricao: e.target.value }))} /></div>
            </div>

            {/* Ações rápidas globais */}
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <span style={{ fontSize: 12, color: "var(--text-2)", fontWeight: 600 }}>Ação rápida:</span>
              {(["nenhum","leitura","escrita"] as const).map(v => (
                <OperationalButton data-arato-button="secondary" key={v} style={{ fontSize: 11, padding: "4px 10px", borderRadius: 6, border: "0.5px solid var(--border-table)", background: "var(--bg-card)", cursor: "pointer", color: "var(--text-1)" }}
                  onClick={() => {
                    const all: Record<string, string> = {};
                    MODULOS.forEach(m => { all[m] = v; });
                    setFGrupo(p => ({ ...p, permissoes: all }));
                  }}>
                  {v === "nenhum" ? "Bloquear tudo" : v === "leitura" ? "Somente leitura" : "Liberar tudo (escrita)"}
                </OperationalButton>
              ))}
            </div>

            <div style={{ border: "0.5px solid var(--border-table)", borderRadius: 8, overflow: "hidden", maxHeight: 420, overflowY: "auto" }}>
              {MODULOS_GRUPOS.map((gr, gi) => (
                <div key={gr.grupo}>
                  {/* Cabeçalho do grupo */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "7px 12px", background: "#F0F4FA", borderTop: gi > 0 ? "0.5px solid var(--border-table)" : "none" }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: "#111111", textTransform: "uppercase", letterSpacing: "0.05em" }}>{gr.grupo}</span>
                    <div style={{ display: "flex", gap: 6 }}>
                      {(["nenhum","leitura","escrita"] as const).map(v => (
                        <OperationalButton data-arato-button="secondary" key={v} style={{ fontSize: 10, padding: "2px 7px", borderRadius: 5, border: "0.5px solid #c0cfe0", background: "#fff", cursor: "pointer", color: "#555" }}
                          onClick={() => {
                            const next = { ...fGrupo.permissoes };
                            gr.modulos.forEach(m => { next[m.id] = v; });
                            setFGrupo(p => ({ ...p, permissoes: next }));
                          }}>
                          {v === "nenhum" ? "✕" : v === "leitura" ? "👁" : "✏️"}
                        </OperationalButton>
                      ))}
                    </div>
                  </div>
                  {/* Módulos do grupo */}
                  {gr.modulos.map((m, mi) => {
                    const val = fGrupo.permissoes[m.id] ?? "leitura";
                    const cor = val === "nenhum" ? "#F1EFE8" : val === "leitura" ? "#EEF6FF" : "#EDFBF3";
                    const bordCor = val === "nenhum" ? "#DDD" : val === "leitura" ? "#B0CEF0" : "#86CFAC";
                    return (
                      <div key={m.id} style={{ display: "grid", gridTemplateColumns: "1fr auto", alignItems: "center", padding: "8px 12px", borderTop: "0.5px solid var(--border-row)", background: mi % 2 === 0 ? "#fff" : "var(--bg-page)" }}>
                        <span style={{ fontSize: 13, color: "var(--text-1)" }}>{m.label}</span>
                        <div style={{ display: "flex", gap: 4 }}>
                          {([
                            { v: "nenhum", label: "Sem acesso"  },
                            { v: "leitura", label: "Visualizar" },
                            { v: "escrita", label: "Editar"     },
                            { v: "admin",   label: "Admin"      },
                          ] as const).map(op => (
                            <OperationalButton data-arato-button="toggle" key={op.v} onClick={() => setFGrupo(p => ({ ...p, permissoes: { ...p.permissoes, [m.id]: op.v } }))}
                              style={{
                                fontSize: 11, padding: "4px 10px", borderRadius: 6, cursor: "pointer",
                                border: val === op.v ? `0.5px solid ${bordCor}` : "0.5px solid #DDE2EE",
                                background: val === op.v ? cor : "#fff",
                                fontWeight: val === op.v ? 700 : 400,
                                color: val === op.v
                                  ? (op.v === "nenhum" ? "#888" : op.v === "leitura" ? "#111111" : op.v === "escrita" ? "#16A34A" : "#C9921B")
                                  : "var(--text-3)",
                              }}>
                              {op.label}
                            </OperationalButton>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 20 }}>
            <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalGrupo(false); setErroModal(""); }}>Cancelar</OperationalButton>
            {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
            <OperationalButton data-arato-button="primary" style={{ ...btnV, opacity: salvando ? 0.5 : 1 }} disabled={salvando} onClick={salvarGrupo}>{salvando ? "Salvando…" : "Salvar"}</OperationalButton>
          </div>
        </Modal>
      )}

      {/* Modal Usuário */}
      {modalUser && (
        <Modal titulo={editUser ? "Editar Usuário" : "Novo Usuário"} onClose={() => setModalUser(false)}>
          <div data-arato-fields="true" style={{ display: "grid", gap: 14 }}>
            <div><label data-arato-label="true" style={lbl}>Nome *</label><input style={inp} value={fUser.nome} onChange={e => setFUser(p => ({ ...p, nome: e.target.value }))} /></div>
            <div><label data-arato-label="true" style={lbl}>E-mail *</label><input style={inp} type="email" value={fUser.email} onChange={e => setFUser(p => ({ ...p, email: e.target.value }))} /></div>
            <div>
                <label data-arato-label="true" style={lbl}>Tipo de Acesso</label>
                <SelectField style={inp} value={fUser.tipo_acesso} onChange={e => setFUser(p => ({ ...p, tipo_acesso: e.target.value as "completo" | "campo" }))}>
                  <option value="completo">ERP Completo (web)</option>
                  <option value="campo">App de Campo (mobile)</option>
                </SelectField>
                {fUser.tipo_acesso === "campo" && (
                  <span style={{ fontSize: 11, color: "#111111", marginTop: 4, display: "block" }}>
                    Acesso restrito ao app mobile — não pode entrar no ERP web.
                  </span>
                )}
                {editUser && !editUser.auth_user_id && (
                  <span style={{ fontSize: 11, color: "#E24B4A", marginTop: 4, display: "block" }}>
                    ⚠ Este usuário não tem conta Auth vinculada — o tipo de acesso não pode ser alterado.
                  </span>
                )}
              </div>
            {!editUser && fUser.tipo_acesso === "campo" && (
              <div>
                <label data-arato-label="true" style={lbl}>Senha provisória *</label>
                <input style={inp} type="text" value={fUser.senha_campo} onChange={e => setFUser(p => ({ ...p, senha_campo: e.target.value }))} placeholder="Mínimo 6 caracteres" />
                <span style={{ fontSize: 11, color: "var(--text-3)", marginTop: 3, display: "block" }}>O operador deverá trocar no primeiro acesso.</span>
              </div>
            )}
            <div>
              <label data-arato-label="true" style={lbl}>Grupo de acesso</label>
              <SelectField style={inp} value={fUser.grupo_id} onChange={e => setFUser(p => ({ ...p, grupo_id: e.target.value }))}>
                <option value="">Sem grupo</option>
                {grupos.map(g => <option key={g.id} value={g.id}>{g.nome}</option>)}
              </SelectField>
            </div>
            <div>
              <label data-arato-label="true" style={lbl}>WhatsApp (assistente IA)</label>
              <input
                style={inp}
                type="tel"
                value={fUser.whatsapp}
                onChange={e => setFUser(p => ({ ...p, whatsapp: e.target.value.replace(/\D/g, "") }))}
                placeholder="5565999990000 (DDI+DDD+número)"
                maxLength={15}
              />
              <span style={{ fontSize: 11, color: "var(--text-3)", marginTop: 3, display: "block" }}>
                Formato internacional sem espaços. Ex: 5565999990000
              </span>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 20 }}>
            <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalUser(false); setErroModal(""); }}>Cancelar</OperationalButton>
            {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
            <OperationalButton data-arato-button="primary"
              style={{ ...btnV, opacity: salvando ? 0.5 : 1 }}
              disabled={salvando}
              onClick={salvarUser}
            >{salvando ? "Salvando…" : "Salvar"}</OperationalButton>
          </div>
        </Modal>
      )}
      {/* Modal credenciais — App de Campo criado com sucesso */}
      {campoResult && (
        <Modal titulo="Usuário de Campo Criado" onClose={() => setCampoResult(null)}>
          <div style={{ display: "grid", gap: 12 }}>
            <div style={{ background: "#E8E8E8", borderRadius: 8, padding: "12px 16px", fontSize: 13, color: "#0D0D0D" }}>
              ✅ Conta criada com sucesso. Compartilhe as credenciais abaixo com o operador.
            </div>
            <div style={{ background: "var(--bg-page)", borderRadius: 8, padding: "14px 16px", display: "grid", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "var(--text-3)", fontSize: 12 }}>Nome</span><span style={{ fontWeight: 600 }}>{campoResult.nome}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "var(--text-3)", fontSize: 12 }}>E-mail</span><span style={{ fontWeight: 600 }}>{campoResult.email}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "var(--text-3)", fontSize: 12 }}>Senha provisória</span><span style={{ fontWeight: 700, fontFamily: "monospace", color: "#111111", fontSize: 15 }}>{campoResult.senha}</span></div>
            </div>
            <div style={{ background: "#FBF3E0", borderRadius: 8, padding: "10px 14px", fontSize: 12, color: "#7A5A12", border: "0.5px solid #C9921B" }}>
              O operador acessa pelo app em <strong>web.arato.agr.br</strong> e será solicitado a trocar a senha no primeiro login.
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
            <OperationalButton data-arato-button="primary" style={btnV} onClick={() => setCampoResult(null)}>Fechar</OperationalButton>
          </div>
        </Modal>
      )}
      {/* Modal Princípio Ativo */}
      {modalPA && (
        <Modal titulo={editPA ? "Editar Princípio Ativo" : "Novo Princípio Ativo"} onClose={() => setModalPA(false)} width={560}>
          <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14 }}>
            <div style={{ gridColumn: "1 / -1" }}>
              <label data-arato-label="true" style={lbl}>Nome completo (com concentração) *</label>
              <input style={inp} placeholder="Ex: Glifosato 480 g/L" value={fPA.nome} onChange={e => setFPA(p => ({ ...p, nome: e.target.value }))} />
            </div>
            <div>
              <label data-arato-label="true" style={lbl}>Categoria *</label>
              <SelectField style={inp} value={fPA.categoria} onChange={e => setFPA(p => ({ ...p, categoria: e.target.value as PrincipioAtivo["categoria"] }))}>
                {(["herbicida","fungicida","inseticida","acaricida","fertilizante","inoculante","outro"] as PrincipioAtivo["categoria"][]).map(c => (
                  <option key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</option>
                ))}
              </SelectField>
            </div>
            <div>
              <label data-arato-label="true" style={lbl}>Unidade de estoque *</label>
              <SelectField style={inp} value={fPA.unidade} onChange={e => setFPA(p => ({ ...p, unidade: e.target.value as PrincipioAtivo["unidade"] }))}>
                {(["L","kg","g","mL","ton","un"] as PrincipioAtivo["unidade"][]).map(u => <option key={u} value={u}>{u}</option>)}
              </SelectField>
            </div>
            <div style={{ gridColumn: "1 / -1" }}>
              <label data-arato-label="true" style={lbl}>Observação</label>
              <input style={inp} placeholder="Ex: MAPA registro nº 12345" value={fPA.observacao} onChange={e => setFPA(p => ({ ...p, observacao: e.target.value }))} />
            </div>
          </div>
          <div style={{ background: "var(--bg-page)", borderRadius: 8, padding: "10px 14px", marginTop: 14, fontSize: 12, color: "var(--text-2)", lineHeight: 1.6 }}>
            <strong>Não cadastrar sementes aqui.</strong> Cada variedade de semente (TMG 3770, Brasmax Lança, etc.) é um produto distinto no estoque — use a aba Insumos.
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 20 }}>
            <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalPA(false); setErroModal(""); }}>Cancelar</OperationalButton>
            {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
            <OperationalButton data-arato-button="primary" style={{ ...btnV, opacity: salvandobotPA ? 0.5 : 1 }} disabled={salvandobotPA} onClick={async () => {
              if (!fPA.nome.trim()) { setErroModal("Preencha: Nome"); return; }
              setErroModal("");
              setSalvandoPA(true);
              try {
                if (editPA) {
                  await atualizarPrincipioAtivo(editPA.id, { nome: fPA.nome, categoria: fPA.categoria, unidade: fPA.unidade, observacao: fPA.observacao });
                  setPrincipios(x => x.map(p => p.id === editPA.id ? { ...p, ...fPA } : p));
                } else {
                  const novo = await criarPrincipioAtivo({ nome: fPA.nome, categoria: fPA.categoria, unidade: fPA.unidade, observacao: fPA.observacao });
                  setPrincipios(x => [...x, novo]);
                }
                setModalPA(false);
              } catch(e: unknown) { alert((e as Error).message); }
              finally { setSalvandoPA(false); }
            }}>
              {salvandobotPA ? "Salvando…" : "Salvar"}
            </OperationalButton>
          </div>
        </Modal>
      )}

      {/* Modal Novo Nome Comercial */}
      {modalNC && (
        <Modal titulo="Adicionar Nome Comercial" onClose={() => setModalNC(null)} width={480}>
          {(() => {
            const pa = principios.find(p => p.id === modalNC);
            return (
              <div>
                <div style={{ background: "#E8E8E8", borderRadius: 8, padding: "10px 14px", marginBottom: 16, fontSize: 12, color: "#0D0D0D" }}>
                  Princípio ativo: <strong>{pa?.nome}</strong> ({pa?.categoria} · {pa?.unidade})
                </div>
                <label data-arato-label="true" style={lbl}>Nome Comercial *</label>
                <input style={inp} placeholder="Ex: Eficaz, Roundup Transorb" value={fNC.nome_comercial} onChange={e => setFNC({ nome_comercial: e.target.value })} autoFocus />
                <div style={{ fontSize: 11, color: "var(--text-3)", marginTop: 6 }}>
                  Digite exatamente como o agricultor costuma escrever. Pode adicionar um por vez. A busca é case-insensitive.
                </div>
                <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 20 }}>
                  <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalNC(null); setFNC({ nome_comercial: "" }); setErroModal(""); }}>Fechar</OperationalButton>
                  {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
                  <OperationalButton data-arato-button="primary" style={{ ...btnV, opacity: false ? 0.5 : 1 }} disabled={false} onClick={async () => {
                    if (!fNC.nome_comercial.trim()) { setErroModal("Preencha: Nome Comercial"); return; }
                    setErroModal("");
                    if (!modalNC) return;
                    try {
                      const novo = await salvarNomeComercial({ nome_comercial: fNC.nome_comercial.trim(), principio_ativo_id: modalNC, confirmado: true });
                      setNomesComerciais(x => [...x.filter(n => n.id !== novo.id), novo]);
                      setFNC({ nome_comercial: "" });
                    } catch(e: unknown) { alert((e as Error).message); }
                  }}>
                    + Adicionar
                  </OperationalButton>
                </div>
              </div>
            );
          })()}
        </Modal>
      )}

      {/* Modal Unidade de Medida */}
      {modalUM && (
        <Modal titulo={editUM ? `Editar: ${editUM.sigla}` : "Nova Unidade de Medida"} onClose={() => setModalUM(false)} width={540}>
          <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 14, marginBottom: 14 }}>
            <div>
              <label data-arato-label="true" style={lbl}>Sigla *</label>
              <input style={{ ...inp, fontFamily: "monospace", fontWeight: 700 }}
                placeholder="kg, L, sc, un…"
                value={fUM.sigla}
                onChange={e => setFUM(p => ({ ...p, sigla: e.target.value }))}
                disabled={!!editUM}
              />
              {editUM && <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 3 }}>A sigla não pode ser alterada.</div>}
            </div>
            <div>
              <label data-arato-label="true" style={lbl}>Nome completo *</label>
              <input style={inp} placeholder="Ex: Quilograma, Litro, Saca (60 kg)"
                value={fUM.nome}
                onChange={e => setFUM(p => ({ ...p, nome: e.target.value }))} />
            </div>
          </div>
          <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14, marginBottom: 14 }}>
            <div>
              <label data-arato-label="true" style={lbl}>Tipo *</label>
              <SelectField style={inp} value={fUM.tipo} onChange={e => setFUM(p => ({ ...p, tipo: e.target.value as UnidadeMedida["tipo"] }))}>
                {(["massa","volume","area","comprimento","quantidade","outro"] as UnidadeMedida["tipo"][]).map(t => (
                  <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>
                ))}
              </SelectField>
            </div>
            <div>
              <label data-arato-label="true" style={lbl}>Fator de conversão</label>
              <InputNumerico style={inp} decimais={4} placeholder="Ex: 60"
                value={fUM.fator_base}
                onChange={v => setFUM(p => ({ ...p, fator_base: v }))} />
            </div>
            <div>
              <label data-arato-label="true" style={lbl}>Para unidade base</label>
              <input style={{ ...inp, fontFamily: "monospace" }} placeholder="Ex: kg"
                value={fUM.base_sigla}
                onChange={e => setFUM(p => ({ ...p, base_sigla: e.target.value }))} />
            </div>
          </div>
          {fUM.fator_base && fUM.base_sigla && fUM.sigla && (
            <div style={{ background: "#E8E8E8", borderRadius: 8, padding: "8px 12px", marginBottom: 14, fontSize: 12, color: "#0D0D0D" }}>
              1 {fUM.sigla || "?"} = {fUM.fator_base} {fUM.base_sigla}
            </div>
          )}
          <div style={{ marginBottom: 20 }}>
            <label data-arato-label="true" style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 12 }}>
              <input type="checkbox" checked={fUM.inativo} onChange={e => setFUM(p => ({ ...p, inativo: e.target.checked }))} />
              Inativo (oculto nas listas de seleção)
            </label>
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
            <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalUM(false); setErroModal(""); }}>Cancelar</OperationalButton>
            {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
            <OperationalButton data-arato-button="primary"
              style={{ ...btnV, opacity: salvandoUM ? 0.5 : 1 }}
              disabled={salvandoUM}
              onClick={async () => {
                const erros: string[] = [];
                if (!fUM.sigla.trim()) erros.push("Sigla");
                if (!fUM.nome.trim()) erros.push("Nome");
                if (erros.length) { setErroModal(`Preencha: ${erros.join(", ")}`); return; }
                setErroModal("");
                setSalvandoUM(true);
                try {
                  const payload = {
                    sigla: fUM.sigla.trim(),
                    nome: fUM.nome.trim(),
                    tipo: fUM.tipo,
                    fator_base: fUM.fator_base ? Number(fUM.fator_base) : null,
                    base_sigla: fUM.base_sigla.trim() || null,
                    inativo: fUM.inativo,
                  };
                  if (editUM) {
                    const { data, error } = await supabase.from("unidades_medida").update(payload).eq("id", editUM.id).select().single();
                    if (error) throw error;
                    setUnidades(x => x.map(u => u.id === editUM.id ? (data as UnidadeMedida) : u));
                  } else {
                    const { data, error } = await supabase.from("unidades_medida").insert(payload).select().single();
                    if (error) throw error;
                    setUnidades(x => [...x, data as UnidadeMedida].sort((a, b) => a.tipo.localeCompare(b.tipo) || a.sigla.localeCompare(b.sigla)));
                  }
                  setModalUM(false);
                } catch (e: unknown) { alert((e as Error).message); }
                finally { setSalvandoUM(false); }
              }}
            >
              {salvandoUM ? "Salvando…" : "Salvar"}
            </OperationalButton>
          </div>
        </Modal>
      )}

      {/* ── Modal Empresa ── */}
      {modalEmp && (() => {
        const ABAS_EMP: { key: typeof abaEmp; label: string }[] = [
          { key: "geral",      label: "Dados Gerais" },
          { key: "endereco",   label: "Endereço" },
          { key: "fiscal",     label: "Dados Fiscais" },
          { key: "registros",  label: "Registros" },
        ];
        const FINALIDADES_OPT: { key: string; label: string; desc: string }[] = [
          { key: "produtor",      label: "Produtor Rural",           desc: "Emite NF-e de produção própria, titular de fazendas" },
          { key: "holding",       label: "Controladora / Holding",   desc: "Empresa que controla outras ou consolida patrimônio" },
          { key: "parceira",      label: "Parceira / Imobilizado",   desc: "Detentora de bens, máquinas ou operação compartilhada" },
          { key: "transportadora",label: "Transportadora",           desc: "Opera frota própria; aparece nos seletores de CT-e e MDF-e" },
        ];
        const toggleFinalidade = (key: string) =>
          setFEmp(p => ({
            ...p,
            finalidades: p.finalidades.includes(key)
              ? p.finalidades.filter(f => f !== key)
              : [...p.finalidades, key],
          }));
        const isTransp = fEmp.finalidades.includes("transportadora");
        return (
          <Modal titulo={editEmp ? "Editar Empresa" : "Nova Empresa"} onClose={() => setModalEmp(false)} width={900}>
            {/* Tabs */}
            <div data-arato-tabs="true" style={{ display: "flex", gap: 0, borderBottom: "0.5px solid var(--border-table)", marginBottom: 20, marginTop: -4 }}>
              {ABAS_EMP.map(a => (
                <OperationalButton data-arato-tab-active={abaEmp === (a.key as typeof abaEmp)} data-arato-tab="true" data-arato-button="toggle" key={a.key} onClick={() => setAbaEmp(a.key as typeof abaEmp)}
                  style={{ padding: "8px 16px", border: "none", background: "transparent", cursor: "pointer", fontSize: 12, fontWeight: abaEmp === a.key ? 700 : 400, color: abaEmp === a.key ? "#111111" : "var(--text-2)", borderBottom: abaEmp === a.key ? "2.5px solid #111111" : "2.5px solid transparent", whiteSpace: "nowrap" }}>
                  {a.label}
                </OperationalButton>
              ))}
            </div>

            {/* Aba Dados Gerais */}
            {abaEmp === "geral" && (
              <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr", gap: 14 }}>
                <div style={{ gridColumn: "1/-1" }}>
                  <label data-arato-label="true" style={lbl}>Razão Social *</label>
                  <input style={inp} placeholder="Ex: Costa Beber Agropecuária Ltda" value={fEmp.razao_social} onChange={e => setFEmp(p => ({ ...p, razao_social: e.target.value }))} />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Nome Fantasia</label>
                  <input style={inp} placeholder="Ex: Fazenda Santa Fé" value={fEmp.nome} onChange={e => setFEmp(p => ({ ...p, nome: e.target.value }))} />
                </div>
                <div style={{ gridColumn: "1/-1" }}>
                  <label data-arato-label="true" style={{ ...lbl, marginBottom: 8, display: "block" }}>Finalidades — marque todas que se aplicam</label>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    {FINALIDADES_OPT.map(f => {
                      const ativo = fEmp.finalidades.includes(f.key);
                      return (
                        <label data-arato-label="true" key={f.key} onClick={() => toggleFinalidade(f.key)} style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "10px 14px", border: `0.5px solid ${ativo ? "#111111" : "var(--border-table)"}`, borderRadius: 8, cursor: "pointer", background: ativo ? "#EBF3FB" : "var(--bg-card)", transition: "all 0.1s" }}>
                          <div style={{ width: 16, height: 16, borderRadius: 4, border: `2px solid ${ativo ? "#111111" : "#CBD5E1"}`, background: ativo ? "#111111" : "transparent", flexShrink: 0, marginTop: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
                            {ativo && <span style={{ color: "#fff", fontSize: 10, lineHeight: 1 }}>✓</span>}
                          </div>
                          <div>
                            <div style={{ fontSize: 12, fontWeight: 600, color: ativo ? "#0D0D0D" : "var(--text-1)" }}>{f.label}</div>
                            <div style={{ fontSize: 11, color: "var(--text-3)", marginTop: 2 }}>{f.desc}</div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Pessoa</label>
                  <SelectField style={inp} value={fEmp.tipo} onChange={e => setFEmp(p => ({ ...p, tipo: e.target.value as "pf"|"pj" }))}>
                    <option value="pj">Pessoa Jurídica</option>
                    <option value="pf">Pessoa Física</option>
                  </SelectField>
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>{fEmp.tipo === "pj" ? "CNPJ" : "CPF"}</label>
                  <input style={{ ...inp, fontFamily: "monospace" }} placeholder={fEmp.tipo === "pj" ? "00.000.000/0001-00" : "000.000.000-00"} value={fEmp.cpf_cnpj} onChange={e => setFEmp(p => ({ ...p, cpf_cnpj: maskCpfCnpj(e.target.value, p.tipo) }))} />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Inscrição Estadual</label>
                  <input style={{ ...inp, fontFamily: "monospace" }} placeholder="Apenas dígitos" value={fEmp.inscricao_est} onChange={e => setFEmp(p => ({ ...p, inscricao_est: e.target.value.replace(/\D/g,"") }))} />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>CRT — Código de Regime Tributário</label>
                  <SelectField style={inp} value={fEmp.crt} onChange={e => setFEmp(p => ({ ...p, crt: e.target.value as Empresa["crt"] }))}>
                    <option value="1">1 — Simples Nacional</option>
                    <option value="2">2 — Simples Nacional — Excesso</option>
                    <option value="3">3 — Regime Normal</option>
                  </SelectField>
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Regime Tributário (descrição)</label>
                  <SelectField style={inp} value={fEmp.regime_tributario} onChange={e => setFEmp(p => ({ ...p, regime_tributario: e.target.value }))}>
                    <option value="">— selecione —</option>
                    <option value="Produtor Rural PJ">Produtor Rural PJ</option>
                    <option value="Simples Nacional">Simples Nacional</option>
                    <option value="Lucro Presumido">Lucro Presumido</option>
                    <option value="Lucro Real">Lucro Real</option>
                  </SelectField>
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Produtor vinculado (sócio/titular)</label>
                  <SelectBusca style={inp} value={fEmp.produtor_id} onChange={v => setFEmp(p => ({ ...p, produtor_id: v }))}
                    placeholder="— nenhum —" options={produtores.map(p => ({ value: p.id, label: p.nome }))} />
                </div>
                <div style={{ borderTop: "0.5px solid var(--border-table)", gridColumn: "1/-1", paddingTop: 12, marginTop: 4, fontSize: 11, fontWeight: 600, color: "var(--text-2)", letterSpacing: "0.05em" }}>CONTATO</div>
                <div>
                  <label data-arato-label="true" style={lbl}>E-mail</label>
                  <input style={inp} type="email" value={fEmp.email} onChange={e => setFEmp(p => ({ ...p, email: e.target.value }))} />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>E-mail relatórios automáticos</label>
                  <input style={inp} type="email" value={fEmp.email_relatorios} onChange={e => setFEmp(p => ({ ...p, email_relatorios: e.target.value }))} />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Telefone</label>
                  <input style={inp} value={fEmp.telefone} onChange={e => setFEmp(p => ({ ...p, telefone: maskPhone(e.target.value) }))} />
                </div>
              </div>
            )}

            {/* Aba Endereço */}
            {abaEmp === "endereco" && (
              <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 14 }}>
                <div>
                  <label data-arato-label="true" style={lbl}>CEP</label>
                  <input style={inp} placeholder="00000-000" value={fEmp.cep} onChange={e => { const v = maskCep(e.target.value); setFEmp(p => ({ ...p, cep: v })); if (v.replace(/\D/g,"").length === 8) buscarCepEmp(v); }} />
                </div>
                <div style={{ gridColumn: "2/-1" }}>
                  <label data-arato-label="true" style={lbl}>Logradouro</label>
                  <input style={inp} value={fEmp.logradouro} onChange={e => setFEmp(p => ({ ...p, logradouro: e.target.value }))} />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Número</label>
                  <input style={inp} value={fEmp.numero} onChange={e => setFEmp(p => ({ ...p, numero: e.target.value }))} />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Complemento</label>
                  <input style={inp} value={fEmp.complemento} onChange={e => setFEmp(p => ({ ...p, complemento: e.target.value }))} />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Bairro</label>
                  <input style={inp} value={fEmp.bairro} onChange={e => setFEmp(p => ({ ...p, bairro: e.target.value }))} />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Município</label>
                  <input style={inp} value={fEmp.municipio} onChange={e => setFEmp(p => ({ ...p, municipio: e.target.value }))} />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Código IBGE (7 dígitos)</label>
                  <input style={{ ...inp, fontFamily: "monospace" }} placeholder="5106224" value={fEmp.municipio_ibge} onChange={e => setFEmp(p => ({ ...p, municipio_ibge: e.target.value.replace(/\D/g,"") }))} />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Estado</label>
                  <SelectField style={inp} value={fEmp.estado} onChange={e => setFEmp(p => ({ ...p, estado: e.target.value }))}>
                    {ESTADOS.map(uf => <option key={uf} value={uf}>{uf}</option>)}
                  </SelectField>
                </div>
              </div>
            )}

            {/* Aba Dados Fiscais — Ambiente/Série/Número/RNTRC/Certificado de cada documento (NF-e,
                CT-e, MDF-e) NÃO se configuram aqui: até 23/09/2026 esta aba tinha campos de Ambiente/
                Série NF-e/CT-e/MDF-e/RNTRC que pareciam reais mas nunca eram lidos na emissão — a
                emissão sempre buscou (e continua buscando) a configuração em Parâmetros do Sistema,
                por CNPJ/CPF de cada emitente. Preencher esses campos aqui não tinha efeito nenhum,
                e foi a causa de confusão real relatada pelo dono (duas telas com os mesmos campos,
                só uma delas funcionando). Removidos — este cadastro agora só guarda identidade,
                endereço e registros (CAR/NIRF/ITR/RNTRC informativo, aba Registros). */}
            {abaEmp === "fiscal" && (
              <div>
                <div style={{ padding: "14px 16px", background: "#F8FAFC", border: "0.5px solid #CBD5E1", borderRadius: 8 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: "#111111", marginBottom: 8 }}>
                    Ambiente, Série, Numeração e Certificado ficam em Parâmetros do Sistema
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-2)", lineHeight: 1.6 }}>
                    Cada emitente (por CNPJ/CPF) tem sua própria configuração de <strong>Ambiente SEFAZ, Série,
                    Próx. Número{isTransp ? ", RNTRC" : ""} e Certificado Digital A1</strong> — pra NF-e, CT-e e MDF-e
                    separadamente, já que cada documento tem numeração própria. Configure uma única vez em{" "}
                    <strong>Configurações → Parâmetros do Sistema</strong>, nas abas Fiscal — NF-e, CT-e e MDF-e.
                  </div>
                  <a href="/configuracoes/modulos" style={{ display: "inline-block", marginTop: 10, fontSize: 11, color: "#111111", fontWeight: 600, textDecoration: "none" }}>Abrir Parâmetros do Sistema ↗</a>
                </div>
              </div>
            )}

            {/* Aba Registros */}
            {abaEmp === "registros" && (
              <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14 }}>
                <div style={{ gridColumn: "1/-1", fontSize: 11, fontWeight: 600, color: "var(--text-2)", letterSpacing: "0.05em", paddingBottom: 8, borderBottom: "0.5px solid var(--border-table)" }}>REGISTROS RURAIS (FAZENDA PJ)</div>
                <div>
                  <label data-arato-label="true" style={lbl}>CAR — Cadastro Ambiental Rural</label>
                  <input style={inp} placeholder="MT-5106224-..." value={fEmp.car} onChange={e => setFEmp(p => ({ ...p, car: e.target.value }))} />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>NIRF — Número do Imóvel (Receita)</label>
                  <input style={inp} value={fEmp.nirf} onChange={e => setFEmp(p => ({ ...p, nirf: e.target.value }))} />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>ITR — Número do Imóvel</label>
                  <input style={inp} value={fEmp.itr} onChange={e => setFEmp(p => ({ ...p, itr: e.target.value }))} />
                </div>
                {isTransp && <>
                  <div style={{ gridColumn: "1/-1", fontSize: 11, fontWeight: 600, color: "var(--text-2)", letterSpacing: "0.05em", paddingBottom: 8, paddingTop: 8, borderBottom: "0.5px solid var(--border-table)", borderTop: "0.5px solid var(--border-table)" }}>TRANSPORTE (ANTT)</div>
                  <div>
                    <label data-arato-label="true" style={lbl}>RNTRC — Registro Nacional de Transportadores</label>
                    <input style={{ ...inp, fontFamily: "monospace" }} placeholder="00000000" value={fEmp.rntrc} onChange={e => setFEmp(p => ({ ...p, rntrc: e.target.value.replace(/\D/g,"") }))} />
                  </div>
                </>}
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 24, paddingTop: 16, borderTop: "0.5px solid var(--border-table)" }}>
              <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalEmp(false); setErroModal(""); }}>Cancelar</OperationalButton>
              {erroModal && <div style={{ fontSize: 12, color: "#E24B4A", marginBottom: 6 }}>{erroModal}</div>}
              <OperationalButton data-arato-button="primary" style={{ ...btnV, opacity: salvando ? 0.5 : 1 }} disabled={salvando} onClick={salvarEmp}>Salvar empresa</OperationalButton>
            </div>
          </Modal>
        );
      })()}

    </div>
  );
}

// ─── Cadastro de Cartões de Crédito (componente inline) ──────────────────────
const BANDEIRAS = ["visa","master","elo","amex","hipercard","outros"] as const;
const BANDEIRA_LBL: Record<string, string> = { visa:"Visa", master:"Mastercard", elo:"Elo", amex:"American Express", hipercard:"Hipercard", outros:"Outros" };

type FCartao = {
  titular: string; banco: string; bandeira: string;
  numero_final: string; dia_fechamento: string; dia_vencimento: string; limite: string; observacao: string;
};
const FCAR_VAZIO: FCartao = { titular:"", banco:"", bandeira:"visa", numero_final:"", dia_fechamento:"15", dia_vencimento:"5", limite:"", observacao:"" };

function CartoesCreditoCadastro({ contaId, fazendaId }: { contaId: string; fazendaId: string }) {
  const [cartoes, setCartoes]       = useState<import("../../lib/supabase").CartaoCredito[]>([]);
  const [loading, setLoading]       = useState(true);
  const [modal,   setModal]         = useState(false);
  const [editId,  setEditId]        = useState<string | null>(null);
  const [form,    setForm]          = useState<FCartao>(FCAR_VAZIO);
  const [salvando,setSalvando]      = useState(false);

  const carregar = () => {
    if (!contaId) return;
    setLoading(true);
    import("../../lib/db").then(({ listarCartoesDaConta }) =>
      listarCartoesDaConta(contaId).then(setCartoes).finally(() => setLoading(false))
    );
  };
  useEffect(carregar, [contaId]);

  const salvar = async () => {
    if (!form.titular || !form.bandeira) return;
    setSalvando(true);
    try {
      const { criarCartao, atualizarCartao } = await import("../../lib/db");
      const payload = {
        conta_id: contaId, fazenda_id: fazendaId || null,
        titular: form.titular, banco: form.banco || null, bandeira: form.bandeira as any,
        numero_final: form.numero_final || null,
        dia_fechamento: parseInt(form.dia_fechamento) || 15,
        dia_vencimento: parseInt(form.dia_vencimento) || 5,
        limite: parseFloat(form.limite.replace(/\./g,"").replace(",",".")) || null,
        ativo: true, observacao: form.observacao || null,
      };
      if (editId) await atualizarCartao(editId, payload);
      else await criarCartao(payload);
      setModal(false); setEditId(null); setForm(FCAR_VAZIO);
      carregar();
    } finally { setSalvando(false); }
  };

  const excluir = async (id: string) => {
    if (!confirm("Inativar este cartão?")) return;
    const { excluirCartao } = await import("../../lib/db");
    await excluirCartao(id);
    carregar();
  };

  const inp: React.CSSProperties = { width:"100%", padding:"7px 10px", border:"0.5px solid var(--border-table)", borderRadius:8, fontSize:13, color:"var(--text-1)", background:"var(--bg-input)", boxSizing:"border-box" };
  const lbl: React.CSSProperties = { fontSize:11, color:"var(--text-2)", marginBottom:4, display:"block" };
  const btnV: React.CSSProperties = { padding:"7px 18px", background:"#1A4870", color:"#fff", border:"none", borderRadius:8, fontWeight:600, cursor:"pointer", fontSize:13 };
  const btnX: React.CSSProperties = { padding:"5px 12px", border:"0.5px solid var(--border-table)", borderRadius:6, background:"var(--bg-card)", color:"var(--text-1)", cursor:"pointer", fontSize:12 };

  return (
    <div>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:16 }}>
        <div>
          <div style={{ fontWeight:600, fontSize:14, color:"var(--text-1)" }}>Cartões de Crédito <span style={{ fontSize:11, color:"var(--text-2)", fontWeight:400 }}>({cartoes.length} cadastrado{cartoes.length !== 1 ? "s" : ""})</span></div>
          <div style={{ fontSize:11, color:"#666", marginTop:2 }}>Cartões utilizados nas Contas a Pagar. Faturas geradas automaticamente ao realizar baixas.</div>
        </div>
        <OperationalButton data-arato-button="primary" style={btnV} onClick={() => { setEditId(null); setForm(FCAR_VAZIO); setModal(true); }}>+ Novo Cartão</OperationalButton>
      </div>

      {loading ? (
        <div style={{ padding:32, textAlign:"center", color:"var(--text-2)" }}>Carregando…</div>
      ) : cartoes.length === 0 ? (
        <div data-arato-statistic="display" style={{ padding:48, textAlign:"center", color:"var(--text-3)" }}>
          <div style={{ fontSize:32, marginBottom:8 }}>💳</div>
          <div style={{ fontWeight:600, color:"var(--text-1)" }}>Nenhum cartão cadastrado</div>
          <div style={{ fontSize:12, marginTop:4 }}>Cadastre os cartões para utilizá-los nas baixas de CP.</div>
        </div>
      ) : (
        <div style={{ border:"0.5px solid var(--border-table)", borderRadius:10, overflow:"hidden" }}>
          <OperationalGrid data-native-cadastro-grid="true" data-op-title="Cartões de Crédito" data-arato-grid="true" style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
            <thead>
              <tr style={{ background:"var(--bg-page)" }}>
                {["Titular","Bandeira","Banco","Número","Fecha dia","Vence dia","Limite",""].map((h,i) => (
                  <th key={i} style={{ padding:"9px 12px", textAlign:"left", fontSize:11, fontWeight:600, color:"var(--text-2)", borderBottom:"0.5px solid var(--border-table)" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {cartoes.map((c,i) => (
                <tr key={c.id} style={{ borderBottom: i < cartoes.length-1 ? "0.5px solid var(--border-row)" : "none" }}>
                  <td style={{ padding:"9px 12px", fontWeight:600, color:"var(--text-1)" }}>{c.titular}</td>
                  <td style={{ padding:"9px 12px" }}>
                    <span style={{ fontSize:11, padding:"2px 8px", borderRadius:5, fontWeight:600, background:"#EEF4FF", color:"#1e40af" }}>{BANDEIRA_LBL[c.bandeira]}</span>
                  </td>
                  <td style={{ padding:"9px 12px", color:"var(--text-2)" }}>{c.banco || "—"}</td>
                  <td style={{ padding:"9px 12px", fontFamily:"monospace", color:"var(--text-2)" }}>{c.numero_final ? `••••${c.numero_final}` : "—"}</td>
                  <td style={{ padding:"9px 12px", textAlign:"center" }}>{c.dia_fechamento}</td>
                  <td style={{ padding:"9px 12px", textAlign:"center" }}>{c.dia_vencimento}</td>
                  <td style={{ padding:"9px 12px", color:"var(--text-2)" }}>{c.limite ? c.limite.toLocaleString("pt-BR",{style:"currency",currency:"BRL"}) : "—"}</td>
                  <td style={{ padding:"9px 10px", textAlign:"right" }}><NativeRowActions>
                    <OperationalButton data-arato-button="danger" style={btnX} onClick={() => { setEditId(c.id); setForm({ titular:c.titular, banco:c.banco??""  , bandeira:c.bandeira, numero_final:c.numero_final??"", dia_fechamento:String(c.dia_fechamento), dia_vencimento:String(c.dia_vencimento), limite:c.limite ? String(c.limite) : "", observacao:c.observacao??"" }); setModal(true); }}>Editar</OperationalButton>
                    <OperationalButton data-arato-button="danger" style={{ ...btnX, marginLeft:6, color:"#E24B4A" }} onClick={() => excluir(c.id)}>Inativar</OperationalButton>
                  </NativeRowActions></td>
                </tr>
              ))}
            </tbody>
          </OperationalGrid>
        </div>
      )}

      {modal && (
        <div data-arato-overlay="true" style={{ position:"fixed", inset:0, background:"#0005", zIndex:1000, display:"flex", alignItems:"center", justifyContent:"center" }}>
          <div data-arato-dialog="page" style={{ background:"var(--bg-card)", borderRadius:14, padding:28, width:520, boxShadow:"0 8px 40px #0003" }}>
            <div data-arato-dialog-body="true" style={{ fontWeight:700, fontSize:16, color:"var(--text-1)", marginBottom:20 }}>{editId ? "Editar Cartão" : "Novo Cartão de Crédito"}</div>
            <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              <div data-arato-dialog-body="true" style={{ gridColumn:"1/-1" }}>
                <label data-arato-label="true" style={lbl}>Titular do cartão *</label>
                <input style={inp} value={form.titular} onChange={e => setForm(p=>({...p, titular:e.target.value}))} placeholder="Nome completo como no cartão" />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Bandeira *</label>
                <SelectField style={inp} value={form.bandeira} onChange={e => setForm(p=>({...p, bandeira:e.target.value}))}>
                  {BANDEIRAS.map(b => <option key={b} value={b}>{BANDEIRA_LBL[b]}</option>)}
                </SelectField>
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Banco emissor</label>
                <input style={inp} value={form.banco} onChange={e => setForm(p=>({...p, banco:e.target.value}))} placeholder="Ex: Sicoob, Itaú, Sicredi" />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Últimos 4 dígitos</label>
                <input style={inp} maxLength={4} value={form.numero_final} onChange={e => setForm(p=>({...p, numero_final:e.target.value.replace(/\D/g,"").slice(0,4)}))} placeholder="0000" />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Limite (R$)</label>
                <input style={inp} value={form.limite} onChange={e => setForm(p=>({...p, limite:e.target.value}))} placeholder="Opcional" />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Dia de fechamento da fatura *</label>
                <input style={inp} type="number" min={1} max={31} value={form.dia_fechamento} onChange={e => setForm(p=>({...p, dia_fechamento:e.target.value}))} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Dia de vencimento (mês seguinte) *</label>
                <input style={inp} type="number" min={1} max={31} value={form.dia_vencimento} onChange={e => setForm(p=>({...p, dia_vencimento:e.target.value}))} />
              </div>
              <div data-arato-dialog-body="true" style={{ gridColumn:"1/-1" }}>
                <label data-arato-label="true" style={lbl}>Observação</label>
                <input style={inp} value={form.observacao} onChange={e => setForm(p=>({...p, observacao:e.target.value}))} placeholder="Opcional" />
              </div>
            </div>
            <div data-arato-dialog-body="true" style={{ fontSize:11, color:"var(--text-2)", background:"var(--bg-page)", borderRadius:8, padding:"8px 12px", marginTop:14, lineHeight:1.6 }}>
              💡 Exemplo: fecha dia <strong>15</strong> → vence dia <strong>5</strong> do mês seguinte.<br />
              Compra feita até dia 15 entra na fatura do mês atual; depois do dia 15 vai para a próxima.
            </div>
            <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display:"flex", gap:10, justifyContent:"flex-end", marginTop:20 }}>
              <OperationalButton data-arato-button="secondary" onClick={() => { setModal(false); setEditId(null); }} style={{ padding:"8px 18px", border:"0.5px solid var(--border-table)", borderRadius:8, background:"var(--bg-card)", color:"var(--text-1)", cursor:"pointer", fontSize:13 }}>Cancelar</OperationalButton>
              <OperationalButton data-arato-button="primary" onClick={salvar} disabled={!form.titular || salvando} style={{ ...btnV, opacity: (!form.titular||salvando) ? 0.5 : 1 }}>{salvando ? "Salvando…" : editId ? "Salvar alterações" : "Cadastrar"}</OperationalButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Cadastro devolvido pela SEFAZ (Sintegra) — uma IE pode ter mais de um cadastro
type OpcaoSintegra = {
  ie?: string; cnpj?: string; cpf?: string; uf?: string; situacao?: string; nome?: string;
  logradouro?: string; numero?: string; complemento?: string; bairro?: string;
  municipio?: string; municipio_ibge?: string; cep?: string;
};

export default function Cadastros() {
  return <Suspense><CadastrosInner /></Suspense>;
}
