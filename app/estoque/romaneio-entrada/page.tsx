"use client";
import { hojeLocal } from "../../../lib/data-local";
import { OperationalButton, OperationalFilters, OperationalGrid, OperationalHeading } from "../../../components/OperationalUI";
import SelectField from "../../../components/SelectField";
import InputData from "../../../components/InputData";
import { useState, useEffect, useMemo } from "react";
import TopNav from "../../../components/TopNav";
import BalancaSerial from "../../../components/BalancaSerial";
import TicketBalanca, { type DadosTicket } from "../../../components/TicketBalanca";
import { useAuth } from "../../../components/AuthProvider";
import {
  listarRomaneiosEntradaDaConta, criarRomaneioEntrada, atualizarRomaneioEntrada,
  excluirRomaneioEntrada, confirmarRomaneioEntrada,
  listarDepositos, listarPessoasDaConta, listarAnosSafra, listarTodosCiclos, listarInsumos,
  listarContratosDaConta, listarFazendasDaConta, listarTalhoes, listarProdutoresDaConta,
} from "../../../lib/db";
import { supabase } from "../../../lib/supabase";
import { confirmarAcao } from "../../../components/ConfirmarAcao";
import { estornarRomaneioEntradaNoServidor } from "../../../lib/estoque/estorno-romaneio";
import type { RomaneioEntrada, Deposito, Pessoa, AnoSafra, Ciclo, Insumo, Contrato, Talhao, Produtor, ProdutorIE } from "../../../lib/supabase";

const TODAY = hojeLocal();
const fmt   = (n?: number | null, d = 2) => (n ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtData = (s?: string | null) => s ? s.split("-").reverse().join("/") : "—";

// ── Classificação ────────────────────────────────────────────────────────────
type CommodityClass = { umidade_padrao: number; impureza_padrao: number; avariados_padrao: number; kg_saca: number };
const CLASSE: Record<string, CommodityClass> = {
  soja:    { umidade_padrao: 14.0, impureza_padrao: 1.0, avariados_padrao: 8.0, kg_saca: 60 },
  milho:   { umidade_padrao: 14.5, impureza_padrao: 1.0, avariados_padrao: 6.0, kg_saca: 60 },
  algodao: { umidade_padrao: 12.0, impureza_padrao: 1.5, avariados_padrao: 0.0, kg_saca: 15 },
  trigo:   { umidade_padrao: 13.0, impureza_padrao: 1.0, avariados_padrao: 2.0, kg_saca: 60 },
  sorgo:   { umidade_padrao: 13.0, impureza_padrao: 1.0, avariados_padrao: 6.0, kg_saca: 60 },
};
const getClasse = (nome: string): CommodityClass => {
  const n = (nome ?? "").toLowerCase();
  for (const k of Object.keys(CLASSE)) if (n.includes(k)) return CLASSE[k];
  return CLASSE.soja;
};
const calcDescUmid  = (pl: number, u: number, uPad: number) => u > uPad ? +(pl * (u - uPad) / (100 - uPad)).toFixed(2) : 0;
const calcDescImp   = (pl: number, i: number, iPad: number) => i > iPad ? +(pl * (i - iPad) / 100).toFixed(2)          : 0;
const calcDescAvar  = (pl: number, a: number, aPad: number) => a > aPad ? +(pl * (a - aPad) / 100).toFixed(2)          : 0;

// ── Tipos internos ───────────────────────────────────────────────────────────
type Modo = "proprio" | "terceiro";
type FormRom = {
  fazenda_id: string;
  tipo: Modo; modo_pesagem: "balanca" | "manual"; data: string; placa: string; motorista: string;
  insumo_id: string; ciclo_id: string; talhao_id: string; contrato_id: string;
  peso_bruto: string; tara: string;
  umidade: string; impureza: string;
  ardidos: string; mofados: string; fermentados: string; germinados: string;
  esverdeados: string; quebrados: string; carunchados: string; outros_avariados: string;
  avariados_manual: string; usar_sub: boolean;
  ph: string;
  deposito_id: string;
  ticket_interno: string;
  // para terceiro:
  pessoa_id: string; emitido_por: string; ticket_terceiro: string;
  // fiscal / SPED:
  produtor_id: string; ie_produtor: string; ie_municipio: string;
  obs: string;
};

const FORM_VAZIO: FormRom = {
  fazenda_id: "",
  tipo: "proprio", modo_pesagem: "balanca", data: TODAY, placa: "", motorista: "",
  insumo_id: "", ciclo_id: "", talhao_id: "", contrato_id: "",
  peso_bruto: "", tara: "",
  umidade: "", impureza: "",
  ardidos: "", mofados: "", fermentados: "", germinados: "",
  esverdeados: "", quebrados: "", carunchados: "", outros_avariados: "",
  avariados_manual: "", usar_sub: false,
  ph: "", deposito_id: "", ticket_interno: "",
  pessoa_id: "", emitido_por: "", ticket_terceiro: "",
  produtor_id: "", ie_produtor: "", ie_municipio: "",
  obs: "",
};

// ── Estilos ──────────────────────────────────────────────────────────────────
const inp: React.CSSProperties = { width: "100%", padding: "7px 10px", border: "0.5px solid #CDD5E0", borderRadius: 7, fontSize: 13, outline: "none", boxSizing: "border-box", background: "var(--bg-input)" };
const lbl: React.CSSProperties = { display: "block", fontSize: 11, fontWeight: 600, color: "#444", marginBottom: 4 };
const btnV: React.CSSProperties = { background: "#2A2A2A", color: "#fff", border: "none", borderRadius: 7, padding: "8px 18px", fontSize: 13, fontWeight: 600, cursor: "pointer" };
const btnR: React.CSSProperties = { background: "#F0F4FA", color: "#444", border: "0.5px solid #CDD5E0", borderRadius: 7, padding: "8px 18px", fontSize: 13, cursor: "pointer" };
const btnG: React.CSSProperties = { background: "#16A34A", color: "#fff", border: "none", borderRadius: 7, padding: "8px 18px", fontSize: 13, fontWeight: 600, cursor: "pointer" };

// ── Modal overlay ─────────────────────────────────────────────────────────────
function Modal({ titulo, onClose, children, width = 800 }: { titulo: string; onClose: () => void; children: React.ReactNode; width?: number }) {
  return (
    <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.4)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: 24 }}>
      <div data-arato-dialog="form" style={{ background: "var(--bg-card)", borderRadius: 14, width: "100%", maxWidth: width, maxHeight: "90vh", display: "flex", flexDirection: "column" }}>
        <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ padding: "16px 20px", borderBottom: "0.5px solid var(--border-row)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontWeight: 700, fontSize: 15, color: "var(--text-1)" }}>{titulo}</span>
          <OperationalButton data-arato-button="icon" onClick={onClose} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "var(--text-3)", lineHeight: 1 }}>×</OperationalButton>
        </div>
        <div data-arato-dialog-body="true" style={{ padding: 20, overflowY: "auto" }}>{children}</div>
      </div>
    </div>
  );
}

// ── Componente principal ─────────────────────────────────────────────────────
export default function RomaneioEntradaPage() {
  const { fazendaId, fazendaIds, contaId } = useAuth();

  // Fazendas da conta — para o seletor explícito no formulário de romaneio novo
  const [fazendas, setFazendas] = useState<{ id: string; nome: string }[]>([]);
  useEffect(() => {
    if (!fazendaId && !contaId) return;
    listarFazendasDaConta(contaId, fazendaId)
      .then(fzs => setFazendas(fzs.map(f => ({ id: f.id!, nome: f.nome }))))
      .catch(() => {});
  }, [fazendaId, contaId]);

  const [romaneios,  setRomaneios]  = useState<RomaneioEntrada[]>([]);
  const [depositos,  setDepositos]  = useState<Deposito[]>([]);
  const [pessoas,    setPessoas]    = useState<Pessoa[]>([]);
  const [produtores, setProdutores] = useState<Produtor[]>([]);
  const [iesModal,   setIesModal]   = useState<ProdutorIE[]>([]);
  const [anos,       setAnos]       = useState<AnoSafra[]>([]);
  const [ciclos,     setCiclos]     = useState<Ciclo[]>([]);
  const [talhoes,    setTalhoes]    = useState<Talhao[]>([]);
  const [insumos,    setInsumos]    = useState<Insumo[]>([]);
  const [contratos,  setContratos]  = useState<Contrato[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [salvando,   setSalvando]   = useState(false);

  // Filtros lista
  const [fTipo,    setFTipo]    = useState<"" | "proprio" | "terceiro">("");
  const [fStatus,  setFStatus]  = useState<"" | "rascunho" | "em_pesagem" | "confirmado">("");
  const [fDe,      setFDe]      = useState("");
  const [fAte,     setFAte]     = useState("");
  const [fBusca,   setFBusca]   = useState("");

  // Modal
  const [modal,    setModal]    = useState(false);
  const [editRom,  setEditRom]  = useState<RomaneioEntrada | null>(null);
  const [form,     setForm]     = useState<FormRom>(FORM_VAZIO);

  // Ticket de balança
  const [ticketDados, setTicketDados] = useState<DadosTicket | null>(null);
  const [anoSel,   setAnoSel]   = useState("");

  useEffect(() => {
    if (!fazendaId) return;
    const fid = fazendaId;
    Promise.all([
      listarRomaneiosEntradaDaConta(fid),
      // Depósitos de todas as fazendas do cliente (não só da fazenda ativa do usuário)
      listarDepositos(fazendaIds?.length ? fazendaIds : fid),
      listarPessoasDaConta(fid),
      listarAnosSafra(fid),
      listarTodosCiclos(fazendaIds?.length ? fazendaIds : fid),
      listarInsumos(fazendaIds?.length ? fazendaIds : fid),
      listarContratosDaConta(contaId ?? "", fid, fazendaIds?.length ? fazendaIds : undefined),
      listarTalhoes(fazendaIds?.length ? fazendaIds : fid),
      listarProdutoresDaConta(contaId ?? "", fid),
    ]).then(([r, d, p, a, c, i, ct, t, prods]) => {
      setRomaneios(r);
      setDepositos(d.filter(x => x.ativo));
      setPessoas(p);
      setAnos(a);
      setCiclos(c);
      setInsumos(i.filter(x => x.categoria === "produto_agricola"));
      setContratos(ct);
      setTalhoes(t);
      setProdutores(prods);
    }).catch(console.error).finally(() => setLoading(false));
  }, [fazendaId, contaId, fazendaIds]);

  // Ciclos filtrados pelo ano selecionado no modal
  // Ciclos da conta inteira (para os nomes na lista); no modal, só os da fazenda do romaneio
  const fazRomaneio = form.fazenda_id || fazendaId || "";
  const ciclosFiltro = useMemo(() =>
    ciclos.filter(c => (!anoSel || c.ano_safra_id === anoSel) && (!fazRomaneio || !c.fazenda_id || c.fazenda_id === fazRomaneio)),
  [ciclos, anoSel, fazRomaneio]);

  // ── Cálculo classificação ────────────────────────────────────────────────
  const calc = useMemo(() => {
    const bruto = parseFloat(form.peso_bruto) || 0;
    const tara  = parseFloat(form.tara) || 0;
    const pl    = Math.max(0, bruto - tara);
    const insumoNome = insumos.find(i => i.id === form.insumo_id)?.nome ?? "soja";
    const cls   = getClasse(insumoNome);

    const pArd = parseFloat(form.ardidos)          || 0;
    const pMof = parseFloat(form.mofados)          || 0;
    const pFer = parseFloat(form.fermentados)      || 0;
    const pGer = parseFloat(form.germinados)       || 0;
    const pEsv = parseFloat(form.esverdeados)      || 0;
    const pQue = parseFloat(form.quebrados)        || 0;
    const pCar = parseFloat(form.carunchados)      || 0;
    const pOut = parseFloat(form.outros_avariados) || 0;
    const temSub = form.usar_sub && (pArd + pMof + pFer + pGer + pEsv + pQue + pCar + pOut) > 0;
    const avar  = temSub
      ? +(pArd + pMof + pFer + pGer + pEsv + pQue + pCar + pOut).toFixed(2)
      : (parseFloat(form.avariados_manual) || 0);
    const umid  = parseFloat(form.umidade)  || 0;
    const imp   = parseFloat(form.impureza) || 0;

    const dUmid = calcDescUmid(pl, umid, cls.umidade_padrao);
    const dImp  = calcDescImp(pl,  imp,  cls.impureza_padrao);
    const dAvar = calcDescAvar(pl, avar, cls.avariados_padrao);
    const class_ = Math.max(0, pl - dUmid - dImp - dAvar);
    const sacas  = +(class_ / cls.kg_saca).toFixed(3);

    return { pl, cls, umid, imp, avar, dUmid, dImp, dAvar, class_, sacas, temSub,
             pArd, pMof, pFer, pGer, pEsv, pQue, pCar, pOut };
  }, [form, insumos]);

  // ── Abrir modal ──────────────────────────────────────────────────────────
  const abrirNovo = () => {
    setEditRom(null);
    setAnoSel("");
    setForm(FORM_VAZIO);
    setModal(true);
  };
  const abrirEditar = (r: RomaneioEntrada) => {
    setEditRom(r);
    const ciclo = ciclos.find(c => c.id === r.ciclo_id);
    setAnoSel(ciclo?.ano_safra_id ?? "");
    setForm({
      fazenda_id: r.fazenda_id ?? "",
      tipo: r.tipo, modo_pesagem: (r as RomaneioEntrada & { modo_pesagem?: string }).modo_pesagem === "manual" ? "manual" : "balanca",
      data: r.data, placa: r.placa ?? "", motorista: r.motorista ?? "",
      insumo_id: r.insumo_id ?? "", ciclo_id: r.ciclo_id ?? "", talhao_id: (r as RomaneioEntrada & { talhao_id?: string }).talhao_id ?? "", contrato_id: r.contrato_id ?? "",
      peso_bruto: String(r.peso_bruto_kg ?? ""), tara: String(r.tara_kg ?? ""),
      umidade: String(r.umidade_pct ?? ""), impureza: String(r.impureza_pct ?? ""),
      ardidos: String(r.ardidos_pct ?? ""), mofados: String(r.mofados_pct ?? ""),
      fermentados: String(r.fermentados_pct ?? ""), germinados: String(r.germinados_pct ?? ""),
      esverdeados: String(r.esverdeados_pct ?? ""), quebrados: String(r.quebrados_pct ?? ""),
      carunchados: String(r.carunchados_pct ?? ""), outros_avariados: String(r.outros_avariados_pct ?? ""),
      avariados_manual: String(r.avariados_pct ?? ""), usar_sub: !!(r.ardidos_pct || r.mofados_pct),
      ph: String(r.ph_hl ?? ""),
      deposito_id: r.deposito_id ?? "", ticket_interno: r.ticket_numero ?? "",
      pessoa_id: r.pessoa_id ?? "", emitido_por: r.emitido_por ?? "",
      ticket_terceiro: r.ticket_terceiro ?? "",
      produtor_id: r.produtor_id ?? "", ie_produtor: r.ie_produtor ?? "",
      ie_municipio: (r as RomaneioEntrada & { ie_municipio?: string }).ie_municipio ?? "",
      obs: r.obs ?? "",
    });
    // carregar IEs se há produtor vinculado
    if (r.produtor_id) {
      supabase.from("produtor_inscricoes_estaduais").select("*").eq("produtor_id", r.produtor_id).eq("ativa", true)
        .then(({ data }) => setIesModal(data ?? []));
    } else {
      setIesModal([]);
    }
    setModal(true);
  };

  // ── Salvar ───────────────────────────────────────────────────────────────
  // Extrai a mensagem de erros do Supabase (PostgrestError é objeto simples, não Error —
// String(e) virava "[object Object]" no alert, escondendo a causa real).
function mensagemErro(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === "object" && "message" in e) return String((e as { message: unknown }).message);
  return String(e);
}

const salvar = async (confirmar = false) => {
    if (!fazendaId) return;
    if (!form.peso_bruto || parseFloat(form.peso_bruto) <= 0) { alert("Informe o peso bruto."); return; }
    if (confirmar && !form.insumo_id) { alert("Selecione o produto (grão) do romaneio — sem ele a entrada no estoque não é gerada."); return; }
    if (confirmar && !form.deposito_id) { alert("Selecione o depósito de destino."); return; }
    setSalvando(true);
    try {
      const { pl, cls, umid, imp, avar, dUmid, dImp, dAvar, class_, sacas,
              temSub, pArd, pMof, pFer, pGer, pEsv, pQue, pCar, pOut } = calc;
      const temClassif = umid > 0 || imp > 0 || avar > 0;
      const insumoNome = insumos.find(i => i.id === form.insumo_id)?.nome ?? undefined;

      const fidRom = form.fazenda_id || fazendaId!;
      const payload: Omit<RomaneioEntrada, "id" | "created_at" | "peso_liquido_kg"> & { talhao_id?: string | null; modo_pesagem?: string } = {
        fazenda_id:           fidRom,
        tipo:                 form.tipo,
        modo_pesagem:         form.modo_pesagem,
        talhao_id:            form.talhao_id || null,
        data:                 form.data,
        placa:                form.placa.toUpperCase() || null,
        motorista:            form.motorista || null,
        ticket_numero:        form.ticket_interno || null,
        insumo_id:            form.insumo_id || null,
        produto_nome:         insumoNome ?? null,
        ciclo_id:             form.ciclo_id || null,
        contrato_id:          form.contrato_id || null,
        peso_bruto_kg:        parseFloat(form.peso_bruto) || 0,
        tara_kg:              parseFloat(form.tara) || 0,
        umidade_pct:          umid || null,
        umidade_padrao_pct:   temClassif ? cls.umidade_padrao : null,
        desconto_umidade_kg:  dUmid || null,
        impureza_pct:         imp || null,
        impureza_padrao_pct:  temClassif ? cls.impureza_padrao : null,
        desconto_impureza_kg: dImp || null,
        avariados_pct:        avar || null,
        avariados_padrao_pct: temClassif ? cls.avariados_padrao : null,
        desconto_avariados_kg: dAvar || null,
        ardidos_pct:          temSub ? pArd || null : null,
        mofados_pct:          temSub ? pMof || null : null,
        fermentados_pct:      temSub ? pFer || null : null,
        germinados_pct:       temSub ? pGer || null : null,
        esverdeados_pct:      temSub ? pEsv || null : null,
        quebrados_pct:        temSub ? pQue || null : null,
        carunchados_pct:      temSub ? pCar || null : null,
        outros_avariados_pct: temSub ? pOut || null : null,
        ph_hl:                parseFloat(form.ph) || null,
        peso_classificado_kg: class_,
        sacas,
        deposito_id:          form.deposito_id || null,
        pessoa_id:            form.tipo === "terceiro" ? form.pessoa_id || null : null,
        emitido_por:          form.tipo === "terceiro" ? form.emitido_por || null : null,
        ticket_terceiro:      form.tipo === "terceiro" ? form.ticket_terceiro || null : null,
        produtor_id:          form.produtor_id || null,
        ie_produtor:          form.ie_produtor || null,
        ie_municipio:         form.ie_municipio || null,
        obs:                  form.obs || null,
        status:               confirmar ? "confirmado" : "rascunho",
        entrada_estoque:      false,
      };

      let rom: RomaneioEntrada;
      if (editRom) {
        await atualizarRomaneioEntrada(editRom.id, payload);
        rom = { ...editRom, ...payload };
      } else {
        rom = await criarRomaneioEntrada(payload);
      }

      if (confirmar && !rom.entrada_estoque) {
        await confirmarRomaneioEntrada(rom, fidRom);
        rom = { ...rom, status: "confirmado", entrada_estoque: true };
      }

      setRomaneios(prev => editRom
        ? prev.map(r => r.id === editRom.id ? rom : r)
        : [rom, ...prev]
      );
      setModal(false);
    } catch (e) {
      alert("Erro ao salvar o romaneio: " + mensagemErro(e));
    } finally {
      setSalvando(false);
    }
  };

  // ── Confirmar rascunho existente ─────────────────────────────────────────
  const confirmarExistente = async (r: RomaneioEntrada) => {
    if (!fazendaId) return;
    if (!r.insumo_id) { alert("Edite o romaneio e selecione o produto (grão) antes de confirmar — sem ele a entrada no estoque não é gerada."); return; }
    if (!r.deposito_id) { alert("Edite o romaneio e selecione o depósito de destino antes de confirmar."); return; }
    if (!confirm(`Confirmar romaneio ${r.ticket_numero ?? r.id.slice(0, 8)}? Isso gerará entrada no estoque.`)) return;
    try {
      await confirmarRomaneioEntrada(r, fazendaId);
      setRomaneios(prev => prev.map(x => x.id === r.id ? { ...x, status: "confirmado", entrada_estoque: true } : x));
    } catch (e) {
      alert("Erro ao salvar o romaneio: " + mensagemErro(e));
    }
  };

  // ── Estornar romaneio confirmado: tira a entrada do estoque e devolve o romaneio para edição ──
  const [estornando, setEstornando] = useState(false);
  const estornarConfirmado = async (r: RomaneioEntrada) => {
    const sc = r.sacas ?? ((r.peso_bruto_kg ?? 0) - (r.tara_kg ?? 0)) / 60;
    if (!(await confirmarAcao({
      titulo: "Estornar romaneio",
      mensagem: `A entrada de ${fmt(sc, 2)} sc no estoque será desfeita e o romaneio ${r.ticket_numero ?? ""} volta para ${r.colheita_id ? "Em Pesagem" : "rascunho"}, para corrigir ou excluir.`,
      perigo: true,
      textoConfirmar: "Estornar",
    }))) return;
    setEstornando(true);
    try {
      const res = await estornarRomaneioEntradaNoServidor(r.id, mensagem => confirmarAcao({ titulo: "Saldo ficará negativo", mensagem, perigo: true, textoConfirmar: "Estornar mesmo assim" }));
      if (!res.ok) { if (!res.cancelado) alert("Não foi possível estornar: " + res.error); return; }
      const atualizado: RomaneioEntrada = { ...r, status: res.status, entrada_estoque: false };
      setRomaneios(prev => prev.map(x => x.id === r.id ? atualizado : x));
      setEditRom(atualizado);
    } finally { setEstornando(false); }
  };

  // ── Filtros lista ────────────────────────────────────────────────────────
  const filtrados = useMemo(() => romaneios.filter(r => {
    if (fTipo   && r.tipo !== fTipo)     return false;
    if (fStatus && r.status !== fStatus) return false;
    if (fDe     && r.data < fDe)         return false;
    if (fAte    && r.data > fAte)         return false;
    if (fBusca) {
      const b = fBusca.toLowerCase();
      const match = (r.produto_nome ?? "").toLowerCase().includes(b)
        || (r.placa ?? "").toLowerCase().includes(b)
        || (r.motorista ?? "").toLowerCase().includes(b)
        || (r.ticket_numero ?? "").toLowerCase().includes(b)
        || (r.ticket_terceiro ?? "").toLowerCase().includes(b)
        || (r.emitido_por ?? "").toLowerCase().includes(b);
      if (!match) return false;
    }
    return true;
  }), [romaneios, fTipo, fStatus, fDe, fAte, fBusca]);

  // ── KPIs ────────────────────────────────────────────────────────────────
  const sacasTotal    = filtrados.reduce((s, r) => s + (r.sacas ?? 0), 0);
  const pesoTotal     = filtrados.reduce((s, r) => s + (r.peso_classificado_kg ?? r.peso_bruto_kg - r.tara_kg), 0);
  const qRascunho     = filtrados.filter(r => r.status === "rascunho" || r.status === "em_pesagem").length;
  const qConfirmado   = filtrados.filter(r => r.status === "confirmado").length;

  // ── Render ───────────────────────────────────────────────────────────────
  const deposArmazem   = depositos.filter(d => d.tipo === "armazem_fazenda");
  const deposTerceiros = depositos.filter(d => d.tipo === "armazem_terceiro" || d.tipo === "terceiro");

  if (loading) return (<><TopNav /><div style={{ padding: 40, textAlign: "center", color: "var(--text-2)" }}>Carregando…</div></>);

  return (
    <>
    <TopNav />
    <div style={{ padding: "24px 28px", background: "var(--bg-page)", minHeight: "100vh" }}>

      {/* Header */}
      <OperationalHeading data-arato-page-heading="true" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 }}>
        <div>
          <h1 data-arato-h1="true" style={{ fontSize: 20, fontWeight: 700, color: "var(--text-1)", margin: 0 }}>Romaneio de Entrada</h1>
        </div>
        <OperationalButton data-arato-button="primary" style={btnV} onClick={abrirNovo}>+ Novo Romaneio</OperationalButton>
      </OperationalHeading>

      {/* KPI cards */}
      <div data-arato-kpis="true" style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12, marginBottom: 20 }}>
        {[
          { label: "Romaneios",      value: String(filtrados.length),           color: "#2A2A2A", bg: "#EBF3FF" },
          { label: "Sacas (filtro)", value: fmt(sacasTotal, 0) + " sc",          color: "#16A34A", bg: "#ECFDF5" },
          { label: "Peso Classif.", value: fmt(pesoTotal / 1000, 1) + " t",      color: "#7C3AED", bg: "#F5F3FF" },
          { label: "Em Rascunho",   value: String(qRascunho) + " / " + String(qConfirmado) + " conf.", color: "#C9921B", bg: "#FBF3E0" },
        ].map(k => (
          <div data-arato-statistic="display" key={k.label} style={{ background: "var(--bg-card)", borderRadius: 10, padding: "14px 16px", border: `0.5px solid ${k.bg === "#fff" ? "var(--border)" : k.bg}` }}>
            <div style={{ fontSize: 11, color: "#666", marginBottom: 4 }}>{k.label}</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: k.color }}>{k.value}</div>
          </div>
        ))}
      </div>

      {/* Filtros */}
      <OperationalFilters data-arato-panel="true" data-arato-filters="true" style={{ background: "var(--bg-card)", borderRadius: 10, border: "0.5px solid var(--border)", padding: "12px 16px", marginBottom: 16, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <input style={{ ...inp, width: 180 }} placeholder="Buscar placa, ticket, produto…" value={fBusca} onChange={e => setFBusca(e.target.value)} />
        <SelectField style={{ ...inp, width: 160 }} value={fTipo} onChange={e => setFTipo(e.target.value as typeof fTipo)}>
          <option value="">Todos os tipos</option>
          <option value="proprio">Pesagem Própria</option>
          <option value="terceiro">Romaneio Terceiro</option>
        </SelectField>
        <SelectField style={{ ...inp, width: 150 }} value={fStatus} onChange={e => setFStatus(e.target.value as typeof fStatus)}>
          <option value="">Todos os status</option>
          <option value="rascunho">Rascunho</option>
          <option value="em_pesagem">Em Pesagem</option>
          <option value="confirmado">Confirmado</option>
        </SelectField>
        <InputData type="date" style={{ ...inp, width: 150 }} value={fDe}  onChange={e => setFDe(e.target.value)}  placeholder="De" />
        <InputData type="date" style={{ ...inp, width: 150 }} value={fAte} onChange={e => setFAte(e.target.value)} placeholder="Até" />
        {(fBusca || fTipo || fStatus || fDe || fAte) && (
          <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => { setFBusca(""); setFTipo(""); setFStatus(""); setFDe(""); setFAte(""); }}>Limpar</OperationalButton>
        )}
        <span style={{ marginLeft: "auto", fontSize: 12, color: "#666" }}>{filtrados.length} registro{filtrados.length !== 1 ? "s" : ""}</span>
      </OperationalFilters>

      {/* Tabela */}
      <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border)", overflow: "hidden" }}>
        <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ background: "#F3F6FB" }}>
              {["Ticket / Data", "Tipo", "Produto / Ciclo", "Origem / Emissor", "Placa", "Peso Líq.", "Sacas", "Status", ""].map(h => (
                <th key={h} style={{ padding: "10px 12px", textAlign: "left", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border)", whiteSpace: "nowrap" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtrados.length === 0 ? (
              <tr><td colSpan={9} style={{ padding: 32, textAlign: "center", color: "var(--text-3)", fontSize: 13 }}>
                Nenhum romaneio encontrado para os filtros selecionados.
              </td></tr>
            ) : filtrados.map((r, ri) => {
              const cicloNome = ciclos.find(c => c.id === r.ciclo_id)?.descricao;
              const deposNome = depositos.find(d => d.id === r.deposito_id)?.nome;
              const pessNome  = pessoas.find(p => p.id === r.pessoa_id)?.nome;
              const pl = (r.peso_bruto_kg ?? 0) - (r.tara_kg ?? 0);
              return (
                <tr key={r.id} style={{ borderBottom: ri < filtrados.length - 1 ? "0.5px solid #EEF1F7" : "none" }}>
                  <td style={{ padding: "9px 12px" }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-1)" }}>
                      {r.ticket_numero ?? <span style={{ color: "var(--text-muted)" }}>s/nº</span>}
                      {r.ticket_terceiro && <span style={{ fontSize: 10, color: "var(--text-2)", display: "block" }}>Terceiro: {r.ticket_terceiro}</span>}
                    </div>
                    <div style={{ fontSize: 11, color: "#666" }}>{fmtData(r.data)}</div>
                  </td>
                  <td style={{ padding: "9px 12px" }}>
                    <span style={{ fontSize: 10, padding: "2px 7px", borderRadius: 6, fontWeight: 600,
                      background: r.tipo === "proprio" ? "#EBF3FF" : "#F5F3FF",
                      color:      r.tipo === "proprio" ? "#2A2A2A" : "#7C3AED" }}>
                      {r.tipo === "proprio" ? "Própria" : "Terceiro"}
                    </span>
                  </td>
                  <td style={{ padding: "9px 12px" }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-1)" }}>{r.produto_nome ?? "—"}</div>
                    {cicloNome && <div style={{ fontSize: 10, color: "var(--text-2)" }}>{cicloNome}</div>}
                  </td>
                  <td style={{ padding: "9px 12px", fontSize: 12, color: "#444" }}>
                    {r.tipo === "proprio"
                      ? (deposNome ?? "—")
                      : (r.emitido_por ?? pessNome ?? "—")}
                  </td>
                  <td style={{ padding: "9px 12px", fontSize: 12, color: "#444" }}>{r.placa ?? "—"}</td>
                  <td style={{ padding: "9px 12px", fontSize: 12, color: "var(--text-1)", fontWeight: 600, textAlign: "right" }}>
                    {fmt(r.peso_classificado_kg ?? pl, 0)} kg
                    {r.peso_classificado_kg && r.peso_classificado_kg < pl - 1 && (
                      <div style={{ fontSize: 10, color: "#E24B4A" }}>−{fmt(pl - r.peso_classificado_kg, 0)} desc.</div>
                    )}
                  </td>
                  <td style={{ padding: "9px 12px", fontSize: 13, fontWeight: 700, color: "#16A34A", textAlign: "right" }}>
                    {fmt(r.sacas ?? pl / 60, 3)} sc
                  </td>
                  <td style={{ padding: "9px 12px" }}>
                    <span style={{ fontSize: 10, padding: "2px 8px", borderRadius: 6, fontWeight: 600,
                      background: r.status === "confirmado" ? "#ECFDF5" : r.status === "em_pesagem" ? "#FBF3E0" : "#F3F4F6",
                      color:      r.status === "confirmado" ? "#16A34A" : r.status === "em_pesagem" ? "#C9921B" : "#6B7280" }}>
                      {r.status === "confirmado" ? "Confirmado" : r.status === "em_pesagem" ? "Em Pesagem" : "Rascunho"}
                    </span>
                  </td>
                  <td style={{ padding: "9px 12px" }}>
                    <div style={{ display: "flex", gap: 4 }}>
                      <OperationalButton data-arato-button="secondary" style={{ ...btnR, padding: "4px 10px", fontSize: 11 }} onClick={() => abrirEditar(r)}>Abrir</OperationalButton>
                      {r.status === "rascunho" && (
                        <OperationalButton data-arato-button="primary" style={{ ...btnG, padding: "4px 10px", fontSize: 11 }} onClick={() => confirmarExistente(r)}>Confirmar</OperationalButton>
                      )}
                      <OperationalButton data-arato-button="secondary"
                        style={{ background: "var(--bg-page)", color: "#111111", border: "0.5px solid #CDD5E0", borderRadius: 6, padding: "4px 8px", fontSize: 11, cursor: "pointer" }}
                        title="Imprimir ticket de balança"
                        onClick={() => {
                          const pl = (r.peso_bruto_kg ?? 0) - (r.tara_kg ?? 0);
                          const insumoNome = insumos.find(i => i.id === r.insumo_id)?.nome;
                          const cicloDesc  = ciclos.find(c => c.id === r.ciclo_id)?.descricao;
                          const talhaoNome = talhoes.find(t => t.id === r.talhao_id)?.nome;
                          setTicketDados({
                            tipo: "entrada",
                            numero: r.ticket_numero ?? r.ticket_terceiro ?? undefined,
                            data: r.data,
                            produto: insumoNome,
                            safra: cicloDesc,
                            talhao: talhaoNome,
                            placa: r.placa ?? undefined,
                            motorista: r.motorista ?? undefined,
                            pesoBrutoKg: r.peso_bruto_kg ?? 0,
                            taraKg: r.tara_kg ?? 0,
                            pesoLiquidoKg: pl,
                            umidadePct: r.umidade_pct ?? undefined,
                            umidadePadraoPct: insumoNome ? getClasse(insumoNome).umidade_padrao : 14,
                            descontoUmidadeKg: r.desconto_umidade_kg ?? undefined,
                            impurezaPct: r.impureza_pct ?? undefined,
                            impurezaPadraoPct: insumoNome ? getClasse(insumoNome).impureza_padrao : 1,
                            descontoImpurezaKg: r.desconto_impureza_kg ?? undefined,
                            avar: r.avariados_pct ?? undefined,
                            descontoAvarKg: r.desconto_avariados_kg ?? undefined,
                            pesoClassificadoKg: r.peso_classificado_kg ?? undefined,
                            sacas: r.sacas ?? (pl / 60),
                            kgSaca: insumoNome ? getClasse(insumoNome).kg_saca : 60,
                          });
                        }}
                      >🎫</OperationalButton>
                      {r.status !== "confirmado" && !r.entrada_estoque && (
                        <OperationalButton data-arato-button="danger"
                          style={{ background: "#FEF2F2", color: "#E24B4A", border: "0.5px solid #FECACA", borderRadius: 6, padding: "4px 8px", fontSize: 11, cursor: "pointer" }}
                          onClick={() => { if (confirm("Excluir?")) excluirRomaneioEntrada(r.id).then(() => setRomaneios(p => p.filter(x => x.id !== r.id))); }}
                        >✕</OperationalButton>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </OperationalGrid>
      </div>

      {/* ── Modal Novo / Editar ─────────────────────────────────────────────── */}
      {modal && (
        <Modal titulo={editRom ? "Editar Romaneio de Entrada" : "Novo Romaneio de Entrada"} onClose={() => setModal(false)} width={860}>

          {/* Fazenda */}
          {fazendas.length > 1 && (
            <div style={{ marginBottom: 12 }}>
              <label data-arato-label="true" style={{ fontSize: 11, fontWeight: 600, color: "var(--text-2)", display: "block", marginBottom: 4 }}>Fazenda *</label>
              <SelectField
                disabled={editRom?.status === "confirmado"}
                value={form.fazenda_id || fazendaId || ""}
                onChange={e => setForm(p => ({ ...p, fazenda_id: e.target.value }))}
                style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: "0.5px solid #CDD5E0", fontSize: 13, background: "var(--bg-card)" }}
              >
                {fazendas.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}
              </SelectField>
            </div>
          )}

          {/* Toggle tipo */}
          <div style={{ display: "flex", gap: 0, marginBottom: 12, border: "0.5px solid #CDD5E0", borderRadius: 8, overflow: "hidden" }}>
            {([["proprio", "Pesagem por Balança", "#2A2A2A"], ["terceiro", "Romaneio de Terceiro", "#7C3AED"]] as const).map(([v, l, c]) => (
              <OperationalButton data-arato-button="toggle" key={v} disabled={editRom?.status === "confirmado"} onClick={() => setForm(p => ({ ...p, tipo: v }))} style={{
                flex: 1, padding: "10px 0", border: "none", cursor: "pointer", fontSize: 13, fontWeight: 700,
                background: form.tipo === v ? c : "var(--bg-card)",
                color:      form.tipo === v ? "#fff" : "var(--text-2)",
                transition: "background .15s",
              }}>{l}</OperationalButton>
            ))}
          </div>

          {/* Sub-toggle balança/manual (só para próprio) */}
          {form.tipo === "proprio" && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
              <span style={{ fontSize: 11, color: "var(--text-2)", fontWeight: 600, minWidth: 80 }}>Modo:</span>
              {([["balanca", "⚖ Balança Física"], ["manual", "✎ Entrada Manual"]] as const).map(([v, l]) => (
                <OperationalButton data-arato-button="toggle" key={v} disabled={editRom?.status === "confirmado"} onClick={() => setForm(p => ({ ...p, modo_pesagem: v }))} style={{
                  padding: "4px 14px", borderRadius: 20, fontSize: 12, fontWeight: 600, cursor: "pointer", border: "0.5px solid",
                  background: form.modo_pesagem === v ? "#EBF3FF" : "var(--bg-card)",
                  color:      form.modo_pesagem === v ? "#2A2A2A" : "#777",
                  borderColor: form.modo_pesagem === v ? "#2A2A2A" : "#CDD5E0",
                }}>{l}</OperationalButton>
              ))}
              {form.modo_pesagem === "balanca" && (
                <span style={{ fontSize: 11, color: "#444444" }}>Informe os pesos lidos na balança (bruto e tara)</span>
              )}
            </div>
          )}

          {/* Info contextual */}
          {form.tipo === "proprio" ? (
            <div style={{ background: "#EBF3FF", borderRadius: 8, padding: "8px 14px", fontSize: 12, color: "#0D0D0D", marginBottom: 18 }}>
              <strong>Pesagem por Balança</strong> — pese o caminhão carregado (bruto) e o caminhão vazio (tara). O peso líquido e as sacas são calculados automaticamente.
            </div>
          ) : (
            <div style={{ background: "#F5F3FF", borderRadius: 8, padding: "8px 14px", fontSize: 12, color: "#4C1D95", marginBottom: 18 }}>
              <strong>Romaneio de Terceiro</strong> — o comprador/armazém emitiu o ticket. Registre os dados do documento recebido. O grão ainda é seu — aparece na posição de estoque em terceiros.
            </div>
          )}

          {/* Dados básicos */}
          <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, marginBottom: 16 }}>
            <div>
              <label data-arato-label="true" style={lbl}>Data *</label>
              <InputData style={inp} type="date" value={form.data} onChange={e => setForm(p => ({ ...p, data: e.target.value }))} disabled={editRom?.status === "confirmado"} />
            </div>
            <div>
              <label data-arato-label="true" style={lbl}>{form.tipo === "proprio" && form.modo_pesagem === "balanca" ? "Nº Ticket da Balança" : "Ticket Interno"}</label>
              <input style={inp} placeholder={form.modo_pesagem === "balanca" ? "Ex: 0042 (nº impresso pela balança)" : "Ex: 001"} value={form.ticket_interno} onChange={e => setForm(p => ({ ...p, ticket_interno: e.target.value }))} disabled={editRom?.status === "confirmado"} />
            </div>
            {form.tipo === "terceiro" && (
              <div>
                <label data-arato-label="true" style={lbl}>Ticket do Terceiro</label>
                <input style={inp} placeholder="Nº do ticket/romaneio deles" value={form.ticket_terceiro} onChange={e => setForm(p => ({ ...p, ticket_terceiro: e.target.value }))} disabled={editRom?.status === "confirmado"} />
              </div>
            )}
          </div>

          {/* Emissor + Depósito de Armazém (apenas terceiro) */}
          {form.tipo === "terceiro" && (
            <div data-arato-panel="true" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 16, padding: "12px 14px", background: "#F5F3FF", borderRadius: 8, border: "0.5px solid #DDD6FE" }}>
              <div>
                <label data-arato-label="true" style={lbl}>Emitido por (empresa) *</label>
                <SelectField style={inp} value={form.pessoa_id} disabled={editRom?.status === "confirmado"}
                  onChange={e => {
                    const pid = e.target.value;
                    const pessoa = pessoas.find(p => p.id === pid);
                    const deposFiltrado = deposTerceiros.filter(d => d.pessoa_id === pid);
                    const depVinc = deposFiltrado[0];
                    setForm(p => ({
                      ...p,
                      pessoa_id: pid,
                      emitido_por: pessoa?.nome ?? p.emitido_por,
                      deposito_id: depVinc ? depVinc.id : "",
                    }));
                  }}>
                  <option value="">— selecione —</option>
                  {pessoas.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
                </SelectField>
              </div>
              <div>
                <label data-arato-label="true" style={lbl}>Depósito de Armazém *</label>
                <SelectField style={inp} value={form.deposito_id} onChange={e => setForm(p => ({ ...p, deposito_id: e.target.value }))} disabled={editRom?.status === "confirmado"}>
                  <option value="">— selecione o armazém —</option>
                  {(form.pessoa_id
                    ? deposTerceiros.filter(d => d.pessoa_id === form.pessoa_id)
                    : deposTerceiros
                  ).map(d => <option key={d.id} value={d.id}>{d.nome}</option>)}
                </SelectField>
                {form.pessoa_id && deposTerceiros.filter(d => d.pessoa_id === form.pessoa_id).length === 0 && (
                  <div style={{ fontSize: 11, color: "#7C3AED", marginTop: 4 }}>
                    Nenhum depósito vinculado a esta pessoa. Vá em Cadastros → Pessoas e marque "Criar depósito de armazém vinculado".
                  </div>
                )}
                {!form.pessoa_id && deposTerceiros.length === 0 && (
                  <div style={{ fontSize: 11, color: "#7C3AED", marginTop: 4 }}>
                    Nenhum depósito de terceiro cadastrado.
                  </div>
                )}
                <div style={{ fontSize: 11, color: "#666", marginTop: 4 }}>
                  O grão ainda é seu, mas ficará registrado neste armazém. Aparecerá na posição de estoque em terceiros.
                </div>
              </div>
            </div>
          )}

          {/* Produto, Ciclo e Talhão */}
          <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 12, marginBottom: 16 }}>
            <div>
              <label data-arato-label="true" style={lbl}>Produto</label>
              <SelectField style={inp} value={form.insumo_id} onChange={e => setForm(p => ({ ...p, insumo_id: e.target.value }))} disabled={editRom?.status === "confirmado"}>
                <option value="">— selecione —</option>
                {insumos.filter(i => !i.fazenda_id || i.fazenda_id === (form.fazenda_id || fazendaId)).map(i => <option key={i.id} value={i.id}>{i.nome}</option>)}
              </SelectField>
            </div>
            <div>
              <label data-arato-label="true" style={lbl}>Ano Safra</label>
              <SelectField style={inp} value={anoSel} onChange={e => { setAnoSel(e.target.value); setForm(p => ({ ...p, ciclo_id: "", talhao_id: "" })); }} disabled={editRom?.status === "confirmado"}>
                <option value="">— selecione —</option>
                {anos.map(a => <option key={a.id} value={a.id}>{a.descricao}</option>)}
              </SelectField>
            </div>
            <div>
              <label data-arato-label="true" style={lbl}>Ciclo / Empreendimento</label>
              <SelectField style={inp} value={form.ciclo_id} onChange={e => setForm(p => ({ ...p, ciclo_id: e.target.value, talhao_id: "" }))} disabled={editRom?.status === "confirmado" || !anoSel}>
                <option value="">— selecione —</option>
                {ciclosFiltro.map(c => <option key={c.id} value={c.id}>{c.descricao}</option>)}
              </SelectField>
            </div>
            <div>
              <label data-arato-label="true" style={lbl}>Talhão <span style={{ fontWeight: 400, color: "var(--text-3)" }}>(produtividade)</span></label>
              <SelectField style={inp} value={form.talhao_id} onChange={e => setForm(p => ({ ...p, talhao_id: e.target.value }))} disabled={editRom?.status === "confirmado"}>
                <option value="">— selecione —</option>
                {talhoes
                  .filter(t => !form.fazenda_id || t.fazenda_id === (form.fazenda_id || fazendaId))
                  .map(t => <option key={t.id} value={t.id}>{t.nome} {t.area_ha ? `(${t.area_ha} ha)` : ""}</option>)}
              </SelectField>
            </div>
          </div>

          {/* Produtor Responsável / IE Fiscal */}
          <div data-arato-panel="true" style={{ background: "#F2F7FF", borderRadius: 8, border: "0.5px solid #B8D4F0", padding: "12px 14px", marginBottom: 16 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: "#1A4870", marginBottom: 10 }}>
              Produtor Responsável
              <span style={{ fontSize: 11, fontWeight: 400, color: "#555", marginLeft: 6 }}>— vincula o estoque ao CPF/CNPJ para SPED e IR</span>
            </div>
            <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              {/* Linha 1: Produtor | Seletor de IE */}
              <div>
                <label data-arato-label="true" style={lbl}>Produtor</label>
                <SelectField style={inp} value={form.produtor_id} disabled={editRom?.status === "confirmado"}
                  onChange={e => {
                    const pid = e.target.value;
                    const prod = produtores.find(p => p.id === pid);
                    setForm(p => ({ ...p, produtor_id: pid, ie_produtor: prod?.inscricao_est ?? "", ie_municipio: "" }));
                    if (pid) {
                      supabase.from("produtor_inscricoes_estaduais").select("*").eq("produtor_id", pid).eq("ativa", true)
                        .then(({ data }) => {
                          const ies = (data ?? []) as ProdutorIE[];
                          setIesModal(ies);
                          if (ies.length === 1) {
                            setForm(p => ({ ...p, ie_produtor: ies[0].inscricao_estadual, ie_municipio: ies[0].municipio ?? "" }));
                          }
                        });
                    } else {
                      setIesModal([]);
                    }
                  }}>
                  <option value="">— selecione —</option>
                  {produtores.map(p => (
                    <option key={p.id} value={p.id}>{p.nome}{p.cpf_cnpj ? ` — ${p.cpf_cnpj}` : ""}</option>
                  ))}
                </SelectField>
              </div>
              <div>
                <label data-arato-label="true" style={lbl}>Selecionar IE</label>
                {iesModal.length > 0 ? (
                  <SelectField style={inp} value={form.ie_produtor}
                    disabled={editRom?.status === "confirmado" || !form.produtor_id}
                    onChange={e => {
                      const ieVal = e.target.value;
                      const ieObj = iesModal.find(ie => ie.inscricao_estadual === ieVal);
                      setForm(p => ({ ...p, ie_produtor: ieVal, ie_municipio: ieObj?.municipio ?? "" }));
                    }}>
                    <option value="">— selecione —</option>
                    {iesModal.map(ie => (
                      <option key={ie.id} value={ie.inscricao_estadual}>{ie.inscricao_estadual} — {ie.estado}</option>
                    ))}
                  </SelectField>
                ) : (
                  <input style={inp} placeholder="Ex: 13.476.345-0" value={form.ie_produtor}
                    onChange={e => setForm(p => ({ ...p, ie_produtor: e.target.value }))}
                    disabled={editRom?.status === "confirmado" || !form.produtor_id} />
                )}
              </div>

              {/* Linha 2: IE fixada (readonly) | Município / UF (readonly) */}
              <div>
                <label data-arato-label="true" style={lbl}>IE Selecionada</label>
                <div style={{ ...inp, background: form.ie_produtor ? "#EBF3FF" : "var(--bg-page)", color: form.ie_produtor ? "#0B2D50" : "var(--text-3)", fontFamily: "monospace", fontWeight: form.ie_produtor ? 600 : 400, letterSpacing: "0.04em", minHeight: 34, display: "flex", alignItems: "center" }}>
                  {form.ie_produtor || "—"}
                </div>
              </div>
              <div>
                <label data-arato-label="true" style={lbl}>Município / UF da IE</label>
                {iesModal.length > 0 ? (
                  <div style={{ ...inp, background: form.ie_municipio ? "#EBF3FF" : "var(--bg-page)", color: form.ie_municipio ? "#0B2D50" : "var(--text-3)", fontWeight: form.ie_municipio ? 600 : 400, minHeight: 34, display: "flex", alignItems: "center" }}>
                    {form.ie_municipio
                      ? `${form.ie_municipio}${iesModal.find(ie => ie.inscricao_estadual === form.ie_produtor)?.estado ? " — " + iesModal.find(ie => ie.inscricao_estadual === form.ie_produtor)?.estado : ""}`
                      : "—"}
                  </div>
                ) : (
                  <input style={inp} placeholder="Ex: Nova Mutum — MT" value={form.ie_municipio}
                    onChange={e => setForm(p => ({ ...p, ie_municipio: e.target.value }))}
                    disabled={editRom?.status === "confirmado"} />
                )}
              </div>
            </div>
            {form.produtor_id && !form.ie_produtor && (
              <div style={{ fontSize: 11, color: "#C9921B", marginTop: 8 }}>Selecione ou informe a IE para que conste no SPED/LCDPR.</div>
            )}
          </div>

          {/* Transporte */}
          <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 16 }}>
            <div>
              <label data-arato-label="true" style={lbl}>Placa do Veículo</label>
              <input style={inp} placeholder="ABC-1234" value={form.placa} onChange={e => setForm(p => ({ ...p, placa: e.target.value.toUpperCase() }))} disabled={editRom?.status === "confirmado"} />
            </div>
            <div>
              <label data-arato-label="true" style={lbl}>Motorista</label>
              <input style={inp} value={form.motorista} onChange={e => setForm(p => ({ ...p, motorista: e.target.value }))} disabled={editRom?.status === "confirmado"} />
            </div>
          </div>

          {/* Pesagem */}
          <div data-arato-panel="true" style={{ background: "var(--bg-card)", borderRadius: 10, border: "0.5px solid var(--border)", padding: "14px 16px", marginBottom: 16 }}>
            <div style={{ fontWeight: 600, fontSize: 13, color: "var(--text-1)", marginBottom: 12 }}>Pesagem</div>

            {/* Integração balança Toledo PRIX — só no modo Balança Física (sua própria balança) */}
            {form.tipo === "proprio" && form.modo_pesagem === "balanca" && editRom?.status !== "confirmado" && (
              <BalancaSerial
                onCapturarBruto={kg => setForm(p => ({ ...p, peso_bruto: String(kg) }))}
                onCapturarTara={kg  => setForm(p => ({ ...p, tara: String(kg) }))}
              />
            )}

            <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
              <div>
                <label data-arato-label="true" style={lbl}>Peso Bruto (kg) *</label>
                <input style={inp} type="number" min="0" step="0.01" placeholder="Ex: 45000" value={form.peso_bruto}
                  onChange={e => setForm(p => ({ ...p, peso_bruto: e.target.value }))} disabled={editRom?.status === "confirmado"} />
              </div>
              <div>
                <label data-arato-label="true" style={lbl}>Tara (kg) *</label>
                <input style={inp} type="number" min="0" step="0.01" placeholder="Ex: 13500 (peso do caminhão vazio)" value={form.tara}
                  onChange={e => setForm(p => ({ ...p, tara: e.target.value }))} disabled={editRom?.status === "confirmado"} />
              </div>
              <div>
                <label data-arato-label="true" style={lbl}>Peso Líquido (calculado)</label>
                <div style={{ ...inp, background: "#F0F4FA", color: "#2A2A2A", fontWeight: 700, fontSize: 14 }}>
                  {fmt(calc.pl, 0)} kg
                </div>
              </div>
            </div>
          </div>

          {/* Classificação */}
          <div data-arato-panel="true" style={{ background: "#FAFAFA", borderRadius: 10, border: "0.5px solid var(--border)", padding: "14px 16px", marginBottom: 16 }}>
            <div style={{ fontWeight: 600, fontSize: 13, color: "var(--text-1)", marginBottom: 12 }}>
              Classificação do Grão
              <span style={{ fontSize: 11, fontWeight: 400, color: "#666", marginLeft: 8 }}>
                (padrão: umidade {fmt(calc.cls.umidade_padrao, 1)}% · impureza {fmt(calc.cls.impureza_padrao, 1)}% · avariados {fmt(calc.cls.avariados_padrao, 1)}%)
              </span>
            </div>
            <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 10, marginBottom: 10 }}>
              {[
                { label: "Umidade (%)", key: "umidade" as const },
                { label: "Impureza (%)", key: "impureza" as const },
                { label: "PH (kg/hl)", key: "ph" as const },
              ].map(f => (
                <div key={f.key}>
                  <label data-arato-label="true" style={lbl}>{f.label}</label>
                  <input style={inp} type="number" step="0.01" min="0" placeholder="0,00"
                    value={(form as unknown as Record<string, string>)[f.key]}
                    onChange={e => setForm(p => ({ ...p, [f.key]: e.target.value }))}
                    disabled={editRom?.status === "confirmado"} />
                </div>
              ))}
            </div>

            {/* Avariados */}
            <div style={{ marginBottom: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: "#444" }}>Avariados</span>
                <label data-arato-label="true" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
                  <input type="checkbox" checked={form.usar_sub} disabled={editRom?.status === "confirmado"}
                    onChange={e => setForm(p => ({ ...p, usar_sub: e.target.checked }))} />
                  Detalhar sub-parâmetros
                </label>
              </div>
              {!form.usar_sub ? (
                <div style={{ maxWidth: 200 }}>
                  <label data-arato-label="true" style={lbl}>Total avariados (%)</label>
                  <input style={inp} type="number" step="0.01" min="0" placeholder="0,00"
                    value={form.avariados_manual}
                    onChange={e => setForm(p => ({ ...p, avariados_manual: e.target.value }))}
                    disabled={editRom?.status === "confirmado"} />
                </div>
              ) : (
                <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
                  {[
                    { label: "Ardidos (%)",    key: "ardidos" as const },
                    { label: "Mofados (%)",    key: "mofados" as const },
                    { label: "Fermentados (%)", key: "fermentados" as const },
                    { label: "Germinados (%)", key: "germinados" as const },
                    { label: "Esverdeados (%)", key: "esverdeados" as const },
                    { label: "Quebrados (%)",  key: "quebrados" as const },
                    { label: "Carunchados (%)", key: "carunchados" as const },
                    { label: "Outros (%)",     key: "outros_avariados" as const },
                  ].map(f => (
                    <div key={f.key}>
                      <label data-arato-label="true" style={{ ...lbl, fontSize: 10 }}>{f.label}</label>
                      <input style={inp} type="number" step="0.01" min="0" placeholder="0,00"
                        value={(form as unknown as Record<string, string>)[f.key]}
                        onChange={e => setForm(p => ({ ...p, [f.key]: e.target.value }))}
                        disabled={editRom?.status === "confirmado"} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Resultado da classificação */}
            {calc.pl > 0 && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, marginTop: 12, padding: "12px 14px", background: "#EBF3FF", borderRadius: 8 }}>
                {[
                  { label: "Desc. Umidade",   value: calc.dUmid > 0 ? `−${fmt(calc.dUmid, 0)} kg` : "—", color: calc.dUmid > 0 ? "#E24B4A" : "var(--text-2)" },
                  { label: "Desc. Impureza",  value: calc.dImp  > 0 ? `−${fmt(calc.dImp,  0)} kg` : "—", color: calc.dImp > 0 ? "#E24B4A" : "var(--text-2)" },
                  { label: "Desc. Avariados", value: calc.dAvar > 0 ? `−${fmt(calc.dAvar, 0)} kg` : "—", color: calc.dAvar > 0 ? "#E24B4A" : "var(--text-2)" },
                  { label: "Peso Classificado", value: `${fmt(calc.class_, 0)} kg`, color: "#2A2A2A" },
                ].map(k => (
                  <div key={k.label} style={{ textAlign: "center" }}>
                    <div style={{ fontSize: 10, color: "var(--text-2)", marginBottom: 2 }}>{k.label}</div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: k.color }}>{k.value}</div>
                  </div>
                ))}
              </div>
            )}

            {/* Sacas */}
            {calc.class_ > 0 && (
              <div data-arato-statistic="display" style={{ marginTop: 10, textAlign: "center", padding: "10px", background: "#ECFDF5", borderRadius: 8 }}>
                <span style={{ fontSize: 11, color: "var(--text-2)" }}>Total em sacas: </span>
                <span style={{ fontSize: 22, fontWeight: 800, color: "#16A34A" }}>{fmt(calc.sacas, 3)}</span>
                <span style={{ fontSize: 12, color: "var(--text-2)" }}> sc ({calc.cls.kg_saca} kg/sc)</span>
              </div>
            )}
          </div>

          {/* Destino (apenas para próprio) */}
          {form.tipo === "proprio" && (
            <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 16 }}>
              <div>
                <label data-arato-label="true" style={lbl}>Depósito / Armazém de Destino *</label>
                <SelectField style={inp} value={form.deposito_id} onChange={e => setForm(p => ({ ...p, deposito_id: e.target.value }))} disabled={editRom?.status === "confirmado"}>
                  <option value="">— selecione —</option>
                  {deposArmazem.length > 0
                    ? deposArmazem.map(d => <option key={d.id} value={d.id}>{d.nome}</option>)
                    : depositos.map(d => <option key={d.id} value={d.id}>{d.nome}</option>)}
                </SelectField>
                {depositos.length === 0 && <div style={{ fontSize: 11, color: "#C9921B", marginTop: 4 }}>Nenhum depósito cadastrado. Vá em Cadastros → Depósitos.</div>}
              </div>
            </div>
          )}

          {/* Observações */}
          <div style={{ marginBottom: 20 }}>
            <label data-arato-label="true" style={lbl}>Observações</label>
            <textarea style={{ ...inp, height: 56, resize: "vertical" }} value={form.obs} onChange={e => setForm(p => ({ ...p, obs: e.target.value }))} disabled={editRom?.status === "confirmado"} />
          </div>

          {/* Botões */}
          {editRom?.status === "confirmado" ? (
            <div style={{ textAlign: "right" }}>
              <span style={{ fontSize: 12, color: "#16A34A", fontWeight: 600, marginRight: 12 }}>✓ Romaneio confirmado — apenas leitura</span>
              <OperationalButton data-arato-button="danger" disabled={estornando} title="Desfaz a entrada no estoque e libera o romaneio para corrigir ou excluir"
                style={{ background: "#FEF2F2", color: "#E24B4A", border: "0.5px solid #FECACA", borderRadius: 8, padding: "8px 14px", fontSize: 13, cursor: "pointer", marginRight: 8, opacity: estornando ? 0.5 : 1 }}
                onClick={() => editRom && estornarConfirmado(editRom)}>
                {estornando ? "Estornando…" : "↩ Estornar entrada"}
              </OperationalButton>
              <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => setModal(false)}>Fechar</OperationalButton>
            </div>
          ) : (
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => setModal(false)}>Cancelar</OperationalButton>
              <OperationalButton data-arato-button="secondary" style={{ ...btnR, opacity: salvando ? 0.5 : 1 }} disabled={salvando} onClick={() => salvar(false)}>
                {salvando ? "Salvando…" : "Salvar Rascunho"}
              </OperationalButton>
              <OperationalButton data-arato-button="primary" style={{ ...btnG, opacity: salvando ? 0.5 : 1 }} disabled={salvando} onClick={() => salvar(true)}>
                {salvando ? "Confirmando…" : "✓ Confirmar e Dar Entrada no Estoque"}
              </OperationalButton>
            </div>
          )}
        </Modal>
      )}

      {/* Ticket de Balança */}
      {ticketDados && (
        <TicketBalanca dados={ticketDados} onFechar={() => setTicketDados(null)} />
      )}
    </div>
    </>
  );
}
