"use client";
import { aplicarPadraoRelatorio } from "../../lib/relatorios/layout";
import { hojeLocal } from "../../lib/data-local";
import { OperationalButton, OperationalFilters, OperationalGrid, OperationalHeading } from "../../components/OperationalUI";
import SelectField from "../../components/SelectField";
import React, { useState, useEffect, useCallback, useRef } from "react";
import TopNav from "../../components/TopNav";
import PlanoGate from "../../components/PlanoGate";
import { useAuth } from "../../components/AuthProvider";
import { supabase } from "../../lib/supabase";
import { useRouter } from "next/navigation";
import type { PrecosData } from "../api/precos/route";
import { listarAnosSafra, listarAlertasController, reconhecerAlerta, resolverAlerta, listarContratosFinanceirosDaConta } from "../../lib/db";
import { rodarChecksController } from "../../lib/controller-checks";
import { buscarPaginado } from "../../lib/buscar-paginado";
import { datasDescasadas, movimentosUsd, porContraparteUsd, porMesUsd, type ItemContratoUsd } from "../../lib/bi/cambio";
import type { ControllerAlerta } from "../../lib/supabase";
import { HedgePainel } from "../comercial/hedge/panel";
import { CapacidadePagamentoPainel } from "./capacidade/panel";
import { AuditoriaClassificacaoPainel } from "../auditoria/classificacao/panel";
import { AuditoriaSafraCicloPainel } from "../auditoria/safra-ciclo/panel";

// ── Tipos ─────────────────────────────────────────────────────
interface Fazenda    { id: string; nome: string; municipio?: string; estado?: string; area_total_ha?: number; raccolto_acesso?: boolean }
interface AnoSafra   { id: string; descricao: string; fazenda_id: string }
interface Ciclo      { id: string; fazenda_id: string; ano_safra_id: string; cultura: string; descricao: string; preco_esperado_sc?: number | null; produtividade_esperada_sc_ha?: number | null; area_plantada_ha?: number | null; produto_agricola_id?: string | null; produto_agricola_nome?: string | null }
interface Plantio    { id: string; fazenda_id: string; ciclo_id: string; area_ha: number; produtividade_esperada: number }
interface Colheita   { id: string; fazenda_id: string; ciclo_id: string; area_ha?: number; sacas_liquidas?: number; peso_liquido_kg?: number }
interface ArrPag     { id: string; arrendamento_id: string; fazenda_id: string; ano_safra_id: string; sacas_previstas: number; commodity: string; status: string }
interface ArrBase    { id: string; fazenda_id: string; produto_agricola_id?: string | null; produto_agricola_id_milho?: string | null; produto_agricola_nome?: string | null; produto_agricola_nome_milho?: string | null }
interface CctGrain   { id: string; fazenda_id: string; moeda_parcela: string; quantidade_sacas: number; status: string; ciclo_id?: string | null; ano_safra_id?: string | null }
interface Lancamento { id: string; fazenda_id: string; tipo: string; moeda: string; status: string; valor: number; sacas?: number; cultura_barter?: string; data_vencimento: string; descricao: string; categoria?: string; cotacao_usd?: number; ano_safra_id?: string; data_baixa?: string; auto?: boolean; natureza?: string | null; valor_pago?: number | null; contrato_id?: string | null; pessoas?: { nome?: string | null } | null }
interface Contrato   { id: string; fazenda_id: string; produto: string; quantidade_sc: number; entregue_sc: number; status: string; is_arrendamento?: boolean; preco?: number; moeda?: string; safra?: string; comprador?: string; numero?: string; dado_em_cessao?: boolean; cessao_fornecedor_nome?: string; cessao_data?: string; data_pagamento?: string; data_entrega?: string; ciclo_id?: string; ano_safra_id?: string; modalidade?: string; tipo?: string; produtor_nome?: string; produtor_id?: string | null; produtor?: { nome: string } | null }
interface CulturaBI  { id: string; nome: string; fator_conversao_kg: number | null }
interface CessaoDebito { id: string; contrato_id: string; lancamento_id: string; valor_cessao: number }

// ── Tipos para aba Custos & Insumos (operações de campo) ──────
interface BiTalhao    { id: string; nome: string }
interface BiPulvOp    { id: string; ciclo_id: string; talhao_id?: string | null; area_ha: number }
interface BiPulvItem  { id: string; pulverizacao_id: string; nome_produto: string; dose_ha: number; unidade: string; total_consumido: number; valor_unitario: number; custo_ha: number; custo_total: number }
interface BiAdubOp    { id: string; ciclo_id: string; talhao_id?: string | null; area_ha: number }
interface BiAdubItem  { id: string; adubacao_id: string; produto_nome?: string; dose_kg_ha?: number; quantidade_kg?: number; valor_unitario?: number; custo_total?: number }
interface BiCSoloOp   { id: string; ciclo_id: string; talhao_id?: string | null; area_ha: number }
interface BiCSoloItem { id: string; correcao_id: string; produto_nome?: string; dose_ton_ha?: number; quantidade_ton?: number; valor_unitario?: number; custo_total?: number }
interface BiPlantioFull { id: string; ciclo_id: string; talhao_id: string; variedade?: string; area_ha: number; dose_kg_ha?: number; quantidade_kg?: number; custo_sementes?: number }
interface CicloTalhao  { ciclo_id: string; talhao_id: string; area_plantada_ha: number; talhao_nome: string }
interface FazendaBI    { id: string; nome: string }

interface ConsumoItemBi {
  produto: string;
  grupo: string;
  talhao_id?: string | null;
  talhao_nome?: string;
  area_ha: number;
  quantidade: number;
  unidade: string;
  valor_unitario: number;
  custo_ha: number;
  custo_total: number;
}

interface ParcelaDetalhe { id: string; num_parcela: number; data_vencimento: string; amortizacao: number; juros: number; despesas_acessorios: number; valor_parcela: number; saldo_devedor: number; status: string }
interface GarantiaDetalhe { id: string; tipo_garantia?: string; tipo_bem?: string; descricao: string; valor_avaliacao?: number }
interface ContratoDetalhe {
  id: string; descricao: string; credor: string; numero_documento?: string;
  tipo: string; moeda: string; taxa_juros_aa?: number; linha_credito?: string;
  data_contrato: string; periodicidade_meses?: number; valor_financiado: number; valor_cotacao?: number;
  produtorNome?: string;
  parcelas: ParcelaDetalhe[];
  garantias: GarantiaDetalhe[];
}

// Tipos para a aba Evolução de Endividamento
interface CFContrato { id: string; descricao: string; credor: string; tipo?: string; moeda: string; data_contrato: string; valor_total?: number; cotacao_usd?: number; linha_credito?: string; status?: string }
interface CFParcela  { id: string; contrato_id: string; num_parcela: number; data_vencimento: string; amortizacao: number; juros: number; despesas_acessorios: number; valor_parcela: number; saldo_devedor: number; status: string }

// Grupos de categoria para filtro de saldo
const CF_GRUPOS = [
  { key: "linhas_credito",             label: "Linhas de Crédito",         cor: "#14532D", bg: "#ECFDF5", tipos: ["custeio","investimento","securitizacao","cpr","egf","pronaf","outros"] },
  { key: "consorcio_contemplado",      label: "Consórcio Contemplado",      cor: "#7C3AED", bg: "#F5F3FF", tipos: ["consorcio_contemplado"] },
  { key: "consorcio_nao_contemplado",  label: "Consórcio Não Contemplado",  cor: "#6B21A8", bg: "#FAF5FF", tipos: ["consorcio_nao_contemplado"] },
  { key: "compra_imovel",              label: "Compra de Imóvel / Terra",   cor: "#C9921B", bg: "#FBF3E0", tipos: ["compra_terra","compra_imovel"] },
] as const;
type GrupoKey = typeof CF_GRUPOS[number]["key"];

// ── Formatadores ──────────────────────────────────────────────
const fmtR  = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const fmtR2 = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtN  = (v: number, d = 1) => v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const hoje  = () => hojeLocal();
const dias  = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const fmtDt = (s?: string | null) => s ? s.split("-").reverse().join("/") : "—";
const pct   = (v: number, total: number) => total > 0 ? Math.min(100, Math.max(0, (v / total) * 100)) : 0;

// ── Helpers de unidade de volume (contratos armazenam em kg) ─────────────
// quantidade_sc em contratos = kg; arrendamento_pagamentos.sacas_previstas = sc

// Mapa de culturas: nome → { fator_conversao_kg }. Fallback por string matching.
type CulturaMap = Map<string, CulturaBI>;

function unidProd(produto: string, cultMap?: CulturaMap): { div: number; label: string } {
  // 1. Lookup exato pelo nome da cultura (case-insensitive)
  if (cultMap) {
    const c = cultMap.get(produto) ?? [...cultMap.values()].find(c => c.nome.toLowerCase() === produto.toLowerCase());
    if (c && c.fator_conversao_kg) {
      return { div: c.fator_conversao_kg, label: c.fator_conversao_kg === 15 ? "@" : c.fator_conversao_kg === 1 ? "kg" : "sc" };
    }
  }
  // 2. Fallback: string matching para garantir retrocompatibilidade
  const p = produto.toLowerCase();
  if (p.includes("algodão") || p.includes("algodao")) return { div: 15, label: "@" };
  return { div: 60, label: "sc" };
}
// Converte kg → sc ou @ conforme produto; retorna { valor, label, kg }
function kgParaVol(kg: number, produto: string, cultMap?: CulturaMap): { valor: number; label: string; kg: number } {
  const { div, label } = unidProd(produto, cultMap);
  return { valor: kg / div, label, kg };
}
// Soma contratos em unidades convertidas
function somarContratos(lista: { quantidade_sc?: number | null; produto: string }[], cultMap?: CulturaMap): { valor: number; kg: number; label: string } {
  let totalKg = 0, totalConv = 0;
  for (const c of lista) {
    const kg = c.quantidade_sc || 0;
    totalKg += kg;
    totalConv += kg / unidProd(c.produto, cultMap).div;
  }
  const label = lista.length > 0 ? unidProd(lista[0].produto, cultMap).label : "sc";
  return { valor: totalConv, kg: totalKg, label };
}

// ── Helpers ───────────────────────────────────────────────────
const aplicarMascara = (raw: string): string => {
  const nums = raw.replace(/\D/g, "");
  if (!nums) return "";
  return (Number(nums) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
const desmascarar = (masked: string): number =>
  Number(masked.replace(/\./g, "").replace(",", ".")) || 0;

// Agrupa cultura por commodity genérico (retrocompatibilidade com painéis existentes).
// Para painéis que precisam de agrupamento exato, usar diretamente ciclo.cultura.
function culturaToCommodity(cultura: string, cultMap?: CulturaMap): string {
  // Com mapa: retorna o próprio nome da cultura (sem agrupamento forçado)
  if (cultMap && cultMap.has(cultura)) return cultura;
  // Fallback: agrupa por keyword para retrocompatibilidade
  const c = cultura.toLowerCase();
  if (c.includes("soja"))                                    return "Soja";
  if (c.includes("milho"))                                   return "Milho";
  if (c.includes("algodao") || c.includes("algodão"))        return "Algodão";
  return cultura; // retorna próprio nome se não reconhecido
}

// Retorna a cor base de um produto agrícola ou cultura a partir de keywords
function commColor(nome: string): { cor: string; bg: string } {
  const n = nome.toLowerCase();
  if (n.includes("soja"))    return { cor: "#C9921B", bg: "#FBF3E0" };
  if (n.includes("milho"))   return { cor: "#D97706", bg: "#FEF9EE" };
  if (n.includes("algodão") || n.includes("algodao")) return { cor: "#7C3AED", bg: "#F5F3FF" };
  if (n.includes("sorgo"))   return { cor: "#B45309", bg: "#FEF3C7" };
  if (n.includes("trigo"))   return { cor: "#78350F", bg: "#FEF9EE" };
  return { cor: "#374151", bg: "#F3F4F6" };
}

function grupoCategoria(cat?: string): string {
  const c = (cat ?? "").toLowerCase();
  if (c.includes("sement"))                                                          return "Sementes";
  if (c.includes("fertilizante") || c.includes("adubo") || c.includes("npk") ||
      c.includes("calcár") || c.includes("calcario") || c.includes("gesso"))        return "Fertilizantes";
  if (c.includes("defensivo") || c.includes("herbicida") || c.includes("fungicida") ||
      c.includes("inseticida") || c.includes("adjuvante"))                           return "Defensivos";
  if (c.includes("combustível") || c.includes("combustivel") || c.includes("diesel") ||
      c.includes("operação") || c.includes("operacao") || c.includes("maquinário") ||
      c.includes("maquinario"))                                                       return "Operações";
  if (c.includes("arrendamento") || c.includes("aluguel"))                           return "Arrendamento";
  if (c.includes("mão de obra") || c.includes("mao de obra") ||
      c.includes("funcionário") || c.includes("funcionario") ||
      c.includes("salário") || c.includes("salario"))                                return "Mão de Obra";
  // Juros e encargos bancários = custo financeiro real (despesa, não movimento de caixa)
  if (c.includes("juros") || c.includes("encargo") || c.includes("iof"))            return "Encargos Financeiros";
  // Amortizações e captações = movimentos de caixa, NÃO são custo — excluir
  if (c.startsWith("pagamento de") || c.startsWith("captação de") || c.startsWith("captacao de")) return "__amortizacao__";
  return "Outros";
}

const BENCHMARK: Record<string, { sc_ha: number; custo_ha: number; unidade: string; label?: string }> = {
  // Soja transgênica (RR, Intacta, XTRA) — referência MT CONAB
  "Soja":                  { sc_ha: 62,  custo_ha: 5800, unidade: "sc/ha", label: "Soja Transgênica" },
  // Soja Convencional / IP — sem proteção PRR/Intacta, menor teto produtivo
  "Soja Convencional":     { sc_ha: 55,  custo_ha: 5200, unidade: "sc/ha" },
  "Soja IP":               { sc_ha: 55,  custo_ha: 5200, unidade: "sc/ha" },
  // Milho 1ª safra / 2ª safra (safrinha)
  "Milho":                 { sc_ha: 110, custo_ha: 3500, unidade: "sc/ha" },
  "Milho 1ª Safra":        { sc_ha: 120, custo_ha: 4200, unidade: "sc/ha" },
  "Milho Safrinha":        { sc_ha: 95,  custo_ha: 2800, unidade: "sc/ha" },
  // Algodão — unidade em @ (arroba de 15 kg)
  "Algodão":               { sc_ha: 250, custo_ha: 8500, unidade: "@/ha"  },
};

// Lookup tolerante — tenta chave exata, depois fuzzy por keywords do produto agrícola
function getBenchmark(prodNome: string) {
  if (!prodNome) return undefined;
  if (BENCHMARK[prodNome]) return BENCHMARK[prodNome];
  const n = prodNome.toLowerCase();
  if (n.includes("soja")) {
    if (n.includes("conv") || n.includes(" ip"))        return BENCHMARK["Soja Convencional"];
    if (n.includes("safrinha") || n.includes("2ª"))     return undefined;
    if (n.includes("1ª"))                               return BENCHMARK["Milho 1ª Safra"];
    return BENCHMARK["Soja"]; // transgênica como padrão
  }
  if (n.includes("milho")) {
    if (n.includes("safrinha") || n.includes("2ª"))     return BENCHMARK["Milho Safrinha"];
    if (n.includes("1ª"))                               return BENCHMARK["Milho 1ª Safra"];
    return BENCHMARK["Milho"];
  }
  if (n.includes("algodão") || n.includes("algodao"))   return BENCHMARK["Algodão"];
  return undefined;
}

const GRUPOS_CUSTO = ["Sementes", "Fertilizantes", "Defensivos", "Operações", "Arrendamento", "Mão de Obra", "Encargos Financeiros", "Outros"] as const;
const CORES_GRUPO: Record<string, string> = {
  Sementes: "#C9921B", Fertilizantes: "#111111", Defensivos: "#E24B4A",
  Operações: "#444444", Arrendamento: "#9B59B6", "Mão de Obra": "#16A34A",
  "Encargos Financeiros": "#EF9F27", Outros: "var(--text-3)",
};

// ── Componentes visuais ───────────────────────────────────────
function BarraGraos({ producao, arrSacas, barterSacas, fixadoSacas, dividaSacas }: {
  producao: number; arrSacas: number; barterSacas: number; fixadoSacas: number; dividaSacas: number;
}) {
  if (producao <= 0) return <span style={{ fontSize: 11, color: "var(--text-muted)" }}>Sem produção projetada</span>;
  const livre = Math.max(0, producao - arrSacas - barterSacas - fixadoSacas);
  const p = (v: number) => Math.max(0, Math.min(100, (v / producao) * 100));
  return (
    <div>
      {/* Barra de comprometimento físico */}
      <div style={{ display: "flex", height: 14, borderRadius: 7, overflow: "hidden", gap: 1, background: "var(--bg-tag)" }}>
        {arrSacas    > 0 && <div style={{ width: `${p(arrSacas)}%`,    background: "#E24B4A" }} title={`Arrendamento: ${fmtN(arrSacas, 0)} sc`} />}
        {barterSacas > 0 && <div style={{ width: `${p(barterSacas)}%`, background: "#EF9F27" }} title={`Barter: ${fmtN(barterSacas, 0)} sc`} />}
        {fixadoSacas > 0 && <div style={{ width: `${p(fixadoSacas)}%`, background: "#444444" }} title={`Fixado: ${fmtN(fixadoSacas, 0)} sc`} />}
        {livre       > 0 && <div style={{ width: `${p(livre)}%`,       background: "#16A34A" }} title={`Livre: ${fmtN(livre, 0)} sc`} />}
      </div>
      {/* Barra de dívida sobreposta (indicador separado) */}
      {dividaSacas > 0 && (
        <div style={{ marginTop: 4, display: "flex", height: 6, borderRadius: 4, overflow: "hidden", gap: 1, background: "#F3EBF8" }}>
          <div style={{ width: `${p(Math.min(dividaSacas, producao))}%`, background: "#9B59B6" }} title={`Sacas para quitar dívidas: ${fmtN(dividaSacas, 0)} sc`} />
        </div>
      )}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 8 }}>
        {[
          { label: "Arrendamento (físico)", v: arrSacas,    bg: "#E24B4A" },
          { label: "Barter (físico)",       v: barterSacas, bg: "#EF9F27" },
          { label: "Fixado (contratos)",    v: fixadoSacas, bg: "#444444" },
          { label: "Livre",                 v: livre,        bg: "#16A34A" },
        ].filter(x => x.v > 0).map(x => (
          <span key={x.label} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "var(--text-2)" }}>
            <span style={{ width: 8, height: 8, borderRadius: 2, background: x.bg, display: "inline-block" }} />
            {x.label}: <strong>{fmtN(x.v, 0)} sc</strong>
          </span>
        ))}
        {dividaSacas > 0 && (
          <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "var(--text-2)" }}>
            <span style={{ width: 8, height: 6, borderRadius: 2, background: "#9B59B6", display: "inline-block" }} />
            Dívidas → <strong style={{ color: "#9B59B6" }}>{fmtN(dividaSacas, 0)} sc equiv.</strong>
            <span style={{ fontSize: 10, color: "var(--text-3)" }}>(barra inferior)</span>
          </span>
        )}
      </div>
    </div>
  );
}

function Semaforo({ saude }: { saude: "verde" | "amarelo" | "vermelho" }) {
  const map = {
    verde:    { bg: "#ECFDF5", color: "#14532D", label: "Saudável"  },
    amarelo:  { bg: "#FBF3E0", color: "#7A5A12", label: "Atenção"   },
    vermelho: { bg: "#FCEBEB", color: "#791F1F", label: "Crítico"   },
  };
  const s = map[saude];
  return <span style={{ background: s.bg, color: s.color, borderRadius: 5, padding: "2px 8px", fontSize: 11, fontWeight: 600 }}>{s.label}</span>;
}

function BarraHorizontal({ value, max, color, label, sub }: { value: number; max: number; color: string; label: string; sub?: string }) {
  const w = pct(value, max);
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 3 }}>
        <span style={{ fontSize: 12, color: "#333", fontWeight: 500 }}>{label}</span>
        <span style={{ fontSize: 12, fontWeight: 700, color }}>{sub ?? fmtR(value)}</span>
      </div>
      <div style={{ height: 8, borderRadius: 4, background: "var(--bg-tag)", overflow: "hidden" }}>
        <div style={{ width: `${w}%`, height: "100%", background: color, borderRadius: 4, transition: "width 0.4s" }} />
      </div>
    </div>
  );
}

type Aba = "painel" | "producao" | "custos" | "comercializacao" | "financeiro" | "sensibilidade" | "cambio" | "terceiros" | "evolucao" | "capacidade" | "controller" | "hedge" | "auditoria_classif" | "auditoria_safra";

// ── Controller: constantes ────────────────────────────────────
type Severidade = ControllerAlerta["severidade"];
type Categoria  = ControllerAlerta["categoria"];
const SEV_COR: Record<Severidade, string>   = { critico: "#E24B4A", alto: "#EF9F27", medio: "#444444", baixo: "var(--text-3)" };
const SEV_BG:  Record<Severidade, string>   = { critico: "#FEF2F2", alto: "#FFF7ED", medio: "#F2F2F2", baixo: "#F9FAFB" };
const SEV_LABEL: Record<Severidade, string> = { critico: "Crítico", alto: "Alto", medio: "Médio", baixo: "Baixo" };
const CAT_ICONE: Record<Categoria,  string> = { Fiscal: "📄", Financeiro: "💰", Contratos: "📋", Lavoura: "🌱", Cadastros: "🗂️", Estoque: "📦", Arrendamentos: "🏡" };

// ── Componente principal ──────────────────────────────────────
export default function BI() {
  const { fazendaId, fazendaIds, contaId, userRole, logoCliente, podeAcessarPlano, modulosCarregados } = useAuth();
  const router = useRouter();

  const [fazenda,     setFazenda]     = useState<Fazenda | null>(null);
  const [anosSafra,   setAnosSafra]   = useState<AnoSafra[]>([]);
  const cargaSeq = useRef(0);
  const [ciclos,      setCiclos]      = useState<Ciclo[]>([]);
  const [plantios,    setPlantios]    = useState<Plantio[]>([]);
  const [colheitas,   setColheitas]   = useState<Colheita[]>([]);
  const [arrPags,     setArrPags]     = useState<ArrPag[]>([]);
  const [arrBase,     setArrBase]     = useState<ArrBase[]>([]);
  const [cctGrains,   setCctGrains]   = useState<CctGrain[]>([]);
  const [lancamentos,   setLancamentos]   = useState<Lancamento[]>([]);
  const [contratos,     setContratos]     = useState<Contrato[]>([]);
  const [itensUsd,      setItensUsd]      = useState<ItemContratoUsd[]>([]);
  const [cessaoDebitos, setCessaoDebitos] = useState<CessaoDebito[]>([]);
  const [precos,      setPrecos]      = useState<PrecosData | null>(null);
  const [culturasBi,  setCulturasBi]  = useState<CulturaBI[]>([]);

  const [loading,     setLoading]     = useState(true);
  const [aba,         setAba]         = useState<Aba>("painel");

  // ── Controller state ─────────────────────────────────────────
  const [alertas,           setAlertas]           = useState<ControllerAlerta[]>([]);
  const [alertasLoading,    setAlertasLoading]    = useState(false);
  const [executandoChecks,  setExecutandoChecks]  = useState(false);
  const [checkMsg,          setCheckMsg]          = useState("");
  const [filtroSev,         setFiltroSev]         = useState<Severidade | "todos">("todos");
  const [filtroCatCtrl,     setFiltroCatCtrl]     = useState<Categoria | "todos">("todos");
  const [mostrarResolvidos, setMostrarResolvidos] = useState(false);

  // ── Filtros ──────────────────────────────────────────────────
  const [filtroAnoSafraId, setFiltroAnoSafraId] = useState("");
  const [filtroCicloIds,   setFiltroCicloIds]   = useState<Set<string>>(new Set());
  const [commodity,        setCommodity]         = useState<"Soja" | "Milho" | "Algodão">("Soja");
  // Câmbio/USD: filtro por ano civil independente do filtro de safra
  const [filtroCambioAno,  setFiltroCambioAno]  = useState<string>(String(new Date().getFullYear()));

  // ── Comercialização — filtros e compradores expandidos ──────
  const [biComCultura, setBiComCultura] = useState("");
  const [comprExpand, setComprExpand] = useState<Set<string>>(new Set());

  // ── Recursos de Terceiros — filtro e drill-down ──────────────
  const [rtDrillLabel,   setRtDrillLabel]   = useState<string | null>(null);
  const [rtFiltroLabel,  setRtFiltroLabel]  = useState("todos");
  const [exportandoRT,   setExportandoRT]   = useState(false);
  const [rtLancModal,    setRtLancModal]    = useState<Lancamento | null>(null);
  const [rtContratoModal, setRtContratoModal] = useState<ContratoDetalhe | null>(null);
  const [loadingContrato,  setLoadingContrato]  = useState(false);
  const [custoGrupoAtivo, setCustoGrupoAtivo] = useState<string | null>(null);
  const [custoPorTalhao, setCustoPorTalhao]   = useState(false);
  const [opsLoaded,      setOpsLoaded]        = useState(false);
  const [opsLoading,     setOpsLoading]       = useState(false);
  const [talhoes,        setTalhoes]          = useState<BiTalhao[]>([]);
  const [pulvOps,        setPulvOps]          = useState<BiPulvOp[]>([]);
  const [pulvItens,      setPulvItens]        = useState<BiPulvItem[]>([]);
  const [adubOps,        setAdubOps]          = useState<BiAdubOp[]>([]);
  const [adubItens,      setAdubItens]        = useState<BiAdubItem[]>([]);
  const [csOps,          setCsOps]            = useState<BiCSoloOp[]>([]);
  const [csItens,        setCsItens]          = useState<BiCSoloItem[]>([]);
  const [plantiosFull,   setPlantiosFull]     = useState<BiPlantioFull[]>([]);

  // ── Evolução de Endividamento + Recursos de Terceiros (contratos formais) ─
  const [cfContratos,     setCfContratos]     = useState<CFContrato[]>([]);
  const [cfParcelas,      setCfParcelas]      = useState<CFParcela[]>([]);
  const [cfLoading,       setCfLoading]       = useState(false);
  const [cfGruposFiltro,  setCfGruposFiltro]  = useState<Set<GrupoKey>>(
    new Set(CF_GRUPOS.map(g => g.key) as GrupoKey[])
  );

  // ── Sensibilidade ────────────────────────────────────────────
  const [precoMask, setPrecoMask] = useState("");
  const [prodMask,  setProdMask]  = useState("");
  const [custoMask, setCustoMask] = useState("");
  const [areaStr,   setAreaStr]   = useState("");

  // ── Auditoria ────────────────────────────────────────────────
  const [auditLancs,    setAuditLancs]    = useState<Record<string, { count: number; total: number; primeiro: string; ultimo: string }>>({});
  const [auditDups,     setAuditDups]     = useState<{ contrato_id: string; descricao: string; credor: string; data_vencimento: string; categoria: string; count: number; total: number; valor_unitario: number }[]>([]);
  const [auditLoading,  setAuditLoading]  = useState(false);
  const [deletandoDup,  setDeletandoDup]  = useState(false);
  const [dupSelecionadas, setDupSelecionadas] = useState<Set<string>>(new Set());
  const [auditExpand,   setAuditExpand]   = useState<Set<string>>(new Set());
  const [auditExtraLoading, setAuditExtraLoading] = useState(false);
  const [auditVerif, setAuditVerif] = useState<import("../../lib/auditoria/bi/carregar").Verificacao[]>([]);
  const [auditVerifErro, setAuditVerifErro] = useState<string | null>(null);
  const [auditVerifEm, setAuditVerifEm] = useState<string | null>(null);

  // ── Posição Comercial (sub-aba de Produção) ───────────────────
  const [fazendas,     setFazendas]     = useState<FazendaBI[]>([]);
  const [cicloTals,    setCicloTals]    = useState<CicloTalhao[]>([]);
  const [abaProducao,  setAbaProducao]  = useState<"posicao" | "ciclos" | "colheita">("posicao");
  const [pcFazFiltro,    setPcFazFiltro]    = useState("");
  const [pcCultFiltro,   setPcCultFiltro]   = useState("");
  const [pcSort,         setPcSort]         = useState<{ col: string; dir: "asc" | "desc" }>({ col: "volPrev", dir: "desc" });
  const [modalComprHa,   setModalComprHa]   = useState(false);

  // Guard
  useEffect(() => {
    const isRaccotlo = ["raccotlo","raccotlo_gestor","raccotlo_operacional"].includes(userRole ?? "");
    if (userRole !== null && !isRaccotlo) router.push("/");
  }, [userRole, router]);

  const carregar = useCallback(async () => {
    if (!fazendaId) return;
    const seq = ++cargaSeq.current;
    setLoading(true);
    // Usa fazendaIds para cobrir todas as fazendas da conta (multi-fazenda)
    const fids = fazendaIds.length > 0 ? fazendaIds : [fazendaId];
    const [fazR, safR, cicR, plaR, colR, arrR, arrBaseR, lanR, conR, cesR, precR, fazsR, talR, cctR] = await Promise.allSettled([
      supabase.from("fazendas").select("id,nome,municipio,estado,area_total_ha,raccolto_acesso").eq("id", fazendaId).single(),
      // Safra é do cliente (conta), não da fazenda onde foi cadastrada
      listarAnosSafra(fazendaId).then(data => ({ data })),
      supabase.from("ciclos").select("id,fazenda_id,ano_safra_id,cultura,descricao,preco_esperado_sc,produtividade_esperada_sc_ha,area_plantada_ha,produto_agricola_id").in("fazenda_id", fids),
      supabase.from("plantios").select("id,fazenda_id,ciclo_id,area_ha,produtividade_esperada").in("fazenda_id", fids).eq("status_campo", "aprovado"),
      // sacas_liquidas/peso_liquido_kg não existem em colheitas: a consulta falhava calada e a produção real saía 0 (08/12/2026)
      supabase.from("colheitas").select("id,fazenda_id,ciclo_id,area_ha,sacas_liquidas:total_sacas,peso_liquido_kg:total_kg_bruto").in("fazenda_id", fids).eq("status_campo", "aprovado"),
      supabase.from("arrendamento_pagamentos").select("id,arrendamento_id,fazenda_id,ano_safra_id,sacas_previstas,commodity,status").in("fazenda_id", fids),
      supabase.from("arrendamentos").select("id,fazenda_id,produto_agricola_id,produto_agricola_id_milho").in("fazenda_id", fids),
      // Todos os lançamentos, de 1.000 em 1.000 (o banco devolve no máximo 1.000 por consulta: antes o BI via só parte deles)
      buscarPaginado((a, b) => supabase.from("lancamentos").select("id,fazenda_id,tipo,moeda,status,natureza,valor,valor_pago,contrato_id,sacas,cultura_barter,data_vencimento,data_baixa,descricao,categoria,cotacao_usd,ano_safra_id,auto,pessoas(nome)").in("fazenda_id", fids).order("id").range(a, b)).then(data => ({ data: data as unknown as Lancamento[] })),
      buscarPaginado((a, b) => supabase.from("contratos").select("id,fazenda_id,produto,quantidade_sc,entregue_sc,status,is_arrendamento,preco,moeda,safra,comprador,numero,dado_em_cessao,cessao_fornecedor_nome,cessao_data,data_pagamento,data_entrega,ciclo_id,ano_safra_id,modalidade,tipo,produtor_nome,produtor_id,produtor:produtores(nome)").in("fazenda_id", fids).order("id").range(a, b)).then(data => ({ data: data as unknown as Contrato[] })),
      supabase.from("contrato_cessao_debitos").select("id,contrato_id,lancamento_id,valor_cessao").in("fazenda_id", fids),
      fetch("/api/precos").then(r => r.json()),
      supabase.from("fazendas").select("id,nome").in("id", fids),
      supabase.from("ciclo_talhoes").select("ciclo_id,talhao_id,area_plantada_ha,talhoes(nome)").in("fazenda_id", fids),
      // Parcelas de compra terra pagas em grãos (comprometem produção)
      supabase.from("cct_pagamentos").select("id,fazenda_id,moeda_parcela,quantidade_sacas,status,ciclo_id,ano_safra_id")
        .in("fazenda_id", fids).in("moeda_parcela", ["saca_soja","saca_milho","saca_algodao"]).neq("status","pago"),
    ]);
    // Uma carga mais nova (ex.: chegou a lista completa de fazendas) já começou: descarta esta
    if (seq !== cargaSeq.current) return;
    if (fazR.status === "fulfilled" && fazR.value.data) setFazenda(fazR.value.data as Fazenda);
    if (safR.status === "fulfilled") setAnosSafra((safR.value.data ?? []) as AnoSafra[]);
    const cicData = cicR.status === "fulfilled" ? (cicR.value.data ?? []) as (Ciclo & { produto_agricola_id?: string | null })[] : [];
    const abData  = arrBaseR.status === "fulfilled" ? (arrBaseR.value.data ?? []) as ArrBase[] : [];
    // Busca nomes dos produtos agrícolas via insumos (ciclos + arrendamentos)
    const prodIdsCic = cicData.map(c => c.produto_agricola_id).filter(Boolean) as string[];
    const prodIdsArr = abData.flatMap(a => [a.produto_agricola_id, a.produto_agricola_id_milho]).filter(Boolean) as string[];
    const allProdIds = [...new Set([...prodIdsCic, ...prodIdsArr])];
    let prodNomeMap: Record<string, string> = {};
    if (allProdIds.length > 0) {
      const { data: prodData } = await supabase.from("insumos").select("id,nome").in("id", allProdIds);
      if (prodData) prodNomeMap = Object.fromEntries(prodData.map(p => [p.id, p.nome]));
    }
    if (cicR.status === "fulfilled") {
      setCiclos(cicData.map(c => ({
        ...c,
        produto_agricola_nome: c.produto_agricola_id ? (prodNomeMap[c.produto_agricola_id] ?? null) : null,
      })));
    }
    if (plaR.status === "fulfilled") setPlantios((plaR.value.data ?? []) as Plantio[]);
    if (colR.status === "fulfilled") setColheitas((colR.value.data ?? []) as Colheita[]);
    if (arrR.status === "fulfilled") setArrPags((arrR.value.data ?? []) as ArrPag[]);
    if (arrBaseR.status === "fulfilled") setArrBase(abData.map(a => ({
      ...a,
      produto_agricola_nome:       a.produto_agricola_id       ? (prodNomeMap[a.produto_agricola_id]       ?? null) : null,
      produto_agricola_nome_milho: a.produto_agricola_id_milho ? (prodNomeMap[a.produto_agricola_id_milho] ?? null) : null,
    })));
    if (lanR.status === "fulfilled") setLancamentos((lanR.value.data ?? []) as Lancamento[]);
    if (conR.status === "fulfilled") setContratos((conR.value.data ?? []) as unknown as Contrato[]);
    // Itens dos contratos em dólar (valor em US$ do item — base do saldo a entregar no Câmbio/USD)
    const idsUsd = conR.status === "fulfilled" ? ((conR.value.data ?? []) as Contrato[]).filter(c => c.moeda === "USD").map(c => c.id) : [];
    if (idsUsd.length) {
      const { data: its } = await supabase.from("contrato_itens").select("contrato_id,moeda,valor_total").in("contrato_id", idsUsd);
      if (seq === cargaSeq.current) setItensUsd((its ?? []) as ItemContratoUsd[]);
    } else setItensUsd([]);
    if (cesR.status === "fulfilled") setCessaoDebitos((cesR.value.data ?? []) as CessaoDebito[]);
    if (precR.status === "fulfilled") setPrecos(precR.value as PrecosData);
    if (fazsR.status === "fulfilled") setFazendas((fazsR.value.data ?? []) as FazendaBI[]);
    // Parcelas compra terra em grãos — sem erro fatal se coluna ainda não existir (migration pendente)
    if (cctR.status === "fulfilled") setCctGrains((cctR.value.data ?? []) as CctGrain[]);
    if (talR.status === "fulfilled") setCicloTals(((talR.value.data ?? []) as Record<string, unknown>[]).map((r) => ({
      ciclo_id: r.ciclo_id as string, talhao_id: r.talhao_id as string,
      area_plantada_ha: r.area_plantada_ha as number,
      talhao_nome: ((r.talhoes as Record<string,string> | null)?.nome) ?? "?",
    })));
    // Carrega culturas para lookup preciso de fator_conversao_kg
    supabase.from("culturas").select("id,nome,fator_conversao_kg")
      .in("fazenda_id", fids).eq("ativa", true)
      .then(({ data }) => setCulturasBi((data ?? []) as CulturaBI[]));
    setLoading(false);
  }, [fazendaId, fazendaIds]);

  useEffect(() => {
    if (["raccotlo","raccotlo_gestor","raccotlo_operacional"].includes(userRole ?? "") && fazendaId && fazendaIds.length > 0) carregar();
  }, [userRole, fazendaId, fazendaIds, carregar]);

  const carregarAlertas = useCallback(async () => {
    if (!fazendaId) return;
    setAlertasLoading(true);
    try { setAlertas(await listarAlertasController(fazendaIds.length ? fazendaIds : fazendaId)); } catch (_) { /* ignora */ }
    finally { setAlertasLoading(false); }
  }, [fazendaId, fazendaIds]);

  const carregarAuditContratos = useCallback(async (contratoIds: string[], contratos: CFContrato[]) => {
    if (!contratoIds.length) return;
    setAuditLoading(true);
    try {
      // Busca lançamentos CP vinculados E parcelas do cronograma (salvarParcelasPagamento não cria lancamento)
      const [{ data: lancData }, { data: parcData }] = await Promise.all([
        supabase
          .from("lancamentos")
          .select("id,contrato_financeiro_id,valor,data_vencimento,categoria")
          .in("contrato_financeiro_id", contratoIds)
          .eq("tipo", "pagar"),
        supabase
          .from("parcelas_pagamento")
          .select("id,contrato_id,valor_parcela,data_vencimento")
          .in("contrato_id", contratoIds),
      ]);
      const lancRows = lancData ?? [];
      const parcRows = parcData ?? [];

      // Constrói mapa por contrato_id — contabiliza parcelas_pagamento se não há lancamentos
      const map: Record<string, { count: number; total: number; primeiro: string; ultimo: string }> = {};
      // Primeiro registra os lancamentos
      for (const l of lancRows) {
        const cid = l.contrato_financeiro_id as string;
        if (!map[cid]) map[cid] = { count: 0, total: 0, primeiro: l.data_vencimento, ultimo: l.data_vencimento };
        map[cid].count++;
        map[cid].total += Number(l.valor ?? 0);
        if (l.data_vencimento < map[cid].primeiro) map[cid].primeiro = l.data_vencimento;
        if (l.data_vencimento > map[cid].ultimo)   map[cid].ultimo   = l.data_vencimento;
      }
      // Para contratos sem lancamentos, usa parcelas_pagamento como fonte
      for (const p of parcRows) {
        const cid = p.contrato_id as string;
        if (map[cid]) continue; // já tem lancamentos — não sobrescrever
        if (!map[cid]) map[cid] = { count: 0, total: 0, primeiro: p.data_vencimento, ultimo: p.data_vencimento };
        map[cid].count++;
        map[cid].total += Number(p.valor_parcela ?? 0);
        if (p.data_vencimento < map[cid].primeiro) map[cid].primeiro = p.data_vencimento;
        if (p.data_vencimento > map[cid].ultimo)   map[cid].ultimo   = p.data_vencimento;
      }
      setAuditLancs(map);

      // Detecta duplicatas apenas nos lancamentos (parcelas_pagamento não tem duplicatas por design)
      // Chave: contrato + vencimento + categoria + valor — mesmo lançamento repetido literalmente
      const dupKey = (l: { contrato_financeiro_id: string; data_vencimento: string; categoria: string; valor: number }) =>
        `${l.contrato_financeiro_id}|${l.data_vencimento}|${l.categoria}|${Number(l.valor ?? 0).toFixed(2)}`;
      const dupMap: Record<string, { count: number; total: number; valor_unitario: number }> = {};
      for (const l of lancRows) {
        const k = dupKey(l as any);
        if (!dupMap[k]) dupMap[k] = { count: 0, total: 0, valor_unitario: Number(l.valor ?? 0) };
        dupMap[k].count++;
        dupMap[k].total += Number(l.valor ?? 0);
      }
      const contrMap: Record<string, CFContrato> = Object.fromEntries(contratos.map(c => [c.id, c]));
      setAuditDups(Object.entries(dupMap)
        .filter(([, v]) => v.count > 1)
        .map(([k, v]) => {
          const [cid, dv, cat] = k.split("|");
          const c = contrMap[cid];
          return { contrato_id: cid, descricao: (c as any)?.descricao ?? cid, credor: (c as any)?.credor ?? "—", data_vencimento: dv, categoria: cat, ...v };
        })
        .sort((a, b) => b.count - a.count));
    } finally { setAuditLoading(false); }
  }, []);

  // Verificações do CLIENTE (todas as fazendas da conta), no servidor. Antes cada consulta pedia coluna que não
  // existia, o erro era engolido e tudo aparecia ✓ (achado real 23/10/2026).
  const carregarAuditExtra = useCallback(async () => {
    if (!contaId) return;
    setAuditExtraLoading(true); setAuditVerifErro(null);
    try {
      const r = await fetch("/api/bi/auditoria", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conta_id: contaId }) });
      const j = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
      if (!j.ok) { setAuditVerifErro(j.error ?? `HTTP ${r.status}`); return; }
      setAuditVerif(j.verificacoes ?? []); setAuditVerifEm(j.em ?? null);
    } catch (e) { setAuditVerifErro(e instanceof Error ? e.message : String(e)); }
    finally { setAuditExtraLoading(false); }
  }, [contaId]);

  useEffect(() => {
    if (aba === "controller" && fazendaId) carregarAlertas();
    if (aba === "controller" && contaId) carregarAuditExtra();
  }, [aba, fazendaId, contaId, carregarAlertas, carregarAuditExtra]);

  useEffect(() => {
    if (cfContratos.length > 0) carregarAuditContratos(cfContratos.map(c => c.id), cfContratos);
  }, [cfContratos, carregarAuditContratos]);

  const carregarCF = useCallback(async () => {
    if (!fazendaId) return;
    setCfLoading(true);
    try {
      const hintIds = fazendaIds && fazendaIds.length > 0 ? fazendaIds : (fazendaId ? [fazendaId] : []);
      const cs = await listarContratosFinanceirosDaConta(contaId, fazendaId, hintIds);
      const ids = cs.map(c => c.id);
      const ps: CFParcela[] = [];
      for (let i = 0; i < ids.length; i += 100) {
        const lote = ids.slice(i, i + 100);
        ps.push(...await buscarPaginado<CFParcela>((a, b) => supabase
            .from("parcelas_pagamento")
            .select("id,contrato_id,num_parcela,data_vencimento,amortizacao,juros,despesas_acessorios,valor_parcela,saldo_devedor,status")
            .in("contrato_id", lote).order("id").range(a, b)));
      }
      setCfContratos(cs as unknown as CFContrato[]);
      // Contrato refinanciado: o que ainda não foi pago virou dívida da cédula nova — fica só o histórico pago
      const refinanciados = new Set(cs.filter(c => c.status === "refinanciado").map(c => c.id));
      setCfParcelas(((ps ?? []) as CFParcela[]).filter(p => !refinanciados.has(p.contrato_id) || p.status === "pago"));
    } catch { /* ignora */ } finally { setCfLoading(false); }
  }, [fazendaId, contaId, (fazendaIds ?? []).join(",")]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (fazendaId && ["raccotlo","raccotlo_gestor","raccotlo_operacional"].includes(userRole ?? "")) carregarCF();
  }, [fazendaId, userRole, carregarCF]);

  useEffect(() => {
    if ((aba === "evolucao" || aba === "terceiros" || aba === "cambio" || aba === "controller") && fazendaId) carregarCF();
  }, [aba, fazendaId, carregarCF]);

  const carregarOps = useCallback(async () => {
    if (!fazendaId) return;
    setOpsLoading(true);
    const [talR, pulvOpR, pulvItR, adubOpR, adubItR, csOpR, csItR, plFulR] = await Promise.allSettled([
      supabase.from("talhoes").select("id,nome").in("fazenda_id", fazendaIds),
      supabase.from("pulverizacoes").select("id,ciclo_id,talhao_id,area_ha").in("fazenda_id", fazendaIds).eq("status_campo", "aprovado"),
      supabase.from("pulverizacao_itens").select("id,pulverizacao_id,nome_produto,dose_ha,unidade,total_consumido,valor_unitario,custo_ha,custo_total").in("fazenda_id", fazendaIds),
      supabase.from("adubacoes_base").select("id,ciclo_id,talhao_id,area_ha").in("fazenda_id", fazendaIds).eq("status_campo", "aprovado"),
      supabase.from("adubacoes_base_itens").select("id,adubacao_id,produto_nome,dose_kg_ha,quantidade_kg,valor_unitario,custo_total").in("fazenda_id", fazendaIds),
      supabase.from("correcoes_solo").select("id,ciclo_id,talhao_id,area_ha").in("fazenda_id", fazendaIds).eq("status_campo", "aprovado"),
      supabase.from("correcoes_solo_itens").select("id,correcao_id,produto_nome,dose_ton_ha,quantidade_ton,valor_unitario,custo_total").in("fazenda_id", fazendaIds),
      supabase.from("plantios").select("id,ciclo_id,talhao_id,variedade,area_ha,dose_kg_ha,quantidade_kg,custo_sementes").in("fazenda_id", fazendaIds).eq("status_campo", "aprovado"),
    ]);
    if (talR.status    === "fulfilled") setTalhoes((talR.value.data ?? []) as BiTalhao[]);
    if (pulvOpR.status === "fulfilled") setPulvOps((pulvOpR.value.data ?? []) as BiPulvOp[]);
    if (pulvItR.status === "fulfilled") setPulvItens((pulvItR.value.data ?? []) as BiPulvItem[]);
    if (adubOpR.status === "fulfilled") setAdubOps((adubOpR.value.data ?? []) as BiAdubOp[]);
    if (adubItR.status === "fulfilled") setAdubItens((adubItR.value.data ?? []) as BiAdubItem[]);
    if (csOpR.status   === "fulfilled") setCsOps((csOpR.value.data ?? []) as BiCSoloOp[]);
    if (csItR.status   === "fulfilled") setCsItens((csItR.value.data ?? []) as BiCSoloItem[]);
    if (plFulR.status  === "fulfilled") setPlantiosFull((plFulR.value.data ?? []) as BiPlantioFull[]);
    setOpsLoaded(true);
    setOpsLoading(false);
  }, [fazendaId, fazendaIds]);

  useEffect(() => {
    if (aba === "custos" && fazendaId && !opsLoaded && !opsLoading) carregarOps();
  }, [aba, fazendaId, opsLoaded, opsLoading, carregarOps]);

  async function executarVerificacoes() {
    if (!fazendaId) return;
    setExecutandoChecks(true);
    setCheckMsg("Executando verificações…");
    try {
      await rodarChecksController(fazendaId);
      await carregarAlertas();
      setCheckMsg("Verificações concluídas.");
      setTimeout(() => setCheckMsg(""), 3000);
    } catch (e: unknown) {
      setCheckMsg("Erro: " + (e instanceof Error ? e.message : String(e)));
    } finally { setExecutandoChecks(false); }
  }

  async function ackAlerta(id: string) {
    await reconhecerAlerta(id, "sistema");
    setAlertas(prev => prev.map(a => a.id === id ? { ...a, acknowledged_at: new Date().toISOString(), acknowledged_by: "sistema" } : a));
  }

  async function fecharAlerta(id: string) {
    await resolverAlerta(id);
    setAlertas(prev => prev.filter(a => a.id !== id));
  }

  // useEffect de inicialização das máscaras da Sensibilidade — DEVE ficar antes dos early returns
  useEffect(() => {
    if (!loading && precoMask === "") {
      const precoBrlSojaLocal = precos?.soja?.brl ?? 128;
      const sojaPs  = plantios.filter(p => { const c = ciclos.find(x => x.id === p.ciclo_id); return c && c.cultura.toLowerCase().includes("soja"); });
      const areaS   = sojaPs.reduce((s, p) => s + (p.area_ha || 0), 0);
      const prodS   = sojaPs.reduce((s, p) => s + (p.area_ha || 0) * (p.produtividade_esperada || 0), 0);
      const prodRef = areaS > 0 ? prodS / areaS : 60;
      const cpTotal = lancamentos.filter(l => l.tipo === "pagar" && l.status !== "baixado").reduce((s, l) => s + l.valor, 0);
      const custoRef = cpTotal > 0 && (fazenda?.area_total_ha ?? 0) > 0 ? cpTotal / (fazenda!.area_total_ha!) : 4800;
      const areaRef  = fazenda?.area_total_ha ?? 1000;
      setPrecoMask(aplicarMascara(String(Math.round(precoBrlSojaLocal * 100))));
      setProdMask(aplicarMascara(String(Math.round(prodRef * 100))));
      setCustoMask(aplicarMascara(String(Math.round(custoRef * 100))));
      setAreaStr(String(Math.round(areaRef)));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  // ── Guard visual ──────────────────────────────────────────────
  const isRaccotloUser = ["raccotlo","raccotlo_gestor","raccotlo_operacional"].includes(userRole ?? "");
  if (userRole === null || !isRaccotloUser) {
    return (
      <div data-arato-page="true" style={{ minHeight: "100vh", background: "var(--bg-page)" }}>
        <TopNav />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh" }}>
          <div style={{ textAlign: "center", color: "var(--text-3)", fontSize: 14 }}>Verificando acesso…</div>
        </div>
      </div>
    );
  }
  if (!loading && fazenda && fazenda.raccolto_acesso === false) {
    return (
      <div data-arato-statistic="display" data-arato-page="true" style={{ minHeight: "100vh", background: "var(--bg-page)" }}>
        <TopNav />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh" }}>
          <div style={{ textAlign: "center", maxWidth: 420 }}>
            <div style={{ fontSize: 40, marginBottom: 14 }}>🔒</div>
            <div style={{ fontSize: 16, fontWeight: 700, color: "var(--text-1)", marginBottom: 8 }}>Acesso não autorizado</div>
            <div style={{ fontSize: 13, color: "var(--text-2)", lineHeight: 1.6 }}>
              O cliente ainda não ativou o acesso Raccolto.<br />
              Solicite: <strong>Configurações → Usuários → Ativar Usuário Raccolto</strong>.
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Filtros derivados ──────────────────────────────────────────
  function toggleCiclo(id: string) {
    setFiltroCicloIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }
  function handleAnoSafraChange(id: string) {
    setFiltroAnoSafraId(id);
    setFiltroCicloIds(new Set());
  }

  // Mapa de culturas para lookup preciso de unidade/fator (evita string matching)
  const cultMap: CulturaMap = new Map(culturasBi.map(c => [c.nome, c]));

  const ciclosPorAnoSafra = filtroAnoSafraId
    ? ciclos.filter(c => c.ano_safra_id === filtroAnoSafraId)
    : ciclos;
  const ciclosFiltrados = filtroCicloIds.size > 0
    ? ciclosPorAnoSafra.filter(c => filtroCicloIds.has(c.id))
    : ciclosPorAnoSafra;
  const cicloIdsSet = new Set(ciclosFiltrados.map(c => c.id));
  const anoSafraIdsFiltSet = new Set(ciclosFiltrados.map(c => c.ano_safra_id));

  const plantiosFiltrados  = plantios.filter(p => cicloIdsSet.has(p.ciclo_id));
  const colheitasFiltradas = colheitas.filter(c => cicloIdsSet.has(c.ciclo_id));
  const lancamentosFiltrados = filtroAnoSafraId
    ? lancamentos.filter(l => !l.ano_safra_id || l.ano_safra_id === filtroAnoSafraId)
    : lancamentos;

  const safrasUnicas = Array.from(new Map(anosSafra.map(a => [a.descricao, a])).values())
    .sort((a, b) => b.descricao.localeCompare(a.descricao));

  // ── Métricas por ciclo ─────────────────────────────────────────
  function calcCicloMetrics(cicloId: string) {
    const cicloBase = ciclos.find(c => c.id === cicloId);
    const pls = plantios.filter(p => p.ciclo_id === cicloId);
    const area = pls.length > 0
      ? pls.reduce((s, p) => s + (p.area_ha || 0), 0)
      : (cicloBase?.area_plantada_ha ?? 0);
    const prodEsperada = pls.length > 0
      ? pls.reduce((s, p) => s + (p.area_ha || 0) * (p.produtividade_esperada || 0), 0)
      : area * (cicloBase?.produtividade_esperada_sc_ha ?? 0);
    const scHaEsperado = area > 0 ? prodEsperada / area : (cicloBase?.produtividade_esperada_sc_ha ?? 0);

    const cols = colheitas.filter(c => c.ciclo_id === cicloId);
    const sacasReais = cols.reduce((s, c) => s + (c.sacas_liquidas ?? (c.peso_liquido_kg ?? 0) / 60), 0);
    const areaColhida = cols.reduce((s, c) => s + (c.area_ha ?? 0), 0);
    const scHaReal = areaColhida > 0 ? sacasReais / areaColhida : 0;

    return { area, prodEsperada, scHaEsperado, sacasReais, areaColhida, scHaReal };
  }

  // ── Custos agregados ───────────────────────────────────────────
  const cpFiltrados = lancamentosFiltrados.filter(l => l.tipo === "pagar" && l.status !== "baixado");
  const totalCustos = cpFiltrados.reduce((s, l) => s + l.valor, 0);
  const areaFiltrada = plantiosFiltrados.length > 0
    ? plantiosFiltrados.reduce((s, p) => s + (p.area_ha || 0), 0)
    : ciclosFiltrados.reduce((s, c) => s + (c.area_plantada_ha ?? 0), 0);
  const custoHaEstimado = areaFiltrada > 0 ? totalCustos / areaFiltrada : 0;

  const custosPorGrupo: Record<string, number> = {};
  for (const g of GRUPOS_CUSTO) custosPorGrupo[g] = 0;
  for (const l of cpFiltrados) {
    const g = grupoCategoria(l.categoria);
    custosPorGrupo[g] = (custosPorGrupo[g] ?? 0) + l.valor;
  }

  // ── KPIs financeiros (lançamentos filtrados pelo ano safra selecionado) ─
  const hj  = hoje();
  const d30 = dias(30);
  const d60 = dias(60);
  const d90 = dias(90);

  const cpVencidas  = lancamentosFiltrados.filter(l => l.tipo === "pagar"   && l.status !== "baixado" && l.data_vencimento < hj).reduce((s, l) => s + l.valor, 0);
  const cpA30       = lancamentosFiltrados.filter(l => l.tipo === "pagar"   && l.status !== "baixado" && l.data_vencimento >= hj && l.data_vencimento <= d30).reduce((s, l) => s + l.valor, 0);
  const crA30       = lancamentosFiltrados.filter(l => l.tipo === "receber" && l.status !== "baixado" && l.data_vencimento >= hj && l.data_vencimento <= d30).reduce((s, l) => s + l.valor, 0);
  const totalCP     = lancamentosFiltrados.filter(l => l.tipo === "pagar"   && l.status !== "baixado").reduce((s, l) => s + l.valor, 0);
  const totalCR     = lancamentosFiltrados.filter(l => l.tipo === "receber" && l.status !== "baixado").reduce((s, l) => s + l.valor, 0);
  const saldoLiq    = totalCR - totalCP;

  // Saúde geral
  let saudeGeral: "verde" | "amarelo" | "vermelho" = "verde";
  if (cpVencidas > 0 && cpVencidas > totalCR * 0.3) saudeGeral = "vermelho";
  else if (cpVencidas > 0 || saldoLiq < 0) saudeGeral = "amarelo";

  // ── Posição de grãos (usa filtro de ciclos) ──────────────────
  function calcPosicao(comm: string) {
    // Match by keyword: "Soja Convencional" → "Soja", "Milho Safrinha" → "Milho"
    const prodMatchesComm = (produto: string) => {
      const n = produto.toLowerCase();
      if (comm === "Soja")    return n.includes("soja");
      if (comm === "Milho")   return n.includes("milho");
      if (comm === "Algodão") return n.includes("algodã") || n.includes("algodao");
      return produto === comm;
    };
    const cIds = new Set(
      ciclosFiltrados.filter(c => culturaToCommodity(c.cultura) === comm).map(c => c.id)
    );
    const producao = plantios
      .filter(p => cIds.has(p.ciclo_id))
      .reduce((s, p) => s + (p.area_ha || 0) * (p.produtividade_esperada || 0), 0);
    const arrSacas = arrPags
      .filter(p => p.status !== "pago" && p.status !== "cancelado" && p.commodity === comm &&
        (anoSafraIdsFiltSet.size === 0 || anoSafraIdsFiltSet.has(p.ano_safra_id)))
      .reduce((s, p) => s + (p.sacas_previstas || 0), 0);
    const barterSacas = lancamentos
      .filter(l => l.moeda === "barter" && l.cultura_barter === comm && l.status !== "baixado")
      .reduce((s, l) => s + (l.sacas || 0), 0);
    const fixadoSacas = contratos
      .filter(c => !c.is_arrendamento && prodMatchesComm(c.produto) && c.status !== "cancelado" &&
        (anoSafraIdsFiltSet.size === 0 || !c.ano_safra_id || anoSafraIdsFiltSet.has(c.ano_safra_id)))
      .reduce((s, c) => s + (c.quantidade_sc || 0), 0);
    const ciclosComm = ciclosFiltrados.filter(c => culturaToCommodity(c.cultura) === comm && (c as any).preco_esperado_sc);
    const precoCiclo = ciclosComm.length > 0
      ? ciclosComm.reduce((s: number, c: any) => s + (c.preco_esperado_sc as number), 0) / ciclosComm.length
      : 0;
    const precoBrl = precoCiclo > 0 ? precoCiclo
                   : comm === "Soja"  ? (precos?.soja?.brl ?? 0)
                   : comm === "Milho" ? (precos?.milho?.brl ?? 0)
                   : (precos?.algodao?.brl ?? 0);
    const dividaBrl     = lancamentos.filter(l => l.tipo === "pagar" && l.moeda === "BRL" && l.status !== "baixado").reduce((s, l) => s + l.valor, 0);
    const dividaUsdBrl  = lancamentos.filter(l => l.tipo === "pagar" && l.moeda === "USD" && l.status !== "baixado").reduce((s, l) => s + l.valor * (l.cotacao_usd ?? 5.1), 0);
    const dividaSacas   = precoBrl > 0 ? (dividaBrl + dividaUsdBrl) / precoBrl : 0;
    // comprPct = apenas comprometimento físico (arrendamento + barter + contratos fixados)
    const comprFisico   = arrSacas + barterSacas + fixadoSacas;
    const comprPct      = producao > 0 ? Math.min(100, (comprFisico / producao) * 100) : 0;
    // comprPctTotal inclui dívida convertida — usado para alertas de risco
    const comprPctTotal = producao > 0 ? Math.min(100, ((comprFisico + dividaSacas) / producao) * 100) : 0;
    return { producao, arrSacas, barterSacas, fixadoSacas, dividaSacas, comprPct, comprPctTotal, precoBrl };
  }

  // ── Produção total filtrada ───────────────────────────────────
  const prodTotalEsperada = plantiosFiltrados.reduce((s, p) => s + (p.area_ha || 0) * (p.produtividade_esperada || 0), 0);
  const sacasTotaisReais  = colheitasFiltradas.reduce((s, c) => s + (c.sacas_liquidas ?? (c.peso_liquido_kg ?? 0) / 60), 0);

  // ── Diagnóstico automático ────────────────────────────────────
  const diagnostico: { tipo: "ok" | "warn" | "crit"; msg: string }[] = [];
  if (cpVencidas > 0)
    diagnostico.push({ tipo: "crit", msg: `${fmtR(cpVencidas)} em CP vencidas — regularize imediatamente` });
  if (saldoLiq < 0)
    diagnostico.push({ tipo: "crit", msg: `Saldo líquido negativo: ${fmtR(Math.abs(saldoLiq))} a descoberto` });
  else if (saldoLiq < totalCP * 0.1 && totalCP > 0)
    diagnostico.push({ tipo: "warn", msg: `Saldo apertado: ${fmtR(saldoLiq)} vs ${fmtR(totalCP)} em CP pendentes` });

  const posSoja = calcPosicao("Soja");
  if (posSoja.producao > 0) {
    if (posSoja.comprPct > 95)          diagnostico.push({ tipo: "crit", msg: `Soja ${fmtN(posSoja.comprPct, 0)}% comprometida fisicamente — risco real de déficit` });
    else if (posSoja.comprPctTotal > 90) diagnostico.push({ tipo: "crit", msg: `Soja: dívidas + compromissos = ${fmtN(posSoja.comprPctTotal, 0)}% da produção — liquidez crítica` });
    else if (posSoja.comprPct > 70)     diagnostico.push({ tipo: "warn", msg: `Soja ${fmtN(posSoja.comprPct, 0)}% comprometida — acompanhar posição de fixação` });
    else if (posSoja.comprPct < 25)     diagnostico.push({ tipo: "warn", msg: `Soja apenas ${fmtN(posSoja.comprPct, 0)}% comprometida fisicamente — considerar fixação de mais volume` });
    else                                 diagnostico.push({ tipo: "ok",   msg: `Posição de soja equilibrada: ${fmtN(posSoja.comprPct, 0)}% comprometido (${fmtN(posSoja.comprPctTotal, 0)}% c/ dívidas)` });
  }

  if (custoHaEstimado > 0 && areaFiltrada > 0) {
    const bench = 5800;
    const diff  = custoHaEstimado - bench;
    if (diff > 1200)      diagnostico.push({ tipo: "crit", msg: `Custo/ha ${fmtR(custoHaEstimado)} está ${fmtR(diff)} acima do benchmark MT (${fmtR(bench)})` });
    else if (diff > 400)  diagnostico.push({ tipo: "warn", msg: `Custo/ha ${fmtR(custoHaEstimado)} ligeiramente acima do benchmark MT (${fmtR(bench)})` });
    else                  diagnostico.push({ tipo: "ok",   msg: `Custo/ha ${fmtR(custoHaEstimado)} dentro do padrão MT (benchmark: ${fmtR(bench)})` });
  }

  ciclosFiltrados.forEach(ciclo => {
    const m = calcCicloMetrics(ciclo.id);
    if (m.area === 0) return;
    const comm = culturaToCommodity(ciclo.cultura);
    const benchScHa = getBenchmark(comm)?.sc_ha ?? 62;
    if (m.scHaEsperado > 0 && m.scHaEsperado < benchScHa * 0.85)
      diagnostico.push({ tipo: "warn", msg: `${ciclo.descricao}: produtividade esperada ${fmtN(m.scHaEsperado, 1)} sc/ha abaixo da média MT (${benchScHa})` });
  });

  if (diagnostico.length === 0)
    diagnostico.push({ tipo: "ok", msg: "Todos os indicadores dentro dos parâmetros normais" });

  // ── Sensibilidade — derivados ─────────────────────────────────
  const precoBrlSoja  = precos?.soja?.brl ?? 128;
  const sojaPlantios  = plantios.filter(p => { const c = ciclos.find(x => x.id === p.ciclo_id); return c && c.cultura.toLowerCase().includes("soja"); });
  const areaSojaTotal = sojaPlantios.reduce((s, p) => s + (p.area_ha || 0), 0);
  const prodSojaTotal = sojaPlantios.reduce((s, p) => s + (p.area_ha || 0) * (p.produtividade_esperada || 0), 0);
  const prodBaseRef   = areaSojaTotal > 0 ? prodSojaTotal / areaSojaTotal : 60;
  const custoHaRef    = totalCP > 0 && (fazenda?.area_total_ha ?? 0) > 0 ? totalCP / (fazenda!.area_total_ha!) : 4800;
  const areaRef       = fazenda?.area_total_ha ?? 1000;

  // ── Recursos de Terceiros ─────────────────────────────────────
  const RT_TERMOS = ["cpr","empréstimo","emprestimo","custeio","egf","pronaf","financiamento","crédito rural","credito rural","custeio agricola","bco brasil","banco do brasil","sicoob","cresol","rabobank","financ","consórcio","consorcio","compra terra","compra de terra","compra imóvel","compra imovel","compra de imóvel","compra de imovel"];
  const JUROS_TERMOS = ["juro","encargo financ","iof","mora "];

  const textoLanc = (l: Lancamento) => ((l.categoria ?? "") + " " + l.descricao).toLowerCase();
  const isRT       = (l: Lancamento) => RT_TERMOS.some(k => textoLanc(l).includes(k));
  const isJuros    = (l: Lancamento) => JUROS_TERMOS.some(k => textoLanc(l).includes(k));
  // Captação = CR que menciona recurso de terceiro
  const isCaptacao = (l: Lancamento) => l.tipo === "receber" && isRT(l);
  // Pagamento de juros
  const isJurosPgto = (l: Lancamento) => l.tipo === "pagar" && isJuros(l);
  // Pagamento de principal = CP que menciona recurso, mas não é só juros
  const isPrincipal = (l: Lancamento) => l.tipo === "pagar" && isRT(l) && !isJurosPgto(l);

  const tipoRT = (l: Lancamento): string => {
    const s = textoLanc(l);
    if (s.includes("cpr"))                                                                  return "CPR";
    if (s.includes("custeio"))                                                              return "Custeio";
    if (s.includes("egf"))                                                                  return "EGF";
    if (s.includes("pronaf"))                                                               return "PRONAF";
    if (s.includes("emprestimo") || s.includes("empréstimo"))                              return "Empréstimo";
    if (s.includes("financiamento") || s.includes("financ"))                               return "Financiamento";
    if (s.includes("consórcio contempl") || s.includes("consorcio contempl"))              return "Consórcio Contemplado";
    if (s.includes("consórcio") || s.includes("consorcio"))                               return "Consórcio Não Contemplado";
    if (s.includes("compra terra") || s.includes("compra de terra") ||
        s.includes("compra imóvel") || s.includes("compra imovel") ||
        s.includes("compra de imóvel") || s.includes("compra de imovel"))                  return "Compra de Terra / Imóvel";
    return "Outros";
  };

  // Agrega por ano safra ou por ano calendário
  type RTAnoBucket = { label: string; captado: number; pago: number; juros: number; jurosPend: number; saldo: number; area: number };

  // ── Mapa contrato_id → tipo (para lookup nas parcelas) ──────
  const cfTipoMap = new Map<string, string>(cfContratos.map(c => [c.id, c.tipo ?? "outros"]));

  const rtPorAno = (() => {
    // Usa cfContratos + cfParcelas como fonte primária (autoridade)
    const mapa = new Map<string, RTAnoBucket>();
    const getBucket = (label: string, area = 0): RTAnoBucket => {
      if (!mapa.has(label)) mapa.set(label, { label, captado: 0, pago: 0, juros: 0, jurosPend: 0, saldo: 0, area });
      return mapa.get(label)!;
    };
    const area = fazenda?.area_total_ha ?? 0;
    for (const c of cfContratos) {
      if (c.status === "cancelado") continue;
      const ano = (c.data_contrato ?? "").slice(0, 4);
      if (!ano) continue;
      const b = getBucket(ano, area);
      const valBrl = c.moeda === "USD" ? (c.valor_total ?? 0) * (c.cotacao_usd ?? 5.0) : (c.valor_total ?? 0);
      b.captado += valBrl;
    }
    for (const p of cfParcelas) {
      const ano = p.data_vencimento.slice(0, 4);
      if (!ano) continue;
      const b = getBucket(ano);
      if (p.status === "pago") {
        b.pago  += p.amortizacao ?? 0;
        b.juros += p.juros ?? 0;
      } else {
        b.jurosPend += p.juros ?? 0;
      }
    }
    // Complementa com lançamentos RT que não vieram de CF (keyword matching)
    const cfLancDescs = new Set(cfContratos.map(c => c.descricao.toLowerCase()));
    for (const l of lancamentosFiltrados) {
      // Pula lançamentos que já estão cobertos pelos contratos CF importados
      if (l.auto) continue;
      let label: string;
      if (l.ano_safra_id) {
        const safra = anosSafra.find(a => a.id === l.ano_safra_id);
        label = safra ? safra.descricao : l.data_vencimento.slice(0, 4);
      } else {
        label = l.data_vencimento.slice(0, 4);
      }
      const b = getBucket(label, area);
      if (isCaptacao(l))          b.captado   += l.valor;
      if (isPrincipal(l) && l.status === "baixado") b.pago  += l.valor;
      if (isJurosPgto(l) && l.status === "baixado") b.juros += l.valor;
      if (isJurosPgto(l) && l.status !== "baixado") b.jurosPend += l.valor;
    }
    void cfLancDescs;
    // Recalcula saldo
    for (const b of mapa.values()) b.saldo = b.captado - b.pago;
    return Array.from(mapa.values()).sort((a, b) => b.label.localeCompare(a.label));
  })();

  // Totais globais de recursos de terceiros
  const rtTotalCaptado  = rtPorAno.reduce((s, b) => s + b.captado, 0);
  const rtTotalPago     = rtPorAno.reduce((s, b) => s + b.pago, 0);
  const rtTotalJuros    = rtPorAno.reduce((s, b) => s + b.juros, 0);
  const rtJurosPend     = rtPorAno.reduce((s, b) => s + b.jurosPend, 0);
  const rtSaldoDevedor  = rtTotalCaptado - rtTotalPago;
  const areaTotal       = fazenda?.area_total_ha ?? 0;
  const rtJurosHa       = areaTotal > 0 ? (rtTotalJuros + rtJurosPend) / areaTotal : 0;

  // Por tipo de operação — calculado dentro do IIFE do RT (veja abaixo) para respeitar o filtro de ano
  const TIPOS_RT = ["CPR", "Custeio", "EGF", "Empréstimo", "Financiamento", "PRONAF", "Consórcio Contemplado", "Consórcio Não Contemplado", "Compra de Terra / Imóvel", "Outros"];

  const precoSc  = desmascarar(precoMask) || precoBrlSoja;
  const prodHa   = desmascarar(prodMask)  || prodBaseRef;
  const custoHa  = desmascarar(custoMask) || custoHaRef;
  const areaSens = Number(areaStr) || areaRef;
  const recHa    = precoSc * prodHa;
  const marHa    = recHa - custoHa;
  const marPct   = recHa > 0 ? (marHa / recHa) * 100 : 0;
  const resTot   = marHa * areaSens;
  const pBreak   = prodHa > 0 ? custoHa / prodHa : 0;
  const qBreak   = precoSc > 0 ? custoHa / precoSc : 0;
  const sensPrecos = [precoSc*0.85, precoSc*0.92, precoSc, precoSc*1.08, precoSc*1.16].map(v => Math.round(v*100)/100);
  const sensProds  = [prodHa*0.85,  prodHa*0.92,  prodHa,  prodHa*1.08,  prodHa*1.16 ].map(v => Math.round(v*100)/100);

  // ── Contratos ativos ──────────────────────────────────────────
  const contratosAtivos = contratos.filter(c => c.status === "aberto" && !c.is_arrendamento);

  // ── Liquidez 90 dias ──────────────────────────────────────────
  const liquidez90 = [
    { label: "Vencidos",  cp: cpVencidas, cr: lancamentosFiltrados.filter(l => l.tipo === "receber" && l.status !== "baixado" && l.data_vencimento < hj).reduce((s, l) => s + l.valor, 0) },
    { label: "0–30 dias", cp: cpA30,      cr: crA30 },
    { label: "31–60 dias",cp: lancamentosFiltrados.filter(l => l.tipo === "pagar"   && l.status !== "baixado" && l.data_vencimento > d30 && l.data_vencimento <= d60).reduce((s, l) => s + l.valor, 0),
                          cr: lancamentosFiltrados.filter(l => l.tipo === "receber" && l.status !== "baixado" && l.data_vencimento > d30 && l.data_vencimento <= d60).reduce((s, l) => s + l.valor, 0) },
    { label: "61–90 dias",cp: lancamentosFiltrados.filter(l => l.tipo === "pagar"   && l.status !== "baixado" && l.data_vencimento > d60 && l.data_vencimento <= d90).reduce((s, l) => s + l.valor, 0),
                          cr: lancamentosFiltrados.filter(l => l.tipo === "receber" && l.status !== "baixado" && l.data_vencimento > d60 && l.data_vencimento <= d90).reduce((s, l) => s + l.valor, 0) },
  ];
  const maxLiq = Math.max(...liquidez90.map(l => Math.max(l.cp, l.cr)), 1);

  // ── Abas ──────────────────────────────────────────────────────
  const alertasCount = lancamentosFiltrados.filter(l => l.tipo === "pagar" && l.status !== "baixado" && l.data_vencimento < hj).length;
  // Datas em que sai mais dólar do que entra (mesma regra da aba Câmbio / USD, todos os anos)
  const usdDescasados = datasDescasadas(movimentosUsd({ titulos: lancamentos, contratos, itens: itensUsd, cfContratos, cfParcelas, hoje: hojeLocal() })).length;

  const cessoesPendentes = contratos.filter(c => c.dado_em_cessao && c.status !== "cancelado").length;

  const alertasAtivos = alertas.filter(a => !a.resolved_at).length;
  const alertasCriticos = alertas.filter(a => a.severidade === "critico" && !a.resolved_at).length;

  const ABAS: { key: Aba; label: string; badge?: number }[] = [
    { key: "painel",          label: "Painel Executivo" },
    { key: "producao",        label: "Produção" },
    { key: "custos",          label: "Custos & Insumos" },
    { key: "comercializacao", label: "Comercialização" },
    { key: "financeiro",      label: "Financeiro", badge: alertasCount },
    { key: "cambio",          label: "Câmbio / USD", badge: usdDescasados > 0 ? usdDescasados : undefined },
    { key: "terceiros",       label: "Recursos de Terceiros" },
    { key: "evolucao",        label: "Evolução de Endividamento" },
    { key: "capacidade",      label: "Capacidade de Pagamento" },
    { key: "sensibilidade",   label: "Sensibilidade" },
    { key: "controller",      label: "Auditoria", badge: alertasCriticos > 0 ? alertasCriticos : (alertasAtivos > 0 ? alertasAtivos : undefined) },
    { key: "hedge",           label: "Proteção de Margem" },
    { key: "auditoria_classif", label: "Auditoria de Classificação" },
    { key: "auditoria_safra",   label: "Auditoria Safra / Ciclo" },
  ];

  const inputSt: React.CSSProperties = { width: "100%", padding: "8px 10px", border: "0.5px solid var(--border-table)", borderRadius: 8, fontSize: 13, color: "var(--text-1)", background: "var(--bg-card)", boxSizing: "border-box", outline: "none" };
  const labelSt: React.CSSProperties = { fontSize: 11, color: "var(--text-2)", marginBottom: 4, display: "block" };

  async function abrirContratoRT(l: Lancamento) {
    setLoadingContrato(true);
    setRtLancModal(null);
    try {
      const nomeContrato = l.descricao.split(" — ")[0].trim();
      const { data: contratos } = await supabase
        .from("contratos_financeiros")
        .select("*")
        .eq("fazenda_id", l.fazenda_id ?? fazendaId!)
        .ilike("descricao", nomeContrato);
      if (!contratos || contratos.length === 0) { setRtLancModal(l); return; }

      const c = contratos[0] as Record<string, unknown>;
      const cId = c.id as string;

      const [{ data: parcsRaw }, { data: garsRaw }, { data: prodRaw }] = await Promise.all([
        supabase.from("parcelas_pagamento").select("*").eq("contrato_id", cId).order("num_parcela"),
        supabase.from("garantias_contrato").select("*").eq("contrato_id", cId),
        (c.produtor_id ? supabase.from("produtores").select("id,nome").eq("id", c.produtor_id as string).single() : Promise.resolve({ data: null })),
      ]);

      setRtContratoModal({
        id: cId,
        descricao: (c.descricao ?? c.numero_contrato ?? "") as string,
        credor: (c.credor ?? "") as string,
        numero_documento: (c.numero_contrato ?? c.numero_documento) as string | undefined,
        tipo: (c.tipo ?? "") as string,
        moeda: (c.moeda ?? "BRL") as string,
        taxa_juros_aa: c.taxa_juros_aa as number | undefined,
        linha_credito: (c.linha_credito ?? "") as string | undefined,
        data_contrato: (c.data_contrato ?? "") as string,
        periodicidade_meses: c.periodicidade_meses as number | undefined,
        valor_financiado: (c.valor_total ?? c.valor_financiado ?? 0) as number,
        valor_cotacao: (c.cotacao_usd ?? c.valor_cotacao) as number | undefined,
        produtorNome: (prodRaw as {nome?: string} | null)?.nome,
        parcelas: (parcsRaw ?? []) as ParcelaDetalhe[],
        garantias: ((garsRaw ?? []) as GarantiaDetalhe[]).map((g: GarantiaDetalhe & {valor?: number}) => ({
          ...g,
          valor_avaliacao: g.valor_avaliacao ?? (g as {valor?: number}).valor,
        })),
      });
    } catch { setRtLancModal(l); }
    finally { setLoadingContrato(false); }
  }

  if (modulosCarregados && !podeAcessarPlano("bi")) return <PlanoGate modulo="bi" />;

  // ─────────────────────────────────────────────────────────────
  return (
    <div data-arato-page="true" style={{ minHeight: "100vh", background: "#0B1E35", fontFamily: "system-ui, sans-serif" }}>
      <TopNav />

      {/* ── Cabeçalho ────────────────────────────────────────── */}
      <div style={{ background: "linear-gradient(135deg, #0B1E35 0%, #111111 100%)", padding: "20px 32px 0", borderBottom: "0.5px solid var(--border)" }}>

        {/* Linha 1: título + preços + refresh */}
        <OperationalHeading data-arato-page-heading="true" style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 14 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 3 }}>
              <h1 data-arato-h1="true" style={{ margin: 0, fontSize: 19, fontWeight: 700, color: "#fff" }}>Raccolto Intelligence</h1>
              {fazenda && <Semaforo saude={saudeGeral} />}
            </div>
            <p style={{ margin: 0, fontSize: 12, color: "rgba(255,255,255,0.5)" }}>
              {fazenda?.nome ?? "—"}{fazenda?.municipio ? ` · ${fazenda.municipio}` : ""}{fazenda?.estado ? ` / ${fazenda.estado}` : ""}{fazenda?.area_total_ha ? ` · ${fmtN(fazenda.area_total_ha, 0)} ha` : ""}
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {precos && (
              <div style={{ display: "flex", gap: 5 }}>
                {[
                  { label: "Soja",  v: precos.soja?.brl  ?? 0, var: precos.soja?.variacao  ?? 0 },
                  { label: "Milho", v: precos.milho?.brl ?? 0, var: precos.milho?.variacao ?? 0 },
                  { label: "USD",   v: precos.usdBrl ?? 0,     var: 0                           },
                ].map(p => (
                  <div key={p.label} style={{ background: "var(--border)", borderRadius: 7, padding: "5px 9px", textAlign: "center", minWidth: 66 }}>
                    <div style={{ fontSize: 9, color: "rgba(255,255,255,0.45)", marginBottom: 1 }}>{p.label}</div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "#fff" }}>R$ {fmtN(p.v, 2)}</div>
                    {p.var !== 0 && <div style={{ fontSize: 9, color: p.var > 0 ? "#4ADE80" : "#F87171" }}>{p.var > 0 ? "+" : ""}{fmtN(p.var, 1)}%</div>}
                  </div>
                ))}
              </div>
            )}
            <OperationalButton data-arato-button="secondary"
              onClick={() => { setCfContratos([]); setCfParcelas([]); carregar(); carregarCF(); }}
              title="Recarregar todos os dados (use após importar contratos ou lançamentos)"
              style={{ padding: "7px 11px", borderRadius: 7, border: "0.5px solid var(--border)", background: "var(--border)", color: "#fff", fontSize: 13, cursor: "pointer" }}>↻</OperationalButton>
          </div>
        </OperationalHeading>

        {/* Linha 2: filtros */}
        <OperationalFilters data-arato-filters="true" style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
          <SelectField
            value={filtroAnoSafraId}
            onChange={e => handleAnoSafraChange(e.target.value)}
            style={{ padding: "6px 10px", borderRadius: 7, border: "0.5px solid var(--border)", background: "var(--border)", color: "#fff", fontSize: 12, cursor: "pointer", outline: "none" }}
          >
            <option value="" style={{ background: "#111111" }}>Todas as safras</option>
            {safrasUnicas.map(s => (
              <option key={s.id} value={s.id} style={{ background: "#111111" }}>{s.descricao}</option>
            ))}
          </SelectField>

          {filtroAnoSafraId && ciclosPorAnoSafra.length > 0 && ["painel","producao","custos","comercializacao","sensibilidade"].includes(aba) && (
            <div style={{ display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center" }}>
              <span style={{ fontSize: 11, color: "rgba(255,255,255,0.45)" }}>Ciclos:</span>
              {ciclosPorAnoSafra.map(c => {
                const ativo = filtroCicloIds.has(c.id);
                return (
                  <OperationalButton data-arato-button="toggle" key={c.id} onClick={() => toggleCiclo(c.id)} style={{
                    padding: "4px 10px", borderRadius: 12, border: "0.5px solid rgba(255,255,255,0.25)",
                    background: ativo ? "#C9921B" : "var(--border)",
                    color: ativo ? "#fff" : "rgba(255,255,255,0.7)",
                    fontSize: 11, cursor: "pointer", fontWeight: ativo ? 700 : 400, transition: "all 0.15s",
                  }}>{c.descricao}</OperationalButton>
                );
              })}
              {filtroCicloIds.size > 0 && (
                <OperationalButton data-arato-button="secondary" onClick={() => setFiltroCicloIds(new Set())} style={{ padding: "4px 8px", borderRadius: 12, border: "none", background: "var(--border)", color: "rgba(255,255,255,0.5)", fontSize: 10, cursor: "pointer" }}>✕ limpar</OperationalButton>
              )}
            </div>
          )}

          {(filtroAnoSafraId || filtroCicloIds.size > 0) && ["painel","producao","custos","comercializacao","sensibilidade"].includes(aba) && (
            <span style={{ fontSize: 10, color: "rgba(255,255,255,0.35)", marginLeft: 4 }}>
              {ciclosFiltrados.length} ciclo{ciclosFiltrados.length !== 1 ? "s" : ""} · {fmtN(areaFiltrada, 0)} ha
            </span>
          )}
        </OperationalFilters>

        {/* Abas */}
        <div data-arato-tabs="true" style={{ display: "flex", gap: 2 }}>
          {ABAS.map(a => (
            <OperationalButton data-arato-tab-active={aba === (a.key)} data-arato-tab="true" data-arato-button="toggle" key={a.key} onClick={() => setAba(a.key)} style={{
              padding: "9px 16px", border: "none", cursor: "pointer", fontSize: 12,
              fontWeight: aba === a.key ? 700 : 400, borderRadius: "7px 7px 0 0",
              background: aba === a.key ? "var(--bg-page)" : "transparent",
              color: aba === a.key ? "#111111" : "rgba(255,255,255,0.6)",
              display: "flex", alignItems: "center", gap: 5,
            }}>
              {a.label}
              {!!a.badge && a.badge > 0 && (
                <span style={{ background: "#E24B4A", color: "#fff", fontSize: 10, padding: "1px 5px", borderRadius: 7 }}>{a.badge}</span>
              )}
            </OperationalButton>
          ))}
        </div>
      </div>

      {/* ── Conteúdo ───────────────────────────────────────────── */}
      <div style={{ background: "var(--bg-page)", minHeight: "calc(100vh - 200px)", padding: "22px 32px" }}>

        {loading && (
          <div style={{ textAlign: "center", padding: 60, color: "var(--text-3)" }}>Carregando análise da fazenda…</div>
        )}

        {/* ═══════════ PAINEL EXECUTIVO ═══════════ */}
        {!loading && aba === "painel" && (
          <div>
            {/* KPIs globais */}
            <div data-arato-kpis="true" style={{ display: "grid", gridTemplateColumns: "repeat(5,1fr)", gap: 12, marginBottom: 20 }}>
              {[
                { label: "Área Filtrada",      v: `${fmtN(areaFiltrada, 0)} ha`,      color: "#0C447C", bg: "#EBF3FC" },
                { label: "Produção Projetada", v: `${fmtN(prodTotalEsperada, 0)} sc`,  color: "#14532D", bg: "#ECFDF5" },
                { label: "Produção Realizada", v: sacasTotaisReais > 0 ? `${fmtN(sacasTotaisReais, 0)} sc` : "—",  color: "#14532D", bg: "#ECFDF5" },
                { label: "Saldo Líquido",      v: fmtR(saldoLiq), color: saldoLiq >= 0 ? "#14532D" : "#791F1F", bg: saldoLiq >= 0 ? "#ECFDF5" : "#FCEBEB" },
                { label: "CP Vencidas",         v: fmtR(cpVencidas), color: cpVencidas > 0 ? "#791F1F" : "var(--text-3)", bg: cpVencidas > 0 ? "#FCEBEB" : "var(--bg-page)" },
              ].map(k => (
                <div data-arato-statistic="display" key={k.label} style={{ background: "var(--bg-card)", borderRadius: 10, padding: "14px 16px", border: "0.5px solid var(--border)" }}>
                  <div style={{ fontSize: 10, color: "#666", marginBottom: 5 }}>{k.label}</div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: k.color }}>{k.v}</div>
                </div>
              ))}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
              {/* Diagnóstico Raccolto */}
              <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", overflow: "hidden" }}>
                <div style={{ padding: "12px 18px", borderBottom: "0.5px solid var(--border)", background: "#111111" }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: "#fff" }}>Diagnóstico Raccolto</span>
                  <span style={{ fontSize: 10, color: "rgba(255,255,255,0.6)", marginLeft: 8 }}>Análise automática dos indicadores</span>
                </div>
                <div style={{ padding: "14px 18px", display: "flex", flexDirection: "column", gap: 8 }}>
                  {diagnostico.map((d, i) => (
                    <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
                      <span style={{ fontSize: 13, marginTop: 1 }}>{d.tipo === "ok" ? "✓" : d.tipo === "warn" ? "⚠" : "✗"}</span>
                      <span style={{ fontSize: 12, color: d.tipo === "ok" ? "#14532D" : d.tipo === "warn" ? "#7A5A12" : "#791F1F", lineHeight: 1.5 }}>{d.msg}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Resumo por ciclo */}
              <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", overflow: "hidden" }}>
                <div style={{ padding: "12px 18px", borderBottom: "0.5px solid var(--border)", fontWeight: 700, fontSize: 12, color: "var(--text-1)" }}>Resumo por Ciclo</div>
                {ciclosFiltrados.length === 0 ? (
                  <div style={{ padding: "24px 18px", textAlign: "center", color: "var(--text-muted)", fontSize: 12 }}>Nenhum ciclo no filtro selecionado</div>
                ) : (
                  <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead>
                      <tr style={{ background: "var(--bg-card)" }}>
                        {["Ciclo", "Cultura", "Área", "Prod. Esp.", "sc/ha Esp.", "sc/ha MT", "Status"].map((h, i) => (
                          <th key={h} style={{ padding: "7px 12px", textAlign: i >= 2 ? "right" : "left", fontSize: 10, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border)" }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {ciclosFiltrados.map((ciclo, i) => {
                        const m   = calcCicloMetrics(ciclo.id);
                        const comm = culturaToCommodity(ciclo.cultura);
                        const bm  = getBenchmark(comm)?.sc_ha ?? 62;
                        const saude: "verde" | "amarelo" | "vermelho" =
                          m.area === 0 ? "amarelo" :
                          m.scHaEsperado < bm * 0.85 ? "amarelo" : "verde";
                        return (
                          <tr key={ciclo.id} style={{ borderBottom: i < ciclosFiltrados.length - 1 ? "0.5px solid var(--bg-tag)" : "none" }}>
                            <td style={{ padding: "8px 12px", fontSize: 11, fontWeight: 600, color: "var(--text-1)" }}>{ciclo.descricao}</td>
                            <td style={{ padding: "8px 12px", fontSize: 11, color: "var(--text-2)" }}>{ciclo.cultura}</td>
                            <td style={{ padding: "8px 12px", textAlign: "right", fontSize: 11 }}>{fmtN(m.area, 0)} ha</td>
                            <td style={{ padding: "8px 12px", textAlign: "right", fontSize: 11 }}>{fmtN(m.prodEsperada, 0)} sc</td>
                            <td style={{ padding: "8px 12px", textAlign: "right", fontSize: 11, fontWeight: 600 }}>{m.scHaEsperado > 0 ? fmtN(m.scHaEsperado, 1) : "—"}</td>
                            <td style={{ padding: "8px 12px", textAlign: "right", fontSize: 10, color: "var(--text-3)" }}>{bm}</td>
                            <td style={{ padding: "8px 12px", textAlign: "right" }}><Semaforo saude={saude} /></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </OperationalGrid>
                )}
              </div>
            </div>

            {/* Posição rápida de grãos */}
            <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", padding: "16px 20px" }}>
              <div style={{ fontWeight: 700, fontSize: 12, color: "var(--text-1)", marginBottom: 14 }}>Posição de Grãos — Resumo</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                {(["Soja", "Milho", "Algodão"] as const).map(comm => {
                  const p = calcPosicao(comm);
                  if (p.producao === 0 && p.arrSacas === 0 && p.fixadoSacas === 0) return null;
                  const risco: "verde" | "amarelo" | "vermelho" = p.comprPctTotal > 90 ? "vermelho" : p.comprPct > 70 ? "amarelo" : "verde";
                  return (
                    <div key={comm}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                        <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-1)", width: 65 }}>{comm}</span>
                        <Semaforo saude={risco} />
                        <span style={{ fontSize: 11, color: "#666" }}>
                          {fmtN(p.producao, 0)} sc projetadas · <strong style={{ color: "#16A34A" }}>{fmtN(Math.max(0, p.producao - p.arrSacas - p.barterSacas - p.fixadoSacas), 0)} sc livres</strong> ({fmtN(100 - p.comprPct, 0)}% livre físico)
                          {p.dividaSacas > 0 && <span style={{ color: "#9B59B6", marginLeft: 6 }}>· {fmtN(p.dividaSacas, 0)} sc para pagar dívidas</span>}
                        </span>
                      </div>
                      <BarraGraos {...p} />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ═══════════ PRODUÇÃO ═══════════ */}
        {!loading && aba === "producao" && (() => {
          // ── Dados base para todas as sub-abas ──────────────────────────
          // Cores dinâmicas por produto — qualquer nome de produto agrícola é suportado
          const COMM_COR = (nome: string) => commColor(nome).cor;
          const COMM_BG  = (nome: string) => commColor(nome).bg;

          // Contratos sem ciclo_id: alocados a um ciclo do mesmo ano-safra (evita dupla contagem). Primeiro pelo produto
          // exato; se nenhum ciclo tiver o mesmo produto (contrato "Soja" × ciclo "Soja Convencional"), pela cultura base.
          const baseComm = (n: string) => { const t = n.toLowerCase(); return t.includes("soja") ? "soja" : t.includes("milho") ? "milho" : t.includes("algod") ? "algodao" : t.trim(); };
          const commDoCiclo = (c: typeof ciclosFiltrados[number]) => c.produto_agricola_nome?.trim() || culturaToCommodity(c.cultura, cultMap);
          const orfaosPorCiclo = new Map<string, Contrato[]>();
          for (const x of contratos) {
            if (x.ciclo_id || x.is_arrendamento || x.status === "cancelado") continue;
            const mesmaSafra = ciclosFiltrados.filter(c => c.ano_safra_id === x.ano_safra_id);
            const alvo = mesmaSafra.find(c => commDoCiclo(c) === x.produto) ?? mesmaSafra.find(c => baseComm(commDoCiclo(c)) === baseComm(x.produto ?? ""));
            if (alvo) orfaosPorCiclo.set(alvo.id, [...(orfaosPorCiclo.get(alvo.id) ?? []), x]);
          }

          // Per-ciclo metrics para Posição Comercial
          const todasRows = ciclosFiltrados.map(c => {
            const fazNome = fazendas.find(f => f.id === c.fazenda_id)?.nome ?? c.fazenda_id;
            // produto_agricola_nome (ex: "Soja Convencional", "Soja Transgênica RR") tem precedência
            const comm    = c.produto_agricola_nome?.trim() || culturaToCommodity(c.cultura, cultMap);
            const pls     = plantios.filter(p => p.ciclo_id === c.id);
            // Usa plantios quando existem; caso contrário usa os campos do próprio ciclo
            const area    = pls.length > 0
              ? pls.reduce((s, p) => s + (p.area_ha || 0), 0)
              : (c.area_plantada_ha ?? 0);
            const volPrev = pls.length > 0
              ? pls.reduce((s, p) => s + (p.area_ha || 0) * (p.produtividade_esperada || 0), 0)
              : area * (c.produtividade_esperada_sc_ha ?? 0);
            const preco   = ((c as Ciclo & { preco_esperado_sc?: number }).preco_esperado_sc ?? 0) > 0
              ? (c as Ciclo & { preco_esperado_sc?: number }).preco_esperado_sc!
              : comm === "Soja" ? (precos?.soja?.brl ?? 0) : comm === "Milho" ? (precos?.milho?.brl ?? 0) : (precos?.algodao?.brl ?? 0);
            const fatPrev = volPrev * preco;
            // Contratos diretamente vinculados ao ciclo
            const directCtrs = contratos.filter(x => x.ciclo_id === c.id && !x.is_arrendamento && x.status !== "cancelado");
            // Contratos órfãos (sem ciclo_id) alocados a este ciclo
            const orphanCtrs = orfaosPorCiclo.get(c.id) ?? [];
            const ctrs    = [...directCtrs, ...orphanCtrs];
            const venda   = ctrs.reduce((s, x) => s + (x.quantidade_sc || 0), 0);
            const entregue= ctrs.reduce((s, x) => s + (x.entregue_sc  || 0), 0);
            const colhido = colheitas.filter(x => x.ciclo_id === c.id).reduce((s, x) => s + (x.sacas_liquidas ?? (x.peso_liquido_kg ?? 0) / 60), 0);
            return { cId: c.id, fazId: c.fazenda_id, fazNome, comm, descricao: c.descricao, cultura: c.cultura, area, volPrev, preco, fatPrev, venda, entregue, colhido };
          });

          // Filtros específicos da sub-aba Posição Comercial
          const pcRows = todasRows.filter(r =>
            (!pcFazFiltro  || r.fazId === pcFazFiltro) &&
            (!pcCultFiltro || r.comm  === pcCultFiltro)
          );

          // Helper: "base commodity" de um produto (Soja Conv → "Soja", Milho Safrinha → "Milho")
          const getBase = (comm: string) => {
            const n = comm.toLowerCase();
            if (n.includes("soja"))   return "Soja";
            if (n.includes("milho"))  return "Milho";
            if (n.includes("algodã") || n.includes("algodao")) return "Algodão";
            return comm;
          };

          const getBarterBase = (fazId: string, base: string) =>
            lancamentos.filter(l => l.fazenda_id === fazId && l.moeda === "barter" && getBase(culturaToCommodity(l.cultura_barter ?? "", cultMap)) === base && l.status !== "baixado")
                       .reduce((s, l) => s + (l.sacas || 0), 0);

          // Pagamentos de arrendamento: alocação direta se produto_agricola definido, proporcional caso contrário
          const pArrAtivos = arrPags.filter(p =>
            p.status !== "pago" && p.status !== "cancelado" &&
            (!filtroAnoSafraId || p.ano_safra_id === filtroAnoSafraId)
          );
          // Sacas diretamente vinculadas a um produto agrícola específico
          const getArrDirect = (comm: string) =>
            pArrAtivos.filter(p => {
              const ab = arrBase.find(a => a.id === p.arrendamento_id);
              if (!ab) return false;
              const ehMilho = (p.commodity ?? "").toLowerCase().includes("milho");
              const nomeVinc = ehMilho ? ab.produto_agricola_nome_milho : ab.produto_agricola_nome;
              return nomeVinc === comm;
            }).reduce((s, p) => s + (p.sacas_previstas || 0), 0);
          // Sacas de arrendamentos SEM produto_agricola definido (fallback proporcional)
          const getArrFallback = (fazId: string, base: string) =>
            pArrAtivos.filter(p => {
              if (p.fazenda_id !== fazId || p.commodity !== base) return false;
              const ab = arrBase.find(a => a.id === p.arrendamento_id);
              const hasVinculo = ab && (
                (base === "Milho" ? ab.produto_agricola_id_milho : ab.produto_agricola_id)
              );
              return !hasVinculo;
            }).reduce((s, p) => s + (p.sacas_previstas || 0), 0);

          // Resumo por commodity (produto agrícola)
          const commsPresentes = [...new Set(pcRows.map(r => r.comm))];
          const commSummaryRaw = commsPresentes.map(comm => {
            const rows    = pcRows.filter(r => r.comm === comm);
            const volPrev = rows.reduce((s, r) => s + r.volPrev, 0);
            const fatPrev = rows.reduce((s, r) => s + r.fatPrev, 0);
            const venda   = rows.reduce((s, r) => s + r.venda,   0);
            const colhido = rows.reduce((s, r) => s + r.colhido, 0);
            const precMed = volPrev > 0 ? fatPrev / volPrev : 0;
            return { comm, volPrev, fatPrev, venda, colhido, precMed, arr: 0, barter: 0, comprTotal: 0, disponivel: 0 };
          });

          // Alocação: direto quando produto_agricola definido; proporcional para legados
          const baseGroups = new Map<string, string[]>();
          commSummaryRaw.forEach(cs => {
            const b = getBase(cs.comm);
            if (!baseGroups.has(b)) baseGroups.set(b, []);
            baseGroups.get(b)!.push(cs.comm);
          });

          // Sacas comprometidas por parcelas de compra terra (moeda em grão, ainda não pagas)
          const cctGrainAtivos = cctGrains.filter(p =>
            (!filtroAnoSafraId || !p.ano_safra_id || p.ano_safra_id === filtroAnoSafraId) &&
            (filtroCicloIds.size === 0 || !p.ciclo_id || filtroCicloIds.has(p.ciclo_id))
          );
          const getCctGrain = (base: string) =>
            cctGrainAtivos.filter(p => {
              if (p.moeda_parcela === "saca_soja"    && base === "Soja")    return true;
              if (p.moeda_parcela === "saca_milho"   && base === "Milho")   return true;
              if (p.moeda_parcela === "saca_algodao" && base === "Algodão") return true;
              return false;
            }).reduce((s, p) => s + (p.quantidade_sacas ?? 0), 0);

          const commSummary = commSummaryRaw.map(cs => {
            const base    = getBase(cs.comm);
            const variants = baseGroups.get(base) ?? [cs.comm];
            const fazIds  = [...new Set(pcRows.filter(r => variants.includes(r.comm)).map(r => r.fazId))];
            // Alocação direta (arrendamentos com produto_agricola vinculado)
            const arrDirect = getArrDirect(cs.comm);
            // Fallback proporcional (arrendamentos sem vínculo de produto)
            const totalFallback = fazIds.reduce((s, fid) => s + getArrFallback(fid, base), 0);
            const totalVolBase  = commSummaryRaw.filter(x => variants.includes(x.comm)).reduce((s, x) => s + x.volPrev, 0);
            const peso = totalVolBase > 0 ? cs.volPrev / totalVolBase : 1 / variants.length;
            const arr = arrDirect + Math.round(totalFallback * peso);
            // Barter: proporcional por enquanto (sem vínculo de produto no lançamento)
            const totalBarterBase = fazIds.reduce((s, fid) => s + getBarterBase(fid, base), 0);
            const barter = Math.round(totalBarterBase * peso);
            // Compra de Terra pagas em grãos (comprometem o grão como pagamento futuro)
            const cctG = Math.round(getCctGrain(base) * peso);
            const comprTotal = arr + cs.venda + barter + cctG;
            const disponivel = Math.max(0, cs.volPrev - comprTotal);
            return { ...cs, arr, barter, cctG, comprTotal, disponivel };
          }).filter(cs => cs.volPrev > 0 || cs.arr > 0 || cs.venda > 0);

          // KPIs totais
          const kpiVolPrev = commSummary.reduce((s, c) => s + c.volPrev, 0);
          const kpiFatPrev = commSummary.reduce((s, c) => s + c.fatPrev, 0);
          const kpiArr     = commSummary.reduce((s, c) => s + c.arr,     0);
          const kpiVenda   = commSummary.reduce((s, c) => s + c.venda,   0);
          const kpiBarter  = commSummary.reduce((s, c) => s + c.barter,  0);
          const kpiCctG    = commSummary.reduce((s, c) => s + (c.cctG ?? 0), 0);
          const kpiCompr   = kpiArr + kpiVenda + kpiBarter + kpiCctG;
          const kpiDisp    = Math.max(0, kpiVolPrev - kpiCompr);
          const kpiColhido = pcRows.reduce((s, r) => s + r.colhido, 0);

          // Unidade do produto filtrado ("@" para algodão, "sc" para grãos)
          const { label: unitLabel } = pcCultFiltro ? unidProd(pcCultFiltro, cultMap) : { label: "sc" };
          const unitHa = `${unitLabel}/ha`;
          const fmtVol = (v: number) => `${fmtN(v, 0)} ${unitLabel}`;

          // Opções de filtro
          const fazOpts  = [...new Set(ciclosFiltrados.map(c => c.fazenda_id))].map(fid => ({ id: fid, nome: fazendas.find(f => f.id === fid)?.nome ?? fid }));
          const cultOpts = [...new Set(todasRows.map(r => r.comm))];

          // Cabeçalho de coluna ordenável
          const sortTh = (col: string, label: string) => (
            <th onClick={() => setPcSort(prev => ({ col, dir: prev.col === col && prev.dir === "desc" ? "asc" : "desc" }))}
              style={{ padding: "9px 12px", fontSize: 10, fontWeight: 700, color: pcSort.col === col ? "#111111" : "var(--text-3)", textAlign: "right", cursor: "pointer", userSelect: "none", background: pcSort.col === col ? "#E8E8E8" : "transparent", whiteSpace: "nowrap" }}>
              {label} {pcSort.col === col ? (pcSort.dir === "desc" ? "▼" : "▲") : "↕"}
            </th>
          );

          // Tabela ordenada
          const sortedRows = [...pcRows].sort((a, b) => {
            const v = (r: typeof a) =>
              pcSort.col === "fatPrev"  ? r.fatPrev
            : pcSort.col === "venda"   ? r.venda
            : pcSort.col === "colhido" ? r.colhido
            : pcSort.col === "disp"    ? (r.volPrev - r.venda)
            : r.volPrev;
            return pcSort.dir === "desc" ? v(b) - v(a) : v(a) - v(b);
          });

          // Per-fazenda para Colheita vs Planejado
          const fazResume = fazOpts.map(f => {
            const rows   = todasRows.filter(r => r.fazId === f.id);
            const volPrev = rows.reduce((s, r) => s + r.volPrev, 0);
            const colhido = rows.reduce((s, r) => s + r.colhido, 0);
            return { ...f, volPrev, colhido };
          }).filter(f => f.volPrev > 0 || f.colhido > 0);

          // Per-produto para Colheita vs Planejado
          const prodResume = cultOpts.map(comm => {
            const rows   = todasRows.filter(r => r.comm === comm);
            const volPrev = rows.reduce((s, r) => s + r.volPrev, 0);
            const colhido = rows.reduce((s, r) => s + r.colhido, 0);
            return { comm, volPrev, colhido };
          }).filter(p => p.volPrev > 0 || p.colhido > 0);

          const maxBar = Math.max(...todasRows.map(r => Math.max(r.volPrev, r.colhido)), 1);
          const totalColhido = todasRows.reduce((s, r) => s + r.colhido, 0);

          // ── PDF: Posição do Produto ───────────────────────────────────────
          function imprimirPosicaoProduto() {
            const totalArea = pcRows.reduce((s, r) => s + r.area, 0) || 1;
            const scHaPrec  = kpiVolPrev > 0 ? kpiFatPrev / kpiVolPrev : 0;
            const scHaCompr = kpiCompr / totalArea;
            const fazNomeAtual = fazenda?.nome ?? "—";
            const anoDesc  = anosSafra.find(a => a.id === filtroAnoSafraId)?.descricao ?? "";
            const dataHora = new Date().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
            const logoUrl  = window.location.origin + "/logo_Arato_Nova.png";
            const fazIds   = [...new Set(pcRows.map(r => r.fazId))];
            const commKeys = [...new Set(pcRows.map(r => r.comm))];
            const filtrosInfo = [
              pcCultFiltro ? `Produto: ${pcCultFiltro}` : "",
              pcFazFiltro  ? `Fazenda: ${fazendas.find(f => f.id === pcFazFiltro)?.nome ?? pcFazFiltro}` : "",
            ].filter(Boolean).join(" · ") || "Todos os produtos e fazendas";

            const kpis = [
              { label: "Volume Previsto",      val: fmtVol(kpiVolPrev),  sub: `${fmtN(totalArea,0)} ha plantados`, cor: "#111111", bg: "#EBF3FC" },
              { label: "Faturamento Previsto", val: fmtR(kpiFatPrev),    sub: kpiVolPrev > 0 ? `${fmtR2(scHaPrec)}/${unitLabel}` : "", cor: "#14532D", bg: "#ECFDF5" },
              { label: "Comprometido / ha",    val: `${fmtN(scHaCompr,1)} ${unitHa}`, sub: `${fmtVol(kpiCompr)} · ${fmtN(kpiVolPrev>0?(kpiCompr/kpiVolPrev)*100:0,0)}% do previsto`, cor: "#7A5200", bg: "#FBF3E0" },
              { label: "Disponível p/ venda",  val: fmtVol(kpiDisp),     sub: `${fmtN(kpiDisp/totalArea,1)} ${unitHa}`, cor: kpiDisp/Math.max(kpiVolPrev,1)>0.3?"#16A34A":"#E24B4A", bg: kpiDisp/Math.max(kpiVolPrev,1)>0.3?"#ECFDF5":"#FCEBEB" },
              { label: "Valor a Faturar",      val: fmtR(kpiDisp * scHaPrec), sub: "baseado no preço médio", cor: "#14532D", bg: "#F0FFF4" },
              { label: "Colhido",              val: kpiColhido>0?fmtVol(kpiColhido):"Aguardando", sub: kpiColhido>0?`${fmtN(kpiVolPrev>0?(kpiColhido/kpiVolPrev)*100:0,0)}% do previsto`:"", cor: kpiColhido>0?"#0D9488":"#888", bg: kpiColhido>0?"#F0FDFA":"#f4f6fa" },
            ];
            const kpiHtml = kpis.map(k => `
              <div style="background:${k.bg};border-radius:7px;padding:9px 12px;border:0.5px solid #dde2ee;">
                <div style="font-size:8px;color:#888;font-weight:700;text-transform:uppercase;letter-spacing:.05em;margin-bottom:3px;">${k.label}</div>
                <div style="font-size:13px;font-weight:700;color:${k.cor};">${k.val}</div>
                ${k.sub ? `<div style="font-size:8px;color:#888;margin-top:2px;">${k.sub}</div>` : ""}
              </div>`).join("");

            const posicaoHtml = commSummary.map(cs => {
              const tot = cs.volPrev || 1;
              return `<tr>
                <td style="padding:6px 10px;font-weight:700;color:#1a1a1a;">
                  <span style="display:inline-flex;align-items:center;gap:5px;">
                    <span style="width:8px;height:8px;border-radius:2px;background:${COMM_COR(cs.comm)};display:inline-block;flex-shrink:0;"></span>
                    ${cs.comm}
                  </span>
                </td>
                <td style="padding:6px 8px;text-align:right;font-weight:600;color:#111111;">${fmtN(cs.volPrev,0)}</td>
                <td style="padding:6px 8px;text-align:right;color:#14532D;">${fmtR(cs.fatPrev)}</td>
                <td style="padding:6px 8px;text-align:right;color:#C9921B;">${cs.arr>0?`${fmtN(cs.arr,0)} sc (${fmtN((cs.arr/tot)*100,0)}%)`:"—"}</td>
                <td style="padding:6px 8px;text-align:right;color:#111111;">${cs.venda>0?`${fmtN(cs.venda,0)} sc (${fmtN((cs.venda/tot)*100,0)}%)`:"—"}</td>
                <td style="padding:6px 8px;text-align:right;color:#7C3AED;">${cs.barter>0?`${fmtN(cs.barter,0)} sc (${fmtN((cs.barter/tot)*100,0)}%)`:"—"}</td>
                <td style="padding:6px 8px;text-align:right;color:${cs.disponivel>0?"#16A34A":"#E24B4A"};font-weight:600;">${fmtN(cs.disponivel,0)} sc (${fmtN((cs.disponivel/tot)*100,0)}%)</td>
                <td style="padding:6px 8px;width:120px;">
                  <div style="display:flex;height:9px;border-radius:3px;overflow:hidden;background:#F0F4F8;">
                    ${cs.arr>0?`<div style="width:${(cs.arr/tot)*100}%;background:#C9921B;"></div>`:""}
                    ${cs.venda>0?`<div style="width:${(cs.venda/tot)*100}%;background:#111111;"></div>`:""}
                    ${cs.barter>0?`<div style="width:${(cs.barter/tot)*100}%;background:#7C3AED;"></div>`:""}
                    ${cs.disponivel>0?`<div style="width:${(cs.disponivel/tot)*100}%;background:#86EFAC;"></div>`:""}
                  </div>
                </td>
              </tr>`;
            }).join("");

            const pivotHeaderCols = commKeys.map(c =>
              `<th colspan="3" style="padding:5px 7px;text-align:center;color:${COMM_COR(c)};background:${COMM_BG(c)};border-left:1.5px solid #dde2ee;font-size:8px;">${c}</th>`
            ).join("");
            const pivotSubCols = commKeys.map(() =>
              `<th style="padding:4px 6px;text-align:right;font-size:7px;color:#888;">Previsto</th>
               <th style="padding:4px 6px;text-align:right;font-size:7px;color:#888;">Venda</th>
               <th style="padding:4px 6px;text-align:right;font-size:7px;color:#888;border-right:0.5px solid #eee;">Disponível</th>`
            ).join("");
            const pivotRows = fazIds.map((fid, fi) => {
              const fNome = fazendas.find(f => f.id === fid)?.nome ?? fid;
              const rows  = pcRows.filter(r => r.fazId === fid);
              const cells = commKeys.map(c => {
                const cRows = rows.filter(r => r.comm === c);
                const vol  = cRows.reduce((s,r) => s + r.volPrev, 0);
                const vnd  = cRows.reduce((s,r) => s + r.venda, 0);
                const disp = Math.max(0, vol - vnd);
                return vol === 0
                  ? `<td colspan="3" style="text-align:center;color:#aaa;padding:5px 7px;border-left:1.5px solid #dde2ee;font-size:9px;">—</td>`
                  : `<td style="padding:5px 6px;text-align:right;color:#111111;font-weight:600;border-left:1.5px solid #dde2ee;">${fmtN(vol,0)}</td>
                     <td style="padding:5px 6px;text-align:right;color:#7C3AED;">${vnd>0?fmtN(vnd,0):"—"}</td>
                     <td style="padding:5px 6px;text-align:right;color:${disp>0?"#16A34A":"#888"};font-weight:600;">${fmtN(disp,0)}</td>`;
              }).join("");
              return `<tr style="border-top:${fi>0?"0.5px solid #eee":"none"};">
                <td style="padding:5px 10px;font-weight:600;color:#1a1a1a;white-space:nowrap;font-size:10px;">${fNome}</td>
                ${cells}
              </tr>`;
            }).join("");

            const cicloRowsHtml = sortedRows.map((r, i) => {
              const commCS  = commSummary.find(cs => cs.comm === r.comm);
              const baseVol = pcRows.filter(x => x.comm === r.comm && x.fazId === r.fazId).reduce((s,x)=>s+x.volPrev,0) || 1;
              const peso    = r.volPrev / baseVol;
              const rowArr  = commCS ? Math.round(commCS.arr * peso) : 0;
              const rowBart = commCS ? Math.round(commCS.barter * peso) : 0;
              const disp    = Math.max(0, r.volPrev - r.venda - rowArr - rowBart);
              const dispPct = r.volPrev > 0 ? (disp / r.volPrev) * 100 : 0;
              const rowBg   = i % 2 === 0 ? "#fff" : "#f9fafb";
              return `<tr style="border-top:${i>0?"0.5px solid #eee":"none"};background:${rowBg};">
                <td style="padding:5px 10px;">
                  <div style="font-size:8px;color:#888;font-weight:600;">${r.fazNome}</div>
                  <div style="font-weight:600;color:#1a1a1a;font-size:10px;">${r.descricao}</div>
                </td>
                <td style="padding:5px 7px;">
                  <span style="background:${COMM_BG(r.comm)};color:${COMM_COR(r.comm)};border-radius:3px;padding:1px 5px;font-size:8px;font-weight:700;">${r.comm}</span>
                </td>
                <td style="padding:5px 7px;text-align:right;color:#555;">${fmtN(r.area,0)} ha</td>
                <td style="padding:5px 7px;text-align:right;font-weight:600;color:#111111;">${r.volPrev>0?fmtN(r.volPrev,0):"—"}</td>
                <td style="padding:5px 7px;text-align:right;color:#14532D;">${r.fatPrev>0?fmtR(r.fatPrev):"—"}</td>
                <td style="padding:5px 7px;text-align:right;color:#C9921B;">${rowArr>0?`${fmtN(rowArr,0)} (${fmtN(r.volPrev>0?(rowArr/r.volPrev)*100:0,0)}%)`:"—"}</td>
                <td style="padding:5px 7px;text-align:right;color:#111111;font-weight:600;">${r.venda>0?`${fmtN(r.venda,0)} (${fmtN(r.volPrev>0?(r.venda/r.volPrev)*100:0,0)}%)`:"—"}</td>
                <td style="padding:5px 7px;text-align:right;color:#7C3AED;">${rowBart>0?fmtN(rowBart,0):"—"}</td>
                <td style="padding:5px 7px;text-align:right;color:${dispPct>30?"#16A34A":dispPct>10?"#C9921B":"#E24B4A"};font-weight:600;">${fmtN(disp,0)} (${fmtN(dispPct,0)}%)</td>
                <td style="padding:5px 7px;text-align:right;color:${r.colhido>0?"#16A34A":"#888"};">${r.colhido>0?`${fmtN(r.colhido,0)} sc`:"Aguard."}</td>
              </tr>`;
            }).join("");

            const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">
              <title>Posição do Produto — ${fazNomeAtual}</title>
              <style>
                * { margin:0; padding:0; box-sizing:border-box; }
                body { font-family: system-ui, Arial, sans-serif; font-size: 10px; color: #1a1a1a; padding: 22px 26px; }
                @page { size: A4 landscape; margin: 10mm 12mm; }
                @media print { body { padding: 0; } }
                table { width:100%; border-collapse:collapse; }
                thead th { background:#f4f6fa; font-size:8px; font-weight:700; color:#555; text-transform:uppercase; letter-spacing:.04em; padding:5px 7px; text-align:right; }
                thead th:first-child, thead th[data-left] { text-align:left; }
                h2 { font-size:10px; font-weight:700; color:#1a1a1a; margin-bottom:6px; padding-bottom:4px; border-bottom:1px solid #eee; }
                thead { display:table-header-group; }
                tbody tr { page-break-inside:avoid; }
                table { page-break-inside:auto; }
              </style>
            </head><body>
              <!-- CABEÇALHO -->
              <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2.5px solid #111111;padding-bottom:10px;margin-bottom:14px;">
                <div>
                  <div style="font-size:9px;color:#666;font-weight:600;text-transform:uppercase;letter-spacing:.06em;margin-bottom:3px;">${fazNomeAtual}${anoDesc ? " · Safra " + anoDesc : ""}</div>
                  <div style="font-size:19px;font-weight:800;color:#111111;">Posição do Produto</div>
                  <div style="font-size:8px;color:#888;margin-top:3px;">Filtros: ${filtrosInfo} · ${pcRows.length} ciclo${pcRows.length!==1?"s":""} · ${fmtN(totalArea,0)} ha · Gerado em ${dataHora}</div>
                </div>
                <img src="${logoUrl}" alt="Arato" style="height:30px;object-fit:contain;" />
              </div>

              <!-- KPI GRID -->
              <div style="display:grid;grid-template-columns:repeat(6,1fr);gap:7px;margin-bottom:14px;">
                ${kpiHtml}
              </div>

              <!-- POSIÇÃO POR PRODUTO -->
              <div style="margin-bottom:14px;">
                <h2>Posição por Produto
                  <span style="float:right;font-size:7px;font-weight:400;color:#888;">
                    <span style="display:inline-block;width:7px;height:7px;background:#C9921B;border-radius:2px;"></span> Arrendamento &nbsp;
                    <span style="display:inline-block;width:7px;height:7px;background:#111111;border-radius:2px;"></span> Venda &nbsp;
                    <span style="display:inline-block;width:7px;height:7px;background:#7C3AED;border-radius:2px;"></span> Barter &nbsp;
                    <span style="display:inline-block;width:7px;height:7px;background:#86EFAC;border-radius:2px;"></span> Disponível
                  </span>
                </h2>
                <table>
                  <thead><tr>
                    <th style="text-align:left;">Produto</th>
                    <th>Previsto (sc)</th>
                    <th>Fat. Previsto</th>
                    <th style="color:#C9921B;">Arrendamento</th>
                    <th style="color:#111111;">Venda</th>
                    <th style="color:#7C3AED;">Barter</th>
                    <th style="color:#16A34A;">Disponível</th>
                    <th>Distribuição</th>
                  </tr></thead>
                  <tbody>${posicaoHtml}</tbody>
                </table>
              </div>

              <!-- POR FAZENDA × PRODUTO -->
              ${fazIds.length > 0 && commKeys.length > 0 ? `
              <div style="margin-bottom:14px;">
                <h2>Por Fazenda × Produto</h2>
                <table>
                  <thead>
                    <tr>
                      <th style="text-align:left;">Fazenda</th>
                      ${pivotHeaderCols}
                    </tr>
                    <tr>
                      <th></th>
                      ${pivotSubCols}
                    </tr>
                  </thead>
                  <tbody>${pivotRows}</tbody>
                </table>
              </div>` : ""}

              <!-- DETALHE POR CICLO -->
              <div>
                <h2>Detalhe por Ciclo</h2>
                <table>
                  <thead><tr>
                    <th style="text-align:left;">Fazenda / Ciclo</th>
                    <th style="text-align:left;">Produto</th>
                    <th>Área</th>
                    <th>Previsto (sc)</th>
                    <th>Fat. Prev.</th>
                    <th style="color:#C9921B;">Arrendamento</th>
                    <th style="color:#111111;">Venda</th>
                    <th style="color:#7C3AED;">Barter</th>
                    <th style="color:#16A34A;">Disponível</th>
                    <th>Colhido</th>
                  </tr></thead>
                  <tbody>${cicloRowsHtml}</tbody>
                  <tr style="border-top:1.5px solid #111111;background:#E8E8E8;">
                    <td colspan="2" style="padding:5px 10px;font-weight:700;color:#111111;font-size:10px;">TOTAL</td>
                    <td style="padding:5px 7px;text-align:right;font-weight:600;">${fmtN(totalArea,0)} ha</td>
                    <td style="padding:5px 7px;text-align:right;font-weight:700;color:#111111;">${fmtN(kpiVolPrev,0)}</td>
                    <td style="padding:5px 7px;text-align:right;font-weight:700;color:#14532D;">${fmtR(kpiFatPrev)}</td>
                    <td style="padding:5px 7px;text-align:right;font-weight:700;color:#C9921B;">${fmtN(kpiArr,0)}</td>
                    <td style="padding:5px 7px;text-align:right;font-weight:700;color:#111111;">${fmtN(kpiVenda,0)}</td>
                    <td style="padding:5px 7px;text-align:right;font-weight:700;color:#7C3AED;">${fmtN(kpiBarter,0)}</td>
                    <td style="padding:5px 7px;text-align:right;font-weight:700;color:#16A34A;">${fmtN(kpiDisp,0)}</td>
                    <td style="padding:5px 7px;text-align:right;font-weight:700;color:${kpiColhido>0?"#16A34A":"#888"};">${kpiColhido>0?fmtN(kpiColhido,0):"—"}</td>
                  </tr>
                </table>
              </div>

              <!-- RODAPÉ -->
              <div style="margin-top:18px;padding-top:7px;border-top:0.5px solid #ddd;display:flex;justify-content:space-between;font-size:7px;color:#aaa;">
                <span>Arato — Sistema de Gestão Agrícola</span>
                <span>${fazNomeAtual} · ${dataHora}</span>
              </div>
            </body></html>`;

            const w = window.open("", "_blank", "width=1200,height=800");
            if (!w) return;
            w.document.write(aplicarPadraoRelatorio(html, window.location.origin));
            w.document.close();
            w.onload = () => { w.focus(); w.print(); };
          }

          return (
            <div>
              {/* ── Sub-tab bar ── */}
              <div data-arato-tabs="true" style={{ display: "flex", gap: 2, marginBottom: 16, borderBottom: "1.5px solid var(--border-table)" }}>
                {([["posicao", "Posição do Produto"], ["ciclos", "Análise por Ciclo"], ["colheita", "Colheita vs Planejado"]] as const).map(([k, l]) => (
                  <OperationalButton data-arato-tab-active={abaProducao === (k)} data-arato-tab="true" data-arato-button="toggle" key={k} onClick={() => setAbaProducao(k)}
                    style={{ padding: "9px 18px", border: "none", borderBottom: abaProducao === k ? "2px solid #111111" : "2px solid transparent", background: "transparent", fontWeight: abaProducao === k ? 700 : 400, color: abaProducao === k ? "#111111" : "var(--text-2)", cursor: "pointer", fontSize: 13, marginBottom: -2 }}>
                    {l}
                    {k === "colheita" && totalColhido > 0 && <span style={{ marginLeft: 6, background: "#16A34A", color: "#fff", borderRadius: 8, padding: "1px 6px", fontSize: 10 }}>✓</span>}
                  </OperationalButton>
                ))}
              </div>

              {/* ════════ POSIÇÃO DO PRODUTO ════════ */}
              {abaProducao === "posicao" && (
                <div>
                  {/* ── Filtros: chips de produto + fazenda ── */}
                  <OperationalFilters data-arato-panel="true" data-arato-filters="true" style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginBottom: 14, padding: "9px 14px", background: "var(--bg-card)", borderRadius: 10, border: "0.5px solid var(--border)" }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: "var(--text-3)", marginRight: 2 }}>Produto:</span>
                    <OperationalButton data-arato-button="toggle" onClick={() => setPcCultFiltro("")}
                      style={{ padding: "3px 10px", borderRadius: 20, border: "none", cursor: "pointer", background: !pcCultFiltro ? "#111111" : "#EEF2F7", color: !pcCultFiltro ? "#fff" : "var(--text-2)", fontSize: 11, fontWeight: 600 }}>
                      Todos
                    </OperationalButton>
                    {cultOpts.map(c => (
                      <OperationalButton data-arato-button="toggle" key={c} onClick={() => setPcCultFiltro(pcCultFiltro === c ? "" : c)}
                        style={{ padding: "3px 11px", borderRadius: 20, border: `1.5px solid ${pcCultFiltro === c ? COMM_COR(c) : "transparent"}`, cursor: "pointer", background: pcCultFiltro === c ? COMM_BG(c) : "#EEF2F7", color: pcCultFiltro === c ? COMM_COR(c) : "var(--text-2)", fontSize: 11, fontWeight: 600 }}>
                        {c}
                        <span style={{ marginLeft: 5, background: pcCultFiltro === c ? COMM_COR(c) : "#DDE2EE", color: pcCultFiltro === c ? "#fff" : "var(--text-3)", borderRadius: 8, padding: "0 5px", fontSize: 10 }}>
                          {todasRows.filter(r => r.comm === c).length}
                        </span>
                      </OperationalButton>
                    ))}
                    {fazOpts.length > 1 && (
                      <>
                        <div style={{ width: 1, height: 18, background: "var(--border-table)", margin: "0 4px" }} />
                        <span style={{ fontSize: 11, fontWeight: 700, color: "var(--text-3)" }}>Fazenda:</span>
                        <SelectField value={pcFazFiltro} onChange={e => setPcFazFiltro(e.target.value)}
                          style={{ padding: "3px 8px", border: `0.5px solid ${pcFazFiltro ? "#111111" : "var(--border-table)"}`, borderRadius: 7, fontSize: 11, background: pcFazFiltro ? "#E8E8E8" : "var(--bg-card)", color: pcFazFiltro ? "#0D0D0D" : "var(--text-1)" }}>
                          <option value="">Todas</option>
                          {fazOpts.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}
                        </SelectField>
                      </>
                    )}
                    {(pcFazFiltro || pcCultFiltro) && (
                      <OperationalButton data-arato-button="secondary" onClick={() => { setPcFazFiltro(""); setPcCultFiltro(""); }}
                        style={{ padding: "3px 9px", border: "none", borderRadius: 6, background: "#E24B4A18", color: "#E24B4A", fontSize: 11, fontWeight: 600, cursor: "pointer" }}>
                        Limpar ✕
                      </OperationalButton>
                    )}
                    <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 10 }}>
                      <span style={{ fontSize: 11, color: "var(--text-3)" }}>
                        {pcRows.length} ciclo{pcRows.length !== 1 ? "s" : ""} · {fmtN(pcRows.reduce((s,r)=>s+r.area,0),0)} ha
                      </span>
                      <OperationalButton data-arato-button="primary" onClick={imprimirPosicaoProduto}
                        style={{ padding: "4px 12px", background: "#111111", color: "#fff", border: "none", borderRadius: 7, fontSize: 11, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", gap: 5, whiteSpace: "nowrap" }}>
                        🖨 PDF
                      </OperationalButton>
                    </div>
                  </OperationalFilters>

                  {kpiVolPrev === 0 ? (
                    <div style={{ background: "var(--bg-card)", borderRadius: 12, padding: 48, textAlign: "center", color: "var(--text-3)", border: "0.5px solid var(--border)" }}>
                      {ciclosFiltrados.length === 0 ? "Selecione um ano safra para ver a posição do produto." : "Ciclos selecionados não têm produtividade registrada."}
                    </div>
                  ) : (() => {
                    /* ── Donut chart helpers ── */
                    const R = 36, CX = 50, CY = 50;
                    const CIRC = 2 * Math.PI * R;
                    const donutSegs = [
                      { sc: kpiArr,    cor: "#C9921B", label: "Arrendamento" },
                      { sc: kpiVenda,  cor: "#111111", label: "Venda" },
                      { sc: kpiBarter, cor: "#7C3AED", label: "Barter" },
                      { sc: kpiDisp,   cor: "#86EFAC", label: "Disponível" },
                    ].filter(s => s.sc > 0);
                    let cumOff = 0;
                    const donutTotal = donutSegs.reduce((s, x) => s + x.sc, 0) || 1;

                    /* ── Per-fazenda × produto pivot ── */
                    const fazIds = [...new Set(pcRows.map(r => r.fazId))];
                    const commKeys = [...new Set(pcRows.map(r => r.comm))];

                    /* ── Barter origin rows ── */
                    const barterRows = lancamentos.filter(l =>
                      l.moeda === "barter" && l.status !== "baixado" &&
                      (!pcFazFiltro || l.fazenda_id === pcFazFiltro)
                    );

                    return (<>
                      {/* ── Row 1: Donut + KPI grid ── */}
                      <div style={{ display: "grid", gridTemplateColumns: "200px 1fr", gap: 14, marginBottom: 14 }}>
                        {/* Donut */}
                        <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", padding: "14px 10px", display: "flex", flexDirection: "column", alignItems: "center" }}>
                          <div style={{ fontSize: 10, fontWeight: 700, color: "var(--text-3)", marginBottom: 8, textTransform: "uppercase", letterSpacing: ".05em" }}>Distribuição</div>
                          <svg viewBox="0 0 100 100" width={110} height={110}>
                            <circle cx={CX} cy={CY} r={R} fill="none" stroke="#F0F4F8" strokeWidth={17} />
                            {donutSegs.map(seg => {
                              const len = (seg.sc / donutTotal) * CIRC;
                              const off = -cumOff;
                              cumOff += len;
                              return (
                                <circle key={seg.label} cx={CX} cy={CY} r={R} fill="none"
                                  stroke={seg.cor} strokeWidth={17}
                                  strokeDasharray={`${len} ${CIRC}`}
                                  strokeDashoffset={off}
                                  style={{ transform: "rotate(-90deg)", transformOrigin: "50px 50px" }}
                                />
                              );
                            })}
                            <text x={CX} y={CY - 5} textAnchor="middle" fontSize={9} fill="var(--text-3)" fontWeight={600}>PREVISTO</text>
                            <text x={CX} y={CY + 9} textAnchor="middle" fontSize={11} fill="var(--text-1)" fontWeight={700}>{fmtN(kpiVolPrev,0)}</text>
                            <text x={CX} y={CY + 20} textAnchor="middle" fontSize={8} fill="var(--text-3)">{unitLabel === "sc" ? "sacas" : unitLabel}</text>
                          </svg>
                          <div style={{ display: "flex", flexDirection: "column", gap: 4, width: "100%", marginTop: 6 }}>
                            {donutSegs.map(seg => (
                              <div key={seg.label} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10 }}>
                                <div style={{ width: 8, height: 8, borderRadius: 2, background: seg.cor, flexShrink: 0 }} />
                                <span style={{ color: "var(--text-2)", flex: 1 }}>{seg.label}</span>
                                <span style={{ fontWeight: 700, color: "var(--text-1)", fontVariantNumeric: "tabular-nums" }}>{fmtN((seg.sc/donutTotal)*100,0)}%</span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <OperationalButton data-arato-button="secondary" onClick={() => setModalComprHa(true)} style={{ padding: "6px 10px", marginBottom: 8, border: "1px solid var(--border)", borderRadius: 6, background: "var(--bg-card)", color: "var(--text-1)", cursor: "pointer", fontSize: 12 }}>Detalhar compromissos por hectare</OperationalButton>
                        {/* KPI 2×3 grid */}
                        {(() => {
                          const totalArea = pcRows.reduce((s, r) => s + r.area, 0);
                          const scHaCompr = totalArea > 0 ? kpiCompr / totalArea : 0;
                          const scHaPrec  = kpiVolPrev > 0 ? kpiFatPrev / kpiVolPrev : 0;
                          return (
                            <div data-arato-kpis="true" style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gridTemplateRows: "1fr 1fr", gap: 8 }}>
                              {[
                                { label: "Volume Previsto",     val: fmtVol(kpiVolPrev),  sub: `${fmtN(totalArea,0)} ha plantados`, cor: "#111111", bg: "#EBF3FC", click: undefined as (() => void) | undefined },
                                { label: "Faturamento Previsto",val: fmtR(kpiFatPrev),    sub: kpiVolPrev>0?`${fmtR2(scHaPrec)}/${unitLabel}`:"", cor: "#14532D", bg: "#ECFDF5", click: undefined },
                                { label: "Comprometido / ha",   val: `${fmtN(scHaCompr,1)} ${unitHa}`, sub: `${fmtVol(kpiCompr)} · ${fmtN(kpiVolPrev>0?(kpiCompr/kpiVolPrev)*100:0,0)}% do previsto`, cor: "#7A5200", bg: "#FBF3E0", click: () => setModalComprHa(true) },
                                { label: "Disponível p/ venda", val: fmtVol(kpiDisp),     sub: `${totalArea>0?fmtN(kpiDisp/totalArea,1):0} ${unitHa} · ${fmtN(kpiVolPrev>0?(kpiDisp/kpiVolPrev)*100:0,0)}%`, cor: kpiDisp/Math.max(kpiVolPrev,1)>0.3?"#16A34A":"#E24B4A", bg: kpiDisp/Math.max(kpiVolPrev,1)>0.3?"#ECFDF5":"#FCEBEB", click: undefined },
                                { label: "Valor a Faturar",     val: fmtR(kpiDisp * scHaPrec), sub: "baseado no preço médio", cor: "#14532D", bg: "#F0FFF4", click: undefined },
                                { label: "Colhido",             val: kpiColhido>0?fmtVol(kpiColhido):"Aguardando", sub: kpiColhido>0?`${fmtN(kpiVolPrev>0?(kpiColhido/kpiVolPrev)*100:0,0)}% do previsto`:"", cor: kpiColhido>0?"#0D9488":"var(--text-3)", bg: kpiColhido>0?"#F0FDFA":"var(--bg-card)", click: undefined },
                              ].map(k => (
                                <div key={k.label} onClick={k.click}
                                  style={{ background: k.bg, borderRadius: 9, padding: "10px 13px", border: k.click ? "1.5px solid #C9921B" : "0.5px solid var(--border)", cursor: k.click ? "pointer" : "default", position: "relative" }}>
                                  <div style={{ fontSize: 9, color: "var(--text-3)", fontWeight: 700, textTransform: "uppercase", letterSpacing: ".04em", marginBottom: 4, paddingRight: k.click ? 18 : 0 }}>{k.label}</div>
                                  <div style={{ fontSize: 15, fontWeight: 700, color: k.cor, fontVariantNumeric: "tabular-nums" }}>{k.val}</div>
                                  {k.sub && <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 2 }}>{k.sub}</div>}
                                  {k.click && <div style={{ position: "absolute", top: 8, right: 10, fontSize: 11, color: "#C9921B", fontWeight: 700 }}>▸</div>}
                                </div>
                              ))}
                            </div>
                          );
                        })()}
                      </div>

                      {/* ── Row 2: Barras horizontais por produto (interativas) ── */}
                      <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", marginBottom: 14, overflow: "hidden" }}>
                        <div style={{ padding: "10px 16px", borderBottom: "0.5px solid var(--bg-tag)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                          <span style={{ fontWeight: 700, fontSize: 12, color: "var(--text-1)" }}>Posição por Produto</span>
                          <div style={{ display: "flex", gap: 10, fontSize: 9 }}>
                            {[{ cor: "#C9921B", lbl: "Arrendamento" }, { cor: "#111111", lbl: "Venda" }, { cor: "#7C3AED", lbl: "Barter" }, ...(kpiCctG > 0 ? [{ cor: "#E24B4A", lbl: "C. Terra" }] : []), { cor: "#86EFAC", lbl: "Disponível" }].map(x => (
                              <span key={x.lbl} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                                <div style={{ width: 8, height: 8, borderRadius: 2, background: x.cor }} />
                                <span style={{ color: "var(--text-3)" }}>{x.lbl}</span>
                              </span>
                            ))}
                          </div>
                        </div>
                        <div style={{ padding: "12px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
                          {commSummary.map(cs => {
                            const tot = cs.volPrev || 1;
                            const isActive = !pcCultFiltro || pcCultFiltro === cs.comm;
                            return (
                              <div key={cs.comm} onClick={() => setPcCultFiltro(pcCultFiltro === cs.comm ? "" : cs.comm)}
                                style={{ cursor: "pointer", opacity: isActive ? 1 : 0.4, transition: "opacity .15s" }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
                                  <div style={{ width: 8, height: 8, borderRadius: 2, background: COMM_COR(cs.comm), flexShrink: 0 }} />
                                  <span style={{ fontSize: 11, fontWeight: 700, color: "var(--text-1)", minWidth: 180 }}>{cs.comm}</span>
                                  <span style={{ fontSize: 10, color: "var(--text-3)", marginLeft: "auto" }}>
                                    {fmtVol(cs.volPrev)} · {fmtR(cs.fatPrev)} · preço médio {fmtR2(cs.precMed)}/{unitLabel}
                                  </span>
                                </div>
                                <div style={{ display: "flex", height: 16, borderRadius: 4, overflow: "hidden", background: "#F0F4F8" }}>
                                  {cs.arr      > 0 && <div style={{ width: `${(cs.arr/tot)*100}%`,       background: "#C9921B" }} title={`Arrendamento: ${fmtVol(cs.arr)}`} />}
                                  {cs.venda    > 0 && <div style={{ width: `${(cs.venda/tot)*100}%`,     background: "#111111" }} title={`Venda: ${fmtVol(cs.venda)}`} />}
                                  {cs.barter   > 0 && <div style={{ width: `${(cs.barter/tot)*100}%`,   background: "#7C3AED" }} title={`Barter: ${fmtVol(cs.barter)}`} />}
                                  {((cs as {cctG?:number}).cctG ?? 0) > 0 && <div style={{ width: `${(((cs as {cctG?:number}).cctG!)/tot)*100}%`, background: "#E24B4A" }} title={`Compra de Terra: ${fmtVol((cs as {cctG?:number}).cctG!)}`} />}
                                  {cs.disponivel>0 && <div style={{ width: `${(cs.disponivel/tot)*100}%`,background: "#86EFAC" }} title={`Disponível: ${fmtVol(cs.disponivel)}`} />}
                                </div>
                                <div style={{ display: "flex", gap: 14, marginTop: 3, fontSize: 9, color: "var(--text-3)" }}>
                                  {cs.arr     > 0 && <span style={{ color: "#C9921B" }}>Arr: {fmtVol(cs.arr)} ({fmtN((cs.arr/tot)*100,0)}%)</span>}
                                  {cs.venda   > 0 && <span style={{ color: "#111111" }}>Venda: {fmtVol(cs.venda)} ({fmtN((cs.venda/tot)*100,0)}%)</span>}
                                  {cs.barter  > 0 && <span style={{ color: "#7C3AED" }}>Barter: {fmtVol(cs.barter)} ({fmtN((cs.barter/tot)*100,0)}%)</span>}
                                  {((cs as {cctG?:number}).cctG ?? 0) > 0 && <span style={{ color: "#E24B4A" }}>C. Terra: {fmtVol((cs as {cctG?:number}).cctG!)} ({fmtN(((cs as {cctG?:number}).cctG!/tot)*100,0)}%)</span>}
                                  {cs.disponivel>0 && <span style={{ color: "#16A34A" }}>Disp: {fmtVol(cs.disponivel)} ({fmtN((cs.disponivel/tot)*100,0)}%)</span>}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* ── Row 3: Pivot Fazenda × Produto ── */}
                      {fazIds.length > 0 && commKeys.length > 0 && (
                        <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", marginBottom: 14, overflow: "hidden" }}>
                          <div style={{ padding: "10px 16px", borderBottom: "0.5px solid var(--bg-tag)" }}>
                            <span style={{ fontWeight: 700, fontSize: 12, color: "var(--text-1)" }}>Por Fazenda × Produto</span>
                          </div>
                          <div data-arato-grid-container="true" style={{ overflowX: "auto" }}>
                            <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
                              <thead>
                                <tr style={{ background: "var(--bg-tag)" }}>
                                  <th style={{ padding: "7px 12px", textAlign: "left", fontSize: 10, fontWeight: 700, color: "var(--text-3)", whiteSpace: "nowrap" }}>Fazenda</th>
                                  {commKeys.map(c => (
                                    <th key={c} colSpan={3} style={{ padding: "7px 10px", textAlign: "center", fontSize: 10, fontWeight: 700, color: COMM_COR(c), background: COMM_BG(c), borderLeft: "1px solid var(--border)", whiteSpace: "nowrap" }}>{c}</th>
                                  ))}
                                </tr>
                                <tr style={{ background: "var(--bg-tag)" }}>
                                  <th style={{ padding: "5px 12px" }} />
                                  {commKeys.map(c => (
                                    ["Previsto", "Venda", "Disponível"].map(sub => (
                                      <th key={`${c}-${sub}`} style={{ padding: "5px 8px", textAlign: "right", fontSize: 9, fontWeight: 600, color: "var(--text-3)", borderLeft: sub === "Previsto" ? "1px solid var(--border)" : "none", whiteSpace: "nowrap" }}>{sub} ({unidProd(c, cultMap).label})</th>
                                    ))
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {fazIds.map((fid, fi) => {
                                  const fNome = fazendas.find(f => f.id === fid)?.nome ?? fid;
                                  const rows  = pcRows.filter(r => r.fazId === fid);
                                  return (
                                    <tr key={fid} style={{ borderTop: fi > 0 ? "0.5px solid var(--border-row)" : "none" }}>
                                      <td style={{ padding: "7px 12px", fontWeight: 600, color: "var(--text-1)", whiteSpace: "nowrap" }}>{fNome}</td>
                                      {commKeys.map(c => {
                                        const cRows = rows.filter(r => r.comm === c);
                                        const vol  = cRows.reduce((s,r) => s + r.volPrev, 0);
                                        const vnd  = cRows.reduce((s,r) => s + r.venda, 0);
                                        const disp = Math.max(0, vol - vnd);
                                        return vol === 0 ? (
                                          <td key={c} colSpan={3} style={{ padding: "7px 8px", textAlign: "center", color: "var(--text-3)", fontSize: 10, borderLeft: "1px solid var(--border)" }}>—</td>
                                        ) : (
                                          <>
                                            <td key={`${c}-v`} style={{ padding: "7px 8px", textAlign: "right", fontWeight: 600, color: "#111111", borderLeft: "1px solid var(--border)", fontVariantNumeric: "tabular-nums" }}>{fmtN(vol,0)}</td>
                                            <td key={`${c}-s`} style={{ padding: "7px 8px", textAlign: "right", color: "#7C3AED", fontVariantNumeric: "tabular-nums" }}>{vnd > 0 ? fmtN(vnd,0) : "—"}</td>
                                            <td key={`${c}-d`} style={{ padding: "7px 8px", textAlign: "right", color: disp>0?"#16A34A":"var(--text-3)", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{fmtN(disp,0)}</td>
                                          </>
                                        );
                                      })}
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </OperationalGrid>
                          </div>
                        </div>
                      )}

                      {/* ── Row 4: Originação de Barter ── */}
                      {barterRows.length > 0 && (
                        <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", marginBottom: 14, overflow: "hidden" }}>
                          <div style={{ padding: "10px 16px", borderBottom: "0.5px solid var(--bg-tag)", display: "flex", alignItems: "center", gap: 8 }}>
                            <div style={{ width: 8, height: 8, borderRadius: 2, background: "#7C3AED" }} />
                            <span style={{ fontWeight: 700, fontSize: 12, color: "var(--text-1)" }}>Originação de Barter</span>
                            <span style={{ fontSize: 10, color: "var(--text-3)" }}>produto agrícola e safra de origem do compromisso</span>
                          </div>
                          <div data-arato-grid-container="true" style={{ overflowX: "auto" }}>
                            <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
                              <thead>
                                <tr style={{ background: "var(--bg-tag)" }}>
                                  {["Fazenda","Produto / Commodity","Ano Safra","Fornecedor","Sacas comprometidas","Valor"].map(h => (
                                    <th key={h} style={{ padding: "7px 12px", textAlign: h==="Sacas comprometidas"||h==="Valor"?"right":"left", fontSize: 10, fontWeight: 700, color: "var(--text-3)" }}>{h}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {barterRows.map((l, i) => {
                                  const fNome = fazendas.find(f => f.id === l.fazenda_id)?.nome ?? l.fazenda_id;
                                  const comm  = culturaToCommodity(l.cultura_barter ?? "", cultMap);
                                  const anoDesc = anosSafra.find(a => a.id === l.ano_safra_id)?.descricao ?? (l.ano_safra_id ? "Safra vinculada" : "Não vinculada");
                                  const val   = l.valor ?? 0;
                                  return (
                                    <tr key={i} style={{ borderTop: i>0?"0.5px solid var(--border-row)":"none" }}>
                                      <td style={{ padding: "7px 12px", color: "var(--text-2)", whiteSpace: "nowrap" }}>{fNome}</td>
                                      <td style={{ padding: "7px 12px" }}>
                                        <span style={{ background: commColor(comm).bg, color: commColor(comm).cor, borderRadius: 4, padding: "2px 7px", fontSize: 10, fontWeight: 700 }}>{comm}</span>
                                      </td>
                                      <td style={{ padding: "7px 12px", color: "var(--text-2)" }}>{anoDesc}</td>
                                      <td style={{ padding: "7px 12px", color: "var(--text-2)" }}>{l.descricao || "—"}</td>
                                      <td style={{ padding: "7px 12px", textAlign: "right", fontWeight: 700, color: "#7C3AED", fontVariantNumeric: "tabular-nums" }}>{fmtN(l.sacas||0,0)} {unidProd(culturaToCommodity(l.cultura_barter ?? "", cultMap), cultMap).label}</td>
                                      <td style={{ padding: "7px 12px", textAlign: "right", color: "var(--text-2)", fontVariantNumeric: "tabular-nums" }}>{val>0?fmtR(val):"—"}</td>
                                    </tr>
                                  );
                                })}
                                <tr style={{ borderTop: "1.5px solid var(--border-table)", background: "#F5F3FF" }}>
                                  <td colSpan={4} style={{ padding: "7px 12px", fontWeight: 700, color: "#7C3AED", fontSize: 11 }}>Total Barter</td>
                                  <td style={{ padding: "7px 12px", textAlign: "right", fontWeight: 700, color: "#7C3AED", fontVariantNumeric: "tabular-nums" }}>{fmtVol(barterRows.reduce((s,l)=>s+(l.sacas||0),0))}</td>
                                  <td />
                                </tr>
                              </tbody>
                            </OperationalGrid>
                          </div>
                        </div>
                      )}

                      {/* ── Row 5: Tabela por ciclo ── */}
                      <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", overflow: "hidden" }}>
                        <div style={{ padding: "10px 16px", borderBottom: "0.5px solid var(--bg-tag)", display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ fontWeight: 700, fontSize: 12, color: "var(--text-1)" }}>Detalhe por Ciclo</span>
                          <span style={{ fontSize: 10, color: "var(--text-3)" }}>clique no cabeçalho para ordenar</span>
                        </div>
                        <div data-arato-grid-container="true" style={{ overflowX: "auto" }}>
                          <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
                            <thead>
                              <tr style={{ background: "var(--bg-tag)" }}>
                                <th style={{ padding: "7px 12px", fontSize: 10, fontWeight: 700, color: "var(--text-3)", textAlign: "left", whiteSpace: "nowrap" }}>Fazenda / Ciclo</th>
                                <th style={{ padding: "7px 10px", fontSize: 10, fontWeight: 700, color: "var(--text-3)", textAlign: "left" }}>Produto</th>
                                <th style={{ padding: "7px 10px", fontSize: 10, fontWeight: 700, color: "var(--text-3)", textAlign: "right", whiteSpace: "nowrap" }}>Área</th>
                                {sortTh("volPrev", `Previsto ${unitLabel}`)}
                                {sortTh("fatPrev", "Fat. Prev.")}
                                <th style={{ padding: "7px 10px", fontSize: 10, fontWeight: 700, color: "#C9921B", textAlign: "right", whiteSpace: "nowrap" }}>Arrendamento</th>
                                {sortTh("venda",   "Venda")}
                                <th style={{ padding: "7px 10px", fontSize: 10, fontWeight: 700, color: "#7C3AED", textAlign: "right" }}>Barter</th>
                                {kpiCctG > 0 && <th style={{ padding: "7px 10px", fontSize: 10, fontWeight: 700, color: "#E24B4A", textAlign: "right", whiteSpace: "nowrap" }}>C. Terra</th>}
                                {sortTh("disp",    "Disponível")}
                                {sortTh("colhido", "Colhido")}
                              </tr>
                            </thead>
                            <tbody>
                              {sortedRows.map((r, i) => {
                                const commCS  = commSummary.find(cs => cs.comm === r.comm);
                                const baseVol = pcRows.filter(x => x.comm === r.comm && x.fazId === r.fazId).reduce((s,x)=>s+x.volPrev,0) || 1;
                                const peso    = r.volPrev / baseVol;
                                const rowArr  = commCS ? Math.round(commCS.arr    * peso) : 0;
                                const rowBart = commCS ? Math.round(commCS.barter * peso) : 0;
                                const rowCct  = commCS ? Math.round((commCS as {cctG?:number}).cctG ?? 0 * peso) : 0;
                                const disp    = Math.max(0, r.volPrev - r.venda - rowArr - rowBart - rowCct);
                                const dispPct = r.volPrev > 0 ? (disp / r.volPrev) * 100 : 0;
                                return (
                                  <tr key={r.cId} style={{ borderTop: i>0?"0.5px solid var(--border-row)":"none" }}>
                                    <td style={{ padding: "7px 12px" }}>
                                      <div style={{ fontSize: 9, color: "var(--text-3)", fontWeight: 600 }}>{r.fazNome}</div>
                                      <div style={{ fontWeight: 600, color: "var(--text-1)" }}>{r.descricao}</div>
                                    </td>
                                    <td style={{ padding: "7px 10px" }}>
                                      <span style={{ background: COMM_BG(r.comm), color: COMM_COR(r.comm), borderRadius: 4, padding: "2px 6px", fontSize: 9, fontWeight: 700 }}>{r.comm}</span>
                                    </td>
                                    <td style={{ padding: "7px 10px", textAlign: "right", color: "var(--text-2)", whiteSpace: "nowrap" }}>{fmtN(r.area,0)} ha</td>
                                    <td style={{ padding: "7px 10px", textAlign: "right", fontWeight: 600, color: "#111111", fontVariantNumeric: "tabular-nums" }}>{r.volPrev>0?fmtN(r.volPrev,0):"—"}</td>
                                    <td style={{ padding: "7px 10px", textAlign: "right", color: "#14532D", fontVariantNumeric: "tabular-nums" }}>{r.fatPrev>0?fmtR(r.fatPrev):"—"}</td>
                                    <td style={{ padding: "7px 10px", textAlign: "right", color: "#C9921B", fontVariantNumeric: "tabular-nums" }}>
                                      {rowArr > 0 ? <span>{fmtN(rowArr,0)} <span style={{ fontSize: 9, color: "var(--text-3)" }}>({fmtN(r.volPrev>0?(rowArr/r.volPrev)*100:0,0)}%)</span></span> : <span style={{ color: "var(--text-3)" }}>—</span>}
                                    </td>
                                    <td style={{ padding: "7px 10px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                                      {r.venda > 0
                                        ? <span style={{ color: "#111111", fontWeight: 600 }}>{fmtN(r.venda,0)} <span style={{ fontSize: 9, color: "var(--text-3)", fontWeight: 400 }}>({r.volPrev>0?fmtN((r.venda/r.volPrev)*100,0):0}%)</span></span>
                                        : <span style={{ color: "var(--text-3)" }}>—</span>}
                                    </td>
                                    <td style={{ padding: "7px 10px", textAlign: "right", color: "#7C3AED", fontVariantNumeric: "tabular-nums" }}>
                                      {rowBart > 0 ? <span>{fmtN(rowBart,0)} <span style={{ fontSize: 9, color: "var(--text-3)" }}>({fmtN(r.volPrev>0?(rowBart/r.volPrev)*100:0,0)}%)</span></span> : <span style={{ color: "var(--text-3)" }}>—</span>}
                                    </td>
                                    {kpiCctG > 0 && <td style={{ padding: "7px 10px", textAlign: "right", color: "#E24B4A", fontVariantNumeric: "tabular-nums" }}>
                                      {rowCct > 0 ? <span>{fmtN(rowCct,0)} <span style={{ fontSize: 9, color: "var(--text-3)" }}>({fmtN(r.volPrev>0?(rowCct/r.volPrev)*100:0,0)}%)</span></span> : <span style={{ color: "var(--text-3)" }}>—</span>}
                                    </td>}
                                    <td style={{ padding: "7px 10px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                                      <span style={{ color: dispPct>30?"#16A34A":dispPct>10?"#C9921B":"#E24B4A", fontWeight: 600 }}>
                                        {fmtN(disp,0)} <span style={{ fontSize: 9, fontWeight: 400 }}>({fmtN(dispPct,0)}%)</span>
                                      </span>
                                    </td>
                                    <td style={{ padding: "7px 10px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                                      {r.colhido>0
                                        ? <span style={{ color: "#16A34A", fontWeight: 600 }}>{fmtN(r.colhido,0)} {unitLabel} <span style={{ fontSize: 9, fontWeight: 400, color: "var(--text-3)" }}>({r.volPrev>0?fmtN((r.colhido/r.volPrev)*100,0):0}%)</span></span>
                                        : <span style={{ color: "var(--text-3)", fontSize: 10 }}>Aguardando</span>}
                                    </td>
                                  </tr>
                                );
                              })}
                              <tr style={{ borderTop: "1.5px solid var(--border-table)", background: "#E8E8E8" }}>
                                <td colSpan={2} style={{ padding: "7px 12px", fontWeight: 700, fontSize: 11, color: "#111111" }}>TOTAL</td>
                                <td style={{ padding: "7px 10px", textAlign: "right", fontWeight: 600, color: "var(--text-1)" }}>{fmtN(pcRows.reduce((s,r)=>s+r.area,0),0)} ha</td>
                                <td style={{ padding: "7px 10px", textAlign: "right", fontWeight: 700, color: "#111111", fontVariantNumeric: "tabular-nums" }}>{fmtN(kpiVolPrev,0)}</td>
                                <td style={{ padding: "7px 10px", textAlign: "right", fontWeight: 700, color: "#14532D", fontVariantNumeric: "tabular-nums" }}>{fmtR(kpiFatPrev)}</td>
                                <td style={{ padding: "7px 10px", textAlign: "right", fontWeight: 700, color: "#C9921B", fontVariantNumeric: "tabular-nums" }}>{fmtN(kpiArr,0)}</td>
                                <td style={{ padding: "7px 10px", textAlign: "right", fontWeight: 700, color: "#111111", fontVariantNumeric: "tabular-nums" }}>{fmtN(kpiVenda,0)}</td>
                                <td style={{ padding: "7px 10px", textAlign: "right", fontWeight: 700, color: "#7C3AED", fontVariantNumeric: "tabular-nums" }}>{fmtN(kpiBarter,0)}</td>
                                {kpiCctG > 0 && <td style={{ padding: "7px 10px", textAlign: "right", fontWeight: 700, color: "#E24B4A", fontVariantNumeric: "tabular-nums" }}>{fmtN(kpiCctG,0)}</td>}
                                <td style={{ padding: "7px 10px", textAlign: "right", fontWeight: 700, color: "#16A34A", fontVariantNumeric: "tabular-nums" }}>{fmtN(kpiDisp,0)}</td>
                                <td style={{ padding: "7px 10px", textAlign: "right", fontWeight: 700, color: kpiColhido>0?"#16A34A":"var(--text-3)", fontVariantNumeric: "tabular-nums" }}>{kpiColhido>0?fmtN(kpiColhido,0):"—"}</td>
                              </tr>
                            </tbody>
                          </OperationalGrid>
                        </div>
                      </div>

                      {/* ── Modal: Comprometido por Hectare ── */}
                      {modalComprHa && (() => {
                        const totalArea = pcRows.reduce((s, r) => s + r.area, 0) || 1;
                        const cats = [
                          { label: "Arrendamento", sc: kpiArr,    cor: "#C9921B", bg: "#FBF3E0" },
                          { label: "Venda fixada",  sc: kpiVenda,  cor: "#111111", bg: "#E8E8E8" },
                          { label: "Barter",        sc: kpiBarter, cor: "#7C3AED", bg: "#F5F3FF" },
                          ...(kpiCctG > 0 ? [{ label: "Compra de Terra (grãos)", sc: kpiCctG, cor: "#E24B4A", bg: "#FCEBEB" }] : []),
                          { label: "Total comprometido", sc: kpiCompr, cor: "#7A5200", bg: "#FBF3E0" },
                          { label: "Disponível",    sc: kpiDisp,   cor: "#16A34A", bg: "#ECFDF5" },
                          { label: "Previsto total",sc: kpiVolPrev,cor: "#111111", bg: "#EBF3FC" },
                        ];

                        const fazNomeAtual = fazenda?.nome ?? "—";
                        const anoDesc = anosSafra.find(a => a.id === filtroAnoSafraId)?.descricao ?? "";

                        function imprimirComprHa() {
                          const prodRows = commSummary.map(cs => {
                            const areaComm = pcRows.filter(r => r.comm === cs.comm).reduce((s, r) => s + r.area, 0) || 1;
                            return `<tr>
                              <td style="padding:6px 10px;border-bottom:0.5px solid #eee;">
                                <span style="background:${COMM_BG(cs.comm)};color:${COMM_COR(cs.comm)};border-radius:4px;padding:2px 7px;font-size:10px;font-weight:700;">${cs.comm}</span>
                              </td>
                              <td style="padding:6px 10px;text-align:right;border-bottom:0.5px solid #eee;">${fmtN(areaComm,0)}</td>
                              <td style="padding:6px 10px;text-align:right;font-weight:600;color:#111111;border-bottom:0.5px solid #eee;">${fmtN(cs.volPrev/areaComm,1)}</td>
                              <td style="padding:6px 10px;text-align:right;color:#C9921B;border-bottom:0.5px solid #eee;">${cs.arr>0?fmtN(cs.arr/areaComm,1):'—'}</td>
                              <td style="padding:6px 10px;text-align:right;color:#111111;border-bottom:0.5px solid #eee;">${cs.venda>0?fmtN(cs.venda/areaComm,1):'—'}</td>
                              <td style="padding:6px 10px;text-align:right;color:#7C3AED;border-bottom:0.5px solid #eee;">${cs.barter>0?fmtN(cs.barter/areaComm,1):'—'}</td>
                              <td style="padding:6px 10px;text-align:right;font-weight:700;color:#7A5200;border-bottom:0.5px solid #eee;">${fmtN(cs.comprTotal/areaComm,1)}</td>
                              <td style="padding:6px 10px;text-align:right;font-weight:700;color:${cs.disponivel>0?'#16A34A':'#E24B4A'};border-bottom:0.5px solid #eee;">${fmtN(cs.disponivel/areaComm,1)}</td>
                            </tr>`;
                          }).join("");

                          const catRows = cats.map(c => {
                            const scHa = c.sc / totalArea;
                            const pct  = kpiVolPrev > 0 ? (c.sc / kpiVolPrev) * 100 : 0;
                            const isTot = c.label.includes("Total");
                            const isFim = c.label.includes("Previsto");
                            const rowBg = (isTot || isFim) ? c.bg : "transparent";
                            const fw = (isTot || isFim) ? "700" : "400";
                            const barW = Math.min(100, pct);
                            return `<tr style="background:${rowBg};">
                              <td style="padding:7px 12px;border-top:${isTot||isFim?'1.5px solid #ccc':'0.5px solid #eee'};">
                                <span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${c.cor};margin-right:8px;vertical-align:middle;"></span>
                                <span style="font-weight:${fw};color:${isTot||isFim?c.cor:'#1a1a1a'};">${c.label}</span>
                              </td>
                              <td style="padding:7px 12px;text-align:right;font-weight:${fw};color:${c.cor};border-top:${isTot||isFim?'1.5px solid #ccc':'0.5px solid #eee'};">${c.sc>0?fmtN(c.sc,0):'—'}</td>
                              <td style="padding:7px 12px;text-align:right;font-weight:${fw};color:${c.cor};border-top:${isTot||isFim?'1.5px solid #ccc':'0.5px solid #eee'};">${c.sc>0?fmtN(scHa,1):'—'}</td>
                              <td style="padding:7px 12px;text-align:right;color:#555;border-top:${isTot||isFim?'1.5px solid #ccc':'0.5px solid #eee'};">${c.sc>0?fmtN(pct,1)+'%':'—'}</td>
                              <td style="padding:7px 12px;border-top:${isTot||isFim?'1.5px solid #ccc':'0.5px solid #eee'};">
                                <div style="width:${barW}%;min-width:${pct>0?3:0}px;height:7px;border-radius:3px;background:${c.cor};"></div>
                              </td>
                            </tr>`;
                          }).join("");

                          const logoUrl = window.location.origin + "/logo_Arato_Nova.png";
                          const dataHora = new Date().toLocaleString("pt-BR", { dateStyle:"short", timeStyle:"short" });

                          const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">
                            <title>Comprometido por Hectare — ${fazNomeAtual}</title>
                            <style>
                              * { margin:0; padding:0; box-sizing:border-box; }
                              body { font-family: system-ui, Arial, sans-serif; font-size: 12px; color: #1a1a1a; padding: 28px 32px; }
                              @page { size: A4 landscape; margin: 18mm 18mm; }
                              @media print { body { padding: 0; } }
                              table { width:100%; border-collapse:collapse; }
                              th { background:#f4f6fa; font-size:10px; font-weight:700; color:#555; text-transform:uppercase; letter-spacing:.04em; }
                            </style>
                          </head><body>
                            <!-- CABEÇALHO -->
                            <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #111111;padding-bottom:12px;margin-bottom:20px;">
                              <div>
                                <div style="font-size:11px;color:#666;font-weight:600;text-transform:uppercase;letter-spacing:.06em;margin-bottom:4px;">${fazNomeAtual}${anoDesc ? " · Safra " + anoDesc : ""}</div>
                                <div style="font-size:22px;font-weight:800;color:#111111;">Comprometido por Hectare</div>
                                <div style="font-size:10px;color:#888;margin-top:4px;">${fmtN(totalArea,0)} ha · ${pcRows.length} ciclo${pcRows.length!==1?"s":""} · Gerado em ${dataHora}</div>
                              </div>
                              <img src="${logoUrl}" alt="Arato" style="height:36px;object-fit:contain;" />
                            </div>

                            <!-- INDICADOR GRANDE -->
                            <div style="display:flex;gap:28px;align-items:center;background:#FBF3E0;border-radius:10px;padding:16px 20px;margin-bottom:20px;">
                              <div style="min-width:200px;">
                                <div style="font-size:10px;color:#7A5200;font-weight:700;text-transform:uppercase;letter-spacing:.05em;margin-bottom:6px;">Comprometido total</div>
                                <div style="font-size:36px;font-weight:800;color:#7A5200;line-height:1;">${fmtN(kpiCompr/totalArea,1)} <span style="font-size:18px;font-weight:600;">sc/ha</span></div>
                                <div style="font-size:11px;color:#7A5200;margin-top:6px;">${fmtN(kpiCompr,0)} sc · ${fmtN(kpiVolPrev>0?(kpiCompr/kpiVolPrev)*100:0,1)}% do volume previsto</div>
                              </div>
                              <div style="flex:1;">
                                <div style="display:flex;height:16px;border-radius:5px;overflow:hidden;background:#e8ecf1;">
                                  ${kpiArr>0?`<div style="width:${(kpiArr/kpiVolPrev)*100}%;background:#C9921B;"></div>`:''}
                                  ${kpiVenda>0?`<div style="width:${(kpiVenda/kpiVolPrev)*100}%;background:#111111;"></div>`:''}
                                  ${kpiBarter>0?`<div style="width:${(kpiBarter/kpiVolPrev)*100}%;background:#7C3AED;"></div>`:''}
                                  ${kpiDisp>0?`<div style="width:${(kpiDisp/kpiVolPrev)*100}%;background:#86EFAC;"></div>`:''}
                                </div>
                                <div style="display:flex;gap:16px;margin-top:8px;flex-wrap:wrap;">
                                  ${[{cor:"#C9921B",lbl:"Arrendamento",v:kpiArr},{cor:"#111111",lbl:"Venda",v:kpiVenda},{cor:"#7C3AED",lbl:"Barter",v:kpiBarter},{cor:"#86EFAC",lbl:"Disponível",v:kpiDisp}]
                                    .filter(x=>x.v>0).map(x=>`<span style="display:flex;align-items:center;gap:5px;font-size:10px;"><span style="width:10px;height:10px;border-radius:2px;background:${x.cor};display:inline-block;"></span><span style="color:#333;">${x.lbl}: <strong>${fmtN(x.v,0)} sc</strong></span></span>`).join("")}
                                </div>
                                <div style="display:flex;justify-content:space-between;font-size:9px;color:#888;margin-top:4px;"><span>0 sc/ha</span><span>Previsto: ${fmtN(kpiVolPrev/totalArea,1)} sc/ha</span></div>
                              </div>
                            </div>

                            <!-- DUAS COLUNAS: Categorias + Por produto -->
                            <div style="display:grid;grid-template-columns:1fr 1fr;gap:24px;align-items:start;">
                              <!-- Categorias -->
                              <div>
                                <div style="font-size:10px;font-weight:700;color:#555;text-transform:uppercase;letter-spacing:.04em;margin-bottom:8px;">Categorias de comprometimento</div>
                                <table>
                                  <thead><tr>
                                    <th style="padding:6px 10px;text-align:left;">Categoria</th>
                                    <th style="padding:6px 10px;text-align:right;">Sacas</th>
                                    <th style="padding:6px 10px;text-align:right;">sc/ha</th>
                                    <th style="padding:6px 10px;text-align:right;">% Prev.</th>
                                    <th style="padding:6px 10px;width:80px;"></th>
                                  </tr></thead>
                                  <tbody>${catRows}</tbody>
                                </table>
                              </div>

                              <!-- Por produto -->
                              ${commSummary.length > 0 ? `
                              <div>
                                <div style="font-size:10px;font-weight:700;color:#555;text-transform:uppercase;letter-spacing:.04em;margin-bottom:8px;">Por Produto Agrícola (sc/ha)</div>
                                <table>
                                  <thead><tr>
                                    <th style="padding:6px 10px;text-align:left;">Produto</th>
                                    <th style="padding:6px 10px;text-align:right;">ha</th>
                                    <th style="padding:6px 10px;text-align:right;">Prev.</th>
                                    <th style="padding:6px 10px;text-align:right;">Arr.</th>
                                    <th style="padding:6px 10px;text-align:right;">Venda</th>
                                    <th style="padding:6px 10px;text-align:right;">Barter</th>
                                    <th style="padding:6px 10px;text-align:right;">Compr.</th>
                                    <th style="padding:6px 10px;text-align:right;">Disp.</th>
                                  </tr></thead>
                                  <tbody>${prodRows}</tbody>
                                </table>
                              </div>` : ''}
                            </div>

                            <!-- RODAPÉ -->
                            <div style="margin-top:24px;padding-top:10px;border-top:0.5px solid #ddd;display:flex;justify-content:space-between;font-size:9px;color:#aaa;">
                              <span>Arato — Sistema de Gestão Agrícola</span>
                              <span>${fazNomeAtual} · ${dataHora}</span>
                            </div>
                          </body></html>`;

                          const w = window.open("", "_blank", "width=1100,height=750");
                          if (!w) return;
                          w.document.write(aplicarPadraoRelatorio(html, window.location.origin));
                          w.document.close();
                          w.onload = () => { w.focus(); w.print(); };
                        }

                        return (
                          <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.48)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 3000 }}
                            onClick={() => setModalComprHa(false)}>
                            <div data-arato-dialog="page" style={{ background: "var(--bg-card)", borderRadius: 14, padding: 28, width: 900, maxWidth: "95vw", maxHeight: "88vh", overflowY: "auto" }}
                              onClick={e => e.stopPropagation()}>
                              {/* Header */}
                              <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 }}>
                                <div data-arato-dialog-body="true">
                                  <div data-arato-dialog-body="true" style={{ fontWeight: 700, fontSize: 16, color: "var(--text-1)" }}>Comprometido por Hectare</div>
                                  <div data-arato-dialog-body="true" style={{ fontSize: 12, color: "var(--text-3)", marginTop: 3 }}>
                                    {fmtN(totalArea, 0)} ha · {pcRows.length} ciclo{pcRows.length !== 1 ? "s" : ""} selecionados
                                  </div>
                                </div>
                                <div data-arato-dialog-body="true" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                                  <OperationalButton data-arato-button="primary" onClick={imprimirComprHa}
                                    style={{ padding: "7px 16px", background: "#111111", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, fontSize: 12, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
                                    🖨 Imprimir PDF
                                  </OperationalButton>
                                  <OperationalButton data-arato-button="icon" onClick={() => setModalComprHa(false)}
                                    style={{ background: "none", border: "none", fontSize: 18, cursor: "pointer", color: "var(--text-3)", lineHeight: 1, padding: "0 4px" }}>✕</OperationalButton>
                                </div>
                              </div>

                              {/* Indicador grande */}
                              <div data-arato-dialog-body="true" style={{ background: "#FBF3E0", borderRadius: 12, padding: "16px 20px", marginBottom: 20, display: "flex", alignItems: "center", gap: 20 }}>
                                <div data-arato-dialog-body="true">
                                  <div style={{ fontSize: 11, color: "#7A5200", fontWeight: 700, textTransform: "uppercase", letterSpacing: ".05em" }}>Comprometido total</div>
                                  <div style={{ fontSize: 32, fontWeight: 800, color: "#7A5200", fontVariantNumeric: "tabular-nums", lineHeight: 1.1 }}>
                                    {fmtN(kpiCompr / totalArea, 1)} <span style={{ fontSize: 16, fontWeight: 600 }}>sc/ha</span>
                                  </div>
                                  <div style={{ fontSize: 11, color: "#7A5200", marginTop: 4 }}>
                                    {fmtN(kpiCompr, 0)} sc · {fmtN(kpiVolPrev > 0 ? (kpiCompr / kpiVolPrev) * 100 : 0, 1)}% do volume previsto
                                  </div>
                                </div>
                                {/* Mini barra */}
                                <div data-arato-dialog-body="true" style={{ flex: 1 }}>
                                  <div style={{ display: "flex", height: 14, borderRadius: 4, overflow: "hidden", background: "#F0F4F8" }}>
                                    {kpiArr    > 0 && <div style={{ width: `${(kpiArr/kpiVolPrev)*100}%`,    background: "#C9921B" }} />}
                                    {kpiVenda  > 0 && <div style={{ width: `${(kpiVenda/kpiVolPrev)*100}%`,  background: "#111111" }} />}
                                    {kpiBarter > 0 && <div style={{ width: `${(kpiBarter/kpiVolPrev)*100}%`, background: "#7C3AED" }} />}
                                    {kpiDisp   > 0 && <div style={{ width: `${(kpiDisp/kpiVolPrev)*100}%`,   background: "#86EFAC" }} />}
                                  </div>
                                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", marginTop: 3 }}>
                                    <span>0 sc/ha</span>
                                    <span>Previsto: {fmtN(kpiVolPrev/totalArea, 1)} sc/ha</span>
                                  </div>
                                </div>
                              </div>

                              {/* Tabela por categoria */}
                              <div data-arato-dialog-body="true" style={{ fontWeight: 700, fontSize: 11, color: "var(--text-2)", marginBottom: 8, textTransform: "uppercase", letterSpacing: ".04em" }}>Categorias de comprometimento</div>
                              <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, marginBottom: 20 }}>
                                <thead>
                                  <tr style={{ background: "var(--bg-tag)" }}>
                                    {["Categoria", "Sacas", "sc/ha", "% do Previsto", ""].map(h => (
                                      <th key={h} style={{ padding: "7px 12px", textAlign: h === "Sacas" || h === "sc/ha" || h === "% do Previsto" ? "right" : "left", fontSize: 10, fontWeight: 700, color: "var(--text-3)" }}>{h}</th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {cats.map((c, i) => {
                                    const scHa = c.sc / totalArea;
                                    const pct  = kpiVolPrev > 0 ? (c.sc / kpiVolPrev) * 100 : 0;
                                    const isTot = c.label.includes("Total");
                                    const isFim = c.label.includes("Previsto");
                                    return (
                                      <tr key={c.label} style={{ borderTop: (i > 0 && !isTot) ? "0.5px solid var(--border-row)" : isTot || isFim ? "1.5px solid var(--border-table)" : "none", background: isTot || isFim ? c.bg : "transparent" }}>
                                        <td style={{ padding: "8px 12px", display: "flex", alignItems: "center", gap: 8 }}>
                                          <div style={{ width: 10, height: 10, borderRadius: 2, background: c.cor, flexShrink: 0 }} />
                                          <span style={{ fontWeight: isTot || isFim ? 700 : 400, color: isTot || isFim ? c.cor : "var(--text-1)" }}>{c.label}</span>
                                        </td>
                                        <td style={{ padding: "8px 12px", textAlign: "right", fontVariantNumeric: "tabular-nums", fontWeight: isTot || isFim ? 700 : 400, color: c.cor }}>{c.sc > 0 ? fmtN(c.sc, 0) : "—"}</td>
                                        <td style={{ padding: "8px 12px", textAlign: "right", fontVariantNumeric: "tabular-nums", fontWeight: isTot || isFim ? 700 : 400, color: c.cor }}>{c.sc > 0 ? fmtN(scHa, 1) : "—"}</td>
                                        <td style={{ padding: "8px 12px", textAlign: "right", color: "var(--text-2)" }}>{c.sc > 0 ? `${fmtN(pct, 1)}%` : "—"}</td>
                                        <td style={{ padding: "8px 8px" }}>
                                          {c.sc > 0 && (
                                            <div style={{ width: `${Math.min(100, pct)}%`, minWidth: pct > 0 ? 4 : 2, height: 6, borderRadius: 3, background: c.cor }} />
                                          )}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </OperationalGrid>

                              {/* Breakdown por produto */}
                              {commSummary.length > 1 && (
                                <>
                                  <div style={{ fontWeight: 700, fontSize: 11, color: "var(--text-2)", marginBottom: 8, textTransform: "uppercase", letterSpacing: ".04em" }}>Por Produto Agrícola</div>
                                  <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
                                    <thead>
                                      <tr style={{ background: "var(--bg-tag)" }}>
                                        {["Produto", "Área (ha)", "Prev. sc/ha", "Arr. sc/ha", "Venda sc/ha", "Barter sc/ha", "Compr. sc/ha", "Disp. sc/ha"].map(h => (
                                          <th key={h} style={{ padding: "6px 10px", textAlign: h === "Produto" ? "left" : "right", fontSize: 9, fontWeight: 700, color: "var(--text-3)", whiteSpace: "nowrap" }}>{h}</th>
                                        ))}
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {commSummary.map((cs, i) => {
                                        const areaComm  = pcRows.filter(r => r.comm === cs.comm).reduce((s, r) => s + r.area, 0) || 1;
                                        return (
                                          <tr key={cs.comm} style={{ borderTop: i > 0 ? "0.5px solid var(--border-row)" : "none" }}>
                                            <td style={{ padding: "7px 10px" }}>
                                              <span style={{ background: COMM_BG(cs.comm), color: COMM_COR(cs.comm), borderRadius: 4, padding: "2px 7px", fontSize: 10, fontWeight: 700 }}>{cs.comm}</span>
                                            </td>
                                            <td style={{ padding: "7px 10px", textAlign: "right", color: "var(--text-2)", fontVariantNumeric: "tabular-nums" }}>{fmtN(areaComm, 0)}</td>
                                            <td style={{ padding: "7px 10px", textAlign: "right", fontWeight: 600, color: "#111111", fontVariantNumeric: "tabular-nums" }}>{fmtN(cs.volPrev / areaComm, 1)}</td>
                                            <td style={{ padding: "7px 10px", textAlign: "right", color: "#C9921B", fontVariantNumeric: "tabular-nums" }}>{cs.arr > 0 ? fmtN(cs.arr / areaComm, 1) : "—"}</td>
                                            <td style={{ padding: "7px 10px", textAlign: "right", color: "#111111", fontVariantNumeric: "tabular-nums" }}>{cs.venda > 0 ? fmtN(cs.venda / areaComm, 1) : "—"}</td>
                                            <td style={{ padding: "7px 10px", textAlign: "right", color: "#7C3AED", fontVariantNumeric: "tabular-nums" }}>{cs.barter > 0 ? fmtN(cs.barter / areaComm, 1) : "—"}</td>
                                            <td style={{ padding: "7px 10px", textAlign: "right", fontWeight: 700, color: "#7A5200", fontVariantNumeric: "tabular-nums" }}>{fmtN(cs.comprTotal / areaComm, 1)}</td>
                                            <td style={{ padding: "7px 10px", textAlign: "right", fontWeight: 700, color: cs.disponivel > 0 ? "#16A34A" : "#E24B4A", fontVariantNumeric: "tabular-nums" }}>{fmtN(cs.disponivel / areaComm, 1)}</td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </OperationalGrid>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                    </>);
                  })()}
                </div>
              )}

              {/* ════════ ANÁLISE POR CICLO (view original) ════════ */}
              {abaProducao === "ciclos" && (
                <div>
                  {ciclosFiltrados.length === 0 ? (
                    <div style={{ background: "var(--bg-card)", borderRadius: 12, padding: 48, textAlign: "center", color: "var(--text-3)", border: "0.5px solid var(--border)" }}>
                      Selecione um ano safra para ver a análise de produção por ciclo.
                    </div>
                  ) : (
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))", gap: 14, marginBottom: 20 }}>
                      {ciclosFiltrados.map(ciclo => {
                        const m      = calcCicloMetrics(ciclo.id);
                        const comm   = culturaToCommodity(ciclo.cultura, cultMap);
                        const bm     = getBenchmark(comm) ?? getBenchmark(culturaToCommodity(ciclo.cultura));
                        const devPct = bm && m.scHaEsperado > 0 ? ((m.scHaEsperado - bm.sc_ha) / bm.sc_ha) * 100 : null;
                        const realPct= m.scHaEsperado > 0 && m.scHaReal > 0 ? (m.scHaReal / m.scHaEsperado) * 100 : null;
                        const colhido= m.sacasReais > 0;
                        const fazNome= fazendas.find(f => f.id === ciclo.fazenda_id)?.nome;
                        return (
                          <div key={ciclo.id} style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", overflow: "hidden" }}>
                            <div style={{ padding: "12px 16px", borderBottom: "0.5px solid var(--bg-tag)", display: "flex", justifyContent: "space-between", alignItems: "flex-start", background: "var(--bg-card)" }}>
                              <div>
                                {fazNome && <div style={{ fontSize: 10, color: "var(--text-3)", fontWeight: 600, textTransform: "uppercase", marginBottom: 2 }}>{fazNome}</div>}
                                <div style={{ fontSize: 13, fontWeight: 700, color: "var(--text-1)" }}>{ciclo.descricao}</div>
                                <div style={{ fontSize: 11, color: "#666" }}>{ciclo.cultura}</div>
                              </div>
                              <span style={{ background: colhido ? "#ECFDF5" : "#EBF3FC", color: colhido ? "#14532D" : "#0C447C", borderRadius: 6, padding: "3px 9px", fontSize: 10, fontWeight: 700, flexShrink: 0 }}>
                                {colhido ? "Colhido" : "Em andamento"}
                              </span>
                            </div>
                            <div style={{ padding: "14px 16px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                              <div><div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 3 }}>Área plantada</div><div style={{ fontSize: 17, fontWeight: 700, color: "#111111" }}>{fmtN(m.area,0)} ha</div></div>
                              <div><div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 3 }}>Produção esperada</div><div style={{ fontSize: 17, fontWeight: 700, color: "var(--text-1)" }}>{fmtN(m.prodEsperada,0)} sc</div></div>
                              <div>
                                <div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 3 }}>sc/ha esperado</div>
                                <div style={{ fontSize: 15, fontWeight: 700, color: "var(--text-1)" }}>{m.scHaEsperado > 0 ? fmtN(m.scHaEsperado,1) : "—"}</div>
                                {bm && m.scHaEsperado > 0 && <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 2 }}>benchmark MT: {bm.sc_ha} {bm.unidade}</div>}
                              </div>
                              {colhido ? (
                                <div><div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 3 }}>sc/ha realizado</div><div style={{ fontSize: 15, fontWeight: 700, color: m.scHaReal >= (bm?.sc_ha ?? 0) ? "#16A34A" : "#E24B4A" }}>{fmtN(m.scHaReal,1)}</div></div>
                              ) : (
                                <div><div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 3 }}>vs benchmark MT</div><div style={{ fontSize: 14, fontWeight: 700, color: devPct !== null ? (devPct >= 0 ? "#16A34A" : "#E24B4A") : "var(--text-3)" }}>{devPct !== null ? `${devPct >= 0 ? "+" : ""}${fmtN(devPct,1)}%` : "—"}</div></div>
                              )}
                            </div>
                            {bm && m.scHaEsperado > 0 && (
                              <div style={{ padding: "0 16px 14px" }}>
                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>
                                  <span>0</span><span>benchmark: {bm.sc_ha} {bm.unidade}</span><span>{Math.round(bm.sc_ha * 1.2)}</span>
                                </div>
                                <div style={{ height: 6, borderRadius: 3, background: "var(--bg-tag)", position: "relative", overflow: "hidden" }}>
                                  <div style={{ width: `${pct(m.scHaEsperado, bm.sc_ha * 1.2)}%`, height: "100%", background: "#444444", borderRadius: 3 }} />
                                  <div style={{ position: "absolute", top: 0, left: `${pct(bm.sc_ha, bm.sc_ha * 1.2)}%`, width: 2, height: "100%", background: "#C9921B" }} />
                                </div>
                                {colhido && m.scHaReal > 0 && realPct !== null && <div style={{ marginTop: 6, fontSize: 10, color: "var(--text-2)" }}>Realizado: {fmtN(m.scHaReal,1)} sc/ha — {fmtN(realPct,0)}% da meta</div>}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {(prodTotalEsperada > 0 || sacasTotaisReais > 0) && (
                    <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", padding: "16px 20px" }}>
                      <div style={{ fontWeight: 700, fontSize: 12, color: "var(--text-1)", marginBottom: 12 }}>Consolidado de Produção</div>
                      <div data-arato-kpis="true" style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 14 }}>
                        {[
                          { label: "Área Total",          v: `${fmtN(areaFiltrada,0)} ha`,         color: "#0C447C" },
                          { label: "Produção Projetada",  v: `${fmtN(prodTotalEsperada,0)} sc`,     color: "var(--text-1)" },
                          { label: "Produção Realizada",  v: sacasTotaisReais>0?`${fmtN(sacasTotaisReais,0)} sc`:"Aguardando colheita", color: sacasTotaisReais>0?"#16A34A":"var(--text-3)" },
                          { label: "% Realizado",         v: prodTotalEsperada>0&&sacasTotaisReais>0?`${fmtN((sacasTotaisReais/prodTotalEsperada)*100,1)}%`:"—", color: "#111111" },
                        ].map(k => <div key={k.label}><div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 3 }}>{k.label}</div><div style={{ fontSize: 16, fontWeight: 700, color: k.color }}>{k.v}</div></div>)}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ════════ COLHEITA VS PLANEJADO ════════ */}
              {abaProducao === "colheita" && (() => {
                const totalPrev = todasRows.reduce((s,r) => s + r.volPrev, 0);
                const totalColh = todasRows.reduce((s,r) => s + r.colhido, 0);
                const pctColh   = totalPrev > 0 ? (totalColh / totalPrev) * 100 : 0;
                const ciclosComColh = todasRows.filter(r => r.colhido > 0).length;

                return totalPrev === 0 ? (
                  <div style={{ background: "var(--bg-card)", borderRadius: 12, padding: 48, textAlign: "center", color: "var(--text-3)", border: "0.5px solid var(--border)" }}>
                    Selecione um ano safra com ciclos que tenham produtividade planejada registrada.
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                    {/* KPI resumo */}
                    <div data-arato-kpis="true" style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 10 }}>
                      {[
                        { label: "Previsto total",  val: `${fmtN(totalPrev,0)} sc`,  color: "#111111", bg: "#EBF3FC" },
                        { label: "Colhido total",   val: totalColh>0?`${fmtN(totalColh,0)} sc`:"Ainda não iniciado", color: totalColh>0?"#16A34A":"var(--text-3)", bg: totalColh>0?"#ECFDF5":"var(--bg-card)" },
                        { label: "% Realizado",     val: totalColh>0?`${fmtN(pctColh,1)}%`:"—", color: pctColh>=100?"#16A34A":pctColh>=70?"#C9921B":"var(--text-3)", bg: "var(--bg-card)" },
                        { label: "Ciclos c/ colheita", val: `${ciclosComColh} / ${todasRows.length}`, color: "var(--text-1)", bg: "var(--bg-card)" },
                      ].map(k => (
                        <div key={k.label} style={{ background: k.bg, borderRadius: 10, padding: "14px 16px", border: "0.5px solid var(--border)" }}>
                          <div style={{ fontSize: 10, color: "var(--text-3)", fontWeight: 700, marginBottom: 6, textTransform: "uppercase" }}>{k.label}</div>
                          <div style={{ fontSize: 17, fontWeight: 700, color: k.color }}>{k.val}</div>
                        </div>
                      ))}
                    </div>

                    {/* Por Produto */}
                    <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", padding: "16px 18px" }}>
                      <div style={{ fontWeight: 700, fontSize: 13, color: "var(--text-1)", marginBottom: 14 }}>Por Produto</div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                        {prodResume.map(p => {
                          const pctP = p.volPrev > 0 ? (p.colhido / p.volPrev) * 100 : 0;
                          return (
                            <div key={p.comm}>
                              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 5 }}>
                                <span style={{ fontWeight: 600, color: COMM_COR(p.comm) }}>{p.comm}</span>
                                <span style={{ color: "var(--text-2)" }}>{fmtN(p.colhido,0)} / {fmtN(p.volPrev,0)} sc ({fmtN(pctP,1)}%)</span>
                              </div>
                              <div style={{ position: "relative", height: 12, borderRadius: 6, background: "#F0F4F8", overflow: "hidden" }}>
                                <div style={{ width: "100%", height: "100%", background: (COMM_BG(p.comm)) }} />
                                <div style={{ position: "absolute", top: 0, left: 0, width: `${Math.min(100,pctP)}%`, height: "100%", background: "#16A34A", borderRadius: 6 }} />
                                <div style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", background: (COMM_COR(p.comm)) + "33", borderRadius: 6 }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Por Fazenda */}
                    {fazResume.length > 1 && (
                      <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", padding: "16px 18px" }}>
                        <div style={{ fontWeight: 700, fontSize: 13, color: "var(--text-1)", marginBottom: 14 }}>Por Fazenda</div>
                        <div data-arato-grid-container="true" style={{ overflowX: "auto" }}>
                          <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                            <thead>
                              <tr style={{ background: "var(--bg-tag)" }}>
                                {["Fazenda","Previsto (sc)","Colhido (sc)","% Realizado","Delta (sc)"].map(h => (
                                  <th key={h} style={{ padding: "8px 12px", fontSize: 10, fontWeight: 700, color: "var(--text-3)", textAlign: h==="Fazenda"?"left":"right" }}>{h}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {fazResume.map((f,i) => {
                                const p = f.volPrev > 0 ? (f.colhido / f.volPrev) * 100 : 0;
                                const delta = f.colhido - f.volPrev;
                                return (
                                  <tr key={f.id} style={{ borderTop: i>0?"0.5px solid var(--border-row)":"none" }}>
                                    <td style={{ padding: "9px 12px", fontWeight: 600, color: "var(--text-1)" }}>{f.nome}</td>
                                    <td style={{ padding: "9px 12px", textAlign: "right", color: "#111111", fontWeight: 600 }}>{fmtN(f.volPrev,0)}</td>
                                    <td style={{ padding: "9px 12px", textAlign: "right", color: f.colhido>0?"#16A34A":"var(--text-3)", fontWeight: 600 }}>{f.colhido>0?fmtN(f.colhido,0):"—"}</td>
                                    <td style={{ padding: "9px 12px", textAlign: "right", color: p>=100?"#16A34A":p>=80?"#C9921B":"var(--text-3)", fontWeight: 600 }}>{f.colhido>0?`${fmtN(p,1)}%`:"—"}</td>
                                    <td style={{ padding: "9px 12px", textAlign: "right", color: delta>=0?"#16A34A":"#E24B4A", fontWeight: 600 }}>{f.colhido>0?(delta>=0?"+":"")+fmtN(delta,0):"—"}</td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </OperationalGrid>
                        </div>
                      </div>
                    )}

                    {/* Gráfico de barras por ciclo */}
                    <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", overflow: "hidden" }}>
                      <div style={{ padding: "11px 16px", borderBottom: "0.5px solid var(--bg-tag)", fontWeight: 700, fontSize: 13, color: "var(--text-1)", display: "flex", alignItems: "center", gap: 10 }}>
                        Por Ciclo
                        <span style={{ display: "flex", gap: 12, fontSize: 10, fontWeight: 400, color: "var(--text-3)" }}>
                          <span><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: "#E8E8E8", marginRight: 4 }} />Planejado</span>
                          <span><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: "#16A34A", marginRight: 4 }} />Colhido</span>
                        </span>
                      </div>
                      <div style={{ padding: "12px 18px", display: "flex", flexDirection: "column", gap: 10 }}>
                        {todasRows.filter(r => r.volPrev > 0).sort((a,b) => b.volPrev - a.volPrev).map(r => {
                          const pctC = r.volPrev > 0 ? Math.min(100,(r.colhido / r.volPrev) * 100) : 0;
                          const fazN = r.fazNome;
                          return (
                            <div key={r.cId}>
                              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginBottom: 4 }}>
                                <span>
                                  <span style={{ fontSize: 10, color: "var(--text-3)", marginRight: 6 }}>{fazN}</span>
                                  <strong style={{ color: "var(--text-1)" }}>{r.descricao}</strong>
                                  <span style={{ marginLeft: 6, fontSize: 10, background: COMM_BG(r.comm), color: COMM_COR(r.comm), borderRadius: 4, padding: "1px 5px", fontWeight: 700 }}>{r.comm}</span>
                                </span>
                                <span style={{ color: "var(--text-2)", fontSize: 11 }}>
                                  {r.colhido>0?<><strong style={{ color: "#16A34A" }}>{fmtN(r.colhido,0)}</strong> / {fmtN(r.volPrev,0)} sc ({fmtN(pctC,1)}%)</>:<span style={{ color: "var(--text-3)" }}>{fmtN(r.volPrev,0)} sc planejadas</span>}
                                </span>
                              </div>
                              <div style={{ position: "relative", height: 14, borderRadius: 4, background: "#EBF3FC", overflow: "hidden" }}>
                                {/* Barra planejado (largura proporcional ao maior valor) */}
                                <div style={{ width: `${(r.volPrev / maxBar) * 100}%`, height: "100%", background: "#E8E8E8", position: "absolute", top: 0, left: 0, borderRadius: 4 }} />
                                {/* Barra colhido */}
                                {r.colhido > 0 && <div style={{ width: `${(r.colhido / maxBar) * 100}%`, height: "100%", background: "#16A34A", position: "absolute", top: 0, left: 0, borderRadius: 4, opacity: 0.85 }} />}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          );
        })()}

        {/* ═══════════ CUSTOS & INSUMOS ═══════════ */}
        {!loading && aba === "custos" && (() => {
          // Filtro estrito: quando uma safra está selecionada, mostra apenas lançamentos vinculados a ela
          // Amortizações e captações (movimentos de caixa) são excluídas — só entram despesas operacionais
          const cpCusto = (filtroAnoSafraId
            ? cpFiltrados.filter(l => l.ano_safra_id === filtroAnoSafraId)
            : cpFiltrados
          ).filter(l => grupoCategoria(l.categoria) !== "__amortizacao__");

          // ── Construir lista de itens consumidos das operações de campo ─
          const talhaoMap = new Map(talhoes.map(t => [t.id, t.nome]));

          // Mapas de ops filtrados por ciclo
          const pulvOpMap = new Map(
            pulvOps.filter(op => cicloIdsSet.has(op.ciclo_id)).map(op => [op.id, op])
          );
          const adubOpMap = new Map(
            adubOps.filter(op => cicloIdsSet.has(op.ciclo_id)).map(op => [op.id, op])
          );
          const csOpMap = new Map(
            csOps.filter(op => cicloIdsSet.has(op.ciclo_id)).map(op => [op.id, op])
          );

          const consumoItems: ConsumoItemBi[] = [];

          // DEFENSIVOS — pulverizacao_itens
          for (const item of pulvItens) {
            const op = pulvOpMap.get(item.pulverizacao_id);
            if (!op) continue;
            consumoItems.push({
              produto: item.nome_produto || "—",
              grupo: "Defensivos",
              talhao_id: op.talhao_id,
              talhao_nome: op.talhao_id ? (talhaoMap.get(op.talhao_id) ?? op.talhao_id) : "—",
              area_ha: op.area_ha,
              quantidade: item.total_consumido,
              unidade: item.unidade,
              valor_unitario: item.valor_unitario,
              custo_ha: item.custo_ha,
              custo_total: item.custo_total,
            });
          }

          // FERTILIZANTES — adubacoes_base_itens
          for (const item of adubItens) {
            const op = adubOpMap.get(item.adubacao_id);
            if (!op) continue;
            const ct = item.custo_total ?? 0;
            consumoItems.push({
              produto: item.produto_nome || "—",
              grupo: "Fertilizantes",
              talhao_id: op.talhao_id,
              talhao_nome: op.talhao_id ? (talhaoMap.get(op.talhao_id) ?? op.talhao_id) : "—",
              area_ha: op.area_ha,
              quantidade: item.quantidade_kg ?? 0,
              unidade: "kg",
              valor_unitario: item.valor_unitario ?? 0,
              custo_ha: op.area_ha > 0 ? ct / op.area_ha : 0,
              custo_total: ct,
            });
          }

          // CORREÇÃO DE SOLO — correcoes_solo_itens (agrupa em Fertilizantes)
          for (const item of csItens) {
            const op = csOpMap.get(item.correcao_id);
            if (!op) continue;
            const ct = item.custo_total ?? 0;
            consumoItems.push({
              produto: item.produto_nome || "—",
              grupo: "Fertilizantes",
              talhao_id: op.talhao_id,
              talhao_nome: op.talhao_id ? (talhaoMap.get(op.talhao_id) ?? op.talhao_id) : "—",
              area_ha: op.area_ha,
              quantidade: item.quantidade_ton ?? 0,
              unidade: "t",
              valor_unitario: item.valor_unitario ?? 0,
              custo_ha: op.area_ha > 0 ? ct / op.area_ha : 0,
              custo_total: ct,
            });
          }

          // SEMENTES — plantios
          for (const pl of plantiosFull.filter(p => cicloIdsSet.has(p.ciclo_id))) {
            if (!pl.custo_sementes || pl.custo_sementes === 0) continue;
            const qty = pl.quantidade_kg ?? 0;
            consumoItems.push({
              produto: pl.variedade || "Semente",
              grupo: "Sementes",
              talhao_id: pl.talhao_id,
              talhao_nome: talhaoMap.get(pl.talhao_id) ?? "—",
              area_ha: pl.area_ha,
              quantidade: qty,
              unidade: "kg",
              valor_unitario: qty > 0 ? pl.custo_sementes / qty : 0,
              custo_ha: pl.area_ha > 0 ? pl.custo_sementes / pl.area_ha : 0,
              custo_total: pl.custo_sementes,
            });
          }

          // ── Custo por grupo (operações + CP para grupos sem tabela de ops) ─
          const GRUPOS_CP_ONLY = new Set(["Operações", "Arrendamento", "Mão de Obra", "Encargos Financeiros", "Outros"]);
          const cPorGrupo: Record<string, number> = {};
          for (const g of GRUPOS_CUSTO) cPorGrupo[g] = 0;
          for (const item of consumoItems) {
            cPorGrupo[item.grupo] = (cPorGrupo[item.grupo] ?? 0) + item.custo_total;
          }
          for (const l of cpCusto) {
            const g = grupoCategoria(l.categoria);
            if (GRUPOS_CP_ONLY.has(g)) cPorGrupo[g] = (cPorGrupo[g] ?? 0) + l.valor;
          }

          const totalCusto = Object.values(cPorGrupo).reduce((s, v) => s + v, 0);
          const custoHaLocal = areaFiltrada > 0 ? totalCusto / areaFiltrada : 0;

          // ── Drill-down: itens do grupo clicado ──────────────────────────
          const isGrupoOps = custoGrupoAtivo && !GRUPOS_CP_ONLY.has(custoGrupoAtivo);

          // Para grupos de operações: agrupar por produto (ou por produto+talhão)
          type DrillRow = { produto: string; talhao_nome?: string; area_ha: number; quantidade: number; unidade: string; valor_unitario: number; custo_ha: number; custo_total: number; pct: number };
          const drillRows: DrillRow[] = [];

          if (custoGrupoAtivo && isGrupoOps) {
            const grupoItens = consumoItems.filter(i => i.grupo === custoGrupoAtivo);
            const totalGrupo = grupoItens.reduce((s, i) => s + i.custo_total, 0);

            if (custoPorTalhao) {
              // Agrupar por produto + talhão
              const map = new Map<string, DrillRow>();
              for (const item of grupoItens) {
                const key = `${item.produto}||${item.talhao_id ?? "—"}`;
                if (!map.has(key)) {
                  map.set(key, { produto: item.produto, talhao_nome: item.talhao_nome, area_ha: 0, quantidade: 0, unidade: item.unidade, valor_unitario: 0, custo_ha: 0, custo_total: 0, pct: 0 });
                }
                const r = map.get(key)!;
                r.area_ha += item.area_ha;
                r.quantidade += item.quantidade;
                r.custo_total += item.custo_total;
              }
              for (const r of map.values()) {
                r.custo_ha = r.area_ha > 0 ? r.custo_total / r.area_ha : 0;
                r.valor_unitario = r.quantidade > 0 ? r.custo_total / r.quantidade : 0;
                r.pct = totalGrupo > 0 ? (r.custo_total / totalGrupo) * 100 : 0;
                drillRows.push(r);
              }
            } else {
              // Agrupar apenas por produto
              const map = new Map<string, DrillRow>();
              for (const item of grupoItens) {
                const key = item.produto;
                if (!map.has(key)) {
                  map.set(key, { produto: item.produto, area_ha: 0, quantidade: 0, unidade: item.unidade, valor_unitario: 0, custo_ha: 0, custo_total: 0, pct: 0 });
                }
                const r = map.get(key)!;
                r.area_ha += item.area_ha;
                r.quantidade += item.quantidade;
                r.custo_total += item.custo_total;
              }
              for (const r of map.values()) {
                r.custo_ha = r.area_ha > 0 ? r.custo_total / r.area_ha : 0;
                r.valor_unitario = r.quantidade > 0 ? r.custo_total / r.quantidade : 0;
                r.pct = totalGrupo > 0 ? (r.custo_total / totalGrupo) * 100 : 0;
                drillRows.push(r);
              }
            }
            drillRows.sort((a, b) => b.custo_total - a.custo_total);
          }

          // Para grupos CP — agrupa por CATEGORIA (objeto de custo), não por fornecedor
          type DrillCategRow = { categoria: string; total: number; count: number; custo_ha: number; pct: number };
          const drillCategs: DrillCategRow[] = [];
          if (custoGrupoAtivo && GRUPOS_CP_ONLY.has(custoGrupoAtivo)) {
            const grupoLancs = cpCusto.filter(l => grupoCategoria(l.categoria) === custoGrupoAtivo);
            const totalGrupo = grupoLancs.reduce((s, l) => s + l.valor, 0);
            const catMap = new Map<string, { total: number; count: number }>();
            for (const l of grupoLancs) {
              const cat = l.categoria || "Outros";
              const e = catMap.get(cat) ?? { total: 0, count: 0 };
              e.total += l.valor; e.count++;
              catMap.set(cat, e);
            }
            for (const [categoria, { total, count }] of catMap.entries()) {
              drillCategs.push({ categoria, total, count, custo_ha: areaFiltrada > 0 ? total / areaFiltrada : 0, pct: totalGrupo > 0 ? (total / totalGrupo) * 100 : 0 });
            }
            drillCategs.sort((a, b) => b.total - a.total);
          }

          // ── Texto dos filtros aplicados (para PDF) ──────────────────────
          const filtroTexto = [
            filtroAnoSafraId ? anosSafra.find(a => a.id === filtroAnoSafraId)?.descricao : "Todas as safras",
            filtroCicloIds.size > 0 ? `${filtroCicloIds.size} ciclo(s)` : null,
            custoGrupoAtivo ?? null,
          ].filter(Boolean).join(" · ");

          const safraLabel = filtroAnoSafraId
            ? (anosSafra.find(a => a.id === filtroAnoSafraId)?.descricao ?? "")
            : "Todas";

          const cor = custoGrupoAtivo ? (CORES_GRUPO[custoGrupoAtivo] ?? "#111111") : "#111111";

          return (
            <div>
              {/* Estilos de impressão */}
              <style>{`
                @media print {
                  body > *:not(.bi-print-root) { display: none !important; }
                  .bi-no-print { display: none !important; }
                  .bi-print-section { display: block !important; }
                  @page { size: A4 landscape; margin: 12mm 15mm; }
                  .bi-print-table th, .bi-print-table td { border: 0.5px solid #ccc !important; }
                }
                .bi-print-section { display: none; }
              `}</style>

              {/* KPIs de custo */}
              <div data-arato-kpis="true" className="bi-no-print" style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12, marginBottom: 18 }}>
                {[
                  { label: "Custo Total (consumo + CP)", v: fmtR(totalCusto), color: "#E24B4A", bg: "#FCEBEB" },
                  { label: "Custo por Hectare",          v: custoHaLocal > 0 ? fmtR(custoHaLocal) + "/ha" : "—", color: "#111111", bg: "#EBF3FC" },
                  { label: "Benchmark MT (soja)",        v: "R$ 5.800/ha",    color: "var(--text-2)",    bg: "var(--bg-page)" },
                  { label: "Desvio vs Benchmark",
                    v: custoHaLocal > 0 ? (custoHaLocal > 5800 ? "+" : "") + fmtR(custoHaLocal - 5800) : "—",
                    color: custoHaLocal > 6200 ? "#791F1F" : custoHaLocal > 5800 ? "#7A5A12" : "#14532D",
                    bg:    custoHaLocal > 6200 ? "#FCEBEB" : custoHaLocal > 5800 ? "#FBF3E0"  : "#ECFDF5" },
                ].map(k => (
                  <div key={k.label} style={{ background: k.bg, borderRadius: 10, padding: "14px 16px", border: "0.5px solid var(--border)" }}>
                    <div style={{ fontSize: 10, color: "#666", marginBottom: 4 }}>{k.label}</div>
                    <div style={{ fontSize: 17, fontWeight: 700, color: k.color }}>{k.v}</div>
                  </div>
                ))}
              </div>

              {opsLoading && (
                <div className="bi-no-print" style={{ textAlign: "center", padding: 24, color: "var(--text-3)", fontSize: 13 }}>
                  Carregando dados de operações…
                </div>
              )}

              {!opsLoading && (
                <div className="bi-no-print" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                  {/* ── Esquerda: Composição dos Custos (barras clicáveis) ── */}
                  <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", padding: "16px 20px" }}>
                    <div style={{ fontWeight: 700, fontSize: 12, color: "var(--text-1)", marginBottom: 14 }}>
                      Composição dos Custos
                      <span style={{ fontSize: 10, fontWeight: 400, color: "var(--text-3)", marginLeft: 6 }}>clique para detalhar →</span>
                    </div>

                    {totalCusto === 0 ? (
                      <div style={{ color: "var(--text-muted)", fontSize: 12, textAlign: "center", padding: 20 }}>
                        {opsLoaded ? "Nenhum custo de campo no período filtrado" : "Carregando…"}
                      </div>
                    ) : (
                      GRUPOS_CUSTO.filter(g => cPorGrupo[g] > 0).sort((a, b) => cPorGrupo[b] - cPorGrupo[a]).map(g => {
                        const isAtivo = custoGrupoAtivo === g;
                        return (
                          <div
                            key={g}
                            onClick={() => { setCustoGrupoAtivo(isAtivo ? null : g); setCustoPorTalhao(false); }}
                            style={{ cursor: "pointer", borderRadius: 8, padding: "4px 8px", marginLeft: -8, background: isAtivo ? `${CORES_GRUPO[g]}15` : "transparent", transition: "background 0.15s", border: isAtivo ? `0.5px solid ${CORES_GRUPO[g]}40` : "0.5px solid transparent", marginBottom: 2 }}
                          >
                            <BarraHorizontal
                              label={g} value={cPorGrupo[g]} max={totalCusto}
                              color={CORES_GRUPO[g]}
                              sub={`${fmtR(cPorGrupo[g])} (${fmtN(pct(cPorGrupo[g], totalCusto), 0)}%)`}
                            />
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* ── Direita: Detalhe do grupo ou benchmark ── */}
                  <div style={{ background: "var(--bg-card)", borderRadius: 12, border: `0.5px solid ${custoGrupoAtivo ? cor + "60" : "var(--border)"}`, padding: "16px 20px" }}>
                    {!custoGrupoAtivo ? (
                      <>
                        <div style={{ fontWeight: 700, fontSize: 12, color: "var(--text-1)", marginBottom: 12 }}>Custo/ha vs Benchmarks MT</div>
                        {(["Soja", "Milho"] as const).map(comm => {
                          const bm = getBenchmark(comm);
                          if (!bm) return null;
                          const cultArea = plantiosFiltrados.filter(p => {
                            const c = ciclos.find(x => x.id === p.ciclo_id);
                            return c && culturaToCommodity(c.cultura) === comm;
                          }).reduce((s, p) => s + (p.area_ha || 0), 0);
                          if (cultArea === 0) return null;
                          const cultProp = areaFiltrada > 0 ? cultArea / areaFiltrada : 0;
                          const cultCusto = totalCusto * cultProp;
                          const cultCustoHa = cultArea > 0 ? cultCusto / cultArea : 0;
                          const maxBar = bm.custo_ha * 1.4;
                          return (
                            <div key={comm} style={{ marginBottom: 14 }}>
                              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                                <span style={{ fontSize: 12, fontWeight: 600, color: "#333" }}>{comm}</span>
                                <span style={{ fontSize: 12, color: "var(--text-2)" }}>Benchmark: {fmtR(bm.custo_ha)}/ha</span>
                              </div>
                              <div style={{ height: 10, borderRadius: 5, background: "var(--bg-tag)", position: "relative", overflow: "hidden" }}>
                                <div style={{ width: `${pct(cultCustoHa, maxBar)}%`, height: "100%", background: cultCustoHa > bm.custo_ha * 1.1 ? "#E24B4A" : cultCustoHa > bm.custo_ha ? "#EF9F27" : "#16A34A", borderRadius: 5 }} />
                                <div style={{ position: "absolute", top: 0, left: `${pct(bm.custo_ha, maxBar)}%`, width: 2, height: "100%", background: "#111111" }} />
                              </div>
                              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 3 }}>
                                <span style={{ fontSize: 10, color: "var(--text-3)" }}>Estimado: {cultCustoHa > 0 ? fmtR(cultCustoHa) + "/ha" : "—"} ({fmtN(cultArea, 0)} ha)</span>
                                <span style={{ fontSize: 10, color: cultCustoHa > bm.custo_ha ? "#E24B4A" : "#16A34A" }}>
                                  {cultCustoHa > 0 ? (cultCustoHa > bm.custo_ha ? "+" : "") + fmtR(cultCustoHa - bm.custo_ha) : ""}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                        {totalCusto === 0 && <div style={{ color: "var(--text-muted)", fontSize: 12, textAlign: "center", padding: 16 }}>Sem área de plantio no período</div>}
                      </>
                    ) : (
                      <>
                        {/* Header do detalhe */}
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <span style={{ fontSize: 12, fontWeight: 700, color: cor }}>{custoGrupoAtivo}</span>
                            <span style={{ fontSize: 11, color: "var(--text-3)" }}>{fmtR(cPorGrupo[custoGrupoAtivo])} · {fmtN(pct(cPorGrupo[custoGrupoAtivo], totalCusto), 0)}% CT</span>
                          </div>
                          <div style={{ display: "flex", gap: 6 }}>
                            {isGrupoOps && (
                              <OperationalButton data-arato-button="toggle"
                                onClick={() => setCustoPorTalhao(v => !v)}
                                style={{ fontSize: 10, padding: "3px 8px", borderRadius: 5, border: `0.5px solid ${custoPorTalhao ? cor : "var(--border)"}`, background: custoPorTalhao ? `${cor}10` : "var(--bg-page)", color: custoPorTalhao ? cor : "var(--text-2)", cursor: "pointer", fontWeight: custoPorTalhao ? 700 : 400 }}
                              >
                                Por Talhão
                              </OperationalButton>
                            )}
                            <OperationalButton data-arato-button="secondary"
                              onClick={() => window.print()}
                              style={{ fontSize: 10, padding: "3px 8px", borderRadius: 5, border: "0.5px solid var(--border)", background: "var(--bg-page)", color: "var(--text-2)", cursor: "pointer" }}
                            >
                              PDF
                            </OperationalButton>
                            <OperationalButton data-arato-button="icon"
                              onClick={() => setCustoGrupoAtivo(null)}
                              style={{ fontSize: 12, padding: "2px 6px", borderRadius: 5, border: "0.5px solid var(--border)", background: "var(--bg-page)", color: "var(--text-3)", cursor: "pointer" }}
                            >✕</OperationalButton>
                          </div>
                        </div>

                        {/* Tabela de produtos (grupos com dados de operações) */}
                        {isGrupoOps ? (
                          drillRows.length === 0 ? (
                            <div style={{ color: "var(--text-muted)", fontSize: 12, textAlign: "center", padding: 20 }}>
                              Sem registros de campo para este grupo no período
                            </div>
                          ) : (
                            <div data-arato-grid-container="true" style={{ overflowX: "auto" }}>
                              <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
                                <thead>
                                  <tr style={{ background: `${cor}10` }}>
                                    <th style={{ textAlign: "left",   padding: "5px 8px", color: "var(--text-2)", fontWeight: 600, borderBottom: `1px solid ${cor}30`, whiteSpace: "nowrap" }}>Produto</th>
                                    {custoPorTalhao && <th style={{ textAlign: "left",   padding: "5px 8px", color: "var(--text-2)", fontWeight: 600, borderBottom: `1px solid ${cor}30`, whiteSpace: "nowrap" }}>Talhão</th>}
                                    <th style={{ textAlign: "right",  padding: "5px 8px", color: "var(--text-2)", fontWeight: 600, borderBottom: `1px solid ${cor}30`, whiteSpace: "nowrap" }}>Área (ha)</th>
                                    <th style={{ textAlign: "right",  padding: "5px 8px", color: "var(--text-2)", fontWeight: 600, borderBottom: `1px solid ${cor}30`, whiteSpace: "nowrap" }}>Qtde Total</th>
                                    <th style={{ textAlign: "center", padding: "5px 8px", color: "var(--text-2)", fontWeight: 600, borderBottom: `1px solid ${cor}30` }}>Un</th>
                                    <th style={{ textAlign: "right",  padding: "5px 8px", color: "var(--text-2)", fontWeight: 600, borderBottom: `1px solid ${cor}30`, whiteSpace: "nowrap" }}>Qtde/ha</th>
                                    <th style={{ textAlign: "right",  padding: "5px 8px", color: "var(--text-2)", fontWeight: 600, borderBottom: `1px solid ${cor}30`, whiteSpace: "nowrap" }}>R$ Unit.</th>
                                    <th style={{ textAlign: "right",  padding: "5px 8px", color: "var(--text-2)", fontWeight: 600, borderBottom: `1px solid ${cor}30`, whiteSpace: "nowrap" }}>R$/ha</th>
                                    <th style={{ textAlign: "right",  padding: "5px 8px", color: "var(--text-2)", fontWeight: 600, borderBottom: `1px solid ${cor}30`, whiteSpace: "nowrap" }}>Total</th>
                                    <th style={{ textAlign: "right",  padding: "5px 8px", color: "var(--text-2)", fontWeight: 600, borderBottom: `1px solid ${cor}30` }}>% CT</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {drillRows.map((r, i) => (
                                    <tr key={i} style={{ borderBottom: "0.5px solid var(--bg-tag)", background: i % 2 === 0 ? "#fff" : "#FAFBFC" }}>
                                      <td style={{ padding: "5px 8px", color: "var(--text-1)", fontWeight: 500, maxWidth: 140, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.produto}</td>
                                      {custoPorTalhao && <td style={{ padding: "5px 8px", color: "var(--text-2)", whiteSpace: "nowrap" }}>{r.talhao_nome || "—"}</td>}
                                      <td style={{ padding: "5px 8px", textAlign: "right", color: "var(--text-2)" }}>{fmtN(r.area_ha, 1)}</td>
                                      <td style={{ padding: "5px 8px", textAlign: "right", color: "var(--text-2)" }}>{fmtN(r.quantidade, 2)}</td>
                                      <td style={{ padding: "5px 8px", textAlign: "center", color: "var(--text-3)" }}>{r.unidade}</td>
                                      <td style={{ padding: "5px 8px", textAlign: "right", color: "var(--text-2)" }}>{fmtN(r.area_ha > 0 ? r.quantidade / r.area_ha : 0, 3)}</td>
                                      <td style={{ padding: "5px 8px", textAlign: "right", color: "var(--text-2)" }}>{r.valor_unitario > 0 ? fmtR2(r.valor_unitario) : "—"}</td>
                                      <td style={{ padding: "5px 8px", textAlign: "right", color: "var(--text-2)" }}>{fmtR2(r.custo_ha)}</td>
                                      <td style={{ padding: "5px 8px", textAlign: "right", fontWeight: 700, color: cor }}>{fmtR(r.custo_total)}</td>
                                      <td style={{ padding: "5px 8px", textAlign: "right", color: "var(--text-3)" }}>{fmtN(r.pct, 1)}%</td>
                                    </tr>
                                  ))}
                                </tbody>
                                <tfoot>
                                  <tr style={{ background: `${cor}08`, borderTop: `1px solid ${cor}30` }}>
                                    <td colSpan={custoPorTalhao ? 2 : 1} style={{ padding: "5px 8px", fontWeight: 700, color: "var(--text-1)" }}>Total</td>
                                    <td style={{ padding: "5px 8px", textAlign: "right", fontWeight: 600, color: "var(--text-2)" }}>{fmtN(drillRows.reduce((s, r) => s + r.area_ha, 0), 1)}</td>
                                    <td style={{ padding: "5px 8px", textAlign: "right", fontWeight: 600, color: "var(--text-2)" }}>{fmtN(drillRows.reduce((s, r) => s + r.quantidade, 0), 2)}</td>
                                    <td />
                                    <td />
                                    <td />
                                    <td />
                                    <td style={{ padding: "5px 8px", textAlign: "right", fontWeight: 700, color: cor }}>{fmtR(cPorGrupo[custoGrupoAtivo])}</td>
                                    <td style={{ padding: "5px 8px", textAlign: "right", fontWeight: 700, color: cor }}>100%</td>
                                  </tr>
                                </tfoot>
                              </OperationalGrid>
                            </div>
                          )
                        ) : (
                          /* Tabela por categoria de custo (objeto de custo, não fornecedor) */
                          <div style={{ overflowY: "auto", maxHeight: 300 }}>
                            <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                              <thead>
                                <tr style={{ background: `${cor}10` }}>
                                  <th style={{ textAlign: "left",  padding: "5px 8px", fontSize: 10, color: "var(--text-2)", fontWeight: 600, borderBottom: `1px solid ${cor}30` }}>Categoria</th>
                                  <th style={{ textAlign: "right", padding: "5px 8px", fontSize: 10, color: "var(--text-2)", fontWeight: 600, borderBottom: `1px solid ${cor}30` }}>R$/ha</th>
                                  <th style={{ textAlign: "right", padding: "5px 8px", fontSize: 10, color: "var(--text-2)", fontWeight: 600, borderBottom: `1px solid ${cor}30` }}>Total</th>
                                  <th style={{ textAlign: "right", padding: "5px 8px", fontSize: 10, color: "var(--text-2)", fontWeight: 600, borderBottom: `1px solid ${cor}30` }}>%</th>
                                </tr>
                              </thead>
                              <tbody>
                                {drillCategs.map((r, i) => (
                                  <tr key={r.categoria} style={{ borderBottom: "0.5px solid var(--bg-tag)", background: i % 2 === 0 ? "#fff" : "#FAFBFC" }}>
                                    <td style={{ padding: "5px 8px", fontSize: 11, color: "var(--text-1)" }}>{r.categoria}</td>
                                    <td style={{ padding: "5px 8px", textAlign: "right", fontSize: 11, color: "var(--text-2)", whiteSpace: "nowrap" }}>{r.custo_ha > 0 ? fmtR(r.custo_ha) : "—"}</td>
                                    <td style={{ padding: "5px 8px", textAlign: "right", fontSize: 11, fontWeight: 700, color: cor, whiteSpace: "nowrap" }}>{fmtR(r.total)}</td>
                                    <td style={{ padding: "5px 8px", textAlign: "right", fontSize: 10, color: "var(--text-3)", whiteSpace: "nowrap" }}>{fmtN(r.pct, 1)}%</td>
                                  </tr>
                                ))}
                                {drillCategs.length === 0 && (
                                  <tr><td colSpan={4} style={{ padding: 14, textAlign: "center", color: "var(--text-muted)", fontSize: 11 }}>Sem lançamentos</td></tr>
                                )}
                              </tbody>
                              {drillCategs.length > 0 && (
                                <tfoot>
                                  <tr style={{ background: `${cor}08`, borderTop: `1px solid ${cor}30` }}>
                                    <td style={{ padding: "5px 8px", fontWeight: 700, color: "var(--text-1)" }}>Total — {drillCategs.reduce((s, r) => s + r.count, 0)} lançamentos</td>
                                    <td style={{ padding: "5px 8px", textAlign: "right", fontWeight: 600, color: "var(--text-2)" }}>{areaFiltrada > 0 ? fmtR(cPorGrupo[custoGrupoAtivo!] / areaFiltrada) : "—"}</td>
                                    <td style={{ padding: "5px 8px", textAlign: "right", fontWeight: 700, color: cor }}>{fmtR(cPorGrupo[custoGrupoAtivo!] ?? 0)}</td>
                                    <td style={{ padding: "5px 8px", textAlign: "right", fontWeight: 700, color: cor }}>100%</td>
                                  </tr>
                                </tfoot>
                              )}
                            </OperationalGrid>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* ── Seção para PDF / impressão ───────────────────────── */}
              <div className="bi-print-section">
                <div style={{ marginBottom: 16, borderBottom: "2px solid #111111", paddingBottom: 8 }}>
                  <div style={{ fontSize: 16, fontWeight: 700, color: "#111111" }}>
                    {fazenda?.nome ?? ""} — Relatório de Custos &amp; Insumos
                  </div>
                  <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>
                    Filtro: {filtroTexto} · Gerado em {new Date().toLocaleDateString("pt-BR")}
                  </div>
                </div>
                {custoGrupoAtivo && isGrupoOps && (
                  <>
                    <div style={{ fontSize: 13, fontWeight: 700, color: cor, marginBottom: 8 }}>
                      {custoGrupoAtivo} — Safra {safraLabel}
                      {custoPorTalhao ? " (Por Talhão)" : ""}
                    </div>
                    <OperationalGrid data-arato-grid="true" className="bi-print-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
                      <thead>
                        <tr style={{ background: "var(--bg-tag)" }}>
                          <th style={{ textAlign: "left",  padding: "5px 8px" }}>Produto</th>
                          {custoPorTalhao && <th style={{ textAlign: "left", padding: "5px 8px" }}>Talhão</th>}
                          <th style={{ textAlign: "right", padding: "5px 8px" }}>Área (ha)</th>
                          <th style={{ textAlign: "right", padding: "5px 8px" }}>Qtde Total</th>
                          <th style={{ textAlign: "center",padding: "5px 8px" }}>Un</th>
                          <th style={{ textAlign: "right", padding: "5px 8px" }}>Qtde/ha</th>
                          <th style={{ textAlign: "right", padding: "5px 8px" }}>R$ Unit.</th>
                          <th style={{ textAlign: "right", padding: "5px 8px" }}>R$/ha</th>
                          <th style={{ textAlign: "right", padding: "5px 8px" }}>Total</th>
                          <th style={{ textAlign: "right", padding: "5px 8px" }}>% CT</th>
                        </tr>
                      </thead>
                      <tbody>
                        {drillRows.map((r, i) => (
                          <tr key={i} style={{ background: i % 2 === 0 ? "#fff" : "#F9FAFB" }}>
                            <td style={{ padding: "4px 8px", fontWeight: 500 }}>{r.produto}</td>
                            {custoPorTalhao && <td style={{ padding: "4px 8px" }}>{r.talhao_nome || "—"}</td>}
                            <td style={{ padding: "4px 8px", textAlign: "right" }}>{fmtN(r.area_ha, 1)}</td>
                            <td style={{ padding: "4px 8px", textAlign: "right" }}>{fmtN(r.quantidade, 2)}</td>
                            <td style={{ padding: "4px 8px", textAlign: "center" }}>{r.unidade}</td>
                            <td style={{ padding: "4px 8px", textAlign: "right" }}>{fmtN(r.area_ha > 0 ? r.quantidade / r.area_ha : 0, 3)}</td>
                            <td style={{ padding: "4px 8px", textAlign: "right" }}>{r.valor_unitario > 0 ? fmtR2(r.valor_unitario) : "—"}</td>
                            <td style={{ padding: "4px 8px", textAlign: "right" }}>{fmtR2(r.custo_ha)}</td>
                            <td style={{ padding: "4px 8px", textAlign: "right", fontWeight: 700 }}>{fmtR(r.custo_total)}</td>
                            <td style={{ padding: "4px 8px", textAlign: "right" }}>{fmtN(r.pct, 1)}%</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr style={{ background: "var(--bg-tag)", fontWeight: 700 }}>
                          <td colSpan={custoPorTalhao ? 2 : 1} style={{ padding: "5px 8px" }}>TOTAL</td>
                          <td style={{ padding: "5px 8px", textAlign: "right" }}>{fmtN(drillRows.reduce((s, r) => s + r.area_ha, 0), 1)}</td>
                          <td colSpan={5} />
                          <td style={{ padding: "5px 8px", textAlign: "right" }}>{fmtR(cPorGrupo[custoGrupoAtivo])}</td>
                          <td style={{ padding: "5px 8px", textAlign: "right" }}>100%</td>
                        </tr>
                      </tfoot>
                    </OperationalGrid>
                  </>
                )}
                {(!custoGrupoAtivo || !isGrupoOps) && (
                  <div style={{ color: "var(--text-3)", fontSize: 12 }}>
                    Selecione um grupo no painel Composição dos Custos e clique em PDF para exportar o detalhe.
                  </div>
                )}
                <div style={{ marginTop: 16, fontSize: 9, color: "var(--text-muted)", borderTop: "0.5px solid #ddd", paddingTop: 6 }}>
                  Arato — Gestão Agrícola · Raccolto Agronegócios
                </div>
              </div>
            </div>
          );
        })()}

        {/* ═══════════ COMERCIALIZAÇÃO ═══════════ */}
        {!loading && aba === "comercializacao" && (() => {
          // ── Filtro de cultura local ─────────────────────────────────────
          const culturasList = Array.from(new Set(
            contratos.filter(c => c.status !== "cancelado" && !c.is_arrendamento).map(c => c.produto)
          )).sort();

          // ── Contratos visíveis (filtro global safra + local cultura) ────
          const contratosVisiveis = contratos.filter(c => {
            if (c.status === "cancelado" || c.is_arrendamento) return false;
            if (biComCultura && c.produto !== biComCultura) return false;
            if (!filtroAnoSafraId) return true;
            return (c.ciclo_id && cicloIdsSet.has(c.ciclo_id)) ||
                   (c.ano_safra_id && anoSafraIdsFiltSet.has(c.ano_safra_id));
          });

          // quantidade_sc e entregue_sc são armazenados em sacas (ou @ para algodão) — sem divisão
          const recSc = (c: Contrato) => c.quantidade_sc || 0;
          const entSc = (c: Contrato) => c.entregue_sc   || 0;
          const ptax = precos?.usdBrl ?? 5.10;

          // ── KPIs globais ─────────────────────────────────────────────────
          const totalSc    = contratosVisiveis.reduce((s, c) => s + recSc(c), 0);
          const totalEntSc = contratosVisiveis.reduce((s, c) => s + entSc(c), 0);
          const totalSaldSc = Math.max(0, totalSc - totalEntSc);
          const totalValBRL = contratosVisiveis.reduce((s, c) => {
            const v = recSc(c) * (c.preco || 0);
            return s + (c.moeda === "USD" ? v * ptax : v);
          }, 0);
          const precoMedPond = totalSc > 0 ? totalValBRL / totalSc : 0;

          // ── Por moeda ───────────────────────────────────────────────────
          const cBRL    = contratosVisiveis.filter(c => c.modalidade !== "barter" && c.tipo !== "barter" && c.moeda !== "USD");
          const cUSD    = contratosVisiveis.filter(c => c.moeda === "USD");
          const cBarter = contratosVisiveis.filter(c => c.modalidade === "barter" || c.tipo === "barter");
          const scBRL    = cBRL.reduce((s, c) => s + recSc(c), 0);
          const scUSD    = cUSD.reduce((s, c) => s + recSc(c), 0);
          const scBarter = cBarter.reduce((s, c) => s + recSc(c), 0);
          const totalMoedaSc = scBRL + scUSD + scBarter;

          // ── Por cultura ─────────────────────────────────────────────────
          type CultRow = { cultura: string; sc: number; entSc: number; saldoSc: number; valBRL: number; mediaBRL: number; mediaUSD: number; qtd: number };
          const cultRowMap = new Map<string, CultRow>();
          for (const c of contratosVisiveis) {
            const k = c.produto || "Outros";
            if (!cultRowMap.has(k)) cultRowMap.set(k, { cultura: k, sc: 0, entSc: 0, saldoSc: 0, valBRL: 0, mediaBRL: 0, mediaUSD: 0, qtd: 0 });
            const e = cultRowMap.get(k)!;
            const sc = recSc(c); const es = entSc(c);
            e.sc += sc; e.entSc += es;
            const v = sc * (c.preco || 0);
            e.valBRL += c.moeda === "USD" ? v * ptax : v;
            e.qtd += 1;
          }
          for (const r of cultRowMap.values()) {
            r.saldoSc = Math.max(0, r.sc - r.entSc);
            const brlC = contratosVisiveis.filter(c => c.produto === r.cultura && c.moeda !== "USD" && (c.preco ?? 0) > 0);
            const usdC = contratosVisiveis.filter(c => c.produto === r.cultura && c.moeda === "USD"  && (c.preco ?? 0) > 0);
            r.mediaBRL = brlC.length > 0 ? brlC.reduce((s, c) => s + c.preco!, 0) / brlC.length : 0;
            r.mediaUSD = usdC.length > 0 ? usdC.reduce((s, c) => s + c.preco!, 0) / usdC.length : 0;
          }
          const culturas = Array.from(cultRowMap.values()).sort((a, b) => b.sc - a.sc);
          const maxCultSc = culturas.length > 0 ? culturas[0].sc : 1;

          // ── Por produtor ─────────────────────────────────────────────────
          type ProdRow = { nome: string; sc: number; valBRL: number; qtd: number };
          const prodMap = new Map<string, ProdRow>();
          for (const c of contratosVisiveis) {
            const nome = c.produtor_nome || (c.produtor as { nome?: string } | null)?.nome || "Não informado";
            if (!prodMap.has(nome)) prodMap.set(nome, { nome, sc: 0, valBRL: 0, qtd: 0 });
            const e = prodMap.get(nome)!;
            const sc = recSc(c);
            const v  = sc * (c.preco || 0);
            e.sc += sc;
            e.valBRL += c.moeda === "USD" ? v * ptax : v;
            e.qtd += 1;
          }
          const produtores = Array.from(prodMap.values()).sort((a, b) => b.sc - a.sc);

          // ── Por comprador ────────────────────────────────────────────────
          type CompRow = { nome: string; sc: number; valBRL: number; qtd: number; contratos: Contrato[] };
          const compMap = new Map<string, CompRow>();
          for (const c of contratosVisiveis) {
            const nome = (c.comprador || "Sem nome").trim();
            if (!compMap.has(nome)) compMap.set(nome, { nome, sc: 0, valBRL: 0, qtd: 0, contratos: [] });
            const e = compMap.get(nome)!;
            const sc = recSc(c);
            const v  = sc * (c.preco || 0);
            e.sc += sc; e.valBRL += c.moeda === "USD" ? v * ptax : v; e.qtd += 1;
            e.contratos.push(c);
          }
          const compradores = Array.from(compMap.values()).sort((a, b) => b.sc - a.sc).slice(0, 12);
          const maxCompSc   = compradores.length > 0 ? compradores[0].sc : 1;

          // ── Saldo financeiro projetado ───────────────────────────────────
          const saldoFinProjBRL = culturas.reduce((s, c) => {
            const precoRef = c.mediaBRL > 0 ? c.mediaBRL : (c.mediaUSD > 0 ? c.mediaUSD * ptax : precoMedPond);
            return s + c.saldoSc * precoRef;
          }, 0);

          const CORT: Record<number, string> = {
            0: "#111111", 1: "#2E6FB5", 2: "#EF9F27", 3: "#E24B4A",
            4: "#16A34A", 5: "#444444", 6: "#C9921B",
          };
          const cor = (i: number) => CORT[i % 7];

          return (
          <div style={{ display:"flex", flexDirection:"column", gap:18 }}>

            {/* ── Seletores ── */}
            <OperationalFilters data-arato-filters="true" style={{ display:"flex", gap:10, alignItems:"center", flexWrap:"wrap" }}>
              <SelectField value={filtroAnoSafraId} onChange={e => setFiltroAnoSafraId(e.target.value)}
                style={{ padding:"7px 10px", border:"0.5px solid var(--border-table)", borderRadius:8, fontSize:12, background:"var(--bg-card)", outline:"none", color:"var(--text-1)", minWidth:160 }}>
                <option value="">Todos os anos safra</option>
                {anosSafra.map(a => <option key={a.id} value={a.id}>{a.descricao}</option>)}
              </SelectField>
              <SelectField value={biComCultura} onChange={e => setBiComCultura(e.target.value)}
                style={{ padding:"7px 10px", border:"0.5px solid var(--border-table)", borderRadius:8, fontSize:12, background:"var(--bg-card)", outline:"none", color:"var(--text-1)", minWidth:140 }}>
                <option value="">Todas as culturas</option>
                {culturasList.map(c => <option key={c} value={c}>{c}</option>)}
              </SelectField>
              {(filtroAnoSafraId || biComCultura) && (
                <OperationalButton data-arato-button="secondary" onClick={() => { setFiltroAnoSafraId(""); setBiComCultura(""); }}
                  style={{ padding:"7px 12px", border:"0.5px solid var(--border-table)", borderRadius:8, fontSize:11, color:"var(--text-2)", background:"var(--bg-card)", cursor:"pointer" }}>
                  ✕ Limpar filtros
                </OperationalButton>
              )}
              <span style={{ marginLeft:"auto", fontSize:11, color:"var(--text-3)" }}>
                {contratosVisiveis.length} contrato{contratosVisiveis.length !== 1 ? "s" : ""} · {fmtN(totalSc, 0)} sc no filtro
              </span>
            </OperationalFilters>

            {/* ── KPI cards ── */}
            <div data-arato-kpis="true" style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:12 }}>
              {[
                { label:"Total Comercializado", val:fmtN(totalSc, 0)+" sc",      sub:contratosVisiveis.length+" contrato(s)",             cor:"#111111", bg:"#EBF3FC" },
                { label:"Valor Total (BRL)",    val:fmtR2(totalValBRL),           sub:"conversão USD→BRL à PTAX",                          cor:"#16A34A", bg:"#ECFDF5" },
                { label:"Preço Médio Pond.",    val:precoMedPond>0?fmtR(precoMedPond)+"/sc":"—", sub:"ponderado por volume",                cor:"#C9921B", bg:"#FBF3E0" },
                { label:"Saldo a Entregar",     val:fmtN(totalSaldSc, 0)+" sc",   sub:totalSc>0?fmtN(totalEntSc/totalSc*100,0)+"% já entregue":"0% entregue", cor:totalSaldSc>0?"#E24B4A":"#16A34A", bg:totalSaldSc>0?"#FFF0F0":"#ECFDF5" },
              ].map(k => (
                <div data-arato-statistic="display" key={k.label} style={{ background:k.bg, border:"0.5px solid var(--border)", borderRadius:12, padding:"16px 18px" }}>
                  <div style={{ fontSize:10, color:"var(--text-2)", fontWeight:600, marginBottom:6, textTransform:"uppercase", letterSpacing:".03em" }}>{k.label}</div>
                  <div style={{ fontSize:20, fontWeight:800, color:k.cor }}>{k.val}</div>
                  <div style={{ fontSize:10, color:"var(--text-3)", marginTop:4 }}>{k.sub}</div>
                </div>
              ))}
            </div>

            {/* ── Linha 1: Painel 1 (por cultura) + Painel 2 (por moeda) ── */}
            <div style={{ display:"grid", gridTemplateColumns:"2fr 1fr", gap:14 }}>

              {/* Painel 1 — Comercialização Total por Cultura */}
              <div style={{ background:"var(--bg-card)", borderRadius:12, border:"0.5px solid var(--border)", padding:"20px 24px" }}>
                <div style={{ fontSize:13, fontWeight:700, color:"var(--text-1)", marginBottom:16 }}>1. Comercialização por Cultura</div>
                {culturas.length === 0 ? (
                  <div style={{ fontSize:12, color:"var(--text-muted)", padding:"20px 0", textAlign:"center" }}>Sem dados</div>
                ) : culturas.map((c, i) => {
                  const pctSc  = maxCultSc > 0 ? (c.sc / maxCultSc * 100) : 0;
                  const pctEnt = c.sc > 0 ? (c.entSc / c.sc * 100) : 0;
                  return (
                    <div key={c.cultura} style={{ marginBottom:14 }}>
                      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"baseline", marginBottom:5 }}>
                        <span style={{ fontSize:12, fontWeight:700, color:"var(--text-1)" }}>{c.cultura}</span>
                        <div style={{ display:"flex", gap:12, alignItems:"baseline" }}>
                          <span style={{ fontSize:13, fontWeight:800, color:cor(i) }}>{fmtN(c.sc, 0)} sc</span>
                          <span style={{ fontSize:10, color:"var(--text-3)" }}>{c.qtd} ctr(s)</span>
                        </div>
                      </div>
                      <div style={{ height:14, background:"var(--bg-tag)", borderRadius:7, overflow:"hidden", marginBottom:4 }}>
                        <div style={{ height:"100%", width:pctSc+"%", background:cor(i), borderRadius:7, position:"relative" }}>
                          <div style={{ position:"absolute", left:0, top:0, height:"100%", width:pctEnt+"%", background:"#16A34A", borderRadius:7 }} />
                        </div>
                      </div>
                      <div style={{ display:"flex", gap:12, fontSize:10, color:"var(--text-3)" }}>
                        <span style={{ color:"#16A34A" }}>Entregue: {fmtN(c.entSc,0)} sc ({fmtN(pctEnt,0)}%)</span>
                        <span>Saldo: {fmtN(c.saldoSc,0)} sc</span>
                        {c.valBRL > 0 && <span style={{ color:"#111111", fontWeight:600 }}>{fmtR2(c.valBRL)}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Painel 2 — Volume por Moeda */}
              <div style={{ background:"var(--bg-card)", borderRadius:12, border:"0.5px solid var(--border)", padding:"20px 24px" }}>
                <div style={{ fontSize:13, fontWeight:700, color:"var(--text-1)", marginBottom:16 }}>2. Volume por Moeda</div>
                {totalMoedaSc === 0 ? (
                  <div style={{ fontSize:12, color:"var(--text-muted)", textAlign:"center", padding:"20px 0" }}>Sem dados</div>
                ) : (
                  <>
                    <div style={{ display:"flex", justifyContent:"center", marginBottom:16 }}>
                      <svg width={130} height={130} viewBox="0 0 100 100">
                        {(() => {
                          const items = [
                            { sc: scBRL,    color:"#111111", label:"BRL" },
                            { sc: scUSD,    color:"#444444", label:"USD" },
                            { sc: scBarter, color:"#EF9F27", label:"Barter" },
                          ].filter(x => x.sc > 0);
                          let offset = 0;
                          const R = 35, cx = 50, cy = 50, circ = 2 * Math.PI * R;
                          return items.map((item, idx) => {
                            const dash = (item.sc / totalMoedaSc) * circ;
                            const el = (
                              <circle key={idx} cx={cx} cy={cy} r={R}
                                fill="none" stroke={item.color} strokeWidth={14}
                                strokeDasharray={dash+" "+(circ-dash)}
                                strokeDashoffset={-offset}
                                transform="rotate(-90 50 50)" />
                            );
                            offset += dash;
                            return el;
                          });
                        })()}
                        <text x="50" y="46" textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--text-1)">{fmtN(totalMoedaSc,0)}</text>
                        <text x="50" y="57" textAnchor="middle" fontSize="7" fill="var(--text-3)">sacas</text>
                      </svg>
                    </div>
                    {[
                      { sc: scBRL,    color:"#111111", label:"R$ (BRL)" },
                      { sc: scUSD,    color:"#444444", label:"US$ (USD)" },
                      { sc: scBarter, color:"#EF9F27", label:"Barter" },
                    ].filter(x => x.sc > 0).map(item => (
                      <div key={item.label} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:8, padding:"6px 10px", background:"var(--bg-card)", borderRadius:8, border:"0.5px solid var(--bg-tag)" }}>
                        <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                          <span style={{ width:10, height:10, borderRadius:3, background:item.color, display:"inline-block" }} />
                          <span style={{ fontSize:12, color:"var(--text-2)", fontWeight:600 }}>{item.label}</span>
                        </div>
                        <div style={{ textAlign:"right" }}>
                          <div style={{ fontSize:13, fontWeight:800, color:item.color }}>{fmtN(item.sc,0)} sc</div>
                          <div style={{ fontSize:9, color:"var(--text-3)" }}>{totalMoedaSc>0?fmtN(item.sc/totalMoedaSc*100,1):0}%</div>
                        </div>
                      </div>
                    ))}
                  </>
                )}
              </div>
            </div>

            {/* ── Linha 2: Painel 3 (valor por cultura) + Painel 4 (preço médio) ── */}
            {culturas.length > 0 && (
              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:14 }}>

                {/* Painel 3 — Valor de Venda Geral por Cultura */}
                <div style={{ background:"var(--bg-card)", borderRadius:12, border:"0.5px solid var(--border)", padding:"20px 24px" }}>
                  <div style={{ fontSize:13, fontWeight:700, color:"var(--text-1)", marginBottom:16 }}>3. Valor de Venda por Cultura</div>
                  {culturas.map((c, i) => {
                    const maxVal = culturas.reduce((m, x) => Math.max(m, x.valBRL), 0);
                    const pct    = maxVal > 0 ? (c.valBRL / maxVal * 100) : 0;
                    return (
                      <div key={c.cultura} style={{ marginBottom:12 }}>
                        <div style={{ display:"flex", justifyContent:"space-between", marginBottom:4 }}>
                          <span style={{ fontSize:12, fontWeight:600, color:"var(--text-1)" }}>{c.cultura}</span>
                          <span style={{ fontSize:13, fontWeight:800, color:"#16A34A" }}>{c.valBRL>0?fmtR2(c.valBRL):"—"}</span>
                        </div>
                        <div style={{ height:10, background:"var(--bg-tag)", borderRadius:5, overflow:"hidden" }}>
                          <div style={{ height:"100%", width:pct+"%", background:cor(i), borderRadius:5 }} />
                        </div>
                        <div style={{ fontSize:10, color:"var(--text-3)", marginTop:3 }}>{fmtN(c.sc,0)} sc · {c.qtd} contrato(s)</div>
                      </div>
                    );
                  })}
                </div>

                {/* Painel 4 — Média do Valor de Venda por Cultura */}
                <div style={{ background:"var(--bg-card)", borderRadius:12, border:"0.5px solid var(--border)", padding:"20px 24px" }}>
                  <div style={{ fontSize:13, fontWeight:700, color:"var(--text-1)", marginBottom:16 }}>4. Preço Médio por Cultura</div>
                  {culturas.map((c, i) => (
                    <div key={c.cultura} style={{ background:"var(--bg-card)", borderRadius:10, border:"0.5px solid var(--bg-tag)", padding:"12px 14px", marginBottom:10 }}>
                      <div style={{ display:"flex", alignItems:"center", gap:6, marginBottom:8 }}>
                        <span style={{ width:10, height:10, borderRadius:3, background:cor(i), display:"inline-block" }} />
                        <span style={{ fontSize:12, fontWeight:700, color:"var(--text-1)" }}>{c.cultura}</span>
                      </div>
                      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:8 }}>
                        {c.mediaBRL > 0 && (
                          <div>
                            <div style={{ fontSize:9, color:"var(--text-2)", marginBottom:2, fontWeight:600 }}>Média BRL</div>
                            <div style={{ fontSize:16, fontWeight:800, color:"#111111" }}>R$ {fmtN(c.mediaBRL,2)}/sc</div>
                          </div>
                        )}
                        {c.mediaUSD > 0 && (
                          <div>
                            <div style={{ fontSize:9, color:"var(--text-2)", marginBottom:2, fontWeight:600 }}>Média USD</div>
                            <div style={{ fontSize:16, fontWeight:800, color:"#444444" }}>US$ {fmtN(c.mediaUSD,2)}/sc</div>
                            <div style={{ fontSize:9, color:"var(--text-3)" }}>≈ R$ {fmtN(c.mediaUSD*ptax,2)}/sc</div>
                          </div>
                        )}
                        {c.mediaBRL === 0 && c.mediaUSD === 0 && (
                          <div style={{ fontSize:12, color:"var(--text-muted)", gridColumn:"1/-1" }}>Sem preço definido</div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ── Painel 5 — Comercializado por Produtor ── */}
            {produtores.length > 0 && (
              <div style={{ background:"var(--bg-card)", borderRadius:12, border:"0.5px solid var(--border)", padding:"20px 24px" }}>
                <div style={{ fontSize:13, fontWeight:700, color:"var(--text-1)", marginBottom:16 }}>5. Comercializado por Produtor</div>
                <div style={{ display:"grid", gridTemplateColumns:"200px 1fr", gap:24, alignItems:"start" }}>
                  <svg width={200} height={200} viewBox="0 0 100 100">
                    {(() => {
                      const items = produtores.slice(0, 7);
                      let offset = 0;
                      const R = 35, cx = 50, cy = 50, circ = 2 * Math.PI * R;
                      return items.map((p, idx) => {
                        const dash = totalSc > 0 ? (p.sc / totalSc) * circ : 0;
                        const el = (
                          <circle key={idx} cx={cx} cy={cy} r={R}
                            fill="none" stroke={cor(idx)} strokeWidth={14}
                            strokeDasharray={dash+" "+(circ-dash)}
                            strokeDashoffset={-offset}
                            transform="rotate(-90 50 50)" />
                        );
                        offset += dash;
                        return el;
                      });
                    })()}
                    <text x="50" y="47" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--text-1)">{produtores.length}</text>
                    <text x="50" y="57" textAnchor="middle" fontSize="7" fill="var(--text-3)">produtores</text>
                  </svg>
                  <OperationalGrid data-arato-grid="true" style={{ width:"100%", borderCollapse:"collapse", fontSize:12 }}>
                    <thead>
                      <tr style={{ background:"var(--bg-card)" }}>
                        {["#","Produtor","Volume (sc)","% do total","Receita (BRL)","Contratos"].map((h, i) => (
                          <th key={h} style={{ padding:"6px 10px", textAlign:i>=2?"right":"left", fontSize:10, fontWeight:600, color:"var(--text-2)", borderBottom:"0.5px solid var(--border)" }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {produtores.map((p, i) => (
                        <tr key={p.nome} style={{ borderBottom:"0.5px solid var(--bg-tag)", background:i%2===0?"#fff":"#FAFBFC" }}>
                          <td style={{ padding:"7px 10px" }}>
                            <span style={{ width:20, height:20, borderRadius:"50%", background:cor(i), color:"#fff", fontSize:9, fontWeight:700, display:"inline-flex", alignItems:"center", justifyContent:"center" }}>{i+1}</span>
                          </td>
                          <td style={{ padding:"7px 10px", fontWeight:600, color:"var(--text-1)" }}>{p.nome}</td>
                          <td style={{ padding:"7px 10px", textAlign:"right", fontWeight:700 }}>{fmtN(p.sc, 0)}</td>
                          <td style={{ padding:"7px 10px", textAlign:"right" }}>
                            <div style={{ display:"flex", alignItems:"center", gap:6, justifyContent:"flex-end" }}>
                              <div style={{ width:60, height:4, background:"var(--bg-tag)", borderRadius:2, overflow:"hidden" }}>
                                <div style={{ width:(totalSc>0?p.sc/totalSc*100:0)+"%", height:"100%", background:cor(i) }} />
                              </div>
                              <span style={{ fontSize:10, color:"var(--text-2)", minWidth:30 }}>{totalSc>0?fmtN(p.sc/totalSc*100,1):0}%</span>
                            </div>
                          </td>
                          <td style={{ padding:"7px 10px", textAlign:"right", color:"#16A34A", fontWeight:600 }}>{p.valBRL>0?fmtR2(p.valBRL):"—"}</td>
                          <td style={{ padding:"7px 10px", textAlign:"right", color:"var(--text-3)" }}>{p.qtd}</td>
                        </tr>
                      ))}
                    </tbody>
                  </OperationalGrid>
                </div>
              </div>
            )}

            {/* ── Linha 3: Painel 6 (saldo sacas) + Painel 7 (saldo financeiro) ── */}
            {culturas.length > 0 && (
              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:14 }}>

                {/* Painel 6 — Saldo em Sacas por Cultura */}
                <div style={{ background:"var(--bg-card)", borderRadius:12, border:"0.5px solid var(--border)", padding:"20px 24px" }}>
                  <div style={{ fontSize:13, fontWeight:700, color:"var(--text-1)", marginBottom:4 }}>6. Saldo a Entregar por Cultura</div>
                  <div style={{ fontSize:11, color:"var(--text-3)", marginBottom:16 }}>Sacas contratadas ainda não entregues</div>
                  {culturas.filter(c => c.saldoSc > 0).length === 0 ? (
                    <div style={{ fontSize:12, color:"#16A34A", fontWeight:600, textAlign:"center", padding:"20px 0" }}>Todas as sacas entregues!</div>
                  ) : culturas.filter(c => c.saldoSc > 0).map((c, i) => {
                    const maxSaldo = Math.max(...culturas.map(x => x.saldoSc));
                    const pct = maxSaldo > 0 ? (c.saldoSc / maxSaldo * 100) : 0;
                    return (
                      <div key={c.cultura} style={{ marginBottom:12 }}>
                        <div style={{ display:"flex", justifyContent:"space-between", marginBottom:4 }}>
                          <span style={{ fontSize:12, fontWeight:600 }}>{c.cultura}</span>
                          <span style={{ fontSize:13, fontWeight:800, color:"#E24B4A" }}>{fmtN(c.saldoSc,0)} sc</span>
                        </div>
                        <div style={{ height:10, background:"var(--bg-tag)", borderRadius:5, overflow:"hidden" }}>
                          <div style={{ height:"100%", width:pct+"%", background:"#E24B4A", borderRadius:5 }} />
                        </div>
                        <div style={{ fontSize:10, color:"var(--text-3)", marginTop:3 }}>
                          de {fmtN(c.sc,0)} sc contratados · {c.sc>0?fmtN(c.entSc/c.sc*100,0):0}% entregue
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Painel 7 — Saldo Financeiro Projetado por Cultura */}
                <div style={{ background:"var(--bg-card)", borderRadius:12, border:"0.5px solid var(--border)", padding:"20px 24px" }}>
                  <div style={{ fontSize:13, fontWeight:700, color:"var(--text-1)", marginBottom:4 }}>7. Receita Projetada a Realizar</div>
                  <div style={{ fontSize:11, color:"var(--text-3)", marginBottom:16 }}>Saldo pendente × preço médio por cultura</div>
                  <div style={{ background:"#EBF3FC", borderRadius:8, padding:"10px 14px", marginBottom:14, display:"flex", justifyContent:"space-between", alignItems:"center" }}>
                    <span style={{ fontSize:11, color:"#0D0D0D", fontWeight:600 }}>Total projetado</span>
                    <span style={{ fontSize:16, fontWeight:800, color:"#111111" }}>{fmtR2(saldoFinProjBRL)}</span>
                  </div>
                  {culturas.filter(c => c.saldoSc > 0).map((c) => {
                    const precoRef = c.mediaBRL > 0 ? c.mediaBRL : (c.mediaUSD > 0 ? c.mediaUSD * ptax : precoMedPond);
                    const projBRL  = c.saldoSc * precoRef;
                    return (
                      <div key={c.cultura} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"8px 12px", background:"var(--bg-card)", borderRadius:8, marginBottom:8, border:"0.5px solid var(--bg-tag)" }}>
                        <div>
                          <div style={{ fontSize:12, fontWeight:600, color:"var(--text-1)" }}>{c.cultura}</div>
                          <div style={{ fontSize:10, color:"var(--text-3)" }}>{fmtN(c.saldoSc,0)} sc × {precoRef>0?"R$ "+fmtN(precoRef,2)+"/sc":"preço não definido"}</div>
                        </div>
                        <div style={{ fontSize:15, fontWeight:800, color:projBRL>0?"#14532D":"var(--text-3)" }}>{projBRL>0?fmtR2(projBRL):"—"}</div>
                      </div>
                    );
                  })}
                  {culturas.every(c => c.saldoSc === 0) && (
                    <div style={{ fontSize:12, color:"#16A34A", fontWeight:600, textAlign:"center", padding:"20px 0" }}>Sem saldo a entregar!</div>
                  )}
                </div>
              </div>
            )}

            {/* ── Painel 8 — Gráfico de Barras por Comprador ── */}
            {compradores.length > 0 && (
              <div style={{ background:"var(--bg-card)", borderRadius:12, border:"0.5px solid var(--border)", padding:"20px 24px" }}>
                <div style={{ display:"flex", justifyContent:"space-between", alignItems:"baseline", marginBottom:16 }}>
                  <div style={{ fontSize:13, fontWeight:700, color:"var(--text-1)" }}>8. Volume por Comprador</div>
                  <span style={{ fontSize:11, color:"var(--text-3)" }}>{compradores.length} compradores · {fmtN(totalSc,0)} sc total</span>
                </div>
                <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
                  {compradores.map((c, i) => {
                    const pct    = maxCompSc > 0 ? (c.sc / maxCompSc * 100) : 0;
                    const pctTot = totalSc   > 0 ? (c.sc / totalSc * 100) : 0;
                    const exp    = comprExpand.has(c.nome);
                    return (
                      <div key={c.nome}>
                        <div
                          onClick={() => { const n = new Set(comprExpand); if (exp) n.delete(c.nome); else n.add(c.nome); setComprExpand(n); }}
                          style={{ display:"flex", alignItems:"center", gap:12, cursor:"pointer", padding:"6px 4px", borderRadius:6, background:exp?"#EBF3FC":"transparent" }}>
                          <span style={{ fontSize:10, color:"var(--text-3)", width:16, textAlign:"right", flexShrink:0 }}>{i+1}</span>
                          <span style={{ fontSize:12, fontWeight:600, color:"var(--text-1)", width:180, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap", flexShrink:0 }}>{c.nome}</span>
                          <div style={{ flex:1, height:16, background:"var(--bg-tag)", borderRadius:8, overflow:"hidden" }}>
                            <div style={{ height:"100%", width:pct+"%", background:cor(i), borderRadius:8 }} />
                          </div>
                          <span style={{ fontSize:12, fontWeight:700, color:cor(i), width:80, textAlign:"right", flexShrink:0 }}>{fmtN(c.sc,0)} sc</span>
                          <span style={{ fontSize:10, color:"var(--text-3)", width:36, textAlign:"right", flexShrink:0 }}>{fmtN(pctTot,1)}%</span>
                          <span style={{ fontSize:10, color:exp?"#111111":"var(--text-muted)", width:14 }}>{exp?"▲":"▼"}</span>
                        </div>
                        {exp && (
                          <div style={{ background:"var(--bg-card)", borderRadius:8, border:"0.5px solid var(--bg-tag)", margin:"4px 0 8px 34px", overflow:"hidden" }}>
                            <OperationalGrid data-arato-grid="true" style={{ width:"100%", borderCollapse:"collapse", fontSize:11 }}>
                              <thead>
                                <tr style={{ background:"var(--bg-tag)" }}>
                                  {["Nº","Produto","Sacas","Entregue","% Ent.","Preço","Moeda","Status"].map((h, hi) => (
                                    <th key={h} style={{ padding:"5px 10px", textAlign:hi>=2?"right":"left", fontSize:9, fontWeight:600, color:"var(--text-2)" }}>{h}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {c.contratos.map((ct, ci) => {
                                  const scCt   = recSc(ct);
                                  const entPct = scCt > 0 ? (entSc(ct) / scCt * 100) : 0;
                                  const stCol  = ct.status==="encerrado"?"#16A34A":ct.status==="cancelado"?"#E24B4A":"#EF9F27";
                                  return (
                                    <tr key={ci} style={{ borderBottom:"0.5px solid var(--bg-tag)" }}>
                                      <td style={{ padding:"5px 10px", color:"var(--text-3)" }}>{ct.numero||"—"}</td>
                                      <td style={{ padding:"5px 10px", fontWeight:600 }}>{ct.produto}</td>
                                      <td style={{ padding:"5px 10px", textAlign:"right", fontWeight:700 }}>{fmtN(scCt,0)}</td>
                                      <td style={{ padding:"5px 10px", textAlign:"right" }}>{fmtN(entSc(ct),0)}</td>
                                      <td style={{ padding:"5px 10px", textAlign:"right" }}>
                                        <div style={{ display:"flex", alignItems:"center", gap:4, justifyContent:"flex-end" }}>
                                          <div style={{ width:28, height:3, background:"var(--border)", borderRadius:2, overflow:"hidden" }}>
                                            <div style={{ width:Math.min(entPct,100)+"%", height:"100%", background:entPct>=100?"#16A34A":"#EF9F27" }} />
                                          </div>
                                          <span style={{ fontSize:9, color:"var(--text-3)" }}>{fmtN(entPct,0)}%</span>
                                        </div>
                                      </td>
                                      <td style={{ padding:"5px 10px", textAlign:"right" }}>
                                        {(ct.preco??0)>0?<span style={{ color:ct.moeda==="USD"?"#444444":"#111111", fontWeight:600 }}>{ct.moeda==="USD"?"US$":"R$"} {fmtN(ct.preco!,2)}</span>:<span style={{ color:"var(--text-muted)" }}>—</span>}
                                      </td>
                                      <td style={{ padding:"5px 10px", textAlign:"right" }}>
                                        <span style={{ background:ct.moeda==="USD"?"#EBF3FC":"#F0F5FF", color:ct.moeda==="USD"?"#444444":"#111111", borderRadius:6, padding:"1px 5px", fontSize:9, fontWeight:700 }}>{ct.moeda??"BRL"}</span>
                                      </td>
                                      <td style={{ padding:"5px 10px", textAlign:"right" }}>
                                        <span style={{ color:stCol, fontWeight:600, fontSize:9, textTransform:"capitalize" }}>{ct.status}</span>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </OperationalGrid>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {contratosVisiveis.length === 0 && (
              <div style={{ textAlign:"center", padding:60, color:"var(--text-3)", fontSize:13, background:"var(--bg-card)", borderRadius:12, border:"0.5px solid var(--border)" }}>
                Nenhum contrato encontrado para os filtros selecionados.
              </div>
            )}

          </div>
          );
        })()}

        {/* ═══════════ FINANCEIRO ═══════════ */}
        {!loading && aba === "financeiro" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {/* KPIs */}
            <div data-arato-kpis="true" style={{ display: "grid", gridTemplateColumns: "repeat(5,1fr)", gap: 12 }}>
              {[
                { label: "CP Vencidas",       v: cpVencidas, color: cpVencidas > 0 ? "#791F1F" : "var(--text-3)",   bg: cpVencidas > 0 ? "#FCEBEB" : "var(--bg-page)" },
                { label: "CP a Vencer 30d",   v: cpA30,      color: cpA30 > 0      ? "#7A5A12" : "var(--text-3)",   bg: cpA30 > 0      ? "#FBF3E0" : "var(--bg-page)" },
                { label: "CR a Receber 30d",  v: crA30,      color: crA30 > 0      ? "#14532D" : "var(--text-3)",   bg: crA30 > 0      ? "#ECFDF5" : "var(--bg-page)" },
                { label: "Total CP em Aberto",v: totalCP,    color: "var(--text-1)",                              bg: "var(--bg-card)"                               },
                { label: "Saldo Líquido",     v: saldoLiq,   color: saldoLiq >= 0  ? "#14532D" : "#791F1F", bg: saldoLiq >= 0  ? "#ECFDF5" : "#FCEBEB" },
              ].map(c => (
                <div key={c.label} style={{ background: c.bg, borderRadius: 10, padding: "14px 16px", border: "0.5px solid var(--border)" }}>
                  <div style={{ fontSize: 10, color: "#666", marginBottom: 4 }}>{c.label}</div>
                  <div style={{ fontSize: 17, fontWeight: 700, color: c.color }}>{fmtR(c.v)}</div>
                </div>
              ))}
            </div>

            {/* Liquidez 90 dias */}
            <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", padding: "16px 20px" }}>
              <div style={{ fontWeight: 700, fontSize: 12, color: "var(--text-1)", marginBottom: 14 }}>Fluxo de Liquidez — Próximos 90 dias</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12 }}>
                {liquidez90.map(l => {
                  const saldo = l.cr - l.cp;
                  return (
                    <div key={l.label} style={{ border: "0.5px solid var(--bg-tag)", borderRadius: 10, padding: "12px 14px" }}>
                      <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-2)", marginBottom: 8 }}>{l.label}</div>
                      <div style={{ marginBottom: 4 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: "var(--text-3)", marginBottom: 2 }}>
                          <span>CP</span><span style={{ color: "#E24B4A", fontWeight: 600 }}>{fmtR(l.cp)}</span>
                        </div>
                        <div style={{ height: 5, borderRadius: 3, background: "var(--bg-tag)", overflow: "hidden" }}>
                          <div style={{ width: `${pct(l.cp, maxLiq)}%`, height: "100%", background: "#E24B4A" }} />
                        </div>
                      </div>
                      <div style={{ marginBottom: 8 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: "var(--text-3)", marginBottom: 2 }}>
                          <span>CR</span><span style={{ color: "#16A34A", fontWeight: 600 }}>{fmtR(l.cr)}</span>
                        </div>
                        <div style={{ height: 5, borderRadius: 3, background: "var(--bg-tag)", overflow: "hidden" }}>
                          <div style={{ width: `${pct(l.cr, maxLiq)}%`, height: "100%", background: "#16A34A" }} />
                        </div>
                      </div>
                      <div style={{ borderTop: "0.5px solid var(--bg-tag)", paddingTop: 6, fontSize: 12, fontWeight: 700, color: saldo >= 0 ? "#16A34A" : "#E24B4A" }}>
                        {saldo >= 0 ? "+" : ""}{fmtR(saldo)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Cobertura CP vs CR */}
            {(totalCP > 0 || totalCR > 0) && (
              <div style={{ background: "var(--bg-card)", borderRadius: 10, border: "0.5px solid var(--border)", padding: "14px 20px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--text-2)", marginBottom: 6 }}>
                  <span>CP Total em aberto: <strong style={{ color: "#E24B4A" }}>{fmtR(totalCP)}</strong></span>
                  <span>Índice de cobertura: <strong style={{ color: totalCR >= totalCP ? "#16A34A" : "#E24B4A" }}>
                    {totalCP > 0 ? fmtN(totalCR / totalCP * 100, 0) + "%" : "—"}
                  </strong> (CR ÷ CP)</span>
                  <span>CR Total a receber: <strong style={{ color: "#16A34A" }}>{fmtR(totalCR)}</strong></span>
                </div>
                <div style={{ display: "flex", height: 10, borderRadius: 5, overflow: "hidden", gap: 2 }}>
                  <div style={{ flex: totalCP || 1, background: "#E24B4A", borderRadius: 3 }} />
                  <div style={{ flex: totalCR || 1, background: "#16A34A", borderRadius: 3 }} />
                </div>
              </div>
            )}

            {/* Tabela lançamentos em aberto */}
            <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", overflow: "hidden" }}>
              <div style={{ padding: "12px 18px", borderBottom: "0.5px solid var(--border)", fontWeight: 700, fontSize: 12, color: "var(--text-1)" }}>Lançamentos em Aberto</div>
              <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ background: "var(--bg-card)" }}>
                    {["Tipo", "Descrição", "Categoria", "Vencimento", "Valor"].map((h, i) => (
                      <th key={h} style={{ padding: "7px 14px", textAlign: i >= 4 ? "right" : "left", fontSize: 10, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border)" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {lancamentosFiltrados.filter(l => l.status !== "baixado").sort((a, b) => a.data_vencimento.localeCompare(b.data_vencimento)).slice(0, 30).map((l, i, arr) => {
                    const venc = l.data_vencimento < hj;
                    return (
                      <tr key={l.id} style={{ borderBottom: i < arr.length - 1 ? "0.5px solid var(--bg-tag)" : "none", background: venc && l.tipo === "pagar" ? "#FFF8F8" : "transparent" }}>
                        <td style={{ padding: "8px 14px" }}>
                          <span style={{ background: l.tipo === "pagar" ? "#FCEBEB" : "#ECFDF5", color: l.tipo === "pagar" ? "#791F1F" : "#14532D", borderRadius: 4, padding: "2px 7px", fontSize: 10, fontWeight: 600 }}>
                            {l.tipo === "pagar" ? "CP" : "CR"}
                          </span>
                        </td>
                        <td style={{ padding: "8px 14px", fontSize: 11, color: "var(--text-1)", maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.descricao}</td>
                        <td style={{ padding: "8px 14px", fontSize: 10, color: "var(--text-3)" }}>{l.categoria ?? "—"}</td>
                        <td style={{ padding: "8px 14px", fontSize: 11, color: venc && l.tipo === "pagar" ? "#E24B4A" : "var(--text-2)", fontWeight: venc ? 600 : 400 }}>
                          {fmtDt(l.data_vencimento)}{venc && l.tipo === "pagar" ? " ⚠" : ""}
                        </td>
                        <td style={{ padding: "8px 14px", textAlign: "right", fontSize: 12, fontWeight: 600, color: l.tipo === "pagar" ? "#E24B4A" : "#16A34A" }}>{fmtR(l.valor)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </OperationalGrid>
            </div>
          </div>
        )}

        {/* ═══════════ CÂMBIO / USD ═══════════ */}
        {!loading && aba === "cambio" && (() => {
          // ── Fluxo USD — filtrado por ANO CIVIL (independente do filtro de safra) ──
          const anoFiltro = filtroCambioAno === "todos" ? null : Number(filtroCambioAno);
          const dentroDoAno = (dt?: string | null) => {
            if (!dt) return false;
            if (!anoFiltro) return true;
            return dt.startsWith(String(anoFiltro));
          };

          // Exposição em dólar (lib/bi/cambio.ts): títulos em aberto, saldo de contratos de grãos sem título e parcelas de
          // contratos financeiros em USD. Lista bruta (não filtrada por safra); o ano civil filtra pela data.
          const todosUsd = movimentosUsd({ titulos: lancamentos, contratos, itens: itensUsd, cfContratos, cfParcelas, hoje: hojeLocal() });
          const msUsd = todosUsd.filter(m => dentroDoAno(m.data));
          const porData: Map<string, { cpUsd: number; crUsd: number; atraso: boolean; items: { tipo: "cp"|"cr"; desc: string; valor: number }[] }> = new Map();
          for (const m of msUsd) {
            const e = porData.get(m.data) ?? { cpUsd: 0, crUsd: 0, atraso: m.atraso, items: [] };
            if (m.tipo === "cp") e.cpUsd += m.valor; else e.crUsd += m.valor;
            e.items.push({ tipo: m.tipo, desc: `${m.contraparte} · ${m.desc}`, valor: m.valor });
            porData.set(m.data, e);
          }
          const datas = Array.from(porData.keys()).sort();
          const totalCpUsd = msUsd.filter(m => m.tipo === "cp").reduce((s, m) => s + m.valor, 0);
          const totalCrUsd = msUsd.filter(m => m.tipo === "cr").reduce((s, m) => s + m.valor, 0);
          const saldoUsd   = totalCrUsd - totalCpUsd;
          const descasadas = datasDescasadas(msUsd);
          // Em atraso: vencido e ainda em aberto, de qualquer ano (não depende do filtro)
          const atrasoCp = todosUsd.filter(m => m.atraso && m.tipo === "cp").reduce((s, m) => s + m.valor, 0);
          const atrasoCr = todosUsd.filter(m => m.atraso && m.tipo === "cr").reduce((s, m) => s + m.valor, 0);
          const meses = porMesUsd(msUsd);
          const contrapartes = porContraparteUsd(msUsd);
          const cotacao    = precos?.usdBrl ?? 5.10;

          // ── Cessão de Crédito ───────────────────────────────────
          const conCessao = contratos.filter(c => c.dado_em_cessao && c.status !== "cancelado");

          return (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {/* KPIs USD */}
              <div data-arato-kpis="true" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12 }}>
                {[
                  { label: "Em atraso (USD, todos os anos)", v: `USD ${fmtN(atrasoCp, 2)}`, sub: atrasoCr > 0 ? `a pagar vencido · a receber vencido USD ${fmtN(atrasoCr, 2)}` : "a pagar vencido e em aberto", color: atrasoCp > 0 ? "#B45309" : "#16A34A", bg: atrasoCp > 0 ? "#FBF3E0" : "#ECFDF5" },
                  { label: "Total CP em USD",       v: `USD ${fmtN(totalCpUsd, 2)}`,  sub: fmtR(totalCpUsd * cotacao),  color: "#E24B4A", bg: "#FCEBEB" },
                  { label: "Total CR em USD",        v: `USD ${fmtN(totalCrUsd, 2)}`, sub: fmtR(totalCrUsd * cotacao),   color: "#16A34A", bg: "#ECFDF5" },
                  { label: "Saldo Líquido USD",      v: `${saldoUsd >= 0 ? "+" : ""}USD ${fmtN(Math.abs(saldoUsd), 2)}`, sub: saldoUsd >= 0 ? "Posição coberta" : "Posição descoberta", color: saldoUsd >= 0 ? "#16A34A" : "#E24B4A", bg: saldoUsd >= 0 ? "#ECFDF5" : "#FCEBEB" },
                  { label: "Datas Descasadas",       v: `${descasadas.length}`,         sub: descasadas.length > 0 ? "risco cambial" : "todas cobertas",   color: descasadas.length > 0 ? "#E24B4A" : "#16A34A", bg: descasadas.length > 0 ? "#FCEBEB" : "#ECFDF5" },
                ].map(k => (
                  <div key={k.label} style={{ background: k.bg, borderRadius: 10, padding: "14px 16px", border: "0.5px solid var(--border)" }}>
                    <div style={{ fontSize: 10, color: "#666", marginBottom: 4 }}>{k.label}</div>
                    <div style={{ fontSize: 17, fontWeight: 700, color: k.color }}>{k.v}</div>
                    <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 2 }}>{k.sub}</div>
                  </div>
                ))}
              </div>

              {/* Cotação + seletor de ano civil */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: -6 }}>
                <span style={{ fontSize: 11, color: "var(--text-3)" }}>
                  Cotação usada: USD/BRL {fmtN(cotacao, 4)} · {precos ? "ao vivo" : "estimada"}
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={{ fontSize: 11, color: "var(--text-2)" }}>Ano civil:</span>
                  <div style={{ display: "flex", gap: 4 }}>
                    {["todos", ...Array.from({ length: 6 }, (_, i) => String(new Date().getFullYear() + i - 1))].map(ano => (
                      <OperationalButton data-arato-button="toggle" key={ano} type="button" onClick={() => setFiltroCambioAno(ano)}
                        style={{
                          fontSize: 11, fontWeight: 600, padding: "3px 10px", borderRadius: 6, border: "0.5px solid",
                          cursor: "pointer",
                          borderColor:  filtroCambioAno === ano ? "#111111" : "var(--border)",
                          background:   filtroCambioAno === ano ? "#111111" : "var(--bg-card)",
                          color:        filtroCambioAno === ano ? "#fff"    : "var(--text-2)",
                        }}>
                        {ano === "todos" ? "Todos" : ano}
                      </OperationalButton>
                    ))}
                  </div>
                </div>
              </div>

              {/* Resumos: por mês (com saldo acumulado) e por fornecedor / comprador */}
              {msUsd.length > 0 && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(420px,1fr))", gap: 16 }}>
                  <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", overflow: "hidden" }}>
                    <div style={{ padding: "12px 20px", background: "#111111", fontSize: 12, fontWeight: 700, color: "#fff" }}>Exposição por mês</div>
                    <div style={{ maxHeight: 360, overflowY: "auto" }}>
                      <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                        <thead><tr>{["Mês", "Sai (CP)", "Entra (CR)", "Saldo do mês", "Acumulado"].map((h, i) => <th key={h} style={{ padding: "8px 14px", textAlign: i ? "right" : "left", fontSize: 10, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border)", position: "sticky", top: 0, background: "var(--bg-card)" }}>{h}</th>)}</tr></thead>
                        <tbody>
                          {meses.map(m => {
                            const [y, mm] = m.mes.split("-");
                            return (
                              <tr key={m.mes} style={{ borderBottom: "0.5px solid var(--bg-tag)", background: m.mes < hojeLocal().slice(0, 7) ? "#FFFBF2" : undefined }}>
                                <td style={{ padding: "7px 14px", fontSize: 12, fontWeight: 600 }}>{mm}/{y}</td>
                                <td style={{ padding: "7px 14px", fontSize: 12, textAlign: "right", color: m.cp ? "#E24B4A" : "var(--text-3)" }}>{m.cp ? fmtN(m.cp, 2) : "—"}</td>
                                <td style={{ padding: "7px 14px", fontSize: 12, textAlign: "right", color: m.cr ? "#16A34A" : "var(--text-3)" }}>{m.cr ? fmtN(m.cr, 2) : "—"}</td>
                                <td style={{ padding: "7px 14px", fontSize: 12, textAlign: "right", fontWeight: 600, color: m.saldo >= 0 ? "#16A34A" : "#E24B4A" }}>{m.saldo >= 0 ? "+" : "−"}{fmtN(Math.abs(m.saldo), 2)}</td>
                                <td style={{ padding: "7px 14px", fontSize: 12, textAlign: "right", fontWeight: 700, color: m.acumulado >= 0 ? "#16A34A" : "#E24B4A" }}>{m.acumulado >= 0 ? "+" : "−"}{fmtN(Math.abs(m.acumulado), 2)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </OperationalGrid>
                    </div>
                    <div style={{ padding: "8px 14px", fontSize: 10, color: "var(--text-3)", borderTop: "0.5px solid var(--border)" }}>Valores em USD. Meses passados (fundo amarelo) são títulos vencidos ainda em aberto. Acumulado negativo = dólar a comprar.</div>
                  </div>
                  <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", overflow: "hidden" }}>
                    <div style={{ padding: "12px 20px", background: "#111111", fontSize: 12, fontWeight: 700, color: "#fff" }}>Por fornecedor / comprador</div>
                    <div style={{ maxHeight: 360, overflowY: "auto" }}>
                      <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                        <thead><tr>{["Contraparte", "Tipo", "USD", "Títulos", "Em atraso", "Próximo venc."].map((h, i) => <th key={h} style={{ padding: "8px 14px", textAlign: i >= 2 ? "right" : "left", fontSize: 10, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border)", position: "sticky", top: 0, background: "var(--bg-card)" }}>{h}</th>)}</tr></thead>
                        <tbody>
                          {contrapartes.map(c => (
                            <tr key={`${c.tipo}|${c.nome}`} style={{ borderBottom: "0.5px solid var(--bg-tag)" }}>
                              <td style={{ padding: "7px 14px", fontSize: 12, fontWeight: 600 }}>{c.nome}</td>
                              <td style={{ padding: "7px 14px", fontSize: 11 }}><span style={{ color: c.tipo === "cp" ? "#E24B4A" : "#16A34A", fontWeight: 600 }}>{c.tipo === "cp" ? "A pagar" : "A receber"}</span></td>
                              <td style={{ padding: "7px 14px", fontSize: 12, textAlign: "right", fontWeight: 600 }}>{fmtN(c.valor, 2)}</td>
                              <td style={{ padding: "7px 14px", fontSize: 12, textAlign: "right" }}>{c.titulos}</td>
                              <td style={{ padding: "7px 14px", fontSize: 12, textAlign: "right", color: c.atraso ? "#B45309" : "var(--text-3)" }}>{c.atraso ? fmtN(c.atraso, 2) : "—"}</td>
                              <td style={{ padding: "7px 14px", fontSize: 12, textAlign: "right" }}>{c.proximo ? fmtDt(c.proximo) : "—"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </OperationalGrid>
                    </div>
                  </div>
                </div>
              )}

              {/* Timeline de fluxo USD */}
              {datas.length === 0 ? (
                <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", padding: "40px 20px", textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
                  Nenhum lançamento em USD encontrado.<br />
                  <span style={{ fontSize: 11 }}>CP e CR em moeda USD aparecerão aqui para análise de descasamento.</span>
                </div>
              ) : (
                <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", overflow: "hidden" }}>
                  <div style={{ padding: "12px 20px", borderBottom: "0.5px solid var(--border)", background: "#111111", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: "#fff" }}>Fluxo USD por Data</span>
                    <span style={{ fontSize: 11, color: "rgba(255,255,255,0.6)" }}>
                      {descasadas.length > 0
                        ? `⚠ ${descasadas.length} data${descasadas.length > 1 ? "s" : ""} descasada${descasadas.length > 1 ? "s" : ""} — risco de exposição cambial`
                        : "✓ Todas as datas com USD coberto"}
                    </span>
                  </div>
                  <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead>
                      <tr style={{ background: "var(--bg-card)" }}>
                        {["Data", "CP a Pagar (USD)", "CR a Receber (USD)", "Saldo USD", "Saldo BRL", "Status"].map((h, i) => (
                          <th key={h} style={{ padding: "8px 16px", textAlign: i >= 1 ? "right" : "left", fontSize: 10, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border)" }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {datas.map((dt, i) => {
                        const e = porData.get(dt)!;
                        const net = e.crUsd - e.cpUsd;
                        const descasado = e.cpUsd > e.crUsd;
                        const maxVal = Math.max(e.cpUsd, e.crUsd, 1);
                        return (
                          <tr key={dt}
                            onClick={() => router.push(`/financeiro/pagar?vencDe=${dt}&vencAte=${dt}&moeda=USD`)}
                            style={{ borderBottom: i < datas.length - 1 ? "0.5px solid var(--bg-tag)" : "none", background: descasado ? "#FFF8F8" : "transparent", cursor: "pointer" }}
                            title="Ver no Contas a Pagar"
                          >
                            <td style={{ padding: "10px 16px" }}>
                              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-1)" }}>{fmtDt(dt)}{e.atraso && <span style={{ marginLeft: 6, fontSize: 9, fontWeight: 700, color: "#7A5200", background: "#FBF3E0", borderRadius: 4, padding: "1px 5px" }}>EM ATRASO</span>}</div>
                              {/* mini-barras */}
                              <div style={{ marginTop: 4, display: "flex", flexDirection: "column", gap: 2 }}>
                                {e.cpUsd > 0 && (
                                  <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                                    <span style={{ fontSize: 9, color: "#E24B4A", width: 18 }}>CP</span>
                                    <div style={{ flex: 1, height: 4, borderRadius: 2, background: "var(--bg-tag)", overflow: "hidden", minWidth: 80 }}>
                                      <div style={{ width: `${pct(e.cpUsd, maxVal)}%`, height: "100%", background: "#E24B4A" }} />
                                    </div>
                                  </div>
                                )}
                                {e.crUsd > 0 && (
                                  <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                                    <span style={{ fontSize: 9, color: "#16A34A", width: 18 }}>CR</span>
                                    <div style={{ flex: 1, height: 4, borderRadius: 2, background: "var(--bg-tag)", overflow: "hidden", minWidth: 80 }}>
                                      <div style={{ width: `${pct(e.crUsd, maxVal)}%`, height: "100%", background: "#16A34A" }} />
                                    </div>
                                  </div>
                                )}
                              </div>
                            </td>
                            <td style={{ padding: "10px 16px", textAlign: "right" }}>
                              <div style={{ fontSize: 12, fontWeight: 600, color: e.cpUsd > 0 ? "#E24B4A" : "var(--text-3)" }}>
                                {e.cpUsd > 0 ? `USD ${fmtN(e.cpUsd, 2)}` : "—"}
                              </div>
                              {e.items.filter(x => x.tipo === "cp").slice(0, 3).map((x, j) => (
                                <div key={j} title={x.desc} style={{ fontSize: 9, color: "var(--text-3)", marginTop: 1 }}>{x.desc.slice(0, 48)} · USD {fmtN(x.valor, 2)}</div>
                              ))}
                              {e.items.filter(x => x.tipo === "cp").length > 3 && <div style={{ fontSize: 9, color: "var(--text-3)" }}>+ {e.items.filter(x => x.tipo === "cp").length - 3} título(s)</div>}
                            </td>
                            <td style={{ padding: "10px 16px", textAlign: "right" }}>
                              <div style={{ fontSize: 12, fontWeight: 600, color: e.crUsd > 0 ? "#16A34A" : "var(--text-3)" }}>
                                {e.crUsd > 0 ? `USD ${fmtN(e.crUsd, 2)}` : "—"}
                              </div>
                              {e.items.filter(x => x.tipo === "cr").slice(0, 3).map((x, j) => (
                                <div key={j} title={x.desc} style={{ fontSize: 9, color: "var(--text-3)", marginTop: 1 }}>{x.desc.slice(0, 48)} · USD {fmtN(x.valor, 2)}</div>
                              ))}
                              {e.items.filter(x => x.tipo === "cr").length > 3 && <div style={{ fontSize: 9, color: "var(--text-3)" }}>+ {e.items.filter(x => x.tipo === "cr").length - 3} título(s)</div>}
                            </td>
                            <td style={{ padding: "10px 16px", textAlign: "right" }}>
                              <div style={{ fontSize: 13, fontWeight: 700, color: net >= 0 ? "#16A34A" : "#E24B4A" }}>
                                {net >= 0 ? "+" : ""}USD {fmtN(Math.abs(net), 2)}
                              </div>
                            </td>
                            <td style={{ padding: "10px 16px", textAlign: "right", fontSize: 11, color: "var(--text-2)" }}>
                              {net >= 0 ? "+" : ""}{fmtR(net * cotacao)}
                            </td>
                            <td style={{ padding: "10px 16px", textAlign: "right" }}>
                              {descasado ? (
                                <span style={{ background: "#FCEBEB", color: "#791F1F", borderRadius: 5, padding: "2px 8px", fontSize: 10, fontWeight: 700 }}>
                                  Descasado ⚠
                                </span>
                              ) : e.cpUsd === 0 ? (
                                <span style={{ background: "#ECFDF5", color: "#14532D", borderRadius: 5, padding: "2px 8px", fontSize: 10 }}>
                                  Só CR
                                </span>
                              ) : (
                                <span style={{ background: "#ECFDF5", color: "#14532D", borderRadius: 5, padding: "2px 8px", fontSize: 10 }}>
                                  Coberto ✓
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </OperationalGrid>

                  {/* Resumo de descasamento */}
                  {descasadas.length > 0 && (
                    <div style={{ padding: "12px 20px", background: "#FFF3F3", borderTop: "0.5px solid #FECACA" }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: "#991B1B", marginBottom: 8 }}>
                        Datas com exposição cambial descoberta:
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                        {descasadas.map(dt => {
                          const e = porData.get(dt)!;
                          const expUsd = e.cpUsd - e.crUsd;
                          return (
                            <div key={dt}
                              onClick={() => router.push(`/financeiro/pagar?vencDe=${dt}&vencAte=${dt}&moeda=USD`)}
                              style={{ background: "var(--bg-card)", border: "0.5px solid #FECACA", borderRadius: 8, padding: "8px 12px", cursor: "pointer" }}
                              title="Ver no Contas a Pagar"
                            >
                              <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-1)" }}>{fmtDt(dt)}</div>
                              <div style={{ fontSize: 11, color: "#E24B4A", marginTop: 2 }}>CP: USD {fmtN(e.cpUsd, 2)}</div>
                              <div style={{ fontSize: 11, color: "#16A34A" }}>CR: USD {fmtN(e.crUsd, 2)}</div>
                              <div style={{ fontSize: 11, fontWeight: 700, color: "#E24B4A", marginTop: 4 }}>Exposto: USD {fmtN(expUsd, 2)}</div>
                              <div style={{ fontSize: 10, color: "var(--text-3)" }}>{fmtR(expUsd * cotacao)}</div>
                              <div style={{ fontSize: 9, color: "#111111", marginTop: 4 }}>↗ Ver CP</div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ── Cessão de Crédito ──────────────────────────────── */}
              <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", overflow: "hidden" }}>
                <div style={{ padding: "12px 20px", borderBottom: "0.5px solid var(--border)", background: "#111111", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <span style={{ fontSize: 12, fontWeight: 700, color: "#fff" }}>Contratos Dados em Cessão de Crédito</span>
                    <span style={{ fontSize: 11, color: "rgba(255,255,255,0.6)", marginLeft: 8 }}>Recebíveis cedidos a fornecedores para quitação de CP</span>
                  </div>
                  {cessoesPendentes > 0 && (
                    <span style={{ background: "#EDE9FE", color: "#5B21B6", borderRadius: 6, padding: "3px 10px", fontSize: 11, fontWeight: 700 }}>
                      {cessoesPendentes} cessão{cessoesPendentes > 1 ? "ões" : ""}
                    </span>
                  )}
                </div>

                {conCessao.length === 0 ? (
                  <div style={{ padding: "32px 20px", textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
                    Nenhum contrato dado em cessão de crédito.<br />
                    <span style={{ fontSize: 11 }}>Contratos cedidos a fornecedores aparecerão aqui com os CPs vinculados.</span>
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column" }}>
                    {conCessao.map((c, ci) => {
                      const debitos = cessaoDebitos.filter(d => d.contrato_id === c.id);
                      const totalCessao = debitos.reduce((s, d) => s + d.valor_cessao, 0);
                      // quantidade_sc armazena KG — divide por 60 para sacas
                      const sacasContrato  = (c.quantidade_sc ?? 0) / 60;
                      const receitaContrato = (c.preco ?? 0) * sacasContrato;
                      const coberturaPct = receitaContrato > 0 ? Math.min(100, (totalCessao / receitaContrato) * 100) : 0;
                      return (
                        <div key={c.id} style={{ borderBottom: ci < conCessao.length - 1 ? "0.5px solid var(--bg-tag)" : "none" }}>
                          {/* Linha do contrato */}
                          <div style={{ padding: "14px 20px", display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr 1fr", gap: 16, alignItems: "start", background: "#FDFCFF" }}>
                            <div>
                              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                                <span style={{ background: "#EDE9FE", color: "#5B21B6", borderRadius: 4, padding: "1px 7px", fontSize: 10, fontWeight: 700 }}>CESSÃO</span>
                                <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-1)" }}>{c.numero ?? `Contrato ${ci + 1}`}</span>
                              </div>
                              <div style={{ fontSize: 11, color: "var(--text-2)" }}>{c.comprador} · {c.produto} · {c.safra ?? "—"}</div>
                            </div>
                            <div>
                              <div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 2 }}>Cedido a</div>
                              <div style={{ fontSize: 12, fontWeight: 600, color: "#5B21B6" }}>{c.cessao_fornecedor_nome ?? "—"}</div>
                              <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 1 }}>{c.cessao_data ? fmtDt(c.cessao_data) : "—"}</div>
                            </div>
                            <div>
                              <div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 2 }}>Valor do contrato</div>
                              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-1)" }}>
                                {fmtN((c.quantidade_sc ?? 0) / 60, 0)} sc × {c.preco ? (c.moeda === "USD" ? `USD ${fmtN(c.preco, 2)}` : fmtR2(c.preco)) : "—"}
                              </div>
                              <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 1 }}>{receitaContrato > 0 ? fmtR(receitaContrato) : "—"}</div>
                            </div>
                            <div>
                              <div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 2 }}>CP cobertos pela cessão</div>
                              <div style={{ fontSize: 12, fontWeight: 700, color: "#E24B4A" }}>{fmtR(totalCessao)}</div>
                              {receitaContrato > 0 && (
                                <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 1 }}>{fmtN(coberturaPct, 0)}% do valor do contrato</div>
                              )}
                            </div>
                            <div>
                              <div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 4 }}>Cobertura</div>
                              <div style={{ height: 6, borderRadius: 3, background: "var(--bg-tag)", overflow: "hidden", marginBottom: 3 }}>
                                <div style={{ width: `${coberturaPct}%`, height: "100%", background: coberturaPct >= 100 ? "#16A34A" : "#9B59B6" }} />
                              </div>
                              <div style={{ fontSize: 10, color: coberturaPct >= 100 ? "#16A34A" : "#9B59B6", fontWeight: 600 }}>
                                {fmtN(coberturaPct, 0)}%
                              </div>
                            </div>
                          </div>

                          {/* CPs vinculados */}
                          {debitos.length > 0 && (
                            <div style={{ padding: "0 20px 14px 20px" }}>
                              <div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 6 }}>CP VINCULADOS A ESTA CESSÃO:</div>
                              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                                {debitos.map(d => {
                                  const lan = lancamentos.find(l => l.id === d.lancamento_id);
                                  return (
                                    <div key={d.id} style={{ background: "#F9F5FF", border: "0.5px solid #DDD0F7", borderRadius: 7, padding: "6px 12px" }}>
                                      <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-1)" }}>{lan?.descricao ?? d.lancamento_id.slice(0, 8)}</div>
                                      <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 1 }}>{lan?.data_vencimento ? fmtDt(lan.data_vencimento) : "—"} · Cessão: {fmtR(d.valor_cessao)}</div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                          {debitos.length === 0 && (
                            <div style={{ padding: "0 20px 14px 60px", fontSize: 11, color: "var(--text-muted)", fontStyle: "italic" }}>
                              Nenhum CP vinculado — execute a vinculação em Contas a Pagar
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* ═══════════ SENSIBILIDADE ═══════════ */}
        {!loading && aba === "sensibilidade" && (
          <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", overflow: "hidden" }}>
            <div style={{ padding: "14px 20px", borderBottom: "0.5px solid var(--border-row)", background: "var(--bg-card)" }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: "var(--text-1)", marginBottom: 12 }}>
                Parâmetros do cenário
                <span style={{ marginLeft: 8, fontSize: 10, background: "#C9921B20", color: "#7A5A12", padding: "2px 8px", borderRadius: 8, fontWeight: 600 }}>EXCLUSIVO RACCOLTO</span>
              </div>
              <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 14 }}>
                {[
                  { label: "Preço da soja (R$/sc)", val: precoMask, set: setPrecoMask },
                  { label: "Produtividade (sc/ha)",  val: prodMask,  set: setProdMask  },
                  { label: "Custo total (R$/ha)",    val: custoMask, set: setCustoMask },
                ].map(f => (
                  <div key={f.label}>
                    <label data-arato-label="true" style={labelSt}>{f.label}</label>
                    <input style={inputSt} type="text" inputMode="numeric" value={f.val}
                      onChange={e => f.set(aplicarMascara(e.target.value))} />
                  </div>
                ))}
                <div>
                  <label data-arato-label="true" style={labelSt}>Área (ha)</label>
                  <input style={inputSt} type="text" inputMode="numeric" value={areaStr}
                    onChange={e => setAreaStr(e.target.value.replace(/\D/g, ""))} />
                </div>
              </div>
            </div>

            {/* KPIs resultado */}
            <div data-arato-kpis="true" style={{ display: "grid", gridTemplateColumns: "repeat(5,1fr)", borderBottom: "0.5px solid var(--border-row)" }}>
              {[
                { label: "Receita/ha",      valor: fmtR2(recHa),                         cor: "#111111"                               },
                { label: "Custo/ha",        valor: fmtR2(custoHa),                        cor: "#E24B4A"                               },
                { label: "Margem/ha",       valor: fmtR2(marHa),                          cor: marHa  >= 0 ? "#111111" : "#E24B4A"     },
                { label: "Margem %",        valor: `${fmtN(marPct, 1)}%`,                 cor: marPct >= 0 ? "#111111" : "#E24B4A"     },
                { label: "Resultado total", valor: fmtR(resTot),                          cor: resTot >= 0 ? "#111111" : "#E24B4A"     },
              ].map((s, i) => (
                <div key={i} style={{ padding: "14px 16px", borderRight: i < 4 ? "0.5px solid var(--border-row)" : "none" }}>
                  <div style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 4 }}>{s.label}</div>
                  <div style={{ fontSize: 17, fontWeight: 700, color: s.cor }}>{s.valor}</div>
                </div>
              ))}
            </div>

            {/* Break-even */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", borderBottom: "0.5px solid var(--border-row)" }}>
              <div style={{ padding: "12px 20px", borderRight: "0.5px solid var(--border-row)" }}>
                <div style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 2 }}>Preço de equilíbrio</div>
                <div style={{ fontSize: 15, fontWeight: 700, color: precoSc >= pBreak ? "#111111" : "#E24B4A" }}>{fmtR2(pBreak)}/sc</div>
                <div style={{ fontSize: 10, color: "var(--text-2)", marginTop: 2 }}>
                  Preço atual {fmtR2(precoSc)} — {precoSc >= pBreak ? `${fmtN((precoSc / pBreak - 1) * 100, 1)}% acima` : "abaixo do break-even"}
                </div>
              </div>
              <div style={{ padding: "12px 20px" }}>
                <div style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 2 }}>Produtividade mínima</div>
                <div style={{ fontSize: 15, fontWeight: 700, color: prodHa >= qBreak ? "#111111" : "#E24B4A" }}>{fmtN(qBreak, 1)} sc/ha</div>
                <div style={{ fontSize: 10, color: "var(--text-2)", marginTop: 2 }}>
                  Atual {fmtN(prodHa, 1)} sc/ha — {prodHa >= qBreak ? `${fmtN((prodHa / qBreak - 1) * 100, 1)}% acima` : "abaixo do mínimo"}
                </div>
              </div>
            </div>

            {/* Matriz */}
            <div style={{ padding: "16px 20px" }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-1)", marginBottom: 4 }}>Matriz de sensibilidade — Resultado/ha (R$)</div>
              <div style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 12 }}>Eixo X: produtividade · Eixo Y: preço soja · Verde = lucro · Vermelho = prejuízo</div>
              <div data-arato-grid-container="true" style={{ overflowX: "auto" }}>
                <OperationalGrid data-arato-grid="true" style={{ borderCollapse: "collapse", fontSize: 11 }}>
                  <thead>
                    <tr>
                      <th style={{ padding: "6px 12px", background: "var(--bg-page)", border: "0.5px solid var(--border-table)", color: "var(--text-2)", fontWeight: 600, whiteSpace: "nowrap" }}>Preço \ Prod.</th>
                      {sensProds.map((p, i) => (
                        <th key={i} style={{ padding: "6px 14px", background: i === 2 ? "#E6F1FB" : "var(--bg-page)", border: "0.5px solid var(--border-table)", color: i === 2 ? "#0C447C" : "var(--text-2)", fontWeight: i === 2 ? 700 : 600, whiteSpace: "nowrap", textAlign: "center" }}>
                          {fmtN(p, 1)} sc/ha{i === 2 && <div style={{ fontSize: 9, fontWeight: 400 }}>base</div>}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[...sensPrecos].reverse().map((pr, ri) => (
                      <tr key={ri}>
                        <td style={{ padding: "8px 12px", background: sensPrecos[sensPrecos.length-1-ri] === precoSc ? "#E6F1FB" : "var(--bg-page)", border: "0.5px solid var(--border-table)", fontWeight: sensPrecos[sensPrecos.length-1-ri] === precoSc ? 700 : 600, color: sensPrecos[sensPrecos.length-1-ri] === precoSc ? "#0C447C" : "#333", whiteSpace: "nowrap" }}>
                          {fmtR2(pr)}/sc{sensPrecos[sensPrecos.length-1-ri] === precoSc && <span style={{ display: "block", fontSize: 9, fontWeight: 400 }}>base</span>}
                        </td>
                        {sensProds.map((pd, ci) => {
                          const res     = (pr * pd) - custoHa;
                          const isBase  = ci === 2 && sensPrecos[sensPrecos.length-1-ri] === precoSc;
                          const intens  = Math.min(Math.abs(res) / (custoHa * 0.5 || 1), 1);
                          return (
                            <td key={ci} style={{
                              padding: "8px 14px", border: `0.5px solid ${isBase ? "#111111" : "var(--border-table)"}`,
                              textAlign: "center", fontWeight: isBase ? 700 : 600,
                              background: isBase ? (res >= 0 ? "#E8E8E8" : "#FCEBEB")
                                : res >= 0 ? `rgba(29,158,117,${0.08 + intens * 0.25})` : `rgba(226,75,74,${0.08 + intens * 0.25})`,
                              color: res >= 0 ? "#0D0D0D" : "#791F1F", whiteSpace: "nowrap",
                            }}>
                              {res >= 0 ? "" : "("}{fmtR(Math.abs(res))}{res >= 0 ? "" : ")"}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </OperationalGrid>
              </div>
              <div style={{ marginTop: 10, fontSize: 10, color: "var(--text-2)" }}>Variações de ±8% e ±16% em relação ao cenário base. Célula destacada = cenário atual.</div>
            </div>
          </div>
        )}

        {/* ═══════════ RECURSOS DE TERCEIROS ═══════════ */}
        {!loading && aba === "terceiros" && (() => {
          const maxCaptado = Math.max(...rtPorAno.map(b => b.captado), 1);
          const corTipo: Record<string, string> = { CPR: "#111111", Custeio: "#16A34A", EGF: "#9B59B6", Empréstimo: "#E24B4A", Financiamento: "#444444", PRONAF: "#EF9F27", Outros: "var(--text-3)" };
          const temDados = rtTotalCaptado > 0 || rtTotalPago > 0 || rtTotalJuros > 0 || cfContratos.filter(c => c.status !== "cancelado").length > 0;

          // Filtro local por ano/safra
          const rtPorAnoFiltrado = rtFiltroLabel === "todos" ? rtPorAno : rtPorAno.filter(b => b.label === rtFiltroLabel);
          const rtFiltCaptado = rtPorAnoFiltrado.reduce((s, b) => s + b.captado, 0);

          // Lançamentos RT filtrados pelo ano selecionado (para "Por Tipo de Operação")
          const rtLancsFiltAno = rtFiltroLabel === "todos"
            ? lancamentosFiltrados
            : lancamentosFiltrados.filter(l => {
                const lbl = l.ano_safra_id
                  ? (anosSafra.find(a => a.id === l.ano_safra_id)?.descricao ?? l.data_vencimento.slice(0, 4))
                  : l.data_vencimento.slice(0, 4);
                return lbl === rtFiltroLabel;
              });
          const TIPO_CF_LABEL: Record<string, string> = {
            cpr: "CPR", custeio: "Custeio", egf: "EGF", investimento: "Financiamento",
            outros: "Empréstimo", securitizacao: "Outros", pronaf: "PRONAF",
            consorcio_contemplado: "Consórcio Contemplado",
            consorcio_nao_contemplado: "Consórcio Não Contemplado",
            compra_terra: "Compra de Terra / Imóvel", compra_imovel: "Compra de Terra / Imóvel",
          };
          // CF-based "Por Tipo de Operação"
          const cfFiltAno = rtFiltroLabel === "todos"
            ? cfContratos.filter(c => c.status !== "cancelado")
            : cfContratos.filter(c => c.status !== "cancelado" && (c.data_contrato ?? "").slice(0, 4) === rtFiltroLabel);
          const cfParcFiltAno = rtFiltroLabel === "todos"
            ? cfParcelas
            : cfParcelas.filter(p => p.data_vencimento.slice(0, 4) === rtFiltroLabel);
          const rtPorTipoCF = TIPOS_RT.map(tipo => {
            const cfMatches = cfFiltAno.filter(c => (TIPO_CF_LABEL[c.tipo ?? "outros"] ?? "Outros") === tipo);
            const cfIds = new Set(cfMatches.map(c => c.id));
            const captado = cfMatches.reduce((s, c) => s + (c.moeda === "USD" ? (c.valor_total ?? 0) * (c.cotacao_usd ?? 5.0) : (c.valor_total ?? 0)), 0);
            const pago    = cfParcFiltAno.filter(p => cfIds.has(p.contrato_id) && p.status === "pago").reduce((s, p) => s + (p.amortizacao ?? 0), 0);
            const juros   = cfParcFiltAno.filter(p => cfIds.has(p.contrato_id) && p.status === "pago").reduce((s, p) => s + (p.juros ?? 0), 0);
            return { tipo, captado, pago, juros, saldo: captado - pago };
          });
          // Fallback: lançamentos manuais (não auto) para tipos não cobertos por CF
          const rtPorTipoLanc = TIPOS_RT.map(tipo => {
            const captado = rtLancsFiltAno.filter(l => !l.auto && isCaptacao(l)  && tipoRT(l) === tipo).reduce((s, l) => s + l.valor, 0);
            const pago    = rtLancsFiltAno.filter(l => !l.auto && isPrincipal(l) && tipoRT(l) === tipo && l.status === "baixado").reduce((s, l) => s + l.valor, 0);
            const juros   = rtLancsFiltAno.filter(l => !l.auto && isJurosPgto(l) && tipoRT(l) === tipo && l.status === "baixado").reduce((s, l) => s + l.valor, 0);
            return { tipo, captado, pago, juros, saldo: captado - pago };
          });
          const rtPorTipo = TIPOS_RT.map((tipo, i) => ({
            tipo,
            captado: rtPorTipoCF[i].captado + rtPorTipoLanc[i].captado,
            pago:    rtPorTipoCF[i].pago    + rtPorTipoLanc[i].pago,
            juros:   rtPorTipoCF[i].juros   + rtPorTipoLanc[i].juros,
            saldo:   (rtPorTipoCF[i].captado + rtPorTipoLanc[i].captado) - (rtPorTipoCF[i].pago + rtPorTipoLanc[i].pago),
          })).filter(t => t.captado > 0 || t.pago > 0 || t.juros > 0);
          const rtFiltPago    = rtPorAnoFiltrado.reduce((s, b) => s + b.pago,    0);
          const rtFiltJuros   = rtPorAnoFiltrado.reduce((s, b) => s + b.juros,   0);
          const rtFiltPend    = rtPorAnoFiltrado.reduce((s, b) => s + b.jurosPend, 0);
          const rtFiltSaldo   = rtFiltCaptado - rtFiltPago;

          // Exportação XLSX
          async function exportarXLSX() {
            setExportandoRT(true);
            const XLSX = await import("xlsx");
            const wb = XLSX.utils.book_new();
            const fazNome = fazenda?.nome ?? "Fazenda";
            const dataHoje = new Date().toLocaleDateString("pt-BR");

            // Aba Resumo
            const resumo = [
              [`Recursos de Terceiros — ${fazNome}`, "", dataHoje],
              rtFiltroLabel !== "todos" ? ["Filtro:", rtFiltroLabel, ""] : [],
              [],
              ["Métrica", "Valor (R$)"],
              ["Total Captado",    rtFiltCaptado],
              ["Pago (Principal)", rtFiltPago],
              ["Saldo Devedor",    rtFiltSaldo],
              ["Juros Pagos",      rtFiltJuros],
              ["Juros Pendentes",  rtFiltPend],
            ].filter(r => r.length > 0);
            XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(resumo), "Resumo");

            // Aba Histórico por Ano
            const historico = [
              ["Ano / Safra", "Captado (R$)", "Pago Principal (R$)", "Juros Pagos (R$)", "Juros Pend. (R$)", "Saldo Devedor (R$)", "% Devolvido"],
              ...rtPorAnoFiltrado.map(b => {
                const pct = b.captado > 0 ? Math.round((b.pago + b.juros) / b.captado * 100) : 0;
                return [b.label, b.captado, b.pago, b.juros, b.jurosPend, b.saldo, `${pct}%`];
              }),
              ["TOTAL", rtFiltCaptado, rtFiltPago, rtFiltJuros, rtFiltPend, rtFiltSaldo, ""],
            ];
            XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(historico), "Por Ano");

            // Aba Lançamentos detalhados
            const rtLancs = lancamentosFiltrados
              .filter(l => isCaptacao(l) || isPrincipal(l) || isJurosPgto(l))
              .filter(l => {
                if (rtFiltroLabel === "todos") return true;
                const lLabel = l.ano_safra_id
                  ? (anosSafra.find(a => a.id === l.ano_safra_id)?.descricao ?? l.data_vencimento.slice(0, 4))
                  : l.data_vencimento.slice(0, 4);
                return lLabel === rtFiltroLabel;
              })
              .sort((a, b) => a.data_vencimento.localeCompare(b.data_vencimento));
            const lancSheet = [
              ["Ano/Safra", "Descrição", "Categoria", "Vencimento", "Tipo", "Valor (R$)", "Status"],
              ...rtLancs.map(l => {
                const label = l.ano_safra_id
                  ? (anosSafra.find(a => a.id === l.ano_safra_id)?.descricao ?? l.data_vencimento.slice(0, 4))
                  : l.data_vencimento.slice(0, 4);
                return [
                  label, l.descricao, l.categoria || "",
                  l.data_vencimento,
                  isCaptacao(l) ? "Captação" : isJurosPgto(l) ? "Juros/Encargo" : "Amortização",
                  l.valor,
                  l.status === "baixado" ? "Baixado" : l.status === "vencido" ? "Vencido" : "Aberto",
                ];
              }),
            ];
            XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(lancSheet), "Lançamentos");

            XLSX.writeFile(wb, `RecursosTerceiros_${fazNome.replace(/\s+/g, "_")}_${hojeLocal()}.xlsx`);
            setExportandoRT(false);
          }

          const rtJurosHaFilt = areaTotal > 0 ? (rtFiltJuros + rtFiltPend) / areaTotal : 0;

          return (
            <div>
              {/* Toolbar: filtro + exportação */}
              <OperationalFilters data-arato-filters="true" style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 12, color: "var(--text-2)", fontWeight: 600, whiteSpace: "nowrap" }}>Ano / Safra:</span>
                  <SelectField value={rtFiltroLabel} onChange={e => { setRtFiltroLabel(e.target.value); setRtDrillLabel(null); }}
                    style={{ padding: "6px 10px", border: "0.5px solid var(--border-table)", borderRadius: 8, fontSize: 12, color: "var(--text-1)", background: "var(--bg-card)", outline: "none", cursor: "pointer" }}>
                    <option value="todos">Todos os anos</option>
                    {rtPorAno.map(b => <option key={b.label} value={b.label}>{b.label}{b.captado === 0 ? " (sem captação)" : ""}</option>)}
                  </SelectField>
                  {rtFiltroLabel !== "todos" && (
                    <OperationalButton data-arato-button="secondary" onClick={() => { setRtFiltroLabel("todos"); setRtDrillLabel(null); }}
                      style={{ padding: "4px 10px", background: "var(--bg-page)", border: "0.5px solid var(--border-table)", borderRadius: 6, fontSize: 11, color: "var(--text-2)", cursor: "pointer" }}>
                      ✕ limpar
                    </OperationalButton>
                  )}
                </div>
                <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
                  <OperationalButton data-arato-button="secondary" onClick={() => window.print()}
                    style={{ padding: "6px 14px", background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 8, fontSize: 12, color: "var(--text-2)", cursor: "pointer", fontWeight: 600 }}>
                    ⎙ PDF
                  </OperationalButton>
                  <OperationalButton data-arato-button="primary" onClick={exportarXLSX} disabled={exportandoRT}
                    style={{ padding: "6px 14px", background: "#111111", color: "#fff", border: "none", borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: exportandoRT ? "not-allowed" : "pointer", opacity: exportandoRT ? 0.7 : 1 }}>
                    {exportandoRT ? "Exportando…" : "↓ XLSX"}
                  </OperationalButton>
                </div>
              </OperationalFilters>

              {/* KPIs */}
              <div data-arato-kpis="true" style={{ display: "grid", gridTemplateColumns: "repeat(5,1fr)", gap: 12, marginBottom: 20 }}>
                {[
                  { label: "Total Captado",    v: fmtR(rtFiltCaptado),    color: "#14532D", bg: "#ECFDF5",  hint: "Entradas de CPR, custeio, empréstimos, EGF" },
                  { label: "Pago (Principal)", v: fmtR(rtFiltPago),       color: "#0C447C", bg: "#EBF3FC",  hint: "Principal devolvido (baixados)" },
                  { label: "Saldo Devedor",    v: fmtR(rtSaldoDevedor),   color: rtSaldoDevedor > 0 ? "#791F1F" : "#14532D", bg: rtSaldoDevedor > 0 ? "#FCEBEB" : "#ECFDF5", hint: "Saldo devedor total acumulado (todos os anos)" },
                  { label: "Juros Pagos",      v: fmtR(rtFiltJuros),    color: "#633806", bg: "#FAEEDA",  hint: "Juros e encargos baixados" },
                  { label: "Juros / ha",       v: areaTotal > 0 ? fmtR2(rtJurosHaFilt) : "—", color: "#7C3AED", bg: "#F3E8FF", hint: `(juros pagos + pendentes) ÷ ${fmtN(areaTotal,0)} ha` },
                ].map(k => (
                  <div key={k.label} style={{ background: "var(--bg-card)", borderRadius: 10, padding: "14px 16px", border: "0.5px solid var(--border)" }}
                    title={k.hint}>
                    <div style={{ fontSize: 10, color: "#666", marginBottom: 5 }}>{k.label}</div>
                    <div style={{ fontSize: 17, fontWeight: 700, color: k.color }}>{k.v}</div>
                    {k.label === "Juros / ha" && rtFiltPend > 0 && (
                      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 3 }}>+ {fmtR(rtFiltPend)} pendentes</div>
                    )}
                  </div>
                ))}
              </div>

              {/* ── Saldo por Categoria (contratos cadastrados) ── */}
              {(() => {
                // Computa saldo atual por tipo de contrato formal
                const saldoGrupo = (tipos: readonly string[]) =>
                  cfContratos.filter(c => tipos.includes(c.tipo ?? "")).reduce((s, c) => {
                    const ultima = cfParcelas
                      .filter(p => p.contrato_id === c.id && p.status === "pago")
                      .sort((a, b) => b.num_parcela - a.num_parcela)[0];
                    return s + (ultima?.saldo_devedor ?? (c.valor_total ?? 0));
                  }, 0);

                const totalSelecionado = CF_GRUPOS
                  .filter(g => cfGruposFiltro.has(g.key))
                  .reduce((s, g) => s + saldoGrupo(g.tipos), 0);

                return (
                  <div data-arato-panel="true" style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", padding: "14px 18px", marginBottom: 16 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
                      <div>
                        <span style={{ fontSize: 13, fontWeight: 700, color: "var(--text-1)" }}>Saldo por Categoria</span>
                        <span style={{ fontSize: 11, color: "var(--text-3)", marginLeft: 8 }}>baseado nos contratos formais cadastrados</span>
                      </div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: "#791F1F" }}>
                        Total selecionado: {fmtR(totalSelecionado)}
                      </div>
                    </div>
                    <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 10 }}>
                      {CF_GRUPOS.map(g => {
                        const sel = cfGruposFiltro.has(g.key);
                        const saldo = saldoGrupo(g.tipos);
                        return (
                          <label data-arato-label="true" key={g.key} style={{ display: "flex", flexDirection: "column", gap: 4, padding: "10px 14px", borderRadius: 10, border: `1.5px solid ${sel ? g.cor : "var(--border)"}`, background: sel ? g.bg : "#F9FAFB", cursor: "pointer", userSelect: "none" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <input type="checkbox" checked={sel} onChange={() => {
                                const next = new Set(cfGruposFiltro);
                                if (sel) next.delete(g.key); else next.add(g.key);
                                setCfGruposFiltro(next);
                              }} style={{ width: 14, height: 14, cursor: "pointer" }} />
                              <span style={{ fontSize: 11, fontWeight: 600, color: sel ? g.cor : "var(--text-3)" }}>{g.label}</span>
                            </div>
                            <div style={{ fontSize: 16, fontWeight: 700, color: sel && saldo > 0 ? g.cor : "var(--text-muted)", paddingLeft: 20 }}>
                              {cfLoading ? "…" : saldo > 0 ? fmtR(saldo) : <span style={{ fontSize: 12, color: "#ccc" }}>sem saldo</span>}
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {!temDados && (
                <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", padding: "40px 24px", textAlign: "center" }}>
                  <div style={{ fontSize: 14, color: "var(--text-3)", marginBottom: 8 }}>Nenhum lançamento identificado como recurso de terceiros.</div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    O sistema identifica automaticamente lançamentos com palavras-chave nas categorias e descrições:<br />
                    <strong style={{ color: "var(--text-2)" }}>CPR · Custeio · EGF · Empréstimo · Financiamento · PRONAF · Juros</strong>
                  </div>
                </div>
              )}

              {temDados && (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 340px", gap: 16, marginBottom: 16 }}>

                  {/* Histórico por ano safra */}
                  <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", overflow: "hidden" }}>
                    <div style={{ padding: "12px 18px", borderBottom: "0.5px solid var(--border)", background: "var(--bg-card)" }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: "var(--text-1)" }}>Histórico por Ano Fiscal</span>
                      <span style={{ fontSize: 11, color: "var(--text-3)", marginLeft: 8 }}>captação × amortização × juros</span>
                    </div>
                    <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                      <thead>
                        <tr style={{ background: "var(--bg-page)" }}>
                          {["Ano / Safra", "Captado", "Pago (Principal)", "Juros Pagos", "Saldo Devedor", "Progresso"].map((h, i) => (
                            <th key={i} style={{ padding: "8px 12px", fontSize: 10, fontWeight: 600, color: "var(--text-2)", textAlign: i === 0 ? "left" : "right", borderBottom: "0.5px solid var(--border-table)", whiteSpace: "nowrap" }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {rtPorAnoFiltrado.map((b, bi) => {
                          const pct_pago  = b.captado > 0 ? Math.min(100, (b.pago  / b.captado) * 100) : 0;
                          const pct_juros = b.captado > 0 ? Math.min(100, (b.juros / b.captado) * 100) : 0;
                          const isOpen    = rtDrillLabel === b.label;
                          const drillLancs = isOpen ? lancamentosFiltrados.filter(l => {
                            const lLabel = l.ano_safra_id
                              ? (anosSafra.find(a => a.id === l.ano_safra_id)?.descricao ?? l.data_vencimento.slice(0, 4))
                              : l.data_vencimento.slice(0, 4);
                            return lLabel === b.label && (isCaptacao(l) || isPrincipal(l) || isJurosPgto(l));
                          }).sort((a, z) => a.data_vencimento.localeCompare(z.data_vencimento)) : [];
                          return (
                            <React.Fragment key={bi}>
                              <tr
                                onClick={() => setRtDrillLabel(isOpen ? null : b.label)}
                                style={{ borderBottom: isOpen ? "none" : "0.5px solid var(--bg-tag)", cursor: "pointer", background: isOpen ? "#EEF6FF" : "transparent" }}>
                                <td style={{ padding: "9px 12px", fontWeight: 600, fontSize: 13 }}>
                                  <span style={{ marginRight: 6, fontSize: 9, color: "#111111", opacity: 0.5 }}>{isOpen ? "▼" : "▶"}</span>
                                  {b.label}
                                </td>
                                <td style={{ padding: "9px 12px", textAlign: "right", fontSize: 12, color: b.captado > 0 ? "#16A34A" : "var(--text-muted)", fontWeight: 600 }}>
                                  {b.captado > 0 ? fmtR(b.captado) : "R$ 0"}
                                </td>
                                <td style={{ padding: "9px 12px", textAlign: "right", fontSize: 12 }}>{b.pago > 0 ? fmtR(b.pago) : "—"}</td>
                                <td style={{ padding: "9px 12px", textAlign: "right", fontSize: 12, color: b.juros > 0 ? "#633806" : "var(--text-muted)" }}>
                                  {b.juros > 0 ? fmtR(b.juros) : "—"}
                                  {b.jurosPend > 0 && <div style={{ fontSize: 9, color: "#EF9F27" }}>+{fmtR(b.jurosPend)} pend.</div>}
                                </td>
                                <td style={{ padding: "9px 12px", textAlign: "right", fontSize: 12, fontWeight: 600, color: b.saldo > 0 ? "#791F1F" : "#14532D" }}>
                                  {b.captado > 0 && b.saldo <= 0
                                    ? <span style={{ color: "#16A34A" }}>Quitado</span>
                                    : b.saldo > 0 ? fmtR(b.saldo) : "—"}
                                </td>
                                <td style={{ padding: "9px 12px", minWidth: 100 }}>
                                  {b.captado > 0 && (
                                    <div>
                                      <div style={{ height: 6, borderRadius: 3, background: "var(--bg-tag)", overflow: "hidden", display: "flex" }}>
                                        <div style={{ width: `${pct_pago}%`,  background: "#111111", borderRadius: 3 }} title={`Principal: ${fmtN(pct_pago,0)}%`} />
                                        <div style={{ width: `${pct_juros}%`, background: "#EF9F27" }}                 title={`Juros: ${fmtN(pct_juros,0)}%`} />
                                      </div>
                                      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 2, textAlign: "right" }}>{fmtN(pct_pago+pct_juros,0)}% devolvido</div>
                                    </div>
                                  )}
                                </td>
                              </tr>
                              {isOpen && (
                                <tr style={{ background: "#F5F9FF", borderBottom: "0.5px solid var(--border-table)" }}>
                                  <td colSpan={6} style={{ padding: "0 12px 14px 32px" }}>
                                    {drillLancs.length === 0 ? (
                                      <div style={{ padding: "10px 0", fontSize: 12, color: "var(--text-muted)" }}>Nenhum lançamento encontrado para esta safra.</div>
                                    ) : (
                                      <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
                                        <thead>
                                          <tr>
                                            {["Descrição","Categoria","Vencimento","Moeda","Tipo","Valor","Status"].map((h, hi) => (
                                              <th key={h} style={{ padding: "5px 8px", textAlign: hi >= 2 ? "right" : "left", color: "var(--text-3)", fontWeight: 600, borderBottom: "0.5px solid var(--border-table)", fontSize: 10, whiteSpace: "nowrap" }}>{h}</th>
                                            ))}
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {drillLancs.map((l, li) => {
                                            const tipo    = isCaptacao(l) ? "Captação" : isJurosPgto(l) ? "Juros/Encargo" : "Amortização";
                                            const tipoCor = isCaptacao(l) ? "#166534"  : isJurosPgto(l) ? "#633806"       : "#0C447C";
                                            const tipoBg  = isCaptacao(l) ? "#DCFCE7"  : isJurosPgto(l) ? "#FEF3C7"       : "#EBF3FC";
                                            const baixado = l.status === "baixado";
                                            return (
                                              <tr key={li}
                                                onClick={() => abrirContratoRT(l)}
                                                style={{ borderBottom: "0.5px solid var(--bg-tag)", background: li % 2 === 0 ? "transparent" : "rgba(26,72,112,0.025)", cursor: loadingContrato ? "wait" : "pointer" }}
                                                title="Clique para ver o Contrato Financeiro">
                                                <td style={{ padding: "5px 8px", color: "var(--text-1)", maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={l.descricao}>{l.descricao}</td>
                                                <td style={{ padding: "5px 8px", color: "var(--text-2)" }}>{l.categoria || "—"}</td>
                                                <td style={{ padding: "5px 8px", textAlign: "right", color: "var(--text-2)", whiteSpace: "nowrap" }}>{fmtDt(l.data_vencimento)}</td>
                                                <td style={{ padding: "5px 8px", textAlign: "right" }}>
                                                  {l.moeda === "USD"
                                                    ? <span style={{ background: "#FEF9C3", color: "#92400E", padding: "1px 6px", borderRadius: 4, fontWeight: 700, fontSize: 10 }}>US$</span>
                                                    : <span style={{ background: "#EBF3FC", color: "#0C447C", padding: "1px 6px", borderRadius: 4, fontWeight: 700, fontSize: 10 }}>R$</span>}
                                                </td>
                                                <td style={{ padding: "5px 8px", textAlign: "right" }}>
                                                  <span style={{ background: tipoBg, color: tipoCor, padding: "1px 6px", borderRadius: 4, fontWeight: 600, fontSize: 10 }}>{tipo}</span>
                                                </td>
                                                <td style={{ padding: "5px 8px", textAlign: "right", fontWeight: 600, color: isCaptacao(l) ? "#16A34A" : "var(--text-1)" }}>{fmtR(l.valor)}</td>
                                                <td style={{ padding: "5px 8px", textAlign: "right" }}>
                                                  <span style={{ background: baixado ? "#DCFCE7" : "#FEF3C7", color: baixado ? "#166534" : "#92400E", padding: "1px 6px", borderRadius: 4, fontSize: 10, fontWeight: 600 }}>
                                                    {baixado ? "Baixado" : l.status === "vencido" ? "Vencido" : "Aberto"}
                                                  </span>
                                                </td>
                                              </tr>
                                            );
                                          })}
                                        </tbody>
                                      </OperationalGrid>
                                    )}
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })}
                        {rtPorAnoFiltrado.length === 0 && (
                          <tr><td colSpan={6} style={{ padding: 20, textAlign: "center", color: "var(--text-muted)", fontSize: 12 }}>Sem dados para o filtro selecionado</td></tr>
                        )}
                      </tbody>
                      <tfoot>
                        <tr style={{ background: "var(--bg-page)", borderTop: "0.5px solid var(--border-table)" }}>
                          <td style={{ padding: "9px 12px", fontSize: 12, fontWeight: 700 }}>
                            Total{rtFiltroLabel !== "todos" ? ` — ${rtFiltroLabel}` : ""}
                          </td>
                          <td style={{ padding: "9px 12px", textAlign: "right", fontSize: 12, fontWeight: 700, color: "#16A34A" }}>{fmtR(rtFiltCaptado)}</td>
                          <td style={{ padding: "9px 12px", textAlign: "right", fontSize: 12, fontWeight: 700 }}>{fmtR(rtFiltPago)}</td>
                          <td style={{ padding: "9px 12px", textAlign: "right", fontSize: 12, fontWeight: 700, color: "#633806" }}>{fmtR(rtFiltJuros)}</td>
                          <td style={{ padding: "9px 12px", textAlign: "right", fontSize: 12, fontWeight: 700, color: rtFiltSaldo > 0 ? "#791F1F" : "#16A34A" }}>{fmtR(rtFiltSaldo)}</td>
                          <td />
                        </tr>
                      </tfoot>
                    </OperationalGrid>
                  </div>

                  {/* Por tipo de operação */}
                  <div data-arato-statistic="display" style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", overflow: "hidden" }}>
                    <div style={{ padding: "12px 18px", borderBottom: "0.5px solid var(--border)", background: "var(--bg-card)" }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: "var(--text-1)" }}>Por Tipo de Operação</span>
                    </div>
                    <div style={{ padding: "14px 18px", display: "flex", flexDirection: "column", gap: 14 }}>
                      {rtPorTipo.length === 0 && <div style={{ fontSize: 12, color: "var(--text-muted)", textAlign: "center", padding: 20 }}>Sem dados classificados</div>}
                      {rtPorTipo.map(t => {
                        const cor = corTipo[t.tipo] ?? "var(--text-3)";
                        const pct_pago  = t.captado > 0 ? Math.min(100, (t.pago  / t.captado) * 100) : 0;
                        const pct_juros = t.captado > 0 ? Math.min(100, (t.juros / t.captado) * 100) : 0;
                        return (
                          <div key={t.tipo}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                              <span style={{ fontSize: 12, fontWeight: 700, color: cor }}>{t.tipo}</span>
                              <span style={{ fontSize: 11, color: "var(--text-2)" }}>captado <strong>{fmtR(t.captado)}</strong></span>
                            </div>
                            <div style={{ height: 8, borderRadius: 4, background: "var(--bg-tag)", overflow: "hidden", display: "flex", marginBottom: 4 }}>
                              <div style={{ width: `${pct_pago}%`,  background: cor, opacity: 0.85, borderRadius: "4px 0 0 4px" }} />
                              <div style={{ width: `${pct_juros}%`, background: "#EF9F27" }} />
                            </div>
                            <div style={{ display: "flex", gap: 12, fontSize: 10, color: "var(--text-3)" }}>
                              <span><span style={{ width: 7, height: 7, borderRadius: 2, background: cor, display: "inline-block", marginRight: 3 }} />Principal: {fmtR(t.pago)}</span>
                              <span><span style={{ width: 7, height: 7, borderRadius: 2, background: "#EF9F27", display: "inline-block", marginRight: 3 }} />Juros: {fmtR(t.juros)}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* KPI juros/ha destaque */}
                    {areaTotal > 0 && (
                      <div data-arato-kpis="true" data-arato-statistic="display" style={{ margin: "0 18px 16px", padding: "12px 14px", background: "#F3E8FF", borderRadius: 10, border: "0.5px solid #C4B5FD" }}>
                        <div style={{ fontSize: 10, color: "#5B21B6", marginBottom: 3, fontWeight: 600 }}>ENCARGO FINANCEIRO / ha</div>
                        <div style={{ fontSize: 22, fontWeight: 800, color: "#5B21B6" }}>{fmtR2(rtJurosHa)}</div>
                        <div style={{ fontSize: 10, color: "#7C3AED", marginTop: 2 }}>
                          {fmtR(rtTotalJuros + rtJurosPend)} ÷ {fmtN(areaTotal, 0)} ha
                        </div>
                        {rtJurosPend > 0 && (
                          <div style={{ fontSize: 10, color: "#EF9F27", marginTop: 2 }}>inclui {fmtR(rtJurosPend)} de juros ainda não pagos</div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Nota metodológica */}
              <div style={{ fontSize: 10, color: "var(--text-muted)", marginTop: 4 }}>
                Dados consolidados de Contratos Financeiros cadastrados + lançamentos manuais identificados por palavras-chave.
                Contratos importados via XLSX aparecem automaticamente assim que cadastrados em Financeiro → Contratos Financeiros.
              </div>
            </div>
          );
        })()}

        {/* ═══════════ EVOLUÇÃO DE ENDIVIDAMENTO ═══════════ */}
        {!loading && aba === "evolucao" && (() => {
          // ── Filtro de grupos de categoria ─────────────────────
          const tiposFiltro: string[] = CF_GRUPOS
            .filter(g => cfGruposFiltro.has(g.key))
            .flatMap(g => [...g.tipos] as string[]);
          const cfFiltrados  = cfContratos.filter(c => tiposFiltro.includes(c.tipo ?? "outros"));
          // parcelas dos contratos filtrados
          const cfIdsFilt    = new Set(cfFiltrados.map(c => c.id));
          const cfParcFilt   = cfParcelas.filter(p => cfIdsFilt.has(p.contrato_id));

          // ── Intervalo de anos ─────────────────────────────────
          const anoAtual = new Date().getFullYear();
          const anoMin   = anoAtual - 3;

          // Anos das parcelas (vencimento) + anos dos contratos (captação)
          const anosParc = cfParcFilt.map(p => Number(p.data_vencimento.slice(0, 4)));
          const anosContr = cfFiltrados.map(c => Number((c.data_contrato ?? "").slice(0, 4))).filter(Boolean);
          const anoMax = Math.max(anoAtual, ...anosParc, ...anosContr);

          const anos: string[] = [];
          for (let y = anoMin; y <= anoMax; y++) anos.push(String(y));

          const temDados = cfFiltrados.length > 0 || cfParcFilt.length > 0;

          // ── Captação por ano (data_contrato) ──────────────────
          const captPorAno: Record<string, number> = {};
          for (const ano of anos) captPorAno[ano] = 0;
          for (const c of cfFiltrados) {
            const ano = (c.data_contrato ?? "").slice(0, 4);
            if (ano in captPorAno) captPorAno[ano] += (c.valor_total ?? 0);
          }

          // ── Amortização por ano (parcelas.amortizacao) ────────
          const amortPorAno: Record<string, number> = {};
          for (const ano of anos) amortPorAno[ano] = 0;
          for (const p of cfParcFilt) {
            const ano = p.data_vencimento.slice(0, 4);
            if (ano in amortPorAno) amortPorAno[ano] += (p.amortizacao ?? 0);
          }

          // ── Juros por ano (parcelas.juros + despesas_acessorios) ─
          const jurosPorAno: Record<string, number> = {};
          for (const ano of anos) jurosPorAno[ano] = 0;
          for (const p of cfParcFilt) {
            const ano = p.data_vencimento.slice(0, 4);
            if (ano in jurosPorAno) jurosPorAno[ano] += (p.juros ?? 0) + (p.despesas_acessorios ?? 0);
          }

          // ── Saldo devedor acumulado por ano ───────────────────
          // Para cada contrato filtrado: pegar saldo_devedor da última parcela com vencimento <= fim do ano
          const saldoPorAno: Record<string, number> = {};
          for (const ano of anos) {
            const fimAno = `${ano}-12-31`;
            let total = 0;
            for (const c of cfFiltrados) {
              if (!c.data_contrato || c.data_contrato.slice(0, 4) > ano) continue;
              const parcsAte = cfParcFilt
                .filter(p => p.contrato_id === c.id && p.data_vencimento <= fimAno)
                .sort((a, b) => a.data_vencimento.localeCompare(b.data_vencimento));
              if (parcsAte.length > 0) {
                total += parcsAte[parcsAte.length - 1].saldo_devedor;
              } else {
                total += (c.valor_total ?? 0);
              }
            }
            saldoPorAno[ano] = total;
          }

          // ── Helpers ───────────────────────────────────────────
          const varR   = (vals: Record<string, number>, ano: string, i: number) =>
            i === 0 ? null : vals[ano] - vals[anos[i - 1]];
          const varPct = (vals: Record<string, number>, ano: string, i: number) => {
            if (i === 0) return null;
            const prev = vals[anos[i - 1]];
            return prev > 0 ? ((vals[ano] - prev) / prev) * 100 : null;
          };

          const thSt: React.CSSProperties    = { padding: "8px 10px", fontSize: 10, fontWeight: 600, color: "var(--text-2)", textAlign: "right", borderBottom: "0.5px solid var(--border-table)", whiteSpace: "nowrap", background: "var(--bg-page)" };
          const thFirst: React.CSSProperties = { ...thSt, textAlign: "left", minWidth: 180, position: "sticky", left: 0, background: "var(--bg-page)", zIndex: 1 };
          const tdSt: React.CSSProperties    = { padding: "8px 10px", fontSize: 12, textAlign: "right", borderBottom: "0.5px solid var(--bg-tag)", whiteSpace: "nowrap" };
          const tdFirst: React.CSSProperties = { ...tdSt, textAlign: "left", fontWeight: 700, fontSize: 12, color: "var(--text-1)", position: "sticky", left: 0, background: "inherit", zIndex: 1 };
          const tdSub: React.CSSProperties   = { ...tdSt, fontSize: 11, color: "var(--text-3)" };
          const tdSubFirst: React.CSSProperties = { ...tdFirst, fontWeight: 400, color: "var(--text-3)", fontSize: 11, paddingLeft: 22 };

          const isAtual = (ano: string) => ano === String(anoAtual);
          const isFuturo = (ano: string) => Number(ano) > anoAtual;

          const thAnoCel = (ano: string) => ({
            ...thSt,
            background: isAtual(ano) ? "#F2F2F2" : isFuturo(ano) ? "var(--bg-page)" : "var(--bg-page)",
            color: isAtual(ano) ? "#111111" : isFuturo(ano) ? "#999" : "var(--text-2)",
            borderBottom: `2px solid ${isAtual(ano) ? "#111111" : "var(--border-table)"}`,
          });

          const varCell = (v: number | null, isR: boolean, inverterCores = false) => {
            if (v === null) return <td style={tdSub}>—</td>;
            const up = v > 0;
            // Para saldo: crescimento (up) é ruim; para amort/juros/capt: depende
            const cor = inverterCores
              ? (up ? "#16A34A" : "#E24B4A")   // verde = subiu (bom)
              : (up ? "#E24B4A" : "#16A34A");   // vermelho = subiu (endividamento cresceu)
            const txt = isR
              ? `${up ? "+" : ""}${fmtR(v)}`
              : `${up ? "+" : ""}${v.toFixed(1)}%`;
            return <td style={{ ...tdSub, color: cor, fontWeight: 600 }}>{up ? "▲" : "▼"} {txt}</td>;
          };

          const sectionHeader = (titulo: string, sub: string, cor = "var(--text-1)") => (
            <div style={{ padding: "12px 18px", borderBottom: "0.5px solid var(--border)", background: "var(--bg-card)", display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: cor }}>{titulo}</span>
              <span style={{ fontSize: 11, color: "var(--text-3)" }}>{sub}</span>
            </div>
          );

          // ── KPIs globais ──────────────────────────────────────
          const saldoAtual   = saldoPorAno[String(anoAtual)] ?? 0;
          const totalCaptado = Object.values(captPorAno).reduce((s, v) => s + v, 0);
          const totalAmort   = Object.values(amortPorAno).reduce((s, v) => s + v, 0);
          const totalJuros   = Object.values(jurosPorAno).reduce((s, v) => s + v, 0);
          const anoPicoTotal = anos.reduce((best, a) =>
            ((amortPorAno[a] ?? 0) + (jurosPorAno[a] ?? 0)) > ((amortPorAno[best] ?? 0) + (jurosPorAno[best] ?? 0)) ? a : best, anos[0] ?? "—");
          const picoVal = (amortPorAno[anoPicoTotal] ?? 0) + (jurosPorAno[anoPicoTotal] ?? 0);

          // Tendência: comparar saldo este ano vs ano passado
          const saldoPassado = saldoPorAno[String(anoAtual - 1)] ?? 0;
          const tendencia = saldoAtual > saldoPassado ? "crescendo" : saldoAtual < saldoPassado ? "reduzindo" : "estável";

          // Ano estimado de quitação (saldo ≤ 0)
          const anoQuit = anos.find(a => (saldoPorAno[a] ?? 0) <= 0 && Number(a) >= anoAtual);

          // Custo financeiro: % juros sobre total pago (amort + juros)
          const totalPago = totalAmort + totalJuros;
          const custoFinPct = totalPago > 0 ? (totalJuros / totalPago) * 100 : 0;

          const makeRow = (
            label: string,
            vals: Record<string, number>,
            varInverter: boolean,
            labelCor: string,
            rowBg: string,
            subBg: string,
            valCor: (v: number) => string,
          ) => (
            <React.Fragment>
              <tr style={{ background: rowBg }}>
                <td style={{ ...tdFirst, color: labelCor }}>{label}</td>
                {anos.map(a => {
                  const v = vals[a] ?? 0;
                  const fut = isFuturo(a);
                  return (
                    <td key={a} style={{ ...tdSt, fontWeight: 700, color: fut && v > 0 ? "#999" : valCor(v), background: isAtual(a) ? "#F0F6FF" : undefined }}>
                      {v > 0 ? fmtR(v) : <span style={{ color: "#ddd" }}>—</span>}
                    </td>
                  );
                })}
              </tr>
              <tr style={{ background: subBg }}>
                <td style={tdSubFirst}>var. vs ano ant. (R$)</td>
                {anos.map((a, i) => {
                  const cell = varCell(varR(vals, a, i), true, varInverter);
                  return React.cloneElement(cell, { key: a, style: { ...((cell.props as {style?: React.CSSProperties}).style), background: isAtual(a) ? "#F0F6FF" : undefined } });
                })}
              </tr>
              <tr style={{ background: rowBg, borderBottom: "2px solid var(--border-table)" }}>
                <td style={tdSubFirst}>var. vs ano ant. (%)</td>
                {anos.map((a, i) => {
                  const cell = varCell(varPct(vals, a, i), false, varInverter);
                  return React.cloneElement(cell, { key: a, style: { ...((cell.props as {style?: React.CSSProperties}).style), background: isAtual(a) ? "#F0F6FF" : undefined } });
                })}
              </tr>
            </React.Fragment>
          );

          return (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

              {/* ── KPIs ── */}
              <div data-arato-kpis="true" style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12 }}>
                {[
                  { label: "Saldo Devedor Atual", v: fmtR(saldoAtual), color: saldoAtual > 0 ? "#791F1F" : "#14532D", hint: `Endividamento líquido em ${anoAtual}`, sub: tendencia === "crescendo" ? "▲ crescendo" : tendencia === "reduzindo" ? "▼ reduzindo" : "= estável", subCor: tendencia === "crescendo" ? "#E24B4A" : tendencia === "reduzindo" ? "#16A34A" : "var(--text-3)" },
                  { label: "Total Captado",        v: fmtR(totalCaptado), color: "#14532D", hint: "Soma de todos os contratos firmados", sub: `${cfContratos.length} contrato${cfContratos.length !== 1 ? "s" : ""}`, subCor: "var(--text-3)" },
                  { label: "Total Amortizado",     v: fmtR(totalAmort),   color: "#0C447C", hint: "Soma de principal devolvido/a devolver", sub: `${((totalAmort / (totalCaptado || 1)) * 100).toFixed(0)}% do captado`, subCor: "var(--text-3)" },
                  { label: "Pico de Desembolso",   v: picoVal > 0 ? fmtR(picoVal) : "—", color: "#633806", hint: "Ano com maior saída de caixa", sub: picoVal > 0 ? `${anoPicoTotal} (amort + juros)` : "sem dados", subCor: "var(--text-3)" },
                ].map(k => (
                  <div key={k.label} style={{ background: "var(--bg-card)", borderRadius: 10, padding: "14px 16px", border: "0.5px solid var(--border)" }} title={k.hint}>
                    <div style={{ fontSize: 10, color: "#666", marginBottom: 5 }}>{k.label}</div>
                    <div style={{ fontSize: 17, fontWeight: 700, color: k.color }}>{k.v}</div>
                    <div style={{ fontSize: 11, color: k.subCor, marginTop: 4, fontWeight: 600 }}>{k.sub}</div>
                  </div>
                ))}
              </div>

              {cfLoading && (
                <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", padding: "40px", textAlign: "center", color: "var(--text-3)", fontSize: 13 }}>
                  Carregando dados de contratos…
                </div>
              )}

              {!cfLoading && !temDados && (
                <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", padding: "40px 24px", textAlign: "center" }}>
                  <div style={{ fontSize: 14, color: "var(--text-3)" }}>Nenhum contrato financeiro cadastrado.</div>
                  <div style={{ fontSize: 12, color: "#bbb", marginTop: 6 }}>Cadastre contratos em Financeiro → Endividamento para visualizar a evolução.</div>
                </div>
              )}

              {/* ── Filtro de categorias ── */}
              <div data-arato-panel="true" style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", padding: "14px 18px" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-2)", marginBottom: 10, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                  Incluir no cálculo
                </div>
                <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 10 }}>
                  {CF_GRUPOS.map(g => {
                    const sel = cfGruposFiltro.has(g.key);
                    const saldoG = cfContratos.filter(c => (g.tipos as readonly string[]).includes(c.tipo ?? "")).reduce((s, c) => {
                      const ultima = cfParcelas.filter(p => p.contrato_id === c.id && p.status === "pago").sort((a, b) => b.num_parcela - a.num_parcela)[0];
                      return s + (ultima?.saldo_devedor ?? (c.valor_total ?? 0));
                    }, 0);
                    return (
                      <label data-arato-label="true" key={g.key} style={{ display: "flex", flexDirection: "column", gap: 4, padding: "10px 14px", borderRadius: 10, border: `1.5px solid ${sel ? g.cor : "var(--border)"}`, background: sel ? g.bg : "#F9FAFB", cursor: "pointer", userSelect: "none" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <input type="checkbox" checked={sel} onChange={() => {
                            const next = new Set(cfGruposFiltro);
                            if (sel) next.delete(g.key); else next.add(g.key);
                            setCfGruposFiltro(next);
                          }} style={{ width: 14, height: 14, cursor: "pointer" }} />
                          <span style={{ fontSize: 11, fontWeight: 600, color: sel ? g.cor : "var(--text-3)" }}>{g.label}</span>
                        </div>
                        <div style={{ fontSize: 13, fontWeight: 700, color: sel && saldoG > 0 ? g.cor : "var(--text-muted)", paddingLeft: 20 }}>
                          {cfLoading ? "…" : saldoG > 0 ? fmtR(saldoG) : <span style={{ fontSize: 11, color: "#ccc" }}>sem saldo</span>}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {!cfLoading && temDados && (
                <>
                  {/* ══ TABELA PRINCIPAL ══ */}
                  <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", overflow: "hidden" }}>
                    {sectionHeader("Evolução do Endividamento", "anos anteriores (3) → último vencimento  ·  coluna atual destacada  ·  futuro em cinza")}
                    <div data-arato-grid-container="true" style={{ overflowX: "auto" }}>
                      <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", minWidth: anos.length * 130 + 200 }}>
                        <thead>
                          <tr>
                            <th style={thFirst}>Indicador</th>
                            {anos.map(a => (
                              <th key={a} style={thAnoCel(a)}>
                                {a}
                                {isAtual(a) && <div style={{ fontSize: 9, color: "#111111", fontWeight: 700 }}>ATUAL</div>}
                                {isFuturo(a) && <div style={{ fontSize: 9, color: "#bbb" }}>proj.</div>}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {/* LINHA 1 — Endividamento acumulado */}
                          {makeRow(
                            "Endividamento total",
                            saldoPorAno,
                            false,   // crescer = ruim (vermelho)
                            "#791F1F",
                            "#FEF2F2",
                            "#FEF8F8",
                            v => v > 0 ? "#791F1F" : "#16A34A",
                          )}

                          {/* LINHA 2 — Captação */}
                          {makeRow(
                            "Captação no ano",
                            captPorAno,
                            false,
                            "#14532D",
                            "#F0FDF4",
                            "#F7FEF9",
                            () => "#14532D",
                          )}

                          {/* LINHA 3 — Amortização */}
                          {makeRow(
                            "Amortização",
                            amortPorAno,
                            true,    // crescer = bom (verde)
                            "#0C447C",
                            "#F2F2F2",
                            "#F5F9FF",
                            () => "#0C447C",
                          )}

                          {/* LINHA 4 — Juros */}
                          {makeRow(
                            "Juros e encargos",
                            jurosPorAno,
                            false,
                            "#633806",
                            "#FAEEDA",
                            "#FBF5EE",
                            () => "#633806",
                          )}
                        </tbody>
                      </OperationalGrid>
                    </div>
                  </div>

                  {/* ══ PAINEL DE ANÁLISE ══ */}
                  <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", overflow: "hidden" }}>
                    {sectionHeader("Análise da Evolução", "diagnóstico automático com base nos contratos e parcelas cadastrados", "#111111")}
                    <div style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: 12 }}>

                      {/* Tendência do endividamento */}
                      <div data-arato-statistic="display" style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "12px 14px", borderRadius: 8, background: tendencia === "crescendo" ? "#FEF2F2" : tendencia === "reduzindo" ? "#F0FDF4" : "#F9FAFB", border: `0.5px solid ${tendencia === "crescendo" ? "#FCA5A5" : tendencia === "reduzindo" ? "#86EFAC" : "var(--border)"}` }}>
                        <div style={{ fontSize: 22 }}>{tendencia === "crescendo" ? "⚠️" : tendencia === "reduzindo" ? "✅" : "➡️"}</div>
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: tendencia === "crescendo" ? "#991B1B" : tendencia === "reduzindo" ? "#14532D" : "var(--text-2)" }}>
                            Endividamento {tendencia === "crescendo" ? "crescendo" : tendencia === "reduzindo" ? "reduzindo" : "estável"} em {anoAtual}
                          </div>
                          <div style={{ fontSize: 12, color: "var(--text-2)", marginTop: 3 }}>
                            {saldoPassado > 0
                              ? `Saldo devedor passou de ${fmtR(saldoPassado)} (${anoAtual - 1}) para ${fmtR(saldoAtual)} (${anoAtual}) — variação de ${fmtR(saldoAtual - saldoPassado)} (${saldoPassado > 0 ? ((saldoAtual - saldoPassado) / saldoPassado * 100).toFixed(1) : "—"}%).`
                              : `Saldo devedor atual: ${fmtR(saldoAtual)}.`}
                          </div>
                        </div>
                      </div>

                      {/* Custo financeiro */}
                      <div data-arato-statistic="display" style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "12px 14px", borderRadius: 8, background: "#FAEEDA", border: "0.5px solid #F9C86C" }}>
                        <div style={{ fontSize: 22 }}>💸</div>
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: "#633806" }}>Custo financeiro: {custoFinPct.toFixed(1)}% do total pago são juros</div>
                          <div style={{ fontSize: 12, color: "var(--text-2)", marginTop: 3 }}>
                            De {fmtR(totalPago)} previstos de desembolso total, {fmtR(totalJuros)} são encargos financeiros e {fmtR(totalAmort)} são amortização de principal.
                            {custoFinPct > 30 && " Alta proporção de juros — avaliar renegociação ou quitação antecipada."}
                          </div>
                        </div>
                      </div>

                      {/* Pico de caixa */}
                      {picoVal > 0 && (
                        <div data-arato-statistic="display" style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "12px 14px", borderRadius: 8, background: "#F2F2F2", border: "0.5px solid #93C5FD" }}>
                          <div style={{ fontSize: 22 }}>📅</div>
                          <div>
                            <div style={{ fontSize: 13, fontWeight: 700, color: "#1D4ED8" }}>
                              Pico de desembolso em {anoPicoTotal}: {fmtR(picoVal)}
                            </div>
                            <div style={{ fontSize: 12, color: "var(--text-2)", marginTop: 3 }}>
                              {isFuturo(anoPicoTotal) ? "Ano futuro com maior pressão de caixa." : "Ano com maior saída de caixa registrada."}{" "}
                              Amortização: {fmtR(amortPorAno[anoPicoTotal] ?? 0)} · Juros: {fmtR(jurosPorAno[anoPicoTotal] ?? 0)}.
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Quitação estimada */}
                      <div data-arato-statistic="display" style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "12px 14px", borderRadius: 8, background: anoQuit ? "#F0FDF4" : "#F9FAFB", border: `0.5px solid ${anoQuit ? "#86EFAC" : "var(--border)"}` }}>
                        <div style={{ fontSize: 22 }}>{anoQuit ? "🏁" : "🔄"}</div>
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: anoQuit ? "#14532D" : "var(--text-2)" }}>
                            {anoQuit ? `Quitação projetada em ${anoQuit}` : "Quitação além do horizonte visível"}
                          </div>
                          <div style={{ fontSize: 12, color: "var(--text-2)", marginTop: 3 }}>
                            {anoQuit
                              ? `Com base nas parcelas cadastradas, o saldo devedor chega a zero em ${anoQuit}.`
                              : "O saldo devedor não chega a zero no período coberto pelos contratos cadastrados."}
                          </div>
                        </div>
                      </div>

                      {/* Captação recente */}
                      {(() => {
                        const anosComCaptacao = anos.filter(a => (captPorAno[a] ?? 0) > 0 && Number(a) >= anoAtual - 2);
                        return anosComCaptacao.length > 0 ? (
                          <div data-arato-statistic="display" style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "12px 14px", borderRadius: 8, background: "#F0FDF4", border: "0.5px solid #86EFAC" }}>
                            <div style={{ fontSize: 22 }}>📥</div>
                            <div>
                              <div style={{ fontSize: 13, fontWeight: 700, color: "#14532D" }}>
                                Novas captações nos últimos 2 anos
                              </div>
                              <div style={{ fontSize: 12, color: "var(--text-2)", marginTop: 3 }}>
                                {anosComCaptacao.map(a => `${a}: ${fmtR(captPorAno[a])}`).join("  ·  ")}
                              </div>
                            </div>
                          </div>
                        ) : null;
                      })()}

                    </div>
                  </div>
                </>
              )}
            </div>
          );
        })()}

        {/* ── ABA CONTROLLER ─────────────────────────────────── */}
        {aba === "controller" && (() => {
          return (
            <div>
              {/* ── Contratos Financeiros × CP ───────────────────── */}
              {(() => {
                const fmtV = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                const fmtD = (s: string) => s ? new Date(s + "T12:00:00").toLocaleDateString("pt-BR") : "—";
                const semParcelas = cfContratos.filter(c => !(auditLancs[c.id]?.count > 0));
                const comParcelas = cfContratos.filter(c => auditLancs[c.id]?.count > 0);
                const expanded = auditExpand.has("contratos_cp");
                const cor = semParcelas.length > 0 ? "#E24B4A" : "#16A34A";
                return (
                  <div style={{ marginTop: 24, border: `0.5px solid ${semParcelas.length > 0 ? "rgba(226,75,74,0.3)" : "var(--border)"}`, borderRadius: 10, overflow: "hidden", background: "var(--bg-card)" }}>
                    <OperationalButton data-arato-button="secondary" onClick={() => setAuditExpand(prev => { const n = new Set(prev); n.has("contratos_cp") ? n.delete("contratos_cp") : n.add("contratos_cp"); return n; })}
                      style={{ width: "100%", background: "none", border: "none", padding: "14px 16px", cursor: "pointer", display: "flex", alignItems: "center", gap: 12, textAlign: "left" }}>
                      <span style={{ width: 8, height: 8, borderRadius: "50%", background: cor, flexShrink: 0, display: "inline-block" }} />
                      <span style={{ fontSize: 18, flexShrink: 0 }}>📑</span>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: "block", fontSize: 13, fontWeight: 600, color: "var(--text-1)" }}>Contratos Financeiros × Contas a Pagar</span>
                        <span style={{ display: "block", fontSize: 11, color: "var(--text-3)", marginTop: 1 }}>Contratos sem parcelas de CP vinculadas</span>
                      </span>
                      {cfLoading || auditLoading ? <span style={{ fontSize: 11, color: "var(--text-3)" }}>carregando…</span> : (
                        <div style={{ display: "flex", border: "0.5px solid var(--border)", borderRadius: 6, overflow: "hidden", flexShrink: 0 }}>
                          <div style={{ background: semParcelas.length > 0 ? "#FEE2E2" : "#DCFCE7", padding: "3px 10px", display: "flex", alignItems: "center", gap: 5, borderRight: "0.5px solid var(--border)" }}>
                            <span style={{ fontSize: 13, fontWeight: 700, color: semParcelas.length > 0 ? "#991B1B" : "#166534" }}>{semParcelas.length}</span>
                            <span style={{ fontSize: 10, color: semParcelas.length > 0 ? "#991B1B" : "#166534" }}>sem CP</span>
                          </div>
                          <div style={{ background: "#DCFCE7", padding: "3px 10px", display: "flex", alignItems: "center", gap: 5 }}>
                            <span style={{ fontSize: 13, fontWeight: 700, color: "#166534" }}>{comParcelas.length}</span>
                            <span style={{ fontSize: 10, color: "#166534" }}>com CP</span>
                          </div>
                        </div>
                      )}
                      <span style={{ fontSize: 14, color: "var(--text-3)", marginLeft: 4 }}>{expanded ? "▲" : "▼"}</span>
                    </OperationalButton>
                    {expanded && (
                      <div style={{ borderTop: "0.5px solid var(--border)" }}>
                        {cfLoading || auditLoading ? (
                          <div style={{ textAlign: "center", padding: 24, color: "#999", fontSize: 13 }}>Carregando contratos…</div>
                        ) : cfContratos.length === 0 ? (
                          <div style={{ padding: 20, color: "var(--text-3)", fontSize: 13, textAlign: "center" }}>Nenhum contrato financeiro cadastrado</div>
                        ) : (
                          <div data-arato-grid-container="true" style={{ overflowX: "auto" }}>
                            <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                              <thead>
                                <tr style={{ background: "var(--bg-page)" }}>
                                  {["Contrato","Credor","Status","Parcelas CP","Total CP","1º Venc.","Últ. Venc."].map(h => (
                                    <th key={h} style={{ padding: "9px 12px", textAlign: h === "Parcelas CP" || h === "Total CP" ? "right" : "left", fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border)", whiteSpace: "nowrap" }}>{h}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {[...cfContratos].sort((a, b) => (auditLancs[a.id]?.count ?? 0) - (auditLancs[b.id]?.count ?? 0)).map((c, i) => {
                                  const audit = auditLancs[c.id];
                                  const semParc = !audit || audit.count === 0;
                                  return (
                                    <tr key={c.id} style={{ borderTop: i === 0 ? "none" : "0.5px solid var(--border)", background: semParc ? "rgba(226,75,74,0.04)" : "transparent" }}>
                                      <td style={{ padding: "9px 12px", maxWidth: 240 }}>
                                        <div style={{ fontWeight: 600, color: "var(--text-1)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={(c as any).descricao}>{(c as any).descricao}</div>
                                        {(c as any).numero_documento && <div style={{ fontSize: 10, color: "var(--text-3)" }}>Nº {(c as any).numero_documento}</div>}
                                      </td>
                                      <td style={{ padding: "9px 12px", color: "var(--text-2)", maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{(c as any).credor ?? "—"}</td>
                                      <td style={{ padding: "9px 12px" }}>
                                        <span style={{ fontSize: 10, padding: "2px 8px", borderRadius: 99, fontWeight: 600, background: (c as any).status === "ativo" ? "#E8E8E8" : "#F1EFE8", color: (c as any).status === "ativo" ? "#0D0D0D" : "var(--text-2)" }}>{(c as any).status ?? "—"}</span>
                                      </td>
                                      <td style={{ padding: "9px 12px", textAlign: "right" }}>
                                        {semParc ? <span style={{ color: "#E24B4A", fontWeight: 700 }}>⚠ 0</span> : <span style={{ color: "#16A34A", fontWeight: 600 }}>{audit.count}</span>}
                                      </td>
                                      <td style={{ padding: "9px 12px", textAlign: "right", fontVariantNumeric: "tabular-nums", color: semParc ? "#E24B4A" : "var(--text-1)" }}>
                                        {audit ? `R$ ${fmtV(audit.total)}` : "—"}
                                      </td>
                                      <td style={{ padding: "9px 12px", color: "var(--text-3)" }}>{audit ? fmtD(audit.primeiro) : "—"}</td>
                                      <td style={{ padding: "9px 12px", color: "var(--text-3)" }}>{audit ? fmtD(audit.ultimo) : "—"}</td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </OperationalGrid>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* ── Parcelas Duplicadas no CP ─────────────────────── */}
              {auditDups.length > 0 && (() => {
                const expDup = auditExpand.has("parcelas_dup");
                const dupKeys = auditDups.map(d => `${d.contrato_id}|${d.data_vencimento}|${d.categoria}`);
                const todasSel = dupKeys.length > 0 && dupKeys.every(k => dupSelecionadas.has(k));
                const algumaSel = dupKeys.some(k => dupSelecionadas.has(k));

                const excluirSelecionadas = async () => {
                  const selecionadas = auditDups.filter(d => dupSelecionadas.has(`${d.contrato_id}|${d.data_vencimento}|${d.categoria}`));
                  if (!selecionadas.length) return;
                  if (!confirm(`Excluir extras de ${selecionadas.length} linha(s) selecionada(s)? Esta ação não pode ser desfeita.`)) return;
                  setDeletandoDup(true);
                  const { data: { session } } = await supabase.auth.getSession();
                  const token = session?.access_token ?? "";
                  let totalDel = 0;
                  const erros: string[] = [];
                  for (const d of selecionadas) {
                    try {
                      const res = await fetch("/api/bi/excluir-duplicatas", {
                        method: "POST",
                        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
                        body: JSON.stringify({ contrato_financeiro_id: d.contrato_id, data_vencimento: d.data_vencimento, categoria: d.categoria, valor: d.valor_unitario }),
                      });
                      const json = await res.json();
                      if (!res.ok) { erros.push(`${d.descricao}: ${json.error}`); continue; }
                      totalDel += json.deletados ?? 0;
                      setAuditDups(prev => prev.filter(x => !(x.contrato_id === d.contrato_id && x.data_vencimento === d.data_vencimento && x.categoria === d.categoria)));
                      setAuditLancs(prev => {
                        const entry = prev[d.contrato_id];
                        return entry ? { ...prev, [d.contrato_id]: { ...entry, count: entry.count - (json.deletados ?? 0) } } : prev;
                      });
                    } catch { erros.push(d.descricao); }
                  }
                  setDupSelecionadas(new Set());
                  setDeletandoDup(false);
                  if (erros.length) alert(`Concluído com erros:\n${erros.join("\n")}`);
                  else alert(`${totalDel} lançamento(s) extra(s) excluído(s) com sucesso.`);
                };

                return (
                <div style={{ marginTop: 8, border: "0.5px solid rgba(226,75,74,0.3)", borderRadius: 10, overflow: "hidden", background: "var(--bg-card)" }}>
                  <OperationalButton data-arato-button="secondary" onClick={() => setAuditExpand(prev => { const n = new Set(prev); n.has("parcelas_dup") ? n.delete("parcelas_dup") : n.add("parcelas_dup"); return n; })}
                    style={{ width: "100%", background: "none", border: "none", padding: "14px 16px", cursor: "pointer", display: "flex", alignItems: "center", gap: 12, textAlign: "left" }}>
                    <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#E24B4A", flexShrink: 0, display: "inline-block" }} />
                    <span style={{ fontSize: 18, flexShrink: 0 }}>⚠️</span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontSize: 13, fontWeight: 600, color: "var(--text-1)" }}>Parcelas Duplicadas no CP</span>
                      <span style={{ display: "block", fontSize: 11, color: "var(--text-3)", marginTop: 1 }}>Lançamentos de CP duplicados para o mesmo contrato e vencimento</span>
                    </span>
                    <span style={{ background: "#FEE2E2", color: "#991B1B", padding: "2px 10px", borderRadius: 99, fontSize: 11, fontWeight: 700 }}>{auditDups.length} duplicatas</span>
                    <span style={{ fontSize: 14, color: "var(--text-3)", marginLeft: 4 }}>{expDup ? "▲" : "▼"}</span>
                  </OperationalButton>
                  {expDup && <div style={{ borderTop: "0.5px solid var(--border)" }}>
                    {/* Toolbar de seleção */}
                    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", background: algumaSel ? "#FEF2F2" : "var(--bg-page)", borderBottom: "0.5px solid var(--border)" }}>
                      <label data-arato-label="true" style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: 12, color: "var(--text-2)" }}>
                        <input type="checkbox" checked={todasSel} onChange={e => {
                          if (e.target.checked) setDupSelecionadas(new Set(dupKeys));
                          else setDupSelecionadas(new Set());
                        }} style={{ cursor: "pointer" }} />
                        {algumaSel ? `${dupSelecionadas.size} selecionada(s)` : "Selecionar todas"}
                      </label>
                      {algumaSel && (
                        <OperationalButton data-arato-button="toggle" onClick={excluirSelecionadas} disabled={deletandoDup}
                          style={{ background: deletandoDup ? "#ccc" : "#E24B4A", color: "#fff", border: "none", borderRadius: 6, padding: "5px 14px", fontSize: 12, fontWeight: 600, cursor: deletandoDup ? "not-allowed" : "pointer" }}>
                          {deletandoDup ? "Excluindo…" : `🗑 Excluir ${dupSelecionadas.size} selecionada(s)`}
                        </OperationalButton>
                      )}
                      {!algumaSel && <span style={{ fontSize: 11, color: "var(--text-3)" }}>Selecione linhas e clique em excluir</span>}
                    </div>
                    <div data-arato-grid-container="true" style={{ overflowX: "auto" }}>
                      <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                        <thead>
                          <tr style={{ background: "var(--bg-page)" }}>
                            <th style={{ width: 36, padding: "8px 12px", borderBottom: "0.5px solid var(--border)" }} />
                            {["Contrato","Credor","Categoria","Vencimento","Qtd","Total duplicado"].map(h => (
                              <th key={h} style={{ padding: "8px 12px", textAlign: "left", fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border)" }}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {auditDups.map((d, i) => {
                            const dupKey = `${d.contrato_id}|${d.data_vencimento}|${d.categoria}`;
                            const sel = dupSelecionadas.has(dupKey);
                            return (
                              <tr key={i} onClick={() => setDupSelecionadas(prev => { const n = new Set(prev); sel ? n.delete(dupKey) : n.add(dupKey); return n; })}
                                style={{ borderTop: i === 0 ? "none" : "0.5px solid var(--border)", background: sel ? "#FEF2F2" : i % 2 === 0 ? "transparent" : "rgba(0,0,0,0.01)", cursor: "pointer" }}>
                                <td style={{ padding: "8px 12px", textAlign: "center" }}>
                                  <input type="checkbox" checked={sel} readOnly style={{ cursor: "pointer" }} />
                                </td>
                                <td style={{ padding: "8px 12px", fontWeight: 600, color: "var(--text-1)", maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.descricao}</td>
                                <td style={{ padding: "8px 12px", color: "var(--text-2)" }}>{d.credor}</td>
                                <td style={{ padding: "8px 12px", color: "var(--text-3)" }}>{d.categoria}</td>
                                <td style={{ padding: "8px 12px", color: "var(--text-2)" }}>{new Date(d.data_vencimento + "T12:00:00").toLocaleDateString("pt-BR")}</td>
                                <td style={{ padding: "8px 12px" }}><span style={{ background: "#FEE2E2", color: "#991B1B", padding: "1px 8px", borderRadius: 5, fontWeight: 700 }}>{d.count}×</span></td>
                                <td style={{ padding: "8px 12px", color: "#E24B4A", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>R$ {d.total.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </OperationalGrid>
                    </div>
                  </div>}
                </div>
                );
              })()}

              {/* ── Verificações de dados do CLIENTE (servidor: /api/bi/auditoria) ─────────────── */}
              {(() => {
                const toggleAudit = (key: string) => setAuditExpand(prev => {
                  const next = new Set(prev); next.has(key) ? next.delete(key) : next.add(key); return next;
                });
                // Colunas exibidas por verificação (chave do item → título). O resto do item fica fora da tabela.
                const COLUNAS: Record<string, [string, string][]> = {
                  romaneios_sem_nf:         [["numero", "Romaneio"], ["data", "Data"], ["placa", "Placa"], ["sacas", "Sacas"], ["fazenda", "Fazenda"]],
                  romaneio_entrada_pesagem: [["ticket_numero", "Ticket"], ["data", "Data"], ["placa", "Placa"], ["produto_nome", "Produto"], ["peso_bruto_kg", "Peso bruto (kg)"], ["fazenda", "Fazenda"]],
                  uom_divergente:           [["nf", "NF"], ["data", "Emissão"], ["fornecedor", "Fornecedor"], ["insumo", "Item no cadastro"], ["quantidade", "Qtd."], ["unidade_nf", "Unid. NF"], ["unidade_cadastro", "Unid. cadastro"], ["fazenda", "Fazenda"]],
                  estoque_negativo:         [["insumo", "Item"], ["estoque", "Saldo"], ["unidade", "Unid."], ["fazenda", "Fazenda"]],
                  saidas_sem_ciclo:         [["data", "Data"], ["insumo", "Item"], ["quantidade", "Qtd."], ["unidade", "Unid."], ["motivo", "Motivo"], ["usuario_nome", "Usuário"], ["fazenda", "Fazenda"]],
                  contratos_sem_cp:         [["descricao", "Contrato"], ["numero_contrato", "Nº"], ["credor", "Credor"], ["valor_total", "Valor"], ["status", "Status"], ["fazenda", "Fazenda"]],
                };
                const ICONES: Record<string, string> = { romaneios_sem_nf: "📋", romaneio_entrada_pesagem: "⚖️", uom_divergente: "📏", estoque_negativo: "⛔", saidas_sem_ciclo: "🏷️", contratos_sem_cp: "📄" };
                const fmtCel = (k: string, v: unknown) => {
                  if (v == null || v === "") return "—";
                  if (k === "data") return fmtDt(String(v).slice(0, 10));
                  if (k === "valor_total") return Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
                  if (typeof v === "number") return fmtN(v, Number.isInteger(v) ? 0 : 3);
                  return String(v);
                };
                return (
                  <div style={{ marginTop: 24 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, gap: 12 }}>
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 700, color: "var(--text-1)" }}>Verificações de Dados</div>
                        <div style={{ fontSize: 12, color: "var(--text-3)", marginTop: 2 }}>
                          Todas as fazendas do cliente. Clique em cada item para ver os detalhes.{auditVerifEm ? ` Verificado às ${new Date(auditVerifEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}.` : ""}
                        </div>
                      </div>
                      <OperationalButton data-arato-button="secondary" onClick={() => { carregarAuditExtra(); if (cfContratos.length > 0) carregarAuditContratos(cfContratos.map(c => c.id), cfContratos); }} disabled={auditExtraLoading}
                        style={{ background: "var(--bg-card)", border: "0.5px solid var(--border)", borderRadius: 8, padding: "7px 14px", fontSize: 12, fontWeight: 600, color: "var(--text-2)", cursor: auditExtraLoading ? "not-allowed" : "pointer", opacity: auditExtraLoading ? 0.6 : 1 }}>
                        ⟳ Reprocessar
                      </OperationalButton>
                    </div>
                    {auditVerifErro && (
                      <div style={{ padding: "10px 14px", marginBottom: 10, borderRadius: 8, background: "#FCEBEB", color: "#791F1F", fontSize: 12 }}>
                        Não foi possível rodar as verificações: {auditVerifErro}
                      </div>
                    )}
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {auditExtraLoading && auditVerif.length === 0 && (
                        <div style={{ padding: 16, fontSize: 12, color: "var(--text-3)" }}>Verificando os dados do cliente…</div>
                      )}
                      {auditVerif.map(v => {
                        const expanded = auditExpand.has(v.id);
                        const cor = v.erro ? "#EF9F27" : v.total > 0 ? "#E24B4A" : "#16A34A";
                        const cols = COLUNAS[v.id] ?? Object.keys(v.itens[0] ?? {}).filter(k => k !== "id").slice(0, 6).map(k => [k, k] as [string, string]);
                        return (
                          <div key={v.id} data-arato-statistic="action" style={{ border: `0.5px solid ${v.erro ? "rgba(239,159,39,0.4)" : v.total > 0 ? "rgba(226,75,74,0.3)" : "var(--border)"}`, borderRadius: 10, overflow: "hidden", background: "var(--bg-card)" }}>
                            <OperationalButton data-arato-button="secondary" onClick={() => toggleAudit(v.id)} style={{ width: "100%", background: "none", border: "none", padding: "14px 16px", cursor: "pointer", display: "flex", alignItems: "center", gap: 12, textAlign: "left" }}>
                              <span style={{ width: 8, height: 8, borderRadius: "50%", background: cor, flexShrink: 0, display: "inline-block" }} />
                              <span style={{ fontSize: 18, flexShrink: 0 }}>{ICONES[v.id] ?? "🔎"}</span>
                              <span style={{ flex: 1, minWidth: 0 }}>
                                <span style={{ display: "block", fontSize: 13, fontWeight: 600, color: "var(--text-1)" }}>{v.titulo}</span>
                                <span style={{ display: "block", fontSize: 11, color: "var(--text-3)", marginTop: 1 }}>{v.subtitulo}</span>
                              </span>
                              {v.erro
                                ? <span style={{ background: "#FAEEDA", color: "#633806", padding: "2px 10px", borderRadius: 99, fontSize: 11, fontWeight: 700 }}>não verificado</span>
                                : <span style={{ background: v.total > 0 ? "#FEE2E2" : "#DCFCE7", color: v.total > 0 ? "#991B1B" : "#166534", padding: "2px 10px", borderRadius: 99, fontSize: 11, fontWeight: 700 }}>{v.total > 0 ? v.total : "✓"}</span>}
                              <span style={{ fontSize: 14, color: "var(--text-3)", marginLeft: 4 }}>{expanded ? "▲" : "▼"}</span>
                            </OperationalButton>
                            {expanded && (
                              <div style={{ borderTop: "0.5px solid var(--border)" }}>
                                {v.erro ? (
                                  <div style={{ padding: "12px 16px", fontSize: 12, color: "#633806", background: "#FAEEDA" }}>A verificação falhou e por isso não pode dizer que está tudo certo: {v.erro}</div>
                                ) : v.total === 0 ? (
                                  <div style={{ padding: "14px 16px", fontSize: 13, color: "#16A34A", fontWeight: 600 }}>✓ Nada encontrado</div>
                                ) : (
                                  <>
                                    <div style={{ padding: "8px 16px", fontSize: 11, color: "var(--text-2)", background: "var(--bg-page)", borderBottom: "0.5px solid var(--border)" }}>Onde corrigir: <strong>{v.caminho}</strong>{v.itens.length > 200 ? ` · mostrando 200 de ${v.itens.length}` : ""}</div>
                                    <div data-arato-grid-container="true" style={{ overflowX: "auto" }}>
                                      <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                                        <thead><tr style={{ background: "var(--bg-page)" }}>
                                          {cols.map(([, h]) => <th key={h} style={{ padding: "8px 12px", textAlign: "left", fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border)" }}>{h}</th>)}
                                        </tr></thead>
                                        <tbody>{v.itens.slice(0, 200).map((r, i) => (
                                          <tr key={String(r.id ?? i)} style={{ borderTop: i === 0 ? "none" : "0.5px solid var(--border)" }}>
                                            {cols.map(([k]) => <td key={k} style={{ padding: "8px 12px", color: "var(--text-1)", fontVariantNumeric: "tabular-nums" }}>{fmtCel(k, r[k])}</td>)}
                                          </tr>
                                        ))}</tbody>
                                      </OperationalGrid>
                                    </div>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-3)", marginTop: 10 }}>Cadastros duplicados de insumos e produtos ficam em Estoque → Possíveis Duplicados.</div>
                  </div>
                );
              })()}

            </div>
          );
        })()}

        {/* ── ABA PROTEÇÃO DE MARGEM ─────────────────────────── */}
        {aba === "hedge" && <HedgePainel embedded />}

        {/* ── ABA CAPACIDADE DE PAGAMENTO ───────────────────── */}
        {aba === "capacidade" && <CapacidadePagamentoPainel />}

        {/* ── ABA AUDITORIA DE CLASSIFICAÇÃO ────────────────── */}
        {aba === "auditoria_classif" && <AuditoriaClassificacaoPainel embedded />}

        {/* ── ABA AUDITORIA POR ANO SAFRA E CICLO ───────────── */}
        {aba === "auditoria_safra" && <AuditoriaSafraCicloPainel embedded />}

      </div>

      {/* ── Modal fallback (lancamento sem contrato vinculado) ── */}
      {rtLancModal && (() => {
        const l = rtLancModal;
        const tipo    = isCaptacao(l) ? "Captação" : isJurosPgto(l) ? "Juros / Encargo" : "Amortização";
        const tipoCor = isCaptacao(l) ? "#166534"  : isJurosPgto(l) ? "#633806"         : "#0C447C";
        const tipoBg  = isCaptacao(l) ? "#DCFCE7"  : isJurosPgto(l) ? "#FEF3C7"         : "#EBF3FC";
        return (
          <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(11,45,80,0.32)", display: "flex", alignItems: "center", justifyContent: "center", zIndex:2000 }}
           >
            <div data-arato-dialog="confirmation" style={{ background: "var(--bg-card)", borderRadius: 14, width: "100%", maxWidth: 480, boxShadow: "0 4px 20px rgba(11,45,80,0.10)", overflow: "hidden" }}>
              <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ padding: "14px 20px", background: "#111111", display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <div data-arato-dialog-body="true">
                  <div data-arato-dialog-body="true" style={{ fontSize: 11, color: "rgba(255,255,255,0.6)", marginBottom: 4 }}>Lançamento RT — contrato não localizado</div>
                  <div data-arato-dialog-body="true" style={{ fontSize: 13, fontWeight: 700, color: "#fff" }}>{l.descricao}</div>
                </div>
                <OperationalButton data-arato-button="icon" onClick={() => setRtLancModal(null)} style={{ background: "none", border: "none", color: "rgba(255,255,255,0.7)", fontSize: 20, cursor: "pointer", marginLeft: 12 }}>✕</OperationalButton>
              </div>
              <div data-arato-dialog-body="true" style={{ padding: "18px 22px", display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14 }}>
                {[["Tipo", <span style={{ background: tipoBg, color: tipoCor, padding: "2px 8px", borderRadius: 5, fontSize: 11, fontWeight: 700 }}>{tipo}</span>],
                  ["Moeda", l.moeda === "USD" ? "Dólar (US$)" : "Real (R$)"],
                  ["Status", l.status],
                  ["Valor", l.moeda === "USD" ? `USD ${fmtN(l.valor, 2)}` : fmtR(l.valor)],
                  ["Vencimento", fmtDt(l.data_vencimento)],
                  ["Baixa", l.data_baixa ? fmtDt(l.data_baixa) : "—"],
                ].map(([k, v], i) => (
                  <div key={i}>
                    <div style={{ fontSize: 10, color: "var(--text-3)", fontWeight: 600, marginBottom: 3, textTransform: "uppercase" }}>{k as string}</div>
                    <div style={{ fontSize: 13, color: "var(--text-1)" }}>{v as React.ReactNode}</div>
                  </div>
                ))}
              </div>
              <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ padding: "12px 22px", borderTop: "0.5px solid var(--bg-tag)", display: "flex", justifyContent: "flex-end", gap: 10, background: "var(--bg-card)" }}>
                <OperationalButton data-arato-button="secondary" onClick={() => setRtLancModal(null)} style={{ padding: "7px 16px", background: "none", border: "0.5px solid var(--border-table)", borderRadius: 8, fontSize: 12, color: "var(--text-2)", cursor: "pointer" }}>Fechar</OperationalButton>
                <a href="/financeiro/contratos" style={{ padding: "7px 16px", background: "#111111", color: "#fff", borderRadius: 8, fontSize: 12, fontWeight: 600, textDecoration: "none" }}>Contratos Financeiros →</a>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── Loading contrato ── */}
      {loadingContrato && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(11,45,80,0.28)", display: "flex", alignItems: "center", justifyContent: "center", zIndex:2000 }}>
          <div data-arato-dialog="confirmation" style={{ background: "var(--bg-card)", borderRadius: 12, padding: "28px 40px", fontSize: 13, color: "var(--text-2)", boxShadow: "0 12px 40px rgba(0,0,0,0.2)" }}>
            Carregando contrato…
          </div>
        </div>
      )}

      {/* ── Modal Contrato Financeiro completo ── */}
      {rtContratoModal && (() => {
        const c = rtContratoModal;
        const isUSD = c.moeda === "USD";
        const ptax = c.valor_cotacao ?? 0;
        const tipoLabel: Record<string, string> = { custeio: "Custeio", investimento: "Investimento", securitizacao: "Securitização", cpr: "CPR", egf: "EGF", outros: "Outros" };
        const garantiaLabel: Record<string, string> = { alienacao_fiduciaria: "Alienação Fiduciária", hipoteca: "Hipoteca", penhor_rural: "Penhor Rural", aval: "Aval", nota_promissoria: "Nota Promissória", cpr_garantia: "CPR Garantia", cessao_recebiveis: "Cessão de Recebíveis", outros: "Outros" };
        const bemLabel: Record<string, string> = { imovel: "Imóvel", maquina: "Máquina/Equipamento", semovente: "Animal", produto_agricola: "Produto Agrícola", outro: "Outro" };
        const statusLabel: Record<string, string> = { pago: "Pago", em_aberto: "Aberto", vencido: "Vencido" };
        const statusCor:   Record<string, { bg: string; txt: string }> = {
          pago:      { bg: "#DCFCE7", txt: "#166534" },
          em_aberto: { bg: "#EBF3FC", txt: "#0C447C" },
          vencido:   { bg: "#FEF2F2", txt: "#991B1B" },
        };
        const totalPago   = c.parcelas.filter(p => p.status === "pago").reduce((s, p) => s + p.valor_parcela, 0);
        const totalAberto = c.parcelas.filter(p => p.status !== "pago").reduce((s, p) => s + p.valor_parcela, 0);
        const periodLabel = c.periodicidade_meses === 1 ? "Mensal" : c.periodicidade_meses === 6 ? "Semestral" : c.periodicidade_meses === 12 ? "Anual" : c.periodicidade_meses ? `${c.periodicidade_meses} meses` : "—";

        const thSt: React.CSSProperties = { padding: "7px 10px", textAlign: "left", fontSize: 10, fontWeight: 700, color: "var(--text-3)", borderBottom: "0.5px solid var(--border-table)", textTransform: "uppercase", whiteSpace: "nowrap" };
        const tdSt: React.CSSProperties = { padding: "7px 10px", fontSize: 12, color: "var(--text-1)", borderBottom: "0.5px solid var(--bg-tag)" };
        const secH: React.CSSProperties = { fontSize: 11, fontWeight: 700, color: "#111111", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 10, paddingBottom: 6, borderBottom: "0.5px solid var(--border-table)" };

        // ── Abre preview em nova aba ─────────────────────────────
        const abrirPreview = () => {
          const win = window.open("", "_blank");
          if (!win) { alert("Permita popups neste site para visualizar o documento."); return; }
          const linhasParcelas = c.parcelas.map((p, pi) => {
            const valBRL = isUSD && ptax > 0 ? p.valor_parcela * ptax : null;
            const statusCss = p.status === "pago"
              ? "background:#DCFCE7;color:#166534"
              : p.status === "vencido"
              ? "background:#FEE2E2;color:#991B1B"
              : "background:#EBF3FC;color:#0C447C";
            return `<tr style="background:${pi % 2 === 0 ? "#fff" : "var(--bg-page)"}">
              <td style="padding:4px 6px;text-align:center;color:#888">${p.num_parcela}</td>
              <td style="padding:4px 6px;white-space:nowrap">${p.data_vencimento.split("-").reverse().join("/")}</td>
              <td style="padding:4px 6px;text-align:right;font-family:monospace">${isUSD ? `USD ${fmtN(p.amortizacao,2)}` : fmtR(p.amortizacao)}</td>
              <td style="padding:4px 6px;text-align:right;font-family:monospace">${isUSD ? `USD ${fmtN(p.juros,2)}` : fmtR(p.juros)}</td>
              <td style="padding:4px 6px;text-align:right;font-family:monospace;color:#888">${isUSD ? `USD ${fmtN(p.despesas_acessorios,2)}` : fmtR(p.despesas_acessorios)}</td>
              <td style="padding:4px 6px;text-align:right;font-family:monospace;font-weight:700">${isUSD ? `USD ${fmtN(p.valor_parcela,2)}` : fmtR(p.valor_parcela)}</td>
              ${isUSD ? `<td style="padding:4px 6px;text-align:right;font-family:monospace;color:#555">${valBRL ? fmtR(valBRL) : "—"}</td>` : ""}
              ${isUSD ? `<td style="padding:4px 6px;text-align:right;color:#888">${ptax > 0 ? `R$ ${fmtN(ptax,4)}` : "—"}</td>` : ""}
              <td style="padding:4px 6px;text-align:center"><span style="padding:2px 8px;border-radius:4px;font-size:9px;font-weight:700;${statusCss}">${p.status === "pago" ? "Pago" : p.status === "vencido" ? "Vencido" : "Aberto"}</span></td>
            </tr>`;
          }).join("");
          const garantiasHtml = c.garantias.length > 0
            ? `<div style="margin-bottom:12px;padding:6px 10px;background:#FBF3E0;border-radius:6px;border:0.5px solid #C9921B30">
                <span style="font-size:9px;color:#7A5A12;font-weight:700;text-transform:uppercase;margin-right:8px">Garantias:</span>
                ${c.garantias.map(g => `<span style="font-size:10px;color:#7A5A12;margin-right:10px">• ${garantiaLabel[g.tipo_garantia??""]}${g.tipo_bem?` (${bemLabel[g.tipo_bem??""]})`:""}${g.descricao?` — ${g.descricao}`:""}</span>`).join("")}
               </div>`
            : "";
          const thPrint = "padding:5px 6px;color:#fff;font-weight:700;font-size:9px;white-space:nowrap;";
          const colsExtrasHead = isUSD ? `<th style="${thPrint}text-align:right">Equiv. R$</th><th style="${thPrint}text-align:right">PTAX ref.</th>` : "";
          const emissao = new Date().toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"});
          win.document.write(aplicarPadraoRelatorio(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">
<title>Arato — ${c.descricao}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:system-ui,sans-serif;background:#D1D5DB;color:#1a1a1a}
  .toolbar{position:sticky;top:0;background:#111111;padding:10px 24px;display:flex;align-items:center;justify-content:space-between;z-index:100;box-shadow:0 2px 8px rgba(0,0,0,.2)}
  .toolbar-title{color:#fff;font-size:13px;font-weight:600}
  .btn-print{display:flex;align-items:center;gap:8px;background:#fff;color:#111111;border:none;padding:8px 20px;border-radius:8px;font-size:13px;font-weight:700;cursor:pointer}
  .btn-print:hover{background:#f0f5fa}
  .page-wrapper{display:flex;justify-content:center;padding:28px}
  .page{background:#fff;width:297mm;padding:14mm 16mm;box-shadow:0 4px 24px rgba(0,0,0,.18)}
  @media print{
    @page{size:A4 landscape;margin:12mm 14mm}
    body{background:#fff}
    .toolbar{display:none!important}
    .page-wrapper{padding:0}
    .page{box-shadow:none;width:100%;padding:0}
  }
</style></head><body>
<div class="toolbar">
  <span class="toolbar-title">Arato — Contrato Financeiro / RT</span>
  <button class="btn-print" onclick="window.print()">&#128438; Imprimir / Salvar PDF</button>
</div>
<div class="page-wrapper"><div class="page">
  <div style="background:#111111;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;border-radius:4px">
    <div style="display:flex;align-items:center;gap:12px">
      <img src="https://ptbougxydvxxdlhywhps.supabase.co/storage/v1/object/public/logoshttps://ptbougxydvxxdlhywhps.supabase.co/storage/v1/object/public/logos/Logo_Arato_Nova.png" style="height:30px;object-fit:contain;filter:brightness(0) invert(1)" onerror="this.style.display='none'" />
    </div>
    <div style="text-align:right;display:flex;flex-direction:column;align-items:flex-end;gap:4px">
      ${logoCliente ? `<img src="${logoCliente}" style="height:28px;object-fit:contain;filter:brightness(0) invert(1)" onerror="this.style.display='none'" />` : (fazenda ? `<div style="font-size:13px;font-weight:700;color:#fff">${fazenda.nome}</div>` : "")}
      <div style="font-size:9px;color:rgba(255,255,255,.6)">Emitido em ${emissao}</div>
    </div>
  </div>
  <div style="border-bottom:2px solid #111111;padding-bottom:7px;margin-bottom:12px">
    <div style="font-size:9px;color:#888;text-transform:uppercase;letter-spacing:.08em;margin-bottom:2px">Contrato Financeiro — Recurso de Terceiros</div>
    <div style="font-size:16px;font-weight:800;color:#111111;line-height:1.2">${c.descricao}</div>
  </div>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px 24px;margin-bottom:12px">
    ${[
      ["Produtor / Tomador", c.produtorNome || "Não informado"],
      ["Instituição Financeira", c.credor || "—"],
      ["Nº da Cédula / Operação", c.numero_documento || "—"],
      ["Data do Contrato", fmtDt(c.data_contrato) || "—"],
      ["Tipo de Recurso", tipoLabel[c.tipo] ?? c.tipo],
      ["Moeda", isUSD ? "Dólar (USD)" : "Real (BRL)"],
      ["Taxa de Juros", c.taxa_juros_aa ? `${fmtN(c.taxa_juros_aa,2)}% a.a.` : "—"],
      ["Indexador / Linha de Crédito", c.linha_credito || "—"],
      ["Periodicidade", periodLabel],
      ["Valor Captado", isUSD ? `USD ${fmtN(c.valor_financiado,2)}` : fmtR(c.valor_financiado)],
      ...(isUSD && ptax > 0 ? [["Câmbio Ref. (PTAX)", `USD 1 = R$ ${fmtN(ptax,4)}`]] : []),
    ].map(([k,v]) => `<div style="display:flex;gap:6px"><span style="font-size:9px;color:#888;font-weight:700;text-transform:uppercase;min-width:130px;flex-shrink:0">${k}:</span><span style="font-size:10px;font-weight:500">${v}</span></div>`).join("")}
  </div>
  ${garantiasHtml}
  <div style="font-size:9px;font-weight:700;color:#111111;text-transform:uppercase;letter-spacing:.06em;margin-bottom:5px;padding-bottom:4px;border-bottom:1px solid #111111">Parcelas (${c.parcelas.length})</div>
  <table style="width:100%;border-collapse:collapse;font-size:10px">
    <thead><tr style="background:#111111">
      <th style="${thPrint}text-align:center">#</th>
      <th style="${thPrint}text-align:left">Vencimento</th>
      <th style="${thPrint}text-align:right">Amortização</th>
      <th style="${thPrint}text-align:right">Juros</th>
      <th style="${thPrint}text-align:right">Encargos</th>
      <th style="${thPrint}text-align:right">Valor Parcela</th>
      ${colsExtrasHead}
      <th style="${thPrint}text-align:center">Status</th>
    </tr></thead>
    <tbody>${linhasParcelas}</tbody>
  </table>
  <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:12px;padding-top:8px;border-top:1.5px solid #111111">
    <div style="display:flex;gap:32px">
      <div><div style="font-size:9px;color:#888;font-weight:700;text-transform:uppercase;margin-bottom:2px">Total Pago</div>
        <div style="font-size:13px;font-weight:800;color:#16A34A">${isUSD ? `USD ${fmtN(totalPago,2)}` : fmtR(totalPago)}${isUSD && ptax > 0 ? ` ≈ ${fmtR(totalPago*ptax)}` : ""}</div></div>
      <div><div style="font-size:9px;color:#888;font-weight:700;text-transform:uppercase;margin-bottom:2px">Total a Vencer</div>
        <div style="font-size:13px;font-weight:800;color:#111111">${isUSD ? `USD ${fmtN(totalAberto,2)}` : fmtR(totalAberto)}${isUSD && ptax > 0 ? ` ≈ ${fmtR(totalAberto*ptax)}` : ""}</div></div>
      <div><div style="font-size:9px;color:#888;font-weight:700;text-transform:uppercase;margin-bottom:2px">Parcelas Pagas</div>
        <div style="font-size:13px;font-weight:800;color:#555">${c.parcelas.filter(p=>p.status==="pago").length}/${c.parcelas.length}</div></div>
    </div>
    <div style="font-size:9px;color:#aaa">Gerado pelo Arato · ${new Date().toLocaleDateString("pt-BR")}</div>
  </div>
</div></div>
</body></html>`, window.location.origin));
          win.document.close();
        };

        return (
          <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", display: "flex", alignItems: "center", justifyContent: "center", zIndex:2000, padding: 20 }}
           >
            <div data-arato-dialog="page" style={{ background: "var(--bg-card)", borderRadius: 14, width: "100%", maxWidth: 920, maxHeight: "92vh", display: "flex", flexDirection: "column", boxShadow: "0 4px 20px rgba(11,45,80,0.10)", overflow: "hidden" }}>

              {/* Cabeçalho */}
              <div data-arato-dialog-body="true" style={{ padding: "16px 24px", background: "#111111", flexShrink: 0 }}>
                <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div data-arato-dialog-body="true">
                    <div data-arato-dialog-body="true" style={{ fontSize: 11, color: "rgba(255,255,255,0.55)", marginBottom: 3 }}>Contrato Financeiro — Recurso de Terceiros</div>
                    <div data-arato-dialog-body="true" style={{ fontSize: 17, fontWeight: 800, color: "#fff", marginBottom: 6 }}>{c.descricao}</div>
                    <div data-arato-dialog-body="true" style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
                      <div data-arato-dialog-body="true">
                        <span style={{ fontSize: 10, color: "rgba(255,255,255,0.5)", display: "block" }}>INSTITUIÇÃO</span>
                        <span style={{ fontSize: 13, color: "#fff", fontWeight: 600 }}>{c.credor || "—"}</span>
                      </div>
                      {c.numero_documento && (
                        <div>
                          <span style={{ fontSize: 10, color: "rgba(255,255,255,0.5)", display: "block" }}>Nº DA CÉDULA / OPERAÇÃO</span>
                          <span style={{ fontSize: 13, color: "#C9921B", fontWeight: 700, fontFamily: "monospace" }}>{c.numero_documento}</span>
                        </div>
                      )}
                      <div data-arato-dialog-body="true">
                        <span style={{ fontSize: 10, color: "rgba(255,255,255,0.5)", display: "block" }}>PRODUTOR / TOMADOR</span>
                        <span style={{ fontSize: 13, color: "#fff", fontWeight: 600 }}>{c.produtorNome || "—"}</span>
                      </div>
                    </div>
                  </div>
                  <OperationalButton data-arato-button="icon" onClick={() => setRtContratoModal(null)} style={{ background: "none", border: "none", color: "rgba(255,255,255,0.7)", fontSize: 22, cursor: "pointer", lineHeight: 1, flexShrink: 0, marginLeft: 16 }}>✕</OperationalButton>
                </div>
              </div>

              {/* Resumo da operação */}
              <div data-arato-dialog-body="true" style={{ padding: "16px 24px", background: "var(--bg-page)", borderBottom: "0.5px solid var(--border)", flexShrink: 0 }}>
                <div data-arato-dialog-body="true" style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 14 }}>
                  {[
                    ["Tipo de Recurso", tipoLabel[c.tipo] ?? c.tipo],
                    ["Moeda", isUSD ? "Dólar (USD)" : "Real (BRL)"],
                    ["Taxa de Juros", c.taxa_juros_aa ? `${fmtN(c.taxa_juros_aa, 2)}% a.a.` : "—"],
                    ["Indexador", c.linha_credito || "—"],
                    ["Periodicidade", periodLabel],
                    ["Valor Captado", isUSD ? `USD ${fmtN(c.valor_financiado, 2)}` : fmtR(c.valor_financiado)],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <div style={{ fontSize: 10, color: "var(--text-3)", fontWeight: 600, marginBottom: 3, textTransform: "uppercase" }}>{k}</div>
                      <div style={{ fontSize: 13, color: "var(--text-1)", fontWeight: 500 }}>{v}</div>
                    </div>
                  ))}
                </div>
                {/* Garantias */}
                {c.garantias.length > 0 && (
                  <div style={{ marginTop: 12, paddingTop: 10, borderTop: "0.5px solid var(--border)" }}>
                    <span style={{ fontSize: 10, color: "var(--text-3)", fontWeight: 700, textTransform: "uppercase", marginRight: 8 }}>Garantias:</span>
                    {c.garantias.map((g, gi) => (
                      <span key={gi} style={{ fontSize: 11, background: "#FBF3E0", color: "#7A5A12", border: "0.5px solid #C9921B30", borderRadius: 6, padding: "2px 8px", marginRight: 6 }}>
                        {garantiaLabel[g.tipo_garantia ?? ""] || g.tipo_garantia || "—"}
                        {g.tipo_bem ? ` (${bemLabel[g.tipo_bem] ?? g.tipo_bem})` : ""}
                        {g.descricao ? ` — ${g.descricao}` : ""}
                      </span>
                    ))}
                  </div>
                )}
                {isUSD && ptax > 0 && (
                  <div style={{ marginTop: 8, fontSize: 11, color: "#7A5A12", background: "#FEF9C3", padding: "5px 10px", borderRadius: 6, display: "inline-block" }}>
                    Câmbio de captação (PTAX referência): USD 1 = R$ {fmtN(ptax, 4)}
                  </div>
                )}
              </div>

              {/* Grid de parcelas */}
              <div data-arato-dialog-body="true" style={{ flex: 1, overflowY: "auto", padding: "16px 24px" }}>
                <div data-arato-dialog-body="true" style={secH}>Parcelas</div>
                {c.parcelas.length === 0 ? (
                  <div style={{ textAlign: "center", padding: "24px 0", color: "var(--text-3)", fontSize: 13 }}>Nenhuma parcela cadastrada</div>
                ) : (
                  <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead>
                      <tr style={{ background: "var(--bg-page)" }}>
                        <th style={{ ...thSt, textAlign: "center", width: 40 }}>#</th>
                        <th style={thSt}>Vencimento</th>
                        <th style={{ ...thSt, textAlign: "right" }}>Amortização</th>
                        <th style={{ ...thSt, textAlign: "right" }}>Juros</th>
                        <th style={{ ...thSt, textAlign: "right" }}>Encargos</th>
                        <th style={{ ...thSt, textAlign: "right" }}>Valor Parcela</th>
                        {isUSD && <th style={{ ...thSt, textAlign: "right" }}>Equiv. R$</th>}
                        {isUSD && <th style={{ ...thSt, textAlign: "right" }}>PTAX ref.</th>}
                        <th style={{ ...thSt, textAlign: "center" }}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {c.parcelas.map((p, pi) => {
                        const sc = statusCor[p.status] ?? statusCor.em_aberto;
                        const valBRL = isUSD && ptax > 0 ? p.valor_parcela * ptax : null;
                        return (
                          <tr key={pi} style={{ background: pi % 2 === 0 ? "#fff" : "#F9FAFB" }}>
                            <td style={{ ...tdSt, textAlign: "center", color: "var(--text-3)", fontSize: 11 }}>{p.num_parcela}</td>
                            <td style={{ ...tdSt, whiteSpace: "nowrap" }}>{fmtDt(p.data_vencimento)}</td>
                            <td style={{ ...tdSt, textAlign: "right", fontFamily: "monospace" }}>{isUSD ? `USD ${fmtN(p.amortizacao, 2)}` : fmtR(p.amortizacao)}</td>
                            <td style={{ ...tdSt, textAlign: "right", fontFamily: "monospace" }}>{isUSD ? `USD ${fmtN(p.juros, 2)}` : fmtR(p.juros)}</td>
                            <td style={{ ...tdSt, textAlign: "right", fontFamily: "monospace", color: "var(--text-3)" }}>{isUSD ? `USD ${fmtN(p.despesas_acessorios, 2)}` : fmtR(p.despesas_acessorios)}</td>
                            <td style={{ ...tdSt, textAlign: "right", fontFamily: "monospace", fontWeight: 700 }}>{isUSD ? `USD ${fmtN(p.valor_parcela, 2)}` : fmtR(p.valor_parcela)}</td>
                            {isUSD && <td style={{ ...tdSt, textAlign: "right", fontFamily: "monospace", color: "var(--text-2)" }}>{valBRL ? fmtR(valBRL) : "—"}</td>}
                            {isUSD && <td style={{ ...tdSt, textAlign: "right", color: "var(--text-3)", fontSize: 11 }}>{ptax > 0 ? `R$ ${fmtN(ptax, 4)}` : "—"}</td>}
                            <td style={{ ...tdSt, textAlign: "center" }}>
                              <span style={{ background: sc.bg, color: sc.txt, padding: "2px 8px", borderRadius: 5, fontSize: 10, fontWeight: 700, whiteSpace: "nowrap" }}>
                                {statusLabel[p.status] ?? p.status}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </OperationalGrid>
                )}
              </div>

              {/* Rodapé — totais */}
              <div data-arato-dialog-body="true" style={{ padding: "14px 24px", borderTop: "0.5px solid var(--border)", background: "var(--bg-page)", flexShrink: 0 }}>
                <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div data-arato-dialog-body="true" style={{ display: "flex", gap: 32 }}>
                    <div data-arato-dialog-body="true">
                      <div data-arato-dialog-body="true" style={{ fontSize: 10, color: "var(--text-3)", fontWeight: 700, textTransform: "uppercase", marginBottom: 2 }}>Total Pago</div>
                      <div data-arato-dialog-body="true" style={{ fontSize: 16, fontWeight: 800, color: "#16A34A" }}>
                        {isUSD ? `USD ${fmtN(totalPago, 2)}` : fmtR(totalPago)}
                        {isUSD && ptax > 0 && <span style={{ fontSize: 11, color: "var(--text-3)", fontWeight: 400, marginLeft: 6 }}>≈ {fmtR(totalPago * ptax)}</span>}
                      </div>
                    </div>
                    <div data-arato-dialog-body="true">
                      <div data-arato-dialog-body="true" style={{ fontSize: 10, color: "var(--text-3)", fontWeight: 700, textTransform: "uppercase", marginBottom: 2 }}>Total a Vencer</div>
                      <div data-arato-dialog-body="true" style={{ fontSize: 16, fontWeight: 800, color: totalAberto > 0 ? "#111111" : "var(--text-3)" }}>
                        {isUSD ? `USD ${fmtN(totalAberto, 2)}` : fmtR(totalAberto)}
                        {isUSD && ptax > 0 && <span style={{ fontSize: 11, color: "var(--text-3)", fontWeight: 400, marginLeft: 6 }}>≈ {fmtR(totalAberto * ptax)}</span>}
                      </div>
                    </div>
                    <div data-arato-dialog-body="true">
                      <div data-arato-dialog-body="true" style={{ fontSize: 10, color: "var(--text-3)", fontWeight: 700, textTransform: "uppercase", marginBottom: 2 }}>Parcelas</div>
                      <div data-arato-dialog-body="true" style={{ fontSize: 14, fontWeight: 700, color: "var(--text-2)" }}>
                        {c.parcelas.filter(p => p.status === "pago").length}/{c.parcelas.length} pagas
                      </div>
                    </div>
                  </div>
                  <div data-arato-dialog-body="true" style={{ display: "flex", gap: 10 }}>
                    <OperationalButton data-arato-button="secondary" onClick={() => setRtContratoModal(null)} style={{ padding: "8px 18px", background: "none", border: "0.5px solid var(--border-table)", borderRadius: 8, fontSize: 12, color: "var(--text-2)", cursor: "pointer" }}>Fechar</OperationalButton>
                    <OperationalButton data-arato-button="secondary" onClick={abrirPreview} style={{ padding: "8px 18px", background: "var(--bg-page)", border: "0.5px solid #111111", borderRadius: 8, fontSize: 12, color: "#111111", cursor: "pointer", fontWeight: 600 }}>Visualizar / PDF</OperationalButton>
                    <a href="/financeiro/contratos" style={{ padding: "8px 18px", background: "#111111", color: "#fff", borderRadius: 8, fontSize: 12, fontWeight: 600, textDecoration: "none" }}>Abrir em Contratos →</a>
                  </div>
                </div>
              </div>

            </div>
          </div>
        );
      })()}
    </div>
  );
}
