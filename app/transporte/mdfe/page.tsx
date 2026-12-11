"use client";
import EmissoesConferencia from "../../../components/fiscal/EmissoesConferencia";
import { hojeLocal } from "../../../lib/data-local";
import { fazendaDaEmpresa } from "../../../lib/fazenda-de";
import { emitenteUnicoDasNfes } from "../../../lib/mdfe/emitente-pf";
import { OperationalButton, OperationalGrid } from "../../../components/OperationalUI";
import SelectField from "../../../components/SelectField";
import InputData from "../../../components/InputData";
import { confirmarAcao } from "../../../components/ConfirmarAcao";
import { ciotExigido } from "../../../lib/mdfe/ciot-regra";
import { emitenteCiot } from "../../../lib/antt/contexto";
import { useState, useEffect, useCallback, useRef, Suspense } from "react";
import { comJanelaEspelho, mostrarHtmlEspelho, validarEspelho, type JanelaEspelho } from "../../../lib/fiscal/espelho-cliente";
import { useSearchParams } from "next/navigation";
import TopNav from "../../../components/TopNav";
import SeletorConjunto from "../../../components/transporte/SeletorConjunto";
import InputMonetario from "../../../components/InputMonetario";
import { useAuth } from "../../../components/AuthProvider";
import { supabase } from "../../../lib/supabase";
import PlanoGate from "../../../components/PlanoGate";
import { TIPOS_CARGA, type ProdutoMDFe } from "../../../lib/mdfe/produto";
import { registrarConjuntoDigitado } from "../../../lib/transporte/conjunto-digitado";
import CampoMotorista from "../../../components/transporte/CampoMotorista";
import { placaLimpa, faltasVeiculoManual, type VeiculoManual } from "../../../lib/transporte/conjuntos";

const produtoVazio = (): ProdutoMDFe => ({ descricao: "", tipo_carga: "", ncm: "", cep_carregamento: "", cep_descarregamento: "" });

// ─────────────────────────────────────────────────────────────
// Estilos base
// ─────────────────────────────────────────────────────────────
const inp: React.CSSProperties = { width: "100%", padding: "8px 10px", border: "0.5px solid var(--border-table)", borderRadius: 8, fontSize: 13, color: "var(--text-1)", background: "var(--bg-card)", boxSizing: "border-box", outline: "none" };
const lbl: React.CSSProperties = { fontSize: 11, color: "var(--text-2)", marginBottom: 4, display: "block" };
const btnV: React.CSSProperties = { padding: "8px 20px", background: "#111111", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, cursor: "pointer", fontSize: 13 };
const btnR: React.CSSProperties = { padding: "8px 18px", border: "0.5px solid var(--border-table)", borderRadius: 8, background: "transparent", cursor: "pointer", fontSize: 13, color: "var(--text-1)" };
const divider: React.CSSProperties = { gridColumn: "1 / -1", borderTop: "0.5px solid var(--bg-tag)", paddingTop: 12, marginTop: 4, fontSize: 11, fontWeight: 700, color: "var(--text-3)", textTransform: "uppercase", letterSpacing: "0.05em" };

const fmtBRL = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmtData = (s?: string | null) => s ? new Date(s + "T12:00:00").toLocaleDateString("pt-BR") : "—";
const hoje = () => hojeLocal();

function badge(texto: string, bg = "#E8E8E8", color = "#0D0D0D") {
  return <span style={{ fontSize: 10, background: bg, color, padding: "2px 7px", borderRadius: 8, fontWeight: 600, whiteSpace: "nowrap" }}>{texto}</span>;
}

// ─────────────────────────────────────────────────────────────
// DAMDFE — Documento Auxiliar do MDF-e
// ─────────────────────────────────────────────────────────────
// Produtor pessoa física emite com CPF (carga própria); empresa com CNPJ
function docEmitenteDamdfe(doc: string): string {
  const d = (doc ?? "").replace(/\D/g, "");
  if (d.length === 11) return `CPF: ${d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4")}`;
  if (d.length === 14) return `CNPJ: ${d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")}`;
  return `CNPJ: ${doc || "—"}`;
}

function imprimirDamdfe(m: Mdfe, emitenteCnpj: string, emitentNome: string, placasReboque: string[] = [], espelho?: JanelaEspelho) {
  const chave44 = (m.chave_acesso ?? "").replace(/\D/g, "");
  const chaveBlocks = chave44 ? chave44.replace(/(.{4})/g, "$1 ").trim() : "— aguardando autorização SEFAZ —";
  const numFmt = m.numero_mdfe.padStart(9, "0").replace(/(\d{3})(\d{3})(\d{3})/, "$1.$2.$3");
  const dataFmt = m.data_emissao ? new Date(m.data_emissao + "T12:00:00").toLocaleDateString("pt-BR") : "—";
  const percurso = [m.uf_inicio, ...(m.percurso_ufs ?? []), m.uf_fim].join(" → ");
  const pesoTon = ((m.peso_total_kg ?? 0) / 1000).toFixed(3).replace(".", ",");
  const statusLabel = m.status === "autorizado" ? "AUTORIZADO" : m.status === "encerrado" ? "ENCERRADO" : m.status.toUpperCase();
  const docs = Array.isArray(m.documentos) ? m.documentos : [];

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<title>DAMDFE MDF-e ${numFmt} — Série ${m.serie}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Arial, sans-serif; font-size: 8pt; color: #000; background: #fff; }
  @page { size: A4 portrait; margin: 8mm; }
  @media print { body { margin: 0; } }
  .page { width: 100%; }
  .box { border: 0.5pt solid #000; padding: 4px 6px; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0; }
  .grid3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 0; }
  .grid4 { display: grid; grid-template-columns: 1fr 1fr 1fr 1fr; gap: 0; }
  .section { border: 0.5pt solid #000; margin-bottom: 0; }
  .section + .section { border-top: none; }
  .section-title { background: #e0e0e0; font-weight: bold; font-size: 7pt; padding: 2px 4px; text-transform: uppercase; letter-spacing: 0.04em; }
  .field { padding: 3px 4px; border-right: 0.5pt solid #000; }
  .field:last-child { border-right: none; }
  .label { font-size: 6.5pt; color: #555; display: block; }
  .value { font-size: 8.5pt; font-weight: 700; }
  .chave { font-family: monospace; font-size: 8pt; letter-spacing: 0.08em; text-align: center; padding: 4px; }
  .header-title { text-align: center; font-size: 12pt; font-weight: 900; }
  .header-sub { text-align: center; font-size: 7pt; }
  .status-badge { display: inline-block; padding: 2px 10px; border: 1.5pt solid #000; font-size: 9pt; font-weight: 900; }
  .doc-row { display: grid; grid-template-columns: 40px 1fr 100px; border-top: 0.5pt solid #ccc; padding: 2px 4px; }
  .doc-header { display: grid; grid-template-columns: 40px 1fr 100px; padding: 2px 4px; font-size: 6.5pt; font-weight: 700; text-transform: uppercase; background: #f0f0f0; }
  .warn { color: #cc0000; font-size: 7pt; font-weight: 700; text-align: center; margin-top: 4px; }
  .barcode-area { text-align: center; padding: 6px 4px 2px; }
  svg#barcode { display: block; margin: 0 auto; }
</style>
</head>
<body>
<div class="page">

  <!-- Cabeçalho -->
  <div style="display:grid;grid-template-columns:1fr auto 180px;border:0.5pt solid #000;margin-bottom:0">
    <div style="padding:6px 8px;border-right:0.5pt solid #000">
      <div style="font-size:7pt;color:#555">EMITENTE</div>
      <div style="font-size:10pt;font-weight:900;line-height:1.2">${emitentNome || "—"}</div>
      <div style="font-size:7pt;margin-top:2px">${docEmitenteDamdfe(emitenteCnpj)}</div>
    </div>
    <div style="padding:6px 12px;text-align:center;border-right:0.5pt solid #000">
      <div class="header-title">DAMDFE</div>
      <div class="header-sub">DOCUMENTO AUXILIAR DO</div>
      <div class="header-sub">MANIFESTO ELETRÔNICO DE</div>
      <div class="header-sub">DOCUMENTOS FISCAIS</div>
      <div style="margin-top:4px;font-size:8pt">MODELO <b>58</b> · SÉRIE <b>${m.serie}</b> · Nº <b>${numFmt}</b></div>
      <div style="font-size:7pt">Emissão: ${dataFmt}</div>
    </div>
    <div style="padding:6px 8px;text-align:center">
      <div style="font-size:7pt;color:#555;margin-bottom:4px">STATUS</div>
      <div class="status-badge">${statusLabel}</div>
    </div>
  </div>

  <!-- Chave de acesso -->
  <div class="section">
    <div class="section-title">CHAVE DE ACESSO</div>
    <div class="chave">${chaveBlocks}</div>
    ${!chave44 ? `<div class="warn">⚠ MDF-e ainda não autorizado pela SEFAZ</div>` : ""}
    <div class="barcode-area">
      <svg id="barcode"></svg>
    </div>
  </div>

  <!-- Percurso -->
  <div class="section" style="display:grid;grid-template-columns:1fr 1fr 1fr 1fr;border-top:none">
    <div class="field">
      <span class="label">UF INÍCIO</span>
      <span class="value">${m.uf_inicio}</span>
    </div>
    <div class="field">
      <span class="label">MUNICÍPIO INÍCIO</span>
      <span class="value">${m.municipio_inicio || "—"}</span>
    </div>
    <div class="field">
      <span class="label">UF FIM</span>
      <span class="value">${m.uf_fim}</span>
    </div>
    <div class="field" style="border-right:none">
      <span class="label">PERCURSO</span>
      <span class="value">${percurso}</span>
    </div>
  </div>

  <!-- Veículo e Motorista -->
  <div class="section" style="display:grid;grid-template-columns:120px 1fr 180px 180px;border-top:none">
    <div class="field">
      <span class="label">PLACA DO VEÍCULO</span>
      <span class="value">${m.veiculo_placa || "—"}${placasReboque.length ? `<br><span style="font-size:9px">Reboque: ${placasReboque.join(", ")}</span>` : ""}</span>
    </div>
    <div class="field">
      <span class="label">TIPO DO VEÍCULO</span>
      <span class="value">${m.veiculo_tipo || "—"}</span>
    </div>
    <div class="field">
      <span class="label">MOTORISTA</span>
      <span class="value">${m.motorista_nome || "—"}</span>
    </div>
    <div class="field" style="border-right:none">
      <span class="label">CPF DO MOTORISTA</span>
      <span class="value">${m.motorista_cpf || "—"}</span>
    </div>
  </div>

  <!-- Carga -->
  <div class="section" style="display:grid;grid-template-columns:1fr 1fr 1fr;border-top:none">
    <div class="field">
      <span class="label">PESO TOTAL DA CARGA (t)</span>
      <span class="value">${pesoTon}</span>
    </div>
    <div class="field">
      <span class="label">VALOR TOTAL DA CARGA</span>
      <span class="value">${m.valor_total_carga ? fmtBRL(m.valor_total_carga) : "—"}</span>
    </div>
    <div class="field" style="border-right:none">
      <span class="label">TOTAL DE DOCUMENTOS</span>
      <span class="value">${docs.length}</span>
    </div>
  </div>

  <!-- Documentos -->
  <div class="section" style="border-top:none">
    <div class="section-title">DOCUMENTOS FISCAIS VINCULADOS</div>
    <div class="doc-header">
      <span>TIPO</span>
      <span>CHAVE DE ACESSO</span>
      <span>Nº</span>
    </div>
    ${docs.map(d => `
    <div class="doc-row">
      <span style="font-weight:700">${(d.tipo ?? "").toUpperCase()}</span>
      <span style="font-family:monospace;font-size:7pt">${(d.chave ?? "").replace(/(.{4})/g, "$1 ").trim()}</span>
      <span>${d.numero ?? "—"}</span>
    </div>`).join("")}
    ${docs.length === 0 ? `<div style="padding:6px;text-align:center;color:#888;font-size:7pt">Nenhum documento vinculado</div>` : ""}
  </div>

  <!-- CIOT: sempre impresso (no DAMDFE oficial o campo existe mesmo vazio) -->
  <div class="section" style="border-top:none">
    <div class="section-title">CIOT — Código Identificador da Operação de Transporte</div>
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr">
      <div class="field"><span class="label">CÓDIGO CIOT</span><span class="value" style="font-size:${m.ciot ? "11pt" : "9pt"};letter-spacing:${m.ciot ? "0.1em" : "0"}">${m.ciot ?? "Não informado / não exigido"}</span></div>
      <div class="field"><span class="label">CÓDIGO VERIFICADOR</span><span class="value">${m.ciot_codigo_verificador ?? "—"}</span></div>
      <div class="field" style="border-right:none"><span class="label">PROTOCOLO ANTT</span><span class="value">${m.ciot_protocolo ?? "—"}</span></div>
    </div>
  </div>

  ${m.observacao ? `
  <div class="section" style="border-top:none">
    <div class="section-title">OBSERVAÇÕES</div>
    <div style="padding:4px 6px;font-size:7.5pt">${m.observacao}</div>
  </div>` : ""}

  ${m.status === "encerrado" && m.data_encerramento ? `
  <div class="section" style="border-top:none">
    <div class="section-title">ENCERRAMENTO</div>
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr">
      <div class="field"><span class="label">DATA</span><span class="value">${fmtData(m.data_encerramento)}</span></div>
      <div class="field"><span class="label">MUNICÍPIO</span><span class="value">${m.municipio_encerramento ?? "—"}</span></div>
      <div class="field" style="border-right:none"><span class="label">UF</span><span class="value">${m.uf_encerramento ?? "—"}</span></div>
    </div>
  </div>` : ""}

</div>

<script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"></script>
<script>
  if ("${chave44}".length === 44) {
    try { JsBarcode("#barcode","${chave44}",{format:"CODE128",width:1.2,height:35,displayValue:false,margin:0}); } catch(e){}
  }
  window.onload = function() { window.print(); };
</script>
</body>
</html>`;

  // Espelho (antes de transmitir): mesma impressão, marcada como sem valor fiscal, na janela aberta no clique
  if (espelho) { mostrarHtmlEspelho(html, espelho); return; }
  const win = window.open("", "_blank");
  if (win) { win.document.write(html); win.document.close(); }
}

// ─────────────────────────────────────────────────────────────
// Tipos
// ─────────────────────────────────────────────────────────────
type StatusMdfe = "rascunho" | "autorizado" | "encerrado" | "cancelado";

interface DocVinculado {
  tipo: "cte" | "nfe";
  chave: string;
  numero?: string;
  emitente?: string;
  // NF-e sem CT-e: município de descarga informado à mão (a emissão usa o XML da nota quando ela é do Arato)
  descarga_nome?: string | null;
  descarga_ibge?: string | null;
}

interface Mdfe {
  id: string;
  fazenda_id: string;
  numero_mdfe: string;
  serie: string;
  chave_acesso?: string | null;
  data_emissao: string;
  uf_inicio: string;
  municipio_inicio: string;
  ibge_inicio?: string | null;
  uf_fim: string;
  percurso_ufs?: string[] | null;    // UFs intermediárias
  veiculo_id?: string | null;
  conjunto_id?: string | null;      // conjunto (cavalo + implementos) escolhido — Seção 363
  implemento_ids?: string[] | null; // carretas desta viagem (vão como veicReboque)
  veiculo_placa: string;
  veiculo_tipo?: string | null;
  motorista_id?: string | null;
  motorista_nome: string;
  motorista_cpf?: string | null;
  documentos: DocVinculado[];
  peso_total_kg?: number | null;
  valor_total_carga?: number | null;
  produto_predominante?: ProdutoMDFe | null;
  status: StatusMdfe;
  data_encerramento?: string | null;
  municipio_encerramento?: string | null;
  uf_encerramento?: string | null;
  observacao?: string | null;
  ciot?: string | null;
  ciot_codigo_verificador?: string | null;
  ciot_protocolo?: string | null;
  seguradora_nome?: string | null;
  seguradora_cnpj?: string | null;
  apolice_numero?: string | null;
  averbacao_numero?: string | null;
  pag_pix?: string | null; pag_cod_banco?: string | null; pag_agencia?: string | null;
  emitente_id?: string | null; emitente_cnpj?: string | null; emitente_razao_social?: string | null;
  protocolo_autorizacao?: string | null;
  xml_url?: string | null;
  created_at?: string;
}

interface CteMin {
  id: string; numero_cte: string; serie: string; chave_acesso?: string | null;
  remetente_nome: string; destinatario_nome: string; valor_frete: number; status: string;
  veiculo_id?: string | null; veiculo_placa?: string | null; conjunto_id?: string | null; implemento_ids?: string[] | null;
  motorista_id?: string | null; motorista_nome?: string | null; motorista_cpf?: string | null;
  peso_bruto_kg?: number | null; valor_mercadoria?: number | null;
  municipio_origem?: string | null; uf_origem?: string | null; ibge_origem?: string | null;
  nfe_chave?: string | null;
  ciot?: string | null; ciot_codigo_verificador?: string | null; ciot_protocolo?: string | null;
  ibge_destino?: string | null;
  tomador_tipo?: string | null; remetente_cnpj?: string | null; destinatario_cnpj?: string | null;
  emitente_cnpj?: string | null; remetente_id?: string | null; destinatario_id?: string | null;
  municipio_destino?: string | null; uf_destino?: string | null;
  produto_descricao?: string | null; ncm?: string | null; unidade?: string | null;
}
interface VeiculoMin { id: string; placa: string; tipo?: string; rntrc?: string; num_eixos?: number; proprietario_tipo?: string | null; categoria?: "cavalo" | "implemento" | null; tipo_carroceria?: string | null; ativo?: boolean | null; }
interface MotoristaMin { id: string; nome: string; cpf?: string; tipo?: string; rntrc?: string; }

const STATUS_META: Record<StatusMdfe, { label: string; bg: string; cl: string }> = {
  rascunho:   { label: "Rascunho",   bg: "#FBF3E0", cl: "#7B4A00" },
  autorizado: { label: "Autorizado", bg: "#E8E8E8", cl: "#0D0D0D" },
  encerrado:  { label: "Encerrado",  bg: "#E8F5E9", cl: "#1A6B3C" },
  cancelado:  { label: "Cancelado",  bg: "#FCEBEB", cl: "#791F1F" },
};

const UFS = ["AC","AL","AM","AP","BA","CE","DF","ES","GO","MA","MG","MS","MT","PA","PB","PE","PI","PR","RJ","RN","RO","RR","RS","SC","SE","SP","TO"];

// Busca o Código IBGE do Município de Início — necessário pra montar o MDF-e de verdade
// (infMunCarrega no XML). Mesmo padrão já usado no CT-e: lista estática das cidades mais comuns
// do MT agro, com fallback pra API oficial do IBGE pra qualquer outra cidade do Brasil.
async function buscarIbgeMdfe(cidade: string, uf: string): Promise<string> {
  const IBGE_MT: Record<string, string> = {
    "nova mutum": "5106224", "lucas do rio verde": "5105259", "sorriso": "5107925",
    "sinop": "5107909", "cuiabá": "5103403", "campo verde": "5102637",
    "rondonópolis": "5107602", "primavera do leste": "5106208", "tapurah": "5108006",
    "ipiranga do norte": "5104526", "campo novo do parecis": "5102637",
    "diamantino": "5103502", "tangará da serra": "5107958", "alta floresta": "5100250",
    "colíder": "5103205", "matupá": "5105606", "guarantã do norte": "5104104",
    "juara": "5105101", "juína": "5105150", "vila rica": "5108600", "nobres": "5105903",
  };
  const chave = cidade.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const ibgeMt = Object.entries(IBGE_MT).find(([k]) => k.normalize("NFD").replace(/[̀-ͯ]/g, "") === chave);
  if (ibgeMt) return ibgeMt[1];
  try {
    const r = await fetch(`https://servicodados.ibge.gov.br/api/v1/localidades/estados/${uf}/municipios`);
    if (r.ok) {
      const lista = await r.json() as { id: number; nome: string }[];
      const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
      const achado = lista.find(m => norm(m.nome) === chave);
      if (achado) return String(achado.id);
    }
  } catch { /* ignora falha de rede */ }
  return "";
}

// ─────────────────────────────────────────────────────────────
// Componente
// ─────────────────────────────────────────────────────────────
function MdfePageInner() {
  const { fazendaId, fazendaIds, contaId, podeAcessarPlano } = useAuth();
  const searchParams = useSearchParams();
  const prefillCteApplied = useRef(false);

  const [mdfes,     setMdfes]     = useState<Mdfe[]>([]);
  const [ctes,      setCtes]      = useState<CteMin[]>([]);
  const [veiculos,  setVeiculos]  = useState<VeiculoMin[]>([]);
  const [motoristas,setMotoristas]= useState<MotoristaMin[]>([]);
  // Motorista do MDF-e: pelo cadastro escolhido; senão pelo nome ou CPF que vieram do CT-e (digitado livre ou cadastrado em
  // outra fazenda); por último o nome/CPF do próprio formulário. Sem isso o CIOT dizia "sem CPF" com o CPF na tela.
  const resolverMotorista = (f: { motorista_id?: string | null; motorista_nome?: string | null; motorista_cpf?: string | null }): MotoristaMin | undefined => {
    const dig = (v?: string | null) => (v ?? "").replace(/\D/g, "");
    const nome = (f.motorista_nome ?? "").trim().toUpperCase();
    return motoristas.find(m => m.id === f.motorista_id)
      ?? (dig(f.motorista_cpf) ? motoristas.find(m => dig(m.cpf) === dig(f.motorista_cpf)) : undefined)
      ?? (nome ? motoristas.find(m => m.nome.trim().toUpperCase() === nome) : undefined)
      ?? (dig(f.motorista_cpf) ? { id: "", nome: f.motorista_nome ?? "", cpf: dig(f.motorista_cpf) } : undefined);
  };
  // Placas das carretas que o MDF-e levou (foto da viagem, gravada em implemento_ids).
  const placasReboque = (m: Mdfe) => (m.implemento_ids ?? []).map(id => veiculos.find(v => v.id === id)?.placa).filter((p): p is string => !!p);
  const [empresaCpfCnpj, setEmpresaCpfCnpj] = useState("");
  const [empresaNome,    setEmpresaNome]    = useState("");
  // Empresas transportadoras da conta — seletor "Emitente do MDF-e" (antes o sistema usava sempre a
  // primeira empresa cadastrada, e o DAMDFE saía com a razão social errada — achado 25/09/2026).
  type EmpTransp = { id: string; cpf_cnpj: string; razao_social?: string | null; nome?: string | null };
  const [empresasTransp, setEmpresasTransp] = useState<EmpTransp[]>([]);
  // Produtores pessoa física (um por CPF) — emitem o MDF-e da própria carga. No seletor o valor é "pf:<cpf>"
  // (mdfes.emitente_id só aceita empresa: para o produtor grava emitente_cnpj = CPF e emitente_id vazio).
  const [produtoresPf, setProdutoresPf] = useState<EmpTransp[]>([]);
  const [docsComMdfe, setDocsComMdfe]   = useState<Set<string>>(new Set());
  const emitentesSel = [...empresasTransp, ...produtoresPf];
  const [mdfeConfig,     setMdfeConfig]     = useState<Record<string, string>>({});

  // Filtros
  const [filtroStatus, setFiltroStatus] = useState("");

  // Modal emissão
  const [modal, setModal]       = useState(false);
  const [mdfeEdit, setMdfeEdit] = useState<Mdfe | null>(null);
  const [saving, setSaving]     = useState(false);
  const [err, setErr]           = useState("");
  const [proximoNr, setProximoNr] = useState("1");
  const [autorizando, setAutorizando] = useState<string | null>(null);

  const FORM_VAZIO = () => ({
    numero_mdfe: proximoNr, serie: mdfeConfig.serie_mdfe || "1", data_emissao: hoje(),
    uf_inicio: mdfeConfig.uf_ini || "MT", municipio_inicio: "", ibge_inicio: "",
    uf_fim: mdfeConfig.uf_fim || "MT",
    descarga_nome: "", descarga_ibge: "",
    percurso_ufs: [] as string[],
    veiculo_id: "", conjunto_id: null as string | null, implemento_ids: [] as string[],
    veiculo_manual: null as VeiculoManual | null,   // conjunto digitado sem cadastro (Seção 384)
    motorista_id: "", motorista_nome: "", motorista_cpf: "",
    peso_total_kg: 0, valor_total_carga: 0,
    produto_predominante: produtoVazio(),
    observacao: "",
    // Documentos vinculados
    cte_ids: [] as string[],
    nfe_chaves: [""],   // lista de chaves manuais
    // Seguro da Carga (RCTR-C) — em branco = usa o cadastro de Parâmetros → MDF-e do emitente
    seguradora_nome: "", seguradora_cnpj: "", apolice_numero: "", averbacao_numero: "",
    // Pagamento do frete (infPag) — em branco = usa Parâmetros → MDF-e da transportadora
    pag_pix: "", pag_cod_banco: "", pag_agencia: "",
    emitente_id: "",
  });
  const [abaModal, setAbaModal] = useState<"dados" | "seguro">("dados");
  const [form, setForm] = useState(FORM_VAZIO());

  // CIOT
  const [ciotForm, setCiotForm] = useState({
    valor_frete: "", data_fim: "", cep_origem: "", cep_destino: "",
    ibge_origem: "", ibge_destino: "", distancia_km: "",
    peso_ton: "", natureza: "2101", tipo_pagamento: "6", chave_pix: "", implementos: "",
  });
  const [ciotGerado,   setCiotGerado]   = useState<{ id: string; cv: string; protocolo: string } | null>(null);
  const [gerandoCiot,  setGerandoCiot]  = useState(false);
  const [ciotManual, setCiotManual] = useState({ codigo: "", cv: "" });
  const [ciotReservado, setCiotReservado] = useState("");
  const [ciotSemImpl, setCiotSemImpl] = useState(false);
  // Sem carretas no CT-e nem no MDF-e: usa o conjunto ativo cadastrado para o cavalo
  useEffect(() => {
    if (!form.veiculo_id || form.implemento_ids?.length || ciotForm.implementos.trim()) return;
    supabase.from("conjuntos_veiculos").select("implemento_ids").eq("cavalo_id", form.veiculo_id).eq("ativo", true).order("updated_at", { ascending: false }).limit(1)
      .then(({ data }) => {
        const ids = ((data?.[0]?.implemento_ids ?? []) as string[]);
        const placas = ids.map(i => veiculos.find(v => v.id === i)?.placa ?? "").filter(Boolean).join(", ");
        if (placas) setCiotForm(c => c.implementos.trim() ? c : { ...c, implementos: placas });
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.veiculo_id, veiculos]);

  // MDF-e aberto do CT-e ou de rascunho já com o conjunto escolhido: as placas das carretas vêm dele (antes só ao trocar o veículo)
  useEffect(() => {
    if (ciotForm.implementos.trim() || !form.implemento_ids?.length) return;
    const placas = form.implemento_ids.map(id => veiculos.find(v => v.id === id)?.placa ?? "").filter(Boolean).join(", ");
    if (placas) setCiotForm(c => ({ ...c, implementos: placas }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.implemento_ids, veiculos]);
  const [ciotErro,     setCiotErro]     = useState("");

  // Modal encerramento
  const [modalEnc, setModalEnc] = useState<Mdfe | null>(null);
  const [encForm, setEncForm]   = useState({ data_encerramento: hoje(), municipio_encerramento: "", uf_encerramento: "MT" });
  const [encSaving, setEncSaving] = useState(false);

  // ── Carregar ─────────────────────────────────────────────
  const carregar = useCallback(async () => {
    if (!fazendaId) return;
    const [{ data: md }, { data: cd }, { data: vd }, { data: mot }] = await Promise.all([
      supabase.from("mdfes").select("*").in("fazenda_id", fazendaIds).order("data_emissao", { ascending: false }),
      supabase.from("ctes").select("id, numero_cte, serie, chave_acesso, remetente_nome, destinatario_nome, valor_frete, status, veiculo_id, veiculo_placa, motorista_id, motorista_nome, motorista_cpf, peso_bruto_kg, valor_mercadoria, municipio_origem, uf_origem, ibge_origem, nfe_chave, emitente_cnpj, remetente_id, destinatario_id, municipio_destino, uf_destino, produto_descricao, ncm, unidade, ciot, ciot_codigo_verificador, ciot_protocolo, ibge_destino, tomador_tipo, remetente_cnpj, destinatario_cnpj, remetente_ie, destinatario_ie, conjunto_id, implemento_ids").in("fazenda_id", fazendaIds).eq("status", "autorizado"),
      // "num_eixos" nunca existiu na tabela veiculos (achado real: a coluna não existe no banco) —
      // pedir ela na consulta fazia o SELECT inteiro falhar com erro 42703, e a lista de Veículos
      // vinha sempre vazia (Motorista funcionava normal porque sua consulta não tinha esse erro).
      // "*": categoria/num_eixos/carroceria (Seção 363) sem quebrar a lista se a migration ainda não rodou.
      supabase.from("veiculos").select("*").in("fazenda_id", fazendaIds).eq("ativo", true),
      // Motoristas do cliente todo (conta) — cadastrados em qualquer fazenda dele
      supabase.from("motoristas").select("id, nome, cpf, tipo, rntrc").or([...(contaId ? [`conta_id.eq.${contaId}`] : []), `fazenda_id.in.(${fazendaIds.join(",")})`].join(",")).eq("ativo", true),
    ]);
    const raw = md ?? [];
    // documentos pode vir como JSON string do banco
    const parsed = raw.map((m: Mdfe & { documentos: unknown }) => ({
      ...m,
      documentos: typeof m.documentos === "string" ? JSON.parse(m.documentos) : (m.documentos ?? []),
    }));
    setMdfes(parsed);
    setCtes(cd ?? []);
    // Conjunto de cada CT-e (Seção 363), à parte: sem a migration a consulta falha e a lista de CT-e continua igual.
    if (cd?.length) {
      const { data: cj } = await supabase.from("ctes").select("id, conjunto_id, implemento_ids").in("id", cd.map((c: CteMin) => c.id));
      if (cj) setCtes((cd as CteMin[]).map(c => ({ ...c, ...(cj.find(x => x.id === c.id) ?? {}) })));
    }
    setVeiculos(vd ?? []);
    setMotoristas(mot ?? []);

    const maxLocal = raw.length > 0 ? Math.max(...raw.map((m: Mdfe) => parseInt(m.numero_mdfe) || 0)) : 0;

    // cpf_cnpj do contratante (primeira empresa ativa da conta) + parâmetros salvos em
    // Parâmetros → MDF-e (série, próximo número, UFs padrão) pra esse emitente — sem isso a
    // tela nunca lia o que foi configurado lá e sempre sugeria série "1" e o próprio contador
    // interno (baseado só nos MDF-e já criados aqui), ignorando o número real combinado.
    const { data: empsT } = await supabase.from("empresas").select("id, cpf_cnpj, razao_social, nome, finalidades")
      .in("fazenda_id", fazendaIds);
    const transp = ((empsT ?? []) as (EmpTransp & { finalidades?: string[] | null })[]).filter(e => (e.finalidades ?? []).includes("transportadora"));
    setEmpresasTransp(transp.length ? transp : ((empsT ?? []) as EmpTransp[]));
    const [prodRes, cfgMdfe] = await Promise.all([
      contaId ? fetch(`/api/produtores/listar?conta_id=${contaId}`).then(r => r.ok ? r.json() : { produtores: [] }).catch(() => ({ produtores: [] })) : Promise.resolve({ produtores: [] }),
      supabase.from("configuracoes_modulo").select("modulo").in("fazenda_id", fazendaIds).like("modulo", "mdfe_emp_%"),
    ]);
    const porCpf = new Map<string, EmpTransp>();
    for (const p of ((prodRes.produtores ?? []) as { nome: string; cpf_cnpj?: string | null }[]).sort((a, b) => a.nome.length - b.nome.length)) {
      const cpf = (p.cpf_cnpj ?? "").replace(/\D/g, "");
      if (cpf.length === 11 && !porCpf.has(cpf)) porCpf.set(cpf, { id: `pf:${cpf}`, cpf_cnpj: cpf, nome: p.nome, razao_social: p.nome });
    }
    setProdutoresPf([...porCpf.values()]);
    setDocsComMdfe(new Set(((cfgMdfe.data ?? []) as { modulo: string }[]).map(r => r.modulo.replace("mdfe_emp_", ""))));
    const { data: emp } = await supabase.from("empresas").select("cpf_cnpj, razao_social, nome")
      .in("fazenda_id", fazendaIds).limit(1).single();
    if (emp?.cpf_cnpj) setEmpresaCpfCnpj(emp.cpf_cnpj);
    if (emp) setEmpresaNome(emp.razao_social ?? emp.nome ?? "");

    let numeroInicialConfig = 0;
    if (emp?.cpf_cnpj) {
      const digits = emp.cpf_cnpj.replace(/\D/g, "");
      const { data: cfgRows } = await supabase.from("configuracoes_modulo").select("config")
        .in("fazenda_id", fazendaIds).eq("modulo", `mdfe_emp_${digits}`);
      const cfg = (cfgRows ?? []).map(r => r.config as Record<string, string>).find(c => c?.serie_mdfe || c?.numero_inicial) ?? {};
      setMdfeConfig(cfg);
      numeroInicialConfig = parseInt(cfg.numero_inicial ?? "0") || 0;
    }

    setProximoNr(String(Math.max(maxLocal + 1, numeroInicialConfig)));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fazendaId, fazendaIds.join(",")]);

  useEffect(() => { carregar(); }, [carregar]);

  // ── Atalho "🚚 Emitir MDF-e" no CT-e — abre aqui já com o CT-e marcado, sem precisar
  // repetir a seleção manualmente. Pedido do dono 23/09/2026: emitir o MDF-e sem trocar de
  // tela depois de transmitir o CT-e. Espera `ctes` carregar antes de aplicar (mesmo padrão
  // do prefill NF-e→CT-e em app/transporte/cte/page.tsx).
  useEffect(() => {
    if (prefillCteApplied.current) return;
    if (!searchParams.get("from_cte")) return;
    const cteId = sessionStorage.getItem("mdfe_prefill_cte");
    if (!cteId) return;
    if (ctes.length === 0) return; // aguarda carregar() popular a lista
    const c = ctes.find(x => x.id === cteId);
    if (!c) return; // CT-e não achado ainda (pode ser query em andamento) — tenta de novo no próximo render
    prefillCteApplied.current = true;
    sessionStorage.removeItem("mdfe_prefill_cte");
    abrirNovo();
    toggleCte(cteId);
  }, [ctes, searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Atalho "Emitir MDF-e" na Expedição de Grãos — mesma ideia do from_cte acima,
  // só que a carga de expedição já tem a chave da NF-e (não um CT-e pra selecionar).
  // Corrige o antigo "MDF-e" da Expedição, que gerava uma chave local falsa sem
  // transmitir nada — agora a emissão real acontece só aqui, de verdade.
  const prefillCargaApplied = useRef(false);
  useEffect(() => {
    if (prefillCargaApplied.current) return;
    if (!searchParams.get("from_carga")) return;
    const chave = sessionStorage.getItem("mdfe_prefill_nfe_chave");
    if (!chave) return;
    prefillCargaApplied.current = true;
    sessionStorage.removeItem("mdfe_prefill_nfe_chave");
    abrirNovo();
    setForm(f => ({ ...f, nfe_chaves: [chave] }));
  }, [searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sem emitente escolhido e sem CT-e: se as NF-e da carga são todas de um produtor pessoa física com Parâmetros → MDF-e,
  // o emitente é ele (carga própria). O servidor aplica a mesma regra se o campo ficar em branco.
  const emitenteAutoPf = (() => {
    if (form.emitente_id || form.cte_ids.length) return "";
    const cpf = emitenteUnicoDasNfes(form.nfe_chaves.filter(c => c.trim()));
    if (cpf.length !== 11 || !docsComMdfe.has(cpf)) return "";
    return produtoresPf.find(p => p.cpf_cnpj === cpf)?.id ?? "";
  })();
  const emitenteEfetivo = form.emitente_id || emitenteAutoPf;

  // Série e nº do MDF-e herdados de Parâmetros → MDF-e do EMITENTE escolhido (mdfe_emp_<cnpj>).
  // Antes o formulário usava a configuração da primeira empresa e mostrava sempre série 1 /
  // nº 1. Só em MDF-e novo: rascunho já criado mantém o número dele.
  useEffect(() => {
    if (!modal || mdfeEdit || !emitenteEfetivo) return;
    const emp = emitentesSel.find(e => e.id === emitenteEfetivo);
    const digits = (emp?.cpf_cnpj ?? "").replace(/\D/g, "");
    if (!digits) return;
    let cancelado = false;
    supabase.from("configuracoes_modulo").select("config").in("fazenda_id", fazendaIds).eq("modulo", `mdfe_emp_${digits}`)
      .then(({ data }) => {
        if (cancelado) return;
        // Une as linhas do emitente (uma por fazenda): 1ª série preenchida e o MAIOR contador.
        const linhas = ((data ?? []) as { config: Record<string, string> }[]).map(r => r.config).filter(Boolean);
        const serie = linhas.map(c => c.serie_mdfe).find(Boolean);
        const numero = Math.max(0, ...linhas.map(c => parseInt(String(c.numero_inicial ?? "0")) || 0));
        if (!serie && !numero) return;
        setForm(f => ({
          ...f,
          serie: serie ? String(serie) : f.serie,
          numero_mdfe: numero > 0 ? String(numero) : f.numero_mdfe,
        }));
      });
    return () => { cancelado = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modal, mdfeEdit, emitenteEfetivo, empresasTransp.length, produtoresPf.length, fazendaIds]);


  // ── Abrir modal ──────────────────────────────────────────
  function resetCiot() {
    setCiotForm({ valor_frete: "", data_fim: "", cep_origem: "", cep_destino: "", ibge_origem: "", ibge_destino: "", distancia_km: "", peso_ton: "", natureza: "2101", tipo_pagamento: "6", chave_pix: "", implementos: "" });
    setCiotGerado(null); setCiotReservado(""); setCiotErro("");
  }

  function abrirNovo() {
    setMdfeEdit(null);
    setForm({ ...FORM_VAZIO(), numero_mdfe: proximoNr });
    setAbaModal("dados");
    setErr(""); resetCiot();
    setModal(true);
  }

  function abrirEditar(m: Mdfe) {
    setMdfeEdit(m);
    const cteIds = m.documentos.filter(d => d.tipo === "cte").map(d => {
      const c = ctes.find(c => c.chave_acesso === d.chave);
      return c?.id ?? "";
    }).filter(Boolean);
    const nfeChaves = m.documentos.filter(d => d.tipo === "nfe").map(d => d.chave);
    setForm({
      numero_mdfe: m.numero_mdfe, serie: m.serie, data_emissao: m.data_emissao,
      uf_inicio: m.uf_inicio, municipio_inicio: m.municipio_inicio, ibge_inicio: m.ibge_inicio ?? "",
      uf_fim: m.uf_fim,
      percurso_ufs: m.percurso_ufs ?? [],
      veiculo_id: m.veiculo_id ?? "", conjunto_id: m.conjunto_id ?? null, implemento_ids: m.implemento_ids ?? [],
      veiculo_manual: ((m as { veiculo_manual?: VeiculoManual | null }).veiculo_manual) ?? null,
      motorista_id: m.motorista_id ?? "",
      motorista_nome: m.motorista_nome ?? "", motorista_cpf: m.motorista_cpf ?? "",
      peso_total_kg: m.peso_total_kg ?? 0,
      valor_total_carga: m.valor_total_carga ?? 0,
      produto_predominante: { ...produtoVazio(), ...m.produto_predominante },
      observacao: m.observacao ?? "",
      cte_ids: cteIds,
      nfe_chaves: nfeChaves.length > 0 ? nfeChaves : [""],
      descarga_nome: m.documentos.find(d => d.tipo === "nfe" && d.descarga_ibge)?.descarga_nome ?? "",
      descarga_ibge: m.documentos.find(d => d.tipo === "nfe" && d.descarga_ibge)?.descarga_ibge ?? "",
      seguradora_nome: m.seguradora_nome ?? "", seguradora_cnpj: m.seguradora_cnpj ?? "",
      apolice_numero: m.apolice_numero ?? "", averbacao_numero: m.averbacao_numero ?? "",
      pag_pix: m.pag_pix ?? "", pag_cod_banco: m.pag_cod_banco ?? "", pag_agencia: m.pag_agencia ?? "",
      emitente_id: m.emitente_id ?? ((m.emitente_cnpj ?? "").replace(/\D/g, "").length === 11 ? `pf:${(m.emitente_cnpj ?? "").replace(/\D/g, "")}` : ""),
    });
    setAbaModal("dados");
    setErr(""); resetCiot();
    // MDF-e criado antes do preenchimento automático: completa CEPs (carga lotação) e seguro a
    // partir do primeiro CT-e vinculado — só preenche o que estiver vazio.
    if (cteIds[0]) enriquecerPeloCte(cteIds[0]);
    if (m.ciot) setCiotGerado({ id: m.ciot, cv: m.ciot_codigo_verificador ?? "", protocolo: m.ciot_protocolo ?? "" });
    setModal(true);
  }

  // ── Gerar CIOT via ANTT ──────────────────────────────────
  async function gerarCiot() {
    if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Gerar ciot)", perigo: false }))) return;
    const motorista = resolverMotorista(form);
    // Veículo do cadastro ou digitado sem cadastro
    const vm = form.veiculo_manual;
    const veiculo = veiculos.find(v => v.id === form.veiculo_id)
      ?? (vm && placaLimpa(vm.cavalo.placa).length === 7 ? { id: "", placa: placaLimpa(vm.cavalo.placa), num_eixos: null, rntrc: vm.cavalo.rntrc || null, proprietario_tipo: "terceiro" } as unknown as (typeof veiculos)[number] : undefined);
    // A transportadora selecionada no MDF-e tem prioridade sobre o CT-e e a empresa padrão.
    // O servidor resolve o ambiente nos parâmetros desse emitente, sem usar a config da primeira empresa.
    const cteSel = ctes.find(c => form.cte_ids.includes(c.id));
    const contratanteDoc = emitenteCiot(empresasTransp.find(e => e.id === form.emitente_id)?.cpf_cnpj, cteSel?.emitente_cnpj, empresaCpfCnpj);
    if (!contratanteDoc) { setCiotErro("Contratante (transportadora emitente) não identificado — vincule um CT-e."); return; }
    if (!motorista?.cpf) { setCiotErro("Motorista sem CPF cadastrado."); return; }
    if (!veiculo?.placa) { setCiotErro("Selecione um veículo."); return; }
    // Diz QUAIS campos faltam (o texto cinza de exemplo parecia valor preenchido). CEP é opcional quando há o código
    // IBGE: a ANTT recebe a localização pelo município.
    const faltam = [
      !ciotForm.valor_frete && "Valor do Frete", !ciotForm.data_fim && "Data Fim da Viagem", !ciotForm.distancia_km && "Distância (km)",
      !ciotForm.cep_origem && !ciotForm.ibge_origem && "CEP ou Cód. IBGE de Origem", !ciotForm.cep_destino && !ciotForm.ibge_destino && "CEP ou Cód. IBGE de Destino",
      !ciotSemImpl && !ciotForm.implementos.trim() && "Placa(s) do implemento (ou marque Caminhão simples)",
    ].filter(Boolean);
    if (faltam.length) { setCiotErro(`Preencha: ${faltam.join(", ")}.`); return; }
    setGerandoCiot(true); setCiotErro("");
    try {
      const res = await fetch("/api/antt/ciot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          acao: "declarar",
          origem: "mdfe",
          fazenda_id: fazendaId,
          ciotReservado: ciotReservado || undefined, semImplemento: ciotSemImpl,
          veiculoTerceiro: veiculo.proprietario_tipo === "terceiro",
          cnpjContratante: contratanteDoc,
          dados: {
            // ETC sem subcontratação de TAC: contratado = a própria transportadora (o servidor usa CNPJ/
            // RNTRC do emitente); contratante = tomador do frete do CT-e; destinatário da carga.
            CpfCnpjContratado:  contratanteDoc,
            RNTRCContratado:    motorista.rntrc ?? veiculo.rntrc ?? "",
            CpfCnpjContratante: (((cteSel?.tomador_tipo === "destinatario" ? cteSel.destinatario_cnpj : cteSel?.remetente_cnpj) ?? contratanteDoc) as string).replace(/\D/g, ""),
            CpfCnpjDestinatario: (cteSel?.destinatario_cnpj ?? "").replace(/\D/g, "") || undefined,
            ValorFrete:         parseFloat(ciotForm.valor_frete.replace(",", ".")).toFixed(2),
            DataInicioViagem:   form.data_emissao,
            DataFimViagem:      ciotForm.data_fim,
            Veiculos: [
              { Placa: veiculo.placa, RNTRC: "", NumeroEixos: String(veiculo.num_eixos ?? 3) },
              // Cavalo-trator exige ao menos um implemento (carreta) — placas do conjunto (ou digitadas), eixos do cadastro
              ...ciotForm.implementos.split(/[,;\s]+/).map(x => x.replace(/[^A-Za-z0-9]/g, "").toUpperCase()).filter(x => x.length === 7)
                .map(pl => ({ Placa: pl, RNTRC: "", NumeroEixos: String(veiculos.find(v => v.placa.replace(/[^A-Za-z0-9]/g, "").toUpperCase() === pl)?.num_eixos ?? 3) })),
            ],
            OrigemDestino: [{
              Origem:  { CodigoMunicipioOrigem:  ciotForm.ibge_origem,  CepOrigem:   ciotForm.cep_origem.replace(/\D/g,"")  },
              Destino: { CodigoMunicipioDestino: ciotForm.ibge_destino, CepDestino:  ciotForm.cep_destino.replace(/\D/g,"") },
              DistanciaPercorrida: ciotForm.distancia_km,
              QtdViagens: "1",
            }],
            DadosCarga: { CodigoNaturezaCarga: ciotForm.natureza, PesoCarga: Math.max(0.01, parseFloat(String(ciotForm.peso_ton || "0").replace(",", ".")) || 0).toFixed(2), CodigoTipoCarga: "1" },
            InfPagamento: [{
              TipoPagamento: ciotForm.tipo_pagamento,
              CpfCnpjCreditado: motorista.cpf.replace(/\D/g,""),
              ...(ciotForm.tipo_pagamento === "6" ? { ChavePix: ciotForm.chave_pix || motorista.cpf.replace(/\D/g,""), IndPagamento: "0" } : { IndPagamento: "0" }),
            }],
          },
        }),
      });
      const data = await res.json();
      if (data.Sucesso && data.Dados?.IdOperacaoTransporte) {
        const gerado = { id: data.Dados.IdOperacaoTransporte, cv: data.Dados.CodigoVerificador, protocolo: data.Dados.Protocolo ?? "" };
        setCiotGerado(gerado);
        if (fazendaId && veiculo.id) registrarConjuntoDigitado(supabase, { fazendaId, contaId: contaId ?? null, cavaloId: veiculo.id, texto: ciotForm.implementos, veiculos }).catch(() => {/* best-effort: não atrapalha o CIOT */});
        // Persiste CIOT imediatamente via API route (service_role_key — imune a JWT expirado)
        if (mdfeEdit?.id) {
          fetch("/api/mdfe/salvar-ciot", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              mdfe_id: mdfeEdit.id,
              ciot: gerado.id,
              ciot_codigo_verificador: gerado.cv,
              ciot_protocolo: gerado.protocolo,
            }),
          }).then(() => carregar()).catch(() => {/* best-effort */});
        }
      } else {
        if (data.Dados?.IdOperacaoTransporte) setCiotReservado(String(data.Dados.IdOperacaoTransporte)); // reaproveita na próxima tentativa
        setCiotErro(data.Mensagem || data.Erros?.join(", ") || data.error || "Erro ao gerar CIOT.");
      }
    } catch (e) {
      {
        const msg = e instanceof Error ? e.message : "Erro de conexão com a ANTT.";
        setCiotErro(/ANTT_API_KEY/.test(msg) ? "A geração automática ainda não está habilitada (falta a chave da API do CIOT no servidor). Emita o CIOT no site e informe o número na caixa abaixo — \"Usar este CIOT\"." : msg);
      }
    } finally {
      setGerandoCiot(false);
    }
  }

  // Dados que o CT-e não guarda direto: CEP de carregamento/descarregamento (do cadastro de
  // Pessoas do remetente/destinatário) e o Seguro da Carga (RCTR-C) cadastrado em Parâmetros →
  // MDF-e da transportadora emitente do CT-e. A averbação NUNCA é preenchida aqui — é por viagem.
  async function enriquecerPeloCte(id: string) {
    const c = ctes.find(x => x.id === id);
    if (!c) return;
    try {
      const ids = [c.remetente_id, c.destinatario_id].filter(Boolean) as string[];
      // CEP também quando remetente/destinatário é PRODUTOR (sem id de Pessoa no CT-e): pela IE e depois pelo CPF/CNPJ
      const cx = c as typeof c & { remetente_ie?: string | null; destinatario_ie?: string | null };
      const dig = (v?: string | null) => (v ?? "").replace(/\D/g, "");
      const cepPorDoc = async (doc?: string | null, ie?: string | null): Promise<string> => {
        if (dig(ie)) {
          const { data } = await supabase.from("produtor_inscricoes_estaduais").select("inscricao_estadual, cep").in("fazenda_id", fazendaIds).not("cep", "is", null);
          const hit = (data ?? []).find(r => dig(r.inscricao_estadual as string) === dig(ie) && dig(r.cep as string));
          if (hit) return dig(hit.cep as string);
        }
        const d = dig(doc);
        if (!d) return "";
        const fmt = d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
        const [{ data: pr }, { data: pe }] = await Promise.all([
          supabase.from("produtores").select("cep").or(`cpf_cnpj.eq.${d},cpf_cnpj.eq.${fmt}`).not("cep", "is", null).limit(5),
          supabase.from("pessoas").select("cep").in("fazenda_id", fazendaIds).or(`cpf_cnpj.eq.${d},cpf_cnpj.eq.${fmt}`).not("cep", "is", null).limit(5),
        ]);
        return dig(((pr ?? []).find(x => dig(x.cep as string)) ?? (pe ?? []).find(x => dig(x.cep as string)))?.cep as string | undefined);
      };
      const [cepRemDoc, cepDestDoc] = await Promise.all([
        c.remetente_id ? Promise.resolve("") : cepPorDoc(c.remetente_cnpj, cx.remetente_ie),
        c.destinatario_id ? Promise.resolve("") : cepPorDoc(c.destinatario_cnpj, cx.destinatario_ie),
      ]);
      const [pes, cfg] = await Promise.all([
        ids.length ? supabase.from("pessoas").select("id, cep").in("id", ids) : Promise.resolve({ data: [] as { id: string; cep: string | null }[] }),
        c.emitente_cnpj
          ? supabase.from("configuracoes_modulo").select("config").in("fazenda_id", fazendaIds).eq("modulo", `mdfe_emp_${c.emitente_cnpj.replace(/\D/g, "")}`)
          : Promise.resolve({ data: [] as { config: Record<string, string> }[] }),
      ]);
      const cepPessoa = (pid?: string | null) => (pes.data ?? []).find(p => p.id === pid)?.cep?.replace(/\D/g, "") ?? "";
      const cepRem = cepPessoa(c.remetente_id) || cepRemDoc, cepDest = cepPessoa(c.destinatario_id) || cepDestDoc;
      // CEPs também alimentam o formulário do CIOT (se ainda vazios)
      // Dados do CIOT gravados no CT-e (Seção 383): distância, placas, CEPs, data fim e natureza — só o que estiver vazio
      const { data: cd } = await supabase.from("ctes").select("ciot_dados").eq("id", id).maybeSingle();
      // Conjunto digitado no CT-e (sem cadastro) vem para o MDF-e quando ainda não há veículo escolhido (Seção 384)
      const { data: cvm } = await supabase.from("ctes").select("veiculo_manual").eq("id", id).maybeSingle();
      const vmCte = (cvm as { veiculo_manual?: VeiculoManual | null } | null)?.veiculo_manual;
      if (vmCte) setForm(f => f.veiculo_id || f.veiculo_manual ? f : { ...f, veiculo_manual: vmCte });
      const dc = ((cd as { ciot_dados?: Record<string, string> } | null)?.ciot_dados ?? {}) as Record<string, string>;
      setCiotForm(f => ({ ...f,
        cep_origem: f.cep_origem || dc.cep_origem || cepRem, cep_destino: f.cep_destino || dc.cep_destino || cepDest,
        distancia_km: f.distancia_km || dc.distancia_km || "", implementos: f.implementos || dc.implementos || "",
        data_fim: f.data_fim || dc.data_fim || "", natureza: dc.natureza || f.natureza, chave_pix: f.chave_pix || dc.chave_pix || "",
      }));
      const conf = ((cfg.data ?? []) as { config: Record<string, string> }[]).map(r => r.config).find(x => x?.seguradora_nome || x?.apolice_numero) ?? {};
      setForm(f => ({
        ...f,
        produto_predominante: {
          ...f.produto_predominante,
          cep_carregamento: f.produto_predominante.cep_carregamento || cepRem,
          cep_descarregamento: f.produto_predominante.cep_descarregamento || cepDest,
        },
        seguradora_nome: f.seguradora_nome || conf.seguradora_nome || "",
        seguradora_cnpj: f.seguradora_cnpj || conf.seguradora_cnpj || "",
        apolice_numero:  f.apolice_numero  || conf.apolice_numero  || "",
      }));
    } catch { /* best-effort: o usuário ainda pode preencher à mão */ }
  }

  // Preenche o formulário do CIOT com o que o(s) CT-e vinculado(s) já sabem: valor do frete
  // (soma), IBGE de origem/destino, peso em toneladas, natureza da carga (pelo produto) e a data
  // fim. Só completa campo vazio, exceto valor e peso, que acompanham a seleção. Distância e
  // CEPs: os CEPs vêm do cadastro de Pessoas (enriquecerPeloCte); a distância é manual.
  useEffect(() => {
    const sel = ctes.filter(c => form.cte_ids.includes(c.id));
    if (!sel.length) return;
    const primeiro = sel[0];
    const frete = sel.reduce((t, c) => t + (Number(c.valor_frete) || 0), 0);
    const pesoTon = sel.reduce((t, c) => t + (Number(c.peso_bruto_kg) || 0), 0) / 1000;
    const d = (primeiro.produto_descricao ?? "").toLowerCase();
    const natureza = d.includes("soja") ? "2101" : d.includes("milho") ? "2102" : d.includes("algod") ? "2103" : d.includes("trigo") ? "2104"
      : /(calc|corretiv|fertiliz|adubo|dolom)/.test(d) ? "2201" : "2202";
    setCiotForm(f => ({
      ...f,
      valor_frete: frete > 0 ? frete.toFixed(2) : f.valor_frete,
      peso_ton: pesoTon > 0 ? pesoTon.toFixed(3) : f.peso_ton,
      ibge_origem: f.ibge_origem || (primeiro.ibge_origem ?? ""),
      ibge_destino: f.ibge_destino || (primeiro.ibge_destino ?? ""),
      data_fim: f.data_fim || form.data_emissao,
      natureza: f.natureza && f.natureza !== "2101" ? f.natureza : natureza,
    }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.cte_ids.join(","), ctes.length]);

  // ── Toggle CT-e vinculado ────────────────────────────────
  // Ao marcar o primeiro CT-e (campos do MDF-e ainda vazios), herda veículo, motorista, origem
  // (município/UF/IBGE) e a chave de NF-e do CT-e — tudo isso já foi preenchido na emissão do
  // CT-e, não faz sentido digitar de novo. Só o percurso completo (UF de destino/fim + UFs
  // intermediárias) continua manual — o CT-e só tem origem/destino do FRETE, não o trajeto
  // rodoviário inteiro, que pode passar por estados que o CT-e nem menciona. Pedido do dono
  // 23/09/2026 (fazia isso na mão toda vez, mesma informação já digitada duas vezes).
  function toggleCte(id: string) {
    const marcandoAgora = !form.cte_ids.includes(id);
    if (marcandoAgora) enriquecerPeloCte(id);
    setForm(f => {
      const marcando = !f.cte_ids.includes(id);
      const cteIds = marcando ? [...f.cte_ids, id] : f.cte_ids.filter(c => c !== id);
      const c = ctes.find(x => x.id === id);
      let extra: Partial<typeof f> = {};
      // Carretas do CT-e → placas do CIOT (quando o CT-e foi emitido com o conjunto)
      const implCte = (c as { implemento_ids?: string[] | null } | undefined)?.implemento_ids ?? [];
      if (marcando && implCte.length) {
        const placas = implCte.map(i => veiculos.find(v => v.id === i)?.placa ?? "").filter(Boolean).join(", ");
        if (placas) setCiotForm(cf => cf.implementos.trim() ? cf : { ...cf, implementos: placas });
      }
      // CIOT já emitido no CT-e vale para o MDF-e (Seção 296)
      if (marcando && c?.ciot && !ciotGerado) setCiotGerado({ id: c.ciot, cv: c.ciot_codigo_verificador ?? "", protocolo: c.ciot_protocolo ?? "" });
      // Emitente do MDF-e acompanha a transportadora do CT-e (se ainda não escolhido)
      if (marcando && !f.emitente_id && c?.emitente_cnpj) {
        const dc = c.emitente_cnpj.replace(/\D/g, "");
        const emp = empresasTransp.find(e => e.cpf_cnpj.replace(/\D/g, "") === dc);
        if (emp) extra = { ...extra, emitente_id: emp.id };
      }
      if (marcando && !f.veiculo_id && !f.motorista_id && !f.motorista_nome) {
        if (c?.veiculo_id && veiculos.some(v => v.id === c.veiculo_id)) extra = { ...extra, veiculo_id: c.veiculo_id, conjunto_id: c.conjunto_id ?? null, implemento_ids: c.implemento_ids ?? [] };
        // Herda o motorista do CT-e mesmo quando ele foi digitado livre lá (sem cadastro) —
        // motorista_nome/cpf do CT-e sempre existem, motorista_id só quando bate com o cadastro.
        if (c?.motorista_nome) {
          extra = { ...extra, motorista_nome: c.motorista_nome, motorista_cpf: c.motorista_cpf ?? "" };
          const doCadastro = resolverMotorista({ motorista_id: c.motorista_id, motorista_nome: c.motorista_nome, motorista_cpf: c.motorista_cpf });
          if (doCadastro?.id) extra = { ...extra, motorista_id: doCadastro.id, motorista_cpf: doCadastro.cpf ?? c.motorista_cpf ?? "" };
        }
      }
      // Origem (Município/UF/IBGE de Início) — só preenche se ainda estiver vazio, pra não
      // sobrescrever o que o usuário já digitou/ajustou na mão.
      if (marcando && !f.municipio_inicio.trim() && c?.municipio_origem) {
        extra = {
          ...extra,
          municipio_inicio: c.municipio_origem,
          uf_inicio: c.uf_origem || f.uf_inicio,
          ibge_inicio: c.ibge_origem || f.ibge_inicio,
        };
      }
      // UF de destino (fim) e produto (descrição/NCM/tipo de carga) também vêm do CT-e — só
      // preenche o que ainda estiver vazio. Tipo de carga: granel sólido (01) quando o CT-e
      // é em toneladas (grão, calcário, fertilizante a granel) — revise se for carga diferente.
      if (marcando && c) {
        if (c.uf_destino && !f.percurso_ufs.length && f.uf_fim === (mdfeConfig.uf_fim || "MT")) extra = { ...extra, uf_fim: c.uf_destino };
        const pp = f.produto_predominante;
        extra = {
          ...extra,
          produto_predominante: {
            ...pp,
            descricao: pp.descricao || (c.produto_descricao ?? ""),
            ncm: pp.ncm || (c.ncm ?? "").replace(/\D/g, ""),
            tipo_carga: pp.tipo_carga || (String(c.unidade ?? "").toUpperCase().startsWith("TON") ? "01" : ""),
          },
        };
      }
      // Peso e Valor da Carga também já estão no CT-e — soma ao marcar, subtrai ao desmarcar,
      // pra somar mais de um CT-e no mesmo MDF-e sem precisar digitar de novo.
      const pesoCte  = c?.peso_bruto_kg    ?? 0;
      const valorCte = c?.valor_mercadoria ?? 0;
      const sinal = marcando ? 1 : -1;
      extra = {
        ...extra,
        peso_total_kg:      Math.max(0, f.peso_total_kg      + sinal * pesoCte),
        valor_total_carga:  Math.max(0, f.valor_total_carga  + sinal * valorCte),
      };
      // NUNCA copiar a chave de NF-e do CT-e pra "NF-e Avulsas" — achado real 23/09/2026: uma
      // NF-e que já está referenciada DENTRO de um CT-e não pode ALSO aparecer como NF-e avulsa
      // no mesmo MDF-e; SEFAZ rejeita com "Não deve ser informada Nota Fiscal para tipo de
      // emitente Prestador Serviço de Transporte" (a NF-e avulsa só existe pra carga que viaja
      // SEM CT-e). Isso chegou a ser adicionado aqui antes e foi removido — não reintroduzir.
      return { ...f, cte_ids: cteIds, ...extra };
    });
  }

  // ── Salvar ───────────────────────────────────────────────
  async function salvar() {
    if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Salvar)", perigo: false }))) return;
    if (!fazendaId) return;
    if (!form.municipio_inicio.trim()) { setErr("Informe o município de início."); return; }
    setSaving(true); setErr("");
    try {
      const veiculo   = veiculos.find(v => v.id === form.veiculo_id);
      const motorista = resolverMotorista(form);
      if (form.veiculo_manual) {
        const f = faltasVeiculoManual(form.veiculo_manual, true);
        if (f.length) { setErr(`Veículo sem cadastro — falta: ${f.join(", ")}.`); setSaving(false); return; }
      }
      if (form.motorista_nome.trim() && !motorista?.id && (form.motorista_cpf ?? "").replace(/\D/g, "").length !== 11) {
        setErr("Motorista sem cadastro: informe o CPF (11 dígitos)."); setSaving(false); return;
      }

      // Montar array de documentos
      const documentos: DocVinculado[] = [];
      for (const cteId of form.cte_ids) {
        const c = ctes.find(c => c.id === cteId);
        if (c) documentos.push({ tipo: "cte", chave: c.chave_acesso ?? "", numero: c.numero_cte, emitente: c.remetente_nome });
      }
      for (const chave of form.nfe_chaves) {
        if (chave.trim()) documentos.push({ tipo: "nfe", chave: chave.trim(),
          ...(!form.cte_ids.length && form.descarga_ibge ? { descarga_nome: form.descarga_nome.trim(), descarga_ibge: form.descarga_ibge } : {}) });
      }

      const payload = {
        // MDF-e novo fica na fazenda da empresa emitente; editar não muda a fazenda do documento
        fazenda_id: mdfeEdit?.fazenda_id ?? ((emitenteEfetivo.startsWith("pf:") ? null : await fazendaDaEmpresa(emitenteEfetivo)) || fazendaId),
        numero_mdfe: form.numero_mdfe.trim(),
        serie: form.serie,
        chave_acesso: mdfeEdit?.chave_acesso ?? null,
        data_emissao: form.data_emissao,
        uf_inicio: form.uf_inicio,
        municipio_inicio: form.municipio_inicio,
        ibge_inicio: form.ibge_inicio || null,
        uf_fim: form.uf_fim,
        percurso_ufs: form.percurso_ufs.length > 0 ? form.percurso_ufs : null,
        veiculo_id: form.veiculo_id || null,
        // Só com conjunto (ou ao trocar um que já tinha): sem a Seção 363 essas colunas não existem.
        ...(form.conjunto_id || form.implemento_ids.length || mdfeEdit?.conjunto_id
          ? { conjunto_id: form.conjunto_id || null, implemento_ids: form.implemento_ids.length ? form.implemento_ids : null } : {}),
        veiculo_placa: form.veiculo_manual ? placaLimpa(form.veiculo_manual.cavalo.placa) : (veiculo?.placa ?? ""),
        veiculo_tipo: form.veiculo_manual ? null : (veiculo?.tipo ?? null),
        ...(form.veiculo_manual || (mdfeEdit as { veiculo_manual?: unknown } | null)?.veiculo_manual ? { veiculo_manual: form.veiculo_manual } : {}),
        // Motorista: cadastro (motorista_id, ao escolher sugestão) ou texto livre digitado —
        // form.motorista_nome/cpf são o que está no campo, prevalecem sobre o cadastro.
        motorista_id: form.motorista_id || motorista?.id || null,
        motorista_nome: form.motorista_nome || motorista?.nome || "",
        motorista_cpf: form.motorista_cpf || motorista?.cpf || null,
        documentos,
        peso_total_kg: form.peso_total_kg || null,
        valor_total_carga: form.valor_total_carga || null,
        produto_predominante: Object.values(form.produto_predominante).some(v => v.trim()) ? form.produto_predominante : null,
        status: mdfeEdit ? mdfeEdit.status : "rascunho" as StatusMdfe,
        observacao: form.observacao || null,
        // Só envia os campos de seguro quando há algo (ou já havia) — não quebra o salvamento
        // de quem ainda não rodou a Seção 293 da migration.
        ...((form.seguradora_nome || form.seguradora_cnpj || form.apolice_numero || form.averbacao_numero || mdfeEdit?.seguradora_nome || mdfeEdit?.averbacao_numero) ? {
          seguradora_nome: form.seguradora_nome.trim() || null,
          seguradora_cnpj: form.seguradora_cnpj.trim() || null,
          apolice_numero: form.apolice_numero.trim() || null,
          averbacao_numero: form.averbacao_numero.trim() || null,
        } : {}),
        ...(emitenteEfetivo ? (() => {
          const e = emitentesSel.find(x => x.id === emitenteEfetivo);
          const pf = emitenteEfetivo.startsWith("pf:");
          return { emitente_id: pf ? null : emitenteEfetivo, emitente_cnpj: e?.cpf_cnpj ?? (pf ? emitenteEfetivo.slice(3) : null), emitente_razao_social: e?.razao_social ?? e?.nome ?? null };
        })() : (mdfeEdit?.emitente_id || mdfeEdit?.emitente_cnpj ? { emitente_id: null, emitente_cnpj: null, emitente_razao_social: null } : {})),
        ...((form.pag_pix || form.pag_cod_banco || form.pag_agencia || mdfeEdit?.pag_pix) ? {
          pag_pix: form.pag_pix.trim() || null, pag_cod_banco: form.pag_cod_banco.trim() || null, pag_agencia: form.pag_agencia.trim() || null,
        } : {}),
        ciot: ciotGerado?.id ?? mdfeEdit?.ciot ?? null,
        ciot_codigo_verificador: ciotGerado?.cv ?? mdfeEdit?.ciot_codigo_verificador ?? null,
        ciot_protocolo: ciotGerado?.protocolo ?? mdfeEdit?.ciot_protocolo ?? null,
      };
      // Colunas adicionadas por migrations recentes (Seções 293, 297, 298). Se alguma ainda não
      // existe no banco, salva SEM elas (em vez de travar o salvamento) e avisa quais ficaram de fora.
      const COLUNAS_NOVAS = ["veiculo_manual", "seguradora_nome", "seguradora_cnpj", "apolice_numero", "averbacao_numero", "pag_pix", "pag_cod_banco", "pag_agencia", "emitente_id", "emitente_cnpj", "emitente_razao_social"];
      // MDF-e já transmitido: o documento não muda mais — só o CIOT pode ser gravado. Confere no banco (não na cópia
      // aberta na tela): achado real 28/10/2026, a tela aberta antes da autorização salvou por cima e devolveu o
      // MDF-e 3342 autorizado para "rascunho", sem chave.
      if (mdfeEdit) {
        const { data: atual } = await supabase.from("mdfes").select("status, chave_acesso").eq("id", mdfeEdit.id).maybeSingle();
        if (atual && (atual.status !== "rascunho" || atual.chave_acesso)) {
          if (ciotGerado?.id) {
            const { error: e2 } = await supabase.from("mdfes").update({ ciot: ciotGerado.id, ciot_codigo_verificador: ciotGerado.cv ?? null, ciot_protocolo: ciotGerado.protocolo ?? null }).eq("id", mdfeEdit.id);
            if (e2) throw e2;
          }
          await carregar();
          setModal(false);
          alert(`Este MDF-e já foi transmitido (${atual.status}) — os dados do documento não podem mais ser alterados.${ciotGerado?.id ? " O CIOT foi gravado." : ""}`);
          return;
        }
      }
      const gravar = async (dados: Record<string, unknown>) => mdfeEdit
        ? supabase.from("mdfes").update(dados).eq("id", mdfeEdit.id)
        : supabase.from("mdfes").insert(dados);
      let { error } = await gravar(payload as Record<string, unknown>);
      let ficaramFora: string[] = [];
      if (error && /Could not find the '.+' column|schema cache/i.test(error.message)) {
        const dados = { ...(payload as Record<string, unknown>) };
        ficaramFora = COLUNAS_NOVAS.filter(c => c in dados);
        for (const c of ficaramFora) delete dados[c];
        ({ error } = await gravar(dados));
      }
      if (error) throw error;
      await carregar();
      setModal(false);
      if (ficaramFora.length) alert(`MDF-e salvo, mas estes dados NÃO foram gravados porque a migration do banco ainda não foi aplicada: ${ficaramFora.join(", ")}.\nRode as Seções 293, 297 e 298 do supabase_migrations.sql no Supabase SQL Editor.`);
    } catch (e: unknown) {
      setErr(e && typeof e === "object" && "message" in e ? String(e.message) : "Erro ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  // ── Autorizar — transmissão real SEFAZ ────────────────────
  // Substituiu a versão simulada (gerava uma chave fake e marcava "autorizado" sem transmitir
  // nada) — agora monta o XML de verdade (lib/mdfe/builder.ts), assina e transmite via
  // MDFeRecepcaoSinc (SVRS, autorizador nacional do MDF-e). O CIOT continua sendo gerado à parte
  // (botão "Gerar CIOT via ANTT" na aba do modal) — se já tiver sido gerado antes, entra no XML;
  // se não, a emissão segue normal (CIOT é opcional no schema).
  // Tara/capacidade que faltam no cadastro do cavalo/carretas (o MDF-e exige): preenchidas aqui antes de transmitir.
  // Achado 29/10/2026: carretas cadastradas sozinhas pelas placas digitadas no CT-e nasciam sem tara nem capacidade.
  type FaltaVeic = { id: string; placa: string; implemento: boolean; tara: string; cap: string };
  const [faltaVeic, setFaltaVeic] = useState<{ mdfe: Mdfe; itens: FaltaVeic[] } | null>(null);
  const [faltaErro, setFaltaErro] = useState("");
  async function verificarTaras(m: Mdfe): Promise<FaltaVeic[]> {
    const ids = [m.veiculo_id, ...(m.implemento_ids ?? [])].filter((x): x is string => !!x);
    if (!ids.length) return [];
    const { data } = await supabase.from("veiculos").select("id, placa, tara_kg, cap_kg").in("id", ids);
    return ids.map(id => (data ?? []).find(v => v.id === id)).filter(Boolean).map(v => {
      const impl = v!.id !== m.veiculo_id;
      return { id: v!.id as string, placa: v!.placa as string, implemento: impl, tara: v!.tara_kg ? String(v!.tara_kg) : "", cap: v!.cap_kg ? String(v!.cap_kg) : "", _falta: !v!.tara_kg || (impl && !v!.cap_kg) };
    }).filter(x => x._falta).map(({ _falta, ...x }) => { void _falta; return x; });
  }
  async function salvarTarasEAutorizar() {
    if (!faltaVeic) return;
    const ruim = faltaVeic.itens.find(i => !(Number(i.tara) > 0) || (i.implemento && !(Number(i.cap) > 0)));
    if (ruim) { setFaltaErro(`Informe a tara${ruim.implemento ? " e a capacidade" : ""} de ${ruim.placa} (em kg).`); return; }
    for (const i of faltaVeic.itens) {
      const { error } = await supabase.from("veiculos").update({ tara_kg: Number(i.tara), ...(i.implemento ? { cap_kg: Number(i.cap) } : {}) }).eq("id", i.id);
      if (error) { setFaltaErro(`Não foi possível salvar ${i.placa}: ${error.message}`); return; }
    }
    const m = faltaVeic.mdfe;
    setFaltaVeic(null); setFaltaErro("");
    await autorizar(m, true);
  }

  // Emitente real do MDF-e: o escolhido nele; senão a transportadora do CT-e vinculado; senão a 1ª empresa.
  function imprimirDamdfeDe(m: Mdfe, espelho?: JanelaEspelho) {
    const cteChave = (m.documentos.find(d => d.tipo === "cte")?.chave ?? "").replace(/\D/g, "");
    const cnpjCte = ctes.find(c => (c.chave_acesso ?? "").replace(/\D/g, "") === cteChave)?.emitente_cnpj ?? null;
    const doc = m.emitente_cnpj || cnpjCte || empresaCpfCnpj;
    const emp = emitentesSel.find(e => e.cpf_cnpj.replace(/\D/g, "") === (doc ?? "").replace(/\D/g, ""));
    imprimirDamdfe(m, doc, m.emitente_razao_social || emp?.razao_social || emp?.nome || empresaNome, placasReboque(m), espelho);
  }

  // Espelho do rascunho: o servidor monta o MDF-e como na transmissão (acusa o que barraria) e para antes de numerar,
  // assinar e transmitir; aprovado, abre o DAMDFE marcado como espelho
  async function espelhoMdfe(m: Mdfe, j: JanelaEspelho) {
    if (!fazendaId) return;
    const esp = await validarEspelho("/api/fiscal/emitir-mdfe", { fazenda_id: (m as { fazenda_id?: string }).fazenda_id || fazendaId, mdfe_id: m.id });
    if (esp) imprimirDamdfeDe(m, j);
  }

  async function autorizar(m: Mdfe, tarasConferidas = false) {
    if (!fazendaId) return;
    if (!tarasConferidas) {
      const faltam = await verificarTaras(m);
      if (faltam.length) { setFaltaErro(""); setFaltaVeic({ mdfe: m, itens: faltam }); return; }
    }
    if (!confirm(`Transmitir MDF-e ${m.numero_mdfe} para a SEFAZ?\nAmbiente configurado em Parâmetros → MDF-e.`)) return;
    setAutorizando(m.id);
    try {
      const res = await fetch("/api/fiscal/emitir-mdfe", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fazenda_id: (m as { fazenda_id?: string }).fazenda_id || fazendaId, mdfe_id: m.id }),
      });
      const data = await res.json() as { sucesso: boolean; pendente?:boolean;sincronizacao_pendente?:boolean; chave?: string; numero?: string; protocolo?: string; cStat: string; xMotivo: string; respostaSefaz?: boolean };
      if(data.pendente||data.sincronizacao_pendente){alert((data.sucesso?"Documento autorizado; sincronização local pendente. ":"Resultado ainda não confirmado. ")+"Use Emissões em conferência para consultar e recuperar a mesma chave.\n\n"+data.xMotivo);await carregar();return;}
      if (data.sucesso) {
        alert(`✓ MDF-e autorizado!\nNúmero: ${data.numero}\nProtocolo: ${data.protocolo ?? "—"}\nChave: ${data.chave ?? "—"}`);
        // Se este MDF-e carrega a chave de NF-e de uma carga da Expedição de Grãos,
        // reflete a autorização real de volta nela (ela abriu esta tela já com a
        // chave pré-preenchida — ver prefillCargaApplied acima).
        const chavesNfe = m.documentos.filter(d => d.tipo === "nfe").map(d => d.chave);
        if (chavesNfe.length > 0) {
          await supabase.from("cargas_expedicao").update({
            mdfe_numero: data.numero, mdfe_chave: data.chave, mdfe_status: "autorizado", status: "em_transito",
          }).in("nfe_chave", chavesNfe);
        }
      } else {
        // cStat fiscal não é status HTTP: rejeições também usam códigos acima de 500.
        if (data.respostaSefaz) {
          alert(`⚠ MDF-e rejeitado pela SEFAZ\ncStat ${data.cStat}: ${data.xMotivo}`);
          const chavePendente = data.xMotivo.match(/\[chMDFe N[ãa]o Encerrada:\s*(\d{44})\s*\]/i)?.[1];
          const protocoloPendente = data.xMotivo.match(/\[NroProtocolo:\s*(\d{15})\s*\]/i)?.[1];
          if (chavePendente && protocoloPendente) {
            setChaveForm({ chave: chavePendente, protocolo: protocoloPendente, data: hoje(), municipio: "", uf: "" });
            setChaveMsg({ ok: false, txt: "A SEFAZ informou um MDF-e não encerrado. Se a viagem já terminou, informe a data, a UF e o município reais do encerramento e confira os dados antes de transmitir o evento." });
            setModalChave(true);
          }
        } else {
          alert(`⚠ Não foi possível autorizar o MDF-e\n\nDetalhe: ${data.xMotivo}`);
        }
      }
    } catch (e) {
      alert("Erro ao transmitir: " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setAutorizando(null);
      await carregar();
    }
  }

  // ── Encerrar ─────────────────────────────────────────────
  // Encerramento REAL na SEFAZ (evento 110112). Antes era só um UPDATE local — nunca transmitia,
  // então o MDF-e seguia "aberto" na SEFAZ e bloqueava novos MDF-e da mesma placa. 23/09/2026.
  // O MDF-e é encerrado onde a carga foi descarregada: município de destino dos CT-e vinculados (a mesma fonte
  // da emissão, que monta o infMunDescarga a partir deles). Achado real 23/10/2026: a tela abria com o município
  // de INÍCIO (a origem) e o usuário encerrava no lugar errado se não percebesse.
  async function abrirEncerramento(m: Mdfe) {
    setModalEnc(m);
    setEncForm({ data_encerramento: hoje(), municipio_encerramento: "", uf_encerramento: m.uf_fim });
    const chaves = (m.documentos ?? []).filter(d => d.tipo === "cte").map(d => d.chave.replace(/\D/g, ""));
    if (!chaves.length) return;
    const { data } = await supabase.from("ctes").select("chave_acesso, municipio_destino, uf_destino, status").in("chave_acesso", chaves);
    const validos = (data ?? []).filter(c => c.status !== "cancelado" && c.municipio_destino);
    // Vários destinos: encerra no do último documento vinculado (fim do percurso); o usuário pode trocar.
    const ultimo = [...chaves].reverse().map(ch => validos.find(c => c.chave_acesso === ch)).find(Boolean);
    if (ultimo) setEncForm(f => (f.municipio_encerramento ? f : { ...f, municipio_encerramento: ultimo.municipio_destino ?? "", uf_encerramento: ultimo.uf_destino || m.uf_fim }));
  }

  async function encerrar() {
    if (!(await confirmarAcao({ titulo: "Excluir ou desfazer?", mensagem: "Esta ação altera ou apaga registros e não pode ser desfeita. Confirma? (Encerrar)", perigo: true }))) return;
    if (!modalEnc || !fazendaId) return;
    if (!encForm.municipio_encerramento.trim()) { alert("Informe o município de encerramento."); return; }
    setEncSaving(true);
    try {
      const cmun = await buscarIbgeMdfe(encForm.municipio_encerramento, encForm.uf_encerramento);
      if (!cmun) { alert("Município não encontrado — confira o nome digitado."); return; }
      const res = await fetch("/api/fiscal/encerrar-mdfe", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fazenda_id: (modalEnc as { fazenda_id?: string }).fazenda_id || fazendaId, mdfe_id: modalEnc.id, data_enc: encForm.data_encerramento, uf_enc: encForm.uf_encerramento, cmun_enc: cmun, municipio_enc: encForm.municipio_encerramento }),
      });
      const j = await res.json() as { sucesso?: boolean; cStat?: string; xMotivo?: string };
      if (!j.sucesso) { alert(`Encerramento não aceito pela SEFAZ.\n\n${j.cStat ?? ""} ${j.xMotivo ?? "erro desconhecido"}`); return; }
      await carregar();
      setModalEnc(null);
    } finally {
      setEncSaving(false);
    }
  }

  // Encerrar por chave — MDF-e que não está no banco (emitido por outro sistema/canal e esquecido
  // aberto na SEFAZ, bloqueando a placa). Pedido do dono 23/09/2026.
  const [modalChave, setModalChave] = useState(false);
  const [chaveForm, setChaveForm] = useState({ chave: "", protocolo: "", data: hoje(), municipio: "", uf: "MT" });
  const [chaveSaving, setChaveSaving] = useState(false);
  const [chaveMsg, setChaveMsg] = useState<{ ok: boolean; txt: string } | null>(null);
  async function encerrarPorChave() {
    if (!(await confirmarAcao({ titulo: "Excluir ou desfazer?", mensagem: "Esta ação altera ou apaga registros e não pode ser desfeita. Confirma? (Encerrar por chave)", perigo: true }))) return;
    if (!fazendaId) return;
    setChaveSaving(true); setChaveMsg(null);
    try {
      const cmun = await buscarIbgeMdfe(chaveForm.municipio, chaveForm.uf);
      if (!cmun) { setChaveMsg({ ok: false, txt: "Município não encontrado — confira o nome digitado." }); return; }
      const res = await fetch("/api/fiscal/encerrar-mdfe", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fazenda_id: fazendaId, chave: chaveForm.chave, protocolo: chaveForm.protocolo, data_enc: chaveForm.data, uf_enc: chaveForm.uf, cmun_enc: cmun }),
      });
      const j = await res.json() as { sucesso?: boolean; cStat?: string; xMotivo?: string; protocoloEvento?: string };
      setChaveMsg(j.sucesso
        ? { ok: true, txt: `✓ MDF-e encerrado na SEFAZ. Protocolo do evento: ${j.protocoloEvento ?? "—"}. A placa está liberada pra um novo MDF-e.` }
        : { ok: false, txt: `${j.cStat ?? ""} ${j.xMotivo ?? "erro desconhecido"}` });
    } finally { setChaveSaving(false); }
  }

  // Excluir rascunho (nunca autorizado) — pedido do dono 24/09/2026.
  async function excluirRascunho(m: Mdfe) {
    const aviso = m.chave_acesso
      ? `Este rascunho JÁ TEVE uma tentativa de transmissão (tem chave de acesso). Se a SEFAZ chegou a autorizar sem o sistema saber, o MDF-e existiria lá e ficaria aberto (bloqueando a placa) — confira no portal antes.\n\nExcluir o MDF-e ${m.numero_mdfe}/${m.serie} mesmo assim?`
      : `Excluir o rascunho do MDF-e ${m.numero_mdfe}/${m.serie}? Não dá pra desfazer.`;
    if (!confirm(aviso)) return;
    const res = await fetch("/api/transporte/excluir-rascunho", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tabela: "mdfes", id: m.id }) });
    const j = await res.json() as { sucesso?: boolean; erro?: string };
    if (!res.ok || !j.sucesso) { alert(`Não foi possível excluir: ${j.erro ?? "erro"}`); return; }
    await carregar();
  }

  // Cancelamento REAL: MDF-e autorizado é cancelado na SEFAZ (evento 110111, até 24h e antes de
  // encerrar); o banco só muda depois da confirmação. Antes era só um UPDATE local — o manifesto
  // seguia válido na SEFAZ e bloqueando a placa. Rascunho (nunca transmitido) continua local.
  async function cancelar(m: Mdfe) {
    if (m.status !== "autorizado") {
      if (!confirm("Cancelar este MDF-e (ainda não transmitido)?")) return;
      await supabase.from("mdfes").update({ status: "cancelado" }).eq("id", m.id);
      await carregar();
      return;
    }
    const just = prompt(`Cancelar oficialmente o MDF-e ${m.numero_mdfe} na SEFAZ.\nInforme a justificativa (mínimo 15 caracteres):`);
    if (just === null) return;
    if (just.trim().length < 15) { alert("A justificativa precisa ter pelo menos 15 caracteres."); return; }
    try {
      const res = await fetch("/api/fiscal/cancelar-mdfe", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fazenda_id: (m as { fazenda_id?: string }).fazenda_id || fazendaId, mdfe_id: m.id, justificativa: just.trim() }) });
      const j = await res.json() as { sucesso: boolean; cStat: string; xMotivo: string };
      alert(j.sucesso ? "✓ MDF-e cancelado na SEFAZ." : `⚠ Não foi possível cancelar\ncStat ${j.cStat}: ${j.xMotivo}`);
    } catch (e) { alert("Erro ao cancelar: " + (e instanceof Error ? e.message : String(e))); }
    await carregar();
  }

  // ── Filtrar ──────────────────────────────────────────────
  const mdfesFiltrados = mdfes.filter(m => !filtroStatus || m.status === filtroStatus);

  // ── KPIs ─────────────────────────────────────────────────
  const emTransito   = mdfes.filter(m => m.status === "autorizado");
  const encerrados   = mdfes.filter(m => m.status === "encerrado");
  const pesoTransito = emTransito.reduce((s, m) => s + (m.peso_total_kg ?? 0), 0);

  if (!podeAcessarPlano("transporte")) return <PlanoGate modulo="transporte" />;
  return (
    <div data-arato-page="true" style={{ minHeight: "100vh", background: "var(--bg-page)" }}>
      <TopNav />

      <main style={{ maxWidth: 1180, margin: "0 auto", padding: "28px 20px" }}>

        {/* Cabeçalho */}
        <div data-arato-page-heading="true" style={{ marginBottom: 22 }}>
          <h1 data-arato-h1="true" style={{ fontSize: 20, fontWeight: 700, color: "var(--text-1)", margin: 0 }}>MDF-e — Manifesto de Documentos Fiscais Eletrônico</h1>
          <EmissoesConferencia />
        </div>

        {/* KPI cards */}
        <div data-arato-kpis="true" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 14, marginBottom: 22 }}>
          {[
            { label: "Em Trânsito",          value: emTransito.length.toString(),  sub: "manifestos autorizados",  color: "#111111" },
            { label: "Encerrados",            value: encerrados.length.toString(),  sub: "viagens concluídas",      color: "#1A6B3C" },
            { label: "Carga em Trânsito",     value: pesoTransito > 0 ? `${(pesoTransito/1000).toFixed(0)} ton` : "—", sub: "peso total", color: "#C9921B" },
            { label: "Cancelados",            value: mdfes.filter(m => m.status === "cancelado").length.toString(), sub: "total", color: "var(--text-2)" },
          ].map(k => (
            <div data-arato-statistic="display" key={k.label} style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border-table)", padding: "16px 18px" }}>
              <div style={{ fontSize: 11, color: "#666", marginBottom: 6 }}>{k.label}</div>
              <div style={{ fontSize: 20, fontWeight: 700, color: k.color }}>{k.value}</div>
              <div style={{ fontSize: 11, color: "var(--text-3)", marginTop: 2 }}>{k.sub}</div>
            </div>
          ))}
        </div>

        {/* Filtro + botão */}
        <div style={{ display: "flex", gap: 10, marginBottom: 16, alignItems: "flex-end" }}>
          <div style={{ flex: "0 0 160px" }}>
            <label data-arato-label="true" style={lbl}>Status</label>
            <SelectField value={filtroStatus} onChange={e => setFiltroStatus(e.target.value)} style={inp}>
              <option value="">Todos</option>
              {Object.entries(STATUS_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </SelectField>
          </div>
          <div style={{ flex: 1 }} />
          <div style={{ display: "flex", gap: 8 }}>
            <OperationalButton data-arato-button="secondary" onClick={() => { setChaveMsg(null); setModalChave(true); }} style={btnR} title="Encerra na SEFAZ um MDF-e que ficou aberto e bloqueia a placa (mesmo emitido fora do sistema)">Encerrar por chave</OperationalButton>
            <OperationalButton data-arato-button="primary" onClick={abrirNovo} style={btnV}>+ Emitir MDF-e</OperationalButton>
          </div>
        </div>

        {/* Tabela */}
        {mdfesFiltrados.length === 0 ? (
          <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border-table)", padding: 40, textAlign: "center", color: "var(--text-3)", fontSize: 13 }}>
            {mdfes.length === 0 ? "Nenhum MDF-e emitido." : "Nenhum MDF-e encontrado para o filtro aplicado."}
          </div>
        ) : (
          <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border-table)", overflow: "hidden" }}>
            <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ background: "var(--bg-card)" }}>
                  {["Nº/Série","Data","Percurso","Veículo","Motorista","Documentos","Peso","Status",""].map(h => (
                    <th key={h} style={{ padding: "10px 12px", textAlign: h === "Peso" ? "right" : "left", color: "var(--text-2)", fontWeight: 600, fontSize: 11, borderBottom: "0.5px solid var(--bg-tag)", whiteSpace: "nowrap" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {mdfesFiltrados.map(m => {
                  const sm = STATUS_META[m.status];
                  const nCtes = m.documentos.filter(d => d.tipo === "cte").length;
                  const nNfes = m.documentos.filter(d => d.tipo === "nfe").length;
                  return (
                    <tr key={m.id} style={{ borderBottom: "0.5px solid var(--bg-tag)" }}>
                      <td style={{ padding: "10px 12px", fontWeight: 600, color: "#111111" }}>
                        {m.numero_mdfe}/{m.serie}
                        {m.chave_acesso && <div style={{ fontSize: 9, color: "var(--text-muted)", fontWeight: 400, fontFamily: "monospace" }}>{m.chave_acesso.slice(0, 12)}…</div>}
                      </td>
                      <td style={{ padding: "10px 12px" }}>{fmtData(m.data_emissao)}</td>
                      <td style={{ padding: "10px 12px", fontSize: 12 }}>
                        <div>{m.municipio_inicio}/{m.uf_inicio}</div>
                        <div style={{ color: "var(--text-3)" }}>→ {m.uf_fim}</div>
                        {m.status === "encerrado" && m.municipio_encerramento && (
                          <div style={{ fontSize: 10, color: "#1A6B3C" }}>Enc.: {m.municipio_encerramento}/{m.uf_encerramento}</div>
                        )}
                      </td>
                      <td style={{ padding: "10px 12px", fontSize: 12, color: "var(--text-2)" }}>
                        {m.veiculo_placa || "—"}
                        {placasReboque(m).length > 0 && <div style={{ fontSize: 10, color: "var(--text-2)" }}>+ {placasReboque(m).join(" + ")}</div>}
                        {m.veiculo_tipo && <div style={{ fontSize: 10, color: "var(--text-muted)" }}>{m.veiculo_tipo}</div>}
                      </td>
                      <td style={{ padding: "10px 12px", fontSize: 12, color: "var(--text-2)" }}>{m.motorista_nome || "—"}</td>
                      <td style={{ padding: "10px 12px" }}>
                        <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                          {nCtes > 0 && badge(`${nCtes} CT-e`, "#E6F1FB", "#0C447C")}
                          {nNfes > 0 && badge(`${nNfes} NF-e`, "#E8F5E9", "#1A6B3C")}
                          {nCtes === 0 && nNfes === 0 && <span style={{ fontSize: 11, color: "var(--text-muted)" }}>Sem docs.</span>}
                        </div>
                      </td>
                      <td style={{ padding: "10px 12px", textAlign: "right", fontSize: 12 }}>
                        {m.peso_total_kg ? `${(m.peso_total_kg / 1000).toFixed(1)} ton` : "—"}
                      </td>
                      <td style={{ padding: "10px 12px" }}>{badge(sm.label, sm.bg, sm.cl)}</td>
                      <td style={{ padding: "10px 12px", textAlign: "right" }}>
                        <div style={{ display: "flex", gap: 5, justifyContent: "flex-end" }}>
                          {m.status === "rascunho" && (
                            <OperationalButton data-arato-button="primary" onClick={() => autorizar(m)} disabled={autorizando === m.id} style={{ padding: "4px 10px", border: "none", borderRadius: 6, background: "#1A6B3C", cursor: autorizando === m.id ? "default" : "pointer", fontSize: 11, color: "#fff", fontWeight: 600 }}>
                              {autorizando === m.id ? "Transmitindo…" : "Autorizar SEFAZ"}
                            </OperationalButton>
                          )}
                          {m.status === "rascunho" && (
                            <OperationalButton data-arato-button="secondary" onClick={() => comJanelaEspelho(j => espelhoMdfe(m, j))} disabled={autorizando === m.id}
                              title="Espelho do MDF-e montado como será transmitido, para conferir antes (sem valor fiscal)"
                              style={{ padding: "4px 10px", border: "0.5px solid #1A4870", borderRadius: 6, background: "#D5E8F5", cursor: "pointer", fontSize: 11, color: "#0B2D50", fontWeight: 600 }}>
                              📄 Espelho
                            </OperationalButton>
                          )}
                          {m.status === "rascunho" && (
                            <OperationalButton data-arato-button="danger" onClick={() => excluirRascunho(m)} disabled={autorizando === m.id} title="Excluir este rascunho (nunca autorizado)"
                              style={{ padding: "4px 10px", border: "0.5px solid #E24B4A50", borderRadius: 6, background: "#FCEBEB", cursor: "pointer", fontSize: 11, color: "#791F1F" }}>
                              Excluir
                            </OperationalButton>
                          )}
                          {m.status === "autorizado" && (
                            <OperationalButton data-arato-button="primary" onClick={() => abrirEncerramento(m)} style={{ padding: "4px 10px", border: "none", borderRadius: 6, background: "#111111", cursor: "pointer", fontSize: 11, color: "#fff", fontWeight: 600 }}>
                              Encerrar
                            </OperationalButton>
                          )}
                          {(m.status === "autorizado" || m.status === "encerrado") && (
                            <OperationalButton data-arato-button="secondary" onClick={() => imprimirDamdfeDe(m)} style={{ padding: "4px 10px", border: "0.5px solid var(--border-table)", borderRadius: 6, background: "transparent", cursor: "pointer", fontSize: 11, color: "#111111", fontWeight: 600 }}>
                              DAMDFE
                            </OperationalButton>
                          )}
                          {(m.status === "rascunho" || m.status === "autorizado") && (
                            <OperationalButton data-arato-button="secondary" onClick={() => abrirEditar(m)} style={{ padding: "4px 10px", border: "0.5px solid var(--border-table)", borderRadius: 6, background: "transparent", cursor: "pointer", fontSize: 11, color: "var(--text-2)" }}>
                              {m.status === "autorizado" ? "CIOT" : "Editar"}
                            </OperationalButton>
                          )}
                          {m.status === "autorizado" && (
                            <OperationalButton data-arato-button="danger" onClick={() => cancelar(m)} style={{ padding: "4px 10px", border: "0.5px solid #E24B4A50", borderRadius: 6, background: "#FCEBEB", cursor: "pointer", fontSize: 11, color: "#791F1F" }}>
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
          </div>
        )}

        {/* Nota sobre DAEE */}
        <div style={{ marginTop: 16, padding: "10px 14px", background: "#E8E8E8", borderRadius: 8, fontSize: 12, color: "#0D0D0D" }}>
          <strong>MDF-e obrigatório</strong> para transporte interestadual de cargas e sempre que houver múltiplos documentos fiscais por veículo.
          Motoristas <strong>TAC</strong>: CIOT gerado automaticamente via API ANTT. Motoristas <strong>CLT</strong> (frota própria): isento de CIOT.
        </div>
      </main>

      {/* ══════════════════════════════════════════════════════
          MODAL EMISSÃO MDF-e
      ══════════════════════════════════════════════════════ */}
      {modal && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(11,45,80,0.32)", display: "flex", alignItems: "flex-start", justifyContent: "center", zIndex:2000, overflowY: "auto", padding: "24px 0" }}>
          <div data-arato-dialog="page" style={{ background: "var(--bg-card)", borderRadius: 14, width: "100%", maxWidth: 780, margin: "0 20px", boxShadow: "0 4px 20px rgba(11,45,80,0.10)" }}>

            <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ padding: "18px 24px 14px", borderBottom: "0.5px solid var(--bg-tag)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div data-arato-dialog-body="true">
                <div data-arato-dialog-body="true" style={{ fontSize: 15, fontWeight: 700, color: "var(--text-1)" }}>{mdfeEdit ? `MDF-e ${mdfeEdit.numero_mdfe}/${mdfeEdit.serie}` : "Emitir MDF-e"}</div>
                <div data-arato-dialog-body="true" style={{ fontSize: 12, color: "var(--text-3)", marginTop: 2 }}>Manifesto de Documentos Fiscais Eletrônico</div>
              </div>
              <OperationalButton data-arato-button="icon" onClick={() => setModal(false)} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 20, color: "var(--text-3)" }}>×</OperationalButton>
            </div>

            <div data-arato-tabs="true" data-arato-dialog-body="true" style={{ display: "flex", gap: 4, padding: "0 24px", borderBottom: "0.5px solid var(--bg-tag)" }}>
              {([["dados", "Dados do MDF-e"], ["seguro", "Seguro e Averbação"]] as const).map(([k, t]) => (
                <OperationalButton data-arato-tab-active={abaModal === (k)} data-arato-tab="true" data-arato-button="toggle" key={k} onClick={() => setAbaModal(k)} style={{ padding: "10px 14px", background: "none", border: "none", borderBottom: abaModal === k ? "2px solid #111111" : "2px solid transparent", fontSize: 13, fontWeight: abaModal === k ? 600 : 400, color: abaModal === k ? "var(--text-1)" : "var(--text-3)", cursor: "pointer" }}>{t}</OperationalButton>
              ))}
            </div>

            {abaModal === "seguro" && (
              <div data-arato-fields="true" style={{ padding: "20px 24px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                {err && <div style={{ gridColumn: "1 / -1", background: "#FCEBEB", border: "0.5px solid #F5C6C6", borderRadius: 8, padding: "10px 14px", fontSize: 13, color: "#791F1F" }}>{err}</div>}
                <div style={{ gridColumn: "1 / -1", fontSize: 12, color: "var(--text-3)" }}>
                  Seguro da Carga (RCTR-C) deste MDF-e. Campos em branco usam o cadastro da transportadora em Parâmetros → MDF-e; o que for preenchido aqui vale só para este manifesto. Necessário quando o transporte é prestação de serviço (com CT-e); carga própria não exige seguro.
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Seguradora</label>
                  <input value={form.seguradora_nome} onChange={e => setForm(f => ({ ...f, seguradora_nome: e.target.value }))} style={inp} placeholder="Ex: Porto Seguro Cia de Seguros Gerais" />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>CNPJ da Seguradora</label>
                  <input value={form.seguradora_cnpj} onChange={e => setForm(f => ({ ...f, seguradora_cnpj: e.target.value }))} style={inp} placeholder="00.000.000/0001-00" />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Nº da Apólice</label>
                  <input value={form.apolice_numero} onChange={e => setForm(f => ({ ...f, apolice_numero: e.target.value }))} style={inp} />
                </div>
                <div style={{ gridColumn: "1 / -1", borderTop: "0.5px solid var(--bg-tag)", paddingTop: 12, fontSize: 12, color: "var(--text-3)" }}>
                  <strong style={{ color: "var(--text-2)" }}>Pagamento do frete</strong> — exigido em carga lotação (um único CT-e/NF-e, SEFAZ 302). Favorecido = transportadora emitente; valor = frete do CT-e. Em branco usa a chave PIX de Parâmetros → MDF-e.
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Chave PIX de quem recebe o frete</label>
                  <input value={form.pag_pix} onChange={e => setForm(f => ({ ...f, pag_pix: e.target.value }))} style={inp} placeholder="CNPJ, e-mail, telefone ou chave aleatória" />
                </div>
                <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <div><label data-arato-label="true" style={lbl}>Banco (alternativa)</label><input value={form.pag_cod_banco} onChange={e => setForm(f => ({ ...f, pag_cod_banco: e.target.value }))} style={inp} placeholder="001" /></div>
                  <div><label data-arato-label="true" style={lbl}>Agência</label><input value={form.pag_agencia} onChange={e => setForm(f => ({ ...f, pag_agencia: e.target.value }))} style={inp} placeholder="1234" /></div>
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Nº da Averbação (obrigatório p/ prestador de serviço)</label>
                  <input value={form.averbacao_numero} onChange={e => setForm(f => ({ ...f, averbacao_numero: e.target.value }))} style={inp} placeholder="Informe a averbação desta viagem" />
                </div>
              </div>
            )}

            <div data-arato-dialog-body="true" style={{ padding: "20px 24px", display: abaModal === "dados" ? "grid" : "none", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
              {err && <div style={{ gridColumn: "1 / -1", background: "#FCEBEB", border: "0.5px solid #F5C6C6", borderRadius: 8, padding: "10px 14px", fontSize: 13, color: "#791F1F" }}>{err}</div>}

              {/* ── CT-e vinculados — primeiro campo do formulário: marcar aqui já preenche
                  veículo, motorista, origem e chave de NF-e (o que o CT-e já sabe). Só o
                  percurso completo (destino/fim + UFs intermediárias) continua manual, porque o
                  CT-e não tem o trajeto rodoviário inteiro, só origem/destino do frete. Pedido
                  do dono 23/09/2026 — antes ficava no fim do formulário e não preenchia nada. ── */}
              <div data-arato-dialog-body="true" style={divider}>CT-e Vinculados</div>
              <div data-arato-dialog-body="true" style={{ gridColumn: "1 / -1" }}>
                {ctes.length === 0 ? (
                  <div style={{ fontSize: 12, color: "var(--text-muted)", padding: "8px 0" }}>Nenhum CT-e autorizado disponível. Emita e autorize CT-e antes de emitir o MDF-e.</div>
                ) : (
                  <div data-arato-panel="true" style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 200, overflowY: "auto", border: "0.5px solid var(--border-table)", borderRadius: 8, padding: 10 }}>
                    {ctes.map(c => {
                      const sel = form.cte_ids.includes(c.id);
                      return (
                        <label data-arato-label="true" key={c.id} style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", padding: "6px 8px", borderRadius: 6, background: sel ? "#E8E8E8" : "var(--bg-card)", border: `0.5px solid ${sel ? "#11111150" : "transparent"}` }}>
                          <input type="checkbox" checked={sel} onChange={() => toggleCte(c.id)} style={{ width: 14, height: 14 }} />
                          <span style={{ fontSize: 12, flex: 1 }}>
                            <strong>CT-e {c.numero_cte}/{c.serie}</strong> — {c.remetente_nome} → {c.destinatario_nome}
                            <span style={{ color: "var(--text-3)", marginLeft: 8 }}>{fmtBRL(c.valor_frete)}</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
                <div style={{ fontSize: 11, color: "var(--text-3)", marginTop: 6 }}>Marcar um CT-e preenche veículo, motorista, origem e chave de NF-e automaticamente (só se os campos ainda estiverem vazios) — revise antes de emitir.</div>
              </div>

              {/* ── Identificação ── */}
              <div data-arato-dialog-body="true" style={divider}>Identificação</div>
              <div data-arato-dialog-body="true" style={{ gridColumn: "1 / -1" }}>
                <label data-arato-label="true" style={lbl}>Emitente do MDF-e (transportadora)</label>
                <SelectField value={emitenteEfetivo} onChange={e => { setForm(f => ({ ...f, emitente_id: e.target.value })); setCiotGerado(null); setCiotReservado(""); setCiotErro(""); }} style={inp}>
                  <option value="">{emitentesSel.length ? "— Automático (transportadora do CT-e ou produtor da NF-e) —" : "Nenhuma empresa cadastrada"}</option>
                  {empresasTransp.length > 0 && (
                    <optgroup label="Empresas">
                      {empresasTransp.map(e => <option key={e.id} value={e.id}>{e.razao_social ?? e.nome} — {e.cpf_cnpj}</option>)}
                    </optgroup>
                  )}
                  {produtoresPf.length > 0 && (
                    <optgroup label="Produtores — carga própria">
                      {produtoresPf.map(p => <option key={p.id} value={p.id}>{p.nome} — CPF {p.cpf_cnpj.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4")}</option>)}
                    </optgroup>
                  )}
                </SelectField>
                {emitenteEfetivo.startsWith("pf:") && (
                  <div style={{ fontSize: 11, color: "#555", marginTop: 4 }}>
                    Produtor pessoa física: sai como Carga Própria, com o CPF, a IE da fazenda de origem e o certificado e-CPF do produtor.
                    {!form.emitente_id && <span> Escolhido pelas NF-e da carga.</span>}
                    {!docsComMdfe.has(emitenteEfetivo.slice(3)) && <span style={{ color: "#A93226" }}> Configure a série e o número dele em Configurações → Parâmetros Fiscais (NF-e), aba MDF-e.</span>}
                  </div>
                )}
                {(() => {
                  const sel = empresasTransp.find(e => e.id === form.emitente_id);
                  const cte = ctes.find(c => form.cte_ids.includes(c.id));
                  if (sel && cte?.emitente_cnpj && sel.cpf_cnpj.replace(/\D/g, "") !== cte.emitente_cnpj.replace(/\D/g, ""))
                    return <div style={{ fontSize: 11, color: "#A93226", marginTop: 4 }}>Atenção: o CT-e vinculado foi emitido por outra empresa ({cte.emitente_cnpj}). Confirme que o MDF-e deve sair por {sel.razao_social ?? sel.nome}.</div>;
                  return null;
                })()}
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Nº MDF-e</label>
                <input value={form.numero_mdfe} onChange={e => setForm(f => ({ ...f, numero_mdfe: e.target.value }))} style={inp} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Série</label>
                <input value={form.serie} onChange={e => setForm(f => ({ ...f, serie: e.target.value }))} style={inp} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Data de Emissão</label>
                <InputData type="date" value={form.data_emissao} onChange={e => setForm(f => ({ ...f, data_emissao: e.target.value }))} style={inp} />
              </div>

              {/* ── Percurso ── */}
              <div data-arato-dialog-body="true" style={divider}>Percurso</div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>UF de Início</label>
                <SelectField value={form.uf_inicio} onChange={e => setForm(f => ({ ...f, uf_inicio: e.target.value }))} style={inp}>
                  {UFS.map(u => <option key={u} value={u}>{u}</option>)}
                </SelectField>
              </div>
              <div data-arato-dialog-body="true" style={{ gridColumn: "2 / 3" }}>
                <label data-arato-label="true" style={lbl}>Município de Início (carregamento)</label>
                <input value={form.municipio_inicio}
                  onChange={e => setForm(f => ({ ...f, municipio_inicio: e.target.value }))}
                  onBlur={async e => { const v = e.target.value.trim(); if (v && !form.ibge_inicio) { const ibge = await buscarIbgeMdfe(v, form.uf_inicio); if (ibge) setForm(f => ({ ...f, ibge_inicio: ibge })); } }}
                  style={inp} placeholder="Nova Mutum" />
              </div>
              <div data-arato-dialog-body="true" style={{ gridColumn: "3 / -1" }}>
                <label data-arato-label="true" style={lbl}>Cód. IBGE Início {form.ibge_inicio ? <span style={{ color: "#16A34A", fontWeight: 600 }}>✓</span> : <span style={{ color: "#E24B4A" }}>*</span>}</label>
                <div style={{ display: "flex", gap: 4 }}>
                  <input value={form.ibge_inicio} onChange={e => setForm(f => ({ ...f, ibge_inicio: e.target.value.replace(/\D/g, "") }))} style={{ ...inp, fontFamily: "monospace" }} placeholder="5106224" maxLength={7} />
                  <OperationalButton data-arato-button="secondary" type="button" title="Buscar de novo pelo Município de Início"
                    onClick={async () => { const ibge = await buscarIbgeMdfe(form.municipio_inicio, form.uf_inicio); if (ibge) setForm(f => ({ ...f, ibge_inicio: ibge })); else alert("Município não encontrado — confira o nome digitado."); }}
                    style={{ padding: "0 10px", borderRadius: 8, border: "0.5px solid var(--border-table)", background: "var(--bg-card)", cursor: "pointer", fontSize: 13 }}>
                    🔄
                  </OperationalButton>
                </div>
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>UF de Destino (fim)</label>
                <SelectField value={form.uf_fim} onChange={e => setForm(f => ({ ...f, uf_fim: e.target.value }))} style={inp}>
                  {UFS.map(u => <option key={u} value={u}>{u}</option>)}
                </SelectField>
              </div>
              <div data-arato-dialog-body="true" style={{ gridColumn: "2 / -1" }}>
                <label data-arato-label="true" style={lbl}>UFs do Percurso Intermediário (opcional)</label>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {UFS.filter(u => u !== form.uf_inicio && u !== form.uf_fim).map(u => {
                    const sel = form.percurso_ufs.includes(u);
                    return (
                      <OperationalButton data-arato-button="toggle" key={u} type="button"
                        onClick={() => setForm(f => ({ ...f, percurso_ufs: sel ? f.percurso_ufs.filter(x => x !== u) : [...f.percurso_ufs, u] }))}
                        style={{ padding: "3px 8px", borderRadius: 6, fontSize: 11, border: `1px solid ${sel ? "#111111" : "var(--border-table)"}`, background: sel ? "#E8E8E8" : "var(--bg-card)", cursor: "pointer", color: sel ? "#0D0D0D" : "var(--text-2)", fontWeight: sel ? 600 : 400 }}>
                        {u}
                      </OperationalButton>
                    );
                  })}
                </div>
              </div>

              {/* ── Veículo & Motorista ── */}
              <div data-arato-dialog-body="true" style={divider}>Veículo & Motorista</div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Veículo</label>
                <SeletorConjunto contaId={contaId} fazendaIds={fazendaIds} veiculos={veiculos} style={inp}
                  veiculoId={form.veiculo_id} conjuntoId={form.conjunto_id} implementoIds={form.implemento_ids}
                  onChange={sel => {
                    setForm(f => ({ ...f, ...sel }));
                    // CIOT: placas das carretas vêm do conjunto (antes digitadas à mão a cada viagem).
                    setCiotForm(c => ({ ...c, implementos: sel.implemento_ids.map(id => veiculos.find(v => v.id === id)?.placa ?? "").filter(Boolean).join(", ") }));
                    setCiotSemImpl(sel.implemento_ids.length === 0 && !!sel.veiculo_id);
                    // Conjunto/veículo cadastrado traz o motorista habitual do cavalo (se ainda vazio)
                    const cav = veiculos.find(v => v.id === sel.veiculo_id) as { motorista_habitual_id?: string | null } | undefined;
                    const mot = cav?.motorista_habitual_id ? motoristas.find(m => m.id === cav.motorista_habitual_id) : undefined;
                    if (mot) setForm(f => f.motorista_nome.trim() ? f : { ...f, motorista_id: mot.id, motorista_nome: mot.nome, motorista_cpf: mot.cpf ?? "" });
                  }}
                  manual={form.veiculo_manual} exigeMdfe
                  onManual={m => { setForm(f => ({ ...f, veiculo_manual: m })); if (m) { setCiotForm(c => ({ ...c, implementos: m.reboques.map(r => r.placa).filter(Boolean).join(", ") })); setCiotSemImpl(m.reboques.length === 0); } }} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Motorista</label>
                {/* Digite livre (sem precisar cadastrar) ou escolha uma sugestão do cadastro. */}
                <CampoMotorista id="mdfe-motoristas" motoristas={motoristas} style={inp}
                  valor={{ motorista_id: form.motorista_id ?? "", motorista_nome: form.motorista_nome, motorista_cpf: form.motorista_cpf ?? "" }}
                  onChange={v => setForm(f => ({ ...f, ...v }))} />
              </div>
              <div data-arato-dialog-body="true" />

              {/* ── CIOT (TAC) ── */}
              {(() => {
                const mot = resolverMotorista(form);
                const vei = veiculos.find(v => v.id === form.veiculo_id);
                // Regra em lib/mdfe/ciot-regra.ts: motorista TAC ou veículo de terceiro exige CIOT.
                if (!ciotExigido({ tpEmit: "1", motoristaTipo: mot?.tipo, veiculoProprietarioTipo: vei?.proprietario_tipo })) return null;
                const NATUREZAS = [["2101","Soja"],["2102","Milho"],["2103","Algodão"],["2202","Granel vegetal"],["2201","Fertilizantes"],["4101","Carga geral"]];
                const PGTOS    = [["6","PIX"]];
                return <>
                  <div style={{ ...divider, color: ciotGerado ? "#16A34A" : "#C9921B", borderTopColor: ciotGerado ? "#16A34A40" : "#C9921B40" }}>
                    CIOT — {ciotGerado ? `✓ Gerado: ${ciotGerado.id}` : "CIOT obrigatório em todo frete remunerado (ANTT, desde 24/05/2026)"}
                  </div>
                  {ciotGerado ? (
                    <div style={{ gridColumn:"1/-1", background:"#F0FDF4", border:"0.5px solid #16A34A50", borderRadius:8, padding:"12px 16px", display:"flex", gap:20, alignItems:"center", flexWrap:"wrap" }}>
                      <div>
                        <div style={{ fontSize:10, color:"#16A34A", fontWeight:700 }}>CIOT</div>
                        <div style={{ fontSize:18, fontWeight:700, fontFamily:"monospace", letterSpacing:2 }}>{ciotGerado.id}</div>
                      </div>
                      <div>
                        <div style={{ fontSize:10, color:"var(--text-2)" }}>Cód. Verificador</div>
                        <div style={{ fontSize:15, fontFamily:"monospace" }}>{ciotGerado.cv}</div>
                      </div>
                      {ciotGerado.protocolo && <div>
                        <div style={{ fontSize:10, color:"var(--text-2)" }}>Protocolo</div>
                        <div style={{ fontSize:12, fontFamily:"monospace", color:"var(--text-2)" }}>{ciotGerado.protocolo}</div>
                      </div>}
                      <OperationalButton data-arato-button="secondary" type="button" onClick={resetCiot} style={{ marginLeft:"auto", padding:"6px 14px", border:"0.5px solid #C9921B50", borderRadius:8, background:"#FBF3E0", color:"#7A5400", fontSize:12, cursor:"pointer" }}>
                        Gerar novo
                      </OperationalButton>
                    </div>
                  ) : (
                    <>
                      {ciotErro && <div style={{ gridColumn:"1/-1", background:"#FCEBEB", border:"0.5px solid #F5C6C6", borderRadius:8, padding:"8px 14px", fontSize:12, color:"#791F1F" }}>{ciotErro}</div>}
                      <div>
                        <label data-arato-label="true" style={lbl}>Valor do Frete (R$) *</label>
                        <input style={inp} placeholder="4500.00" value={ciotForm.valor_frete} onChange={e => setCiotForm(f => ({ ...f, valor_frete: e.target.value }))} />
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Data Fim da Viagem *</label>
                        <InputData type="date" style={inp} value={ciotForm.data_fim} onChange={e => setCiotForm(f => ({ ...f, data_fim: e.target.value }))} />
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Distância (km) *</label>
                        <input style={inp} placeholder="ex.: 850 (km rodoviários)" value={ciotForm.distancia_km} onChange={e => setCiotForm(f => ({ ...f, distancia_km: e.target.value }))} />
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>CEP Origem *</label>
                        <input style={{ ...inp, fontFamily:"monospace" }} placeholder="78450-000" value={ciotForm.cep_origem} onChange={e => setCiotForm(f => ({ ...f, cep_origem: e.target.value }))} />
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Placa(s) do implemento/carreta *</label>
                        <input style={{ ...inp, textTransform: "uppercase" }} placeholder="ex.: ABC1D23, ABC1D24" value={ciotForm.implementos} disabled={ciotSemImpl} onChange={e => setCiotForm(f => ({ ...f, implementos: e.target.value }))} />
                        <label data-arato-label="true" style={{ fontSize: 11, color: "var(--text-3)", display: "flex", gap: 6, alignItems: "center", marginTop: 4 }}><input type="checkbox" checked={ciotSemImpl} onChange={e => setCiotSemImpl(e.target.checked)} /> Caminhão simples (sem implemento)</label>
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Cód. IBGE Município Origem *</label>
                        <input style={{ ...inp, fontFamily:"monospace" }} placeholder="5106224" maxLength={7} value={ciotForm.ibge_origem} onChange={e => setCiotForm(f => ({ ...f, ibge_origem: e.target.value.replace(/\D/g,"") }))} />
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>CEP Destino *</label>
                        <input style={{ ...inp, fontFamily:"monospace" }} placeholder="opcional com o IBGE (ex.: 11015-000)" value={ciotForm.cep_destino} onChange={e => setCiotForm(f => ({ ...f, cep_destino: e.target.value }))} />
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Cód. IBGE Município Destino *</label>
                        <input style={{ ...inp, fontFamily:"monospace" }} placeholder="3548708" maxLength={7} value={ciotForm.ibge_destino} onChange={e => setCiotForm(f => ({ ...f, ibge_destino: e.target.value.replace(/\D/g,"") }))} />
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Natureza da Carga</label>
                        <SelectField style={inp} value={ciotForm.natureza} onChange={e => setCiotForm(f => ({ ...f, natureza: e.target.value }))}>
                          {NATUREZAS.map(([v,l]) => <option key={v} value={v}>{l}</option>)}
                        </SelectField>
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Peso (toneladas)</label>
                        <input style={inp} placeholder="28.5" value={ciotForm.peso_ton} onChange={e => setCiotForm(f => ({ ...f, peso_ton: e.target.value }))} />
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Forma de Pagamento</label>
                        <SelectField style={inp} value={ciotForm.tipo_pagamento} onChange={e => setCiotForm(f => ({ ...f, tipo_pagamento: e.target.value }))}>
                          {PGTOS.map(([v,l]) => <option key={v} value={v}>{l}</option>)}
                        </SelectField>
                      </div>
                      {ciotForm.tipo_pagamento === "6" && (
                        <div style={{ gridColumn:"2/-1" }}>
                          <label data-arato-label="true" style={lbl}>Chave PIX do Motorista</label>
                          <input style={{ ...inp, fontFamily:"monospace" }} placeholder={mot?.cpf ?? "CPF do motorista"} value={ciotForm.chave_pix} onChange={e => setCiotForm(f => ({ ...f, chave_pix: e.target.value }))} />
                          <div style={{ fontSize:10, color:"var(--text-3)", marginTop:3 }}>Deixe em branco para usar o CPF do motorista como chave PIX</div>
                        </div>
                      )}
                      <div data-arato-panel="true" style={{ gridColumn: "1/-1", display: "flex", alignItems: "flex-end", gap: 10, flexWrap: "wrap", padding: "10px 12px", border: "0.5px dashed var(--border-table)", borderRadius: 8 }}>
                        <div style={{ flex: "1 1 200px" }}><label data-arato-label="true" style={lbl}>Já emitiu o CIOT no site? Informe o número (12 dígitos)</label><input style={{ ...inp, fontFamily: "monospace" }} maxLength={14} value={ciotManual.codigo} onChange={e => setCiotManual(m => ({ ...m, codigo: e.target.value }))} placeholder="000000000000" /></div>
                        <div style={{ flex: "0 1 140px" }}><label data-arato-label="true" style={lbl}>Cód. verificador</label><input style={inp} value={ciotManual.cv} onChange={e => setCiotManual(m => ({ ...m, cv: e.target.value }))} /></div>
                        <OperationalButton data-arato-button="secondary" type="button" onClick={() => {
                          const cod = ciotManual.codigo.replace(/\D/g, "");
                          if (cod.length !== 12) { setCiotErro("O CIOT tem 12 dígitos."); return; }
                          setCiotGerado({ id: cod, cv: ciotManual.cv.trim(), protocolo: "" }); setCiotErro("");
                        }} style={{ padding: "8px 16px", border: "0.5px solid #C9921B", borderRadius: 8, background: "#FBF3E0", color: "#7A5400", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>Usar este CIOT</OperationalButton>
                      </div>
                      <div data-arato-dialog-actions="true" style={{ gridColumn:"1/-1", display:"flex", justifyContent:"flex-end" }}>
                        <OperationalButton data-arato-button="toggle" type="button" onClick={gerarCiot} disabled={gerandoCiot} style={{ padding:"8px 24px", background: gerandoCiot ? "var(--text-muted)" : "#C9921B", color:"#fff", border:"none", borderRadius:8, fontWeight:700, fontSize:13, cursor: gerandoCiot ? "default":"pointer" }}>
                          {gerandoCiot ? "Gerando CIOT…" : "🔗 Gerar CIOT via ANTT"}
                        </OperationalButton>
                      </div>
                    </>
                  )}
                </>;
              })()}

              {/* ── NF-e avulsas ── */}
              <div data-arato-dialog-body="true" style={divider}>NF-e Avulsas (por chave de acesso)</div>
              <div data-arato-dialog-body="true" style={{ gridColumn: "1 / -1", display: "flex", flexDirection: "column", gap: 6 }}>
                {form.nfe_chaves.map((chave, idx) => (
                  <div key={idx} style={{ display: "flex", gap: 6 }}>
                    <input value={chave} onChange={e => {
                      const arr = [...form.nfe_chaves];
                      arr[idx] = e.target.value;
                      setForm(f => ({ ...f, nfe_chaves: arr }));
                    }} placeholder={`Chave de acesso ${idx + 1} (44 dígitos)`} maxLength={44} style={{ ...inp, fontFamily: "monospace", fontSize: 12 }} />
                    {form.nfe_chaves.length > 1 && (
                      <OperationalButton data-arato-button="danger" type="button" onClick={() => setForm(f => ({ ...f, nfe_chaves: f.nfe_chaves.filter((_, i) => i !== idx) }))} style={{ padding: "0 10px", border: "0.5px solid #E24B4A50", borderRadius: 8, background: "#FCEBEB", cursor: "pointer", color: "#791F1F", fontSize: 14 }}>×</OperationalButton>
                    )}
                  </div>
                ))}
                <OperationalButton data-arato-button="secondary" type="button" onClick={() => setForm(f => ({ ...f, nfe_chaves: [...f.nfe_chaves, ""] }))} style={{ ...btnR, fontSize: 12, padding: "6px 14px", alignSelf: "flex-start" }}>+ Adicionar NF-e</OperationalButton>
                {/* Sem CT-e, a descarga vem das NF-e: local de entrega ou destinatário do XML (notas emitidas pelo Arato).
                    Nota emitida fora do Arato: informe aqui (UF = UF Fim do MDF-e). */}
                {!form.cte_ids.length && form.nfe_chaves.some(c => c.trim()) && (
                  <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 8, marginTop: 4 }}>
                    <div>
                      <label data-arato-label="true" style={lbl}>Município de descarga ({form.uf_fim})</label>
                      <input value={form.descarga_nome} placeholder="Automático pela NF-e emitida no Arato"
                        onChange={e => setForm(f => ({ ...f, descarga_nome: e.target.value, descarga_ibge: "" }))}
                        onBlur={async e => { const v = e.target.value.trim(); if (v && !form.descarga_ibge) { const ibge = await buscarIbgeMdfe(v, form.uf_fim); if (ibge) setForm(f => ({ ...f, descarga_ibge: ibge })); } }}
                        style={inp} />
                    </div>
                    <div>
                      <label data-arato-label="true" style={lbl}>Cód. IBGE descarga {form.descarga_ibge ? <span style={{ color: "#16A34A", fontWeight: 600 }}>✓</span> : null}</label>
                      <input value={form.descarga_ibge} onChange={e => setForm(f => ({ ...f, descarga_ibge: e.target.value.replace(/\D/g, "").slice(0, 7) }))} style={{ ...inp, fontFamily: "monospace" }} placeholder="—" maxLength={7} />
                    </div>
                  </div>
                )}
              </div>

              {/* ── Carga ── */}
              <div data-arato-dialog-body="true" style={divider}>Dados da Carga</div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Produto predominante</label>
                <input value={form.produto_predominante.descricao} maxLength={120} onChange={e => setForm(f => ({ ...f, produto_predominante: { ...f.produto_predominante, descricao: e.target.value } }))} placeholder="Descrição do produto transportado" style={inp} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Tipo de carga</label>
                <SelectField value={form.produto_predominante.tipo_carga} onChange={e => setForm(f => ({ ...f, produto_predominante: { ...f.produto_predominante, tipo_carga: e.target.value } }))} style={inp}>
                  <option value="">Selecione</option>
                  {TIPOS_CARGA.map(([codigo, nome]) => <option key={codigo} value={codigo}>{codigo} — {nome}</option>)}
                </SelectField>
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>NCM do produto</label>
                <input value={form.produto_predominante.ncm} maxLength={8} onChange={e => setForm(f => ({ ...f, produto_predominante: { ...f.produto_predominante, ncm: e.target.value.replace(/\D/g, "") } }))} style={inp} />
              </div>
              <div data-arato-dialog-body="true" style={{ gridColumn: "1 / -1", fontSize: 12, color: "var(--text-3)" }}>Para carga lotação, informe os CEPs dos locais reais de carga e descarga. São exigidos quando há um único documento vinculado nas operações sujeitas à regra de lotação.</div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>CEP do carregamento</label>
                <input value={form.produto_predominante.cep_carregamento} maxLength={9} onChange={e => setForm(f => ({ ...f, produto_predominante: { ...f.produto_predominante, cep_carregamento: e.target.value.replace(/\D/g, "").slice(0, 8) } }))} style={inp} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>CEP do descarregamento</label>
                <input value={form.produto_predominante.cep_descarregamento} maxLength={9} onChange={e => setForm(f => ({ ...f, produto_predominante: { ...f.produto_predominante, cep_descarregamento: e.target.value.replace(/\D/g, "").slice(0, 8) } }))} style={inp} />
              </div>
              <div data-arato-dialog-body="true" />
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Peso Total (kg)</label>
                <InputMonetario value={form.peso_total_kg} onChange={v => setForm(f => ({ ...f, peso_total_kg: v }))} style={inp} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Valor Total da Carga (R$)</label>
                <InputMonetario value={form.valor_total_carga} onChange={v => setForm(f => ({ ...f, valor_total_carga: v }))} style={inp} />
              </div>
              <div data-arato-dialog-body="true" />
              <div data-arato-dialog-body="true" style={{ gridColumn: "1 / -1" }}>
                <label data-arato-label="true" style={lbl}>Observação</label>
                <textarea value={form.observacao} onChange={e => setForm(f => ({ ...f, observacao: e.target.value }))} rows={2} style={{ ...inp, resize: "vertical" }} />
              </div>
            </div>

            <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ padding: "14px 24px 18px", borderTop: "0.5px solid var(--bg-tag)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div data-arato-dialog-body="true" style={{ fontSize: 12, color: "var(--text-3)" }}>
                TAC: CIOT gerado via API ANTT · CLT: isento · Transmissão MDF-e via SEFAZ
              </div>
              <div data-arato-dialog-body="true" style={{ display: "flex", gap: 10 }}>
                <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => setModal(false)}>Cancelar</OperationalButton>
                <OperationalButton data-arato-button="toggle" onClick={salvar} disabled={saving} style={{ ...btnV, background: saving ? "var(--text-muted)" : "#111111", cursor: saving ? "default" : "pointer" }}>
                  {saving ? "Salvando…" : (mdfeEdit ? "Salvar alterações" : "Salvar MDF-e")}
                </OperationalButton>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════
          MODAL ENCERRAMENTO
      ══════════════════════════════════════════════════════ */}

      {faltaVeic && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(11,45,80,0.32)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2000 }}>
          <div data-arato-dialog="form" style={{ background: "var(--bg-card)", borderRadius: 14, width: "100%", maxWidth: 520, margin: "0 20px", padding: 22 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: "var(--text-1)", marginBottom: 4 }}>Falta tara/capacidade para o MDF-e {faltaVeic.mdfe.numero_mdfe}</div>
            <div style={{ fontSize: 12, color: "var(--text-2)", marginBottom: 12 }}>A SEFAZ exige a tara do cavalo e a tara e a capacidade de cada carreta. O que você preencher fica salvo no cadastro do veículo e o MDF-e é transmitido em seguida.</div>
            <div style={{ display: "grid", gap: 8 }}>
              {faltaVeic.itens.map((i, k) => (
                <div key={i.id} style={{ display: "grid", gridTemplateColumns: "1fr 120px 120px", gap: 8, alignItems: "end" }}>
                  <div style={{ fontSize: 13, fontWeight: 600, paddingBottom: 8 }}>{i.placa} <span style={{ fontSize: 11, fontWeight: 400, color: "var(--text-3)" }}>{i.implemento ? "carreta" : "cavalo"}</span></div>
                  <div><label style={{ fontSize: 11, color: "var(--text-2)", display: "block", marginBottom: 3 }}>Tara (kg) *</label>
                    <input value={i.tara} inputMode="numeric" onChange={e => setFaltaVeic(p => p ? { ...p, itens: p.itens.map((x, j) => j === k ? { ...x, tara: e.target.value.replace(/\D/g, "") } : x) } : p)} style={{ ...inp, width: "100%" }} placeholder="ex.: 7500" /></div>
                  <div>{i.implemento && <><label style={{ fontSize: 11, color: "var(--text-2)", display: "block", marginBottom: 3 }}>Capacidade (kg) *</label>
                    <input value={i.cap} inputMode="numeric" onChange={e => setFaltaVeic(p => p ? { ...p, itens: p.itens.map((x, j) => j === k ? { ...x, cap: e.target.value.replace(/\D/g, "") } : x) } : p)} style={{ ...inp, width: "100%" }} placeholder="ex.: 25000" /></>}</div>
                </div>
              ))}
            </div>
            {faltaErro && <div style={{ marginTop: 10, padding: 8, background: "#FEF2F2", color: "#B91C1C", borderRadius: 8, fontSize: 12 }}>{faltaErro}</div>}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
              <button type="button" onClick={() => setFaltaVeic(null)} style={{ padding: "8px 16px", borderRadius: 8, border: "0.5px solid var(--border-table)", background: "transparent", cursor: "pointer", fontSize: 13 }}>Cancelar</button>
              <button type="button" onClick={salvarTarasEAutorizar} style={{ padding: "8px 18px", borderRadius: 8, border: "none", background: "#1A6B3C", color: "#fff", fontWeight: 600, cursor: "pointer", fontSize: 13 }}>Salvar e transmitir</button>
            </div>
          </div>
        </div>
      )}

      {modalChave && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(11,45,80,0.32)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2000 }}>
          <div data-arato-dialog="form" style={{ background: "var(--bg-card)", borderRadius: 14, width: "100%", maxWidth: 560, margin: "0 20px", padding: 24 }}>
            <div data-arato-dialog-body="true" style={{ fontSize: 15, fontWeight: 700, color: "var(--text-1)" }}>Encerrar MDF-e por chave</div>
            <div data-arato-dialog-body="true" style={{ fontSize: 12, color: "var(--text-3)", margin: "4px 0 16px" }}>Para MDF-e que ficou aberto na SEFAZ e bloqueia a placa (&quot;Existe MDF-e não encerrado…&quot;) — mesmo emitido em outro sistema. Usa o certificado do emitente que está na chave.</div>
            <label data-arato-label="true" style={lbl}>Chave de Acesso (44 dígitos)</label>
            <input value={chaveForm.chave} onChange={e => setChaveForm(f => ({ ...f, chave: e.target.value }))} style={inp} placeholder="Chave do MDF-e não encerrado" />
            <label data-arato-label="true" style={{ ...lbl, marginTop: 10 }}>Protocolo de Autorização (15 dígitos)</label>
            <input value={chaveForm.protocolo} onChange={e => setChaveForm(f => ({ ...f, protocolo: e.target.value }))} style={inp} placeholder="Ex: 951260021390502" />
            <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 80px", gap: 10, marginTop: 10 }}>
              <div data-arato-dialog-body="true"><label data-arato-label="true" style={lbl}>Data</label><InputData type="date" value={chaveForm.data} onChange={e => setChaveForm(f => ({ ...f, data: e.target.value }))} style={inp} /></div>
              <div data-arato-dialog-body="true"><label data-arato-label="true" style={lbl}>Município de encerramento</label><input value={chaveForm.municipio} onChange={e => setChaveForm(f => ({ ...f, municipio: e.target.value }))} style={inp} /></div>
              <div data-arato-dialog-body="true"><label data-arato-label="true" style={lbl}>UF</label><SelectField value={chaveForm.uf} onChange={e => setChaveForm(f => ({ ...f, uf: e.target.value }))} style={inp}><option value="">UF</option>{UFS.map(u => <option key={u} value={u}>{u}</option>)}</SelectField></div>
            </div>
            {chaveMsg && <div style={{ marginTop: 12, fontSize: 12, padding: "8px 12px", borderRadius: 8, background: chaveMsg.ok ? "#EAF7EE" : "#FCEBEB", color: chaveMsg.ok ? "#166534" : "#791F1F" }}>{chaveMsg.txt}</div>}
            <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 18 }}>
              <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => setModalChave(false)}>Fechar</OperationalButton>
              <OperationalButton data-arato-button="primary" onClick={encerrarPorChave} disabled={chaveSaving || chaveForm.chave.replace(/\D/g, "").length !== 44 || !chaveForm.uf || !chaveForm.data || !chaveForm.municipio.trim()} style={{ ...btnV, opacity: chaveSaving ? .6 : 1 }}>{chaveSaving ? "Encerrando…" : "Encerrar na SEFAZ"}</OperationalButton>
            </div>
          </div>
        </div>
      )}

      {modalEnc && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex:2000 }}>
          <div data-arato-dialog="form" style={{ background: "var(--bg-card)", borderRadius: 14, width: "100%", maxWidth: 420, margin: "0 20px", boxShadow: "0 4px 20px rgba(11,45,80,0.10)" }}>
            <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ padding: "18px 22px 14px", borderBottom: "0.5px solid var(--bg-tag)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div data-arato-dialog-body="true">
                <div data-arato-dialog-body="true" style={{ fontSize: 15, fontWeight: 700, color: "var(--text-1)" }}>Encerrar MDF-e</div>
                <div data-arato-dialog-body="true" style={{ fontSize: 12, color: "var(--text-3)", marginTop: 2 }}>MDF-e {modalEnc.numero_mdfe}/{modalEnc.serie} — {modalEnc.veiculo_placa}</div>
              </div>
              <OperationalButton data-arato-button="icon" onClick={() => setModalEnc(null)} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 20, color: "var(--text-3)" }}>×</OperationalButton>
            </div>
            <div data-arato-dialog-body="true" style={{ padding: "20px 22px", display: "flex", flexDirection: "column", gap: 12 }}>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Data de Encerramento</label>
                <InputData type="date" value={encForm.data_encerramento} onChange={e => setEncForm(f => ({ ...f, data_encerramento: e.target.value }))} style={inp} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>UF de Encerramento</label>
                <SelectField value={encForm.uf_encerramento} onChange={e => setEncForm(f => ({ ...f, uf_encerramento: e.target.value }))} style={inp}>
                  {UFS.map(u => <option key={u} value={u}>{u}</option>)}
                </SelectField>
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Município de Encerramento (destino)</label>
                <input value={encForm.municipio_encerramento} onChange={e => setEncForm(f => ({ ...f, municipio_encerramento: e.target.value }))} style={inp} placeholder="Cidade onde a carga foi entregue" />
              </div>
            </div>
            <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ padding: "14px 22px 18px", borderTop: "0.5px solid var(--bg-tag)", display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => setModalEnc(null)}>Cancelar</OperationalButton>
              <OperationalButton data-arato-button="toggle" onClick={encerrar} disabled={encSaving} style={{ ...btnV, background: encSaving ? "var(--text-muted)" : "#1A6B3C", cursor: encSaving ? "default" : "pointer" }}>
                {encSaving ? "Encerrando…" : "Confirmar Encerramento"}
              </OperationalButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function MdfePage() {
  return (
    <Suspense fallback={null}>
      <MdfePageInner />
    </Suspense>
  );
}
