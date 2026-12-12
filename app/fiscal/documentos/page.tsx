"use client";
import { hojeLocal } from "../../../lib/data-local";
import { podeDevolverNf } from "../../../lib/fiscal/devolucao-compra";
import { OperationalButton, OperationalFilters, OperationalGrid, OperationalHeading } from "../../../components/OperationalUI";
// ═══════════════════════════════════════════════════════════════════════════
// Documentos Fiscais — NF de Produtos + NF de Serviços + CT-e unificados
// numa tela só, ordenados por data, filtro por tipo (Seções 321/322 da
// migration, trigger-sync de nf_entradas + nf_servicos + ctes em
// rel_documentos_fiscais). Promovida de piloto em 01/10/2026.
//
// IMPORTANTE — o que esta tela É e o que NÃO é (02/10/2026, esclarecido
// pelo dono depois de uma mensagem que sugeria o contrário): esta tela é
// "Notas de Terceiro" — documentos emitidos CONTRA o produtor/empresa
// (NF/NFS recebidas de fornecedores, CT-e de frete contratado). NÃO é
// onde o produtor/empresa EMITE seus próprios documentos — isso continua
// nas telas de origem de cada tipo (Faturamento/NF-e de Saída, Fretes e
// Transporte → CT-e para emissão própria). O CT-e que aparece aqui é
// sempre VISUALIZAÇÃO (somente leitura) do que já foi emitido/recebido —
// editar ou emitir CT-e continua exclusivamente em Fretes e Transporte.
//
// Processamento de NF/NFS acontece via MODAL dentro desta mesma tela, sem
// redirecionar: "+ Nova NF de Produtos"/"+ Nova NF de Serviço" ou clicar
// numa linha abre um POPUP de detalhe + ações (mesmo padrão do popover de
// Contas a Pagar/Receber) — um dos botões do popup é que abre o modal de
// edição de verdade (ModalNf / ModalNfServico). CT-e nunca abre modal de
// edição — o popup já É a visualização completa.
//
// As 4 lacunas da Fase 2 (devolução, reclassificação, remessa logística e
// ações em lote) foram todas fechadas entre 01/10 e 02/10/2026 — ver
// histórico no CLAUDE.md.
//
// Ações em lote (seleção por checkbox, restrita a linhas de tipo NF): Ver
// condições de habilitação iguais à tela antiga — só NFs pendentes entram
// no "Processar em Lote"; qualquer seleção permite Imprimir.
// ═══════════════════════════════════════════════════════════════════════════
import InputData from "../../../components/InputData";
import { confirmarAcao } from "../../../components/ConfirmarAcao";
import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../../components/AuthProvider";
import { supabase } from "../../../lib/supabase";
import { sincronizarDocumentosSieg, resumoRespostaSieg } from "../../../lib/fiscal/sieg-sincronizacao";
import TopNav from "../../../components/TopNav";
import ModalNfServico from "../../../components/fiscal/ModalNfServico";
import ModalNf from "../../../components/fiscal/ModalNf";
import ModalProcessarLote from "../../../components/fiscal/ModalProcessarLote";
import ModalCteEntrada from "../../../components/fiscal/ModalCteEntrada";
import ModalCteEntradaNovo from "../../../components/fiscal/ModalCteEntradaNovo";
import ModalRecuperarNfSieg from "../../../components/fiscal/ModalRecuperarNfSieg";
import SelectBusca from "../../../components/SelectBusca";
import { listarOperacoesGerenciaisAtivasDaConta, listarCentrosCustoGeralDaConta } from "../../../lib/db";
import type { OperacaoGerencial, CentroCusto } from "../../../lib/supabase";
import { estornarNfComConfirmacao } from "../../../lib/fiscal/estornar-nf-cliente";
import { htmlDacte, type DadosDacte } from "../../../lib/fiscal/dacte";
import { dacteDoRegistro, dacteDoXml } from "../../../lib/fiscal/dacte-xml";
import { htmlEspelhosNfs } from "../../../lib/fiscal/espelho-nfs";

type RelDocFiscal = {
  id: string;
  origem_tabela: string;
  tipo_doc: "NF" | "NFS" | "CTE";
  fazenda_id: string | null;
  numero: string | null;
  serie: string | null;
  chave: string | null;
  data_doc: string | null;
  participante_nome: string | null;
  participante_cnpj: string | null;
  valor_total: number | null;
  status_origem: string | null;
  status_normalizado: string | null;
  cfop: string | null;
  natureza_operacao: string | null;
  observacao: string | null;
  // Seção 322 — só populado pra NF de Produtos (nf_entradas); NFS/CT-e ficam null
  destinatario_nome: string | null;
  destinatario_cnpj: string | null;
  data_entrada: string | null;
  tipo_entrada: string | null;
  origem_doc: string | null;
  duplicatas_xml: { numero: string; data_vencimento: string; valor: number }[] | null;
  processado_por: string | null;
  forma_pagamento?: string | null; // Seção 481 — nota manual sem duplicatas no XML
};

const TIPO_ENTRADA_META: Record<string, { bg: string; cl: string; label: string }> = {
  consumo:          { bg: "#F3E8FF", cl: "#6B21A8", label: "Consumo"       },
  insumos:          { bg: "#E8E8E8", cl: "#0D0D0D", label: "Insumos"       },
  combustivel:      { bg: "#FFF0E0", cl: "#7C3A00", label: "Combustível"   },
  pecas:            { bg: "#E0F0FF", cl: "#0A4B8C", label: "Peças / Manut." },
  custo_direto:     { bg: "#E8F5E9", cl: "#1A6B3C", label: "Aprop. Direta" },
  vef:              { bg: "#FAEEDA", cl: "#633806", label: "VEF"            },
  remessa:          { bg: "#E6F1FB", cl: "#0C447C", label: "Entrega VEF"    },
  devolucao_compra: { bg: "#FCEBEB", cl: "#791F1F", label: "Devolução"      },
};
const ORIGEM_DOC_META: Record<string, string> = { manual: "Manual", xml: "XML", sieg: "Sieg", leitor: "Leitor" };

// Detalhe real da NF — buscado sob demanda (lazy, só ao abrir o popover de
// uma linha), porque rel_documentos_fiscais não carrega esses campos
// específicos de nf_entradas (seriam só pra 1/3 dos tipos de documento).
type NfDetalhe = {
  id: string;
  status: string;
  tipo_entrada: string | null;
  origem: string | null;
  cnpj_destino: string | null;
  chave_acesso: string | null;
  manifestacao_tipo: number | null;
  operacao_gerencial_id: string | null;
  centro_custo_id: string | null;
};

// Detalhe do CT-e — mesmo princípio: lazy, só ao abrir o popover. CT-e
// aqui é sempre visualização; a tela não tem (nem terá) edição própria.
type CteDetalhe = {
  id: string;
  remetente_nome: string | null;
  destinatario_nome: string | null;
  municipio_origem: string | null;
  uf_origem: string | null;
  municipio_destino: string | null;
  uf_destino: string | null;
  veiculo_placa: string | null;
  motorista_nome: string | null;
  peso_bruto_kg: number | null;
  valor_frete: number | null;
};

const MAN_CFG = [
  { tipo: 0, label: "Ciência",       cor: "#444444", bg: "#F2F2F2", status: "ciencia",        justObrig: false },
  { tipo: 1, label: "Confirmar",     cor: "#16A34A", bg: "#DCFCE7", status: "confirmada",      justObrig: false },
  { tipo: 2, label: "Desconhecer",   cor: "#C9921B", bg: "#FBF3E0", status: "desconhecimento", justObrig: true  },
  { tipo: 3, label: "Não Realizada", cor: "#E24B4A", bg: "#FFF0F0", status: "nao_realizada",   justObrig: true  },
] as const;
type ManStatus = "pendente" | "ciencia" | "confirmada" | "desconhecimento" | "nao_realizada";
const MAN_ST: Record<ManStatus, { label: string; short: string; cor: string; bg: string }> = {
  pendente:        { label: "Pendente",        short: "Pend.", cor: "#888",    bg: "#F3F4F6" },
  ciencia:         { label: "Ciência",         short: "Ci.",   cor: "#444444", bg: "#F2F2F2" },
  confirmada:      { label: "Confirmada",      short: "Conf.", cor: "#16A34A", bg: "#DCFCE7" },
  desconhecimento: { label: "Desconhecimento", short: "Desc.", cor: "#C9921B", bg: "#FBF3E0" },
  nao_realizada:   { label: "Não Realizada",   short: "N.R.",  cor: "#E24B4A", bg: "#FFF0F0" },
};

const TIPO_OPCOES: { v: string; label: string; bg: string; color: string }[] = [
  { v: "NF",  label: "NF de Produtos",  bg: "#E6F1FB", color: "#0C447C" },
  { v: "NFS", label: "NF de Serviços",  bg: "#F5F3FF", color: "#5B21B6" },
  { v: "CTE", label: "CT-e",            bg: "#FBF3E0", color: "#7A5200" },
];
// Rótulo curto pra coluna Tipo do grid — o nome completo (TIPO_OPCOES.label)
// fica só nos filtros/cards, onde há espaço de sobra.
const TIPO_GRID_LABEL: Record<string, string> = { NF: "NF", NFS: "NFS", CTE: "CTe" };
const STATUS_OPCOES: { v: string; label: string; bg: string; color: string }[] = [
  { v: "pendente",   label: "Pendente",   bg: "#E8E8E8", color: "#0D0D0D" },
  { v: "processada", label: "Processada", bg: "#DCFCE7", color: "#166534" },
  // NF de compra devolvida por inteiro (continua processada por dentro — estoque e custos seguem contando a compra e a devolução)
  { v: "devolvida",  label: "Devolvida",  bg: "#FBF3E0", color: "#7A4300" },
  { v: "cancelada",  label: "Cancelada",  bg: "#FCEBEB", color: "#791F1F" },
  // NF de transferência emitida no Arato que voltou pelo SIEG: estoque já movimentado, nada a processar (Seção 414)
  { v: "transferencia", label: "Transferência", bg: "#D5E8F5", color: "#0B2D50" },
];
const TIPO_ENTRADA_OPCOES: { v: string; label: string }[] =
  Object.entries(TIPO_ENTRADA_META).map(([v, m]) => ({ v, label: m.label }));
const ORIGEM_OPCOES: { v: string; label: string }[] =
  Object.entries(ORIGEM_DOC_META).map(([v, label]) => ({ v, label }));

const fmtBRL = (v?: number | null) => (v ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmtData = (s?: string | null) => s ? s.split("-").reverse().join("/") : "—";

const inp: React.CSSProperties = { padding: "7px 10px", border: "0.5px solid #DDE2EE", borderRadius: 8, fontSize: 13, background: "#fff" };
const lblMini: React.CSSProperties = { fontSize: 10, color: "#888", fontWeight: 600, display: "block", marginBottom: 3, textTransform: "uppercase", letterSpacing: "0.03em" };

// ── Dropdown de filtro multi-seleção (checkbox) — Status, Tipo de Entrada, Origem ──
function FiltroDropdown({ label, opcoes, selecionado, onToggle, onLimpar, aberto, onAbrirFechar, comBusca }: {
  label: string;
  /** Campo de texto no topo da lista para achar a opção digitando parte do nome */
  comBusca?: boolean;
  opcoes: { v: string; label: string }[];
  selecionado: Set<string>;
  onToggle: (v: string) => void;
  onLimpar: () => void;
  aberto: boolean;
  onAbrirFechar: () => void;
}) {
  const [q, setQ] = useState("");
  const norm = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const visiveis = comBusca && q.trim() ? opcoes.filter(o => norm(o.label).includes(norm(q.trim()))) : opcoes;
  return (
    <div style={{ position: "relative" }}>
      <label data-arato-label="true" style={lblMini}>{label}</label>
      <OperationalButton data-arato-button="secondary" onClick={onAbrirFechar} style={{ ...inp, cursor: "pointer", display: "flex", alignItems: "center", gap: 8, minWidth: 150, justifyContent: "space-between" }}>
        <span>{selecionado.size === 0 ? "Todos" : `${selecionado.size} selecionado${selecionado.size > 1 ? "s" : ""}`}</span>
        <span style={{ fontSize: 9, color: "#888" }}>▾</span>
      </OperationalButton>
      {aberto && (
        <>
          <div onClick={onAbrirFechar} style={{ position: "fixed", inset: 0, zIndex: 40 }} />
          <div style={{ position: "absolute", top: "100%", left: 0, marginTop: 4, background: "#fff", border: "0.5px solid #DDE2EE", borderRadius: 8, boxShadow: "0 4px 16px rgba(0,0,0,0.14)", zIndex: 41, minWidth: comBusca ? 280 : 210, padding: 6, maxHeight: 320, overflowY: "auto" }}>
            {comBusca && (
              <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Digite para filtrar…"
                style={{ ...inp, width: "100%", boxSizing: "border-box", marginBottom: 4, fontSize: 12 }} />
            )}
            {comBusca && visiveis.length === 0 && <div style={{ padding: "6px 8px", fontSize: 12, color: "#888" }}>Nenhum encontrado</div>}
            {visiveis.map(o => (
              <label data-arato-label="true" key={o.v} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 8px", fontSize: 12, cursor: "pointer", borderRadius: 6 }}
                onMouseEnter={e => (e.currentTarget.style.background = "#F4F6FA")}
                onMouseLeave={e => (e.currentTarget.style.background = "transparent")}>
                <input type="checkbox" checked={selecionado.has(o.v)} onChange={() => onToggle(o.v)} />
                {o.label}
              </label>
            ))}
            {selecionado.size > 0 && (
              <OperationalButton data-arato-button="secondary" onClick={onLimpar} style={{ width: "100%", marginTop: 4, fontSize: 11, color: "#0C447C", background: "none", border: "none", cursor: "pointer", padding: "6px", textAlign: "left" }}>
                Limpar seleção
              </OperationalButton>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export default function DocumentosFiscaisPage() {
  const router = useRouter();
  const { fazendaId, fazendaIds, contaId, logoCliente } = useAuth();

  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [resultado, setResultado] = useState<RelDocFiscal[] | null>(null);
  // Só as primeiras linhas são desenhadas (milhares de linhas no DOM travavam a tela); os totais usam todas
  const [qtdVisivel, setQtdVisivel] = useState(100);
  // Cada carga recebe um número; só a mais recente grava o resultado. Ao entrar, a lista de fazendas começa provisória
  // (só a fazenda ativa) e é completada logo depois — a carga provisória, mais curta, podia terminar DEPOIS da completa
  // e a tela ficava só com as NFs de uma fazenda, enquanto outro usuário via todas.
  const cargaRef = useRef(0);
  // Ordenação da lista: pela data da nota (padrão) ou pela data de cadastro no sistema
  // Ordenação: clique no nome da coluna (alterna crescente/decrescente). Padrão: data da nota, mais recente primeiro.
  const [ordem, setOrdem] = useState<{ col: string; asc: boolean }>({ col: "Emissão", asc: false });
  const [fDestinatario, setFDestinatario] = useState<Set<string>>(new Set());

  const [fTipo,        setFTipo]        = useState<Set<string>>(new Set());
  const [fStatus,      setFStatus]      = useState<Set<string>>(new Set());
  const [fTipoEntrada, setFTipoEntrada] = useState<Set<string>>(new Set());
  const [fOrigem,      setFOrigem]      = useState<Set<string>>(new Set());
  const [fBusca,   setFBusca]   = useState("");
  // Em que campo a busca procura (um campo só, com seletor)
  const [fBuscaEm, setFBuscaEm] = useState<"tudo" | "numero" | "emitente" | "destinatario" | "chave">("tudo");
  const [fDataDe,  setFDataDe]  = useState("");
  const [fDataAte, setFDataAte] = useState("");
  const [dropdownAberto, setDropdownAberto] = useState<"tipo" | "status" | "tipoEntrada" | "origem" | "destinatario" | null>(null);

  const toggle = (set: Set<string>, setFn: (s: Set<string>) => void, v: string) => {
    const next = new Set(set);
    if (next.has(v)) next.delete(v); else next.add(v);
    setFn(next);
  };

  const [localizarNf, setLocalizarNf] = useState(false);
  const [revisaoCarga, setRevisaoCarga] = useState(0);
  const recarregar = useCallback(() => setRevisaoCarga(n => n + 1), []);
  const escopoFazendas = fazendaIds?.join(",") ?? "";
  const carregar = useCallback(async () => {
    const fids = escopoFazendas ? escopoFazendas.split(",") : fazendaId ? [fazendaId] : [];
    if (!fids.length && !contaId) return;
    const minhaCarga = ++cargaRef.current;
    setCarregando(true);
    setErro("");
    try {
      // Paginação explícita: o PostgREST devolve no máximo 1.000 linhas por consulta — sem
      // isso, notas mais antigas (por data) sumiam da tela quando a conta passava de 1.000.
      const PAGE = 1000;
      const todas: RelDocFiscal[] = [];
      for (let from = 0; ; from += PAGE) {
        if (minhaCarga !== cargaRef.current) return;
        let q = supabase.from("rel_documentos_fiscais").select("*");
        q = contaId ? q.eq("conta_id", contaId) : q.in("fazenda_id", fids);
        if (fTipo.size > 0) q = q.in("tipo_doc", Array.from(fTipo));
        if (fStatus.size > 0) q = q.in("status_normalizado", Array.from(fStatus));
        if (fTipoEntrada.size > 0) q = q.in("tipo_entrada", Array.from(fTipoEntrada));
        if (fOrigem.size > 0) q = q.in("origem_doc", Array.from(fOrigem));
        if (fDataDe) q = q.gte("data_doc", fDataDe);
        if (fDataAte) q = q.lte("data_doc", fDataAte);
        q = q.order("data_doc", { ascending: false }).order("id", { ascending: true }).range(from, from + PAGE - 1);
        const { data, error } = await q;
        if (error) throw error;
        todas.push(...((data ?? []) as RelDocFiscal[]));
        if (!data || data.length < PAGE) break;
      }
      if (minhaCarga !== cargaRef.current) return;   // chegou uma carga mais nova: esta é descartada
      setResultado(todas);
      setQtdVisivel(100);
    } catch (e: unknown) {
      if (minhaCarga === cargaRef.current) setErro(e instanceof Error ? e.message : "Erro ao consultar documentos fiscais.");
    } finally {
      if (minhaCarga === cargaRef.current) setCarregando(false);
    }
  }, [escopoFazendas, fazendaId, contaId, fTipo, fStatus, fTipoEntrada, fOrigem, fDataDe, fDataAte]);

  async function sincronizarSieg() {
    const fazAlvo = fazendaId;
    if (!fazAlvo) return;
    // Mesmo período do filtro de datas da tela; sem datas, últimos 30 dias
    const siegDtFim = fDataAte || hojeLocal();
    const siegDtIni = fDataDe || new Date(new Date(`${siegDtFim}T12:00:00.000Z`).getTime() - 30 * 86_400_000).toISOString().slice(0, 10);
    setSiegSyncing(true); setSiegMsg("");
    try {
      setSiegMsg(await sincronizarDocumentosSieg({
        fazenda_id: fazAlvo, data_inicio: siegDtIni, data_fim: siegDtFim, force_reimport: siegForce,
      }));
      // Também atualiza a lista em caso de sucesso parcial: a outra rotina pode ter importado notas.
      recarregar();
    } catch (e) { setSiegMsg(`✗ Erro de rede: ${e}`); }
    finally { setSiegSyncing(false); }
  }

  async function reimportarNfSieg(d: RelDocFiscal) {
    if (!(await confirmarAcao({ titulo: "Re-importar NF do SIEG?", mensagem: `A NF ${d.numero ?? ""} será buscada de novo no SIEG e atualizada.`, perigo: false }))) return;
    if (!d.fazenda_id || !d.chave) return;
    setSiegReimp(p => ({ ...p, [d.id]: true }));
    try {
      const base = d.data_doc ?? hojeLocal();
      const dtIni = new Date(new Date(base).getTime() - 7 * 86_400_000).toISOString().slice(0, 10);
      const dtFim = new Date(new Date(base).getTime() + 7 * 86_400_000).toISOString().slice(0, 10);
      const res = await fetch("/api/integracoes/sieg-sync", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fazenda_id: d.fazenda_id, data_inicio: dtIni, data_fim: dtFim, force_reimport: true, chaves_acesso: [d.chave] }),
      });
      const txt = await res.text();
      let j: Record<string, unknown>;
      try { j = JSON.parse(txt); } catch { throw new Error(txt.slice(0, 200)); }
      if (!res.ok || j.erro) throw new Error(String(j.erro || `HTTP ${res.status}`));
      const resumo = resumoRespostaSieg(j);
      setSiegMsg(`${resumo.falha ? "✗" : resumo.aviso ? "⚠" : "✓"} ${resumo.texto}`);
      recarregar();
    } catch (e) { alert(`Erro ao re-importar: ${e}`); }
    finally { setSiegReimp(p => ({ ...p, [d.id]: false })); }
  }

  useEffect(() => {
    const controle = cargaRef;
    setResultado(null);
    setSelecionados(new Set());
    void carregar();
    return () => { controle.current++; };
  }, [carregar, revisaoCarga]);
  // ?abrir=<id>: abre a NF direto (vindo do aviso de NF duplicada em outra tela)
  useEffect(() => {
    const abrir = new URLSearchParams(window.location.search).get("abrir");
    if (abrir) { setModalNf({ id: abrir }); window.history.replaceState(null, "", window.location.pathname); }
  }, []);

  // ── Modais por tipo ligados nesta fase ──
  const [modalNfs, setModalNfs] = useState<{ id: string | null; viewOnly?: boolean } | null>(null);
  const [modalNf,  setModalNf]  = useState<{ id: string | null; acaoInicial?: "devolver" | "estornar" } | null>(null);

  // ── Ações em lote — seleção restrita a linhas de tipo NF (a única com
  // processamento em lote implementado; NFS/CT-e nunca tiveram essa ação) ──
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [modalLote, setModalLote] = useState(false);

  // ── Popover de detalhe + ações, aberto ao clicar na linha — mesmo padrão
  // do popover de Contas a Pagar/Receber. O detalhe fino (NF/CT-e) é
  // buscado sob demanda, só quando o popover abre, pra não disparar 1
  // query por linha renderizada à toa. NFS não precisa de detalhe extra —
  // tudo que o popup mostra já vem em rel_documentos_fiscais. ──
  const [popover, setPopover] = useState<{ d: RelDocFiscal; x: number; y: number } | null>(null);
  // ── SIEG: sincronização por período e re-importação de uma NF (tela unificada) ──
  const [siegForce, setSiegForce] = useState(false);
  const [siegSyncing, setSiegSyncing] = useState(false);
  const [siegMsg, setSiegMsg] = useState("");
  const [siegReimp, setSiegReimp] = useState<Record<string, boolean>>({});
  const [nfDetalhe,  setNfDetalhe]  = useState<Record<string, NfDetalhe>>({});
  const [nfDetalheCarregando, setNfDetalheCarregando] = useState<string | null>(null);
  const [cteDetalhe, setCteDetalhe] = useState<Record<string, CteDetalhe>>({});
  const [cteDetalheCarregando, setCteDetalheCarregando] = useState<string | null>(null);

  // ── Reclassificar NF processada (volta do ModalNf antigo) — troca OG/CC da NF e dos
  // lançamentos de CP gerados por ela. Feito pela rota /api/fiscal/reclassificar-nf.
  const [reclass, setReclass] = useState<{ d: RelDocFiscal; op: string; cc: string; err: string; salvando: boolean; ops: OperacaoGerencial[]; ccs: CentroCusto[] } | null>(null);

  async function abrirReclassificarGrid(d: RelDocFiscal) {
    setPopover(null);
    const nf = nfDetalhe[d.id];
    const [ops, ccs] = await Promise.all([
      listarOperacoesGerenciaisAtivasDaConta({ permite: "nf_produtos" }, d.fazenda_id),
      listarCentrosCustoGeralDaConta(d.fazenda_id),
    ]);
    setReclass({ d, op: nf?.operacao_gerencial_id ?? "", cc: nf?.centro_custo_id ?? "", err: "", salvando: false, ops, ccs });
  }

  async function salvarReclassificarGrid() {
    if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Salvar reclassificar grid)", perigo: false }))) return;
    if (!reclass) return;
    setReclass({ ...reclass, salvando: true, err: "" });
    try {
      const res = await fetch("/api/fiscal/reclassificar-nf", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nf_id: reclass.d.id, fazenda_id: reclass.d.fazenda_id, operacao_gerencial_id: reclass.op || null, centro_custo_id: reclass.cc || null }),
      });
      const json = await res.json() as { ok: boolean; error?: string };
      if (!json.ok) throw new Error(json.error ?? "Erro ao reclassificar");
      setNfDetalhe(prev => { const n = { ...prev }; delete n[reclass.d.id]; return n; });
      setReclass(null);
      recarregar();
    } catch (e: unknown) {
      setReclass(r => r ? { ...r, salvando: false, err: e instanceof Error ? e.message : "Erro ao reclassificar" } : r);
    }
  }

  // CT-e recebido do SIEG (frete contratado, Seção 381): abre a janela de processamento, não o detalhe do CT-e emitido
  const [cteEntradaId, setCteEntradaId] = useState<string | null>(null);
  const [cteNovo, setCteNovo] = useState(false);
  function abrirPopover(d: RelDocFiscal, x: number, y: number) {
    if (d.origem_tabela === "cte_entradas") { setCteEntradaId(d.id); return; }
    setPopover(p => p?.d.id === d.id ? null : { d, x, y });
    if (d.tipo_doc === "NF" && !nfDetalhe[d.id]) {
      setNfDetalheCarregando(d.id);
      supabase.from("nf_entradas")
        .select("id, status, tipo_entrada, origem, cnpj_destino, chave_acesso, manifestacao_tipo, operacao_gerencial_id, centro_custo_id")
        .eq("id", d.id).maybeSingle()
        .then(({ data }) => {
          if (data) setNfDetalhe(prev => ({ ...prev, [d.id]: data as NfDetalhe }));
          setNfDetalheCarregando(null);
        });
    }
    if (d.tipo_doc === "CTE" && !cteDetalhe[d.id]) {
      setCteDetalheCarregando(d.id);
      supabase.from("ctes")
        .select("id, remetente_nome, destinatario_nome, municipio_origem, uf_origem, municipio_destino, uf_destino, veiculo_placa, motorista_nome, peso_bruto_kg, valor_frete")
        .eq("id", d.id).maybeSingle()
        .then(({ data }) => {
          if (data) setCteDetalhe(prev => ({ ...prev, [d.id]: data as CteDetalhe }));
          setCteDetalheCarregando(null);
        });
    }
  }

  // Abrir a NF direto (duplo clique / barra de seleção), sem depender do painel da linha
  function abrirDocumento(d: RelDocFiscal) {
    if (d.origem_tabela === "cte_entradas") { setCteEntradaId(d.id); return; }
    if (d.tipo_doc === "NF") setModalNf({ id: d.id });
    else if (d.tipo_doc === "NFS") setModalNfs({ id: d.id, viewOnly: d.status_normalizado !== "pendente" });
    else abrirPopover(d, window.innerWidth / 2, 120);
  }

  // Baixar o XML das NF-e de fornecedor: uma nota → .xml; várias → .zip (notas sem XML listadas em SEM-XML.txt)
  const [baixandoXml, setBaixandoXml] = useState(false);
  async function baixarXmls(lista: RelDocFiscal[]) {
    const nfs = lista.filter(l => l.tipo_doc === "NF" && l.origem_tabela === "nf_entradas");
    if (!nfs.length) { alert("Selecione NF de Produtos (NF-e) para baixar o XML. NFS e CT-e não entram aqui."); return; }
    setBaixandoXml(true);
    try {
      const res = await fetch("/api/fiscal/xml-nf-entrada", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: nfs.map(n => n.id) }),
      });
      if (!res.ok) { const j = await res.json().catch(() => ({})) as { error?: string }; alert(j.error ?? `Não foi possível baixar o XML (erro ${res.status}).`); return; }
      const blob = await res.blob();
      const nome = res.headers.get("X-Arquivo") || (nfs.length === 1 ? "nfe.xml" : "xml-nfe.zip");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = nome;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      const semXml = Number(res.headers.get("X-Sem-Xml") || 0);
      if (semXml > 0) alert(`${semXml} nota${semXml > 1 ? "s" : ""} sem XML guardado no Arato (lançada${semXml > 1 ? "s" : ""} à mão). A lista está no arquivo SEM-XML.txt dentro do ZIP.`);
    } finally {
      setBaixandoXml(false);
    }
  }

  // Excluir NF de Produtos ainda não processada (rascunho): nada de estoque nem título a desfazer.
  // Mesma rota da ficha da NF (🗑 Excluir), que também recalcula a entrega do pedido ligado.
  async function excluirNfsPendentes(lista: RelDocFiscal[]) {
    const pend = lista.filter(l => l.tipo_doc === "NF" && l.status_normalizado === "pendente");
    if (!pend.length) { alert("Só NF de Produtos pendente (não processada) pode ser excluída por aqui. NF processada: abra e use Estornar."); return; }
    const nomes = pend.slice(0, 5).map(l => `nº ${l.numero ?? "—"} — ${l.participante_nome ?? "sem emitente"}`).join("\n");
    if (!(await confirmarAcao({ titulo: `Excluir ${pend.length} NF pendente${pend.length > 1 ? "s" : ""}?`, mensagem: `${nomes}${pend.length > 5 ? "\n…" : ""}\n\nAinda não processadas: nenhum estoque nem título a desfazer.`, perigo: true }))) return;
    const falhas: string[] = [];
    for (const l of pend) {
      const res = await fetch("/api/compras/excluir-nf", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nf_id: l.id, fazenda_id: l.fazenda_id }),
      });
      if (!res.ok) { const j = await res.json().catch(() => ({})) as { error?: string }; falhas.push(`nº ${l.numero ?? "—"}: ${j.error ?? `erro ${res.status}`}`); }
    }
    setPopover(null);
    setSelecionados(new Set());
    await carregar();
    if (falhas.length) alert(`Não foi possível excluir:\n${falhas.join("\n")}`);
  }

  async function estornarNfGrid(d: RelDocFiscal) {
    const ok = confirm(
      `Estornar NF ${d.numero}?\n\n` +
      `Isso irá:\n• Reverter todo o estoque creditado por esta NF\n• Cancelar o lançamento financeiro (CP) associado\n• Retornar a NF para "Rascunho" para reprocessamento\n\n` +
      `Use isto se o estoque ficou duplicado ou incorreto.`
    );
    if (!ok) return;
    try {
      // Rota com service_role; NF paga no cartão pede a confirmação do estorno no cartão antes
      const r = await estornarNfComConfirmacao(d.id);
      if (r.cancelado) return;
      if (!r.ok) throw new Error(r.error ?? "Erro ao estornar NF");
      alert(`NF ${d.numero} estornada. O estoque foi revertido. Reabra a NF para corrigir os itens e reprocessar.`);
      setPopover(null);
      recarregar();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "Erro ao estornar NF");
    }
  }

  // Estorno da NFS direto da lista, como o da NF (mesma rota do botão Estornar do modal da NFS)
  async function estornarNfsGrid(d: RelDocFiscal) {
    if (!confirm(`Estornar NFS-e ${d.numero}?\n\nIsso irá:\n• Cancelar o lançamento financeiro (CP) associado\n• Retornar a NFS-e para "Pendente" para reprocessamento`)) return;
    try {
      const res = await fetch("/api/compras/estornar-nf-servico", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nf_id: d.id }) });
      if (!res.ok) {
        const json = await res.json().catch(() => ({})) as { error?: string };
        throw new Error(json.error ?? `Erro HTTP ${res.status}`);
      }
      alert(`NFS-e ${d.numero} estornada. Ela voltou para Pendente — abra para corrigir e processar de novo.`);
      setPopover(null);
      recarregar();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "Erro ao estornar NFS-e");
    }
  }

  // ── Impressão de CT-e (DACTE) e NFS (espelho) — a NF de produtos imprime pelo DANFE ──
  // A janela abre já no clique (depois de um await o navegador bloqueia o pop-up) e recebe o documento quando ele chega.
  async function imprimirDocumento(d: RelDocFiscal) {
    const tabela = d.origem_tabela;
    if (!["cte_entradas", "ctes", "nf_servicos"].includes(tabela)) { alert("Impressão não disponível para este documento."); return; }
    const win = window.open("", "_blank", "width=900,height=700");
    if (!win) { alert("O navegador bloqueou a janela de impressão. Permita pop-ups para este site."); return; }
    win.document.write("<p style=\"font-family:Arial;font-size:13px;margin:24px\">Preparando a impressão…</p>");
    try {
      const r = await fetch(`/api/fiscal/impressao-documento?tabela=${tabela}&id=${d.id}`, { cache: "no-store" });
      const j = await r.json() as { ok?: boolean; error?: string; registro?: Record<string, unknown>; xml?: string | null; prestador?: Parameters<typeof htmlEspelhosNfs>[0][number]["prest"] };
      if (!j.ok || !j.registro) throw new Error(j.error ?? "Não foi possível preparar a impressão.");
      let html: string;
      if (tabela === "nf_servicos") {
        html = htmlEspelhosNfs([{ r: j.registro, prest: j.prestador }]);
      } else if (tabela === "ctes") {
        // CT-e emitido pela própria fazenda: mesmo DACTE da tela de CT-e (dados gravados + logo do cliente)
        html = htmlDacte(j.registro as unknown as DadosDacte, logoCliente, j.xml ? dacteDoXml(j.xml)?.rntrc : null);
      } else {
        const status = /^cancelad/.test(String(j.registro.status ?? "")) ? "cancelado" : "autorizado";
        const x = (j.xml ? dacteDoXml(j.xml, status) : null) ?? dacteDoRegistro(j.registro);
        html = htmlDacte(x.dados, null, x.rntrc);
      }
      win.document.open(); win.document.write(html); win.document.close();
    } catch (e) {
      win.close();
      alert(e instanceof Error ? e.message : "Não foi possível preparar a impressão.");
    }
  }

  // ── Manifestação SIEG — dentro do popover (nunca foi parte do wizard na
  // tela antiga; é um controle só de grid/lista, não do modal de edição) ──
  const [manDropdown, setManDropdown] = useState<string | null>(null);
  const [siegBusy,  setSiegBusy]  = useState<Record<string, boolean>>({});
  const [siegErros, setSiegErros] = useState<Record<string, string>>({});
  const [siegJustModal, setSiegJustModal] = useState<{ d: RelDocFiscal; tipo: number } | null>(null);
  const [siegJustText,  setSiegJustText]  = useState("");

  async function executarManifestacao(d: RelDocFiscal, nf: NfDetalhe, tipo: number, justificativa?: string) {
    if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Executar manifestacao)", perigo: false }))) return;
    setSiegBusy(p => ({ ...p, [d.id]: true }));
    setSiegErros(p => { const n = { ...p }; delete n[d.id]; return n; });
    try {
      const res = await fetch("/api/integracoes/sieg-manifestar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fazenda_id: d.fazenda_id, nf_id: d.id, chave_acesso: nf.chave_acesso, cnpj_destinatario: nf.cnpj_destino, tipo, justificativa }),
      });
      const j = await res.json() as Record<string, unknown>;
      if (j.erro) {
        setSiegErros(p => ({ ...p, [d.id]: String(j.erro) }));
      } else {
        setNfDetalhe(prev => ({ ...prev, [d.id]: { ...nf, manifestacao_tipo: tipo } }));
      }
    } catch (e) { setSiegErros(p => ({ ...p, [d.id]: String(e) })); }
    finally { setSiegBusy(p => ({ ...p, [d.id]: false })); }
  }

  function manifestar(d: RelDocFiscal, nf: NfDetalhe, tipo: number) {
    if (!nf.cnpj_destino) { setSiegErros(p => ({ ...p, [d.id]: "NF sem CNPJ de destinatário — manifeste pela tela antiga (/compras/nf)." })); return; }
    const m = MAN_CFG.find(x => x.tipo === tipo)!;
    if (m.justObrig) { setSiegJustModal({ d, tipo }); setSiegJustText(""); return; }
    executarManifestacao(d, nf, tipo);
  }

  // Busca na tela (sem precisar atualizar), no campo escolhido. Número: só os dígitos, sem zeros à esquerda
  // ("001215" acha "1215"); nomes sem acento/maiúscula; CNPJ/chave pelos dígitos.
  const semZeros = (v: unknown) => String(v ?? "").replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  const normTxt = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const casaBusca = (d: RelDocFiscal) => {
    const t = fBusca.trim(), tn = normTxt(t), td = t.replace(/\D/g, "");
    const num = () => !!semZeros(t) && semZeros(d.numero).includes(semZeros(t));
    const nome = (n: unknown, doc: unknown) => normTxt(n).includes(tn) || (td.length >= 3 && String(doc ?? "").replace(/\D/g, "").includes(td));
    const chave = () => td.length >= 3 && String(d.chave ?? "").includes(td);
    if (fBuscaEm === "numero") return num();
    if (fBuscaEm === "emitente") return nome(d.participante_nome, d.participante_cnpj);
    if (fBuscaEm === "destinatario") return nome(d.destinatario_nome, d.destinatario_cnpj);
    if (fBuscaEm === "chave") return chave();
    return num() || nome(d.participante_nome, d.participante_cnpj) || nome(d.destinatario_nome, d.destinatario_cnpj) || chave();
  };
  // "Pré-lançada": NF pendente com itens já associados (pelas Regras de Classificação na importação ou pelo usuário).
  // Continua pendente — nada no estoque nem no financeiro até alguém conferir, apontar ano-safra/ciclo e processar.
  const [preLanc, setPreLanc] = useState<Record<string, { ok: number; total: number }>>({});
  useEffect(() => {
    const ids = (resultado ?? []).filter(d => d.tipo_doc === "NF" && d.origem_tabela === "nf_entradas" && d.status_normalizado === "pendente").map(d => d.id);
    if (!ids.length) { setPreLanc({}); return; }
    let vivo = true;
    (async () => {
      const mapa: Record<string, { ok: number; total: number }> = {};
      for (let i = 0; i < ids.length; i += 150) {
        const lote = ids.slice(i, i + 150);
        for (let de = 0; ; de += 1000) {
          const { data, error } = await supabase.from("nf_entrada_itens").select("id, nf_entrada_id, insumo_id, centro_custo_id, tipo_apropiacao")
            .in("nf_entrada_id", lote).order("id").range(de, de + 999);
          if (error || !vivo) return;
          for (const it of data ?? []) {
            const m = (mapa[it.nf_entrada_id as string] ??= { ok: 0, total: 0 });
            m.total++;
            if (it.insumo_id || (it.tipo_apropiacao === "direto" && it.centro_custo_id)) m.ok++;
          }
          if (!data || data.length < 1000) break;
        }
      }
      if (vivo) setPreLanc(mapa);
    })();
    return () => { vivo = false; };
  }, [resultado]);

  const linhas = (resultado ?? []).filter(d => {
    if (fTipo.size > 0 && !fTipo.has(d.tipo_doc)) return false;
    if (fStatus.size > 0 && !fStatus.has(d.status_normalizado ?? "")) return false;
    if (fTipoEntrada.size > 0 && !fTipoEntrada.has(d.tipo_entrada ?? "")) return false;
    if (fOrigem.size > 0 && !fOrigem.has(d.origem_doc ?? "")) return false;
    if (fDestinatario.size > 0 && !fDestinatario.has(d.destinatario_nome ?? "")) return false;
    if (fBusca.trim() && !casaBusca(d)) return false;
    return true;
  });

  // Valor de cada coluna para ordenar (clique no cabeçalho)
  const CHAVE_ORDEM: Record<string, (d: RelDocFiscal) => string | number> = {
    "Tipo": d => d.tipo_doc, "Emissão": d => d.data_doc ?? "", "Número": d => Number(String(d.numero ?? "").replace(/\D/g, "")) || 0,
    "Série": d => Number(d.serie ?? 0) || 0, "Emitente": d => (d.participante_nome ?? "").toLowerCase(),
    "Destinatário": d => (d.destinatario_nome ?? "").toLowerCase(), "CFOP": d => d.cfop ?? "", "Entrada": d => d.data_entrada ?? "",
    "Tipo de Entrada": d => d.tipo_entrada ?? "", "Origem": d => d.origem_doc ?? "", "Operação NF": d => (d.natureza_operacao ?? "").toLowerCase(),
    "Valor": d => d.valor_total ?? 0, "Status": d => d.status_normalizado ?? "",
  };
  const chaveOrdem = CHAVE_ORDEM[ordem.col];
  if (chaveOrdem) linhas.sort((a, b) => {
    const va = chaveOrdem(a), vb = chaveOrdem(b);
    const c = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "pt-BR");
    return (ordem.asc ? c : -c) || a.id.localeCompare(b.id);
  });
  const opcoesDestinatario = [...new Set((resultado ?? []).map(d => d.destinatario_nome ?? "").filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "pt-BR")).map(n => ({ v: n, label: n }));

  const porTipo = TIPO_OPCOES.map(t => ({ ...t, qtd: linhas.filter(l => l.tipo_doc === t.v).length, total: linhas.filter(l => l.tipo_doc === t.v).reduce((s, l) => s + (l.valor_total ?? 0), 0) }));

  return (
    <div data-arato-page="true" style={{ minHeight: "100vh", background: "#F4F6FA", fontFamily: "system-ui, sans-serif", fontSize: 13 }}>
      <TopNav />
      <div style={{ maxWidth: "100%", margin: "0 auto", padding: "14px 20px" }}>

        <OperationalHeading data-arato-page-heading="true" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
          <div>
            <h1 data-arato-h1="true" style={{ margin: 0, fontSize: 18, color: "#0B2D50" }}>Documentos Fiscais</h1>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <OperationalButton data-arato-button="primary" onClick={() => setModalNf({ id: null })} style={{ ...inp, background: "#0C447C", color: "#fff", fontWeight: 600, cursor: "pointer" }}>
              + Nova NF de Produtos
            </OperationalButton>
            <OperationalButton data-arato-button="primary" onClick={() => setModalNfs({ id: null })} style={{ ...inp, background: "#5B21B6", color: "#fff", fontWeight: 600, cursor: "pointer" }}>
              + Nova NF de Serviço
            </OperationalButton>
            <OperationalButton data-arato-button="primary" onClick={() => setCteNovo(true)} style={{ ...inp, background: "#C9921B", color: "#fff", fontWeight: 600, cursor: "pointer" }}>
              + CT-e de Frete
            </OperationalButton>
          </div>
        </OperationalHeading>

        {/* ── Barra de filtros sempre visível ── */}
        <OperationalFilters data-arato-panel="true" data-arato-filters="true" style={{ background: "#fff", border: "0.5px solid #DDE2EE", borderRadius: 10, padding: "10px 14px", marginBottom: 10, display: "flex", flexWrap: "wrap", gap: 14, alignItems: "flex-end" }}>
          <div style={{ flex: "1 1 260px", minWidth: 240 }}>
            <label data-arato-label="true" style={lblMini}>Buscar</label>
            <div style={{ display: "flex", gap: 6 }}>
              <select value={fBuscaEm} onChange={e => setFBuscaEm(e.target.value as typeof fBuscaEm)} title="Em que campo buscar"
                style={{ ...inp, cursor: "pointer", flex: "0 0 auto" }}>
                <option value="tudo">Tudo</option>
                <option value="numero">Nº da NF</option>
                <option value="emitente">Emitente</option>
                <option value="destinatario">Destinatário</option>
                <option value="chave">Chave</option>
              </select>
              <input value={fBusca} onChange={e => setFBusca(e.target.value)} inputMode={fBuscaEm === "numero" || fBuscaEm === "chave" ? "numeric" : undefined}
                placeholder={{ tudo: "número, nome, CNPJ ou chave", numero: "nº da NF, NFS-e ou CT-e", emitente: "nome ou CNPJ do emitente", destinatario: "nome ou CNPJ do destinatário", chave: "chave de acesso" }[fBuscaEm]}
                style={{ ...inp, flex: 1, minWidth: 0, boxSizing: "border-box" }} />
            </div>
          </div>
          <FiltroDropdown
            label="Tipo"
            opcoes={TIPO_OPCOES}
            selecionado={fTipo}
            onToggle={v => toggle(fTipo, setFTipo, v)}
            onLimpar={() => setFTipo(new Set())}
            aberto={dropdownAberto === "tipo"}
            onAbrirFechar={() => setDropdownAberto(p => p === "tipo" ? null : "tipo")}
          />
          <FiltroDropdown
            label="Status"
            opcoes={STATUS_OPCOES}
            selecionado={fStatus}
            onToggle={v => toggle(fStatus, setFStatus, v)}
            onLimpar={() => setFStatus(new Set())}
            aberto={dropdownAberto === "status"}
            onAbrirFechar={() => setDropdownAberto(p => p === "status" ? null : "status")}
          />
          <FiltroDropdown
            label="Tipo de Entrada"
            opcoes={TIPO_ENTRADA_OPCOES}
            selecionado={fTipoEntrada}
            onToggle={v => toggle(fTipoEntrada, setFTipoEntrada, v)}
            onLimpar={() => setFTipoEntrada(new Set())}
            aberto={dropdownAberto === "tipoEntrada"}
            onAbrirFechar={() => setDropdownAberto(p => p === "tipoEntrada" ? null : "tipoEntrada")}
          />
          <FiltroDropdown
            label="Origem"
            opcoes={ORIGEM_OPCOES}
            selecionado={fOrigem}
            onToggle={v => toggle(fOrigem, setFOrigem, v)}
            onLimpar={() => setFOrigem(new Set())}
            aberto={dropdownAberto === "origem"}
            onAbrirFechar={() => setDropdownAberto(p => p === "origem" ? null : "origem")}
          />
          <FiltroDropdown
            label="Destinatário"
            comBusca
            opcoes={opcoesDestinatario}
            selecionado={fDestinatario}
            onToggle={v => toggle(fDestinatario, setFDestinatario, v)}
            onLimpar={() => setFDestinatario(new Set())}
            aberto={dropdownAberto === "destinatario"}
            onAbrirFechar={() => setDropdownAberto(p => p === "destinatario" ? null : "destinatario")}
          />
          <div>
            <label data-arato-label="true" style={lblMini}>Data de</label>
            <InputData type="date" value={fDataDe} onChange={e => setFDataDe(e.target.value)} style={inp} />
          </div>
          <div>
            <label data-arato-label="true" style={lblMini}>até</label>
            <InputData type="date" value={fDataAte} onChange={e => setFDataAte(e.target.value)} style={inp} />
          </div>
          <OperationalButton data-arato-button="primary" onClick={carregar} disabled={carregando} style={{ ...inp, background: "#2A2A2A", color: "#fff", fontWeight: 600, cursor: "pointer" }}>
            {carregando ? "Atualizando..." : "↻ Atualizar"}
          </OperationalButton>
        </OperationalFilters>

        {erro && (
          <div style={{ background: "#FCEBEB", border: "0.5px solid #E24B4A60", borderRadius: 8, padding: "10px 14px", marginBottom: 10, color: "#791F1F" }}>
            {erro}
          </div>
        )}

        <div data-arato-kpis="true" data-arato-statistic="display" style={{ display: "flex", gap: 12, marginBottom: 10, flexWrap: "wrap" }}>
          {porTipo.map(t => (
            <div key={t.v} style={{ background: "#fff", border: "0.5px solid #DDE2EE", borderRadius: 10, padding: "8px 14px", flex: "1 1 160px" }}>
              <span style={{ fontSize: 10, fontWeight: 700, background: t.bg, color: t.color, padding: "2px 8px", borderRadius: 6 }}>{t.label}</span>
              <div style={{ fontSize: 16, fontWeight: 700, marginTop: 4 }}>{t.qtd}</div>
              <div style={{ fontSize: 11, color: "#888" }}>{fmtBRL(t.total)}</div>
            </div>
          ))}
        </div>

        {/* ── Barra de ações em lote — só quando há seleção ── */}
        {selecionados.size > 0 && (() => {
          const sel = linhas.filter(l => selecionados.has(l.id));
          const selPendentesNf = sel.filter(l => l.tipo_doc === "NF" && l.status_normalizado === "pendente");
          return (
            <div style={{ background: "#111111", borderRadius: 10, padding: "10px 18px", marginBottom: 12, display: "flex", alignItems: "center", gap: 14 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: "#fff" }}>
                {sel.length} selecionada{sel.length > 1 ? "s" : ""}
              </span>
              <OperationalButton data-arato-button="secondary"
                onClick={() => {
                  if (!selPendentesNf.length) { alert("Nenhuma NF pendente selecionada para processar."); return; }
                  // Lote é de um fornecedor só: a OG, o centro de custo e o pedido valem para todas as NFs
                  const forns = [...new Map(selPendentesNf.map(l => [(l.participante_cnpj ?? "").replace(/\D/g, "") || `nome:${l.participante_nome ?? ""}`, l.participante_nome ?? "sem emitente"])).values()];
                  if (forns.length > 1) {
                    alert(`O processamento em lote é de um fornecedor só, e a seleção tem ${forns.length}: ${forns.slice(0, 4).join(", ")}${forns.length > 4 ? "…" : ""}.\n\nSelecione as NFs de um fornecedor por vez.`);
                    return;
                  }
                  setModalLote(true);
                }}
                style={{ padding: "6px 16px", background: "#fff", color: "#111111", border: "none", borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: "pointer" }}
              >
                ⚡ Processar em lote
              </OperationalButton>
              {sel.length === 1 && (
                <OperationalButton data-arato-button="secondary" onClick={() => abrirDocumento(sel[0])}
                  style={{ padding: "6px 16px", background: "transparent", color: "#fff", border: "0.5px solid rgba(255,255,255,0.5)", borderRadius: 8, fontWeight: 600, fontSize: 12, cursor: "pointer" }}>
                  Abrir
                </OperationalButton>
              )}
              {sel.some(l => l.tipo_doc === "NF" && l.origem_tabela === "nf_entradas") && (
                <OperationalButton data-arato-button="secondary" disabled={baixandoXml} onClick={() => baixarXmls(sel)}
                  title="Baixa o XML das NF-e selecionadas (uma nota: .xml; várias: .zip)"
                  style={{ padding: "6px 16px", background: "transparent", color: "#fff", border: "0.5px solid rgba(255,255,255,0.5)", borderRadius: 8, fontWeight: 600, fontSize: 12, cursor: baixandoXml ? "wait" : "pointer" }}>
                  {baixandoXml ? "Baixando…" : "⬇ XML"}
                </OperationalButton>
              )}
              {selPendentesNf.length > 0 && (
                <OperationalButton data-arato-button="danger" onClick={() => excluirNfsPendentes(selPendentesNf)}
                  style={{ padding: "6px 16px", background: "transparent", color: "#FCA5A5", border: "0.5px solid #FCA5A5", borderRadius: 8, fontWeight: 600, fontSize: 12, cursor: "pointer" }}>
                  🗑 Excluir pendente{selPendentesNf.length > 1 ? `s (${selPendentesNf.length})` : ""}
                </OperationalButton>
              )}
              <OperationalButton data-arato-button="secondary"
                onClick={async () => {
                  // Imprime os DANFEs das NFs selecionadas (um PDF único, um diálogo de impressão).
                  // A janela é aberta já no clique, senão o navegador bloqueia o pop-up.
                  const comDanfe = sel.filter(n => n.tipo_doc === "NF" && n.chave);
                  if (comDanfe.length === 0) { alert("Nenhuma NF selecionada tem DANFE. CT-e e NFS são impressos um a um: clique na linha e use Imprimir DACTE / Imprimir NFS."); return; }
                  const semDanfe = sel.length - comDanfe.length;
                  const win = window.open("", "_blank");
                  if (!win) { alert("O navegador bloqueou a janela de impressão. Permita pop-ups para este site."); return; }
                  win.document.write("<p style=\"font-family:Arial;font-size:13px;margin:24px\">Gerando DANFEs…</p>");
                  try {
                    const res = await fetch("/api/fiscal/danfe-lote", {
                      method: "POST", headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ itens: comDanfe.map(n => ({ chave: n.chave as string, fazenda_id: n.fazenda_id })) }),
                    });
                    if (!res.ok) {
                      const j = await res.json().catch(() => ({})) as { error?: string };
                      throw new Error(j.error ?? "Erro ao gerar DANFEs");
                    }
                    const blob = await res.blob();
                    const url = URL.createObjectURL(blob);
                    win.location.href = url;
                    win.addEventListener?.("load", () => win.print());
                    if (semDanfe > 0) alert(`${semDanfe} documento(s) da seleção não têm DANFE e ficaram de fora.`);
                  } catch (e) {
                    win.close();
                    alert(e instanceof Error ? e.message : "Erro ao gerar DANFEs");
                  }
                }}
                style={{ padding: "6px 16px", background: "transparent", color: "#fff", border: "0.5px solid rgba(255,255,255,0.5)", borderRadius: 8, fontWeight: 600, fontSize: 12, cursor: "pointer" }}
              >
                🖨 Imprimir
              </OperationalButton>
              <OperationalButton data-arato-button="secondary"
                onClick={() => setSelecionados(new Set())}
                style={{ padding: "6px 12px", background: "transparent", color: "rgba(255,255,255,0.7)", border: "0.5px solid rgba(255,255,255,0.3)", borderRadius: 8, fontSize: 12, cursor: "pointer" }}
              >
                Limpar seleção
              </OperationalButton>
            </div>
          );
        })()}

        <OperationalFilters data-arato-filters="true" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10, fontSize: 12, color: "#555" }}>
          <span style={{ fontWeight: 600 }}>SIEG</span>
          <span style={{ color: "#888" }}>busca pela emissão no período do filtro acima{!fDataDe && !fDataAte ? " (sem datas: últimos 30 dias)" : ""}</span>
          <label data-arato-label="true" style={{ display: "flex", alignItems: "center", gap: 5, cursor: "pointer", userSelect: "none" }}>
            <input type="checkbox" checked={siegForce} onChange={e => setSiegForce(e.target.checked)} style={{ cursor: "pointer" }} />
            Forçar re-importação
          </label>
          <OperationalButton data-arato-button="primary" onClick={sincronizarSieg} disabled={siegSyncing} style={{ padding: "5px 12px", borderRadius: 6, border: "none", background: "#111111", color: "#fff", fontWeight: 600, fontSize: 12, cursor: siegSyncing ? "default" : "pointer" }}>
            {siegSyncing ? "Sincronizando…" : "⟳ Sincronizar SIEG"}
          </OperationalButton>
          <OperationalButton data-arato-button="secondary" onClick={() => setLocalizarNf(true)} disabled={siegSyncing || !fazendaId}>Localizar NF-e</OperationalButton>
          {siegMsg && <span style={{ color: siegMsg.startsWith("✗") ? "#B91C1C" : siegMsg.startsWith("⚠") ? "#7A4300" : "#1A6B3C" }}>{siegMsg}</span>}
        </OperationalFilters>

        <div data-arato-grid-container="true" style={{ background: "#fff", border: "0.5px solid #DDE2EE", borderRadius: 12, overflow: "auto", maxHeight: "calc(100vh - 290px)" }}>
          <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
            <colgroup>
              <col style={{ width: 32 }} />    {/* checkbox */}
              <col style={{ width: 54 }} />    {/* Tipo — abreviado */}
              <col style={{ width: 76 }} />    {/* Emissão */}
              <col style={{ width: 78 }} />    {/* Número */}
              <col style={{ width: 46 }} />    {/* Série */}
              <col style={{ width: "16%" }} /> {/* Emitente — flex */}
              <col style={{ width: "16%" }} /> {/* Destinatário — flex */}
              <col style={{ width: 56 }} />    {/* CFOP */}
              <col style={{ width: 76 }} />    {/* Entrada */}
              <col style={{ width: 100 }} />   {/* Tipo (entrada) */}
              <col style={{ width: 64 }} />    {/* Origem */}
              <col style={{ width: "14%" }} /> {/* Operação NF — flex */}
              <col style={{ width: 96 }} />    {/* Parcelamento */}
              <col style={{ width: 110 }} />   {/* Valor */}
              <col style={{ width: 190 }} />   {/* Status + Abrir/XML/Excluir da NF */}
            </colgroup>
            <thead>
              <tr style={{ background: "#F4F6FA", position: "sticky", top: 0, zIndex: 1 }}>
                <th style={{ padding: "7px 10px", borderBottom: "0.5px solid #DDE2EE", background: "#F4F6FA" }}>
                  <input
                    type="checkbox"
                    checked={linhas.some(l => l.tipo_doc === "NF") && linhas.filter(l => l.tipo_doc === "NF").every(l => selecionados.has(l.id))}
                    onChange={e => {
                      const idsNf = linhas.filter(l => l.tipo_doc === "NF").map(l => l.id);
                      setSelecionados(e.target.checked ? new Set(idsNf) : new Set());
                    }}
                    style={{ cursor: "pointer" }}
                  />
                </th>
                {/* A 2ª coluna "Tipo" é o tipo de entrada: chave própria para ordenar, mesmo rótulo na tela */}
                {["Tipo", "Emissão", "Número", "Série", "Emitente", "Destinatário", "CFOP", "Entrada", "Tipo de Entrada", "Origem", "Operação NF", "Parcelamento", "Valor", "Status"].map(h => {
                  const ordenavel = !!CHAVE_ORDEM[h];
                  const ativa = ordem.col === h;
                  return (
                    <th key={h} title={ordenavel ? "Clique para ordenar" : undefined}
                      onClick={ordenavel ? () => setOrdem(p => ({ col: h, asc: p.col === h ? !p.asc : h === "Emissão" || h === "Entrada" || h === "Valor" ? false : true })) : undefined}
                      style={{ padding: "7px 10px", textAlign: "left", fontSize: 10, fontWeight: 700, color: ativa ? "#0B2D50" : "#555", borderBottom: "0.5px solid #DDE2EE", whiteSpace: "nowrap", background: "#F4F6FA", cursor: ordenavel ? "pointer" : "default", userSelect: "none" }}>
                      {h === "Tipo de Entrada" ? "Tipo" : h}{ativa ? (ordem.asc ? " ▲" : " ▼") : ""}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {carregando && (
                <tr><td colSpan={15} style={{ padding: 32, textAlign: "center", color: "#888" }}>Carregando...</td></tr>
              )}
              {!carregando && linhas.slice(0, qtdVisivel).map(d => {
                const tm = TIPO_OPCOES.find(t => t.v === d.tipo_doc);
                const sm = STATUS_OPCOES.find(s => s.v === d.status_normalizado);
                return (
                  <tr key={d.id}
                    onClick={e => {
                      if ((e.target as HTMLElement).closest("button,input,select,a")) return;
                      abrirPopover(d, e.clientX, e.clientY);
                    }}
                    onDoubleClick={e => {
                      if ((e.target as HTMLElement).closest("button,input,select,a")) return;
                      setPopover(null);
                      abrirDocumento(d);
                    }}
                    title="Clique: resumo e ações · Duplo clique: abrir"
                    style={{ borderBottom: "0.5px solid #F0F2F7", background: selecionados.has(d.id) ? "#F2F2F2" : undefined, cursor: "pointer" }}>
                    <td style={{ padding: "7px 10px" }} onClick={e => e.stopPropagation()}>
                      {d.tipo_doc === "NF" && (
                        <input
                          type="checkbox"
                          checked={selecionados.has(d.id)}
                          onChange={e => {
                            setSelecionados(prev => {
                              const next = new Set(prev);
                              if (e.target.checked) next.add(d.id); else next.delete(d.id);
                              return next;
                            });
                          }}
                          style={{ cursor: "pointer" }}
                        />
                      )}
                    </td>
                    <td style={{ padding: "7px 10px" }}>
                      <span style={{ fontSize: 10, fontWeight: 700, background: tm?.bg ?? "#eee", color: tm?.color ?? "#555", padding: "2px 7px", borderRadius: 6 }}>{TIPO_GRID_LABEL[d.tipo_doc] ?? d.tipo_doc}</span>
                    </td>
                    <td style={{ padding: "7px 10px", whiteSpace: "nowrap" }}>{fmtData(d.data_doc)}</td>
                    <td style={{ padding: "7px 10px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.numero ?? "—"}</td>
                    <td style={{ padding: "7px 10px" }}>{d.serie ?? "—"}</td>
                    <td style={{ padding: "7px 10px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={[d.participante_nome, d.participante_cnpj].filter(Boolean).join(" — ") || undefined}>
                      {d.participante_nome ?? "—"}
                      {d.participante_cnpj && <span style={{ color: "#888", fontFamily: "monospace", fontSize: 10, marginLeft: 6 }}>{d.participante_cnpj}</span>}
                    </td>
                    <td style={{ padding: "7px 10px", fontSize: 11, overflow: "hidden" }}>
                      {d.destinatario_nome
                        ? <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.destinatario_nome}</div>
                        : <span style={{ color: "#888" }}>—</span>}
                    </td>
                    <td style={{ padding: "7px 10px", color: "#888" }}>{d.cfop ?? "—"}</td>
                    <td style={{ padding: "7px 10px", color: "#888", fontSize: 11 }}>{fmtData(d.data_entrada)}</td>
                    <td style={{ padding: "7px 10px" }}>
                      {d.tipo_entrada
                        ? (() => { const tem = TIPO_ENTRADA_META[d.tipo_entrada]; return <span style={{ fontSize: 10, fontWeight: 700, background: tem?.bg ?? "#eee", color: tem?.cl ?? "#555", padding: "2px 7px", borderRadius: 6 }}>{tem?.label ?? d.tipo_entrada}</span>; })()
                        : <span style={{ color: "#888", fontSize: 11 }}>—</span>}
                    </td>
                    <td style={{ padding: "7px 10px" }}>
                      {d.origem_doc
                        ? <span style={{ fontSize: 10, fontWeight: 700, background: "#F4F6FA", color: "#555", padding: "2px 7px", borderRadius: 6, border: "0.5px solid #DDE2EE" }}>{ORIGEM_DOC_META[d.origem_doc] ?? d.origem_doc}</span>
                        : <span style={{ color: "#888", fontSize: 11 }}>—</span>}
                    </td>
                    <td style={{ padding: "7px 10px", color: "#888", fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={d.natureza_operacao ?? undefined}>{d.natureza_operacao ?? "—"}</td>
                    <td style={{ padding: "7px 10px" }}>
                      {(() => {
                        const dups = d.duplicatas_xml ?? [];
                        if (dups.length === 0) {
                          // Nota manual: sem duplicatas no XML, vale a forma de pagamento lançada (antes boleto aparecia "à vista")
                          const fp = d.forma_pagamento ?? "";
                          const rot = fp.startsWith("prazo_") ? "à prazo" : ({ cartao_credito: "cartão", barter: "barter", financiamento: "financiam.", outros: "outros" } as Record<string, string>)[fp];
                          return rot ? <span style={{ fontSize: 11, color: "#7B4A00" }}>{rot}</span> : <span style={{ fontSize: 11, color: "#888" }}>à vista</span>;
                        }
                        if (dups.length === 1) return <span style={{ fontSize: 11, color: "#7B4A00" }}>à prazo</span>;
                        return (
                          <div title={dups.map(dp => `${dp.numero || "—"}: ${fmtBRL(dp.valor)} em ${fmtData(dp.data_vencimento)}`).join("\n")}>
                            <span style={{ fontSize: 10, fontWeight: 700, background: "#EDF4FB", color: "#0B3A6B", padding: "2px 7px", borderRadius: 6 }}>{dups.length}x</span>
                          </div>
                        );
                      })()}
                    </td>
                    <td style={{ padding: "7px 10px", textAlign: "right", fontWeight: 600 }}>{fmtBRL(d.valor_total)}</td>
                    <td style={{ padding: "7px 10px" }}>
                      {(() => {
                        const pl = d.status_normalizado === "pendente" ? preLanc[d.id] : undefined;
                        if (pl && pl.ok > 0) return (
                          <span title={`${pl.ok} de ${pl.total} item(ns) já associados (Regras de Classificação ou lançamento). Falta conferir, apontar ano-safra/ciclo e processar — nada entrou no estoque nem no financeiro.`}
                            style={{ fontSize: 10, fontWeight: 700, background: "#D5E8F5", color: "#0B2D50", padding: "2px 8px", borderRadius: 8, whiteSpace: "nowrap" }}>
                            Pré-lançada{pl.ok < pl.total ? ` ${pl.ok}/${pl.total}` : ""}
                          </span>
                        );
                        return <span style={{ fontSize: 10, fontWeight: 700, background: sm?.bg ?? "#eee", color: sm?.color ?? "#555", padding: "2px 8px", borderRadius: 8 }}>{sm?.label ?? d.status_normalizado}</span>;
                      })()}
                      {/* Ações na própria linha: abrir/excluir não dependem do resumo que abre no clique (Aula 24) */}
                      {d.tipo_doc === "NF" && (
                        <button type="button" onClick={e => { e.stopPropagation(); setPopover(null); abrirDocumento(d); }} title="Abrir a NF"
                          style={{ marginLeft: 6, padding: "1px 7px", fontSize: 10, fontWeight: 600, borderRadius: 6, border: "0.5px solid #1A4870", background: "#D5E8F5", color: "#0B2D50", cursor: "pointer" }}>
                          Abrir
                        </button>
                      )}
                      {d.tipo_doc === "NF" && d.origem_tabela === "nf_entradas" && (d.chave ?? "").replace(/\D/g, "").length === 44 && (
                        <button type="button" disabled={baixandoXml} onClick={e => { e.stopPropagation(); void baixarXmls([d]); }} title="Baixar o XML desta NF-e"
                          style={{ marginLeft: 4, padding: "1px 6px", fontSize: 10, fontWeight: 600, borderRadius: 6, border: "0.5px solid #1A4870", background: "#fff", color: "#1A4870", cursor: baixandoXml ? "wait" : "pointer" }}>
                          XML
                        </button>
                      )}
                      {d.tipo_doc === "NF" && d.status_normalizado === "pendente" && (
                        <button type="button" onClick={e => { e.stopPropagation(); void excluirNfsPendentes([d]); }} title="Excluir esta NF pendente (rascunho)"
                          style={{ marginLeft: 4, padding: "1px 6px", fontSize: 10, borderRadius: 6, border: "0.5px solid #E24B4A80", background: "#FCEBEB", color: "#791F1F", cursor: "pointer" }}>
                          🗑
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!carregando && linhas.length > qtdVisivel && (
                <tr><td colSpan={15} style={{ padding: 14, textAlign: "center", color: "#555", fontSize: 12 }}>
                  Mostrando {qtdVisivel} de {linhas.length} documentos.{" "}
                  <button onClick={() => setQtdVisivel(q => q + 200)} style={{ border: "none", background: "transparent", color: "#0C447C", cursor: "pointer", fontWeight: 600, fontSize: 12 }}>Mostrar mais 200</button>
                  {" · "}
                  <button onClick={() => setQtdVisivel(linhas.length)} style={{ border: "none", background: "transparent", color: "#0C447C", cursor: "pointer", fontWeight: 600, fontSize: 12 }}>Mostrar todos</button>
                </td></tr>
              )}
              {!carregando && linhas.length === 0 && (
                <tr><td colSpan={15} style={{ padding: 32, textAlign: "center", color: "#888" }}>Nenhum documento encontrado para esse filtro.</td></tr>
              )}
            </tbody>
          </OperationalGrid>
        </div>
      </div>

      {/* ── Popover de detalhe + ações — mesmo padrão do popover de Contas a
          Pagar/Receber. Campos que antes eram coluna do grid (CNPJ do
          emitente, Processado por, Observação) ficam só aqui agora. ── */}
      {popover && (() => {
        const d = popover.d;
        const tm = TIPO_OPCOES.find(t => t.v === d.tipo_doc);
        const sm = STATUS_OPCOES.find(s => s.v === d.status_normalizado);
        const nf = nfDetalhe[d.id];
        const nfCarregando = nfDetalheCarregando === d.id;
        const cte = cteDetalhe[d.id];
        const cteCarregando = cteDetalheCarregando === d.id;
        const pendente = d.status_normalizado === "pendente";
        const processada = d.status_normalizado === "processada";
        const W = 640, H = 480;
        const top  = Math.min(popover.y + 10, (typeof window !== "undefined" ? window.innerHeight : 800) - H);
        const left = Math.max(8, Math.min(popover.x - 20, (typeof window !== "undefined" ? window.innerWidth : 1200) - W - 8));
        return (
          <>
            <div style={{ position: "fixed", inset: 0, zIndex: 1490 }} onClick={() => setPopover(null)} />
            <div data-arato-statistic="action" style={{ position: "fixed", top, left, zIndex: 1491, width: W, maxHeight: "85vh", display: "flex", background: "#fff", borderRadius: 12, boxShadow: "0 8px 32px rgba(11,45,80,0.22)", border: "0.5px solid #DDE2EE", overflow: "hidden" }}>
              {/* Conteúdo (rola sozinho; ações ficam na coluna da direita) */}
              <div style={{ flex: 1, minWidth: 0, maxHeight: "85vh", overflowY: "auto" }}>
              {/* Header */}
              <div style={{ padding: "12px 14px 10px", borderBottom: "0.5px solid #DDE2EE", background: "#F4F6FA", position: "sticky", top: 0 }}>
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 13, color: "#1a1a1a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.participante_nome ?? "—"}</div>
                    {d.participante_cnpj && <div style={{ fontSize: 11, color: "#888", marginTop: 2, fontFamily: "monospace" }}>{d.participante_cnpj}</div>}
                  </div>
                  <div style={{ display: "flex", gap: 6, flexShrink: 0, alignItems: "center" }}>
                    <span style={{ fontSize: 10, fontWeight: 700, background: tm?.bg ?? "#eee", color: tm?.color ?? "#555", padding: "2px 7px", borderRadius: 6 }}>{tm?.label ?? d.tipo_doc}</span>
                    <span style={{ fontSize: 10, padding: "2px 8px", borderRadius: 6, fontWeight: 700, background: sm?.bg ?? "#eee", color: sm?.color ?? "#555" }}>{sm?.label ?? d.status_normalizado}</span>
                    <OperationalButton data-arato-button="icon" onClick={() => setPopover(null)} style={{ background: "none", border: "none", cursor: "pointer", color: "#888", fontSize: 16, lineHeight: 1, padding: 2 }}>×</OperationalButton>
                  </div>
                </div>
              </div>

              {/* Body */}
              <div style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
                <div>
                  <div style={{ fontSize: 10, color: "#888", marginBottom: 2 }}>Valor</div>
                  <div style={{ fontWeight: 700, fontSize: 18, color: "#1A4870", fontVariantNumeric: "tabular-nums" }}>{fmtBRL(d.valor_total)}</div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px 12px", fontSize: 11 }}>
                  <div>
                    <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>{d.tipo_doc === "CTE" ? "Emissão" : "Nº / Série"}</div>
                    <div style={{ color: "#1a1a1a", fontWeight: 600 }}>{d.tipo_doc === "CTE" ? fmtData(d.data_doc) : `${d.numero ?? "—"} / ${d.serie ?? "—"}`}</div>
                  </div>
                  {d.cfop && <div>
                    <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>CFOP</div>
                    <div style={{ color: "#1a1a1a" }}>{d.cfop}</div>
                  </div>}

                  {d.tipo_doc === "NF" && (
                    <>
                      {d.destinatario_nome && <div style={{ gridColumn: "1/-1" }}>
                        <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Destinatário</div>
                        <div style={{ color: "#1a1a1a" }}>{d.destinatario_nome}{d.destinatario_cnpj && <span style={{ color: "#888", fontFamily: "monospace", marginLeft: 6 }}>{d.destinatario_cnpj}</span>}</div>
                      </div>}
                      {d.data_entrada && <div>
                        <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Entrada</div>
                        <div style={{ color: "#1a1a1a" }}>{fmtData(d.data_entrada)}</div>
                      </div>}
                      {d.tipo_entrada && <div>
                        <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Tipo</div>
                        <div style={{ color: "#1a1a1a" }}>{TIPO_ENTRADA_META[d.tipo_entrada]?.label ?? d.tipo_entrada}</div>
                      </div>}
                      {d.origem_doc && <div>
                        <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Origem</div>
                        <div style={{ color: "#1a1a1a" }}>{ORIGEM_DOC_META[d.origem_doc] ?? d.origem_doc}</div>
                      </div>}
                      {d.natureza_operacao && <div style={{ gridColumn: "1/-1" }}>
                        <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Operação NF</div>
                        <div style={{ color: "#1a1a1a" }}>{d.natureza_operacao}</div>
                      </div>}
                      {(d.duplicatas_xml?.length ?? 0) > 0 && (
                        <div style={{ gridColumn: "1/-1" }}>
                          <div style={{ color: "#888", marginBottom: 2, fontSize: 10 }}>Parcelamento</div>
                          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                            {d.duplicatas_xml!.map((dp, i) => (
                              <div key={i} style={{ display: "flex", justifyContent: "space-between", color: "#1a1a1a" }}>
                                <span>{dp.numero || `#${i + 1}`} — {fmtData(dp.data_vencimento)}</span>
                                <span style={{ fontWeight: 600 }}>{fmtBRL(dp.valor)}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {d.processado_por && <div>
                        <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Processado por</div>
                        <div style={{ color: "#1a1a1a" }}>{d.processado_por}</div>
                      </div>}
                    </>
                  )}

                  {d.tipo_doc === "CTE" && (
                    cteCarregando ? (
                      <div style={{ gridColumn: "1/-1", color: "#888" }}>Carregando detalhe…</div>
                    ) : cte ? (
                      <>
                        {cte.remetente_nome && <div>
                          <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Remetente</div>
                          <div style={{ color: "#1a1a1a" }}>{cte.remetente_nome}</div>
                        </div>}
                        {cte.destinatario_nome && <div>
                          <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Destinatário</div>
                          <div style={{ color: "#1a1a1a" }}>{cte.destinatario_nome}</div>
                        </div>}
                        {cte.municipio_origem && <div>
                          <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Origem</div>
                          <div style={{ color: "#1a1a1a" }}>{cte.municipio_origem}/{cte.uf_origem}</div>
                        </div>}
                        {cte.municipio_destino && <div>
                          <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Destino</div>
                          <div style={{ color: "#1a1a1a" }}>{cte.municipio_destino}/{cte.uf_destino}</div>
                        </div>}
                        {cte.veiculo_placa && <div>
                          <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Veículo</div>
                          <div style={{ color: "#1a1a1a" }}>{cte.veiculo_placa}</div>
                        </div>}
                        {cte.motorista_nome && <div>
                          <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Motorista</div>
                          <div style={{ color: "#1a1a1a" }}>{cte.motorista_nome}</div>
                        </div>}
                        {cte.peso_bruto_kg != null && <div>
                          <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Peso Bruto</div>
                          <div style={{ color: "#1a1a1a" }}>{cte.peso_bruto_kg.toLocaleString("pt-BR")} kg</div>
                        </div>}
                        {cte.valor_frete != null && <div>
                          <div style={{ color: "#888", marginBottom: 1, fontSize: 10 }}>Valor do Frete</div>
                          <div style={{ color: "#1a1a1a", fontWeight: 600 }}>{fmtBRL(cte.valor_frete)}</div>
                        </div>}
                      </>
                    ) : null
                  )}
                </div>

                {d.observacao && (
                  <div style={{ background: "#F4F6FA", borderRadius: 6, padding: "6px 10px", fontSize: 11, color: "#555", borderLeft: "3px solid #DDE2EE" }}>
                    {d.observacao}
                  </div>
                )}

                {/* Manifestação SIEG — só pra NF de origem SIEG, depois do detalhe carregado */}
                {d.tipo_doc === "NF" && nf?.origem === "sieg" && (() => {
                  const isBusy = siegBusy[d.id];
                  const manTipo = nf.manifestacao_tipo ?? null;
                  const manSt = manTipo !== null ? (MAN_CFG.find(m => m.tipo === manTipo)?.status ?? "pendente") : "pendente";
                  const stCfg = MAN_ST[manSt as ManStatus] ?? MAN_ST.pendente;
                  const manAberto = manDropdown === d.id;
                  return (
                    <div>
                      <div style={{ fontSize: 10, color: "#888", marginBottom: 4 }}>Manifestação (SIEG)</div>
                      <div style={{ position: "relative", display: "inline-block" }}>
                        <OperationalButton data-arato-button="secondary"
                          disabled={isBusy}
                          onClick={() => setManDropdown(manAberto ? null : d.id)}
                          style={{ padding: "4px 10px", border: `0.5px solid ${stCfg.cor}60`, borderRadius: 6, background: stCfg.bg, color: stCfg.cor, fontWeight: 700, fontSize: 11, cursor: isBusy ? "default" : "pointer", display: "flex", alignItems: "center", gap: 4 }}>
                          {isBusy ? "⏳" : stCfg.label} {!isBusy && "▾"}
                        </OperationalButton>
                        {manAberto && (
                          <div style={{ position: "absolute", left: 0, top: "calc(100% + 4px)", background: "#fff", border: "0.5px solid #DDE2EE", borderRadius: 8, boxShadow: "0 4px 16px rgba(0,0,0,0.12)", zIndex: 1495, minWidth: 160, overflow: "hidden" }}>
                            {MAN_CFG.map(m => (
                              <OperationalButton data-arato-button="toggle" key={m.tipo}
                                onClick={() => { setManDropdown(null); manifestar(d, nf, m.tipo); }}
                                style={{ display: "block", width: "100%", padding: "7px 12px", border: "none", background: m.tipo === manTipo ? m.bg : "transparent", color: m.cor, fontWeight: m.tipo === manTipo ? 700 : 600, fontSize: 11, cursor: "pointer", textAlign: "left" }}>
                                {m.tipo === manTipo ? "✓ " : ""}{m.label}
                              </OperationalButton>
                            ))}
                          </div>
                        )}
                        {siegErros[d.id] && <div style={{ fontSize: 10, color: "#E24B4A", marginTop: 4 }}>{siegErros[d.id]}</div>}
                      </div>
                    </div>
                  );
                })()}
              </div>

              </div>
              {/* Ações — coluna vertical na margem direita */}
              <div  style={{ width: 170, flexShrink: 0, padding: "12px 10px", borderLeft: "0.5px solid #DDE2EE", background: "#FAFBFD", display: "flex", flexDirection: "column", gap: 6, maxHeight: "85vh", overflowY: "auto" }}>
                {d.tipo_doc === "NF" && pendente && (
                  <OperationalButton data-arato-button="primary" onClick={() => { setPopover(null); setModalNf({ id: d.id }); }}
                    style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, background: "#1A5C38", color: "#fff", border: "none", cursor: "pointer", fontWeight: 700, fontSize: 11 }}>
                    ▶ Processar
                  </OperationalButton>
                )}
                {d.tipo_doc === "NF" && pendente && (
                  <OperationalButton data-arato-button="danger" onClick={() => excluirNfsPendentes([d])}
                    style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, background: "#FCEBEB", color: "#791F1F", border: "0.5px solid #E24B4A50", cursor: "pointer", fontWeight: 600, fontSize: 11 }}>
                    🗑 Excluir rascunho
                  </OperationalButton>
                )}
                {d.tipo_doc === "NF" && processada && (
                  <OperationalButton data-arato-button="secondary" onClick={() => { setPopover(null); setModalNf({ id: d.id }); }}
                    style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, background: "#F4F6FA", color: "#1A4870", border: "0.5px solid #DDE2EE", cursor: "pointer", fontWeight: 600, fontSize: 11 }}>
                    Abrir NF
                  </OperationalButton>
                )}
                {/* DANFE — só NF de Produtos: /api/fiscal/danfe só busca XML em
                    nf_importadas_sieg/nf_entradas, não em nf_servicos/ctes. */}
                {d.tipo_doc === "NF" && d.chave && (
                  <a href={`/api/fiscal/danfe?chave=${d.chave}&fazenda_id=${d.fazenda_id ?? ""}`}
                    target="_blank" rel="noopener noreferrer"
                    style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, background: "#F0FDF4", color: "#15803D", border: "0.5px solid #86EFAC", cursor: "pointer", fontWeight: 700, fontSize: 11, textDecoration: "none", textAlign: "center" }}>
                    ↗ DANFE
                  </a>
                )}
                {/* CT-e: DACTE (do XML; sem XML, dos dados lançados). NFS: espelho dos dados lançados (a NFS-e oficial é da prefeitura). */}
                {(d.tipo_doc === "CTE" || d.tipo_doc === "NFS") && (
                  <OperationalButton data-arato-button="secondary" onClick={() => { setPopover(null); imprimirDocumento(d); }}
                    style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, background: "#F0FDF4", color: "#15803D", border: "0.5px solid #86EFAC", cursor: "pointer", fontWeight: 700, fontSize: 11 }}>
                    🖨 {d.tipo_doc === "CTE" ? "Imprimir DACTE" : "Imprimir NFS"}
                  </OperationalButton>
                )}
                {d.tipo_doc === "NF" && processada && podeDevolverNf(nf?.tipo_entrada) && (
                  <OperationalButton data-arato-button="danger" onClick={() => { setPopover(null); setModalNf({ id: d.id, acaoInicial: "devolver" }); }}
                    style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, background: "#FCEBEB", color: "#791F1F", border: "0.5px solid #E24B4A50", cursor: "pointer", fontWeight: 600, fontSize: 11 }}>
                    ↩ Devolver
                  </OperationalButton>
                )}
                {d.tipo_doc === "NF" && processada && nf?.tipo_entrada === "insumos" && (
                  <OperationalButton data-arato-button="secondary" onClick={() => { setPopover(null); router.push(`/fiscal?aba=venda&modo=remessa&nf_entrada_id=${d.id}`); }}
                    style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, background: "#E6F1FB", color: "#1A4870", border: "0.5px solid #1A487050", cursor: "pointer", fontWeight: 600, fontSize: 11 }}>
                    🚚 Emitir NF Remessa
                  </OperationalButton>
                )}
                {d.tipo_doc === "NF" && processada && (
                  <OperationalButton data-arato-button="secondary" onClick={() => estornarNfGrid(d)}
                    style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, background: "#FEF3E2", color: "#8A4A00", border: "0.5px solid #F6C87A", cursor: "pointer", fontWeight: 600, fontSize: 11 }}>
                    ↺ Estornar
                  </OperationalButton>
                )}
                {d.tipo_doc === "NF" && processada && (
                  <OperationalButton data-arato-button="secondary" onClick={() => abrirReclassificarGrid(d)}
                    style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, background: "#FBF3E0", color: "#7A5200", border: "0.5px solid #C9921B50", cursor: "pointer", fontWeight: 600, fontSize: 11 }}>
                    🏷 Reclassificar
                  </OperationalButton>
                )}
                {/* NFS com os mesmos botões da NF: pendente → Processar; processada → Abrir + Estornar */}
                {d.tipo_doc === "NFS" && pendente && (
                  <OperationalButton data-arato-button="primary" onClick={() => { setPopover(null); setModalNfs({ id: d.id, viewOnly: false }); }}
                    style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, background: "#1A5C38", color: "#fff", border: "none", cursor: "pointer", fontWeight: 700, fontSize: 11 }}>
                    ▶ Processar
                  </OperationalButton>
                )}
                {d.tipo_doc === "NFS" && !pendente && (
                  <OperationalButton data-arato-button="secondary" onClick={() => { setPopover(null); setModalNfs({ id: d.id, viewOnly: processada }); }}
                    style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, background: "#F4F6FA", color: "#1A4870", border: "0.5px solid #DDE2EE", cursor: "pointer", fontWeight: 600, fontSize: 11 }}>
                    Abrir NFS
                  </OperationalButton>
                )}
                {d.tipo_doc === "NFS" && processada && (
                  <OperationalButton data-arato-button="secondary" onClick={() => estornarNfsGrid(d)}
                    style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, background: "#FEF3E2", color: "#8A4A00", border: "0.5px solid #F6C87A", cursor: "pointer", fontWeight: 600, fontSize: 11 }}>
                    ↺ Estornar
                  </OperationalButton>
                )}
                {d.tipo_doc === "NF" && pendente && d.origem_doc === "sieg" && (
                  <OperationalButton data-arato-button="secondary" onClick={() => { setPopover(null); reimportarNfSieg(d); }} disabled={!!siegReimp[d.id]}
                    style={{ width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, background: "#F4F6FA", color: "#1A4870", border: "0.5px solid #DDE2EE", cursor: siegReimp[d.id] ? "default" : "pointer", fontWeight: 600, fontSize: 11 }}>
                    {siegReimp[d.id] ? "Re-importando…" : "↻ Re-importar SIEG"}
                  </OperationalButton>
                )}
                {d.tipo_doc === "NF" && nfCarregando && (
                  <div style={{ fontSize: 11, color: "#888", padding: "7px 0" }}>Carregando ações…</div>
                )}
              </div>
            </div>
          </>
        );
      })()}

      {reclass && (
        <div data-arato-overlay="true" onClick={() => !reclass.salvando && setReclass(null)} style={{ position: "fixed", inset: 0, background: "rgba(11,45,80,0.35)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div data-arato-dialog="form" onClick={e => e.stopPropagation()} style={{ background: "#fff", borderRadius: 14, width: "100%", maxWidth: 480, boxShadow: "0 4px 20px rgba(11,45,80,0.18)" }}>
            <div data-arato-dialog-body="true" style={{ padding: "16px 20px 12px", borderBottom: "0.5px solid #DDE2EE" }}>
              <div data-arato-dialog-body="true" style={{ fontSize: 15, fontWeight: 700, color: "#0B2D50" }}>Reclassificar NF</div>
              <div data-arato-dialog-body="true" style={{ fontSize: 12, color: "#555", marginTop: 2 }}>NF {reclass.d.numero}/{reclass.d.serie} — {reclass.d.participante_nome}</div>
              <div data-arato-dialog-body="true" style={{ fontSize: 11, color: "#7A5200", marginTop: 6, background: "#FBF3E0", padding: "4px 8px", borderRadius: 6 }}>
                Troca a Operação Gerencial e o Centro de Custo da NF <strong>e também dos lançamentos de CP gerados por ela</strong> (inclusive os já baixados). Estoque, valores e datas não mudam.
              </div>
            </div>
            <div data-arato-dialog-body="true" data-arato-fields="true" style={{ padding: "16px 20px", display: "grid", gap: 12 }}>
              {reclass.err && <div style={{ background: "#FCEBEB", borderRadius: 8, padding: "8px 12px", fontSize: 12, color: "#791F1F" }}>{reclass.err}</div>}
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={{ fontSize: 11, color: "#555", fontWeight: 600, display: "block", marginBottom: 4 }}>Operação Gerencial</label>
                <SelectBusca value={reclass.op} onChange={v => setReclass({ ...reclass, op: v })}
                  options={reclass.ops.map(o => ({ value: o.id, label: `${o.classificacao} — ${o.descricao}` }))}
                  placeholder="— Selecionar —" style={{ width: "100%" }} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={{ fontSize: 11, color: "#555", fontWeight: 600, display: "block", marginBottom: 4 }}>Centro de Custo</label>
                <SelectBusca value={reclass.cc} onChange={v => setReclass({ ...reclass, cc: v })}
                  options={reclass.ccs.map(c => ({ value: c.id, label: c.codigo ? `${c.codigo} — ${c.nome}` : c.nome }))}
                  placeholder="— Nenhum —" style={{ width: "100%" }} />
              </div>
            </div>
            <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ padding: "12px 20px", borderTop: "0.5px solid #DDE2EE", display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <OperationalButton data-arato-button="secondary" onClick={() => setReclass(null)} disabled={reclass.salvando} style={{ padding: "8px 14px", borderRadius: 8, border: "0.5px solid #DDE2EE", background: "#fff", color: "#555", cursor: "pointer", fontWeight: 600, fontSize: 12 }}>Cancelar</OperationalButton>
              <OperationalButton data-arato-button="toggle" onClick={salvarReclassificarGrid} disabled={reclass.salvando || !reclass.op} style={{ padding: "8px 16px", borderRadius: 8, border: "none", background: reclass.op ? "#C9921B" : "#D9C9A3", color: "#fff", cursor: reclass.op ? "pointer" : "default", fontWeight: 700, fontSize: 12 }}>
                {reclass.salvando ? "Salvando…" : "Salvar Reclassificação"}
              </OperationalButton>
            </div>
          </div>
        </div>
      )}

      {localizarNf && fazendaId && <ModalRecuperarNfSieg fazendaId={fazendaId} numeroInicial={fBusca}
        onClose={() => setLocalizarNf(false)} onLocalizada={nota => {
          setLocalizarNf(false); setFTipo(new Set(["NF"])); setFStatus(new Set()); setFTipoEntrada(new Set());
          setFOrigem(new Set()); setFDestinatario(new Set()); setFDataDe(nota.data_emissao); setFDataAte(nota.data_emissao);
          setFBuscaEm("numero"); setFBusca(nota.numero); setQtdVisivel(100); setSelecionados(new Set());
          setSiegMsg(`✓ NF-e ${nota.numero} localizada. Confira a nota no grid.`); recarregar();
        }} />}

      {modalLote && (
        <ModalProcessarLote
          nfs={linhas.filter(l => l.tipo_doc === "NF" && l.status_normalizado === "pendente" && selecionados.has(l.id)).map(l => ({ id: l.id, fazenda_id: l.fazenda_id, numero: l.numero, emitente_nome: l.participante_nome, emitente_cnpj: l.participante_cnpj, valor: l.valor_total }))}
          onClose={() => setModalLote(false)}
          onSaved={() => { recarregar(); setSelecionados(new Set()); }}
        />
      )}

      {cteNovo && (
        <ModalCteEntradaNovo fazendaIds={fazendaIds ?? (fazendaId ? [fazendaId] : [])} fazendaPadrao={fazendaId ?? null}
          onClose={() => setCteNovo(false)} onCriado={id => { setCteNovo(false); recarregar(); setCteEntradaId(id); }} />
      )}

      {cteEntradaId && (
        <ModalCteEntrada id={cteEntradaId} fazendaIds={fazendaIds ?? (fazendaId ? [fazendaId] : [])} contaId={contaId ?? null}
          onClose={() => setCteEntradaId(null)} onSaved={recarregar} />
      )}

      {modalNfs && fazendaId && (
        <ModalNfServico
          id={modalNfs.id}
          fazendaIdPadrao={fazendaId}
          viewOnlyInicial={modalNfs.viewOnly}
          onClose={() => setModalNfs(null)}
          onSaved={recarregar}
        />
      )}

      {modalNf && fazendaId && (
        <ModalNf
          key={modalNf.id ?? "nova"}
          id={modalNf.id}
          acaoInicial={modalNf.acaoInicial}
          onClose={() => setModalNf(null)}
          onSaved={recarregar}
          onAbrirExistente={nfId => setModalNf({ id: nfId })}
        />
      )}

      {/* ── Justificativa obrigatória pra Desconhecer/Não Realizada (manifestação SIEG) ── */}
      {siegJustModal && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2200 }}>
          <div data-arato-dialog="form" style={{ background: "#fff", borderRadius: 14, width: "100%", maxWidth: 420, margin: "0 20px", padding: 22 }}>
            <div data-arato-dialog-body="true" style={{ fontSize: 15, fontWeight: 700, color: "#0B2D50", marginBottom: 4 }}>
              {MAN_CFG.find(m => m.tipo === siegJustModal.tipo)?.label} — Justificativa
            </div>
            <div data-arato-dialog-body="true" style={{ fontSize: 12, color: "#888", marginBottom: 14 }}>
              NF {siegJustModal.d.numero}/{siegJustModal.d.serie} — mínimo 15 caracteres, exigido pela SEFAZ.
            </div>
            <textarea value={siegJustText} onChange={e => setSiegJustText(e.target.value)} rows={3}
              style={{ width: "100%", padding: "8px 10px", border: "0.5px solid #DDE2EE", borderRadius: 8, fontSize: 13, boxSizing: "border-box", resize: "vertical" }} />
            <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 14 }}>
              <OperationalButton data-arato-button="secondary" onClick={() => setSiegJustModal(null)} style={{ ...inp, cursor: "pointer" }}>Cancelar</OperationalButton>
              <OperationalButton data-arato-button="toggle"
                disabled={siegJustText.trim().length < 15}
                onClick={async () => {
                  const { d, tipo } = siegJustModal;
                  const nf = nfDetalhe[d.id];
                  setSiegJustModal(null);
                  if (nf) await executarManifestacao(d, nf, tipo, siegJustText);
                }}
                style={{ ...inp, background: siegJustText.trim().length < 15 ? "#ccc" : "#2A2A2A", color: "#fff", fontWeight: 600, cursor: siegJustText.trim().length < 15 ? "default" : "pointer" }}
              >
                Confirmar
              </OperationalButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
