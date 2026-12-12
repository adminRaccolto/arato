"use client";
// Expedição de Grãos — a tela única da saída de grãos (decisão do dono, 11/12/2026).
// O romaneio de saída é o registro único do caminhão: ele nasce aqui e segue as etapas
//   Carregada → NF emitida → Em trânsito (MDF-e) → peso no destino → Encerrada (ou Falta complementar).
// Cada linha mostra a etapa e um botão com o próximo passo. A NF-e e o MDF-e continuam sendo emitidos nas telas
// fiscais (que transmitem à SEFAZ); a Expedição abre essas telas já preenchidas e a nota volta gravada no romaneio.
// A antiga carga própria da Expedição (cargas_expedicao) só aparece para consulta.
import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "../../lib/supabase";
import type { NotaFiscal, Romaneio } from "../../lib/supabase";
import { excluirRomaneio } from "../../lib/db";
import { useAuth } from "../../components/AuthProvider";
import TopNav from "../../components/TopNav";
import PlanoGate from "../../components/PlanoGate";
import SelectField from "../../components/SelectField";
import { OperationalButton } from "../../components/OperationalUI";
import { confirmarAcao } from "../../components/ConfirmarAcao";
import ModalRomaneioSaida from "../../components/expedicao/ModalRomaneioSaida";
import {
  ETAPA_LABEL, PASSO_LABEL, ROTA_LABEL, etapaDaCarga, notaAguardaComplemento, saldoDoContrato,
  type EtapaCarga, type ProximoPasso, type RotaCarga,
} from "../../lib/expedicao/etapas";
import { notaAguardaRomaneio, pesoDaNota } from "../../lib/contratos/romaneio-nf";

type ContratoExp = {
  id: string; numero: string; produto: string; comprador?: string | null; safra?: string | null;
  quantidade_sc?: number | null; entregue_sc?: number | null; status: string; tipo?: string | null;
  ano_safra_id?: string | null; fazenda_id?: string | null; modalidade?: string | null;
};
type CargaAntiga = {
  id: string; numero: string; contrato_numero?: string | null; produto?: string | null; rota?: string | null; status?: string | null;
  data_saida?: string | null; peso_liquido_kg?: number | null; nfe_numero?: string | null; mdfe_numero?: string | null;
};
type Linha = {
  r: Romaneio; contrato?: ContratoExp; etapa: EtapaCarga; proximo: ProximoPasso;
  notaComplementoId?: string; temMdfe: boolean;
};
type FiltroEtapa = "pendentes" | EtapaCarga | "todas";
type ModalEstado = { contratoId: string; romaneioId?: string; notaDiretaId?: string; focoDestino?: boolean } | null;

const ABERTOS = ["aberto", "parcial", "em andamento", "confirmado"];
const PAGINA = 1000;

const fmtN = (n?: number | null, d = 0) => n != null && !Number.isNaN(Number(n)) ? Number(n).toLocaleString("pt-BR", { maximumFractionDigits: d }) : "—";
const fmtData = (iso?: string | null) => { if (!iso) return "—"; const [y, m, d] = iso.slice(0, 10).split("-"); return `${d}/${m}/${y}`; };

const COR_ETAPA: Record<EtapaCarga, { bg: string; color: string }> = {
  carregada:    { bg: "#FBF3E0", color: "#7A5A12" },
  nf_emitida:   { bg: "#D5E8F5", color: "#0B2D50" },
  em_transito:  { bg: "#FEF3C7", color: "#92400E" },
  complementar: { bg: "#FCEBEB", color: "#791F1F" },
  encerrada:    { bg: "#E8E8E8", color: "#111111" },
};

// Lê todas as páginas (o Supabase devolve no máximo 1.000 linhas por consulta); sempre ordenado por id
async function todas<T>(montar: (de: number, ate: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await montar(de, de + PAGINA - 1);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGINA) break;
  }
  return out;
}

const th: React.CSSProperties = { padding: "8px 10px", fontSize: 11, fontWeight: 600, color: "var(--text-2)", textAlign: "left", borderBottom: "0.5px solid var(--border)", whiteSpace: "nowrap" };
const td: React.CSSProperties = { padding: "8px 10px", fontSize: 12, color: "var(--text-1)", borderBottom: "0.5px solid var(--bg-tag)", verticalAlign: "middle" };
const filtroSel: React.CSSProperties = { padding: "6px 8px", borderRadius: 7, border: "0.5px solid var(--border)", fontSize: 12, background: "var(--bg-card)", outline: "none" };
const btnPasso: React.CSSProperties = { fontSize: 11, fontWeight: 600, padding: "4px 10px", borderRadius: 6, border: "none", background: "#1A4870", color: "#fff", cursor: "pointer", whiteSpace: "nowrap" };
const btnLeve: React.CSSProperties = { fontSize: 11, padding: "4px 9px", borderRadius: 6, border: "0.5px solid var(--border)", background: "transparent", color: "var(--text-1)", cursor: "pointer", whiteSpace: "nowrap" };

function Expedicao() {
  const { fazendaId, fazendaIds, podeAcessarPlano } = useAuth();
  const router = useRouter();
  const sp = useSearchParams();
  const contratoUrl = sp.get("contrato") ?? "";

  const fids = useMemo(() => (fazendaIds.length ? fazendaIds : [fazendaId ?? ""]).filter(Boolean), [fazendaIds, fazendaId]);

  const [contratos, setContratos] = useState<ContratoExp[]>([]);
  const [romaneios, setRomaneios] = useState<Romaneio[]>([]);
  const [notasDiretas, setNotasDiretas] = useState<NotaFiscal[]>([]);
  const [chavesComMdfe, setChavesComMdfe] = useState<Set<string>>(new Set());
  const [cargasAntigas, setCargasAntigas] = useState<CargaAntiga[]>([]);
  const [anosSafra, setAnosSafra] = useState<{ id: string; descricao: string }[]>([]);
  const [fazendas, setFazendas] = useState<{ id: string; nome: string }[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [versao, setVersao] = useState(0);

  const [aba, setAba] = useState<"cargas" | "contratos">(sp.get("aba") === "contratos" ? "contratos" : "cargas");
  const [filtroEtapa, setFiltroEtapa] = useState<FiltroEtapa>(sp.get("aba") === "transito" ? "em_transito" : "pendentes");
  const [filtroAno, setFiltroAno] = useState("");
  const [filtroFazenda, setFiltroFazenda] = useState("");
  const [busca, setBusca] = useState("");
  const [verAntigas, setVerAntigas] = useState(false);
  const [modal, setModal] = useState<ModalEstado>(() => {
    if (contratoUrl && sp.get("nova") === "1") return { contratoId: contratoUrl };
    const ed = sp.get("editar");
    if (contratoUrl && ed) return { contratoId: contratoUrl, romaneioId: ed };
    return null;
  });

  // ── Carga dos dados ──
  useEffect(() => {
    if (!fids.length) return;
    let vivo = true;
    (async () => {
      try {
        const [cts, roms, nfs, mdfes, antigas, anos, fzs] = await Promise.all([
          todas<ContratoExp>((de, ate) => supabase.from("contratos")
            .select("id, numero, produto, comprador, safra, quantidade_sc, entregue_sc, status, tipo, ano_safra_id, fazenda_id, modalidade")
            .in("fazenda_id", fids).order("id").range(de, ate)),
          todas<Romaneio>((de, ate) => supabase.from("romaneios").select("*").in("fazenda_id", fids).order("id").range(de, ate)),
          todas<NotaFiscal>((de, ate) => supabase.from("notas_fiscais").select("id, numero, serie, status, data_emissao, valor_total, itens_json, dados_nf_json, chave_acesso, fazenda_id")
            .in("fazenda_id", fids).eq("status", "autorizada").eq("dados_nf_json->>faturamento_direto", "true").order("id").range(de, ate)),
          todas<{ documentos: { tipo?: string; chave?: string }[] | null }>((de, ate) => supabase.from("mdfes").select("id, documentos")
            .in("fazenda_id", fids).in("status", ["autorizado", "encerrado"]).order("id").range(de, ate)),
          supabase.from("cargas_expedicao").select("id, numero, contrato_numero, produto, rota, status, data_saida, peso_liquido_kg, nfe_numero, mdfe_numero").in("fazenda_id", fids).order("created_at", { ascending: false }),
          supabase.from("anos_safra").select("id, descricao").in("fazenda_id", fids).order("descricao", { ascending: false }),
          supabase.from("fazendas").select("id, nome").in("id", fids).order("nome"),
        ]);
        if (!vivo) return;
        setContratos(cts.filter(c => !c.tipo || c.tipo === "venda"));
        setRomaneios(roms);
        setNotasDiretas(nfs);
        const chaves = new Set<string>();
        for (const m of mdfes) for (const d of m.documentos ?? []) if (d?.tipo === "nfe" && d.chave) chaves.add(d.chave.replace(/\D/g, ""));
        setChavesComMdfe(chaves);
        setCargasAntigas((antigas.data ?? []) as CargaAntiga[]);
        const vistos = new Set<string>();
        setAnosSafra(((anos.data ?? []) as { id: string; descricao: string }[]).filter(a => !vistos.has(a.descricao) && vistos.add(a.descricao)));
        setFazendas((fzs.data ?? []) as { id: string; nome: string }[]);
        setErro("");
      } catch (e) {
        if (vivo) setErro(e instanceof Error ? e.message : String(e));
      } finally {
        if (vivo) setCarregando(false);
      }
    })();
    return () => { vivo = false; };
  }, [fids, versao]);

  const recarregar = () => setVersao(v => v + 1);

  const contratoPorId = useMemo(() => new Map(contratos.map(c => [c.id, c])), [contratos]);
  const anoDescricao = useMemo(() => new Map(anosSafra.map(a => [a.id, a.descricao])), [anosSafra]);

  // Notas aproximadas: as que aguardam o romaneio do recebedor e as já conferidas que pedem complementar (por romaneio)
  const { semRomaneio, complementoPorRomaneio } = useMemo(() => {
    const sem: NotaFiscal[] = [];
    const comp = new Map<string, string>();
    for (const n of notasDiretas) {
      const dj = (n.dados_nf_json ?? {}) as Record<string, unknown>;
      if (notaAguardaRomaneio(n)) sem.push(n);
      else if (dj.romaneio_id && notaAguardaComplemento(dj)) comp.set(String(dj.romaneio_id), n.id);
    }
    return { semRomaneio: sem, complementoPorRomaneio: comp };
  }, [notasDiretas]);

  const passaFiltroContrato = (c?: ContratoExp, fazendaDaLinha?: string | null) => {
    if (contratoUrl && c?.id !== contratoUrl) return false;
    if (filtroAno && (c?.ano_safra_id ? anoDescricao.get(c.ano_safra_id) : c?.safra) !== anoDescricao.get(filtroAno)) return false;
    if (filtroFazenda && (fazendaDaLinha ?? c?.fazenda_id) !== filtroFazenda) return false;
    return true;
  };

  const linhas: Linha[] = useMemo(() => romaneios.map(r => {
    const chave = String(r.nfe_chave ?? "").replace(/\D/g, "");
    const temMdfe = chave.length === 44 && chavesComMdfe.has(chave);
    const notaComplementoId = complementoPorRomaneio.get(r.id);
    const { etapa, proximo } = etapaDaCarga({ ...r, rota: (r.rota as RotaCarga) ?? null }, temMdfe, !!notaComplementoId);
    return { r, contrato: contratoPorId.get(r.contrato_id), etapa, proximo, notaComplementoId, temMdfe };
  }).sort((a, b) => (b.r.data ?? "").localeCompare(a.r.data ?? "") || String(b.r.numero).localeCompare(String(a.r.numero))),
  [romaneios, chavesComMdfe, complementoPorRomaneio, contratoPorId]);

  const q = busca.trim().toLowerCase();
  const linhasVisiveis = linhas.filter(l => {
    if (!passaFiltroContrato(l.contrato, l.r.fazenda_id)) return false;
    if (filtroEtapa === "pendentes" && l.etapa === "encerrada") return false;
    if (filtroEtapa !== "pendentes" && filtroEtapa !== "todas" && l.etapa !== filtroEtapa) return false;
    if (!q) return true;
    return [l.r.numero, l.r.placa, l.r.nfe_numero, l.contrato?.numero, l.contrato?.comprador, l.contrato?.produto]
      .some(v => String(v ?? "").toLowerCase().includes(q));
  });

  const contratosComSaldo = contratos.filter(c => ABERTOS.includes(c.status) && saldoDoContrato(c.quantidade_sc, c.entregue_sc) > 0);
  const contratosVisiveis = contratosComSaldo.filter(c => {
    if (!passaFiltroContrato(c)) return false;
    if (!q) return true;
    return [c.numero, c.comprador, c.produto].some(v => String(v ?? "").toLowerCase().includes(q));
  });
  const semRomaneioVisiveis = semRomaneio.filter(n => {
    const c = contratoPorId.get(String(((n.dados_nf_json ?? {}) as Record<string, unknown>).contrato_id ?? ""));
    return passaFiltroContrato(c, n.fazenda_id);
  });

  const contagem = (e: EtapaCarga) => linhas.filter(l => l.etapa === e && passaFiltroContrato(l.contrato, l.r.fazenda_id)).length;
  const kpis = [
    { label: "Aguardando NF", valor: contagem("carregada"), cor: "#C9921B", filtro: "carregada" as FiltroEtapa },
    { label: "NF emitida, sem MDF-e", valor: contagem("nf_emitida"), cor: "#1A4870", filtro: "nf_emitida" as FiltroEtapa },
    { label: "Em trânsito", valor: contagem("em_transito"), cor: "#EF9F27", filtro: "em_transito" as FiltroEtapa },
    { label: "Falta complementar", valor: contagem("complementar"), cor: "#E24B4A", filtro: "complementar" as FiltroEtapa },
  ];

  const contratoSel = contratoUrl ? contratoPorId.get(contratoUrl) : undefined;

  // ── Ações ──
  function executarPasso(l: Linha) {
    const r = l.r;
    switch (l.proximo) {
      case "emitir_nf":
        router.push(`/comercial/faturamento?contrato_id=${r.contrato_id}&romaneio_id=${r.id}`);
        return;
      case "emitir_remessa":
        router.push(`/comercial/faturamento?remessa_romaneio=${r.id}`);
        return;
      case "emitir_mdfe":
        if (!r.nfe_chave) { alert("A NF desta carga não tem chave de acesso gravada. Confira a nota no Painel de Notas."); return; }
        sessionStorage.setItem("mdfe_prefill_nfe_chave", String(r.nfe_chave).replace(/\D/g, ""));
        router.push("/transporte/mdfe?from_carga=1");
        return;
      case "peso_destino":
        setModal({ contratoId: r.contrato_id, romaneioId: r.id, focoDestino: true });
        return;
      case "emitir_complementar":
        if (l.notaComplementoId) router.push(`/comercial/faturamento?complementar=${l.notaComplementoId}`);
        return;
    }
  }

  async function excluir(l: Linha) {
    if (l.r.nfe_status === "autorizada" || l.r.nfe_chave) {
      alert(`A carga ${l.r.numero} já tem NF-e (${l.r.nfe_numero ?? "autorizada"}). Cancele a nota no Painel de Notas antes de excluir a carga.`);
      return;
    }
    if (!(await confirmarAcao({ titulo: "Excluir carga", mensagem: `Excluir a carga ${l.r.numero}? As sacas voltam para o saldo do contrato ${l.contrato?.numero ?? ""} e o título a receber criado por ela é excluído junto (se já tiver recebimento, a exclusão é recusada).` }))) return;
    try { await excluirRomaneio(l.r.id); recarregar(); }
    catch (e) { alert("Não foi possível excluir: " + (e instanceof Error ? e.message : String(e))); }
  }

  function fecharModal() {
    setModal(null);
    if (sp.get("nova") || sp.get("editar")) router.replace(contratoUrl ? `/expedicao?contrato=${contratoUrl}` : "/expedicao");
  }

  const romaneioDoModal = modal?.romaneioId ? romaneios.find(r => r.id === modal.romaneioId) : undefined;
  const modalPronto = !!modal && (!modal.romaneioId || !!romaneioDoModal);
  const fazendaDoModal = modal ? (contratoPorId.get(modal.contratoId)?.fazenda_id ?? fazendaId ?? "") : "";

  if (!podeAcessarPlano("expedicao")) return <PlanoGate modulo="expedicao" />;

  return (
    <div data-arato-page="true" style={{ fontFamily: "system-ui, sans-serif", minHeight: "100vh", background: "var(--bg-page)" }}>
      <TopNav />
      <div style={{ padding: "20px 24px", maxWidth: 1400, margin: "0 auto" }}>
        <div data-arato-page-heading="true" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, marginBottom: 14, flexWrap: "wrap" }}>
          <div>
            <h1 data-arato-h1="true" style={{ margin: 0, fontSize: 17, fontWeight: 600, color: "var(--text-1)" }}>Expedição de Grãos</h1>
            <div style={{ fontSize: 12, color: "var(--text-2)", marginTop: 3 }}>
              Do caminhão carregado ao peso no destino: romaneio, NF-e, MDF-e e complementar num lugar só. Cada carga mostra o próximo passo.
            </div>
          </div>
          {contratoSel && (
            <OperationalButton data-arato-button="primary" onClick={() => setModal({ contratoId: contratoSel.id })}
              style={{ ...btnPasso, fontSize: 13, padding: "8px 16px" }}>+ Nova carga — {contratoSel.numero}</OperationalButton>
          )}
        </div>

        {contratoSel && (
          <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border)", borderRadius: 12, padding: "10px 14px", marginBottom: 12, display: "flex", gap: 20, alignItems: "center", flexWrap: "wrap", fontSize: 12 }}>
            <span>Contrato <strong>{contratoSel.numero}</strong></span>
            <span>{contratoSel.comprador ?? "—"}</span>
            <span>{contratoSel.produto}</span>
            <span>Contratado <strong>{fmtN(contratoSel.quantidade_sc, 3)} sc</strong></span>
            <span>Entregue <strong>{fmtN(contratoSel.entregue_sc, 3)} sc</strong></span>
            <span>Saldo <strong>{fmtN(saldoDoContrato(contratoSel.quantidade_sc, contratoSel.entregue_sc), 3)} sc</strong></span>
            <OperationalButton data-arato-button="secondary" style={btnLeve} onClick={() => router.push(`/comercial/faturamento?contrato_id=${contratoSel.id}`)}>Faturar direto (peso aproximado)</OperationalButton>
            <OperationalButton data-arato-button="secondary" style={btnLeve} onClick={() => router.push("/expedicao")}>Ver todos os contratos</OperationalButton>
          </div>
        )}

        {erro && <div role="alert" style={{ background: "#FCEBEB", color: "#791F1F", borderRadius: 8, padding: "8px 12px", fontSize: 12, marginBottom: 12 }}>Erro ao carregar: {erro}</div>}

        {/* Indicadores */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 10, marginBottom: 12 }}>
          {kpis.map(k => (
            <button key={k.label} type="button" onClick={() => { setAba("cargas"); setFiltroEtapa(k.filtro); }}
              style={{ textAlign: "left", background: "var(--bg-card)", border: `0.5px solid ${filtroEtapa === k.filtro && aba === "cargas" ? k.cor : "var(--border)"}`, borderRadius: 12, padding: "10px 14px", cursor: "pointer" }}>
              <div style={{ fontSize: 11, color: "var(--text-2)" }}>{k.label}</div>
              <div style={{ fontSize: 20, fontWeight: 600, color: k.valor > 0 ? k.cor : "var(--text-3)" }}>{k.valor}</div>
            </button>
          ))}
        </div>

        {/* NF aproximada esperando o romaneio do recebedor */}
        {semRomaneioVisiveis.length > 0 && (
          <div data-arato-panel="true" style={{ background: "#FBF3E0", border: "0.5px solid #F6C87A", borderRadius: 12, padding: "10px 14px", marginBottom: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: "#7A5A12", marginBottom: 6 }}>
              NF com peso aproximado esperando o romaneio do destino ({semRomaneioVisiveis.length})
            </div>
            {semRomaneioVisiveis.map(n => {
              const dj = (n.dados_nf_json ?? {}) as Record<string, unknown>;
              const c = contratoPorId.get(String(dj.contrato_id ?? ""));
              return (
                <div key={n.id} style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 12, padding: "4px 0", flexWrap: "wrap" }}>
                  <span>NF <strong>{n.numero}</strong> · {fmtData(n.data_emissao)}</span>
                  <span>{c ? `${c.numero} · ${c.comprador ?? ""}` : "contrato não encontrado"}</span>
                  <span>{fmtN(pesoDaNota(n.itens_json))} kg</span>
                  {c && (
                    <OperationalButton data-arato-button="primary" style={{ ...btnPasso, background: "#C9921B" }}
                      onClick={() => setModal({ contratoId: c.id, notaDiretaId: n.id, focoDestino: true })}>
                      Registrar romaneio do destino
                    </OperationalButton>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Abas e filtros */}
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
          {(["cargas", "contratos"] as const).map(a => (
            <button key={a} type="button" onClick={() => setAba(a)}
              style={{ padding: "6px 14px", borderRadius: 8, fontSize: 12, fontWeight: aba === a ? 600 : 400, cursor: "pointer",
                border: `0.5px solid ${aba === a ? "#1A4870" : "var(--border)"}`, background: aba === a ? "#D5E8F5" : "var(--bg-card)", color: aba === a ? "#0B2D50" : "var(--text-1)" }}>
              {a === "cargas" ? `Cargas (${linhasVisiveis.length})` : `Contratos a entregar (${contratosVisiveis.length})`}
            </button>
          ))}
          <div style={{ flex: 1 }} />
          <input placeholder="Buscar carga, placa, NF, contrato, comprador…" value={busca} onChange={e => setBusca(e.target.value)}
            style={{ ...filtroSel, width: 280 }} />
          {aba === "cargas" && (
            <SelectField value={filtroEtapa} onChange={e => setFiltroEtapa(e.target.value as FiltroEtapa)} style={filtroSel}>
              <option value="pendentes">Em andamento</option>
              {(Object.keys(ETAPA_LABEL) as EtapaCarga[]).map(e => <option key={e} value={e}>{ETAPA_LABEL[e]}</option>)}
              <option value="todas">Todas</option>
            </SelectField>
          )}
          <SelectField value={filtroAno} onChange={e => setFiltroAno(e.target.value)} style={filtroSel}>
            <option value="">Todos os anos-safra</option>
            {anosSafra.map(a => <option key={a.id} value={a.id}>{a.descricao}</option>)}
          </SelectField>
          {fazendas.length > 1 && (
            <SelectField value={filtroFazenda} onChange={e => setFiltroFazenda(e.target.value)} style={filtroSel}>
              <option value="">Todas as fazendas</option>
              {fazendas.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}
            </SelectField>
          )}
        </div>

        <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border)", borderRadius: 12, overflowX: "auto" }}>
          {carregando ? (
            <div style={{ padding: 32, textAlign: "center", fontSize: 13, color: "var(--text-3)" }}>Carregando…</div>
          ) : aba === "cargas" ? (
            linhasVisiveis.length === 0 ? (
              <div style={{ padding: 32, textAlign: "center", fontSize: 13, color: "var(--text-3)" }}>
                Nenhuma carga {filtroEtapa === "pendentes" ? "em andamento" : "neste filtro"}.
                <div style={{ marginTop: 6, fontSize: 12 }}>Para carregar um caminhão, abra “Contratos a entregar” e clique em “+ Nova carga”.</div>
              </div>
            ) : (
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead><tr>
                  <th style={th}>Carga</th><th style={th}>Data</th><th style={th}>Contrato · Comprador</th><th style={th}>Placa</th>
                  <th style={{ ...th, textAlign: "right" }}>Peso (kg)</th><th style={{ ...th, textAlign: "right" }}>Sacas</th>
                  <th style={th}>Rota</th><th style={th}>NF-e</th><th style={th}>Etapa</th><th style={th}>Próximo passo</th><th style={th} />
                </tr></thead>
                <tbody>
                  {linhasVisiveis.map(l => {
                    const cor = COR_ETAPA[l.etapa];
                    const rota = (l.r.rota as RotaCarga) ?? "direto_comprador";
                    return (
                      <tr key={l.r.id}>
                        <td style={{ ...td, fontWeight: 600 }}>{l.r.numero}{l.r.is_peso_estimado ? <span title="Peso estimado (sem balança)" style={{ marginLeft: 6, fontSize: 10, color: "#C9921B" }}>estimado</span> : null}</td>
                        <td style={td}>{fmtData(l.r.data)}</td>
                        <td style={td}>
                          <div>{l.contrato?.numero ?? "—"}</div>
                          <div style={{ fontSize: 11, color: "var(--text-3)" }}>{l.contrato?.comprador ?? ""}{l.contrato?.produto ? ` · ${l.contrato.produto}` : ""}</div>
                        </td>
                        <td style={td}>{l.r.placa || "—"}</td>
                        <td style={{ ...td, textAlign: "right" }}>
                          {fmtN(l.r.peso_classificado_kg ?? l.r.peso_liquido_kg)}
                          {Number(l.r.peso_liquido_destino) > 0 && <div style={{ fontSize: 10, color: "var(--text-3)" }}>destino {fmtN(l.r.peso_liquido_destino)}</div>}
                        </td>
                        <td style={{ ...td, textAlign: "right" }}>{fmtN(l.r.sacas, 2)}</td>
                        <td style={{ ...td, fontSize: 11 }}>{ROTA_LABEL[rota].split(" (")[0]}</td>
                        <td style={td}>{l.r.nfe_numero ? <>{l.r.nfe_numero}{l.temMdfe && <div style={{ fontSize: 10, color: "var(--text-3)" }}>MDF-e ✓</div>}</> : "—"}</td>
                        <td style={td}><span style={{ fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 10, background: cor.bg, color: cor.color, whiteSpace: "nowrap" }}>{ETAPA_LABEL[l.etapa]}</span></td>
                        <td style={td}>
                          {l.proximo
                            ? <OperationalButton data-arato-button="primary" style={btnPasso} onClick={() => executarPasso(l)}>{PASSO_LABEL[l.proximo]}</OperationalButton>
                            : <span style={{ fontSize: 11, color: "var(--text-3)" }}>—</span>}
                        </td>
                        <td style={{ ...td, whiteSpace: "nowrap" }}>
                          <OperationalButton data-arato-button="secondary" style={btnLeve} onClick={() => setModal({ contratoId: l.r.contrato_id, romaneioId: l.r.id })}>Abrir</OperationalButton>{" "}
                          <OperationalButton data-arato-button="secondary" style={{ ...btnLeve, color: "#E24B4A", borderColor: "#E24B4A" }} onClick={() => excluir(l)} title="Excluir carga">🗑</OperationalButton>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )
          ) : contratosVisiveis.length === 0 ? (
            <div style={{ padding: 32, textAlign: "center", fontSize: 13, color: "var(--text-3)" }}>
              Nenhum contrato de venda com saldo a entregar.
              <div style={{ marginTop: 6, fontSize: 12 }}>Os contratos são criados em Comercial & Logística → Contratos de Grãos.</div>
            </div>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr>
                <th style={th}>Contrato</th><th style={th}>Comprador</th><th style={th}>Produto</th><th style={th}>Safra</th>
                <th style={{ ...th, textAlign: "right" }}>Contratado (sc)</th><th style={{ ...th, textAlign: "right" }}>Entregue (sc)</th>
                <th style={{ ...th, textAlign: "right" }}>Saldo (sc)</th><th style={th} />
              </tr></thead>
              <tbody>
                {contratosVisiveis.map(c => {
                  const pct = c.quantidade_sc ? Math.min(100, (Number(c.entregue_sc) || 0) / c.quantidade_sc * 100) : 0;
                  return (
                    <tr key={c.id}>
                      <td style={{ ...td, fontWeight: 600 }}>{c.numero}</td>
                      <td style={td}>{c.comprador ?? "—"}</td>
                      <td style={td}>{c.produto}</td>
                      <td style={td}>{c.ano_safra_id ? anoDescricao.get(c.ano_safra_id) ?? c.safra : c.safra}</td>
                      <td style={{ ...td, textAlign: "right" }}>{fmtN(c.quantidade_sc, 3)}</td>
                      <td style={{ ...td, textAlign: "right" }}>
                        {fmtN(c.entregue_sc, 3)}
                        <div style={{ height: 4, background: "var(--bg-tag)", borderRadius: 2, marginTop: 3, overflow: "hidden" }}>
                          <div style={{ width: `${pct}%`, height: "100%", background: "#1A4870" }} />
                        </div>
                      </td>
                      <td style={{ ...td, textAlign: "right", fontWeight: 600 }}>{fmtN(saldoDoContrato(c.quantidade_sc, c.entregue_sc), 3)}</td>
                      <td style={{ ...td, whiteSpace: "nowrap" }}>
                        <OperationalButton data-arato-button="primary" style={btnPasso} onClick={() => setModal({ contratoId: c.id })}>+ Nova carga</OperationalButton>{" "}
                        <OperationalButton data-arato-button="secondary" style={btnLeve} onClick={() => router.push(`/comercial/faturamento?contrato_id=${c.id}`)}>Faturar direto</OperationalButton>{" "}
                        <OperationalButton data-arato-button="secondary" style={btnLeve} onClick={() => router.push(`/expedicao?contrato=${c.id}`)}>Ver cargas</OperationalButton>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Registro anterior: cargas da Expedição antiga, só consulta */}
        {cargasAntigas.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <button type="button" onClick={() => setVerAntigas(v => !v)} style={{ ...btnLeve, fontSize: 12 }}>
              {verAntigas ? "▾" : "▸"} Cargas do registro anterior ({cargasAntigas.length}) — só consulta
            </button>
            {verAntigas && (
              <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border)", borderRadius: 12, overflowX: "auto", marginTop: 8 }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead><tr>
                    <th style={th}>Carga</th><th style={th}>Saída</th><th style={th}>Contrato</th><th style={th}>Produto</th><th style={th}>Rota</th>
                    <th style={{ ...th, textAlign: "right" }}>Peso líquido (kg)</th><th style={th}>NF-e</th><th style={th}>MDF-e</th><th style={th}>Situação</th>
                  </tr></thead>
                  <tbody>
                    {cargasAntigas.map(c => (
                      <tr key={c.id}>
                        <td style={td}>{c.numero}</td><td style={td}>{fmtData(c.data_saida)}</td><td style={td}>{c.contrato_numero ?? "—"}</td>
                        <td style={td}>{c.produto ?? "—"}</td><td style={td}>{c.rota ? (ROTA_LABEL[c.rota as RotaCarga] ?? c.rota).split(" (")[0] : "—"}</td>
                        <td style={{ ...td, textAlign: "right" }}>{fmtN(c.peso_liquido_kg)}</td><td style={td}>{c.nfe_numero ?? "—"}</td>
                        <td style={td}>{c.mdfe_numero ?? "—"}</td><td style={td}>{c.status ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {modalPronto && modal && (
        <ModalRomaneioSaida
          key={`${modal.contratoId}-${modal.romaneioId ?? "nova"}-${modal.notaDiretaId ?? ""}`}
          contratoId={modal.contratoId}
          romaneio={romaneioDoModal ?? null}
          fazendaId={fazendaDoModal}
          fazendaIds={fids}
          notaDiretaInicial={modal.notaDiretaId}
          focoDestino={modal.focoDestino}
          onClose={fecharModal}
          onSaved={() => { fecharModal(); recarregar(); }}
        />
      )}
    </div>
  );
}

export default function ExpedicaoPage() {
  return (
    <Suspense fallback={null}>
      <ExpedicaoComChave />
    </Suspense>
  );
}

// Trocar de atalho no menu (ex.: Cargas em Trânsito → Expedição) recria a tela com os filtros do novo endereço
function ExpedicaoComChave() {
  const sp = useSearchParams();
  return <Expedicao key={sp.toString()} />;
}
