"use client";
import { saldoPagamentoAdiantamento } from "../../../lib/financeiro/adiantamentos-fornecedor";
import { confirmarAcao } from "../../../components/ConfirmarAcao";
import { hojeLocal } from "../../../lib/data-local";
import { OperationalButton, OperationalFilters, OperationalGrid } from "../../../components/OperationalUI";
import SelectField from "../../../components/SelectField";
import InputData from "../../../components/InputData";
import { useState, useEffect } from "react";
import TopNav from "../../../components/TopNav";
import InputMonetario from "../../../components/InputMonetario";
import SelectBusca from "../../../components/SelectBusca";
import { useAuth } from "../../../components/AuthProvider";
import {
  listarAdiantamentosDaConta, criarAdiantamento, cancelarAdiantamento, baixarAdiantamentoFornecedor, estornarPagamentoAdiantamento,
  aplicarAdiantamento, listarAplicacoesAdiantamento, listarNfsAbertasDoFornecedor, type TituloNfAberto,
  listarPessoasDaConta, listarContas, listarAnosSafra, listarFazendasDaConta,
  listarPedidosCompraRelDaConta, atualizarAdiantamento, listarProdutoresDaConta,
} from "../../../lib/db";
import { fazendaDoProdutor, fazendaDaContaBancaria, primeiraFazenda } from "../../../lib/fazenda-de";
import type {
  AdiantamentoFornecedor, AdiantamentoAplicacao,
  Pessoa, ContaBancaria, AnoSafra, RelPedidoCompra, Produtor,
} from "../../../lib/supabase";

// ── Estilos base ──────────────────────────────────────────────
const inp: React.CSSProperties = { width: "100%", padding: "8px 10px", border: "0.5px solid var(--border-table)", borderRadius: 8, fontSize: 13, color: "var(--text-1)", background: "var(--bg-input)", boxSizing: "border-box" };
const lbl: React.CSSProperties = { fontSize: 11, color: "var(--text-2)", marginBottom: 4, display: "block" };
const btnV: React.CSSProperties = { padding: "8px 18px", background: "#1A5C38", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, cursor: "pointer", fontSize: 13 };
const btnR: React.CSSProperties = { padding: "8px 18px", border: "0.5px solid var(--border-table)", borderRadius: 8, background: "transparent", cursor: "pointer", fontSize: 13, color: "var(--text-1)" };
const btnAzul: React.CSSProperties = { padding: "8px 18px", background: "#111111", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, cursor: "pointer", fontSize: 13 };
const btnSm: React.CSSProperties = { padding: "4px 10px", border: "0.5px solid var(--border-table)", borderRadius: 6, background: "transparent", cursor: "pointer", fontSize: 11, color: "var(--text-2)" };
const btnSmX: React.CSSProperties = { ...btnSm, border: "0.5px solid #E24B4A50", background: "#FCEBEB", color: "#791F1F" };
const thS: React.CSSProperties = { padding: "8px 12px", fontSize: 11, fontWeight: 600, color: "var(--text-2)", textAlign: "left", textTransform: "uppercase", letterSpacing: "0.04em", borderBottom: "0.5px solid var(--border)", whiteSpace: "nowrap" };
const tdS: React.CSSProperties = { padding: "10px 12px", fontSize: 13, color: "var(--text-1)", borderBottom: "0.5px solid #F0F4F8", verticalAlign: "middle" };

const fmtBRL = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmtData = (s?: string) => s ? s.split("-").reverse().join("/") : "—";

type Tab = "em_aberto" | "parcial" | "aplicado" | "cancelado" | "todos";
type Moeda = "BRL" | "USD";

const STATUS_LABEL: Record<AdiantamentoFornecedor["status"], string> = {
  em_aberto: "Aberto", parcial: "Parcial", aplicado: "Aplicado", cancelado: "Cancelado",
};
const STATUS_COLOR: Record<AdiantamentoFornecedor["status"], { bg: string; color: string }> = {
  em_aberto: { bg: "#E8E8E8", color: "#0D0D0D" },
  parcial:   { bg: "#FBF3E0", color: "#7A5520" },
  aplicado:  { bg: "#D5F0DD", color: "#1A5C38" },
  cancelado: { bg: "#F1EFE8", color: "var(--text-2)"    },
};

function badge(status: AdiantamentoFornecedor["status"]) {
  const { bg, color } = STATUS_COLOR[status];
  return <span style={{ fontSize: 10, fontWeight: 600, background: bg, color, padding: "2px 8px", borderRadius: 8 }}>{STATUS_LABEL[status]}</span>;
}

function Modal({ titulo, onClose, width = 640, children }: { titulo: string; onClose: () => void; width?: number; children: React.ReactNode }) {
  return (
    <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(11,45,80,0.28)", zIndex:2000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div role="dialog" aria-modal="true" aria-label={titulo} data-arato-dialog="form" style={{ background: "var(--bg-card)", borderRadius: 12, width: "100%", maxWidth: width, maxHeight: "90vh", overflow: "auto", boxShadow: "0 4px 20px rgba(11,45,80,0.10)" }}>
        <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ padding: "18px 24px", borderBottom: "0.5px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontWeight: 700, fontSize: 15, color: "var(--text-1)" }}>{titulo}</span>
          <OperationalButton data-arato-button="icon" onClick={onClose} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "#666", lineHeight: 1 }}>×</OperationalButton>
        </div>
        <div data-arato-dialog-body="true" style={{ padding: "20px 24px" }}>{children}</div>
      </div>
    </div>
  );
}

const VAZIO_FORM = {
  produtor_id: "", pessoa_id: "", pedido_compra_id: "", descricao: "", nr_documento: "", data_emissao: "", data_previsao: "",
  valor: "", moeda: "BRL" as Moeda, cotacao_usd: "", conta_bancaria_id: "",
  ano_safra_id: "", observacao: "", ja_quitado: true,
};

const VAZIO_APLIQ = { valor_aplicado: "", data_aplicacao: "", descricao: "", nr_nf: "", lancamento_id: "" };

export default function AdiantamentosPage() {
  const { fazendaId, fazendaIds = [], contaId, anoSafraVigenteId } = useAuth();
  // Adiantamento é do cliente (conta): a tela lista todas as fazendas e não tem filtro de fazenda (18/11/2026).
  // A fazenda gravada é só a do título no CP (LCDPR/SPED) e sai do pedido, do produtor que paga ou da conta bancária.
  const [fazendasConta, setFazendasConta] = useState<{ id: string; nome: string }[]>([]);
  const [produtores, setProdutores] = useState<Produtor[]>([]);
  useEffect(() => {
    if (!fazendaId && !contaId) return;
    listarFazendasDaConta(contaId, fazendaId).then(fzs => setFazendasConta(fzs.map(f => ({ id: f.id!, nome: f.nome })))).catch(() => {});
    if (contaId) listarProdutoresDaConta(contaId).then(setProdutores).catch(() => setProdutores([]));
  }, [fazendaId, contaId]);
  const idsConta = fazendasConta.length ? fazendasConta.map(f => f.id) : (fazendaIds.length ? fazendaIds : fazendaId ? [fazendaId] : []);
  const fazRef = fazendaId || idsConta[0] || ""; // só para achar a conta nas listas de apoio
  const recarregar = () => listarAdiantamentosDaConta(idsConta, contaId);

  const [adiantamentos, setAdiantamentos] = useState<AdiantamentoFornecedor[]>([]);
  const [pessoas, setPessoas]             = useState<Pessoa[]>([]);
  const [contas, setContas]               = useState<ContaBancaria[]>([]);
  const [anosSafra, setAnosSafra]         = useState<AnoSafra[]>([]);
  const [pedidos, setPedidos]             = useState<RelPedidoCompra[]>([]);
  const [tab, setTab]                     = useState<Tab>("em_aberto");
  const [busca, setBusca]                 = useState("");
  const [carregando, setCarregando]       = useState(true);
  const [salvando, setSalvando]           = useState(false);
  const [erro, setErro]                   = useState("");

  // Modais
  const [modalNovo, setModalNovo]       = useState(false);
  const [modalApliq, setModalApliq]     = useState<AdiantamentoFornecedor | null>(null);
  const [modalDetalhe, setModalDetalhe] = useState<AdiantamentoFornecedor | null>(null);
  const [aplicacoes, setAplicacoes]     = useState<AdiantamentoAplicacao[]>([]);
  const [loadAplic, setLoadAplic]       = useState(false);

  const [form, setForm]   = useState({ ...VAZIO_FORM });
  // Ano Safra é obrigatório: adiantamento novo já abre com o ano safra vigente
  useEffect(() => {
    if (modalNovo && anoSafraVigenteId && !form.ano_safra_id) setForm(f => f.ano_safra_id ? f : { ...f, ano_safra_id: anoSafraVigenteId });
  }, [modalNovo, anoSafraVigenteId, form.ano_safra_id]);
  const [modalBaixa, setModalBaixa] = useState<AdiantamentoFornecedor | null>(null);
  const [baixa, setBaixa] = useState({ parcela: "", data: hojeLocal(), valor: 0, conta: "", cotacao: 0, requisicao: "" });
  const [erroBaixa, setErroBaixa] = useState("");
  const [salvandoBaixa, setSalvandoBaixa] = useState(false);

  const [fApliq, setFApliq] = useState({ ...VAZIO_APLIQ });
  // NFs do fornecedor com saldo em aberto (total ou parcial) para o campo NF do Aplicar (25/11/2026)
  const [nfsAbertas, setNfsAbertas] = useState<TituloNfAberto[] | null>(null);
  const abrirAplicar = (a: AdiantamentoFornecedor) => {
    setModalApliq(a); setFApliq({ ...VAZIO_APLIQ, data_aplicacao: hojeLocal() }); setErro(""); setNfsAbertas(null);
    listarNfsAbertasDoFornecedor(idsConta, a).then(setNfsAbertas).catch(e => { setNfsAbertas([]); setErro(`Não foi possível listar as NFs em aberto: ${(e as Error).message}`); });
  };
  const escolherNf = (id: string) => {
    const t = nfsAbertas?.find(x => x.id === id);
    if (!t || !modalApliq) { setFApliq(p => ({ ...p, lancamento_id: "", nr_nf: "" })); return; }
    const valor = Math.min(modalApliq.credito_disponivel ?? 0, t.saldo);
    setFApliq(p => ({ ...p, lancamento_id: t.id, nr_nf: t.nf, valor_aplicado: String(Math.round(valor * 100) / 100),
      descricao: p.descricao.trim() ? p.descricao : `Aplicado na NF ${t.nf}` }));
  };

  useEffect(() => {
    if (!fazRef || !idsConta.length) return;
    setCarregando(true);
    Promise.all([
      listarAdiantamentosDaConta(idsConta, contaId),
      listarPessoasDaConta(fazRef),
      listarContas(idsConta),
      listarAnosSafra(fazRef),
    ]).then(([a, p, c, s]) => {
      setAdiantamentos(a); setPessoas(p); setContas(c); setAnosSafra(s);
    }).catch(e => setErro(e.message)).finally(() => setCarregando(false));
    // Lista de apoio: sem ela o adiantamento continua funcionando, só sem o vínculo opcional
    listarPedidosCompraRelDaConta(fazRef).then(setPedidos).catch(() => setPedidos([]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fazRef, idsConta.join(","), contaId]);

  // ── Pedido de compra (opcional) ───────────────────────────────
  const rotuloPedido = (p: RelPedidoCompra) => `${p.nr_pedido || `#${p.numero ?? "—"}`} — ${p.fornecedor_nome ?? "sem fornecedor"} — ${p.moeda === "USD" ? "US$ " : "R$ "}${(p.total_financeiro ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const opcoesPedido = (fornecedorId?: string | null, atual?: string | null) => pedidos
    .filter(p => p.id === atual || (p.status !== "rascunho" && p.status !== "cancelado" && (!fornecedorId || p.fornecedor_id === fornecedorId)))
    .map(p => ({ value: p.id, label: rotuloPedido(p) }));
  const pedidoDoAdiantamento = (a: AdiantamentoFornecedor) => pedidos.find(p => p.id === a.pedido_compra_id);
  const msgErroPedido = (e: unknown) => {
    const m = (e as Error).message ?? String(e);
    return m.includes("pedido_compra_id") ? "Para ligar o adiantamento a um pedido, rode antes a Seção 419 no Supabase." : m;
  };
  const vincularPedidoExistente = async (a: AdiantamentoFornecedor, pedidoId: string) => {
    setErro("");
    try {
      await atualizarAdiantamento(a.id, { pedido_compra_id: pedidoId || null });
      const novo = { ...a, pedido_compra_id: pedidoId || null };
      setAdiantamentos(l => l.map(x => x.id === a.id ? novo : x));
      setModalDetalhe(novo);
    } catch (e) { setErro(msgErroPedido(e)); }
  };

  // ── Filtros ───────────────────────────────────────────────────
  const lista = adiantamentos.filter(a => {
    if (tab !== "todos" && a.status !== tab) return false;
    if (busca) {
      const b = busca.toLowerCase();
      const nome = pessoas.find(p => p.id === a.pessoa_id)?.nome?.toLowerCase() ?? "";
      if (!a.descricao.toLowerCase().includes(b) && !nome.includes(b) && !(a.nr_documento ?? "").toLowerCase().includes(b)) return false;
    }
    return true;
  });

  // ── KPIs ──────────────────────────────────────────────────────
  const ativos = adiantamentos.filter(a => a.status === "em_aberto" || a.status === "parcial");
  const totalAdiantado = ativos.reduce((s, a) => s + a.valor, 0);
  const totalAplicado  = ativos.reduce((s, a) => s + (a.valor_aplicado ?? 0), 0);
  const saldoDisp      = totalAdiantado - totalAplicado;
  const nFornecedores  = new Set(ativos.filter(a => a.pessoa_id).map(a => a.pessoa_id)).size;

  // ── Salvar novo ───────────────────────────────────────────────
  const salvarNovo = async () => {
    if (!fazRef) return;
    const erros: string[] = [];
    if (produtores.length > 1 && !form.produtor_id && !form.pedido_compra_id) erros.push("Produtor (quem paga)");
    if (!form.pessoa_id) erros.push("Fornecedor");
    if (!form.descricao.trim()) erros.push("Descrição");
    if (!form.data_emissao) erros.push("Data de Emissão");
    if (!form.valor) erros.push("Valor");
    if (!form.ano_safra_id) erros.push("Ano Safra");
    if (form.ja_quitado && !form.conta_bancaria_id) erros.push("Conta bancária do pagamento");
    if (erros.length) { setErro(`Preencha antes de salvar: ${erros.join(", ")}`); return; }
    setSalvando(true); setErro("");
    try {
      // Fazenda do título no CP: a do pedido (o banco exige a mesma), senão a do produtor que paga, senão a da conta bancária
      const produtorId = form.produtor_id || (produtores.length === 1 ? produtores[0].id : "");
      const fazendaNova = await primeiraFazenda([
        pedidos.find(x => x.id === form.pedido_compra_id)?.fazenda_id ?? null,
        fazendaDoProdutor(produtorId), fazendaDaContaBancaria(form.conta_bancaria_id),
      ], fazRef);
      if (!fazendaNova) throw new Error("Não foi possível definir a fazenda do adiantamento. Escolha o produtor que paga.");
      const novo = await criarAdiantamento({
        fazenda_id:       fazendaNova,
        pessoa_id:        form.pessoa_id || undefined,
        pedido_compra_id: form.pedido_compra_id || undefined,
        descricao:        form.descricao.trim(),
        nr_documento:     form.nr_documento || undefined,
        data_emissao:     form.data_emissao,
        data_previsao:    form.data_previsao || undefined,
        valor:            Number(form.valor),
        moeda:            form.moeda,
        cotacao_usd:      form.cotacao_usd ? Number(form.cotacao_usd) : undefined,
        conta_bancaria_id: form.conta_bancaria_id || undefined,
        ano_safra_id:     form.ano_safra_id || undefined,
        observacao:       form.observacao || undefined,
        status:           "em_aberto",
      }, form.ja_quitado, produtorId); // o servidor grava também o produtor que paga no título do CP (LCDPR)
      setAdiantamentos(p => [{ ...novo, saldo_a_pagar: form.ja_quitado ? 0 : novo.valor }, ...p]);
      void recarregar().then(setAdiantamentos).catch(() => setErro("Adiantamento salvo. Atualize a lista para conferir o pagamento."));
      setModalNovo(false);
      setForm({ ...VAZIO_FORM });
    } catch (e) { setErro(msgErroPedido(e)); }
    finally { setSalvando(false); }
  };

  // ── Aplicar ───────────────────────────────────────────────────
  const salvarApliq = async () => {
    if (!modalApliq) return;
    const errosAp: string[] = [];
    if (!fApliq.valor_aplicado) errosAp.push("Valor a Aplicar");
    if (!fApliq.data_aplicacao) errosAp.push("Data de Aplicação");
    if (!fApliq.descricao.trim()) errosAp.push("Descrição");
    if (!fApliq.lancamento_id) errosAp.push("NF");
    if (errosAp.length) { setErro(`Preencha antes de salvar: ${errosAp.join(", ")}`); return; }
    const val = Number(fApliq.valor_aplicado);
    const saldo = modalApliq.credito_disponivel ?? 0;
    if (val > saldo + 0.01) { setErro(`Valor maior que o saldo disponível (${fmtBRL(saldo)})`); return; }
    setSalvando(true); setErro("");
    try {
      const nfSel = nfsAbertas?.find(x => x.id === fApliq.lancamento_id);
      if (nfSel && val > nfSel.saldo + 0.01) { setErro(`Valor maior que o saldo em aberto da NF ${nfSel.nf} (${fmtBRL(nfSel.saldo)})`); setSalvando(false); return; }
      await aplicarAdiantamento(modalApliq, val, fApliq.data_aplicacao, fApliq.descricao.trim(), fApliq.nr_nf || undefined, undefined, fApliq.lancamento_id);
      // Recarrega lista para refletir novo saldo/status
      recarregar().then(setAdiantamentos);
      setModalApliq(null);
      setFApliq({ ...VAZIO_APLIQ });
    } catch (e) { setErro((e as Error).message); }
    finally { setSalvando(false); }
  };

  const fmtMoeda = (v: number, moeda: string) => v.toLocaleString("pt-BR", { style: "currency", currency: moeda });
  const parcelasAbertas = (a: AdiantamentoFornecedor) => (a.pagamentos ?? []).filter(p => (saldoPagamentoAdiantamento(p) ?? 0) > 0);
  const statusPagamento = (a: AdiantamentoFornecedor) => a.status === "cancelado" ? "Cancelado"
    : a.saldo_a_pagar == null ? "Conferir saldo"
    : a.saldo_a_pagar > 0 ? (a.pagamentos?.some(p => Number(p.valor_pago) > 0 || p.status === "baixado") ? "Parcial" : "Pendente")
    : a.lancamento_id && (a.credito_disponivel || a.valor_aplicado || a.pagamentos?.some(p => p.status === "baixado")) ? "Pago" : "Sem pagamento";
  async function abrirBaixa(a: AdiantamentoFornecedor) {
    setErro(""); setErroBaixa("");
    try {
      const atualizados = await recarregar();
      const atual = atualizados.find(x => x.id === a.id);
      if (!atual) throw new Error("Adiantamento não encontrado. Atualize a lista.");
      const abertas = parcelasAbertas(atual);
      if (!abertas.length) throw new Error("Não há parcela com saldo disponível para baixa. Confira o histórico do adiantamento.");
      const p = abertas[0]; const cot = atual.moeda === "USD" ? Number(p.cotacao_usd ?? atual.cotacao_usd ?? 0) : 1;
      setAdiantamentos(atualizados);
      setBaixa({ parcela: p.id, data: hojeLocal(), valor: Math.round((saldoPagamentoAdiantamento(p) ?? 0) * cot * 100)/100,
        conta: "", cotacao: cot, requisicao: crypto.randomUUID() });
      setModalBaixa(atual);
    } catch(e: unknown) { setErro(e instanceof Error ? e.message : "Erro ao consultar o pagamento."); }
  }
  async function salvarBaixa() {
    if (!modalBaixa || salvandoBaixa) return;
    if (!baixa.conta || !baixa.data || !(baixa.valor > 0) || (modalBaixa.moeda === "USD" && !(baixa.cotacao > 0))) {
      setErroBaixa("Informe data, conta bancária, valor positivo e a cotação quando em dólar."); return;
    }
    setSalvandoBaixa(true); setErroBaixa("");
    try {
      if (!(await confirmarAcao({ titulo: "Pagar adiantamento ao fornecedor", mensagem: `${fmtBRL(baixa.valor)} sairão da conta ${contas.find(c => c.id === baixa.conta)?.nome ?? "selecionada"}, em ${fmtData(baixa.data)}, para ${modalBaixa.descricao}.`, perigo: false }))) return;
      const r = await baixarAdiantamentoFornecedor({ adiantamento_id: modalBaixa.id, lancamento_id: baixa.parcela,
        valor_pago: baixa.valor, data: baixa.data, conta_bancaria: baixa.conta, cotacao: baixa.cotacao, requisicao_id: baixa.requisicao });
      setAdiantamentos(prev => prev.map(a => a.id === modalBaixa.id ? { ...a, saldo_a_pagar: r.saldo_a_pagar, credito_disponivel: r.credito_disponivel } : a));
      setModalBaixa(null); setModalDetalhe(null);
      try { setAdiantamentos(await recarregar()); }
      catch { setErro("Pagamento registrado. Atualize a lista para conferir o histórico completo."); }
    } catch(e: unknown) { setErroBaixa(e instanceof Error ? e.message : "Erro ao baixar o adiantamento."); }
    finally { setSalvandoBaixa(false); }
  }

  // ── Estornar um pagamento (Seção 459): o valor volta a ficar a pagar e sai da conciliação ──
  const [estornando, setEstornando] = useState<string | null>(null);
  async function estornarPagamento(a: AdiantamentoFornecedor, p: NonNullable<AdiantamentoFornecedor["pagamentos"]>[number]) {
    if (estornando) return;
    const valor = Number(p.valor_pago ?? (p.moeda === "USD" ? p.valor * Number(p.cotacao_usd ?? 0) : p.valor));
    if (!(await confirmarAcao({ titulo: "Estornar pagamento do adiantamento", mensagem: `O pagamento de ${fmtBRL(valor)} em ${fmtData(p.data_baixa ?? undefined)} será desfeito: o valor volta a ficar a pagar, sai do saldo bancário e da conciliação, e o crédito do fornecedor diminui.`, perigo: true }))) return;
    setEstornando(p.id); setErro("");
    try {
      await estornarPagamentoAdiantamento(p.id);
      const atualizados = await recarregar();
      setAdiantamentos(atualizados);
      setModalDetalhe(atualizados.find(x => x.id === a.id) ?? null);
    } catch (e: unknown) { setErro(e instanceof Error ? e.message : "Erro ao estornar o pagamento."); }
    finally { setEstornando(null); }
  }

  // ── Cancelar ──────────────────────────────────────────────────
  const handleCancelar = async (id: string) => {
    if (!confirm("Cancelar este adiantamento?")) return;
    try {
      await cancelarAdiantamento(id);
      setAdiantamentos(p => p.map(a => a.id === id ? { ...a, status: "cancelado" } : a));
    } catch (e: unknown) { setErro(e instanceof Error ? e.message : "Erro ao cancelar adiantamento."); }
  };

  // ── Abrir detalhe ─────────────────────────────────────────────
  const abrirDetalhe = async (a: AdiantamentoFornecedor) => {
    setModalDetalhe(a);
    setLoadAplic(true);
    listarAplicacoesAdiantamento(a.id).then(setAplicacoes).finally(() => setLoadAplic(false));
  };

  const nomePessoa = (id?: string) => id ? (pessoas.find(p => p.id === id)?.nome ?? "—") : "—";

  const TABS: { key: Tab; label: string }[] = [
    { key: "em_aberto", label: "Aberto" },
    { key: "parcial",   label: "Parcialmente Aplicados" },
    { key: "aplicado",  label: "Aplicados" },
    { key: "cancelado", label: "Cancelados" },
    { key: "todos",     label: "Todos" },
  ];

  return (
    <div data-arato-page="true" style={{ minHeight: "100vh", background: "var(--bg-page)" }}>
      <TopNav />
      <div style={{ width: "100%", boxSizing: "border-box", padding: "20px 16px" }}>

        {/* Header */}
        <div data-arato-page-heading="true" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 24 }}>
          <div>
            <div data-arato-h1="true" style={{ fontSize: 20, fontWeight: 700, color: "var(--text-1)" }}>Adiantamentos a Fornecedores</div>
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <OperationalButton data-arato-button="primary" style={btnAzul} onClick={() => { setForm({ ...VAZIO_FORM, data_emissao: hojeLocal() }); setModalNovo(true); }}>
              + Novo Adiantamento
            </OperationalButton>
          </div>
        </div>

        {erro && <div style={{ background: "#FCEBEB", border: "0.5px solid #E24B4A40", borderRadius: 8, padding: "10px 14px", color: "#791F1F", marginBottom: 16, fontSize: 13 }}>{erro}</div>}

        <p style={{ fontSize: 12, color: "var(--text-2)" }}>Lance e pague os adiantamentos nesta tela. Os compromissos aparecem no Fluxo de Caixa; as NFs continuam no Contas a Pagar.</p>

        {/* KPI Cards */}
        <div data-arato-kpis="true" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 14, marginBottom: 24 }}>
          {[
            { label: "Total Adiantado (ativos)", valor: fmtBRL(totalAdiantado), cor: "#111111", bg: "#E8E8E8" },
            { label: "Total Aplicado",           valor: fmtBRL(totalAplicado),  cor: "#1A5C38", bg: "#D5F0DD" },
            { label: "Saldo a compensar",         valor: fmtBRL(saldoDisp),      cor: saldoDisp > 0 ? "#7A5520" : "var(--text-2)", bg: saldoDisp > 0 ? "#FBF3E0" : "var(--bg-page)" },
            { label: "Fornecedores c/ saldo",    valor: String(nFornecedores),  cor: "var(--text-2)", bg: "var(--bg-page)" },
          ].map(c => (
            <div data-arato-statistic="display" key={c.label} style={{ background: "var(--bg-card)", borderRadius: 10, padding: "16px 18px", border: "0.5px solid var(--border)" }}>
              <div style={{ fontSize: 11, color: "#666", marginBottom: 4 }}>{c.label}</div>
              <div style={{ fontSize: 20, fontWeight: 700, color: c.cor }}>{c.valor}</div>
              <div style={{ height: 3, borderRadius: 2, background: c.bg, marginTop: 8 }} />
            </div>
          ))}
        </div>

        {/* Tabela */}
        <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", overflowX: "auto" }}>

          {/* Tabs + Busca */}
          <OperationalFilters data-arato-filters="true" style={{ padding: "14px 20px", borderBottom: "0.5px solid var(--border)", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <div data-arato-tabs="true" style={{ display: "flex", gap: 0, border: "0.5px solid var(--border)", borderRadius: 8, overflow: "hidden", flexShrink: 0 }}>
              {TABS.map(t => (
                <OperationalButton data-arato-tab-active={tab === (t.key)} data-arato-tab="true" data-arato-button="toggle" key={t.key} onClick={() => setTab(t.key)} style={{ padding: "6px 14px", border: "none", background: tab === t.key ? "#111111" : "transparent", color: tab === t.key ? "#fff" : "var(--text-2)", cursor: "pointer", fontSize: 12, fontWeight: tab === t.key ? 600 : 400, borderRight: "0.5px solid var(--border)" }}>
                  {t.label}
                  <span style={{ marginLeft: 4, fontSize: 10, opacity: 0.8 }}>
                    ({t.key === "todos" ? adiantamentos.length : adiantamentos.filter(a => a.status === t.key).length})
                  </span>
                </OperationalButton>
              ))}
            </div>
            <input style={{ ...inp, maxWidth: 260, marginLeft: "auto" }} placeholder="Buscar fornecedor, descrição, nº doc..." value={busca} onChange={e => setBusca(e.target.value)} />
          </OperationalFilters>

          {carregando ? (
            <div style={{ padding: 40, textAlign: "center", color: "#666" }}>Carregando…</div>
          ) : lista.length === 0 ? (
            <div style={{ padding: 40, textAlign: "center", color: "var(--text-3)", fontSize: 13 }}>
              {tab === "em_aberto" ? "Nenhum adiantamento em aberto." : "Nenhum registro encontrado."}
            </div>
          ) : (
            <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ background: "var(--bg-card)" }}>
                  {["Fornecedor", "Descrição", "Nº Doc", "Emissão", "Previsão Entrega", "Valor", "Aplicado", "Crédito a compensar", "Pagamento", "Aplicação", ""].map((h, i) => (
                    <th key={i} style={{ ...thS, textAlign: i >= 5 && i <= 7 ? "right" : "left" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lista.map(a => {
                  const saldo = a.valor - (a.valor_aplicado ?? 0);
                  const pctApliq = a.valor > 0 ? (a.valor_aplicado ?? 0) / a.valor * 100 : 0;
                  return (
                    <tr key={a.id} style={{ borderBottom: "0.5px solid #F0F4F8" }}>
                      <td style={{ ...tdS, minWidth: 180 }}>
                        <div style={{ fontWeight: 600 }}>{nomePessoa(a.pessoa_id)}</div>
                      </td>
                      <td style={{ ...tdS, minWidth: 200 }}>
                        <div>{a.descricao}</div>
                        {a.observacao && a.observacao.trim() !== (a.descricao ?? "").trim() && <div style={{ fontSize: 11, color: "var(--text-3)" }}>{a.observacao}</div>}
                      </td>
                      <td style={{ ...tdS, fontFamily: "monospace", fontSize: 12, color: "var(--text-2)" }}>
                        {a.nr_documento || "—"}
                        {pedidoDoAdiantamento(a) && <div style={{ fontFamily: "inherit", fontSize: 10, color: "#0B2D50", marginTop: 2 }}>Pedido {pedidoDoAdiantamento(a)!.nr_pedido || `#${pedidoDoAdiantamento(a)!.numero}`}</div>}
                      </td>
                      <td style={{ ...tdS, whiteSpace: "nowrap" }}>{fmtData(a.data_emissao)}</td>
                      <td style={{ ...tdS, whiteSpace: "nowrap", color: a.data_previsao ? "var(--text-1)" : "var(--text-muted)" }}>
                        {a.data_previsao ? (() => {
                          const dias = Math.ceil((new Date(a.data_previsao).getTime() - Date.now()) / 86400000);
                          const cor = dias < 0 ? "#E24B4A" : dias <= 7 ? "#EF9F27" : "var(--text-1)";
                          return <span style={{ color: cor }}>{fmtData(a.data_previsao)}{dias < 0 ? " (atrasado)" : dias <= 7 ? ` (${dias}d)` : ""}</span>;
                        })() : "—"}
                      </td>
                      <td style={{ ...tdS, textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{fmtMoeda(a.valor,a.moeda)}</td>
                      <td style={{ ...tdS, textAlign: "right" }}>
                        <div style={{ fontVariantNumeric: "tabular-nums", color: pctApliq > 0 ? "#1A5C38" : "var(--text-muted)" }}>{fmtMoeda(a.valor_aplicado ?? 0,a.moeda)}</div>
                        {pctApliq > 0 && (
                          <div style={{ height: 3, borderRadius: 2, background: "#D5F0DD", marginTop: 3, position: "relative", overflow: "hidden" }}>
                            <div style={{ position: "absolute", left: 0, top: 0, height: "100%", width: `${Math.min(pctApliq, 100)}%`, background: "#1A5C38" }} />
                          </div>
                        )}
                      </td>
                      <td style={{ ...tdS, textAlign: "right", fontWeight: 600, color: saldo > 0 ? "#7A5520" : "#1A5C38", fontVariantNumeric: "tabular-nums" }}>{fmtMoeda(saldo,a.moeda)}<div style={{ fontSize: 10, fontWeight: 400 }}>Crédito pago: {fmtMoeda(a.credito_disponivel ?? 0,a.moeda)}</div></td>
                      <td style={{ ...tdS, whiteSpace: "nowrap" }}>{statusPagamento(a)}<div style={{ fontSize: 11 }}>A pagar: {a.saldo_a_pagar == null ? "Conferir" : fmtMoeda(a.saldo_a_pagar, a.moeda)}</div></td>
                      <td style={tdS}>{badge(a.status)}</td>
                      <td style={{ ...tdS, textAlign: "right" }}>
                        <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", whiteSpace: "nowrap" }}>
                          <OperationalButton data-arato-button="secondary" style={btnSm} onClick={() => abrirDetalhe(a)}>Detalhes</OperationalButton>
                          {a.status !== "cancelado" && Number(a.saldo_a_pagar) > 0 && <OperationalButton data-arato-button="primary" style={{ ...btnSm, background: "#1A5C38", color: "#fff" }} onClick={() => abrirBaixa(a)}>Baixar pagamento</OperationalButton>}
                          {(a.status === "em_aberto" || a.status === "parcial") && (a.credito_disponivel ?? 0) > 0 && (
                            <OperationalButton data-arato-button="secondary" style={{ ...btnSm, background: "#FBF3E0", color: "#7A5520", border: "0.5px solid #C9921B40" }}
                              onClick={() => abrirAplicar(a)}>
                              Aplicar
                            </OperationalButton>
                          )}
                          {a.status === "em_aberto" && (
                            <OperationalButton data-arato-button="danger" style={btnSmX} onClick={() => handleCancelar(a.id)}>Cancelar</OperationalButton>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </OperationalGrid>
          )}
        </div>
      </div>

      {/* ── Modal Novo Adiantamento ─────────────────────────────── */}
      {modalNovo && (
        <Modal titulo="Novo Adiantamento a Fornecedor" onClose={() => setModalNovo(false)} width={720}>
          <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14 }}>
            {produtores.length > 1 && (
              <div style={{ gridColumn: "1/-1" }}>
                <label data-arato-label="true" style={lbl}>Produtor (quem paga) *</label>
                <SelectField style={inp} value={form.produtor_id} onChange={e => setForm(p => ({ ...p, produtor_id: e.target.value }))}>
                  <option value="">— selecione —</option>
                  {produtores.map(p => <option key={p.id} value={p.id}>{p.nome}{p.cpf_cnpj ? ` — ${p.cpf_cnpj}` : ""}</option>)}
                </SelectField>
              </div>
            )}
            <div style={{ gridColumn: "1/-1" }}>
              <label data-arato-label="true" style={lbl}>Fornecedor *</label>
              <SelectField style={inp} value={form.pessoa_id} onChange={e => {
                const pessoa_id = e.target.value;
                // Fornecedor trocado: o pedido escolhido só continua se for desse fornecedor
                setForm(p => ({ ...p, pessoa_id, pedido_compra_id: pedidos.find(x => x.id === p.pedido_compra_id)?.fornecedor_id === pessoa_id ? p.pedido_compra_id : "" }));
              }}>
                <option value="">— selecione —</option>
                {pessoas.map(p => <option key={p.id} value={p.id}>{p.nome}{p.cpf_cnpj ? ` — ${p.cpf_cnpj}` : ""}</option>)}
              </SelectField>
            </div>

            <div style={{ gridColumn: "1/-1" }}>
              <label data-arato-label="true" style={lbl}>Pedido de Compra (opcional)</label>
              <SelectBusca style={inp} value={form.pedido_compra_id} placeholder="Sem pedido"
                options={opcoesPedido(form.pessoa_id)}
                onChange={pedidoId => {
                  const ped = pedidos.find(x => x.id === pedidoId);
                  // Escolher o pedido já traz o fornecedor e o número, para não digitar de novo
                  setForm(p => ({ ...p, pedido_compra_id: pedidoId,
                    pessoa_id: ped?.fornecedor_id ?? p.pessoa_id,
                    nr_documento: p.nr_documento || ped?.nr_pedido || "" }));
                }} />
            </div>

            <div style={{ gridColumn: "1/-1" }}>
              <label data-arato-label="true" style={lbl}>Descrição *</label>
              <input style={inp} placeholder="Ex: Adiantamento Insumos Safra 25/26 — Bayer" value={form.descricao} onChange={e => setForm(p => ({ ...p, descricao: e.target.value }))} />
            </div>

            <div>
              <label data-arato-label="true" style={lbl}>Nº Documento / Pedido</label>
              <input style={inp} placeholder="Ex: PED-2025-001" value={form.nr_documento} onChange={e => setForm(p => ({ ...p, nr_documento: e.target.value }))} />
            </div>
            <div>
              <label data-arato-label="true" style={lbl}>Data de Emissão *</label>
              <InputData style={inp} type="date" value={form.data_emissao} onChange={e => setForm(p => ({ ...p, data_emissao: e.target.value }))} />
            </div>
            <div>
              <label data-arato-label="true" style={lbl}>Previsão de Entrega</label>
              <InputData style={inp} type="date" value={form.data_previsao} onChange={e => setForm(p => ({ ...p, data_previsao: e.target.value }))} />
            </div>

            <div>
              <label data-arato-label="true" style={lbl}>Valor *</label>
              <InputMonetario style={inp} placeholder="0,00" value={form.valor} onChange={v => setForm(p => ({ ...p, valor: String(v) }))} />
            </div>
            <div>
              <label data-arato-label="true" style={lbl}>Moeda</label>
              <SelectField style={inp} value={form.moeda} onChange={e => setForm(p => ({ ...p, moeda: e.target.value as Moeda }))}>
                <option value="BRL">BRL — Real</option>
                <option value="USD">USD — Dólar</option>
              </SelectField>
            </div>
            {form.moeda === "USD" && (
              <div>
                <label data-arato-label="true" style={lbl}>Cotação USD (R$)</label>
                <InputMonetario style={inp} placeholder="5,90" value={form.cotacao_usd} onChange={v => setForm(p => ({ ...p, cotacao_usd: String(v) }))} />
              </div>
            )}

            <div>
              <label data-arato-label="true" style={lbl}>Conta Bancária</label>
              <SelectField style={inp} value={form.conta_bancaria_id} onChange={e => setForm(p => ({ ...p, conta_bancaria_id: e.target.value }))}>
                <option value="">— selecione —</option>
                {contas.map(c => <option key={c.id} value={c.id}>{c.nome}{c.banco ? ` — ${c.banco}` : ""}</option>)}
              </SelectField>
            </div>
            <div>
              <label data-arato-label="true" style={lbl}>Ano Safra *</label>
              <SelectField style={{ ...inp, borderColor: form.ano_safra_id ? undefined : "#E24B4A" }} value={form.ano_safra_id} onChange={e => setForm(p => ({ ...p, ano_safra_id: e.target.value }))}>
                <option value="">— selecione —</option>
                {anosSafra.map(a => <option key={a.id} value={a.id}>{a.descricao}</option>)}
              </SelectField>
            </div>

            <div style={{ gridColumn: "1/-1" }}>
              <label data-arato-label="true" style={lbl}>Observação</label>
              <input style={inp} placeholder="Opcional — notas internas" value={form.observacao} onChange={e => setForm(p => ({ ...p, observacao: e.target.value }))} />
            </div>

            <div data-arato-panel="true" style={{ gridColumn: "1/-1", background: "var(--bg-page)", borderRadius: 8, padding: "12px 14px", display: "flex", alignItems: "center", gap: 10 }}>
              <input type="checkbox" id="jaQuitado" checked={form.ja_quitado} onChange={e => setForm(p => ({ ...p, ja_quitado: e.target.checked }))} style={{ width: 16, height: 16, cursor: "pointer" }} />
              <label data-arato-label="true" htmlFor="jaQuitado" style={{ fontSize: 13, color: "var(--text-1)", cursor: "pointer" }}>
                Pagamento já realizado — registra a saída de caixa e libera o crédito
              </label>
            </div>
          </div>

          {erro && <div style={{ marginTop: 12, background: "#FCEBEB", borderRadius: 8, padding: "8px 12px", color: "#791F1F", fontSize: 12 }}>{erro}</div>}
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 20 }}>
            <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalNovo(false); setErro(""); }}>Cancelar</OperationalButton>
            <OperationalButton data-arato-button="primary" style={{ ...btnAzul }}
              disabled={salvando}
              onClick={salvarNovo}>{salvando ? "Salvando…" : "Salvar Adiantamento"}</OperationalButton>
          </div>
        </Modal>
      )}

      {modalBaixa && <Modal titulo="Baixar pagamento do adiantamento" onClose={() => { if (!salvandoBaixa) setModalBaixa(null); }} width={600}>
        <p>{nomePessoa(modalBaixa.pessoa_id)} · {modalBaixa.descricao}</p>
        <p style={{ fontSize: 12 }}>O pagamento aparece no Fluxo de Caixa e na conciliação bancária. Somente o valor pago é liberado como crédito do fornecedor.</p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12 }}>
          <label style={lbl}>Parcela a pagar
            <SelectField aria-label="Parcela a pagar" style={inp} value={baixa.parcela} disabled={salvandoBaixa} onChange={e => {
              const p = parcelasAbertas(modalBaixa).find(p => p.id === e.target.value);
              setBaixa(b => ({ ...b, parcela: e.target.value, valor: Math.round((p ? saldoPagamentoAdiantamento(p) ?? 0 : 0) * b.cotacao * 100)/100 }));
            }}>{parcelasAbertas(modalBaixa).map(p => <option key={p.id} value={p.id}>{fmtData(p.data_vencimento ?? undefined)} · {fmtMoeda(saldoPagamentoAdiantamento(p) ?? 0, modalBaixa.moeda)}</option>)}</SelectField>
          </label>
          <label style={lbl}>Data do pagamento *<InputData aria-label="Data do pagamento" style={inp} type="date" value={baixa.data} disabled={salvandoBaixa} onChange={e => setBaixa(b => ({ ...b, data: e.target.value }))} /></label>
          <label style={lbl}>Conta bancária (R$) *<SelectField aria-label="Conta bancária do pagamento" style={inp} value={baixa.conta} disabled={salvandoBaixa} onChange={e => setBaixa(b => ({ ...b, conta: e.target.value }))}>
            <option value="">— selecione —</option>{contas.filter(c => c.ativa !== false && (c.moeda ?? "BRL") === "BRL").map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </SelectField></label>
          {modalBaixa.moeda === "USD" && <label style={lbl}>Cotação do dólar *<input aria-label="Cotação do dólar" type="number" step="0.0001" min="0.0001" style={inp} value={baixa.cotacao || ""} disabled={salvandoBaixa} onChange={e => {
            const cot = Number(e.target.value); const p = parcelasAbertas(modalBaixa).find(p => p.id === baixa.parcela);
            setBaixa(b => ({ ...b, cotacao: cot, valor: Math.round((p ? saldoPagamentoAdiantamento(p) ?? 0 : 0) * cot * 100)/100 }));
          }} /></label>}
          <label style={lbl}>Valor a pagar agora (R$) *<InputMonetario aria-label="Valor a pagar agora" style={inp} value={baixa.valor} disabled={salvandoBaixa} onChange={valor => setBaixa(b => ({ ...b, valor }))} /></label>
        </div>
        <p style={{ fontSize: 12 }}>Para pagamento parcial, informe um valor menor. O saldo restante continuará nesta tela e no fluxo de caixa.</p>
        {erroBaixa && <p role="alert" style={{ color: "#B91C1C" }}>{erroBaixa}</p>}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}>
          <OperationalButton data-arato-button="secondary" disabled={salvandoBaixa} style={btnR} onClick={() => setModalBaixa(null)}>Cancelar</OperationalButton>
          <OperationalButton data-arato-button="primary" disabled={salvandoBaixa} style={btnV} onClick={salvarBaixa}>{salvandoBaixa ? "Registrando…" : "Confirmar pagamento"}</OperationalButton>
        </div>
      </Modal>}

      {/* ── Modal Aplicar ──────────────────────────────────────── */}
      {modalApliq && (
        <Modal titulo="Aplicar Adiantamento" onClose={() => { setModalApliq(null); setErro(""); }} width={560}>
          <div style={{ background: "var(--bg-page)", borderRadius: 8, padding: "12px 14px", marginBottom: 16, display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
            <div><div style={{ fontSize: 10, color: "#666", textTransform: "uppercase", letterSpacing: "0.04em" }}>Fornecedor</div><div style={{ fontWeight: 600 }}>{nomePessoa(modalApliq.pessoa_id)}</div></div>
            <div><div style={{ fontSize: 10, color: "#666", textTransform: "uppercase", letterSpacing: "0.04em" }}>Valor Total</div><div style={{ fontWeight: 600 }}>{fmtBRL(modalApliq.valor)}</div></div>
            <div><div style={{ fontSize: 10, color: "#666", textTransform: "uppercase", letterSpacing: "0.04em" }}>Crédito pago disponível</div><div style={{ fontWeight: 700, color: "#7A5520", fontSize: 16 }}>{fmtBRL(modalApliq.credito_disponivel ?? 0)}</div></div>
          </div>

          <p style={{ fontSize: 12, color: "var(--text-2)" }}>A aplicação abate o CP da NF escolhida, sem saída bancária. Se a NF tiver várias parcelas, cada uma aparece separada na lista.</p>
          <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
            <div>
              <label data-arato-label="true" style={lbl}>Valor a Aplicar *</label>
              <InputMonetario style={inp} placeholder="0,00" value={fApliq.valor_aplicado} onChange={v => setFApliq(p => ({ ...p, valor_aplicado: String(v) }))} />
            </div>
            <div>
              <label data-arato-label="true" style={lbl}>Data de Aplicação *</label>
              <InputData style={inp} type="date" value={fApliq.data_aplicacao} onChange={e => setFApliq(p => ({ ...p, data_aplicacao: e.target.value }))} />
            </div>
            <div style={{ gridColumn: "1/-1" }}>
              <label data-arato-label="true" style={lbl}>Descrição *</label>
              <input style={inp} placeholder="Ex: Aplicado na NF de Insumos 001234" value={fApliq.descricao} onChange={e => setFApliq(p => ({ ...p, descricao: e.target.value }))} />
            </div>
            <div style={{ gridColumn: "1/-1" }}>
              <label data-arato-label="true" style={lbl}>NF com saldo em aberto deste fornecedor *</label>
              {nfsAbertas === null ? <div style={{ fontSize: 12, color: "var(--text-3)", padding: "8px 0" }}>Carregando NFs em aberto…</div>
                : nfsAbertas.length === 0 ? <div style={{ fontSize: 12, color: "#7A5520", background: "#FBF3E0", borderRadius: 8, padding: "8px 10px" }}>Nenhuma NF deste fornecedor com saldo em aberto no Contas a Pagar. Processe a NF em Documentos Fiscais antes de aplicar o adiantamento.</div>
                : <SelectBusca value={fApliq.lancamento_id} onChange={escolherNf} placeholder="Selecione a NF…"
                    options={nfsAbertas.map(t => ({ value: t.id, label: `NF ${t.nf || "s/nº"} · venc. ${fmtData(t.vencimento ?? undefined)} · saldo ${fmtBRL(t.saldo)}${t.parcial ? " (parcial)" : ""}${fazendasConta.length > 1 ? ` · ${fazendasConta.find(f => f.id === t.fazenda_id)?.nome ?? ""}` : ""}` }))} />}
            </div>
          </div>

          {/* Botão "Aplicar Tudo" */}
          {(modalApliq.credito_disponivel ?? 0) > 0 && (
            <OperationalButton data-arato-button="secondary" style={{ ...btnSm, marginTop: 8, color: "#7A5520", background: "#FBF3E0", border: "0.5px solid #C9921B40" }}
              onClick={() => setFApliq(p => ({ ...p, valor_aplicado: String(modalApliq.credito_disponivel ?? 0) }))}>
              Aplicar saldo total ({fmtBRL(modalApliq.credito_disponivel ?? 0)})
            </OperationalButton>
          )}

          {erro && <div style={{ marginTop: 12, background: "#FCEBEB", borderRadius: 8, padding: "8px 12px", color: "#791F1F", fontSize: 12 }}>{erro}</div>}
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 20 }}>
            <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setModalApliq(null); setErro(""); }}>Cancelar</OperationalButton>
            <OperationalButton data-arato-button="primary" style={{ ...btnV }}
              disabled={salvando}
              onClick={salvarApliq}>{salvando ? "Salvando…" : "Confirmar Aplicação"}</OperationalButton>
          </div>
        </Modal>
      )}

      {/* ── Modal Detalhes ─────────────────────────────────────── */}
      {modalDetalhe && (
        <Modal titulo={`Detalhes — ${modalDetalhe.descricao}`} onClose={() => setModalDetalhe(null)} width={700}>
          {/* Resumo */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginBottom: 20 }}>
            {[
              ["Fornecedor", nomePessoa(modalDetalhe.pessoa_id)],
              ["Emissão", fmtData(modalDetalhe.data_emissao)],
              ["Nº Documento", modalDetalhe.nr_documento ?? "—"],
              ["Valor Total", fmtMoeda(modalDetalhe.valor,modalDetalhe.moeda)],
              ["Aplicado", fmtMoeda(modalDetalhe.valor_aplicado ?? 0,modalDetalhe.moeda)],
              ["Crédito pago disponível", fmtMoeda(modalDetalhe.credito_disponivel ?? 0, modalDetalhe.moeda)],
              ["Pagamento", statusPagamento(modalDetalhe)],
              ["Saldo a pagar", modalDetalhe.saldo_a_pagar == null ? "Conferir" : fmtMoeda(modalDetalhe.saldo_a_pagar, modalDetalhe.moeda)],
            ].map(([k, v]) => (
              <div key={k} style={{ background: "var(--bg-card)", borderRadius: 8, padding: "10px 12px" }}>
                <div style={{ fontSize: 10, color: "#666", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 2 }}>{k}</div>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{v}</div>
              </div>
            ))}
          </div>

          {modalDetalhe.status !== "cancelado" && (
            <div style={{ marginBottom: 20 }}>
              <label data-arato-label="true" style={lbl}>Pedido de Compra (opcional)</label>
              <SelectBusca style={inp} value={modalDetalhe.pedido_compra_id ?? ""} placeholder="Sem pedido"
                options={opcoesPedido(modalDetalhe.pessoa_id, modalDetalhe.pedido_compra_id)}
                onChange={pedidoId => vincularPedidoExistente(modalDetalhe, pedidoId)} />
            </div>
          )}

          {/* Barra de progresso */}
          {modalDetalhe.valor > 0 && (
            <div style={{ marginBottom: 20 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#666", marginBottom: 4 }}>
                <span>Aplicado</span>
                <span>{((modalDetalhe.valor_aplicado ?? 0) / modalDetalhe.valor * 100).toFixed(1)}%</span>
              </div>
              <div style={{ height: 8, background: "#F0F4F8", borderRadius: 4, overflow: "hidden" }}>
                <div style={{ height: "100%", width: `${Math.min((modalDetalhe.valor_aplicado ?? 0) / modalDetalhe.valor * 100, 100)}%`, background: "#1A5C38", borderRadius: 4, transition: "width 0.3s" }} />
              </div>
            </div>
          )}

          <h3 style={{ fontSize: 13 }}>Histórico de pagamentos</h3>
          {erro && <div role="alert" style={{ background: "#FCEBEB", border: "0.5px solid #E24B4A40", borderRadius: 8, padding: "8px 12px", color: "#791F1F", margin: "6px 0", fontSize: 12 }}>{erro}</div>}
          {(modalDetalhe.pagamentos ?? []).filter(p => p.status === "baixado" || Number(p.valor_pago) > 0).map(p => <div key={p.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--border-table)", fontSize: 12, display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ flex: 1 }}>{fmtData(p.data_baixa ?? undefined)} · {fmtBRL(Number(p.valor_pago ?? (p.moeda === "USD" ? p.valor * Number(p.cotacao_usd ?? 0) : p.valor)))} · {contas.find(c => c.id === p.conta_bancaria || c.nome === p.conta_bancaria)?.nome ?? "Conta não informada"}{p.lote_id ? " · pago em borderô" : ""}</span>
            {modalDetalhe.status !== "cancelado" && (p.lote_id
              ? <span style={{ fontSize: 11, color: "var(--text-2)" }}>Estorne pelo borderô no CP</span>
              : <OperationalButton data-arato-button="danger" disabled={!!estornando} onClick={() => estornarPagamento(modalDetalhe, p)}
                  style={{ padding: "4px 10px", borderRadius: 6, background: "#FEF2F2", color: "#B91C1C", border: "0.5px solid #FCA5A5", cursor: "pointer", fontWeight: 600, fontSize: 11 }}>
                  {estornando === p.id ? "Estornando…" : "↩ Estornar"}</OperationalButton>)}
          </div>)}
          {!(modalDetalhe.pagamentos ?? []).some(p => p.status === "baixado" || Number(p.valor_pago) > 0) && <p style={{ fontSize: 12 }}>Nenhum pagamento registrado.</p>}
          {modalDetalhe.status !== "cancelado" && Number(modalDetalhe.saldo_a_pagar) > 0 && <OperationalButton data-arato-button="primary" style={btnV} onClick={() => abrirBaixa(modalDetalhe)}>Baixar pagamento</OperationalButton>}

          {/* Histórico de Aplicações */}
          <div style={{ fontSize: 11, fontWeight: 600, color: "#111111", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 10 }}>Histórico de Aplicações</div>
          {loadAplic ? (
            <div style={{ color: "var(--text-3)", fontSize: 13, padding: 12 }}>Carregando…</div>
          ) : aplicacoes.length === 0 ? (
            <div style={{ color: "var(--text-3)", fontSize: 13, padding: "12px 0" }}>Nenhuma aplicação registrada.</div>
          ) : (
            <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ background: "var(--bg-card)" }}>
                  {["Data", "Descrição", "NF / Ref.", "Valor Aplicado"].map((h, i) => (
                    <th key={i} style={{ ...thS, textAlign: i === 3 ? "right" : "left" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {aplicacoes.map(apl => (
                  <tr key={apl.id} style={{ borderBottom: "0.5px solid #F0F4F8" }}>
                    <td style={tdS}>{fmtData(apl.data_aplicacao)}</td>
                    <td style={tdS}>{apl.descricao}</td>
                    <td style={{ ...tdS, fontFamily: "monospace", fontSize: 12, color: "var(--text-2)" }}>{apl.nr_nf || "—"}</td>
                    <td style={{ ...tdS, textAlign: "right", fontWeight: 600, color: "#1A5C38" }}>{fmtBRL(apl.valor_aplicado)}</td>
                  </tr>
                ))}
              </tbody>
            </OperationalGrid>
          )}

          {modalDetalhe.observacao && (
            <div style={{ marginTop: 16, background: "var(--bg-page)", borderRadius: 8, padding: "10px 14px", fontSize: 12, color: "var(--text-2)" }}>
              <strong>Obs:</strong> {modalDetalhe.observacao}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
