"use client";
import { fetchFinanceiro } from "../../../lib/financeiro/requisicao";
import { assinaturaAusencia, confirmacaoAusencia, type DecisaoDivergencia } from "../../../lib/folha/divergencias";
import { useOperationalPresentation } from "../../../components/arato-layout/presentation-mode";
import folhaStyles from "./FolhaPagamento.module.css";
import { requisicaoAdiantamento, type RequisicaoAdiantamento } from "../../../lib/folha/adiantamento";
import { descontoNoSalario } from "../../../lib/folha/gratificacoes";
import { anoDaCompetencia13, competencia13 } from "../../../lib/folha/decimo-terceiro";
import { planilhaFormatada } from "../../../lib/relatorios/xlsx-estilo";
import { rotuloPagamentoFolha } from "../../../lib/folha/titulo-linha";
import { hojeLocal } from "../../../lib/data-local";
import { OperationalButton, OperationalFilters, OperationalGrid } from "../../../components/OperationalUI";
import SelectField from "../../../components/SelectField";
import InputData from "../../../components/InputData";
import { confirmarAcao } from "../../../components/ConfirmarAcao";
import { calcINSS, calcIRRF, vencimentoSalario } from "../../../lib/folha-calculo";
import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "../../../components/AuthProvider";
import { supabase } from "../../../lib/supabase";
import TopNav from "../../../components/TopNav";
import { calcularHorasExtras } from "../../../lib/folha/horas-extras";
import DecimoTerceiro from "../../../components/folha/DecimoTerceiro";
import ModalUsarAdiantamento from "../../../components/folha/ModalUsarAdiantamento";
import Rescisoes from "../../../components/folha/Rescisoes";
import RelatoriosFolha from "../../../components/folha/RelatoriosFolha";
import { useClienteRelatorio } from "../../../components/useClienteRelatorio";
import { nomeRelatorio } from "../../../lib/print";
import { criarResolvedorEmpregador, funcionariosSemFolha, mesAnterior, type CadastroDoc } from "../../../lib/folha/empregador";

// ─── Tipos ────────────────────────────────────────────────────
interface Funcionario {
  id: string;
  fazenda_id: string;
  nome: string;
  funcao?: string;
  cargo?: string;
  salario_base?: number;
  complemento_salarial?: number;
  vale_transporte?: number;
  vale_refeicao?: number;
  outros_beneficios?: number;
  fgts_pct?: number | null;
  inss_empregador_pct?: number | null;
  sat_rat_pct?: number | null;
  sistema_s_pct?: number | null;
  tipo?: string;
  ativo?: boolean;
  empresa_id?: string | null;
  empresa_nome?: string;
  produtor_id?: string | null;
  data_admissao?: string | null;
  data_demissao?: string | null;
}
interface FolhaFunc {
  id?: string;
  folha_id?: string;
  funcionario_id?: string;
  fazenda_id?: string;
  empresa_id?: string | null;
  produtor_id?: string | null;
  nome_funcionario: string;
  cargo: string;
  salario_base: number;           // base pura (carteira) — base dos encargos
  complemento_salarial: number;   // por fora — sem encargos, sem Livro Caixa
  gratificacao: number;           // bônus do mês
  he_50_horas?: number;           // horas extras 50% no mês
  he_100_horas?: number;          // horas extras 100% (domingos/feriados)
  he_valor?: number;              // valor das horas extras (50% + 100%) — sobre o salário base ÷ 220 h
  he_dsr?: number;                // DSR sobre as horas extras
  _comp?: string;                 // competência da folha (só na tela, para o DSR) — não gravado
  salario_bruto: number;          // base + gratificacao + horas extras + DSR (encargos só sobre isso)
  inss_trabalhador: number;
  irrf: number;
  adiantamento: number;       // soma dos adiantamentos do mês
  outros_descontos: number;
  desc_outros_descontos: string;
  vale_transporte: number;
  vale_refeicao: number;
  outros_beneficios: number;
  inss_patronal: number;
  fgts: number;
  cp_lancamento_id?: string;
  // Percentuais de encargo do cadastro do funcionário (não gravados na folha) — zero no cadastro vale zero aqui
  fgts_pct?: number;
  inss_pat_pct?: number;
  // Cadastro com FGTS, INSS Empregador, SAT/RAT e Sistema S todos zerados = funcionário sem imposto automático
  // (lançamentos manuais): a folha não calcula INSS/IRRF do trabalhador nem FGTS/INSS patronal.
  sem_impostos?: boolean;
}
interface Folha {
  id: string;
  fazenda_id: string;
  empresa_id?: string | null;
  empresa_nome?: string;
  produtor_id?: string | null;
  produtor_nome?: string;
  competencia: string;
  status: "rascunho" | "fechado" | "pago";
  valor_bruto: number;
  valor_liquido: number;
  inss_patronal?: number;
  fgts_total?: number;
  gerar_encargos_cp?: boolean;
  obs?: string;
  data_vencimento?: string | null;   // data de pagamento (vencimento do CP de salário) escolhida ao gerar a folha
  num_funcionarios?: number;
  num_pagos?: number;
  funcionario_ids?: string[];
  funcionarios?: FolhaFunc[];
}
interface Adiantamento {
  id: string;
  fazenda_id: string;
  funcionario_id: string;
  funcionario_nome?: string;
  data: string;
  valor: number;
  competencia_ref?: string;
  descricao?: string;
  lancamento_id?: string;
  status: "pendente" | "descontado" | "cancelado";
  tipo?: "salario" | "gratificacao" | "devolucao" | "decimo_terceiro";
  descontado_gratificacao_cp?: number;
  created_at?: string;
}
type PlanoCorrecao = { tipo: "atualizar" | "pagar_diferenca" | "descontar" | "pendente"; nome: string; competencia: string; diferenca: number; antes: number; depois: number };
interface Premiacao {
  id: string;
  funcionario_id: string;
  funcionario_nome?: string;
  fazenda_id: string;
  mes_referencia: string;
  descricao: string;
  valor: number;
  lancado_financeiro: boolean;
  origem_tabela?: "funcionarios_premiacoes" | "funcionario_premiacoes";
  lancamento_id?: string | null;
  data_pagamento?: string | null;
  created_at?: string;
}

// ─── Cálculos ────────────────────────────────────────────────
function calcFGTS(b: number) { return Math.round(b * 0.08 * 100) / 100; }
function calcINSSPat(b: number) { return Math.round(b * 0.28 * 100) / 100; }

function liquido(f: FolhaFunc) {
  // Complemento é pago integral — não sofre desconto de INSS/IRRF
  return Math.max(0, Math.round((
    f.salario_bruto
    - f.inss_trabalhador - f.irrf - f.adiantamento - f.outros_descontos
    + f.vale_transporte + f.vale_refeicao + f.outros_beneficios
    + (f.complemento_salarial ?? 0)
  ) * 100) / 100);
}

// Colunas de horas extras (Seção 390): só vão ao banco quando alguma linha da folha tem hora extra — folha sem HE
// salva mesmo sem a Seção. Todas as linhas levam as mesmas colunas (insert em lote).
function camposHE(funcs: FolhaFunc[], f: FolhaFunc) {
  const tem = funcs.some(x => (x.he_valor ?? 0) > 0 || (x.he_50_horas ?? 0) > 0 || (x.he_100_horas ?? 0) > 0);
  return tem ? { he_50_horas: f.he_50_horas ?? 0, he_100_horas: f.he_100_horas ?? 0, he_valor: f.he_valor ?? 0, he_dsr: f.he_dsr ?? 0 } : {};
}

// Percentuais de encargo do cadastro do funcionário. Cadastro sem nenhum percentual salvo usa o padrão antigo (8% / 28%).
function pctsEncargos(cad: { fgts_pct?: number | null; inss_empregador_pct?: number | null; sat_rat_pct?: number | null; sistema_s_pct?: number | null }) {
  const tem = cad.inss_empregador_pct != null || cad.sat_rat_pct != null || cad.sistema_s_pct != null;
  const zerado = (v: number | null | undefined) => v != null && Number(v) === 0;
  return {
    sem_impostos: zerado(cad.fgts_pct) && zerado(cad.inss_empregador_pct) && zerado(cad.sat_rat_pct) && zerado(cad.sistema_s_pct),
    fgts_pct: cad.fgts_pct ?? undefined,
    inss_pat_pct: tem ? (cad.inss_empregador_pct ?? 0) + (cad.sat_rat_pct ?? 0) + (cad.sistema_s_pct ?? 0) : undefined,
  };
}

// INSS Patronal só se aplica a funcionário vinculado a Empresa (empresa_id).
// Vinculado a Produtor Rural (CPF): o empregador PF recolhe Funrural em vez
// de INSS Patronal sobre a folha — não faz sentido gerar/mostrar esse encargo
// aqui (Funrural é calculado sobre a comercialização, fora da folha).
function recalc(f: FolhaFunc): FolhaFunc {
  // Horas extras: valor e DSR refeitos pelo salário base e pelos dias da competência; entram no bruto (com encargos)
  if (f._comp && ((f.he_50_horas ?? 0) > 0 || (f.he_100_horas ?? 0) > 0 || (f.he_valor ?? 0) > 0)) {
    const he = calcularHorasExtras({ salario_base: f.salario_base || 0, horas_50: f.he_50_horas, horas_100: f.he_100_horas, competencia: f._comp });
    f = { ...f, he_valor: he.he_valor, he_dsr: he.he_dsr };
  }
  const bruto = Math.round(((f.salario_base || 0) + (f.gratificacao || 0) + (f.he_valor || 0) + (f.he_dsr || 0)) * 100) / 100;
  // Cadastro zerado: a folha não calcula; INSS e IRRF do trabalhador ficam como digitados na folha (25/11/2026)
  if (f.sem_impostos) return { ...f, salario_bruto: bruto, inss_trabalhador: f.inss_trabalhador || 0, irrf: f.irrf || 0, fgts: 0, inss_patronal: 0 };
  const inss  = calcINSS(bruto);
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const fgts = f.fgts_pct == null ? calcFGTS(bruto) : r2(bruto * f.fgts_pct / 100);
  const patronal = f.empresa_id ? (f.inss_pat_pct == null ? calcINSSPat(bruto) : r2(bruto * f.inss_pat_pct / 100)) : 0;
  return { ...f, salario_bruto: bruto, inss_trabalhador: inss, irrf: calcIRRF(bruto, inss), fgts, inss_patronal: patronal };
}

// ─── Helpers ─────────────────────────────────────────────────
const moeda = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
function nomeMes(comp: string) {
  const ano13 = anoDaCompetencia13(comp);
  if (ano13) return `13º/${ano13}`;
  const [ano, mes] = comp.split("-");
  const n = ["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];
  return `${n[parseInt(mes)-1]}/${ano}`;
}
const semAcento = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function compAtual() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;
}
function dataFmt(s?: string) {
  if (!s) return "—";
  return new Date(s + "T12:00").toLocaleDateString("pt-BR");
}

// ─── Estilos ─────────────────────────────────────────────────
const S = {
  page:    { background: "var(--bg-page, #F4F6FA)", minHeight: "100vh", fontFamily: "system-ui,sans-serif" },
  body:    { maxWidth: 1680, margin: "0 auto", padding: "24px 20px" },
  card:    { background: "var(--bg-card, #fff)", border: "1px solid var(--border-table, #DDE2EE)", borderRadius: 8, marginBottom: 16 },
  label:   { fontSize: 11, color: "var(--text-2, #555)", fontWeight: 600, textTransform: "uppercase" as const, letterSpacing: "0.04em", display: "block", marginBottom: 4 },
  inp:     { border: "1px solid var(--border-control, #DDE2EE)", borderRadius: 6, padding: "6px 10px", fontSize: 13, background: "var(--bg-input, #fff)", color: "var(--text-1, #0B2D50)" } as React.CSSProperties,
  btn:     (bg: string, color = "#fff"): React.CSSProperties => ({ background: bg, color, border: "none", borderRadius: 6, padding: "7px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer" }),
  th:      { padding: "8px 10px", fontSize: 11, fontWeight: 700, textTransform: "uppercase" as const, color: "#555", borderBottom: "0.5px solid #DDE2EE", whiteSpace: "nowrap" as const, background: "#F4F6FA" },
  td:      { padding: "8px 10px", fontSize: 13, borderBottom: "0.5px solid #F0F2F7", verticalAlign: "middle" as const },
  overlay: { position: "fixed" as const, inset: 0, background: "rgba(0,0,0,.45)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center" },
  modal:   { background: "var(--bg-card, #fff)", borderRadius: 10, padding: 28, width: "min(96vw,760px)", maxHeight: "92vh", overflowY: "auto" as const, position: "relative" as const },
};

const ST_LABEL: Record<string,string>  = { rascunho:"Rascunho", fechado:"Fechado", pago:"Pago" };
const ST_COLOR: Record<string,string>  = { rascunho:"#888", fechado:"#C9921B", pago:"#16A34A" };
const ADI_LABEL: Record<string,string> = { pendente:"Pendente", descontado:"Descontado", cancelado:"Cancelado" };
const ADI_COLOR: Record<string,string> = { pendente:"#C9921B", descontado:"#16A34A", cancelado:"#888" };

type Aba = "processamento" | "adiantamentos" | "gratificacoes" | "decimo" | "rescisoes" | "divergencias" | "relatorios";

// ─── Componente ───────────────────────────────────────────────
export default function FolhaPagamentoPage() {
  const novoLayout = useOperationalPresentation();
  const { fazendaId, contaId, fazendaIds = [], podeAcao, podeAcessar } = useAuth();
  // Reprocessar folha fechada é rotina liberada por grupo (Configurações → Usuários → Folha de Pagamento → Reprocessar)
  const podeReprocessar = podeAcao("folha", "reprocessar");
  type ItemRep = { tipo: "atualizar" | "criar" | "cancelar" | "sem_mudanca" | "pendencia_pago_maior" | "desconto"; funcionario_id?: string | null; nome: string; antes: number; depois: number; diferenca?: number };
  const [repPlano, setRepPlano] = useState<ItemRep[] | null>(null);
  const [repAdiNovos, setRepAdiNovos] = useState(0);
  const [repDesc, setRepDesc] = useState<Record<string, { valor: string; competencia: string }>>({});
  const [repErro, setRepErro] = useState("");
  const [aba, setAba]             = useState<Aba>("processamento");
  const clienteRelatorio = useClienteRelatorio();   // nome da conta (cliente) para o nome do arquivo
  // ?aba=decimo (endereço antigo do 13º Salário) abre direto na aba
  useEffect(() => { try { const a = new URLSearchParams(window.location.search).get("aba"); if (a === "decimo" || a === "rescisoes" || a === "relatorios") setAba(a); } catch { /* sem URL */ } }, []);
  const [loading, setLoading]     = useState(true);
  const [msg, setMsg]             = useState("");
  const [saving, setSaving]       = useState(false);

  // dados
  const [funcionarios, setFuncionarios] = useState<Funcionario[]>([]);
  const [folhas,       setFolhas]       = useState<Folha[]>([]);
  const [mesesAbertos, setMesesAbertos] = useState<Set<string>>(new Set());
  const [empresasMap,  setEmpresasMap]  = useState<Record<string, string>>({});
  const [produtoresMap, setProdutoresMap] = useState<Record<string, string>>({});
  // Empregador pelo CNPJ/CPF (lib/folha/empregador): o mesmo CNPJ como Produtor PJ e Empresa é uma folha só
  const [cadEmpregador, setCadEmpregador] = useState<{ empresas: CadastroDoc[]; produtores: CadastroDoc[]; vinculos: { empresa_id?: string | null }[] }>({ empresas: [], produtores: [], vinculos: [] });
  const resolverEmpregador = criarResolvedorEmpregador(cadEmpregador.empresas, cadEmpregador.produtores, cadEmpregador.vinculos);
  const chaveEmpregador = (v: { empresa_id?: string | null; produtor_id?: string | null }) => resolverEmpregador(v).chave;
  // Nova folha: empregador escolhido ("" = ainda não escolheu; "*" = todos)
  const [empNova, setEmpNova] = useState("");
  const [adiantamentos, setAdiantamentos] = useState<Adiantamento[]>([]);
  const [adiUso, setAdiUso] = useState<Adiantamento | null>(null);
  const [premiacoes,   setPremiacoes]   = useState<Premiacao[]>([]);

  const [decisoesDivergencias, setDecisoesDivergencias] = useState<DecisaoDivergencia[]>([]);
  const [decisoesDisponiveis, setDecisoesDisponiveis] = useState(false);
  const [erroDivergencias, setErroDivergencias] = useState("");
  const [mostrarConfirmadas, setMostrarConfirmadas] = useState(false);
  const [revisaoAusencia, setRevisaoAusencia] = useState<{ comp: string; funcs: Funcionario[] } | null>(null);
  const [motivoAusencia, setMotivoAusencia] = useState("");
  const [salvandoRevisao, setSalvandoRevisao] = useState(false);
  const [erroRevisao, setErroRevisao] = useState("");

  // filtros processamento
  const [fComp,    setFComp]    = useState(compAtual());
  const [fCompAte, setFCompAte] = useState(compAtual());
  const [fEmpregador, setFEmpregador] = useState("");
  useEffect(() => { setFEmpregador(""); }, [contaId]);

  // modal folha
  const [modalFolha,  setModalFolha]  = useState(false);
  const [folhaEdit,   setFolhaEdit]   = useState<Partial<Folha> & { funcionarios: FolhaFunc[] }>({ funcionarios: [] });
  const [abaModal,    setAbaModal]    = useState<"funcionarios"|"resumo">("funcionarios");
  const [funcIdx,     setFuncIdx]     = useState<number|null>(null);
  const [funcExpand,  setFuncExpand]  = useState<Set<number>>(new Set());
  const [selecionados, setSelecionados] = useState<Set<number>>(new Set());

  // modal adiantamento
  const [modalAdi,   setModalAdi]   = useState(false);
  const [buscaAdi,   setBuscaAdi]   = useState("");
  // Correção de adiantamento já descontado na folha: 1º mostra a prévia, 2º grava
  const [corrAdi, setCorrAdi] = useState<{ id: string; tipo?: string; funcionario_id: string; data: string; valor: string; competencia_ref: string; descricao: string; motivo: string; vencimento: string; competencia_desconto: string } | null>(null);
  const [corrPlano, setCorrPlano] = useState<PlanoCorrecao[] | null>(null);
  const [corrErro, setCorrErro] = useState("");
  const [adiEdit,    setAdiEdit]    = useState<Partial<Adiantamento>>({});
  const adiRequisicao = useRef<RequisicaoAdiantamento | null>(null);
  const adiEmEnvio = useRef(false);
  const [vencCp,     setVencCp]     = useState<Record<string, string>>({});
  // Situação do salário no Contas a Pagar (folha fechada): soma o título e as partes de pagamento parcial (Seção 375)
  const [situacaoCp, setSituacaoCp] = useState<Record<string, { valor: number; pago: number; previsao: boolean; ultimaBaixa: string | null; travado: boolean }>>({});
  const [fGratFunc, setFGratFunc] = useState("");
  // Data de pagamento da folha (vencimento do CP de salário): cada cliente escolhe conforme a sua operação.
  // Padrão: o mesmo dia do mês usado na última folha (ou dia 5), no mês seguinte à competência.
  const [dataPgto, setDataPgto] = useState("");
  const dataPgtoManual = useRef(false);

  // modal premiação
  const [modalPrem,  setModalPrem]  = useState(false);
  const [premEdit,   setPremEdit]   = useState<Partial<Premiacao>>({});

  // modal replicar
  const [modalRep,   setModalRep]   = useState(false);
  const [repFolha,   setRepFolha]   = useState<Folha | null>(null);
  const [repNMeses,  setRepNMeses]  = useState(1);
  const [repCopiarVariaveis, setRepCopiarVariaveis] = useState(false);

  // competência interna do modal (nova folha — permite retroativo sem mexer no filtro externo)
  const [modalCompDe,  setModalCompDe]  = useState(compAtual());
  const [modalCompAte, setModalCompAte] = useState(compAtual());

  // ─── Carregar ───────────────────────────────────────────────
  const carregar = useCallback(async () => {
    if (!fazendaId || !podeAcessar("folha")) return;
    setLoading(true);
    try {
      // Busca folhas via API route (service_role_key — evita qualquer bloqueio de RLS ou JWT)
      const { data: { session } } = await supabase.auth.getSession();
      const tkn = session?.access_token ?? "";

      const apiPost = (body: object) => fetchFinanceiro("/api/folha/salvar", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${tkn}` },
        body: JSON.stringify(body),
      }).then(r => r.json()).catch(() => ({ ok: false, error: "Erro de rede" }));

      // Escopo por CONTA (todas as fazendas), não só a fazenda ativa no
      // TopNav — senão funcionários/folhas/adiantamentos de outra fazenda
      // da mesma conta "somem" da tela assim que o usuário troca de fazenda.
      const fids = fazendaIds.length ? fazendaIds : fazendaId ? [fazendaId] : [];

      const [
        funcsRes,
        folhasRes,
        adiPremRes,
        { data: emps },
        { data: prods },
        decisoesRes,
      ] = await Promise.all([
        // Busca funcionários de todas as fazendas da conta via fazendaIds (join !inner
        // filtrado por conta_id falha silenciosamente no Supabase JS — usar in() diretamente)
        supabase.from("funcionarios")
          .select("id,fazenda_id,nome,funcao,salario_base,complemento_salarial,vale_transporte,vale_refeicao,outros_beneficios,fgts_pct,inss_empregador_pct,sat_rat_pct,sistema_s_pct,tipo,empresa_id,produtor_id,ativo,data_admissao,data_demissao")
          .in("fazenda_id", fids)
          .eq("ativo", true)
          .order("nome"),
        apiPost({ operacao: "listar_folhas", fazenda_ids: fids }),
        apiPost({ operacao: "listar_adi_prem", fazenda_ids: fids }),
        // Empresa é do cliente (conta). "nome_fantasia" não existe na tabela: pedir essa coluna fazia a consulta
        // falhar e toda folha de PJ mostrava só "Empresa" no lugar do nome.
        contaId
          ? supabase.from("empresas").select("id,nome,razao_social,cpf_cnpj").or(fids.length ? `conta_id.eq.${contaId},fazenda_id.in.(${fids.join(",")})` : `conta_id.eq.${contaId}`).order("nome")
          : Promise.resolve({ data: [] }),
        contaId
          ? supabase.from("produtores").select("id,nome,cpf_cnpj").eq("conta_id", contaId).order("nome")
          : Promise.resolve({ data: [] }),
        apiPost({ operacao: "listar_divergencias_decisoes", fazenda_ids: fids }),
      ]);
      const { data: funcs } = funcsRes as { data: any[] | null };

      setDecisoesDivergencias(decisoesRes.ok ? decisoesRes.data ?? [] : []);
      setDecisoesDisponiveis(decisoesRes.ok && decisoesRes.disponivel === true);
      setErroDivergencias(decisoesRes.ok ? "" : decisoesRes.error ?? "Não foi possível consultar as decisões anteriores.");
      if (!folhasRes.ok) setMsg(`Erro ao carregar folhas: ${folhasRes.error ?? "desconhecido"}`);
      if (!adiPremRes.ok) setMsg(`Erro ao carregar adiantamentos: ${adiPremRes.error ?? "desconhecido"}`);

      // Mapa empresa_id → nome
      const eMap: Record<string, string> = {};
      (emps ?? []).forEach((e: any) => { eMap[e.id] = e.nome || e.razao_social || e.id; });
      setEmpresasMap(eMap);
      // Mapa produtor_id → nome
      const pMap: Record<string, string> = {};
      (prods ?? []).forEach((p: any) => { pMap[p.id] = p.nome; });
      setProdutoresMap(pMap);

      // Todos os funcionários ativos com o empregador resolvido pelo CNPJ/CPF: funcionário ligado só ao Produtor PJ que
      // também é Empresa (ou a uma empresa cadastrada duas vezes) vai para a folha da empresa, com INSS patronal
      const cad = { empresas: (emps ?? []) as CadastroDoc[], produtores: (prods ?? []) as CadastroDoc[], vinculos: (funcs ?? []) as { empresa_id?: string | null }[] };
      setCadEmpregador(cad);
      const resolver = criarResolvedorEmpregador(cad.empresas, cad.produtores, cad.vinculos);
      const funcsLista = (funcs ?? [])
        .filter((f: any) => f.ativo !== false)
        .map((f: any) => {
          const r = resolver(f);
          return { ...f, empresa_id: r.empresa_id, empresa_nome: r.empresa_id ? (eMap[r.empresa_id] ?? "Empresa não encontrada") : undefined };
        });
      setFuncionarios(funcsLista);

      // Folhas via API route (já vêm com num_funcionarios)
      const fols: any[] = folhasRes.data ?? [];
      const folhasComNome = fols.map((f: any) => ({
        ...f,
        empresa_nome: f.empresa_id ? (eMap[f.empresa_id] ?? "Empresa não encontrada") : undefined,
        produtor_nome: f.produtor_id ? (pMap[f.produtor_id] ?? "Produtor não encontrado") : undefined,
      }));
      setFolhas(folhasComNome);

      const adis = (adiPremRes.adis ?? []) as (Adiantamento & { funcionarios?: { nome: string } | null })[];
      const prems = (adiPremRes.prems ?? []) as (Premiacao & { funcionarios?: { nome: string } | null })[];
      setAdiantamentos(adis.map(a => ({ ...a, funcionario_nome: a.funcionarios?.nome ?? a.funcionario_nome })));
      setPremiacoes(prems.map(p => ({ ...p, funcionario_nome: p.funcionarios?.nome ?? p.funcionario_nome })));
    } catch (e: any) {
      setMsg(`Erro ao carregar: ${e.message}`);
    } finally {
      setLoading(false);
    }
  }, [fazendaId, contaId, fazendaIds.join(","), podeAcessar]);

  useEffect(() => { carregar(); }, [carregar]);

  // ─── Helpers de intervalo ────────────────────────────────────
  function monthsInRange(from: string, to: string): string[] {
    const months: string[] = [];
    const [fy, fm] = from.split("-").map(Number);
    const [ty, tm] = to.split("-").map(Number);
    let y = fy, m = fm;
    while (y < ty || (y === ty && m <= tm)) {
      months.push(`${y}-${String(m).padStart(2, "0")}`);
      m++; if (m > 12) { m = 1; y++; }
    }
    return months;
  }

  // ─── Folha — abrir / criar ───────────────────────────────────
  // Linha de um funcionário numa folha nova (ou incluído numa folha já existente)
  function linhaNova(f: Funcionario, comp: string): FolhaFunc {
    const base = f.salario_base ?? 0;
    // Inclui adiantamentos sem competência_ref (null) — debitam na próxima folha
    const grat = premiacoes.filter(p => p.mes_referencia === comp && p.origem_tabela !== "funcionario_premiacoes" && !p.lancamento_id && p.funcionario_id === f.id).reduce((s, p) => s + p.valor, 0);
    const adi = adiantamentos.filter(a => (!a.competencia_ref || a.competencia_ref === comp) && a.status === "pendente" && a.funcionario_id === f.id)
      .reduce((s, a) => s + descontoNoSalario(a), 0);
    return recalc({
      ...pctsEncargos(f),
      funcionario_id: f.id,
      fazenda_id: f.fazenda_id,
      empresa_id: f.empresa_id ?? null,
      produtor_id: f.produtor_id ?? null,
      nome_funcionario: f.nome,
      cargo: f.funcao ?? "",
      salario_base: base,
      complemento_salarial: f.complemento_salarial ?? 0,
      gratificacao: grat,
      he_50_horas: 0, he_100_horas: 0, he_valor: 0, he_dsr: 0, _comp: comp,
      salario_bruto: base + grat,
      inss_trabalhador: 0,
      irrf: 0,
      adiantamento: adi,
      outros_descontos: 0, desc_outros_descontos: "",
      vale_transporte: f.vale_transporte ?? 0,
      vale_refeicao: f.vale_refeicao ?? 0,
      outros_beneficios: f.outros_beneficios ?? 0,
      inss_patronal: 0, fgts: 0,
    });
  }

  // opts.incluir: funcionários a acrescentar na folha aberta (aviso de quem ficou de fora);
  // opts.empregador / opts.comp: nova folha já com o empregador e a competência escolhidos
  async function abrirFolha(folha?: Folha, opts?: { incluir?: string[]; empregador?: string; comp?: string }) {
    if (!fazendaId) return;
    if (folha) {
      // Carregar itens existentes via API route (service_role — bypass RLS)
      const { data: { session } } = await supabase.auth.getSession();
      const tkn = session?.access_token ?? "";
      const res = await fetchFinanceiro("/api/folha/salvar", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${tkn}` },
        body: JSON.stringify({ operacao: "listar_funcionarios_folha", folha_id: folha.id }),
      }).then(r => r.json()).catch(() => ({ ok: false, data: [] }));
      const itens: any[] = res.data ?? [];
      const funcsCarregados = itens.map((i: any) => {
        const base: FolhaFunc = {
          ...i,
          salario_base: Math.round(((i.salario_bruto ?? 0) - (i.gratificacao ?? 0) - (i.he_valor ?? 0) - (i.he_dsr ?? 0)) * 100) / 100,
          // Rascunho segue o complemento do cadastro atual (folha criada antes do complemento ser cadastrado ficava
          // com R$ 0,00 — 27/11/2026, Warlles); folha fechada mantém o valor gravado na competência
          complemento_salarial: folha.status === "rascunho"
            ? Number(funcionarios.find(x => x.id === i.funcionario_id)?.complemento_salarial ?? i.complemento_salarial ?? 0)
            : i.complemento_salarial ?? 0,
          gratificacao: i.gratificacao ?? 0,
          he_50_horas: Number(i.he_50_horas ?? 0), he_100_horas: Number(i.he_100_horas ?? 0),
          he_valor: Number(i.he_valor ?? 0), he_dsr: Number(i.he_dsr ?? 0),
          _comp: folha.competencia,
          // Cadastro zerado: INSS/IRRF digitados à mão na folha (só a marca; os valores gravados não mudam)
          sem_impostos: (() => { const c = funcionarios.find(x => x.id === i.funcionario_id); return c ? pctsEncargos(c).sem_impostos : false; })(),
        };
        // Folhas gravadas preservam os valores da competência. O cadastro atual só
        // preenche folhas novas; ajustes retroativos precisam ser feitos explicitamente.
        return base;
      });
      // Funcionários do mesmo empregador que ficaram de fora: entram marcados; na folha fechada, o Reprocessar cria o título
      const incluidos = (opts?.incluir ?? [])
        .filter(id => !funcsCarregados.some(x => x.funcionario_id === id))
        .map(id => funcionarios.find(f => f.id === id)).filter((f): f is Funcionario => !!f)
        .map(f => linhaNova(f, folha.competencia));
      funcsCarregados.push(...incluidos);
      if (incluidos.length) setMsg(`${incluidos.map(f => f.nome_funcionario).join(", ")} incluído(s) nesta folha. ${folha.status === "fechado" ? "Clique em ⟳ Reprocessar Folha para gerar o título no Contas a Pagar." : "Clique em Salvar Folha."}`);
      setFolhaEdit({ ...folha, funcionarios: funcsCarregados });
      setSelecionados(new Set(funcsCarregados.map((_, i) => i)));
      dataPgtoManual.current = true;
      setDataPgto(folha.data_vencimento ?? vencimentoSalario(folha.competencia, diaPagamentoPadrao()));
      // Folha fechada: data de pagamento prevista = vencimento real do CP de salário de cada funcionário
      const cpIds = funcsCarregados.map(f => f.cp_lancamento_id).filter(Boolean) as string[];
      if (cpIds.length) {
        const { data: lancs } = await supabase.from("lancamentos").select("id, data_vencimento").in("id", cpIds);
        setVencCp(Object.fromEntries((lancs ?? []).map(l => [l.id as string, l.data_vencimento as string])));
        const { data: partes } = await supabase.from("lancamentos").select("id, titulo_origem_id, valor, valor_pago, status, natureza, data_baixa, lote_id, conciliado")
          .or(`id.in.(${cpIds.join(",")}),titulo_origem_id.in.(${cpIds.join(",")})`).neq("status", "cancelado");
        const sit: Record<string, { valor: number; pago: number; previsao: boolean; ultimaBaixa: string | null; travado: boolean }> = {};
        for (const t of (partes ?? []) as { id: string; titulo_origem_id: string | null; valor: number; valor_pago: number | null; status: string; natureza: string | null; data_baixa: string | null; lote_id: string | null; conciliado: boolean | null }[]) {
          const chave = cpIds.includes(t.id) ? t.id : t.titulo_origem_id;
          if (!chave) continue;
          const atual = sit[chave] ?? { valor: 0, pago: 0, previsao: false, ultimaBaixa: null, travado: false };
          const pago = t.status === "baixado" ? Number(t.valor_pago ?? t.valor) : Number(t.valor_pago ?? 0);
          // Salário já movimentado (pago, parcial, em borderô ou conciliado) não pode mais ser alterado pela folha
          const travado = pago > 0 || !!t.lote_id || !!t.conciliado || t.status === "baixado" || t.status === "parcial";
          sit[chave] = { valor: atual.valor + Number(t.valor), pago: atual.pago + pago, previsao: atual.previsao || t.natureza === "previsao",
            ultimaBaixa: t.data_baixa && (!atual.ultimaBaixa || t.data_baixa > atual.ultimaBaixa) ? t.data_baixa : atual.ultimaBaixa,
            travado: atual.travado || travado };
        }
        setSituacaoCp(sit);
      } else { setVencCp({}); setSituacaoCp({}); }
    } else {
      setVencCp({}); setSituacaoCp({});
      dataPgtoManual.current = false;
      // Nova folha — pré-preenche com os funcionários ativos; só os do empregador escolhido vêm marcados
      const compNova = opts?.comp ?? fComp;
      const funcs: FolhaFunc[] = funcionarios.map(f => linhaNova(f, compNova));
      // Ordena por empregador (nulls por último) para agrupamento visual
      funcs.sort((a, b) => {
        const ea = a.empresa_id ?? "￿";
        const eb = b.empresa_id ?? "￿";
        if (ea !== eb) return ea.localeCompare(eb);
        return a.nome_funcionario.localeCompare(b.nome_funcionario);
      });
      setFolhaEdit({ competencia: compNova, status: "rascunho", funcionarios: funcs });
      // Achado 05/11/2026: a folha nova abria com todos os ~70 funcionários do cliente marcados e quem montava a folha de
      // um empregador desmarcava os outros um a um — o Cleiton (Muriana, Out/2026) ficou de fora assim. Agora se escolhe o
      // empregador e só os dele vêm marcados (com um empregador só, já vem escolhido).
      const chaves = [...new Set(funcs.map(f => chaveEmpregador(f)))];
      const emp = opts?.empregador ?? (chaves.length === 1 ? chaves[0] : "");
      setEmpNova(emp);
      setSelecionados(new Set(funcs.map((f, i) => (emp === "*" || (emp !== "" && chaveEmpregador(f) === emp)) ? i : -1).filter(i => i >= 0)));
      setModalCompDe(compNova);
      setModalCompAte(opts?.comp ?? fCompAte);
    }
    setAbaModal("funcionarios");
    setFuncExpand(new Set());
    setModalFolha(true);
  }

  // Uma folha por EMPREGADOR: empresa (PJ) ou, sem empresa, o produtor rural; fazenda = a da maioria dos funcionários
  function agruparPorEmpregador(funcs: FolhaFunc[]) {
    const grupos = new Map<string, { empresaId: string | null; produtorId: string | null; fazendaIdGrupo: string; itens: FolhaFunc[] }>();
    for (const f of funcs) {
      const fazendaIdGrupo = f.fazenda_id ?? fazendaId!;
      const empresaId  = f.empresa_id ?? null;
      // Folha de PJ continua uma por empresa (o produtor não separa a folha); sem empresa, uma por produtor
      const produtorChave = empresaId ? null : (f.produtor_id ?? null);
      // O mesmo CNPJ/CPF é o mesmo empregador, ainda que cadastrado como produtor e como empresa
      const key = chaveEmpregador(f) || `${empresaId ?? ""}|${produtorChave ?? ""}`;
      if (!grupos.has(key)) grupos.set(key, { empresaId, produtorId: produtorChave, fazendaIdGrupo, itens: [] });
      const g = grupos.get(key)!;
      g.itens.push(f);
      // Folha de PJ guarda o produtor vinculado dos funcionários (antes ficava vazio — achado 30/10/2026, Muriana)
      if (empresaId && !g.produtorId && f.produtor_id) g.produtorId = f.produtor_id;
    }
    // Fazenda da folha = a da maioria dos funcionários do grupo
    for (const g of grupos.values()) {
      const cont = new Map<string, number>();
      for (const it of g.itens) { const fz = it.fazenda_id ?? fazendaId!; cont.set(fz, (cont.get(fz) ?? 0) + 1); }
      g.fazendaIdGrupo = [...cont.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? g.fazendaIdGrupo;
    }
    return grupos;
  }

  async function salvarFolha() {
    if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Salvar folha)", perigo: false }))) return;
    if (!fazendaId) return;
    setSaving(true);
    try {
      let inativosIgnorados = 0;
      // Apenas os funcionários marcados
      const funcs = (folhaEdit.funcionarios ?? []).filter((_, i) => selecionados.has(i));
      if (funcs.length === 0) { setMsg(!folhaEdit.id && !empNova ? "Escolha o empregador da folha." : "Selecione ao menos um funcionário."); setSaving(false); return; }

      if (folhaEdit.id) {
        // Edição de folha existente — mantém empregador e fazenda originais
        // Folha de PJ sem produtor gravado (antigas): leva o produtor vinculado dos funcionários
        const produtorEdit = folhaEdit.empresa_id && !folhaEdit.produtor_id ? (funcs.find(f => f.produtor_id)?.produtor_id ?? null) : folhaEdit.produtor_id;
        const gruposSemVinculo = !folhaEdit.empresa_id && !folhaEdit.produtor_id ? [...agruparPorEmpregador(funcs).values()] : [];
        if (gruposSemVinculo.length && gruposSemVinculo.some(g => g.empresaId || g.produtorId)) {
          // Folha antiga gravada sem empregador ("Sem vínculo", antes da Seção 261) e com funcionários de mais de um
          // produtor: esta folha fica com o 1º empregador e os demais vão para a folha deles no mês (27/11/2026, Cleber)
          const [primeiro, ...demais] = gruposSemVinculo;
          await apiFolha({ operacao: "update_folha", id: folhaEdit.id, empresa_id: primeiro.empresaId, produtor_id: primeiro.produtorId });
          inativosIgnorados += await salvarFolhaMes(folhaEdit.competencia!, primeiro.itens, primeiro.empresaId, primeiro.produtorId, folhaEdit.fazenda_id);
          for (const g of demais)
            inativosIgnorados += await salvarFolhaMes(folhaEdit.competencia!, g.itens, g.empresaId, g.produtorId, g.fazendaIdGrupo, true);
          setMsg(demais.length ? `Folha salva e separada por empregador (${gruposSemVinculo.length} folhas no mês).` : "Folha salva.");
        } else {
          inativosIgnorados += await salvarFolhaMes(folhaEdit.competencia!, funcs, folhaEdit.empresa_id, produtorEdit, folhaEdit.fazenda_id);
          setMsg("Folha salva.");
        }
      } else {
        // Nova folha — uma por EMPREGADOR por mês: empresa (PJ) ou, sem empresa, o produtor rural. Produtores diferentes
        // (empresa_id nulo) NÃO caem na mesma folha (Seção 261). A fazenda do funcionário NÃO separa a folha: o
        // empregador é do cliente (achado 30/10/2026 — Muriana Out/2026 saiu em folhas separadas por ter funcionários
        // cadastrados em duas fazendas). A folha fica na fazenda da maioria dos funcionários.
        const grupos = agruparPorEmpregador(funcs);
        const meses = monthsInRange(modalCompDe, modalCompAte);
        for (const comp of meses) {
          for (const { empresaId, produtorId, fazendaIdGrupo, itens } of grupos.values()) {
            inativosIgnorados += await salvarFolhaMes(comp, itens, empresaId, produtorId, fazendaIdGrupo);
          }
        }
        setMsg(meses.length > 1 ? `Folha gerada em ${meses.length} meses.` : "Folha salva.");
      }
      if (inativosIgnorados) setMsg(p => p + " Funcionários inativados após a abertura da tela foram desconsiderados.");
      setModalFolha(false);
      carregar();
    } catch (e: any) {
      setMsg("Erro: " + e.message);
    } finally {
      setSaving(false);
    }
  }

  function diaPagamentoPadrao(): number {
    const ult = [...folhas].filter(f => f.data_vencimento).sort((a, b) => (b.competencia ?? "").localeCompare(a.competencia ?? ""))[0];
    const d = ult?.data_vencimento ? Number(ult.data_vencimento.slice(8, 10)) : 5;
    return d >= 1 && d <= 31 ? d : 5;
  }
  // Folha nova: acompanha a competência escolhida enquanto o usuário não digitar a data
  useEffect(() => {
    if (!modalFolha || folhaEdit.id || dataPgtoManual.current) return;
    setDataPgto(vencimentoSalario(modalCompDe, diaPagamentoPadrao()));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modalFolha, folhaEdit.id, modalCompDe, folhas]);

  async function decidirAusencia(comp: string, funcs: Funcionario[], acao: "confirmar_fora" | "reabrir") {
    setSalvandoRevisao(true); setErroRevisao("");
    try {
      const r = await apiFolha({ operacao: "decidir_divergencias", competencia: comp, acao, motivo: motivoAusencia,
        rows: funcs.map(f => ({ funcionario_id: f.id, assinatura: assinaturaAusencia(comp, f) })) });
      setDecisoesDivergencias(atual => [...atual, ...r.data]);
      setRevisaoAusencia(null); setMotivoAusencia("");
      setMsg(acao === "reabrir" ? "Análise reaberta na aba Divergências." : `Ausência confirmada para ${funcs.length} funcionário(s) em ${nomeMes(comp)}. A folha e o cadastro não foram alterados.`);
    } catch (e: unknown) {
      const texto = e instanceof Error ? e.message : "Não foi possível registrar a decisão.";
      if (acao === "reabrir") setMsg("Erro: " + texto); else setErroRevisao(texto);
    } finally { setSalvandoRevisao(false); }
  }

  async function apiFolha(body: Record<string, unknown>) {
    const { data: { session } } = await supabase.auth.getSession();
    const token = session?.access_token ?? "";
    const res = await fetchFinanceiro("/api/folha/salvar", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (!res.ok || json.error) throw new Error(json.error ?? "Erro na API de folha");
    return json;
  }

  async function salvarFolhaMes(comp: string, funcsTela: FolhaFunc[], empresaId?: string | null, produtorId?: string | null, fazendaIdGrupo?: string, somarNaExistente = false) {
    let funcs = funcsTela;
    const fazendaAlvo = fazendaIdGrupo ?? funcs[0]?.fazenda_id ?? fazendaId!;
    const totalBruto   = funcs.reduce((s, f) => s + f.salario_bruto, 0);
    const totalLiq     = funcs.reduce((s, f) => s + liquido(f), 0);
    const totalINSSPat = funcs.reduce((s, f) => s + f.inss_patronal, 0);
    const totalFGTS    = funcs.reduce((s, f) => s + f.fgts, 0);

    // Reutiliza o ID só quando editando a folha existente (mesmo mês, mesma
    // fazenda e mesmo empregador/produtor)
    let folhaId = (
      folhaEdit.id && comp === folhaEdit.competencia
      && (folhaEdit.fazenda_id ?? null) === (fazendaAlvo ?? null)
      && (folhaEdit.empresa_id ?? null) === (empresaId ?? null)
      && (folhaEdit.produtor_id ?? null) === (produtorId ?? null)
    ) ? folhaEdit.id : undefined;

    // Data de pagamento: a informada vale para a competência principal; nas demais (geração em vários meses)
    // repete o mesmo dia no mês seguinte à respectiva competência.
    const compBase = folhaEdit.id ? folhaEdit.competencia : modalCompDe;
    const diaPgto = Number(dataPgto.slice(8, 10)) || diaPagamentoPadrao();
    const data_vencimento = dataPgto && comp === compBase ? dataPgto : vencimentoSalario(comp, diaPgto);
    const dadosFolha = { valor_bruto: totalBruto, valor_liquido: totalLiq, inss_patronal: totalINSSPat, fgts_total: totalFGTS, obs: folhaEdit.obs, data_vencimento, gerar_encargos_cp: folhaEdit.gerar_encargos_cp !== false };

    if (!folhaId) {
      // Upsert via API route (service_role_key evita RLS 42501)
      const res = await apiFolha({
        operacao: "upsert_folha",
        fazenda_id: fazendaAlvo,
        empresa_id: empresaId ?? null,
        produtor_id: produtorId ?? null,
        competencia: comp,
        ...dadosFolha,
      });
      folhaId = res.id as string;
      if (!res.criou && folhaEdit.id && !somarNaExistente) {
        // Editando a folha (o empregador foi resolvido para outra folha do mesmo CNPJ): regrava os funcionários
        await apiFolha({ operacao: "delete_funcionarios", folha_id: folhaId });
      } else if (!res.criou) {
        // Nova folha de um empregador que já tem folha no mês: soma os funcionários novos aos que já estão nela.
        // Antes apagava a folha existente e gravava só os marcados — quem já estava nela sumia sem aviso.
        const ex = await apiFolha({ operacao: "listar_funcionarios_folha", folha_id: folhaId });
        const existentes = (ex.data ?? []) as FolhaFunc[];
        const ja = new Set(existentes.map(r => r.funcionario_id).filter(Boolean));
        funcs = funcs.filter(f => !f.funcionario_id || !ja.has(f.funcionario_id));
        const todos = [...existentes, ...funcs];
        await apiFolha({ operacao: "update_folha", id: folhaId, ...dadosFolha,
          valor_bruto: todos.reduce((s, f) => s + Number(f.salario_bruto ?? 0), 0),
          valor_liquido: todos.reduce((s, f) => s + liquido(f), 0),
          inss_patronal: todos.reduce((s, f) => s + Number(f.inss_patronal ?? 0), 0),
          fgts_total: todos.reduce((s, f) => s + Number(f.fgts ?? 0), 0) });
      }
      if (comp === folhaEdit.competencia && !somarNaExistente) setFolhaEdit(p => ({ ...p, id: folhaId, fazenda_id: fazendaAlvo, empresa_id: empresaId ?? null, produtor_id: produtorId ?? null }));
    } else {
      await apiFolha({ operacao: "update_folha", id: folhaId, ...dadosFolha });
      await apiFolha({ operacao: "delete_funcionarios", folha_id: folhaId });
    }

    if (funcs.length) {
      const rows = funcs.map(f => ({
        folha_id: folhaId,
        funcionario_id: f.funcionario_id ?? null,
        empresa_id: f.empresa_id ?? null,
        produtor_id: f.produtor_id ?? null,
        nome_funcionario: f.nome_funcionario,
        cargo: f.cargo,
        salario_bruto: f.salario_bruto,
        complemento_salarial: f.complemento_salarial ?? 0,
        gratificacao: f.gratificacao,
        ...camposHE(funcs, f),
        inss_trabalhador: f.inss_trabalhador,
        irrf: f.irrf,
        adiantamento: f.adiantamento,
        outros_descontos: f.outros_descontos,
        desc_outros_descontos: f.desc_outros_descontos,
        vale_transporte: f.vale_transporte,
        vale_refeicao: f.vale_refeicao,
        outros_beneficios: f.outros_beneficios,
        inss_patronal: f.inss_patronal,
        fgts: f.fgts,
      }));
      const res = await apiFolha({ operacao: "insert_funcionarios", rows });
      return Number(res.inativos_ignorados ?? 0);
    }
    return 0;
  }

  async function fecharFolhas(lista: Folha[]) {
    const folha = lista[0];
    // Verifica adiantamentos pendentes para esta competência que podem não estar na folha
    const adisPendentesComp = adiantamentos.filter(
      a => (!a.competencia_ref || a.competencia_ref === folha.competencia) && a.status === "pendente"
    );
    if (adisPendentesComp.length > 0) {
      const nomes = adisPendentesComp.map(a => `${a.funcionario_nome ?? "funcionário"} (${a.valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })})`).join(", ");
      const ok = confirm(
        `Há ${adisPendentesComp.length} adiantamento(s) pendente(s) para ${nomeMes(folha.competencia)}:\n\n${nomes}\n\nEles serão descontados automaticamente do salário líquido ao fechar a folha, exceto nos títulos cujo valor você editou no Contas a Pagar.\n\nFechar a folha?`
      );
      if (!ok) return;
    } else {
      if (!confirm(`Fechar a folha de ${nomeMes(folha.competencia)}? As previsões do Contas a Pagar viram títulos reais (vale o valor que estiver na previsão).`)) return;
    }
    setSaving(true);
    try {
      // Tudo via API route com service_role_key para evitar RLS 42501. Uma chamada por empregador do mês.
      for (const item of lista) {
        await apiFolha({
          operacao: "fechar_folha",
          id: item.id,
          fazenda_id: item.fazenda_id,
          empresa_id: item.empresa_id ?? null,
          competencia: item.competencia,
        });
      }
      setMsg("Folha fechada e CPs gerados.");
      carregar();
    } catch (e: any) {
      setMsg("Erro: " + e.message);
    } finally {
      setSaving(false);
    }
  }

  // ─── Adiantamento — salvar ────────────────────────────────────
  async function reabrirFolha() {
    if (!folhaEdit.id || !folhaEdit.competencia || !folhaEdit.fazenda_id) return;
    if (!confirm(
      `Reabrir a folha de ${nomeMes(folhaEdit.competencia)}?\n\n` +
      `Isso irá:\n• Excluir os CPs gerados (salários a pagar) e voltá-los a previsão\n` +
      `• Reverter adiantamentos de "Descontado" para "Pendente"\n` +
      `• Colocar a folha de volta em Rascunho para edição\n\n` +
      `Atenção: se algum CP já foi baixado em borderô, a operação será bloqueada.`
    )) return;
    setSaving(true);
    try {
      await apiFolha({
        operacao: "reabrir_folha",
        id: folhaEdit.id,
        fazenda_id: folhaEdit.fazenda_id,
        competencia: folhaEdit.competencia,
      });
      setFolhaEdit(p => ({ ...p, status: "rascunho" }));
      setMsg("Folha reaberta. Edite e feche novamente quando estiver pronto.");
      carregar();
    } catch (e: any) {
      setMsg("Erro: " + e.message);
    } finally {
      setSaving(false);
    }
  }

  // Linhas da folha como vão para o banco (mesmo formato do Salvar Folha)
  function linhasDaFolha(funcs: FolhaFunc[]) {
    return funcs.map(f => ({
      funcionario_id: f.funcionario_id ?? null, empresa_id: f.empresa_id ?? null, produtor_id: f.produtor_id ?? null,
      nome_funcionario: f.nome_funcionario, cargo: f.cargo, salario_bruto: f.salario_bruto,
      complemento_salarial: f.complemento_salarial ?? 0, gratificacao: f.gratificacao, ...camposHE(funcs, f),
      inss_trabalhador: f.inss_trabalhador, irrf: f.irrf, adiantamento: f.adiantamento,
      outros_descontos: f.outros_descontos, desc_outros_descontos: f.desc_outros_descontos,
      vale_transporte: f.vale_transporte, vale_refeicao: f.vale_refeicao, outros_beneficios: f.outros_beneficios,
      inss_patronal: f.inss_patronal, fgts: f.fgts,
    }));
  }

  // ⟳ Reprocessar Folha (folha fechada): 1º mostra a prévia do que muda no CP; 2º grava, com os descontos informados
  async function reprocessarFolha(simular: boolean) {
    if (!folhaEdit.id) return;
    const funcs = (folhaEdit.funcionarios ?? []).filter((_, i) => selecionados.has(i));
    setSaving(true); setRepErro("");
    try {
      const descontos = Object.entries(repDesc).map(([funcionario_id, d]) => ({
        funcionario_id, valor: parseFloat(d.valor.replace(/\./g, "").replace(",", ".")) || 0, competencia_ref: d.competencia, data: hojeLocal(),
      }));
      const r = await apiFolha({ operacao: "reprocessar_folha", id: folhaEdit.id, rows: linhasDaFolha(funcs), dadosFolha: { obs: folhaEdit.obs }, simular, descontos });
      if (simular) {
        const plano = r.plano as ItemRep[];
        setRepPlano(plano); setRepAdiNovos(Number(r.adiantamentos_novos ?? 0));
        const prox = (() => { const [a, m] = (folhaEdit.competencia ?? "").split("-").map(Number); return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`; })();
        setRepDesc(Object.fromEntries(plano.filter(p => p.tipo === "desconto" && p.funcionario_id).map(p => [String(p.funcionario_id), { valor: (p.diferenca ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 }), competencia: prox }])));
      } else {
        setRepPlano(null); setRepDesc({});
        setMsg(`Folha reprocessada: ${r.alterados ?? 0} alteração(ões) no Contas a Pagar.`);
        setModalFolha(false);
        carregar();
      }
    } catch (e: any) {
      if (simular) setMsg("Erro: " + e.message); else setRepErro(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function excluirMes(lista: Folha[]) {
    const fechadas = lista.filter(f => f.status === "fechado").length;
    const aviso = `Excluir a folha de ${nomeMes(lista[0].competencia)}, com ${lista.length} empregadores?`
      + (fechadas ? `\n\n${fechadas} já fechada(s): isso exclui os CPs gerados e reverte os adiantamentos descontados. Se algum CP já foi baixado, a exclusão é bloqueada.` : "\n\nAs previsões no Contas a Pagar e no fluxo de caixa serão apagadas.");
    if (!confirm(aviso)) return;
    setSaving(true);
    try {
      for (const f of lista) await apiFolha({ operacao: "delete_folha", id: f.id, fazenda_id: f.fazenda_id, competencia: f.competencia });
      setMsg("Folha excluída.");
    } catch (e: unknown) {
      setMsg("Erro: " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setSaving(false);
      carregar();
    }
  }

  async function excluirFolha(alvo: Partial<Folha> = folhaEdit) {
    if (!alvo.id || !alvo.competencia) return;
    const fechada = alvo.status === "fechado";
    const mesLabel = nomeMes(alvo.competencia);
    const aviso = fechada
      ? `Excluir a folha de ${mesLabel}?\n\nEsta folha está fechada — isso vai:\n• Excluir os CPs gerados (salário de cada funcionário, FGTS e INSS Patronal)\n• Reverter adiantamentos de "Descontado" para "Pendente"\n• Apagar a folha e todos os funcionários dela\n\nAtenção: se algum CP já foi baixado em borderô, a exclusão será bloqueada — estorne o borderô primeiro.`
      : `Excluir a folha de ${mesLabel} (rascunho)?\n\nA folha, todos os funcionários dela e as previsões lançadas no Contas a Pagar / fluxo de caixa serão apagados.`;
    if (!confirm(aviso)) return;
    setSaving(true);
    try {
      await apiFolha({
        operacao: "delete_folha",
        id: alvo.id,
        fazenda_id: alvo.fazenda_id,
        competencia: alvo.competencia,
      });
      setModalFolha(false);
      setMsg("Folha excluída.");
      carregar();
    } catch (e: any) {
      setMsg("Erro: " + e.message);
    } finally {
      setSaving(false);
    }
  }

  // Gratificação lançada x já adiantada, para o funcionário/competência do modal de adiantamento
  const adiGratInfo = (() => {
    const fid = adiEdit.funcionario_id, comp = adiEdit.competencia_ref;
    if (adiEdit.tipo !== "gratificacao" || !fid || !comp) return { lancada: 0, adiantado: 0, disponivel: 0 };
    const lancada = premiacoes.filter(p => p.funcionario_id === fid && String(p.mes_referencia).slice(0, 7) === comp).reduce((s, p) => s + p.valor, 0);
    const adiantado = adiantamentos.filter(a => a.tipo === "gratificacao" && a.funcionario_id === fid && a.competencia_ref === comp && a.status !== "cancelado" && a.id !== adiEdit.id).reduce((s, a) => s + a.valor, 0);
    return { lancada, adiantado, disponivel: Math.max(0, Math.round((lancada - adiantado) * 100) / 100) };
  })();

  async function salvarAdiantamento() {
    if (adiEmEnvio.current) return;
    adiEmEnvio.current = true;
    try {
      if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Salvar adiantamento)", perigo: false }))) return;
      if (!fazendaId || !adiEdit.funcionario_id || !adiEdit.valor || !adiEdit.data) {
        setMsg("Preencha funcionário, data e valor."); return;
      }
      if (adiEdit.tipo === "decimo_terceiro" && !anoDaCompetencia13(adiEdit.competencia_ref)) {
        setMsg("Adiantamento do 13º: informe o ano do 13º."); return;
      }
      if (adiEdit.tipo === "gratificacao") {
        if (!adiEdit.competencia_ref) { setMsg("Adiantamento de gratificação: informe a competência da gratificação."); return; }
        if (adiGratInfo.lancada <= 0) { setMsg("Não há gratificação lançada para este funcionário nessa competência. Lance antes em Cadastros, Funcionários, aba Premiações."); return; }
        if ((adiEdit.valor ?? 0) > adiGratInfo.disponivel + 0.005) {
          setMsg(`O valor excede a gratificação disponível (${moeda(adiGratInfo.disponivel)}). O excedente deve ser lançado manualmente como empréstimo a terceiros.`); return;
        }
      }
      setSaving(true);
      const funcionario_nome = funcionarios.find(f => f.id === adiEdit.funcionario_id)?.nome ?? "";
      if (adiEdit.id) {
        await apiFolha({ operacao: "editar_adiantamento", tipo: adiEdit.tipo ?? "salario", id: adiEdit.id,
          funcionario_id: adiEdit.funcionario_id, data: adiEdit.data, valor: adiEdit.valor,
          competencia_ref: adiEdit.competencia_ref || null, descricao: adiEdit.descricao || null, funcionario_nome });
        setMsg("Adiantamento atualizado.");
        carregar();
      } else {
        const dados = { fazenda_id: fazendaId, funcionario_id: adiEdit.funcionario_id, data: adiEdit.data,
          valor: adiEdit.valor, competencia_ref: adiEdit.competencia_ref || null, descricao: adiEdit.descricao || null,
          tipo: adiEdit.tipo === "gratificacao" || adiEdit.tipo === "decimo_terceiro" ? adiEdit.tipo : "salario" as const, conta_bancaria: null };
        adiRequisicao.current = requisicaoAdiantamento(adiRequisicao.current, dados);
        const r = await apiFolha({ operacao: "salvar_adiantamento", ...dados, requisicao_id: adiRequisicao.current.id }) as {
          adiantamento: Adiantamento;
          folhas_atualizadas: { id: string; valor_liquido: number }[];
          linhas_atualizadas: { id: string; folha_id: string; adiantamento: number; cp_lancamento_id: string | null }[];
        };
        // O CP do adiantamento nasce em aberto (baixa normal depois). Atualiza somente o movimento e os resumos afetados.
        setAdiantamentos(antes => [r.adiantamento, ...antes.filter(a => a.id !== r.adiantamento.id)]
          .sort((a, b) => b.data.localeCompare(a.data)));
        setFolhas(antes => antes.map(f => ({ ...f, ...r.folhas_atualizadas?.find(x => x.id === f.id) })));
        setFolhaEdit(antes => ({ ...antes, funcionarios: antes.funcionarios.map(it => {
          const atualizada = r.linhas_atualizadas?.find(x => x.id === it.id && x.folha_id === antes.id);
          return atualizada ? { ...it, adiantamento: atualizada.adiantamento,
            cp_lancamento_id: atualizada.cp_lancamento_id ?? undefined } : it;
        }) }));
        adiRequisicao.current = null;
        setMsg("Adiantamento registrado. O título entrou em aberto no Contas a Pagar: dê a baixa quando pagar, ou use-o como pagamento de outra conta.");
      }
      setModalAdi(false);
      setAdiEdit({});
    } catch (e: any) {
      setMsg("Erro: " + e.message);
    } finally {
      adiEmEnvio.current = false;
      setSaving(false);
    }
  }

  async function cancelarAdiantamento(id: string) {
    if (!confirm("Cancelar este adiantamento?")) return;
    try {
      await apiFolha({ operacao: "cancelar_adiantamento", id });
      carregar();
    } catch (e: any) {
      setMsg("Erro: " + e.message);
    }
  }

  // ─── Premiação — salvar ───────────────────────────────────────
  function abrirCorrecaoAdi(a: Adiantamento) {
    setCorrAdi({ id: a.id, tipo: a.tipo, funcionario_id: a.funcionario_id, data: a.data, valor: a.valor.toFixed(2).replace(".", ","), competencia_ref: String(a.competencia_ref ?? compAtual()).slice(0, 7), descricao: a.descricao ?? "", motivo: "", vencimento: hojeLocal(), competencia_desconto: compAtual() });
    setCorrPlano(null); setCorrErro("");
  }
  async function enviarCorrecaoAdi(simular: boolean) {
    if (!corrAdi) return;
    setSaving(true); setCorrErro("");
    try {
      const res = await apiFolha({
        operacao: "corrigir_adiantamento", simular, id: corrAdi.id, funcionario_id: corrAdi.funcionario_id, data: corrAdi.data,
        valor: parseFloat(corrAdi.valor.replace(/\./g, "").replace(",", ".")) || 0, competencia_ref: corrAdi.competencia_ref,
        descricao: corrAdi.descricao, motivo: corrAdi.motivo, vencimento_diferenca: corrAdi.vencimento, competencia_desconto: corrAdi.competencia_desconto,
      });
      if (simular) { setCorrPlano(res.plano as PlanoCorrecao[]); return; }
      setCorrAdi(null); setCorrPlano(null);
      setMsg("Adiantamento corrigido.");
      await carregar();
    } catch (e: unknown) {
      setCorrErro(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  async function salvarPremiacao() {
    if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Salvar premiacao)", perigo: false }))) return;
    if (!fazendaId || !premEdit.funcionario_id || !premEdit.valor || !premEdit.descricao || !premEdit.mes_referencia) {
      setMsg("Preencha todos os campos obrigatórios."); return;
    }
    setSaving(true);
    try {
      if (premEdit.id) {
        // Edição de gratificação existente
        await apiFolha({
          operacao: "editar_premiacao",
          id: premEdit.id,
          funcionario_id: premEdit.funcionario_id,
          mes_referencia: premEdit.mes_referencia,
          data_pagamento: premEdit.data_pagamento || null,
          descricao: premEdit.descricao,
          valor: premEdit.valor,
        });
        setMsg("Gratificação atualizada.");
      } else {
        await apiFolha({
          operacao: "salvar_premiacao",
          fazenda_id: fazendaId,
          funcionario_id: premEdit.funcionario_id,
          mes_referencia: premEdit.mes_referencia,
          data_pagamento: premEdit.data_pagamento || null,
          descricao: premEdit.descricao,
          valor: premEdit.valor,
        });
        setMsg("Gratificação registrada no Contas a Pagar.");
      }
      setModalPrem(false);
      setPremEdit({});
      carregar();
    } catch (e: any) {
      setMsg("Erro: " + e.message);
    } finally {
      setSaving(false);
    }
  }

  async function lancarPremiacaoCp(id: string) {
    if (!(await confirmarAcao({ titulo: "Lançar gratificação no CP", mensagem: "Gerar o título separado desta gratificação no Contas a Pagar?", perigo: false }))) return;
    setSaving(true);
    try {
      await apiFolha({ operacao: "lancar_premiacao_cp", id });
      setMsg("Gratificação lançada no Contas a Pagar.");
      await carregar();
    } catch (e: unknown) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setSaving(false); }
  }

  async function excluirPremiacao(id: string) {
    if (!confirm("Excluir esta gratificação?")) return;
    try {
      await apiFolha({ operacao: "excluir_premiacao", id });
      carregar();
    } catch (e: any) {
      setMsg("Erro: " + e.message);
    }
  }

  // ─── Campos editáveis na folha ────────────────────────────────
  async function replicarFolha() {
    if (!repFolha || !fazendaId) return;
    setSaving(true);
    try {
      const res = await apiFolha({ operacao: "listar_funcionarios_folha", folha_id: repFolha.id });
      const funcsBase = (res.data ?? []) as FolhaFunc[];
      const [ano, mes] = repFolha.competencia.split("-").map(Number);
      const criadas: string[] = [];
      for (let i = 1; i <= repNMeses; i++) {
        const dt = new Date(ano, mes - 1 + i, 1);
        const novaComp = `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,"0")}`;
        if (folhas.some(f => f.competencia === novaComp && chaveEmpregador(f) === chaveEmpregador(repFolha))) { criadas.push(`${nomeMes(novaComp)} (já existe — preservada)`); continue; }
        const funcs = funcsBase.filter(f => funcionarios.some(c => c.id === f.funcionario_id)).map(f => {
          const cadastro = funcionarios.find(c => c.id === f.funcionario_id)!;
          const base = Number(f.salario_bruto ?? 0) - Number(f.gratificacao ?? 0) - Number(f.he_valor ?? 0) - Number(f.he_dsr ?? 0);
          return recalc({ ...f, ...pctsEncargos(cadastro), salario_base: base, _comp: novaComp,
            gratificacao: repCopiarVariaveis ? Number(f.gratificacao ?? 0) : 0,
            he_50_horas: repCopiarVariaveis ? Number(f.he_50_horas ?? 0) : 0, he_100_horas: repCopiarVariaveis ? Number(f.he_100_horas ?? 0) : 0,
            he_valor: repCopiarVariaveis ? Number(f.he_valor ?? 0) : 0, he_dsr: repCopiarVariaveis ? Number(f.he_dsr ?? 0) : 0,
            adiantamento: 0, outros_descontos: 0, desc_outros_descontos: "" });
        });
        if (!funcs.length) { criadas.push(`${nomeMes(novaComp)} (sem funcionários ativos)`); continue; }
        const novaRes = await apiFolha({ operacao: "upsert_folha", somente_criar: true,
          fazenda_id: repFolha.fazenda_id, empresa_id: repFolha.empresa_id ?? null, produtor_id: repFolha.produtor_id ?? null, competencia: novaComp,
          gerar_encargos_cp: repFolha.gerar_encargos_cp !== false,
          data_vencimento: vencimentoSalario(novaComp, Number(repFolha.data_vencimento?.slice(8,10)) || diaPagamentoPadrao()),
          valor_bruto: funcs.reduce((s,f)=>s+f.salario_bruto,0), valor_liquido: funcs.reduce((s,f)=>s+liquido(f),0),
          inss_patronal: funcs.reduce((s,f)=>s+f.inss_patronal,0), fgts_total: funcs.reduce((s,f)=>s+f.fgts,0) });
        if (!novaRes.criou) { criadas.push(`${nomeMes(novaComp)} (já existe — preservada)`); continue; }
        await apiFolha({ operacao: "insert_funcionarios", rows: linhasDaFolha(funcs).map(f => ({ ...f, folha_id: novaRes.id })) });
        criadas.push(nomeMes(novaComp));
      }
      setMsg(`Replicado para: ${criadas.join(", ")}.`);
      setModalRep(false); carregar();
    } catch (e: any) { setMsg("Erro: " + e.message); }
    finally { setSaving(false); }
  }

  // Exportar a folha aberta para XLSX: todos os proventos, descontos (INSS, IRRF, adiantamentos, outros descontos com o
  // motivo), benefícios, líquido e encargos do empregador, uma linha por funcionário + total

  // Situação do salário no Contas a Pagar (tela e XLSX)
  function situacaoPgto(f: FolhaFunc): { txt: string; cor: string; bg: string } | null {
    const sc = f.cp_lancamento_id ? situacaoCp[f.cp_lancamento_id] : undefined;
    if (!sc) return null;
    const aberto = Math.max(0, Math.round((sc.valor - sc.pago) * 100) / 100);
    return sc.previsao ? { txt: "Previsão", cor: "#555", bg: "#EEF0F4" }
      : aberto <= 0.005 ? { txt: `Pago${sc.ultimaBaixa ? ` ${dataFmt(sc.ultimaBaixa)}` : ""}`, cor: "#166534", bg: "#DCFCE7" }
      : sc.pago > 0 ? { txt: `Parcial · falta ${moeda(aberto)}`, cor: "#7A5200", bg: "#FBF3E0" }
      : { txt: "Aberto no CP", cor: "#B91C1C", bg: "#FEF2F2" };
  }
  async function exportarFolhaXlsx() {
    const funcs = folhaEdit.funcionarios ?? [];
    if (!funcs.length) return;
    // xlsx-js-style: mesma API do xlsx, mas grava estilo (cabeçalho formatado, R$ e milhar nos números)
    const XLSX = await import("xlsx-js-style");
    const empregador = (f: FolhaFunc) => f.empresa_id ? (empresasMap[f.empresa_id] ?? "Empresa") : f.produtor_id ? (produtoresMap[f.produtor_id] ?? "Produtor") : "Sem vínculo";
    const linha = (f: FolhaFunc) => ({
      "Empregador": empregador(f), "Funcionário": f.nome_funcionario, "Cargo": f.cargo ?? "",
      "Salário Base": f.salario_base, "Gratificação": f.gratificacao,
      "HE 50% (h)": f.he_50_horas ?? 0, "HE 100% (h)": f.he_100_horas ?? 0, "Horas Extras (R$)": f.he_valor ?? 0, "DSR s/ HE (R$)": f.he_dsr ?? 0,
      "Bruto": f.salario_bruto, "INSS": f.inss_trabalhador, "IRRF": f.irrf, "Adiantamentos": f.adiantamento,
      "Outros Descontos": f.outros_descontos, "Motivo dos Descontos": f.desc_outros_descontos ?? "",
      "Total Descontos": Math.round((f.inss_trabalhador + f.irrf + f.adiantamento + f.outros_descontos) * 100) / 100,
      "Complemento": f.complemento_salarial ?? 0, "Vale Transporte": f.vale_transporte, "Vale Refeição": f.vale_refeicao, "Outros Benefícios": f.outros_beneficios,
      "Salário Líquido": liquido(f), "INSS Patronal": f.inss_patronal, "FGTS": f.fgts,
      "Pagamento (venc.)": dataFmt((f.cp_lancamento_id && vencCp[f.cp_lancamento_id]) || (folhaEdit.competencia ? (dataPgto || vencimentoSalario(folhaEdit.competencia)) : undefined)),
      "Situação no CP": situacaoPgto(f)?.txt ?? (folhaEdit.status === "rascunho" ? "Rascunho (CP ainda não gerado)" : "Sem título no CP"),
    });
    const linhas = funcs.map(linha);
    const numericas = Object.keys(linhas[0]).filter(k => typeof (linhas[0] as Record<string, unknown>)[k] === "number");
    const total: Record<string, string | number> = { "Empregador": "TOTAL", "Funcionário": `${funcs.length} funcionário(s)` };
    for (const k of numericas) total[k] = Math.round(linhas.reduce((t, l) => t + Number((l as Record<string, unknown>)[k] ?? 0), 0) * 100) / 100;
    const ws = planilhaFormatada(XLSX, [...linhas, total], { horas: ["HE 50% (h)", "HE 100% (h)"], totalNaUltima: true });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Folha");
    const tipo = `FOLHA ${nomeMes(folhaEdit.competencia ?? "")}${folhaEdit.empresa_id ? ` ${empresasMap[folhaEdit.empresa_id] ?? ""}` : folhaEdit.produtor_id ? ` ${produtoresMap[folhaEdit.produtor_id] ?? ""}` : ""}`;
    XLSX.writeFile(wb, `${nomeRelatorio(tipo, clienteRelatorio)}.xlsx`);
  }

  function setFuncField(idx: number, field: keyof FolhaFunc, val: number | string) {
    setFolhaEdit(prev => {
      const funcs = [...prev.funcionarios];
      const f = { ...funcs[idx], [field]: val };
      funcs[idx] = (field === "salario_base" || field === "gratificacao" || field === "he_50_horas" || field === "he_100_horas") ? recalc({ ...f, _comp: f._comp ?? prev.competencia }) : f;
      return { ...prev, funcionarios: funcs };
    });
  }
  function toggleExpand(idx: number) {
    setFuncExpand(prev => {
      const s = new Set(prev);
      s.has(idx) ? s.delete(idx) : s.add(idx);
      return s;
    });
  }

  // ─── Derived ─────────────────────────────────────────────────
  const nomeEmpregador = (v: { empresa_id?: string | null; produtor_id?: string | null }) =>
    (v.empresa_id && empresasMap[v.empresa_id]) || (v.produtor_id && produtoresMap[v.produtor_id]) || "Sem empregador";
  // Nova folha: empregadores dos funcionários (pelo CNPJ/CPF) e quais linhas aparecem
  const gruposNova = !folhaEdit.id ? Array.from((folhaEdit.funcionarios ?? []).reduce((m, f) => {
    const ch = chaveEmpregador(f);
    const g = m.get(ch) ?? { chave: ch, nome: nomeEmpregador(f), n: 0 };
    g.n++; m.set(ch, g); return m;
  }, new Map<string, { chave: string; nome: string; n: number }>()).values()).sort((a, b) => a.nome.localeCompare(b.nome)) : [];
  const linhaVisivel = (f: FolhaFunc) => !!folhaEdit.id || empNova === "*" || (empNova !== "" && chaveEmpregador(f) === empNova);
  const idxVisiveis = (folhaEdit.funcionarios ?? []).map((f, i) => linhaVisivel(f) ? i : -1).filter(i => i >= 0);
  // Um empregador só (já no título da folha): a coluna Empregador some e sobra espaço para as demais (25/11/2026)
  const colEmpregador = new Set(idxVisiveis.map(i => chaveEmpregador(folhaEdit.funcionarios[i]))).size > 1;
  function escolherEmpregadorNova(ch: string) {
    setEmpNova(ch);
    setSelecionados(new Set((folhaEdit.funcionarios ?? []).map((f, i) => (ch === "*" || (ch !== "" && chaveEmpregador(f) === ch)) ? i : -1).filter(i => i >= 0)));
  }
  // Folha aberta: funcionários ativos do mesmo empregador que não estão nela
  const candidatosIncluir = folhaEdit.id ? funcionarios.filter(f =>
    chaveEmpregador(f) === chaveEmpregador(folhaEdit) && !(folhaEdit.funcionarios ?? []).some(x => x.funcionario_id === f.id)) : [];
  function incluirNaFolha(id: string) {
    const f = funcionarios.find(x => x.id === id);
    if (!f || !folhaEdit.competencia) return;
    const n = (folhaEdit.funcionarios ?? []).length;
    setFolhaEdit(p => ({ ...p, funcionarios: [...(p.funcionarios ?? []), linhaNova(f, p.competencia!)] }));
    setSelecionados(prev => new Set([...prev, n]));
    setMsg(`${f.nome} incluído. ${folhaEdit.status === "fechado" ? "Clique em ⟳ Reprocessar Folha para gerar o título no Contas a Pagar." : "Clique em Salvar Folha."}`);
  }

  const empregadoresFiltro = [...new Map([...folhas, ...funcionarios].map(f => [chaveEmpregador(f), nomeEmpregador(f)])).entries()].filter(([id]) => !!id).sort((a,b) => a[1].localeCompare(b[1]));
  const folhasFiltradas   = folhas.filter(f => f.competencia >= fComp && f.competencia <= fCompAte && (!fEmpregador || chaveEmpregador(f) === fEmpregador));
  const folhasForaPeriodo = folhas.filter(f => (!fEmpregador || chaveEmpregador(f) === fEmpregador) && (f.competencia < fComp || f.competencia > fCompAte));
  const divergenciasFolha = [...new Set(folhasFiltradas.map(f => f.competencia))].sort().map(comp => {
    const doMes = folhas.filter(f => f.competencia === comp);
    const naMes = new Set(doMes.flatMap(f => f.funcionario_ids ?? []));
    const naAnterior = new Set(folhas.filter(f => f.competencia === mesAnterior(comp)).flatMap(f => f.funcionario_ids ?? []));
    const fora = (funcionariosSemFolha(comp, funcionarios, naMes, naAnterior) as Funcionario[])
      .filter(f => !fEmpregador || chaveEmpregador(f) === fEmpregador);
    const porEmp = new Map<string, { funcionario: Funcionario; confirmacao?: DecisaoDivergencia }[]>();
    for (const funcionario of fora) {
      const ch = chaveEmpregador(funcionario);
      porEmp.set(ch, [...(porEmp.get(ch) ?? []), { funcionario, confirmacao: confirmacaoAusencia(comp, funcionario, decisoesDivergencias) }]);
    }
    return { comp, doMes, porEmp };
  }).filter(d => d.porEmp.size);
  const pendenciasFolha = divergenciasFolha.reduce((s, d) => s + [...d.porEmp.values()].flat().filter(f => !f.confirmacao).length, 0);
  const confirmadasFolha = divergenciasFolha.reduce((s, d) => s + [...d.porEmp.values()].flat().filter(f => !!f.confirmacao).length, 0);
  // A folha aparece como UMA por mês. Por dentro segue uma por empregador: FGTS e INSS Patronal são recolhidos por
  // empregador, e cada folha gera os títulos de encargo dele. Empregadores do mês ficam a um clique, em "Abrir".
  const mesesFolha: [string, Folha[]][] = [];
  for (const f of folhasFiltradas) {
    const m = mesesFolha.find(([c]) => c === f.competencia);
    if (m) m[1].push(f); else mesesFolha.push([f.competencia, [f]]);
  }
  const linhaFolha = (f: Folha, sub: boolean) => (
                      <tr key={f.id}>
                        <td style={S.td}>{sub
                          ? <span style={{ paddingLeft:18, fontSize:12, color:"#666" }}>└ {nomeMes(f.competencia)}</span>
                          : <span style={{ fontWeight:700, color:"#0B2D50" }}>{nomeMes(f.competencia)}</span>}</td>
                        <td style={S.td}>
                          {f.empresa_nome
                            ? <>
                                <span style={{ fontSize:12, fontWeight:600, color:"#1A4870", background:"#D5E8F5", borderRadius:4, padding:"2px 8px" }}>{f.empresa_nome}</span>
                                {f.produtor_nome && <div style={{ marginTop:3 }}><span style={{ fontSize:11, fontWeight:600, color:"#166534", background:"#DCFCE7", borderRadius:4, padding:"1px 6px" }}>{f.produtor_nome}</span></div>}
                              </>
                            : f.produtor_nome
                            ? <span style={{ fontSize:12, fontWeight:600, color:"#166534", background:"#DCFCE7", borderRadius:4, padding:"2px 8px" }}>{f.produtor_nome}</span>
                            : <span style={{ fontSize:11, color:"#888" }}>Sem vínculo</span>}
                        </td>
                        <td style={S.td}>{(f as any).num_funcionarios ?? "—"}</td>
                        <td style={{ ...S.td, fontWeight:700, color:"#0B2D50", fontVariantNumeric:"tabular-nums" }}>{moeda(f.valor_bruto)}</td>
                        <td style={{ ...S.td, fontWeight:700, color:"#16A34A", fontVariantNumeric:"tabular-nums" }}>{moeda(f.valor_liquido)}</td>
                        <td style={{ ...S.td, color:"#888", fontVariantNumeric:"tabular-nums" }}>{moeda(f.inss_patronal??0)}</td>
                        <td style={S.td}>
                          {(() => {
                            const pg = f.status === "fechado" ? rotuloPagamentoFolha(f.num_funcionarios ?? 0, f.num_pagos ?? 0) : null;
                            const cor = pg?.quitada ? ST_COLOR.pago : ST_COLOR[f.status];
                            return <span style={{ fontSize:11, fontWeight:700, color:cor, background:cor+"18", borderRadius:4, padding:"2px 8px" }}>{pg?.txt ?? ST_LABEL[f.status]}</span>;
                          })()}
                        </td>
                        <td style={{ ...S.td, whiteSpace:"nowrap" }}>
                          <OperationalButton data-arato-button="secondary" onClick={()=>abrirFolha(f)} style={{ ...S.btn("#F4F6FA","#1A4870"), marginRight:6, fontSize:12 }}>Abrir</OperationalButton>
                          {f.status === "rascunho" && (
                            <OperationalButton data-arato-button="secondary" onClick={()=>fecharFolhas([f])} style={{ ...S.btn("#C9921B"), fontSize:12 }} disabled={saving}>Fechar Folha</OperationalButton>
                          )}
                          <OperationalButton data-arato-button="secondary" onClick={()=>excluirFolha(f)} style={{ ...S.btn("#FEE2E2","#B91C1C"), border:"0.5px solid #F5B5B5", fontSize:12, marginLeft:6 }} disabled={saving}>Excluir</OperationalButton>
                        </td>
                      </tr>
  );
  const totalBrutoFolhaEdit   = folhaEdit.funcionarios?.reduce((s,f)=>s+f.salario_bruto,0)??0;
  const totalLiqFolhaEdit     = folhaEdit.funcionarios?.reduce((s,f)=>s+liquido(f),0)??0;
  const totalINSSPatFolhaEdit  = folhaEdit.funcionarios?.reduce((s,f)=>s+f.inss_patronal,0)??0;

  // ─── Render ───────────────────────────────────────────────────
  if (!podeAcessar("folha")) return <div style={S.page}><TopNav /><p role="alert" style={{ padding: 24 }}>Seu grupo não tem acesso à Folha de Pagamento.</p></div>;
  return (
    <div className={folhaStyles.page} data-folha-fluxo="original" data-folha-layout={novoLayout ? "novo" : "padrao"} data-arato-page="true" style={S.page}>
      <TopNav />
      <div style={S.body}>
        <header className={folhaStyles.heading} data-arato-page-heading="true">
          <div><p>FINANCEIRO</p><h1 data-arato-h1="true">Folha de Pagamento</h1>
            <span>Abra a folha do empregador para ajustar, salvar ou fechar todos os funcionários na mesma grade.</span></div>
        </header>

        {msg && (
          <div style={{ background: msg.startsWith("Erro") ? "#FEF2F2" : "#F0FDF4", border: `0.5px solid ${msg.startsWith("Erro") ? "#FECACA" : "#BBF7D0"}`, borderRadius: 6, padding: "10px 16px", marginBottom: 12, fontSize: 13, color: msg.startsWith("Erro") ? "#B91C1C" : "#166534" }}>
            {msg} <OperationalButton data-arato-button="icon" onClick={()=>setMsg("")} style={{ float:"right", background:"none", border:"none", cursor:"pointer", fontSize:15, lineHeight:1 }}>×</OperationalButton>
          </div>
        )}

        <nav className={folhaStyles.tabs} role="tablist" aria-label="Rotinas da folha de pagamento" data-arato-tabs="true">
          {([
            ["processamento", "Processamento"], ["adiantamentos", "Adiantamentos"],
            ["gratificacoes", "Gratificações"], ["decimo", "13º Salário"], ["rescisoes", "Rescisões"],
            ["divergencias", `Divergências${pendenciasFolha ? ` (${pendenciasFolha})` : ""}`], ["relatorios", "Relatórios"],
          ] as [Aba, string][]).map(([id, label]) => (
            <OperationalButton key={id} type="button" role="tab" id={`folha-tab-${id}`}
              aria-selected={aba === id} tabIndex={aba === id ? 0 : -1} onKeyDown={e => {
                if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
                e.preventDefault();
                const ids: Aba[] = ["processamento", "adiantamentos", "gratificacoes", "decimo", "rescisoes", "divergencias", "relatorios"];
                const index = e.key === "Home" ? 0 : e.key === "End" ? ids.length - 1 : (ids.indexOf(id) + (e.key === "ArrowRight" ? 1 : ids.length - 1)) % ids.length;
                setAba(ids[index]); document.getElementById(`folha-tab-${ids[index]}`)?.focus();
              }} aria-controls={`folha-painel-${id}`}
              data-arato-tab="true" data-arato-tab-active={aba === id} data-arato-button="toggle"
              onClick={() => setAba(id)}>{label}</OperationalButton>
          ))}
        </nav>
        <section role="tabpanel" id={`folha-painel-${aba}`} aria-labelledby={`folha-tab-${aba}`}>
        {/* ══════════════════ ABA 13º SALÁRIO ══════════════════ */}
        {aba === "decimo" && <DecimoTerceiro />}
        {aba === "rescisoes" && <Rescisoes />}
        {aba === "relatorios" && <RelatoriosFolha />}

        {(aba === "processamento" || aba === "divergencias") && (
            <OperationalFilters className={folhaStyles.filters} data-arato-filters="true" style={{ ...S.card, padding: "14px 20px", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <div style={{ display: "flex", alignItems: "flex-end", gap: 8, flexWrap: "wrap", maxWidth: "100%" }}>
                <div>
                  <label data-arato-label="true" style={S.label}>De</label>
                  <InputData type="month" aria-label="Competência inicial" value={fComp} onChange={e=>{ if (!e.target.value) return; setFComp(e.target.value); if (e.target.value > fCompAte) setFCompAte(e.target.value); }} style={{ ...S.inp, width: 140 }} />
                </div>
                <span style={{ fontSize: 12, color: "#888", marginBottom: 6 }}>até</span>
                <div>
                  <label data-arato-label="true" style={S.label}>Até</label>
                  <InputData type="month" aria-label="Competência final" min={fComp} value={fCompAte} onChange={e=>{ if (!e.target.value) return; setFCompAte(e.target.value); }} style={{ ...S.inp, width: 140 }} />
                </div>
                {fCompAte > fComp && (
                  <span style={{ fontSize: 11, color: "#C9921B", background: "#FBF3E0", borderRadius: 4, padding: "3px 8px", marginBottom: 4, fontWeight: 600 }}>
                    {monthsInRange(fComp, fCompAte).length} meses
                  </span>
                )}
              </div>
              <label className={folhaStyles.employerFilter}>Empregador
                <SelectField aria-label="Filtrar empregador" value={fEmpregador} onChange={e => setFEmpregador(e.target.value)} style={S.inp}>
                  <option value="">Todos os empregadores</option>
                  {empregadoresFiltro.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
                </SelectField>
              </label>
              <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
                <OperationalButton data-arato-button="primary" onClick={()=>abrirFolha(undefined, { empregador: fEmpregador || undefined })} style={S.btn("#1A4870")}>
                  {fCompAte > fComp ? `+ Gerar ${monthsInRange(fComp,fCompAte).length} Folhas` : "+ Nova Folha"}
                </OperationalButton>
              </div>
            </OperationalFilters>

        )}

        {aba === "divergencias" && (
          <div className={folhaStyles.divergences}>
            <header><h2>Conferência de divergências</h2>
              <p>Funcionários ativos que estavam na folha anterior ou foram admitidos recentemente, mas não constam na folha desta competência. Confira se precisam ser incluídos ou se a ausência é esperada.</p>
              <p>Confirmar a ausência registra o motivo somente para esse mês. Não altera o cadastro nem os valores da folha; a análise pode ser reaberta.</p>
            </header>
            <div className={folhaStyles.divergenceToolbar}>
              <strong>{pendenciasFolha} pendência(s) · {confirmadasFolha} ausência(s) confirmada(s)</strong>
              <label><input type="checkbox" checked={mostrarConfirmadas} onChange={e => setMostrarConfirmadas(e.target.checked)} /> Mostrar ausências confirmadas</label>
            </div>
            {erroDivergencias && <p role="alert">Não foi possível conferir as decisões anteriores: {erroDivergencias} <OperationalButton onClick={carregar} style={S.btn("#F4F6FA", "#1A4870")}>Tentar novamente</OperationalButton></p>}
            {!erroDivergencias && !decisoesDisponiveis && !loading && <p role="status">Para registrar as decisões, execute a Seção 422 do supabase_migrations.sql. Os avisos continuam disponíveis para consulta.</p>}
            {loading ? <p>Carregando divergências…</p> : (
              <>
                {pendenciasFolha === 0 && <p className={folhaStyles.divergenceEmpty}>Nenhuma ausência pendente de análise neste período.</p>}
                {divergenciasFolha.flatMap(d => [...d.porEmp.entries()].map(([ch, todos]) => {
                  const visiveis = todos.filter(f => mostrarConfirmadas || !f.confirmacao);
                  if (!visiveis.length) return null;
                  const pendentes = todos.filter(f => !f.confirmacao).map(f => f.funcionario);
                  const folhaEmp = d.doMes.find(f => chaveEmpregador(f) === ch);
                  return <details key={`${d.comp}:${ch}`} className={folhaStyles.divergenceGroup}>
                    <summary>{nomeMes(d.comp)} · {nomeEmpregador(todos[0].funcionario)} <span>{pendentes.length} pendente(s) · {todos.length - pendentes.length} confirmada(s)</span></summary>
                    {pendentes.length > 0 && <div className={folhaStyles.divergenceActions}>
                      {ch ? <OperationalButton onClick={() => folhaEmp ? abrirFolha(folhaEmp, { incluir: pendentes.map(f => f.id) }) : abrirFolha(undefined, { empregador: ch, comp: d.comp })} style={S.btn("#1A4870")}>{folhaEmp ? "Incluir pendentes na folha" : "Criar folha do empregador"}</OperationalButton> : <span>Informe o empregador no cadastro antes de gerar a folha.</span>}
                      <OperationalButton disabled={!decisoesDisponiveis || salvandoRevisao || !podeAcao("folha", "editar")} onClick={() => { setRevisaoAusencia({ comp: d.comp, funcs: pendentes }); setMotivoAusencia(""); setErroRevisao(""); }} style={S.btn("#F4F6FA", "#1A4870")}>Confirmar grupo fora neste mês</OperationalButton>
                    </div>}
                    <div className={folhaStyles.tableWrap}><OperationalGrid style={{ width: "100%", borderCollapse: "collapse" }}><thead><tr>{["Funcionário", "Situação", "Motivo / responsável", "Ações"].map(t => <th key={t} style={S.th}>{t}</th>)}</tr></thead><tbody>
                      {visiveis.map(({ funcionario: f, confirmacao }) => <tr key={f.id}>
                        <td style={S.td}>{f.nome}</td>
                        <td style={S.td}>{confirmacao ? "Ausência confirmada" : "Fora da folha · A conferir"}</td>
                        <td style={S.td}>{confirmacao ? <>{confirmacao.motivo}<small className={folhaStyles.decisionAuthor}>{confirmacao.usuario_nome} · {new Date(confirmacao.created_at).toLocaleString("pt-BR")}</small></> : "Ausência ainda não confirmada nesta competência."}</td>
                        <td style={S.td}>{confirmacao ? <OperationalButton disabled={salvandoRevisao || !podeAcao("folha", "editar")} onClick={() => decidirAusencia(d.comp, [f], "reabrir")} style={S.btn("#F4F6FA", "#1A4870")}>Reabrir análise</OperationalButton> : <OperationalButton disabled={!decisoesDisponiveis || salvandoRevisao || !podeAcao("folha", "editar")} onClick={() => { setRevisaoAusencia({ comp: d.comp, funcs: [f] }); setMotivoAusencia(""); setErroRevisao(""); }} style={S.btn("#F4F6FA", "#1A4870")}>Confirmar fora neste mês</OperationalButton>}</td>
                      </tr>)}
                    </tbody></OperationalGrid></div>
                  </details>;
                }))}
                {folhasForaPeriodo.length > 0 && <details className={folhaStyles.divergenceGroup}>
                  <summary>Folhas fora do período selecionado <span>Informativo · {new Set(folhasForaPeriodo.map(f => f.competencia)).size} competência(s)</span></summary>
                  <p>Essas folhas estão ocultas pelo filtro, sem indicar erro: {[...new Set(folhasForaPeriodo.map(f => f.competencia))].sort().map(nomeMes).join(", ")}.</p>
                  <OperationalButton style={S.btn("#F4F6FA", "#1A4870")} onClick={() => { const comps = folhas.filter(f => !fEmpregador || chaveEmpregador(f) === fEmpregador).map(f => f.competencia).sort(); if (comps.length) { setFComp(comps[0]); setFCompAte(comps[comps.length - 1]); setAba("processamento"); } }}>Ver todas as folhas</OperationalButton>
                </details>}
              </>
            )}
          </div>
        )}

        {/* ══════════════════ ABA PROCESSAMENTO ══════════════════ */}
        {aba === "processamento" && (
          <>
            {loading ? (
              <div style={{ textAlign:"center", padding:40, color:"#888" }}>Carregando...</div>
            ) : folhasFiltradas.length === 0 ? (
              <div data-arato-statistic="action" style={{ ...S.card, padding: 32, textAlign: "center", color: "#888" }}>
                <div style={{ fontSize: 32, marginBottom: 8 }}>📋</div>
                <div>Nenhuma folha para {fComp === fCompAte ? nomeMes(fComp) : `${nomeMes(fComp)} – ${nomeMes(fCompAte)}`}.</div>
                {folhasForaPeriodo.length > 0 && <div style={{ fontSize: 12, color: "#C9921B", marginTop: 4 }}>Ajuste o filtro acima para ver as folhas de outros meses.</div>}
                <OperationalButton data-arato-button="primary" onClick={()=>abrirFolha(undefined, { empregador: fEmpregador || undefined })} style={{ ...S.btn("#1A4870"), marginTop: 12 }}>Criar Folha</OperationalButton>
              </div>
            ) : (
              <div className={folhaStyles.tableWrap} style={S.card}>
                <OperationalGrid data-arato-grid="true" style={{ width:"100%", borderCollapse:"collapse" }}>
                  <thead>
                    <tr>
                      {["Competência","Empregador","Funcionários","Bruto Total","Líquido Total","Encargos Patronais","Status",""].map(h=>(
                        <th key={h} style={S.th}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {mesesFolha.flatMap(([comp, lista]) => {
                      if (lista.length === 1) return [linhaFolha(lista[0], false)];
                      const aberto = mesesAbertos.has(comp);
                      const soma = (c: "valor_bruto" | "valor_liquido" | "inss_patronal") => lista.reduce((t, f) => t + Number(f[c] ?? 0), 0);
                      const rascunhos = lista.filter(f => f.status === "rascunho");
                      const stMes = rascunhos.length ? "rascunho" : "fechado";
                      return [
                        <tr key={comp}>
                          <td style={S.td}><span style={{ fontWeight:700, color:"#0B2D50" }}>{nomeMes(comp)}</span></td>
                          <td style={S.td}><span style={{ fontSize:12, fontWeight:600, color:"#1A4870", background:"#D5E8F5", borderRadius:4, padding:"2px 8px" }}>{lista.length} empregadores</span></td>
                          <td style={S.td}>{lista.reduce((t, f) => t + Number((f as unknown as { num_funcionarios?: number }).num_funcionarios ?? 0), 0)}</td>
                          <td style={{ ...S.td, fontWeight:700, color:"#0B2D50", fontVariantNumeric:"tabular-nums" }}>{moeda(soma("valor_bruto"))}</td>
                          <td style={{ ...S.td, fontWeight:700, color:"#16A34A", fontVariantNumeric:"tabular-nums" }}>{moeda(soma("valor_liquido"))}</td>
                          <td style={{ ...S.td, color:"#888", fontVariantNumeric:"tabular-nums" }}>{moeda(soma("inss_patronal"))}</td>
                          <td style={S.td}>
                            {(() => {
                              const fechadas = lista.filter(f => f.status === "fechado");
                              const pg = stMes === "fechado" ? rotuloPagamentoFolha(fechadas.reduce((t, f) => t + (f.num_funcionarios ?? 0), 0), fechadas.reduce((t, f) => t + (f.num_pagos ?? 0), 0)) : null;
                              const cor = pg?.quitada ? ST_COLOR.pago : ST_COLOR[stMes];
                              return <span style={{ fontSize:11, fontWeight:700, color:cor, background:cor+"18", borderRadius:4, padding:"2px 8px" }}>
                                {pg?.txt ?? ST_LABEL[stMes]}{rascunhos.length && rascunhos.length < lista.length ? ` (${rascunhos.length} de ${lista.length})` : ""}
                              </span>;
                            })()}
                          </td>
                          <td style={{ ...S.td, whiteSpace:"nowrap" }}>
                            <OperationalButton data-arato-button="secondary" aria-expanded={aberto} aria-label={`${aberto ? "Ocultar" : "Ver"} empregadores de ${nomeMes(comp)}`} onClick={() => setMesesAbertos(prev => { const n = new Set(prev); if (n.has(comp)) n.delete(comp); else n.add(comp); return n; })} style={{ ...S.btn("#F4F6FA","#1A4870"), marginRight:6, fontSize:12 }}>{aberto ? "▾ Ocultar empregadores" : "▸ Ver empregadores"}</OperationalButton>
                            {rascunhos.length > 0 && (
                              <OperationalButton data-arato-button="secondary" onClick={() => fecharFolhas(rascunhos)} style={{ ...S.btn("#C9921B"), fontSize:12 }} disabled={saving}>Fechar Folha</OperationalButton>
                            )}
                            <OperationalButton data-arato-button="secondary" onClick={() => excluirMes(lista)} style={{ ...S.btn("#FEE2E2","#B91C1C"), border:"0.5px solid #F5B5B5", fontSize:12, marginLeft:6 }} disabled={saving}>Excluir</OperationalButton>
                          </td>
                        </tr>,
                        ...(aberto ? lista.map(f => linhaFolha(f, true)) : []),
                      ];
                    })}
                  </tbody>
                </OperationalGrid>
              </div>
            )}
          </>
        )}

        {/* ══════════════════ ABA ADIANTAMENTOS ══════════════════ */}
        {aba === "adiantamentos" && (
          <>
            <div style={{ ...S.card, padding: "14px 20px", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <span style={{ fontSize:13, color:"#555" }}>{adiantamentos.filter(a=>a.status==="pendente").length} adiantamentos pendentes</span>
              <input value={buscaAdi} onChange={e=>setBuscaAdi(e.target.value)} placeholder="Buscar funcionário" aria-label="Buscar funcionário" style={{ ...S.inp, width: 240 }} />
              <div style={{ marginLeft:"auto" }}>
                <OperationalButton data-arato-button="secondary" onClick={()=>{ setAdiEdit({ data: hojeLocal(), competencia_ref: compAtual() }); setModalAdi(true); }} style={S.btn("#1A4870")}>
                  + Novo Adiantamento
                </OperationalButton>
              </div>
            </div>

            {adiantamentos.length === 0 ? (
              <div data-arato-statistic="display" style={{ ...S.card, padding: 32, textAlign:"center", color:"#888" }}>
                <div style={{ fontSize:32, marginBottom:8 }}>💵</div>
                <div>Nenhum adiantamento registrado.</div>
              </div>
            ) : (
              <div style={S.card}>
                <OperationalGrid data-arato-grid="true" style={{ width:"100%", borderCollapse:"collapse" }}>
                  <thead>
                    <tr>
                      {["Funcionário","Data","Valor","Descontar em","Descrição","Status",""].map(h=>(
                        <th key={h} style={S.th}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {adiantamentos.filter(a => semAcento(a.funcionario_nome ?? "").includes(semAcento(buscaAdi.trim()))).map(a => (
                      <tr key={a.id}>
                        <td style={{ ...S.td, fontWeight:600 }}>{a.funcionario_nome ?? "—"}{a.tipo === "gratificacao" && <div style={{ fontSize:10, fontWeight:600, color:"#7B4A00" }}>Gratificação</div>}{a.tipo === "devolucao" && <div style={{ fontSize:10, fontWeight:600, color:"#1A4870" }}>Desconto de devolução (reprocessamento)</div>}{a.tipo === "decimo_terceiro" && <div style={{ fontSize:10, fontWeight:600, color:"#166534" }}>13º salário</div>}</td>
                        <td style={S.td}>{dataFmt(a.data)}</td>
                        <td style={{ ...S.td, fontWeight:700, fontVariantNumeric:"tabular-nums" }}>{moeda(a.valor)}</td>
                        <td style={S.td}>{a.competencia_ref ? nomeMes(a.competencia_ref) : "—"}</td>
                        <td style={{ ...S.td, color:"#888" }}>{a.descricao || "—"}</td>
                        <td style={S.td}>
                          <span style={{ fontSize:11, fontWeight:700, color:ADI_COLOR[a.status], background:ADI_COLOR[a.status]+"18", borderRadius:4, padding:"2px 8px" }}>
                            {a.status === "pendente" && Number(a.descontado_gratificacao_cp) >= a.valor ? "Abatido na gratificação (CP)" : a.tipo === "decimo_terceiro" && a.status === "descontado" ? "Abatido no 13º" : ADI_LABEL[a.status]}
                          </span>
                        </td>
                        <td style={{ ...S.td, whiteSpace:"nowrap" }}>
                          {a.status === "pendente" && (<>
                            <OperationalButton data-arato-button="secondary" onClick={()=>{ setAdiEdit({ id: a.id, tipo: a.tipo ?? "salario", funcionario_id: a.funcionario_id, data: a.data, valor: a.valor, competencia_ref: a.competencia_ref, descricao: a.descricao }); setModalAdi(true); }} style={{ background:"none", border:"none", color:"#1A4870", cursor:"pointer", fontSize:12, marginRight:8 }}>Editar</OperationalButton>
                            <OperationalButton data-arato-button="secondary" onClick={()=>cancelarAdiantamento(a.id)} style={{ background:"none", border:"none", color:"#E24B4A", cursor:"pointer", fontSize:12 }}>Cancelar</OperationalButton>
                          </>)}
                          {a.status !== "cancelado" && a.tipo !== "devolucao" && (
                            <OperationalButton data-arato-button="secondary" onClick={()=>setAdiUso(a)} title="Pagar outra conta do Contas a Pagar com este adiantamento (ex.: compra para o funcionário)" style={{ background:"none", border:"none", color:"#C9921B", cursor:"pointer", fontSize:12, marginRight:8 }}>Usar como pagamento</OperationalButton>
                          )}
                          {a.status === "descontado" && a.tipo !== "devolucao" && a.tipo !== "decimo_terceiro" && podeReprocessar && (
                            <OperationalButton data-arato-button="secondary" onClick={()=>abrirCorrecaoAdi(a)} style={{ background:"none", border:"none", color:"#1A4870", cursor:"pointer", fontSize:12 }}>Corrigir</OperationalButton>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </OperationalGrid>
              </div>
            )}
          </>
        )}

        {adiUso && (
          <ModalUsarAdiantamento adiantamento={adiUso} api={apiFolha} onFechar={()=>setAdiUso(null)} onAlterado={()=>{ carregar(); }} />
        )}

        {/* ══════════════════ ABA GRATIFICAÇÕES ══════════════════ */}
        {aba === "gratificacoes" && (
          <>
            {/* Extrato: gratificação lançada × adiantado sobre ela × saldo a pagar, por funcionário e competência */}
            {(() => {
              const comp7 = (v?: string | null) => String(v ?? "").slice(0, 7);
              const adisGrat = adiantamentos.filter(a => a.tipo === "gratificacao" && a.status !== "cancelado");
              const chaves = new Map<string, { funcionario_id: string; nome: string; comp: string }>();
              for (const p of premiacoes) chaves.set(`${p.funcionario_id}|${comp7(p.mes_referencia)}`, { funcionario_id: p.funcionario_id, nome: p.funcionario_nome ?? "—", comp: comp7(p.mes_referencia) });
              for (const a of adisGrat) if (a.competencia_ref) chaves.set(`${a.funcionario_id}|${comp7(a.competencia_ref)}`, { funcionario_id: a.funcionario_id, nome: a.funcionario_nome ?? chaves.get(`${a.funcionario_id}|${comp7(a.competencia_ref)}`)?.nome ?? "—", comp: comp7(a.competencia_ref) });
              const linhasExt = [...chaves.values()]
                .filter(k => !fGratFunc || k.funcionario_id === fGratFunc)
                .map(k => {
                  const lancada = premiacoes.filter(p => p.funcionario_id === k.funcionario_id && comp7(p.mes_referencia) === k.comp).reduce((t, p) => t + p.valor, 0);
                  const adis = adisGrat.filter(a => a.funcionario_id === k.funcionario_id && comp7(a.competencia_ref) === k.comp).sort((x, y) => x.data.localeCompare(y.data));
                  const adiantado = adis.reduce((t, a) => t + a.valor, 0);
                  return { ...k, lancada, adis, adiantado, saldo: Math.round((lancada - adiantado) * 100) / 100 };
                })
                .sort((x, y) => x.nome.localeCompare(y.nome) || y.comp.localeCompare(x.comp));
              const funcsComGrat = [...new Map([...chaves.values()].map(k => [k.funcionario_id, k.nome])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
              const tot = linhasExt.reduce((t, l) => ({ lancada: t.lancada + l.lancada, adiantado: t.adiantado + l.adiantado, saldo: t.saldo + l.saldo }), { lancada: 0, adiantado: 0, saldo: 0 });
              return (
                <div style={{ ...S.card, marginBottom: 14 }}>
                  <div style={{ display:"flex", alignItems:"center", gap:12, padding:"12px 16px", flexWrap:"wrap", borderBottom:"0.5px solid #DDE2EE" }}>
                    <span style={{ fontSize:14, fontWeight:700, color:"#0B2D50" }}>Extrato de adiantamentos de gratificação</span>
                    <select value={fGratFunc} onChange={e => setFGratFunc(e.target.value)} style={{ ...S.inp, width: 260, marginLeft: "auto" }}>
                      <option value="">Todos os funcionários</option>
                      {funcsComGrat.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
                    </select>
                  </div>
                  {linhasExt.length === 0 ? (
                    <div style={{ padding: 20, textAlign: "center", color: "#888", fontSize: 13 }}>Nenhuma gratificação ou adiantamento de gratificação.</div>
                  ) : (
                    <OperationalGrid data-arato-grid="true" style={{ width:"100%", borderCollapse:"collapse" }}>
                      <thead><tr>{["Funcionário", "Competência", "Data", "Movimento", "Gratificação", "Adiantado", "Saldo a pagar"].map(h => <th key={h} style={{ ...S.th, textAlign: ["Gratificação","Adiantado","Saldo a pagar"].includes(h) ? "right" : "left" }}>{h}</th>)}</tr></thead>
                      <tbody>
                        {linhasExt.map(l => {
                          let corrente = l.lancada;
                          return [
                            <tr key={`${l.funcionario_id}|${l.comp}`} style={{ background:"#F8FAFD" }}>
                              <td style={{ ...S.td, fontWeight:700 }}>{l.nome}</td>
                              <td style={S.td}>{nomeMes(l.comp)}</td>
                              <td style={S.td}></td>
                              <td style={{ ...S.td, color:"#555" }}>Gratificação lançada</td>
                              <td style={{ ...S.td, textAlign:"right", fontWeight:700, color:"#C9921B", fontVariantNumeric:"tabular-nums" }}>{moeda(l.lancada)}</td>
                              <td style={S.td}></td>
                              <td style={{ ...S.td, textAlign:"right", fontVariantNumeric:"tabular-nums" }}>{moeda(l.lancada)}</td>
                            </tr>,
                            ...l.adis.map(a => {
                              corrente = Math.round((corrente - a.valor) * 100) / 100;
                              return (
                                <tr key={a.id}>
                                  <td style={S.td}></td>
                                  <td style={S.td}></td>
                                  <td style={S.td}>{dataFmt(a.data)}</td>
                                  <td style={{ ...S.td, color:"#555" }}>Adiantamento{a.descricao ? ` · ${a.descricao}` : ""}{a.status === "descontado" ? " · descontado na folha" : ""}</td>
                                  <td style={S.td}></td>
                                  <td style={{ ...S.td, textAlign:"right", color:"#B91C1C", fontVariantNumeric:"tabular-nums" }}>−{moeda(a.valor)}</td>
                                  <td style={{ ...S.td, textAlign:"right", fontVariantNumeric:"tabular-nums" }}>{moeda(corrente)}</td>
                                </tr>
                              );
                            }),
                            <tr key={`${l.funcionario_id}|${l.comp}|s`}>
                              <td style={S.td}></td><td style={S.td}></td><td style={S.td}></td>
                              <td style={{ ...S.td, fontWeight:700 }}>Saldo da competência</td>
                              <td style={S.td}></td>
                              <td style={{ ...S.td, textAlign:"right", fontWeight:700, fontVariantNumeric:"tabular-nums" }}>{l.adiantado ? `−${moeda(l.adiantado)}` : "—"}</td>
                              <td style={{ ...S.td, textAlign:"right", fontWeight:700, color: l.saldo < 0 ? "#B91C1C" : "#166534", fontVariantNumeric:"tabular-nums" }}>{moeda(l.saldo)}</td>
                            </tr>,
                          ];
                        })}
                        <tr>
                          <td style={{ ...S.td, fontWeight:700 }} colSpan={4}>Total</td>
                          <td style={{ ...S.td, textAlign:"right", fontWeight:700, fontVariantNumeric:"tabular-nums" }}>{moeda(tot.lancada)}</td>
                          <td style={{ ...S.td, textAlign:"right", fontWeight:700, fontVariantNumeric:"tabular-nums" }}>−{moeda(tot.adiantado)}</td>
                          <td style={{ ...S.td, textAlign:"right", fontWeight:700, fontVariantNumeric:"tabular-nums" }}>{moeda(tot.saldo)}</td>
                        </tr>
                      </tbody>
                    </OperationalGrid>
                  )}
                </div>
              );
            })()}
            <div style={{ ...S.card, padding: "14px 20px", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <span style={{ fontSize:13, color:"#555" }}>{premiacoes.length} gratificação(ões) registradas</span>
              <div style={{ marginLeft:"auto" }}>
                <OperationalButton data-arato-button="secondary" onClick={()=>{ setPremEdit({ mes_referencia: compAtual() }); setModalPrem(true); }} style={S.btn("#C9921B")}>
                  + Nova Gratificação
                </OperationalButton>
              </div>
            </div>

            {premiacoes.length === 0 ? (
              <div data-arato-statistic="display" style={{ ...S.card, padding: 32, textAlign:"center", color:"#888" }}>
                <div style={{ fontSize:32, marginBottom:8 }}>⭐</div>
                <div>Nenhuma gratificação registrada.</div>
              </div>
            ) : (
              <div style={S.card}>
                <OperationalGrid data-arato-grid="true" style={{ width:"100%", borderCollapse:"collapse" }}>
                  <thead>
                    <tr>
                      {["Funcionário","Mês Ref.","Descrição","Valor","Vencimento","Contas a Pagar",""].map(h=>(
                        <th key={h} style={S.th}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {premiacoes.map(p => (
                      <tr key={p.id}>
                        <td style={{ ...S.td, fontWeight:600 }}>{p.funcionario_nome ?? "—"}</td>
                        <td style={S.td}>{nomeMes(p.mes_referencia)}</td>
                        <td style={S.td}>{p.descricao}</td>
                        <td style={{ ...S.td, fontWeight:700, color:"#C9921B", fontVariantNumeric:"tabular-nums" }}>{moeda(p.valor)}</td>
                        <td style={S.td}>{p.data_pagamento ? p.data_pagamento.split("-").reverse().join("/") : "—"}</td>
                        <td style={S.td}>
                          {p.lancamento_id
                            ? <span style={{ fontSize:11, color:"#16A34A", fontWeight:700 }}>✓ Sim</span>
                            : <span style={{ fontSize:11, color:"#888" }}>Pendente</span>}
                        </td>
                        <td style={{ ...S.td, whiteSpace:"nowrap" }}>
                          {p.origem_tabela !== "funcionario_premiacoes" && !p.lancamento_id && <OperationalButton data-arato-button="secondary" disabled={saving} onClick={()=>lancarPremiacaoCp(p.id)} style={{ ...S.btn("#1A4870"), marginRight:8 }}>Lançar no CP</OperationalButton>}
                          {p.origem_tabela === "funcionario_premiacoes" ? <span style={{ fontSize:11, color:"var(--text-2)" }}>Cadastro histórico · ajustes em Funcionários</span> : <>
                            <OperationalButton data-arato-button="secondary" onClick={()=>{ setPremEdit({ id: p.id, funcionario_id: p.funcionario_id, mes_referencia: p.mes_referencia, descricao: p.descricao, valor: p.valor, data_pagamento: p.data_pagamento }); setModalPrem(true); }} style={{ background:"none", border:"none", color:"#1A4870", cursor:"pointer", fontSize:12, marginRight:8 }}>Editar</OperationalButton>
                            <OperationalButton data-arato-button="secondary" onClick={()=>excluirPremiacao(p.id)} style={{ background:"none", border:"none", color:"#E24B4A", cursor:"pointer", fontSize:12 }}>Excluir</OperationalButton>
                          </>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </OperationalGrid>
              </div>
            )}
          </>
        )}

        </section>
      </div>

      {/* ══════════════ MODAL FOLHA ══════════════ */}
      {modalFolha && (
        <div data-folha-modal="true" style={S.overlay} onClick={()=>setModalFolha(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby="folha-dialog-title" className={folhaStyles.modal} data-folha-dialog="true" style={{ ...S.modal, width: "99vw", maxWidth: "none", maxHeight: "97vh", padding: "16px 18px 24px" }} onClick={e=>e.stopPropagation()}>
            <div className={folhaStyles.modalHeading} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:16 }}>
              <h2 id="folha-dialog-title" data-arato-h2="true" style={{ margin:0, fontSize:17, color:"#0B2D50" }}>
                {folhaEdit.id
                  ? `Folha — ${nomeMes(folhaEdit.competencia ?? "")}${folhaEdit.empresa_id ? ` · ${empresasMap[folhaEdit.empresa_id] ?? ""}` : folhaEdit.produtor_id ? ` · ${produtoresMap[folhaEdit.produtor_id] ?? ""}` : " · Sem vínculo"}`
                  : fCompAte > fComp
                    ? `Gerar Folhas — ${nomeMes(fComp)} → ${nomeMes(fCompAte)}`
                    : `Folha — ${nomeMes(fComp)}`
                }
                {folhaEdit.status && <span style={{ marginLeft:10, fontSize:12, fontWeight:700, color:ST_COLOR[folhaEdit.status], background:ST_COLOR[folhaEdit.status]+"18", borderRadius:4, padding:"2px 8px" }}>{ST_LABEL[folhaEdit.status]}</span>}
                {!folhaEdit.id && fCompAte > fComp && (
                  <span style={{ marginLeft:8, fontSize:11, fontWeight:700, color:"#C9921B", background:"#FBF3E0", borderRadius:4, padding:"2px 8px" }}>
                    {monthsInRange(fComp, fCompAte).length} meses
                  </span>
                )}
              </h2>
              <OperationalButton data-arato-button="icon" aria-label="Fechar folha" onClick={()=>setModalFolha(false)} style={{ background:"none", border:"none", fontSize:20, cursor:"pointer", color:"#888" }}>×</OperationalButton>
            </div>

            {folhaEdit.status === "fechado" && (
              <div style={{ background:"#FBF3E0", border:"0.5px solid #C9921B", borderRadius:8, padding:"10px 14px", marginBottom:14, fontSize:13, color:"#7A4300" }}>
                {podeReprocessar
                  ? <>Folha fechada: salários já pagos no Contas a Pagar ficam travados (em cinza). Nos salários em aberto, ajuste gratificação e outros descontos e clique em <strong>⟳ Reprocessar Folha</strong>: o Contas a Pagar é atualizado só onde o valor mudou.</>
                  : <>🔒 Folha fechada: seu grupo de usuário não tem a rotina Reprocessar Folha (Configurações → Usuários e Permissões). Peça a quem tem a permissão, ou reabra a folha.</>}
              </div>
            )}
            {/* Folha fechada sem a permissão de reprocessar: todos os campos ficam travados */}
            <fieldset disabled={folhaEdit.status === "fechado" && !podeReprocessar} style={{ border:"none", padding:0, margin:0, minWidth:0 }}>
            {/* Competência — editável para nova folha (retroativa), somente leitura para existente) */}
            <div className={folhaStyles.fieldPanel} data-arato-panel="true" style={{ display:"flex", alignItems:"center", gap:16, marginBottom:14, padding:"10px 14px", background:"#F8FAFD", borderRadius:8, border:"0.5px solid #DDE2EE" }}>
              {folhaEdit.id ? (
                <>
                  <div>
                    <div style={{ ...S.label, marginBottom:2 }}>Competência</div>
                    <span style={{ fontSize:14, fontWeight:700, color:"#0B2D50" }}>{nomeMes(folhaEdit.competencia ?? "")}</span>
                  </div>
                  {folhaEdit.empresa_id && (
                    <div>
                      <div style={{ ...S.label, marginBottom:2 }}>Empregador</div>
                      <span style={{ fontSize:13, color:"#555" }}>{empresasMap[folhaEdit.empresa_id] ?? "—"}</span>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div>
                    <div style={{ ...S.label, marginBottom:2 }}>Competência — de</div>
                    <InputData type="month" value={modalCompDe} onChange={e => { setModalCompDe(e.target.value); if (e.target.value > modalCompAte) setModalCompAte(e.target.value); }} style={{ ...S.inp, fontSize:13 }} />
                  </div>
                  <div>
                    <div style={{ ...S.label, marginBottom:2 }}>Até</div>
                    <InputData type="month" value={modalCompAte} min={modalCompDe} onChange={e => setModalCompAte(e.target.value)} style={{ ...S.inp, fontSize:13 }} />
                  </div>
                  {modalCompAte > modalCompDe && (
                    <span style={{ fontSize:11, fontWeight:700, color:"#C9921B", background:"#FBF3E0", borderRadius:4, padding:"3px 10px", marginTop:16 }}>
                      {monthsInRange(modalCompDe, modalCompAte).length} meses
                    </span>
                  )}
                  <div>
                    <div style={{ ...S.label, marginBottom:2 }}>Empregador *</div>
                    <SelectField value={empNova} onChange={e => escolherEmpregadorNova(e.target.value)} style={{ ...S.inp, fontSize:13, minWidth:240 }}>
                      <option value="">— escolha o empregador —</option>
                      {gruposNova.map(g => <option key={g.chave} value={g.chave}>{g.nome} ({g.n})</option>)}
                      {gruposNova.length > 1 && <option value="*">Todos os empregadores</option>}
                    </SelectField>
                  </div>
                </>
              )}
              <div title="Data em que o salário será pago: vira o vencimento do CP de cada funcionário ao fechar a folha">
                <div style={{ ...S.label, marginBottom:2 }}>Data de pagamento (vencimento)</div>
                <InputData type="date" value={dataPgto} disabled={folhaEdit.status === "fechado"}
                  onChange={e => { dataPgtoManual.current = true; setDataPgto(e.target.value); }} style={{ ...S.inp, fontSize:13 }} />
              </div>
              {folhaEdit.status && <span style={{ fontSize:11, fontWeight:700, color:ST_COLOR[folhaEdit.status], background:ST_COLOR[folhaEdit.status]+"18", borderRadius:4, padding:"3px 10px", marginTop: folhaEdit.id ? 0 : 16 }}>{ST_LABEL[folhaEdit.status]}</span>}
            </div>

            {/* Sub-abas */}
            <label style={{ display:"flex", alignItems:"flex-start", gap:8, fontSize:13, marginBottom:16 }}>
              <input type="checkbox" checked={folhaEdit.gerar_encargos_cp !== false}
                disabled={!!folhaEdit.status && folhaEdit.status !== "rascunho"}
                onChange={e => setFolhaEdit(p => ({ ...p, gerar_encargos_cp:e.target.checked }))} />
              <span><strong>Gerar encargos da folha no Contas a Pagar (FGTS e INSS patronal)</strong>
                <small style={{ display:"block", color:"var(--text-2)", marginTop:3 }}>Desmarque para lançar as guias manualmente no CP. Os cálculos da folha e os descontos do salário continuam iguais.</small></span>
            </label>
            <div data-arato-tabs="true" style={{ display:"flex", gap:0, borderBottom:"0.5px solid #DDE2EE", marginBottom:16 }}>
              {([["funcionarios","Funcionários"],["resumo","Resumo"]] as const).map(([k,l])=>(
                <OperationalButton data-arato-tab-active={abaModal === (k)} data-arato-tab="true" data-arato-button="toggle" key={k} onClick={()=>setAbaModal(k)}
                  style={{ padding:"8px 18px", background:"none", border:"none", borderBottom:abaModal===k?"2px solid #1A4870":"2px solid transparent", fontWeight:abaModal===k?700:400, color:abaModal===k?"#1A4870":"#666", cursor:"pointer", fontSize:13 }}>
                  {l}
                </OperationalButton>
              ))}
              {(folhaEdit.funcionarios ?? []).length > 0 && (
                <OperationalButton data-arato-button="secondary" onClick={exportarFolhaXlsx} title="Planilha com proventos, descontos, benefícios, líquido e encargos de cada funcionário"
                  style={{ marginLeft:"auto", alignSelf:"center", padding:"5px 12px", border:"0.5px solid #1A4870", borderRadius:8, background:"#fff", color:"#1A4870", fontSize:12, fontWeight:600, cursor:"pointer" }}>
                  ⬇ Exportar XLSX
                </OperationalButton>
              )}
            </div>

            {/* Sub-aba: Funcionários */}
            {abaModal === "funcionarios" && (
              <div>
                {/* Salários desta folha no Contas a Pagar: pago × em aberto */}
                {Object.keys(situacaoCp).length > 0 && (() => {
                  const vals = Object.values(situacaoCp).filter(v => !v.previsao);
                  const pago = vals.reduce((t, v) => t + v.pago, 0);
                  const aberto = vals.reduce((t, v) => t + Math.max(0, v.valor - v.pago), 0);
                  const qPagos = vals.filter(v => v.valor - v.pago <= 0.005).length;
                  return (
                    <div style={{ display:"flex", gap:16, flexWrap:"wrap", marginBottom:10, padding:"8px 12px", background:"#F4F6FA", borderRadius:8, fontSize:12, color:"#555" }}>
                      <span><strong>Salários no Contas a Pagar:</strong> {qPagos} de {vals.length} pagos</span>
                      <span>Pago <strong style={{ color:"#166534" }}>{moeda(pago)}</strong></span>
                      <span>Aberto <strong style={{ color: aberto > 0.005 ? "#B91C1C" : "#555" }}>{moeda(aberto)}</strong></span>
                    </div>
                  );
                })()}
                {/* Contador de seleção */}
                {(folhaEdit.funcionarios ?? []).length > 0 && (
                  <div style={{ display:"flex", alignItems:"center", gap:12, marginBottom:10, fontSize:12, color:"#555" }}>
                    <label data-arato-label="true" style={{ display:"flex", alignItems:"center", gap:6, cursor:"pointer", fontWeight:600 }}>
                      <input type="checkbox"
                        checked={idxVisiveis.length > 0 && idxVisiveis.every(i => selecionados.has(i))}
                        ref={el => { if (el) { const n = idxVisiveis.filter(i => selecionados.has(i)).length; el.indeterminate = n > 0 && n < idxVisiveis.length; } }}
                        onChange={() => setSelecionados(idxVisiveis.every(i => selecionados.has(i)) ? new Set() : new Set(idxVisiveis))}
                      />
                      Selecionar todos
                    </label>
                    <span style={{ color:"#1A4870", fontWeight:700 }}>
                      {idxVisiveis.filter(i => selecionados.has(i)).length} de {idxVisiveis.length} selecionados
                    </span>
                    {candidatosIncluir.length > 0 && (folhaEdit.status !== "fechado" || podeReprocessar) && (
                      <SelectField value="" onChange={e => { if (e.target.value) incluirNaFolha(e.target.value); }} style={{ ...S.inp, fontSize:12, marginLeft:"auto", maxWidth:280 }}
                        title="Funcionários ativos deste empregador que não estão na folha">
                        <option value="">+ Incluir funcionário ({candidatosIncluir.length})</option>
                        {candidatosIncluir.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}
                      </SelectField>
                    )}
                  </div>
                )}
                {(folhaEdit.funcionarios ?? []).length === 0 ? (
                  <div style={{ textAlign:"center", padding:24, color:"#888" }}>Nenhum funcionário. Adicione manualmente abaixo.</div>
                ) : idxVisiveis.length === 0 ? (
                  <div style={{ textAlign:"center", padding:24, color:"#888" }}>Escolha o empregador acima para listar os funcionários da folha.</div>
                ) : (
                  <div data-arato-grid-container="true" style={{ overflowX:"auto" }}>
                    <OperationalGrid data-arato-grid="true" style={{ width:"100%", borderCollapse:"collapse", fontSize:12 }}>
                      <thead>
                        <tr>
                          {["☑","",...(colEmpregador ? ["Empregador"] : []),"Funcionário","Salário Base","Gratificação","Horas Extras","Bruto","INSS","IRRF","Complemento","Outros Desc.","Benefícios","Sal. Líquido","Pgto. / CP"].map(h=>(
                            <th key={h} style={{ ...S.th, padding: "6px 8px", fontSize: 10 }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {(folhaEdit.funcionarios ?? []).map((f, idx) => {
                          if (!linhaVisivel(f)) return null;
                          const liq = liquido(f);
                          const expanded = funcExpand.has(idx);
                          const sel = selecionados.has(idx);
                          const isFechado = folhaEdit.status === "fechado";
                          // Folha fechada: salário já pago (ou em borderô/conciliado) fica travado; em aberto continua editável e o
                          // Reprocessar Folha atualiza o Contas a Pagar
                          const travado = isFechado && !!f.cp_lancamento_id && !!situacaoCp[f.cp_lancamento_id]?.travado;
                          const editavel = !isFechado || !travado;
                          return (
                            <>
                              <tr key={idx} title={travado ? "Salário já pago no Contas a Pagar — não pode ser alterado" : undefined}
                                style={{ background: travado ? "#F1F2F4" : !sel ? "#F9F9F9" : idx%2===0?"#fff":"#FAFBFD", opacity: sel ? (travado ? 0.7 : 1) : 0.45, color: travado ? "#888" : undefined }}>
                                <td style={{ ...S.td, width:24, padding:"4px 6px" }}>
                                  <input type="checkbox" checked={sel} disabled={travado} onChange={() => setSelecionados(prev => { const s = new Set(prev); s.has(idx) ? s.delete(idx) : s.add(idx); return s; })} style={{ cursor: travado ? "not-allowed" : "pointer" }} />
                                </td>
                                <td style={{ ...S.td, width:24, padding:"4px 4px" }}>
                                  <OperationalButton data-arato-button="secondary" onClick={()=>toggleExpand(idx)} style={{ background:"none", border:"none", cursor:"pointer", fontSize:13, color:"#1A4870", padding:"0 2px" }}>{expanded?"▾":"▸"}</OperationalButton>
                                </td>
                                {colEmpregador && <td style={{ ...S.td, minWidth:110, padding:"4px 8px" }}>
                                  {f.empresa_id
                                    ? <>
                                        <span style={{ fontSize:11, fontWeight:600, color:"#1A4870", background:"#D5E8F5", borderRadius:4, padding:"2px 6px", whiteSpace:"nowrap" }}>{empresasMap[f.empresa_id] ?? "Empresa"}</span>
                                        {f.produtor_id && <div style={{ marginTop:2 }}><span style={{ fontSize:10, fontWeight:600, color:"#16A34A", background:"#DCFCE7", borderRadius:4, padding:"1px 5px", whiteSpace:"nowrap" }}>{produtoresMap[f.produtor_id] ?? "Produtor"}</span></div>}
                                      </>
                                    : f.produtor_id
                                      ? <span style={{ fontSize:11, fontWeight:600, color:"#16A34A", background:"#DCFCE7", borderRadius:4, padding:"2px 6px", whiteSpace:"nowrap" }}>{produtoresMap[f.produtor_id] ?? "Produtor"}</span>
                                      : <span style={{ fontSize:11, color:"#aaa" }}>Sem vínculo</span>}
                                </td>}
                                <td style={{ ...S.td, fontWeight:600, minWidth:140, padding:"4px 8px" }}>{f.nome_funcionario}</td>
                                <td style={{ ...S.td, fontVariantNumeric:"tabular-nums", color:"#555", textAlign:"right", padding:"4px 8px", whiteSpace:"nowrap" }}>
                                  {moeda(f.salario_base)}
                                </td>
                                <td style={{ ...S.td, padding:"4px 6px" }}>
                                  {f.gratificacao > 0 && <>
                                    <input type="number" min="0" value={f.gratificacao} disabled={!editavel} title="Valor já incluído no salário. Zere e salve ou reprocesse a folha para transferi-lo ao CP separado."
                                      onChange={e=>setFuncField(idx,"gratificacao",Math.max(0, parseFloat(e.target.value)||0))}
                                      style={{ ...S.inp, width:80, textAlign:"right", borderColor:"#C9921B", fontSize:12 }} />
                                    <div style={{ fontSize:10, color:"#888" }}>Incluída no salário</div>
                                  </>}
                                  {f.funcionario_id && <>
                                    <div style={{ fontSize:11, color:"#7B4A00" }} title="Gratificações em títulos separados no Contas a Pagar">
                                      {moeda(premiacoes.filter(p=>p.funcionario_id === f.funcionario_id && p.mes_referencia === folhaEdit.competencia && p.lancamento_id).reduce((s,p)=>s + p.valor,0))} no CP
                                    </div>
                                    <OperationalButton data-arato-button="secondary" onClick={()=>{ setPremEdit({ funcionario_id: f.funcionario_id!, mes_referencia: folhaEdit.competencia }); setModalPrem(true); }} style={{ background:"none", border:"none", color:"#1A4870", cursor:"pointer", fontSize:11, padding:0 }}>+ Gratificação</OperationalButton>
                                  </>}
                                </td>
                                {/* ── Horas extras: horas 50% e 100%; valor (salário ÷ 220 h) + DSR entram no bruto ── */}
                                <td style={{ ...S.td, padding:"4px 6px", whiteSpace:"nowrap" }}>
                                  <div style={{ display:"flex", gap:4, alignItems:"center" }}>
                                    <input type="number" min="0" step="0.5" value={f.he_50_horas || ""} placeholder="50%" disabled={!editavel} title="Horas extras 50% no mês"
                                      onChange={e=>setFuncField(idx,"he_50_horas",Math.max(0, parseFloat(e.target.value)||0))}
                                      style={{ ...S.inp, width:52, textAlign:"right", fontSize:12, borderColor: (f.he_50_horas ?? 0) > 0 ? "#C9921B" : "#DDE2EE", ...(!editavel ? { background:"#F1F2F4", color:"#888" } : {}) }} />
                                    <input type="number" min="0" step="0.5" value={f.he_100_horas || ""} placeholder="100%" disabled={!editavel} title="Horas extras 100% (domingos e feriados) no mês"
                                      onChange={e=>setFuncField(idx,"he_100_horas",Math.max(0, parseFloat(e.target.value)||0))}
                                      style={{ ...S.inp, width:52, textAlign:"right", fontSize:12, borderColor: (f.he_100_horas ?? 0) > 0 ? "#C9921B" : "#DDE2EE", ...(!editavel ? { background:"#F1F2F4", color:"#888" } : {}) }} />
                                  </div>
                                  {((f.he_valor ?? 0) + (f.he_dsr ?? 0)) > 0 && (
                                    <div style={{ fontSize:10, color:"#555", marginTop:2 }} title="Valor da hora = salário base ÷ 220 h · DSR = horas extras ÷ dias úteis × domingos e feriados">
                                      {moeda(f.he_valor ?? 0)} + DSR {moeda(f.he_dsr ?? 0)}
                                    </div>
                                  )}
                                </td>
                                <td style={{ ...S.td, fontWeight:700, fontVariantNumeric:"tabular-nums", padding:"4px 8px", whiteSpace:"nowrap" }}>{moeda(f.salario_bruto)}</td>
                                {(["inss_trabalhador", "irrf"] as const).map(campo => (
                                  <td key={campo} style={{ ...S.td, color:"#888", fontVariantNumeric:"tabular-nums", padding:"4px 8px", whiteSpace:"nowrap" }}>
                                    {f.sem_impostos && editavel
                                      ? <input type="number" min="0" step="0.01" value={f[campo] || ""} placeholder="0,00"
                                          title={`Cadastro do funcionário sem encargos: a folha não calcula ${campo === "irrf" ? "o IRRF" : "o INSS"}. Informe o valor descontado, se houver.`}
                                          onChange={e=>setFuncField(idx, campo, Math.max(0, parseFloat(e.target.value)||0))}
                                          style={{ ...S.inp, width:82, textAlign:"right", fontSize:12, borderColor: f[campo] > 0 ? "#C9921B" : "#DDE2EE" }} />
                                      : moeda(f[campo])}
                                  </td>
                                ))}
                                <td style={{ ...S.td, fontVariantNumeric:"tabular-nums", padding:"4px 8px", whiteSpace:"nowrap", color: (f.complemento_salarial ?? 0) > 0 ? "#1A4870" : "#888", fontWeight: (f.complemento_salarial ?? 0) > 0 ? 600 : 400 }}>{moeda(f.complemento_salarial ?? 0)}</td>
                                {/* ── Outros Descontos — com justificativa inline ── */}
                                <td style={{ ...S.td, padding:"4px 6px" }}>
                                  {!editavel ? (
                                    <div>
                                      <span style={{ fontVariantNumeric:"tabular-nums", color:"#555" }}>{moeda(f.outros_descontos)}</span>
                                      {f.desc_outros_descontos && <div style={{ fontSize:9, color:"#888", marginTop:1 }}>{f.desc_outros_descontos}</div>}
                                    </div>
                                  ) : (
                                    <div style={{ display:"flex", flexDirection:"column", gap:2 }}>
                                      <input type="number" value={f.outros_descontos} onChange={e=>setFuncField(idx,"outros_descontos",parseFloat(e.target.value)||0)}
                                        style={{ ...S.inp, width:80, textAlign:"right" }} />
                                      <input type="text" value={f.desc_outros_descontos} onChange={e=>setFuncField(idx,"desc_outros_descontos",e.target.value)}
                                        placeholder={f.outros_descontos > 0 ? "Observação do desconto" : "Observação"} title="Observação do desconto — vai para o título do salário no Contas a Pagar"
                                        style={{ ...S.inp, width:150, fontSize:11, padding:"2px 5px", ...(f.outros_descontos > 0 && !f.desc_outros_descontos.trim() ? { borderColor:"#C9921B", background:"#FBF3E0" } : {}) }} />
                                    </div>
                                  )}
                                </td>
                                {/* ── Benefícios — vem do cadastro do funcionário ── */}
                                <td style={{ ...S.td, padding:"4px 8px" }}>
                                  <div style={{ fontVariantNumeric:"tabular-nums", color:"#16A34A", fontWeight:600, whiteSpace:"nowrap" }}>
                                    {moeda(f.vale_transporte + f.vale_refeicao + f.outros_beneficios)}
                                  </div>
                                  {!isFechado && (
                                    <div style={{ fontSize:9, color:"#888", marginTop:1 }}>do cadastro</div>
                                  )}
                                </td>
                                <td style={{ ...S.td, fontWeight:700, color: liq >= 0 ? "#16A34A" : "#E24B4A", fontVariantNumeric:"tabular-nums", padding:"4px 8px", whiteSpace:"nowrap" }}>{moeda(liq)}{f.adiantamento > 0 && <div style={{ fontSize:9, fontWeight:400, color:"#C9921B" }}>já desconta adiant. {moeda(f.adiantamento)}</div>}</td>
                                {/* Data prevista do pagamento: folha fechada = vencimento real do CP; rascunho = dia 05 da competência (padrão do fechamento) */}
                                <td style={{ ...S.td, padding:"4px 8px", whiteSpace:"nowrap", fontVariantNumeric:"tabular-nums", color:"var(--text-2)" }}>
                                  {dataFmt((f.cp_lancamento_id && vencCp[f.cp_lancamento_id]) || (folhaEdit.competencia ? (dataPgto || vencimentoSalario(folhaEdit.competencia)) : undefined))}
                                  {(() => {
                                    const sp = situacaoPgto(f);
                                    if (!sp) return null;
                                    return <div style={{ marginTop: 2 }}><span style={{ fontSize: 10, fontWeight: 700, color: sp.cor, background: sp.bg, padding: "1px 6px", borderRadius: 6 }}>{sp.txt}</span></div>;
                                  })()}
                                </td>
                              </tr>
                              {expanded && (
                                <tr key={`${idx}-detail`} style={{ background:"#F8FAFD" }}>
                                  <td colSpan={colEmpregador ? 15 : 14} style={{ padding:"12px 16px 16px 44px" }}>
                                    <div data-arato-fields="true" style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:"10px 20px", fontSize:12 }}>
                                      <div>
                                        <label data-arato-label="true" style={S.label}>Vale Transporte <span style={{ color:"#888", fontWeight:400 }}>(do cadastro)</span></label>
                                        <span style={{ fontSize:13, color:"#16A34A", fontWeight:600 }}>{moeda(f.vale_transporte)}</span>
                                      </div>
                                      <div>
                                        <label data-arato-label="true" style={S.label}>Vale Refeição <span style={{ color:"#888", fontWeight:400 }}>(do cadastro)</span></label>
                                        <span style={{ fontSize:13, color:"#16A34A", fontWeight:600 }}>{moeda(f.vale_refeicao)}</span>
                                      </div>
                                      <div>
                                        <label data-arato-label="true" style={S.label}>Outros Benefícios <span style={{ color:"#888", fontWeight:400 }}>(do cadastro)</span></label>
                                        <span style={{ fontSize:13, color:"#16A34A", fontWeight:600 }}>{moeda(f.outros_beneficios)}</span>
                                      </div>
                                      <div>
                                        <label data-arato-label="true" style={S.label}>Observação dos outros descontos</label>
                                        {!editavel
                                          ? <span style={{ fontSize:13, color:"#555" }}>{f.desc_outros_descontos || "—"}</span>
                                          : <input type="text" value={f.desc_outros_descontos} onChange={e=>setFuncField(idx,"desc_outros_descontos",e.target.value)} style={{ ...S.inp, width:"100%" }} placeholder="Ex.: farmácia, dias não trabalhados, empréstimo..." />
                                        }
                                      </div>
                                      <div>
                                        <label data-arato-label="true" style={S.label}>INSS Patronal</label>
                                        <span style={{ fontSize:13, color:"#888" }}>{moeda(f.inss_patronal)}</span>
                                      </div>
                                      <div>
                                        <label data-arato-label="true" style={S.label}>FGTS</label>
                                        <span style={{ fontSize:13, color:"#888" }}>{moeda(f.fgts)}</span>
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
                  </div>
                )}
              </div>
            )}

            {/* Sub-aba: Resumo */}
            {abaModal === "resumo" && (
              <div data-arato-fields="true" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:16 }}>
                <div style={{ border:"0.5px solid #DDE2EE", borderRadius:8, padding:16 }}>
                  <div style={{ fontSize:12, color:"#888", marginBottom:12, fontWeight:700 }}>CUSTO DO TRABALHADOR</div>
                  {[
                    ["Total Bruto", moeda(totalBrutoFolhaEdit), "#0B2D50"],
                    ["(−) INSS Trabalhador", moeda(folhaEdit.funcionarios?.reduce((s,f)=>s+f.inss_trabalhador,0)??0), "#888"],
                    ["(−) IRRF", moeda(folhaEdit.funcionarios?.reduce((s,f)=>s+f.irrf,0)??0), "#888"],
                    ["(−) Adiantamentos", moeda(folhaEdit.funcionarios?.reduce((s,f)=>s+f.adiantamento,0)??0), "#EF9F27"],
                    ["(−) Outros Descontos", moeda(folhaEdit.funcionarios?.reduce((s,f)=>s+f.outros_descontos,0)??0), "#888"],
                    ["(+) Benefícios", moeda(folhaEdit.funcionarios?.reduce((s,f)=>s+f.vale_transporte+f.vale_refeicao+f.outros_beneficios,0)??0), "#16A34A"],
                  ].map(([l,v,c])=>(
                    <div key={l} style={{ display:"flex", justifyContent:"space-between", padding:"5px 0", borderBottom:"0.5px solid #F0F2F7", fontSize:13 }}>
                      <span style={{ color:"#555" }}>{l}</span>
                      <span style={{ fontWeight:600, color:c, fontVariantNumeric:"tabular-nums" }}>{v}</span>
                    </div>
                  ))}
                  <div style={{ display:"flex", justifyContent:"space-between", padding:"8px 0 0", fontSize:14, fontWeight:700 }}>
                    <span>Líquido a Pagar</span>
                    <span style={{ color:"#16A34A", fontVariantNumeric:"tabular-nums" }}>{moeda(totalLiqFolhaEdit)}</span>
                  </div>
                </div>
                <div style={{ border:"0.5px solid #DDE2EE", borderRadius:8, padding:16 }}>
                  <div style={{ fontSize:12, color:"#888", marginBottom:12, fontWeight:700 }}>ENCARGOS PATRONAIS</div>
                  {[
                    ["INSS Patronal (28%)", moeda(totalINSSPatFolhaEdit), "#0B2D50"],
                    ["FGTS (8%)", moeda(folhaEdit.funcionarios?.reduce((s,f)=>s+f.fgts,0)??0), "#0B2D50"],
                  ].map(([l,v,c])=>(
                    <div key={l} style={{ display:"flex", justifyContent:"space-between", padding:"5px 0", borderBottom:"0.5px solid #F0F2F7", fontSize:13 }}>
                      <span style={{ color:"#555" }}>{l}</span>
                      <span style={{ fontWeight:600, color:c, fontVariantNumeric:"tabular-nums" }}>{v}</span>
                    </div>
                  ))}
                  <div style={{ display:"flex", justifyContent:"space-between", padding:"8px 0 0", fontSize:14, fontWeight:700 }}>
                    <span>Custo Total Empresa</span>
                    <span style={{ color:"#E24B4A", fontVariantNumeric:"tabular-nums" }}>{moeda(totalBrutoFolhaEdit + totalINSSPatFolhaEdit)}</span>
                  </div>
                </div>
                <div style={{ gridColumn:"1/-1" }}>
                  <label data-arato-label="true" style={S.label}>Observações da Folha</label>
                  <textarea rows={3} value={folhaEdit.obs??""} onChange={e=>setFolhaEdit(p=>({...p,obs:e.target.value}))}
                    style={{ ...S.inp, width:"100%", resize:"vertical" }} />
                </div>
              </div>
            )}

            </fieldset>

            {repPlano && (
              <div data-folha-modal="true" style={S.overlay} onClick={() => !saving && setRepPlano(null)}>
                <div data-folha-dialog="true" style={{ ...S.modal, width: "min(96vw,900px)" }} onClick={e => e.stopPropagation()}>
                  <h3 style={{ margin: "0 0 4px", fontSize: 16, color: "#0B2D50" }}>Reprocessar folha de {nomeMes(folhaEdit.competencia ?? "")}</h3>
                  <div style={{ fontSize: 12, color: "#555", marginBottom: 12 }}>
                    Confira o que vai mudar no Contas a Pagar. Títulos com valor igual não são mexidos.{repAdiNovos > 0 ? ` ${repAdiNovos} adiantamento(s) lançado(s) depois do fechamento serão descontados.` : ""}
                  </div>
                  {(() => {
                    const fmt = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
                    const muda = repPlano.filter(p => p.tipo !== "sem_mudanca");
                    const ROT: Record<string, { t: string; c: string; bg: string }> = {
                      atualizar: { t: "Atualiza o título", c: "#0B2D50", bg: "#D5E8F5" },
                      criar: { t: "Cria título", c: "#166534", bg: "#DCFCE7" },
                      cancelar: { t: "Cancela título (em aberto)", c: "#6B21A8", bg: "#F3E8FF" },
                      pendencia_pago_maior: { t: "Título já pago — não muda", c: "#9A3412", bg: "#FFEDD5" },
                      desconto: { t: "Recebeu a mais — desconto", c: "#7A4300", bg: "#FBF3E0" },
                    };
                    if (!muda.length) return <div style={{ padding: 16, background: "#F4F6FA", borderRadius: 8, fontSize: 13 }}>Nada muda no Contas a Pagar: os valores recalculados são iguais aos títulos atuais.</div>;
                    return (
                      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                        <thead><tr>{["Funcionário / título", "O que acontece", "Antes", "Depois", ""].map((h, i) => <th key={i} style={{ ...S.th, textAlign: i >= 2 && i <= 3 ? "right" : "left" }}>{h}</th>)}</tr></thead>
                        <tbody>
                          {muda.map((p, i) => (
                            <tr key={i}>
                              <td style={S.td}>{p.nome}</td>
                              <td style={S.td}><span style={{ fontSize: 11, fontWeight: 700, color: ROT[p.tipo].c, background: ROT[p.tipo].bg, borderRadius: 4, padding: "2px 7px" }}>{ROT[p.tipo].t}</span>
                                {p.tipo === "pendencia_pago_maior" && <div style={{ fontSize: 11, color: "#9A3412", marginTop: 3 }}>Falta pagar {fmt(p.diferenca ?? 0)}: reabra (estorne) o título no Contas a Pagar e reprocesse.</div>}
                              </td>
                              <td style={{ ...S.td, textAlign: "right" }}>{fmt(p.antes)}</td>
                              <td style={{ ...S.td, textAlign: "right", fontWeight: 600 }}>{fmt(p.depois)}</td>
                              <td style={S.td}>
                                {p.tipo === "desconto" && p.funcionario_id && repDesc[String(p.funcionario_id)] && (
                                  <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                                    <span style={{ fontSize: 11, color: "#555" }}>Descontar</span>
                                    <input value={repDesc[String(p.funcionario_id)].valor} onChange={e => setRepDesc(d => ({ ...d, [String(p.funcionario_id)]: { ...d[String(p.funcionario_id)], valor: e.target.value } }))}
                                      style={{ ...S.inp, width: 100, textAlign: "right" }} />
                                    <span style={{ fontSize: 11, color: "#555" }}>na folha de</span>
                                    <InputData type="month" value={repDesc[String(p.funcionario_id)].competencia} onChange={e => setRepDesc(d => ({ ...d, [String(p.funcionario_id)]: { ...d[String(p.funcionario_id)], competencia: e.target.value } }))}
                                      style={{ ...S.inp, width: 140 }} />
                                  </div>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    );
                  })()}
                  {repErro && <div style={{ background: "#FCEBEB", color: "#791F1F", border: "0.5px solid #F5C6C6", borderRadius: 8, padding: "8px 12px", fontSize: 12, marginTop: 12 }}>{repErro}</div>}
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
                    <OperationalButton data-arato-button="secondary" onClick={() => setRepPlano(null)} style={S.btn("#F4F6FA", "#555")} disabled={saving}>Voltar</OperationalButton>
                    <OperationalButton data-arato-button="primary" onClick={() => reprocessarFolha(false)} style={S.btn("#1A4870")} disabled={saving}>{saving ? "Reprocessando..." : "Confirmar reprocessamento"}</OperationalButton>
                  </div>
                </div>
              </div>
            )}

            <div className={folhaStyles.modalFooter} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginTop:20, borderTop:"0.5px solid #DDE2EE", paddingTop:16 }}>
              <div style={{ display:"flex", gap:8 }}>
                {folhaEdit.id && folhaEdit.status === "fechado" && (
                  <OperationalButton data-arato-button="secondary" onClick={reabrirFolha} title="Volta a folha inteira para rascunho: apaga os títulos reais e relança como previsão. Use só para refazer do zero."
                    style={{ ...S.btn("#F4F6FA","#555"), border:"0.5px solid #DDE2EE", fontSize:12 }} disabled={saving}>
                    {saving ? "Abrindo..." : "↩ Reabrir (refazer do zero)"}
                  </OperationalButton>
                )}
                {folhaEdit.id && (
                  <OperationalButton data-arato-button="secondary" onClick={()=>{ setRepFolha(folhaEdit as Folha); setRepNMeses(1); setRepCopiarVariaveis(false); setModalFolha(false); setModalRep(true); }} style={{ ...S.btn("#F4F6FA","#555"), border:"0.5px solid #DDE2EE" }}>
                    ↻ Replicar Folha
                  </OperationalButton>
                )}
                {folhaEdit.id && (
                  <OperationalButton data-arato-button="secondary" onClick={() => excluirFolha()} style={{ ...S.btn("#FEE2E2","#B91C1C"), border:"0.5px solid #F5B5B5" }} disabled={saving}>
                    🗑 Excluir Folha
                  </OperationalButton>
                )}
              </div>
              <div style={{ display:"flex", gap:8 }}>
                <OperationalButton data-arato-button="secondary" onClick={()=>setModalFolha(false)} style={S.btn("#F4F6FA","#555")}>Cancelar</OperationalButton>
                {folhaEdit.status !== "fechado" && (
                  <OperationalButton data-arato-button="primary" onClick={salvarFolha} style={S.btn("#1A4870")} disabled={saving}>{saving ? "Salvando..." : "Salvar Folha"}</OperationalButton>
                )}
                {folhaEdit.id && folhaEdit.status === "fechado" && podeReprocessar && (
                  <OperationalButton data-arato-button="primary" onClick={() => reprocessarFolha(true)} style={S.btn("#1A4870")} disabled={saving}>{saving ? "Calculando..." : "⟳ Reprocessar Folha"}</OperationalButton>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════ MODAL REPLICAR ══════════════ */}
      {modalRep && repFolha && (
        <div data-folha-modal="true" style={S.overlay} onClick={()=>setModalRep(false)}>
          <div data-folha-dialog="true" style={{ ...S.modal, width:"min(96vw,440px)" }} onClick={e=>e.stopPropagation()}>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:20 }}>
              <h2 data-arato-h2="true" style={{ margin:0, fontSize:16, color:"#0B2D50" }}>Replicar Folha</h2>
              <OperationalButton data-arato-button="icon" onClick={()=>setModalRep(false)} style={{ background:"none", border:"none", fontSize:20, cursor:"pointer", color:"#888" }}>×</OperationalButton>
            </div>
            <p style={{ fontSize:13, color:"#555", marginTop:-8, marginBottom:16 }}>
              Copia a estrutura da folha de <strong>{nomeMes(repFolha.competencia)}</strong>{repFolha.empresa_id ? ` (${empresasMap[repFolha.empresa_id] ?? "empresa"})` : ""} para as próximas competências como rascunho. Adiantamentos e descontos eventuais zerados. Competências já existentes serão preservadas.
            </p>
            <div style={{ marginBottom:20 }}>
              <label data-arato-label="true" style={S.label}>Replicar para as próximas</label>
              <div style={{ display:"flex", alignItems:"center", gap:12 }}>
                <input type="number" min={1} max={12} value={repNMeses} onChange={e=>setRepNMeses(Math.min(12,Math.max(1,parseInt(e.target.value)||1)))} style={{ ...S.inp, width:80, textAlign:"center", fontSize:16, fontWeight:700 }} />
                <span style={{ fontSize:13, color:"#555" }}>competência{repNMeses>1?"s":""}</span>
              </div>
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, marginBottom: 16 }}>
              <input type="checkbox" checked={repCopiarVariaveis} onChange={e => setRepCopiarVariaveis(e.target.checked)} />
              Repetir horas extras e gratificação incluída no salário da folha de origem
            </label>
            {repNMeses > 0 && (() => {
              const [ano, mes] = repFolha.competencia.split("-").map(Number);
              const meses = Array.from({ length: repNMeses }, (_, i) => {
                const dt = new Date(ano, mes - 1 + i + 1, 1);
                return `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,"0")}`;
              });
              return (
                <div style={{ background:"#F0F7FF", borderRadius:8, padding:"10px 14px", marginBottom:20, border:"0.5px solid #C5DCF5" }}>
                  <div style={{ fontSize:11, fontWeight:700, color:"#1A4870", marginBottom:6, textTransform:"uppercase", letterSpacing:1 }}>Competências que serão criadas</div>
                  <div style={{ display:"flex", flexWrap:"wrap", gap:6 }}>
                    {meses.map(m => <span key={m} style={{ fontSize:12, fontWeight:600, background:"#1A4870", color:"#fff", borderRadius:4, padding:"3px 10px" }}>{nomeMes(m)}</span>)}
                  </div>
                </div>
              );
            })()}
            <div style={{ display:"flex", justifyContent:"flex-end", gap:8, borderTop:"0.5px solid #DDE2EE", paddingTop:16 }}>
              <OperationalButton data-arato-button="secondary" onClick={()=>setModalRep(false)} style={S.btn("#F4F6FA","#555")}>Cancelar</OperationalButton>
              <OperationalButton data-arato-button="secondary" onClick={replicarFolha} style={S.btn("#1A4870")} disabled={saving}>{saving?"Replicando...":"Replicar"}</OperationalButton>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════ MODAL ADIANTAMENTO ══════════════ */}
      {corrAdi && (() => {
        const fmt = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
        const mudar = (p: Partial<NonNullable<typeof corrAdi>>) => { setCorrAdi(c => c && ({ ...c, ...p })); setCorrPlano(null); };
        const texto: Record<PlanoCorrecao["tipo"], (i: PlanoCorrecao) => string> = {
          atualizar: i => `Salário em aberto: de ${fmt(i.antes)} para ${fmt(i.depois)}`,
          pagar_diferenca: i => `Salário já pago: recebeu a menos. Gera título de ${fmt(i.diferenca)} a pagar`,
          descontar: i => `Salário já pago: recebeu a mais. Desconta ${fmt(i.diferenca)} na competência escolhida`,
          pendente: i => `Sem folha fechada: ${fmt(i.diferenca)} volta a pendente e será descontado ao fechar a folha`,
        };
        return (
          <div data-folha-modal="true" style={S.overlay}>
            <div data-folha-dialog="true" style={{ ...S.modal, width: "min(96vw,560px)" }} onClick={e=>e.stopPropagation()}>
              <h2 data-arato-h2="true" style={{ margin:"0 0 4px", fontSize:16, color:"#0B2D50" }}>Corrigir adiantamento descontado</h2>
              <p style={{ fontSize:12, color:"#888", margin:"0 0 16px" }}>Salário já pago não muda: a diferença vira um título ou um desconto novo. A correção fica no histórico da folha.</p>
              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
                <div style={{ gridColumn:"1 / -1" }}>
                  <label data-arato-label="true" style={S.label}>Funcionário *</label>
                  <SelectField value={corrAdi.funcionario_id} onChange={e=>mudar({ funcionario_id: e.target.value })} style={{ ...S.inp, width:"100%" }}>
                    {funcionarios.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}
                  </SelectField>
                </div>
                <div><label data-arato-label="true" style={S.label}>Data *</label><InputData type="date" value={corrAdi.data} onChange={e=>mudar({ data: e.target.value })} style={{ ...S.inp, width:"100%" }} /></div>
                <div><label data-arato-label="true" style={S.label}>Valor (R$) *</label><input value={corrAdi.valor} onChange={e=>mudar({ valor: e.target.value })} style={{ ...S.inp, width:"100%", textAlign:"right" }} /></div>
                <div><label data-arato-label="true" style={S.label}>Descontar em *</label><InputData type="month" value={corrAdi.competencia_ref} onChange={e=>mudar({ competencia_ref: e.target.value })} style={{ ...S.inp, width:"100%" }} /></div>
                <div><label data-arato-label="true" style={S.label}>Descrição</label><input value={corrAdi.descricao} onChange={e=>setCorrAdi(c => c && ({ ...c, descricao: e.target.value }))} style={{ ...S.inp, width:"100%" }} /></div>
                <div style={{ gridColumn:"1 / -1" }}><label data-arato-label="true" style={S.label}>Motivo da correção *</label><input value={corrAdi.motivo} onChange={e=>setCorrAdi(c => c && ({ ...c, motivo: e.target.value }))} placeholder="Ex.: valor digitado errado" style={{ ...S.inp, width:"100%" }} /></div>
              </div>
              {corrPlano && (
                <div style={{ marginTop:14, background:"#F4F6FA", borderRadius:8, padding:12, fontSize:12 }}>
                  <div style={{ fontWeight:700, color:"#0B2D50", marginBottom:6 }}>O que vai mudar</div>
                  {corrPlano.length === 0 && <div style={{ color:"#555" }}>Nenhum salário muda. Só os dados do adiantamento serão atualizados.</div>}
                  {corrPlano.map((i, k) => <div key={k} style={{ marginBottom:4, color:"#1a1a1a" }}><strong>{i.nome}</strong> · {nomeMes(i.competencia)}: {texto[i.tipo](i)}</div>)}
                  {corrPlano.some(i => i.tipo === "pagar_diferenca") && (
                    <div style={{ marginTop:8 }}><label data-arato-label="true" style={S.label}>Vencimento do título da diferença</label><InputData type="date" value={corrAdi.vencimento} onChange={e=>setCorrAdi(c => c && ({ ...c, vencimento: e.target.value }))} style={{ ...S.inp, width:180 }} /></div>
                  )}
                  {corrPlano.some(i => i.tipo === "descontar") && (
                    <div style={{ marginTop:8 }}><label data-arato-label="true" style={S.label}>Competência do desconto</label><InputData type="month" value={corrAdi.competencia_desconto} onChange={e=>setCorrAdi(c => c && ({ ...c, competencia_desconto: e.target.value }))} style={{ ...S.inp, width:180 }} /></div>
                  )}
                </div>
              )}
              {corrErro && <div style={{ marginTop:12, background:"#FCEBEB", color:"#791F1F", borderRadius:8, padding:"8px 12px", fontSize:12 }}>{corrErro}</div>}
              <div style={{ display:"flex", justifyContent:"flex-end", gap:8, marginTop:18 }}>
                <OperationalButton data-arato-button="secondary" onClick={()=>setCorrAdi(null)} style={S.btn("#F4F6FA","#555")} disabled={saving}>Cancelar</OperationalButton>
                {corrPlano
                  ? <OperationalButton data-arato-button="primary" onClick={()=>enviarCorrecaoAdi(false)} style={S.btn("#1A4870")} disabled={saving}>{saving ? "Gravando…" : "Confirmar correção"}</OperationalButton>
                  : <OperationalButton data-arato-button="primary" onClick={()=>enviarCorrecaoAdi(true)} style={S.btn("#1A4870")} disabled={saving}>{saving ? "Calculando…" : "Ver o que vai mudar"}</OperationalButton>}
              </div>
            </div>
          </div>
        );
      })()}

      {modalAdi && (
        <div data-folha-modal="true" style={S.overlay} onClick={()=>setModalAdi(false)}>
          <div className={folhaStyles.movementModal} role="dialog" aria-modal="true" aria-labelledby="adiantamento-dialog-title" data-folha-dialog="true" style={{ ...S.modal, width: "min(96vw,680px)" }} onClick={e=>e.stopPropagation()}>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:20 }}>
              <h2 id="adiantamento-dialog-title" data-arato-h2="true" style={{ margin:0, fontSize:16, color:"#0B2D50" }}>{adiEdit.id ? "Editar Adiantamento" : "Novo Adiantamento"}</h2>
              <OperationalButton data-arato-button="icon" onClick={()=>setModalAdi(false)} style={{ background:"none", border:"none", fontSize:20, cursor:"pointer", color:"#888" }}>×</OperationalButton>
            </div>
            <p style={{ fontSize:12, color:"#888", marginTop:-12, marginBottom:16 }}>O CP é gerado na hora, já baixado na conta escolhida.</p>

            <div className={folhaStyles.movementFields} data-arato-fields="true" style={{ display:"grid", gap:14 }}>
              <div className={folhaStyles.fullWidth}>
                <label data-arato-label="true" style={S.label}>Funcionário *</label>
                <SelectField value={adiEdit.funcionario_id??""} onChange={e=>setAdiEdit(p=>({...p,funcionario_id:e.target.value}))} style={{ ...S.inp, width:"100%" }}>
                  <option value="">Selecionar...</option>
                  {funcionarios.map(f=><option key={f.id} value={f.id}>{f.nome}</option>)}
                </SelectField>
              </div>
              <div className={folhaStyles.fullWidth} data-arato-fields="true" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
                <div>
                  <label data-arato-label="true" style={S.label}>Data *</label>
                  <InputData type="date" value={adiEdit.data??""} onChange={e=>setAdiEdit(p=>({...p,data:e.target.value}))} style={{ ...S.inp, width:"100%" }} />
                </div>
                <div>
                  <label data-arato-label="true" style={S.label}>Valor (R$) *</label>
                  <input type="number" value={adiEdit.valor??""} onChange={e=>setAdiEdit(p=>({...p,valor:parseFloat(e.target.value)||0}))} style={{ ...S.inp, width:"100%" }} placeholder="0,00" />
                </div>
              </div>
              <div>
                {adiEdit.tipo === "decimo_terceiro" ? (<>
                  <label data-arato-label="true" style={S.label}>Ano do 13º *</label>
                  <input type="number" min={2000} max={2100} disabled={!!adiEdit.id} value={anoDaCompetencia13(adiEdit.competencia_ref) ?? ""} onChange={e=>{ const a = parseInt(e.target.value); setAdiEdit(p=>({...p,competencia_ref: a >= 2000 && a <= 2100 ? competencia13(a) : undefined})); }} style={{ ...S.inp, width:"100%" }} />
                  <span style={{ fontSize:11, color:"#888" }}>Não é descontado no salário: abate a 1ª parcela do 13º desse ano (o que passar vai para a 2ª), em Folha → 13º Salário.</span>
                  {adiEdit.funcionario_id && anoDaCompetencia13(adiEdit.competencia_ref) && (() => {
                    const ja = adiantamentos.filter(a => a.tipo === "decimo_terceiro" && a.funcionario_id === adiEdit.funcionario_id && a.competencia_ref === adiEdit.competencia_ref && a.status !== "cancelado" && a.id !== adiEdit.id).reduce((t, a) => t + a.valor, 0);
                    return ja > 0 ? <div style={{ marginTop:6, fontSize:11, color:"#0B2D50" }}>Já adiantado do 13º de {anoDaCompetencia13(adiEdit.competencia_ref)}: {moeda(ja)}</div> : null;
                  })()}
                </>) : (<>
                <label data-arato-label="true" style={S.label}>{adiEdit.tipo === "gratificacao" ? "Competência da gratificação *" : "Descontar na competência"}</label>
                <InputData type="month" value={adiEdit.competencia_ref??""} onChange={e=>setAdiEdit(p=>({...p,competencia_ref:e.target.value}))} style={{ ...S.inp, width:"100%" }} />
                <span style={{ fontSize:11, color:"#888" }}>{adiEdit.tipo === "gratificacao" ? "Mês da gratificação; o valor é abatido do título separado no CP" : "Mês onde o valor será descontado do salário"}</span>
                </>)}
                {adiEdit.tipo === "gratificacao" && adiEdit.funcionario_id && adiEdit.competencia_ref && (
                  <div style={{ marginTop:6, fontSize:11, color: adiGratInfo.lancada > 0 ? "#0B2D50" : "#791F1F" }}>
                    {adiGratInfo.lancada > 0
                      ? `Gratificação lançada: ${moeda(adiGratInfo.lancada)} · já adiantado: ${moeda(adiGratInfo.adiantado)} · disponível: ${moeda(adiGratInfo.disponivel)}`
                      : "Nenhuma gratificação lançada para este funcionário nessa competência (Cadastros, Funcionários, aba Premiações)."}
                    {(adiEdit.valor ?? 0) > adiGratInfo.disponivel + 0.005 && adiGratInfo.lancada > 0 && <div style={{ color:"#791F1F" }}>Excede o disponível: lance o excedente manualmente como empréstimo a terceiros.</div>}
                  </div>
                )}
              </div>
              <div>
                <label style={S.label}>Tipo de adiantamento</label>
                <select aria-label="Tipo de adiantamento" value={adiEdit.tipo ?? "salario"} onChange={e=>{ const t = e.target.value as "salario"|"gratificacao"|"decimo_terceiro";
                  // Trocar de/para 13º troca a competência: AAAA-13 (ano) × AAAA-MM (mês)
                  setAdiEdit(p=>({...p, tipo:t, competencia_ref: t === "decimo_terceiro" ? competencia13(Number(String(p.data || hojeLocal()).slice(0,4))) : anoDaCompetencia13(p.competencia_ref) ? compAtual() : p.competencia_ref })); }} style={{ ...S.inp, width:"100%" }}>
                  <option value="salario">Salário</option>
                  <option value="gratificacao">Gratificação (de uma competência lançada)</option>
                  <option value="decimo_terceiro">13º salário (abate a 1ª parcela do ano)</option>
                </select>
                {adiEdit.id && <div style={{ fontSize:10, color:"#666", marginTop:3 }}>Trocar o tipo muda só de onde o valor é descontado. O título no Contas a Pagar fica como está.</div>}
              </div>
              {!adiEdit.id && (
                <div className={folhaStyles.fullWidth} style={{ fontSize:11, color:"#555", background:"#F4F6FA", borderRadius:8, padding:"8px 10px" }}>
                  O adiantamento entra <b>em aberto</b> no Contas a Pagar e é baixado normalmente quando for pago. Se foi uma compra para o funcionário, use depois <b>Usar como pagamento</b> nesta lista.
                </div>
              )}
              <div className={folhaStyles.fullWidth}>
                <label data-arato-label="true" style={S.label}>Descrição / Motivo</label>
                <input type="text" value={adiEdit.descricao??""} onChange={e=>setAdiEdit(p=>({...p,descricao:e.target.value}))} style={{ ...S.inp, width:"100%" }} placeholder="Ex: Adiantamento quinzenal" />
              </div>
            </div>

            <div style={{ display:"flex", justifyContent:"flex-end", gap:8, marginTop:20, borderTop:"0.5px solid #DDE2EE", paddingTop:16 }}>
              <OperationalButton data-arato-button="secondary" onClick={()=>setModalAdi(false)} style={S.btn("#F4F6FA","#555")}>Cancelar</OperationalButton>
              <OperationalButton data-arato-button="primary" onClick={salvarAdiantamento} style={S.btn("#1A4870")} disabled={saving}>{saving ? "Salvando..." : adiEdit.id ? "Salvar Alterações" : "Registrar, Gerar CP e Baixar"}</OperationalButton>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════ MODAL GRATIFICAÇÃO ══════════════ */}
      {modalPrem && (
        <div data-folha-modal="true" style={S.overlay} onClick={()=>setModalPrem(false)}>
          <div className={folhaStyles.movementModal} role="dialog" aria-modal="true" aria-labelledby="gratificacao-dialog-title" data-folha-dialog="true" style={{ ...S.modal, width: "min(96vw,680px)" }} onClick={e=>e.stopPropagation()}>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:20 }}>
              <h2 id="gratificacao-dialog-title" data-arato-h2="true" style={{ margin:0, fontSize:16, color:"#0B2D50" }}>{premEdit.id ? "Editar Gratificação" : "Nova Gratificação"}</h2>
              <OperationalButton data-arato-button="icon" onClick={()=>setModalPrem(false)} style={{ background:"none", border:"none", fontSize:20, cursor:"pointer", color:"#888" }}>×</OperationalButton>
            </div>
            <p style={{ fontSize:12, color:"#888", marginTop:-12, marginBottom:16 }}>A gratificação gera um título separado no Contas a Pagar, vinculado ao funcionário e à competência.</p>

            <div className={folhaStyles.movementFields} data-arato-fields="true" style={{ display:"grid", gap:14 }}>
              <div className={folhaStyles.fullWidth}>
                <label data-arato-label="true" style={S.label}>Funcionário *</label>
                <SelectField value={premEdit.funcionario_id??""} onChange={e=>setPremEdit(p=>({...p,funcionario_id:e.target.value}))} style={{ ...S.inp, width:"100%" }}>
                  <option value="">Selecionar...</option>
                  {funcionarios.map(f=><option key={f.id} value={f.id}>{f.nome}</option>)}
                </SelectField>
              </div>
              <div className={folhaStyles.fullWidth} data-arato-fields="true" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
                <div>
                  <label data-arato-label="true" style={S.label}>Mês de referência *</label>
                  <InputData type="month" value={premEdit.mes_referencia??""} onChange={e=>setPremEdit(p=>({...p,mes_referencia:e.target.value}))} style={{ ...S.inp, width:"100%" }} />
                </div>
                <div>
                  <label data-arato-label="true" style={S.label}>Valor (R$) *</label>
                  <input type="number" value={premEdit.valor??""} onChange={e=>setPremEdit(p=>({...p,valor:parseFloat(e.target.value)||0}))} style={{ ...S.inp, width:"100%" }} placeholder="0,00" />
                </div>
              </div>
              <div>
                <label data-arato-label="true" style={S.label}>Vencimento no CP</label>
                <InputData value={premEdit.data_pagamento ?? vencimentoSalario(premEdit.mes_referencia || compAtual())} onChange={e=>setPremEdit(p=>({...p,data_pagamento:e.target.value}))} style={{ ...S.inp, width:"100%" }} />
              </div>
              <div>
                <label data-arato-label="true" style={S.label}>Descrição *</label>
                <input type="text" value={premEdit.descricao??""} onChange={e=>setPremEdit(p=>({...p,descricao:e.target.value}))} style={{ ...S.inp, width:"100%" }} placeholder="Ex: Gratificação de produtividade, Bônus colheita..." />
              </div>
            </div>

            <div style={{ display:"flex", justifyContent:"flex-end", gap:8, marginTop:20, borderTop:"0.5px solid #DDE2EE", paddingTop:16 }}>
              <OperationalButton data-arato-button="secondary" onClick={()=>setModalPrem(false)} style={S.btn("#F4F6FA","#555")}>Cancelar</OperationalButton>
              <OperationalButton data-arato-button="primary" onClick={salvarPremiacao} style={S.btn("#C9921B")} disabled={saving}>{saving ? "Salvando..." : premEdit.id ? "Salvar Alterações" : "Salvar Gratificação"}</OperationalButton>
            </div>
          </div>
        </div>
      )}

      {revisaoAusencia && <div data-arato-overlay="true" className={folhaStyles.decisionOverlay}>
        <div role="dialog" aria-modal="true" aria-labelledby="confirmar-ausencia-titulo" className={folhaStyles.decisionModal} data-arato-dialog="drawer">
          <h2 id="confirmar-ausencia-titulo">Confirmar ausência em {nomeMes(revisaoAusencia.comp)}</h2>
          <p>Registre por que {revisaoAusencia.funcs.length === 1 ? "este funcionário deve" : "esses funcionários devem"} ficar fora da folha nesta competência.</p>
          <ul>{revisaoAusencia.funcs.map(f => <li key={f.id}>{f.nome}</li>)}</ul>
          <label htmlFor="motivo-ausencia">Motivo da ausência *</label>
          <textarea id="motivo-ausencia" autoFocus maxLength={1000} rows={3} value={motivoAusencia} onChange={e => setMotivoAusencia(e.target.value)} placeholder="Explique por que a ausência na folha é esperada neste mês." style={{ ...S.inp, width: "100%" }} />
          <p>A confirmação organiza os avisos. Não altera a folha, o cadastro nem impede uma inclusão manual posterior.</p>
          {erroRevisao && <p role="alert">{erroRevisao}</p>}
          <div className={folhaStyles.divergenceActions}>
            <OperationalButton disabled={salvandoRevisao} onClick={() => setRevisaoAusencia(null)} style={S.btn("#F4F6FA", "#555")}>Cancelar</OperationalButton>
            <OperationalButton disabled={salvandoRevisao || motivoAusencia.trim().length < 3} onClick={() => decidirAusencia(revisaoAusencia.comp, revisaoAusencia.funcs, "confirmar_fora")} style={S.btn("#1A4870")}>{salvandoRevisao ? "Registrando…" : "Confirmar fora neste mês"}</OperationalButton>
          </div>
        </div>
      </div>}

    </div>
  );
}
