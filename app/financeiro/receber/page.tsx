"use client";
import { fetchFinanceiro } from "../../../lib/financeiro/requisicao";
import { movimentoEntreContas } from "../../../lib/financeiro/visibilidade-cp";
import {useOperationalPresentation} from '../../../components/arato-layout/presentation-mode';
import NativeActionOrbit from '../../../components/arato-layout/NativeActionOrbit';
import NativeRecordPanel from '../../../components/arato-layout/NativeRecordPanel';
import NativeFocusPicker from '../../../components/arato-layout/NativeFocusPicker';
import EntryOutline from '../../../components/arato-layout/EntryOutline';

import { motivoBloqueioExclusao, notaDoTitulo } from "../../../lib/financeiro/bloqueio-exclusao";
import ModalCadastroFornecedor from "../../../components/fiscal/ModalCadastroFornecedor";
import { hojeLocal } from "../../../lib/data-local";
import { carregarIdentidadesTitulos } from "../../../lib/financeiro/identidades-titulos";
import { carregarUsuariosTitulos } from "../../../lib/financeiro/usuarios-titulos";
import { textoQuemBaixou, useQuemBaixou } from "../../../lib/financeiro/quem-baixou";
import { OperationalButton, OperationalFilters, OperationalGrid, OperationalHeading } from "../../../components/OperationalUI";
// ═══════════════════════════════════════════════════════════════════════════
// Contas a Receber — unificado (Produtor + Empresa). Promovida de piloto pra
// tela real em 01/10/2026, a pedido do dono: "reunificar os lançamentos de
// PF e PJ no financeiro e tratar somente F.C. separadamente".
//
// Lista vem de rel_lancamentos (tipo='receber'), trazendo Produtor e Empresa
// juntos (coluna Origem). Ações (Baixar/Reprogramar/Reabrir/Novo) chamam as
// MESMAS rotinas que já existiam nas duas telas separadas — nada de lógica
// financeira nova:
//   Produtor: baixarLancamento()/reabrirLancamento()/atualizarLancamento()/
//             criarLancamento() (lib/db.ts)
//   Empresa:  fetch /api/empresa-lancamentos/baixar (acao baixar/reabrir/
//             reprogramar) + criarEmpresaLancamento()
//
// A versão antiga (só produtor) fica guardada em page.legado.tsx — NÃO é
// rota, só referência. app/empresas/receber/page.tsx (a tela separada de
// Empresa) também fica, intocada, mas sem link no menu — essa tela aqui
// cobre o mesmo dado agora.
//
// Validado antes como piloto: relatório (filtra, gera documento) nunca fica
// dentro da tela de lançamento — isso tem ambiente próprio em Financeiro →
// Relatórios. Esta tela é só grid de trabalho: carrega direto (período
// padrão hoje até +3 meses), filtros como barra sempre visível.
//
// Baixar em Lote (01/10/2026): mesma lógica do Contas a Pagar (ver
// app/financeiro/pagar/page.tsx) — seleção via checkbox, barra flutuante,
// modal com data/conta únicas + multa/juros/desconto por título. Cada baixa
// chama a mesma rotina de sempre conforme a origem (produtor/empresa).
//
// Criar Borderô (01/10/2026): mesma seleção, agrupa títulos sem baixar
// (status inalterado, só ganham lote_id); "Confirmar Pagamento" depois
// define data+conta e baixa tudo de uma vez via /api/financeiro/bordero-acao.
// Aceita Produtor e Empresa no mesmo borderô (Seção 317 — origem_tabela em
// pagamento_lote_itens).
// ═══════════════════════════════════════════════════════════════════════════
import SelectField from "../../../components/SelectField";
import InputData from "../../../components/InputData";
import GridPagination, { useGridPagination } from "../../../components/GridPagination";
import { ResizeHandle } from "../../../hooks/useColumnResize";
import { confirmarAcao } from "../../../components/ConfirmarAcao";
import { useState, useEffect, useCallback, useRef, Fragment, type ReactNode } from "react";
import { fazendaDaEmpresa } from "../../../lib/fazenda-de";
import { useAuth } from "../../../components/AuthProvider";
import { supabase } from "../../../lib/supabase";
import ContextMenuColunas from "../../../components/ContextMenuColunas";
import { useColunasGrid, type ColDef } from "../../../hooks/useColunasGrid";
import ClipDocumentos from "../../../components/financeiro/ClipDocumentos";
import {
  baixarLancamento, reabrirLancamento, atualizarLancamento, atualizarEmpresaLancamento, listarContas, listarContasPorEmpresa, listarContasProdutorDaConta,
  criarLancamento, criarEmpresaLancamento, listarPessoasDaConta, listarEmpresasDaConta, listarCentrosCustoGeralDaConta,
  criarPagamentoLote, confirmarPagamentoBordero, cancelarBordero, estornarBordero, listarBorderosPendentes, listarBorderosPagos,
  listarOperacoesGerenciaisAtivasDaConta, ogDaLista, criarParcelamento, buscarLancamentoDuplicado, listarAnosSafra, listarCiclosDoCliente,
  excluirLancamento, excluirEmpresaLancamento, comContaAtual,} from "../../../lib/db";
import type { ContaBancaria, Pessoa, Empresa, CentroCusto, PagamentoLote, Lancamento, OperacaoGerencial, AnoSafra, Ciclo } from "../../../lib/supabase";
import { statusExibido } from "../../../lib/financeiro/titulos";
import { carregarCotacoesUSD, cotacaoEfetiva, ehUSD, fmtNaMoeda, fmtUSDn, valorEmReais } from "../../../lib/financeiro/moeda";
import { casaFiltroNumero, casaFiltroTexto } from "../../../lib/financeiro/filtro-colunas";
import { colunaPropriaBordero, filtrarNomeTitulo, filtrarBordero, tituloVinculado, vinculosBorderos, vencimentoBordero, itensDoBordero } from "../../../lib/financeiro/cp-grid";
import { resumoBordero } from "../../../lib/financeiro/saldo-bordero";
import TopNav from "../../../components/TopNav";
import CascadeSelector, { type CascadeValues } from "../../../components/CascadeSelector";
import AnexoDocumentos from "../../../components/AnexoDocumentos";
import SelectBusca from "../../../components/SelectBusca";
import MultiSelectDropdown from "../../../components/MultiSelectDropdown";
import InputMonetario from "../../../components/InputMonetario";
import InputNumerico from "../../../components/InputNumerico";

type RelLancamento = {
  usuario_origem?: string | null;
  id: string;
  origem_tabela: string;
  pessoa_id?: string | null;
  operacao_gerencial_id?: string | null;
  ano_safra_id?: string | null;
  ciclo_id?: string | null;
  fazenda_id: string | null;
  empresa_id: string | null;
  numero: number | null;
  nfe_numero: string | null;
  descricao: string | null;
  categoria: string | null;
  valor: number | null;
  valor_pago: number | null;
  valor_multa: number | null;
  valor_juros: number | null;
  valor_desconto: number | null;
  moeda: string | null;
  status_normalizado: string | null;
  data_vencimento: string | null;
  data_lancamento: string | null;
  lote_id: string | null;
  data_baixa: string | null;
  data_prorrogacao: string | null;
  pessoa_nome: string | null;
  empresa_nome: string | null;
  produtor_nome: string | null;
  centro_custo_nome: string | null;
  ano_safra_descricao: string | null;
  ciclo_descricao: string | null;
  operacao_gerencial_nome: string | null;
  origem_lancamento: string | null;
  conta_bancaria: string | null;
  conta_bancaria_nome: string | null;
  observacao: string | null;
};

const STATUS_OPCOES: { v: string; label: string; bg: string; color: string }[] = [
  { v: "em_aberto", label: "Aberto", bg: "#E8E8E8", color: "#0D0D0D" },
  { v: "vencido",   label: "Vencido",   bg: "#FCEBEB", color: "#791F1F" },
  { v: "parcial",   label: "Parcial",   bg: "#FBF3E0", color: "#7A5200" },
  { v: "baixado",   label: "Baixado",   bg: "#DCFCE7", color: "#166534" },
  { v: "cancelado", label: "Cancelado", bg: "#F4F6FA", color: "#555" },
];
const MOEDA_OPCOES = [
  { v: "BRL", label: "Real (R$)" },
  { v: "USD", label: "Dólar (US$)" },
  { v: "barter", label: "Barter (sacas)" },
];
const ORIGEM_OPCOES = [
  { v: "lancamentos",         label: "Produtor" },
  { v: "empresa_lancamentos", label: "Empresa" },
];

const fmtBRL = (v?: number | null) => (v ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmtData = (s?: string | null) => s ? s.split("-").reverse().join("/") : "—";
const numBR = (s: string) => parseFloat(s.replace(/\./g, "").replace(",", ".")) || 0;
const hojeISO = () => hojeLocal();
// Data local (não UTC) daqui a N dias — o filtro padrão do grid é de hoje até hoje + 60 dias.
const maisDiasLocal = (n: number) => {
  const [y, m, d] = hojeLocal().split("-").map(Number);
  const dt = new Date(y, m - 1, d + n);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
};
// Dias até o vencimento (negativo = dias em atraso) — só faz sentido pra quem
// ainda não foi baixado/cancelado.
const diasVencimento = (venc: string | null, status: string | null): number | null => {
  if (!venc || status === "baixado" || status === "cancelado") return null;
  const ms = new Date(venc + "T00:00:00").getTime() - new Date(hojeISO() + "T00:00:00").getTime();
  return Math.round(ms / 86400000);
};
const ORIGEM_LANC_LABEL: Record<string, string> = {
  nf_entrada: "NF de Entrada", nf_saida: "NF de Saída", pedido_compra: "Pedido de Compra",
  arrendamento: "Arrendamento", tesouraria: "Tesouraria", plantio: "Plantio",
  contrato_financeiro: "Contrato Financeiro", consorcio: "Consórcio", manual: "Manual",
  compra_terra: "Compra de Terra", nf_servico: "NF de Serviço", seguro: "Seguro",
  folha: "Folha de Pagamento", nf_entrada_empresa: "NF de Entrada",
};

const FORMAS_RECEBIMENTO = ["PIX", "TED", "DOC", "Boleto", "Dinheiro", "Cheque", "Cartão de Crédito", "Débito Automático", "Outros"];
// Categorias do lado Empresa (lista própria — espelha app/empresas/receber)
const CATS_CR_EMPRESA = [
  "Faturamento de Frete", "Prestação de Serviços", "Comissões", "Dividendos / Lucros", "Reembolso de Despesas", "Outros recebimentos",
];
const CATS_CR = [
  "Venda de grãos", "Venda de insumos", "Venda de animais", "Venda de imóveis",
  "Prestação de serviços", "Arrendamento recebido", "Captação de Custeio",
  "Captação de Financiamento", "Captação de Empréstimo", "Sinistro de Seguro",
  "Consórcio — Carta de Crédito", "Outros recebimentos",
];
// Deriva a categoria legada a partir do código da Operação Gerencial — mesma
// lógica da tela antiga, pra manter o campo "categoria" (usado em telas
// legadas/relatórios) coerente com a OG escolhida.
function derivarCategoriaReceita(classificacao: string): string {
  const c = classificacao ?? "";
  if (c.startsWith("1.01.01.01")) return "Venda de grãos";
  if (c.startsWith("1.01.01.02")) return "Venda de animais";
  if (c.startsWith("1.01.01.03")) return "Arrendamento recebido";
  if (c.startsWith("1.01.02"))    return "Prestação de serviços";
  if (c.startsWith("1.02.01.02")) return "Venda de imóveis";
  if (c.startsWith("1.02.01"))    return "Outros recebimentos";
  if (c.startsWith("1.03"))       return "Outros recebimentos";
  if (c.startsWith("2.02.01.02")) return "Captação de Custeio";
  if (c.startsWith("2.02.01.01")) return "Captação de Financiamento";
  if (c.startsWith("1.03.01.01")) return "Recebimento de Financiamento";
  return "Outros recebimentos";
}

const inp: React.CSSProperties = { padding: "7px 10px", border: "0.5px solid #DDE2EE", borderRadius: 8, fontSize: 13, background: "#fff" };
const lblMini: React.CSSProperties = { fontSize: 10, color: "#888", fontWeight: 600, display: "block", marginBottom: 3, textTransform: "uppercase", letterSpacing: "0.03em" };
const lbl: React.CSSProperties = { fontSize: 11, color: "#555", fontWeight: 600, display: "block", marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.03em" };

// Colunas do grid — ordem e visibilidade são escolhidas pelo usuário (botão direito no cabeçalho).
const COLS_GRID_CR: ColDef[] = [
  { key: "checkbox", label: "Selecionar", fixo: true },
  { key: "origem", label: "Origem" },
  { key: "produtor", label: "Produtor" },
  { key: "numero", label: "Nº" },
  { key: "pessoa", label: "Cliente" },
  { key: "descricao", label: "Descrição" },
  { key: "operacao", label: "Operação" },
  { key: "safra", label: "Safra" },
  { key: "ciclo", label: "Ciclo" },
  { key: "cc", label: "Centro Custo" },
  { key: "lancamento", label: "Lançamento" },
  { key: "vencimento", label: "Vencimento" },
  { key: "dias", label: "Dias" },
  { key: "venc_orig", label: "Venc. Original" },
  { key: "baixa", label: "Baixa" },
  { key: "valor", label: "Valor" },
  { key: "pago", label: "Pago" },
  { key: "saldo", label: "Saldo" },
  { key: "moeda", label: "Moeda" },
  { key: "conta", label: "Conta" },
  { key: "nf", label: "Nº NF" },
  { key: "lancado", label: "Lançado via" },
  { key: "usuario", label: "Usuário" },
  { key: "observacao", label: "Observação" },
  { key: "status", label: "Status" },
];

export default function ContasAReceberPage() {
  const nativePresentation=useOperationalPresentation();
  const columnDefinitions = COLS_GRID_CR;
  const { fazendaId, fazendaIds, contaId, emailUsuario, anoSafraVigenteId } = useAuth();
  const { visiveis: visCols, ordemTodas: ordemCols, toggle: toggleCol, moverColuna, resetar: resetarCols, w: cw, startResize } = useColunasGrid("cr", columnDefinitions);
  const [menuColunas, setMenuColunas] = useState<{ x: number; y: number } | null>(null);
  const colunasVisiveis = ordemCols.filter(k => visCols[k] !== false).map(k => columnDefinitions.find(c => c.key === k)).filter((c): c is ColDef => !!c);

  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [resultado, setResultado] = useState<RelLancamento[] | null>(null);

  // Filtros — barra sempre visível acima do grid, não popup. Default igual à
  // tela real: período hoje → +3 meses (traz vencidos acumulados também,
  // porque "vencido" não some do status mesmo com data < hoje).
  const [fOrigem,  setFOrigem]  = useState<Set<string>>(new Set());
  // Padrão: títulos em aberto (inclui vencidos e parciais) até hoje + 60 dias, sem data inicial — o que está nos campos
  // de data é exatamente o que filtra (antes a data inicial mostrava "hoje" mas os vencidos passavam por fora)
  const [fStatus,  setFStatus]  = useState<Set<string>>(() => new Set(["em_aberto"]));
  const [fAtalho, setFAtalho] = useState("");
  const [fMoeda, setFMoeda] = useState<Set<string>>(new Set());
  const [fProdutor, setFProdutor] = useState<Set<string>>(new Set());
  // Padrão: vencimentos de hoje até hoje + 60 dias (pedido do dono 25/10/2026). Vencidos ficam na aba Vencidos.
  const [fDataDe,  setFDataDe]  = useState("");
  const [fDataAte, setFDataAte] = useState(() => maisDiasLocal(60));
  // Período escolhido pelo usuário (mexeu em De/Até) vale sempre; o período automático da abertura (até hoje + 3 meses)
  // é ignorado quando se busca fornecedor/cliente ou nº de NF, para aparecerem todas as parcelas.
  const [periodoManual, setPeriodoManual] = useState(false);
  // Filtro vindo do link (painel inicial "ver"): ?filtro=vencido liga o atalho Vencidos; ?vencDe/?vencAte viram o período.
  // Antes a tela ignorava o link e abria no período padrão — o número do painel nunca batia com o da tela.
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search);
      if (q.get("filtro") === "vencido") setFStatus(new Set(["vencido"]));
      const de = q.get("vencDe"), ate = q.get("vencAte");
      if (de || ate) { if (de) setFDataDe(de); if (ate) setFDataAte(ate); setPeriodoManual(true); }
    } catch { /* sem parâmetros */ }
  }, []);

  // Ordenação — padrão por data de lançamento (não vencimento), mais recente
  // primeiro; clicar no cabeçalho da coluna alterna o campo e a direção, sem
  // precisar de nova consulta (é só reordenar o que já está carregado).
  const [ordenarPor, setOrdenarPor] = useState<"lancamento" | "vencimento">("lancamento");
  const [ordemAsc,   setOrdemAsc]   = useState(false);
  function clicarOrdenar(campo: "lancamento" | "vencimento") {
    if (ordenarPor === campo) setOrdemAsc(a => !a);
    else { setOrdenarPor(campo); setOrdemAsc(campo === "vencimento"); }
  }


  // ── Cadastros de apoio pro formulário de Novo Lançamento ──────
  const [pessoas,       setPessoas]       = useState<Pessoa[]>([]);
  const [cadPessoaAberto, setCadPessoaAberto] = useState(false);
  const [empresas,      setEmpresas]      = useState<Empresa[]>([]);
  const [centrosCusto,  setCentrosCusto]  = useState<CentroCusto[]>([]);
  useEffect(() => {
    if (!fazendaId) return;
    listarPessoasDaConta(fazendaId).then(setPessoas).catch(() => {});
    listarEmpresasDaConta(fazendaIds?.length ? fazendaIds : [fazendaId]).then(setEmpresas).catch(() => {});
    listarCentrosCustoGeralDaConta(fazendaId).then(setCentrosCusto).catch(() => {});
  }, [fazendaId, fazendaIds?.join(",")]);

  // Moeda: título USD guarda `valor` em dólar; o grid mostra o equivalente em reais (cotação do lançamento,
  // ou a PTAX corrente se faltar) e o valor real em dólar logo abaixo.
  const [cotacoes, setCotacoes] = useState<Map<string, number>>(new Map());
  const [ptax, setPtax] = useState<number | null>(null);
  useEffect(() => {
    fetch("/api/precos").then(r => r.json()).then(d => { const v = d.usdPtax ?? d.usdBrl; if (typeof v === "number" && v > 1) setPtax(v); }).catch(() => {});
  }, []);
  const cotDe = (l: { id: string }) => cotacaoEfetiva(cotacoes.get(l.id), ptax);
  const emReais = (l: { id: string; moeda: string | null }, v: number | null | undefined) => valorEmReais(v, l.moeda, cotDe(l));
  // valor_pago é sempre em reais (também nos títulos em dólar, como na tela anterior); o saldo é calculado em reais.
  // Título baixado não tem saldo: a baixa com desconto (antecipação) paga menos que o valor e quita do mesmo jeito
  const saldoBRL = (l: { id: string; moeda: string | null; valor: number | null; valor_pago: number | null; status_normalizado?: string | null }) =>
    l.status_normalizado === "baixado" ? 0
      : Math.max(0, (ehUSD(l.moeda) ? (emReais(l, l.valor) ?? l.valor ?? 0) : (l.valor ?? 0)) - (l.valor_pago ?? 0));
  // Filtros por coluna (linha sob o cabeçalho do grid)
  const [filtrosCol, setFiltrosCol] = useState<Record<string, string>>({});
  // Buscar por cliente: é o filtro do cabeçalho da coluna Cliente (28/10/2026 — o campo Buscar da barra saiu; todos os
  // filtros de texto ficam nos cabeçalhos). Continua achando pelo nome e pela descrição e, como antes, ignora o período.
  const fBusca = filtrosCol.pessoa ?? "";

  const cargaSeq = useRef(0);
  const ultimaCarga = useRef(0);
  const carregar = useCallback(async () => {
    // CP/CR são do CLIENTE (conta), nunca da fazenda: sem a conta carregada ainda, não busca nada (antes buscava só a
    // fazenda ativa e títulos das outras fazendas do cliente "apareciam e sumiam")
    if (!contaId) return;
    const seq = ++cargaSeq.current;
    setCarregando(true);
    setErro("");
    try {
      // Crédito de estorno no cartão ('receber' com status 'cartao') vive na fatura, não é conta a receber
      let q = supabase.from("rel_lancamentos").select("*").eq("tipo", "receber").neq("status_normalizado", "cartao");
      q = q.eq("conta_id", contaId);
      if (fOrigem.size > 0) q = q.in("origem_tabela", Array.from(fOrigem));
      // "Em aberto" inclui vencidos e parciais; "Vencidos" inclui em aberto com vencimento passado (o status do banco só
      // vira "vencido" no cron) — a tela refina depois, com o mesmo critério do CP
      if (fStatus.size > 0) q = q.in("status_normalizado", [...new Set([...fStatus].flatMap(st => st === "em_aberto" || st === "vencido" ? ["em_aberto", "vencido", "vencendo", "parcial"] : [st]))]);
      // Buscando cliente ou nº de NF, o período de vencimento é ignorado: aparecem todas as parcelas
      const nfBusca = (filtrosCol.nf ?? "").trim();
      // Período padrão (hoje até hoje + 60 dias) também é ignorado em atalho/status que olha o passado (Vencidos,
      // Parciais, Baixados, Barter…), senão "Vencidos" ficaria sempre vazio.
      // As datas dos campos valem exatamente; só sem período escolhido à mão a busca por cliente/nº NF e os atalhos de
      // contrato olham todas as datas (e os campos ficam vazios na tela)
      const semData = !periodoManual && (!!fBusca.trim() || !!nfBusca || ["barter", "contrato_financeiro", "compra_terra"].includes(fAtalho));
      if (!semData) {
        if (fDataDe) q = q.gte("data_vencimento", fDataDe);
        if (fDataAte) q = q.lte("data_vencimento", fDataAte);
      }
      if (nfBusca) q = q.ilike("nfe_numero", `%${nfBusca}%`);
      // O nome pode estar só na origem fiscal: aplica a busca após conferir os vínculos.
      // Todas as páginas, com ordem fixa (data + id): antes era limit(1000) por data de lançamento — acima de 1.000
      // títulos, quais entravam variava a cada carga (título "aparecia e sumia")
      q = q.order("data_lancamento", { ascending: false }).order("id");
      const regs: RelLancamento[] = [];
      for (let inicio = 0; ; inicio += 1000) {
        const { data, error } = await q.range(inicio, inicio + 999);
        if (error) throw error;
        regs.push(...((data ?? []) as RelLancamento[]));
        if (!data || data.length < 1000) break;
      }
      // Carga mais nova já começou (ex.: chegou a conta do usuário depois da 1ª carga só da fazenda): esta é descartada
      if (seq !== cargaSeq.current) return;
      const [comUsuarios, cots] = await Promise.all([carregarIdentidadesTitulos(supabase, regs).then(t => carregarUsuariosTitulos(supabase, t)), carregarCotacoesUSD(supabase, regs)]);
      if (seq !== cargaSeq.current) return;
      ultimaCarga.current = Date.now();
      setCotacoes(cots);
      setResultado(comUsuarios);
    } catch (e: unknown) {
      if (seq !== cargaSeq.current) return;
      setErro(e instanceof Error ? e.message : "Erro ao consultar rel_lancamentos — a migration da Seção 312 já foi rodada no Supabase?");
    } finally {
      if (seq === cargaSeq.current) setCarregando(false);
    }
  // Período/busca/origem/status entram nos deps pra "Atualizar" e Enter
  // sempre lerem o valor atual dos campos (sem isso, carregar() ficava com
  // uma closure velha — digitar na busca ou mudar a data não tinha efeito
  // nenhum ao clicar Atualizar). O efeito abaixo NÃO depende de carregar —
  // só de fazenda/conta — pra não disparar uma consulta nova a cada tecla.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fazendaId, fazendaIds?.join(","), contaId, fOrigem, fStatus, fDataDe, fDataAte, fBusca, filtrosCol.nf, periodoManual, fAtalho]);

  // Carrega automaticamente ao abrir a tela (período padrão) — nunca espera
  // o usuário escolher filtro primeiro. Refiltrar é sempre sobre o que já
  // está carregado; só período/busca disparam nova consulta (botão Atualizar).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { carregar(); }, [contaId ? null : fazendaId, contaId ? null : fazendaIds?.join(","), contaId]);
  // Outra pessoa pode baixar/reabrir títulos enquanto esta tela está aberta: ao voltar para a aba, recarrega se a lista
  // tiver mais de 1 minuto (antes cada usuário via a situação do momento em que abriu a tela — achado 30/10/2026)
  useEffect(() => {
    const aoVoltar = () => { if (document.visibilityState === "visible" && Date.now() - ultimaCarga.current > 60_000) carregar(); };
    document.addEventListener("visibilitychange", aoVoltar);
    window.addEventListener("focus", aoVoltar);
    return () => { document.removeEventListener("visibilitychange", aoVoltar); window.removeEventListener("focus", aoVoltar); };
  }, [carregar]);
  // Filtro de Nº NF consulta o banco sem o período (para trazer todas as parcelas da nota); espera parar de digitar
  const nfFiltroCR = (filtrosCol.nf ?? "").trim();
  const nfFiltroInicial = useRef(true);
  useEffect(() => {
    if (nfFiltroInicial.current) { nfFiltroInicial.current = false; return; }
    const t = setTimeout(() => { carregar(); }, 500);
    return () => clearTimeout(t);
  }, [nfFiltroCR]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Borderôs — pendentes (ainda não confirmados) e pagos (título já
  // quitado) ───────────────────────────────────────────────────────
  const [borderosPendentes, setBorderosPendentes] = useState<PagamentoLote[]>([]);
  const [borderosPagos, setBorderosPagos] = useState<PagamentoLote[]>([]);
  const [infoBordero, setInfoBordero] = useState<Map<string, { cliente: string | null; produtor: string | null; origem: string | null; operacao: string | null; conta: string | null }>>(new Map());
  const [popBordero, setPopBordero] = useState<{ b: PagamentoLote; x: number; y: number } | null>(null);
  const cargaBorderosSeq = useRef(0);
  const carregarBorderos = useCallback(async () => {
    const sequencia = ++cargaBorderosSeq.current;
    const fids = fazendaIds?.length ? fazendaIds : fazendaId ? [fazendaId] : [];
    if (!fids.length) { setBorderosPendentes([]); setBorderosPagos([]); setInfoBordero(new Map()); return; }
    try {
      const [pend, pagos] = await Promise.all([
        listarBorderosPendentes(fids, "receber"),
        listarBorderosPagos(fids, "receber"),
      ]);
      if (sequencia !== cargaBorderosSeq.current) return;
      setBorderosPendentes(pend);
      setBorderosPagos(pagos);
      // Cliente, produtor e origem do borderô vêm dos títulos dele (o cabeçalho do borderô não guarda cliente)
      const ids = [...new Set([...pend, ...pagos].flatMap(b => (b.itens ?? []).map(i => i.lancamento_id)))];
      const titulos: { id: string; fazenda_id: string | null; pessoa_id: string | null; pessoa_nome: string | null; produtor_nome: string | null; empresa_nome: string | null; origem_tabela: string; operacao_gerencial_nome: string | null }[] = [];
      for (let i = 0; i < ids.length; i += 100) {
        const { data, error: leituraErro } = await supabase.from("rel_lancamentos").select("id, fazenda_id, pessoa_id, pessoa_nome, produtor_nome, empresa_nome, origem_tabela, operacao_gerencial_nome").in("id", ids.slice(i, i + 100));
        if (leituraErro) throw leituraErro;
        titulos.push(...((data ?? []) as typeof titulos));
      }
      const identificados = await carregarIdentidadesTitulos(supabase, titulos);
      const porId = new Map(identificados.map(t => [`${t.origem_tabela}:${t.id}`, t]));
      const idsContas = [...new Set([...pend, ...pagos].map(b => b.conta_bancaria).filter(Boolean))] as string[];
      const { data: contasB, error: contasErro } = idsContas.length ? await supabase.from("contas_bancarias").select("id, nome").in("id", idsContas) : { data: [], error: null };
      if (contasErro) console.warn("[borderôs] contas bancárias não carregadas:", contasErro.message);
      const nomeConta = new Map((contasB ?? []).map(c => [c.id as string, c.nome as string]));
      const unicoOuVarios = (vals: (string | null)[]) => { const u = [...new Set(vals.filter(Boolean))] as string[]; return u.length <= 1 ? (u[0] ?? null) : `Vários (${u.length})`; };
      if (sequencia !== cargaBorderosSeq.current) return;
      setInfoBordero(new Map([...pend, ...pagos].map(b => {
        const ts = (b.itens ?? []).map(i => porId.get(`${i.origem_tabela ?? "lancamentos"}:${i.lancamento_id}`)).filter((t): t is NonNullable<typeof t> => !!t);
        return [b.id, {
          cliente: unicoOuVarios(ts.map(t => t.pessoa_nome)),
          produtor: unicoOuVarios(ts.map(t => t.produtor_nome ?? t.empresa_nome)),
          origem: unicoOuVarios(ts.map(t => t.origem_tabela === "lancamentos" ? "PF" : "PJ")),
          operacao: unicoOuVarios(ts.map(t => t.operacao_gerencial_nome)),
          conta: b.conta_bancaria ? nomeConta.get(b.conta_bancaria) ?? null : null,
        }];
      })));
    } catch (e: unknown) { if (sequencia === cargaBorderosSeq.current) setErro(`Erro ao carregar borderôs: ${(e as { message?: string })?.message ?? String(e)}`); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fazendaId, fazendaIds?.join(",")]);
  useEffect(() => {
    setBorderosPendentes([]); setBorderosPagos([]); setInfoBordero(new Map());
    carregarBorderos();
    return () => { cargaBorderosSeq.current++; };
  }, [carregarBorderos]);

  // Título que pertence a um borderô (pendente ou pago) não aparece solto no grid: o borderô é a unidade, como no CP.
  const todosBorderos = [...borderosPendentes, ...borderosPagos];
  const vinculos = vinculosBorderos(todosBorderos);

  // Filtro client-side de Origem/Status (instantâneo, sem nova consulta) —
  // período e busca exigem nova consulta porque mudam o WHERE no banco.
  // Ordenação também é client-side — reordena o que já está carregado.
  const textoColuna = (l: RelLancamento, k: string): string => ({
    origem: l.origem_tabela === "lancamentos" ? "PF Produtor" : "PJ Empresa",
    produtor: l.produtor_nome ?? l.empresa_nome ?? "", numero: String(l.numero ?? ""), pessoa: l.pessoa_nome ?? "",
    descricao: l.descricao ?? "", operacao: l.operacao_gerencial_nome ?? "", safra: l.ano_safra_descricao ?? "",
    ciclo: l.ciclo_descricao ?? "", cc: l.centro_custo_nome ?? "", lancamento: fmtData(l.data_lancamento),
    vencimento: fmtData(l.data_vencimento), venc_orig: l.data_prorrogacao ? fmtData(l.data_prorrogacao) : "",
    baixa: fmtData(l.data_baixa), moeda: l.moeda ?? "", conta: l.conta_bancaria_nome ?? "", nf: l.nfe_numero ?? "",
    usuario: l.usuario_origem ?? "", lancado: ORIGEM_LANC_LABEL[l.origem_lancamento ?? ""] ?? l.origem_lancamento ?? "", observacao: l.observacao ?? "",
    status: STATUS_OPCOES.find(x => x.v === statusExibido(l.status_normalizado, l.data_vencimento))?.label ?? "",
  } as Record<string, string>)[k] ?? "";
  // Colunas com filtro de texto no cabeçalho (as mesmas que textoColuna sabe ler) e o exemplo de cada uma
  const COLUNAS_TEXTO_FILTRO: Record<string, string> = {
    origem: "PF / PJ", produtor: "produtor", numero: "nº", pessoa: "nome", descricao: "descrição", operacao: "operação",
    safra: "safra", ciclo: "ciclo", cc: "centro de custo", lancamento: "dd/mm", vencimento: "dd/mm", venc_orig: "dd/mm",
    baixa: "dd/mm", moeda: "BRL/USD", conta: "conta", nf: "nº NF", lancado: "origem", usuario: "usuário", observacao: "obs.", status: "status",
  };
  const passaColunas = (l: RelLancamento, emBordero = false) => Object.entries(filtrosCol).every(([k, f]) => {
    if (!f.trim() || k === "pessoa" || (emBordero && colunaPropriaBordero(k))) return true;   // Cliente: pela busca no banco (nome e descrição)
    if (k === "valor" || k === "pago" || k === "saldo") {
      if (k === "valor") return casaFiltroNumero(l.valor, f) || (ehUSD(l.moeda) && casaFiltroNumero(emReais(l, l.valor), f));
      return casaFiltroNumero(k === "pago" ? l.valor_pago : saldoBRL(l), f);
    }
    if (k === "dias") return casaFiltroNumero(diasVencimento(l.data_vencimento, l.status_normalizado), f);
    return casaFiltroTexto(textoColuna(l, k), f);
  });
  const semDataTela = !periodoManual && (!!fBusca.trim() || !!(filtrosCol.nf ?? "").trim() || ["barter", "contrato_financeiro", "compra_terra"].includes(fAtalho));
  // Atalho, moeda, produtor e demais colunas exigem um título compatível; número e valores usam a linha do borderô.
  const passaExtras = (l: RelLancamento, emBordero = false) => {
    if (!passaColunas(l, emBordero)) return false;
    if (fMoeda.size > 0 && !fMoeda.has(l.moeda ?? "BRL")) return false;
    if (fProdutor.size > 0 && !fProdutor.has(l.produtor_nome ?? l.empresa_nome ?? "")) return false;
    if (fAtalho) {
      const aberto = l.status_normalizado !== "baixado" && l.status_normalizado !== "cancelado";
      const h = hojeISO(); const lim = new Date(`${h}T12:00:00`); lim.setDate(lim.getDate() + 7);
      if (fAtalho === "vencendo" && !(aberto && !!l.data_vencimento && l.data_vencimento >= h && l.data_vencimento <= lim.toISOString().slice(0, 10))) return false;
      if (fAtalho === "barter" && l.moeda !== "barter") return false;
      if (fAtalho !== "vencendo" && fAtalho !== "barter" && l.origem_lancamento !== fAtalho) return false;
    }
    return true;
  };
  const temExtrasBordero = !!fAtalho || fMoeda.size > 0 || fProdutor.size > 0 || Object.entries(filtrosCol).some(([k, f]) => !colunaPropriaBordero(k) && f.trim());
  const filtrosCR = { origens: fOrigem, status: fStatus, busca: fBusca, nf: filtrosCol.nf ?? "", numero: filtrosCol.numero ?? "", valor: filtrosCol.valor, pago: filtrosCol.pago, saldo: filtrosCol.saldo, de: semDataTela ? "" : fDataDe, ate: semDataTela ? "" : fDataAte, hoje: hojeISO() };
  const borderosVisiveis = todosBorderos.filter(b => filtrarBordero(b, resultado ?? [], filtrosCR)
    && (!temExtrasBordero || itensDoBordero(b, resultado ?? []).some(l => passaExtras(l, true))));
  const linhas = (resultado ?? []).filter(l => {
    if (tituloVinculado(l, vinculos) || !filtrarNomeTitulo(l, fBusca)) return false;
    if (movimentoEntreContas(l)) return false; // transferência/aplicação/ajuste da Tesouraria não é recebível
    if (fOrigem.size > 0 && !fOrigem.has(l.origem_tabela)) return false;
    if (fStatus.size > 0) {
      const st = l.status_normalizado ?? "";
      const vencidoAgora = (st === "em_aberto" || st === "vencido" || st === "vencendo" || st === "parcial") && !!l.data_vencimento && l.data_vencimento < hojeISO();
      if (!fStatus.has(st) && !(fStatus.has("vencido") && vencidoAgora) && !(fStatus.has("em_aberto") && (st === "vencido" || st === "vencendo" || st === "parcial"))) return false;
    }
    return passaExtras(l);
  }).sort((a, b) => {
    const campo = ordenarPor === "lancamento" ? "data_lancamento" : "data_vencimento";
    const da = a[campo] ?? "";
    const db = b[campo] ?? "";
    return ordemAsc ? da.localeCompare(db) : db.localeCompare(da);
  });

  // Borderô pendente/pago entra na ordem normal do grid (não fica mais fixo
  // no topo) — a "data" dele pra ordenar é a própria (vencimento/pagamento)
  // quando existe, senão a do título mais relevante dentro dele.
  type LinhaOuBordero = { kind: "lanc"; l: RelLancamento } | { kind: "bordero"; b: PagamentoLote; data: string; pago?: boolean };
  // Quem fez a baixa (popup na Baixa e no Status): busca no histórico só os títulos baixados/parciais da lista
  const quemBaixou = useQuemBaixou(linhas.filter(l => l.status_normalizado === "baixado" || l.status_normalizado === "parcial").slice(0, 1500).map(l => l.id));
  const linhasComBordero: LinhaOuBordero[] = [
    ...linhas.map((l): LinhaOuBordero => ({ kind: "lanc", l })),
    ...borderosVisiveis.map((b): LinhaOuBordero => ({ kind: "bordero", b, pago: resumoBordero(b).status === "baixado",
      data: ordenarPor === "lancamento" ? b.created_at ?? "" : vencimentoBordero(b, resultado ?? []) ?? "" })),
  ].sort((x, y) => {
    const dx = x.kind === "lanc" ? (x.l[ordenarPor === "lancamento" ? "data_lancamento" : "data_vencimento"] ?? "") : x.data;
    const dy = y.kind === "lanc" ? (y.l[ordenarPor === "lancamento" ? "data_lancamento" : "data_vencimento"] ?? "") : y.data;
    return ordemAsc ? dx.localeCompare(dy) : dy.localeCompare(dx);
  });
  const gridPagination = useGridPagination(linhasComBordero, JSON.stringify([
    [...fOrigem].sort(), [...fStatus].sort(), fBusca, fDataDe, fDataAte, ordenarPor, ordemAsc,
  ]));

  // ── Baixar (com encargos) ──────────────────────────────────
  const [modalBaixa,   setModalBaixa]   = useState<RelLancamento | null>(null);
  const [contasOpcoes, setContasOpcoes] = useState<ContaBancaria[]>([]);
  const [bValor,  setBValor]  = useState("");
  const [bData,   setBData]   = useState("");
  const [bConta,  setBConta]  = useState("");
  const [bMulta,  setBMulta]  = useState("0,00");
  const [bJuros,  setBJuros]  = useState("0,00");
  const [bDesc,   setBDesc]   = useState("0,00");
  // Classificação na baixa (cliente, safra, ciclo e operação gerencial) + nova data do saldo em recebimento parcial
  const [bNovaData, setBNovaData] = useState("");
  const [bClass, setBClass] = useState({ pessoa_id: "", ano_safra_id: "", ciclo_id: "", og_id: "" });
  const [bClassAberta, setBClassAberta] = useState(false);
  const [bSafras, setBSafras] = useState<{ id: string; descricao: string }[]>([]);
  const [bCiclos, setBCiclos] = useState<{ id: string; descricao?: string | null; cultura?: string | null; rotulo?: string }[]>([]);
  useEffect(() => {
    if (!modalBaixa || modalBaixa.origem_tabela !== "lancamentos") { setBSafras([]); return; }
    const f = modalBaixa.fazenda_id ?? fazendaId; if (!f) return;
    listarAnosSafra(f).then(a => setBSafras(a as { id: string; descricao: string }[])).catch(() => setBSafras([]));
  }, [modalBaixa?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const f = modalBaixa?.fazenda_id ?? fazendaId;
    if (!bClass.ano_safra_id || !f) { setBCiclos([]); return; }
    listarCiclosDoCliente(fazendaIds, f, bClass.ano_safra_id).then(c => setBCiclos(c as { id: string; descricao?: string | null; cultura?: string | null; rotulo?: string }[])).catch(() => setBCiclos([]));
  }, [bClass.ano_safra_id, fazendaIds]); // eslint-disable-line react-hooks/exhaustive-deps
  const [salvandoAcao, setSalvandoAcao] = useState(false);
  const [erroAcao,     setErroAcao]     = useState("");

  const saldoBase = (l: RelLancamento) => saldoBRL(l);
  // Título em dólar: o valor em reais sai da cotação do dia do pagamento, informada na baixa
  const [bCotacao, setBCotacao] = useState("");
  const saldoModal = (l: RelLancamento) => ehUSD(l.moeda)
    ? Math.max(0, Math.round((Number(l.valor ?? 0) * numBR(bCotacao) - Number(l.valor_pago ?? 0)) * 100) / 100)
    : saldoBase(l);
  const mudarCotacaoBaixa = (v: string) => {
    setBCotacao(v);
    if (!modalBaixa) return;
    const saldo = Math.max(0, Math.round((Number(modalBaixa.valor ?? 0) * numBR(v) - Number(modalBaixa.valor_pago ?? 0)) * 100) / 100);
    setBValor(Math.max(0, saldo + numBR(bMulta) + numBR(bJuros) - numBR(bDesc)).toFixed(2).replace(".", ","));
  };
  const recalcValor = (multa: string, juros: string, desc: string) => {
    if (!modalBaixa) return;
    setBValor(Math.max(0, saldoModal(modalBaixa) + numBR(multa) + numBR(juros) - numBR(desc)).toFixed(2).replace(".", ","));
  };

  async function abrirBaixa(l: RelLancamento) {
    setErroAcao("");
    setModalBaixa(l);
    setBValor(saldoBase(l).toFixed(2).replace(".", ","));
    setBCotacao(ehUSD(l.moeda) ? (cotDe(l) ?? 0).toFixed(4).replace(".", ",") : "");
    setBData(hojeISO());
    setBConta(""); setBMulta("0,00"); setBJuros("0,00"); setBDesc("0,00");
    setBNovaData("");
    setBClass({ pessoa_id: l.pessoa_id ?? "", ano_safra_id: l.ano_safra_id ?? "", ciclo_id: l.ciclo_id ?? "", og_id: l.operacao_gerencial_id ?? "" });
    setBClassAberta(!l.operacao_gerencial_id);
    try {
      // Empresa: contas da própria empresa + contas do produtor da conta (empresas pagam/recebem
      // também por contas da fazenda, que não têm empresa_id). Produtor: contas de todas as fazendas da conta.
      const contas = l.origem_tabela === "empresa_lancamentos"
        ? Array.from(new Map([
            ...(l.empresa_id ? await listarContasPorEmpresa(l.empresa_id) : []),
            ...(contaId ? await listarContasProdutorDaConta(contaId) : []),
          ].map(c => [c.id, c])).values())
        : contaId ? await listarContasProdutorDaConta(contaId) : [];
      setContasOpcoes(contas);
    } catch { setContasOpcoes([]); }
  }

  async function confirmarBaixa() {
    if (!(await confirmarAcao({ titulo: "Confirmar baixa", mensagem: "Confira valor, data e conta antes de confirmar. A baixa movimenta o saldo bancário.", perigo: false }))) return;
    if (!modalBaixa || (!bConta && modalBaixa.moeda !== "barter") || !bValor) { setErroAcao(modalBaixa?.moeda === "barter" ? "Informe o valor." : "Preencha valor e conta bancária."); return; }
    if (ehUSD(modalBaixa.moeda) && !(numBR(bCotacao) > 0)) { setErroAcao("Informe a cotação do pagamento."); return; }
    setSalvandoAcao(true);
    setErroAcao("");
    try {
      if (modalBaixa.origem_tabela === "lancamentos") {
        await baixarLancamento(modalBaixa.id, numBR(bValor), bData, bConta, {
          cotacao_usd: ehUSD(modalBaixa.moeda) ? numBR(bCotacao) : undefined,
          multa_valor: numBR(bMulta), juros_valor: numBR(bJuros), desconto_valor: numBR(bDesc), // 0 explícito: zera o que ficou gravado
          pessoa_id: bClass.pessoa_id || undefined, operacao_gerencial_id: bClass.og_id || undefined,
          ano_safra_id: bClass.ano_safra_id || undefined, ciclo_id: bClass.ciclo_id || undefined,
          nova_data_vencimento: bNovaData || undefined,
        });
      } else {
        const res = await fetchFinanceiro("/api/empresa-lancamentos/baixar", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            acao: "baixar", lancamento_id: modalBaixa.id,
            valor_pago_agora: numBR(bValor), data_baixa: bData, conta_bancaria: bConta, cotacao_usd: ehUSD(modalBaixa.moeda) ? numBR(bCotacao) : undefined,
            multa_valor: numBR(bMulta), juros_valor: numBR(bJuros), desconto_valor: numBR(bDesc),
          }),
        });
        const json = await res.json() as { ok: boolean; error?: string };
        if (!json.ok) throw new Error(json.error ?? "Erro ao baixar");
      }
      setModalBaixa(null);
      await carregar();
    } catch (e: unknown) {
      setErroAcao(e instanceof Error ? e.message : "Erro ao baixar lançamento");
    } finally {
      setSalvandoAcao(false);
    }
  }

  // ── Reprogramar ──────────────────────────────────────────────
  const [modalReprog, setModalReprog] = useState<RelLancamento | null>(null);
  const [rData,  setRData]  = useState("");
  const [rValor, setRValor] = useState("");
  const [rObs,   setRObs]   = useState("");

  function abrirReprog(l: RelLancamento) {
    setErroAcao("");
    setModalReprog(l);
    setRData(""); setRValor(""); setRObs("");
  }

  async function confirmarReprog() {
    if (!modalReprog || !rData) { setErroAcao("Informe a nova data de vencimento."); return; }
    setSalvandoAcao(true);
    setErroAcao("");
    try {
      if (modalReprog.origem_tabela === "lancamentos") {
        const hoje = hojeISO();
        const dataOriginal = modalReprog.data_prorrogacao ?? modalReprog.data_vencimento ?? undefined;
        const novaObs = rObs.trim()
          ? `[Reprogramado para ${fmtData(rData)}] ${rObs.trim()}`
          : `[Reprogramado para ${fmtData(rData)}]`;
        await atualizarLancamento(modalReprog.id, {
          data_vencimento: rData,
          data_prorrogacao: dataOriginal,
          status: rData < hoje ? "vencido" : "em_aberto",
          valor: rValor ? numBR(rValor) : modalReprog.valor ?? undefined,
          observacao: novaObs,
        });
      } else {
        const res = await fetchFinanceiro("/api/empresa-lancamentos/baixar", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            acao: "reprogramar", lancamento_id: modalReprog.id,
            nova_data: rData, novo_valor: rValor ? numBR(rValor) : undefined, observacao: rObs.trim() || undefined,
          }),
        });
        const json = await res.json() as { ok: boolean; error?: string };
        if (!json.ok) throw new Error(json.error ?? "Erro ao reprogramar");
      }
      setModalReprog(null);
      await carregar();
    } catch (e: unknown) {
      setErroAcao(e instanceof Error ? e.message : "Erro ao reprogramar");
    } finally {
      setSalvandoAcao(false);
    }
  }

  // ── Reabrir ──────────────────────────────────────────────────
  async function reabrir(l: RelLancamento) {
    if (!confirm(`Reabrir "${l.descricao}"? Volta pra em aberto/vencido.`)) return;
    try {
      if (l.origem_tabela === "lancamentos") {
        await reabrirLancamento(l.id);
      } else {
        const res = await fetchFinanceiro("/api/empresa-lancamentos/baixar", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ acao: "reabrir", lancamento_id: l.id }),
        });
        const json = await res.json() as { ok: boolean; error?: string };
        if (!json.ok) throw new Error(json.error ?? "Erro ao reabrir");
      }
      await carregar();
    } catch (e: unknown) {
      setErro(e instanceof Error ? e.message : "Erro ao reabrir lançamento");
    }
  }

  // Liberado 02/10/2026 a pedido do dono: excluir qualquer título em aberto ou atrasado
  // (vencido), de qualquer origem. Baixado/parcial/cancelado continuam de fora — baixado e
  // parcial já têm pagamento real registrado (excluir perderia o histórico sem reverter nada
  // no banco), cancelado não precisa de exclusão (já está fora do fluxo).
  function podeExcluir(l: RelLancamento): boolean {
    // CP de consórcio é espelho do plano: exclui-se pela tela de Consórcios
    if (l.origem_lancamento === "consorcio") return false;
    return l.status_normalizado === "em_aberto" || l.status_normalizado === "vencido";
  }

  async function excluirLanc(l: RelLancamento) {
    if (!podeExcluir(l)) return;
    // Título de NF/NFS-e processada: avisa antes de pedir confirmação (a exclusão é recusada em lib/db.ts)
    const bloqueio = motivoBloqueioExclusao(await notaDoTitulo(supabase, l.origem_tabela === "lancamentos" ? "lancamentos" : "empresa_lancamentos", l.id));
    if (bloqueio) { alert(bloqueio); return; }
    const origemAutomatica = !!l.origem_lancamento && l.origem_lancamento !== "manual";
    const aviso = origemAutomatica
      ? `\n\nAtenção: este lançamento foi gerado automaticamente (${ORIGEM_LANC_LABEL[l.origem_lancamento ?? ""] ?? l.origem_lancamento}) — excluir aqui NÃO desfaz nem desvincula o documento de origem (NF, contrato, parcela, etc.), que pode ficar referenciando um lançamento que não existe mais.`
      : "";
    if (!confirm(`Excluir "${l.descricao}" definitivamente? Essa ação não pode ser desfeita.${aviso}`)) return;
    try {
      if (l.origem_tabela === "lancamentos") {
        await excluirLancamento(l.id);
      } else {
        await excluirEmpresaLancamento(l.id);
      }
      await carregar();
    } catch (e: unknown) {
      setErro(e instanceof Error ? e.message : "Erro ao excluir lançamento");
    }
  }

  // ── Novo Lançamento (criar) ───────────────────────────────────
  // Reconstruído 02/10/2026 fiel ao modal antigo (page.legado.tsx) — ver
  // nota completa de escopo no equivalente de app/financeiro/pagar/page.tsx.
  const NOVO_VAZIO = {
    origem: "lancamentos" as "lancamentos" | "empresa_lancamentos",
    natureza: "real" as "real" | "previsao",
    moeda: "BRL" as "BRL" | "USD" | "barter",
    empresa_id: "", pessoa_id: "", descricao: "", categoria: CATS_CR[0],
    emp_ano_safra_id: "", emp_ciclo_id: "",
    data_vencimento: "", valor: 0, cotacao_usd: 5.12,
    sacas: 0, cultura_barter: "soja", preco_saca_barter: 120,
    centro_custo_id: "", centro_custo_texto: "", observacao: "",
    condicao: "avista" as "avista" | "prazo" | "recorrencia",
    qtd_parcelas: 2, frequencia: 1,
    tipo_documento_lcdpr: "RECIBO" as NonNullable<Lancamento["tipo_documento_lcdpr"]>,
    numero_documento: "", serie: "",
    entidade_contabil: "" as "" | "pf" | "pj",
    operacao_gerencial_id: "",
    forma_pagamento: "PIX",
    conta_pagamento: "",
    competencia: "",
  };
  type ParcelaGrid = { data: string; valor: number };
  const [modalNovo, setModalNovo] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [novoTab,   setNovoTab]   = useState<"principal" | "adicionais" | "documentos">("principal");
  const [novoForm,  setNovoForm]  = useState(NOVO_VAZIO);
  const [erroNovo,  setErroNovo]  = useState("");
  const [cascadeNovo, setCascadeNovo] = useState<Partial<CascadeValues>>({});
  // Fazendas do cliente com o produtor dono — o título vai para a fazenda do produtor escolhido (a fazenda não aparece
  // na tela: o banco exige uma em cada título)
  const [fazendasProdutor, setFazendasProdutor] = useState<{ id: string; produtor_id: string | null }[]>([]);
  useEffect(() => {
    if (!contaId) return;
    supabase.from("fazendas").select("id, produtor_id").eq("conta_id", contaId).then(({ data }) => setFazendasProdutor((data ?? []) as { id: string; produtor_id: string | null }[]));
  }, [contaId]);
  const [parcelasNovo, setParcelasNovo] = useState<ParcelaGrid[]>([]);
  const [salvarComoRegra, setSalvarComoRegra] = useState(false);
  const [opGerenciais, setOpGerenciais] = useState<OperacaoGerencial[]>([]);
  // Título gravado com a cópia da OG de outra fazenda (ou a global): o campo passa a apontar para a cópia que está na
  // lista — senão a OG aparecia vazia/"indisponível" conforme a cópia escolhida na carga
  useEffect(() => {
    const atual = novoForm.operacao_gerencial_id;
    if (!atual || opGerenciais.some(o => o.id === atual)) return;
    const eq = ogDaLista(opGerenciais, atual);
    if (eq) setNovoForm(p => (p.operacao_gerencial_id === atual ? { ...p, operacao_gerencial_id: eq.id } : p));
  }, [opGerenciais, novoForm.operacao_gerencial_id]);
  const [contasNovo, setContasNovo] = useState<ContaBancaria[]>([]);
  // Lançamento de empresa: safra/ciclo/centro de custo (mesmos vínculos do produtor)
  const [empSafras, setEmpSafras] = useState<AnoSafra[]>([]);
  const [empCiclos, setEmpCiclos] = useState<Ciclo[]>([]);
  const [centrosNovo, setCentrosNovo] = useState<CentroCusto[]>([]);

  useEffect(() => {
    if (!contaId && !fazendaId) return;
    listarOperacoesGerenciaisAtivasDaConta({ tipo: "receita", permite: "cp_cr" }, fazendaId)
      .then(setOpGerenciais).catch(() => {});
  }, [contaId, fazendaId]);

  // Conta de recebimento — por fazenda (produtor) ou por empresa, conforme a Origem
  useEffect(() => {
    if (!modalNovo || !fazendaId) return;
    (async () => {
      try {
        const [safras, centros] = await Promise.all([listarAnosSafra(fazendaId), listarCentrosCustoGeralDaConta(fazendaId)]);
        setEmpSafras(safras); setCentrosNovo(centros);
      } catch { setEmpSafras([]); setCentrosNovo([]); }
    })();
  }, [modalNovo, fazendaId]);

  useEffect(() => {
    if (!novoForm.emp_ano_safra_id || !fazendaId) { setEmpCiclos([]); return; }
    listarCiclosDoCliente(fazendaIds, fazendaId, novoForm.emp_ano_safra_id).then(setEmpCiclos).catch(() => setEmpCiclos([]));
  }, [novoForm.emp_ano_safra_id, fazendaId, fazendaIds]);

  useEffect(() => {
    if (!modalNovo) return;
    (async () => {
      try {
        const contas = novoForm.origem === "empresa_lancamentos" && novoForm.empresa_id
          ? await listarContasPorEmpresa(novoForm.empresa_id)
          : contaId ? await listarContasProdutorDaConta(contaId) : [];
        setContasNovo(await comContaAtual(contas, novoForm.conta_pagamento));
      } catch { setContasNovo([]); }
    })();
  }, [modalNovo, novoForm.origem, novoForm.empresa_id, fazendaId, contaId]);

  function gerarParcelasNovo(vencimento: string, qtd: number, freqMeses: number, valorTotal: number) {
    if (!vencimento || qtd < 2) { setParcelasNovo([]); return; }
    const valorParcela = valorTotal > 0 ? valorTotal / qtd : 0;
    const novas: ParcelaGrid[] = Array.from({ length: qtd }, (_, i) => {
      const d = new Date(vencimento + "T12:00:00");
      d.setMonth(d.getMonth() + i * freqMeses);
      return { data: d.toISOString().split("T")[0], valor: Math.round(valorParcela * 100) / 100 };
    });
    setParcelasNovo(novas);
  }

  async function criarRegraClassificacaoNovo() {
    if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Criar regra classificacao novo)", perigo: false }))) return;
    if (!fazendaId || !novoForm.pessoa_id || !novoForm.operacao_gerencial_id) return;
    const pessoa = pessoas.find(p => p.id === novoForm.pessoa_id);
    if (!pessoa?.cpf_cnpj) return;
    await supabase.from("regras_classificacao_nf").insert({
      fazenda_id: fazendaId, nome_regra: pessoa.nome, cnpj_emitente: pessoa.cpf_cnpj.replace(/\D/g, ""),
      operacao_gerencial_id: novoForm.operacao_gerencial_id, categoria: novoForm.categoria || null,
      ativo: true, criada_por: "CR — manual",
    });
  }

  function abrirNovo() {
    setErroNovo("");
    setNovoTab("principal");
    setEditandoId(null);
    setNovoForm({ ...NOVO_VAZIO, data_vencimento: hojeISO(), emp_ano_safra_id: anoSafraVigenteId ?? "" });
    setCascadeNovo({ anoSafraId: anoSafraVigenteId ?? undefined });
    setParcelasNovo([]);
    setSalvarComoRegra(false);
    setModalNovo(true);
  }

  // ── Editar lançamento existente — reaproveita o mesmo modal, sem a parte
  // de Condição de Recebimento/parcelamento (converter parcelas de um título
  // já lançado é um fluxo à parte, não entra aqui; editar muda só os campos).
  async function abrirEditar(l: RelLancamento) {
    setErroNovo("");
    setNovoTab("principal");
    setParcelasNovo([]);
    setSalvarComoRegra(false);
    setEditandoId(l.id);
    if (l.origem_tabela === "lancamentos") {
      const { data } = await supabase.from("lancamentos").select("*").eq("id", l.id).single();
      const lanc = data as Lancamento | null;
      if (!lanc) return;
      setNovoForm({
        ...NOVO_VAZIO,
        origem: "lancamentos",
        natureza: lanc.natureza ?? "real",
        moeda: lanc.moeda,
        pessoa_id: lanc.pessoa_id ?? "",
        descricao: lanc.descricao ?? "",
        categoria: lanc.categoria || CATS_CR[0],
        data_vencimento: lanc.data_vencimento,
        valor: lanc.valor,
        cotacao_usd: lanc.cotacao_usd ?? 5.12,
        sacas: lanc.sacas ?? 0,
        cultura_barter: lanc.cultura_barter ?? "soja",
        preco_saca_barter: lanc.preco_saca_barter ?? 120,
        centro_custo_id: lanc.centro_custo_id ?? "",
        observacao: lanc.observacao ?? "",
        tipo_documento_lcdpr: lanc.tipo_documento_lcdpr ?? "RECIBO",
        numero_documento: lanc.numero_documento ?? "",
        serie: (lanc as unknown as { serie?: string | null }).serie ?? "",
        entidade_contabil: lanc.entidade_contabil ?? "",
        operacao_gerencial_id: lanc.operacao_gerencial_id ?? "",
        forma_pagamento: lanc.forma_pagamento ?? "PIX",
        conta_pagamento: lanc.conta_bancaria ?? "",
        empresa_id: lanc.empresa_id ?? "",
      });
      setCascadeNovo({ produtorId: lanc.produtor_id || undefined, fazendaId: lanc.fazenda_id || undefined, anoSafraId: lanc.ano_safra_id || undefined, cicloId: lanc.ciclo_id || undefined, talhaoId: (lanc as unknown as { talhao_id?: string | null }).talhao_id || undefined });
    } else {
      const { data } = await supabase.from("empresa_lancamentos").select("*").eq("id", l.id).single();
      const emp = data as { empresa_id: string; pessoa_id?: string; descricao?: string; categoria?: string; data_vencimento: string; valor: number; centro_custo?: string; centro_custo_id?: string | null; operacao_gerencial_id?: string | null; ano_safra_id?: string | null; ciclo_id?: string | null; observacao?: string; forma_pagamento?: string; conta_bancaria?: string; numero_documento?: string; competencia?: string } | null;
      if (!emp) return;
      setNovoForm({
        ...NOVO_VAZIO,
        origem: "empresa_lancamentos",
        empresa_id: emp.empresa_id,
        pessoa_id: emp.pessoa_id ?? "",
        descricao: emp.descricao ?? "",
        categoria: emp.categoria || CATS_CR_EMPRESA[0],
        data_vencimento: emp.data_vencimento,
        valor: emp.valor,
        centro_custo_texto: emp.centro_custo ?? "",
        centro_custo_id: emp.centro_custo_id ?? "",
        operacao_gerencial_id: emp.operacao_gerencial_id ?? "",
        emp_ano_safra_id: emp.ano_safra_id ?? "",
        emp_ciclo_id: emp.ciclo_id ?? "",
        observacao: emp.observacao ?? "",
        forma_pagamento: emp.forma_pagamento ?? "PIX",
        conta_pagamento: emp.conta_bancaria ?? "",
        numero_documento: emp.numero_documento ?? "",
        competencia: emp.competencia ?? "",
      });
      setCascadeNovo({});
    }
    setModalNovo(true);
  }

  async function salvarNovo() {
    if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Salvar novo)", perigo: false }))) return;
    if (!fazendaId) return;
    const erros: string[] = [];
    if (novoForm.origem === "empresa_lancamentos") {
      if (!novoForm.empresa_id) erros.push("Selecione a empresa.");
      if (!novoForm.descricao.trim()) erros.push("Descrição é obrigatória.");
      if (!novoForm.valor) erros.push("Valor é obrigatório.");
      if (!novoForm.data_vencimento) erros.push("Vencimento é obrigatório.");
      if (!novoForm.emp_ano_safra_id) erros.push("Ano Safra é obrigatório.");
    } else {
      if (!cascadeNovo.anoSafraId) erros.push("Ano Safra é obrigatório.");
      if (!novoForm.pessoa_id && !novoForm.descricao.trim()) erros.push("Cliente ou Descrição é obrigatório.");
      if (!novoForm.data_vencimento) erros.push("1º Vencimento é obrigatório.");
      if (novoForm.moeda !== "barter" && !novoForm.valor) erros.push("Valor é obrigatório.");
      if (novoForm.moeda === "barter" && !novoForm.sacas) erros.push("Quantidade de sacas é obrigatória.");
      if (!novoForm.operacao_gerencial_id) erros.push("Operação Gerencial é obrigatória.");
      if (novoForm.condicao === "prazo" && parcelasNovo.length === 0) erros.push("Gere as parcelas antes de salvar.");
    }
    if (erros.length > 0) { setErroNovo(erros.join(" ")); return; }
    setErroNovo("");

    if (novoForm.origem === "lancamentos" && !editandoId) {
      const dup = await buscarLancamentoDuplicado(fazendaId, "receber", novoForm.pessoa_id, novoForm.numero_documento);
      if (dup) { setErroNovo(`Já existe um lançamento com este documento para este cliente (venc. ${fmtData(dup.data_vencimento)}, ${fmtBRL(dup.valor)}).`); return; }
    }

    // ── Edição: UPDATE no título existente — sem reconversão de parcelamento ──
    if (editandoId) {
      setSalvandoAcao(true);
      try {
        if (novoForm.origem === "lancamentos") {
          const sacas = Number(novoForm.sacas);
          const valorFinal = novoForm.moeda === "barter" ? sacas * novoForm.preco_saca_barter : novoForm.valor;
          await atualizarLancamento(editandoId, {
            moeda: novoForm.moeda,
            pessoa_id: novoForm.pessoa_id || undefined,
            descricao: novoForm.descricao.trim() || (pessoas.find(p => p.id === novoForm.pessoa_id)?.nome ?? ""),
            categoria: novoForm.categoria,
            data_vencimento: novoForm.data_vencimento,
            valor: valorFinal,
            cotacao_usd: novoForm.moeda === "USD" ? novoForm.cotacao_usd : undefined,
            sacas: novoForm.moeda === "barter" ? sacas : undefined,
            cultura_barter: novoForm.moeda === "barter" ? novoForm.cultura_barter : undefined,
            preco_saca_barter: novoForm.moeda === "barter" ? novoForm.preco_saca_barter : undefined,
            tipo_documento_lcdpr: novoForm.tipo_documento_lcdpr || undefined,
            conta_bancaria: novoForm.conta_pagamento || undefined,
            numero_documento: novoForm.numero_documento || undefined,
            serie: novoForm.serie.trim() || undefined,
            centro_custo_id: novoForm.centro_custo_id || undefined,
            observacao: novoForm.observacao.trim() || undefined,
            ano_safra_id: cascadeNovo.anoSafraId || undefined,
            ciclo_id: cascadeNovo.cicloId || undefined,
            produtor_id: cascadeNovo.produtorId || undefined,
            operacao_gerencial_id: novoForm.operacao_gerencial_id || undefined,
            natureza: novoForm.natureza,
            forma_pagamento: novoForm.forma_pagamento || undefined,
            entidade_contabil: novoForm.entidade_contabil || undefined,
          }, true);
          if (salvarComoRegra) await criarRegraClassificacaoNovo();
        } else {
          await atualizarEmpresaLancamento(editandoId, {
            empresa_id: novoForm.empresa_id,
            descricao: novoForm.descricao.trim(),
            categoria: novoForm.categoria || undefined,
            valor: novoForm.valor,
            moeda: novoForm.moeda,
            data_vencimento: novoForm.data_vencimento,
            competencia: novoForm.competencia || undefined,
            pessoa_id: novoForm.pessoa_id || undefined,
            centro_custo_id: novoForm.centro_custo_id || null,
            ano_safra_id: novoForm.emp_ano_safra_id || null,
            ciclo_id: novoForm.emp_ciclo_id || null,
            operacao_gerencial_id: novoForm.operacao_gerencial_id || null,
            forma_pagamento: novoForm.forma_pagamento || undefined,
            conta_bancaria: novoForm.conta_pagamento || undefined,
            numero_documento: novoForm.numero_documento || undefined,
            observacao: novoForm.observacao.trim() || undefined,
          }, true);
        }
        setModalNovo(false);
        setEditandoId(null);
        await carregar();
      } catch (e: unknown) {
        setErroNovo(e instanceof Error ? e.message : "Erro ao salvar alterações");
      } finally {
        setSalvandoAcao(false);
      }
      return;
    }

    setSalvandoAcao(true);
    try {
      const hoje = hojeISO();
      if (novoForm.origem === "lancamentos") {
        const sacas = Number(novoForm.sacas);
        const valorFinal = novoForm.moeda === "barter" ? sacas * novoForm.preco_saca_barter : novoForm.valor;
        const base: Omit<Lancamento, "id" | "created_at" | "num_parcela" | "total_parcelas" | "agrupador"> = {
          fazenda_id: cascadeNovo.fazendaId || fazendaId, tipo: "receber", moeda: novoForm.moeda,
          pessoa_id: novoForm.pessoa_id || undefined,
          descricao: novoForm.descricao.trim() || (pessoas.find(p => p.id === novoForm.pessoa_id)?.nome ?? ""),
          categoria: novoForm.categoria, data_lancamento: hoje, data_vencimento: novoForm.data_vencimento,
          valor: valorFinal, status: novoForm.data_vencimento < hoje ? "vencido" : "em_aberto", auto: false,
          cotacao_usd: novoForm.moeda === "USD" ? novoForm.cotacao_usd : undefined,
          sacas: novoForm.moeda === "barter" ? sacas : undefined,
          cultura_barter: novoForm.moeda === "barter" ? novoForm.cultura_barter : undefined,
          preco_saca_barter: novoForm.moeda === "barter" ? novoForm.preco_saca_barter : undefined,
          tipo_documento_lcdpr: novoForm.tipo_documento_lcdpr || undefined,
          conta_bancaria: novoForm.conta_pagamento || undefined,
          numero_documento: novoForm.numero_documento || undefined,
          serie: novoForm.serie.trim() || undefined,
          centro_custo_id: novoForm.centro_custo_id || undefined,
          observacao: novoForm.observacao.trim() || undefined,
          ano_safra_id: cascadeNovo.anoSafraId || undefined,
          ciclo_id: cascadeNovo.cicloId || undefined,
          produtor_id: cascadeNovo.produtorId || undefined,
          operacao_gerencial_id: novoForm.operacao_gerencial_id || undefined,
          natureza: novoForm.natureza,
          forma_pagamento: novoForm.forma_pagamento || undefined,
          entidade_contabil: novoForm.entidade_contabil || undefined,
          origem_lancamento: "manual",
        };
        if (novoForm.condicao === "prazo" && parcelasNovo.length > 0) {
          const agrupador = Date.now().toString(36);
          const total = parcelasNovo.length;
          for (let i = 0; i < total; i++) {
            await criarLancamento({ ...base, data_vencimento: parcelasNovo[i].data, valor: parcelasNovo[i].valor, num_parcela: i + 1, total_parcelas: total, agrupador });
          }
        } else if (novoForm.condicao === "prazo") {
          await criarParcelamento(base, Math.max(2, novoForm.qtd_parcelas), Math.max(1, novoForm.frequencia));
        } else if (novoForm.condicao === "recorrencia") {
          await criarParcelamento(base, Math.max(2, novoForm.qtd_parcelas), Math.max(1, novoForm.frequencia));
        } else {
          await criarLancamento(base);
        }
        if (salvarComoRegra) await criarRegraClassificacaoNovo();
      } else {
        // Uma linha por parcela, todas com o mesmo agrupador (mesmo título parcelado).
        // Avulso = uma linha só. Parcelado = parcelasNovo (datas/valores editáveis na grade).
        // Recorrência = mesmo valor repetido, espaçado pela frequência.
        const baseEmp = {
          fazenda_id: (await fazendaDaEmpresa(novoForm.empresa_id)) ?? fazendaId, empresa_id: novoForm.empresa_id, tipo: "receber" as const, descricao: novoForm.descricao.trim(),
          categoria: novoForm.categoria || undefined, moeda: novoForm.moeda,
          status: "pendente" as const, competencia: novoForm.competencia || undefined,
          pessoa_id: novoForm.pessoa_id || undefined, centro_custo_id: novoForm.centro_custo_id || null,
          ano_safra_id: novoForm.emp_ano_safra_id || null, ciclo_id: novoForm.emp_ciclo_id || null,
          operacao_gerencial_id: novoForm.operacao_gerencial_id || null,
          forma_pagamento: novoForm.forma_pagamento || undefined, conta_bancaria: novoForm.conta_pagamento || undefined,
          numero_documento: novoForm.numero_documento || undefined,
          observacao: novoForm.observacao.trim() || undefined,
        };
        if (novoForm.condicao === "prazo" && parcelasNovo.length > 1) {
          const agrupador = crypto.randomUUID();
          const total = parcelasNovo.length;
          for (let k = 0; k < total; k++) {
            const p = parcelasNovo[k];
            await criarEmpresaLancamento({ ...baseEmp, valor: p.valor, data_vencimento: p.data, agrupador, parcela_num: k + 1, parcelas_total: total });
          }
        } else if (novoForm.condicao === "recorrencia" && Math.max(2, novoForm.qtd_parcelas) >= 2) {
          const agrupador = crypto.randomUUID();
          const total = Math.max(2, novoForm.qtd_parcelas);
          for (let k = 0; k < total; k++) {
            const d = new Date(novoForm.data_vencimento + "T12:00:00");
            d.setMonth(d.getMonth() + k * Math.max(1, novoForm.frequencia));
            await criarEmpresaLancamento({ ...baseEmp, valor: novoForm.valor, data_vencimento: d.toISOString().split("T")[0], agrupador, parcela_num: k + 1, parcelas_total: total });
          }
        } else {
          await criarEmpresaLancamento({ ...baseEmp, valor: novoForm.valor, data_vencimento: novoForm.data_vencimento });
        }
      }
      setModalNovo(false);
      await carregar();
    } catch (e: unknown) {
      setErroNovo(e instanceof Error ? e.message : "Erro ao criar lançamento");
    } finally {
      setSalvandoAcao(false);
    }
  }

  const totalPagar = linhas.reduce((s, l) => s + (emReais(l, l.valor) ?? 0), 0) + borderosVisiveis.reduce((s, b) => s + b.valor_total, 0);
  const totalRecebido = linhas.reduce((s, l) => s + (l.valor_pago ?? (l.status_normalizado === "baixado" ? emReais(l, l.valor) ?? 0 : 0)), 0) + borderosVisiveis.reduce((s, b) => s + resumoBordero(b).liquidado, 0);
  const totalAberto = linhas.filter(l => l.status_normalizado !== "baixado" && l.status_normalizado !== "cancelado").reduce((s, l) => s + saldoBRL(l), 0) + borderosVisiveis.reduce((s, b) => s + resumoBordero(b).saldo, 0);

  // ── Baixar em Lote ─────────────────────────────────────────
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [modalLote, setModalLote] = useState(false);
  const [loteData, setLoteData] = useState("");
  const [loteConta, setLoteConta] = useState("");
  const [loteContasOpcoes, setLoteContasOpcoes] = useState<ContaBancaria[]>([]);
  const [loteEncargos, setLoteEncargos] = useState<Record<string, { multa: string; juros: string; desconto: string }>>({});
  const [salvandoLote, setSalvandoLote] = useState(false);
  const [erroLote, setErroLote] = useState("");

  // ── Popover de detalhe/ações ao clicar na linha ─────────────
  // Trazido de volta 02/10/2026 (existia na tela antiga, sumiu quando a
  // tela virou a grid unificada Produtor+Empresa) — mesmo padrão: clique
  // na linha (fora de botão/input/select/a) abre um popover posicionado
  // no ponto do clique, com detalhe + ações rápidas; Escape fecha.
  const [popover, setPopover] = useState<{ l: RelLancamento; x: number; y: number } | null>(null);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") setPopover(null); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const podeSelecionar = (l: RelLancamento) =>
    l.status_normalizado === "em_aberto" || l.status_normalizado === "vencido" || l.status_normalizado === "parcial";
  const toggleSel = (id: string) => setSelecionados(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const idsSelecionaveis = linhas.filter(podeSelecionar).map(l => l.id);
  const toggleTodos = () => {
    const todosSel = idsSelecionaveis.length > 0 && idsSelecionaveis.every(id => selecionados.has(id));
    setSelecionados(todosSel ? new Set() : new Set(idsSelecionaveis));
  };

  const itensLote = linhas.filter(l => selecionados.has(l.id) && podeSelecionar(l));
  const encargoLoteDe = (id: string) => loteEncargos[id] ?? { multa: "0,00", juros: "0,00", desconto: "0,00" };
  const setEncargoLote = (id: string, campo: "multa" | "juros" | "desconto", v: string) =>
    setLoteEncargos(prev => ({ ...prev, [id]: { ...encargoLoteDe(id), [campo]: v } }));
  const saldoLote = (l: RelLancamento) => saldoBRL(l);
  const valorFinalLote = (l: RelLancamento) => {
    const e = encargoLoteDe(l.id);
    return Math.max(0, saldoLote(l) + numBR(e.multa) + numBR(e.juros) - numBR(e.desconto));
  };

  async function abrirModalLote() {
    setErroLote("");
    setLoteData(hojeISO());
    setLoteConta("");
    setLoteEncargos({});
    try {
      const empresaIds = Array.from(new Set(
        itensLote.filter(l => l.origem_tabela === "empresa_lancamentos" && l.empresa_id).map(l => l.empresa_id as string)
      ));
      // Conta-wide (todas as fazendas do cliente), não só a fazenda ativa — mesma correção do
      // Contas a Pagar (09/10/2026): um lote pode ter títulos de várias fazendas.
      const [contasProd, ...contasEmp] = await Promise.all([
        contaId ? listarContasProdutorDaConta(contaId) : (fazendaId ? listarContas(fazendaIds.length ? fazendaIds : fazendaId) : Promise.resolve([] as ContaBancaria[])),
        ...empresaIds.map(id => listarContasPorEmpresa(id)),
      ]);
      const unicas = Array.from(new Map([contasProd, ...contasEmp].flat().map(c => [c.id, c])).values());
      setLoteContasOpcoes(unicas);
    } catch { setLoteContasOpcoes([]); }
    setModalLote(true);
  }

  async function baixarUmItem(l: RelLancamento, valor: number, data: string, conta: string, e: { multa: string; juros: string; desconto: string }) {
    if (l.origem_tabela === "lancamentos") {
      await baixarLancamento(l.id, valor, data, conta, {
        multa_valor: numBR(e.multa), juros_valor: numBR(e.juros), desconto_valor: numBR(e.desconto),
      });
    } else {
      const res = await fetchFinanceiro("/api/empresa-lancamentos/baixar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          acao: "baixar", lancamento_id: l.id,
          valor_pago_agora: valor, data_baixa: data, conta_bancaria: conta,
          multa_valor: numBR(e.multa), juros_valor: numBR(e.juros), desconto_valor: numBR(e.desconto),
        }),
      });
      const json = await res.json() as { ok: boolean; error?: string };
      if (!json.ok) throw new Error(json.error ?? "Erro ao baixar");
    }
  }

  async function confirmarLote() {
    if (!(await confirmarAcao({ titulo: "Confirmar baixa em lote", mensagem: "Confira os títulos, valores, data e conta. Todos serão baixados ao confirmar.", perigo: false }))) return;
    if (!loteData || !loteConta || itensLote.length === 0) { setErroLote("Informe data e conta bancária."); return; }
    setSalvandoLote(true); setErroLote("");
    try {
      await Promise.all(itensLote.map(l => baixarUmItem(l, valorFinalLote(l), loteData, loteConta, encargoLoteDe(l.id))));
      setSelecionados(new Set());
      setModalLote(false);
      await carregar();
    } catch (e: unknown) {
      setErroLote(e instanceof Error ? e.message : "Erro ao baixar em lote");
    } finally {
      setSalvandoLote(false);
    }
  }

  // ── Criar Borderô (lote pendente, confirma depois) ─────────────
  // O borderô É o título (ex: boleto mensal que agrega várias NFs) — as
  // NFs/lançamentos dentro dele são só referência informativa aqui (número
  // + valor, sem editar). Pagamento parcial, juros, multa e desconto são do
  // título inteiro — só existem na confirmação (ver abaixo).
  const [modalCriarBordero, setModalCriarBordero] = useState(false);
  const [borderoDesc, setBorderoDesc] = useState("");
  const [borderoVencimento, setBorderoVencimento] = useState("");
  const [borderoNumeroTitulo, setBorderoNumeroTitulo] = useState("");
  const [salvandoBordero, setSalvandoBordero] = useState(false);
  const [erroBordero, setErroBordero] = useState("");

  function abrirModalCriarBordero() {
    setErroBordero("");
    setBorderoDesc("");
    setBorderoVencimento("");
    setBorderoNumeroTitulo("");
    setModalCriarBordero(true);
  }

  async function criarBorderoAction() {
    if (!fazendaId || itensLote.length === 0) return;
    setSalvandoBordero(true); setErroBordero("");
    try {
      const itensPayload = itensLote.map(l => ({ lancamento_id: l.id, origem_tabela: l.origem_tabela as "lancamentos" | "empresa_lancamentos", valor_pago: saldoLote(l) }));
      const desc = borderoDesc.trim() || `Borderô ${new Date().toLocaleDateString("pt-BR")} — ${itensLote.length} título${itensLote.length !== 1 ? "s" : ""}`;
      await criarPagamentoLote(fazendaId, "receber", null, null, desc, itensPayload, "pendente", borderoVencimento || null, borderoNumeroTitulo.trim() || null);
      setSelecionados(new Set());
      setModalCriarBordero(false);
      await Promise.all([carregar(), carregarBorderos()]);
    } catch (e: unknown) {
      setErroBordero(e instanceof Error ? e.message : "Erro ao criar borderô");
    } finally {
      setSalvandoBordero(false);
    }
  }

  // ── Confirmar Pagamento / Cancelar / Ver Itens de um Borderô ───
  async function carregarItensBordero(loteId: string): Promise<RelLancamento[]> {
    const { data, error } = await supabase.from("rel_lancamentos").select("*").eq("lote_id", loteId);
    if (error) throw error;
    return (data ?? []) as RelLancamento[];
  }

  const [modalConfirmarBordero, setModalConfirmarBordero] = useState<PagamentoLote | null>(null);
  const [confirmData, setConfirmData] = useState("");
  const [confirmConta, setConfirmConta] = useState("");
  const [confirmContasOpcoes, setConfirmContasOpcoes] = useState<ContaBancaria[]>([]);
  const [confirmItens, setConfirmItens] = useState<RelLancamento[]>([]);
  // Valor, juros, multa e desconto são do TÍTULO (o borderô inteiro) — um
  // valor só, nunca por NF — pré-preenchidos com o total declarado do lote.
  const [confirmValorPago, setConfirmValorPago] = useState(0);
  const [confirmJuros, setConfirmJuros] = useState("0,00");
  const [confirmMulta, setConfirmMulta] = useState("0,00");
  const [confirmDesconto, setConfirmDesconto] = useState("0,00");
  const totalConfirm = Math.max(0, confirmValorPago + numBR(confirmJuros) + numBR(confirmMulta) - numBR(confirmDesconto));

  async function abrirConfirmarBordero(b: PagamentoLote) {
    setErroBordero("");
    setModalConfirmarBordero(b);
    setConfirmData(hojeISO());
    setConfirmConta("");
    setConfirmValorPago(b.valor_total ?? 0);
    setConfirmJuros("0,00"); setConfirmMulta("0,00"); setConfirmDesconto("0,00");
    setConfirmItens([]);
    try {
      const itens = await carregarItensBordero(b.id);
      setConfirmItens(itens);
      const empresaIds = Array.from(new Set(itens.filter(i => i.origem_tabela === "empresa_lancamentos" && i.empresa_id).map(i => i.empresa_id as string)));
      // Conta-wide, mesmo motivo do lote acima.
      const [contasProd, ...contasEmp] = await Promise.all([
        contaId ? listarContasProdutorDaConta(contaId) : (fazendaId ? listarContas(fazendaIds.length ? fazendaIds : fazendaId) : Promise.resolve([] as ContaBancaria[])),
        ...empresaIds.map(id => listarContasPorEmpresa(id)),
      ]);
      setConfirmContasOpcoes(Array.from(new Map([contasProd, ...contasEmp].flat().map(c => [c.id, c])).values()));
    } catch { setConfirmContasOpcoes([]); }
  }

  async function confirmarBorderoAction() {
    if (!modalConfirmarBordero || !confirmData || !confirmConta) { setErroBordero("Informe data e conta bancária."); return; }
    setSalvandoBordero(true); setErroBordero("");
    try {
      await confirmarPagamentoBordero(modalConfirmarBordero.id, confirmData, confirmConta, {
        valor_pago: confirmValorPago, valor_juros: numBR(confirmJuros), valor_multa: numBR(confirmMulta), valor_desconto: numBR(confirmDesconto),
      });
      setModalConfirmarBordero(null);
      await Promise.all([carregar(), carregarBorderos()]);
    } catch (e: unknown) {
      setErroBordero(e instanceof Error ? e.message : "Erro ao confirmar pagamento do borderô");
    } finally {
      setSalvandoBordero(false);
    }
  }

  async function cancelarBorderoAction(b: PagamentoLote) {
    if (!confirm(`Cancelar o borderô "${b.descricao}"? Os títulos voltam a ficar soltos (sem borderô), sem baixar nada.`)) return;
    try {
      await cancelarBordero(b.id);
      await carregarBorderos();
    } catch (e: unknown) {
      setErro(e instanceof Error ? e.message : "Erro ao cancelar borderô");
    }
  }

  async function estornarBorderoAction(b: PagamentoLote) {
    if (!confirm(`Estornar o recebimento do borderô "${b.descricao}"? O recebimento é desfeito e o borderô volta a ficar em aberto, com os mesmos títulos. Para desfazer o borderô, use Cancelar depois.`)) return;
    try {
      await estornarBordero(b.id);
      await Promise.all([carregar(), carregarBorderos()]);
    } catch (e: unknown) {
      setErro(e instanceof Error ? e.message : "Erro ao estornar borderô");
    }
  }

  const [modalVerBordero, setModalVerBordero] = useState<PagamentoLote | null>(null);
  const [verBorderoItens, setVerBorderoItens] = useState<RelLancamento[]>([]);
  const [carregandoVerBordero, setCarregandoVerBordero] = useState(false);

  async function abrirVerBordero(b: PagamentoLote) {
    setModalVerBordero(b);
    setCarregandoVerBordero(true);
    try {
      setVerBorderoItens(await carregarItensBordero(b.id));
    } catch { setVerBorderoItens([]); }
    finally { setCarregandoVerBordero(false); }
  }

  // Bloco de Condição de Pagamento/Recebimento (À Vista / Parcelado / Recorrência) — compartilhado
  // pelos dois lados (Produtor e Empresa), para o mesmo fluxo de parcelas valer nos dois.
  const condicaoNovoJsx = (
    <>
                      {/* Condição de Recebimento */}
                      <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "auto auto 1fr", gap: 12, alignItems: "end" }}>
                        <div>
                          <label data-arato-label="true" style={lbl}>Condição de Recebimento</label>
                          <div style={{ display: "flex", border: "0.5px solid #DDE2EE", borderRadius: 8, overflow: "hidden" }}>
                            {(["avista", "prazo", "recorrencia"] as const).map((v, idx) => (
                              <OperationalButton data-arato-button="toggle" key={v} type="button"
                                onClick={() => { setNovoForm(p => ({ ...p, condicao: v })); if (v !== "prazo") setParcelasNovo([]); }}
                                style={{ padding: "7px 14px", fontSize: 12, fontWeight: novoForm.condicao === v ? 600 : 400, cursor: "pointer", border: "none",
                                  borderRight: idx < 2 ? "0.5px solid #DDE2EE" : "none",
                                  background: novoForm.condicao === v ? "#111111" : "#F4F6FA", color: novoForm.condicao === v ? "#fff" : "#555", whiteSpace: "nowrap" }}>
                                {v === "avista" ? "À Vista" : v === "prazo" ? "Parcelado" : "Recorrência"}
                              </OperationalButton>
                            ))}
                          </div>
                        </div>
                        {(novoForm.condicao === "prazo" || novoForm.condicao === "recorrencia") && (
                          <>
                            <div>
                              <label data-arato-label="true" style={lbl}>{novoForm.condicao === "prazo" ? "Nº de parcelas" : "Nº de repetições"}</label>
                              <InputNumerico style={{ ...inp, width: 80 }} decimais={0} min={2} max={120} value={novoForm.qtd_parcelas} onChange={v => setNovoForm(p => ({ ...p, qtd_parcelas: Number(v) || 2 }))} />
                            </div>
                            <div style={{ display: "flex", gap: 8, alignItems: "end" }}>
                              <div style={{ flex: 1 }}>
                                <label data-arato-label="true" style={lbl}>Frequência</label>
                                <SelectField style={{ ...inp, width: "100%", boxSizing: "border-box" }} value={novoForm.frequencia} onChange={e => setNovoForm(p => ({ ...p, frequencia: Number(e.target.value) }))}>
                                  <option value={1}>Mensal</option>
                                  <option value={2}>Bimestral</option>
                                  <option value={3}>Trimestral</option>
                                  <option value={6}>Semestral</option>
                                  <option value={12}>Anual</option>
                                </SelectField>
                              </div>
                              {novoForm.condicao === "prazo" && (
                                <OperationalButton data-arato-button="secondary" type="button"
                                  onClick={() => gerarParcelasNovo(novoForm.data_vencimento, novoForm.qtd_parcelas, novoForm.frequencia, novoForm.valor)}
                                  disabled={!novoForm.data_vencimento || !novoForm.valor}
                                  style={{ padding: "8px 14px", borderRadius: 8, border: "0.5px solid #93C5FD", background: "#EFF6FF", color: "#1D4ED8", fontWeight: 600, cursor: "pointer", fontSize: 12, whiteSpace: "nowrap", opacity: !novoForm.data_vencimento || !novoForm.valor ? 0.4 : 1 }}>
                                  Gerar
                                </OperationalButton>
                              )}
                            </div>
                          </>
                        )}
                      </div>

                      {novoForm.condicao === "prazo" && parcelasNovo.length === 0 && (
                        <div style={{ fontSize: 11, color: "#888", padding: "10px 14px", background: "#F4F6FA", borderRadius: 7, border: "0.5px solid #DDE2EE" }}>
                          Preencha o Vencimento e Valor, depois clique em &quot;Gerar&quot;.
                        </div>
                      )}
                      {novoForm.condicao === "prazo" && parcelasNovo.length > 0 && (
                        <div data-arato-grid-container="true" style={{ overflowX: "auto" }}>
                          <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                            <thead>
                              <tr style={{ background: "#F4F6FA" }}>
                                {["#", "Vencimento", "Valor (R$)"].map((h, i) => (
                                  <th key={i} style={{ padding: "6px 10px", textAlign: i === 2 ? "right" : i === 0 ? "center" : "left", fontSize: 11, fontWeight: 600, color: "#888", borderBottom: "0.5px solid #DDE2EE" }}>{h}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {parcelasNovo.map((p, i) => (
                                <tr key={i} style={{ borderBottom: "0.5px solid #F0F2F7" }}>
                                  <td style={{ padding: "4px 10px", textAlign: "center", color: "#888", fontSize: 11, width: 40 }}>{i + 1}/{parcelasNovo.length}</td>
                                  <td style={{ padding: "4px 8px" }}>
                                    <InputData style={{ ...inp, fontSize: 12, width: "100%", boxSizing: "border-box" }} type="date" value={p.data}
                                      onChange={e => setParcelasNovo(prev => prev.map((x, j) => j === i ? { ...x, data: e.target.value } : x))} />
                                  </td>
                                  <td style={{ padding: "4px 8px" }}>
                                    <InputMonetario style={{ ...inp, fontSize: 12, textAlign: "right", width: "100%", boxSizing: "border-box" }} value={p.valor}
                                      onChange={v => setParcelasNovo(prev => prev.map((x, j) => j === i ? { ...x, valor: v } : x))} />
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                            <tfoot>
                              <tr style={{ background: "#F4F6FA" }}>
                                <td colSpan={2} style={{ padding: "6px 10px", textAlign: "right", fontSize: 11, fontWeight: 600, color: "#888" }}>Total:</td>
                                <td style={{ padding: "6px 10px", textAlign: "right", fontWeight: 700, color: "#1A4870" }}>{fmtBRL(parcelasNovo.reduce((s, p) => s + p.valor, 0))}</td>
                              </tr>
                            </tfoot>
                          </OperationalGrid>
                        </div>
                      )}
                      {novoForm.condicao === "recorrencia" && novoForm.valor > 0 && (
                        <div style={{ background: "#FFFBEB", border: "0.5px solid #FDE68A", borderRadius: 8, padding: "10px 14px", fontSize: 12, color: "#555" }}>
                          O mesmo valor é lançado <strong>{Math.max(2, novoForm.qtd_parcelas)}×</strong>.
                          <span style={{ float: "right", fontWeight: 700 }}>Total: {fmtBRL(novoForm.valor * Math.max(2, novoForm.qtd_parcelas))}</span>
                        </div>
                      )}
    </>
  );

  return (
    <div data-arato-page="true" className={nativePresentation?"native-payable-workspace":undefined} style={{ minHeight: "100vh", background: "#F4F6FA", fontFamily: "system-ui, sans-serif", fontSize: 13 }}>
      <TopNav />
      <div data-native-finance-body="true" style={{ maxWidth: "100%", margin: "0 auto", padding: "14px 20px" }}>

        <OperationalHeading data-arato-page-heading="true" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
          <div>
            <h1 data-arato-h1="true" style={{ margin: 0, fontSize: 18, color: "#0B2D50" }}>Contas a Receber</h1>
          </div>
          <OperationalButton data-arato-button="primary" onClick={abrirNovo} style={{ ...inp, background: "#16A34A", color: "#fff", fontWeight: 600, cursor: "pointer", border: "none", width: "auto", padding: "9px 18px" }}>
            + Novo Lançamento
          </OperationalButton>
        </OperationalHeading>

        {/* ── Barra de filtros SEMPRE VISÍVEL (não popup) ── */}

        {/* Atalhos de status (restaurados da tela anterior): um clique aplica o filtro mais usado */}
        <div data-arato-filters="true" style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
          {([
            ["em_aberto", "Em aberto"], ["todos", "Todos"], ["vencido", "Vencidos"], ["vencendo", "Vencendo (7 dias)"], ["parcial", "Parciais"], ["baixado", "Baixados"],
            ["barter", "Barter"], ["contrato_financeiro", "Contratos financeiros"], ["compra_terra", "Compra de terra"],
          ] as const).map(([k, rot]) => {
            const ativo = k === "todos" ? (fOrigem.size === 0 && fStatus.size === 0 && !fAtalho)
              : k === "em_aberto" || k === "vencido" || k === "parcial" || k === "baixado" ? (fStatus.size === 1 && fStatus.has(k) && !fAtalho)
              : fAtalho === k;
            return (
              <button key={k} type="button" aria-pressed={ativo}
                onClick={() => {
                  if (k === "todos") { setFOrigem(new Set()); setFStatus(new Set()); setFAtalho(""); }
                  else if (k === "em_aberto" || k === "vencido" || k === "parcial" || k === "baixado") { setFStatus(new Set([k])); setFAtalho(""); }
                  else { setFStatus(new Set()); setFAtalho(k); }
                }}
                style={{ padding: "4px 12px", borderRadius: 16, fontSize: 11, cursor: "pointer", border: ativo ? "0.5px solid #1A4870" : "0.5px solid #DDE2EE", background: ativo ? "#D5E8F5" : "#fff", color: ativo ? "#0B2D50" : "#555", fontWeight: ativo ? 700 : 400 }}>{rot}</button>
            );
          })}
        </div>
        {Object.entries(filtrosCol).some(([k, v]) => v.trim() && visCols[k] === false) && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }} aria-label="Filtros de colunas ocultas">
            {Object.entries(filtrosCol).filter(([k, v]) => v.trim() && visCols[k] === false).map(([k, v]) => (
              <button key={k} type="button" onClick={() => setFiltrosCol(p => ({ ...p, [k]: "" }))} style={inp}>
                {columnDefinitions.find(c => c.key === k)?.label ?? k}: {v} ×
              </button>
            ))}
          </div>
        )}
        <OperationalFilters data-arato-panel="true" data-arato-filters="true" style={{ background: "#fff", border: "0.5px solid #DDE2EE", borderRadius: 10, padding: "10px 14px", marginBottom: 10, display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-end" }}>
          <div>
            <label data-arato-label="true" style={lblMini}>Origem</label>
            <MultiSelectDropdown opcoes={ORIGEM_OPCOES} selecionados={fOrigem} onChange={setFOrigem} textoTodos="Todas" largura={150} />
          </div>
          <div>
            <label data-arato-label="true" style={lblMini}>Status</label>
            <MultiSelectDropdown opcoes={STATUS_OPCOES} selecionados={fStatus} onChange={setFStatus} textoTodos="Todos" largura={170} />
          </div>
          <div>
            <label data-arato-label="true" style={lblMini}>Moeda</label>
            <MultiSelectDropdown opcoes={MOEDA_OPCOES} selecionados={fMoeda} onChange={setFMoeda} textoTodos="Todas" largura={130} />
          </div>
          <div>
            <label data-arato-label="true" style={lblMini}>Produtor</label>
            <MultiSelectDropdown opcoes={[...new Set((resultado ?? []).map(l => l.produtor_nome ?? l.empresa_nome ?? "").filter(Boolean))].sort().map(n => ({ v: n, label: n }))} selecionados={fProdutor} onChange={setFProdutor} textoTodos="Todos" largura={190} />
          </div>
          <div style={{ width: 200, flex: "0 0 200px" }}>
            <label data-arato-label="true" style={lblMini}>Vencimento de</label>
            <InputData type="date" value={semDataTela ? "" : fDataDe} onChange={e => { setFDataDe(e.target.value); setPeriodoManual(true); }} style={inp} />
          </div>
          <div style={{ width: 200, flex: "0 0 200px" }}>
            <label data-arato-label="true" style={lblMini}>até</label>
            <InputData type="date" value={semDataTela ? "" : fDataAte} onChange={e => { setFDataAte(e.target.value); setPeriodoManual(true); }} style={inp} />
          </div>
          <OperationalButton data-arato-button="secondary" onClick={() => { setFOrigem(new Set()); setFStatus(new Set()); setFDataDe(""); setFDataAte(""); setPeriodoManual(false); setFiltrosCol({}); setFAtalho(""); setFMoeda(new Set()); setFProdutor(new Set()); }} style={{ ...inp, cursor: "pointer" }}>Limpar filtros</OperationalButton>
          <OperationalButton data-arato-button="primary" onClick={() => Promise.all([carregar(), carregarBorderos()])} disabled={carregando} style={{ ...inp, background: "#2A2A2A", color: "#fff", fontWeight: 600, cursor: "pointer" }}>
            {carregando ? "Atualizando..." : "↻ Atualizar"}
          </OperationalButton>
        </OperationalFilters>

        {erro && (
          <div style={{ background: "#FCEBEB", border: "0.5px solid #E24B4A60", borderRadius: 8, padding: "10px 14px", marginBottom: 14, color: "#791F1F" }}>
            {erro}
          </div>
        )}

        <div className={nativePresentation?"native-payable-command-strip":undefined}><div className={nativePresentation?"native-finance-indicators":undefined} style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 8, fontSize: 12, color: "#555", flexWrap: "wrap" }}>
          <span><strong>{linhasComBordero.length}</strong> título(s) · {borderosVisiveis.length} borderô(s)</span>
          <span>·</span>
          <span>Total: <strong>{fmtBRL(totalPagar)}</strong></span>
          <span>·</span>
          <span>Recebido: <strong style={{ color: "#166534" }}>{fmtBRL(totalRecebido)}</strong></span>
          <span>·</span>
          <span>Saldo a receber: <strong style={{ color: "#16A34A" }}>{fmtBRL(totalAberto)}</strong></span>
        </div>        {nativePresentation && <NativeFocusPicker compact entries={(carregando?[]:linhasComBordero).map(entry=>entry.kind==='bordero'?{key:'bordero:'+entry.b.id,label:['Borderô',entry.b.numero_titulo,entry.b.descricao].filter(Boolean).join(' · ')}:{key:entry.l.origem_tabela+':'+entry.l.id,label:[entry.l.numero,entry.l.pessoa_nome??entry.l.empresa_nome??entry.l.produtor_nome,entry.l.descricao].filter(Boolean).join(' · ')})} value={popBordero?'bordero:'+popBordero.b.id:popover?popover.l.origem_tabela+':'+popover.l.id:''} onChange={key=>{const entry=linhasComBordero.find(row=>(row.kind==='bordero'?'bordero:'+row.b.id:row.l.origem_tabela+':'+row.l.id)===key);if(entry?.kind==='bordero'){setPopover(null);setPopBordero({b:entry.b,x:0,y:0});}else{setPopBordero(null);setPopover(entry?.kind==='lanc'?{l:entry.l,x:0,y:0}:null);}}}/>}
</div>
      {nativePresentation && !carregando && popover && linhas.some(row=>row.id===popover.l.id&&row.origem_tabela===popover.l.origem_tabela) && (() => {
        const l = linhas.find(row=>row.id===popover.l.id&&row.origem_tabela===popover.l.origem_tabela)!;
        const dias = diasVencimento(l.data_vencimento, l.status_normalizado);
        const sm = STATUS_OPCOES.find(s => s.v === statusExibido(l.status_normalizado, l.data_vencimento));
        const nome = l.pessoa_nome ?? l.descricao ?? "—";
        const saldo = saldoBRL(l);
        const aberto = l.status_normalizado === "em_aberto" || l.status_normalizado === "vencido" || l.status_normalizado === "parcial";
        const W = 560, H = 420;
        const top  = Math.min(popover.y + 10, (typeof window !== "undefined" ? window.innerHeight : 800) - H);
        const left = Math.max(8, Math.min(popover.x - 20, (typeof window !== "undefined" ? window.innerWidth : 1200) - W - 8));
        return (
          <>
            
            <NativeRecordPanel key={l.origem_tabela+':'+l.id} label="Título em foco" routine="Contas a Receber" onClose={()=>setPopover(null)}>
              <div className="native-record-details"><div>
              {/* Header */}
              <div style={{ padding: "12px 14px 10px", borderBottom: "0.5px solid #DDE2EE", background: "#F4F6FA" }}>
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 13, color: "#1a1a1a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nome}</div>
                    {l.descricao && l.descricao !== nome && <div style={{ fontSize: 11, color: "#888", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.descricao}</div>}
                  </div>
                  <div style={{ display: "flex", gap: 6, flexShrink: 0, alignItems: "center" }}>
                    <span style={{ fontSize: 10, fontWeight: 700, background: l.origem_tabela === "lancamentos" ? "#E6F1FB" : "#F5F3FF", color: l.origem_tabela === "lancamentos" ? "#0C447C" : "#5B21B6", padding: "2px 7px", borderRadius: 6 }}>
                      {l.origem_tabela === "lancamentos" ? "PF" : "PJ"}
                    </span>
                    <span style={{ fontSize: 10, padding: "2px 8px", borderRadius: 6, fontWeight: 700, background: sm?.bg ?? "#eee", color: sm?.color ?? "#555" }}>{sm?.label ?? l.status_normalizado}</span>
                    <ClipDocumentos origemTabela={l.origem_tabela as "lancamentos" | "empresa_lancamentos"} lancamentoId={l.id} tipo="cr" zIndex={1500} />
                  </div>
                </div>
              </div>

              {/* Body */}
              <div data-arato-statistic="display" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
                <div>
                  <div style={{ fontSize: 10, color: "#888", marginBottom: 2 }}>Valor</div>
                  <div style={{ fontWeight: 700, fontSize: 18, color: "#16A34A", fontVariantNumeric: "tabular-nums" }}>{fmtNaMoeda(l.valor, l.moeda)}</div>
                  {ehUSD(l.moeda) && emReais(l, l.valor) != null && <div style={{ fontSize: 11, color: "#666" }}>≈ {fmtBRL(emReais(l, l.valor))}</div>}
                </div>

                {l.status_normalizado === "parcial" && (
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    <div style={{ background: "#F4F6FA", borderRadius: 6, padding: "6px 10px" }}>
                      <div style={{ fontSize: 10, color: "#888", marginBottom: 2 }}>Recebido</div>
                      <div style={{ fontWeight: 600, fontSize: 13, color: "#16A34A" }}>{fmtBRL(l.valor_pago)}</div>
                    </div>
                    <div style={{ background: "#FEF3C7", border: "0.5px solid #F0C060", borderRadius: 6, padding: "6px 10px" }}>
                      <div style={{ fontSize: 10, color: "#8B5E14", marginBottom: 2, fontWeight: 600 }}>Saldo a receber</div>
                      <div style={{ fontWeight: 700, fontSize: 14, color: "#C9921B" }}>{fmtBRL(saldo)}</div>
                    </div>
                  </div>
                )}

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px 12px", fontSize: 11 }}>
                  <div>
                    <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Vencimento</div>
                    <div style={{ fontWeight: 600, color: dias != null && dias < 0 ? "#E24B4A" : "#1a1a1a" }}>{fmtData(l.data_vencimento)}</div>
                    {dias != null && <div style={{ fontSize: 10, color: dias < 0 ? "#E24B4A" : "#888", fontWeight: 700 }}>{dias < 0 ? `${Math.abs(dias)} dia${Math.abs(dias) !== 1 ? "s" : ""} em atraso` : dias === 0 ? "Vence hoje" : `em ${dias} dia${dias !== 1 ? "s" : ""}`}</div>}
                  </div>
                  {(l.produtor_nome || l.empresa_nome) && <div>
                    <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>{l.produtor_nome ? "Produtor" : "Empresa"}</div>
                    <div style={{ color: "#1a1a1a" }}>{l.produtor_nome ?? l.empresa_nome}</div>
                  </div>}
                  {l.operacao_gerencial_nome && <div>
                    <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Operação Gerencial</div>
                    <div style={{ color: "#1a1a1a" }}>{l.operacao_gerencial_nome}</div>
                  </div>}
                  {l.ano_safra_descricao && <div>
                    <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Safra</div>
                    <div style={{ color: "#1a1a1a" }}>{l.ano_safra_descricao}</div>
                  </div>}
                  {l.ciclo_descricao && <div>
                    <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Ciclo</div>
                    <div style={{ color: "#1a1a1a" }}>{l.ciclo_descricao}</div>
                  </div>}
                  {l.centro_custo_nome && <div>
                    <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Centro de Custo</div>
                    <div style={{ color: "#1a1a1a" }}>{l.centro_custo_nome}</div>
                  </div>}
                  {l.conta_bancaria_nome && l.status_normalizado === "baixado" && <div>
                    <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Conta bancária</div>
                    <div style={{ color: "#1a1a1a" }}>{l.conta_bancaria_nome}</div>
                  </div>}
                  {l.data_baixa && <div>
                    <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Recebido em</div>
                    <div style={{ color: "#15803D", fontWeight: 600 }}>{fmtData(l.data_baixa)}</div>
                  </div>}
                  {(l.numero || l.nfe_numero) && <div>
                    <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Nº documento</div>
                    <div style={{ color: "#1a1a1a" }}>{l.nfe_numero ?? l.numero}</div>
                  </div>}
                  {l.origem_lancamento && <div>
                    <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Origem do lançamento</div>
                    <div style={{ color: "#1a1a1a" }}>{ORIGEM_LANC_LABEL[l.origem_lancamento] ?? l.origem_lancamento}</div>
                  </div>}
                </div>

                {l.observacao && (
                  <div style={{ background: "#F4F6FA", borderRadius: 6, padding: "6px 10px", fontSize: 11, color: "#555", borderLeft: "3px solid #DDE2EE" }}>
                    {l.observacao}
                  </div>
                )}
              </div>

              </div></div>
              {/* Comandos preservados, agora no núcleo superior */}
              <NativeActionOrbit inline label={nome}>
                {aberto && (
                  <OperationalButton data-arato-button="primary" onClick={() => { setPopover(null); abrirBaixa(l); }} style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, background: "#16A34A", color: "#fff", border: "none", cursor: "pointer", fontWeight: 700, fontSize: 11 }}>↓ Baixar</OperationalButton>
                )}
                {(l.status_normalizado === "baixado" || l.status_normalizado === "parcial") && (
                  <OperationalButton data-arato-button="secondary" onClick={() => { setPopover(null); reabrir(l); }} style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, background: "#F4F6FA", color: "#555", border: "0.5px solid #C9921B", cursor: "pointer", fontWeight: 600, fontSize: 11 }}>↺ Reabrir</OperationalButton>
                )}
                {l.status_normalizado !== "baixado" && l.status_normalizado !== "cancelado" && (
                  <OperationalButton data-arato-button="secondary" onClick={() => { setPopover(null); abrirReprog(l); }} style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, background: "#F4F6FA", color: "#555", border: "0.5px solid #DDE2EE", cursor: "pointer", fontWeight: 600, fontSize: 11 }}>↕ Reprogramar</OperationalButton>
                )}
                {l.status_normalizado !== "baixado" && (
                  <OperationalButton data-arato-button="secondary" onClick={() => { setPopover(null); abrirEditar(l); }} style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, background: "#F4F6FA", color: "#555", border: "0.5px solid #DDE2EE", cursor: "pointer", fontWeight: 600, fontSize: 11 }}>✎ Editar</OperationalButton>
                )}
                {podeExcluir(l) && (
                  <OperationalButton data-arato-button="danger" onClick={() => { setPopover(null); excluirLanc(l); }} style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, background: "#FEF2F2", color: "#B91C1C", border: "0.5px solid #FCA5A5", cursor: "pointer", fontWeight: 600, fontSize: 11 }}>🗑 Excluir</OperationalButton>
                )}
              </NativeActionOrbit>
            </NativeRecordPanel>
          </>
        );
      })()}

      {nativePresentation && !carregando && popBordero && borderosVisiveis.some(row=>row.id===popBordero.b.id) && (() => {
        const b = borderosVisiveis.find(row=>row.id===popBordero.b.id)!;
        const resumo = resumoBordero(b);
        const pago = resumo.status === "baixado";
        const parcial = resumo.status === "parcial";
        const qtd = (b.itens ?? []).length;
        return (
          <NativeRecordPanel key={b.id} label="Borderô em foco" routine="Contas a Receber" onClose={()=>setPopBordero(null)}>
            <div className="native-record-details"><div>
              <div style={{ padding: "12px 14px 10px", borderBottom: "0.5px solid #DDE2EE", background: pago ? "#E9F9EF" : "#FBF3E0" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: pago ? "#15803D" : "#7A5200" }}>{pago ? "✅ BORDERÔ RECEBIDO" : parcial ? "◐ BORDERÔ PARCIAL" : "📋 BORDERÔ PENDENTE"}</div>
                <div style={{ fontWeight: 700, fontSize: 13, color: "#1a1a1a", marginTop: 3 }}>{b.descricao || "Borderô"}{b.numero_titulo ? ` · Nº ${b.numero_titulo}` : ""}</div>
                {infoBordero.get(b.id)?.cliente && <div style={{ fontSize: 12, color: "#555", marginTop: 2 }}>Cliente: <strong style={{ color: "#1a1a1a" }}>{infoBordero.get(b.id)?.cliente}</strong></div>}
              </div>
              <div style={{ padding: "12px 14px", fontSize: 12, display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px 14px" }}>
                <div><div style={{ color: "#888", fontSize: 10 }}>NFs</div><div style={{ color: "#1a1a1a" }}>{qtd} NF{qtd !== 1 ? "s" : ""}</div></div>
                <div><div style={{ color: "#888", fontSize: 10 }}>Saldo em aberto</div><div style={{ color: parcial ? "#7A5200" : "#1a1a1a", fontWeight: 700 }}>{fmtBRL(resumo.saldo)}</div></div>
                {!pago && <div><div style={{ color: "#888", fontSize: 10 }}>Vencimento do saldo</div><div style={{ color: "#1a1a1a" }}>{fmtData(b.data_vencimento)}</div></div>}
                <div><div style={{ color: "#888", fontSize: 10 }}>Total das NFs</div><div style={{ color: "#1a1a1a", fontWeight: 700 }}>{fmtBRL(b.valor_total)}</div></div>
                {(pago || parcial) ? (
                  <>
                    <div><div style={{ color: "#888", fontSize: 10 }}>Principal recebido</div><div style={{ color: "#1a1a1a", fontWeight: 700 }}>{fmtBRL(b.valor_pago ?? b.valor_total)}</div></div>
                    <div><div style={{ color: "#888", fontSize: 10 }}>Data do recebimento</div><div style={{ color: "#1a1a1a" }}>{fmtData(b.data_pagamento)}</div></div>
                    {!!(b.valor_juros || b.valor_multa) && <div><div style={{ color: "#888", fontSize: 10 }}>Juros + Multa</div><div style={{ color: "#1a1a1a" }}>{fmtBRL((b.valor_juros ?? 0) + (b.valor_multa ?? 0))}</div></div>}
                    {!!b.valor_desconto && <div><div style={{ color: "#888", fontSize: 10 }}>Desconto</div><div style={{ color: "#1a1a1a" }}>{fmtBRL(b.valor_desconto)}</div></div>}
                  </>
                ) : (
                  <>
                    <div><div style={{ color: "#888", fontSize: 10 }}>Criado em</div><div style={{ color: "#1a1a1a" }}>{fmtData(b.created_at)}</div></div>
                    <div><div style={{ color: "#888", fontSize: 10 }}>Situação</div><div style={{ color: "#1a1a1a" }}>Aguardando confirmação</div></div>
                  </>
                )}
              </div>
            </div></div>
            <NativeActionOrbit inline label={b.descricao||"Borderô"}>
              <OperationalButton data-arato-button="secondary" onClick={() => { setPopBordero(null); abrirVerBordero(b); }} style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, background: "#F4F6FA", color: "#555", border: "0.5px solid #DDE2EE", cursor: "pointer", fontWeight: 600, fontSize: 11 }}>Ver NFs</OperationalButton>
              {(pago || parcial) && (
                <OperationalButton data-arato-button="danger" onClick={() => { setPopBordero(null); estornarBorderoAction(b); }} style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, background: "#FEF2F2", color: "#B91C1C", border: "0.5px solid #FCA5A5", cursor: "pointer", fontWeight: 600, fontSize: 11 }}>↩ Estornar recebimento</OperationalButton>
              )}
              {!pago && (
                <>
                  <OperationalButton data-arato-button="primary" onClick={() => { setPopBordero(null); abrirConfirmarBordero(b); }} style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, background: "#16A34A", color: "#fff", border: "none", cursor: "pointer", fontWeight: 700, fontSize: 11 }}>{parcial ? "Receber saldo restante" : "✅ Confirmar Recebimento"}</OperationalButton>
                  {!parcial && <OperationalButton data-arato-button="danger" onClick={() => { setPopBordero(null); cancelarBorderoAction(b); }} style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, background: "#FEF2F2", color: "#B91C1C", border: "0.5px solid #FCA5A5", cursor: "pointer", fontWeight: 600, fontSize: 11 }}>✕ Cancelar borderô</OperationalButton>}
                </>
              )}
            </NativeActionOrbit>
          </NativeRecordPanel>
        );
      })()}
      {nativePresentation && !carregando && selecionados.size > 0 && (
        <div className="op-bulk-actions native-bulk-actions" style={{
          position: "fixed", bottom: 24, left: "50%", transform: "translateX(-50%)",
          background: "#111111", color: "#fff", borderRadius: 12, padding: "10px 18px",
          display: "flex", alignItems: "center", gap: 14, boxShadow: "0 4px 20px rgba(0,0,0,.25)",
          zIndex: 900, whiteSpace: "nowrap", maxWidth: "calc(100vw - 32px)",
        }}>
          <span style={{ fontSize: 12 }}>
            <strong>{itensLote.length}</strong> título{itensLote.length !== 1 ? "s" : ""} selecionado{itensLote.length !== 1 ? "s" : ""}
            {itensLote.length > 0 && <>&nbsp;·&nbsp;<strong>{fmtBRL(itensLote.reduce((s, l) => s + saldoLote(l), 0))}</strong></>}
          </span>
<NativeActionOrbit label="Seleção em lote">          <OperationalButton data-arato-button="primary" onClick={abrirModalLote} style={{ background: "#16A34A", color: "#fff", border: "none", borderRadius: 8, padding: "6px 14px", fontWeight: 700, fontSize: 12, cursor: "pointer" }}>
            ✓ Baixar em Lote
          </OperationalButton>
          <OperationalButton data-arato-button="primary" onClick={abrirModalCriarBordero} style={{ background: "#C9921B", color: "#fff", border: "none", borderRadius: 8, padding: "6px 14px", fontWeight: 700, fontSize: 12, cursor: "pointer" }}>
            📋 Criar Borderô
          </OperationalButton>
          <OperationalButton data-arato-button="secondary" onClick={() => setSelecionados(new Set())} style={{ background: "none", border: "0.5px solid #555", color: "#fff", borderRadius: 8, padding: "6px 12px", fontSize: 12, cursor: "pointer" }}>
            Cancelar
          </OperationalButton></NativeActionOrbit>
        </div>
      )}

        {/* maxHeight + overflow:auto (em vez de só overflowX no container inteiro) —
            a barra de rolagem horizontal fica logo abaixo da área visível, não depois
            dos 1000 registros. Cabeçalho sticky pra não perder o contexto das colunas
            ao rolar verticalmente dentro do grid. Altura reaproveitando o espaço que
            sobrou com paddings mais enxutos acima e o borderô saindo do painel fixo. */}
        <div data-arato-grid-container="true" style={{ background: "#fff", border: "0.5px solid #DDE2EE", borderRadius: 12, overflow: "auto", maxHeight: "calc(100vh - 270px)" }}>

          <OperationalGrid data-op-title="Títulos e borderôs" data-arato-grid="true" style={{ width: "max-content", minWidth: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ background: "#F4F6FA", position: "sticky", top: 0, zIndex: 1 }}
                onContextMenu={e => { e.preventDefault(); setMenuColunas({ x: e.clientX, y: e.clientY }); }}
                title="Clique com botão direito para configurar colunas">
                {colunasVisiveis.filter(c=>!nativePresentation||c.key!=="acoes").map(c => { const h = c.label; if (c.key === "checkbox") return (
                  <th key="checkbox" style={{ padding: "7px 10px", borderBottom: "0.5px solid #DDE2EE", background: "#F4F6FA" }}>
                    <input type="checkbox" aria-label="Selecionar todos os títulos do filtro" title="Seleciona todos os títulos disponíveis no filtro, em todas as páginas" checked={idsSelecionaveis.length > 0 && idsSelecionaveis.every(id => selecionados.has(id))} onChange={toggleTodos} />
                  </th>
                ); return (
                  <th key={h} style={{ padding: "7px 10px", textAlign: "left", fontSize: 10, fontWeight: 700, color: "#555", borderBottom: "0.5px solid #DDE2EE", whiteSpace: "nowrap", background: "#F4F6FA" , width: cw(c.key), position: "relative"}}>
                    {h === "Lançamento" || h === "Vencimento" ? (
                      <OperationalButton data-arato-button="secondary"
                        onClick={() => clicarOrdenar(h === "Lançamento" ? "lancamento" : "vencimento")}
                        title="Ordenar por esta data"
                        style={{ background: "none", border: "none", cursor: "pointer", padding: 0, font: "inherit", fontWeight: 700, color: ordenarPor === (h === "Lançamento" ? "lancamento" : "vencimento") ? "#1A4870" : "#555", display: "flex", alignItems: "center", gap: 3 }}>
                        {h}
                        {ordenarPor === (h === "Lançamento" ? "lancamento" : "vencimento") && <span>{ordemAsc ? "▲" : "▼"}</span>}
                      </OperationalButton>
                    ) : h}
                    <ResizeHandle onMouseDown={startResize(c.key)} />
                  </th>
                ); })}
              </tr>
              {/* Filtros de coluna em todas as colunas: texto (contém) e valores (exato, >n, <n ou faixa n-m) */}
              <tr className="arato-grid-column-filters" style={{ background: "#fff", position: "sticky", top: 30, zIndex: 1 }}>
                {colunasVisiveis.filter(c=>!nativePresentation||c.key!=="acoes").map(c => {
                  const numerico = ["valor", "pago", "saldo", "dias"].includes(c.key);
                  const filtravel = numerico || c.key in COLUNAS_TEXTO_FILTRO;
                  return (
                    <th key={c.key} style={{ padding: "3px 6px", background: "#fff", borderBottom: "0.5px solid #DDE2EE", fontWeight: 400 }}>
                      {filtravel && (
                        <input value={filtrosCol[c.key] ?? ""} onChange={e => setFiltrosCol(p => ({ ...p, [c.key]: e.target.value }))}
                          placeholder={numerico ? "ex.: >1000" : COLUNAS_TEXTO_FILTRO[c.key]} aria-label={`Filtrar ${c.label}`}
                          style={{ width: "100%", boxSizing: "border-box", fontSize: 10, padding: "3px 5px", border: "0.5px solid #DDE2EE", borderRadius: 5, background: filtrosCol[c.key] ? "#FBF3E0" : "#fff" }} />
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {carregando && (
                <tr><td colSpan={colunasVisiveis.filter(c=>!nativePresentation||c.key!=="acoes").length} style={{ padding: 32, textAlign: "center", color: "#888" }}>Carregando...</td></tr>
              )}
              {!carregando && gridPagination.rows.map(entry => {
                if (entry.kind === "bordero") {
                  const b = entry.b;
                  const pago = entry.pago;
                  const qtdItens = (b.itens ?? []).length;
                  // Borderô no grid como qualquer título: cada informação na sua coluna (cor da linha continua diferente)
                  const info = infoBordero.get(b.id);
                  const res = resumoBordero(b);
                  const cel = (conteudo: ReactNode, extra: React.CSSProperties = {}) => <td style={{ padding: "7px 10px", ...extra }}>{conteudo}</td>;
                  const corTexto = pago ? "#15803D" : "#7A5200";
                  const celulasBordero: Record<string, ReactNode> = {
                    checkbox: cel(null),
                    origem: cel(<span style={{ fontSize: 10, fontWeight: 700, background: info?.origem === "PJ" ? "#F5F3FF" : "#E6F1FB", color: info?.origem === "PJ" ? "#5B21B6" : "#0C447C", padding: "2px 7px", borderRadius: 6 }}>{info?.origem ?? "PF"}</span>),
                    produtor: cel(info?.produtor ?? "—"),
                    numero: cel(b.numero_titulo ?? "—", { color: "#888", fontVariantNumeric: "tabular-nums" }),
                    pessoa: cel(info?.cliente ?? "—", { fontWeight: 600 }),
                    descricao: cel(<><span style={{ fontWeight: 700, color: corTexto }}>Borderô</span> · {qtdItens} NF{qtdItens !== 1 ? "s" : ""}</>),
                    operacao: cel(info?.operacao ?? "—"),
                    safra: cel("—"), ciclo: cel("—"), cc: cel("—"),
                    lancamento: cel(fmtData(b.created_at), { color: "#888" }),
                    vencimento: cel(fmtData(b.data_vencimento)),
                    dias: cel("—", { textAlign: "center" }),
                    venc_orig: cel("—", { color: "#888" }),
                    baixa: cel(fmtData(b.data_pagamento)),
                    valor: cel(fmtBRL(b.valor_total), { fontWeight: 600, textAlign: "right", color: "#16A34A" }),
                    pago: cel(fmtBRL(res.liquidado), { textAlign: "right", color: res.liquidado > 0 ? "#166534" : undefined }),
                    saldo: cel(fmtBRL(res.saldo), { textAlign: "right", fontWeight: 600 }),
                    moeda: cel("BRL", { textAlign: "center" }),
                    conta: cel(info?.conta ?? "—"),
                    nf: cel("—"),
                    lancado: cel("Borderô", { color: "#888" }),
                    usuario: cel([...new Set(itensDoBordero(b, resultado ?? []).map(l => l.usuario_origem).filter(Boolean))].join(", ") || "—"),
                    observacao: cel(b.descricao ?? "—", { color: "#888", maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }),
                    acoes: <td style={{ textAlign: "right" }}><OperationalButton data-arato-button="secondary" type="button" className="arato-row-action" onClick={e => { e.stopPropagation(); setPopBordero({ b, x: e.clientX, y: e.clientY }); }}>Ver</OperationalButton></td>,
                    status: cel(<span style={{ fontSize: 10, fontWeight: 700, background: pago ? "#DCFCE7" : "#FDE9BB", color: corTexto, padding: "2px 8px", borderRadius: 8, whiteSpace: "nowrap" }}>{pago ? "Borderô recebido" : res.status === "parcial" ? "Borderô parcial" : "Borderô pendente"}</span>),
                  };
                  return (
                    <tr key={`bdr-${b.id}`} tabIndex={nativePresentation?0:undefined} aria-label={nativePresentation?`Inspecionar borderô ${b.numero_titulo??b.descricao??b.id}`:undefined} onKeyDown={e=>{if(nativePresentation&&e.target===e.currentTarget&&(e.key==="Enter"||e.key===" ")){e.preventDefault();setPopover(null);setPopBordero({b,x:0,y:0});}}} onClick={e=>{if(nativePresentation)setPopover(null);setPopBordero({b,x:e.clientX,y:e.clientY});}} style={{ background: pago ? "#E9F9EF" : "#FBF3E0", borderBottom: pago ? "0.5px solid #16A34A60" : "0.5px solid #C9921B60", cursor: "pointer" }}>
                      {colunasVisiveis.filter(c=>!nativePresentation||c.key!=="acoes").map(c => <Fragment key={c.key}>{celulasBordero[c.key] ?? <td />}</Fragment>)}
                    </tr>
                  );
                }
                const l = entry.l;
                const sm = STATUS_OPCOES.find(s => s.v === statusExibido(l.status_normalizado, l.data_vencimento));
                const aberto = l.status_normalizado === "em_aberto" || l.status_normalizado === "vencido" || l.status_normalizado === "parcial";
                const dias = diasVencimento(l.data_vencimento, l.status_normalizado);
                const saldo = saldoBRL(l);
                const celulasGrid: Record<string, ReactNode> = {
                  checkbox: (
                    <td style={{ padding: "7px 10px" }}>
                      {aberto && <input type="checkbox" checked={selecionados.has(l.id)} aria-label={`Selecionar título ${l.numero??l.pessoa_nome??l.id}`} onChange={() => toggleSel(l.id)} />}
                    </td>
                  ),
                  origem: (
                    <td style={{ padding: "7px 10px" }}>
                      <span style={{ fontSize: 10, fontWeight: 700, background: l.origem_tabela === "lancamentos" ? "#E6F1FB" : "#F5F3FF", color: l.origem_tabela === "lancamentos" ? "#0C447C" : "#5B21B6", padding: "2px 7px", borderRadius: 6 }}>
                        {l.origem_tabela === "lancamentos" ? "PF" : "PJ"}
                      </span>
                    </td>
                  ),
                  produtor: (
                    <td style={{ padding: "7px 10px" }}>{l.produtor_nome ?? l.empresa_nome ?? "—"}</td>
                  ),
                  numero: (
                    <td style={{ padding: "7px 10px", color: "#888", fontVariantNumeric: "tabular-nums" }}>{l.numero ?? "—"}</td>
                  ),
                  pessoa: (
                    <td style={{ padding: "7px 10px" }}>{l.pessoa_nome ?? "—"}</td>
                  ),
                  descricao: (
                    <td style={{ padding: "7px 10px" }}>{l.descricao ?? "—"}</td>
                  ),
                  operacao: (
                    <td style={{ padding: "7px 10px" }}>{l.operacao_gerencial_nome ?? "—"}</td>
                  ),
                  safra: (
                    <td style={{ padding: "7px 10px" }}>{l.ano_safra_descricao ?? "—"}</td>
                  ),
                  ciclo: (
                    <td style={{ padding: "7px 10px" }}>{l.ciclo_descricao ?? "—"}</td>
                  ),
                  cc: (
                    <td style={{ padding: "7px 10px" }}>{l.centro_custo_nome ?? "—"}</td>
                  ),
                  lancamento: (
                    <td style={{ padding: "7px 10px", color: "#888" }}>{fmtData(l.data_lancamento)}</td>
                  ),
                  vencimento: (
                    <td style={{ padding: "7px 10px" }}>{fmtData(l.data_vencimento)}</td>
                  ),
                  dias: (
                    <td style={{ padding: "7px 10px", textAlign: "center", color: dias != null && dias < 0 ? "#E24B4A" : "#555" }}>{dias ?? "—"}</td>
                  ),
                  venc_orig: (
                    <td style={{ padding: "7px 10px", color: "#888", fontStyle: "italic" }}>{l.data_prorrogacao ? fmtData(l.data_prorrogacao) : "—"}</td>
                  ),
                  baixa: (
                    <td style={{ padding: "7px 10px" }} title={textoQuemBaixou(quemBaixou.get(l.id))}>{fmtData(l.data_baixa)}</td>
                  ),
                  valor: (
                    <td style={{ padding: "7px 10px", fontWeight: 600, textAlign: "right", color: "#16A34A" }}>
                      {ehUSD(l.moeda) ? (
                        <>
                          {emReais(l, l.valor) != null ? fmtBRL(emReais(l, l.valor)) : <span style={{ color: "#EF9F27", fontSize: 10 }}>sem cotação</span>}
                          <div style={{ fontSize: 10, fontWeight: 400, color: "#666", marginTop: 1 }} title={cotacoes.get(l.id) ? `Cotação do lançamento: ${cotacoes.get(l.id)}` : "Sem cotação no lançamento — usando a PTAX do dia"}>{fmtUSDn(l.valor)}{cotacoes.get(l.id) ? "" : " · PTAX"}</div>
                        </>
                      ) : fmtBRL(l.valor)}
                    </td>
                  ),
                  pago: (
                    <td style={{ padding: "7px 10px", textAlign: "right" }}>{fmtBRL(l.valor_pago)}</td>
                  ),
                  saldo: (
                    <td style={{ padding: "7px 10px", textAlign: "right", fontWeight: 600 }}>{fmtBRL(saldo)}</td>
                  ),
                  moeda: (
                    <td style={{ padding: "7px 10px", textAlign: "center" }}>{l.moeda ?? "—"}</td>
                  ),
                  conta: (
                    <td style={{ padding: "7px 10px" }}>{l.conta_bancaria_nome ?? "—"}</td>
                  ),
                  nf: (
                    <td style={{ padding: "7px 10px" }}>{l.nfe_numero ?? "—"}</td>
                  ),
                  usuario: (<td style={{ padding: "7px 10px" }}>{l.usuario_origem ?? "—"}</td>),
                  lancado: (
                    <td style={{ padding: "7px 10px", color: "#888" }}>{ORIGEM_LANC_LABEL[l.origem_lancamento ?? ""] ?? l.origem_lancamento ?? "—"}</td>
                  ),
                  observacao: (
                    <td style={{ padding: "7px 10px", color: "#888", maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={l.observacao ?? undefined}>{l.observacao ?? "—"}</td>
                  ),
                  acoes: (
                    <td style={{ textAlign: "right" }}>
                      {["em_aberto", "vencido", "parcial"].includes(l.status_normalizado ?? "") ? <OperationalButton data-arato-button="secondary" type="button" className="arato-row-action" onClick={e => { e.stopPropagation(); abrirBaixa(l); }}>Baixar</OperationalButton> : <OperationalButton data-arato-button="secondary" type="button" className="arato-row-action" onClick={e => { e.stopPropagation(); setPopover({ l, x: e.clientX, y: e.clientY }); }}>Ver</OperationalButton>}
                    </td>
                  ),
                  status: (
                    <td style={{ padding: "7px 10px" }} title={textoQuemBaixou(quemBaixou.get(l.id))}>
                      <span style={{ fontSize: 10, fontWeight: 700, background: sm?.bg ?? "#eee", color: sm?.color ?? "#555", padding: "2px 8px", borderRadius: 8 }}>{sm?.label ?? l.status_normalizado}</span>
                    </td>
                  ),
                };
                return (
                  <tr key={l.id} tabIndex={nativePresentation?0:undefined} aria-label={nativePresentation?`Inspecionar título ${l.numero??l.descricao??l.id}`:undefined} onKeyDown={e=>{if(nativePresentation&&e.target===e.currentTarget&&(e.key==='Enter'||e.key===' ')){e.preventDefault();setPopBordero(null);setPopover({l,x:0,y:0});}}}
                    onClick={e => {
                      if ((e.target as HTMLElement).closest("button,input,select,a")) return;
                      if(nativePresentation){setPopBordero(null);}
                      setPopover(p => p?.l.id === l.id && (!nativePresentation || p.l.origem_tabela === l.origem_tabela) ? null : { l, x: e.clientX, y: e.clientY });
                    }}
                    style={{ borderBottom: "0.5px solid #F0F2F7", background: selecionados.has(l.id) ? "#F0F7FF" : undefined, cursor: "pointer" }}>
                    {colunasVisiveis.filter(c=>!nativePresentation||c.key!=="acoes").map(c => <Fragment key={c.key}>{celulasGrid[c.key]}</Fragment>)}
                  </tr>
                );
              })}
              {!carregando && linhas.length === 0 && (
                <tr><td colSpan={colunasVisiveis.filter(c=>!nativePresentation||c.key!=="acoes").length} style={{ padding: 32, textAlign: "center", color: "#888" }}>Nenhum lançamento encontrado para esse filtro/período.</td></tr>
              )}
            </tbody>
          </OperationalGrid>
        </div>
        {!carregando && <GridPagination pagination={gridPagination} />}
      </div>

      {/* ── Popover de lançamento — detalhe + ações rápidas ── */}
      {menuColunas && <ContextMenuColunas x={menuColunas.x} y={menuColunas.y} colunas={columnDefinitions.filter(c=>!nativePresentation||c.key!=="acoes")} ordemTodas={ordemCols.filter(key=>!nativePresentation||key!=="acoes")} visiveis={visCols} onToggle={toggleCol} onMover={moverColuna} onResetar={resetarCols} onClose={() => setMenuColunas(null)} />}
      {!nativePresentation && <>      {popover && (() => {
        const l = popover.l;
        const dias = diasVencimento(l.data_vencimento, l.status_normalizado);
        const sm = STATUS_OPCOES.find(s => s.v === statusExibido(l.status_normalizado, l.data_vencimento));
        const nome = l.pessoa_nome ?? l.descricao ?? "—";
        const saldo = saldoBRL(l);
        const aberto = l.status_normalizado === "em_aberto" || l.status_normalizado === "vencido" || l.status_normalizado === "parcial";
        const W = 560, H = 420;
        const top  = Math.min(popover.y + 10, (typeof window !== "undefined" ? window.innerHeight : 800) - H);
        const left = Math.max(8, Math.min(popover.x - 20, (typeof window !== "undefined" ? window.innerWidth : 1200) - W - 8));
        return (
          <>
            <div style={{ position: "fixed", inset: 0, zIndex: 1490 }} onClick={() => setPopover(null)} />
            <div data-arato-statistic="action" style={{ position: "fixed", top, left, zIndex: 1491, width: W, display: "flex", background: "#fff", borderRadius: 12, boxShadow: "0 8px 32px rgba(11,45,80,0.22)", border: "0.5px solid #DDE2EE", overflow: "hidden" }}>
              <div style={{ flex: 1, minWidth: 0, maxHeight: "85vh", overflowY: "auto" }}>
              {/* Header */}
              <div style={{ padding: "12px 14px 10px", borderBottom: "0.5px solid #DDE2EE", background: "#F4F6FA" }}>
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 13, color: "#1a1a1a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nome}</div>
                    {l.descricao && l.descricao !== nome && <div style={{ fontSize: 11, color: "#888", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.descricao}</div>}
                  </div>
                  <div style={{ display: "flex", gap: 6, flexShrink: 0, alignItems: "center" }}>
                    <span style={{ fontSize: 10, fontWeight: 700, background: l.origem_tabela === "lancamentos" ? "#E6F1FB" : "#F5F3FF", color: l.origem_tabela === "lancamentos" ? "#0C447C" : "#5B21B6", padding: "2px 7px", borderRadius: 6 }}>
                      {l.origem_tabela === "lancamentos" ? "PF" : "PJ"}
                    </span>
                    <span style={{ fontSize: 10, padding: "2px 8px", borderRadius: 6, fontWeight: 700, background: sm?.bg ?? "#eee", color: sm?.color ?? "#555" }}>{sm?.label ?? l.status_normalizado}</span>
                    <ClipDocumentos origemTabela={l.origem_tabela as "lancamentos" | "empresa_lancamentos"} lancamentoId={l.id} tipo="cr" zIndex={1500} />
                    <OperationalButton data-arato-button="icon" onClick={() => setPopover(null)} style={{ background: "none", border: "none", cursor: "pointer", color: "#888", fontSize: 16, lineHeight: 1, padding: 2 }}>×</OperationalButton>
                  </div>
                </div>
              </div>

              {/* Body */}
              <div data-arato-statistic="display" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
                <div>
                  <div style={{ fontSize: 10, color: "#888", marginBottom: 2 }}>Valor</div>
                  <div style={{ fontWeight: 700, fontSize: 18, color: "#16A34A", fontVariantNumeric: "tabular-nums" }}>{fmtNaMoeda(l.valor, l.moeda)}</div>
                  {ehUSD(l.moeda) && emReais(l, l.valor) != null && <div style={{ fontSize: 11, color: "#666" }}>≈ {fmtBRL(emReais(l, l.valor))}</div>}
                </div>

                {l.status_normalizado === "parcial" && (
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    <div style={{ background: "#F4F6FA", borderRadius: 6, padding: "6px 10px" }}>
                      <div style={{ fontSize: 10, color: "#888", marginBottom: 2 }}>Recebido</div>
                      <div style={{ fontWeight: 600, fontSize: 13, color: "#16A34A" }}>{fmtBRL(l.valor_pago)}</div>
                    </div>
                    <div style={{ background: "#FEF3C7", border: "0.5px solid #F0C060", borderRadius: 6, padding: "6px 10px" }}>
                      <div style={{ fontSize: 10, color: "#8B5E14", marginBottom: 2, fontWeight: 600 }}>Saldo a receber</div>
                      <div style={{ fontWeight: 700, fontSize: 14, color: "#C9921B" }}>{fmtBRL(saldo)}</div>
                    </div>
                  </div>
                )}

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px 12px", fontSize: 11 }}>
                  <div>
                    <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Vencimento</div>
                    <div style={{ fontWeight: 600, color: dias != null && dias < 0 ? "#E24B4A" : "#1a1a1a" }}>{fmtData(l.data_vencimento)}</div>
                    {dias != null && <div style={{ fontSize: 10, color: dias < 0 ? "#E24B4A" : "#888", fontWeight: 700 }}>{dias < 0 ? `${Math.abs(dias)} dia${Math.abs(dias) !== 1 ? "s" : ""} em atraso` : dias === 0 ? "Vence hoje" : `em ${dias} dia${dias !== 1 ? "s" : ""}`}</div>}
                  </div>
                  {(l.produtor_nome || l.empresa_nome) && <div>
                    <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>{l.produtor_nome ? "Produtor" : "Empresa"}</div>
                    <div style={{ color: "#1a1a1a" }}>{l.produtor_nome ?? l.empresa_nome}</div>
                  </div>}
                  {l.operacao_gerencial_nome && <div>
                    <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Operação Gerencial</div>
                    <div style={{ color: "#1a1a1a" }}>{l.operacao_gerencial_nome}</div>
                  </div>}
                  {l.ano_safra_descricao && <div>
                    <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Safra</div>
                    <div style={{ color: "#1a1a1a" }}>{l.ano_safra_descricao}</div>
                  </div>}
                  {l.ciclo_descricao && <div>
                    <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Ciclo</div>
                    <div style={{ color: "#1a1a1a" }}>{l.ciclo_descricao}</div>
                  </div>}
                  {l.centro_custo_nome && <div>
                    <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Centro de Custo</div>
                    <div style={{ color: "#1a1a1a" }}>{l.centro_custo_nome}</div>
                  </div>}
                  {l.conta_bancaria_nome && l.status_normalizado === "baixado" && <div>
                    <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Conta bancária</div>
                    <div style={{ color: "#1a1a1a" }}>{l.conta_bancaria_nome}</div>
                  </div>}
                  {l.data_baixa && <div>
                    <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Recebido em</div>
                    <div style={{ color: "#15803D", fontWeight: 600 }}>{fmtData(l.data_baixa)}</div>
                  </div>}
                  {(l.numero || l.nfe_numero) && <div>
                    <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Nº documento</div>
                    <div style={{ color: "#1a1a1a" }}>{l.nfe_numero ?? l.numero}</div>
                  </div>}
                  {l.origem_lancamento && <div>
                    <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Origem do lançamento</div>
                    <div style={{ color: "#1a1a1a" }}>{ORIGEM_LANC_LABEL[l.origem_lancamento] ?? l.origem_lancamento}</div>
                  </div>}
                </div>

                {l.observacao && (
                  <div style={{ background: "#F4F6FA", borderRadius: 6, padding: "6px 10px", fontSize: 11, color: "#555", borderLeft: "3px solid #DDE2EE" }}>
                    {l.observacao}
                  </div>
                )}
              </div>

              </div>
              {/* Ações — coluna vertical na margem direita */}
              <div  style={{ width: 170, flexShrink: 0, padding: "12px 10px", borderLeft: "0.5px solid #DDE2EE", background: "#FAFBFD", display: "flex", flexDirection: "column", gap: 6, maxHeight: "85vh", overflowY: "auto" }}>
                {aberto && (
                  <OperationalButton data-arato-button="primary" onClick={() => { setPopover(null); abrirBaixa(l); }} style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, background: "#16A34A", color: "#fff", border: "none", cursor: "pointer", fontWeight: 700, fontSize: 11 }}>↓ Baixar</OperationalButton>
                )}
                {(l.status_normalizado === "baixado" || l.status_normalizado === "parcial") && (
                  <OperationalButton data-arato-button="secondary" onClick={() => { setPopover(null); reabrir(l); }} style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, background: "#F4F6FA", color: "#555", border: "0.5px solid #C9921B", cursor: "pointer", fontWeight: 600, fontSize: 11 }}>↺ Reabrir</OperationalButton>
                )}
                {l.status_normalizado !== "baixado" && l.status_normalizado !== "cancelado" && (
                  <OperationalButton data-arato-button="secondary" onClick={() => { setPopover(null); abrirReprog(l); }} style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, background: "#F4F6FA", color: "#555", border: "0.5px solid #DDE2EE", cursor: "pointer", fontWeight: 600, fontSize: 11 }}>↕ Reprogramar</OperationalButton>
                )}
                {l.status_normalizado !== "baixado" && (
                  <OperationalButton data-arato-button="secondary" onClick={() => { setPopover(null); abrirEditar(l); }} style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, background: "#F4F6FA", color: "#555", border: "0.5px solid #DDE2EE", cursor: "pointer", fontWeight: 600, fontSize: 11 }}>✎ Editar</OperationalButton>
                )}
                {podeExcluir(l) && (
                  <OperationalButton data-arato-button="danger" onClick={() => { setPopover(null); excluirLanc(l); }} style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, background: "#FEF2F2", color: "#B91C1C", border: "0.5px solid #FCA5A5", cursor: "pointer", fontWeight: 600, fontSize: 11 }}>🗑 Excluir</OperationalButton>
                )}
              </div>
            </div>
          </>
        );
      })()}

</>}

      {/* ── Barra flutuante de seleção — Baixar em Lote ── */}
      {!nativePresentation && <>      {selecionados.size > 0 && (
        <div className="op-bulk-actions" style={{
          position: "fixed", bottom: 24, left: "50%", transform: "translateX(-50%)",
          background: "#111111", color: "#fff", borderRadius: 12, padding: "10px 18px",
          display: "flex", alignItems: "center", gap: 14, boxShadow: "0 4px 20px rgba(0,0,0,.25)",
          zIndex: 900, whiteSpace: "nowrap", maxWidth: "calc(100vw - 32px)",
        }}>
          <span style={{ fontSize: 12 }}>
            <strong>{itensLote.length}</strong> título{itensLote.length !== 1 ? "s" : ""} selecionado{itensLote.length !== 1 ? "s" : ""}
            {itensLote.length > 0 && <>&nbsp;·&nbsp;<strong>{fmtBRL(itensLote.reduce((s, l) => s + saldoLote(l), 0))}</strong></>}
          </span>
          <OperationalButton data-arato-button="primary" onClick={abrirModalLote} style={{ background: "#16A34A", color: "#fff", border: "none", borderRadius: 8, padding: "6px 14px", fontWeight: 700, fontSize: 12, cursor: "pointer" }}>
            ✓ Baixar em Lote
          </OperationalButton>
          <OperationalButton data-arato-button="primary" onClick={abrirModalCriarBordero} style={{ background: "#C9921B", color: "#fff", border: "none", borderRadius: 8, padding: "6px 14px", fontWeight: 700, fontSize: 12, cursor: "pointer" }}>
            📋 Criar Borderô
          </OperationalButton>
          <OperationalButton data-arato-button="secondary" onClick={() => setSelecionados(new Set())} style={{ background: "none", border: "0.5px solid #555", color: "#fff", borderRadius: 8, padding: "6px 12px", fontSize: 12, cursor: "pointer" }}>
            Cancelar
          </OperationalButton>
        </div>
      )}

</>}
      {!nativePresentation && popBordero && (() => {
        const b = popBordero.b;
        const resumo = resumoBordero(b);
        const pago = resumo.status === "baixado";
        const parcial = resumo.status === "parcial";
        const W = 560, H = pago ? 420 : 360;
        const top  = Math.min(popBordero.y + 10, (typeof window !== "undefined" ? window.innerHeight : 800) - H);
        const left = Math.max(8, Math.min(popBordero.x - 20, (typeof window !== "undefined" ? window.innerWidth : 1200) - W - 8));
        const qtd = (b.itens ?? []).length;
        const rot: React.CSSProperties = { color: "#888", fontSize: 10 };
        const btn: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, cursor: "pointer", fontWeight: 600, fontSize: 11 };
        return (
          <>
            <div style={{ position: "fixed", inset: 0, zIndex: 1490 }} onClick={() => setPopBordero(null)} />
            <div style={{ position: "fixed", top, left, zIndex: 1491, width: W, display: "flex", background: "#fff", borderRadius: 12, boxShadow: "0 8px 32px rgba(11,45,80,0.22)", border: "0.5px solid #DDE2EE", overflow: "hidden" }}>
              <div style={{ flex: 1, minWidth: 0, maxHeight: "85vh", overflowY: "auto" }}>
                <div style={{ padding: "12px 14px 10px", borderBottom: "0.5px solid #DDE2EE", background: pago ? "#E9F9EF" : "#FBF3E0" }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: pago ? "#15803D" : "#7A5200" }}>{pago ? "✅ BORDERÔ RECEBIDO" : parcial ? "◐ BORDERÔ PARCIAL" : "📋 BORDERÔ PENDENTE"}</div>
                  <div style={{ fontWeight: 700, fontSize: 13, color: "#1a1a1a", marginTop: 3 }}>{b.descricao || "Borderô"}{b.numero_titulo ? ` · Nº ${b.numero_titulo}` : ""}</div>
                  {infoBordero.get(b.id)?.cliente && <div style={{ fontSize: 12, color: "#555", marginTop: 2 }}>Cliente: <strong style={{ color: "#1a1a1a" }}>{infoBordero.get(b.id)?.cliente}</strong></div>}
                </div>
                <div style={{ padding: "12px 14px", fontSize: 12, display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px 14px" }}>
                  <div><div style={rot}>NFs</div><div style={{ color: "#1a1a1a" }}>{qtd} NF{qtd !== 1 ? "s" : ""}</div></div>
                  <div><div style={rot}>Saldo em aberto</div><div style={{ color: parcial ? "#7A5200" : "#1a1a1a", fontWeight: 700 }}>{fmtBRL(resumo.saldo)}</div></div>
                  {!pago && <div><div style={rot}>Vencimento do saldo</div><div style={{ color: "#1a1a1a" }}>{fmtData(b.data_vencimento)}</div></div>}
                  <div><div style={rot}>Total das NFs</div><div style={{ color: "#1a1a1a", fontWeight: 700 }}>{fmtBRL(b.valor_total)}</div></div>
                  {(pago || parcial) ? (
                    <>
                      <div><div style={rot}>Principal recebido</div><div style={{ color: "#1a1a1a", fontWeight: 700 }}>{fmtBRL(b.valor_pago ?? b.valor_total)}</div></div>
                      <div><div style={rot}>Data do recebimento</div><div style={{ color: "#1a1a1a" }}>{fmtData(b.data_pagamento)}</div></div>
                      {!!(b.valor_juros || b.valor_multa) && <div><div style={rot}>Juros + Multa</div><div style={{ color: "#1a1a1a" }}>{fmtBRL((b.valor_juros ?? 0) + (b.valor_multa ?? 0))}</div></div>}
                      {!!b.valor_desconto && <div><div style={rot}>Desconto</div><div style={{ color: "#1a1a1a" }}>{fmtBRL(b.valor_desconto)}</div></div>}
                    </>
                  ) : (
                    <>
                      <div><div style={rot}>Criado em</div><div style={{ color: "#1a1a1a" }}>{fmtData(b.created_at)}</div></div>
                      <div><div style={rot}>Situação</div><div style={{ color: "#1a1a1a" }}>Aguardando confirmação</div></div>
                    </>
                  )}
                </div>
              </div>
              <div style={{ width: 170, flexShrink: 0, padding: "12px 10px", borderLeft: "0.5px solid #DDE2EE", background: "#FAFBFD", display: "flex", flexDirection: "column", gap: 6 }}>
                <OperationalButton data-arato-button="secondary" onClick={() => { setPopBordero(null); abrirVerBordero(b); }} style={{ ...btn, background: "#fff", color: "#1a1a1a", border: "0.5px solid #DDE2EE" }}>Ver NFs</OperationalButton>
                {(pago || parcial) && (
                  <OperationalButton data-arato-button="danger" onClick={() => { setPopBordero(null); estornarBorderoAction(b); }} style={{ ...btn, background: "#FEF2F2", color: "#B91C1C", border: "0.5px solid #FCA5A5" }}>↩ Estornar recebimento</OperationalButton>
                )}
                {!pago && (
                  <>
                    <OperationalButton data-arato-button="primary" onClick={() => { setPopBordero(null); abrirConfirmarBordero(b); }} style={{ ...btn, background: "#16A34A", color: "#fff", border: "none", fontWeight: 700 }}>{parcial ? "Receber saldo restante" : "✅ Confirmar Recebimento"}</OperationalButton>
                    {!parcial && <OperationalButton data-arato-button="danger" onClick={() => { setPopBordero(null); cancelarBorderoAction(b); }} style={{ ...btn, background: "#FEF2F2", color: "#B91C1C", border: "0.5px solid #FCA5A5" }}>✕ Cancelar borderô</OperationalButton>}
                  </>
                )}
              </div>
            </div>
          </>
        );
      })()}

      {/* ══ MODAL — Criar Borderô ══ */}
      {modalCriarBordero && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", zIndex: 1001, display: "flex", alignItems: "center", justifyContent: "center" }}
          onClick={() => setModalCriarBordero(false)}>
          <div data-arato-dialog="page" style={{ background: "#fff", borderRadius: 12, padding: 24, width: "min(96vw, 760px)", maxHeight: "90vh", overflowY: "auto" }} onClick={e => e.stopPropagation()}>
            <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <h2 data-arato-h2="true" style={{ margin: 0, fontSize: 15, color: "#0B2D50" }}>📋 Criar Borderô</h2>
              <OperationalButton data-arato-button="icon" onClick={() => setModalCriarBordero(false)} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "#888" }}>×</OperationalButton>
            </div>
            <div data-arato-dialog-body="true" style={{ fontSize: 11, color: "#888", marginBottom: 14 }}>
              Agrupa os títulos selecionados sem baixar agora — define data e conta bancária depois, ao confirmar o recebimento do borderô inteiro de uma vez.
            </div>

            <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 14 }}>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Descrição do borderô (opcional)</label>
                <input value={borderoDesc} onChange={e => setBorderoDesc(e.target.value)}
                  placeholder={`Borderô ${new Date().toLocaleDateString("pt-BR")} — ${itensLote.length} título${itensLote.length !== 1 ? "s" : ""}`}
                  style={{ ...inp, width: "100%", boxSizing: "border-box" }} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Nº do documento (automático se vazio)</label>
                <input value={borderoNumeroTitulo} onChange={e => setBorderoNumeroTitulo(e.target.value)}
                  placeholder="Gerado ao criar: BD000001…"
                  style={{ ...inp, width: "100%", boxSizing: "border-box" }} />
              </div>
            </div>
            <div data-arato-dialog-body="true" style={{ marginBottom: 14 }}>
              <label data-arato-label="true" style={lbl}>Data de vencimento do borderô (opcional)</label>
              <InputData type="date" value={borderoVencimento} onChange={e => setBorderoVencimento(e.target.value)}
                style={{ ...inp, width: "100%", maxWidth: 220, boxSizing: "border-box" }} />
            </div>

            <div data-arato-dialog-body="true" style={{ fontSize: 11, color: "#888", marginBottom: 8 }}>
              O borderô é o título (documento de recebimento real) — as NFs abaixo são só referência, o valor de cada uma não é editável aqui. Valor a receber, juros, multa e desconto do título inteiro são definidos na hora de confirmar o recebimento.
            </div>
            <div data-arato-dialog-body="true" style={{ border: "0.5px solid #DDE2EE", borderRadius: 8, overflow: "hidden", marginBottom: 14 }}>
              <div data-arato-dialog-body="true" style={{ background: "#F4F6FA", padding: "6px 10px", fontSize: 9, fontWeight: 700, color: "#888", textTransform: "uppercase", display: "grid", gridTemplateColumns: "60px 1fr 90px 90px 110px", gap: 6 }}>
                <span>Origem</span><span>Título</span><span>Nº NF</span><span>Venc.</span><span style={{ textAlign: "right" }}>Valor</span>
              </div>
              {itensLote.map((l, i) => (
                <div key={l.id} style={{ display: "grid", gridTemplateColumns: "60px 1fr 90px 90px 110px", gap: 6, padding: "6px 10px", borderTop: i > 0 ? "0.5px solid #F0F2F7" : "none", fontSize: 12, alignItems: "center" }}>
                  <span style={{ fontSize: 9, fontWeight: 700, color: l.origem_tabela === "lancamentos" ? "#0C447C" : "#5B21B6" }}>{l.origem_tabela === "lancamentos" ? "PF" : "PJ"}</span>
                  <span style={{ color: "#111", fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.pessoa_nome ?? l.descricao}</span>
                  <span style={{ color: "#888", fontSize: 11, whiteSpace: "nowrap" }}>{l.numero ?? "—"}</span>
                  <span style={{ color: "#888", fontSize: 11, whiteSpace: "nowrap" }}>{fmtData(l.data_vencimento)}</span>
                  <span style={{ textAlign: "right", fontWeight: 600, color: "#555", whiteSpace: "nowrap" }}>{fmtBRL(saldoLote(l))}</span>
                </div>
              ))}
              <div data-arato-dialog-body="true" style={{ background: "#F4F6FA", padding: "8px 10px", display: "flex", justifyContent: "space-between", borderTop: "0.5px solid #DDE2EE" }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: "#555" }}>Total do borderô</span>
                <span style={{ fontSize: 14, fontWeight: 700, color: "#16A34A" }}>{fmtBRL(itensLote.reduce((s, l) => s + saldoLote(l), 0))}</span>
              </div>
            </div>

            {erroBordero && <div style={{ fontSize: 12, color: "#791F1F", background: "#FCEBEB", padding: "8px 10px", borderRadius: 6, marginBottom: 12 }}>{erroBordero}</div>}
            <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <OperationalButton data-arato-button="secondary" onClick={() => setModalCriarBordero(false)} style={{ ...inp, background: "#fff", cursor: "pointer" }}>Cancelar</OperationalButton>
              <OperationalButton data-arato-button="primary" onClick={criarBorderoAction} disabled={salvandoBordero}
                style={{ ...inp, background: "#C9921B", color: "#fff", fontWeight: 700, cursor: "pointer", border: "none" }}>
                {salvandoBordero ? "Criando..." : `Criar Borderô (${itensLote.length})`}
              </OperationalButton>
            </div>
          </div>
        </div>
      )}

      {/* ══ MODAL — Confirmar Pagamento de Borderô ══ */}
      {modalConfirmarBordero && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", zIndex: 1001, display: "flex", alignItems: "center", justifyContent: "center" }}
          onClick={() => setModalConfirmarBordero(null)}>
          <div data-arato-dialog="page" style={{ background: "#fff", borderRadius: 12, padding: 24, width: "min(94vw, 680px)", maxHeight: "90vh", overflowY: "auto" }} onClick={e => e.stopPropagation()}>
            <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <h2 data-arato-h2="true" style={{ margin: 0, fontSize: 15, color: "#0B2D50" }}>✅ Confirmar Recebimento do Borderô</h2>
              <OperationalButton data-arato-button="icon" onClick={() => setModalConfirmarBordero(null)} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "#888" }}>×</OperationalButton>
            </div>
            <div data-arato-dialog-body="true" style={{ fontSize: 12, color: "#555", marginBottom: 14 }}>
              {modalConfirmarBordero.descricao}{modalConfirmarBordero.numero_titulo ? ` · Nº ${modalConfirmarBordero.numero_titulo}` : ""} · Total das NFs: <strong>{fmtBRL(modalConfirmarBordero.valor_total)}</strong>
            </div>
            <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Data do recebimento *</label>
                <InputData type="date" value={confirmData} onChange={e => setConfirmData(e.target.value)} style={{ ...inp, width: "100%", boxSizing: "border-box" }} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Conta bancária *</label>
                <SelectField value={confirmConta} onChange={e => setConfirmConta(e.target.value)} style={{ ...inp, width: "100%", boxSizing: "border-box" }}>
                  <option value="">Selecionar...</option>
                  {confirmContasOpcoes.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </SelectField>
              </div>
            </div>

            <div data-arato-dialog-body="true" style={{ fontSize: 11, color: "#555", fontWeight: 600, margin: "16px 0 6px" }}>Valor, juros, multa e desconto do título</div>
            <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10 }}>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Valor a receber *</label>
                <InputMonetario value={confirmValorPago} onChange={setConfirmValorPago} style={{ ...inp, width: "100%", boxSizing: "border-box", fontWeight: 700, color: confirmValorPago < (modalConfirmarBordero.valor_total ?? 0) ? "#C9921B" : "#1a1a1a" }} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Juros</label>
                <input value={confirmJuros} onChange={e => setConfirmJuros(e.target.value)} style={{ ...inp, width: "100%", boxSizing: "border-box" }} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Multa</label>
                <input value={confirmMulta} onChange={e => setConfirmMulta(e.target.value)} style={{ ...inp, width: "100%", boxSizing: "border-box" }} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Desconto</label>
                <input value={confirmDesconto} onChange={e => setConfirmDesconto(e.target.value)} style={{ ...inp, width: "100%", boxSizing: "border-box" }} />
              </div>
            </div>
            <div data-arato-dialog-body="true" style={{ display: "flex", justifyContent: "space-between", marginTop: 8, fontSize: 12 }}>
              <span style={{ color: "#888" }}>Valor a receber menor que o total das NFs = baixa parcial do título (o restante continua em aberto).</span>
              <strong style={{ color: "#16A34A", whiteSpace: "nowrap", marginLeft: 12 }}>Total: {fmtBRL(totalConfirm)}</strong>
            </div>

            {confirmItens.length > 0 && (
              <div style={{ marginTop: 16 }}>
                <div style={{ fontSize: 11, color: "#555", fontWeight: 600, marginBottom: 6 }}>NFs deste título (referência — valor rateado proporcionalmente)</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 90px 90px 90px", gap: 6, alignItems: "center", fontSize: 11 }}>
                  <span style={{ color: "#888" }}>Título</span>
                  <span style={{ color: "#888" }}>Nº NF</span>
                  <span style={{ color: "#888" }}>Venc.</span>
                  <span style={{ textAlign: "right", color: "#888" }}>Valor</span>
                  {confirmItens.map(l => (
                    <div key={l.id} style={{ display: "contents" }}>
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={l.descricao ?? undefined}>{l.descricao}</span>
                      <span>{l.numero ?? "—"}</span>
                      <span>{fmtData(l.data_vencimento)}</span>
                      <span style={{ textAlign: "right", fontWeight: 600, color: "#555" }}>{fmtBRL(saldoLote(l))}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {erroBordero && <div style={{ marginTop: 12, fontSize: 12, color: "#791F1F", background: "#FCEBEB", padding: "8px 10px", borderRadius: 6 }}>{erroBordero}</div>}
            <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 18 }}>
              <OperationalButton data-arato-button="secondary" onClick={() => setModalConfirmarBordero(null)} style={{ ...inp, background: "#fff", cursor: "pointer" }}>Cancelar</OperationalButton>
              <OperationalButton data-arato-button="primary" onClick={confirmarBorderoAction} disabled={salvandoBordero}
                style={{ ...inp, background: "#16A34A", color: "#fff", fontWeight: 700, cursor: "pointer", border: "none" }}>
                {salvandoBordero ? "Confirmando..." : "Confirmar Recebimento"}
              </OperationalButton>
            </div>
          </div>
        </div>
      )}

      {/* ══ MODAL — Ver Itens do Borderô ══ */}
      {modalVerBordero && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", zIndex: 1001, display: "flex", alignItems: "center", justifyContent: "center" }}
          onClick={() => setModalVerBordero(null)}>
          <div data-arato-dialog="page" style={{ background: "#fff", borderRadius: 12, padding: 24, width: "min(96vw, 760px)", maxHeight: "90vh", overflowY: "auto" }} onClick={e => e.stopPropagation()}>
            <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <h2 data-arato-h2="true" style={{ margin: 0, fontSize: 15, color: "#0B2D50" }}>Borderô — {modalVerBordero.descricao}</h2>
              <OperationalButton data-arato-button="icon" onClick={() => setModalVerBordero(null)} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "#888" }}>×</OperationalButton>
            </div>
            <div data-arato-dialog-body="true" style={{ fontSize: 11, color: "#888", marginBottom: 14 }}>
              {modalVerBordero.status === "pago" ? "✅ Pago" : "⏳ Pendente"} · Total: <strong>{fmtBRL(modalVerBordero.valor_total)}</strong>
            </div>
            {carregandoVerBordero ? (
              <div style={{ padding: 24, textAlign: "center", color: "#888" }}>Carregando...</div>
            ) : (
              <div style={{ border: "0.5px solid #DDE2EE", borderRadius: 8, overflow: "hidden" }}>
                <div style={{ background: "#F4F6FA", padding: "6px 10px", fontSize: 9, fontWeight: 700, color: "#888", textTransform: "uppercase", display: "grid", gridTemplateColumns: "60px 1.6fr 90px 90px 90px", gap: 6 }}>
                  <span>Origem</span><span>Título</span><span>Nº NF</span><span>Venc.</span><span style={{ textAlign: "right" }}>Valor</span>
                </div>
                {verBorderoItens.map((l, i) => (
                  <div key={l.id} style={{ display: "grid", gridTemplateColumns: "60px 1.6fr 90px 90px 90px", gap: 6, padding: "6px 10px", borderTop: i > 0 ? "0.5px solid #F0F2F7" : "none", fontSize: 12, alignItems: "center" }}>
                    <span style={{ fontSize: 9, fontWeight: 700, color: l.origem_tabela === "lancamentos" ? "#0C447C" : "#5B21B6" }}>{l.origem_tabela === "lancamentos" ? "PF" : "PJ"}</span>
                    <span style={{ color: "#111", fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.pessoa_nome ?? l.descricao}</span>
                    <span style={{ color: "#888", fontSize: 11, whiteSpace: "nowrap" }}>{l.nfe_numero ?? "—"}</span>
                    <span style={{ color: "#888", fontSize: 11, whiteSpace: "nowrap" }}>{fmtData(l.data_vencimento)}</span>
                    <span style={{ fontWeight: 600, textAlign: "right", whiteSpace: "nowrap" }}>{fmtBRL(l.valor)}</span>
                  </div>
                ))}
                {verBorderoItens.length === 0 && <div style={{ padding: 24, textAlign: "center", color: "#888", fontSize: 12 }}>Nenhum item encontrado.</div>}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══ MODAL — Baixar em Lote ══ */}
      {modalLote && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", zIndex: 1001, display: "flex", alignItems: "center", justifyContent: "center" }}
          onClick={() => setModalLote(false)}>
          <div data-arato-dialog="page" style={{ background: "#fff", borderRadius: 12, padding: 24, width: "min(96vw, 900px)", maxHeight: "90vh", overflowY: "auto" }} onClick={e => e.stopPropagation()}>
            <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <h2 data-arato-h2="true" style={{ margin: 0, fontSize: 15, color: "#0B2D50" }}>✓ Baixar em Lote</h2>
              <OperationalButton data-arato-button="icon" onClick={() => setModalLote(false)} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "#888" }}>×</OperationalButton>
            </div>
            <div data-arato-dialog-body="true" style={{ fontSize: 11, color: "#888", marginBottom: 14 }}>
              {itensLote.length} título{itensLote.length !== 1 ? "s" : ""} · total original {fmtBRL(itensLote.reduce((s, l) => s + saldoLote(l), 0))}
            </div>

            <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 14 }}>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Data do recebimento *</label>
                <InputData type="date" value={loteData} onChange={e => setLoteData(e.target.value)} style={{ ...inp, width: "100%", boxSizing: "border-box" }} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Conta bancária *</label>
                <SelectField value={loteConta} onChange={e => setLoteConta(e.target.value)} style={{ ...inp, width: "100%", boxSizing: "border-box" }}>
                  <option value="">Selecionar...</option>
                  {loteContasOpcoes.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </SelectField>
              </div>
            </div>

            <div data-arato-dialog-body="true" style={{ border: "0.5px solid #DDE2EE", borderRadius: 8, overflow: "hidden", marginBottom: 14 }}>
              <div data-arato-dialog-body="true" style={{ background: "#F4F6FA", padding: "6px 10px", fontSize: 9, fontWeight: 700, color: "#888", textTransform: "uppercase", display: "grid", gridTemplateColumns: "60px 1.6fr 68px 80px 70px 70px 70px 90px", gap: 6 }}>
                <span>Origem</span><span>Título</span><span>Venc.</span><span style={{ textAlign: "right" }}>Saldo</span>
                <span style={{ textAlign: "center" }}>Multa</span><span style={{ textAlign: "center" }}>Juros</span>
                <span style={{ textAlign: "center" }}>Desconto</span><span style={{ textAlign: "right" }}>A receber</span>
              </div>
              {itensLote.map((l, i) => {
                const e = encargoLoteDe(l.id);
                const inpMini: React.CSSProperties = { width: "100%", padding: "4px 6px", border: "0.5px solid #DDE2EE", borderRadius: 5, fontSize: 11, textAlign: "right", background: "#fff", boxSizing: "border-box", outline: "none" };
                return (
                  <div data-arato-item-grid="true" key={l.id} style={{ display: "grid", gridTemplateColumns: "60px 1.6fr 68px 80px 70px 70px 70px 90px", gap: 6, padding: "6px 10px", borderTop: i > 0 ? "0.5px solid #F0F2F7" : "none", fontSize: 12, alignItems: "center" }}>
                    <span style={{ fontSize: 9, fontWeight: 700, color: l.origem_tabela === "lancamentos" ? "#0C447C" : "#5B21B6" }}>{l.origem_tabela === "lancamentos" ? "PF" : "PJ"}</span>
                    <span style={{ color: "#111", fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.pessoa_nome ?? l.descricao}</span>
                    <span style={{ color: "#888", fontSize: 11, whiteSpace: "nowrap" }}>{fmtData(l.data_vencimento)}</span>
                    <span style={{ color: "#888", textAlign: "right", whiteSpace: "nowrap", fontSize: 11 }}>{fmtBRL(saldoLote(l))}</span>
                    <input value={e.multa} onChange={ev => setEncargoLote(l.id, "multa", ev.target.value)} style={inpMini} />
                    <input value={e.juros} onChange={ev => setEncargoLote(l.id, "juros", ev.target.value)} style={inpMini} />
                    <input value={e.desconto} onChange={ev => setEncargoLote(l.id, "desconto", ev.target.value)} style={inpMini} />
                    <span style={{ fontWeight: 700, color: "#16A34A", textAlign: "right", whiteSpace: "nowrap" }}>{fmtBRL(valorFinalLote(l))}</span>
                  </div>
                );
              })}
              <div data-arato-dialog-body="true" style={{ background: "#F4F6FA", padding: "8px 10px", display: "flex", justifyContent: "space-between", borderTop: "0.5px solid #DDE2EE" }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: "#555" }}>Total a receber (já com encargos)</span>
                <span style={{ fontSize: 14, fontWeight: 700, color: "#16A34A" }}>{fmtBRL(itensLote.reduce((s, l) => s + valorFinalLote(l), 0))}</span>
              </div>
            </div>

            {erroLote && <div style={{ fontSize: 12, color: "#791F1F", background: "#FCEBEB", padding: "8px 10px", borderRadius: 6, marginBottom: 12 }}>{erroLote}</div>}
            <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <OperationalButton data-arato-button="secondary" onClick={() => setModalLote(false)} style={{ ...inp, background: "#fff", cursor: "pointer" }}>Cancelar</OperationalButton>
              <OperationalButton data-arato-button="primary" onClick={confirmarLote} disabled={salvandoLote || !loteData || !loteConta}
                style={{ ...inp, background: "#16A34A", color: "#fff", fontWeight: 700, cursor: "pointer", border: "none" }}>
                {salvandoLote ? "Baixando..." : `✓ Confirmar Baixa (${itensLote.length})`}
              </OperationalButton>
            </div>
          </div>
        </div>
      )}

      {/* ══ MODAL — Baixar ══ */}
      {cadPessoaAberto && fazendaId && (
        <ModalCadastroFornecedor
          fazendaId={fazendaId} documento="" nome="" papel="cliente"
          onClose={() => setCadPessoaAberto(false)}
          onSaved={nova => {
            setPessoas(prev => prev.some(x => x.id === nova.id) ? prev : [...prev, nova]);
            setNovoForm(p => ({ ...p, pessoa_id: nova.id }));
            setCadPessoaAberto(false);
          }}
        />
      )}
      {modalBaixa && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", zIndex: 1001, display: "flex", alignItems: "center", justifyContent: "center" }}
          onClick={() => setModalBaixa(null)}>
          <div data-arato-dialog="drawer" style={{ background: "#fff", borderRadius: 12, padding: 24, width: "min(94vw, 460px)" }} onClick={e => e.stopPropagation()}>
            <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <h2 data-arato-h2="true" style={{ margin: 0, fontSize: 15, color: "#0B2D50" }}>{modalBaixa?.moeda === "barter" ? "Confirmar entrega (barter)" : modalBaixa?.status_normalizado === "parcial" ? "Registrar recebimento parcial" : "Baixar Lançamento"}</h2>
              <OperationalButton data-arato-button="icon" onClick={() => setModalBaixa(null)} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "#888" }}>×</OperationalButton>
            </div>
            <div data-arato-dialog-body="true" style={{ fontSize: 12, color: "#555", marginBottom: 14 }}>
              {modalBaixa.descricao} · Saldo: <span style={{ fontWeight: 700 }}>{fmtBRL(saldoBase(modalBaixa))}</span>
              <div data-arato-dialog-body="true" style={{ fontSize: 10, color: "#888", marginTop: 2 }}>
                Rota: {modalBaixa.origem_tabela === "lancamentos" ? "/api/financeiro/baixar" : "/api/empresa-lancamentos/baixar"} (mesma da tela real)
              </div>
            </div>
            <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 12 }}>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Multa</label>
                <input value={bMulta} onChange={e => { setBMulta(e.target.value); recalcValor(e.target.value, bJuros, bDesc); }} style={{ ...inp, width: "100%", boxSizing: "border-box" }} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Juros</label>
                <input value={bJuros} onChange={e => { setBJuros(e.target.value); recalcValor(bMulta, e.target.value, bDesc); }} style={{ ...inp, width: "100%", boxSizing: "border-box" }} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Desconto</label>
                <input value={bDesc} onChange={e => { setBDesc(e.target.value); recalcValor(bMulta, bJuros, e.target.value); }} style={{ ...inp, width: "100%", boxSizing: "border-box" }} />
              </div>
            </div>
            <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gap: 12 }}>
              {ehUSD(modalBaixa.moeda) && (
                <div data-arato-dialog-body="true">
                  <label data-arato-label="true" style={lbl}>Cotação do pagamento (R$ por US$)</label>
                  <input value={bCotacao} onChange={e => mudarCotacaoBaixa(e.target.value)} style={{ ...inp, width: "100%", boxSizing: "border-box" }} placeholder="5,7000" />
                  <div style={{ fontSize: 11, color: "#666", marginTop: 3 }}>{fmtNaMoeda(modalBaixa.valor, modalBaixa.moeda)} × cotação = {fmtBRL(saldoModal(modalBaixa) + Number(modalBaixa.valor_pago ?? 0))}</div>
                </div>
              )}
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Valor pago agora</label>
                <input value={bValor} onChange={e => setBValor(e.target.value)} style={{ ...inp, width: "100%", boxSizing: "border-box", fontWeight: 700 }} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Data da baixa</label>
                <InputData type="date" value={bData} onChange={e => setBData(e.target.value)} style={{ ...inp, width: "100%", boxSizing: "border-box" }} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Conta bancária</label>
                <SelectField value={bConta} onChange={e => setBConta(e.target.value)} style={{ ...inp, width: "100%", boxSizing: "border-box" }}>
                  <option value="">Selecionar...</option>
                  {contasOpcoes.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </SelectField>
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>📎 Anexar comprovante</label>
                <AnexoDocumentos entidade_tipo="lancamento_cr_comprovante" entidade_id={modalBaixa.id} fazenda_id={modalBaixa.fazenda_id ?? fazendaId ?? ""} maxBytes={1024 * 1024} label="Comprovante" />
              </div>
            </div>
            {modalBaixa.origem_tabela === "lancamentos" && (
              <div data-arato-dialog-body="true" style={{ marginTop: 14, border: "0.5px solid #DDE2EE", borderRadius: 10, padding: "10px 14px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: "#555", textTransform: "uppercase", letterSpacing: 1 }}>Classificação</span>
                  <button type="button" onClick={() => setBClassAberta(v => !v)} style={{ fontSize: 11, color: "#C9921B", background: "none", border: "none", cursor: "pointer" }}>
                    {bClassAberta ? "Recolher" : modalBaixa.operacao_gerencial_id ? "Alterar" : "Classificar"}
                  </button>
                </div>
                {!bClassAberta && <div style={{ fontSize: 12, color: "#555", marginTop: 4 }}>{modalBaixa.operacao_gerencial_nome ?? "Sem operação gerencial"}</div>}
                {bClassAberta && (
                  <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 10 }}>
                    <div>
                      <label data-arato-label="true" style={lbl}>Cliente / Devedor</label>
                      <SelectField style={{ ...inp, width: "100%", boxSizing: "border-box" }} value={bClass.pessoa_id} onChange={e => setBClass(p => ({ ...p, pessoa_id: e.target.value }))}>
                        <option value="">— Não informado —</option>
                        {pessoas.map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}
                      </SelectField>
                    </div>
                    <div>
                      <label data-arato-label="true" style={lbl}>Ano Safra</label>
                      <SelectField style={{ ...inp, width: "100%", boxSizing: "border-box" }} value={bClass.ano_safra_id} onChange={e => setBClass(p => ({ ...p, ano_safra_id: e.target.value, ciclo_id: "" }))}>
                        <option value="">— Sem safra —</option>
                        {bSafras.map(a => <option key={a.id} value={a.id}>{a.descricao}</option>)}
                      </SelectField>
                    </div>
                    <div style={{ gridColumn: "1 / -1" }}>
                      <label data-arato-label="true" style={lbl}>Operação Gerencial</label>
                      <SelectBusca value={bClass.og_id} onChange={id => setBClass(p => ({ ...p, og_id: id }))}
                        options={opGerenciais.map(o => ({ value: o.id, label: `${o.classificacao} — ${o.descricao}`, group: (o.classificacao ?? "").split(".").slice(0, 3).join(".") }))}
                        placeholder="— Sem operação gerencial —" style={{ ...inp, width: "100%", boxSizing: "border-box" }} />
                    </div>
                    <div>
                      <label data-arato-label="true" style={lbl}>Ciclo / Empreendimento</label>
                      <SelectField style={{ ...inp, width: "100%", boxSizing: "border-box" }} value={bClass.ciclo_id} onChange={e => setBClass(p => ({ ...p, ciclo_id: e.target.value }))}>
                        <option value="">— Sem ciclo —</option>
                        {bCiclos.map(c => <option key={c.id} value={c.id}>{c.rotulo || c.descricao || c.cultura}</option>)}
                      </SelectField>
                    </div>
                  </div>
                )}
              </div>
            )}
            {modalBaixa.origem_tabela === "lancamentos" && numBR(bValor) > 0 && numBR(bValor) + 0.01 < saldoModal(modalBaixa) + numBR(bMulta) + numBR(bJuros) - numBR(bDesc) && (
              <div data-arato-dialog-body="true" style={{ marginTop: 12, background: "#FBF3E0", border: "0.5px solid #F0C060", borderRadius: 8, padding: "10px 14px" }}>
                <label data-arato-label="true" style={lbl}>Recebimento parcial — nova data de vencimento do saldo restante (opcional)</label>
                <InputData type="date" value={bNovaData} onChange={e => setBNovaData(e.target.value)} style={{ ...inp, width: "100%", boxSizing: "border-box" }} />
              </div>
            )}
            {erroAcao && <div style={{ marginTop: 12, fontSize: 12, color: "#791F1F", background: "#FCEBEB", padding: "8px 10px", borderRadius: 6 }}>{erroAcao}</div>}
            <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 18 }}>
              <OperationalButton data-arato-button="secondary" onClick={() => setModalBaixa(null)} style={{ ...inp, background: "#fff", cursor: "pointer" }}>Cancelar</OperationalButton>
              <OperationalButton data-arato-button="primary" onClick={confirmarBaixa} disabled={salvandoAcao}
                style={{ ...inp, background: "#16A34A", color: "#fff", fontWeight: 700, cursor: "pointer", border: "none" }}>
                {salvandoAcao ? "Baixando..." : "Confirmar Baixa"}
              </OperationalButton>
            </div>
          </div>
        </div>
      )}

      {/* ══ MODAL — Reprogramar ══ */}
      {modalReprog && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", zIndex: 1001, display: "flex", alignItems: "center", justifyContent: "center" }}
          onClick={() => setModalReprog(null)}>
          <div data-arato-dialog="drawer" style={{ background: "#fff", borderRadius: 12, padding: 24, width: "min(94vw, 420px)" }} onClick={e => e.stopPropagation()}>
            <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <h2 data-arato-h2="true" style={{ margin: 0, fontSize: 15, color: "#0B2D50" }}>📅 Reprogramar Vencimento</h2>
              <OperationalButton data-arato-button="icon" onClick={() => setModalReprog(null)} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "#888" }}>×</OperationalButton>
            </div>
            <div data-arato-dialog-body="true" style={{ fontSize: 12, color: "#555", marginBottom: 14 }}>
              {modalReprog.descricao} · Vencimento atual: <strong>{fmtData(modalReprog.data_vencimento)}</strong>
            </div>
            <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gap: 12 }}>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Nova data de vencimento</label>
                <InputData type="date" value={rData} onChange={e => setRData(e.target.value)} style={{ ...inp, width: "100%", boxSizing: "border-box" }} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Novo valor (opcional)</label>
                <input value={rValor} onChange={e => setRValor(e.target.value)} placeholder={fmtBRL(modalReprog.valor)} style={{ ...inp, width: "100%", boxSizing: "border-box" }} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Observação</label>
                <input value={rObs} onChange={e => setRObs(e.target.value)} style={{ ...inp, width: "100%", boxSizing: "border-box" }} />
              </div>
            </div>
            {erroAcao && <div style={{ marginTop: 12, fontSize: 12, color: "#791F1F", background: "#FCEBEB", padding: "8px 10px", borderRadius: 6 }}>{erroAcao}</div>}
            <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 18 }}>
              <OperationalButton data-arato-button="secondary" onClick={() => setModalReprog(null)} style={{ ...inp, background: "#fff", cursor: "pointer" }}>Cancelar</OperationalButton>
              <OperationalButton data-arato-button="primary" onClick={confirmarReprog} disabled={salvandoAcao}
                style={{ ...inp, background: "#2A2A2A", color: "#fff", fontWeight: 700, cursor: "pointer", border: "none" }}>
                {salvandoAcao ? "Salvando..." : "Reprogramar"}
              </OperationalButton>
            </div>
          </div>
        </div>
      )}

      {/* ══ MODAL — Novo Lançamento ══ */}
      {modalNovo && (() => {
        const ehEmpresa = novoForm.origem === "empresa_lancamentos";
        const ogSelecionada = opGerenciais.find(o => o.id === novoForm.operacao_gerencial_id);
        const pessoaSel = pessoas.find(p => p.id === novoForm.pessoa_id);
        return (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", zIndex: 1001, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}
          onClick={() => setModalNovo(false)}>
          <div data-arato-dialog="page" className={nativePresentation?"native-entry-workspace":undefined} style={{ background: "#fff", borderRadius: 12, width: "min(95vw, 820px)", maxHeight: "92vh", overflowY: "auto", display: "flex", flexDirection: "column" }} onClick={e => e.stopPropagation()}>
            <div data-arato-dialog-body="true" style={{ padding: "18px 24px 0" }}>
              <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <div data-arato-dialog-body="true" style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <h2 data-arato-h2="true" style={{ margin: 0, fontSize: 15, color: "#0B2D50" }}>{editandoId ? "✎ Editar Lançamento — Contas a Receber" : "+ Novo Lançamento — Contas a Receber"}</h2>
                  {!ehEmpresa && (
                    <div style={{ display: "flex", border: "0.5px solid #DDE2EE", borderRadius: 8, overflow: "hidden" }}>
                      {(["real", "previsao"] as const).map(n => (
                        <OperationalButton data-arato-button="toggle" key={n} onClick={() => setNovoForm(p => ({ ...p, natureza: n }))}
                          style={{ padding: "4px 12px", border: "none", cursor: "pointer", fontSize: 11, fontWeight: novoForm.natureza === n ? 700 : 400,
                            background: novoForm.natureza === n ? (n === "previsao" ? "#2A2A2A" : "#C9921B") : "#F4F6FA",
                            color: novoForm.natureza === n ? "#fff" : "#555" }}>
                          {n === "real" ? "Real" : "Previsão"}
                        </OperationalButton>
                      ))}
                    </div>
                  )}
                </div>
                <OperationalButton data-arato-button="icon" onClick={() => setModalNovo(false)} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "#888" }}>×</OperationalButton>
              </div>

              <div data-arato-dialog-body="true" style={{ marginBottom: 12 }}>
                <label data-arato-label="true" style={lbl}>Origem</label>
                <div data-arato-panel="true" style={{ display: "flex", gap: 14, border: "0.5px solid #DDE2EE", borderRadius: 8, padding: "10px 12px" }}>
                  {ORIGEM_OPCOES.map(o => (
                    <label data-arato-label="true" key={o.v} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
                      <input type="radio" checked={novoForm.origem === o.v} onChange={() => setNovoForm(p => ({ ...p, origem: o.v as typeof p.origem, empresa_id: "", categoria: o.v === "empresa_lancamentos" ? CATS_CR_EMPRESA[0] : CATS_CR[0] }))} />
                      {o.label}
                    </label>
                  ))}
                </div>
              </div>

              <div data-arato-dialog-body="true" style={{ display: "flex", gap: 0 }}>
                {(editandoId ? (["principal", "adicionais", "documentos"] as const) : (["principal", "adicionais"] as const)).map(t => (
                  <OperationalButton data-arato-button="secondary" key={t} onClick={() => setNovoTab(t)}
                    style={{ padding: "7px 18px", border: "none", cursor: "pointer", fontSize: 12, background: "transparent",
                      fontWeight: novoTab === t ? 700 : 400, color: novoTab === t ? "#1A4870" : "#888",
                      borderBottom: novoTab === t ? "2px solid #1A4870" : "2px solid transparent" }}>
                    {t === "principal" ? "Principal" : t === "adicionais" ? "Adicionais" : "📎 Documentos"}
                  </OperationalButton>
                ))}
              </div>
            </div>

            {nativePresentation&&<EntryOutline/>}
            <div data-arato-dialog-body="true" style={{ padding: "16px 24px", flex: 1, overflowY: "auto" }}>
              {novoTab === "principal" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  {ehEmpresa ? (
                    <>
                      {/* Ordem padrão: de quem → com quem → o quê → quanto/quando → onde → classificação → extras */}
                      <div>
                        <label data-arato-label="true" style={lbl}>Empresa *</label>
                        <SelectField value={novoForm.empresa_id} onChange={e => setNovoForm(p => ({ ...p, empresa_id: e.target.value }))} style={{ ...inp, width: "100%", boxSizing: "border-box" }}>
                          <option value="">Selecionar...</option>
                          {empresas.map(e => <option key={e.id} value={e.id}>{e.nome || e.razao_social}</option>)}
                        </SelectField>
                      </div>
                      <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 200px", gap: 12 }}>
                        <div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}><label data-arato-label="true" style={{ ...lbl, marginBottom: 0 }}>Cliente</label><button type="button" onClick={() => setCadPessoaAberto(true)} title="Abre o cadastro com consulta de CNPJ" style={{ fontSize: 10, padding: "2px 9px", borderRadius: 6, border: "0.5px solid #111111", background: "#E8E8E8", color: "#0D0D0D", cursor: "pointer", fontWeight: 600, whiteSpace: "nowrap" }}>Cadastro Cliente</button></div>
                          <SelectField value={novoForm.pessoa_id} onChange={e => setNovoForm(p => ({ ...p, pessoa_id: e.target.value }))} style={{ ...inp, width: "100%", boxSizing: "border-box" }}>
                            <option value="">— Nenhum —</option>
                            {pessoas.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
                          </SelectField>
                        </div>
                        <div>
                        <label data-arato-label="true" style={lbl}>Nº Documento</label>
                        <input style={{ ...inp, width: "100%", boxSizing: "border-box" }} value={novoForm.numero_documento} onChange={e => setNovoForm(p => ({ ...p, numero_documento: e.target.value }))} placeholder="NF, Boleto, Recibo..." />
                      </div>
                      </div>
                      <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                        <div>
                          <label data-arato-label="true" style={lbl}>Operação Gerencial</label>
                          <SelectField value={novoForm.operacao_gerencial_id} onChange={e => setNovoForm(p => ({ ...p, operacao_gerencial_id: e.target.value }))} style={{ ...inp, width: "100%", boxSizing: "border-box" }}>
                            <option value="">— Sem OG —</option>
                            {opGerenciais.map(o => <option key={o.id} value={o.id}>{o.classificacao} — {o.descricao}</option>)}
                          </SelectField>
                        </div>
                        <div>
                          <label data-arato-label="true" style={lbl}>Categoria *</label>
                          <SelectField value={novoForm.categoria} onChange={e => setNovoForm(p => ({ ...p, categoria: e.target.value }))} style={{ ...inp, width: "100%", boxSizing: "border-box" }}>
                            {CATS_CR_EMPRESA.map(c => <option key={c} value={c}>{c}</option>)}
                          </SelectField>
                        </div>
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Descrição *</label>
                        <input value={novoForm.descricao} onChange={e => setNovoForm(p => ({ ...p, descricao: e.target.value }))} style={{ ...inp, width: "100%", boxSizing: "border-box" }} placeholder="Ex: Venda de soja — safra 25/26" />
                      </div>
                      <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
                        <div>
                          <label data-arato-label="true" style={lbl}>Valor (R$) *</label>
                          <InputMonetario value={novoForm.valor} onChange={v => setNovoForm(p => ({ ...p, valor: v }))} style={{ ...inp, width: "100%", boxSizing: "border-box" }} placeholder="0,00" />
                        </div>
                        <div>
                          <label data-arato-label="true" style={lbl}>Vencimento *</label>
                          <InputData type="date" value={novoForm.data_vencimento} onChange={e => setNovoForm(p => ({ ...p, data_vencimento: e.target.value }))} style={{ ...inp, width: "100%", boxSizing: "border-box" }} />
                        </div>
                        <div>
                          <label data-arato-label="true" style={lbl}>Competência</label>
                          <InputData type="month" value={novoForm.competencia} onChange={e => setNovoForm(p => ({ ...p, competencia: e.target.value }))} style={{ ...inp, width: "100%", boxSizing: "border-box" }} />
                        </div>
                      </div>
                      <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                        <div>
                        <label data-arato-label="true" style={lbl}>Forma de Recebimento</label>
                        <SelectField style={{ ...inp, width: "100%", boxSizing: "border-box" }} value={novoForm.forma_pagamento} onChange={e => setNovoForm(p => ({ ...p, forma_pagamento: e.target.value }))}>
                          {FORMAS_RECEBIMENTO.map(f => <option key={f} value={f}>{f}</option>)}
                        </SelectField>
                      </div>
                        <div>
                        <label data-arato-label="true" style={lbl}>Conta Bancária</label>
                        <SelectField style={{ ...inp, width: "100%", boxSizing: "border-box" }} value={novoForm.conta_pagamento} onChange={e => setNovoForm(p => ({ ...p, conta_pagamento: e.target.value }))}>
                          <option value="">— Nenhuma —</option>
                          {contasNovo.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                        </SelectField>
                      </div>
                      </div>
                      <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
                        <div>
                          <label data-arato-label="true" style={lbl}>Ano Safra *</label>
                          <SelectField value={novoForm.emp_ano_safra_id} onChange={e => setNovoForm(p => ({ ...p, emp_ano_safra_id: e.target.value, emp_ciclo_id: "" }))} style={{ ...inp, width: "100%", boxSizing: "border-box", borderColor: novoForm.emp_ano_safra_id ? undefined : "#E24B4A" }}>
                            <option value="">— Selecionar —</option>
                            {empSafras.map(a => <option key={a.id} value={a.id}>{a.descricao}</option>)}
                          </SelectField>
                        </div>
                        <div>
                          <label data-arato-label="true" style={lbl}>Ciclo / Cultura</label>
                          <SelectField value={novoForm.emp_ciclo_id} onChange={e => setNovoForm(p => ({ ...p, emp_ciclo_id: e.target.value }))} disabled={!novoForm.emp_ano_safra_id} style={{ ...inp, width: "100%", boxSizing: "border-box" }}>
                            <option value="">— Sem ciclo —</option>
                            {empCiclos.map(c => <option key={c.id} value={c.id}>{c.rotulo || c.descricao || c.cultura}</option>)}
                          </SelectField>
                        </div>
                        <div>
                          <label data-arato-label="true" style={lbl}>Centro de Custo</label>
                          <SelectField value={novoForm.centro_custo_id} onChange={e => setNovoForm(p => ({ ...p, centro_custo_id: e.target.value }))} style={{ ...inp, width: "100%", boxSizing: "border-box" }}>
                            <option value="">— Sem vínculo —</option>
                            {centrosNovo.map(c => <option key={c.id} value={c.id}>{c.codigo ? `${c.codigo} — ${c.nome}` : c.nome}</option>)}
                          </SelectField>
                        </div>
                      </div>
                      {condicaoNovoJsx}
                    </>
                  ) : (
                    <>
                      {/* 1 · De quem — Produtor (a fazenda não aparece: é a do produtor, só para o banco) */}
                      <CascadeSelector
                        contaId={contaId}
                        fazendaIdFallback={fazendaId}
                        fazendaRequired={false}
                        levels={["produtor"]}
                        values={cascadeNovo}
                        onChange={v => setCascadeNovo({ ...v, fazendaId: (v.produtorId && fazendasProdutor.find(f => f.produtor_id === v.produtorId)?.id) || v.fazendaId || fazendaId || "" })}
                      />

                      {/* 2 · Com quem — Cliente e documento */}
                      <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 140px 90px 160px", gap: 12 }}>
                        <div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}><label data-arato-label="true" style={{ ...lbl, marginBottom: 0 }}>Cliente / Devedor</label><button type="button" onClick={() => setCadPessoaAberto(true)} title="Abre o cadastro com consulta de CNPJ" style={{ fontSize: 10, padding: "2px 9px", borderRadius: 6, border: "0.5px solid #111111", background: "#E8E8E8", color: "#0D0D0D", cursor: "pointer", fontWeight: 600, whiteSpace: "nowrap" }}>Cadastro Cliente</button></div>
                          <SelectField style={{ ...inp, width: "100%", boxSizing: "border-box" }} value={novoForm.pessoa_id} onChange={e => setNovoForm(p => ({ ...p, pessoa_id: e.target.value }))}>
                            <option value="">— Selecionar do cadastro —</option>
                            {pessoas.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
                          </SelectField>
                        </div>
                        <div>
                          <label data-arato-label="true" style={lbl}>Nº Documento</label>
                          <input style={{ ...inp, width: "100%", boxSizing: "border-box" }} placeholder="Ex: 001234" value={novoForm.numero_documento} onChange={e => setNovoForm(p => ({ ...p, numero_documento: e.target.value }))} />
                        </div>
                        <div>
                          <label data-arato-label="true" style={lbl}>Série</label>
                          <input style={{ ...inp, width: "100%", boxSizing: "border-box" }} placeholder="1" value={novoForm.serie} onChange={e => setNovoForm(p => ({ ...p, serie: e.target.value }))} />
                        </div>
                        <div>
                          <label data-arato-label="true" style={lbl}>Tipo de Documento</label>
                          <SelectField style={{ ...inp, width: "100%", boxSizing: "border-box" }} value={novoForm.tipo_documento_lcdpr} onChange={e => setNovoForm(p => ({ ...p, tipo_documento_lcdpr: e.target.value as typeof p.tipo_documento_lcdpr }))}>
                            <option value="NF">Nota Fiscal (NF-e)</option>
                            <option value="FATURA">Fatura</option>
                            <option value="BOLETO">Boleto</option>
                            <option value="RECIBO">Recibo</option>
                            <option value="DUPLICATA">Duplicata</option>
                            <option value="OUTROS">Outros</option>
                          </SelectField>
                        </div>
                      </div>

                      {pessoaSel && novoForm.operacao_gerencial_id && pessoaSel.cpf_cnpj && (
                        <label data-arato-label="true" style={{ display: "flex", alignItems: "flex-start", gap: 8, padding: "8px 12px", background: salvarComoRegra ? "#EBF5EB" : "#F4F6FA", border: `0.5px solid ${salvarComoRegra ? "#86C78A" : "#DDE2EE"}`, borderRadius: 8, cursor: "pointer", userSelect: "none" }}>
                          <input type="checkbox" checked={salvarComoRegra} onChange={e => setSalvarComoRegra(e.target.checked)} style={{ marginTop: 1, flexShrink: 0, accentColor: "#16A34A" }} />
                          <div style={{ fontSize: 12, lineHeight: 1.4 }}>
                            <span style={{ fontWeight: 600, color: salvarComoRegra ? "#166534" : "#1a1a1a" }}>Salvar como regra de classificação automática</span>
                            <span style={{ color: "#888", display: "block", fontSize: 11, marginTop: 2 }}>
                              Próximas NFs de <strong>{pessoaSel.nome}</strong> serão classificadas automaticamente como <strong>{ogSelecionada?.descricao ?? "—"}</strong>
                            </span>
                          </div>
                        </label>
                      )}

                      {/* 3 · O quê — Operação Gerencial e Descrição */}
                      <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "120px 1fr 140px", gap: 12 }}>
                        <div>
                          <label data-arato-label="true" style={lbl}>Moeda</label>
                          <SelectField style={{ ...inp, width: "100%", boxSizing: "border-box" }} value={novoForm.moeda} onChange={e => setNovoForm(p => ({ ...p, moeda: e.target.value as typeof p.moeda }))}>
                            <option value="BRL">Real (R$)</option>
                            <option value="USD">Dólar (US$)</option>
                            <option value="barter">Barter</option>
                          </SelectField>
                        </div>
                        <div>
                          <label data-arato-label="true" style={lbl}>Operação Gerencial <span style={{ color: "#E24B4A" }}>*</span></label>
                          <SelectBusca
                            value={novoForm.operacao_gerencial_id}
                            onChange={id => {
                              const op = opGerenciais.find(o => o.id === id);
                              setNovoForm(p => ({ ...p, operacao_gerencial_id: id, categoria: op ? derivarCategoriaReceita(op.classificacao ?? "") : p.categoria }));
                            }}
                            options={opGerenciais.map(o => ({ value: o.id, label: `${o.classificacao} — ${o.descricao}`, group: (o.classificacao ?? "").split(".").slice(0, 3).join(".") }))}
                            placeholder="— Selecionar operação —"
                            style={{ ...inp, width: "100%", boxSizing: "border-box" }}
                          />
                        </div>
                        <div>
                          <label data-arato-label="true" style={lbl}>Entidade Contábil</label>
                          <SelectField style={{ ...inp, width: "100%", boxSizing: "border-box" }} value={novoForm.entidade_contabil} onChange={e => setNovoForm(p => ({ ...p, entidade_contabil: e.target.value as typeof p.entidade_contabil }))}>
                            <option value="">— Padrão da fazenda —</option>
                            <option value="pf">Pessoa Física</option>
                            <option value="pj">Pessoa Jurídica</option>
                          </SelectField>
                        </div>
                      </div>

                      {ogSelecionada && (ogSelecionada.conta_debito || ogSelecionada.conta_credito) && (
                        <div style={{ padding: "5px 12px", background: "#F0F7FF", borderRadius: 7, border: "0.5px solid #C5DCF5", fontSize: 11, color: "#0D0D0D", display: "flex", gap: 20 }}>
                          <span>Débito: <strong>{ogSelecionada.conta_debito || "—"}</strong></span>
                          <span>Crédito: <strong>{ogSelecionada.conta_credito || "—"}</strong></span>
                        </div>
                      )}

                      <div>
                        <label data-arato-label="true" style={lbl}>Descrição {!novoForm.pessoa_id && <span style={{ color: "#E24B4A" }}>*</span>}</label>
                        <input style={{ ...inp, width: "100%", boxSizing: "border-box" }} placeholder="Ex: Venda de soja — Talhão 3" value={novoForm.descricao} onChange={e => setNovoForm(p => ({ ...p, descricao: e.target.value }))} />
                      </div>

                      {/* 4 · Quanto e quando */}
                      {/* Valor — por moeda */}
                      {novoForm.moeda === "BRL" && (
                        <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "200px 1fr", gap: 12 }}>
                          <div>
                            <label data-arato-label="true" style={lbl}>Valor Total (R$) *</label>
                            <InputMonetario style={{ ...inp, width: "100%", boxSizing: "border-box", fontWeight: 600 }} value={novoForm.valor} onChange={v => setNovoForm(p => ({ ...p, valor: v }))} placeholder="0,00" />
                          </div>
                        </div>
                      )}
                      {novoForm.moeda === "USD" && (
                        <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "180px 160px 1fr", gap: 12, alignItems: "end" }}>
                          <div>
                            <label data-arato-label="true" style={lbl}>Valor (US$) *</label>
                            <InputMonetario style={{ ...inp, width: "100%", boxSizing: "border-box" }} value={novoForm.valor} onChange={v => setNovoForm(p => ({ ...p, valor: v }))} placeholder="0,00" />
                          </div>
                          <div>
                            <label data-arato-label="true" style={lbl}>Cotação R$/US$</label>
                            <InputNumerico decimais={4} style={{ ...inp, width: "100%", boxSizing: "border-box" }} value={novoForm.cotacao_usd} onChange={v => setNovoForm(p => ({ ...p, cotacao_usd: parseFloat(v) || 0 }))} placeholder="5,12" />
                          </div>
                          {novoForm.valor > 0 && novoForm.cotacao_usd > 0 && (
                            <div style={{ background: "#FEF3E2", borderRadius: 8, padding: "8px 12px", fontSize: 12, color: "#7A4300" }}>
                              Equivalente: <strong>{fmtBRL(novoForm.valor * novoForm.cotacao_usd)}</strong>
                            </div>
                          )}
                        </div>
                      )}
                      {novoForm.moeda === "barter" && (
                        <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "140px 140px 180px", gap: 12 }}>
                          <div>
                            <label data-arato-label="true" style={lbl}>Quantidade (sacas) *</label>
                            <InputNumerico style={{ ...inp, width: "100%", boxSizing: "border-box" }} decimais={0} min={0} value={novoForm.sacas} onChange={v => setNovoForm(p => ({ ...p, sacas: Number(v) || 0 }))} />
                          </div>
                          <div>
                            <label data-arato-label="true" style={lbl}>Cultura</label>
                            <SelectField style={{ ...inp, width: "100%", boxSizing: "border-box" }} value={novoForm.cultura_barter} onChange={e => setNovoForm(p => ({ ...p, cultura_barter: e.target.value }))}>
                              <option value="soja">Soja</option><option value="milho">Milho</option><option value="algodão">Algodão</option>
                            </SelectField>
                          </div>
                          <div>
                            <label data-arato-label="true" style={lbl}>Preço referência (R$/sc)</label>
                            <InputMonetario style={{ ...inp, width: "100%", boxSizing: "border-box" }} value={novoForm.preco_saca_barter} onChange={v => setNovoForm(p => ({ ...p, preco_saca_barter: v }))} placeholder="120,00" />
                          </div>
                        </div>
                      )}

                      <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                        <div>
                          <label data-arato-label="true" style={lbl}>1º Vencimento *</label>
                          <InputData style={{ ...inp, width: "100%", boxSizing: "border-box" }} type="date" value={novoForm.data_vencimento} onChange={e => setNovoForm(p => ({ ...p, data_vencimento: e.target.value }))} />
                        </div>
                        <div>
                          <label data-arato-label="true" style={lbl}>Forma de Recebimento</label>
                          <SelectField style={{ ...inp, width: "100%", boxSizing: "border-box" }} value={novoForm.forma_pagamento} onChange={e => setNovoForm(p => ({ ...p, forma_pagamento: e.target.value }))}>
                            {FORMAS_RECEBIMENTO.map(f => <option key={f}>{f}</option>)}
                          </SelectField>
                        </div>
                      </div>

                      {/* 5 · Onde — Conta */}
                      <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                        <div>
                          <label data-arato-label="true" style={lbl}>Conta de Recebimento</label>
                          <SelectField style={{ ...inp, width: "100%", boxSizing: "border-box" }} value={novoForm.conta_pagamento} onChange={e => setNovoForm(p => ({ ...p, conta_pagamento: e.target.value }))}>
                            <option value="">— Selecionar —</option>
                            {contasNovo.map(c => {
                              const label = c.nome || `${c.banco ?? ""} ${c.agencia ? `Ag.${c.agencia}` : ""} ${c.conta ? `C/C ${c.conta}` : ""}`.trim();
                              return <option key={c.id} value={label}>{label}</option>;
                            })}
                          </SelectField>
                        </div>
                      </div>

                      {/* 6 · Classificação — Ano Safra, Ciclo e Centro de Custo */}
                      <CascadeSelector
                        contaId={contaId}
                        fazendaIdFallback={fazendaId}
                        fazendaRequired={false}
                        levels={["anoSafra", "ciclo"]}
                        anoSafraRequired
                        values={{ ...cascadeNovo, fazendaId: cascadeNovo.fazendaId || fazendaId || "" }}
                        onChange={setCascadeNovo}
                      />

                      <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                        <div>
                          <label data-arato-label="true" style={lbl}>Centro de Custo</label>
                          <SelectField style={{ ...inp, width: "100%", boxSizing: "border-box" }} value={novoForm.centro_custo_id} onChange={e => setNovoForm(p => ({ ...p, centro_custo_id: e.target.value }))}>
                            <option value="">— Sem vínculo —</option>
                            {centrosCusto.filter(c => !centrosCusto.some(x => x.parent_id === c.id)).map(c => (
                              <option key={c.id} value={c.id}>{c.codigo ? `${c.codigo} — ` : ""}{c.nome}</option>
                            ))}
                          </SelectField>
                        </div>
                      </div>

                      {condicaoNovoJsx}
                    </>
                  )}
                </div>
              )}

              {novoTab === "adicionais" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  {!ehEmpresa && (
                    <div>
                      <label data-arato-label="true" style={lbl}>Empresa (não-rural)</label>
                      <SelectField style={{ ...inp, width: "100%", boxSizing: "border-box" }} value={novoForm.empresa_id} onChange={e => setNovoForm(p => ({ ...p, empresa_id: e.target.value }))}>
                        <option value="">— Fazenda (padrão) —</option>
                        {empresas.map(e => <option key={e.id} value={e.id}>{e.nome}{e.razao_social && e.razao_social !== e.nome ? ` — ${e.razao_social}` : ""}</option>)}
                      </SelectField>
                    </div>
                  )}
                  <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    <div>
                      <label data-arato-label="true" style={lbl}>Observação</label>
                      <input style={{ ...inp, width: "100%", boxSizing: "border-box" }} placeholder="Opcional" value={novoForm.observacao} onChange={e => setNovoForm(p => ({ ...p, observacao: e.target.value }))} />
                    </div>
                  </div>
                </div>
              )}

              {/* ── Documentos — só disponível editando um título já existente (precisa
                  do id real pra vincular os anexos); 1 MB por arquivo em cada seção ── */}
              {novoTab === "documentos" && editandoId && (
                <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "#1a1a1a", marginBottom: 6 }}>Nota Fiscal</div>
                    <AnexoDocumentos entidade_tipo="lancamento_cr_nf" entidade_id={editandoId} fazenda_id={fazendaId ?? ""} maxBytes={1024 * 1024} label="Nota Fiscal" />
                  </div>
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "#1a1a1a", marginBottom: 6 }}>Documento de Cobrança (Boleto)</div>
                    <AnexoDocumentos entidade_tipo="lancamento_cr_boleto" entidade_id={editandoId} fazenda_id={fazendaId ?? ""} maxBytes={1024 * 1024} label="Boleto" />
                  </div>
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "#1a1a1a", marginBottom: 6 }}>Comprovante de Recebimento</div>
                    <AnexoDocumentos entidade_tipo="lancamento_cr_comprovante" entidade_id={editandoId} fazenda_id={fazendaId ?? ""} maxBytes={1024 * 1024} label="Comprovante" />
                  </div>
                </div>
              )}
            </div>

            <div data-arato-dialog-body="true" style={{ padding: "12px 24px", borderTop: "0.5px solid #DDE2EE", display: "flex", gap: 8, alignItems: "center" }}>
              {erroNovo && (
                <div style={{ flex: 1, background: "#FCEBEB", border: "0.5px solid #F5C6C6", borderRadius: 7, padding: "7px 12px", fontSize: 11, color: "#791F1F" }}>
                  {erroNovo}
                </div>
              )}
              <div data-arato-dialog-body="true" style={{ display: "flex", gap: 8, marginLeft: "auto" }}>
                {editandoId && novoForm.natureza === "previsao" && (
                  <OperationalButton data-arato-button="secondary" type="button" onClick={() => setNovoForm(p => ({ ...p, natureza: "real" }))}
                    title="Muda para Real e abre para ajuste antes de salvar"
                    style={{ ...inp, background: "#E8F5EC", color: "#166534", fontWeight: 700, cursor: "pointer", border: "0.5px solid #16A34A" }}>⚡ Efetivar</OperationalButton>
                )}
                <OperationalButton data-arato-button="secondary" onClick={() => setModalNovo(false)} style={{ ...inp, background: "#fff", cursor: "pointer" }}>Cancelar</OperationalButton>
                <OperationalButton data-arato-button="primary" onClick={salvarNovo} disabled={salvandoAcao}
                  style={{ ...inp, background: "#16A34A", color: "#fff", fontWeight: 700, cursor: "pointer", border: "none" }}>
                  {salvandoAcao ? "Salvando…" : editandoId ? "✓ Salvar alterações" : !ehEmpresa && novoForm.condicao === "prazo" && parcelasNovo.length > 0 ? `◈ Criar ${parcelasNovo.length} parcelas` : !ehEmpresa && novoForm.condicao === "recorrencia" ? `◈ Criar ${Math.max(2, novoForm.qtd_parcelas)} repetições` : "Salvar Lançamento"}
                </OperationalButton>
              </div>
            </div>
          </div>
        </div>
        );
      })()}
    </div>
  );
}
