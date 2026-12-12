"use client";
import { removerTextoDiferido } from "../../../lib/fiscal/certidoes";
import { EditorNfe, SecaoNfe } from "../../../components/fiscal/EditorNfe";
import "../../../components/fiscal/EditorNfe.css";
import type { AbaEmissaoNfe } from "../../../lib/fiscal/editor-nfe";
import OperacaoFiscalSelect from "../../../components/fiscal/OperacaoFiscalSelect";
import EmissoesConferencia from "../../../components/fiscal/EmissoesConferencia";
import { ehRetornoBemTerceiro, finalidadeDoRetorno } from "../../../lib/fiscal/retorno-bem-terceiro";
import { icmsDaEmissao, OPCOES_CST_EMISSAO } from "../../../lib/fiscal/icms-emissao";
import { MODOS_FATURAMENTO, lerModoFaturamento, modoDaNota } from "../../../lib/fiscal/modo-faturamento";
import { hojeLocal } from "../../../lib/data-local";
import { fazendaDoProdutor } from "../../../lib/fazenda-de";
import { OperationalButton, OperationalFilters, OperationalGrid, OperationalHeading } from "../../../components/OperationalUI";
import SelectField from "../../../components/SelectField";
import SelectBusca from "../../../components/SelectBusca";
import InputData from "../../../components/InputData";
import { confirmarAcao } from "../../../components/ConfirmarAcao";
import React, { useState, useEffect, useCallback, useRef, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import TopNav from "../../../components/TopNav";
import {
  criarNotaFiscal, atualizarStatusNFe,
  listarProdutoresDaConta, listarPessoasDaConta, listarContratos,
  listarFazendasDaConta, listarIEsDoProdutor, listarAnosSafra,
} from "../../../lib/db";
import { useAuth } from "../../../components/AuthProvider";
import { supabase } from "../../../lib/supabase";
import type { NotaFiscal, Produtor, Pessoa, Contrato, Romaneio, Insumo, ProdutorIE } from "../../../lib/supabase";
import ProdutorCombo from "../../../components/ProdutorCombo";
import { UNIDADES_ITEM_VENDA, fmtNcm, itemDoProdutoAgricola, ncmPadraoDoProduto, produtoDoContrato } from "../../../lib/fiscal/ncm-produtos";
import { ehRascunho, montarRascunhoDuplicado, podeDuplicarNota } from "../../../lib/fiscal/duplicar-nota";
import { precoKgDoContrato } from "../../../lib/contratos/preco-nf";
import { comJanelaEspelho, mostrarEspelhoNfe, type JanelaEspelho } from "../../../lib/fiscal/espelho-cliente";
import { camposDoRascunho, corpoDaVendaPendente, excluirRascunhoVenda, salvarRascunhoVenda, vendaPendenteDe, vendaPendenteEditavel } from "../../../lib/fiscal/venda-pendente";
import { notaAguardaRomaneio, pesoDaNota } from "../../../lib/contratos/romaneio-nf";
import { gravarNotaNoRomaneio } from "../../../lib/contratos/romaneio-nota";

// ── Naturezas de Operação ──────────────────────────────────────────────────────
// cfop_tipo liga cada natureza à tabela textos_legais_uf no banco.
// null = texto único federal (não varia por estado).
// obs = fallback quando o banco ainda não tem texto para a UF.
const NATUREZAS_VENDA = [
  { codigo: "6.501",    cfop_tipo: "exportacao_fim_espec_pf",
    descricao: "Venda com Fim Específico de Exportação — Produtor PF (CFOP 6.501)",
    obs: "Venda com fim específico de exportação. ICMS suspenso conforme art. 7º, inciso II da Lei Complementar 87/1996 e legislação estadual. PIS/COFINS imunes conforme art. 149-A da CF/88. Funrural retido pelo adquirente nos termos do art. 25 da Lei 8.212/1991." },
  { codigo: "6.501.PJ", cfop_tipo: "exportacao_fim_espec_pj",
    descricao: "Venda com Fim Específico de Exportação — Produtor PJ (CFOP 6.501)",
    obs: "Venda com fim específico de exportação. ICMS suspenso conforme art. 7º, inciso II da Lei Complementar 87/1996 e legislação estadual. PIS/COFINS imunes conforme art. 149-A da CF/88." },
  { codigo: "6.101",    cfop_tipo: "venda_interestadual_pf",
    descricao: "Venda de Produção — Interestadual / Produtor PF (CFOP 6.101)",
    obs: "ICMS diferido conforme legislação estadual aplicável ao produtor rural. Isento de PIS/COFINS conforme art. 10, inciso VI da Lei 10.925/2004. Funrural retido na fonte pelo adquirente conforme art. 25 da Lei 8.212/1991." },
  { codigo: "6.101.PJ", cfop_tipo: "venda_interestadual_pj",
    descricao: "Venda de Produção — Interestadual / Produtor PJ (CFOP 6.101)",
    obs: "ICMS diferido conforme legislação estadual aplicável ao produtor rural. Isento de PIS/COFINS conforme art. 10, inciso VI da Lei 10.925/2004." },
  { codigo: "5.101",    cfop_tipo: "venda_interna_pf",
    descricao: "Venda de Produção — Interna (mesma UF) / Produtor PF (CFOP 5.101)",
    obs: "ICMS diferido conforme legislação estadual aplicável ao produtor rural. Funrural retido na fonte pelo adquirente conforme art. 25 da Lei 8.212/1991." },
  { codigo: "5.101.PJ", cfop_tipo: "venda_interna_pj",
    descricao: "Venda de Produção — Interna (mesma UF) / Produtor PJ (CFOP 5.101)",
    obs: "ICMS diferido conforme legislação estadual aplicável ao produtor rural." },
  { codigo: "5.501",    cfop_tipo: "exportacao_fim_espec_interna",
    descricao: "Venda com Fim Específico de Exportação — Interna (mesma UF) (CFOP 5.501)",
    obs: "Venda com fim específico de exportação. Operação interna — ICMS suspenso conforme art. 7º, inciso II da Lei Complementar 87/1996 e legislação estadual. PIS/COFINS imunes conforme art. 149-A da CF/88." },
  { codigo: "7.101",    cfop_tipo: null,
    descricao: "Exportação Direta pelo Produtor (CFOP 7.101)",
    obs: "Exportação direta. Operação imune de ICMS, PIS, COFINS e Funrural conforme art. 149-A da CF/88 e art. 14 da Lei 11.945/2009." },
  { codigo: "6.905",    cfop_tipo: null,
    descricao: "Remessa para Armazém Geral — Interestadual (CFOP 6.905)",
    obs: "Remessa para depósito em armazém geral de terceiros. Operação não configura venda. Não incide ICMS, PIS, COFINS nem Funrural." },
  { codigo: "5.905",    cfop_tipo: null,
    descricao: "Remessa para Armazém Geral — Interna (mesma UF) (CFOP 5.905)",
    obs: "Remessa para depósito em armazém geral no mesmo estado. Operação não configura venda. Não incide ICMS, PIS, COFINS nem Funrural." },
  { codigo: "6.934",    cfop_tipo: null,
    descricao: "Remessa Simbólica para Armazenagem — Interestadual (CFOP 6.934)",
    obs: "Remessa simbólica de mercadoria depositada em armazém geral. Não constitui fato gerador de receita. ICMS não tributado (CST 41)." },
  { codigo: "5.934",    cfop_tipo: null,
    descricao: "Remessa Simbólica para Armazenagem — Interna (mesma UF) (CFOP 5.934)",
    obs: "Remessa simbólica de mercadoria depositada em armazém geral. Não constitui fato gerador de receita. ICMS não tributado (CST 41)." },
  { codigo: "6.949",    cfop_tipo: null,
    descricao: "Outra Saída de Mercadoria Não Especificada — Interestadual (CFOP 6.949)",
    obs: "Outra saída de mercadoria ou prestação de serviço não especificada. Operação não configura venda. ICMS não tributado (CST 41)." },
  { codigo: "5.949",    cfop_tipo: null,
    descricao: "Outra Saída de Mercadoria Não Especificada — Interna (mesma UF) (CFOP 5.949)",
    obs: "Outra saída de mercadoria ou prestação de serviço não especificada. Operação não configura venda. ICMS não tributado (CST 41)." },
  { codigo: "6.906",    cfop_tipo: null,
    descricao: "Retorno de Armazém Geral — Interestadual (CFOP 6.906)",
    obs: "Retorno de mercadoria depositada em armazém geral. Natureza espelho da remessa. Não incide tributo." },
  { codigo: "5.906",    cfop_tipo: null,
    descricao: "Retorno de Armazém Geral — Interna (mesma UF) (CFOP 5.906)",
    obs: "Retorno de mercadoria depositada em armazém geral no mesmo estado. Não incide tributo." },
  { codigo: "6.117",    cfop_tipo: "faturamento_antecipado",
    descricao: "Remessa Simbólica — Entrega Futura (CFOP 6.117)",
    obs: "Faturamento antecipado. NF simbólica sem movimentação física de mercadoria. ICMS diferido conforme legislação estadual aplicável ao produtor rural." },
  { codigo: "6.119",    cfop_tipo: "venda_a_ordem",
    descricao: "Remessa para Venda à Ordem (CFOP 6.119)",
    obs: "Venda à ordem — operação triangular. ICMS diferido conforme legislação estadual aplicável ao produtor rural." },
  { codigo: "6.923",    cfop_tipo: "remessa_ordem",
    descricao: "Remessa por Conta e Ordem de Terceiros — Venda à Ordem (CFOP 6.923)",
    obs: "Remessa de mercadoria por conta e ordem de terceiros em venda à ordem. Esta NF acompanha o transporte fisicamente e deve referenciar a chave da NF de venda simbólica (CFOP 6.101/6.501). ICMS diferido conforme legislação estadual aplicável ao produtor rural." },
];
const NATUREZAS_DEVOLUCAO = [
  { codigo: "6.555", descricao: "Devolução de bem do ativo de terceiro — interestadual (CFOP 6.555)", obs: "Devolução de bem do ativo imobilizado de terceiro, recebido para uso no estabelecimento." },
  { codigo: "5.555", descricao: "Devolução de bem do ativo de terceiro — interna (CFOP 5.555)", obs: "Devolução de bem do ativo imobilizado de terceiro, recebido para uso no estabelecimento." },
  { codigo: "5.909", descricao: "Retorno de bem recebido em comodato — interna (CFOP 5.909)", obs: "Retorno de bem recebido por conta de contrato de comodato. Não incidência do ICMS." },
  { codigo: "6.909", descricao: "Retorno de bem recebido em comodato — interestadual (CFOP 6.909)", obs: "Retorno de bem recebido por conta de contrato de comodato. Não incidência do ICMS." },
  { codigo: "5.913", descricao: "Retorno de mercadoria recebida para demonstração — interna (CFOP 5.913)", obs: "Retorno de mercadoria recebida para demonstração." },
  { codigo: "6.913", descricao: "Retorno de mercadoria recebida para demonstração — interestadual (CFOP 6.913)", obs: "Retorno de mercadoria recebida para demonstração." },
  { codigo: "5.916", descricao: "Retorno de mercadoria recebida para conserto — interna (CFOP 5.916)", obs: "Retorno de mercadoria recebida para conserto ou reparo. ICMS suspenso." },
  { codigo: "6.916", descricao: "Retorno de mercadoria recebida para conserto — interestadual (CFOP 6.916)", obs: "Retorno de mercadoria recebida para conserto ou reparo. ICMS suspenso." },
  { codigo: "2.201", descricao: "Devolução de venda de produção — interestadual (CFOP 2.201)", obs: "Devolução de mercadoria originada em venda interestadual. ICMS diferido estornado conforme emissão original. Funrural não incide sobre devolução." },
  { codigo: "1.201", descricao: "Devolução de venda de produção — intraestadual (CFOP 1.201)", obs: "Devolução de mercadoria originada em venda intraestadual. ICMS diferido estornado conforme emissão original." },
  { codigo: "2.202", descricao: "Devolução de mercadoria adquirida — interestadual (CFOP 2.202)", obs: "Devolução de mercadoria adquirida para comercialização. Operação interestadual." },
  { codigo: "1.202", descricao: "Devolução de mercadoria adquirida — intraestadual (CFOP 1.202)", obs: "Devolução de mercadoria adquirida para comercialização. Operação intraestadual." },
  { codigo: "5.410", descricao: "Devolução de compra p/ industrialização ou produção rural com ST — interna (CFOP 5.410)", obs: "Devolução de compra para industrialização ou produção rural, em operação com mercadoria sujeita ao regime de substituição tributária. ICMS cobrado anteriormente por substituição tributária (CST 60)." },
  { codigo: "6.410", descricao: "Devolução de compra p/ industrialização ou produção rural com ST — interestadual (CFOP 6.410)", obs: "Devolução de compra para industrialização ou produção rural, em operação com mercadoria sujeita ao regime de substituição tributária. ICMS cobrado anteriormente por substituição tributária (CST 60)." },
  { codigo: "5.411", descricao: "Devolução de compra p/ comercialização com ST — interna (CFOP 5.411)", obs: "Devolução de compra para comercialização em operação com mercadoria sujeita ao regime de substituição tributária. ICMS cobrado anteriormente por substituição tributária (CST 60)." },
  { codigo: "6.411", descricao: "Devolução de compra p/ comercialização com ST — interestadual (CFOP 6.411)", obs: "Devolução de compra para comercialização em operação com mercadoria sujeita ao regime de substituição tributária. ICMS cobrado anteriormente por substituição tributária (CST 60)." },
  { codigo: "5.413", descricao: "Devolução de mercadoria p/ uso ou consumo com ST — interna (CFOP 5.413)", obs: "Devolução de mercadoria destinada ao uso ou consumo, em operação com mercadoria sujeita ao regime de substituição tributária. ICMS cobrado anteriormente por substituição tributária (CST 60)." },
  { codigo: "6.413", descricao: "Devolução de mercadoria p/ uso ou consumo com ST — interestadual (CFOP 6.413)", obs: "Devolução de mercadoria destinada ao uso ou consumo, em operação com mercadoria sujeita ao regime de substituição tributária. ICMS cobrado anteriormente por substituição tributária (CST 60)." },
  { codigo: "5.556", descricao: "Devolução de compra de material de uso ou consumo — interna (CFOP 5.556)", obs: "Devolução de compra de material de uso ou consumo. ICMS com base de cálculo reduzida (CST 20)." },
  { codigo: "6.556", descricao: "Devolução de compra de material de uso ou consumo — interestadual (CFOP 6.556)", obs: "Devolução de compra de material de uso ou consumo. ICMS com base de cálculo reduzida (CST 20)." },
];
// Produtos agrícolas do CLIENTE (todas as fazendas): o cadastro é a fonte do nome, NCM e unidade do item da NF de venda.
// Antes buscava só a fazenda selecionada — fazenda sem cadastro próprio caía sempre na tabela fixa.
async function produtosAgricolasDoCliente(contaId: string | null | undefined, fazendaId: string | null | undefined) {
  const { data: fzs } = contaId ? await supabase.from("fazendas").select("id").eq("conta_id", contaId) : { data: null };
  const ids = (fzs ?? []).map(f => f.id as string);
  if (!ids.length && fazendaId) ids.push(fazendaId);
  return supabase.from("insumos").select("id,nome,ncm,cultura_id,subgrupo,unidade,ativo").in("fazenda_id", ids.length ? ids : [""])
    .eq("categoria", "produto_agricola").or("ativo.is.null,ativo.eq.true").order("nome");
}
// kg por saca de referência para conversão de preço R$/sc → R$/kg
const KG_SACA: Record<string, number> = {
  "Soja": 60, "Milho 1ª": 60, "Milho 2ª (Safrinha)": 60,
  "Sorgo": 60, "Trigo": 60, "Feijão": 60, "Algodão": 15,
};
const kgSaca = (produto: string) => KG_SACA[produto] ?? 60;

// ── Tipos ─────────────────────────────────────────────────────────────────────
type NFeItem = {
  id: string; tipo_item: string; item: string; ncm: string;
  quantidade: string; unidade: string; valor_unitario: string;
  valor_total: number; valor_financeiro: number; cclass_trib: string;
  /** Produto agrícola do cadastro escolhido no item (NF avulsa): dele vêm nome, NCM e unidade */
  produto_id?: string;
};
type TabCamposNFe = "produtor" | "destinatario" | "operacoes" | "transportador" | "retirada" | "fiscal" | "obs" | "pontualidade";
type Passo  = "origem" | "contrato" | "romaneio" | "retorno_origem" | "form" | "nf_vinculada";
type TipoAvulsa = "venda" | "remessa" | "devolucao" | "retorno" | "";

// ── Estado inicial do formulário ───────────────────────────────────────────────
const FVENDA_INICIAL = {
  tipo_nota: "propria" as "propria" | "terceiros", produtor_id: "", ie_id: "", safra_id: "",
  destinatario: "", cnpj: "",
  dest_endereco: "", dest_numero: "", dest_bairro: "", dest_cep: "", dest_fone: "",
  dest_cidade: "", dest_uf: "", dest_municipio_ibge: "",
  dest_tipo_pessoa: "juridica" as "fisica" | "juridica", dest_ie: "", dest_deposito: false,
  cfop: "6.501", red_bc: "", aliq_icms: "", cst_icms: "", natureza_texto: "", uso_imediato: false, modelo_nf: "55", serie: "1",
  data_emissao: "", data_saida: "", hora_saida: "", dep_op: "",
  nota_livre: false, impressa: false, fiscal: true, enviar_dt_saida: true,
  transp_cadastrada: false, transportadora: "", frete_conta: "1",
  transp_endereco: "", transp_numero: "", transp_cidade: "",
  transp_tipo_pessoa: "juridica" as "fisica" | "juridica", transp_cpf_cnpj: "", transp_ie: "",
  placa: "", uf_placa: "", peso_bruto: "0,00", peso_liquido: "0,00",
  especie: "", marca: "", nr_volume: "", qt_volumes: "0,00",
  local_retirada: "", local_entrega: "",
  nr_guia_icms: "", num_nfp: "", serie_nfp: "", data_nfp: "",
  situacao: "", nota_substituida: "", nota_substituta: "",
  grupo_vendedor: "", comprador: "", data_lancamento: "", propriedade: "",
  empreendimento: "", criterio_rateio: "", obs_manual: "", obs_legal: "",
  observacao: NATUREZAS_VENDA[0].obs,
  ncm: "1201.90.00", unidade: "sc", quantidade: "", valorUnitario: "",
  contrato_numero: "", // referência ao contrato faturado
  romaneio_id:     "", // id do romaneio faturado
  romaneio_numero: "", // nº do romaneio para obs da NF
  nf_ref_chave:    "", // chave da NF referenciada (<NFref>) — obrigatória em 6.923 e entrega futura
  nf_ref_numero:   "", // número legível da NF referenciada
  faturamento_direto: false, // NF do contrato sem romaneio
  peso_aproximado:    false, // peso informado à mão, a conferir na balança de destino
  complementar_de:    "",    // NF de origem, quando esta é a NF-e complementar (finNFe 2)
};

// Devolução de bem de terceiro: finalidade de devolução e NF de remessa referenciada são obrigatórias na SEFAZ
// Devolução/retorno de bem de terceiro (5555/6555, 5909/6909, 5913/6913, 5916/6916): referencia a NF de remessa recebida
const ehDevolucaoBem = (cfop: string) => ehRetornoBemTerceiro(cfop);

const FRETES = [
  { v: "0", l: "Por conta do Emitente (CIF)" }, { v: "1", l: "Por conta do Destinatário (FOB)" },
  { v: "2", l: "Por conta de Terceiros" },       { v: "9", l: "Sem frete" },
];

// ── Helpers ───────────────────────────────────────────────────────────────────
const fmtData  = (iso: string) => { const [y, m, d] = iso.split("-"); return `${d}/${m}/${y}`; };
const fmtR$    = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const aplicarMascara = (raw: string) => {
  const nums = raw.replace(/\D/g, "");
  if (!nums) return "";
  return (Number(nums) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
// 4 casas decimais — para valor unitário em R$/kg (ex: 0,1523)
const aplicarMascara4 = (raw: string) => {
  const nums = raw.replace(/\D/g, "");
  if (!nums) return "";
  return (Number(nums) / 10000).toLocaleString("pt-BR", { minimumFractionDigits: 4, maximumFractionDigits: 4 });
};
const desmascarar = (s: string) => Number(s.replace(/\./g, "").replace(",", ".")) || 0;

const corStatus = (s: string) => (({
  autorizada:   { bg: "#E8E8E8", color: "#0D0D0D", label: "Autorizada",   icone: "✓" },
  rejeitada:    { bg: "#FCEBEB", color: "#791F1F", label: "Rejeitada",    icone: "✗" },
  em_digitacao: { bg: "#FAEEDA", color: "#633806", label: "Processando…", icone: "⟳" },
  cancelada:    { bg: "#F1EFE8", color: "#666",    label: "Cancelada",    icone: "○" },
  denegada:     { bg: "#FCEBEB", color: "#791F1F", label: "Denegada",     icone: "✗" },
} as Record<string, {bg:string;color:string;label:string;icone:string}>)[s] ?? { bg:"#F1EFE8", color:"#666", label:s, icone:"·" });

// ── Estilos base ──────────────────────────────────────────────────────────────
const inp: React.CSSProperties = { width:"100%", padding:"7px 9px", border:"0.5px solid var(--border-table)", borderRadius:7, fontSize:12, color:"var(--text-1)", background:"var(--bg-card)", boxSizing:"border-box", outline:"none" };
const lbl: React.CSSProperties = { fontSize:10, color:"var(--text-2)", marginBottom:3, display:"block" };
const btnV: React.CSSProperties = { padding:"8px 18px", background:"#2A2A2A", color:"#fff", border:"none", borderRadius:8, fontWeight:600, cursor:"pointer", fontSize:13 };
const btnR: React.CSSProperties = { padding:"8px 18px", border:"0.5px solid var(--border-table)", borderRadius:8, background:"transparent", cursor:"pointer", fontSize:13 };

// ═══════════════════════════════════════════════════════════════════════════════
function FaturamentoInner() {
  const { fazendaId, fazendaIds, contaId } = useAuth();
  const searchParams   = useSearchParams();
  const router = useRouter();
  // Modo vindo do menu Documentos Fiscais → Saídas (contrato / avulsa) ou da tela Remessas (remessa de grãos)
  const modo = lerModoFaturamento(searchParams.get("modo"));

  const [notas,        setNotas]        = useState<NotaFiscal[]>([]);
  const [contratos,    setContratos]    = useState<Contrato[]>([]);
  const [produtores,   setProdutores]   = useState<Produtor[]>([]);
  const [pessoas,      setPessoas]      = useState<Pessoa[]>([]);
  const [prodAgricolas,setProdAgricolas]= useState<Insumo[]>([]);
  const [avisoProdutoNf, setAvisoProdutoNf] = useState("");
  // Comprador do contrato com cadastro incompleto (sem CNPJ, IE, endereço…): a NF sai com o destinatário em branco nesses campos
  const [avisoDestinatario, setAvisoDestinatario] = useState("");   // item da NF sem produto/NCM no cadastro
  const [loading,   setLoading]   = useState(true);
  const [filtroAba, setFiltroAba] = useState<"todas"|"processando"|"autorizadas"|"rejeitadas"|"canceladas">("todas");
  const [buscaNota, setBuscaNota] = useState("");

  // ── Modal de emissão ─────────────────────────────────────────────────────
  const [modalAberto,         setModalAberto]         = useState(false);
  const [passo,                setPasso]               = useState<Passo>("origem");
  const [tipoAvulsa,           setTipoAvulsa]          = useState<TipoAvulsa>("");
  const [buscaContrato,        setBuscaContrato]       = useState("");
  const [contratoSelecionado,  setContratoSelecionado] = useState<Contrato | null>(null);
  const [romaneios,            setRomaneios]           = useState<Romaneio[]>([]);
  const [tabNFe,       setTabNFe]      = useState<AbaEmissaoNfe>("emitente");
  const [operacaoFiscalId,setOperacaoFiscalId]=useState("");
  const [variaveisFiscais,setVariaveisFiscais]=useState<Record<string,string>>({});
  useEffect(()=>{if(!modalAberto){setOperacaoFiscalId("");setVariaveisFiscais({});}},[modalAberto]);
  const [fVenda,       setFVenda]      = useState(() => ({
    ...FVENDA_INICIAL,
    data_emissao: hojeLocal(),
    data_saida:   hojeLocal(),
    hora_saida:   new Date().toTimeString().slice(0, 8),
  }));
  const fv = (k: Partial<typeof FVENDA_INICIAL>) => setFVenda(p => ({ ...p, ...k }));
  const [nfeItens,    setNfeItens]    = useState<NFeItem[]>([]);
  const [emitindo,    setEmitindo]    = useState(false);
  const [erroForm,    setErroForm]    = useState<string|null>(null);
  // Retorno de Armazém Geral — guarda a NF de Remessa de origem para marcar "retornada" após emitir
  const [retornoOrigemId, setRetornoOrigemId] = useState<string | null>(null);
  const [nfEmitida,   setNfEmitida]   = useState<{numero:string;chave?:string;cfop:string;venda_a_ordem:boolean;entrega_futura:boolean}|null>(null);
  const [anosSafra,   setAnosSafra]   = useState<{id:string;descricao:string}[]>([]);
  const [,             setFazendas]     = useState<{id:string;nome:string;municipio?:string;estado?:string}[]>([]);
  const [fazNFe,       setFazNFe]       = useState<string>("");
  const [fazendaUF,    setFazendaUF]    = useState("");
  const [fazendaNome,  setFazendaNome]  = useState("");
  const [fazendaCidade,setFazendaCidade]= useState("");
  const [allTextos,   setAllTextos]    = useState<{uf:string;cfop_tipo:string;texto:string}[]>([]);
  const [textosUF,    setTextosUF]     = useState<Record<string, string>>({});
  // IDs vindos via URL (?romaneio_id=&contrato_id=) para deep-link do botão "Faturar"
  const [deepLinkPendente, setDeepLinkPendente] = useState<{romaneio_id:string;contrato_id:string}|null>(null);
  // Rascunho aberto no formulário (cópia de NF emitida): salvar e emitir gravam nesta mesma linha, sem criar outra
  const [rascunhoId, setRascunhoId] = useState<string | null>(null);
  const novoRascunhoId = useRef<string | null>(null);
  const salvandoRascunhoRef = useRef(false);
  const [rascunhoOrigem, setRascunhoOrigem] = useState("");
  const [salvandoRascunho, setSalvandoRascunho] = useState(false);
  // Faturar direto, sem romaneio
  const [pesoDireto, setPesoDireto] = useState("");
  const [pesoAproximado, setPesoAproximado] = useState(true);
  const [precoContrato, setPrecoContrato] = useState<{ precoKg: number; aviso: string } | null>(null);
  // IE que o formulário deve assumir quando as IEs do produtor carregarem (do contrato ou do rascunho)
  const ieAlvo = useRef<string | null>(null);
  // Módulos fiscais disponíveis para a fazenda emitente (fiscal_pf_xxx / fiscal_emp_xxx)
  const [fiscalModulos, setFiscalModulos] = useState<{modulo: string; config: Record<string,string>}[]>([]);
  // IEs do produtor selecionado (produtor rural pode ter múltiplas IEs — uma por propriedade)
  const [iesProdutor, setIesProdutor] = useState<ProdutorIE[]>([]);

  // totais em tempo real
  const totalItens     = nfeItens.reduce((s, i) => s + i.valor_total, 0);
  const totalFinanceiro= nfeItens.reduce((s, i) => s + i.valor_financeiro, 0);

  // Retorna o texto legal correto para a UF da fazenda; cai para nat.obs se não existir no banco
  const textoNat = (nat: { cfop_tipo?: string | null; obs: string }) =>
    (nat.cfop_tipo && textosUF[nat.cfop_tipo]) ? textosUF[nat.cfop_tipo] : nat.obs;

  // ── Carga inicial ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (!fazendaId && !contaId) return;
    // Captura deep-link antes de carregar (URL params ficam disponíveis só no client)
    const romId  = searchParams.get("romaneio_id");
    const contrId = searchParams.get("contrato_id");
    if (contrId) setDeepLinkPendente({ romaneio_id: romId ?? "", contrato_id: contrId });

    Promise.all([
      listarFazendasDaConta(contaId, fazendaId),  // todas as fazendas da conta
      listarProdutoresDaConta(contaId ?? "", fazendaId ?? ""),
      listarPessoasDaConta(fazendaId ?? ""),
      listarContratos(fazendaIds.length ? fazendaIds : (fazendaId ?? "")),
      listarAnosSafra(fazendaId ?? ""),
      produtosAgricolasDoCliente(contaId, fazendaId),
      supabase.from("fazendas").select("estado, nome, municipio").eq("id", fazendaId ?? "").single(),
      supabase.from("textos_legais_uf").select("uf, cfop_tipo, texto"),
      supabase.from("configuracoes_modulo").select("modulo, config").in("fazenda_id", fazendaIds.length ? fazendaIds : [fazendaId ?? ""]).or("modulo.like.fiscal_pf_%,modulo.like.fiscal_emp_%"),
    ]).then(([fzs, p, pe, c, as_, pa, faz, tlu, fm]) => {
      setFazendas(fzs);
      setProdutores(p);
      setPessoas(pe);
      setContratos(c.filter(c => c.tipo === "venda" || !c.tipo));
      setAnosSafra([...as_].sort((a, b) => b.descricao.localeCompare(a.descricao)));
      setProdAgricolas((pa.data ?? []) as Insumo[]);
      const fazData = (faz as {data?: {estado?: string; nome?: string; municipio?: string}}).data;
      const uf = fazData?.estado ?? "";
      setFazendaUF(uf);
      setFazendaNome(fazData?.nome ?? "");
      setFazendaCidade(fazData?.municipio ?? "");
      // Textos legais: guarda tudo e constrói mapa com fallback BR → UF específica
      const rows = (tlu as {data?: {uf: string; cfop_tipo: string; texto: string}[]}).data ?? [];
      setAllTextos(rows);
      const mapa: Record<string, string> = {};
      rows.filter(r => r.uf === "BR").forEach(r => { mapa[r.cfop_tipo] = r.texto; });
      if (uf) rows.filter(r => r.uf === uf).forEach(r => { mapa[r.cfop_tipo] = r.texto; });
      setTextosUF(mapa);
      setFiscalModulos((fm as {data?: {modulo: string; config: Record<string,string>}[]}).data ?? []);
      // NF-es de todas as fazendas da conta
      const allIds = fzs.map((f: {id:string}) => f.id);
      if (allIds.length) {
        supabase.from("notas_fiscais").select("*").in("fazenda_id", allIds).eq("tipo","saida")
          .order("created_at", { ascending: false })
          .then(({ data }) => setNotas(data ?? []));
      }
    }).catch(console.error).finally(() => setLoading(false));
  }, [fazendaId, fazendaIds, contaId, searchParams]);

  // ── Fazenda emitente = fazenda da IE escolhida (senão a do produtor). Listas são do cliente inteiro e
  //    não mudam; aqui só os dados da fazenda que emite (UF, textos legais da UF).
  useEffect(() => {
    let vivo = true;
    const ie = iesProdutor.find(i => i.id === fVenda.ie_id);
    (async () => {
      const fid = ie?.fazenda_id || (await fazendaDoProdutor(fVenda.produtor_id));
      if (vivo && fid) setFazNFe(fid);
    })();
    return () => { vivo = false; };
  }, [fVenda.ie_id, fVenda.produtor_id, iesProdutor]);

  useEffect(() => {
    if (!fazNFe) return;
    supabase.from("fazendas").select("estado, nome, municipio").eq("id", fazNFe).single()
      .then(({ data: fazData }) => {
        const uf = fazData?.estado ?? "";
        setFazendaUF(uf);
        setFazendaNome(fazData?.nome ?? "");
        setFazendaCidade(fazData?.municipio ?? "");
        // Reconstrói mapa textosUF para a UF da fazenda emitente
        const mapa: Record<string, string> = {};
        allTextos.filter(r => r.uf === "BR").forEach(r => { mapa[r.cfop_tipo] = r.texto; });
        if (uf) allTextos.filter(r => r.uf === uf).forEach(r => { mapa[r.cfop_tipo] = r.texto; });
        setTextosUF(mapa);
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fazNFe]);

  // ── Deep-link: abrir direto no romaneio passado via URL ──────────────────
  const preencherDeRomaneioCallback = useCallback(preencherDeRomaneio, [pessoas, contratoSelecionado]); // eslint-disable-line
  useEffect(() => {
    if (!deepLinkPendente || loading || contratos.length === 0) return;
    const { romaneio_id, contrato_id } = deepLinkPendente;
    const contrato = contratos.find(c => c.id === contrato_id);
    if (!contrato) return;
    setDeepLinkPendente(null); // executa só uma vez
    if (!romaneio_id) { // Vindo do contrato: abre direto a escolha entre romaneio e faturamento direto
      abrirModal();
      selecionarContrato(contrato);
      return;
    }
    // Carrega romaneios do contrato e abre o wizard já no romaneio correto
    supabase.from("romaneios").select("*").eq("contrato_id", contrato_id).order("data", { ascending: false })
      .then(({ data }) => {
        const roms = data ?? [];
        const rom  = roms.find(r => r.id === romaneio_id);
        if (!rom) return;
        setContratoSelecionado(contrato);
        setRomaneios(roms);
        // Pré-preenche e abre modal direto no passo "form"
        const hoje  = hojeLocal();
        const agora = new Date().toTimeString().slice(0, 8);
        setFVenda({ ...FVENDA_INICIAL, data_emissao: hoje, data_saida: hoje, hora_saida: agora });
        setNfeItens([]); setAvisoProdutoNf(""); setAvisoDestinatario("");
        setTabNFe("emitente");
        setModalAberto(true);
        // O contrato vai como argumento: o estado recém-definido ainda não está disponível aqui
        void preencherDoContrato(contrato, { romaneio: rom as Romaneio, kg: rom.peso_classificado_kg ?? rom.peso_liquido_kg ?? 0 });
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deepLinkPendente, loading, contratos]);

  // Duplicar vindo do Monitor de NF-e: cria o rascunho uma vez só, depois que os cadastros carregaram
  const duplicarFeito = useRef(false);
  useEffect(() => {
    const idComplemento = searchParams.get("complementar");
    const idCorrigir = searchParams.get("corrigir");
    const idEditar = searchParams.get("editar_nota");
    const id = searchParams.get("duplicar") ?? idComplemento ?? idCorrigir ?? idEditar;
    if (!id || loading || duplicarFeito.current) return;
    duplicarFeito.current = true;
    window.history.replaceState(null, "", "/comercial/faturamento");
    supabase.from("notas_fiscais").select("*").eq("id", id).maybeSingle().then(({ data }) => {
      if (idEditar) {
        if (data && vendaPendenteEditavel(data as NotaFiscal)) abrirRascunho(data as NotaFiscal);
        else alert("Rascunho indisponível para edição. Consulte o Painel de Notas.");
      } else if (data && idCorrigir && (data as NotaFiscal).status === "rejeitada") abrirRascunho(data as NotaFiscal);
      else if (data && idComplemento && (data as NotaFiscal).status === "autorizada") abrirComplemento(data as NotaFiscal);
      else if (data && !idComplemento && !idCorrigir && podeDuplicarNota(data as NotaFiscal)) void duplicarNota(data as NotaFiscal);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, searchParams]);

  // Expedição → NF de remessa da carga (transbordo/armazém): abre a remessa já ligada ao romaneio, que recebe a NF ao autorizar
  const remessaFeita = useRef(false);
  useEffect(() => {
    const romId = searchParams.get("remessa_romaneio");
    if (!romId || loading || remessaFeita.current) return;
    remessaFeita.current = true;
    window.history.replaceState(null, "", "/comercial/faturamento");
    queueMicrotask(() => {
      abrirModal();
      setTipoAvulsa("remessa");
      preencherAvulsa("remessa", "6.905");
      fv({ romaneio_id: romId });
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, searchParams]);

  // Carrega IEs do produtor selecionado (pode ter múltiplas — uma por propriedade no MT)
  useEffect(() => {
    if (!fVenda.produtor_id) { setIesProdutor([]); return; }
    listarIEsDoProdutor(fVenda.produtor_id).then(list => {
      setIesProdutor(list);
      const alvo = ieAlvo.current;
      ieAlvo.current = null;
      const daNota = alvo ? list.find(ie => ie.id === alvo || ie.inscricao_estadual === alvo) : undefined;
      if (daNota) fv({ ie_id: daNota.id });
      else if (list.length === 1) fv({ ie_id: list[0].id });
      else fv({ ie_id: "" });
    }).catch(() => setIesProdutor([]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fVenda.produtor_id]);

  // ── Abrir modal ───────────────────────────────────────────────────────────
  function abrirModal() {
    const hoje  = hojeLocal();
    const agora = new Date().toTimeString().slice(0, 8);
    setFVenda({ ...FVENDA_INICIAL, data_emissao: hoje, data_saida: hoje, hora_saida: agora });
    setNfeItens([]); setAvisoProdutoNf(""); setAvisoDestinatario("");
    setTabNFe("emitente");
    setPasso("origem");
    setTipoAvulsa("");
    setBuscaContrato("");
    setContratoSelecionado(null);
    setRomaneios([]);
    setErroForm(null);
    setFazNFe(fazendaId ?? ""); // provisório: passa a ser a fazenda da IE escolhida
    setRetornoOrigemId(null);
    setRascunhoId(null); setRascunhoOrigem(""); novoRascunhoId.current = null;
    setPesoDireto(""); setPesoAproximado(true); setPrecoContrato(null);
    setModalAberto(true);
  }

  // Pelo menu, a emissão já abre no tipo escolhido: contrato → escolher o contrato; avulsa → formulário de venda
  function abrirNova() {
    abrirModal();
    if (modo === "contrato") setPasso("contrato");
    else if (modo === "avulsa") { setTipoAvulsa("venda"); preencherAvulsa("venda", "6.501"); }
    else if (modo === "devolucao") { setTipoAvulsa("devolucao"); preencherAvulsa("devolucao", "5.909"); }
  }

  // ── Recebimento por carga: NF-e autorizada de contrato com essa opção abate o CR do contrato e vira CR da carga ──
  async function vincularCargaContrato(nota: NotaFiscal) {
    const dj = (nota.dados_nf_json ?? {}) as Record<string, unknown>;
    if (!dj.contrato_id || !dj.recebimento_por_carga) return;
    if (dj.peso_aproximado === true) return; // NF aproximada: o CR nasce quando chegar o romaneio do recebedor
    try {
      const r = await fetch("/api/contratos/faturar-carga", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "vincular", contrato_id: dj.contrato_id, nota_fiscal_id: nota.id }) });
      const j = await r.json().catch(() => ({})) as { ok?: boolean; error?: string; aviso?: string };
      if (!j.ok) alert(`NF-e autorizada, mas o CR da carga não foi gerado: ${j.error ?? `HTTP ${r.status}`}\n\nVincule a NF pelo contrato (Comercialização → contrato → Faturamentos por carga).`);
      else if (j.aviso) alert(`CR da carga gerado. Atenção: ${j.aviso}`);
    } catch (e) { alert(`NF-e autorizada, mas o CR da carga não foi gerado: ${String(e)}`); }
  }

  // ── Selecionar contrato → carrega romaneios e vai ao passo romaneio ─────────
  async function selecionarContrato(contrato: Contrato) {
    setContratoSelecionado(contrato);
    // Carrega romaneios deste contrato
    const { data } = await supabase
      .from("romaneios")
      .select("*")
      .eq("contrato_id", contrato.id)
      .order("data", { ascending: false });
    setRomaneios(data ?? []);
    setPesoDireto(""); setPesoAproximado(true); setPrecoContrato(null);
    setPasso("romaneio");
    setPrecoContrato(await carregarPrecoKg(contrato));
  }

  // Preço por kg da NF: pelo item do contrato; contrato em dólar converte para reais
  async function carregarPrecoKg(contrato: Contrato) {
    const { data: itens } = await supabase.from("contrato_itens").select("produto, unidade, quantidade, valor_total").eq("contrato_id", contrato.id);
    let ptax: number | null = null;
    if (contrato.moeda === "USD" && !contrato.cotacao_usd) {
      const r = await fetch(`/api/financeiro/ptax?data=${hojeLocal()}`).then(x => x.json()).catch(() => null) as { ptax?: number | null } | null;
      ptax = r?.ptax ?? null;
    }
    return precoKgDoContrato(contrato, itens ?? [], kgSaca(contrato.produto), ptax);
  }

  // NFs deste contrato faturadas sem romaneio: a carga, quando chegar como romaneio, não pode ser faturada de novo
  const notasDiretasDoContrato = (contratoId: string) => notas.filter(n => {
    const dj = (n.dados_nf_json ?? {}) as Record<string, unknown>;
    return dj.contrato_id === contratoId && notaAguardaRomaneio(n);
  });

  function faturarDireto() {
    const kg = parseFloat(pesoDireto.replace(/\./g, "").replace(",", ".")) || 0;
    if (!contratoSelecionado || kg <= 0) return;
    void preencherDoContrato(contratoSelecionado, { kg, direto: true, aproximado: pesoAproximado });
  }

  // ── Pré-preencher de contrato + romaneio (em kg) ──────────────────────────
  function preencherDeRomaneio(romaneio: Romaneio) {
    void preencherDoContrato(contratoSelecionado!, { romaneio, kg: romaneio.peso_classificado_kg ?? romaneio.peso_liquido_kg ?? 0 });
  }

  async function preencherDoContrato(contrato: Contrato, origem: { romaneio?: Romaneio; kg: number; direto?: boolean; aproximado?: boolean }) {
    const romaneio = origem.romaneio;
    // Comprador cadastrado depois que a tela abriu não está na lista: busca direto no cadastro (senão o destinatário vinha vazio)
    let comprador = pessoas.find(p => p.id === contrato.pessoa_id);
    if (!comprador && contrato.pessoa_id) {
      const { data: pDb } = await supabase.from("pessoas").select("*").eq("id", contrato.pessoa_id).maybeSingle();
      if (pDb) { comprador = pDb as Pessoa; setPessoas(prev => prev.some(x => x.id === pDb.id) ? prev : [...prev, pDb as Pessoa]); }
    }
    const faltando = !comprador ? ["cadastro do comprador (o contrato não está ligado a uma pessoa)"] : [
      !(comprador.cpf_cnpj ?? "").replace(/\D/g, "") && (comprador.tipo === "pf" ? "CPF" : "CNPJ"),
      !(comprador.inscricao_est ?? "").trim() && "Inscrição Estadual (ou ISENTO)",
      !(comprador.logradouro ?? "").trim() && "endereço",
      !(comprador.municipio_ibge ?? "").trim() && "município (código IBGE)",
    ].filter(Boolean) as string[];
    setAvisoDestinatario(faltando.length
      ? `${comprador?.nome ?? contrato.comprador ?? "Comprador"}: falta no cadastro ${faltando.join(", ")}. Complete em Cadastros → Entidades → Pessoas e Entidades (ou preencha aqui na aba Destinatário) antes de emitir.`
      : "");
    const cfopRaw  = contrato.cfop ?? "6.501";
    const cfopNorm = cfopRaw.includes(".") ? cfopRaw : cfopRaw.replace(/^(\d)(\d{3})$/, "$1.$2");
    const nat = NATUREZAS_VENDA.find(n => n.codigo.replace(/\./g,"").slice(0,4) === cfopNorm.replace(/\./g,"").slice(0,4));

    // No romaneio, o peso classificado (após descontos); no faturamento direto, o peso informado
    const pesoKg     = origem.kg;
    // contratos.preco é por saca: o preço por kg vem do item do contrato (e em reais, se o contrato for em dólar)
    const preco      = await carregarPrecoKg(contrato);
    const precoKg    = preco.precoKg;
    const valorTotal = +(pesoKg * precoKg).toFixed(2);

    const hoje  = hojeLocal();
    const agora = new Date().toTimeString().slice(0, 8);

    setFVenda({
      ...FVENDA_INICIAL,
      tipo_nota:       "propria",
      produtor_id:     contrato.produtor_id ?? "",
      safra_id:        contrato.ano_safra_id ?? "",
      destinatario:    comprador?.nome ?? contrato.comprador ?? "",
      cnpj:            comprador?.cpf_cnpj ?? "",
      dest_tipo_pessoa: comprador?.tipo === "pf" ? "fisica" : "juridica",
      dest_ie:         comprador?.inscricao_est ?? "",
      dest_endereco:   comprador?.logradouro ?? "",
      dest_numero:     comprador?.numero ?? "",
      dest_cidade:          comprador?.municipio ?? "",
      dest_uf:              comprador?.estado ?? "",
      dest_municipio_ibge:  comprador?.municipio_ibge ?? "",
      cfop:            cfopNorm,
      natureza_texto:  contrato.natureza_operacao ?? nat?.descricao ?? "",
      observacao:      nat ? textoNat(nat) : (contrato.observacao ?? ""),
      grupo_vendedor:  contrato.grupo_vendedor ?? "",
      comprador:       comprador?.nome ?? contrato.comprador ?? "",
      propriedade:     contrato.propriedade ?? "",
      // Transportador — vem do romaneio
      placa:           romaneio?.placa ?? "",
      peso_bruto:      aplicarMascara(String(Math.round((romaneio?.peso_bruto_kg ?? pesoKg) * 100))),
      peso_liquido:    aplicarMascara(String(Math.round(pesoKg * 100))),
      especie:         "Granel",
      data_emissao:    hoje,
      data_saida:      hoje,
      hora_saida:      agora,
      contrato_numero: contrato.numero ?? "",
      romaneio_id:     romaneio?.id ?? "",
      romaneio_numero: romaneio?.numero ?? "",
      faturamento_direto: origem.direto === true,
      peso_aproximado:    origem.aproximado === true,
    });
    ieAlvo.current = contrato.ie_id ?? null;

    // Operação fiscal: os padrões trazem duas para o mesmo CFOP (ex.: 5101 "Venda para Industrialização" e "Venda com
    // Fixação — Mercado a Termo", mesma CST, texto diferente) e o automático recusava a emissão. Pelo contrato dá para
    // escolher: preço a fixar / barter → a de fixação; preço fixo → a outra. Só escolhe quando sobra exatamente uma.
    try {
      const cfopDig = cfopNorm.replace(/\D/g, "");
      const interno = ["1", "5"].includes(cfopDig[0]);
      const ids = fazendaIds.length ? fazendaIds : fazendaId ? [fazendaId] : [];
      const { data: opsRows } = await supabase.from("operacoes_fiscais").select("id, nome, fazenda_id, cfop_interno, cfop_externo, vigencia_inicio, vigencia_fim")
        .in("fazenda_id", ids).eq("ativa", true);
      const hojeOp = hojeLocal();
      const aplica = (o: { cfop_interno?: string | null; cfop_externo?: string | null; vigencia_inicio?: string | null; vigencia_fim?: string | null }) =>
        ((interno ? o.cfop_interno : o.cfop_externo) ?? "").replace(/\D/g, "") === cfopDig
        && (!o.vigencia_inicio || o.vigencia_inicio <= hojeOp) && (!o.vigencia_fim || o.vigencia_fim >= hojeOp);
      const todas = (opsRows ?? []).filter(aplica);
      const daFaz = todas.filter(o => o.fazenda_id === (fazendaId ?? contrato.fazenda_id));
      const cand = daFaz.length ? daFaz : todas;
      if (cand.length > 1) {
        const ehFixacao = (n: string) => /fixa[cç][aã]o|a fixar|a termo/i.test(n);
        const aFixar = contrato.modalidade === "a_fixar" || contrato.modalidade === "barter" || contrato.a_fixar === true;
        const escolhidas = cand.filter(o => aFixar ? ehFixacao(o.nome) : !ehFixacao(o.nome));
        if (escolhidas.length === 1) setOperacaoFiscalId(escolhidas[0].id);
      }
    } catch { /* sem operação escolhida: o usuário escolhe na aba Itens e tributos */ }

    // Item único em kg — peso classificado após descontos
    // precoKg pode ter 3-4 casas decimais (ex: R$0,013/kg para milho R$0,78/sc÷60kg)
    // não usar aplicarMascara (trunca para 2 casas) — formatar diretamente com 4 casas
    const precoKgFmt = precoKg.toLocaleString("pt-BR", { minimumFractionDigits: 4, maximumFractionDigits: 10 });
    const cadProd = produtoDoContrato(prodAgricolas.filter(p => (p as { ativo?: boolean }).ativo !== false), contrato.produto_agricola_id, contrato.produto);
    const ncmCad = fmtNcm(cadProd?.ncm);
    const ncmRef = ncmPadraoDoProduto(contrato.produto)?.ncm;
    const produtoNf = { nome: cadProd?.nome ?? contrato.produto, ncm: ncmCad || ncmRef || "1201.90.00" };
    const diretas = romaneio ? notasDiretasDoContrato(contrato.id) : [];
    const avisoProduto = !cadProd
      ? `"${contrato.produto}" não está em Cadastros → Agrícola → Produtos Agrícolas: o NCM ${produtoNf.ncm} é o de referência${ncmRef ? "" : " (soja — confira!)"}. Cadastre o produto para a NF sair pelo cadastro.`
      : !ncmCad ? `"${cadProd.nome}" está sem NCM no cadastro: usado ${produtoNf.ncm} de referência${ncmRef ? "" : " (soja — confira!)"}. Preencha o NCM em Cadastros → Agrícola → Produtos Agrícolas.` : "";
    setAvisoProdutoNf([
      diretas.length ? `Este contrato já tem NF faturada sem romaneio (nº ${diretas.map(n => n.numero).join(", ")}): confira se esta carga já não foi faturada.` : "",
      preco.aviso, avisoProduto,
    ].filter(Boolean).join(" "));
    setNfeItens([{
      id: crypto.randomUUID(),
      tipo_item: "Produto",
      // Nome e NCM do cadastro de Produtos Agrícolas; sem cadastro (ou sem NCM), o NCM de referência de grão — com aviso
      item:      produtoNf.nome,
      ncm:       produtoNf.ncm,
      quantidade: String(pesoKg),
      unidade:   "kg",
      valor_unitario: precoKgFmt,
      valor_total: valorTotal,
      valor_financeiro: valorTotal,
      cclass_trib: "",
    }]);

    setPasso("form");
  }

  // ── Pré-preencher avulsa ──────────────────────────────────────────────────
  function preencherAvulsa(tipo: TipoAvulsa, cfop: string) {
    const nat = [...NATUREZAS_VENDA, ...NATUREZAS_DEVOLUCAO].find(n => n.codigo === cfop);
    const hoje  = hojeLocal();
    const agora = new Date().toTimeString().slice(0, 8);
    setFVenda(p => ({
      ...p,
      cfop,
      natureza_texto: nat?.descricao ?? "",
      observacao:     nat ? textoNat(nat) : "",
      data_emissao:   hoje,
      data_saida:     hoje,
      hora_saida:     agora,
    }));
    setNfeItens([]); setAvisoProdutoNf(""); setAvisoDestinatario("");
    setPasso("form");
  }

  // ── Duplicar NF: a cópia nasce como rascunho e abre para edição. Nada vai à SEFAZ até clicar em Emitir. ──
  async function duplicarNota(nota: NotaFiscal) {
    const dj = (nota.dados_nf_json ?? {}) as Record<string, unknown>;
    let numeracao: { numero: string; serie?: string | null } = { numero: "RASCUNHO" };
    try {
      const rn = await fetch("/api/fiscal/numeracao-nfe", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fazenda_id: nota.fazenda_id, modulo_key: dj.modulo_key, emit_ie_override: dj.emit_ie || undefined }) });
      if (rn.ok) {
        const n = await rn.json() as { serie: string | null; numero: number | null };
        if (n.numero != null) numeracao = { numero: String(n.numero).padStart(6, "0"), serie: n.serie };
      }
    } catch { /* o número definitivo é reservado na transmissão */ }
    try {
      const nova = await criarNotaFiscal(montarRascunhoDuplicado(nota, numeracao, hojeLocal()) as Omit<NotaFiscal, "id" | "created_at">);
      setNotas(p => [nova, ...p]);
      abrirRascunho(nova);
    } catch (e) { alert(`Não foi possível duplicar a NF: ${(e as { message?: string })?.message ?? String(e)}`); }
  }

  function abrirRascunho(nota: NotaFiscal) {
    const hoje  = hojeLocal();
    const agora = new Date().toTimeString().slice(0, 8);
    const dj = (nota.dados_nf_json ?? {}) as Record<string, unknown>;
    const guardado = vendaPendenteDe(dj);
    const txt = (k: string) => String(dj[k] ?? "");
    const num = (k: string) => aplicarMascara(String(Math.round(Number(dj[k] ?? 0) * 100))) || "0,00";
    const emitDoc = txt("emit_cnpj").replace(/\D/g, "");
    const produtorId = txt("produtor_id") || produtores.find(p => emitDoc && p.cpf_cnpj?.replace(/\D/g, "") === emitDoc)?.id || "";
    ieAlvo.current = txt("ie_id") || txt("emit_ie") || null;
    const contrato = contratos.find(c => c.id === dj.contrato_id) ?? null;
    setContratoSelecionado(contrato);
    setFazNFe(nota.fazenda_id);
    setTipoAvulsa(txt("retorno_origem_id") ? "retorno" : modoDaNota(nota) === "devolucao" ? "devolucao" : "venda");
    setRetornoOrigemId(txt("retorno_origem_id") || null);
    setOperacaoFiscalId(txt("operacao_fiscal_id"));setVariaveisFiscais((dj.variaveis_fiscais ?? {}) as Record<string,string>);
    setRascunhoId(nota.id);
    setRascunhoOrigem(txt("duplicada_de_numero"));
    setFVenda({
      ...FVENDA_INICIAL,
      produtor_id: produtorId,
      ie_id: txt("ie_id") || iesProdutor.find(ie => ie.inscricao_estadual === txt("emit_ie"))?.id || "",
      destinatario: nota.destinatario ?? "", cnpj: nota.cnpj_destinatario ?? "",
      dest_tipo_pessoa: (dj.dest_tipo_pessoa as "fisica" | "juridica") ?? "juridica",
      dest_ie: txt("dest_ie"), dest_endereco: txt("dest_endereco"), dest_numero: txt("dest_numero"), dest_bairro: txt("dest_bairro"),
      dest_cep: txt("dest_cep"), dest_fone: txt("dest_fone"), dest_cidade: txt("dest_cidade"), dest_uf: txt("dest_uf"), dest_municipio_ibge: txt("dest_municipio_ibge"),
      cfop: nota.cfop, natureza_texto: nota.natureza ?? "", observacao: nota.observacao ?? "",
      cst_icms: txt("cst_icms"), aliq_icms: txt("aliq_icms"), red_bc: txt("red_bc"),
      data_emissao: hoje, data_saida: hoje, hora_saida: agora,
      frete_conta: txt("frete_conta") || FVENDA_INICIAL.frete_conta,
      transportadora: txt("transportadora"), transp_cpf_cnpj: txt("transp_cpf_cnpj"), transp_ie: txt("transp_ie"),
      transp_endereco: txt("transp_endereco"), transp_numero: txt("transp_numero"), transp_cidade: txt("transp_cidade"),
      placa: txt("placa"), uf_placa: txt("uf_placa"), peso_bruto: num("peso_bruto"), peso_liquido: num("peso_liquido"), especie: txt("especie"),
      local_entrega: txt("local_entrega"), contrato_numero: txt("contrato_numero"),
      nf_ref_chave: txt("nf_ref_chave"), nf_ref_numero: txt("nf_ref_numero"),
      faturamento_direto: dj.faturamento_direto === true, peso_aproximado: dj.peso_aproximado === true,
      ...(guardado ? camposDoRascunho(FVENDA_INICIAL, guardado.formulario) : {}),
    });
    setNfeItens(guardado ? guardado.itens as NFeItem[] : (nota.itens_json ?? []).map(i => ({
      id: crypto.randomUUID(), tipo_item: "Produto", item: i.item, ncm: i.ncm,
      quantidade: String(i.quantidade), unidade: i.unidade.toLowerCase(),
      valor_unitario: i.valor_unitario.toLocaleString("pt-BR", { minimumFractionDigits: 4, maximumFractionDigits: 10 }),
      valor_total: i.valor_total, valor_financeiro: i.valor_total, cclass_trib: "",
    })));
    setAvisoProdutoNf(""); setAvisoDestinatario("");
    setTabNFe("emitente");
    setErroForm(null);
    setPasso("form");
    setModalAberto(true);
  }

  // ── NF complementar: pela diferença do romaneio do recebedor, ou quantidade a informar quando aberta sem romaneio ──
  function abrirComplemento(nota: NotaFiscal) {
    const hoje  = hojeLocal();
    const agora = new Date().toTimeString().slice(0, 8);
    const dj = (nota.dados_nf_json ?? {}) as Record<string, unknown>;
    const txt = (k: string) => String(dj[k] ?? "");
    const emitDoc = txt("emit_cnpj").replace(/\D/g, "");
    const dif = Math.max(0, Number(dj.diferenca_kg) || 0);
    const itens = nota.itens_json ?? [];
    const pesoNf = pesoDaNota(itens);
    const precoKg = pesoNf > 0 ? nota.valor_total / pesoNf : (itens[0]?.valor_unitario ?? 0);
    const valor = Math.round(dif * precoKg * 100) / 100;
    ieAlvo.current = txt("ie_id") || txt("emit_ie") || null;
    setContratoSelecionado(contratos.find(c => c.id === dj.contrato_id) ?? null);
    setFazNFe(nota.fazenda_id);
    setTipoAvulsa("venda");
    setRetornoOrigemId(null);
    setRascunhoId(null); setRascunhoOrigem(""); novoRascunhoId.current = null;
    setFVenda({
      ...FVENDA_INICIAL,
      produtor_id: txt("produtor_id") || produtores.find(p => emitDoc && p.cpf_cnpj?.replace(/\D/g, "") === emitDoc)?.id || "",
      ie_id: txt("ie_id") || iesProdutor.find(ie => ie.inscricao_estadual === txt("emit_ie"))?.id || "",
      destinatario: nota.destinatario ?? "", cnpj: nota.cnpj_destinatario ?? "",
      dest_tipo_pessoa: (dj.dest_tipo_pessoa as "fisica" | "juridica") ?? "juridica",
      dest_ie: txt("dest_ie"), dest_endereco: txt("dest_endereco"), dest_numero: txt("dest_numero"), dest_bairro: txt("dest_bairro"),
      dest_cep: txt("dest_cep"), dest_fone: txt("dest_fone"), dest_cidade: txt("dest_cidade"), dest_uf: txt("dest_uf"), dest_municipio_ibge: txt("dest_municipio_ibge"),
      cfop: nota.cfop, natureza_texto: nota.natureza ?? "",
      cst_icms: txt("cst_icms"), aliq_icms: txt("aliq_icms"), red_bc: txt("red_bc"),
      observacao: `NF-e complementar à NF-e ${nota.numero}${dj.romaneio_numero ? `, por diferença de peso apurada no romaneio ${dj.romaneio_numero}` : ""}.`,
      data_emissao: hoje, data_saida: hoje, hora_saida: agora,
      frete_conta: txt("frete_conta") || FVENDA_INICIAL.frete_conta,
      peso_bruto: aplicarMascara(String(Math.round(dif * 100))) || "0,00", peso_liquido: aplicarMascara(String(Math.round(dif * 100))) || "0,00", especie: txt("especie"),
      contrato_numero: txt("contrato_numero"),
      nf_ref_chave: nota.chave_acesso ?? "", nf_ref_numero: nota.numero, complementar_de: nota.id,
    });
    setNfeItens(itens.slice(0, 1).map(i => ({
      id: crypto.randomUUID(), tipo_item: "Produto", item: i.item, ncm: i.ncm,
      quantidade: String(dif), unidade: i.unidade.toLowerCase(),
      valor_unitario: precoKg.toLocaleString("pt-BR", { minimumFractionDigits: 4, maximumFractionDigits: 10 }),
      valor_total: valor, valor_financeiro: valor, cclass_trib: "",
    })));
    setAvisoProdutoNf(dif > 0 ? "" : "Informe a quantidade e o valor do complemento na aba de itens.");
    setTabNFe("emitente");
    setErroForm(null);
    setPasso("form");
    setModalAberto(true);
  }

  async function salvarRascunhoNota() {
    if (salvandoRascunhoRef.current || emitindo) return;
    if (!fVenda.produtor_id || !fVenda.ie_id) { setTabNFe("emitente"); setErroForm("Selecione o produtor e a inscrição estadual."); return; }
    if (!fVenda.destinatario.trim()) { setTabNFe("destinatario"); setErroForm("Informe o destinatário."); return; }
    if (!nfeItens.length || nfeItens.some(i => !i.item.trim())) { setTabNFe("itens"); setErroForm("Escolha pelo menos um produto para a nota."); return; }
    salvandoRascunhoRef.current = true;
    setSalvandoRascunho(true); setErroForm(null);
    try {
      const { payload } = await montarPayloadNota();
      const id = rascunhoId ?? (novoRascunhoId.current ??= crypto.randomUUID());
      const nota = await salvarRascunhoVenda(supabase, id, {
        ...payload, dados_nf_json: { ...payload.dados_nf_json, duplicada_de_numero: rascunhoOrigem || undefined },
      });
      setRascunhoId(nota.id);
      setNotas(p => [nota, ...p.filter(n => n.id !== nota.id)]);
      setModalAberto(false);
      router.push(modoDaNota(nota) === "devolucao" ? "/fiscal?aba=devolucao" : "/fiscal");
    } catch (e) {
      setErroForm((e as { message?: string })?.message ?? "Erro ao salvar o rascunho.");
    } finally { salvandoRascunhoRef.current = false; setSalvandoRascunho(false); }
  }

  async function excluirRascunho(nota: NotaFiscal) {
    if (!ehRascunho(nota)) return;
    if (!(await confirmarAcao({ titulo: "Excluir rascunho", mensagem: `Excluir o rascunho da NF para ${nota.destinatario ?? "este destinatário"}?`, perigo: true, textoConfirmar: "Excluir" }))) return;
    try {
      await excluirRascunhoVenda(supabase, nota.id);
      setNotas(p => p.filter(n => n.id !== nota.id));
    } catch (e) { alert(`Não foi possível excluir: ${(e as { message?: string }).message ?? String(e)}`); }
  }

  // ── Retorno de Armazém Geral — a partir de uma NF de Remessa já autorizada ──
  // Espelha CFOP, destinatário e itens da remessa de origem; referencia a NF
  // original via nf_ref_chave/numero (NFref no XML) para o retorno ser rastreável.
  function abrirRetornoDoGrid(nota: NotaFiscal) {
    const hoje  = hojeLocal();
    const agora = new Date().toTimeString().slice(0, 8);
    const dj = (nota.dados_nf_json ?? {}) as Record<string, unknown>;
    const cfopRetorno = ["5.905", "5905"].includes(nota.cfop) ? "5.906" : "6.906";
    const nat = NATUREZAS_VENDA.find(n => n.codigo === cfopRetorno);
    const emitCnpjDigits = String(dj.emit_cnpj ?? "").replace(/\D/g, "");
    const produtorMatch = emitCnpjDigits
      ? produtores.find(p => p.cpf_cnpj?.replace(/\D/g, "") === emitCnpjDigits)
      : undefined;

    setFazNFe(nota.fazenda_id);
    setContratoSelecionado(null);
    setTipoAvulsa("retorno");
    setRetornoOrigemId(nota.id);
    setRascunhoId(null); setRascunhoOrigem(""); novoRascunhoId.current = null;
    setFVenda({
      ...FVENDA_INICIAL,
      produtor_id:         produtorMatch?.id ?? "",
      destinatario:         nota.destinatario,
      cnpj:                 nota.cnpj_destinatario ?? "",
      dest_tipo_pessoa:     (dj.dest_tipo_pessoa as "fisica" | "juridica") ?? "juridica",
      dest_ie:              String(dj.dest_ie ?? ""),
      dest_endereco:        String(dj.dest_endereco ?? ""),
      dest_numero:          String(dj.dest_numero ?? ""),
      dest_bairro:          String(dj.dest_bairro ?? ""),
      dest_cep:             String(dj.dest_cep ?? ""),
      dest_fone:            String(dj.dest_fone ?? ""),
      dest_cidade:          String(dj.dest_cidade ?? ""),
      dest_uf:              String(dj.dest_uf ?? ""),
      dest_municipio_ibge:  String(dj.dest_municipio_ibge ?? ""),
      cfop:                 cfopRetorno,
      natureza_texto:       nat?.descricao ?? "Retorno de Armazém Geral",
      observacao: `Retorno de mercadoria depositada em armazém geral — referente à NF de Remessa nº ${nota.numero}` +
        (nota.chave_acesso ? ` (chave ${nota.chave_acesso}).` : ".") +
        (nat ? `\n\n${textoNat(nat)}` : ""),
      data_emissao: hoje, data_saida: hoje, hora_saida: agora,
      frete_conta:  dj.frete_conta ? String(dj.frete_conta) : "1",
      nf_ref_chave:  nota.chave_acesso ?? "",
      nf_ref_numero: nota.numero,
    });
    setNfeItens((nota.itens_json ?? []).map(i => ({
      id: crypto.randomUUID(), tipo_item: "Produto", item: i.item, ncm: i.ncm,
      quantidade: String(i.quantidade), unidade: i.unidade.toLowerCase(),
      valor_unitario: i.valor_unitario.toLocaleString("pt-BR", { minimumFractionDigits: 4, maximumFractionDigits: 4 }),
      valor_total: i.valor_total, valor_financeiro: i.valor_total, cclass_trib: "",
    })));
    setTabNFe("emitente");
    setErroForm(null);
    setPasso("form");
    setModalAberto(true);
  }

  // ── Atualizar item ────────────────────────────────────────────────────────
  const atualizarItem = (idx: number, campo: string, val: string) => {
    setNfeItens(prev => prev.map((it, i) => {
      if (i !== idx) return it;
      const upd: NFeItem = { ...it, [campo]: val };
      if (campo === "quantidade" || campo === "valor_unitario") {
        const q = campo === "quantidade" ? parseFloat(val) || 0 : parseFloat(it.quantidade) || 0;
        const v = campo === "valor_unitario" ? desmascarar(val) : desmascarar(it.valor_unitario);
        upd.valor_total = +(q * v).toFixed(2);
        upd.valor_financeiro = upd.valor_total;
      }
      return upd;
    }));
  };

  // Item novo: com produtos agrícolas cadastrados, começa vazio para escolher do cadastro (antes vinha "Soja" fixo)
  const addItem = () => setNfeItens(p => [...p, {
    id: crypto.randomUUID(), tipo_item: "Produto", item: prodAgricolas.length ? "" : "Soja",
    ncm: prodAgricolas.length ? "" : "1201.90.00", quantidade: "", unidade: "sc", valor_unitario: "",
    valor_total: 0, valor_financeiro: 0, cclass_trib: "",
  }]);
  // Produto agrícola escolhido no item: nome, NCM e unidade do cadastro (NCM de referência quando o cadastro não tem)
  const escolherProdutoItem = (idx: number, produtoId: string) => {
    const p = prodAgricolas.find(x => x.id === produtoId);
    if (!p) return;
    const d = itemDoProdutoAgricola(p);
    setNfeItens(prev => prev.map((it, i) => i !== idx ? it : { ...it, produto_id: p.id, item: d.item, ncm: d.ncm, unidade: d.unidade }));
    setAvisoProdutoNf(d.aviso);
  };
  // Item escolhido do cadastro: venda/remessa avulsa de produto (contrato, complementar, devolução e retorno trazem o item da origem)
  const itemPeloCadastro = (it: NFeItem) => it.tipo_item === "Produto" && prodAgricolas.length > 0
    && !fVenda.contrato_numero && !fVenda.complementar_de && tipoAvulsa !== "devolucao" && tipoAvulsa !== "retorno";

  // ── Emitir nota ───────────────────────────────────────────────────────────
  // Corpo único: emissão imediata, espelho e transmissão posterior pelo painel.
  function montarCorpoEmissao(fazEmissao: string, moduloKey?: string, notaId?: string) {
    return {
      fazenda_id:      fazEmissao,
      nota_id:notaId,
      modulo_key:      moduloKey,
      data_emissao: fVenda.data_emissao,
      operacao_fiscal_id:operacaoFiscalId || undefined,variaveis_fiscais:variaveisFiscais,
      emit_ie_override: fVenda.ie_id
        ? iesProdutor.find(ie => ie.id === fVenda.ie_id)?.inscricao_estadual
        : undefined,
      destinatario: {
        nome:            fVenda.destinatario,
        cpf_cnpj:        fVenda.cnpj || undefined,
        ie:              fVenda.dest_ie || undefined,
        logradouro:      fVenda.dest_endereco || undefined,
        numero:          fVenda.dest_numero || undefined,
        bairro:          fVenda.dest_bairro || undefined,
        cep:             fVenda.dest_cep || undefined,
        telefone:        fVenda.dest_fone || undefined,
        municipio_ibge:  fVenda.dest_municipio_ibge || undefined,
        municipio_nome:  fVenda.dest_cidade || undefined,
        uf:              fVenda.dest_uf || undefined,
      },
      itens: nfeItens.map(i => ({
        descricao:      i.item,
        ncm:            i.ncm,
        cfop:           fVenda.cfop,
        unidade:        i.unidade.toUpperCase(),
        quantidade:     parseFloat(i.quantidade) || 0,
        valor_unitario: desmascarar(i.valor_unitario),
        ...icmsDaEmissao(fVenda),
      })),
      natureza:  fVenda.natureza_texto,
      inf_cpl:   [fVenda.observacao, fVenda.obs_manual].filter(Boolean).join("\n\n") || undefined,
      frete:     (fVenda.frete_conta as "0" | "1" | "2" | "9") ?? "9",
      nfe_ref:   fVenda.nf_ref_chave || undefined,
      // Devolução de compra/venda (x2xx, x41x, x556/x553): finalidade 4, senão a SEFAZ rejeita (328)
      fin_nfe:   fVenda.complementar_de ? "2" : ehDevolucaoBem(fVenda.cfop) ? finalidadeDoRetorno([fVenda.cfop]) : /^[1256](2\d\d|41\d|55[36])$/.test(fVenda.cfop.replace(/\D/g, "")) ? "4" : undefined,
      tipo:      "1" as const,
      // Transportadora e placa no XML (antes ficavam só no registro interno da nota, fora do XML e do DANFE)
      transporte: fVenda.transportadora || fVenda.placa ? {
        nome:       fVenda.transportadora || undefined,
        cpf_cnpj:   fVenda.transp_cpf_cnpj || undefined,
        ie:         fVenda.transp_ie || undefined,
        endereco:   [fVenda.transp_endereco, fVenda.transp_numero].filter(Boolean).join(", ") || undefined,
        municipio:  fVenda.transp_cidade || undefined,
        placa:      fVenda.placa || undefined,
        uf_veiculo: fVenda.uf_placa || undefined,
      } : undefined,
    };
  }

  // Mesma nota para emitir e para salvar o rascunho
  async function montarPayloadNota() {
    const fazEmissao = fazNFe || fazendaId || "";
    const produtor = produtores.find(p => p.id === fVenda.produtor_id);
    const valorTotal = nfeItens.reduce((s, i) => s + i.valor_total, 0);

    // Encontra o módulo fiscal do emitente:
    // 1º) match exato pelo CPF/CNPJ do produtor
    // 2º) qualquer módulo com certificado e CPF configurados (evita módulos vazios/corrompidos)
    // 3º) primeiro da lista (último recurso)
    const cpfCnpjDigits = produtor?.cpf_cnpj?.replace(/\D/g, "") ?? "";
    const moduloValido = (m: {modulo:string; config: Record<string,string>}) =>
      !!(m.config?.cpf_cnpj_emitente && m.config?.cert_a1_path);
    const moduloFiscal =
      cpfCnpjDigits ? fiscalModulos.find(m => m.modulo.endsWith(cpfCnpjDigits)) : fiscalModulos.length===1?fiscalModulos[0]:undefined;
    if(!moduloFiscal)throw new Error("Escolha um emitente com configuração fiscal correspondente ao CPF/CNPJ.");
    const emit = moduloFiscal?.config ?? {};

    // Numeração prévia: série e próximo número vêm de Configurações → Sistema → Parâmetros Fiscais (NF-e) → aba Fiscal do emitente/IE que vai
    // emitir (o número definitivo é reservado na transmissão). Antes gravava série "1" e a
    // contagem local de notas, que não tinham nada a ver com a configuração do cliente.
    let numPrevia: { serie: string | null; numero: number | null } = { serie: null, numero: null };
    if (moduloFiscal) {
      try {
        const rn = await fetch("/api/fiscal/numeracao-nfe", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fazenda_id: fazEmissao, modulo_key: moduloFiscal.modulo,
            emit_ie_override: fVenda.ie_id ? iesProdutor.find(ie => ie.id === fVenda.ie_id)?.inscricao_estadual : undefined,
          }),
        });
        if (rn.ok) numPrevia = await rn.json();
      } catch { /* sem prévia: cai no comportamento antigo abaixo */ }
    }
    const pendentesMesmaSerie = notas.filter(n => n.tipo === "saida" && n.status === "em_digitacao" && n.serie === numPrevia.serie).length;
    const payload: Omit<NotaFiscal, "id" | "created_at"> = {
      fazenda_id:        fazEmissao,
      tipo:              "saida",
      status:            "em_digitacao",
      numero:            numPrevia.numero != null
        ? String(numPrevia.numero + pendentesMesmaSerie).padStart(6, "0")
        : String(notas.filter(n => n.tipo === "saida").length + 1).padStart(6, "0"),
      serie:             numPrevia.serie ?? (fVenda.serie || "1"),
      data_emissao:      fVenda.data_emissao,
      destinatario:      fVenda.destinatario,
      cnpj_destinatario: fVenda.cnpj || undefined,
      cfop:              fVenda.cfop,
      natureza:          fVenda.natureza_texto,
      valor_total:       valorTotal,
      observacao:        [fVenda.observacao, fVenda.obs_manual].filter(Boolean).join("\n\n") || undefined,
      auto:              false,
      itens_json: nfeItens.map(i => ({
        ...icmsDaEmissao(fVenda),
        item:           i.item,
        ncm:            i.ncm,
        cfop:           fVenda.cfop,
        unidade:        i.unidade.toUpperCase(),
        quantidade:     parseFloat(i.quantidade) || 0,
        valor_unitario: desmascarar(i.valor_unitario),
        valor_total:    i.valor_total,
      })),
      dados_nf_json: {
        rascunho: true,
        venda_pendente: { corpo: montarCorpoEmissao(fazEmissao, moduloFiscal?.modulo), formulario: { ...fVenda }, itens: nfeItens },
        retorno_origem_id: retornoOrigemId || undefined,
        cst_icms: fVenda.cst_icms, aliq_icms: fVenda.aliq_icms, red_bc: fVenda.red_bc,
        operacao_fiscal_id:operacaoFiscalId || null,variaveis_fiscais:variaveisFiscais,
        modulo_key:      moduloFiscal?.modulo ?? "",
        emit_razao:      emit.razao_social ?? "",
        emit_cnpj:       emit.cpf_cnpj_emitente ?? "",
        emit_ie:         emit.ie_emitente ?? "",
        emit_endereco:   emit.logradouro ?? "",
        emit_numero:     emit.numero ?? "",
        emit_bairro:     emit.bairro ?? "",
        emit_municipio:  emit.municipio_nome ?? "",
        emit_uf:         emit.uf_emitente ?? "",
        emit_cep:        emit.cep ?? "",
        emit_fone:       emit.fone ?? "",
        dest_tipo_pessoa:     fVenda.dest_tipo_pessoa,
        dest_ie:              fVenda.dest_ie,
        dest_endereco:        fVenda.dest_endereco,
        dest_numero:          fVenda.dest_numero,
        dest_bairro:          fVenda.dest_bairro,
        dest_cep:             fVenda.dest_cep,
        dest_fone:            fVenda.dest_fone,
        dest_cidade:          fVenda.dest_cidade,
        dest_uf:              fVenda.dest_uf,
        dest_municipio_ibge:  fVenda.dest_municipio_ibge,
        frete_conta:     fVenda.frete_conta,
        transportadora:  fVenda.transportadora,
        placa:           fVenda.placa,
        uf_placa:        fVenda.uf_placa,
        peso_bruto:      desmascarar(fVenda.peso_bruto),
        peso_liquido:    desmascarar(fVenda.peso_liquido),
        especie:         fVenda.especie,
        contrato_numero: fVenda.contrato_numero,
        // Contrato com recebimento por carga: a NF autorizada abate o CR do contrato e vira CR próprio
        ...(contratoSelecionado && fVenda.contrato_numero && fVenda.contrato_numero === (contratoSelecionado.numero ?? "") ? {
          contrato_id: contratoSelecionado.id,
          recebimento_por_carga: contratoSelecionado.recebimento_por_carga === true || undefined,
        } : {}),
        romaneio_numero: fVenda.romaneio_numero,
        romaneio_id:     fVenda.romaneio_id || undefined,
        faturamento_direto: fVenda.faturamento_direto || undefined,
        peso_aproximado:    fVenda.peso_aproximado || undefined,
        // Para a cópia da nota voltar com produtor, IE e transporte
        produtor_id:     fVenda.produtor_id || undefined,
        ie_id:           fVenda.ie_id || undefined,
        transp_cpf_cnpj: fVenda.transp_cpf_cnpj || undefined,
        transp_ie:       fVenda.transp_ie || undefined,
        transp_endereco: fVenda.transp_endereco || undefined,
        transp_numero:   fVenda.transp_numero || undefined,
        transp_cidade:   fVenda.transp_cidade || undefined,
        data_saida:      fVenda.data_saida,
        hora_saida:      fVenda.hora_saida,
        nf_ref_chave:    fVenda.nf_ref_chave || undefined,
        nf_ref_numero:   fVenda.nf_ref_numero || undefined,
        complementar_de: fVenda.complementar_de || undefined,
        local_entrega:   fVenda.local_entrega || undefined,
      },
    };
    return { payload, moduloFiscal };
  }

  // O motivo fica gravado na nota: a mensagem na tela some ao fechar a janela
  async function marcarRejeitada(nota: NotaFiscal, motivo: string) {
    const dj = { ...((nota.dados_nf_json ?? {}) as Record<string, unknown>), sefaz_erro: motivo };
    await supabase.from("notas_fiscais").update({ status: "rejeitada", dados_nf_json: dj }).eq("id", nota.id);
    nota.status = "rejeitada";
    nota.dados_nf_json = dj;
  }

  // Nota pendente no grid (em digitação, não rascunho): mesmo corpo para o espelho e para o botão Transmitir
  function corpoTransmissaoPendente(nota: NotaFiscal) {
    if (vendaPendenteDe(nota.dados_nf_json)) return corpoDaVendaPendente(nota);
    const dj = nota.dados_nf_json as Record<string, string> ?? {};
    // modulo_key: usa o salvo no dados_nf_json (vazio = servidor resolve via fallback)
    const moduloKey = dj.modulo_key ?? "";
    const itens = (nota.itens_json as {item:string;ncm:string;cfop:string;unidade:string;quantidade:number;valor_unitario:number}[]) ?? [];
    return {
      fazenda_id: nota.fazenda_id,
      modulo_key: moduloKey,
      data_emissao: nota.data_emissao,
      operacao_fiscal_id: dj.operacao_fiscal_id || undefined,
      variaveis_fiscais: (nota.dados_nf_json as Record<string, unknown> | null)?.variaveis_fiscais,
      destinatario: {
        nome:           nota.destinatario,
        cpf_cnpj:       nota.cnpj_destinatario || undefined,
        ie:             dj.dest_ie || undefined,
        logradouro:     dj.dest_endereco || undefined,
        numero:         dj.dest_numero || undefined,
        bairro:         dj.dest_bairro || undefined,
        cep:            dj.dest_cep || undefined,
        telefone:       dj.dest_fone || undefined,
        municipio_ibge: dj.dest_municipio_ibge || undefined,
        municipio_nome: dj.dest_cidade || undefined,
        uf:             dj.dest_uf || undefined,
      },
      itens: itens.map(i => ({
        ...icmsDaEmissao({ cfop: i.cfop ?? nota.cfop, cst_icms: dj.cst_icms ?? "", aliq_icms: dj.aliq_icms ?? "", red_bc: dj.red_bc ?? "" }),
        descricao:      i.item,
        ncm:            i.ncm,
        cfop:           i.cfop ?? nota.cfop,
        unidade:        i.unidade,
        quantidade:     i.quantidade,
        valor_unitario: i.valor_unitario,
      })),
      natureza: nota.natureza,
      tipo: "1" as const,
    };
  }

  // espelho: mesmos dados e validações da emissão, sem gravar a nota nem transmitir; abre o DANFE de conferência
  async function emitirNota(espelho?: JanelaEspelho) {
    if (!espelho && !(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Emitir nota)", perigo: false }))) return;
    const fazEmissao = fazNFe || fazendaId || "";
    if (!fazEmissao) { setTabNFe("emitente"); setErroForm("Selecione a fazenda emitente."); return; }
    if (!fVenda.produtor_id) { setTabNFe("emitente"); setErroForm("Selecione o produtor."); return; }
    if (iesProdutor.length > 1 && !fVenda.ie_id) { setTabNFe("emitente"); setErroForm("Selecione a IE do produtor — ela define a fazenda que emite a nota."); return; }
    if (!fVenda.destinatario) { setTabNFe("destinatario"); setErroForm("Informe o destinatário."); return; }
    if (nfeItens.length === 0) { setTabNFe("itens"); setErroForm("Adicione pelo menos um item."); return; }
    if (nfeItens.some(i => !i.item.trim())) { setTabNFe("itens"); setErroForm("Escolha o produto de todos os itens da nota."); return; }
    if (ehDevolucaoBem(fVenda.cfop) && fVenda.nf_ref_chave.length !== 44) { setTabNFe("referencias"); setErroForm("Devolução de bem: informe na aba Referências e observações a chave da NF de remessa (44 dígitos)."); return; }
    if (!fVenda.dest_municipio_ibge) { setTabNFe("destinatario"); setErroForm(`Código IBGE do município do destinatário é obrigatório. Corrija o cadastro de ${fVenda.destinatario || "destinatário"} em Cadastros → Entidades → Pessoas e Entidades (informe o CEP: o IBGE vem sozinho) e escolha-o de novo em "Selecionar do Cadastro de Clientes", ou preencha o campo 'Cód. IBGE' aqui na aba Destinatário.`); return; }
    setEmitindo(true); setErroForm(null);
    try {
      const { payload, moduloFiscal } = await montarPayloadNota();
      if ((contratoSelecionado || fVenda.complementar_de) && nfeItens.some(i => !(i.valor_total > 0))) { setErroForm("Item da nota sem valor: confira o preço e a quantidade."); return; }
      const corpoEmissao = (notaId?: string) => montarCorpoEmissao(fazEmissao, moduloFiscal?.modulo, notaId);
      if (espelho) { await mostrarEspelhoNfe(corpoEmissao(), espelho); return; }

      // Rascunho (cópia de NF emitida): grava na mesma linha, sem deixar o rascunho para trás
      let nova: NotaFiscal;
      if (rascunhoId) {
        nova = await salvarRascunhoVenda(supabase, rascunhoId, payload);
      } else {
        const id = novoRascunhoId.current ??= crypto.randomUUID();
        nova = await salvarRascunhoVenda(supabase, id, payload);
        setRascunhoId(nova.id);
      }

      // Atualiza o romaneio com o nfe_numero para que o DANFE possa reconstruir os itens
      if (fVenda.romaneio_id) {
        await supabase.from("romaneios").update({
          nfe_numero: nova.numero,
          nfe_status:  "gerando",
        }).eq("id", fVenda.romaneio_id);
      }

      // Transmite para o SEFAZ via /api/fiscal/emitir-nfe
      let erroSefaz: string | null = null;
      if (moduloFiscal) {
        try {
          const resp = await fetch("/api/fiscal/emitir-nfe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(corpoEmissao(nova.id)),
          });
          if (resp.ok || resp.status === 422) {
            const res = await resp.json() as {
              sucesso: boolean; chave?: string; numero?: string; serie?: string; protocolo?: string;
              cStat:string;xMotivo:string;xmlUrl?:string;operacao_id?:string;pendente?:boolean;sincronizacao_pendente?:boolean;tributacao_itens?:unknown[];totais?:Record<string,number>;ambiente?:string;
              emit_razao?: string; emit_cnpj?: string; emit_ie?: string;
              emit_endereco?: string; emit_bairro?: string; emit_municipio?: string; emit_uf?: string; emit_cep?: string;
            };
            if (res.sucesso && res.chave) {
              const novoNumero = res.numero ?? nova.numero;
              // Mescla campos do resultado (protocolo + emit_) no dados_nf_json existente
              const djAtual = (nova.dados_nf_json ?? {}) as Record<string, unknown>;
              const djAtualizado = {
                ...djAtual, rascunho: undefined,
                protocolo_autorizacao: res.protocolo ?? djAtual.protocolo_autorizacao,
                ambiente:res.ambiente,fiscal_operacao_id:res.operacao_id,tributacao_itens:res.tributacao_itens,...(res.totais ?? {}),
                emit_razao:      res.emit_razao ?? djAtual.emit_razao,
                emit_cnpj:       res.emit_cnpj  ?? djAtual.emit_cnpj,
                emit_ie:         res.emit_ie    ?? djAtual.emit_ie,
                emit_endereco:   res.emit_endereco  ?? djAtual.emit_endereco,
                emit_bairro:     res.emit_bairro    ?? djAtual.emit_bairro,
                emit_municipio:  res.emit_municipio ?? djAtual.emit_municipio,
                emit_uf:         res.emit_uf    ?? djAtual.emit_uf,
                emit_cep:        res.emit_cep   ?? djAtual.emit_cep,
              };
              const gravada=await supabase.from("notas_fiscais").update({
                status: "autorizada", chave_acesso: res.chave, numero: novoNumero,xml_url:res.xmlUrl,
                ...(res.serie ? { serie: res.serie } : {}),
                dados_nf_json: djAtualizado,
              }).eq("id", nova.id).select("id").single();
              if(gravada.error)throw new Error("NF autorizada; gravação local pendente. Consulte Emissões em conferência. "+gravada.error.message);
              const vinculo=await fetch("/api/fiscal/vincular-nota",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({nota_id:nova.id})});
              if(!vinculo.ok)erroSefaz="NF autorizada; conclua o vínculo em Emissões em conferência.";
              // Grava chave de volta no romaneio para que Expedição reconheça como faturado
              if (fVenda.romaneio_id) {
                const eRom = await gravarNotaNoRomaneio(supabase, fVenda.romaneio_id, { chave: res.chave, numero: novoNumero, serie: res.serie ?? nova.serie });
                if (eRom) erroSefaz = `NF autorizada, mas não foi ligada ao romaneio: ${eRom}`;
              }
              nova.status = "autorizada";
              nova.chave_acesso = res.chave;
              nova.numero = novoNumero;
              if (res.serie) nova.serie = res.serie;
            } else if(res.pendente) {
              setRascunhoId(nova.id);
              const r=await supabase.from("notas_fiscais").update({status:"em_digitacao",chave_acesso:res.chave,numero:res.numero ?? nova.numero,dados_nf_json:{...(nova.dados_nf_json ?? {}),fiscal_operacao_id:res.operacao_id,processamento_pendente:true}}).eq("id",nova.id).select("id").single();
              if(r.error)throw r.error;
              if(res.chave)await fetch("/api/fiscal/vincular-nota",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({nota_id:nova.id})});
              erroSefaz="Resultado ainda não confirmado. Consulte Emissões em conferência antes de emitir novamente.";
            } else {
              await marcarRejeitada(nova, `SEFAZ [${res.cStat}]: ${res.xMotivo}`);
              erroSefaz = `SEFAZ [${res.cStat}]: ${res.xMotivo}`;
            }
          } else {
            // Tempo esgotado ou erro do servidor: não dá para afirmar que a SEFAZ recusou. A nota não vira rejeitada.
            erroSefaz = `Sem resposta confirmada da emissão (HTTP ${resp.status}). Não emita de novo: atualize a lista e confira se a nota foi autorizada.`;
          }
        } catch (errSefaz) {
          // Erro interno (ex: IBGE ausente, certificado inválido) — mostra para o usuário e marca como rejeitada
          setRascunhoId(nova.id);
          erroSefaz = "Resultado/gravação não confirmado. Consulte Emissões em conferência antes de emitir novamente. "+String(errSefaz);
        }
      }

      setNotas(p => [nova, ...p.filter(n => n.id !== nova.id)]);
      if (nova.status === "autorizada") await vincularCargaContrato(nova);

      // Retorno de Armazém Geral autorizado — marca a Remessa de origem como retornada
      if (!erroSefaz && tipoAvulsa === "retorno" && retornoOrigemId) {
        const origem = notas.find(n => n.id === retornoOrigemId);
        const djOrigem = { ...(origem?.dados_nf_json ?? {}), retornada: true, retorno_numero: nova.numero, retorno_chave: nova.chave_acesso ?? undefined };
        await supabase.from("notas_fiscais").update({ dados_nf_json: djOrigem }).eq("id", retornoOrigemId);
        setNotas(p => p.map(n => n.id === retornoOrigemId ? { ...n, dados_nf_json: djOrigem } : n));
        setRetornoOrigemId(null);
      }

      const ehVendaOrdem    = contratoSelecionado?.venda_a_ordem === true;
      const ehEntregaFutura = fVenda.cfop === "6.117";
      if (nova.status === "autorizada") { setRascunhoId(null); setRascunhoOrigem(""); novoRascunhoId.current = null; }
      // Complementar autorizada: a NF de origem deixa de pedir complemento
      if (nova.status === "autorizada" && fVenda.complementar_de) {
        const { data: origem } = await supabase.from("notas_fiscais").select("dados_nf_json").eq("id", fVenda.complementar_de).maybeSingle();
        const djOrigem = { ...((origem?.dados_nf_json ?? {}) as Record<string, unknown>), complemento_numero: nova.numero, complemento_chave: nova.chave_acesso ?? undefined };
        await supabase.from("notas_fiscais").update({ dados_nf_json: djOrigem }).eq("id", fVenda.complementar_de);
        setNotas(p => p.map(n => n.id === fVenda.complementar_de ? { ...n, dados_nf_json: djOrigem } : n));
      }
      setNfEmitida({ numero: nova.numero, chave: nova.chave_acesso ?? undefined, cfop: fVenda.cfop, venda_a_ordem: ehVendaOrdem, entrega_futura: ehEntregaFutura });

      if (erroSefaz) {
        setErroForm(erroSefaz); // mantém modal aberto para mostrar o erro do SEFAZ
      } else if (ehVendaOrdem || ehEntregaFutura) {
        setPasso("nf_vinculada");
      } else {
        setModalAberto(false);
      }
    } catch (e: unknown) {
      setErroForm((e as { message?: string })?.message ?? "Erro ao emitir nota.");
    } finally {
      setEmitindo(false);
    }
  }

  // ── Filtrar notas ─────────────────────────────────────────────────────────
  const notasFiltradas = notas
    .filter(n => n.tipo === "saida")
    .filter(n => !modo || modoDaNota(n) === modo)
    .filter(n => {
      if (filtroAba === "processando") return n.status === "em_digitacao";
      if (filtroAba === "autorizadas") return n.status === "autorizada";
      if (filtroAba === "rejeitadas")  return n.status === "rejeitada";
      if (filtroAba === "canceladas")  return n.status === "cancelada";
      return true;
    })
    .filter(n => !buscaNota || n.numero.includes(buscaNota) || (n.destinatario ?? "").toLowerCase().includes(buscaNota.toLowerCase()));

  // ── Contrato picker filter ────────────────────────────────────────────────
  const contratosFiltrados = contratos.filter(c =>
    !buscaContrato ||
    (c.numero ?? "").toLowerCase().includes(buscaContrato.toLowerCase()) ||
    (c.comprador ?? "").toLowerCase().includes(buscaContrato.toLowerCase()) ||
    (c.produto ?? "").toLowerCase().includes(buscaContrato.toLowerCase())
  );

  // ── Conteúdo por aba ──────────────────────────────────────────────────────
  function renderCampos(aba: TabCamposNFe) {
    switch (aba) {
      case "produtor": return (
        <div data-arato-fields="true" style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:12 }}>
          <div>
            <label data-arato-label="true" style={lbl}>Tipo de Nota</label>
            <SelectField style={inp} value={fVenda.tipo_nota} onChange={e => fv({ tipo_nota: e.target.value as "propria"|"terceiros" })}>
              <option value="propria">Produção Própria</option>
              <option value="terceiros">Mercadoria de Terceiros</option>
            </SelectField>
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Produtor *</label>
            <ProdutorCombo
              produtores={produtores}
              value={fVenda.produtor_id}
              onChange={id => fv({ produtor_id: id, ie_id: "" })}
              placeholder="— selecione —"
            />
            {iesProdutor.length > 0 && (
              <div style={{ marginTop: 6 }}>
                <label data-arato-label="true" style={{ ...lbl, color: iesProdutor.length > 1 ? "#C9921B" : "#555" }}>
                  IE do Produtor{iesProdutor.length > 1 ? " *" : ""}
                </label>
                <SelectField
                  style={{ ...inp, borderColor: iesProdutor.length > 1 && !fVenda.ie_id ? "#E24B4A" : undefined }}
                  value={fVenda.ie_id}
                  onChange={e => fv({ ie_id: e.target.value })}
                >
                  {iesProdutor.length > 1 && <option value="">— selecione a IE —</option>}
                  {iesProdutor.map(ie => (
                    <option key={ie.id} value={ie.id}>
                      {ie.inscricao_estadual}{ie.municipio ? ` — ${ie.municipio}/${ie.estado}` : ` — ${ie.estado}`}
                    </option>
                  ))}
                </SelectField>
              </div>
            )}
            {fVenda.produtor_id && fazendaNome && (
              <div style={{ marginTop: 6, fontSize: 11, color: "var(--text-2)" }}>Emite pela fazenda: <strong>{fazendaNome}</strong></div>
            )}
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Safra / Ano</label>
            <SelectField style={inp} value={fVenda.safra_id} onChange={e => fv({ safra_id: e.target.value })}>
              <option value="">— selecione —</option>
              {anosSafra.map(s => <option key={s.id} value={s.id}>{s.descricao}</option>)}
            </SelectField>
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Modelo</label>
            <SelectField style={inp} value={fVenda.modelo_nf} onChange={e => fv({ modelo_nf: e.target.value })}>
              <option value="55">55 — NF-e</option>
              <option value="65">65 — NFC-e</option>
            </SelectField>
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Série</label>
            <input style={{ ...inp, background:"var(--bg-page)" }} value="Auto" disabled title="A série e o número vêm de Configurações → Sistema → Parâmetros Fiscais (NF-e) → aba Fiscal do emitente (e da IE) escolhido" />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Data Emissão</label>
            <InputData style={inp} type="date" value={fVenda.data_emissao} onChange={e => fv({ data_emissao: e.target.value })} />
          </div>
          {fVenda.contrato_numero && (
            <div style={{ gridColumn:"1/-1" }}>
              <div style={{ background:"#EBF4FB", border:"0.5px solid #93C5E8", borderRadius:8, padding:"8px 14px", fontSize:11, color:"#0D0D0D" }}>
                <strong>Referência:</strong> Contrato {fVenda.contrato_numero} — dados pré-preenchidos automaticamente
              </div>
              {avisoDestinatario && (
                <div role="alert" style={{ marginTop:6, background:"#FBF3E0", border:"0.5px solid #C9921B", borderRadius:8, padding:"8px 14px", fontSize:11, color:"#7A4300" }}>
                  <strong>Destinatário incompleto:</strong> {avisoDestinatario}
                </div>
              )}
            </div>
          )}
        </div>
      );

      case "destinatario": return (
        <div data-arato-fields="true" style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:12 }}>
          {/* Select de clientes do cadastro */}
          <div style={{ gridColumn:"1/-1" }}>
            <label data-arato-label="true" style={lbl}>Selecionar do Cadastro de Clientes</label>
            {avisoDestinatario && (
              <div role="alert" style={{ marginBottom:6, background:"#FBF3E0", border:"0.5px solid #C9921B", borderRadius:8, padding:"6px 12px", fontSize:11, color:"#7A4300" }}>{avisoDestinatario}</div>
            )}
            <SelectField style={inp} value={(() => {
              // Mostra quem está no destinatário (antes ficava sempre em "— selecione —" e parecia vazio)
              const doc = fVenda.cnpj.replace(/\D/g, "");
              return pessoas.find(p => doc ? (p.cpf_cnpj ?? "").replace(/\D/g, "") === doc : p.nome === fVenda.destinatario)?.id ?? "";
            })()}
              onChange={e => {
                const p = pessoas.find(x => x.id === e.target.value);
                if (!p) return;
                setAvisoDestinatario("");
                fv({
                  destinatario:     p.nome,
                  cnpj:             p.cpf_cnpj ?? "",
                  dest_tipo_pessoa: p.tipo === "pf" ? "fisica" : "juridica",
                  dest_ie:             p.inscricao_est ?? "",
                  dest_endereco:       p.logradouro ?? "",
                  dest_numero:         p.numero ?? "",
                  dest_bairro:         p.bairro ?? "",
                  dest_cep:            p.cep ?? "",
                  dest_fone:           p.telefone ?? "",
                  dest_cidade:         p.municipio ?? "",
                  dest_uf:             p.estado ?? "",
                  dest_municipio_ibge: p.municipio_ibge ?? "",
                });
                // Se IBGE não cadastrado, busca via CEP automaticamente
                if (!p.municipio_ibge && p.cep) {
                  const cep = p.cep.replace(/\D/g, "");
                  fetch(`https://viacep.com.br/ws/${cep}/json/`)
                    .then(r => r.json())
                    .then(d => {
                      if (d.ibge) {
                        fv({ dest_municipio_ibge: d.ibge, dest_cidade: d.localidade ?? p.municipio ?? "", dest_uf: d.uf ?? p.estado ?? "" });
                        // Salva de volta no cadastro de pessoas para não precisar buscar de novo
                        supabase.from("pessoas").update({ municipio_ibge: d.ibge, municipio: d.localidade ?? p.municipio ?? "" }).eq("id", p.id);
                      }
                    })
                    .catch(() => {});
                }
              }}>
              <option value="">— selecione para preencher automaticamente —</option>
              {pessoas.map(p => (
                <option key={p.id} value={p.id}>
                  {p.nome}{p.cpf_cnpj ? ` · ${p.cpf_cnpj}` : ""}
                </option>
              ))}
            </SelectField>
          </div>
          <div style={{ gridColumn:"1/3" }}>
            <label data-arato-label="true" style={lbl}>Destinatário (Razão Social / Nome) *</label>
            <input style={inp} value={fVenda.destinatario} onChange={e => fv({ destinatario: e.target.value })} placeholder="Nome ou razão social" />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Tipo de Pessoa</label>
            <SelectField style={inp} value={fVenda.dest_tipo_pessoa} onChange={e => fv({ dest_tipo_pessoa: e.target.value as "fisica"|"juridica" })}>
              <option value="juridica">Pessoa Jurídica</option>
              <option value="fisica">Pessoa Física</option>
            </SelectField>
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>{fVenda.dest_tipo_pessoa === "juridica" ? "CNPJ" : "CPF"}</label>
            <input style={inp} value={fVenda.cnpj} onChange={e => fv({ cnpj: e.target.value })} placeholder={fVenda.dest_tipo_pessoa === "juridica" ? "00.000.000/0001-00" : "000.000.000-00"} />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Inscrição Estadual</label>
            <input style={inp} value={fVenda.dest_ie} onChange={e => fv({ dest_ie: e.target.value })} placeholder="IE ou ISENTO" />
          </div>
          <div style={{ gridColumn:"1/3" }}>
            <label data-arato-label="true" style={lbl}>Logradouro</label>
            <input style={inp} value={fVenda.dest_endereco} onChange={e => fv({ dest_endereco: e.target.value })} />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Número</label>
            <input style={inp} value={fVenda.dest_numero} onChange={e => fv({ dest_numero: e.target.value })} />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Cidade</label>
            <input style={inp} value={fVenda.dest_cidade} onChange={e => fv({ dest_cidade: e.target.value })} />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>UF</label>
            <input style={inp} value={fVenda.dest_uf} onChange={e => fv({ dest_uf: e.target.value })} maxLength={2} placeholder="MT" />
          </div>
          <div>
            <label data-arato-label="true" style={{ ...lbl, display:"flex", alignItems:"center", gap:6 }}>
              Cód. IBGE *
              {!fVenda.dest_municipio_ibge && <span style={{ color:"#E24B4A", fontSize:10, fontWeight:700 }}>⚠ obrigatório</span>}
            </label>
            <input
              style={{ ...inp, borderColor: !fVenda.dest_municipio_ibge ? "#E24B4A" : undefined }}
              value={fVenda.dest_municipio_ibge}
              onChange={e => fv({ dest_municipio_ibge: e.target.value })}
              placeholder="ex: 5106224"
              maxLength={7}
            />
          </div>
          <div style={{ gridColumn:"1/-1" }}>
            <label data-arato-label="true" style={{ ...lbl, display:"flex", alignItems:"center", gap:6, cursor:"pointer" }}>
              <input type="checkbox" checked={fVenda.dest_deposito} onChange={e => fv({ dest_deposito: e.target.checked })} />
              Destinatário é depósito / armazém de terceiros
            </label>
          </div>
        </div>
      );

      case "operacoes": return (
        <div data-arato-fields="true" style={{ display:"grid", gridTemplateColumns:"repeat(4, minmax(0, 1fr))", gap:12 }}>
          <OperacaoFiscalSelect cfop={fVenda.cfop} data={fVenda.data_emissao} value={operacaoFiscalId} onChange={setOperacaoFiscalId} variaveis={variaveisFiscais} onVariaveis={setVariaveisFiscais} nfReferencia={fVenda.nf_ref_chave} cst={fVenda.cst_icms}/>
          <div style={{ gridColumn:"1/3" }}>
            <label data-arato-label="true" style={lbl}>Natureza da Operação</label>
            <SelectField style={inp} value={fVenda.cfop}
              onChange={e => {
                const nat = [...NATUREZAS_VENDA, ...NATUREZAS_DEVOLUCAO].find(n => n.codigo === e.target.value);
                fv({ cfop: e.target.value, natureza_texto: nat?.descricao ?? "", observacao: nat ? textoNat(nat) : "", cst_icms: "" });
              }}>
              <optgroup label="Vendas">
                {NATUREZAS_VENDA.filter(n => !["6.934","5.934","6.949","5.949"].includes(n.codigo) && (n.codigo.startsWith("6") || n.codigo.startsWith("5.1") || n.codigo.startsWith("5.5") || n.codigo.startsWith("7"))).map(n => (
                  <option key={n.codigo} value={n.codigo}>{n.descricao}</option>
                ))}
              </optgroup>
              <optgroup label="Remessas">
                {NATUREZAS_VENDA.filter(n => ["6.905","5.905","6.934","5.934","6.949","5.949","6.906","5.906","6.117","6.119"].includes(n.codigo)).map(n => (
                  <option key={n.codigo} value={n.codigo}>{n.descricao}</option>
                ))}
              </optgroup>
              <optgroup label="Devoluções">
                {NATUREZAS_DEVOLUCAO.map(n => <option key={n.codigo} value={n.codigo}>{n.descricao}</option>)}
              </optgroup>
            </SelectField>
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>CFOP</label>
            <input style={{ ...inp, fontWeight:600, color:"#111111", background:"var(--bg-page)" }} value={fVenda.cfop} readOnly />
          </div>
          <div style={{ gridColumn: "span 2" }}>
            <label data-arato-label="true" style={lbl}>CST do ICMS</label>
            <SelectField style={inp} value={fVenda.cst_icms} onChange={e => { const v = e.target.value; fv({ cst_icms: v, ...(v && v.slice(-2) !== "51" ? { observacao: removerTextoDiferido(fVenda.observacao ?? "") } : {}) }); }} title="Vale para todos os itens desta nota. Automático segue a Operação Fiscal ou o CFOP.">
              <option value="">Automático — Operação Fiscal / CFOP</option>
              {OPCOES_CST_EMISSAO.map(o => <option key={o.v} value={o.v}>{o.rotulo}</option>)}
            </SelectField>
          </div>
          {(fVenda.cst_icms === "020" || (!fVenda.cst_icms && ["5.556","6.556"].includes(fVenda.cfop))) && (
            <div>
              <label data-arato-label="true" style={lbl}>Redução da base (%) *</label>
              <input style={inp} value={fVenda.red_bc} onChange={e => fv({ red_bc: e.target.value })} placeholder="Ex.: 41,18" />
            </div>
          )}
          {(["000","020","051"].includes(fVenda.cst_icms) || (!fVenda.cst_icms && ["5.556","6.556"].includes(fVenda.cfop))) && (
            <div>
              <label data-arato-label="true" style={lbl}>Alíquota ICMS (%)</label>
              <input style={inp} value={fVenda.aliq_icms} onChange={e => fv({ aliq_icms: e.target.value })} placeholder={fVenda.cfop === "5.556" ? "17" : "12"} />
            </div>
          )}
          <div style={{ gridColumn:"1/-1" }}>
            <label data-arato-label="true" style={{ ...lbl, display:"flex", alignItems:"center", gap:6 }}>
              <input type="checkbox" checked={fVenda.uso_imediato} onChange={e => fv({ uso_imediato: e.target.checked })} />
              Uso / Consumo Imediato
              <input type="checkbox" checked={fVenda.nota_livre} onChange={e => fv({ nota_livre: e.target.checked })} style={{ marginLeft:20 }} />
              Nota Livre (sem restrição fiscal)
              <input type="checkbox" checked={fVenda.fiscal} onChange={e => fv({ fiscal: e.target.checked })} style={{ marginLeft:20 }} />
              Nota com validade fiscal
            </label>
          </div>
          {/* Informação fiscal da natureza */}
          {(() => {
            const nat = [...NATUREZAS_VENDA, ...NATUREZAS_DEVOLUCAO].find(n => n.codigo === fVenda.cfop);
            if (!nat) return null;
            return (
              <div style={{ gridColumn:"1/-1", background:"#EBF4FB", border:"0.5px solid #93C5E8", borderRadius:8, padding:"10px 14px", fontSize:11, color:"#111111" }}>
                <strong>{nat.descricao}</strong>
                <div style={{ color:"var(--text-2)", marginTop:4 }}>{nat.obs}</div>
              </div>
            );
          })()}
        </div>
      );

      case "transportador": return (
        <div data-arato-fields="true" style={{ display:"grid", gridTemplateColumns:"1fr 1fr 100px 1fr 80px", gap:12 }}>
          <div style={{ gridColumn:"1/3" }}>
            <label data-arato-label="true" style={lbl}>Transportadora</label>
            <input style={inp} value={fVenda.transportadora} onChange={e => fv({ transportadora: e.target.value })} placeholder="Razão social da transportadora" />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Frete por conta</label>
            <SelectField style={inp} value={fVenda.frete_conta} onChange={e => fv({ frete_conta: e.target.value })}>
              {FRETES.map(f => <option key={f.v} value={f.v}>{f.l}</option>)}
            </SelectField>
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>CNPJ/CPF Transp.</label>
            <input style={inp} value={fVenda.transp_cpf_cnpj} onChange={e => fv({ transp_cpf_cnpj: e.target.value })} />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>IE Transp.</label>
            <input style={inp} value={fVenda.transp_ie} onChange={e => fv({ transp_ie: e.target.value })} />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Placa do Veículo</label>
            <input style={inp} value={fVenda.placa} onChange={e => fv({ placa: e.target.value.toUpperCase() })} placeholder="ABC1234" maxLength={8} />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>UF da Placa</label>
            <input style={inp} value={fVenda.uf_placa} onChange={e => fv({ uf_placa: e.target.value.toUpperCase() })} maxLength={2} placeholder="MT" />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Espécie</label>
            <input style={inp} value={fVenda.especie} onChange={e => fv({ especie: e.target.value })} placeholder="Granel / Saco" />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Peso Bruto (kg)</label>
            <input style={inp} value={fVenda.peso_bruto} onChange={e => fv({ peso_bruto: aplicarMascara(e.target.value) })} placeholder="0,00" />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Peso Líquido (kg)</label>
            <input style={inp} value={fVenda.peso_liquido} onChange={e => fv({ peso_liquido: aplicarMascara(e.target.value) })} placeholder="0,00" />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Qtd. Volumes</label>
            <input style={inp} value={fVenda.qt_volumes} onChange={e => fv({ qt_volumes: e.target.value })} placeholder="0" />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Data Saída</label>
            <InputData style={inp} type="date" value={fVenda.data_saida} onChange={e => fv({ data_saida: e.target.value })} />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Hora Saída</label>
            <input style={inp} type="time" step="1" value={fVenda.hora_saida} onChange={e => fv({ hora_saida: e.target.value })} />
          </div>
          <div style={{ gridColumn: "span 2" }}>
            <label data-arato-label="true" style={lbl}>Endereço da transportadora</label>
            <input style={inp} value={fVenda.transp_endereco} onChange={e => fv({ transp_endereco: e.target.value })} />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Número</label>
            <input style={inp} value={fVenda.transp_numero} onChange={e => fv({ transp_numero: e.target.value })} />
          </div>
          <div style={{ gridColumn: "span 2" }}>
            <label data-arato-label="true" style={lbl}>Município da transportadora</label>
            <input style={inp} value={fVenda.transp_cidade} onChange={e => fv({ transp_cidade: e.target.value })} />
          </div>
        </div>
      );

      case "retirada": return (
        <div data-arato-fields="true" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
          <div>
            <label data-arato-label="true" style={lbl}>Local de Retirada (quando diferente do emitente)</label>
            <textarea style={{ ...inp, height:80, resize:"vertical" }} value={fVenda.local_retirada} onChange={e => fv({ local_retirada: e.target.value })} placeholder="Endereço do local onde a mercadoria será retirada..." />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Local de Entrega (quando diferente do destinatário)</label>
            <textarea style={{ ...inp, height:80, resize:"vertical" }} value={fVenda.local_entrega} onChange={e => fv({ local_entrega: e.target.value })} placeholder="Endereço do local onde a mercadoria será entregue..." />
          </div>
        </div>
      );

      case "fiscal": return (
        <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
          {ehDevolucaoBem(fVenda.cfop) && (
            <div data-arato-panel="true" style={{ background:"#FBF3E0", border:"0.5px solid #C9921B", borderRadius:10, padding:14 }}>
              <div style={{ fontSize:12, fontWeight:700, color:"#7A5A12", marginBottom:10 }}>Devolução ou retorno de bem de terceiro: NF de remessa referenciada (obrigatória)</div>
              <label data-arato-label="true" style={lbl}>Chave da NF de remessa recebida (comodato 5908/6908, uso 5554/6554, demonstração 5912/6912, conserto 5915/6915), 44 dígitos</label>
              <input style={inp} value={fVenda.nf_ref_chave} onChange={e => fv({ nf_ref_chave: e.target.value.replace(/\D/g,"").slice(0,44) })} maxLength={44} />
              {fVenda.nf_ref_chave && fVenda.nf_ref_chave.length !== 44 && (
                <div style={{ fontSize:10, color:"#E24B4A", marginTop:3 }}>Chave deve ter 44 dígitos ({fVenda.nf_ref_chave.length} digitados)</div>
              )}
              <div style={{ fontSize:11, color:"#7A5A12", marginTop:8 }}>A nota sai com finalidade de devolução e CST 050 (ICMS com suspensão). Não movimenta estoque nem gera Contas a Receber.</div>
            </div>
          )}
          {(fVenda.cfop === "6.923" || fVenda.cfop === "6.117") && (
            <div data-arato-panel="true" style={{ background: fVenda.cfop === "6.923" ? "#F2F2F2" : "#FBF3E0", border:`0.5px solid ${fVenda.cfop === "6.923" ? "#93C5FD" : "#C9921B50"}`, borderRadius:10, padding:"14px 16px" }}>
              <div style={{ fontSize:12, fontWeight:700, color: fVenda.cfop === "6.923" ? "#1E40AF" : "#7A5A12", marginBottom:10 }}>
                {fVenda.cfop === "6.923"
                  ? "🔄 Venda a Ordem — Referência de NF Obrigatória (NFref / art. 129 RICMS/MT)"
                  : "📦 Entrega Futura — Referência de NF Simbólica Obrigatória (NFref)"}
              </div>
              <div data-arato-fields="true" style={{ display:"grid", gridTemplateColumns:"2fr 1fr", gap:12 }}>
                <div>
                  <label data-arato-label="true" style={lbl}>
                    {fVenda.cfop === "6.923"
                      ? "Chave da NF 6.101 Simbólica (44 dígitos)"
                      : "Chave da NF 6.117 Simbólica (44 dígitos)"}
                  </label>
                  <input style={inp} value={fVenda.nf_ref_chave} onChange={e => fv({ nf_ref_chave: e.target.value.replace(/\D/g,"").slice(0,44) })}
                    placeholder="Chave de acesso da NF referenciada — 44 dígitos" maxLength={44} />
                  {fVenda.nf_ref_chave && fVenda.nf_ref_chave.length !== 44 && (
                    <div style={{ fontSize:10, color:"#E24B4A", marginTop:3 }}>Chave deve ter 44 dígitos ({fVenda.nf_ref_chave.length} digitados)</div>
                  )}
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Número da NF referenciada</label>
                  <input style={inp} value={fVenda.nf_ref_numero} onChange={e => fv({ nf_ref_numero: e.target.value })} placeholder="Ex: 000123" />
                </div>
              </div>
              <div style={{ fontSize:11, color: fVenda.cfop === "6.923" ? "#1E40AF" : "#7A5A12", marginTop:8 }}>
                {fVenda.cfop === "6.923"
                  ? "A chave informada será inserida na tag <NFref> do XML da NF-e 6.923, estabelecendo o vínculo fiscal obrigatório com a NF de venda simbólica 6.101."
                  : "A chave informada será inserida na tag <NFref> do XML da NF-e 6.101 de remessa efetiva, referenciando a NF simbólica 6.117 emitida na contratação."}
              </div>
            </div>
          )}
          <div data-arato-fields="true" style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:12 }}>
          <div>
            <label data-arato-label="true" style={lbl}>Nº Guia ICMS</label>
            <input style={inp} value={fVenda.nr_guia_icms} onChange={e => fv({ nr_guia_icms: e.target.value })} />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>NF do Produtor — Número</label>
            <input style={inp} value={fVenda.num_nfp} onChange={e => fv({ num_nfp: e.target.value })} placeholder="Nº da nota física do produtor" />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Série NF Produtor</label>
            <input style={inp} value={fVenda.serie_nfp} onChange={e => fv({ serie_nfp: e.target.value })} />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Data NF Produtor</label>
            <InputData style={inp} type="date" value={fVenda.data_nfp} onChange={e => fv({ data_nfp: e.target.value })} />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Nota Substituída</label>
            <input style={inp} value={fVenda.nota_substituida} onChange={e => fv({ nota_substituida: e.target.value })} placeholder="Chave da NF-e substituída" />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Nota Substituta</label>
            <input style={inp} value={fVenda.nota_substituta} onChange={e => fv({ nota_substituta: e.target.value })} />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Situação Fiscal</label>
            <input style={inp} value={fVenda.situacao} onChange={e => fv({ situacao: e.target.value })} placeholder="Normal / Devolução / Complementar…" />
          </div>
          </div>
        </div>
      );

      case "obs": return (
        <div data-arato-fields="true" style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:12 }}>
          <div>
            <label data-arato-label="true" style={lbl}>Grupo Vendedor</label>
            <input style={inp} value={fVenda.grupo_vendedor} onChange={e => fv({ grupo_vendedor: e.target.value })} />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Comprador / Contato</label>
            <input style={inp} value={fVenda.comprador} onChange={e => fv({ comprador: e.target.value })} />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Propriedade</label>
            <input style={inp} value={fVenda.propriedade} onChange={e => fv({ propriedade: e.target.value })} />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Empreendimento / Ciclo</label>
            <input style={inp} value={fVenda.empreendimento} onChange={e => fv({ empreendimento: e.target.value })} />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Critério de Rateio</label>
            <input style={inp} value={fVenda.criterio_rateio} onChange={e => fv({ criterio_rateio: e.target.value })} />
          </div>
          <div style={{ gridColumn:"1/-1" }}>
            <label data-arato-label="true" style={lbl}>Observação Legal (rodapé da NF) — preenchida automaticamente pela natureza</label>
            <textarea style={{ ...inp, height:72, resize:"vertical", fontSize:11 }} value={fVenda.observacao} onChange={e => fv({ observacao: e.target.value })} />
          </div>
          <div style={{ gridColumn:"1/-1" }}>
            <label data-arato-label="true" style={lbl}>Observação Manual (complementar)</label>
            <textarea style={{ ...inp, height:56, resize:"vertical", fontSize:11 }} value={fVenda.obs_manual} onChange={e => fv({ obs_manual: e.target.value })} placeholder="Informações adicionais que aparecerão na nota…" />
          </div>
        </div>
      );

      case "pontualidade": return (
        <div data-arato-fields="true" style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:12 }}>
          <div>
            <label data-arato-label="true" style={lbl}>Data do Lançamento</label>
            <InputData style={inp} type="date" value={fVenda.data_lancamento} onChange={e => fv({ data_lancamento: e.target.value })} />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Referência de Contrato</label>
            <input style={inp} value={fVenda.contrato_numero} onChange={e => fv({ contrato_numero: e.target.value })} placeholder="Nº do contrato de venda" />
          </div>

        </div>
      );

      default: return null;
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  return (
    <div data-arato-page="true" style={{ background:"var(--bg-page)", minHeight:"100vh", fontFamily:"system-ui,sans-serif" }}>
      <TopNav />

      <div style={{ maxWidth:1280, margin:"0 auto", padding:"24px 24px" }}>
        {/* Header */}
        <OperationalHeading data-arato-page-heading="true" style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:20 }}>
          <div>
            <h1 data-arato-h1="true" style={{ fontSize:22, fontWeight:700, color:"var(--text-1)", margin:0 }}>{modo ? MODOS_FATURAMENTO[modo].titulo : "Faturamento — NF-e de Saída"}</h1>
          <EmissoesConferencia />
            {modo && <div style={{ fontSize:12, color:"var(--text-2)", marginTop:2 }}>{MODOS_FATURAMENTO[modo].subtitulo}</div>}
          </div>
          <OperationalButton data-arato-button="primary" style={btnV} onClick={modo === "contrato" ? () => router.push("/expedicao?aba=contratos") : abrirNova}>{modo ? MODOS_FATURAMENTO[modo].botao : "+ Nova NF-e"}</OperationalButton>
        </OperationalHeading>

        {/* Filtros */}
        <OperationalFilters data-arato-panel="true" data-arato-filters="true" style={{ background:"var(--bg-card)", border:"0.5px solid var(--border-table)", borderRadius:10, padding:"12px 16px", marginBottom:16, display:"flex", alignItems:"center", gap:12, flexWrap:"wrap" }}>
          {(["todas","processando","autorizadas","rejeitadas","canceladas"] as const).map(a => (
            <OperationalButton data-arato-button="toggle" key={a} onClick={() => setFiltroAba(a)}
              style={{ padding:"5px 14px", borderRadius:20, border:"0.5px solid", fontSize:12, cursor:"pointer", fontWeight: filtroAba===a ? 600 : 400,
                background: filtroAba===a ? "#111111" : "var(--bg-page)", color: filtroAba===a ? "#fff" : "var(--text-2)", borderColor: filtroAba===a ? "#111111" : "var(--border-table)" }}>
              {a === "todas" ? "Todas" : a === "processando" ? "Processando" : a === "autorizadas" ? "Autorizadas" : a === "rejeitadas" ? "Rejeitadas" : "Canceladas"}
            </OperationalButton>
          ))}
          <input style={{ ...inp, width:220, marginLeft:"auto" }} placeholder="Buscar por nº ou destinatário…" value={buscaNota} onChange={e => setBuscaNota(e.target.value)} />
        </OperationalFilters>

        {/* Tabela */}
        <div style={{ background:"var(--bg-card)", border:"0.5px solid var(--border-table)", borderRadius:12, overflow:"hidden" }}>
          <OperationalGrid data-arato-grid="true" style={{ width:"100%", borderCollapse:"collapse" }}>
            <thead>
              <tr style={{ background:"var(--bg-card)" }}>
                {["Nº / Série","Data Emissão","Destinatário","CFOP","Valor Total","Status","Ações"].map((h, i) => (
                  <th key={i} style={{ padding:"10px 14px", textAlign: i >= 4 && i <= 5 ? "center" : "left", fontSize:11, fontWeight:600, color:"var(--text-2)", borderBottom:"0.5px solid var(--border-table)", whiteSpace:"nowrap" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} style={{ padding:32, textAlign:"center", color:"var(--text-3)", fontSize:13 }}>Carregando…</td></tr>
              ) : notasFiltradas.length === 0 ? (
                <tr><td colSpan={7} style={{ padding:40, textAlign:"center", color:"#999", fontSize:13 }}>
                  Nenhuma NF-e de saída encontrada.<br />
                  <OperationalButton data-arato-button="primary" style={{ ...btnV, marginTop:12, fontSize:12 }} onClick={abrirModal}>Emitir a primeira nota</OperationalButton>
                </td></tr>
              ) : notasFiltradas.map(nota => {
                const rasc = ehRascunho(nota);
                const st = rasc ? { bg: "#E8EBF2", color: "#1A4870", label: "Rascunho", icone: "○" } : corStatus(nota.status);
                const djLinha = (nota.dados_nf_json ?? {}) as Record<string, unknown>;
                return (
                  <tr key={nota.id} style={{ borderBottom:"0.5px solid #F0F2F6" }}>
                    <td style={{ padding:"10px 14px", fontSize:13, fontWeight:600, color:"#111111" }}>
                      {nota.numero} <span style={{ fontSize:11, color:"var(--text-3)", fontWeight:400 }}>Série {nota.serie}</span>
                      {djLinha.faturamento_direto === true && (
                        <span title="Faturada do contrato sem romaneio" style={{ display:"block", fontSize:10, fontWeight:600, color:"#7A5200" }}>
                          {djLinha.peso_aproximado === true ? "Direto · peso aproximado" : "Direto, sem romaneio"}
                        </span>
                      )}
                      {nota.status === "rejeitada" && djLinha.sefaz_erro ? <span title={String(djLinha.sefaz_erro)} style={{ display:"block", maxWidth:260, fontSize:10, fontWeight:400, color:"#B91C1C", whiteSpace:"normal" }}>{String(djLinha.sefaz_erro)}</span> : null}
                      {djLinha.complementar_de ? <span style={{ display:"block", fontSize:10, fontWeight:600, color:"#1A4870" }}>Complementar da NF {String(djLinha.nf_ref_numero ?? "")}</span> : null}
                      {djLinha.romaneio_id && djLinha.faturamento_direto === true && Number(djLinha.diferenca_kg) < 0 ? (
                        <span title="Sem regra fiscal definida para peso a menor: o título saiu pelo peso real. Defina com o contador se cabe documento fiscal." style={{ display:"block", fontSize:10, fontWeight:600, color:"#B91C1C" }}>
                          ⚠ NF {Math.abs(Number(djLinha.diferenca_kg)).toLocaleString("pt-BR")} kg acima do romaneio
                        </span>
                      ) : null}
                    </td>
                    <td style={{ padding:"10px 14px", fontSize:12 }}>{fmtData(nota.data_emissao)}</td>
                    <td style={{ padding:"10px 14px", fontSize:13 }}>{nota.destinatario ?? "—"}</td>
                    <td style={{ padding:"10px 14px", fontSize:12, color:"#111111", fontWeight:600 }}>{nota.cfop ?? "—"}</td>
                    <td style={{ padding:"10px 14px", fontSize:13, textAlign:"center", fontWeight:600 }}>{fmtR$(nota.valor_total)}</td>
                    <td style={{ padding:"10px 14px", textAlign:"center" }}>
                      <span style={{ fontSize:11, background:st.bg, color:st.color, padding:"3px 10px", borderRadius:10, fontWeight:600, whiteSpace:"nowrap" }}>
                        {st.icone} {st.label}
                      </span>
                    </td>
                    <td style={{ padding:"10px 14px" }}>
                      <div style={{ display:"flex", gap:6 }}>
                        {!rasc && (
                        <OperationalButton data-arato-button="secondary"
                          style={{ padding:"4px 10px", fontSize:11, background:"var(--bg-page)", color:"#111111", border:"0.5px solid var(--border-table)", borderRadius:6, cursor:"pointer" }}
                          onClick={() => window.open(`/comercial/faturamento/danfe/${nota.id}`, "_blank")}>
                          DANFE
                        </OperationalButton>
                        )}
                        {nota.status === "autorizada" && Number(djLinha.diferenca_kg) > 0 && !djLinha.complemento_chave && (
                          <OperationalButton data-arato-button="primary" title={`Romaneio ${String(djLinha.romaneio_numero ?? "")} veio com mais peso que a NF`}
                            style={{ padding:"4px 10px", fontSize:11, fontWeight:600, background:"#C9921B", color:"#fff", border:"none", borderRadius:6, cursor:"pointer", whiteSpace:"nowrap" }}
                            onClick={() => abrirComplemento(nota)}>
                            ＋ Complemento {Number(djLinha.diferenca_kg).toLocaleString("pt-BR")} kg
                          </OperationalButton>
                        )}
                        {nota.status === "rejeitada" && ehDevolucaoBem(nota.cfop) && (
                          <OperationalButton data-arato-button="primary"
                            style={{ padding:"4px 10px", fontSize:11, background:"#C9921B", color:"#fff", border:"none", borderRadius:6, cursor:"pointer", whiteSpace:"nowrap" }}
                            onClick={() => abrirRascunho(nota)}>
                            ↺ Corrigir e reenviar
                          </OperationalButton>
                        )}
                        {podeDuplicarNota(nota) && (
                          <OperationalButton data-arato-button="secondary" title="Cria uma cópia em rascunho para editar. Nada é transmitido à SEFAZ até você emitir."
                            style={{ padding:"4px 10px", fontSize:11, background:"var(--bg-page)", color:"#111111", border:"0.5px solid var(--border-table)", borderRadius:6, cursor:"pointer", whiteSpace:"nowrap" }}
                            onClick={() => duplicarNota(nota)}>
                            ⧉ Duplicar
                          </OperationalButton>
                        )}
                        {rasc && (
                          <OperationalButton data-arato-button="primary"
                            style={{ padding:"4px 10px", fontSize:11, background:"#C9921B", color:"#fff", border:"none", borderRadius:6, cursor:"pointer", whiteSpace:"nowrap" }}
                            onClick={() => abrirRascunho(nota)}>
                            ✏ Editar e transmitir
                          </OperationalButton>
                        )}
                        {rasc && (
                          <OperationalButton data-arato-button="danger"
                            style={{ padding:"4px 10px", fontSize:11, background:"#FCEBEB", color:"#791F1F", border:"0.5px solid #E24B4A50", borderRadius:6, cursor:"pointer" }}
                            onClick={() => excluirRascunho(nota)}>
                            Excluir
                          </OperationalButton>
                        )}
                        {["6.905","5.905","6905","5905"].includes(nota.cfop) && (
                          (nota.dados_nf_json as Record<string, unknown> | undefined)?.retornada ? (
                            <span style={{ padding:"4px 10px", fontSize:11, background:"#F1EFE8", color:"#666", borderRadius:6, whiteSpace:"nowrap" }}>
                              ✓ Retornada
                            </span>
                          ) : nota.status === "autorizada" && (
                            <OperationalButton data-arato-button="secondary"
                              style={{ padding:"4px 10px", fontSize:11, background:"#EBF4FB", color:"#0B2D50", border:"0.5px solid #1A487050", borderRadius:6, cursor:"pointer", whiteSpace:"nowrap" }}
                              onClick={() => abrirRetornoDoGrid(nota)}>
                              ↩ Retorno
                            </OperationalButton>
                          )
                        )}
                        {nota.status === "em_digitacao" && !rasc && (
                          <OperationalButton data-arato-button="secondary" title="DANFE montado como será transmitido, marcado como espelho (sem valor fiscal)"
                            style={{ padding:"4px 10px", fontSize:11, background:"#D5E8F5", color:"#0B2D50", border:"0.5px solid #1A4870", borderRadius:6, cursor:"pointer", fontWeight:600 }}
                            onClick={() => comJanelaEspelho(j => mostrarEspelhoNfe(corpoTransmissaoPendente(nota), j))}>
                            📄 Espelho
                          </OperationalButton>
                        )}
                        {nota.status === "em_digitacao" && !rasc && (
                          <OperationalButton data-arato-button="primary"
                            style={{ padding:"4px 10px", fontSize:11, background:"#2A2A2A", color:"#fff", border:"none", borderRadius:6, cursor:"pointer" }}
                            onClick={async () => {
                              if (!window.confirm("Transmitir para a SEFAZ?")) return;
                              setNotas(p => p.map(n => n.id === nota.id ? { ...n, status: "em_digitacao" } : n));
                              try {
                                const resp = await fetch("/api/fiscal/emitir-nfe", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify(corpoTransmissaoPendente(nota)),
                                });
                                const res = await resp.json() as { sucesso: boolean; chave?: string; numero?: string; serie?: string; cStat?: string; xMotivo?: string; erro?: string };
                                if (res.sucesso && res.chave) {
                                  const num = res.numero ?? nota.numero;
                                  const serieReal = res.serie ?? nota.serie;
                                  await supabase.from("notas_fiscais").update({ status: "autorizada", chave_acesso: res.chave, numero: num, serie: serieReal }).eq("id", nota.id);
                                  setNotas(p => p.map(n => n.id === nota.id ? { ...n, status: "autorizada", chave_acesso: res.chave, numero: num, serie: serieReal } : n));
                                  await vincularCargaContrato(nota);
                                } else {
                                  const msg = res.erro ?? `SEFAZ [${res.cStat}]: ${res.xMotivo}`;
                                  await supabase.from("notas_fiscais").update({ status: "rejeitada" }).eq("id", nota.id);
                                  setNotas(p => p.map(n => n.id === nota.id ? { ...n, status: "rejeitada" } : n));
                                  alert(`⚠ NF-e rejeitada pela SEFAZ\n\n${msg}`);
                                }
                              } catch (err) {
                                await supabase.from("notas_fiscais").update({ status: "rejeitada" }).eq("id", nota.id);
                                setNotas(p => p.map(n => n.id === nota.id ? { ...n, status: "rejeitada" } : n));
                                alert(`⚠ Erro ao transmitir\n\n${String(err)}`);
                              }
                            }}>
                            Transmitir
                          </OperationalButton>
                        )}
                        {["autorizada","em_digitacao"].includes(nota.status) && !rasc && (
                          <OperationalButton data-arato-button="danger"
                            style={{ padding:"4px 10px", fontSize:11, background:"#FCEBEB", color:"#791F1F", border:"0.5px solid #E24B4A50", borderRadius:6, cursor:"pointer" }}
                            onClick={async () => {
                              const motivo = window.prompt("Motivo do cancelamento (min. 15 caracteres):");
                              if (!motivo || motivo.trim().length < 15) return;
                              // NF-e já transmitida (tem chave) só é cancelada de verdade na SEFAZ: antes este botão só mudava
                              // o status no sistema e a nota seguia autorizada na SEFAZ (caso NF 44/930, 14/10/2026).
                              if (nota.chave_acesso && nota.status === "autorizada") {
                                const res = await fetch("/api/fiscal/eventos", {
                                  method: "POST", headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ acao: "cancelar", nota_id: nota.id, justificativa: motivo.trim() }),
                                });
                                const j = await res.json() as { ok?: boolean; cStat?: string; xMotivo?: string; error?: string; aviso?: string };
                                if (!j.ok) {
                                  alert(`Cancelamento não realizado na SEFAZ.\n\n${j.cStat ? `cStat ${j.cStat}: ` : ""}${j.xMotivo ?? j.error ?? "erro desconhecido"}\n\nA nota continua autorizada.`);
                                  return;
                                }
                                alert(`✓ NF-e ${nota.numero} cancelada na SEFAZ.${j.aviso ? `\n\n${j.aviso}` : ""}`);
                              } else {
                                await atualizarStatusNFe(nota.id, "cancelada"); // rascunho nunca transmitido: só local
                              }
                              setNotas(p => p.map(n => n.id === nota.id ? { ...n, status: "cancelada" } : n));
                            }}>
                            Cancelar
                          </OperationalButton>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </OperationalGrid>

          {notasFiltradas.length > 0 && (
            <div style={{ padding:"10px 16px", background:"var(--bg-card)", borderTop:"0.5px solid var(--border-table)", display:"flex", justifyContent:"flex-end", gap:24 }}>
              <span style={{ fontSize:12, color:"var(--text-2)" }}>Total de notas: <strong>{notasFiltradas.length}</strong></span>
              <span style={{ fontSize:12, color:"var(--text-2)" }}>Valor total: <strong style={{ color:"#111111" }}>{fmtR$(notasFiltradas.reduce((s, n) => s + n.valor_total, 0))}</strong></span>
            </div>
          )}
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* MODAL DE EMISSÃO                                                   */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {modalAberto && (
        <div data-arato-overlay="true" style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.45)", zIndex:2000, display:"flex", alignItems:"center", justifyContent:"center" }}>

          {/* ── PASSO 1: Origem ── */}
          {passo === "origem" && (
            <div data-arato-statistic="action" style={{ background:"var(--bg-card)", borderRadius:14, padding:32, width:560, boxShadow:"0 4px 20px rgba(11,45,80,0.10)" }}>
              <div style={{ fontSize:17, fontWeight:700, color:"var(--text-1)", marginBottom:6 }}>Nova Nota Fiscal de Saída</div>
              <div style={{ fontSize:13, color:"#666", marginBottom:24 }}>Como deseja iniciar a emissão?</div>
              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:14, marginBottom:28 }}>
                {modo === "devolucao" && (
                  <OperationalButton data-arato-button="secondary"
                    onClick={() => { setTipoAvulsa("devolucao"); preencherAvulsa("devolucao", "5.909"); }}
                    style={{ padding:"20px 16px", border:"1.5px solid #2A2A2A", borderRadius:12, background:"#EBF4FB", cursor:"pointer", textAlign:"left", gridColumn:"1 / -1" }}>
                    <div style={{ fontSize:22, marginBottom:8 }}>↩️</div>
                    <div style={{ fontSize:14, fontWeight:700, color:"#0D0D0D", marginBottom:4 }}>Devolução</div>
                    <div style={{ fontSize:12, color:"var(--text-2)" }}>Retorno de bem de terceiro: comodato (5.909/6.909), bem recebido para uso (5.555/6.555), demonstração (5.913) ou conserto (5.916). Escolha a natureza no formulário e informe na aba Referências e observações a chave da NF de remessa recebida.</div>
                  </OperationalButton>
                )}
                {(!modo || modo === "contrato" || modo === "avulsa") && <>
                <OperationalButton data-arato-button="secondary"
                  onClick={() => setPasso("contrato")}
                  style={{ padding:"20px 16px", border:"1.5px solid #2A2A2A", borderRadius:12, background:"#EBF4FB", cursor:"pointer", textAlign:"left", transition:"background 0.1s" }}
                  onMouseEnter={e => (e.currentTarget.style.background = "#E8E8E8")}
                  onMouseLeave={e => (e.currentTarget.style.background = "#EBF4FB")}>
                  <div style={{ fontSize:22, marginBottom:8 }}>📋</div>
                  <div style={{ fontSize:14, fontWeight:700, color:"#0D0D0D", marginBottom:4 }}>Por Contrato</div>
                  <div style={{ fontSize:12, color:"var(--text-2)" }}>Selecione um contrato de venda. Destinatário, CFOP, itens e observações legais são preenchidos automaticamente.</div>
                </OperationalButton>
                <OperationalButton data-arato-button="toggle"
                  onClick={() => { setTipoAvulsa("venda"); preencherAvulsa("venda", "6.501"); }}
                  style={{ padding:"20px 16px", border:"1.5px solid var(--border-table)", borderRadius:12, background:"var(--bg-card)", cursor:"pointer", textAlign:"left", transition:"background 0.1s" }}
                  onMouseEnter={e => (e.currentTarget.style.background = "#F0F2F6")}
                  onMouseLeave={e => (e.currentTarget.style.background = "var(--bg-card)")}>
                  <div style={{ fontSize:22, marginBottom:8 }}>📝</div>
                  <div style={{ fontSize:14, fontWeight:700, color:"var(--text-1)", marginBottom:4 }}>Avulsa — Venda</div>
                  <div style={{ fontSize:12, color:"var(--text-2)" }}>Nota de venda sem vínculo de contrato. Você preenche todos os dados.</div>
                </OperationalButton>
                </>}
                {(!modo || modo === "remessa") && <>
                <OperationalButton data-arato-button="toggle"
                  onClick={() => { setTipoAvulsa("remessa"); preencherAvulsa("remessa", "6.905"); }}
                  style={{ padding:"20px 16px", border:"1.5px solid var(--border-table)", borderRadius:12, background:"var(--bg-card)", cursor:"pointer", textAlign:"left" }}
                  onMouseEnter={e => (e.currentTarget.style.background = "#F0F2F6")}
                  onMouseLeave={e => (e.currentTarget.style.background = "var(--bg-card)")}>
                  <div style={{ fontSize:22, marginBottom:8 }}>🏭</div>
                  <div style={{ fontSize:14, fontWeight:700, color:"var(--text-1)", marginBottom:4 }}>Remessa</div>
                  <div style={{ fontSize:12, color:"var(--text-2)" }}>Depósito em armazém (6.905), entrega futura (6.117) ou venda à ordem (6.119).</div>
                </OperationalButton>
                <OperationalButton data-arato-button="secondary"
                  onClick={() => setPasso("retorno_origem")}
                  style={{ padding:"20px 16px", border:"1.5px solid var(--border-table)", borderRadius:12, background:"var(--bg-card)", cursor:"pointer", textAlign:"left" }}
                  onMouseEnter={e => (e.currentTarget.style.background = "#F0F2F6")}
                  onMouseLeave={e => (e.currentTarget.style.background = "var(--bg-card)")}>
                  <div style={{ fontSize:22, marginBottom:8 }}>↩️</div>
                  <div style={{ fontSize:14, fontWeight:700, color:"var(--text-1)", marginBottom:4 }}>Retorno de Armazém Geral</div>
                  <div style={{ fontSize:12, color:"var(--text-2)" }}>Traz de volta mercadoria enviada por uma NF de Remessa (6.905/5.905) já autorizada.</div>
                </OperationalButton>
                </>}
              </div>
              <div style={{ fontSize:11, color:"var(--text-3)", marginBottom:16 }}>
                Devolução de bem de terceiro: Documentos Fiscais → Saídas → Devoluções. Devolução de compra: botão ↩ Devolver na nota, em Notas de Fornecedores.
              </div>
              <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => setModalAberto(false)}>Cancelar</OperationalButton>
            </div>
          )}

          {/* ── PASSO Retorno: escolher a NF de Remessa de origem ── */}
          {passo === "retorno_origem" && (
            <div style={{ background:"var(--bg-card)", borderRadius:14, width:640, maxHeight:"80vh", display:"flex", flexDirection:"column", boxShadow:"0 4px 20px rgba(11,45,80,0.10)", overflow:"hidden" }}>
              <div style={{ padding:"18px 24px 14px", borderBottom:"0.5px solid var(--border-table)" }}>
                <div style={{ fontSize:15, fontWeight:700, color:"var(--text-1)" }}>Retorno de Armazém Geral</div>
                <div style={{ fontSize:12, color:"var(--text-2)", marginTop:2 }}>Selecione a NF de Remessa que está retornando</div>
              </div>
              <div style={{ overflowY:"auto", padding:"8px 12px", flex:1 }}>
                {notas.filter(n => ["6.905","5.905","6905","5905"].includes(n.cfop) && n.status === "autorizada" && !(n.dados_nf_json as Record<string, unknown> | undefined)?.retornada).length === 0 ? (
                  <div style={{ padding:24, textAlign:"center", color:"#999", fontSize:13 }}>Nenhuma NF de Remessa autorizada aguardando retorno.</div>
                ) : notas
                    .filter(n => ["6.905","5.905","6905","5905"].includes(n.cfop) && n.status === "autorizada" && !(n.dados_nf_json as Record<string, unknown> | undefined)?.retornada)
                    .map(n => (
                      <OperationalButton data-arato-button="secondary" key={n.id} onClick={() => abrirRetornoDoGrid(n)}
                        style={{ display:"flex", justifyContent:"space-between", alignItems:"center", width:"100%", padding:"12px 14px", marginBottom:6, border:"0.5px solid var(--border-table)", borderRadius:10, background:"var(--bg-page)", cursor:"pointer", textAlign:"left" }}>
                        <div>
                          <div style={{ fontSize:13, fontWeight:600, color:"var(--text-1)" }}>Remessa nº {n.numero} — {n.destinatario}</div>
                          <div style={{ fontSize:11, color:"var(--text-3)" }}>{fmtData(n.data_emissao)} · CFOP {n.cfop} · {fmtR$(n.valor_total)}</div>
                        </div>
                        <span style={{ fontSize:12, color:"#0B2D50", fontWeight:600 }}>Retornar →</span>
                      </OperationalButton>
                    ))
                }
              </div>
              <div style={{ padding:"12px 24px", borderTop:"0.5px solid var(--border-table)", display:"flex", justifyContent:"flex-end" }}>
                <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => setPasso("origem")}>Voltar</OperationalButton>
              </div>
            </div>
          )}

          {/* ── PASSO 2: Selecionar Contrato ── */}
          {passo === "contrato" && (
            <div style={{ background:"var(--bg-card)", borderRadius:14, width:720, maxHeight:"85vh", display:"flex", flexDirection:"column", boxShadow:"0 4px 20px rgba(11,45,80,0.10)", overflow:"hidden" }}>
              <div style={{ padding:"18px 24px 14px", borderBottom:"0.5px solid var(--border-table)", display:"flex", alignItems:"center", gap:14 }}>
                <OperationalButton data-arato-button="secondary" style={{ background:"none", border:"none", fontSize:18, cursor:"pointer", color:"#666", padding:"0 4px" }} onClick={() => setPasso("origem")}>←</OperationalButton>
                <div>
                  <div style={{ fontSize:16, fontWeight:700, color:"var(--text-1)" }}>Selecionar Contrato de Venda</div>
                  <div style={{ fontSize:12, color:"#666", marginTop:2 }}>Clique no contrato para pré-preencher a nota</div>
                </div>
                <input
                  style={{ ...inp, width:220, marginLeft:"auto" }}
                  placeholder="Buscar contrato, comprador, produto…"
                  value={buscaContrato}
                  onChange={e => setBuscaContrato(e.target.value)}
                  autoFocus
                />
              </div>
              <div style={{ overflowY:"auto", flex:1 }}>
                {contratosFiltrados.length === 0 ? (
                  <div style={{ padding:40, textAlign:"center", color:"#999", fontSize:13 }}>Nenhum contrato de venda encontrado.</div>
                ) : contratosFiltrados.map(c => {
                  const saldo = (c.quantidade_sc ?? 0) - (c.entregue_sc ?? 0);
                  return (
                    <div
                      key={c.id}
                      onClick={() => selecionarContrato(c)}
                      style={{ padding:"14px 24px", borderBottom:"0.5px solid #F0F2F6", cursor:"pointer", display:"flex", alignItems:"center", gap:16, transition:"background 0.1s" }}
                      onMouseEnter={e => (e.currentTarget.style.background = "#F4F8FF")}
                      onMouseLeave={e => (e.currentTarget.style.background = "transparent")}>
                      <div style={{ flex:"0 0 100px" }}>
                        <div style={{ fontSize:13, fontWeight:700, color:"#111111" }}>{c.numero}</div>
                        <div style={{ fontSize:11, color:"var(--text-3)" }}>{c.data_contrato ? fmtData(c.data_contrato) : "—"}</div>
                      </div>
                      <div style={{ flex:1 }}>
                        <div style={{ fontSize:13, fontWeight:600, color:"var(--text-1)" }}>{c.comprador}</div>
                        <div style={{ fontSize:11, color:"#666" }}>{c.produto} · {c.cfop ?? "—"} · {c.natureza_operacao ?? "—"}</div>
                      </div>
                      <div style={{ textAlign:"right", flex:"0 0 160px" }}>
                        <div style={{ fontSize:13, fontWeight:600, color:"var(--text-1)" }}>{(c.quantidade_sc ?? 0).toLocaleString("pt-BR")} sc</div>
                        <div style={{ fontSize:11, color: saldo > 0 ? "#16A34A" : "var(--text-3)" }}>Saldo: {saldo.toLocaleString("pt-BR")} sc</div>
                      </div>
                      <div style={{ fontSize:13, fontWeight:700, color:"#111111", flex:"0 0 120px", textAlign:"right" }}>
                        {fmtR$(c.preco ?? 0)}/sc
                      </div>
                      <div style={{ display:"flex", flexDirection:"column", gap:4, alignItems:"flex-end" }}>
                        <span style={{ fontSize:11, background: c.confirmado ? "#D5F0E4" : "#FAEEDA", color: c.confirmado ? "#16703A" : "#633806", padding:"3px 8px", borderRadius:8, fontWeight:600 }}>
                          {c.confirmado ? "Confirmado" : "Aberto"}
                        </span>
                        {c.venda_a_ordem && (
                          <span style={{ fontSize:10, background:"#E8E8E8", color:"#0D0D0D", padding:"2px 6px", borderRadius:6, fontWeight:700 }}>🔄 Venda a Ordem</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div style={{ padding:"12px 24px", borderTop:"0.5px solid var(--border-table)", display:"flex", gap:10 }}>
                <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => setModalAberto(false)}>Cancelar</OperationalButton>
              </div>
            </div>
          )}

          {/* ── PASSO 2b: Selecionar Romaneio ── */}
          {passo === "romaneio" && contratoSelecionado && (
            <div data-arato-statistic="action" style={{ background:"var(--bg-card)", borderRadius:14, width:780, maxHeight:"85vh", display:"flex", flexDirection:"column", boxShadow:"0 4px 20px rgba(11,45,80,0.10)", overflow:"hidden" }}>
              <div style={{ padding:"18px 24px 14px", borderBottom:"0.5px solid var(--border-table)", display:"flex", alignItems:"center", gap:14 }}>
                <OperationalButton data-arato-button="secondary" style={{ background:"none", border:"none", fontSize:18, cursor:"pointer", color:"#666", padding:"0 4px" }} onClick={() => setPasso("contrato")}>←</OperationalButton>
                <div style={{ flex:1 }}>
                  <div style={{ fontSize:16, fontWeight:700, color:"var(--text-1)", display:"flex", alignItems:"center", gap:10 }}>
                    Faturar a partir do romaneio ou direto
                    {contratoSelecionado.venda_a_ordem && (
                      <span style={{ fontSize:11, background:"#E8E8E8", color:"#0D0D0D", padding:"3px 10px", borderRadius:6, fontWeight:700 }}>🔄 Venda a Ordem</span>
                    )}
                  </div>
                  <div style={{ fontSize:12, color:"#666", marginTop:2 }}>
                    Contrato <strong>{contratoSelecionado.numero}</strong> · {contratoSelecionado.comprador} · {contratoSelecionado.produto}
                    &nbsp;· {contratoSelecionado.moeda === "USD" ? "US$" : "R$"} {(contratoSelecionado.preco ?? 0).toLocaleString("pt-BR", { minimumFractionDigits:2 })}
                    {precoContrato && <>&nbsp;= R$ {precoContrato.precoKg.toLocaleString("pt-BR", { minimumFractionDigits:4, maximumFractionDigits:4 })}/kg</>}
                  </div>
                  {contratoSelecionado.venda_a_ordem && (
                    <div style={{ marginTop:8, background:"#F2F2F2", border:"0.5px solid #93C5FD", borderRadius:8, padding:"8px 12px", fontSize:12, color:"#1E40AF" }}>
                      <strong>Atenção — Venda a Ordem (art. 129 RICMS/MT):</strong> Serão emitidas <strong>duas NF-es</strong>: (1) NF 6.101 simbólica para o comprador original (Trading A); (2) NF 6.923 física que acompanha o transporte para o destinatário final (Trading B). A NF 6.923 deverá referenciar a chave da NF 6.101 via &lt;NFref&gt;.
                    </div>
                  )}
                </div>
              </div>

              <div style={{ overflowY:"auto", flex:1 }}>
                {/* Faturar direto: emissão por peso aproximado, sem romaneio */}
                <div style={{ padding:"14px 24px", background:"#FBF3E0", borderBottom:"0.5px solid var(--border-table)" }}>
                  <div style={{ fontSize:13, fontWeight:600, color:"#7A5200", marginBottom:8 }}>Faturar direto, sem romaneio</div>
                  <div style={{ display:"flex", alignItems:"flex-end", gap:14, flexWrap:"wrap" }}>
                    <div>
                      <label data-arato-label="true" style={{ display:"block", fontSize:11, color:"#555", marginBottom:3 }}>Peso a faturar (kg)</label>
                      <input style={{ ...inp, width:150 }} inputMode="decimal" placeholder="Ex.: 37.000" value={pesoDireto} onChange={e => setPesoDireto(e.target.value)}
                        onKeyDown={e => { if (e.key === "Enter") faturarDireto(); }} />
                    </div>
                    <label style={{ display:"flex", alignItems:"center", gap:6, fontSize:12, color:"#555", paddingBottom:8, cursor:"pointer" }}>
                      <input type="checkbox" checked={pesoAproximado} onChange={e => setPesoAproximado(e.target.checked)} /> Peso aproximado
                    </label>
                    <OperationalButton data-arato-button="primary" disabled={!(parseFloat(pesoDireto.replace(/\./g, "").replace(",", ".")) > 0)} onClick={faturarDireto}
                      style={{ padding:"8px 16px", fontSize:12, fontWeight:600, background:"#C9921B", color:"#fff", border:"none", borderRadius:8, cursor:"pointer", opacity: parseFloat(pesoDireto.replace(/\./g, "").replace(",", ".")) > 0 ? 1 : 0.5 }}>
                      Continuar →
                    </OperationalButton>
                  </div>
                  {precoContrato?.aviso && <div style={{ fontSize:11, color:"#7A5200", marginTop:8 }}>{precoContrato.aviso}</div>}
                  {notasDiretasDoContrato(contratoSelecionado.id).length > 0 && (
                    <div style={{ fontSize:11, color:"#791F1F", marginTop:8 }}>
                      Já faturado sem romaneio neste contrato: NF {notasDiretasDoContrato(contratoSelecionado.id).map(n => n.numero).join(", ")}. Confira para não faturar a mesma carga pelo romaneio.
                    </div>
                  )}
                </div>
                {romaneios.length === 0 ? (
                  <div data-arato-statistic="display" style={{ padding:28, textAlign:"center", fontSize:12, color:"var(--text-3)" }}>
                    Nenhum romaneio registrado para este contrato.
                  </div>
                ) : (
                  <>
                    <div style={{ padding:"8px 24px", background:"var(--bg-card)", borderBottom:"0.5px solid var(--border-table)", display:"flex", gap:32, fontSize:11, color:"var(--text-2)" }}>
                      <span>Total de cargas: <strong>{romaneios.length}</strong></span>
                      <span>Já faturadas: <strong>{romaneios.filter(r => r.nfe_status === "autorizada").length}</strong></span>
                      <span>Pendentes: <strong style={{ color:"#C9921B" }}>{romaneios.filter(r => r.nfe_status !== "autorizada").length}</strong></span>
                    </div>
                    {romaneios.map(rom => {
                      const pesoKg   = rom.peso_classificado_kg ?? rom.peso_liquido_kg ?? 0;
                      const jaFatQry = rom.nfe_status === "autorizada";
                      return (
                        <div
                          key={rom.id}
                          onClick={() => !jaFatQry && preencherDeRomaneio(rom)}
                          style={{
                            padding:"14px 24px", borderBottom:"0.5px solid #F0F2F6",
                            cursor: jaFatQry ? "default" : "pointer",
                            opacity: jaFatQry ? 0.55 : 1,
                            display:"flex", alignItems:"center", gap:16,
                            background: jaFatQry ? "var(--bg-card)" : "transparent",
                            transition:"background 0.1s",
                          }}
                          onMouseEnter={e => { if (!jaFatQry) e.currentTarget.style.background = "#F4F8FF"; }}
                          onMouseLeave={e => { if (!jaFatQry) e.currentTarget.style.background = "transparent"; }}
                        >
                          <div style={{ flex:"0 0 110px" }}>
                            <div style={{ fontSize:13, fontWeight:700, color:"#111111" }}>Rom. {rom.numero}</div>
                            <div style={{ fontSize:11, color:"var(--text-3)" }}>{rom.data ? fmtData(rom.data) : "—"}</div>
                          </div>
                          <div style={{ flex:"0 0 100px" }}>
                            <div style={{ fontSize:11, color:"var(--text-2)" }}>Placa</div>
                            <div style={{ fontSize:13, fontWeight:600 }}>{rom.placa ?? "—"}</div>
                          </div>
                          <div style={{ flex:1, display:"grid", gridTemplateColumns:"1fr 1fr 1fr 1fr", gap:8 }}>
                            <div>
                              <div style={{ fontSize:10, color:"var(--text-3)" }}>Peso Bruto</div>
                              <div style={{ fontSize:12, fontWeight:600 }}>{(rom.peso_bruto_kg ?? 0).toLocaleString("pt-BR")} kg</div>
                            </div>
                            <div>
                              <div style={{ fontSize:10, color:"var(--text-3)" }}>Tara</div>
                              <div style={{ fontSize:12 }}>{(rom.tara_kg ?? 0).toLocaleString("pt-BR")} kg</div>
                            </div>
                            <div>
                              <div style={{ fontSize:10, color:"var(--text-3)" }}>Peso Líquido</div>
                              <div style={{ fontSize:12 }}>{(rom.peso_liquido_kg ?? 0).toLocaleString("pt-BR")} kg</div>
                            </div>
                            <div>
                              <div style={{ fontSize:10, color:"var(--text-2)", fontWeight:600 }}>Peso Classificado</div>
                              <div style={{ fontSize:13, fontWeight:700, color:"#111111" }}>{pesoKg.toLocaleString("pt-BR")} kg</div>
                            </div>
                          </div>
                          <div style={{ flex:"0 0 130px", textAlign:"right" }}>
                            <div style={{ fontSize:13, fontWeight:700, color:"var(--text-1)" }}>
                              {((precoContrato?.precoKg ?? 0) * pesoKg).toLocaleString("pt-BR", { style:"currency", currency:"BRL" })}
                            </div>
                            <div style={{ fontSize:10, color:"var(--text-3)" }}>valor da carga</div>
                          </div>
                          <div style={{ flex:"0 0 100px", textAlign:"right" }}>
                            {jaFatQry ? (
                              <span style={{ fontSize:11, background:"#E8E8E8", color:"#0D0D0D", padding:"3px 8px", borderRadius:8, fontWeight:600 }}>✓ Faturada</span>
                            ) : (
                              <span style={{ fontSize:11, background:"#FBF3E0", color:"#7A5A12", padding:"3px 8px", borderRadius:8, fontWeight:600 }}>Faturar →</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </>
                )}
              </div>
              <div style={{ padding:"12px 24px", borderTop:"0.5px solid var(--border-table)", display:"flex", gap:10 }}>
                <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => setModalAberto(false)}>Cancelar</OperationalButton>
              </div>
            </div>
          )}

          {/* Formulário compartilhado com a emissão de remessas. */}
          {passo === "form" && (
            <EditorNfe
              titulo={
                fVenda.complementar_de
                  ? `NF-e Complementar — NF ${fVenda.nf_ref_numero}`
                  : fVenda.contrato_numero
                    ? `NF-e por Contrato — ${fVenda.contrato_numero}`
                    : `NF-e Avulsa — ${tipoAvulsa === "remessa" ? "Remessa" : tipoAvulsa === "retorno" ? "Retorno de Armazém" : tipoAvulsa === "devolucao" ? "Devolução/Retorno" : "Venda"}`
              }
              subtitulo={`${fVenda.destinatario || "Preencha os dados da nota"}${rascunhoId ? " · Rascunho" : ""}${rascunhoOrigem ? ` · Cópia da NF ${rascunhoOrigem}` : ""}`}
              aba={tabNFe}
              onAba={setTabNFe}
              onFechar={() => setModalAberto(false)}
              onVoltar={
                !rascunhoId && !fVenda.complementar_de
                  ? () => setPasso(tipoAvulsa ? "origem" : "romaneio")
                  : undefined
              }
              ocupado={emitindo || salvandoRascunho}
              total={fmtR$(totalItens)}
              financeiro={fmtR$(totalFinanceiro)}
              erro={erroForm}
              onEspelho={() => comJanelaEspelho((j) => emitirNota(j))}
              onSalvar={() => void salvarRascunhoNota()}
              onEmitir={() => void emitirNota()}
            >
              {tabNFe === "emitente" && (
                <SecaoNfe
                  titulo="Emitente"
                  descricao="Selecione o produtor e o estabelecimento que emitirá a nota."
                >
                  {renderCampos("produtor")}
                </SecaoNfe>
              )}
              {tabNFe === "destinatario" && (
                <SecaoNfe
                  titulo="Destinatário"
                  descricao="Confira documento, inscrição estadual e endereço."
                >
                  {renderCampos("destinatario")}
                </SecaoNfe>
              )}
              {tabNFe === "itens" && (
                <>
                  <SecaoNfe titulo="Operação e tributos">
                    {renderCampos("operacoes")}
                  </SecaoNfe>
                  <SecaoNfe titulo="Itens da nota">
                    {/* Grid de itens */}
                    <div
                      style={{
                        borderTop: "0.5px solid var(--border-table)",
                        background: "var(--bg-card)",
                      }}
                    >
                      <div
                        style={{
                          padding: "8px 16px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                        }}
                      >
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 600,
                            color: "var(--text-2)",
                          }}
                        >
                          Itens da Nota
                          {avisoProdutoNf && (
                            <span
                              style={{
                                marginLeft: 10,
                                fontWeight: 400,
                                fontSize: 11,
                                color: "#7A5200",
                                background: "#FBF3E0",
                                padding: "2px 8px",
                                borderRadius: 6,
                              }}
                            >
                              ⚠ {avisoProdutoNf}
                            </span>
                          )}
                        </span>
                        <OperationalButton
                          data-arato-button="secondary"
                          style={{
                            fontSize: 11,
                            padding: "3px 10px",
                            border: "0.5px solid #2A2A2A",
                            borderRadius: 5,
                            background: "#E6F1FB",
                            color: "#2A2A2A",
                            cursor: "pointer",
                          }}
                          onClick={addItem}
                        >
                          + Item
                        </OperationalButton>
                      </div>
                      <div
                        data-arato-grid-container="true"
                        className="nfe-editor-grid"
                        style={{ overflowX: "auto" }}
                      >
                        <OperationalGrid
                          data-arato-grid="true"
                          style={{ width: "100%", borderCollapse: "collapse" }}
                        >
                          <thead>
                            <tr style={{ background: "#F0F4F8" }}>
                              {[
                                "Tipo",
                                "Item / Produto",
                                "NCM",
                                "Qtd",
                                "Unid",
                                "Valor Unit.",
                                "Valor Total",
                                "",
                              ].map((h, i) => (
                                <th
                                  key={i}
                                  style={{
                                    padding: "5px 10px",
                                    fontSize: 10,
                                    fontWeight: 600,
                                    color: "var(--text-2)",
                                    textAlign: i >= 3 && i <= 6 ? "center" : "left",
                                    borderBottom: "0.5px solid var(--border-table)",
                                    whiteSpace: "nowrap",
                                  }}
                                >
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {nfeItens.length === 0 ? (
                              <tr>
                                <td
                                  colSpan={8}
                                  style={{
                                    padding: "12px 14px",
                                    textAlign: "center",
                                    fontSize: 11,
                                    color: "var(--text-muted)",
                                  }}
                                >
                                  Nenhum item. Clique em &quot;+ Item&quot; para
                                  adicionar.
                                </td>
                              </tr>
                            ) : (
                              nfeItens.map((it, idx) => (
                                <tr
                                  key={it.id}
                                  style={{ borderBottom: "0.5px solid #eee" }}
                                >
                                  <td style={{ padding: "5px 8px", width: 80 }}>
                                    <SelectField
                                      style={{ ...inp, fontSize: 11 }}
                                      value={it.tipo_item}
                                      onChange={(e) =>
                                        atualizarItem(idx, "tipo_item", e.target.value)
                                      }
                                    >
                                      <option>Produto</option>
                                      <option>Serviço</option>
                                    </SelectField>
                                  </td>
                                  <td style={{ padding: "5px 8px", minWidth: 120 }}>
                                    {itemPeloCadastro(it) ? (
                                      (() => {
                                        const atual =
                                          it.produto_id ||
                                          produtoDoContrato(prodAgricolas, null, it.item)
                                            ?.id ||
                                          (it.item ? "__texto" : "");
                                        const opcoes = prodAgricolas.map((p) => ({
                                          value: p.id,
                                          label: p.ncm
                                            ? `${p.nome} — NCM ${fmtNcm(p.ncm)}`
                                            : p.nome,
                                        }));
                                        if (atual === "__texto")
                                          opcoes.unshift({
                                            value: "__texto",
                                            label: `${it.item} (fora do cadastro)`,
                                          });
                                        return (
                                          <SelectBusca
                                            value={atual}
                                            options={opcoes}
                                            placeholder="— Produto agrícola —"
                                            style={{ ...inp, fontSize: 12 }}
                                            onChange={(v) => {
                                              if (v !== "__texto")
                                                escolherProdutoItem(idx, v);
                                            }}
                                          />
                                        );
                                      })()
                                    ) : (
                                      <input
                                        style={{ ...inp, fontSize: 12 }}
                                        value={it.item}
                                        onChange={(e) =>
                                          atualizarItem(idx, "item", e.target.value)
                                        }
                                      />
                                    )}
                                  </td>
                                  <td style={{ padding: "5px 8px", width: 110 }}>
                                    <input
                                      style={{ ...inp, fontSize: 11 }}
                                      value={it.ncm}
                                      onChange={(e) =>
                                        atualizarItem(idx, "ncm", e.target.value)
                                      }
                                      placeholder="0000.00.00"
                                    />
                                  </td>
                                  <td style={{ padding: "5px 8px", width: 90 }}>
                                    <input
                                      style={{ ...inp, textAlign: "right", fontSize: 12 }}
                                      value={it.quantidade}
                                      onChange={(e) =>
                                        atualizarItem(idx, "quantidade", e.target.value)
                                      }
                                      placeholder="0"
                                    />
                                  </td>
                                  <td style={{ padding: "5px 8px", width: 60 }}>
                                    <SelectField
                                      style={{ ...inp, fontSize: 11 }}
                                      value={it.unidade}
                                      onChange={(e) =>
                                        atualizarItem(idx, "unidade", e.target.value)
                                      }
                                    >
                                      {[
                                        ...UNIDADES_ITEM_VENDA,
                                        ...((
                                          UNIDADES_ITEM_VENDA as readonly string[]
                                        ).includes(it.unidade) || !it.unidade
                                          ? []
                                          : [it.unidade]),
                                      ].map((u) => (
                                        <option key={u}>{u}</option>
                                      ))}
                                    </SelectField>
                                  </td>
                                  <td style={{ padding: "5px 8px", width: 110 }}>
                                    <input
                                      style={{ ...inp, textAlign: "right", fontSize: 12 }}
                                      value={it.valor_unitario}
                                      onChange={(e) =>
                                        atualizarItem(
                                          idx,
                                          "valor_unitario",
                                          aplicarMascara4(
                                            e.target.value.replace(/\D/g, ""),
                                          ),
                                        )
                                      }
                                      placeholder="0,0000"
                                    />
                                  </td>
                                  <td style={{ padding: "5px 8px", width: 120 }}>
                                    <input
                                      style={{
                                        ...inp,
                                        background: "var(--bg-page)",
                                        textAlign: "right",
                                        fontSize: 12,
                                        fontWeight: 600,
                                        color: "#111111",
                                      }}
                                      value={fmtR$(it.valor_total)}
                                      readOnly
                                    />
                                  </td>
                                  <td style={{ padding: "5px 8px", width: 30 }}>
                                    <OperationalButton
                                      data-arato-button="danger"
                                      style={{
                                        padding: "2px 7px",
                                        border: "0.5px solid #E24B4A50",
                                        borderRadius: 5,
                                        background: "#FCEBEB",
                                        cursor: "pointer",
                                        fontSize: 11,
                                        color: "#791F1F",
                                      }}
                                      onClick={() =>
                                        setNfeItens((p) => p.filter((_, i) => i !== idx))
                                      }
                                    >
                                      ✕
                                    </OperationalButton>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </OperationalGrid>
                      </div>
                      <div
                        style={{
                          padding: "8px 16px",
                          display: "flex",
                          justifyContent: "flex-end",
                          gap: 24,
                          borderTop: "0.5px solid var(--border-table)",
                        }}
                      >
                        <span style={{ fontSize: 12, color: "var(--text-2)" }}>
                          Financeiro: <strong>{fmtR$(totalFinanceiro)}</strong>
                        </span>
                        <span style={{ fontSize: 13, fontWeight: 700, color: "#111111" }}>
                          Total: {fmtR$(totalItens)}
                        </span>
                      </div>
                    </div>
                  </SecaoNfe>
                </>
              )}
              {tabNFe === "transporte" && (
                <>
                  <SecaoNfe titulo="Transporte">{renderCampos("transportador")}</SecaoNfe>
                </>
              )}
              {tabNFe === "referencias" && (
                <>
                  <SecaoNfe titulo="Referências fiscais">
                    {renderCampos("fiscal")}
                  </SecaoNfe>
                  <SecaoNfe titulo="Observações e classificação">
                    {renderCampos("obs")}
                  </SecaoNfe>
                </>
              )}
              {tabNFe === "origem" && (
                <>
                  <SecaoNfe
                    titulo="Origem da operação"
                    descricao={
                      contratoSelecionado
                        ? `Contrato ${contratoSelecionado.numero ?? ""}${fVenda.romaneio_numero ? ` · Romaneio ${fVenda.romaneio_numero}` : fVenda.faturamento_direto ? " · Faturamento sem romaneio" : ""}`
                        : "Nota avulsa, sem vínculo obrigatório com contrato."
                    }
                  >
                    {renderCampos("pontualidade")}
                  </SecaoNfe>
                  <SecaoNfe titulo="Locais de retirada e entrega">
                    {renderCampos("retirada")}
                  </SecaoNfe>
                </>
              )}
            </EditorNfe>
          )}

          {/* ── PASSO 4: Conclusão — NF vinculada (Venda a Ordem / Entrega Futura) ── */}
          {passo === "nf_vinculada" && nfEmitida && (
            <div data-arato-statistic="action" style={{ background:"var(--bg-card)", borderRadius:14, width:640, display:"flex", flexDirection:"column", boxShadow:"0 4px 20px rgba(11,45,80,0.10)", overflow:"hidden" }}>
              <div data-arato-statistic="display" style={{ padding:"24px 28px 18px", borderBottom:"0.5px solid var(--border-table)" }}>
                <div style={{ display:"flex", alignItems:"center", gap:12, marginBottom:6 }}>
                  <div data-arato-statistic="display" style={{ width:40, height:40, borderRadius:20, background:"#D5F0E4", display:"flex", alignItems:"center", justifyContent:"center", fontSize:20 }}>✅</div>
                  <div>
                    <div style={{ fontSize:16, fontWeight:700, color:"var(--text-1)" }}>NF-e {nfEmitida.numero} emitida com sucesso</div>
                    <div style={{ fontSize:12, color:"#666" }}>CFOP {nfEmitida.cfop}</div>
                  </div>
                </div>

                {nfEmitida.venda_a_ordem && (
                  <div style={{ background:"#F2F2F2", border:"0.5px solid #93C5FD", borderRadius:10, padding:"14px 16px", marginTop:12 }}>
                    <div style={{ fontSize:13, fontWeight:700, color:"#1E40AF", marginBottom:8 }}>🔄 Próximo passo — Venda a Ordem</div>
                    <p style={{ margin:"0 0 10px", fontSize:12, color:"#1E40AF", lineHeight:1.6 }}>
                      A NF simbólica <strong>6.101</strong> foi emitida para o comprador original. Agora você precisa emitir a <strong>NF de remessa física 6.923</strong> que acompanhará o transporte para o destinatário final.
                    </p>
                    <div style={{ background:"white", border:"0.5px solid #BFDBFE", borderRadius:8, padding:"10px 14px", fontSize:11, fontFamily:"monospace", wordBreak:"break-all", color:"#1E3A8A" }}>
                      <div style={{ fontSize:10, color:"#64748B", marginBottom:4, fontFamily:"sans-serif" }}>Chave da NF 6.101 — copie para a aba Referências e observações da próxima NF:</div>
                      {nfEmitida.chave ?? "— (chave disponível após autorização SEFAZ) —"}
                    </div>
                    <div style={{ fontSize:11, color:"#64748B", marginTop:8 }}>
                      Na NF 6.923: selecione CFOP 6.923 · informe o destinatário final · cole a chave acima na aba Referências e observações como NFref obrigatória.
                    </div>
                  </div>
                )}

                {nfEmitida.entrega_futura && (
                  <div style={{ background:"#FBF3E0", border:"0.5px solid #C9921B50", borderRadius:10, padding:"14px 16px", marginTop:12 }}>
                    <div style={{ fontSize:13, fontWeight:700, color:"#7A5A12", marginBottom:8 }}>📦 Próximo passo — Entrega Futura</div>
                    <p style={{ margin:"0 0 10px", fontSize:12, color:"#7A5A12", lineHeight:1.6 }}>
                      A NF simbólica <strong>6.117</strong> foi emitida na contratação. Quando ocorrer a remessa física dos grãos, emita a <strong>NF 6.101</strong> referenciando esta nota.
                    </p>
                    <div style={{ background:"white", border:"0.5px solid #FDE68A", borderRadius:8, padding:"10px 14px", fontSize:11, fontFamily:"monospace", wordBreak:"break-all", color:"#78350F" }}>
                      <div style={{ fontSize:10, color:"#64748B", marginBottom:4, fontFamily:"sans-serif" }}>Chave da NF 6.117 — copie para a aba Referências e observações da NF de saída física:</div>
                      {nfEmitida.chave ?? "— (chave disponível após autorização SEFAZ) —"}
                    </div>
                    <div style={{ fontSize:11, color:"#64748B", marginTop:8 }}>
                      Na NF 6.101 de saída física: selecione CFOP 6.101 · cole a chave acima na aba Referências e observações como NFref obrigatória.
                    </div>
                  </div>
                )}
              </div>

              <div style={{ padding:"14px 24px", display:"flex", gap:10, justifyContent:"flex-end" }}>
                {nfEmitida.venda_a_ordem && (
                  <OperationalButton data-arato-button="primary"
                    style={{ ...btnV, background:"#2A2A2A" }}
                    onClick={() => {
                      setFVenda({ ...FVENDA_INICIAL, cfop:"6.923", nf_ref_chave: nfEmitida.chave ?? "", nf_ref_numero: nfEmitida.numero });
                      setPasso("form");
                      setNfEmitida(null);
                    }}>
                    Emitir NF 6.923 (remessa física) →
                  </OperationalButton>
                )}
                {nfEmitida.entrega_futura && (
                  <OperationalButton data-arato-button="primary"
                    style={{ ...btnV, background:"#C9921B" }}
                    onClick={() => {
                      setFVenda({ ...FVENDA_INICIAL, cfop:"6.101", nf_ref_chave: nfEmitida.chave ?? "", nf_ref_numero: nfEmitida.numero });
                      setPasso("form");
                      setNfEmitida(null);
                    }}>
                    Emitir NF 6.101 (saída física) →
                  </OperationalButton>
                )}
                <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalAberto(false); setNfEmitida(null); }}>Concluir</OperationalButton>
              </div>
            </div>
          )}
        </div>
      )}

    </div>
  );
}

export default function Faturamento() {
  return (
    <Suspense fallback={null}>
      <FaturamentoInner />
    </Suspense>
  );
}
