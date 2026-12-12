"use client";
import { OperationalButton } from "../../../components/OperationalUI";
import { confirmarAcao } from "../../../components/ConfirmarAcao";
import { useState, useEffect, useCallback } from "react";
import TopNav from "../../../components/TopNav";
import Link from "next/link";
import { useAuth } from "../../../components/AuthProvider";
import { supabase } from "../../../lib/supabase";
import PlanoGate from "../../../components/PlanoGate";

// ─── Tipos ────────────────────────────────────────────────────

type StatusExec = "idle" | "running" | "ok" | "error";

type Automacao = {
  id:            string;
  nome:          string;
  descricao:     string;
  schedule:      string;
  scheduleLabel: string;
  endpoint:      string;
  cor:           string;
  icone:         string;
  categoria:     "alertas" | "relatorios" | "mercado" | "fiscal";
  temConfig?:    boolean;
};

const AUTOMACOES: Automacao[] = [
  {
    id:            "alertas-vencimento",
    nome:          "Alertas de Vencimento",
    descricao:     "Verifica CP, CR, arrendamentos e certificado A1 vencendo nos próximos 7 dias e envia e-mail de alerta.",
    schedule:      "0 10 * * *",
    scheduleLabel: "Todo dia às 7h (Brasília)",
    endpoint:      "/api/cron/alertas-vencimento",
    cor:           "#E24B4A",
    icone:         "🔔",
    categoria:     "alertas",
  },
  {
    id:            "relatorio-semanal",
    nome:          "Relatório Semanal",
    descricao:     "Envia por e-mail o resumo financeiro da semana: CP/CR a vencer, vencidos, saldo projetado e preços de mercado.",
    schedule:      "0 10 * * 1",
    scheduleLabel: "Toda segunda-feira às 7h (Brasília)",
    endpoint:      "/api/cron/relatorio-semanal",
    cor:           "#111111",
    icone:         "📊",
    categoria:     "relatorios",
  },
  {
    id:            "precos-mercado",
    nome:          "Atualização de Preços",
    descricao:     "Atualiza as cotações de soja, milho e algodão (CBOT/B3) e do dólar sempre que alguém abre o Painel.",
    schedule:      "",
    scheduleLabel: "Ao abrir o Painel",
    endpoint:      "/api/precos",
    cor:           "#C9921B",
    icone:         "📈",
    categoria:     "mercado",
  },
];

const CAT_LABEL: Record<string, string> = {
  alertas:    "Alertas",
  relatorios: "Relatórios",
  mercado:    "Mercado",
  fiscal:     "Fiscal — SIEG",
};

// ─── Importação automática do SIEG (a real: /api/cron/sieg-auto → /api/integracoes/sieg-sync) ───
// Liga quando a Raccolto cadastra os CPF/CNPJ monitorados em Configurações → Integrações → Sieg
// (configuracoes_modulo, modulo "sieg"). O cliente pode pausar/retomar aqui (config.pausado).
type SiegLinha = { fazenda_id: string; config: Record<string, unknown> };

function CardSieg({ fazendaIds }: { fazendaIds: string[] }) {
  const [linha, setLinha] = useState<SiegLinha | null>(null);
  const [carregado, setCarregado] = useState(false);
  const [st, setSt] = useState<StatusExec>("idle");
  const [msg, setMsg] = useState("");

  const [revisao, setRevisao] = useState(0);
  const carregar = useCallback(() => setRevisao(n => n + 1), []);
  const chaveFazendas = fazendaIds.join(",");
  useEffect(() => {
    const ids = chaveFazendas ? chaveFazendas.split(",") : [];
    if (!ids.length) return;
    let vivo = true;
    (async () => {
      const { data } = await supabase.from("configuracoes_modulo").select("fazenda_id, config").in("fazenda_id", ids).eq("modulo", "sieg");
      if (!vivo) return;
      const docs = (c: Record<string, unknown>) => (Array.isArray(c.cnpjs_destino) ? (c.cnpjs_destino as string[]).length : 0) + (c.cnpj_destino ? 1 : 0);
      const rows = ((data ?? []) as SiegLinha[]).sort((a, b) => docs(b.config ?? {}) - docs(a.config ?? {}));
      setLinha(rows[0] ?? null);
      setCarregado(true);
    })();
    return () => { vivo = false; };
  }, [chaveFazendas, revisao]);

  const cfg = (linha?.config ?? {}) as Record<string, unknown>;
  const documentos = [...(Array.isArray(cfg.cnpjs_destino) ? (cfg.cnpjs_destino as string[]) : []), ...(cfg.cnpj_destino ? [String(cfg.cnpj_destino)] : [])];
  const configurada = documentos.length > 0;
  const pausada = cfg.pausado === true;
  const ativa = configurada && !pausada;
  const ultima = (cfg.ultima_execucao_ts ?? cfg.ultima_sync_ts) as string | undefined;

  async function alternar() {
    if (!linha || !configurada) return;
    if (!(await confirmarAcao({ titulo: pausada ? "Retomar a importação do SIEG?" : "Pausar a importação do SIEG?", mensagem: pausada
      ? "As notas voltam a chegar sozinhas 4 vezes ao dia."
      : "As notas param de chegar sozinhas. O botão Executar e a sincronização em Notas de Fornecedores continuam funcionando.", perigo: !pausada }))) return;
    // relê antes de gravar: a sincronização pode ter acabado de atualizar a marca
    const { data: atual } = await supabase.from("configuracoes_modulo").select("config").eq("fazenda_id", linha.fazenda_id).eq("modulo", "sieg").maybeSingle();
    const novo = { ...((atual?.config ?? cfg) as Record<string, unknown>), pausado: !pausada };
    await supabase.from("configuracoes_modulo").update({ config: novo }).eq("fazenda_id", linha.fazenda_id).eq("modulo", "sieg");
    carregar();
  }

  async function executar() {
    if (!linha) return;
    setSt("running"); setMsg("");
    try {
      const res = await fetch("/api/integracoes/sieg-sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fazenda_id: linha.fazenda_id }) });
      const j = await res.json().catch(() => ({})) as Record<string, unknown>;
      if (!res.ok || j.erro) { setSt("error"); setMsg(String(j.erro ?? `Erro HTTP ${res.status}`)); }
      else { setSt("ok"); setMsg(`${Number(j.importados_nfe ?? 0)} nota(s) nova(s), ${Number(j.duplicados_nfe ?? 0)} já estavam no sistema. Veja em Documentos Fiscais → Notas de Fornecedores.`); }
    } catch (e) { setSt("error"); setMsg(String(e)); }
    carregar();
    setTimeout(() => setSt("idle"), 10000);
  }

  return (
    <div data-arato-statistic="action" style={{ background: "var(--bg-card)", border: `0.5px solid ${st === "ok" ? "#86EFAC" : st === "error" ? "#FECACA" : ativa ? "#93C5FD" : "var(--border)"}`, borderRadius: 10, padding: "16px 20px", display: "flex", alignItems: "flex-start", gap: 16 }}>
      <div data-arato-statistic="display" style={{ width: 44, height: 44, borderRadius: 10, background: "#16A34A18", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, flexShrink: 0 }}>🔄</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4, flexWrap: "wrap" }}>
          <span style={{ fontSize: 14, fontWeight: 700, color: "var(--text-1)" }}>Importação Automática SIEG</span>
          <span style={{ fontSize: 11, color: "var(--text-3)", background: "var(--bg-page)", padding: "2px 8px", borderRadius: 20, border: "0.5px solid var(--border)" }}>🕐 4× ao dia: 7h, 10h, 13h e 16h (Brasília)</span>
          {ativa && <span style={{ fontSize: 10, color: "#166534", background: "#DCFCE7", padding: "2px 8px", borderRadius: 20, border: "0.5px solid #86EFAC", fontWeight: 600 }}>● Ativa</span>}
          {pausada && configurada && <span style={{ fontSize: 10, color: "#92400E", background: "#FEF3C7", padding: "2px 8px", borderRadius: 20, border: "0.5px solid #FCD34D", fontWeight: 600 }}>⏸ Pausada</span>}
          {carregado && !configurada && <span style={{ fontSize: 10, color: "#92400E", background: "#FEF3C7", padding: "2px 8px", borderRadius: 20, border: "0.5px solid #FCD34D", fontWeight: 600 }}>⚠ Falta cadastrar os CPF/CNPJ</span>}
        </div>
        <p style={{ fontSize: 13, color: "var(--text-2)", margin: 0, lineHeight: 1.5 }}>
          Busca no SIEG as NF-e e NFS-e recebidas e traz para Documentos Fiscais → Notas de Fornecedores. Os itens que batem numa
          Regra de Classificação já vêm preenchidos e a nota fica <strong>Pré-lançada</strong>: nada entra no estoque nem no financeiro até alguém conferir, apontar ano-safra/ciclo e processar.
        </p>
        <div style={{ marginTop: 6, fontSize: 11, color: "var(--text-3)" }}>
          {configurada ? <>CPF/CNPJ monitorados: <strong>{documentos.join(", ")}</strong></> : <>Os CPF/CNPJ monitorados são cadastrados pela Raccolto em Configurações → Integrações → Sieg.</>}
          {ultima && <> · Última busca: <strong>{new Date(ultima).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</strong></>}
        </div>
        {msg && (
          <div style={{ marginTop: 8, fontSize: 12, padding: "6px 10px", borderRadius: 6, background: st === "error" ? "#FEF2F2" : "#F0FDF4", color: st === "error" ? "#991B1B" : "#166534", border: `0.5px solid ${st === "error" ? "#FECACA" : "#86EFAC"}` }}>
            {st === "error" ? "✗ " : "✓ "}{msg}
          </div>
        )}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-end", flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 11, color: "var(--text-3)" }}>{ativa ? "Ativa" : pausada && configurada ? "Pausada" : "Inativa"}</span>
          <OperationalButton data-arato-button="toggle" onClick={alternar} disabled={!configurada}
            title={configurada ? (pausada ? "Retomar" : "Pausar") : "Cadastre os CPF/CNPJ em Integrações → Sieg"}
            style={{ width: 44, height: 24, borderRadius: 12, border: "none", cursor: configurada ? "pointer" : "not-allowed", background: ativa ? "#16A34A" : "var(--border)", position: "relative", transition: "background 0.25s", flexShrink: 0 }}>
            <span style={{ position: "absolute", top: 4, left: ativa ? 23 : 4, width: 16, height: 16, borderRadius: "50%", background: "var(--bg-card)", transition: "left 0.25s", display: "block", boxShadow: "0 1px 3px rgba(0,0,0,0.2)" }} />
          </OperationalButton>
        </div>
        <Link href="/configuracoes/classificacao" style={{ padding: "6px 12px", borderRadius: 6, border: "0.5px solid var(--border)", background: "var(--bg-card)", color: "var(--text-2)", fontSize: 11, fontWeight: 600, textDecoration: "none" }}>
          Regras de Classificação
        </Link>
        <OperationalButton data-arato-button="toggle" onClick={executar} disabled={st === "running" || !configurada}
          style={{ padding: "7px 14px", borderRadius: 7, border: "none", cursor: st === "running" || !configurada ? "not-allowed" : "pointer", background: st === "running" || !configurada ? "var(--bg-page)" : st === "ok" ? "#16A34A" : st === "error" ? "#E24B4A" : "#16A34A", color: st === "running" || !configurada ? "var(--text-muted)" : "#fff", fontSize: 12, fontWeight: 600, whiteSpace: "nowrap", minWidth: 90 }}>
          {st === "running" ? "Buscando…" : st === "ok" ? "✓ OK" : st === "error" ? "✗ Erro" : "▶ Executar"}
        </OperationalButton>
      </div>
    </div>
  );
}

// ─── Página ───────────────────────────────────────────────────

export default function AutomacoesPage() {
  const { fazendaId, fazendaIds, podeAcessarPlano } = useAuth();

  const [status,    setStatus]    = useState<Record<string, StatusExec>>({});
  const [resultados,setResultados]= useState<Record<string, string>>({});

  // Toggle e config por automação
  const [ativas,   setAtivas]   = useState<Record<string, boolean>>({});
  const [configs,  setConfigs]  = useState<Record<string, Record<string, string>>>({});

  const [linhaIds,  setLinhaIds]  = useState<Record<string, string>>({}); // automação → linha gravada (em qualquer fazenda do cliente)

  // ── Carrega configurações salvas ─────────────────────────

  const carregarConfigs = useCallback(async () => {
    if (!fazendaId) return;
    // Configuração é do cliente: lê as linhas de todas as fazendas dele (uma por automação).
    const { data } = await supabase
      .from("configuracoes_automacao")
      .select("id, automacao_id, ativa, config")
      .in("fazenda_id", fazendaIds.length ? fazendaIds : [fazendaId])
      .order("id");
    const ativasMap: Record<string, boolean> = {};
    const cfgMap:    Record<string, Record<string, string>> = {};
    const idsMap:    Record<string, string> = {};
    for (const row of data ?? []) {
      if (idsMap[row.automacao_id]) continue;
      idsMap[row.automacao_id]    = row.id;
      ativasMap[row.automacao_id] = row.ativa;
      cfgMap[row.automacao_id]    = (row.config ?? {}) as Record<string, string>;
    }
    setAtivas(ativasMap);
    setConfigs(cfgMap);
    setLinhaIds(idsMap);
  }, [fazendaId, fazendaIds]);

  useEffect(() => { carregarConfigs(); }, [carregarConfigs]);

  // ── Toggle ativa/desativa ────────────────────────────────

  async function toggleAtiva(autId: string, novoValor: boolean) {
    if (!fazendaId) return;
    setAtivas(prev => ({ ...prev, [autId]: novoValor }));
    const idLinha = linhaIds[autId];
    if (idLinha) {
      await supabase.from("configuracoes_automacao").update({ ativa: novoValor }).eq("id", idLinha);
    } else {
      const { data: nova } = await supabase.from("configuracoes_automacao")
        .insert({ fazenda_id: fazendaIds[0] ?? fazendaId, automacao_id: autId, ativa: novoValor, config: {} })
        .select("id").single();
      if (nova) setLinhaIds(prev => ({ ...prev, [autId]: nova.id }));
    }
  }

  // ── Executar manualmente ────────────────────────────────

  async function executar(aut: Automacao) {
    setStatus(s  => ({ ...s, [aut.id]: "running" }));
    setResultados(r => ({ ...r, [aut.id]: "" }));
    try {
      const res  = await fetch(aut.endpoint, { method: "GET" });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        const msg = json.importadas != null
          ? `${json.importadas} NF(s) importada(s) — ${json.classificadas ?? 0} classificadas, ${json.pendentes ?? 0} pendentes`
          : json.enviados != null
          ? `${json.enviados} e-mail(s) enviado(s)`
          : json.msg ?? "Executado com sucesso";
        setResultados(r => ({ ...r, [aut.id]: msg }));
        setStatus(s    => ({ ...s, [aut.id]: "ok" }));
      } else {
        setResultados(r => ({ ...r, [aut.id]: json.error ?? json.erro ?? `Erro HTTP ${res.status}` }));
        setStatus(s    => ({ ...s, [aut.id]: "error" }));
      }
    } catch (err) {
      setResultados(r => ({ ...r, [aut.id]: String(err) }));
      setStatus(s    => ({ ...s, [aut.id]: "error" }));
    }
    setTimeout(() => setStatus(s => ({ ...s, [aut.id]: "idle" })), 10000);
  }

  const categorias = [...new Set(AUTOMACOES.map(a => a.categoria))];

  if (!podeAcessarPlano("automacoes")) return <PlanoGate modulo="automacoes" />;
  return (
    <>
      <TopNav />
      <main style={{ padding: "24px 28px", background: "var(--bg-page)", minHeight: "calc(100vh - 96px)", fontFamily: "system-ui, sans-serif" }}>

        <div data-arato-page-heading="true" style={{ marginBottom: 24 }}>
          <h1 data-arato-h1="true" style={{ fontSize: 20, fontWeight: 700, color: "var(--text-1)", margin: 0 }}>Automações</h1>
        </div>

        {/* Banner */}
        <div data-arato-statistic="display" style={{ background: "#EEEEEE", border: "0.5px solid #93C5FD", borderRadius: 10, padding: "12px 16px", marginBottom: 24, display: "flex", gap: 12, alignItems: "flex-start" }}>
          <span style={{ fontSize: 18 }}>⚙️</span>
          <div style={{ fontSize: 12, color: "#1e40af", lineHeight: 1.6 }}>
            As automações rodam sozinhas nos horários indicados (horário de Brasília).
            O botão <strong>▶ Executar</strong> roda a automação na hora, para testar.
          </div>
        </div>

        {/* Cards por categoria */}
        {categorias.map(cat => {
          const lista = AUTOMACOES.filter(a => a.categoria === cat);
          return (
            <div key={cat} style={{ marginBottom: 28 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-3)", textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 10 }}>
                {CAT_LABEL[cat]}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {lista.map(aut => {
                  const st   = status[aut.id]    ?? "idle";
                  const res  = resultados[aut.id];
                  const ativa = ativas[aut.id]   ?? false;
                  const cfg  = configs[aut.id]   ?? {};
                  const semConfig = aut.temConfig && !cfg.api_key;

                  return (
                    <div data-arato-statistic="action"
                      key={aut.id}
                      style={{
                        background: "var(--bg-card)",
                        border: `0.5px solid ${st === "ok" ? "#86EFAC" : st === "error" ? "#FECACA" : ativa ? "#93C5FD" : "var(--border)"}`,
                        borderRadius: 10,
                        padding: "16px 20px",
                        display: "flex",
                        alignItems: "flex-start",
                        gap: 16,
                        transition: "border-color 0.3s",
                        opacity: aut.temConfig && !ativa ? 0.85 : 1,
                      }}
                    >
                      {/* Ícone */}
                      <div data-arato-statistic="display" style={{ width: 44, height: 44, borderRadius: 10, background: `${aut.cor}18`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, flexShrink: 0 }}>
                        {aut.icone}
                      </div>

                      {/* Info */}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4, flexWrap: "wrap" }}>
                          <span style={{ fontSize: 14, fontWeight: 700, color: "var(--text-1)" }}>{aut.nome}</span>
                          <span style={{ fontSize: 11, color: "var(--text-3)", background: "var(--bg-page)", padding: "2px 8px", borderRadius: 20, border: "0.5px solid var(--border)" }}>
                            🕐 {aut.scheduleLabel}
                          </span>
                          {ativa && (
                            <span style={{ fontSize: 10, color: "#166534", background: "#DCFCE7", padding: "2px 8px", borderRadius: 20, border: "0.5px solid #86EFAC", fontWeight: 600 }}>
                              ● Ativa
                            </span>
                          )}
                          {semConfig && (
                            <span style={{ fontSize: 10, color: "#92400E", background: "#FEF3C7", padding: "2px 8px", borderRadius: 20, border: "0.5px solid #FCD34D", fontWeight: 600 }}>
                              ⚠ Configure antes de ativar
                            </span>
                          )}
                        </div>
                        <p style={{ fontSize: 13, color: "var(--text-2)", margin: 0, lineHeight: 1.5 }}>{aut.descricao}</p>

                        {res && (
                          <div style={{
                            marginTop: 8, fontSize: 12, padding: "6px 10px", borderRadius: 6,
                            background: st === "error" ? "#FEF2F2" : "#F0FDF4",
                            color: st === "error" ? "#991B1B" : "#166534",
                            border: `0.5px solid ${st === "error" ? "#FECACA" : "#86EFAC"}`,
                          }}>
                            {st === "error" ? "✗ " : "✓ "}{res}
                          </div>
                        )}
                      </div>

                      {/* Controles */}
                      <div style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-end", flexShrink: 0 }}>
                        {/* Toggle ON/OFF */}
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ fontSize: 11, color: "var(--text-3)" }}>{ativa ? "Ativa" : "Inativa"}</span>
                          <OperationalButton data-arato-button="toggle"
                            onClick={() => toggleAtiva(aut.id, !ativa)}
                            style={{
                              width: 44, height: 24, borderRadius: 12, border: "none", cursor: "pointer",
                              background: ativa ? "#16A34A" : "var(--border)",
                              position: "relative", transition: "background 0.25s",
                              flexShrink: 0,
                            }}
                          >
                            <span style={{
                              position: "absolute", top: 4, left: ativa ? 23 : 4,
                              width: 16, height: 16, borderRadius: "50%", background: "var(--bg-card)",
                              transition: "left 0.25s", display: "block",
                              boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
                            }} />
                          </OperationalButton>
                        </div>

                        {/* Botão executar */}
                        <OperationalButton data-arato-button="toggle"
                          onClick={() => executar(aut)}
                          disabled={st === "running"}
                          style={{
                            padding: "7px 14px", borderRadius: 7, border: "none", cursor: st === "running" ? "not-allowed" : "pointer",
                            background: st === "running" ? "var(--bg-page)"
                              : st === "ok"      ? "#16A34A"
                              : st === "error"   ? "#E24B4A"
                              : aut.cor,
                            color: st === "running" ? "var(--text-muted)" : "#fff",
                            fontSize: 12, fontWeight: 600, whiteSpace: "nowrap",
                            transition: "background 0.3s", minWidth: 90,
                          }}
                        >
                          {st === "running" ? "Executando…" : st === "ok" ? "✓ OK" : st === "error" ? "✗ Erro" : "▶ Executar"}
                        </OperationalButton>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}

        {/* Fiscal — SIEG: card próprio (a importação real é ligada pelos CPF/CNPJ de Integrações → Sieg) */}
        <div style={{ marginBottom: 28 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-3)", textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 10 }}>
            {CAT_LABEL.fiscal}
          </div>
          <CardSieg fazendaIds={fazendaIds.length ? fazendaIds : fazendaId ? [fazendaId] : []} />
        </div>

      </main>

    </>
  );
}
