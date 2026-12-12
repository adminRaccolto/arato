/**
 * lib/nfe/builder.ts
 * Gera o XML de NF-e 4.00 não assinado para produtor rural (MT).
 * Todos os valores monetários são formatados com 2 casas; quantidades com 4.
 */
import { CFOPS_INDUSTRIALIZACAO, CFOPS_TRANSFERENCIA, CFOPS_DEVOLUCAO_BEM_TERCEIRO, CFOPS_DEVOLUCAO_ST, CST_RETORNO_BEM_TERCEIRO } from "./cst-por-cfop";
import { arredondarMoeda, contribuicao, percentual } from "./tributos";

export interface EmitenteCfg {
  cpf_cnpj: string;       // apenas dígitos
  razao_social: string;
  ie: string;
  im?: string;
  crt: "1" | "2" | "3" | "4";
  logradouro: string;
  numero: string;
  bairro: string;
  municipio_ibge: string; // 7 dígitos IBGE
  municipio_nome: string;
  uf: string;             // ex: "MT"
  cep: string;            // apenas dígitos
  fone?: string;
  ambiente: "producao" | "homologacao";
  serie: string;          // ex: "001"
  numero_nfe: number;     // próximo número a emitir
}

export interface DestinatarioCfg {
  nome: string;
  cpf_cnpj?: string;      // apenas dígitos (opcional para consumidor final)
  ie?: string;
  logradouro?: string;
  numero?: string;
  bairro?: string;
  municipio_ibge?: string;
  municipio_nome?: string;
  uf?: string;
  cep?: string;
  email?: string;
  telefone?: string;
}

// IBS/CBS (Reforma Tributária — LC 214/2025, NT 2023.001) — grupo opcional por
// item. Só é preenchido pelo orquestrador (lib/nfe/index.ts) quando a fazenda
// tem "Destacar IBS/CBS na NF-e" ativo em Configurações → Sistema → Parâmetros Fiscais (NF-e) → aba Fiscal e o NCM do item
// tem alíquotas configuradas na Tabela NCM. Alíquotas em % (ex: 0.1 = 0,1%);
// reducaoPct em % (ex: 60 = 60% de redução, aplicada igualmente aos 3
// componentes — IBS Estadual, IBS Municipal e CBS).
export interface IBSCBSItem {
  cst: string;           // 3 dígitos — Código de Situação Tributária do IBS/CBS
  cclasstrib: string;    // 6 dígitos — Código de Classificação Tributária
  ibsEstadualAliq: number;
  ibsMunicipalAliq: number;
  cbsAliq: number;
  reducaoPct?: number;   // 0-100, opcional
}

export interface ItemNFe {
  /** CST explicitamente escolhido na emissão; preserva a escolha sobre o ICMS da operação fiscal. */
  cst_icms_manual?: boolean;
  codigo: string;
  descricao: string;
  ncm: string;            // ex: "12011000"
  cfop: string;           // ex: "6101"
  unidade: string;        // ex: "SC", "KG", "TON"
  quantidade: number;
  valor_unitario: number;
  valor_desconto?: number;
  /** CST 20 (CFOP 5556/6556): % de redução da base de cálculo (obrigatório) e alíquota do ICMS (padrão 17% interno / 12% interestadual). */
  pRedBC?: number;
  pICMS?: number;
  /** CST do ICMS escolhido pelo usuário (40, 41 ou 51). Sem ele, vale a regra por CFOP (icmsRule). */
  cst_icms?: string;
  csosn?: string;
  pis_cst?: string;
  pis_aliq?: number;
  cofins_cst?: string;
  cofins_aliq?: number;
  regra_fiscal?: Record<string,unknown>;
  ibsCbs?: IBSCBSItem;
}

export interface TransportadoraCfg {
  cnpj_cpf?: string;
  nome?: string;
  ie?: string;
  logradouro?: string;
  municipio?: string;
  uf?: string;
  placa?: string;
  uf_placa?: string;
  rntrc?: string;
}

export interface NFeInput {
  emitente: EmitenteCfg;
  destinatario: DestinatarioCfg;
  itens: ItemNFe[];
  natureza: string;
  data_emissao?: string;
  variaveis_fiscais?:Record<string,string>;
  operacao_fiscal_id?: string;
  operacao_gerencial_id?: string;
  infCpl?: string;
  frete?: "0" | "1" | "2" | "9"; // 0=emitente, 1=dest, 2=3rd, 9=sem
  nfe_ref?: string | string[];   // chave(s) da NF-e referenciada (devolução/complemento/retorno de várias remessas)
  tipo?: "0" | "1";       // 1=saída (padrão), 0=entrada
  finNFe?: "1" | "2" | "3" | "4";  // 1=normal (padrão), 2=complementar, 3=ajuste, 4=devolução —
                                    // SEFAZ rejeita (328) uma NF com CFOP de devolução (5201/6201/
                                    // 5202/6202 etc.) se finNFe não for "4"
  transportadora?: TransportadoraCfg;
}

export interface NFeBuiltResult {
  xml: string;
  chave: string;
  cNF: string;
  numero: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

export function soDigitos(s: string): string {
  return s.replace(/\D/g, "");
}

// Calcula e valida o dígito verificador do código IBGE de município (7 dígitos).
// Algoritmo: pesos [1,2,1,2,1,2] sobre os 6 primeiros dígitos; produto>9 subtrai 9; DV=(10-soma%10)%10.
function ibgeDigitoValido(code: string): boolean {
  const d = soDigitos(code);
  if (d.length !== 7) return false;
  const pesos = [1, 2, 1, 2, 1, 2];
  let soma = 0;
  for (let i = 0; i < 6; i++) {
    let p = parseInt(d[i]) * pesos[i];
    if (p > 9) p -= 9;
    soma += p;
  }
  const dv = (10 - (soma % 10)) % 10;
  return dv === parseInt(d[6]);
}

export function ibgeDigitoEsperado(code: string): string {
  const d = soDigitos(code).slice(0, 6).padStart(6, "0");
  const pesos = [1, 2, 1, 2, 1, 2];
  let soma = 0;
  for (let i = 0; i < 6; i++) {
    let p = parseInt(d[i]) * pesos[i];
    if (p > 9) p -= 9;
    soma += p;
  }
  return String((10 - (soma % 10)) % 10);
}

function pad(n: number | string, len: number): string {
  return String(n).padStart(len, "0");
}

function fmtVal(n: number, casas = 2): string {
  return n.toFixed(casas);
}

// Escapa caracteres proibidos em conteúdo XML.
// Todos os textos visíveis devem passar por aqui para evitar documento malformado.
// O schema da NF-e (TString) recusa espaço no início/fim e quebra de linha no texto (SEFAZ 215:
// "The value 'AVENIDA MUTUM ' of element 'xEnder' is not valid"), então o texto é aparado aqui —
// vale para todos os campos, inclusive os de cadastros com espaço sobrando no fim.
function escXml(s: string): string {
  return String(s ?? "")
    .replace(/[\r\n\t]+/g, " ")
    // Espaço duplo/triplo no meio do texto — mesma classe de erro do xEnder
    // acima (SEFAZ 215, cadastro com espaço sobrando), só que no meio em vez
    // da ponta. Achado 13/out/2026: "SEMENTE SOJA CG 7681   BAG" (nome de
    // insumo com espaço duplicado no cadastro) rejeitado em xProd.
    .replace(/ {2,}/g, " ")
    .trim()
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// Remove whitespace entre tags XML — aplicado ao XML completo antes de assinar.
// SEFAZ rejeita (cStat 588) qualquer whitespace entre tags da mensagem.
// IMPORTANTE: deve rodar ANTES da assinatura; pós-sign invalida o digest.
function minifyXml(xml: string): string {
  return xml.replace(/>\s+</g, "><").trim();
}

// Remove/substitui caracteres fora do range U+0020–U+00FF aceito pelo schema NF-e.
// Em dashes/en dashes (U+2014, U+2013) viram " - "; demais chars Unicode altos são removidos.
function sanitizeNFeTxt(s: string): string {
  return s
    .replace(/[–—]/g, " - ")           // en/em dash → " - "
    .replace(/[^\x20-\xFF]/g, "")      // remove qualquer outro char fora do range Latin-1
    .replace(/\s+/g, " ")              // colapsa espaços múltiplos gerados
    .trim();
}

// Módulo 11 para cDV da chave de acesso
function calcCDV(chave43: string): string {
  const pesos = [2, 3, 4, 5, 6, 7, 8, 9];
  let soma = 0;
  for (let i = chave43.length - 1; i >= 0; i--) {
    soma += parseInt(chave43[i]) * pesos[(chave43.length - 1 - i) % pesos.length];
  }
  const resto = soma % 11;
  return String(resto === 0 || resto === 1 ? 0 : 11 - resto);
}

function gerarCNF(): string {
  return pad(Math.floor(Math.random() * 99999999), 8);
}

// Gera dhEmi no formato exigido pelo schema NF-e 4.00:
// "AAAA-MM-DDTHH:MM:SS-HH:MM" (horário local + offset UTC)
// MT, AM, MS, RO, RR = UTC-4 | AC = UTC-5 | demais = UTC-3
// Sem DST desde 2019.
const UF_OFFSET: Record<string, string> = {
  AC: "-05:00",
  AM: "-04:00",
  MS: "-04:00",
  MT: "-04:00",
  RO: "-04:00",
  RR: "-04:00",
};

export function gerarDhEmi(uf: string): string {
  const offset = UF_OFFSET[uf] ?? "-03:00";
  const offsetH = parseInt(offset.slice(1, 3), 10) * (offset.startsWith("-") ? -1 : 1);
  // Converte UTC atual para horário local da UF
  const localMs = Date.now() + offsetH * 3600_000;
  const local = new Date(localMs);
  const YYYY = local.getUTCFullYear();
  const MM   = pad(local.getUTCMonth() + 1, 2);
  const DD   = pad(local.getUTCDate(), 2);
  const HH   = pad(local.getUTCHours(), 2);
  const mm   = pad(local.getUTCMinutes(), 2);
  const ss   = pad(local.getUTCSeconds(), 2);
  return `${YYYY}-${MM}-${DD}T${HH}:${mm}:${ss}${offset}`;
}

// cUF por UF
const CUF: Record<string, string> = {
  AC:"12", AL:"27", AM:"13", AP:"16", BA:"29", CE:"23", DF:"53", ES:"32",
  GO:"52", MA:"21", MG:"31", MS:"50", MT:"51", PA:"15", PB:"25", PE:"26",
  PI:"22", PR:"41", RJ:"33", RN:"24", RO:"11", RR:"14", RS:"43", SC:"42",
  SE:"28", SP:"35", TO:"17",
};

// Indicador de destino da operação
function idDest(cfop: string, ufEmit: string, ufDest?: string): "1" | "2" | "3" {
  const c = cfop.replace(/\D/g, "")[0];
  if (c === "7") return "3";
  if (c === "5" || c === "1") return "1";
  if (c === "6" || c === "2") return ufEmit === ufDest ? "1" : "2";
  return "1";
}

// ─── Regras ICMS por CFOP (produtor rural MT) ─────────────────────────────────
//
// ICMS51 — diferimento Decreto 4.540/2004 (operações internas MT):
//   vBC    = vProd do item
//   pICMS  = 12.00 (alíquota nominal)
//   vICMSOp = vBC × pICMS/100  (ICMS que seria exigível sem diferimento)
//   pDif   = 100.00 (diferimento total)
//   vICMSDif = vICMSOp (valor diferido = vICMSOp × pDif/100)
//   vICMS  = 0.00 (nada a pagar agora)
//
// A sequência de tags dentro de <ICMS51> deve obedecer o schema NF-e 4.00:
//   orig, CST, modBC, vBC, pICMS, vICMSOp, pDif, vICMSDif, vICMS
// Nota: vBCDif NÃO existe no schema 4.00; nem pRedBC dentro de ICMS51.

interface ICMSRule {
  cst: string;
  xml: (vBC: number, vProd: number) => string;
  /** CST 20: base reduzida e imposto próprios (a base não é o valor líquido do produto). */
  baseCalc?: (vProdLiq: number) => number;
  valorIcms?: (vBC: number) => number;
}

// isNaoContribuinte: true quando destinatário é PF sem IE (indIEDest=9)
// Nesse caso diferimento não se aplica — operação interna vira isenta (CST 40)
// CST 60 — ICMS cobrado anteriormente por substituição tributária. Sem imposto próprio a destacar; os campos de ST
// retida (vBCSTRet, pST, vICMSSubstituto, vICMSSTRet) são opcionais no schema 4.00 e não são informados.
const ICMS60: ICMSRule = { cst: "60", xml: () => `<ICMS60><orig>0</orig><CST>60</CST></ICMS60>` };

function icmsRule(cfop: string, isNaoContribuinte = false, pRedBC?: number, pICMS?: number): ICMSRule {
  const cod = cfop.replace(/\D/g, "");
  const prefix = cod.substring(0, 4);

  if (cod.startsWith("7")) {
    // Exportação direta — imune
    return { cst: "41", xml: () => `<ICMS40><orig>0</orig><CST>41</CST></ICMS40>` };
  }

  // Devolução de compra de material de uso/consumo (5556/6556): CST 20 — base de cálculo reduzida. A redução e a
  // alíquota dependem da operação original e são informadas no item (a redução é obrigatória).
  if (prefix === "5556" || prefix === "6556") {
    const red = Number(pRedBC);
    if (!(red > 0 && red <= 100)) throw new Error("CFOP " + prefix + " usa CST 20: informe o percentual de redução da base de cálculo do item.");
    const aliq = Number(pICMS) > 0 ? Number(pICMS) : (prefix === "5556" ? 17 : 12);
    const baseCalc = (vProdLiq: number) => Math.round(vProdLiq * (1 - red / 100) * 100) / 100;
    const valorIcms = (vBC: number) => Math.round(vBC * aliq) / 100;
    return {
      cst: "20", baseCalc, valorIcms,
      xml: (vBC) => `<ICMS20><orig>0</orig><CST>20</CST><modBC>3</modBC><pRedBC>${red.toFixed(4)}</pRedBC><vBC>${fmtVal(vBC)}</vBC><pICMS>${aliq.toFixed(2)}</pICMS><vICMS>${fmtVal(valorIcms(vBC))}</vICMS></ICMS20>`,
    };
  }

  // Devolução de compra com substituição tributária (5410–5413/6410–6413): ICMS já retido na compra → CST 60
  if (CFOPS_DEVOLUCAO_ST.has(prefix)) return ICMS60;

  if (CST_RETORNO_BEM_TERCEIRO[prefix]) {
    const cst = CST_RETORNO_BEM_TERCEIRO[prefix];
    return { cst, xml: () => `<ICMS40><orig>0</orig><CST>${cst}</CST></ICMS40>` };
  }

  if (CFOPS_DEVOLUCAO_BEM_TERCEIRO.has(prefix)) {
    return { cst: "50", xml: () => `<ICMS40><orig>0</orig><CST>50</CST></ICMS40>` };
  }

  if (prefix === "5905" || prefix === "6905" || prefix === "5934" || prefix === "6934") {
    // Remessa p/ armazém (5905/6905) e remessa simbólica p/ armazenagem (5934/6934) — não incide, CST 41
    return { cst: "41", xml: () => `<ICMS40><orig>0</orig><CST>41</CST></ICMS40>` };
  }

  if (CFOPS_INDUSTRIALIZACAO.has(prefix)) {
    // Remessa para industrialização e retornos do industrializador — ICMS suspenso, CST 50
    return { cst: "50", xml: () => `<ICMS40><orig>0</orig><CST>50</CST></ICMS40>` };
  }

  if (prefix === "5501" || prefix === "6501") {
    // Venda com formação de estoque de exportação — suspenso
    return { cst: "40", xml: () => `<ICMS40><orig>0</orig><CST>40</CST></ICMS40>` };
  }

  // Transferência entre estabelecimentos do mesmo titular (mesmo produtor/conta) — CST 41 (não
  // tributado), NÃO 51 (diferido). Correção 23/09/2026, achado real do dono (especialista fiscal):
  // CST 51/ICMS diferido é o tratamento de VENDA interna em MT (Decreto 4.540/2004); transferência
  // não é venda, não tem base de cálculo nem imposto a diferir — é simplesmente não tributada.
  // Antes disso, TODA operação com CFOP interno (prefixo 5) caía no bloco de diferido genérico
  // abaixo, inclusive as transferências (5151/6151, 5152/6152, 5409/6409, 5410/6410, 5949/6949) —
  // saíam com CST 51 e base de cálculo/vICMSOp/vICMSDif que não deveriam existir nessa operação.
  if (CFOPS_TRANSFERENCIA.has(prefix)) {
    return { cst: "41", xml: () => `<ICMS40><orig>0</orig><CST>41</CST></ICMS40>` };
  }

  if (cod.startsWith("5") || cod.startsWith("1")) {
    if (isNaoContribuinte) {
      // Venda a não contribuinte: diferimento não se aplica — isento (CST 40)
      // Diferimento (CST 51) é exclusivo de operações entre contribuintes
      return { cst: "40", xml: () => `<ICMS40><orig>0</orig><CST>40</CST></ICMS40>` };
    }
    // Operação interna MT entre contribuintes — ICMS diferido 100% (Decreto 4.540/2004)
    return {
      cst: "51",
      xml: (vBC) => {
        const vICMSOp = fmtVal(vBC * 12 / 100);
        return `<ICMS51><orig>0</orig><CST>51</CST><modBC>3</modBC><vBC>${fmtVal(vBC)}</vBC><pICMS>12.00</pICMS><vICMSOp>${vICMSOp}</vICMSOp><pDif>100.00</pDif><vICMSDif>${vICMSOp}</vICMSDif><vICMS>0.00</vICMS></ICMS51>`;
      },
    };
  }

  // Interestadual (6.xxx) — ICMS 12% (MT→CO/Sul/Sudeste)
  return {
    cst: "00",
    xml: (vBC) => {
      const vICMS = fmtVal(vBC * 12 / 100);
      return `<ICMS00><orig>0</orig><CST>00</CST><modBC>3</modBC><vBC>${fmtVal(vBC)}</vBC><pICMS>12.00</pICMS><vICMS>${vICMS}</vICMS></ICMS00>`;
    },
  };
}

// CST escolhido à mão na tela de emissão (só os que não têm imposto próprio a destacar): 40 isento, 60 ICMS já retido por ST,
// 41 não tributado, 50 suspensão (ex.: remessa para industrialização/conserto), 51 diferido 100% (Decreto MT 4.540/2004,
// mesma montagem da venda interna).
export const CSTS_ICMS_MANUAIS = ["40", "41", "50", "51", "60"] as const;
function icmsRulePorCst(cst: string, aliq = 12, reducao?:number): ICMSRule | null {
  percentual(aliq,"ICMS");
  if(cst==="00" || cst==="20") {
    const red=cst==="20" ? percentual(Number(reducao),"Redução da base ICMS") : 0;
    const valorIcms=(base:number)=>arredondarMoeda(base*aliq/100);
    return {cst,baseCalc:(v)=>arredondarMoeda(v*(1-red/100)),valorIcms,
      xml:(v)=>`<ICMS${cst}><orig>0</orig><CST>${cst}</CST><modBC>3</modBC>${cst==="20"?`<pRedBC>${red.toFixed(4)}</pRedBC>`:""}<vBC>${fmtVal(v)}</vBC><pICMS>${fmtVal(aliq)}</pICMS><vICMS>${fmtVal(valorIcms(v))}</vICMS></ICMS${cst}>`};
  }
  if (cst === "60") return ICMS60;
  if (cst === "40" || cst === "41" || cst === "50") return { cst, xml: () => `<ICMS40><orig>0</orig><CST>${cst}</CST></ICMS40>` };
  if (cst === "51") return {
    cst: "51",
    xml: (vBC) => {
      const vICMSOp = fmtVal(arredondarMoeda(vBC * aliq / 100));
      return `<ICMS51><orig>0</orig><CST>51</CST><modBC>3</modBC><vBC>${fmtVal(vBC)}</vBC><pICMS>${fmtVal(aliq)}</pICMS><vICMSOp>${vICMSOp}</vICMSOp><pDif>100.00</pDif><vICMSDif>${vICMSOp}</vICMSDif><vICMS>0.00</vICMS></ICMS51>`;
    },
  };
  return null;
}

// ─── Builder principal ────────────────────────────────────────────────────────

export function buildNFe(input: NFeInput): NFeBuiltResult {
  const {
    emitente: emit,
    destinatario: dest,
    itens,
    natureza,
    infCpl,
    frete = "9",
    nfe_ref,
    tipo = "1",
    transportadora,
  } = input;

  if (!itens.length) throw new Error("NF-e sem itens");
  for(const [indice,item] of itens.entries()) {
    if(!Number.isFinite(item.quantidade)||item.quantidade<=0||!Number.isFinite(item.valor_unitario)||item.valor_unitario<0||
      !Number.isFinite(item.valor_desconto ?? 0)||(item.valor_desconto ?? 0)<0||(item.valor_desconto ?? 0)>arredondarMoeda(item.quantidade*item.valor_unitario))
      throw new Error("Confira quantidade, preço e desconto do item "+(indice+1)+".");
    if(!/^\d{8}$/.test(soDigitos(item.ncm))||!/^\d{4}$/.test(soDigitos(item.cfop)))throw new Error("Confira NCM e CFOP do item "+(indice+1)+".");
  }
  if (!emit.ie.trim()) throw new Error(
    "IE do emitente não configurada. Preencha a IE do produtor em Cadastros → Entidades → Produtores → aba Inscrições Estaduais, ou o campo 'Inscrição Estadual' do emitente em Configurações → Sistema → Parâmetros Fiscais (NF-e) → aba Fiscal."
  );

  const tpAmb = emit.ambiente === "producao" ? "1" : "2";
  const cuf   = CUF[emit.uf] ?? "51";
  const cnpjCpf = soDigitos(emit.cpf_cnpj);
  const serie = pad(emit.serie, 3);
  const nNF   = pad(emit.numero_nfe, 9);
  const cNF   = gerarCNF();
  let dhEmi = gerarDhEmi(emit.uf);
  if(input.data_emissao) {
    const data=input.data_emissao.slice(0,10);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(data)||new Date(data+"T12:00:00Z").toISOString().slice(0,10)!==data)throw new Error("Data de emissão inválida.");
    dhEmi=data+dhEmi.slice(10);
  }
  const AAMM  = dhEmi.slice(2, 4) + dhEmi.slice(5, 7);

  // Chave: cUF(2)+AAMM(4)+CNPJ/CPF(14)+mod(2)+serie(3)+nNF(9)+tpEmis(1)+cNF(8)
  const cnpjCpf14 = cnpjCpf.padStart(14, "0");
  const chave43 = `${cuf}${AAMM}${cnpjCpf14}55${serie}${nNF}1${cNF}`;
  const cDV = calcCDV(chave43);
  const chave = chave43 + cDV;
  const idNFe = `NFe${chave}`;
  console.log("[buildNFe] cuf:", cuf, "AAMM:", AAMM, "serie:", serie, "nNF:", nNF, "cNF:", cNF, "cDV:", cDV);
  console.log("[buildNFe] chave43 len:", chave43.length, "chave len:", chave.length, "idNFe:", idNFe);

  // ── Identificadores emitente e destinatário ───────────────────────────────

  // NF-e exige CPF (11) ou CNPJ (14) preenchidos — tag vazia é inválida
  const emitIdTag = cnpjCpf.length === 11
    ? `<CPF>${cnpjCpf}</CPF>`
    : `<CNPJ>${cnpjCpf.padStart(14, "0")}</CNPJ>`;

  const destCpfCnpj = dest.cpf_cnpj ? soDigitos(dest.cpf_cnpj) : "";
  let destIdTag: string;
  if (destCpfCnpj.length === 11) {
    destIdTag = `<CPF>${destCpfCnpj}</CPF>`;
  } else if (destCpfCnpj.length === 14) {
    destIdTag = `<CNPJ>${destCpfCnpj}</CNPJ>`;
  } else {
    // Sem CPF/CNPJ — omite a tag (consumidor final sem identificação)
    destIdTag = "";
  }

  // indIEDest:
  //   "1" → contribuinte com IE registrada (tag <IE> obrigatória)
  //   "2" → contribuinte isento/sem IE cadastrada (PJ que não tem IE ou não informou)
  //          → tag <IE>ISENTO</IE> → CST 51 diferido continua válido
  //   "9" → não contribuinte (PF sem IE) → indFinal=1, CST 40
  const isCnpjDest = destCpfCnpj.length === 14;
  const indIEDest  = dest.ie ? "1" : (isCnpjDest ? "2" : "9");
  const destUF    = dest.uf ?? emit.uf;

  // MOC NF-e 7.0: em homologação o xNome do dest DEVE ser exatamente este texto
  // (cStat 598 se o nome real for informado em tpAmb=2)
  const nomeDestinatario = tpAmb === "2"
    ? "NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL"
    : dest.nome;

  // ── Referência NF-e anterior ──────────────────────────────────────────────
  // Uma ou várias NF-e referenciadas (ex.: retorno que devolve duas remessas) — um <NFref> por chave
  const nfeRefTag = (Array.isArray(nfe_ref) ? nfe_ref : nfe_ref ? [nfe_ref] : []).filter(k => /^\d{44}$/.test(k))
    .map(k => `<NFref><refNFe>${k}</refNFe></NFref>`).join("");

  // ── Itens ─────────────────────────────────────────────────────────────────

  // vProd do item = BRUTO (qtde × vUn) — o desconto é declarado separadamente em <vDesc>
  // vNF final = ΣvProd - ΣvDesc
  // Não confundir: o valor líquido (net) é calculado apenas no total, nunca no <vProd> do item.

  let vProdBrutoTotal = 0;
  let vDescTotal      = 0;
  let vICMSTotal      = 0;
  let vBCTotal        = 0;
  let vPISTotal=0;
  let vCOFINSTotal=0;

  // Totais IBS/CBS — só viram <IBSCBSTot> no <total> se pelo menos 1 item tiver ibsCbs.
  let temIBSCBS       = false;
  let vBCIBSCBSTotal  = 0;
  let vIBSUFTotal     = 0;
  let vIBSMunTotal    = 0;
  let vIBSTotal       = 0;
  let vCBSTotal       = 0;

  const itensXml = itens.map((item, idx) => {
    const vProdBruto = arredondarMoeda(item.quantidade * item.valor_unitario);
    const vDescItem  = arredondarMoeda(item.valor_desconto ?? 0);
    const vProdLiq   = arredondarMoeda(vProdBruto - vDescItem);

    vProdBrutoTotal += vProdBruto;
    vDescTotal      += vDescItem;

    const cstManual = String(item.cst_icms ?? "").replace(/\D/g, "").slice(-2);
    if(cstManual && !["1","4"].includes(emit.crt) && !icmsRulePorCst(cstManual,item.pICMS ?? 12,item.pRedBC))throw new Error("CST de ICMS não suportado por esta emissão: "+item.cst_icms+". Configure uma operação compatível.");
    if(item.ibsCbs){
      const ic=item.ibsCbs;
      if(!["000","200","410"].includes(ic.cst))throw new Error("CST IBS/CBS exige grupos específicos ainda não suportados por esta emissão. Confira a operação fiscal.");
      if(!/^\d{3}$/.test(ic.cst)||!/^\d{6}$/.test(ic.cclasstrib)||!ic.cclasstrib.startsWith(ic.cst))throw new Error("CST e classificação IBS/CBS inválidos ou incompatíveis.");
      for(const v of [ic.ibsEstadualAliq,ic.ibsMunicipalAliq,ic.cbsAliq,ic.reducaoPct ?? 0])percentual(v,"IBS/CBS");
    }
    let rule = (cstManual && icmsRulePorCst(cstManual,item.pICMS ?? 12,item.pRedBC)) || icmsRule(item.cfop, indIEDest === "9", item.pRedBC, item.pICMS);
    if(!cstManual && item.pICMS!=null && ["00","51","20"].includes(rule.cst))rule=icmsRulePorCst(rule.cst,item.pICMS,item.pRedBC)!;
    if(["1","4"].includes(emit.crt)) {
      const csosn=item.csosn ?? (String(item.cst_icms ?? "").length===3&&!String(item.cst_icms).startsWith("0")?item.cst_icms:undefined);
      if(!csosn || !["102","103","300","400","500"].includes(csosn))throw new Error("Informe o CSOSN da operação do Simples (102, 103, 300, 400 ou 500). Outros enquadramentos exigem os campos específicos de crédito/ST.");
      rule={cst:csosn,xml:()=>csosn==="500"?`<ICMSSN500><orig>0</orig><CSOSN>500</CSOSN></ICMSSN500>`:`<ICMSSN102><orig>0</orig><CSOSN>${csosn}</CSOSN></ICMSSN102>`};
    }
    // BC = vProd líquido (após desconto) para CST 00/51; CST 20 usa a base reduzida
    const vBC = rule.baseCalc ? rule.baseCalc(vProdLiq) : (["00","51"].includes(rule.cst) ? vProdLiq : 0);
    // <ICMSTot><vBC> tem que bater com a soma do <vBC> de TODOS os itens que
    // declaram essa tag — inclui CST 51 (diferido), que grava <vBC> real
    // dentro de <ICMS51> mesmo com <vICMS>0.00</vICMS>. Só somar quando
    // CST==="00" (como estava antes) deixava o total menor que a soma dos
    // itens sempre que havia diferimento — rejeição SEFAZ 531 "Total da BC
    // ICMS difere do somatório dos itens". vICMSTotal continua só CST 00:
    // o <vICMS> do item CST 51 é 0.00 (o valor diferido vai em vICMSOp/
    // vICMSDif, que não têm campo agregado em ICMSTot).
    if (rule.cst === "00" || rule.cst === "51" || rule.cst === "20") {
      vBCTotal += vBC;
    }
    if (rule.cst === "00") {
      vICMSTotal += rule.valorIcms ? rule.valorIcms(vBC) : arredondarMoeda(vBC * (item.pICMS ?? 12) / 100);
    }
    if (rule.cst === "20" && rule.valorIcms) {
      vICMSTotal += rule.valorIcms(vBC);
    }

    const ncm  = soDigitos(item.ncm);
    const cfop = soDigitos(item.cfop);

    // PIS/COFINS CST 07 — operação isenta da contribuição:
    // Deve usar <PISNT>/<COFINSNT>, não <PISAliq>/<COFINSAliq>.
    // PISAliq/COFINSAliq só são válidos para CST 01, 02 e 03.
    const pis=contribuicao("PIS",item.pis_cst ?? "07",item.pis_aliq ?? 0,vProdLiq);
    const cofins=contribuicao("COFINS",item.cofins_cst ?? "07",item.cofins_aliq ?? 0,vProdLiq);
    const pisXml=pis.xml;const cofinsXml=cofins.xml;
    vPISTotal+=pis.valor;vCOFINSTotal+=cofins.valor;

    // IBS/CBS (Reforma Tributária) — grupo <IBSCBS>, schema TTribNFe/TCIBS_NFe
    // (NT 2023.001, validado contra o XSD oficial nfephp-org/sped-nfe PL_010).
    // BC = mesma base líquida do produto (vProdLiq); reducaoPct, quando
    // presente, aplica <gRed> igualmente aos 3 componentes (IBS UF/Mun/CBS).
    let ibsCbsXml = "";
    if (item.ibsCbs && item.ibsCbs.cst === "410") {
      // CST 410 (imunidade/não incidência): só CST + cClassTrib, sem grupo gIBSCBS com totais IBSCBSTot zerados (não há valores). Definição do dono/contador 24/09/2026.
      ibsCbsXml = `<IBSCBS><CST>410</CST><cClassTrib>${item.ibsCbs.cclasstrib}</cClassTrib></IBSCBS>`;
      // SEFAZ 1119: "Total de IBS e CBS devem ser informados se existir IBS/CBS declarado nos
      // itens" — mesmo sem valores, o grupo de totais IBSCBSTot (zerado) é obrigatório
      // (achado 24/09/2026, transferência de produtos rejeitada).
      temIBSCBS = true;
    } else if (item.ibsCbs) {
      const ic = item.ibsCbs;
      const vBCIbsCbs = vProdLiq;
      const red = ic.reducaoPct && ic.reducaoPct > 0 ? ic.reducaoPct : 0;
      const gRedXml = (pBase: number) => {
        if (red <= 0) return "";
        const pEfet = pBase * (1 - red / 100);
        return `<gRed><pRedAliq>${fmtVal(red, 4)}</pRedAliq><pAliqEfet>${fmtVal(pEfet, 4)}</pAliqEfet></gRed>`;
      };
      const pIBSUFEfet  = red > 0 ? ic.ibsEstadualAliq * (1 - red / 100) : ic.ibsEstadualAliq;
      const pIBSMunEfet = red > 0 ? ic.ibsMunicipalAliq * (1 - red / 100) : ic.ibsMunicipalAliq;
      const pCBSEfet    = red > 0 ? ic.cbsAliq * (1 - red / 100) : ic.cbsAliq;
      const vIBSUF  = arredondarMoeda(vBCIbsCbs * pIBSUFEfet / 100);
      const vIBSMun = arredondarMoeda(vBCIbsCbs * pIBSMunEfet / 100);
      const vIBS    = arredondarMoeda(vIBSUF + vIBSMun);
      const vCBS    = arredondarMoeda(vBCIbsCbs * pCBSEfet / 100);

      temIBSCBS      = true;
      vBCIBSCBSTotal += vBCIbsCbs;
      vIBSUFTotal    += vIBSUF;
      vIBSMunTotal   += vIBSMun;
      vIBSTotal      += vIBS;
      vCBSTotal      += vCBS;

      ibsCbsXml = `<IBSCBS>
        <CST>${ic.cst}</CST>
        <cClassTrib>${ic.cclasstrib}</cClassTrib>
        <gIBSCBS>
          <vBC>${fmtVal(vBCIbsCbs)}</vBC>
          <gIBSUF>
            <pIBSUF>${fmtVal(ic.ibsEstadualAliq, 4)}</pIBSUF>
            ${gRedXml(ic.ibsEstadualAliq)}
            <vIBSUF>${fmtVal(vIBSUF)}</vIBSUF>
          </gIBSUF>
          <gIBSMun>
            <pIBSMun>${fmtVal(ic.ibsMunicipalAliq, 4)}</pIBSMun>
            ${gRedXml(ic.ibsMunicipalAliq)}
            <vIBSMun>${fmtVal(vIBSMun)}</vIBSMun>
          </gIBSMun>
          <vIBS>${fmtVal(vIBS)}</vIBS>
          <gCBS>
            <pCBS>${fmtVal(ic.cbsAliq, 4)}</pCBS>
            ${gRedXml(ic.cbsAliq)}
            <vCBS>${fmtVal(vCBS)}</vCBS>
          </gCBS>
        </gIBSCBS>
      </IBSCBS>`;
    }

    return `<det nItem="${idx + 1}">
      <prod>
        <cProd>${pad(idx + 1, 4)}</cProd>
        <cEAN>SEM GTIN</cEAN>
        <xProd>${escXml(item.descricao.substring(0, 120))}</xProd>
        <NCM>${ncm}</NCM>
        <CFOP>${cfop}</CFOP>
        <uCom>${escXml(item.unidade.toUpperCase())}</uCom>
        <qCom>${fmtVal(item.quantidade, 4)}</qCom>
        <vUnCom>${fmtVal(item.valor_unitario, 10)}</vUnCom>
        <vProd>${fmtVal(vProdBruto)}</vProd>
        <cEANTrib>SEM GTIN</cEANTrib>
        <uTrib>${escXml(item.unidade.toUpperCase())}</uTrib>
        <qTrib>${fmtVal(item.quantidade, 4)}</qTrib>
        <vUnTrib>${fmtVal(item.valor_unitario, 10)}</vUnTrib>
        ${vDescItem > 0 ? `<vDesc>${fmtVal(vDescItem)}</vDesc>` : ""}
        <indTot>1</indTot>
      </prod>
      <imposto>
        <vTotTrib>0.00</vTotTrib>
        <ICMS>${rule.xml(vBC, vProdLiq)}</ICMS>
        ${pisXml}
        ${cofinsXml}
        ${ibsCbsXml}
      </imposto>
      ${item.ibsCbs ? `<vItem>${fmtVal(vProdLiq)}</vItem>` : ""}
    </det>`;
  }).join("\n");

  // ── Endereços ─────────────────────────────────────────────────────────────

  if (!emit.municipio_ibge || !/^\d{7}$/.test(emit.municipio_ibge)) {
    throw new Error(
      `cMun do emitente inválido ("${emit.municipio_ibge}"). ` +
      "Configure o CEP do emitente em Configurações → Sistema → Parâmetros Fiscais (NF-e) → aba Fiscal para auto-completar o código IBGE."
    );
  }

  const enderEmit = `<enderEmit>
      <xLgr>${escXml(emit.logradouro || "NAO INFORMADO")}</xLgr>
      <nro>${escXml(emit.numero || "S/N")}</nro>
      <xBairro>${escXml(emit.bairro || "S/N")}</xBairro>
      <cMun>${emit.municipio_ibge}</cMun>
      <xMun>${escXml(emit.municipio_nome || emit.uf || "N/I")}</xMun>
      <UF>${emit.uf}</UF>
      <CEP>${soDigitos(emit.cep) || "00000000"}</CEP>
      <cPais>1058</cPais>
      <xPais>Brasil</xPais>
      ${emit.fone ? `<fone>${soDigitos(emit.fone)}</fone>` : ""}
    </enderEmit>`;

  // cMun: limpa não-dígitos e valida dígito verificador IBGE antes de colocar no XML.
  // ATENÇÃO: 9999999 (Exterior) tem dígito verificador inválido (DV esperado = 6, não 9)
  // e é rejeitado pela SEFAZ MT com cStat 274 em operações domésticas.
  // Obrigatório informar o código IBGE real do município do destinatário.
  const rawDestIbge = soDigitos(dest.municipio_ibge ?? "");
  if (!rawDestIbge || rawDestIbge.length !== 7) {
    throw new Error(
      `Código IBGE do município do destinatário não informado ou incompleto ("${rawDestIbge}"). ` +
      `Se o destinatário é uma Pessoa/fornecedor: Cadastros → Entidades → Pessoas e Entidades → cadastro do comprador → informe o CEP para auto-preencher o IBGE, depois salve. ` +
      `Se é um produtor/fazenda (ex: transferência entre propriedades): Cadastros → Entidades → Produtores → aba Inscrições Estaduais → a IE usada precisa ter o CEP/endereço preenchido.`
    );
  }
  const destCMun = rawDestIbge;
  // Valida dígito verificador
  if (!ibgeDigitoValido(destCMun)) {
    const dvEsperado = ibgeDigitoEsperado(destCMun);
    throw new Error(
      `Dígito verificador inválido no cMun do destinatário: "${destCMun}". ` +
      `O código correto deve terminar com ${dvEsperado} → "${destCMun.slice(0, 6)}${dvEsperado}". ` +
      `Corrija o endereço do destinatário: Cadastros → Entidades → Pessoas e Entidades (fornecedor) ou Cadastros → Entidades → Produtores → Inscrições Estaduais (produtor/fazenda) — o CEP auto-preenche o IBGE correto.`
    );
  }

  // Endereço do destinatário: o que o cadastro tem vai sempre; padrão só no campo que falta. Antes, sem logradouro, o
  // bloco inteiro virava genérico e descartava cidade e CEP conhecidos (xMun = UF, CEP 00000000) — achado 16/11/2026
  // na NF-e 5/923 da Kuluene (destinatário com cidade e CEP no cadastro, sem rua).
  const enderDest = `<enderDest>
      <xLgr>${escXml(dest.logradouro || "NAO INFORMADO")}</xLgr>
      <nro>${escXml(dest.numero || "S/N")}</nro>
      <xBairro>${escXml(dest.bairro || (dest.logradouro ? "N/A" : "NAO INFORMADO"))}</xBairro>
      <cMun>${destCMun}</cMun>
      <xMun>${escXml(dest.municipio_nome || destUF || "N/I")}</xMun>
      <UF>${destUF}</UF>
      <CEP>${soDigitos(dest.cep ?? "") || "00000000"}</CEP>
      <cPais>1058</cPais>
      <xPais>Brasil</xPais>
      ${dest.telefone ? `<fone>${soDigitos(dest.telefone)}</fone>` : ""}
    </enderDest>`;

  // ── Totais ────────────────────────────────────────────────────────────────

  const vNF = vProdBrutoTotal - vDescTotal; // valor total da NF-e

  // ── XML completo ──────────────────────────────────────────────────────────

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<NFe xmlns="http://www.portalfiscal.inf.br/nfe">
  <infNFe Id="${idNFe}" versao="4.00">
    <ide>
      <cUF>${cuf}</cUF>
      <cNF>${cNF}</cNF>
      <natOp>${escXml(sanitizeNFeTxt(natureza).substring(0, 60))}</natOp>
      <mod>55</mod>
      <serie>${parseInt(serie)}</serie>
      <nNF>${parseInt(nNF)}</nNF>
      <dhEmi>${dhEmi}</dhEmi>
      <tpNF>${tipo}</tpNF>
      <idDest>${idDest(itens[0].cfop, emit.uf, destUF)}</idDest>
      <cMunFG>${emit.municipio_ibge}</cMunFG>
      <tpImp>1</tpImp>
      <tpEmis>1</tpEmis>
      <cDV>${cDV}</cDV>
      <tpAmb>${tpAmb}</tpAmb>
      <finNFe>${input.finNFe ?? "1"}</finNFe>
      <indFinal>${indIEDest === "9" ? "1" : "0"}</indFinal>
      <indPres>0</indPres>
      <procEmi>0</procEmi>
      <verProc>Arato 1.0</verProc>
      ${nfeRefTag}
    </ide>
    <emit>
      ${emitIdTag}
      <xNome>${escXml(emit.razao_social.substring(0, 60))}</xNome>
      ${enderEmit}
      ${emit.ie.trim() ? `<IE>${soDigitos(emit.ie)}</IE>` : ""}
      ${emit.im ? `<IM>${escXml(emit.im)}</IM>` : ""}
      <CRT>${emit.crt}</CRT>
    </emit>
    <dest>
      ${destIdTag}
      <xNome>${escXml(nomeDestinatario.substring(0, 60))}</xNome>
      ${enderDest}
      <indIEDest>${indIEDest}</indIEDest>
      ${indIEDest === "1" && dest.ie ? `<IE>${soDigitos(dest.ie)}</IE>` : ""}
      ${dest.email ? `<email>${escXml(dest.email)}</email>` : ""}
    </dest>
    ${itensXml}
    <total>
      <ICMSTot>
        <vBC>${fmtVal(vBCTotal)}</vBC>
        <vICMS>${fmtVal(vICMSTotal)}</vICMS>
        <vICMSDeson>0.00</vICMSDeson>
        <vFCPUFDest>0.00</vFCPUFDest>
        <vICMSUFDest>0.00</vICMSUFDest>
        <vICMSUFRemet>0.00</vICMSUFRemet>
        <vFCP>0.00</vFCP>
        <vBCST>0.00</vBCST>
        <vST>0.00</vST>
        <vFCPST>0.00</vFCPST>
        <vFCPSTRet>0.00</vFCPSTRet>
        <qBCMono>0.00</qBCMono>
        <vICMSMono>0.00</vICMSMono>
        <qBCMonoReten>0.00</qBCMonoReten>
        <vICMSMonoReten>0.00</vICMSMonoReten>
        <qBCMonoRet>0.00</qBCMonoRet>
        <vICMSMonoRet>0.00</vICMSMonoRet>
        <vProd>${fmtVal(vProdBrutoTotal)}</vProd>
        <vFrete>0.00</vFrete>
        <vSeg>0.00</vSeg>
        <vDesc>${fmtVal(vDescTotal)}</vDesc>
        <vII>0.00</vII>
        <vIPI>0.00</vIPI>
        <vIPIDevol>0.00</vIPIDevol>
        <vPIS>${fmtVal(vPISTotal)}</vPIS>
        <vCOFINS>${fmtVal(vCOFINSTotal)}</vCOFINS>
        <vOutro>0.00</vOutro>
        <vNF>${fmtVal(vNF)}</vNF>
        ${temIBSCBS ? `<vTotTrib>0.00</vTotTrib>` : ""}
      </ICMSTot>
      ${temIBSCBS ? `<IBSCBSTot>
        <vBCIBSCBS>${fmtVal(vBCIBSCBSTotal)}</vBCIBSCBS>
        <gIBS>
          <gIBSUF><vDif>0.00</vDif><vDevTrib>0.00</vDevTrib><vIBSUF>${fmtVal(vIBSUFTotal)}</vIBSUF></gIBSUF>
          <gIBSMun><vDif>0.00</vDif><vDevTrib>0.00</vDevTrib><vIBSMun>${fmtVal(vIBSMunTotal)}</vIBSMun></gIBSMun>
          <vIBS>${fmtVal(vIBSTotal)}</vIBS>
          <vCredPres>0.00</vCredPres>
          <vCredPresCondSus>0.00</vCredPresCondSus>
        </gIBS>
        <gCBS>
          <vDif>0.00</vDif><vDevTrib>0.00</vDevTrib><vCBS>${fmtVal(vCBSTotal)}</vCBS>
          <vCredPres>0.00</vCredPres>
          <vCredPresCondSus>0.00</vCredPresCondSus>
        </gCBS>
      </IBSCBSTot>
      <vNFTot>${fmtVal(vNF)}</vNFTot>` : ""}
    </total>
    <transp>
      <modFrete>${frete}</modFrete>
      ${(() => {
        if (!transportadora) return "";
        const digitsTransp = soDigitos(transportadora.cnpj_cpf ?? "");
        const idTranspTag = digitsTransp.length === 11 ? `<CPF>${digitsTransp}</CPF>`
          : digitsTransp.length === 14 ? `<CNPJ>${digitsTransp}</CNPJ>` : "";
        const temTransportadora = idTranspTag || transportadora.nome;
        const transportaXml = temTransportadora ? `<transporta>${idTranspTag}${
          transportadora.nome ? `<xNome>${escXml(transportadora.nome.substring(0, 60))}</xNome>` : ""
        }${
          transportadora.ie ? `<IE>${soDigitos(transportadora.ie)}</IE>` : ""
        }${
          transportadora.logradouro ? `<xEnder>${escXml(transportadora.logradouro.substring(0, 60))}</xEnder>` : ""
        }${
          transportadora.municipio ? `<xMun>${escXml(transportadora.municipio.substring(0, 60))}</xMun>` : ""
        }${
          transportadora.uf ? `<UF>${transportadora.uf}</UF>` : ""
        }</transporta>` : "";
        const veicXml = transportadora.placa ? `<veicTransp><placa>${escXml(transportadora.placa.replace(/[^A-Za-z0-9]/g, "").toUpperCase())}</placa>${
          transportadora.uf_placa ? `<UF>${transportadora.uf_placa}</UF>` : ""
        }${
          transportadora.rntrc ? `<RNTC>${escXml(transportadora.rntrc)}</RNTC>` : ""
        }</veicTransp>` : "";
        return transportaXml + veicXml;
      })()}
    </transp>
    <pag>
      <detPag>
        <tPag>90</tPag>
        <vPag>0.00</vPag>
      </detPag>
    </pag>
    <infAdic>
      ${infCpl ? `<infCpl>${escXml(sanitizeNFeTxt(infCpl).substring(0, 5000))}</infCpl>` : ""}
    </infAdic>
  </infNFe>
</NFe>`;

  const xmlMin = minifyXml(xml);

  // Auto-validação: relê os campos do XML gerado e recalcula a chave para garantir consistência.
  // Se falhar, há um bug no builder que impede autorizações mesmo antes do signing.
  {
    const xCuf    = xmlMin.match(/<cUF>(\d+)<\/cUF>/)?.[1] ?? "";
    const xDhEmi  = xmlMin.match(/<dhEmi>([^<]+)<\/dhEmi>/)?.[1] ?? "";
    const xAamm   = xDhEmi.slice(2, 4) + xDhEmi.slice(5, 7);
    const xCpf    = xmlMin.match(/<CPF>(\d+)<\/CPF>/)?.[1];
    const xCnpj   = xmlMin.match(/<CNPJ>(\d+)<\/CNPJ>/)?.[1];
    const xCpf14  = xCpf ? xCpf.padStart(14, "0") : (xCnpj ?? "").padStart(14, "0");
    const xMod    = xmlMin.match(/<mod>(\d+)<\/mod>/)?.[1] ?? "55";
    const xSerie  = String(xmlMin.match(/<serie>(\d+)<\/serie>/)?.[1] ?? "1").padStart(3, "0");
    const xNNF    = String(xmlMin.match(/<nNF>(\d+)<\/nNF>/)?.[1] ?? "1").padStart(9, "0");
    const xTpEmis = xmlMin.match(/<tpEmis>(\d+)<\/tpEmis>/)?.[1] ?? "1";
    const xCNF    = xmlMin.match(/<cNF>(\d+)<\/cNF>/)?.[1] ?? "";
    const xChave43 = xCuf + xAamm + xCpf14 + xMod + xSerie + xNNF + xTpEmis + xCNF;
    const xCDV    = calcCDV(xChave43);
    const xChave  = xChave43 + xCDV;
    const xId     = xmlMin.match(/Id="(NFe\d{44})"/)?.[1] ?? "";
    const idOk    = xId === "NFe" + xChave;
    console.log("[buildNFe] auto-val → chave dos campos XML:", xChave, "| Id no XML:", xId, "| ok?", idOk);
    if (!idOk) {
      console.error("[buildNFe] MISMATCH! serie no xml:", xSerie, "nNF:", xNNF, "cNF:", xCNF, "cuf:", xCuf, "aamm:", xAamm, "cpf14:", xCpf14);
    }
  }

  return { xml: xmlMin, chave, cNF, numero: String(emit.numero_nfe) };
}
