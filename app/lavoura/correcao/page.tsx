"use client";
import { OperationalButton, OperationalGrid, OperationalHeading } from "../../../components/OperationalUI";
import SelectField from "../../../components/SelectField";
import InputData from "../../../components/InputData";
import { confirmarAcao } from "../../../components/ConfirmarAcao";
import { useState, useEffect } from "react";
import TopNav from "../../../components/TopNav";
import {
  listarTodosCiclos, listarTalhoes, listarInsumosParaConta,
  listarAnosSafra,
  listarCorrecoesDaConta, criarCorrecao, criarCorrecaoItem, processarCorrecao, excluirCorrecao, listarFazendas, insumoAtivo } from "../../../lib/db";
import { useAuth } from "../../../components/AuthProvider";
import CascadeSelector, { type CascadeValues } from "../../../components/CascadeSelector";
import type { Ciclo, Talhao, Insumo, CorrecaoSolo, CorrecaoSoloItem, AnoSafra, Fazenda } from "../../../lib/supabase";
import InputNumerico from "../../../components/InputNumerico";
import { listarCiclosDasFazendas, listarTalhoesDasFazendas } from "../../../lib/db";

// ── estilos ───────────────────────────────────────────────
const inp: React.CSSProperties  = { width: "100%", padding: "8px 10px", border: "0.5px solid var(--border-table)", borderRadius: 8, fontSize: 13, color: "var(--text-1)", background: "var(--bg-input)", boxSizing: "border-box", outline: "none" };
const lbl: React.CSSProperties  = { fontSize: 11, color: "var(--text-2)", marginBottom: 4, display: "block" };
const btnV: React.CSSProperties = { padding: "8px 18px", background: "#1A5C38", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, cursor: "pointer", fontSize: 13 };
const btnR: React.CSSProperties = { padding: "8px 18px", border: "0.5px solid var(--border-table)", borderRadius: 8, background: "transparent", cursor: "pointer", fontSize: 13 };
const btnX: React.CSSProperties = { padding: "4px 10px", border: "0.5px solid #E24B4A50", borderRadius: 6, background: "#FCEBEB", cursor: "pointer", fontSize: 11, color: "#791F1F" };
const secTit: React.CSSProperties = { fontSize: 11, fontWeight: 600, color: "#111111", textTransform: "uppercase" as const, letterSpacing: "0.06em", marginBottom: 10, marginTop: 16, paddingBottom: 4, borderBottom: "0.5px solid var(--border-table)" };

const fmtBRL  = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmtData = (s?: string) => s ? s.split("-").reverse().join("/") : "—";
const fmtN    = (v?: number | null, d = 2) => v != null ? v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }) : "—";

const FINALIDADES: Record<CorrecaoSolo["finalidade"], { label: string; bg: string; color: string }> = {
  calcario:        { label: "Calcário",        bg: "var(--bg-page)", color: "var(--text-1)" },
  gesso:           { label: "Gesso Agrícola",  bg: "#FBF3E0", color: "#7A5A12" },
  micronutrientes: { label: "Micronutrientes", bg: "#E6F1FB", color: "#0C447C" },
  organico:        { label: "Orgânico",        bg: "#ECFDF5", color: "#14532D" },
  outros:          { label: "Outros",          bg: "var(--bg-page)", color: "var(--text-2)"    },
};

const CULTURAS: Record<string, string> = { soja: "Soja", milho1: "Milho 1ª", milho2: "Milho 2ª", algodao: "Algodão", trigo: "Trigo", sorgo: "Sorgo" };

type ItemForm = { insumo_id: string; produto_nome: string; dose_ton_ha: string; };

// Mesma tabela de conversão já usada em processarCorrecao/excluirCorrecao
// (lib/db.ts) pra debitar o estoque — precisa ser idêntica aqui pro custo
// bater com a baixa real de estoque.
function converterTonParaUnidadeNativa(ton: number, unidade?: string): number {
  switch (unidade) {
    case "t":  return ton;
    case "g":  return ton * 1_000_000;
    case "sc": return (ton * 1000) / 60;
    default:   return ton * 1000; // kg (padrão) ou não reconhecida
  }
}

export default function CorrecaoSoloPage() {
  const { fazendaId, fazendaIds, contaId } = useAuth();
  // Nomes de ciclo e talhão da LISTA vêm do cliente todo: a lista junta as fazendas, e um lançamento de outra fazenda
  // aparecia com Safra/Ciclo e Talhão "—" (os do formulário são só da fazenda escolhida).
  const [ciclosCliente, setCiclosCliente] = useState<Ciclo[]>([]);
  const [talhoesCliente, setTalhoesCliente] = useState<Talhao[]>([]);
  useEffect(() => {
    const ids = fazendaIds?.length ? fazendaIds : (fazendaId ? [fazendaId] : []);
    listarCiclosDasFazendas(ids).then(setCiclosCliente).catch(() => {});
    listarTalhoesDasFazendas(ids).then(setTalhoesCliente).catch(() => {});
  }, [fazendaIds?.join(","), fazendaId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [cascade, setCascade] = useState<Partial<CascadeValues>>({});
  const fid = cascade.fazendaId ?? fazendaId ?? "";

  const [registros, setRegistros]   = useState<CorrecaoSolo[]>([]);
  const [todosCiclos, setTodosCiclos] = useState<Ciclo[]>([]);
  const [talhoes, setTalhoes]       = useState<Talhao[]>([]);
  const [insumos, setInsumos]       = useState<Insumo[]>([]);
  const [anosSafra, setAnosSafra]   = useState<AnoSafra[]>([]);
  const [fazendas, setFazendas]     = useState<Fazenda[]>([]);
  const [fazendaFiltro, setFazendaFiltro] = useState("");
  const [erro, setErro]           = useState<string | null>(null);
  const [salvando, setSalvando]   = useState(false);
  const [modal, setModal]         = useState(false);

  const [f, setF] = useState({
    ano_safra_sel: "", ciclo_id: "", talhao_id: "",
    finalidade: "calcario" as CorrecaoSolo["finalidade"],
    area_ha: "", data_aplicacao: "", observacao: "",
  });
  const [itens, setItens] = useState<ItemForm[]>([{ insumo_id: "", produto_nome: "", dose_ton_ha: "" }]);

  useEffect(() => {
    if (!fazendaId) return;
    setErro(null);
    // Lista é da CONTA inteira — filtrar direto por fazendaId escondia
    // lançamentos reais de qualquer outra fazenda do cliente. fazendaFiltro
    // é opcional e explícito (seletor "Todas as fazendas" por padrão).
    listarCorrecoesDaConta(fazendaId)
      .then(data => setRegistros(fazendaFiltro ? data.filter(r => r.fazenda_id === fazendaFiltro) : data))
      .catch(e => setErro((e as { message?: string })?.message || JSON.stringify(e)));
    // Conta-wide: a lista de correções mostra lançamentos de qualquer fazenda
    // da conta — o catálogo de insumos precisa cobrir todas, senão um
    // lançamento de outra fazenda mostra o UUID do insumo em vez do nome.
    listarInsumosParaConta(contaId, fazendaId).then(ins => setInsumos(ins.filter(i => i.tipo === "insumo" && i.categoria === "corretivo" && insumoAtivo(i)))).catch(() => {});
    listarAnosSafra(fazendaId).then(setAnosSafra).catch(() => {});
    listarFazendas(fazendaId).then(setFazendas).catch(() => {});
  }, [fazendaId, fazendaFiltro, contaId]);

  useEffect(() => {
    if (!fid) return;
    listarTodosCiclos(fid).then(setTodosCiclos).catch(() => {});
    listarTalhoes(fid).then(setTalhoes).catch(() => {});
  }, [fid]);

  const ciclosDisponiveis = cascade.anoSafraId
    ? todosCiclos.filter(c => c.ano_safra_id === cascade.anoSafraId)
    : todosCiclos;

  const areaHa = parseFloat(f.area_ha) || 0;

  const calcItens = itens.filter(it => it.dose_ton_ha && (it.insumo_id || it.produto_nome)).map(it => {
    const ins = insumos.find(i => i.id === it.insumo_id);
    const dose = parseFloat(it.dose_ton_ha) || 0;
    const qtdTon = dose * areaHa;
    const vu = ins?.custo_medio ?? ins?.valor_unitario ?? 0;
    // custo_medio é por unidade NATIVA do insumo, não sempre "kg" — o "* 1000"
    // fixo aqui assumia isso e inflava o custo em até 1000x pra corretivo
    // estocado em tonelada (o mais comum pra calcário/gesso). Mesma tabela de
    // conversão já usada em processarCorrecao/excluirCorrecao (lib/db.ts).
    const qtdNativa = converterTonParaUnidadeNativa(qtdTon, ins?.unidade);
    return {
      ...it,
      dose_ton_ha: dose,
      quantidade_ton: qtdTon,
      valor_unitario: vu,
      custo_total: vu * qtdNativa,
      nome: ins?.nome ?? it.produto_nome,
    };
  });
  const custoTotal = calcItens.reduce((s, it) => s + it.custo_total, 0);

  function addItem() { setItens(p => [...p, { insumo_id: "", produto_nome: "", dose_ton_ha: "" }]); }
  function removeItem(i: number) { setItens(p => p.filter((_, idx) => idx !== i)); }

  async function salvar() {
    if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Salvar)", perigo: false }))) return;
    if (!f.ciclo_id || !f.area_ha || !f.data_aplicacao) return;
    if (calcItens.length === 0) { alert("Adicione ao menos um produto."); return; }
    try {
      setSalvando(true);
      const reg = await criarCorrecao({
        fazenda_id: fid!,
        ciclo_id: f.ciclo_id,
        talhao_id: f.talhao_id || undefined,
        finalidade: f.finalidade,
        area_ha: areaHa,
        data_aplicacao: f.data_aplicacao,
        observacao: f.observacao || undefined,
        custo_total: custoTotal || undefined,
      });
      const itensSalvos: CorrecaoSoloItem[] = [];
      const nomes: Record<string, string> = {};
      for (const it of calcItens) {
        const item = await criarCorrecaoItem({
          correcao_id: reg.id, fazenda_id: fid!,
          insumo_id: it.insumo_id || undefined,
          produto_nome: it.nome,
          dose_ton_ha: it.dose_ton_ha,
          quantidade_ton: it.quantidade_ton,
          valor_unitario: it.valor_unitario || undefined,
          custo_total: it.custo_total || undefined,
        });
        itensSalvos.push(item);
        if (it.insumo_id) nomes[it.insumo_id] = it.nome;
      }
      await processarCorrecao({ ...reg, custo_total: custoTotal }, itensSalvos, nomes);
      setRegistros(p => [{ ...reg, custo_total: custoTotal }, ...p]);
      setModal(false);
      setCascade({});
      setItens([{ insumo_id: "", produto_nome: "", dose_ton_ha: "" }]);
      setF({ ano_safra_sel: "", ciclo_id: "", talhao_id: "", finalidade: "calcario", area_ha: "", data_aplicacao: "", observacao: "" });
    } catch (e) { alert((e as { message?: string })?.message || JSON.stringify(e)); }
    finally { setSalvando(false); }
  }

  const cicloLabel = (id: string) => {
    const c = ciclosCliente.find(x => x.id === id) ?? todosCiclos.find(x => x.id === id);
    if (!c) return "—";
    const ano = anosSafra.find(a => a.id === c.ano_safra_id)?.descricao ?? "";
    // A descrição do ciclo já traz a safra ("Soja 2026/2027") — não depende da lista de anos safra carregada.
    const base = (c as { descricao?: string | null }).descricao || (CULTURAS[c.cultura] ?? c.cultura);
    return ano && !base.includes(ano) ? `${base} · ${ano}` : base;
  };
  const talhaoLabel = (id?: string) => (talhoesCliente.find(t => t.id === id) ?? talhoes.find(t => t.id === id))?.nome ?? "—";

  return (
    <div data-arato-page="true" style={{ display: "flex", flexDirection: "column", minHeight: "100vh", background: "var(--bg-page)", fontFamily: "system-ui, sans-serif", fontSize: 13 }}>
      <TopNav />
      <main style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
        <OperationalHeading as="header" data-arato-page-heading="true" style={{ background: "var(--bg-card)", borderBottom: "0.5px solid var(--border-table)", padding: "10px 22px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <h1 data-arato-h1="true" style={{ margin: 0, fontSize: 17, fontWeight: 600, color: "var(--text-1)" }}>Correção de Solo</h1>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            {fazendas.length > 1 && (
              <SelectField
                value={fazendaFiltro}
                onChange={e => setFazendaFiltro(e.target.value)}
                style={{ padding: "7px 10px", border: "0.5px solid var(--border-table)", borderRadius: 8, fontSize: 13, color: "var(--text-1)", background: "var(--bg-input)" }}
              >
                <option value="">Todas as fazendas</option>
                {fazendas.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}
              </SelectField>
            )}
            <OperationalButton data-arato-button="primary" style={btnV} onClick={() => { setCascade({}); setModal(true); }}>+ Registrar Aplicação</OperationalButton>
          </div>
        </OperationalHeading>

        <div style={{ padding: "18px 22px", flex: 1, overflowY: "auto" }}>
          {/* Stats */}
          <div data-arato-kpis="true" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 16 }}>
            {[
              { label: "Total de aplicações",   valor: String(registros.length),                                                                  cor: "#111111" },
              { label: "Área total corrigida",  valor: `${registros.reduce((s, r) => s + r.area_ha, 0).toLocaleString("pt-BR")} ha`,              cor: "#C9921B" },
              { label: "Custo total corretivos",valor: fmtBRL(registros.reduce((s, r) => s + (r.custo_total ?? 0), 0)),                           cor: "#E24B4A" },
            ].map((s, i) => (
              <div data-arato-statistic="display" key={i} style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, padding: "14px 16px" }}>
                <div style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 6 }}>{s.label}</div>
                <div style={{ fontSize: 20, fontWeight: 600, color: s.cor }}>{s.valor}</div>
              </div>
            ))}
          </div>

          {registros.length === 0 ? (
            <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, padding: 40, textAlign: "center", color: "#444" }}>
              Nenhuma aplicação registrada.
            </div>
          ) : (
            <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
              <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ background: "var(--bg-page)" }}>
                    {["Safra / Talhão", "Finalidade", "Área", "Data", "Custo Total", ""].map((h, i) => (
                      <th key={i} style={{ padding: "8px 14px", textAlign: i === 0 ? "left" : "center", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {registros.map((r, i) => {
                    const fin = FINALIDADES[r.finalidade];
                    return (
                      <tr key={r.id} style={{ borderBottom: i < registros.length - 1 ? "0.5px solid var(--border-row)" : "none" }}>
                        <td style={{ padding: "10px 14px" }}>
                          <div style={{ fontWeight: 600, color: "var(--text-1)" }}>{cicloLabel(r.ciclo_id)}</div>
                          <div style={{ fontSize: 11, color: "var(--text-2)" }}>{r.talhao_id ? talhaoLabel(r.talhao_id) : "Todos os talhões"}</div>
                        </td>
                        <td style={{ padding: "10px 14px", textAlign: "center" }}>
                          <span style={{ background: fin.bg, color: fin.color, borderRadius: 6, padding: "2px 10px", fontSize: 11, fontWeight: 600 }}>{fin.label}</span>
                        </td>
                        <td style={{ padding: "10px 14px", textAlign: "center", fontWeight: 600 }}>{fmtN(r.area_ha)} ha</td>
                        <td style={{ padding: "10px 14px", textAlign: "center" }}>{fmtData(r.data_aplicacao)}</td>
                        <td style={{ padding: "10px 14px", textAlign: "center", fontWeight: 600, color: "#E24B4A" }}>
                          {r.custo_total ? fmtBRL(r.custo_total) : "—"}
                        </td>
                        <td style={{ padding: "10px 14px", textAlign: "right" }}>
                          <OperationalButton data-arato-button="danger" style={btnX} onClick={() => { if (confirm("Excluir registro?")) excluirCorrecao(r.id).then(() => setRegistros(x => x.filter(x2 => x2.id !== r.id))); }}>✕</OperationalButton>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </OperationalGrid>
            </div>
          )}
        </div>
      </main>

      {/* ── Modal ── */}
      {modal && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex:2000 }}
         >
          <div data-arato-dialog="page" style={{ background: "var(--bg-card)", borderRadius: 14, padding: 26, width: 720, maxWidth: "96vw", maxHeight: "92vh", overflowY: "auto" }}>
            <div data-arato-dialog-body="true" style={{ marginBottom: 4 }}>
              <div data-arato-dialog-body="true" style={{ fontWeight: 600, fontSize: 15, color: "var(--text-1)" }}>Registrar Correção de Solo</div>
            </div>
            <div data-arato-dialog-body="true" style={{ fontSize: 12, color: "var(--text-2)", marginBottom: 14 }}>Calcário, gesso, micronutrientes e corretivos orgânicos</div>

            {/* Hierarquia: Fazenda → Safra → Ciclo → Talhão — Produtor/IE não se aplicam a
                lançamento de operação de campo (são dados fiscais, não de lavoura). */}
            <div data-arato-dialog-body="true" style={{ marginBottom: 14 }}>
              <CascadeSelector
                contaId={contaId}
                values={cascade}
                levels={["fazenda", "anoSafra", "ciclo", "talhao"]}
                anoSafraRequired
                onChange={next => {
                  setCascade(next);
                  setF(p => ({ ...p, ano_safra_sel: next.anoSafraId ?? "", ciclo_id: next.cicloId ?? "", talhao_id: next.talhaoId ?? "" }));
                }}
              />
            </div>

            <div data-arato-dialog-body="true" style={{ background: "#E8E8E8", border: "0.5px solid #11111140", borderRadius: 8, padding: "10px 14px", marginBottom: 14, fontSize: 12, color: "#0D0D0D" }}>
              ⟳ Ao salvar: baixa automática do estoque dos corretivos pelo custo médio. Não gera título no Contas a Pagar: o título nasce na NF de compra.
            </div>

            {erro && <div style={{ background: "#FCEBEB", borderRadius: 8, padding: "8px 12px", marginBottom: 12, fontSize: 12, color: "#791F1F" }}>{erro}</div>}

            {/* Identificação */}
            <div data-arato-dialog-body="true" style={secTit}>Identificação</div>
            <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 14, marginBottom: 4 }}>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Finalidade *</label>
                <SelectField style={inp} value={f.finalidade} onChange={e => setF(p => ({ ...p, finalidade: e.target.value as CorrecaoSolo["finalidade"] }))}>
                  {Object.entries(FINALIDADES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </SelectField>
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Área (ha) *</label>
                <InputNumerico style={inp} placeholder="Ex: 440" value={f.area_ha} onChange={v => setF(p => ({ ...p, area_ha: v }))} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Data de Aplicação *</label>
                <InputData calendario style={inp} type="date" value={f.data_aplicacao} onChange={e => setF(p => ({ ...p, data_aplicacao: e.target.value }))} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Observação</label>
                <input style={inp} placeholder="Ex: Aplicação via distribuidor calcário" value={f.observacao} onChange={e => setF(p => ({ ...p, observacao: e.target.value }))} />
              </div>
            </div>

            {/* Produtos */}
            <div data-arato-dialog-body="true" style={secTit}>Produtos Aplicados</div>
            <div data-arato-dialog-body="true" style={{ display: "grid", gridTemplateColumns: "3fr 2fr 1fr 1fr auto", gap: 8, marginBottom: 6, padding: "0 2px" }}>
              {["Produto / Insumo", "Produto (se não estiver no estoque)", "Dose (t/ha)", "Total (t)", ""].map((h, i) => (
                <div key={i} style={{ fontSize: 10, color: "#666", fontWeight: 600 }}>{h}</div>
              ))}
            </div>
            {itens.map((it, idx) => {
              const ins = insumos.find(i => i.id === it.insumo_id);
              const dose = parseFloat(it.dose_ton_ha) || 0;
              const qtd = dose * areaHa;
              return (
                <div data-arato-item-grid="true" key={idx} style={{ display: "grid", gridTemplateColumns: "3fr 2fr 1fr 1fr auto", gap: 8, marginBottom: 8, alignItems: "center" }}>
                  <SelectField style={inp} value={it.insumo_id} onChange={e => setItens(p => p.map((x, i) => i === idx ? { ...x, insumo_id: e.target.value, produto_nome: "" } : x))}>
                    <option value="">— Selecionar do estoque —</option>
                    {insumos.map(i => <option key={i.id} value={i.id}>{i.nome} · {fmtN(i.estoque, 0)} {i.unidade}</option>)}
                  </SelectField>
                  <input style={{ ...inp, opacity: it.insumo_id ? 0.4 : 1 }} placeholder="Nome livre" value={it.produto_nome} disabled={!!it.insumo_id}
                    onChange={e => setItens(p => p.map((x, i) => i === idx ? { ...x, produto_nome: e.target.value } : x))} />
                  <InputNumerico style={inp} placeholder="Ex: 2,5" value={it.dose_ton_ha}
                    onChange={v => setItens(p => p.map((x, i) => i === idx ? { ...x, dose_ton_ha: v } : x))} />
                  <div style={{ ...inp, background: "var(--bg-page)", color: "var(--text-2)", textAlign: "center" as const }}>
                    {qtd > 0 ? fmtN(qtd) : "—"} t
                  </div>
                  <OperationalButton data-arato-button="danger" style={btnX} onClick={() => removeItem(idx)}>✕</OperationalButton>
                  {ins && <div style={{ gridColumn: "1/-1", fontSize: 10, color: "#111111", marginTop: -4 }}>
                    Estoque atual: {fmtN(ins.estoque, 0)} {ins.unidade} · Custo médio: {fmtBRL(ins.custo_medio ?? ins.valor_unitario ?? 0)}/{ins.unidade || "kg"}
                  </div>}
                </div>
              );
            })}
            <OperationalButton data-arato-button="secondary" style={{ ...btnR, fontSize: 12, padding: "5px 12px" }} onClick={addItem}>+ Adicionar produto</OperationalButton>

            {/* Preview custo */}
            {custoTotal > 0 && (
              <div style={{ background: "#FBF3E0", border: "0.5px solid #C9921B40", borderRadius: 8, padding: "10px 14px", marginTop: 16, fontSize: 12 }}>
                <div style={{ color: "#7A5A12", fontWeight: 600, marginBottom: 4 }}>Resumo de custo</div>
                {calcItens.map((it, i) => (
                  <div key={i} style={{ color: "var(--text-2)", marginBottom: 2 }}>
                    {it.nome}: {fmtN(it.quantidade_ton)} t · {fmtBRL(it.custo_total)}
                  </div>
                ))}
                <div style={{ marginTop: 6, fontWeight: 600, color: "#C9921B" }}>
                  Total: {fmtBRL(custoTotal)} · {areaHa > 0 ? fmtBRL(custoTotal / areaHa) + "/ha" : ""}
                </div>
              </div>
            )}

            <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 22 }}>
              <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => setModal(false)}>Cancelar</OperationalButton>
              <OperationalButton data-arato-button="primary"
                style={{ ...btnV, opacity: salvando || !f.ciclo_id || !f.area_ha || !f.data_aplicacao ? 0.5 : 1 }}
                disabled={salvando || !f.ciclo_id || !f.area_ha || !f.data_aplicacao}
                onClick={salvar}>
                {salvando ? "Salvando…" : "⟳ Registrar e baixar estoque"}
              </OperationalButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
