"use client";
import { salvarCadastroFiscal } from "../../../lib/fiscal/cadastros";
import { grupoDoNcm, ncmsDoPadraoAgro, PADRAO_AGRO } from "../../../lib/fiscal/ncm-padrao";
import { lerPaginas } from "../../../lib/paginar";
import { lerAliquotasIbsCbs, aliquotaNaData, dataBR, type AliquotaIbsCbs } from "../../../lib/fiscal/ibs-cbs-aliquotas";
import VerificarCertificado from "../../../components/fiscal/VerificarCertificado";
import { OperationalButton, OperationalFilters, OperationalGrid } from "../../../components/OperationalUI";
import SelectField from "../../../components/SelectField";
import InputData from "../../../components/InputData";
import InputNumerico from "../../../components/InputNumerico";
import { confirmarAcao } from "../../../components/ConfirmarAcao";
import { useState, useEffect, useRef, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { supabase } from "../../../lib/supabase";
import type { ProdutorIE } from "../../../lib/supabase";
import { listarIEsDeMultiplosProdutores, buscarRegistroPorDocumentoNaConta } from "../../../lib/db";
import { useAuth } from "../../../components/AuthProvider";
import TopNav from "../../../components/TopNav";
import AppearanceSettings from "../../../components/AppearanceSettings";

// ─── Tipos ────────────────────────────────────────────────────────────────────
interface CfgModulo { [key: string]: string | number | boolean }

interface EmpresaMin { id: string; razao_social?: string; nome?: string; cpf_cnpj?: string; inscricao_est?: string; logradouro?: string; numero?: string; bairro?: string; municipio?: string; estado?: string; cep?: string; telefone?: string; municipio_ibge?: string | null; }
interface ProdutorMin { id: string; nome: string; cpf_cnpj?: string; inscricao_est?: string; logradouro?: string; numero?: string; complemento?: string; bairro?: string; municipio?: string; estado?: string; cep?: string; telefone?: string; municipio_ibge?: string | null; }
interface EmitterEntry { type: "empresa" | "produtor"; id: string; nome: string; cpf_cnpj?: string; moduloKey: string; }

interface NcmTributacao {
  versao?:number;
  vigencia_inicio?:string|null; vigencia_fim?:string|null;
  id: string;
  ncm: string;
  descricao: string;
  icms_cst_interno: string;
  icms_cst_externo: string;
  icms_aliq: number;
  icms_base_reduzida_pct: number;
  pis_cst: string;
  pis_aliq: number;
  cofins_cst: string;
  cofins_aliq: number;
  cfop_dentro: string;
  cfop_fora: string;
  ibs_estadual_aliq: number;
  ibs_municipal_aliq: number;
  cbs_aliq: number;
  ibs_cbs_reducao_pct: number;
  ibs_cbs_cst: string;
  ibs_cbs_cclasstrib: string;
  inf_cpl: string;
}

interface Transportadora {
  id: string; cnpj: string; razao_social: string;
  nome_fantasia?: string; rntrc?: string; uf?: string; ativa: boolean;
}
interface Veiculo {
  id: string; placa: string; tipo: string; tara_kg?: number;
  cap_kg?: number; rntrc?: string; ativo: boolean;
  proprietario_tipo?: "proprio" | "terceiro";
  proprietario_id?: string;
}
interface PessoaMin { id: string; nome: string; cpf_cnpj?: string; }
interface Motorista {
  id: string; nome: string; cpf: string; cnh?: string;
  cnh_validade?: string; tipo?: string; rntrc?: string; ativo: boolean;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const campo = (label: string, children: React.ReactNode, required?: boolean) => (
  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
    <label data-arato-label="true" style={{ fontSize: 11, fontWeight: 600, color: "var(--text-2)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
      {label}{required && <span style={{ color: "#E24B4A", marginLeft: 2 }}>*</span>}
    </label>
    {children}
  </div>
);

// Alíquotas e percentuais: campo de texto com vírgula (o type="number" zerava ao digitar "0," ou "0.").
const num = (value: number | null | undefined, onChange: (v: string) => void) => (
  <InputNumerico decimais={2} value={value} onChange={onChange}
    style={{ padding: "7px 10px", borderRadius: 6, border: "0.5px solid var(--border)", fontSize: 13, outline: "none", width: "100%", boxSizing: "border-box" }} />
);

const inp = (props: React.InputHTMLAttributes<HTMLInputElement>) => (
  <input {...props} style={{ padding: "7px 10px", borderRadius: 6, border: "0.5px solid var(--border)", fontSize: 13, outline: "none", width: "100%", boxSizing: "border-box", ...props.style }} />
);

const sel = (props: React.SelectHTMLAttributes<HTMLSelectElement>) => (
  <SelectField {...props} style={{ padding: "7px 10px", borderRadius: 6, border: "0.5px solid var(--border)", fontSize: 13, background: "var(--bg-card)", outline: "none", width: "100%", ...props.style }} />
);

const txta = (props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea {...props} style={{ padding: "7px 10px", borderRadius: 6, border: "0.5px solid var(--border)", fontSize: 12, fontFamily: "system-ui, sans-serif", outline: "none", width: "100%", boxSizing: "border-box", resize: "vertical", lineHeight: 1.5, ...props.style }} />
);

const secHeader = (label: string) => (
  <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-1)", textTransform: "uppercase", letterSpacing: "0.07em", borderBottom: "0.5px solid var(--border)", paddingBottom: 6, marginBottom: 14 }}>
    {label}
  </div>
);

// ─── Abas ─────────────────────────────────────────────────────────────────────
const TABS = [
  { id: "aparencia",   label: "Aparência" },
  { id: "fiscal",      label: "Fiscal — NF-e" },
  { id: "tributacao",  label: "Tributação NCM" },
  { id: "operacoes",   label: "Operações Fiscais" },
  { id: "cte",         label: "CT-e" },
  { id: "mdfe",        label: "MDF-e" },
  { id: "transportes", label: "Transportes" },
  { id: "integracoes", label: "Integrações" },
  { id: "expedicao",   label: "Expedição" },
];

// ─── Campos por módulo ────────────────────────────────────────────────────────
type FieldDef = { key: string; label: string; type: string; placeholder?: string; options?: string[]; labels?: string[] };

// PJ (Empresa): tudo num só card, como sempre foi — série/número/CRT/IE aqui mesmo.
const FISCAL_IDENT: FieldDef[] = [
  { key: "ambiente",         label: "Ambiente",              type: "select",   options: ["producao","homologacao"],     labels: ["Produção","Homologação"] },
  { key: "serie_nfe",        label: "Série NF-e",            type: "text",     placeholder: "001" },
  { key: "numero_inicial",   label: "Próx. Número NF-e",     type: "number",   placeholder: "1" },
  { key: "cpf_cnpj_emitente",label: "CPF / CNPJ Emitente",  type: "text",     placeholder: "000.000.000-00 ou 00.000.000/0001-00" },
  { key: "razao_social",     label: "Razão Social / Nome",   type: "text",     placeholder: "" },
  { key: "ie_emitente",      label: "Inscrição Estadual",    type: "text",     placeholder: "" },
  { key: "im_emitente",      label: "Inscrição Municipal",   type: "text",     placeholder: "" },
  { key: "crt",              label: "CRT (Regime Tributário)",type: "select",  options: ["1","2","3","4"], labels: ["1 – Simples Nacional","2 – SN – Excesso de sublimite","3 – Regime Normal","4 – MEI"] },
  { key: "csosn_padrao", label: "CSOSN (Simples/MEI)", type: "select", options: ["","102","103","300","400","500"], labels: ["Selecione para Simples/MEI","102 — Sem permissão de crédito","103 — Isenção por faixa de receita","300 — Imune","400 — Não tributada","500 — ICMS cobrado anteriormente por ST"] },
];

// PF (Produtor): sem série/número/IE/CRT — isso agora é configurado por IE, na
// seção "Inscrições Estaduais" logo abaixo. Aqui fica só o que é do CPF como um
// todo: ambiente, CPF, nome, inscrição municipal (raro ter mais de uma).
const FISCAL_IDENT_PF: FieldDef[] = [
  { key: "ambiente",         label: "Ambiente",              type: "select",   options: ["producao","homologacao"],     labels: ["Produção","Homologação"] },
  { key: "cpf_cnpj_emitente",label: "CPF Emitente",          type: "text",     placeholder: "000.000.000-00" },
  { key: "razao_social",     label: "Nome",                  type: "text",     placeholder: "" },
  { key: "im_emitente",      label: "Inscrição Municipal",   type: "text",     placeholder: "" },
];

const FISCAL_CFOP: FieldDef[] = [
  { key: "cfop_venda_dentro", label: "CFOP Venda (mesmo Estado)",   type: "text", placeholder: "5101" },
  { key: "cfop_venda_fora",   label: "CFOP Venda (outro Estado)",   type: "text", placeholder: "6101" },
  { key: "cfop_remessa",      label: "CFOP Remessa Depósito",       type: "text", placeholder: "5905" },
];

const FISCAL_CERT: FieldDef[] = [
  { key: "ibs_cbs_ativo",  label: "Contribuinte de IBS/CBS? (NF-e)", type: "select", options: ["nao","sim"], labels: ["Não — não contribuinte: a NF-e sai sem IBS/CBS","Sim — contribuinte: IBS/CBS conforme a Tributação NCM"] },
];

// Config específica de cada Inscrição Estadual do produtor — série e numeração são
// SEMPRE por IE (cada estabelecimento tem sua própria numeração perante a SEFAZ),
// e por decisão do dono, tributação/IBS-CBS também ficam aqui, não no nível do CPF.
const IE_FISCAL_FIELDS: FieldDef[] = [
  { key: "serie_nfe",       label: "Série NF-e",             type: "text",   placeholder: "001" },
  { key: "numero_inicial",  label: "Próx. Número NF-e",      type: "number", placeholder: "1" },
  { key: "crt",             label: "CRT (Regime Tributário)",type: "select", options: ["1","2","3","4"], labels: ["1 – Simples Nacional","2 – SN – Excesso de sublimite","3 – Regime Normal","4 – MEI"] },
  { key: "csosn_padrao", label: "CSOSN (Simples/MEI)", type: "select", options: ["","102","103","300","400","500"], labels: ["Selecione para Simples/MEI","102 — Sem permissão de crédito","103 — Isenção por faixa de receita","300 — Imune","400 — Não tributada","500 — ICMS cobrado anteriormente por ST"] },
  { key: "ibs_cbs_ativo",   label: "Contribuinte de IBS/CBS? (NF-e)", type: "select", options: ["nao","sim"], labels: ["Não — não contribuinte: a NF-e sai sem IBS/CBS","Sim — contribuinte: IBS/CBS conforme a Tributação NCM"] },
];

const MDFE_FIELDS: FieldDef[] = [
  { key: "ambiente",       label: "Ambiente MDF-e",         type: "select", options: ["producao","homologacao"], labels: ["Produção","Homologação"] },
  { key: "serie_mdfe",     label: "Série MDF-e",            type: "text",   placeholder: "001" },
  { key: "numero_inicial", label: "Próx. Número MDF-e",     type: "number", placeholder: "1" },
  { key: "rntrc",          label: "RNTRC (Emitente)",       type: "text",   placeholder: "12345678" },
  { key: "tpEmit",         label: "Tipo Emitente",          type: "select", options: ["1","2","3"], labels: ["1 – Transp. Autônomo","2 – ETC","3 – CTC"] },
  { key: "uf_ini",         label: "UF Início padrão",       type: "text",   placeholder: "MT" },
  { key: "uf_fim",         label: "UF Fim padrão",          type: "text",   placeholder: "PR" },
];

// Seguro da Carga (grupo <seg>) — obrigatório no MDF-e 3.00 pro modal rodoviário quando o
// emitente é Prestador de Serviço de Transporte (ETC/TAC/CTC): SEFAZ exige CNPJ do responsável
// + nome/CNPJ da seguradora + nº da apólice + nº da averbação, não só "quem é responsável" —
// achado real 23/09/2026 (rejeições 698 depois 699). É uma apólice fixa por transportadora
// (RCTR-C, renovada anualmente), não por viagem — por isso mora aqui, não no formulário do
// MDF-e.
// Pagamento do contrato de transporte (infPag) — exigido em carga lotação (SEFAZ 302). Favorecido = a transportadora.
const MDFE_PAGAMENTO_FIELDS: FieldDef[] = [
  { key: "pag_pix",        label: "Chave PIX da transportadora (recebe o frete)", type: "text", placeholder: "CNPJ, e-mail, telefone ou chave aleatória" },
  { key: "pag_cod_banco",  label: "Cód. do banco (alternativa ao PIX)",           type: "text", placeholder: "001" },
  { key: "pag_agencia",    label: "Agência (alternativa ao PIX)",                 type: "text", placeholder: "1234" },
];

const MDFE_SEGURO_FIELDS: FieldDef[] = [
  { key: "seguradora_nome", label: "Nome da Seguradora",             type: "text", placeholder: "Ex: Porto Seguro Cia de Seguros Gerais" },
  { key: "seguradora_cnpj", label: "CNPJ da Seguradora",             type: "text", placeholder: "00.000.000/0001-00" },
  { key: "apolice_numero",  label: "Nº da Apólice (RCTR-C)",         type: "text", placeholder: "0000000000" },
  { key: "averbacao_numero",label: "Nº da Averbação",                type: "text", placeholder: "0000000000" },
];

const CTE_BASE_FIELDS: FieldDef[] = [
  { key: "ambiente",       label: "Ambiente CT-e",         type: "select", options: ["producao","homologacao"], labels: ["Produção","Homologação"] },
  { key: "serie_cte",      label: "Série CT-e",            type: "text",   placeholder: "001" },
  { key: "numero_inicial", label: "Próx. Número CT-e",     type: "number", placeholder: "1" },
  { key: "rntrc",          label: "RNTRC (Transportador)", type: "text",   placeholder: "12345678" },
  // Prazo (dias) usado no vencimento do a receber/a pagar gerados automaticamente ao autorizar o CT-e
  { key: "frete_prazo_dias", label: "Prazo de vencimento do frete (dias)", type: "number", placeholder: "30" },
  // CST ICMS padrão — pré-preenche todo CT-e novo desse emitente. Antes o formulário sempre
  // nascia com alíquota 12% tributada (CST 00), mesmo quando a operação deveria sair isenta ou
  // diferida — não havia nenhuma configuração fiscal de ICMS para CT-e. Achado real 23/09/2026.
  { key: "cst_icms_padrao", label: "Situação Tributária ICMS Padrão (a regra intra/interestadual do CT-e prevalece)", type: "select",
    options: ["00","40","41","51"],
    labels: ["00 – Tributação normal (com ICMS)","40 – Isenta","41 – Não tributada","51 – Diferimento (ICMS diferido)"] },
  // IBS/CBS (Reforma Tributária, LC 214/2025 · NT 2025.001) — obrigatório no CT-e de emitente
  // Lucro Presumido/Real desde 05/01/2026 (Simples/MEI dispensados). As alíquotas não ficam aqui:
  // vêm da tabela nacional por vigência (Gestão Arato → Alíquotas IBS/CBS, Seção 476).
  { key: "ibs_cbs_ativo",       label: "Contribuinte de IBS/CBS? (CT-e)", type: "select", options: ["nao","sim"], labels: ["Não — não contribuinte: o CT-e sai sem IBS/CBS","Sim — contribuinte: destaca IBS/CBS (obrigatório no CRT 3)"] },
  { key: "ibs_cbs_cst",         label: "CST do IBS/CBS",            type: "select", options: ["000","410"], labels: ["000 – Tributação integral (padrão do frete)","410 – Imunidade / não incidência (sem valores)"] },
  { key: "ibs_cbs_cclasstrib",  label: "cClassTrib (6 dígitos)",    type: "text",   placeholder: "000001" },
];

const CTE_CERT_FIELDS: FieldDef[] = [
  { key: "cert_a1_path",  label: "Certificado A1 — Caminho (opcional — usa o do NF-e se vazio)", type: "text",     placeholder: "" },
  { key: "cert_a1_senha", label: "Senha do Certificado A1 (opcional)",                           type: "password", placeholder: "" },
];

const INTEG_FIELDS: FieldDef[] = [
  { key: "resend_api_key",    label: "Resend API Key",           type: "password", placeholder: "re_..." },
  { key: "resend_from",       label: "E-mail Remetente",         type: "text",     placeholder: "noreply@fazenda.com.br" },
  { key: "whatsapp_api_url",  label: "WhatsApp API URL",         type: "text",     placeholder: "https://..." },
  { key: "whatsapp_token",    label: "WhatsApp Token",           type: "password", placeholder: "" },
  { key: "whatsapp_instance", label: "Instância (Evolution/Z)",  type: "text",     placeholder: "" },
];

const EXPEDICAO_FIELDS: FieldDef[] = [
  { key: "peso_aproximado_pct",            label: "Peso Aprox. padrão (%)",                   type: "number", placeholder: "95" },
  { key: "tolerancia_divergencia_pct",     label: "Tolerância divergência peso (%)",           type: "number", placeholder: "1" },
  { key: "gerar_nf_remessa_auto",          label: "Gerar NF Remessa automaticamente",          type: "select", options: ["sim","nao"], labels: ["Sim","Não"] },
  { key: "bucket_xmls",                    label: "Bucket Supabase (XMLs NF-e/MDF-e)",         type: "text",   placeholder: "arquivos" },
];

// ─── Operações Fiscais ────────────────────────────────────────────────────────
interface OperacaoFiscal {
  versao?:number;
  vigencia_inicio?:string|null; vigencia_fim?:string|null;
  id: string;
  nome: string;
  descricao?: string;
  cfop_interno: string;
  cfop_externo: string;
  icms_cst_interno: string;
  icms_cst_externo: string;
  icms_aliq: number;
  icms_base_reduzida_pct: number;
  pis_cst: string;
  pis_aliq: number;
  cofins_cst: string;
  cofins_aliq: number;
  ibs_cbs_imune: boolean;
  ibs_cbs_reducao_pct: number;
  inf_cpl_template: string;
  ativa: boolean;
  ibs_cbs_cst?:string|null;ibs_cbs_cclasstrib?:string|null;
}

type OpPreset = Omit<OperacaoFiscal, "id">;

const OPERACOES_PRESETS: OpPreset[] = [
  {
    nome: "Venda para Industrialização",
    descricao: "Venda de produção ao estabelecimento industrial — esmagamento de soja, algodoeira, moagem de milho. Operação padrão MT.",
    cfop_interno: "5101", cfop_externo: "6101",
    icms_cst_interno: "051", icms_cst_externo: "020",
    icms_aliq: 12, icms_base_reduzida_pct: 61.11,
    pis_cst: "06", pis_aliq: 0, cofins_cst: "06", cofins_aliq: 0,
    ibs_cbs_imune: false, ibs_cbs_reducao_pct: 0,
    inf_cpl_template: "ICMS diferido nas operações internas — RICMS/MT (Dec. 2.993/2010). Nas saídas interestaduais, base de cálculo reduzida a 61,11% (carga efetiva: 7,33%) — Conv. ICMS 100/97. PIS/COFINS: alíquota zero — Lei 10.925/2004.",
    ativa: true,
  },
  {
    nome: "Remessa para Exportação — Indireta",
    descricao: "Remessa à trading/exportadora que realizará o embarque. CFOP 5501 (mesmo estado) ou 6501 (interestadual — ex.: produtor MT → trading SP/SC/PR).",
    cfop_interno: "5501", cfop_externo: "6501",
    icms_cst_interno: "040", icms_cst_externo: "040",
    icms_aliq: 0, icms_base_reduzida_pct: 100,
    pis_cst: "06", pis_aliq: 0, cofins_cst: "06", cofins_aliq: 0,
    ibs_cbs_imune: true, ibs_cbs_reducao_pct: 100,
    inf_cpl_template: "Remessa com fim específico de exportação. ICMS isento — Art. 3º, II da LC 87/1996 (Lei Kandir). PIS/COFINS: alíquota zero. IBS/CBS: imunidade constitucional — Art. 149-B da CF/1988. Número do Registro de Exportação: [RE_NUMERO].",
    ativa: true,
  },
  {
    nome: "Exportação Direta",
    descricao: "Venda direta ao exterior via porto, sem intermediário nacional. CFOP 7101.",
    cfop_interno: "7101", cfop_externo: "7101",
    icms_cst_interno: "040", icms_cst_externo: "040",
    icms_aliq: 0, icms_base_reduzida_pct: 100,
    pis_cst: "06", pis_aliq: 0, cofins_cst: "06", cofins_aliq: 0,
    ibs_cbs_imune: true, ibs_cbs_reducao_pct: 100,
    inf_cpl_template: "Exportação direta. ICMS imune — LC 87/1996. PIS/COFINS: alíquota zero. IBS/CBS: imunidade constitucional — Art. 149-B da CF/1988. DU-E: [DUE_NUMERO]. Conhecimento de embarque: [CONHECIMENTO].",
    ativa: true,
  },
  {
    nome: "Remessa para Armazém / Depósito",
    descricao: "Transferência física para armazém geral ou de terceiros. Não é venda — não gera receita. CFOP 5905/6905.",
    cfop_interno: "5905", cfop_externo: "6905",
    icms_cst_interno: "051", icms_cst_externo: "051",
    icms_aliq: 12, icms_base_reduzida_pct: 100,
    pis_cst: "08", pis_aliq: 0, cofins_cst: "08", cofins_aliq: 0,
    // Sem cobrança: operação não onerosa — CST 410 / cClassTrib 410999 (matriz da Costa; decisão do dono 17/11/2026)
    ibs_cbs_cst: "410", ibs_cbs_cclasstrib: "410999",
    ibs_cbs_imune: false, ibs_cbs_reducao_pct: 100,
    inf_cpl_template: "Remessa para depósito em armazém geral. Não constitui fato gerador de receita. ICMS diferido — RICMS/MT.",
    ativa: true,
  },
  {
    nome: "Remessa Simbólica para Armazenagem",
    descricao: "Remessa simbólica de mercadoria depositada em armazém geral ou depósito fechado (a mercadoria não circula). CFOP 5934/6934, ICMS CST 041.",
    cfop_interno: "5934", cfop_externo: "6934",
    icms_cst_interno: "041", icms_cst_externo: "041",
    icms_aliq: 0, icms_base_reduzida_pct: 100,
    pis_cst: "08", pis_aliq: 0, cofins_cst: "08", cofins_aliq: 0,
    // Sem cobrança: operação não onerosa — CST 410 / cClassTrib 410999 (matriz da Costa; decisão do dono 17/11/2026)
    ibs_cbs_cst: "410", ibs_cbs_cclasstrib: "410999",
    ibs_cbs_imune: false, ibs_cbs_reducao_pct: 100,
    inf_cpl_template: "Remessa simbólica de mercadoria depositada em armazém geral. Não constitui fato gerador de receita. ICMS não tributado (CST 41).",
    ativa: true,
  },
  {
    nome: "Outras Saídas Não Especificadas",
    descricao: "Outra saída de mercadoria ou prestação de serviço não especificada (ex.: remessas que não têm CFOP próprio). Não é venda. CFOP 5949/6949, ICMS CST 041.",
    cfop_interno: "5949", cfop_externo: "6949",
    icms_cst_interno: "041", icms_cst_externo: "041",
    icms_aliq: 0, icms_base_reduzida_pct: 100,
    pis_cst: "08", pis_aliq: 0, cofins_cst: "08", cofins_aliq: 0,
    ibs_cbs_imune: false, ibs_cbs_reducao_pct: 100,
    inf_cpl_template: "Outra saída de mercadoria não especificada. Operação não configura venda. ICMS não tributado (CST 41).",
    ativa: true,
  },
  {
    nome: "Devolução de Bem do Ativo Imobilizado de Terceiro",
    descricao: "Devolução de bem do ativo imobilizado de terceiro, recebido para uso no estabelecimento. CFOP 5555 (interno) / 6555 (interestadual). Referencie a NF-e de origem; não é devolução de compra de material de uso ou consumo.",
    cfop_interno: "5555", cfop_externo: "6555",
    icms_cst_interno: "050", icms_cst_externo: "050",
    icms_aliq: 0, icms_base_reduzida_pct: 100,
    pis_cst: "08", pis_aliq: 0, cofins_cst: "08", cofins_aliq: 0,
    ibs_cbs_imune: false, ibs_cbs_reducao_pct: 100,
    inf_cpl_template: "Devolução de bem do ativo imobilizado de terceiro, recebido para uso no estabelecimento — NF-e nº [NF_ORIGEM]. Operação sem venda. ICMS com suspensão (CST 50).",
    ativa: true,
  },
  {
    nome: "Devolução de Compra — Uso/Consumo (CST 020)",
    descricao: "Devolução de compra de material de uso ou consumo. CFOP 5556/6556, ICMS CST 020 (base de cálculo reduzida): ajuste o percentual de base e a alíquota conforme a operação de origem. Na NF de devolução (Documentos Fiscais, Devolver) a redução da base é informada por item.",
    cfop_interno: "5556", cfop_externo: "6556",
    icms_cst_interno: "020", icms_cst_externo: "020",
    icms_aliq: 17, icms_base_reduzida_pct: 100,
    pis_cst: "07", pis_aliq: 0, cofins_cst: "07", cofins_aliq: 0,
    ibs_cbs_imune: false, ibs_cbs_reducao_pct: 0,
    inf_cpl_template: "Devolução de compra de material de uso ou consumo — NF-e nº [NF_ORIGEM]. ICMS com base de cálculo reduzida (CST 20).",
    ativa: true,
  },
  {
    nome: "Retorno de Armazém / Depósito",
    descricao: "Retorno físico do armazém ao estabelecimento do produtor. CFOP 5906/6906.",
    cfop_interno: "5906", cfop_externo: "6906",
    icms_cst_interno: "051", icms_cst_externo: "051",
    icms_aliq: 12, icms_base_reduzida_pct: 100,
    pis_cst: "08", pis_aliq: 0, cofins_cst: "08", cofins_aliq: 0,
    // Sem cobrança: operação não onerosa — CST 410 / cClassTrib 410999 (matriz da Costa; decisão do dono 17/11/2026)
    ibs_cbs_cst: "410", ibs_cbs_cclasstrib: "410999",
    ibs_cbs_imune: false, ibs_cbs_reducao_pct: 100,
    inf_cpl_template: "Retorno de depósito em armazém geral ao estabelecimento de origem.",
    ativa: true,
  },
  {
    nome: "Venda com Fixação — Mercado a Termo",
    descricao: "Venda com preço a fixar (barter, VFE, fixação de contrato). Mesmo tratamento fiscal da venda normal — destaque contratual no infCpl.",
    cfop_interno: "5101", cfop_externo: "6101",
    icms_cst_interno: "051", icms_cst_externo: "020",
    icms_aliq: 12, icms_base_reduzida_pct: 61.11,
    pis_cst: "06", pis_aliq: 0, cofins_cst: "06", cofins_aliq: 0,
    ibs_cbs_imune: false, ibs_cbs_reducao_pct: 0,
    inf_cpl_template: "Venda a fixar — preço a ser definido conforme Contrato nº [CONTRATO]. ICMS diferido / base reduzida conforme RICMS/MT e Conv. ICMS 100/97. PIS/COFINS: alíquota zero.",
    ativa: true,
  },
];

const OP_MODAL_VAZIO: OpPreset = {
  nome: "", descricao: "",
  cfop_interno: "", cfop_externo: "",
  icms_cst_interno: "051", icms_cst_externo: "020",
  icms_aliq: 12, icms_base_reduzida_pct: 100,
  pis_cst: "06", pis_aliq: 0, cofins_cst: "06", cofins_aliq: 0,
  ibs_cbs_imune: false, ibs_cbs_reducao_pct: 0,
  inf_cpl_template: "", ativa: true,
};

const NCM_MODAL_VAZIO: Omit<NcmTributacao, "id"> = {
  ncm: "", descricao: "",
  icms_cst_interno: "051", icms_cst_externo: "020",
  icms_aliq: 12, icms_base_reduzida_pct: 100,
  pis_cst: "06", pis_aliq: 0,
  cofins_cst: "06", cofins_aliq: 0,
  cfop_dentro: "", cfop_fora: "",
  ibs_estadual_aliq: 0, ibs_municipal_aliq: 0, cbs_aliq: 0,
  ibs_cbs_reducao_pct: 0,
  ibs_cbs_cst: "410", ibs_cbs_cclasstrib: "410999",
  inf_cpl: "",
};

// ─── Componente principal ─────────────────────────────────────────────────────
function ParametrosSistemaContent() {
  const { fazendaId, contaId, setLogoCliente } = useAuth();
  // Alíquotas de IBS/CBS: tabela nacional (Seção 476). O NCM guarda só CST, cClassTrib e redução.
  const [aliqNac, setAliqNac] = useState<AliquotaIbsCbs | null>(null);
  useEffect(() => {
    lerAliquotasIbsCbs(supabase).then(b => {
      try { setAliqNac(aliquotaNaData(b.linhas, new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Cuiaba" }).format(new Date()))); } catch { setAliqNac(null); }
    }).catch(() => setAliqNac(null));
  }, []);
  const somaNac = aliqNac ? aliqNac.ibs_uf_aliq + aliqNac.ibs_mun_aliq + aliqNac.cbs_aliq : 0;
  const aliqNacionalBox = (v: number | undefined) => (
    <div title={aliqNac ? `Tabela nacional — ${aliqNac.fonte} (desde ${dataBR(aliqNac.vigencia_inicio)})` : "Sem alíquota nacional vigente hoje"} style={{ padding: "7px 10px", borderRadius: 6, border: "0.5px solid var(--border)", background: "var(--bg-page)", fontSize: 13, color: "#1A4870" }}>
      {v == null ? "—" : `${v.toFixed(2)}%`}
    </div>
  );
  const searchParams = useSearchParams();
  const [aba, setAba] = useState(() => searchParams.get("aba") ?? "aparencia");

  useEffect(() => {
    const abaParam = searchParams.get("aba");
    if (abaParam) setAba(abaParam);
  }, [searchParams]);
  const cfgBases = useRef<Record<string, {fazenda_id: string | null; conta_id: string | null; config: CfgModulo}[]>>({});
  const cfgContexto = useRef<string | null>(null);
  const contextoAtual = (contaId ?? "")+":"+(fazendaId ?? "");
  const [cfgs, setCfgs] = useState<{ [modulo: string]: CfgModulo }>({});
  const [salvando, setSalvando] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  // ── Emitentes fiscais
  const [empresas, setEmpresas] = useState<EmpresaMin[]>([]);
  const [produtores, setProdutores] = useState<ProdutorMin[]>([]);
  // IEs de cada produtor (PF) — parâmetros fiscais (série/número/tributação/IBS-CBS)
  // são configurados por IE, não por fazenda nem só por CPF. Endereço de cada IE
  // vem do cadastro do Produtor (aba Inscrições Estaduais) — não se edita aqui.
  const [iesPorProdutor, setIesPorProdutor] = useState<Record<string, ProdutorIE[]>>({});
  useEffect(() => {
    if (produtores.length === 0) { setIesPorProdutor({}); return; }
    let ativo=true;
    listarIEsDeMultiplosProdutores(produtores.map(p => p.id)).then(ies => {
      if(!ativo)return;
      const grouped: Record<string, ProdutorIE[]> = {};
      for (const ie of ies) (grouped[ie.produtor_id] ??= []).push(ie);
      setIesPorProdutor(grouped);
    }).catch(e=>{if(ativo)alert("Não foi possível carregar as inscrições estaduais: "+String(e));});
    return()=>{ativo=false;};
  }, [produtores]);
  // Chave de armazenamento em configuracoes_modulo pra cada IE — mesma tabela/
  // padrão já usado pro resto da config fiscal, só mais granular (por IE em vez
  // de por produtor inteiro). fazenda_id continua sendo só a coluna técnica de
  // armazenamento (exigida pela tabela), nunca usada como filtro aqui.
  const ieModuloKey = (baseModuloKey: string, ieId: string) => `${baseModuloKey}__ie_${ieId}`;
  const [expandedEmitter, setExpandedEmitter] = useState<string | null>(null);

  // ── Upload de certificado A1 (por emitente)
  const [certUploadState, setCertUploadState] = useState<{ [moduloKey: string]: { file: File | null; senha: string; loading: boolean; ok: boolean; erro: string } }>({});
  const getCertState = (key: string) => certUploadState[key] ?? { file: null, senha: "", loading: false, ok: false, erro: "" };
  const setCertField = (key: string, patch: Partial<typeof certUploadState[string]>) =>
    setCertUploadState(prev => ({ ...prev, [key]: { ...getCertState(key), ...patch } }));

  async function fazerUploadCert(emitter: { id: string; moduloKey: string; cpf_cnpj?: string; nome: string }) {
    if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Fazer upload cert)", perigo: false }))) return;
    const contexto=contextoAtual;
    const st = getCertState(emitter.moduloKey);
    if (!st.file || !st.senha.trim() || !fazendaId) return;
    setCertField(emitter.moduloKey, { loading: true, erro: "" });
    try {
      const form = new FormData();
      form.append("file",          st.file);
      form.append("senha",         st.senha);
      form.append("fazenda_id",    fazendaId);
      form.append("produtor_id",   emitter.id);
      form.append("produtor_nome", emitter.nome);
      form.append("cpf_cnpj",      emitter.cpf_cnpj ?? "");
      const res = await fetch("/api/cert-upload", { method: "POST", body: form });
      const json = await res.json() as { ok?: boolean; error?: string; storage_path?: string; data_vencimento?: string | null };
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Erro no upload");
      if(cfgContexto.current!==contexto)return;
      // Atualiza cfgs com o caminho correto + recria o registro certificado_a1_*
      const certKey = `certificado_a1_${emitter.id}`;
      setCfgs(prev => {
        const fiscal = { ...(prev[emitter.moduloKey] ?? {} as CfgModulo), cert_a1_path: json.storage_path ?? "", cert_a1_senha: st.senha, cert_a1_vencimento: json.data_vencimento ?? "" };
        const meta = { ...(prev[certKey] ?? {} as CfgModulo), storage_path: json.storage_path ?? "", arquivo_nome: st.file!.name, data_vencimento: json.data_vencimento ?? "" };
        return { ...prev, [emitter.moduloKey]: fiscal, [certKey]: meta };
      });
      setCertField(emitter.moduloKey, { loading: false, ok: true, file: null, senha: "" });
      setTimeout(()=>{if(cfgContexto.current===contexto)setCertField(emitter.moduloKey,{ok:false});},3000);
    } catch (e) {
      if(cfgContexto.current!==contexto)return;
      setCertField(emitter.moduloKey, { loading: false, erro: String(e instanceof Error ? e.message : e) });
    }
  }

  async function revalidarCertificado(modulo:string,documento:string,caminho:string){
    const contexto=contextoAtual;
    setCertField(modulo,{loading:true,erro:""});
    try{
      const r=await fetch("/api/fiscal/certificado/revalidar",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({fazenda_id:fazendaId,documento,caminho})});
      const j=await r.json();if(!r.ok||!j.ok)throw new Error(j.error ?? "O A1 não foi revalidado.");
      if(cfgContexto.current!==contexto)return;
      setCfgs(prev=>({...prev,[modulo]:{...prev[modulo],cert_a1_path:j.storage_path,cert_a1_vencimento:j.data_vencimento}}));
      setCertField(modulo,{loading:false,ok:true});
    }catch(e){if(cfgContexto.current===contexto)setCertField(modulo,{loading:false,erro:(e as Error).message});}
  }

  // ── Tributação NCM
  const [ncms, setNcms] = useState<NcmTributacao[]>([]);
  const [modalNcm, setModalNcm] = useState<(Partial<NcmTributacao> & { id?: string }) | null>(null);
  const [carregandoPresets, setCarregandoPresets] = useState(false);

  // ── Operações Fiscais
  const [operacoes, setOperacoes] = useState<OperacaoFiscal[]>([]);
  const [modalOp, setModalOp] = useState<(Partial<OperacaoFiscal> & { id?: string }) | null>(null);
  const [carregandoOps, setCarregandoOps] = useState(false);

  // ── Aparência / Logo
  const [logoUrl,        setLogoUrl]        = useState<string | null>(null);
  const [logoUploading,  setLogoUploading]  = useState(false);
  const [logoOk,         setLogoOk]         = useState(false);
  const [resolvedContaId, setResolvedContaId] = useState<string | null>(null);
  // Todas as fazendas da conta — necessário pra carregar emitentes/config fiscal
  // (empresas) que são do CLIENTE, não da fazenda ativa. `empresas` não tem
  // conta_id (só fazenda_id), então precisa da lista de fazendas pra buscar por
  // .in("fazenda_id", ...) em vez de .eq("fazenda_id", fazendaAtiva).
  const [contaFazendaIds, setContaFazendaIds] = useState<string[]>([]);

  // ── Teste de conexão CT-e
  const [cteTestando, setCteTestando] = useState(false);
  const [cteTesteResult, setCteTesteResult] = useState<{ ok: boolean; diagnostico: string; detalhe?: string; elapsed_ms?: number } | null>(null);

  async function testarConexaoSefaz() {
    if (!fazendaId) return;
    setCteTestando(true);
    setCteTesteResult(null);
    try {
      const expandedCnpj = expandedEmitter?.startsWith("cte_emp_") ? expandedEmitter.replace("cte_emp_", "") : "";
      const emitenteTeste =
        empresas.find(e => (e.cpf_cnpj ?? "").replace(/\D/g, "") === expandedCnpj)
        ?? empresas.find(e => (e.cpf_cnpj ?? "").replace(/\D/g, "").length === 14);
      const emitenteCnpj = emitenteTeste?.cpf_cnpj ?? (expandedCnpj || undefined);
      const res  = await fetch("/api/fiscal/status-sefaz", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fazenda_id: fazendaId, emitente_cnpj: emitenteCnpj }),
      });
      const data = await res.json();
      setCteTesteResult({ ok: data.ok, diagnostico: data.diagnostico ?? data.detalhe ?? "sem diagnóstico", detalhe: data.detalhe, elapsed_ms: data.elapsed_ms });
    } catch (e) {
      setCteTesteResult({ ok: false, diagnostico: "Erro ao chamar endpoint de diagnóstico: " + String(e) });
    } finally {
      setCteTestando(false);
    }
  }

  // ── Transportes
  const [transportadoras, setTransportadoras] = useState<Transportadora[]>([]);
  const [veiculos, setVeiculos] = useState<Veiculo[]>([]);
  const [motoristas, setMotoristas] = useState<Motorista[]>([]);
  const [pessoasFrota, setPessoasFrota] = useState<PessoaMin[]>([]);
  const [modalT, setModalT] = useState<Partial<Transportadora> | null>(null);
  const [modalV, setModalV] = useState<Partial<Veiculo> | null>(null);
  const [modalM, setModalM] = useState<Partial<Motorista> | null>(null);
  const [subAba, setSubAba] = useState<"transportadoras" | "veiculos" | "motoristas">("transportadoras");

  // ── Carregar tudo
  // Parâmetros são do cliente: lê as cópias de todas as fazendas dele. Quando um módulo tem cópia em
  // mais de uma fazenda, vale a da fazenda de referência (as cópias são gravadas iguais ao salvar).
  const fidsCliente = (): string[] => contaFazendaIds.length ? contaFazendaIds : (fazendaId ? [fazendaId] : []);
  const umPorChave = <T extends { fazenda_id?: string | null }>(rows: T[], chave: (r: T) => string): T[] => {
    const m = new Map<string, T>();
    for (const r of rows) { const k = chave(r); if (!m.has(k) || r.fazenda_id === fazendaId) m.set(k, r); }
    return [...m.values()];
  };
  const chaveNcm = (r: NcmTributacao) => [String(r.ncm ?? "").replace(/\D/g,""),r.vigencia_inicio ?? "",r.vigencia_fim ?? ""].join("|");
  const chaveOp  = (r: OperacaoFiscal) => `${(r.nome ?? "").trim().toLowerCase()}|${(r as { cfop_interno?: string }).cfop_interno ?? ""}|${r.vigencia_inicio ?? ""}|${r.vigencia_fim ?? ""}`;
  const recarregarNcms = async () => {
    const contexto=contextoAtual;
    const data=await lerPaginas((a,b)=>supabase.from("ncm_tributacoes").select("*").in("fazenda_id",fidsCliente()).order("ncm").order("id").range(a,b));
    if(cfgContexto.current===contexto)setNcms(umPorChave(data,chaveNcm));
  };
  const recarregarOps = async () => {
    const contexto=contextoAtual;
    const data=await lerPaginas((a,b)=>supabase.from("operacoes_fiscais").select("*").in("fazenda_id",fidsCliente()).order("nome").order("id").range(a,b));
    if(cfgContexto.current===contexto)setOperacoes(umPorChave(data,chaveOp));
  };

  useEffect(() => {
    let ativo = true;
    cfgContexto.current = null; cfgBases.current = {};
    setCertUploadState({});setExpandedEmitter(null);setIesPorProdutor({});
    setResolvedContaId(null); setLogoUrl(""); setModalNcm(null); setModalOp(null);
    setCfgs({}); setNcms([]); setOperacoes([]); setProdutores([]); setEmpresas([]); setContaFazendaIds([]); setOk(null);
    if (!fazendaId) return;
    (async () => {
      const {data: faz, error: erroFaz} = await supabase.from("fazendas").select("conta_id").eq("id", fazendaId).single();
      if (erroFaz) throw erroFaz;
      const cid = contaId ?? faz?.conta_id;
      if (!cid) throw new Error("Cliente dos parâmetros não identificado.");
      const r = await fetch("/api/fazenda/da-conta", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({conta_id:cid,fazenda_id:fazendaId})});
      const json = await r.json();
      if (!r.ok) throw new Error(json.error ?? json.erro ?? "Não foi possível carregar as fazendas do cliente.");
      const ids = (json.fazendas ?? []).map((f:{id:string})=>f.id);
      if (!ids.length) throw new Error("Nenhuma fazenda disponível para este cliente.");
      const [configs,ncmsDb,opsDb,emps,prodRes] = await Promise.all([
        lerPaginas((a,b)=>supabase.from("configuracoes_modulo").select("modulo,config,fazenda_id,conta_id,updated_at").or("conta_id.eq."+cid+",fazenda_id.in.("+ids.join(",")+")").order("updated_at").order("modulo").order("fazenda_id").range(a,b)),
        lerPaginas((a,b)=>supabase.from("ncm_tributacoes").select("*").in("fazenda_id",ids).order("ncm").order("id").range(a,b)),
        lerPaginas((a,b)=>supabase.from("operacoes_fiscais").select("*").in("fazenda_id",ids).order("nome").order("id").range(a,b)),
        lerPaginas((a,b)=>supabase.from("empresas").select("*").in("fazenda_id",ids).order("id").range(a,b)),
        fetch("/api/produtores/listar?conta_id="+cid),
      ]);
      const prods = await prodRes.json();
      if (!prodRes.ok) throw new Error(prods.error ?? "Não foi possível carregar os produtores.");
      if(!ativo) return;
      const map:Record<string,CfgModulo> = {};
      for(const row of configs) {
        (cfgBases.current[row.modulo] ??= []).push({fazenda_id:row.fazenda_id,conta_id:row.conta_id,config:row.config as CfgModulo});
        map[row.modulo] = row.config as CfgModulo;
      }
      cfgContexto.current = contextoAtual;
      setResolvedContaId(cid); setContaFazendaIds(ids); setCfgs(map);
      setNcms(umPorChave(ncmsDb,chaveNcm)); setOperacoes(umPorChave(opsDb,chaveOp));
      setProdutores(prods.produtores ?? []);
      const vistos = new Set<string>();
      setEmpresas(emps.filter(e=>{const chave=(e.cpf_cnpj ?? "").replace(/\D/g,"") || e.id;if(vistos.has(chave))return false;vistos.add(chave);return true;}));
    })().catch(e=>{if(ativo)alert(e instanceof Error ? e.message : String(e));});
    return ()=>{ativo=false;};
  }, [fazendaId,contaId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(()=>{
    let ativo=true;
    setTransportadoras([]);setVeiculos([]);setMotoristas([]);setPessoasFrota([]);
    if(!fazendaId||!contaFazendaIds.length)return;
    Promise.all([
      lerPaginas((a,b)=>supabase.from("transportadoras").select("*").in("fazenda_id",contaFazendaIds).order("id").range(a,b)),
      lerPaginas((a,b)=>supabase.from("veiculos").select("*").in("fazenda_id",contaFazendaIds).order("id").range(a,b)),
      lerPaginas((a,b)=>supabase.from("motoristas").select("*").in("fazenda_id",contaFazendaIds).order("id").range(a,b)),
      lerPaginas((a,b)=>supabase.from("pessoas").select("id,nome,cpf_cnpj").in("fazenda_id",contaFazendaIds).order("id").range(a,b)),
    ]).then(([ts,vs,ms,ps])=>{if(ativo){setTransportadoras(ts);setVeiculos(vs);setMotoristas(ms);setPessoasFrota(ps);}}).catch(e=>{if(ativo)alert(e.message);});
    return ()=>{ativo=false;};
  },[fazendaId,contaFazendaIds]);

  useEffect(()=>{
    let ativo=true;setLogoUrl(null);
    if(!resolvedContaId)return;
    supabase.from("contas").select("logo_url").eq("id",resolvedContaId).maybeSingle().then(({data,error})=>{if(ativo&&!error)setLogoUrl(data?.logo_url ?? null);});
    return()=>{ativo=false;};
  },[resolvedContaId]);

  // ── Upload de logo via API route (usa service role key para bypass de RLS)
  const uploadLogo = async (file: File) => {
    if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Upload logo)", perigo: false }))) return;
    if (!resolvedContaId) return;
    setLogoUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("conta_id", resolvedContaId);
      const res = await fetch("/api/upload-logo", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Falha no upload");
      const url = `${json.url}?t=${Date.now()}`;
      setLogoUrl(url);
      setLogoCliente(url);
      setLogoOk(true);
      setTimeout(() => setLogoOk(false), 2500);
    } catch (e) {
      alert("Erro ao fazer upload: " + (e instanceof Error ? e.message : String(e)));
    } finally { setLogoUploading(false); }
  };

  const removerLogo = async () => {
    if (!resolvedContaId || !confirm("Remover a logo?")) return;
    await supabase.from("contas").update({ logo_url: null }).eq("id", resolvedContaId);
    setLogoUrl(null);
    setLogoCliente(null);
  };

  // ── Mutations
  const setCfg = (modulo: string, key: string, value: string | number | boolean) => {
    setCfgs(prev => ({ ...prev, [modulo]: { ...(prev[modulo] ?? {}), [key]: value } }));
  };

  // fazendaIdAlvo: pra config que pertence a uma fazenda ESPECÍFICA e conhecida
  // (ex: parâmetros por IE — a IE já sabe qual fazenda é dela), nunca a fazenda
  // ativa na tela. Achado real 23/09/2026: salvar Série/Número/CRT/IBS-CBS de
  // uma IE enquanto outra fazenda estava ativa gravava o registro na fazenda
  // errada — a emissão da fazenda dona da IE nunca achava a config (mesma
  // classe do bug da Muriana Transportes, Seção 258).
  const persistirConfig = async (modulo:string,newCfg:CfgModulo,fazendaAlvo?:string) => {
    if(!fazendaId || cfgContexto.current!==contextoAtual) {alert("Aguarde o carregamento dos parâmetros do cliente.");return;}
    const contexto = contextoAtual;
    setSalvando(modulo); setOk(null);
    try {
      const {data:{session}} = await supabase.auth.getSession();
      const response = await fetch("/api/fiscal/configurar",{method:"POST",headers:{"Content-Type":"application/json",...(session ? {Authorization:"Bearer "+session.access_token}:{})},
        body:JSON.stringify({fazenda_id:fazendaAlvo ?? fazendaId,modulo,config:newCfg,base:cfgBases.current[modulo] ?? []})});
      const json = await response.json();
      if(!response.ok || !json.ok) throw new Error(json.error ?? "Não foi possível salvar os parâmetros.");
      if(cfgContexto.current!==contexto) return;
      cfgBases.current[modulo] = json.linhas;
      setCfgs(prev=>({...prev,[modulo]:json.linhas[0]?.config ?? newCfg}));
      setOk(modulo);
      setTimeout(()=>{if(cfgContexto.current===contexto)setOk(null);},2500);
    } catch(e){alert(e instanceof Error ? e.message : String(e));}
    finally{if(cfgContexto.current===contexto)setSalvando(null);}
  };

  const salvar = async (modulo:string,fazendaIdAlvo?:string) => {
    if (!(await confirmarAcao({titulo:"Confirmar ação",mensagem:"Salvar os parâmetros conferidos?",perigo:false}))) return;
    await persistirConfig(modulo,cfgs[modulo] ?? {},fazendaIdAlvo);
  };

  const salvarComValor = async (modulo:string,newCfg:CfgModulo) => {
    if (!(await confirmarAcao({titulo:"Confirmar ação",mensagem:"Salvar os parâmetros conferidos?",perigo:false}))) return;
    await persistirConfig(modulo,newCfg);
  };

  const cepSeq=useRef<Record<string,number>>({});
  const buscarCep = async (cep: string, moduloKey: string) => {
    const contexto=cfgContexto.current;const sequencia=(cepSeq.current[moduloKey] ?? 0)+1;cepSeq.current[moduloKey]=sequencia;
    const cleaned = cep.replace(/\D/g, "");
    if (cleaned.length !== 8) return;
    try {
      const res = await fetch(`https://viacep.com.br/ws/${cleaned}/json/`);
      const data = await res.json();
      if(data.erro||cfgContexto.current!==contexto||cepSeq.current[moduloKey]!==sequencia)return;
      setCfgs(prev => ({
        ...prev,
        [moduloKey]: {
          ...(prev[moduloKey] ?? {}),
          logradouro: data.logradouro ?? "",
          bairro: data.bairro ?? "",
          municipio: data.localidade ?? "",
          municipio_ibge: data.ibge ?? "",
          uf_emitente: data.uf ?? "",
          cep: data.cep ?? cep,
        },
      }));
    } catch { /* ignore */ }
  };

  const salvarNcm = async () => {
    const contexto=contextoAtual;
    if (!(await confirmarAcao({titulo:"Confirmar ação",mensagem:"Salvar os dados conferidos?",perigo:false}))) return;
    if(!modalNcm)return;
    // Antes saía calado (sem gravar e sem avisar) — o usuário fechava achando que tinha salvo (achado 16/11/2026, NCM 84099999).
    if(!fazendaId || cfgContexto.current!==contexto){alert("O cadastro NÃO foi salvo: os parâmetros do cliente não terminaram de carregar. Recarregue a página e salve de novo.");return;}
    try {
      await salvarCadastroFiscal(supabase,"ncm_tributacoes",{...NCM_MODAL_VAZIO,...modalNcm},fazendaId);
      await recarregarNcms(); if(cfgContexto.current===contexto)setModalNcm(null);
    } catch(e){alert((e as {message?:string}).message ?? String(e));}
  };

  const excluirNcm = async (id:string) => {
    const contexto=contextoAtual;
    if(!confirm("Excluir este cadastro fiscal?"))return;
    try{
      const {data,error}=await supabase.from("ncm_tributacoes").delete().eq("id",id).eq("versao",ncms.find(n=>n.id===id)?.versao ?? 0).select("id").maybeSingle();
      if(error)throw error;if(!data)throw new Error("O registro não foi excluído.");
      if(cfgContexto.current===contexto)setNcms(prev=>prev.filter(v=>v.id!==id));
    }catch(e){alert((e as {message?:string}).message ?? String(e));}
  };

  // Padrões do agro (lib/fiscal/ncm-padrao.ts): grãos com a tributação completa de MT + sementes, fertilizantes,
  // corretivos, defensivos, pecuária, peças e máquinas com o IBS/CBS do grupo. Só inclui o que falta; nunca altera NCM já cadastrado.
  const carregarPadraoAgro = async () => {
    if(!fazendaId||cfgContexto.current!==contextoAtual){alert("Os parâmetros do cliente ainda não terminaram de carregar. Recarregue a página e tente de novo.");return;}
    const {novos,porGrupo}=ncmsDoPadraoAgro(ncms.map(n=>n.ncm));
    if(!novos.length){alert("Todos os NCMs do padrão do agro já estão cadastrados — nada a incluir. NCM fora do padrão entra pelo botão \"+ Adicionar NCM\".");return;}
    const resumo=porGrupo.filter(g=>g.qtd).map(g=>`• ${g.grupo}: ${g.qtd}`).join("\n");
    if(!(await confirmarAcao({titulo:"Carregar padrões do agro",mensagem:`Serão incluídos ${novos.length} NCM(s):\n${resumo}\n\nNCMs já cadastrados não são alterados. Fora dos grãos, ICMS, PIS e COFINS ficam "pela operação fiscal" e só o IBS/CBS é definido.`,perigo:false})))return;
    setCarregandoPresets(true);
    try{
      const {error}=await supabase.from("ncm_tributacoes").insert(novos.map(p=>({...p,fazenda_id:fazendaId})));if(error)throw error;
      await recarregarNcms();
      alert(`${novos.length} NCM(s) do padrão do agro incluído(s):\n${resumo}`);
    }catch(e){alert((e as {message?:string}).message ?? String(e));}finally{setCarregandoPresets(false);}
  };

  const salvarOp = async () => {
    const contexto=contextoAtual;
    if (!(await confirmarAcao({titulo:"Confirmar ação",mensagem:"Salvar os dados conferidos?",perigo:false}))) return;
    if(!modalOp)return;
    if(!fazendaId || cfgContexto.current!==contexto){alert("A operação fiscal NÃO foi salva: os parâmetros do cliente não terminaram de carregar. Recarregue a página e salve de novo.");return;}
    try {
      await salvarCadastroFiscal(supabase,"operacoes_fiscais",{...OP_MODAL_VAZIO,...modalOp},fazendaId);
      await recarregarOps(); if(cfgContexto.current===contexto)setModalOp(null);
    } catch(e){alert((e as {message?:string}).message ?? String(e));}
  };

  const excluirOp = async (id:string) => {
    const contexto=contextoAtual;
    if(!confirm("Excluir este cadastro fiscal?"))return;
    try{
      const {data,error}=await supabase.from("operacoes_fiscais").delete().eq("id",id).eq("versao",operacoes.find(n=>n.id===id)?.versao ?? 0).select("id").maybeSingle();
      if(error)throw error;if(!data)throw new Error("O registro não foi excluído.");
      if(cfgContexto.current===contexto)setOperacoes(prev=>prev.filter(v=>v.id!==id));
    }catch(e){alert((e as {message?:string}).message ?? String(e));}
  };

  const carregarOperacoesPresets = async () => {
    if(!fazendaId||cfgContexto.current!==contextoAtual)return;
    setCarregandoOps(true);
    try{
      const novos=OPERACOES_PRESETS.filter(p=>!operacoes.some(o=>o.cfop_interno===p.cfop_interno&&o.nome===p.nome)).map(p=>({...p,fazenda_id:fazendaId}));
      if(novos.length){const {error}=await supabase.from("operacoes_fiscais").insert(novos);if(error)throw error;}
      await recarregarOps();
    }catch(e){alert((e as {message?:string}).message ?? String(e));}finally{setCarregandoOps(false);}
  };

  // ── Aba Operações Fiscais ──────────────────────────────────────────────────
  const renderOperacoesTab = () => {
    const cstBadge = (cst: string) => {
      const map: { [k: string]: { label: string; bg: string; color: string } } = {
        "051": { label: "Diferido",      bg: "#DCFCE7", color: "#16A34A" },
        "020": { label: "Base Red.",     bg: "#FEF3C7", color: "#B45309" },
        "040": { label: "Isenta",        bg: "#F2F2F2", color: "#2A2A2A" },
        "041": { label: "Não Trib.",     bg: "#F2F2F2", color: "#2A2A2A" },
        "000": { label: "Tributada",     bg: "#FEE2E2", color: "#E24B4A" },
        "08":  { label: "Sem Incid.",    bg: "var(--bg-page)", color: "var(--text-2)"    },
        "06":  { label: "Alíq. Zero",   bg: "#F0FDF4", color: "#16A34A" },
      };
      const s = map[cst] ?? { label: cst, bg: "var(--bg-page)", color: "var(--text-2)" };
      return <span style={{ padding: "2px 7px", borderRadius: 10, fontSize: 11, fontWeight: 600, background: s.bg, color: s.color }}>{s.label}</span>;
    };

    return (
      <div>
        <div style={{ marginBottom: 20 }}>
          <h2 data-arato-h2="true" style={{ margin: "0 0 4px", fontSize: 16, fontWeight: 700, color: "var(--text-1)" }}>Operações Fiscais</h2>
          <p style={{ margin: 0, fontSize: 12, color: "var(--text-3)" }}>
            Define o perfil fiscal de cada tipo de saída — CFOP, ICMS, PIS/COFINS e IBS/CBS.
            Ao emitir uma NF-e o usuário escolhe a operação; o sistema aplica automaticamente o tratamento correto.
          </p>
        </div>

        <div style={{ background: "#F0FDF4", border: "0.5px solid #86EFAC", borderRadius: 8, padding: "10px 16px", marginBottom: 20, fontSize: 12, color: "#166534", lineHeight: 1.7 }}>
          <strong>Diferença chave:</strong>{" "}
          <strong>Industrialização</strong>: CFOP 5101/6101 · ICMS diferido (interno) ou base reduzida 61,11% / 7,33% efetivo (interestadual) · IBS/CBS com redução 60%.{" "}
          <strong>Exportação indireta</strong>: CFOP 5501/6501 · ICMS isento Lei Kandir · IBS/CBS = 0% (imunidade constitucional).{" "}
          <strong>Exportação direta</strong>: CFOP 7101 · mesma imunidade.{" "}
          <strong>Armazém</strong>: CFOP 5905/6905 · não é venda · PIS/COFINS CST 08 (sem incidência).
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <OperationalButton data-arato-button="primary" onClick={carregarOperacoesPresets} disabled={carregandoOps}
            style={{ padding: "7px 16px", background: "#16A34A", color: "#fff", border: "none", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
            {carregandoOps ? "Carregando..." : "Carregar Operações Padrão (MT)"}
          </OperationalButton>
          <div style={{ display: "flex", gap: 8 }}>
            <OperationalButton data-arato-button="secondary" onClick={() => window.print()} className="no-print"
              style={{ padding: "7px 14px", border: "0.5px solid var(--border)", borderRadius: 8, background: "var(--bg-page)", color: "var(--text-2)", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
              🖨 Imprimir
            </OperationalButton>
            <OperationalButton data-arato-button="primary" onClick={() => setModalOp({ ...OP_MODAL_VAZIO })}
              style={{ padding: "7px 18px", background: "#111111", color: "#fff", border: "none", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
              + Nova Operação
            </OperationalButton>
          </div>
        </div>

        <div data-arato-grid-container="true" style={{ overflowX: "auto" }}>
          <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead>
              <tr style={{ background: "var(--bg-page)" }}>
                {["Operação","CFOP int.","CFOP ext.","ICMS interno","ICMS externo","Alíq%","B.Red%","PIS","COFINS","IBS/CBS","Status",""].map(h => (
                  <th key={h} style={{ padding: "8px 10px", textAlign: "left", fontWeight: 600, fontSize: 11, color: "var(--text-2)", borderBottom: "0.5px solid var(--border)", whiteSpace: "nowrap" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {operacoes.map(op => {
                const efetiva = op.icms_aliq * op.icms_base_reduzida_pct / 100;
                const ibsCbsTotal = 19.1; // standard combined IBS+CBS
                return (
                  <tr key={op.id} style={{ borderBottom: "0.5px solid var(--bg-tag)" }}>
                    <td style={{ padding: "8px 10px" }}>
                      <div style={{ fontWeight: 700, fontSize: 13 }}>{op.nome}</div>
                      {op.descricao && <div style={{ color: "var(--text-3)", fontSize: 11, maxWidth: 220, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={op.descricao}>{op.descricao}</div>}
                    </td>
                    <td style={{ padding: "8px 10px", fontFamily: "monospace", fontWeight: 700, color: "var(--text-1)" }}>{op.cfop_interno}</td>
                    <td style={{ padding: "8px 10px", fontFamily: "monospace", fontWeight: 700, color: "var(--text-2)" }}>{op.cfop_externo !== op.cfop_interno ? op.cfop_externo : "—"}</td>
                    <td style={{ padding: "8px 10px" }}>{cstBadge(op.icms_cst_interno)}</td>
                    <td style={{ padding: "8px 10px" }}>{cstBadge(op.icms_cst_externo)}</td>
                    <td style={{ padding: "8px 10px", textAlign: "right" }}>{op.icms_aliq.toFixed(2)}%</td>
                    <td style={{ padding: "8px 10px", textAlign: "right", color: op.icms_base_reduzida_pct < 100 ? "#B45309" : "var(--text-3)" }}>
                      {op.icms_base_reduzida_pct < 100 ? `${op.icms_base_reduzida_pct}% → ${efetiva.toFixed(2)}%` : "—"}
                    </td>
                    <td style={{ padding: "8px 10px" }}>{cstBadge(op.pis_cst)}</td>
                    <td style={{ padding: "8px 10px" }}>{cstBadge(op.cofins_cst)}</td>
                    <td style={{ padding: "8px 10px" }}>
                      {op.ibs_cbs_imune
                        ? <span style={{ padding: "2px 7px", borderRadius: 10, fontSize: 11, fontWeight: 700, background: "#F2F2F2", color: "#2A2A2A" }}>0% — Imune</span>
                        : <span style={{ padding: "2px 7px", borderRadius: 10, fontSize: 11, fontWeight: 600, background: "#FEF3C7", color: "#B45309" }}>
                            {op.ibs_cbs_reducao_pct > 0 ? `−${op.ibs_cbs_reducao_pct}% red.` : "Padrão"}
                          </span>
                      }
                    </td>
                    <td style={{ padding: "8px 10px" }}>
                      <span style={{ padding: "2px 7px", borderRadius: 10, fontSize: 11, fontWeight: 600, background: op.ativa ? "#DCFCE7" : "#FEE2E2", color: op.ativa ? "#16A34A" : "#E24B4A" }}>
                        {op.ativa ? "Ativa" : "Inativa"}
                      </span>
                    </td>
                    <td style={{ padding: "8px 10px" }}>
                      <div style={{ display: "flex", gap: 6 }}>
                        <OperationalButton data-arato-button="secondary" onClick={() => setModalOp(op)} style={{ background: "none", border: "0.5px solid var(--border)", borderRadius: 6, padding: "3px 10px", fontSize: 11, cursor: "pointer" }}>Editar</OperationalButton>
                        <OperationalButton data-arato-button="icon" onClick={() => excluirOp(op.id)} style={{ background: "none", border: "0.5px solid #FCA5A5", borderRadius: 6, padding: "3px 8px", fontSize: 11, cursor: "pointer", color: "#E24B4A" }}>×</OperationalButton>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {operacoes.length === 0 && (
                <tr><td colSpan={12} style={{ padding: "28px", textAlign: "center", color: "var(--text-3)" }}>
                  Nenhuma operação configurada. Clique em "Carregar Operações Padrão (MT)" para começar.
                </td></tr>
              )}
            </tbody>
          </OperationalGrid>
        </div>
      </div>
    );
  };

  // ── Render helpers ────────────────────────────────────────────────────────

  // `doCadastro`: campos que vêm do cadastro do titular; aparecem travados e não são editados aqui
  const renderFieldsGrid = (modulo: string, fields: FieldDef[], doCadastro: Record<string, string> = {}) => (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "14px 20px" }}>
      {fields.map(f => (
        <div key={f.key}>
          {campo(f.label,
            f.type === "select" ? (
              sel({
                value: String(cfgs[modulo]?.[f.key] ?? ""),
                onChange: e => setCfg(modulo, f.key, e.target.value),
                children: [
                  <option key="" value="">— selecione —</option>,
                  ...(f.options ?? []).map((o, i) => <option key={o} value={o}>{f.labels?.[i] ?? o}</option>),
                ] as React.ReactNode,
              })
            ) : (
              inp({
                type: f.type === "password" ? "password" : f.type === "number" ? "number" : "text",
                placeholder: f.placeholder,
                value: doCadastro[f.key] || String(cfgs[modulo]?.[f.key] ?? ""),
                disabled: !!doCadastro[f.key],
                title: doCadastro[f.key] ? "Vem do cadastro. Altere em Cadastros." : undefined,
                onChange: e => setCfg(modulo, f.key, e.target.value),
              })
            )
          )}
        </div>
      ))}
    </div>
  );

  const renderFields = (modulo: string, fields: FieldDef[], fazendaIdAlvo?: string) => (
    <div>
      {renderFieldsGrid(modulo, fields)}
      <div style={{ marginTop: 20 }}>
        <OperationalButton data-arato-button="toggle"
          onClick={() => salvar(modulo, fazendaIdAlvo)}
          disabled={salvando === modulo}
          style={{ padding: "9px 22px", background: ok === modulo ? "#16A34A" : "#111111", color: "#fff", border: "none", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer" }}
        >
          {salvando === modulo ? "Salvando..." : ok === modulo ? "Salvo!" : "Salvar Parâmetros"}
        </OperationalButton>
      </div>
    </div>
  );

  // Preenche automaticamente o config fiscal a partir do cadastro do produtor/empresa.
  // forcar = clique no botão "Preencher do Cadastro": mostra os dados na tela PRIMEIRO e só então pergunta se grava
  // (antes perguntava "Salvar?" com a tela ainda vazia — Aula, 11/12/2026). Campo vazio no cadastro nunca apaga o que já
  // está configurado. Mesmo CPF/CNPJ cadastrado como empresa e como produtor (ex.: Agropecuária Boa Esperança): o que
  // faltar num vem do outro. Sem código IBGE no cadastro, vem pelo CEP.
  // Sem forcar (abertura do card): só preenche localmente, e só se o CPF/CNPJ ainda não foi configurado.
  async function autoPreencherDoCadastro(emitter: EmitterEntry, forcar = false) {
    const existente = cfgs[emitter.moduloKey] ?? {};
    if (!forcar && existente.cpf_cnpj_emitente) return;
    const dig = (v?: string | null) => (v ?? "").replace(/\D/g, "");
    const doc = dig(emitter.cpf_cnpj);
    const emp = emitter.type === "empresa" ? empresas.find(x => x.id === emitter.id) : undefined;
    const prod = emitter.type === "produtor" ? produtores.find(x => x.id === emitter.id) : undefined;
    if (!emp && !prod) return;
    const outro: Partial<ProdutorMin & EmpresaMin> | undefined = doc
      ? (emp ? produtores.find(p => dig(p.cpf_cnpj) === doc) : empresas.find(e => dig(e.cpf_cnpj) === doc))
      : undefined;
    const principal: Partial<ProdutorMin & EmpresaMin> = (emp ?? prod)!;
    const campo = (k: keyof (ProdutorMin & EmpresaMin)) => {
      const v = String(principal[k] ?? "").trim();
      return v || String(outro?.[k] ?? "").trim();
    };
    // Endereço vem junto de um mesmo cadastro (não mistura rua de um com cidade do outro)
    const temEnd = (c?: Partial<ProdutorMin & EmpresaMin>) => !!c && !!(String(c.logradouro ?? "").trim() || dig(c.cep));
    const end = temEnd(principal) ? principal : temEnd(outro) ? outro! : principal;
    const seed: Record<string, string> = {
      cpf_cnpj_emitente: String(principal.cpf_cnpj ?? ""),
      razao_social:      emp ? String(emp.razao_social ?? emp.nome ?? "") : String(prod?.nome ?? ""),
      ie_emitente:       campo("inscricao_est"),
      logradouro:        String(end.logradouro ?? ""),
      numero:            String(end.numero ?? "") || (String(end.logradouro ?? "").trim() ? "S/N" : ""),
      complemento:       String(end.complemento ?? ""),
      bairro:            String(end.bairro ?? ""),
      municipio:         String(end.municipio ?? ""),
      municipio_nome:    String(end.municipio ?? ""),
      municipio_ibge:    dig(end.municipio_ibge),
      uf_emitente:       String(end.estado ?? ""),
      cep:               dig(end.cep),
      fone:              campo("telefone"),
    };
    const preenchidos = Object.fromEntries(Object.entries(seed).filter(([, v]) => v.trim())) as Record<string, string>;
    // IBGE pelo CEP quando o cadastro não tem o código
    if (!preenchidos.municipio_ibge && preenchidos.cep?.length === 8) {
      try {
        const via = await (await fetch(`https://viacep.com.br/ws/${preenchidos.cep}/json/`)).json() as { erro?: boolean; ibge?: string; localidade?: string; uf?: string };
        if (!via.erro && via.ibge) {
          preenchidos.municipio_ibge = via.ibge;
          if (!preenchidos.municipio && via.localidade) { preenchidos.municipio = via.localidade; preenchidos.municipio_nome = via.localidade; }
          if (!preenchidos.uf_emitente && via.uf) preenchidos.uf_emitente = via.uf;
        }
      } catch { /* sem internet: segue sem o IBGE */ }
    }
    if (forcar) {
      const atual = (cfgs[emitter.moduloKey] ?? {}) as Record<string, string>;
      const resultado = { ...atual, ...preenchidos } as CfgModulo;
      // Mostra na tela antes de perguntar
      setCfgs(prev => ({ ...prev, [emitter.moduloKey]: resultado }));
      const r = resultado as Record<string, unknown>;
      const vazio = (k: string) => !String(r[k] ?? "").trim();
      const faltam = [
        vazio("logradouro") && "endereço (rua/estrada)",
        vazio("municipio_ibge") && "município (código IBGE)",
        vazio("cep") && "CEP",
        vazio("ie_emitente") && "inscrição estadual",
      ].filter(Boolean) as string[];
      const ondeCad = emitter.type === "empresa" ? "Cadastros → Entidades → Empresas" : "Cadastros → Entidades → Produtores";
      const mensagem = "Os dados do cadastro já estão na tela." +
        (faltam.length ? `\n\nO cadastro não tem: ${faltam.join(", ")}. Complete em ${ondeCad} ou digite aqui.` : "") +
        "\n\nSalvar os parâmetros agora? (Cancelar deixa os dados na tela, sem salvar.)";
      if (!(await confirmarAcao({ titulo: "Preencher do Cadastro", mensagem, perigo: false }))) return;
      await persistirConfig(emitter.moduloKey, resultado);
      return;
    }
    setCfgs(prev => {
      const atual = (prev[emitter.moduloKey] ?? {}) as Record<string, string>;
      // Campos já preenchidos (não vazios) prevalecem na abertura do card.
      const jaPreenchidos = Object.fromEntries(Object.entries(atual).filter(([, v]) => v !== "" && v != null));
      const resultado = { ...preenchidos, ...jaPreenchidos };
      return { ...prev, [emitter.moduloKey]: resultado as CfgModulo };
    });
  }

  // Emitentes do MDF-e: empresas e produtores pessoa física (um por CPF: "FULANO" e "FULANO E OUTROS" são o mesmo titular)
  const emitentesMdfe: { doc: string; nome: string; cpf_cnpj?: string; pf: boolean }[] = (() => {
    const lista = empresas.map(e => ({ doc: (e.cpf_cnpj ?? "").replace(/\D/g, ""), nome: e.razao_social ?? e.nome ?? "Empresa", cpf_cnpj: e.cpf_cnpj, pf: false }));
    const vistos = new Set(lista.map(e => e.doc));
    const pfs = produtores
      .map(p => ({ doc: (p.cpf_cnpj ?? "").replace(/\D/g, ""), nome: p.nome, cpf_cnpj: p.cpf_cnpj, pf: true }))
      .filter(p => p.doc.length === 11)
      .sort((a, b) => a.nome.length - b.nome.length);
    for (const p of pfs) if (!vistos.has(p.doc)) { vistos.add(p.doc); lista.push(p); }
    return lista.filter(e => e.doc);
  })();

  // ── Aba Fiscal — por emitente ─────────────────────────────────────────────
  const renderFiscalTab = () => {
    const emitters: EmitterEntry[] = [
      ...empresas.map(e => ({ type: "empresa" as const, id: e.id, nome: e.razao_social ?? e.nome ?? "Empresa", cpf_cnpj: e.cpf_cnpj, moduloKey: `fiscal_emp_${(e.cpf_cnpj ?? "").replace(/\D/g, "")}` })),
      ...produtores.map(p => ({ type: "produtor" as const, id: p.id, nome: p.nome, cpf_cnpj: p.cpf_cnpj, moduloKey: `fiscal_pf_${(p.cpf_cnpj ?? "").replace(/\D/g, "")}` })),
    ];

    const ambienteGlobal = (cfgs["fiscal_global"]?.ambiente as string) || "homologacao";

    return (
      <div>
        <div style={{ marginBottom: 20 }}>
          <h2 data-arato-h2="true" style={{ margin: "0 0 4px", fontSize: 16, fontWeight: 700, color: "var(--text-1)" }}>Parâmetros Fiscais — NF-e por Emitente</h2>
          <p style={{ margin: 0, fontSize: 12, color: "var(--text-3)" }}>
            Cada empresa (PJ) ou produtor (PF) que emite NF-e tem configuração independente — série, numeração, endereço e certificado próprios.
            A tributação por produto é configurada na aba <strong>Tributação NCM</strong>.
          </p>
        </div>

        {/* ── Ambiente SEFAZ Global ─────────────────────────────────── */}
        <div style={{ background: "var(--bg-card)", border: `2px solid ${ambienteGlobal === "producao" ? "#16A34A" : "#C9921B"}`, borderRadius: 12, padding: "18px 22px", marginBottom: 24 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 14 }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 3 }}>Ambiente SEFAZ</div>
              <div style={{ fontSize: 12, color: "var(--text-3)" }}>
                {ambienteGlobal === "producao"
                  ? "Produção — NF-e com validade fiscal real. Transmite à SEFAZ."
                  : "Homologação — ambiente de testes. NF-e sem validade fiscal."}
              </div>
            </div>
            <div style={{ display: "flex", gap: 0, background: "var(--bg-page)", border: "0.5px solid var(--border)", borderRadius: 30, padding: "4px" }}>
              {(["homologacao", "producao"] as const).map(v => {
                const ativo = ambienteGlobal === v;
                return (
                  <OperationalButton data-arato-button="toggle"
                    key={v}
                    onClick={async () => {
                      const newCfg = { ...(cfgs["fiscal_global"] ?? {}), ambiente: v };
                      await salvarComValor("fiscal_global", newCfg);
                    }}
                    style={{
                      padding: "8px 24px", borderRadius: 26, border: "none", cursor: "pointer",
                      fontSize: 13, fontWeight: ativo ? 700 : 400,
                      background: ativo ? (v === "producao" ? "#16A34A" : "#C9921B") : "transparent",
                      color: ativo ? "#fff" : "var(--text-3)",
                      transition: "all 0.15s",
                    }}
                  >
                    {v === "producao" ? "🟢 Produção" : "🟡 Homologação"}
                  </OperationalButton>
                );
              })}
            </div>
          </div>
          {ambienteGlobal === "producao" && (
            <div style={{ marginTop: 12, padding: "8px 12px", background: "#FEF2F2", border: "0.5px solid #FCA5A5", borderRadius: 8, fontSize: 12, color: "#B91C1C" }}>
              ⚠️ <strong>Atenção:</strong> em Produção, toda NF-e transmitida tem validade fiscal real e gera obrigação tributária. Certifique-se de ter o certificado digital A1 configurado.
            </div>
          )}
        </div>

        <div style={{ background: "#F2F2F2", border: "0.5px solid #444444", borderRadius: 8, padding: "10px 16px", marginBottom: 20, fontSize: 12, color: "var(--text-1)", lineHeight: 1.6 }}>
          <strong>Certificado digital:</strong> faça upload do arquivo <code>.pfx</code> (e-CNPJ ou e-CPF) em{" "}
          <strong>Supabase → Storage → Bucket: <code>certificados</code></strong> (privado). Informe o caminho relativo e a senha.
          O sistema baixa e assina automaticamente cada NF-e.
        </div>

        {emitters.length === 0 ? (
          <div data-arato-statistic="action" style={{ background: "var(--bg-card)", border: "0.5px dashed var(--border)", borderRadius: 10, padding: "40px 24px", textAlign: "center", color: "var(--text-3)" }}>
            <div style={{ fontSize: 28, marginBottom: 12 }}>📋</div>
            <div style={{ fontWeight: 600, marginBottom: 6, color: "var(--text-2)" }}>Nenhum emitente cadastrado</div>
            <div style={{ fontSize: 12, marginBottom: 16 }}>
              Cadastre uma <strong>Empresa</strong> (PJ) ou <strong>Produtor</strong> (PF) em Cadastros primeiro.
            </div>
            <a href="/cadastros" style={{ display: "inline-block", padding: "8px 20px", background: "#111111", color: "#fff", borderRadius: 8, fontSize: 13, fontWeight: 600, textDecoration: "none" }}>
              Ir para Cadastros
            </a>
          </div>
        ) : (
          emitters.map(emitter => {
            // Chave ÚNICA do cartão (módulo + id do cadastro): dois produtores com o mesmo CPF
            // (ex.: "Dirceu Ogliari Junior" e "Dirceu Ogliari Junior e Outro") têm o mesmo
            // moduloKey — usar só ele como chave/expansão abria sempre o primeiro cartão e impedia
            // configurar o segundo (achado 25/09/2026).
            const uid = `${emitter.moduloKey}::${emitter.id}`;
            const isOpen = expandedEmitter === uid;
            const c = cfgs[emitter.moduloKey] ?? {};
            const isConfigured = !!(c.cpf_cnpj_emitente);
            const certPath = String(c.cert_a1_path ?? "");
            const certPathIsEmail = certPath.includes("@");
            const certPathMissesFile = certPath.length > 0 && !certPathIsEmail && !/\.(pfx|p12|cer|crt)$/i.test(certPath);
            const certPathInvalid = certPathIsEmail || certPathMissesFile;
            const hasCert = !!(c.cert_a1_path) && !certPathInvalid;
            // Caminho correto cadastrado via upload (pode ser diferente do atual)
            const certMeta = cfgs[`certificado_a1_${emitter.id}`] ?? null;
            const certCorrectPath = String((certMeta as Record<string, unknown>)?.storage_path ?? "");

            return (
              <div key={uid} style={{ border: `0.5px solid ${isOpen ? "#111111" : "var(--border)"}`, borderRadius: 10, marginBottom: 10, overflow: "hidden", boxShadow: isOpen ? "0 2px 8px rgba(26,72,112,0.08)" : "none" }}>

                {/* Header */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 18px", background: isOpen ? "#F0F5FF" : "var(--bg-card)", cursor: "pointer", userSelect: "none" }}
                  onClick={() => { const opening = !isOpen; setExpandedEmitter(opening ? uid : null); if (opening) autoPreencherDoCadastro(emitter); }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 9px", borderRadius: 10, background: emitter.type === "empresa" ? "#F2F2F2" : "#F0FDF4", color: emitter.type === "empresa" ? "#2A2A2A" : "#16A34A", border: `0.5px solid ${emitter.type === "empresa" ? "#BFDBFE" : "#BBF7D0"}` }}>
                      {emitter.type === "empresa" ? "PJ — e-CNPJ" : "PF — e-CPF"}
                    </span>
                    <span style={{ fontWeight: 700, fontSize: 14 }}>{emitter.nome}</span>
                    {emitter.cpf_cnpj && <span style={{ fontSize: 12, color: "var(--text-3)", fontFamily: "monospace" }}>{emitter.cpf_cnpj}</span>}
                    <span style={{ fontSize: 11, padding: "2px 9px", borderRadius: 10, fontWeight: 600, background: isConfigured ? "#DCFCE7" : "#FEF3C7", color: isConfigured ? "#16A34A" : "#B45309" }}>
                      {isConfigured ? "Configurado" : "Pendente"}
                    </span>
                    {isConfigured && (
                      <span style={{ fontSize: 11, padding: "2px 9px", borderRadius: 10, fontWeight: 600, background: hasCert ? "#DCFCE7" : "#FEE2E2", color: hasCert ? "#16A34A" : "#E24B4A" }}>
                        {hasCert ? "Certificado vinculado" : certPathIsEmail ? "Caminho inválido (e-mail?)" : "Sem certificado"}
                      </span>
                    )}
                  </div>

                  {/* Ambiente SEFAZ — toggle rápido no header */}
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <div onClick={e => e.stopPropagation()} style={{ display: "flex", alignItems: "center", gap: 6, background: "var(--bg-page)", border: "0.5px solid var(--border)", borderRadius: 20, padding: "3px 4px" }}>
                      {(["homologacao", "producao"] as const).map(v => {
                        const atual = (c.ambiente as string) || "homologacao";
                        const ativo = atual === v;
                        return (
                          <OperationalButton data-arato-button="toggle"
                            key={v}
                            onClick={async () => {
                              const newCfg = { ...(cfgs[emitter.moduloKey] ?? {}), ambiente: v };
                              await salvarComValor(emitter.moduloKey, newCfg);
                            }}
                            style={{
                              padding: "3px 12px", borderRadius: 16, border: "none", cursor: "pointer", fontSize: 11, fontWeight: ativo ? 700 : 400,
                              background: ativo ? (v === "producao" ? "#16A34A" : "#C9921B") : "transparent",
                              color: ativo ? "#fff" : "var(--text-3)",
                              transition: "all 0.15s",
                            }}
                          >
                            {v === "producao" ? "Produção" : "Homologação"}
                          </OperationalButton>
                        );
                      })}
                    </div>
                    <span style={{ fontSize: 13, color: "var(--text-3)" }}>{isOpen ? "▲" : "▼"}</span>
                  </div>
                </div>

                {/* Body */}
                {isOpen && (
                  <div style={{ padding: "22px 18px", borderTop: "0.5px solid var(--border)" }}>

                    {/* Banner de preenchimento automático */}
                    <div style={{ marginBottom: 18, padding: "9px 14px", background: "#F2F2F2", border: "0.5px solid #BFDBFE", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                      <span style={{ fontSize: 12, color: "var(--text-1)" }}>
                        CPF/CNPJ, nome e endereço vêm do cadastro do {emitter.type === "produtor" ? "produtor" : "empresa"}.
                      </span>
                      <OperationalButton data-arato-button="toggle"
                        onClick={() => autoPreencherDoCadastro(emitter, true)}
                        disabled={salvando === emitter.moduloKey}
                        style={{ padding: "5px 14px", background: ok === emitter.moduloKey ? "#16A34A" : "#111111", color: "#fff", border: "none", borderRadius: 6, fontSize: 11, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" }}>
                        {salvando === emitter.moduloKey ? "Preenchendo..." : ok === emitter.moduloKey ? "✓ Preenchido e salvo!" : "↺ Preencher do Cadastro"}
                      </OperationalButton>
                    </div>

                    {/* Identificação */}
                    <div style={{ marginBottom: 24 }}>
                      {secHeader("Identificação do Emitente")}
                      {renderFieldsGrid(emitter.moduloKey, emitter.type === "produtor" ? FISCAL_IDENT_PF : FISCAL_IDENT, (() => {
                        const t = emitter.type === "produtor" ? produtores.find(x => x.id === emitter.id) : empresas.find(x => x.id === emitter.id);
                        const nome = emitter.type === "produtor" ? (t as ProdutorMin | undefined)?.nome : (t as EmpresaMin | undefined)?.razao_social || (t as EmpresaMin | undefined)?.nome;
                        return { cpf_cnpj_emitente: t?.cpf_cnpj ?? "", razao_social: nome ?? "", ...(emitter.type === "empresa" ? { ie_emitente: t?.inscricao_est ?? "" } : {}) };
                      })())}
                    </div>

                    {/* Inscrições Estaduais — por produtor (PF): uma config completa por IE.
                        Por empresa (PJ): mantido o mecanismo antigo de IE por UF de destino,
                        já que decidiu não estender múltiplas IEs pra PJ por ora. */}
                    {emitter.type === "produtor" ? (() => {
                      const ies = iesPorProdutor[emitter.id] ?? [];
                      return (
                        <div style={{ marginBottom: 24 }}>
                          {secHeader(`Inscrições Estaduais (${ies.length})`)}
                          <p style={{ fontSize: 11, color: "var(--text-3)", margin: "0 0 12px" }}>
                            Série, numeração, CRT e IBS/CBS são configurados por IE — cada estabelecimento tem sua própria numeração perante a SEFAZ.
                            Endereço e cadastro das IEs ficam em <strong>Cadastros → Entidades → Produtores → Inscrições Estaduais</strong>, não aqui.
                          </p>
                          {ies.length === 0 && (
                            <div style={{ fontSize: 12, color: "var(--text-3)", padding: "10px 0" }}>
                              Nenhuma IE cadastrada pra este produtor ainda — cadastre em Cadastros → Entidades → Produtores.
                            </div>
                          )}
                          {ies.map(ie => {
                            const key = ieModuloKey(emitter.moduloKey, ie.id);
                            const endereco = [ie.logradouro, ie.numero, ie.bairro].filter(Boolean).join(", ");
                            const semEndereco = !ie.logradouro && !ie.cep;
                            return (
                              <div key={ie.id} style={{ border: "0.5px solid var(--border)", borderRadius: 8, padding: "12px 14px", marginBottom: 10, background: "var(--bg-page)" }}>
                                <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginBottom: 6, flexWrap: "wrap" }}>
                                  <strong style={{ fontSize: 13, color: "var(--text-1)" }}>IE {ie.inscricao_estadual}</strong>
                                  <span style={{ fontSize: 11, color: "var(--text-3)" }}>{ie.municipio ?? "—"}/{ie.estado}</span>
                                  {!ie.ativa && <span style={{ fontSize: 10, background: "#F3F4F6", color: "var(--text-2)", padding: "1px 8px", borderRadius: 10 }}>Inativa</span>}
                                </div>
                                <div style={{ marginBottom: 10 }}>
                                  {semEndereco ? (
                                    <span style={{ fontSize: 11, color: "#E24B4A", fontWeight: 600 }}>
                                      ⚠ Endereço não cadastrado — obrigatório pra emitir NF-e. Cadastre em Cadastros → Entidades → Produtores → Inscrições Estaduais.
                                    </span>
                                  ) : (
                                    <span style={{ fontSize: 11, color: "var(--text-3)" }}>
                                      📍 {endereco}{ie.cep ? ` — CEP ${ie.cep}` : ""}
                                      {!ie.cep && <span style={{ color: "#C9921B", fontWeight: 600 }}> · CEP não informado</span>}
                                    </span>
                                  )}
                                </div>
                                {renderFields(key, IE_FISCAL_FIELDS, ie.fazenda_id ?? undefined)}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })() : (() => {
                      const iesPorUf: { uf: string; ie: string }[] = (() => {
                        try { return JSON.parse(String(c.ies_por_uf ?? "[]")); } catch { return []; }
                      })();
                      const setIes = (novas: { uf: string; ie: string }[]) =>
                        setCfg(emitter.moduloKey, "ies_por_uf", JSON.stringify(novas));
                      return (
                        <div style={{ marginBottom: 24 }}>
                          {secHeader("Inscrições Estaduais por UF (quando possui IE em mais de um estado)")}
                          {iesPorUf.length > 0 && (
                            <div data-arato-item-grid="true" style={{ display: "grid", gridTemplateColumns: "80px 1fr 32px", gap: "8px 10px", marginBottom: 10, alignItems: "center" }}>
                              <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-2)", textTransform: "uppercase" }}>UF</div>
                              <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-2)", textTransform: "uppercase" }}>Inscrição Estadual</div>
                              <div />
                              {iesPorUf.map((row, i) => (
                                <>
                                  <input key={`uf-${i}`} value={row.uf} maxLength={2}
                                    onChange={e => { const n = [...iesPorUf]; n[i] = { ...n[i], uf: e.target.value.toUpperCase() }; setIes(n); }}
                                    placeholder="MT" style={{ padding: "6px 8px", border: "0.5px solid var(--border)", borderRadius: 6, fontSize: 13, outline: "none", textTransform: "uppercase", textAlign: "center" }} />
                                  <input key={`ie-${i}`} value={row.ie}
                                    onChange={e => { const n = [...iesPorUf]; n[i] = { ...n[i], ie: e.target.value }; setIes(n); }}
                                    placeholder="Número da IE" style={{ padding: "6px 8px", border: "0.5px solid var(--border)", borderRadius: 6, fontSize: 13, outline: "none", width: "100%", boxSizing: "border-box" as const }} />
                                  <OperationalButton data-arato-button="icon" key={`rm-${i}`} onClick={() => setIes(iesPorUf.filter((_, j) => j !== i))}
                                    style={{ background: "none", border: "0.5px solid #E24B4A", borderRadius: 5, color: "#E24B4A", fontSize: 14, cursor: "pointer", width: 28, height: 28, display: "flex", alignItems: "center", justifyContent: "center" }}>×</OperationalButton>
                                </>
                              ))}
                            </div>
                          )}
                          <OperationalButton data-arato-button="secondary" onClick={() => setIes([...iesPorUf, { uf: "", ie: "" }])}
                            style={{ fontSize: 12, padding: "5px 12px", border: "0.5px solid var(--border)", borderRadius: 6, background: "var(--bg-page)", cursor: "pointer", color: "var(--text-1)" }}>
                            + Adicionar IE por UF
                          </OperationalButton>
                          {iesPorUf.length > 0 && (
                            <p style={{ fontSize: 11, color: "var(--text-3)", margin: "8px 0 0" }}>
                              Ao emitir NF-e, o sistema usa a IE da UF do destinatário. Se não encontrar, usa a IE principal acima.
                            </p>
                          )}
                        </div>
                      );
                    })()}

                    {/* Endereço */}
                    <div style={{ marginBottom: 24 }}>
                      {secHeader("Endereço")}
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "14px 20px" }}>
                        <div>
                          {campo("CEP",
                            inp({
                              value: String(c.cep ?? ""),
                              placeholder: "78000-000",
                              onChange: e => setCfg(emitter.moduloKey, "cep", e.target.value),
                              onBlur: e => buscarCep(e.target.value, emitter.moduloKey),
                            })
                          )}
                        </div>
                        <div style={{ gridColumn: "2 / 4" }}>
                          {campo("Logradouro", inp({ value: String(c.logradouro ?? ""), placeholder: "Rua, Rodovia, Fazenda...", onChange: e => setCfg(emitter.moduloKey, "logradouro", e.target.value) }))}
                        </div>
                        <div>
                          {campo("Número", inp({ value: String(c.numero ?? ""), placeholder: "S/N", onChange: e => setCfg(emitter.moduloKey, "numero", e.target.value) }))}
                        </div>
                        <div>
                          {campo("Complemento", inp({ value: String(c.complemento ?? ""), onChange: e => setCfg(emitter.moduloKey, "complemento", e.target.value) }))}
                        </div>
                        <div>
                          {campo("Bairro / Distrito", inp({ value: String(c.bairro ?? ""), onChange: e => setCfg(emitter.moduloKey, "bairro", e.target.value) }))}
                        </div>
                        <div>
                          {campo("Município", inp({ value: String(c.municipio ?? ""), onChange: e => setCfg(emitter.moduloKey, "municipio", e.target.value) }))}
                        </div>
                        <div>
                          {campo("Código IBGE", inp({ value: String(c.municipio_ibge ?? ""), placeholder: "(automático via CEP)", onChange: e => setCfg(emitter.moduloKey, "municipio_ibge", e.target.value) }))}
                        </div>
                        <div>
                          {campo("UF", inp({ value: String(c.uf_emitente ?? ""), placeholder: "MT", maxLength: 2, onChange: e => setCfg(emitter.moduloKey, "uf_emitente", e.target.value.toUpperCase()) }))}
                        </div>
                        <div>
                          {campo("Telefone", inp({ value: String(c.fone ?? ""), placeholder: "(65) 99999-9999", onChange: e => setCfg(emitter.moduloKey, "fone", e.target.value) }))}
                        </div>
                      </div>
                    </div>

                    {/* CFOPs padrão */}
                    <div style={{ marginBottom: 24 }}>
                      {secHeader("CFOPs Padrão")}
                      {renderFieldsGrid(emitter.moduloKey, FISCAL_CFOP)}
                    </div>

                    {/* Certificado e Reforma */}
                    <div style={{ marginBottom: 24 }}>
                      {secHeader("Certificado Digital e Reforma Tributária")}
                      {certPathInvalid && !certCorrectPath && (
                        <div style={{ marginBottom: 14, padding: "10px 14px", background: "#FEF9C3", border: "0.5px solid #FDE68A", borderRadius: 8, fontSize: 12, color: "#78350F" }}>
                          Caminho do certificado inválido (<code>{certPath || "vazio"}</code>). Faça o upload do arquivo <code>.pfx</code> abaixo para corrigir automaticamente.
                        </div>
                      )}
                      {certCorrectPath && certPathInvalid && (
                        <div style={{ marginBottom: 14, padding: "10px 14px", background: "#DCFCE7", border: "0.5px solid #86EFAC", borderRadius: 8, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 12 }}>
                          <span style={{ color: "#166534", flex: 1 }}>Certificado cadastrado: <code>{certCorrectPath}</code></span>
                          <OperationalButton data-arato-button="primary"
                            disabled={getCertState(emitter.moduloKey).loading} onClick={()=>revalidarCertificado(emitter.moduloKey,emitter.cpf_cnpj ?? "",certCorrectPath)}
                            style={{ padding: "4px 14px", background: "#16A34A", color: "#fff", border: "none", borderRadius: 6, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                            Revalidar vínculo do certificado
                          </OperationalButton>
                        </div>
                      )}

                      {/* Upload de certificado A1 */}
                      {(() => {
                        const cs = getCertState(emitter.moduloKey);
                        // Nome amigável do arquivo atual (última parte do path)
                        const certNomeAtual = String((certMeta as Record<string,unknown>)?.arquivo_nome ?? c.cert_a1_arquivo_nome ?? "") || (certPath ? certPath.split("/").pop() ?? certPath : "");
                        const certVenc = String((cfgs[emitter.moduloKey] as Record<string,unknown>)?.cert_a1_vencimento ?? (certMeta as Record<string,unknown>)?.data_vencimento ?? "");
                        return (
                          <div data-arato-panel="true" style={{ marginBottom: 14, padding: "14px 16px", background: "#F8FAFC", border: "0.5px solid #CBD5E1", borderRadius: 8 }}>
                            <VerificarCertificado fazendaId={fazendaId} documento={emitter.cpf_cnpj} versao={certPath} />
                            {/* Status atual */}
                            {hasCert && !certPathInvalid && !(cfgs[emitter.moduloKey] as Record<string, unknown>)?.cert_a1_senha ? (
                              <div style={{ marginBottom: 12, padding: "8px 12px", background: "#FEF3C7", border: "0.5px solid #FCD34D", borderRadius: 6, fontSize: 12, color: "#92400E", fontWeight: 600 }}>
                                Arquivo do certificado enviado, mas a SENHA não está salva — a NF-e não pode ser emitida. Envie o certificado de novo informando a senha (abaixo).
                              </div>
                            ) : hasCert && !certPathInvalid ? (
                              <div data-arato-statistic="display" style={{ marginBottom: 12, padding: "8px 12px", background: "#DCFCE7", border: "0.5px solid #86EFAC", borderRadius: 6, display: "flex", alignItems: "center", gap: 10 }}>
                                <span style={{ fontSize: 18 }}>✓</span>
                                <div>
                                  <div style={{ fontSize: 12, fontWeight: 600, color: "#166534" }}>Certificado cadastrado</div>
                                  <div style={{ fontSize: 11, color: "#166534" }}>{certNomeAtual}{certVenc ? ` · vencimento cadastrado: ${certVenc}` : ""}</div>
                                </div>
                              </div>
                            ) : (
                              <div style={{ marginBottom: 12, padding: "8px 12px", background: "#FEF3C7", border: "0.5px solid #FCD34D", borderRadius: 6, fontSize: 12, color: "#92400E", fontWeight: 600 }}>
                                Certificado não configurado — NF-e não pode ser emitida.
                              </div>
                            )}
                            <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-1)", marginBottom: 10 }}>{hasCert ? "Atualizar certificado" : "Enviar certificado A1 (.pfx)"}</div>
                            <OperationalFilters data-arato-filters="true" style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
                              <div>
                                <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Arquivo .pfx / .p12</div>
                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                  <label data-arato-label="true" style={{ padding: "6px 14px", background: "#111111", color: "#fff", borderRadius: 6, fontSize: 12, cursor: "pointer", fontWeight: 600 }}>
                                    Selecionar arquivo
                                    <input type="file" accept=".pfx,.p12,.cer" style={{ display: "none" }}
                                      onChange={e => setCertField(emitter.moduloKey, { file: e.target.files?.[0] ?? null })} />
                                  </label>
                                  <span style={{ fontSize: 12, color: cs.file ? "#166534" : "#888" }}>{cs.file ? cs.file.name : "Nenhum selecionado"}</span>
                                </div>
                              </div>
                              <div>
                                <div style={{ fontSize: 11, color: "#555", marginBottom: 4 }}>Senha do certificado</div>
                                <input type="password" value={cs.senha} onChange={e => setCertField(emitter.moduloKey, { senha: e.target.value })}
                                  placeholder="Senha do .pfx"
                                  style={{ padding: "7px 10px", border: "0.5px solid #CBD5E1", borderRadius: 6, fontSize: 13, width: 180 }} />
                              </div>
                              <OperationalButton data-arato-button="toggle"
                                disabled={!cs.file || !cs.senha.trim() || cs.loading}
                                onClick={() => fazerUploadCert({ id: emitter.id, moduloKey: emitter.moduloKey, cpf_cnpj: emitter.cpf_cnpj, nome: emitter.nome })}
                                style={{ padding: "7px 20px", background: cs.loading ? "#94A3B8" : (!cs.file || !cs.senha.trim() ? "#CBD5E1" : "#111111"), color: "#fff", border: "none", borderRadius: 6, fontSize: 12, fontWeight: 600, cursor: cs.loading || !cs.file || !cs.senha.trim() ? "not-allowed" : "pointer" }}>
                                {cs.loading ? "Enviando..." : "Enviar"}
                              </OperationalButton>
                            </OperationalFilters>
                            {cs.ok && <div style={{ marginTop: 8, color: "#16A34A", fontSize: 12, fontWeight: 600 }}>✓ Certificado atualizado com sucesso!</div>}
                            {cs.erro && <div style={{ marginTop: 8, color: "#DC2626", fontSize: 12 }}>{cs.erro}</div>}
                          </div>
                        );
                      })()}
                      {/* Pra produtor (PF), IBS/CBS agora é configurado por IE, na seção acima */}
                      {emitter.type === "empresa" && renderFieldsGrid(emitter.moduloKey, FISCAL_CERT)}
                    </div>

                    {/* Textos legais */}
                    <div style={{ marginBottom: 24 }}>
                      {secHeader("Obrigações Fiscais — infCpl automático")}

                      {/* Botão pré-preencher MT */}
                      <div style={{ marginBottom: 14, display: "flex", alignItems: "center", gap: 10 }}>
                        <OperationalButton data-arato-button="secondary"
                          onClick={() => {
                            setCfg(emitter.moduloKey, "inf_cpl_icms_diferido", "ICMS diferido conforme art. 572 do RICMS/MT, Decreto nº 2.212/2014.");
                            setCfg(emitter.moduloKey, "inf_cpl_funrural", "Funrural retido na fonte pelo adquirente conforme art. 25 da Lei 8.212/1991.");
                            setCfg(emitter.moduloKey, "inf_cpl_base_reduzida", "Base de cálculo do ICMS reduzida conforme Convênio ICMS 100/97.");
                          }}
                          style={{ padding: "6px 14px", fontSize: 12, background: "#E8E8E8", color: "#0D0D0D", border: "0.5px solid #111111", borderRadius: 6, cursor: "pointer", fontWeight: 600 }}>
                          Pré-preencher padrões MT (Mato Grosso)
                        </OperationalButton>
                        <span style={{ fontSize: 11, color: "#888" }}>Preenche os textos com as leis corretas do RICMS/MT e Lei 8.212/1991</span>
                      </div>

                      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>

                        {/* Toggle Funrural */}
                        <div data-arato-panel="true" style={{ background: "#F8F9FB", border: "0.5px solid #DDE2EE", borderRadius: 8, padding: 14 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: c.funrural_retido === "true" ? 10 : 0 }}>
                            <label data-arato-label="true" style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 13, fontWeight: 600, color: "#1a1a1a" }}>
                              <input
                                type="checkbox"
                                checked={c.funrural_retido === "true"}
                                onChange={e => setCfg(emitter.moduloKey, "funrural_retido", e.target.checked ? "true" : "false")}
                                style={{ width: 16, height: 16, accentColor: "#111111" }}
                              />
                              Funrural retido na fonte pelo adquirente
                            </label>
                            <span style={{ fontSize: 11, color: "#888", fontStyle: "italic" }}>Texto complementar para produtor rural PF. O cálculo e a retenção financeira devem ser conferidos na operação.</span>
                          </div>
                          {c.funrural_retido === "true" && (
                            <div>
                              {campo("Texto que aparece no infCpl (editável)",
                                txta({
                                  rows: 2,
                                  value: String(c.inf_cpl_funrural ?? ""),
                                  placeholder: "Funrural retido na fonte pelo adquirente conforme art. 25 da Lei 8.212/1991.",
                                  onChange: e => setCfg(emitter.moduloKey, "inf_cpl_funrural", e.target.value),
                                })
                              )}
                            </div>
                          )}
                        </div>

                        {/* Toggle ICMS Diferido */}
                        <div data-arato-panel="true" style={{ background: "#F8F9FB", border: "0.5px solid #DDE2EE", borderRadius: 8, padding: 14 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: c.icms_diferido_ativo === "true" ? 10 : 0 }}>
                            <label data-arato-label="true" style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 13, fontWeight: 600, color: "#1a1a1a" }}>
                              <input
                                type="checkbox"
                                checked={c.icms_diferido_ativo === "true"}
                                onChange={e => setCfg(emitter.moduloKey, "icms_diferido_ativo", e.target.checked ? "true" : "false")}
                                style={{ width: 16, height: 16, accentColor: "#111111" }}
                              />
                              ICMS diferido em operações internas (CFOP 5xxx)
                            </label>
                            <span style={{ fontSize: 11, color: "#888", fontStyle: "italic" }}>Art. 572 RICMS/MT — grãos em operações dentro de MT</span>
                          </div>
                          {c.icms_diferido_ativo === "true" && (
                            <div>
                              {campo("Texto que aparece no infCpl (editável)",
                                txta({
                                  rows: 2,
                                  value: String(c.inf_cpl_icms_diferido ?? ""),
                                  placeholder: "ICMS diferido conforme art. 572 do RICMS/MT, Decreto nº 2.212/2014.",
                                  onChange: e => setCfg(emitter.moduloKey, "inf_cpl_icms_diferido", e.target.value),
                                })
                              )}
                            </div>
                          )}
                        </div>

                        {/* Base reduzida interestaduais */}
                        <div>
                          {campo("Texto base reduzida — vendas interestaduais (CFOP 6xxx) — deixe vazio para não incluir",
                            txta({
                              rows: 2,
                              value: String(c.inf_cpl_base_reduzida ?? ""),
                              placeholder: "Base de cálculo do ICMS reduzida conforme Convênio ICMS 100/97.",
                              onChange: e => setCfg(emitter.moduloKey, "inf_cpl_base_reduzida", e.target.value),
                            })
                          )}
                        </div>

                        {/* Texto padrão livre */}
                        <div>
                          {campo("Texto complementar livre — aparece em todas as NF-e deste emitente",
                            txta({
                              rows: 3,
                              value: String(c.inf_cpl_padrao ?? ""),
                              placeholder: "Produtor Rural. Isento de IE conforme Art. 4º, II do RICMS/MT.",
                              onChange: e => setCfg(emitter.moduloKey, "inf_cpl_padrao", e.target.value),
                            })
                          )}
                        </div>

                        {/* CND */}
                        <div>
                          {campo("CND — Certidão Negativa de Débito (referência que entra em todas as NF-e)",
                            txta({
                              rows: 2,
                              value: String(c.inf_cpl_cnd ?? ""),
                              placeholder: "CND nº 123.456.789 válida até 31/12/2026 — Receita Federal / Fazenda Estadual.",
                              onChange: e => setCfg(emitter.moduloKey, "inf_cpl_cnd", e.target.value),
                            })
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Textos por tipo de operação */}
                    <div style={{ marginBottom: 24 }}>
                      {secHeader("Textos por Tipo de Operação")}
                      <p style={{ fontSize: 12, color: "var(--text-2)", marginTop: 0, marginBottom: 14 }}>
                        Cada texto é adicionado ao <code>infCpl</code> somente quando a operação correspondente é emitida.
                        Use variáveis como <code>[NUMERO]</code>, <code>[DATA]</code>, <code>[ORIGEM]</code>, <code>[DESTINO]</code>.
                      </p>
                      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                        <div>
                          {campo("Transferência de Insumos (CFOP 5152 / 6152)",
                            txta({
                              rows: 3,
                              value: String(c.inf_cpl_transferencia ?? ""),
                              placeholder: "Transferência de insumos entre estabelecimentos do mesmo grupo econômico. Não constitui fato gerador de ICMS — Art. 3º, VI da LC 87/1996.",
                              onChange: e => setCfg(emitter.moduloKey, "inf_cpl_transferencia", e.target.value),
                            })
                          )}
                        </div>
                        <div>
                          {campo("Remessa para Armazém / Depósito (CFOP 5905 / 6905)",
                            txta({
                              rows: 3,
                              value: String(c.inf_cpl_remessa_armazem ?? ""),
                              placeholder: "Remessa para depósito em armazém geral. Não constitui fato gerador de receita. ICMS diferido — RICMS/MT.",
                              onChange: e => setCfg(emitter.moduloKey, "inf_cpl_remessa_armazem", e.target.value),
                            })
                          )}
                        </div>
                        <div>
                          {campo("Venda de Grãos / Insumos (CFOP 6101 / 5101)",
                            txta({
                              rows: 3,
                              value: String(c.inf_cpl_venda ?? ""),
                              placeholder: "Contrato nº [NUMERO]. ICMS diferido conforme RICMS/MT. Funrural retido pelo adquirente.",
                              onChange: e => setCfg(emitter.moduloKey, "inf_cpl_venda", e.target.value),
                            })
                          )}
                        </div>
                        <div>
                          {campo("Devolução / Retorno (CFOP 5201 / 6201)",
                            txta({
                              rows: 2,
                              value: String(c.inf_cpl_devolucao ?? ""),
                              placeholder: "Devolução referente à NF-e nº [NUMERO] de [DATA]. Motivo: [MOTIVO].",
                              onChange: e => setCfg(emitter.moduloKey, "inf_cpl_devolucao", e.target.value),
                            })
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Preview do infCpl */}
                    {(() => {
                      const partes: string[] = [];
                      if (c.inf_cpl_padrao) partes.push(String(c.inf_cpl_padrao).trim());
                      if (c.inf_cpl_cnd) partes.push(String(c.inf_cpl_cnd).trim());
                      if (c.icms_diferido_ativo === "true") partes.push((String(c.inf_cpl_icms_diferido || "ICMS diferido conforme art. 572 do RICMS/MT, Decreto nº 2.212/2014.")).trim());
                      if (c.inf_cpl_base_reduzida) partes.push(String(c.inf_cpl_base_reduzida).trim());
                      if (c.funrural_retido === "true") partes.push((String(c.inf_cpl_funrural || "Funrural retido na fonte pelo adquirente conforme art. 25 da Lei 8.212/1991.")).trim());
                      const preview = partes.filter(Boolean).join(" ");
                      if (!preview) return null;
                      return (
                        <div style={{ background: "#F2F2F2", border: "0.5px solid #2A2A2A", borderRadius: 8, padding: 12, marginBottom: 24 }}>
                          <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-1)", marginBottom: 6 }}>Pré-visualização do infCpl (base — todas as NF-e):</div>
                          <div style={{ fontSize: 12, color: "#0D0D0D", lineHeight: 1.6 }}>{preview}</div>
                        </div>
                      );
                    })()}

                    {/* Salvar */}
                    <div style={{ display: "flex", justifyContent: "flex-end" }}>
                      <OperationalButton data-arato-button="toggle"
                        onClick={() => salvar(emitter.moduloKey)}
                        disabled={salvando === emitter.moduloKey}
                        style={{ padding: "9px 28px", background: ok === emitter.moduloKey ? "#16A34A" : "#111111", color: "#fff", border: "none", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer" }}
                      >
                        {salvando === emitter.moduloKey ? "Salvando..." : ok === emitter.moduloKey ? "Salvo!" : "Salvar Configuração"}
                      </OperationalButton>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    );
  };

  // ── Aba Tributação NCM ────────────────────────────────────────────────────
  const renderTributacaoTab = () => {
    const cstLabel = (cst: string) => {
      const map: { [k: string]: string } = {
        "000": "Tributada", "020": "Base Reduzida", "040": "Isenta",
        "041": "Não Tributada", "051": "Diferido", "090": "Outras",
      };
      return cst ? (map[cst] ?? cst) : "Pela operação";
    };
    const cstColor = (cst: string) => {
      if (cst === "051") return { bg: "#DCFCE7", color: "#16A34A" };
      if (cst === "020") return { bg: "#FEF3C7", color: "#B45309" };
      if (["040","041"].includes(cst)) return { bg: "#F2F2F2", color: "#2A2A2A" };
      return { bg: "var(--bg-page)", color: "var(--text-2)" };
    };

    return (
      <div>
        <div style={{ marginBottom: 20 }}>
          <h2 data-arato-h2="true" style={{ margin: "0 0 4px", fontSize: 16, fontWeight: 700, color: "var(--text-1)" }}>Tributação por NCM</h2>
          <p style={{ margin: 0, fontSize: 12, color: "var(--text-3)" }}>
            Define ICMS, PIS, COFINS, IBS e CBS para cada NCM. O sistema busca automaticamente essa tabela ao gerar uma NF-e.
          </p>
        </div>

        <div style={{ background: "#F0FDF4", border: "0.5px solid #86EFAC", borderRadius: 8, padding: "10px 16px", marginBottom: 20, fontSize: 12, color: "#166534", lineHeight: 1.6 }}>
          <strong>Padrões do agro:</strong> grãos (venda) com a tributação completa de MT; produção animal, sementes, fertilizantes, corretivos, defensivos, inoculantes, vacinas, rações, peças, pneus e máquinas com o IBS/CBS do grupo.
          {" "}<strong>ICMS/MT dos grãos:</strong> CST 051 = diferido (internas) · CST 020 = base reduzida 61,11% / efetiva 7,33% (interestaduais) — Conv. ICMS 100/97. <strong>PIS/COFINS:</strong> CST 06 = alíquota zero — Lei 10.925/2004.
          {" "}<strong>IBS/CBS:</strong> 200/200036 (redução de 60%) para produto agropecuário in natura; 200/200038 (redução de 60%) para insumos do Anexo IX da LC 214/2025; 000/000001 para os demais.
          {" "}<strong>&quot;Pela operação&quot;:</strong> o NCM não define ICMS, PIS nem COFINS; vale a Operação Fiscal da nota (insumos têm isenção interna e base reduzida que dependem da operação — Conv. ICMS 100/97, prorrogado até 2027). Combustíveis não entram no padrão (IBS/CBS monofásico).
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <OperationalButton data-arato-button="primary"
            onClick={carregarPadraoAgro}
            disabled={carregandoPresets}
            style={{ padding: "7px 16px", background: "#16A34A", color: "#fff", border: "none", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer" }}
          >
            {carregandoPresets ? "Carregando..." : `Carregar padrões do agro (${PADRAO_AGRO.reduce((s,g)=>s+g.itens.length,0)} NCMs)`}
          </OperationalButton>
          <OperationalButton data-arato-button="primary"
            onClick={() => setModalNcm({ ...NCM_MODAL_VAZIO })}
            style={{ padding: "7px 18px", background: "#111111", color: "#fff", border: "none", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer" }}
          >
            + Adicionar NCM
          </OperationalButton>
        </div>

        <div data-arato-grid-container="true" style={{ overflowX: "auto" }}>
          <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead>
              <tr style={{ background: "var(--bg-page)" }}>
                {["NCM","Descrição","ICMS Interno","ICMS Externo","Alíq%","B.Red%","Efetiva","PIS","COFINS","IBS+CBS (c/red.)","infCpl",""].map(h => (
                  <th key={h} style={{ padding: "8px 10px", textAlign: "left", fontWeight: 600, fontSize: 11, color: "var(--text-2)", borderBottom: "0.5px solid var(--border)", whiteSpace: "nowrap" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ncms.map(n => {
                const efetiva = (n.icms_aliq * n.icms_base_reduzida_pct / 100);
                const ibsCbsTotal = somaNac;
                const ibsCbsEfetivo = ibsCbsTotal * (1 - n.ibs_cbs_reducao_pct / 100);
                const interno = cstColor(n.icms_cst_interno);
                const externo = cstColor(n.icms_cst_externo);
                return (
                  <tr key={n.id} style={{ borderBottom: "0.5px solid var(--bg-tag)" }}>
                    <td style={{ padding: "8px 10px", fontFamily: "monospace", fontWeight: 700 }}>{n.ncm}</td>
                    <td style={{ padding: "8px 10px", fontWeight: 600, maxWidth: 180 }}>{n.descricao}{grupoDoNcm(n.ncm) && <div style={{ fontSize: 10, fontWeight: 400, color: "var(--text-3)" }}>{grupoDoNcm(n.ncm)}</div>}</td>
                    <td style={{ padding: "8px 10px" }}>
                      <span style={{ padding: "2px 7px", borderRadius: 10, fontSize: 11, fontWeight: 600, background: interno.bg, color: interno.color }}>{cstLabel(n.icms_cst_interno)}</span>
                    </td>
                    <td style={{ padding: "8px 10px" }}>
                      <span style={{ padding: "2px 7px", borderRadius: 10, fontSize: 11, fontWeight: 600, background: externo.bg, color: externo.color }}>{cstLabel(n.icms_cst_externo)}</span>
                    </td>
                    <td style={{ padding: "8px 10px", textAlign: "right" }}>{n.icms_aliq.toFixed(2)}%</td>
                    <td style={{ padding: "8px 10px", textAlign: "right", color: n.icms_base_reduzida_pct < 100 ? "#B45309" : "var(--text-3)" }}>
                      {n.icms_base_reduzida_pct < 100 ? `${n.icms_base_reduzida_pct}%` : "—"}
                    </td>
                    <td style={{ padding: "8px 10px", textAlign: "right", fontWeight: 600 }}>{efetiva.toFixed(2)}%</td>
                    <td style={{ padding: "8px 10px", textAlign: "right", color: n.pis_aliq === 0 ? "#16A34A" : "var(--text-1)" }}>
                      {n.pis_cst ? `${n.pis_cst} / ${n.pis_aliq.toFixed(2)}%` : "Pela operação"}
                    </td>
                    <td style={{ padding: "8px 10px", textAlign: "right", color: n.cofins_aliq === 0 ? "#16A34A" : "var(--text-1)" }}>
                      {n.cofins_cst ? `${n.cofins_cst} / ${n.cofins_aliq.toFixed(2)}%` : "Pela operação"}
                    </td>
                    <td style={{ padding: "8px 10px" }}>
                      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        <span style={{ fontSize: 11, color: "var(--text-3)" }}>Nacional: {ibsCbsTotal.toFixed(2)}%</span>
                        <span style={{ fontSize: 11, fontWeight: 600, color: n.ibs_cbs_reducao_pct > 0 ? "#C9921B" : "var(--text-2)" }}>
                          {n.ibs_cbs_reducao_pct > 0 ? `−${n.ibs_cbs_reducao_pct}% → ` : ""}{ibsCbsEfetivo.toFixed(2)}%
                        </span>
                      </div>
                    </td>
                    <td style={{ padding: "8px 10px", maxWidth: 120, color: "var(--text-3)", fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={n.inf_cpl}>
                      {n.inf_cpl ? "✓" : "—"}
                    </td>
                    <td style={{ padding: "8px 10px" }}>
                      <div style={{ display: "flex", gap: 6 }}>
                        <OperationalButton data-arato-button="secondary" onClick={() => setModalNcm(n)} style={{ background: "none", border: "0.5px solid var(--border)", borderRadius: 6, padding: "3px 10px", fontSize: 11, cursor: "pointer" }}>Editar</OperationalButton>
                        <OperationalButton data-arato-button="icon" onClick={() => excluirNcm(n.id)} style={{ background: "none", border: "0.5px solid #FCA5A5", borderRadius: 6, padding: "3px 8px", fontSize: 11, cursor: "pointer", color: "#E24B4A" }}>×</OperationalButton>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {ncms.length === 0 && (
                <tr><td colSpan={12} style={{ padding: "28px", textAlign: "center", color: "var(--text-3)" }}>
                  Nenhum NCM configurado. Clique em "Carregar Padrões MT" para começar.
                </td></tr>
              )}
            </tbody>
          </OperationalGrid>
        </div>
      </div>
    );
  };

  // ── Aba Transportes ───────────────────────────────────────────────────────
  const renderTransportes = () => (
    <div>
      <div data-arato-tabs="true" style={{ display: "flex", gap: 4, marginBottom: 20 }}>
        {(["transportadoras", "veiculos", "motoristas"] as const).map(s => (
          <OperationalButton data-arato-tab-active={subAba === (s)} data-arato-tab="true" data-arato-button="toggle" key={s} onClick={() => setSubAba(s)} style={{
            padding: "6px 16px", borderRadius: 6, border: "0.5px solid var(--border)", fontSize: 13,
            fontWeight: subAba === s ? 700 : 400, background: subAba === s ? "#111111" : "var(--bg-card)",
            color: subAba === s ? "#fff" : "#333", cursor: "pointer",
          }}>
            {s === "transportadoras" ? "Transportadoras" : s === "veiculos" ? "Veículos" : "Motoristas"}
          </OperationalButton>
        ))}
      </div>

      {subAba === "transportadoras" && (
        <div>
          <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
            <OperationalButton data-arato-button="primary" onClick={() => setModalT({})} style={{ padding: "7px 18px", background: "#111111", color: "#fff", border: "none", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>+ Nova Transportadora</OperationalButton>
          </div>
          <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr style={{ background: "var(--bg-page)" }}>
              {["CNPJ","Razão Social","RNTRC","UF","Status",""].map(h => (
                <th key={h} style={{ padding: "8px 12px", textAlign: "left", fontWeight: 600, fontSize: 11, color: "var(--text-2)", borderBottom: "0.5px solid var(--border)" }}>{h}</th>
              ))}
            </tr></thead>
            <tbody>
              {transportadoras.map(t => (
                <tr key={t.id} style={{ borderBottom: "0.5px solid var(--bg-tag)" }}>
                  <td style={{ padding: "8px 12px", color: "var(--text-2)" }}>{t.cnpj}</td>
                  <td style={{ padding: "8px 12px", fontWeight: 600 }}>{t.razao_social}</td>
                  <td style={{ padding: "8px 12px", color: "var(--text-2)" }}>{t.rntrc || "—"}</td>
                  <td style={{ padding: "8px 12px", color: "var(--text-2)" }}>{t.uf || "—"}</td>
                  <td style={{ padding: "8px 12px" }}>
                    <span style={{ padding: "2px 8px", borderRadius: 12, fontSize: 11, fontWeight: 600, background: t.ativa ? "#DCFCE7" : "#FEE2E2", color: t.ativa ? "#16A34A" : "#E24B4A" }}>
                      {t.ativa ? "Ativa" : "Inativa"}
                    </span>
                  </td>
                  <td style={{ padding: "8px 12px" }}><OperationalButton data-arato-button="secondary" onClick={() => setModalT(t)} style={{ background: "none", border: "0.5px solid var(--border)", borderRadius: 6, padding: "4px 10px", fontSize: 12, cursor: "pointer" }}>Editar</OperationalButton></td>
                </tr>
              ))}
              {transportadoras.length === 0 && <tr><td colSpan={6} style={{ padding: "24px", textAlign: "center", color: "var(--text-3)" }}>Nenhuma transportadora cadastrada</td></tr>}
            </tbody>
          </OperationalGrid>
        </div>
      )}

      {subAba === "veiculos" && (
        <div>
          <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
            <OperationalButton data-arato-button="primary" onClick={() => setModalV({})} style={{ padding: "7px 18px", background: "#111111", color: "#fff", border: "none", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>+ Novo Veículo</OperationalButton>
          </div>
          <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr style={{ background: "var(--bg-page)" }}>
              {["Placa","Tipo Veículo","Propriedade","Tara (kg)","Cap. (kg)","RNTRC","Status",""].map(h => (
                <th key={h} style={{ padding: "8px 12px", textAlign: "left", fontWeight: 600, fontSize: 11, color: "var(--text-2)", borderBottom: "0.5px solid var(--border)" }}>{h}</th>
              ))}
            </tr></thead>
            <tbody>
              {veiculos.map(v => {
                const propTipo = v.proprietario_tipo ?? "proprio";
                const propNome = propTipo === "terceiro" ? (pessoasFrota.find(p => p.id === v.proprietario_id)?.nome ?? "Terceiro") : "Próprio";
                return (
                  <tr key={v.id} style={{ borderBottom: "0.5px solid var(--bg-tag)" }}>
                    <td style={{ padding: "8px 12px", fontWeight: 700, fontFamily: "monospace" }}>{v.placa}</td>
                    <td style={{ padding: "8px 12px", color: "var(--text-2)" }}>{v.tipo}</td>
                    <td style={{ padding: "8px 12px" }}>
                      <span style={{ padding: "2px 8px", borderRadius: 10, fontSize: 11, fontWeight: 600, background: propTipo === "terceiro" ? "#FBF3E0" : "#EBF3FB", color: propTipo === "terceiro" ? "#7A5400" : "#1A4870" }}>
                        {propNome}
                      </span>
                    </td>
                    <td style={{ padding: "8px 12px", color: "var(--text-2)" }}>{v.tara_kg?.toLocaleString("pt-BR") || "—"}</td>
                    <td style={{ padding: "8px 12px", color: "var(--text-2)" }}>{v.cap_kg?.toLocaleString("pt-BR") || "—"}</td>
                    <td style={{ padding: "8px 12px", color: "var(--text-2)" }}>{v.rntrc || "—"}</td>
                    <td style={{ padding: "8px 12px" }}>
                      <span style={{ padding: "2px 8px", borderRadius: 12, fontSize: 11, fontWeight: 600, background: v.ativo ? "#DCFCE7" : "#FEE2E2", color: v.ativo ? "#16A34A" : "#E24B4A" }}>
                        {v.ativo ? "Ativo" : "Inativo"}
                      </span>
                    </td>
                    <td style={{ padding: "8px 12px" }}><OperationalButton data-arato-button="secondary" onClick={() => setModalV(v)} style={{ background: "none", border: "0.5px solid var(--border)", borderRadius: 6, padding: "4px 10px", fontSize: 12, cursor: "pointer" }}>Editar</OperationalButton></td>
                  </tr>
                );
              })}
              {veiculos.length === 0 && <tr><td colSpan={8} style={{ padding: "24px", textAlign: "center", color: "var(--text-3)" }}>Nenhum veículo cadastrado</td></tr>}
            </tbody>
          </OperationalGrid>
        </div>
      )}

      {subAba === "motoristas" && (
        <div>
          <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
            <OperationalButton data-arato-button="primary" onClick={() => setModalM({})} style={{ padding: "7px 18px", background: "#111111", color: "#fff", border: "none", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>+ Novo Motorista</OperationalButton>
          </div>
          <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr style={{ background: "var(--bg-page)" }}>
              {["Nome","CPF","Tipo","CNH","Validade CNH","Status",""].map(h => (
                <th key={h} style={{ padding: "8px 12px", textAlign: "left", fontWeight: 600, fontSize: 11, color: "var(--text-2)", borderBottom: "0.5px solid var(--border)" }}>{h}</th>
              ))}
            </tr></thead>
            <tbody>
              {motoristas.map(m => {
                const venc = m.cnh_validade ? new Date(m.cnh_validade) : null;
                const cnhVencida = venc && venc < new Date();
                return (
                  <tr key={m.id} style={{ borderBottom: "0.5px solid var(--bg-tag)" }}>
                    <td style={{ padding: "8px 12px", fontWeight: 600 }}>{m.nome}</td>
                    <td style={{ padding: "8px 12px", color: "var(--text-2)", fontFamily: "monospace" }}>{m.cpf}</td>
                    <td style={{ padding: "8px 12px" }}>
                      <span style={{ padding: "2px 7px", borderRadius: 10, fontSize: 10, fontWeight: 700, background: m.tipo === "tac" ? "#FBF3E0" : "#EBF3FB", color: m.tipo === "tac" ? "#7A5400" : "#111111" }}>
                        {m.tipo === "tac" ? "TAC" : "CLT"}
                      </span>
                    </td>
                    <td style={{ padding: "8px 12px", color: "var(--text-2)" }}>{m.cnh || "—"}</td>
                    <td style={{ padding: "8px 12px" }}>
                      {venc ? <span style={{ color: cnhVencida ? "#E24B4A" : "#16A34A", fontWeight: cnhVencida ? 700 : 400 }}>{venc.toLocaleDateString("pt-BR")}{cnhVencida ? " ⚠" : ""}</span> : "—"}
                    </td>
                    <td style={{ padding: "8px 12px" }}>
                      <span style={{ padding: "2px 8px", borderRadius: 12, fontSize: 11, fontWeight: 600, background: m.ativo ? "#DCFCE7" : "#FEE2E2", color: m.ativo ? "#16A34A" : "#E24B4A" }}>
                        {m.ativo ? "Ativo" : "Inativo"}
                      </span>
                    </td>
                    <td style={{ padding: "8px 12px" }}><OperationalButton data-arato-button="secondary" onClick={() => setModalM(m)} style={{ background: "none", border: "0.5px solid var(--border)", borderRadius: 6, padding: "4px 10px", fontSize: 12, cursor: "pointer" }}>Editar</OperationalButton></td>
                  </tr>
                );
              })}
              {motoristas.length === 0 && <tr><td colSpan={7} style={{ padding: "24px", textAlign: "center", color: "var(--text-3)" }}>Nenhum motorista cadastrado</td></tr>}
            </tbody>
          </OperationalGrid>
        </div>
      )}
    </div>
  );

  const salvarTransportadora = async () => {
    if (!modalT || !fazendaId) return;
    if (modalT.id) {
      await supabase.from("transportadoras").update({ ...modalT }).eq("id", modalT.id);
    } else {
      // Checa duplicado por CNPJ no catálogo inteiro do cliente antes de criar.
      const cnpj = modalT.cnpj ?? "";
      const existente = cnpj ? await buscarRegistroPorDocumentoNaConta("transportadoras", "cnpj", fazendaId, cnpj) : null;
      if (existente && !confirm("Já existe uma transportadora cadastrada com esse CNPJ. Cadastrar mesmo assim vai criar um duplicado — considere editar a existente. Cadastrar mesmo assim?")) {
        return;
      }
      await supabase.from("transportadoras").insert({ ...modalT, fazenda_id: fazendaId, ativa: true });
    }
    const { data } = await supabase.from("transportadoras").select("*").in("fazenda_id", fidsCliente());
    if (data) setTransportadoras(data);
    setModalT(null);
  };
  const salvarVeiculo = async () => {
    if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Salvar veiculo)", perigo: false }))) return;
    if (!modalV || !fazendaId) return;
    if (modalV.id) await supabase.from("veiculos").update({ ...modalV }).eq("id", modalV.id);
    else await supabase.from("veiculos").insert({ ...modalV, fazenda_id: fazendaId, ativo: true });
    const { data } = await supabase.from("veiculos").select("*").in("fazenda_id", fidsCliente());
    if (data) setVeiculos(data);
    setModalV(null);
  };
  const salvarMotorista = async () => {
    if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Salvar motorista)", perigo: false }))) return;
    if (!modalM || !fazendaId) return;
    if (modalM.id) await supabase.from("motoristas").update({ ...modalM }).eq("id", modalM.id);
    else await supabase.from("motoristas").insert({ ...modalM, fazenda_id: fazendaId, ativo: true });
    const { data } = await supabase.from("motoristas").select("*").in("fazenda_id", fidsCliente());
    if (data) setMotoristas(data);
    setModalM(null);
  };

  const modalStyle: React.CSSProperties = { position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex:2000 };
  const boxStyle: React.CSSProperties = { background: "var(--bg-card)", borderRadius: 12, padding: 28, width: 640, maxHeight: "85vh", overflowY: "auto", boxShadow: "0 16px 48px rgba(0,0,0,0.2)" };

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div data-arato-page="true" style={{ fontFamily: "system-ui, sans-serif", minHeight: "100vh", background: "var(--bg-page)" }}>
      <TopNav />
      <div style={{ maxWidth: 1200, margin: "0 auto", padding: "32px 24px" }}>

        <div style={{ marginBottom: 28 }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-3)", textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 4 }}>Configurações</div>
          <div data-arato-page-heading="true" style={{ display: "flex", alignItems: "baseline", gap: 12 }}>
            <h1 data-arato-h1="true" style={{ margin: 0, fontSize: 22, fontWeight: 700, color: "var(--text-1)" }}>Parâmetros do Sistema</h1>
          </div>
          <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--text-2)" }}>Todos os parâmetros que variam por cliente. Configure uma vez — o sistema usa automaticamente.</p>
        </div>

        <div data-arato-tabs="true" style={{ display: "flex", gap: 4, marginBottom: 24, borderBottom: "1.5px solid var(--border)" }}>
          {TABS.map(t => (
            <OperationalButton data-arato-tab-active={aba === (t.id)} data-arato-tab="true" data-arato-button="toggle" key={t.id} onClick={() => setAba(t.id)} style={{
              padding: "8px 18px", border: "none", borderRadius: "8px 8px 0 0",
              fontWeight: aba === t.id ? 700 : 400, fontSize: 13,
              background: aba === t.id ? "var(--bg-card)" : "transparent",
              color: aba === t.id ? "var(--text-1)" : "var(--text-2)",
              borderBottom: aba === t.id ? "2px solid var(--c-primary)" : "2px solid transparent",
              cursor: "pointer", marginBottom: -1.5,
            }}>{t.label}</OperationalButton>
          ))}
        </div>

        <div data-arato-panel="true" style={{ background: "var(--bg-card)", borderRadius: 12, padding: 28, border: "0.5px solid var(--border)" }}>

          {aba === "aparencia" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 36 }}>

              <AppearanceSettings />

              {/* ── Identidade Visual ────────────────────────────────── */}
              <div>
                <div style={{ marginBottom: 24 }}>
                  <h2 data-arato-h2="true" style={{ margin: "0 0 4px", fontSize: 16, fontWeight: 700, color: "var(--text-1)" }}>Identidade Visual</h2>
                  <p style={{ margin: 0, fontSize: 12, color: "var(--text-3)" }}>A logo aparece no cabeçalho do sistema, no DANFE e no DACTE.</p>
                </div>

              <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: 32, alignItems: "start" }}>
                {/* Preview */}
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
                  <div style={{ width: 160, height: 100, border: "1.5px dashed var(--border)", borderRadius: 12, background: "var(--bg-card)", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
                    {logoUrl
                      ? <img src={logoUrl} alt="Logo" style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", padding: 8 }} />
                      : <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Sem logo</span>
                    }
                  </div>
                  {logoUrl && (
                    <OperationalButton data-arato-button="secondary" onClick={removerLogo} style={{ fontSize: 11, color: "#E24B4A", background: "none", border: "none", cursor: "pointer", textDecoration: "underline" }}>
                      Remover
                    </OperationalButton>
                  )}
                </div>

                {/* Upload */}
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <div>
                    <p style={{ margin: "0 0 6px", fontSize: 13, color: "#333" }}>
                      Formatos aceitos: <strong>PNG, JPG, SVG, WebP</strong> · Tamanho recomendado: 400 × 200 px · Fundo transparente (PNG/SVG).
                    </p>
                    <label data-arato-label="true" style={{
                      display: "inline-flex", alignItems: "center", gap: 8,
                      padding: "10px 20px", borderRadius: 8, cursor: "pointer",
                      background: logoUploading ? "var(--border)" : "#111111", color: "#fff",
                      fontSize: 13, fontWeight: 600,
                    }}>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/svg+xml,image/webp"
                        style={{ display: "none" }}
                        disabled={logoUploading || !resolvedContaId}
                        onChange={e => { const f = e.target.files?.[0]; if (f) uploadLogo(f); e.target.value = ""; }}
                      />
                      {logoUploading ? "Enviando…" : "↑ Escolher arquivo"}
                    </label>
                    {!resolvedContaId && <p style={{ margin: "6px 0 0", fontSize: 11, color: "#E24B4A" }}>Conta não identificada — recarregue a página.</p>}
                  </div>

                  {logoOk && (
                    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 14px", background: "#E8F5E9", borderRadius: 8, fontSize: 13, color: "#1A6B3C", fontWeight: 600 }}>
                      ✓ Logo salva com sucesso — já aparece no cabeçalho.
                    </div>
                  )}

                  <div style={{ background: "var(--bg-page)", borderRadius: 8, padding: "10px 14px", fontSize: 12, color: "var(--text-2)" }}>
                    <strong>Bucket Supabase:</strong> <code>logos</code> (público) · Caminho: <code>clientes/{"{conta_id}"}/logo.{"{ext}"}</code>
                  </div>
                </div>
              </div>
              </div>
            </div>
          )}

          {aba === "fiscal" && renderFiscalTab()}

          {aba === "tributacao" && renderTributacaoTab()}

          {aba === "operacoes" && renderOperacoesTab()}

          {aba === "cte" && (
            <div>
              <div style={{ marginBottom: 20, display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16 }}>
                <div>
                  <h2 data-arato-h2="true" style={{ margin: "0 0 4px", fontSize: 16, fontWeight: 700, color: "var(--text-1)" }}>Parâmetros CT-e 4.00 — por Emitente</h2>
                  <p style={{ margin: 0, fontSize: 12, color: "var(--text-3)" }}>
                    Cada empresa emissora tem sua própria série, numeração, RNTRC e certificado.
                    Autorizador por UF (MT → SVMT, outros → SVRS/SVSP).
                  </p>
                </div>
                <div style={{ flexShrink: 0 }}>
                  <OperationalButton data-arato-button="secondary" onClick={testarConexaoSefaz} disabled={cteTestando || !fazendaId}
                    style={{ padding: "7px 14px", borderRadius: 8, border: "0.5px solid #1A4870", background: "#EBF4FF", color: "#1A4870", fontSize: 12, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" }}>
                    {cteTestando ? "⏳ Testando..." : "🔌 Testar Conexão SEFAZ"}
                  </OperationalButton>
                  {cteTesteResult && (
                    <div style={{ marginTop: 8, padding: "8px 12px", borderRadius: 8, border: `0.5px solid ${cteTesteResult.ok ? "#16A34A" : "#E24B4A"}`, background: cteTesteResult.ok ? "#DCFCE7" : "#FEF2F2", fontSize: 11, maxWidth: 340 }}>
                      <div style={{ fontWeight: 700, color: cteTesteResult.ok ? "#14532D" : "#B91C1C", marginBottom: 3 }}>
                        {cteTesteResult.ok ? "✓ SEFAZ acessível" : "✗ Falha de conexão"}
                      </div>
                      <div style={{ color: cteTesteResult.ok ? "#166534" : "#991B1B", lineHeight: 1.4 }}>{cteTesteResult.diagnostico}</div>
                      {cteTesteResult.elapsed_ms && <div style={{ color: "var(--text-2)", marginTop: 3 }}>{cteTesteResult.elapsed_ms}ms</div>}
                    </div>
                  )}
                </div>
              </div>

              {empresas.length === 0 && (
                <div style={{ background: "#FBF3E0", border: "0.5px solid #C9921B", borderRadius: 8, padding: "14px 16px", fontSize: 12, color: "#7A5A12" }}>
                  Nenhuma empresa cadastrada. Cadastre em <strong>Fiscal — NF-e</strong> antes de configurar o CT-e.
                </div>
              )}

              {empresas.map(emp => {
                const mk = `cte_emp_${(emp.cpf_cnpj ?? "").replace(/\D/g, "")}`;
                const c = cfgs[mk] ?? {};
                const aberto = expandedEmitter === mk;
                const ambienteBadge = String(c.ambiente ?? "homologacao") === "producao"
                  ? { label: "Produção", bg: "#DCFCE7", cor: "#166534" }
                  : { label: "Homologação", bg: "#FEF3C7", cor: "#92400E" };

                return (
                  <div key={mk} style={{ border: "0.5px solid var(--border)", borderRadius: 10, marginBottom: 12, overflow: "hidden" }}>
                    {/* Header clicável */}
                    <div
                      onClick={() => setExpandedEmitter(aberto ? null : mk)}
                      style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 18px", cursor: "pointer", background: aberto ? "#F2F2F2" : "var(--bg-card)", userSelect: "none" }}
                    >
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: 13, color: "var(--text-1)" }}>{emp.razao_social ?? emp.nome}</div>
                        <div style={{ fontSize: 11, color: "var(--text-3)", marginTop: 2 }}>{emp.cpf_cnpj ?? "—"}</div>
                      </div>
                      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                        {c.serie_cte && <span style={{ fontSize: 11, color: "var(--text-3)" }}>Série {String(c.serie_cte)}</span>}
                        {c.rntrc    && <span style={{ fontSize: 11, color: "var(--text-3)" }}>RNTRC {String(c.rntrc)}</span>}
                        <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 10, background: ambienteBadge.bg, color: ambienteBadge.cor }}>{ambienteBadge.label}</span>
                        <span style={{ fontSize: 14, color: "var(--text-3)", transform: aberto ? "rotate(180deg)" : "none", transition: "transform .2s" }}>▾</span>
                      </div>
                    </div>

                    {/* Corpo expandido */}
                    {aberto && (
                      <div style={{ padding: "20px 22px", borderTop: "0.5px solid var(--border)", background: "var(--bg-card)" }}>
                        {/* Linha 1: Ambiente + Série + Próx. Número + RNTRC */}
                        <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 14, marginBottom: 14 }}>
                          <div>
                            <label data-arato-label="true" style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 4, display: "block", textTransform: "uppercase", letterSpacing: ".04em" }}>Ambiente CT-e</label>
                            <SelectField style={{ width: "100%", padding: "7px 10px", borderRadius: 6, border: "0.5px solid var(--border)", fontSize: 13, background: "var(--bg-card)", outline: "none" }}
                              value={String(c.ambiente ?? "homologacao")}
                              onChange={e => setCfg(mk, "ambiente", e.target.value)}>
                              <option value="homologacao">Homologação</option>
                              <option value="producao">Produção</option>
                            </SelectField>
                          </div>
                          <div>
                            <label data-arato-label="true" style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 4, display: "block", textTransform: "uppercase", letterSpacing: ".04em" }}>Série CT-e</label>
                            <input style={{ width: "100%", padding: "7px 10px", borderRadius: 6, border: "0.5px solid var(--border)", fontSize: 13, background: "var(--bg-card)", outline: "none", boxSizing: "border-box" }}
                              value={String(c.serie_cte ?? "001")} placeholder="001"
                              onChange={e => setCfg(mk, "serie_cte", e.target.value)} />
                          </div>
                          <div>
                            <label data-arato-label="true" style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 4, display: "block", textTransform: "uppercase", letterSpacing: ".04em" }}>Próx. Número CT-e</label>
                            <input type="number" style={{ width: "100%", padding: "7px 10px", borderRadius: 6, border: "0.5px solid var(--border)", fontSize: 13, background: "var(--bg-card)", outline: "none", boxSizing: "border-box" }}
                              value={String(c.numero_inicial ?? "1")} placeholder="1"
                              onChange={e => setCfg(mk, "numero_inicial", e.target.value)} />
                          </div>
                          <div>
                            <label data-arato-label="true" style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 4, display: "block", textTransform: "uppercase", letterSpacing: ".04em" }}>RNTRC (Transportador)</label>
                            <input style={{ width: "100%", padding: "7px 10px", borderRadius: 6, border: "0.5px solid var(--border)", fontSize: 13, background: "var(--bg-card)", outline: "none", boxSizing: "border-box" }}
                              value={String(c.rntrc ?? "")} placeholder="12345678"
                              onChange={e => setCfg(mk, "rntrc", e.target.value)} />
                          </div>
                        </div>

                        {/* Certificado A1 — read-only, lido de Fiscal > Certificado Digital */}
                        {(() => {
                          const certMeta = cfgs[`certificado_a1_${emp.id}`] as Record<string, unknown> | undefined;
                          // Fallback: lê cert_a1_path do módulo fiscal (fiscal_emp_CNPJ)
                          const cnpjDigits = (emp.cpf_cnpj ?? "").replace(/\D/g, "");
                          const fiscalMk = cnpjDigits.length === 14 ? `fiscal_emp_${cnpjDigits}` : `fiscal_pf_${cnpjDigits}`;
                          const fiscalCertPath = String((cfgs[fiscalMk] as Record<string,unknown>)?.cert_a1_path ?? "");
                          const storagePath = String(certMeta?.storage_path ?? "") || fiscalCertPath;
                          const vencStr    = String(certMeta?.data_vencimento ?? (cfgs[fiscalMk] as Record<string,unknown>)?.cert_a1_vencimento ?? "");
                          const nomeArq    = storagePath ? storagePath.split("/").pop() : null;
                          const diasRestantes = vencStr ? Math.ceil((new Date(vencStr).getTime() - Date.now()) / 86400000) : null;
                          const vencCor = diasRestantes === null ? "#555" : diasRestantes <= 30 ? "#E24B4A" : diasRestantes <= 90 ? "#EF9F27" : "#16A34A";
                          return storagePath ? (
                            <div style={{ background: "#F8FAFC", border: "0.5px solid var(--border)", borderRadius: 8, padding: "12px 16px", marginBottom: 16, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                              <div>
                                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-3)", textTransform: "uppercase", letterSpacing: ".05em", marginBottom: 6 }}>Certificado A1</div>
                                <div style={{ fontSize: 12, color: "var(--text-1)", fontWeight: 500 }}>{nomeArq ?? storagePath}</div>
                              </div>
                              {vencStr && (
                                <div style={{ textAlign: "right" }}>
                                  <div style={{ fontSize: 11, color: "var(--text-3)", marginBottom: 2 }}>Validade</div>
                                  <div style={{ fontSize: 13, fontWeight: 700, color: vencCor }}>
                                    {new Date(vencStr + "T12:00:00").toLocaleDateString("pt-BR")}
                                    {diasRestantes !== null && <span style={{ fontSize: 11, marginLeft: 6 }}>({diasRestantes}d)</span>}
                                  </div>
                                </div>
                              )}
                              <a href="/configuracoes/modulos?aba=fiscal" style={{ fontSize: 11, color: "var(--text-1)", textDecoration: "underline" }}>Gerenciar em Fiscal</a>
                            </div>
                          ) : (
                            <div style={{ background: "#FEF3C7", border: "0.5px solid #C9921B", borderRadius: 8, padding: "10px 14px", marginBottom: 16, fontSize: 12, color: "#7A5A12" }}>
                              Certificado A1 não cadastrado para esta empresa.{" "}
                              <a href="/configuracoes/modulos?aba=fiscal" style={{ color: "#7A5A12", fontWeight: 700 }}>Cadastrar em Fiscal → Certificado Digital</a>
                            </div>
                          );
                        })()}

                        <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-2)", textTransform: "uppercase", letterSpacing: ".04em", marginBottom: 8, paddingTop: 4, borderTop: "0.5px solid var(--border)" }}>
                          Pagamento do frete (obrigatório em carga lotação — SEFAZ 302)
                        </div>
                        <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr", gap: 14, marginBottom: 18 }}>
                          {MDFE_PAGAMENTO_FIELDS.map(f => (
                            <div key={f.key}>
                              <label data-arato-label="true" style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 4, display: "block", textTransform: "uppercase", letterSpacing: ".04em" }}>{f.label}</label>
                              <input style={{ width: "100%", padding: "7px 10px", borderRadius: 6, border: "0.5px solid var(--border)", fontSize: 13, background: "var(--bg-card)", outline: "none", boxSizing: "border-box" }}
                                value={String(c[f.key] ?? "")} placeholder={f.placeholder}
                                onChange={e => setCfg(mk, f.key, e.target.value)} />
                            </div>
                          ))}
                        </div>

                        <OperationalButton data-arato-button="primary" onClick={() => salvarComValor(mk, cfgs[mk] ?? {})} disabled={salvando === mk}
                          style={{ padding: "8px 22px", background: "#111111", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, cursor: "pointer", fontSize: 13 }}>
                          {salvando === mk ? "Salvando…" : ok === mk ? "✓ Salvo" : "Salvar Parâmetros"}
                        </OperationalButton>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {aba === "mdfe" && (
            <div>
              <div style={{ marginBottom: 20 }}>
                <h2 data-arato-h2="true" style={{ margin: "0 0 4px", fontSize: 16, fontWeight: 700, color: "var(--text-1)" }}>Parâmetros MDF-e — por Emitente</h2>
                <p style={{ margin: 0, fontSize: 12, color: "var(--text-3)" }}>Manifesto Eletrônico de Documentos Fiscais — obrigatório no transporte interestadual de grãos.</p>
              </div>

              {emitentesMdfe.length === 0 && (
                <div style={{ background: "#FBF3E0", border: "0.5px solid #C9921B", borderRadius: 8, padding: "14px 16px", fontSize: 12, color: "#7A5A12" }}>
                  Nenhuma empresa ou produtor cadastrado. Cadastre em <strong>Fiscal — NF-e</strong> antes de configurar o MDF-e.
                </div>
              )}

              {emitentesMdfe.map(emp => {
                const mk = `mdfe_emp_${emp.doc}`;
                // Produtor pessoa física: transporta a própria produção com a NF-e dele — sempre Carga Própria
                const c = emp.pf ? { ...(cfgs[mk] ?? {}), carga_propria: "true" } : (cfgs[mk] ?? {});
                const aberto = expandedEmitter === mk;
                const ambienteBadge = String(c.ambiente ?? "homologacao") === "producao"
                  ? { label: "Produção", bg: "#DCFCE7", cor: "#166534" }
                  : { label: "Homologação", bg: "#FEF3C7", cor: "#92400E" };

                return (
                  <div key={mk} style={{ border: "0.5px solid var(--border)", borderRadius: 10, marginBottom: 12, overflow: "hidden" }}>
                    <div
                      onClick={() => setExpandedEmitter(aberto ? null : mk)}
                      style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 18px", cursor: "pointer", background: aberto ? "#F2F2F2" : "var(--bg-card)", userSelect: "none" }}
                    >
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: 13, color: "var(--text-1)" }}>{emp.nome}</div>
                        <div style={{ fontSize: 11, color: "var(--text-3)", marginTop: 2 }}>{emp.cpf_cnpj ?? "—"}{emp.pf ? " · Produtor (carga própria)" : ""}</div>
                      </div>
                      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                        {c.rntrc && <span style={{ fontSize: 11, color: "var(--text-3)" }}>RNTRC {String(c.rntrc)}</span>}
                        <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 10, background: ambienteBadge.bg, color: ambienteBadge.cor }}>{ambienteBadge.label}</span>
                        <span style={{ fontSize: 14, color: "var(--text-3)", transform: aberto ? "rotate(180deg)" : "none", transition: "transform .2s" }}>▾</span>
                      </div>
                    </div>

                    {aberto && (
                      <div style={{ padding: "20px 22px", borderTop: "0.5px solid var(--border)", background: "var(--bg-card)" }}>
                        <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 14, marginBottom: 14 }}>
                          <div>
                            <label data-arato-label="true" style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 4, display: "block", textTransform: "uppercase", letterSpacing: ".04em" }}>Ambiente MDF-e</label>
                            <SelectField style={{ width: "100%", padding: "7px 10px", borderRadius: 6, border: "0.5px solid var(--border)", fontSize: 13, background: "var(--bg-card)", outline: "none" }}
                              value={String(c.ambiente ?? "homologacao")}
                              onChange={e => setCfg(mk, "ambiente", e.target.value)}>
                              <option value="homologacao">Homologação</option>
                              <option value="producao">Produção</option>
                            </SelectField>
                          </div>
                          <div>
                            <label data-arato-label="true" style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 4, display: "block", textTransform: "uppercase", letterSpacing: ".04em" }}>Série MDF-e</label>
                            <input style={{ width: "100%", padding: "7px 10px", borderRadius: 6, border: "0.5px solid var(--border)", fontSize: 13, background: "var(--bg-card)", outline: "none", boxSizing: "border-box" }}
                              value={String(c.serie_mdfe ?? "001")} placeholder="001"
                              onChange={e => setCfg(mk, "serie_mdfe", e.target.value)} />
                          </div>
                          <div>
                            <label data-arato-label="true" style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 4, display: "block", textTransform: "uppercase", letterSpacing: ".04em" }}>Próx. Número MDF-e</label>
                            <input type="number" style={{ width: "100%", padding: "7px 10px", borderRadius: 6, border: "0.5px solid var(--border)", fontSize: 13, background: "var(--bg-card)", outline: "none", boxSizing: "border-box" }}
                              value={String(c.numero_inicial ?? "1")} placeholder="1"
                              onChange={e => setCfg(mk, "numero_inicial", e.target.value)} />
                          </div>
                          {!emp.pf && <div>
                            <label data-arato-label="true" style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 4, display: "block", textTransform: "uppercase", letterSpacing: ".04em" }}>RNTRC (Emitente)</label>
                            <input style={{ width: "100%", padding: "7px 10px", borderRadius: 6, border: "0.5px solid var(--border)", fontSize: 13, background: "var(--bg-card)", outline: "none", boxSizing: "border-box" }}
                              value={String(c.rntrc ?? "")} placeholder="12345678"
                              onChange={e => setCfg(mk, "rntrc", e.target.value)} />
                          </div>}
                        </div>

                        <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 14, marginBottom: 18 }}>
                          {!emp.pf && <><div>
                            {/* Rótulo corrigido 23/09/2026 — esse campo é o Tipo de TRANSPORTADOR (tpTransp:
                                TAC/ETC/CTC), não o "Tipo Emitente" real do MDF-e (que é Prestador de Serviço ×
                                Carga Própria, ver campo novo ao lado). Nome do campo no banco não mudou. */}
                            <label data-arato-label="true" style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 4, display: "block", textTransform: "uppercase", letterSpacing: ".04em" }}>Tipo de Transportador (ANTT)</label>
                            <SelectField style={{ width: "100%", padding: "7px 10px", borderRadius: 6, border: "0.5px solid var(--border)", fontSize: 13, background: "var(--bg-card)", outline: "none" }}
                              value={String(c.tpEmit ?? "2")}
                              onChange={e => setCfg(mk, "tpEmit", e.target.value)}>
                              <option value="1">1 – Transp. Autônomo (TAC)</option>
                              <option value="2">2 – ETC</option>
                              <option value="3">3 – CTC</option>
                            </SelectField>
                          </div>
                          <div>
                            {/* Novo 23/09/2026: emitente que transporta a própria carga (sem cobrar frete de
                                terceiros — comum em transportadora do mesmo grupo do produtor) não é
                                obrigado a ter Seguro da Carga (RCTR-C), diferente de quem presta serviço
                                remunerado a terceiros. Achado real: cliente com transportadora própria sem
                                apólice, MDF-e sempre rejeitado exigindo seguro que não se aplica ao caso. */}
                            <label data-arato-label="true" style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 4, display: "block", textTransform: "uppercase", letterSpacing: ".04em" }}>Este transporte é</label>
                            <SelectField style={{ width: "100%", padding: "7px 10px", borderRadius: 6, border: "0.5px solid var(--border)", fontSize: 13, background: "var(--bg-card)", outline: "none" }}
                              value={String(c.carga_propria ?? "false")}
                              onChange={e => setCfg(mk, "carga_propria", e.target.value)}>
                              <option value="false">Prestação de serviço (cobra frete) — exige Seguro da Carga</option>
                              <option value="true">Carga própria (mesmo grupo, sem cobrar frete) — sem exigência de seguro</option>
                            </SelectField>
                          </div></>}
                          <div>
                            <label data-arato-label="true" style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 4, display: "block", textTransform: "uppercase", letterSpacing: ".04em" }}>UF Início padrão</label>
                            <input style={{ width: "100%", padding: "7px 10px", borderRadius: 6, border: "0.5px solid var(--border)", fontSize: 13, background: "var(--bg-card)", outline: "none", boxSizing: "border-box" }}
                              value={String(c.uf_ini ?? "MT")} placeholder="MT"
                              onChange={e => setCfg(mk, "uf_ini", e.target.value)} />
                          </div>
                          <div>
                            <label data-arato-label="true" style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 4, display: "block", textTransform: "uppercase", letterSpacing: ".04em" }}>UF Fim padrão</label>
                            <input style={{ width: "100%", padding: "7px 10px", borderRadius: 6, border: "0.5px solid var(--border)", fontSize: 13, background: "var(--bg-card)", outline: "none", boxSizing: "border-box" }}
                              value={String(c.uf_fim ?? "")} placeholder="PR"
                              onChange={e => setCfg(mk, "uf_fim", e.target.value)} />
                          </div>
                        </div>

                        {/* Seguro da Carga (RCTR-C) — SEFAZ rejeita o MDF-e sem isso pro modal
                            rodoviário quando o emitente é Prestador de Serviço de Transporte
                            (ETC/TAC/CTC): "Dados do seguro de carga incompletos". Apólice fixa
                            da transportadora (renovada anualmente), não por viagem — configura
                            aqui uma vez. Não exigido quando "Este transporte é" = Carga Própria
                            (ver campo acima). Achado real 23/09/2026. */}
                        {String(c.carga_propria ?? "false") === "true" ? (
                          <div style={{ fontSize: 12, color: "var(--text-3)", padding: "8px 0", borderTop: "0.5px solid var(--border)", marginTop: 4 }}>
                            {emp.pf
                              ? "Produtor pessoa física: o MDF-e sai como Carga Própria (ele transporta a própria produção, com a NF-e dele), com o CPF, a IE da fazenda de origem e o certificado e-CPF do produtor. Seguro da Carga e RNTRC não são exigidos."
                              : "Marcado como Carga Própria — Seguro da Carga não é exigido pela SEFAZ pra esse emitente."}
                          </div>
                        ) : (
                          <>
                            <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-2)", textTransform: "uppercase", letterSpacing: ".04em", marginBottom: 8, paddingTop: 4, borderTop: "0.5px solid var(--border)" }}>
                              Seguro da Carga (RCTR-C) — obrigatório pra transmitir de verdade
                            </div>
                            <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 14, marginBottom: 18 }}>
                              {MDFE_SEGURO_FIELDS.map(f => (
                                <div key={f.key}>
                                  <label data-arato-label="true" style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 4, display: "block", textTransform: "uppercase", letterSpacing: ".04em" }}>{f.label}</label>
                                  <input style={{ width: "100%", padding: "7px 10px", borderRadius: 6, border: "0.5px solid var(--border)", fontSize: 13, background: "var(--bg-card)", outline: "none", boxSizing: "border-box" }}
                                    value={String(c[f.key] ?? "")} placeholder={f.placeholder}
                                    onChange={e => setCfg(mk, f.key, e.target.value)} />
                                </div>
                              ))}
                            </div>
                          </>
                        )}

                        <OperationalButton data-arato-button="primary" onClick={() => salvarComValor(mk, emp.pf ? { ...(cfgs[mk] ?? {}), carga_propria: "true" } : (cfgs[mk] ?? {}))} disabled={salvando === mk}
                          style={{ padding: "8px 22px", background: "#111111", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, cursor: "pointer", fontSize: 13 }}>
                          {salvando === mk ? "Salvando…" : ok === mk ? "✓ Salvo" : "Salvar Parâmetros"}
                        </OperationalButton>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {aba === "transportes" && (
            <div>
              <div style={{ marginBottom: 20 }}>
                <h2 data-arato-h2="true" style={{ margin: "0 0 4px", fontSize: 16, fontWeight: 700, color: "var(--text-1)" }}>Transportes</h2>
                <p style={{ margin: 0, fontSize: 12, color: "var(--text-3)" }}>Transportadoras, frota própria e motoristas. Usados na expedição e MDF-e.</p>
              </div>
              {renderTransportes()}
            </div>
          )}

          {aba === "integracoes" && (
            <div>
              <div style={{ marginBottom: 20 }}>
                <h2 data-arato-h2="true" style={{ margin: "0 0 4px", fontSize: 16, fontWeight: 700, color: "var(--text-1)" }}>Integrações Externas</h2>
                <p style={{ margin: 0, fontSize: 12, color: "var(--text-3)" }}>Credenciais de serviços externos. Armazenadas com segurança no banco — RLS por fazenda.</p>
              </div>
              <div style={{ background: "#FBF3E0", border: "0.5px solid #C9921B", borderRadius: 8, padding: "10px 14px", marginBottom: 20, fontSize: 12, color: "#7A5A12" }}>
                Armazenadas na tabela <code>configuracoes_modulo</code> com RLS de fazenda. Não expostas ao frontend de clientes.
              </div>
              {renderFields("integracoes", INTEG_FIELDS)}
            </div>
          )}

          {aba === "expedicao" && (
            <div>
              <div style={{ marginBottom: 20 }}>
                <h2 data-arato-h2="true" style={{ margin: "0 0 4px", fontSize: 16, fontWeight: 700, color: "var(--text-1)" }}>Parâmetros de Expedição</h2>
                <p style={{ margin: 0, fontSize: 12, color: "var(--text-3)" }}>Configurações do módulo de expedição de grãos — pesos, tolerâncias e comportamento automático.</p>
              </div>
              {renderFields("expedicao", EXPEDICAO_FIELDS)}
            </div>
          )}
        </div>
      </div>

      {/* ── Modal Operação Fiscal ── */}
      {modalOp !== null && (
        <div data-arato-overlay="true" style={modalStyle}>
          <div data-arato-dialog="page" style={{ ...boxStyle, width: 780 }}>
            <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <h3 data-arato-h3="true" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{modalOp.id ? "Editar Operação Fiscal" : "Nova Operação Fiscal"}</h3>
              <OperationalButton data-arato-button="icon" onClick={() => setModalOp(null)} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "var(--text-3)" }}>×</OperationalButton>
            </div>

            {/* Identificação */}
            <div data-arato-dialog-body="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px 20px", marginBottom: 20 }}>
              {campo("Vigência de", inp({ type:"date", value:modalOp.vigencia_inicio ?? "", onChange:e=>setModalOp(p=>({...p!,vigencia_inicio:e.target.value || null})) }))}
              {campo("Vigência até", inp({ type:"date", value:modalOp.vigencia_fim ?? "", onChange:e=>setModalOp(p=>({...p!,vigencia_fim:e.target.value || null})) }))}
              <div data-arato-dialog-body="true" style={{ gridColumn: "1 / -1" }}>
                {campo("Nome da Operação *", inp({ value: modalOp.nome ?? "", placeholder: "Ex: Venda para Industrialização", onChange: e => setModalOp(p => ({ ...p!, nome: e.target.value })) }))}
              </div>
              <div data-arato-dialog-body="true" style={{ gridColumn: "1 / -1" }}>
                {campo("Descrição / Uso", inp({ value: modalOp.descricao ?? "", placeholder: "Quando usar esta operação...", onChange: e => setModalOp(p => ({ ...p!, descricao: e.target.value })) }))}
              </div>
              {campo("CFOP — Mesmo Estado *", inp({ value: modalOp.cfop_interno ?? "", placeholder: "5101", maxLength: 4, onChange: e => setModalOp(p => ({ ...p!, cfop_interno: e.target.value })) }))}
              {campo("CFOP — Outro Estado / Exterior", inp({ value: modalOp.cfop_externo ?? "", placeholder: "6101 ou 7101", maxLength: 4, onChange: e => setModalOp(p => ({ ...p!, cfop_externo: e.target.value })) }))}
            </div>

            <div data-arato-dialog-body="true" style={{ marginBottom: 14 }}>{secHeader("ICMS")}</div>
            <div data-arato-dialog-body="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr 1fr", gap: "14px 20px", marginBottom: 20 }}>
              {campo("CST Interno", sel({ value: modalOp.icms_cst_interno ?? "051", onChange: e => setModalOp(p => ({ ...p!, icms_cst_interno: e.target.value })), children: [["000","Tributada (000)"],["020","Base Reduzida (020)"],["040","Isenta (040)"],["041","Não Tributada (041)"],["051","Diferido (051)"]].map(([v,l]) => <option key={v} value={v}>{l}</option>) as React.ReactNode }))}
              {campo("CST Interestadual", sel({ value: modalOp.icms_cst_externo ?? "020", onChange: e => setModalOp(p => ({ ...p!, icms_cst_externo: e.target.value })), children: [["000","Tributada (000)"],["020","Base Reduzida (020)"],["040","Isenta (040)"],["041","Não Tributada (041)"],["051","Diferido (051)"]].map(([v,l]) => <option key={v} value={v}>{l}</option>) as React.ReactNode }))}
              {campo("Alíquota %", num(modalOp.icms_aliq ?? 12, v => setModalOp(p => ({ ...p!, icms_aliq: v === "" ? 0 : Number(v) || 0 }))))}
              {campo("Base Reduzida %", num(modalOp.icms_base_reduzida_pct ?? 100, v => setModalOp(p => ({ ...p!, icms_base_reduzida_pct: v === "" ? 100 : Number(v) || 0 }))))}
              {campo("Efetiva (calc.)", <div style={{ padding: "7px 10px", borderRadius: 6, border: "0.5px solid var(--border)", background: "var(--bg-page)", fontSize: 13, fontWeight: 700, color: "var(--text-1)" }}>{((modalOp.icms_aliq ?? 0) * (modalOp.icms_base_reduzida_pct ?? 100) / 100).toFixed(2)}%</div>)}
            </div>

            <div data-arato-dialog-body="true" style={{ marginBottom: 14 }}>{secHeader("PIS / COFINS")}</div>
            <div data-arato-dialog-body="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: "14px 20px", marginBottom: 20 }}>
              {campo("PIS CST", sel({ value: modalOp.pis_cst ?? "06", onChange: e => setModalOp(p => ({ ...p!, pis_cst: e.target.value })), children: [["01","Tributada (01)"],["06","Alíq. Zero (06)"],["07","Isenta (07)"],["08","Sem Incidência (08)"],["09","Suspensão (09)"]].map(([v,l]) => <option key={v} value={v}>{l}</option>) as React.ReactNode }))}
              {campo("PIS Alíquota %", num(modalOp.pis_aliq ?? 0, v => setModalOp(p => ({ ...p!, pis_aliq: v === "" ? 0 : Number(v) || 0 }))))}
              {campo("COFINS CST", sel({ value: modalOp.cofins_cst ?? "06", onChange: e => setModalOp(p => ({ ...p!, cofins_cst: e.target.value })), children: [["01","Tributada (01)"],["06","Alíq. Zero (06)"],["07","Isenta (07)"],["08","Sem Incidência (08)"],["09","Suspensão (09)"]].map(([v,l]) => <option key={v} value={v}>{l}</option>) as React.ReactNode }))}
              {campo("COFINS Alíquota %", num(modalOp.cofins_aliq ?? 0, v => setModalOp(p => ({ ...p!, cofins_aliq: v === "" ? 0 : Number(v) || 0 }))))}
            </div>

            <div data-arato-dialog-body="true" style={{ marginBottom: 14 }}>{secHeader("IBS / CBS — Reforma Tributária")}</div>
            <div data-arato-dialog-body="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "14px 20px", marginBottom: 20 }}>
              {campo("CST IBS/CBS (opcional)",inp({value:modalOp.ibs_cbs_cst ?? "",maxLength:3,placeholder:"Herdar do NCM",onChange:e=>setModalOp(p=>({...p!,ibs_cbs_cst:e.target.value.replace(/\D/g,"") || null}))}))}
              {campo("cClassTrib (opcional)",inp({value:modalOp.ibs_cbs_cclasstrib ?? "",maxLength:6,placeholder:"Herdar do NCM",onChange:e=>setModalOp(p=>({...p!,ibs_cbs_cclasstrib:e.target.value.replace(/\D/g,"") || null}))}))}
              {campo("Imunidade (exportação)", sel({ value: modalOp.ibs_cbs_imune ? "sim" : "nao", onChange: e => setModalOp(p => ({ ...p!, ibs_cbs_imune: e.target.value === "sim", ibs_cbs_reducao_pct: e.target.value === "sim" ? 100 : (p?.ibs_cbs_reducao_pct ?? 0) })), children: [<option key="nao" value="nao">Não</option>, <option key="sim" value="sim">Sim — Art. 149-B CF (exportação)</option>] as React.ReactNode }))}
              {campo("Redução %", sel({ value: String(modalOp.ibs_cbs_reducao_pct ?? 0), onChange: e => setModalOp(p => ({ ...p!, ibs_cbs_reducao_pct: parseFloat(e.target.value) })), children: [["0","0% — sem redução"],["60","60% — produção rural"],["100","100% — imune/zero"]].map(([v,l]) => <option key={v} value={v}>{l}</option>) as React.ReactNode }))}
              {campo("Status", sel({ value: modalOp.ativa === false ? "inativa" : "ativa", onChange: e => setModalOp(p => ({ ...p!, ativa: e.target.value === "ativa" })), children: [<option key="ativa" value="ativa">Ativa</option>, <option key="inativa" value="inativa">Inativa</option>] as React.ReactNode }))}
            </div>

            <div data-arato-dialog-body="true" style={{ marginBottom: 14 }}>{secHeader("Texto Complementar (infCpl) — template")}</div>
            <div data-arato-dialog-body="true" style={{ marginBottom: 20 }}>
              <div data-arato-dialog-body="true" style={{ fontSize: 11, color: "var(--text-3)", marginBottom: 6 }}>
                Use <code>[CONTRATO]</code>, <code>[RE_NUMERO]</code>, <code>[DUE_NUMERO]</code> como variáveis — preencha os campos correspondentes ao escolher a operação na emissão.
              </div>
              {campo("Template infCpl",
                txta({ rows: 4, value: modalOp.inf_cpl_template ?? "", onChange: e => setModalOp(p => ({ ...p!, inf_cpl_template: e.target.value })), placeholder: "Texto legal que aparece em todas as NF-e com esta operação..." })
              )}
            </div>

            <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <OperationalButton data-arato-button="secondary" onClick={() => setModalOp(null)} style={{ padding: "8px 20px", border: "0.5px solid var(--border)", borderRadius: 8, background: "var(--bg-card)", fontSize: 13, cursor: "pointer" }}>Cancelar</OperationalButton>
              <OperationalButton data-arato-button="primary" onClick={salvarOp} style={{ padding: "8px 24px", background: "#111111", color: "#fff", border: "none", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>Salvar</OperationalButton>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal NCM ── */}
      {modalNcm !== null && (
        <div data-arato-overlay="true" style={modalStyle}>
          <div data-arato-dialog="page" style={{ ...boxStyle, width: 820 }}>
            <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <h3 data-arato-h3="true" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{modalNcm.id ? "Editar Tributação NCM" : "Nova Tributação NCM"}</h3>
              <OperationalButton data-arato-button="icon" onClick={() => setModalNcm(null)} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "var(--text-3)" }}>×</OperationalButton>
            </div>

            <div data-arato-dialog-body="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "14px 20px", marginBottom: 20 }}>
              {campo("Vigência de", inp({ type:"date", value:modalNcm.vigencia_inicio ?? "", onChange:e=>setModalNcm(p=>({...p!,vigencia_inicio:e.target.value || null})) }))}
              {campo("Vigência até", inp({ type:"date", value:modalNcm.vigencia_fim ?? "", onChange:e=>setModalNcm(p=>({...p!,vigencia_fim:e.target.value || null})) }))}
              {campo("NCM (8 dígitos) *", inp({ value: modalNcm.ncm ?? "", maxLength: 8, placeholder: "12019000", onChange: e => setModalNcm(p => ({ ...p!, ncm: e.target.value.replace(/\D/g,"") })) }))}
              <div data-arato-dialog-body="true" style={{ gridColumn: "2 / 4" }}>
                {campo("Descrição *", inp({ value: modalNcm.descricao ?? "", placeholder: "Soja em grão", onChange: e => setModalNcm(p => ({ ...p!, descricao: e.target.value })) }))}
              </div>
            </div>

            <div data-arato-dialog-body="true" style={{ marginBottom: 16 }}>{secHeader("ICMS")}</div>
            <div data-arato-dialog-body="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr 1fr", gap: "14px 20px", marginBottom: 20 }}>
              {campo("CST Interno", sel({ value: modalNcm.icms_cst_interno ?? "051", onChange: e => setModalNcm(p => ({ ...p!, icms_cst_interno: e.target.value })), children: [["","Pela operação fiscal"],["000","Tributada (000)"],["020","Base Reduzida (020)"],["040","Isenta (040)"],["041","Não Tributada (041)"],["051","Diferido (051)"],["090","Outras (090)"]].map(([v,l]) => <option key={v} value={v}>{l}</option>) as React.ReactNode }))}
              {campo("CST Interestadual", sel({ value: modalNcm.icms_cst_externo ?? "020", onChange: e => setModalNcm(p => ({ ...p!, icms_cst_externo: e.target.value })), children: [["","Pela operação fiscal"],["000","Tributada (000)"],["020","Base Reduzida (020)"],["040","Isenta (040)"],["041","Não Tributada (041)"],["051","Diferido (051)"],["090","Outras (090)"]].map(([v,l]) => <option key={v} value={v}>{l}</option>) as React.ReactNode }))}
              {campo("Alíquota %", num(modalNcm.icms_aliq ?? 12, v => setModalNcm(p => ({ ...p!, icms_aliq: v === "" ? 0 : Number(v) || 0 }))))}
              {campo("Base Reduzida %", num(modalNcm.icms_base_reduzida_pct ?? 100, v => setModalNcm(p => ({ ...p!, icms_base_reduzida_pct: v === "" ? 100 : Number(v) || 0 }))))}
              {campo("Efetiva (calculada)", <div style={{ padding: "7px 10px", borderRadius: 6, border: "0.5px solid var(--border)", background: "var(--bg-page)", fontSize: 13, fontWeight: 700, color: "var(--text-1)" }}>{((modalNcm.icms_aliq ?? 0) * (modalNcm.icms_base_reduzida_pct ?? 100) / 100).toFixed(2)}%</div>)}
            </div>

            <div data-arato-dialog-body="true" style={{ marginBottom: 16 }}>{secHeader("PIS / COFINS")}</div>
            <div data-arato-dialog-body="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: "14px 20px", marginBottom: 20 }}>
              {campo("PIS CST", sel({ value: modalNcm.pis_cst ?? "06", onChange: e => setModalNcm(p => ({ ...p!, pis_cst: e.target.value })), children: [["","Pela operação fiscal"],["01","Tributada (01)"],["06","Alíq. Zero (06)"],["07","Isenta (07)"],["08","Sem Incidência (08)"],["09","Suspensão (09)"],["49","Outras Saídas (49)"]].map(([v,l]) => <option key={v} value={v}>{l}</option>) as React.ReactNode }))}
              {campo("PIS Alíquota %", num(modalNcm.pis_aliq ?? 0, v => setModalNcm(p => ({ ...p!, pis_aliq: v === "" ? 0 : Number(v) || 0 }))))}
              {campo("COFINS CST", sel({ value: modalNcm.cofins_cst ?? "06", onChange: e => setModalNcm(p => ({ ...p!, cofins_cst: e.target.value })), children: [["","Pela operação fiscal"],["01","Tributada (01)"],["06","Alíq. Zero (06)"],["07","Isenta (07)"],["08","Sem Incidência (08)"],["09","Suspensão (09)"],["49","Outras Saídas (49)"]].map(([v,l]) => <option key={v} value={v}>{l}</option>) as React.ReactNode }))}
              {campo("COFINS Alíquota %", num(modalNcm.cofins_aliq ?? 0, v => setModalNcm(p => ({ ...p!, cofins_aliq: v === "" ? 0 : Number(v) || 0 }))))}
            </div>

            <div data-arato-dialog-body="true" style={{ marginBottom: 16 }}>{secHeader("IBS / CBS — Reforma Tributária (LC 214/2025)")}</div>
            <div data-arato-dialog-body="true" style={{ background: "#FBF3E0", border: "0.5px solid #C9921B", borderRadius: 6, padding: "8px 12px", marginBottom: 12, fontSize: 11, color: "#7A5A12" }}>
              As alíquotas de IBS e CBS são nacionais e vêm da tabela da equipe Raccolto (mudam por vigência, iguais para todos). Aqui você define só a redução, o CST e a classificação deste NCM.
              Produtos agropecuários in natura e insumos do Anexo IX têm redução de 60%. IBS/CBS = 0% para exportações (CFOP 7xxx) — imunidade constitucional.
            </div>
            <div data-arato-dialog-body="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr 1fr", gap: "14px 20px", marginBottom: 20 }}>
              {campo("IBS Estadual %", aliqNacionalBox(aliqNac?.ibs_uf_aliq))}
              {campo("IBS Municipal %", aliqNacionalBox(aliqNac?.ibs_mun_aliq))}
              {campo("CBS %", aliqNacionalBox(aliqNac?.cbs_aliq))}
              {campo("Redução %", sel({ value: String(modalNcm.ibs_cbs_reducao_pct ?? 0), onChange: e => setModalNcm(p => ({ ...p!, ibs_cbs_reducao_pct: parseFloat(e.target.value) })), children: [["0","0% — sem redução"],["60","60% — produção rural (agro)"],["100","100% — zero (exportação/cesta básica)"]].map(([v,l]) => <option key={v} value={v}>{l}</option>) as React.ReactNode }))}
              {campo("Efetiva IBS+CBS", <div style={{ padding: "7px 10px", borderRadius: 6, border: "0.5px solid var(--border)", background: "var(--bg-page)", fontSize: 13, fontWeight: 700, color: "#C9921B" }}>
                {(somaNac * (1 - (modalNcm.ibs_cbs_reducao_pct ?? 0) / 100)).toFixed(2)}%
              </div>)}
            </div>
            <div data-arato-dialog-body="true" style={{ background: "#FCEBEB", border: "0.5px solid #E24B4A50", borderRadius: 6, padding: "8px 12px", marginBottom: 12, fontSize: 11, color: "#791F1F" }}>
              CST e cClassTrib do IBS/CBS são códigos oficiais da Tabela de Classificação Tributária do Comitê Gestor — o padrão do sistema é CST 410 / cClassTrib 410999 (sem valores de IBS/CBS), definido pelo contador em 24/09/2026. <strong>Confirme com o contador antes de confiar, principalmente em NCMs com redução</strong> (o código correto muda conforme o benefício).
            </div>
            <div data-arato-dialog-body="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px 20px", marginBottom: 20 }}>
              {campo("CST IBS/CBS", inp({ value: modalNcm.ibs_cbs_cst ?? "410", maxLength: 3, placeholder: "410", onChange: e => setModalNcm(p => ({ ...p!, ibs_cbs_cst: e.target.value.replace(/\D/g, "").slice(0, 3) })) }))}
              {campo("cClassTrib", inp({ value: modalNcm.ibs_cbs_cclasstrib ?? "410999", maxLength: 6, placeholder: "410999", onChange: e => setModalNcm(p => ({ ...p!, ibs_cbs_cclasstrib: e.target.value.replace(/\D/g, "").slice(0, 6) })) }))}
            </div>

            <div data-arato-dialog-body="true" style={{ marginBottom: 16 }}>{secHeader("CFOPs e Texto Complementar")}</div>
            <div data-arato-dialog-body="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px 20px", marginBottom: 16 }}>
              {campo("CFOP dentro do Estado (override)", inp({ value: modalNcm.cfop_dentro ?? "", placeholder: "Deixar vazio = usa o do emitente", onChange: e => setModalNcm(p => ({ ...p!, cfop_dentro: e.target.value })) }))}
              {campo("CFOP outro Estado (override)", inp({ value: modalNcm.cfop_fora ?? "", placeholder: "Deixar vazio = usa o do emitente", onChange: e => setModalNcm(p => ({ ...p!, cfop_fora: e.target.value })) }))}
            </div>
            <div data-arato-dialog-body="true" style={{ marginBottom: 20 }}>
              {campo("Texto complementar (infCpl) — específico para este NCM",
                txta({ rows: 4, value: modalNcm.inf_cpl ?? "", placeholder: "Texto legal que aparece apenas em NF-e com este NCM...", onChange: e => setModalNcm(p => ({ ...p!, inf_cpl: e.target.value })) })
              )}
            </div>

            <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <OperationalButton data-arato-button="secondary" onClick={() => setModalNcm(null)} style={{ padding: "8px 20px", border: "0.5px solid var(--border)", borderRadius: 8, background: "var(--bg-card)", fontSize: 13, cursor: "pointer" }}>Cancelar</OperationalButton>
              <OperationalButton data-arato-button="primary" onClick={salvarNcm} style={{ padding: "8px 24px", background: "#111111", color: "#fff", border: "none", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>Salvar</OperationalButton>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal Transportadora ── */}
      {modalT !== null && (
        <div data-arato-overlay="true" style={modalStyle}>
          <div data-arato-dialog="confirmation" style={boxStyle}>
            <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <h3 data-arato-h3="true" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{modalT.id ? "Editar Transportadora" : "Nova Transportadora"}</h3>
              <OperationalButton data-arato-button="icon" onClick={() => setModalT(null)} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "var(--text-3)" }}>×</OperationalButton>
            </div>
            <div data-arato-dialog-body="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px 20px", marginBottom: 20 }}>
              {campo("CNPJ *", inp({ value: modalT.cnpj ?? "", onChange: e => setModalT(p => ({ ...p!, cnpj: e.target.value })), placeholder: "00.000.000/0001-00" }))}
              {campo("Razão Social *", inp({ value: modalT.razao_social ?? "", onChange: e => setModalT(p => ({ ...p!, razao_social: e.target.value })) }))}
              {campo("Nome Fantasia", inp({ value: modalT.nome_fantasia ?? "", onChange: e => setModalT(p => ({ ...p!, nome_fantasia: e.target.value })) }))}
              {campo("RNTRC", inp({ value: modalT.rntrc ?? "", onChange: e => setModalT(p => ({ ...p!, rntrc: e.target.value })) }))}
              {campo("UF", inp({ value: modalT.uf ?? "", onChange: e => setModalT(p => ({ ...p!, uf: e.target.value })), maxLength: 2 }))}
              {campo("Status", sel({ value: modalT.ativa === false ? "inativo" : "ativo", onChange: e => setModalT(p => ({ ...p!, ativa: e.target.value === "ativo" })), children: [<option key="ativo" value="ativo">Ativa</option>, <option key="inativo" value="inativo">Inativa</option>] as React.ReactNode }))}
            </div>
            <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <OperationalButton data-arato-button="secondary" onClick={() => setModalT(null)} style={{ padding: "8px 20px", border: "0.5px solid var(--border)", borderRadius: 8, background: "var(--bg-card)", fontSize: 13, cursor: "pointer" }}>Cancelar</OperationalButton>
              <OperationalButton data-arato-button="primary" onClick={salvarTransportadora} style={{ padding: "8px 20px", background: "#111111", color: "#fff", border: "none", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>Salvar</OperationalButton>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal Veículo ── */}
      {modalV !== null && (
        <div data-arato-overlay="true" style={modalStyle}>
          <div data-arato-dialog="confirmation" style={boxStyle}>
            <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <h3 data-arato-h3="true" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{modalV.id ? "Editar Veículo" : "Novo Veículo"}</h3>
              <OperationalButton data-arato-button="icon" onClick={() => setModalV(null)} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "var(--text-3)" }}>×</OperationalButton>
            </div>
            <div data-arato-dialog-body="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px 20px", marginBottom: 20 }}>
              {campo("Placa *", inp({ value: modalV.placa ?? "", onChange: e => setModalV(p => ({ ...p!, placa: e.target.value.toUpperCase() })), placeholder: "AAA-0000" }))}
              {campo("Tipo *", sel({ value: modalV.tipo ?? "", onChange: e => setModalV(p => ({ ...p!, tipo: e.target.value })), children: [<option key="" value="">— selecione —</option>, <option key="toco" value="Toco">Toco</option>, <option key="truck" value="Truck">Truck</option>, <option key="bitruck" value="Bi-Truck">Bi-Truck</option>, <option key="ls" value="LS / Cavalo">LS / Cavalo</option>, <option key="carreta" value="Carreta">Carreta</option>, <option key="bitrem" value="Bitrem">Bitrem</option>] as React.ReactNode }))}
              {campo("Propriedade *", sel({ value: modalV.proprietario_tipo ?? "proprio", onChange: e => setModalV(p => ({ ...p!, proprietario_tipo: e.target.value as "proprio" | "terceiro", proprietario_id: e.target.value === "proprio" ? undefined : p?.proprietario_id })), children: [<option key="proprio" value="proprio">Próprio (frota da fazenda)</option>, <option key="terceiro" value="terceiro">Terceiro (caminhão autônomo)</option>] as React.ReactNode }))}
              {(modalV.proprietario_tipo ?? "proprio") === "terceiro"
                ? campo("Proprietário (Pessoa) *", sel({ value: modalV.proprietario_id ?? "", onChange: e => setModalV(p => ({ ...p!, proprietario_id: e.target.value })), children: [<option key="" value="">— selecione —</option>, ...pessoasFrota.map(p => <option key={p.id} value={p.id}>{p.nome}{p.cpf_cnpj ? ` (${p.cpf_cnpj})` : ""}</option>)] as React.ReactNode }))
                : campo("Proprietário", <div style={{ padding: "7px 10px", borderRadius: 6, border: "0.5px solid var(--border)", fontSize: 13, color: "var(--text-3)", background: "var(--bg-page)" }}>Fazenda (frota própria)</div>)
              }
              {campo("Tara (kg)", inp({ type: "number", value: modalV.tara_kg ?? "", onChange: e => setModalV(p => ({ ...p!, tara_kg: Number(e.target.value) })) }))}
              {campo("Capacidade (kg)", inp({ type: "number", value: modalV.cap_kg ?? "", onChange: e => setModalV(p => ({ ...p!, cap_kg: Number(e.target.value) })) }))}
              {campo("RNTRC", inp({ value: modalV.rntrc ?? "", onChange: e => setModalV(p => ({ ...p!, rntrc: e.target.value })) }))}
              {campo("Status", sel({ value: modalV.ativo === false ? "inativo" : "ativo", onChange: e => setModalV(p => ({ ...p!, ativo: e.target.value === "ativo" })), children: [<option key="ativo" value="ativo">Ativo</option>, <option key="inativo" value="inativo">Inativo</option>] as React.ReactNode }))}
            </div>
            <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <OperationalButton data-arato-button="secondary" onClick={() => setModalV(null)} style={{ padding: "8px 20px", border: "0.5px solid var(--border)", borderRadius: 8, background: "var(--bg-card)", fontSize: 13, cursor: "pointer" }}>Cancelar</OperationalButton>
              <OperationalButton data-arato-button="primary" onClick={salvarVeiculo} style={{ padding: "8px 20px", background: "#111111", color: "#fff", border: "none", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>Salvar</OperationalButton>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal Motorista ── */}
      {modalM !== null && (
        <div data-arato-overlay="true" style={modalStyle}>
          <div data-arato-dialog="form" style={boxStyle}>
            <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <h3 data-arato-h3="true" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{modalM.id ? "Editar Motorista" : "Novo Motorista"}</h3>
              <OperationalButton data-arato-button="icon" onClick={() => setModalM(null)} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "var(--text-3)" }}>×</OperationalButton>
            </div>
            <div data-arato-dialog-body="true" data-arato-item-grid="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px 20px", marginBottom: 20 }}>
              {campo("Nome *", inp({ value: modalM.nome ?? "", onChange: e => setModalM(p => ({ ...p!, nome: e.target.value })) }))}
              {campo("CPF *", inp({ value: modalM.cpf ?? "", onChange: e => setModalM(p => ({ ...p!, cpf: e.target.value })), placeholder: "000.000.000-00" }))}
              {campo("Tipo *", sel({ value: modalM.tipo ?? "clt", onChange: e => setModalM(p => ({ ...p!, tipo: e.target.value })), children: [<option key="clt" value="clt">CLT — Frota própria (isento de CIOT)</option>, <option key="tac" value="tac">TAC — Autônomo (CIOT obrigatório)</option>] as React.ReactNode }))}
              {campo("RNTRC", inp({ value: modalM.rntrc ?? "", onChange: e => setModalM(p => ({ ...p!, rntrc: e.target.value })), placeholder: "Registro ANTT (TAC)" }))}
              {campo("CNH", inp({ value: modalM.cnh ?? "", onChange: e => setModalM(p => ({ ...p!, cnh: e.target.value })) }))}
              {campo("Validade CNH", <InputData type="date" value={modalM.cnh_validade ?? ""} onChange={e => setModalM(p => ({ ...p!, cnh_validade: e.target.value }))} style={{ padding: "7px 10px", borderRadius: 6, border: "0.5px solid var(--border)", fontSize: 13, outline: "none", width: "100%", boxSizing: "border-box" }} />)}
              {campo("Status", sel({ value: modalM.ativo === false ? "inativo" : "ativo", onChange: e => setModalM(p => ({ ...p!, ativo: e.target.value === "ativo" })), children: [<option key="ativo" value="ativo">Ativo</option>, <option key="inativo" value="inativo">Inativo</option>] as React.ReactNode }))}
            </div>
            <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <OperationalButton data-arato-button="secondary" onClick={() => setModalM(null)} style={{ padding: "8px 20px", border: "0.5px solid var(--border)", borderRadius: 8, background: "var(--bg-card)", fontSize: 13, cursor: "pointer" }}>Cancelar</OperationalButton>
              <OperationalButton data-arato-button="primary" onClick={salvarMotorista} style={{ padding: "8px 20px", background: "#111111", color: "#fff", border: "none", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>Salvar</OperationalButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


export default function ParametrosSistema() {
  return (
    <Suspense fallback={<div style={{ padding: 40, textAlign: "center", color: "var(--text-3)" }}>Carregando...</div>}>
      <ParametrosSistemaContent />
    </Suspense>
  );
}
