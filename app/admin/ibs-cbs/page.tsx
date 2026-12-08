"use client";
// Gestão Arato → Alíquotas IBS/CBS. Tabela nacional por vigência (Seção 476), igual para todos os clientes.
// A NF-e e o CT-e usam a linha vigente na data da nota; NCM e operação fiscal definem só CST, cClassTrib e redução.
// Rotas em /api/admin/ibs-cbs; regras em lib/fiscal/ibs-cbs-aliquotas.ts.
import { useEffect, useState } from "react";
import { supabase } from "../../../lib/supabase";
import { confirmarAcao } from "../../../components/ConfirmarAcao";
import { aliquotaNaData, dataBR, errosAliquota, sobreposicao, type AliquotaIbsCbs } from "../../../lib/fiscal/ibs-cbs-aliquotas";

type Linha = AliquotaIbsCbs & { atualizado_por?: string | null; updated_at?: string | null };
type Form = { id?: string; vigencia_inicio: string; vigencia_fim: string; ibs_uf_aliq: string; ibs_mun_aliq: string; cbs_aliq: string; cbs_referencia: string; fonte: string; observacao: string };

async function api(metodo: "GET" | "POST", corpo?: unknown) {
  const { data: { session } } = await supabase.auth.getSession();
  const r = await fetch("/api/admin/ibs-cbs", {
    method: metodo, cache: "no-store",
    headers: { ...(corpo ? { "Content-Type": "application/json" } : {}), Authorization: `Bearer ${session?.access_token ?? ""}` },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const j = await r.json().catch(() => ({ ok: false, error: `Erro ${r.status}` }));
  if (!r.ok || j.ok === false) throw new Error(j.error || `Erro ${r.status}`);
  return j;
}

const hojeISO = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Cuiaba" }).format(new Date());
const pct = (v: number | null | undefined) => v == null ? "—" : `${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}%`;
const num = (s: string) => { const n = parseFloat(s.replace(",", ".")); return Number.isFinite(n) ? n : NaN; };
const paraForm = (l?: Linha): Form => l
  ? { id: l.id, vigencia_inicio: l.vigencia_inicio, vigencia_fim: l.vigencia_fim ?? "", ibs_uf_aliq: String(l.ibs_uf_aliq).replace(".", ","), ibs_mun_aliq: String(l.ibs_mun_aliq).replace(".", ","), cbs_aliq: String(l.cbs_aliq).replace(".", ","), cbs_referencia: l.cbs_referencia == null ? "" : String(l.cbs_referencia).replace(".", ","), fonte: l.fonte, observacao: l.observacao ?? "" }
  : { vigencia_inicio: "", vigencia_fim: "", ibs_uf_aliq: "", ibs_mun_aliq: "", cbs_aliq: "", cbs_referencia: "", fonte: "", observacao: "" };
const doForm = (f: Form): AliquotaIbsCbs => ({
  id: f.id, vigencia_inicio: f.vigencia_inicio, vigencia_fim: f.vigencia_fim || null,
  ibs_uf_aliq: num(f.ibs_uf_aliq), ibs_mun_aliq: num(f.ibs_mun_aliq), cbs_aliq: num(f.cbs_aliq),
  cbs_referencia: f.cbs_referencia.trim() ? num(f.cbs_referencia) : null, fonte: f.fonte, observacao: f.observacao || null,
});

const inp: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: "8px 10px", border: "0.5px solid #DDE2EE", borderRadius: 8, fontSize: 13, fontFamily: "inherit", background: "#fff", color: "#1a1a1a" };
const lbl: React.CSSProperties = { display: "block", fontSize: 11, color: "#555", marginBottom: 4, fontWeight: 600 };
const btnP: React.CSSProperties = { padding: "8px 16px", borderRadius: 8, border: "none", background: "#1A4870", color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer" };
const btnS: React.CSSProperties = { padding: "6px 10px", borderRadius: 8, border: "0.5px solid #DDE2EE", background: "#fff", color: "#1a1a1a", fontSize: 12, cursor: "pointer" };
const th: React.CSSProperties = { textAlign: "left", padding: "8px 10px", fontSize: 11, color: "#555", fontWeight: 600, borderBottom: "0.5px solid #DDE2EE", whiteSpace: "nowrap" };
const td: React.CSSProperties = { padding: "8px 10px", fontSize: 13, color: "#1a1a1a", borderBottom: "0.5px solid #DDE2EE", verticalAlign: "top" };

export default function AliquotasIbsCbsPage() {
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [erroForm, setErroForm] = useState("");
  const [salvando, setSalvando] = useState(false);

  const [hoje] = useState(hojeISO);

  function buscar() {
    return api("GET")
      .then(j => { setLinhas(j.linhas ?? []); setErro(""); })
      .catch(e => setErro(e instanceof Error ? e.message : String(e)))
      .finally(() => setCarregando(false));
  }
  async function carregar() { setCarregando(true); await buscar(); }
  useEffect(() => { buscar(); }, []);

  let vigenteHoje: AliquotaIbsCbs | null = null, erroVigencia = "";
  try { vigenteHoje = aliquotaNaData(linhas, hoje); } catch (e) { erroVigencia = (e as Error).message; }
  // Aviso de virada: daqui a 30 dias não há alíquota cadastrada → as notas vão parar
  const em30 = new Date(Date.parse(`${hoje}T12:00:00Z`) + 30 * 86400000).toISOString().slice(0, 10);
  let semAliquota30 = false;
  try { semAliquota30 = linhas.length > 0 && !aliquotaNaData(linhas, em30); } catch { semAliquota30 = false; }

  async function salvar() {
    if (!form) return;
    const linha = doForm(form);
    const erros = errosAliquota(linha);
    const cruza = sobreposicao(linhas, linha);
    if (cruza) erros.push(`O período cruza com a vigência de ${dataBR(cruza.vigencia_inicio)} a ${cruza.vigencia_fim ? dataBR(cruza.vigencia_fim) : "sem fim"}.`);
    if (erros.length) { setErroForm(erros.join(" ")); return; }
    setSalvando(true); setErroForm("");
    try { await api("POST", { operacao: "salvar", linha }); setForm(null); await carregar(); }
    catch (e) { setErroForm(e instanceof Error ? e.message : String(e)); }
    finally { setSalvando(false); }
  }

  async function excluir(l: Linha) {
    const ok = await confirmarAcao({ titulo: "Excluir vigência", mensagem: `Excluir as alíquotas de ${dataBR(l.vigencia_inicio)} a ${l.vigencia_fim ? dataBR(l.vigencia_fim) : "sem fim"}? Notas com data nesse período não poderão destacar IBS/CBS até haver outra linha.`, perigo: true, textoConfirmar: "Excluir" });
    if (!ok) return;
    try { await api("POST", { operacao: "excluir", id: l.id }); await carregar(); }
    catch (e) { setErro(e instanceof Error ? e.message : String(e)); }
  }

  const ref = form ? num(form.cbs_referencia) : NaN;
  const transicao = !!form && form.vigencia_inicio >= "2027-01-01" && (form.vigencia_fim || "9999") <= "2028-12-31";

  return (
    <div style={{ padding: 24, maxWidth: 1100 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, marginBottom: 16 }}>
        <div>
          <h1 style={{ fontSize: 17, fontWeight: 600, color: "#1a1a1a", margin: 0 }}>Alíquotas IBS/CBS</h1>
          <p style={{ fontSize: 13, color: "#555", margin: "6px 0 0", maxWidth: 720, lineHeight: 1.5 }}>
            Tabela nacional, igual para todos os clientes. A NF-e e o CT-e usam a linha vigente na data da nota.
            O NCM e a operação fiscal de cada cliente definem só o CST, a classificação (cClassTrib) e a redução — por exemplo, 60% para produto agropecuário in natura.
          </p>
        </div>
        <button style={btnP} onClick={() => { setForm(paraForm()); setErroForm(""); }}>+ Nova vigência</button>
      </div>

      {erro && <div style={{ background: "#FDECEC", border: "0.5px solid #E24B4A", color: "#8A1F1E", borderRadius: 8, padding: "10px 12px", fontSize: 13, marginBottom: 12 }}>{erro}</div>}

      {!carregando && !erro && (
        <div style={{ display: "flex", gap: 12, marginBottom: 16, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 320px", background: "#fff", border: "0.5px solid #DDE2EE", borderRadius: 12, padding: 14 }}>
            <div style={{ fontSize: 11, color: "#555", fontWeight: 600, marginBottom: 6 }}>VALE HOJE ({dataBR(hoje)})</div>
            {erroVigencia ? <div style={{ fontSize: 13, color: "#E24B4A" }}>{erroVigencia}</div>
              : vigenteHoje ? (
                <div style={{ fontSize: 13, color: "#1a1a1a", lineHeight: 1.6 }}>
                  IBS estadual <b>{pct(vigenteHoje.ibs_uf_aliq)}</b> · IBS municipal <b>{pct(vigenteHoje.ibs_mun_aliq)}</b> · CBS <b>{pct(vigenteHoje.cbs_aliq)}</b>
                  <div style={{ fontSize: 11, color: "#666" }}>{vigenteHoje.fonte}</div>
                </div>
              ) : <div style={{ fontSize: 13, color: "#E24B4A" }}>Nenhuma alíquota vigente hoje — notas com IBS/CBS ativo não serão emitidas.</div>}
          </div>
          {semAliquota30 && (
            <div style={{ flex: "1 1 320px", background: "#FFF6E8", border: "0.5px solid #EF9F27", borderRadius: 12, padding: 14, fontSize: 13, color: "#1a1a1a", lineHeight: 1.5 }}>
              <b>Atenção:</b> não há alíquota cadastrada para {dataBR(em30)}. Cadastre a próxima vigência antes da virada, senão a emissão com IBS/CBS para.
            </div>
          )}
        </div>
      )}

      <div style={{ background: "#fff", border: "0.5px solid #DDE2EE", borderRadius: 12, overflow: "hidden" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead style={{ background: "#F4F6FA" }}>
            <tr>
              <th style={th}>Vigência</th><th style={th}>IBS estadual</th><th style={th}>IBS municipal</th><th style={th}>CBS</th>
              <th style={th}>Referência CBS</th><th style={th}>Fonte</th><th style={th}></th>
            </tr>
          </thead>
          <tbody>
            {carregando && <tr><td style={{ ...td, color: "#666" }} colSpan={7}>Carregando…</td></tr>}
            {!carregando && !linhas.length && !erro && <tr><td style={{ ...td, color: "#666" }} colSpan={7}>Nenhuma alíquota cadastrada.</td></tr>}
            {linhas.map(l => {
              const ativa = l.vigencia_inicio <= hoje && (!l.vigencia_fim || l.vigencia_fim >= hoje);
              return (
                <tr key={l.id} style={{ background: ativa ? "#D5E8F5" : undefined }}>
                  <td style={{ ...td, whiteSpace: "nowrap" }}>
                    {dataBR(l.vigencia_inicio)} a {l.vigencia_fim ? dataBR(l.vigencia_fim) : "sem fim"}
                    {ativa && <span style={{ marginLeft: 6, fontSize: 11, color: "#0B2D50", fontWeight: 600 }}>vigente</span>}
                  </td>
                  <td style={td}>{pct(l.ibs_uf_aliq)}</td>
                  <td style={td}>{pct(l.ibs_mun_aliq)}</td>
                  <td style={{ ...td, fontWeight: 600 }}>{pct(l.cbs_aliq)}</td>
                  <td style={td}>{pct(l.cbs_referencia)}</td>
                  <td style={{ ...td, maxWidth: 340 }}>
                    {l.fonte}
                    {l.observacao && <div style={{ fontSize: 11, color: "#666", marginTop: 2 }}>{l.observacao}</div>}
                    {l.atualizado_por && <div style={{ fontSize: 11, color: "#666", marginTop: 2 }}>Alterado por {l.atualizado_por}{l.updated_at ? ` em ${new Date(l.updated_at).toLocaleDateString("pt-BR")}` : ""}</div>}
                  </td>
                  <td style={{ ...td, whiteSpace: "nowrap", textAlign: "right" }}>
                    <button style={btnS} onClick={() => { setForm(paraForm(l)); setErroForm(""); }}>✏ Editar</button>{" "}
                    <button style={{ ...btnS, color: "#E24B4A" }} onClick={() => excluir(l)}>✕</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p style={{ fontSize: 11, color: "#666", marginTop: 12, lineHeight: 1.5 }}>
        Regra da LC 214/2025: 2026 é ano de teste (IBS 0,1% estadual e CBS 0,9%). Em 2027 e 2028 o IBS é 0,05% estadual + 0,05% municipal e a CBS é a alíquota de referência menos 0,1 ponto.
        De 2029 a 2032 o IBS sobe em degraus e a partir de 2033 vale a alíquota cheia — cadastre cada nova vigência quando o Senado publicar a resolução.
      </p>

      {form && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(11,45,80,0.35)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}>
          <div style={{ background: "#fff", borderRadius: 12, width: 560, maxWidth: "94vw", maxHeight: "90vh", overflow: "auto", padding: 20 }}>
            <h2 style={{ fontSize: 15, fontWeight: 600, margin: "0 0 14px", color: "#1a1a1a" }}>{form.id ? "Editar vigência" : "Nova vigência"}</h2>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div><label style={lbl}>Início da vigência</label><input type="date" style={inp} value={form.vigencia_inicio} onChange={e => setForm({ ...form, vigencia_inicio: e.target.value })} /></div>
              <div><label style={lbl}>Fim da vigência (vazio = sem fim)</label><input type="date" style={inp} value={form.vigencia_fim} onChange={e => setForm({ ...form, vigencia_fim: e.target.value })} /></div>
              <div><label style={lbl}>IBS estadual (%)</label><input style={inp} inputMode="decimal" value={form.ibs_uf_aliq} onChange={e => setForm({ ...form, ibs_uf_aliq: e.target.value })} /></div>
              <div><label style={lbl}>IBS municipal (%)</label><input style={inp} inputMode="decimal" value={form.ibs_mun_aliq} onChange={e => setForm({ ...form, ibs_mun_aliq: e.target.value })} /></div>
              <div><label style={lbl}>Alíquota de referência da CBS (%)</label><input style={inp} inputMode="decimal" value={form.cbs_referencia} onChange={e => setForm({ ...form, cbs_referencia: e.target.value })} placeholder="opcional" /></div>
              <div>
                <label style={lbl}>CBS cobrada na nota (%)</label>
                <input style={inp} inputMode="decimal" value={form.cbs_aliq} onChange={e => setForm({ ...form, cbs_aliq: e.target.value })} />
                {transicao && Number.isFinite(ref) && (
                  <button type="button" style={{ ...btnS, marginTop: 6, fontSize: 11 }} onClick={() => setForm({ ...form, cbs_aliq: String(Math.round((ref - 0.1) * 10000) / 10000).replace(".", ",") })}>
                    Usar referência − 0,1 ({(ref - 0.1).toLocaleString("pt-BR", { maximumFractionDigits: 4 })}%)
                  </button>
                )}
              </div>
              <div style={{ gridColumn: "1 / -1" }}><label style={lbl}>Fonte (lei, resolução do Senado, acórdão)</label><input style={inp} value={form.fonte} onChange={e => setForm({ ...form, fonte: e.target.value })} /></div>
              <div style={{ gridColumn: "1 / -1" }}><label style={lbl}>Observação</label><textarea style={{ ...inp, minHeight: 60, resize: "vertical" }} value={form.observacao} onChange={e => setForm({ ...form, observacao: e.target.value })} /></div>
            </div>
            {erroForm && <div style={{ color: "#E24B4A", fontSize: 13, marginTop: 12 }}>{erroForm}</div>}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
              <button style={btnS} onClick={() => setForm(null)} disabled={salvando}>Cancelar</button>
              <button style={btnP} onClick={salvar} disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
