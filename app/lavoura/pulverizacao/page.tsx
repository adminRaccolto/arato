"use client";
import OpcoesUnidade from "../../../components/OpcoesUnidade";
import { OperationalButton, OperationalGrid, OperationalHeading } from "../../../components/OperationalUI";
import SelectField from "../../../components/SelectField";
import InputData from "../../../components/InputData";
import { confirmarAcao } from "../../../components/ConfirmarAcao";
import { useState, useEffect } from "react";
import TopNav from "../../../components/TopNav";
import {
  listarTalhoes, listarInsumosParaConta,
  listarAnosSafra, listarTodosCiclos,
  criarPulverizacao, criarPulverizacaoItem, processarPulverizacao,
  criarPulverizacaoTalhoes, listarPulverizacaoTalhoesPorIds,
  listarPulverizacoesDaConta, listarPulverizacaoItens, excluirPulverizacao, listarFazendas, insumoAtivo } from "../../../lib/db";
import { useAuth } from "../../../components/AuthProvider";
import CascadeSelector, { type CascadeValues } from "../../../components/CascadeSelector";
import InputNumerico from "../../../components/InputNumerico";
import type { Talhao, Insumo, PulverizacaoOp, PulverizacaoItem, PulverizacaoTalhao, AnoSafra, Ciclo, Fazenda } from "../../../lib/supabase";
import { listarCiclosDasFazendas, listarTalhoesDasFazendas } from "../../../lib/db";

const inp: React.CSSProperties = { width: "100%", padding: "8px 10px", border: "0.5px solid var(--border-table)", borderRadius: 8, fontSize: 13, color: "var(--text-1)", background: "var(--bg-input)", boxSizing: "border-box", outline: "none" };
const lbl: React.CSSProperties = { fontSize: 11, color: "var(--text-2)", marginBottom: 4, display: "block" };
const btnV: React.CSSProperties = { padding: "8px 18px", background: "#1A5C38", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, cursor: "pointer", fontSize: 13 };
const btnR: React.CSSProperties = { padding: "8px 18px", border: "0.5px solid var(--border-table)", borderRadius: 8, background: "transparent", cursor: "pointer", fontSize: 13 };
const btnX: React.CSSProperties = { padding: "4px 10px", border: "0.5px solid #E24B4A50", borderRadius: 6, background: "#FCEBEB", cursor: "pointer", fontSize: 11, color: "#791F1F" };
const btnE: React.CSSProperties = { padding: "4px 10px", border: "0.5px solid var(--border-table)", borderRadius: 6, background: "transparent", cursor: "pointer", fontSize: 11, color: "#666" };
const secTit: React.CSSProperties = { fontSize: 11, fontWeight: 600, color: "#111111", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 10, marginTop: 16, paddingBottom: 4, borderBottom: "0.5px solid var(--border-table)" };

const fmtBRL = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmtData = (s?: string) => s ? s.split("-").reverse().join("/") : "—";
const fmtN = (v?: number | null, d = 2) => v != null ? v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }) : "—";

const TIPOS: Record<PulverizacaoOp["tipo"], { label: string; bg: string; color: string }> = {
  herbicida:          { label: "Herbicida",             bg: "#FAEEDA", color: "#633806" },
  fungicida:          { label: "Fungicida",             bg: "#E6F1FB", color: "#0C447C" },
  inseticida:         { label: "Inseticida",            bg: "#FBF0D8", color: "#7A5A12" },
  nematicida:         { label: "Nematicida",            bg: "#FBF3E0", color: "#8B5E14" },
  acaricida:          { label: "Acaricida",             bg: "#F1EFE8", color: "var(--text-2)"    },
  fertilizante_foliar:{ label: "Fertilizante Foliar",   bg: "#E8E8E8", color: "#0D0D0D" },
  regulador:          { label: "Regulador Crescimento", bg: "#FFF8EC", color: "#7A5200" },
  dessecacao:         { label: "Dessecação",            bg: "#F8EBE0", color: "#7A2E00" },
  outros:             { label: "Outros",                bg: "var(--bg-page)", color: "var(--text-2)"    },
};

const ESTADIOS = ["VE","V1","V2","V3","V4","V5","V6","R1","R2","R3","R4","R5","R6","R7","R8","Pós-emergência","Pré-emergência"];

type ItemForm = { insumo_id: string; dose_ha: string; unidade: string };

export default function PulverizacaoPage() {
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

  const [pulverizacoes, setPulverizacoes] = useState<PulverizacaoOp[]>([]);
  const [talhoes, setTalhoes]     = useState<Talhao[]>([]);
  const [insumos, setInsumos]     = useState<Insumo[]>([]);
  const [anosSafra, setAnosSafra] = useState<AnoSafra[]>([]);
  const [todosCiclos, setTodosCiclos] = useState<Ciclo[]>([]);
  const [fazendas, setFazendas]   = useState<Fazenda[]>([]);
  const [fazendaFiltro, setFazendaFiltro] = useState("");
  const [erroCarregamento, setErroCarregamento] = useState<string | null>(null);
  const [salvando, setSalvando]   = useState(false);
  const [modal, setModal]         = useState(false);
  const [detalhe, setDetalhe]     = useState<{ pulv: PulverizacaoOp; itens: PulverizacaoItem[] } | null>(null);
  const [talhoesPorPulv, setTalhoesPorPulv] = useState<Record<string, PulverizacaoTalhao[]>>({});

  const [f, setF] = useState({
    ano_safra_sel: "", ciclo_id: "", tipo: "herbicida" as PulverizacaoOp["tipo"],
    pre_pos: "" as "" | "pre" | "pos" | "dessecacao", estadio_fenologico: "",
    data_inicio: "", data_fim: "", area_ha: "",
    cap_tanque_l: "", vazao_l_ha: "", num_tanques: "",
    fiscal: false, observacao: "",
  });
  const [itens, setItens] = useState<ItemForm[]>([{ insumo_id: "", dose_ha: "", unidade: "L" }]);
  // Vários talhões podem compartilhar a mesma recomendação/calda num único
  // lançamento (pedido 24/out/2026) — custo não é rateado entre eles (fica
  // um só, igual sempre foi), mas cada talhão fica registrado individualmente
  // em pulverizacao_talhoes pra rastreabilidade (ver Seção 366).
  const [talhaoIdsSelecionados, setTalhaoIdsSelecionados] = useState<Set<string>>(new Set());

  function alternarTalhao(id: string) {
    setTalhaoIdsSelecionados(atual => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id); else novo.add(id);
      return novo;
    });
  }

  useEffect(() => {
    if (!fazendaId) return;
    setErroCarregamento(null);
    // Lista é da CONTA inteira (várias fazendas) — filtrar direto por fazendaId
    // (a fazenda "ativa"/sugerida da sessão) escondia lançamentos reais de
    // qualquer outra fazenda do cliente, mesmo já existindo. fazendaFiltro é
    // opcional e explícito (seletor "Todas as fazendas" por padrão).
    listarPulverizacoesDaConta(fazendaId)
      .then(data => {
        const lista = fazendaFiltro ? data.filter(p => p.fazenda_id === fazendaFiltro) : data;
        setPulverizacoes(lista);
        return listarPulverizacaoTalhoesPorIds(lista.map(p => p.id));
      })
      .then(vinculos => {
        const porPulv: Record<string, PulverizacaoTalhao[]> = {};
        vinculos.forEach(v => { (porPulv[v.pulverizacao_id] ??= []).push(v); });
        setTalhoesPorPulv(porPulv);
      })
      .catch(e => setErroCarregamento((e as {message?:string})?.message || JSON.stringify(e)));
    // Conta-wide: a lista de pulverizações agora mostra lançamentos de qualquer
    // fazenda da conta — o catálogo de insumos usado pra resolver nome do
    // produto precisa cobrir todas as fazendas também, senão um lançamento de
    // outra fazenda mostra o UUID do insumo em vez do nome.
    listarInsumosParaConta(contaId, fazendaId).then(ins => setInsumos(ins.filter(i => i.tipo === "insumo" && insumoAtivo(i)))).catch(() => {});
    listarAnosSafra(fazendaId).then(setAnosSafra).catch(() => {});
    listarFazendas(fazendaId).then(setFazendas).catch(() => {});
  }, [fazendaId, fazendaFiltro, contaId]);

  useEffect(() => {
    if (!fid) return;
    listarTalhoes(fid).then(setTalhoes).catch(() => {});
    listarTodosCiclos(fid).then(setTodosCiclos).catch(() => {});
    setTalhaoIdsSelecionados(new Set());
  }, [fid]);

  const ciclosDisponiveis = cascade.anoSafraId
    ? todosCiclos.filter(c => c.ano_safra_id === cascade.anoSafraId)
    : todosCiclos;

  const areaHa = parseFloat(f.area_ha) || 0;
  const caldaTotal = f.cap_tanque_l && f.num_tanques ? parseFloat(f.cap_tanque_l) * parseInt(f.num_tanques) : null;

  const calcItens = itens.filter(it => it.insumo_id && it.dose_ha).map(it => {
    const ins = insumos.find(i => i.id === it.insumo_id);
    const dose = parseFloat(it.dose_ha) || 0;
    const total = dose * areaHa;
    const vu = ins?.custo_medio ?? ins?.valor_unitario ?? 0;
    return { ...it, total_consumido: total, valor_unitario: vu, custo_ha: vu * dose, custo_total: vu * dose * areaHa, nome: ins?.nome ?? "—" };
  });
  const custoTotal = calcItens.reduce((s, it) => s + it.custo_total, 0);

  async function salvar() {
    if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Salvar)", perigo: false }))) return;
    if (!f.ciclo_id || !f.area_ha || !f.data_inicio) return;
    if (calcItens.length === 0) { alert("Adicione ao menos um produto."); return; }
    const talhoesSelecionados = talhoes.filter(t => talhaoIdsSelecionados.has(t.id));
    try {
      setSalvando(true);
      const pulv = await criarPulverizacao({
        fazenda_id: fid!, ciclo_id: f.ciclo_id,
        // Mantido como o primeiro talhão selecionado só por retrocompatibilidade
        // com leituras antigas que esperam 1 talhão — a lista completa vai pra
        // pulverizacao_talhoes abaixo.
        talhao_id: talhoesSelecionados[0]?.id || undefined,
        tipo: f.tipo,
        pre_pos: f.pre_pos || null,
        estadio_fenologico: f.estadio_fenologico || undefined,
        data_inicio: f.data_inicio, data_fim: f.data_fim || undefined,
        area_ha: areaHa,
        cap_tanque_l: f.cap_tanque_l ? parseFloat(f.cap_tanque_l) : undefined,
        vazao_l_ha: f.vazao_l_ha ? parseFloat(f.vazao_l_ha) : undefined,
        num_tanques: f.num_tanques ? parseInt(f.num_tanques) : undefined,
        calda_total_l: caldaTotal ?? undefined,
        custo_total: custoTotal,
        fiscal: f.fiscal, observacao: f.observacao || undefined,
      });
      const itensSalvos: PulverizacaoItem[] = [];
      for (const it of calcItens) {
        const item = await criarPulverizacaoItem({
          pulverizacao_id: pulv.id, fazenda_id: fid!,
          insumo_id: it.insumo_id, nome_produto: it.nome,
          dose_ha: parseFloat(it.dose_ha),
          unidade: it.unidade, total_consumido: it.total_consumido,
          valor_unitario: it.valor_unitario, custo_ha: it.custo_ha, custo_total: it.custo_total,
        });
        itensSalvos.push(item);
      }
      const nomes: Record<string, string> = {};
      calcItens.forEach(it => { nomes[it.insumo_id] = it.nome; });
      await processarPulverizacao(pulv, itensSalvos, nomes);
      if (talhoesSelecionados.length > 0) {
        await criarPulverizacaoTalhoes(pulv.id, talhoesSelecionados.map(t => ({ talhao_id: t.id, talhao_nome: t.nome, area_ha: t.area_ha })));
        setTalhoesPorPulv(p => ({ ...p, [pulv.id]: talhoesSelecionados.map(t => ({ id: t.id, pulverizacao_id: pulv.id, talhao_id: t.id, talhao_nome: t.nome, area_ha: t.area_ha })) }));
      }
      setPulverizacoes(p => [{ ...pulv, custo_total: custoTotal }, ...p]);
      setModal(false);
      setCascade({});
      setTalhaoIdsSelecionados(new Set());
      setItens([{ insumo_id: "", dose_ha: "", unidade: "L" }]);
      setF({ ano_safra_sel: "", ciclo_id: "", tipo: "herbicida", pre_pos: "", estadio_fenologico: "", data_inicio: "", data_fim: "", area_ha: "", cap_tanque_l: "", vazao_l_ha: "", num_tanques: "", fiscal: false, observacao: "" });
    } catch (e) { alert((e as {message?:string})?.message || JSON.stringify(e)); } finally { setSalvando(false); }
  }

  const CULT_LABEL: Record<string, string> = { soja: "Soja", milho1: "Milho 1ª", milho2: "Milho 2ª", algodao: "Algodão", sorgo: "Sorgo", trigo: "Trigo" };
  const cicloLabel = (id: string) => {
    const c = ciclosCliente.find(x => x.id === id) ?? todosCiclos.find(x => x.id === id);
    if (!c) return "—";
    const ano = anosSafra.find(a => a.id === c.ano_safra_id)?.descricao ?? "";
    // A descrição do ciclo já traz a safra ("Soja 2026/2027") — não depende da lista de anos safra carregada.
    const base = (c as { descricao?: string | null }).descricao || (CULT_LABEL[c.cultura] ?? c.cultura);
    return ano && !base.includes(ano) ? `${base} · ${ano}` : base;
  };

  return (
    <div data-arato-page="true" style={{ display: "flex", flexDirection: "column", minHeight: "100vh", background: "var(--bg-page)", fontFamily: "system-ui, sans-serif", fontSize: 13 }}>
      <TopNav />
      <main style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0, padding: "24px 28px" }}>
        <OperationalHeading as="header" data-arato-page-heading="true" style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, padding: "10px 18px", display: "flex", flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 16 }}>
          <div>
            <h1 data-arato-h1="true" style={{ margin: 0, fontSize: 17, color: "var(--text-1)", fontWeight: 600 }}>Pulverização</h1>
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

        {/* Stats */}
        <div data-arato-kpis="true" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 16 }}>
          {[
            { label: "Total de aplicações", valor: String(pulverizacoes.length), cor: "#111111" },
            { label: "Custo total defensivos", valor: fmtBRL(pulverizacoes.reduce((s, p) => s + (p.custo_total ?? 0), 0)), cor: "#E24B4A" },
            { label: "Área total tratada", valor: `${pulverizacoes.reduce((s, p) => s + p.area_ha, 0).toLocaleString("pt-BR")} ha`, cor: "#C9921B" },
          ].map((s, i) => (
            <div data-arato-statistic="display" key={i} style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, padding: "14px 16px" }}>
              <div style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 6 }}>{s.label}</div>
              <div style={{ fontSize: 20, fontWeight: 600, color: s.cor }}>{s.valor}</div>
            </div>
          ))}
        </div>

        {pulverizacoes.length === 0 ? (
          <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, padding: 40, textAlign: "center", color: "#444" }}>
            Nenhuma pulverização registrada.
          </div>
        ) : (
          <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
            <div data-arato-grid-container="true" style={{ overflowX: "auto" }}>
              <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ background: "var(--bg-page)" }}>
                    <th style={{ padding: "8px 14px", textAlign: "left", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>Safra / Talhão</th>
                    <th style={{ padding: "8px 14px", textAlign: "center", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>Tipo</th>
                    <th style={{ padding: "8px 14px", textAlign: "center", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>Estádio</th>
                    <th style={{ padding: "8px 14px", textAlign: "center", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>Data</th>
                    <th style={{ padding: "8px 14px", textAlign: "center", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>Área</th>
                    <th style={{ padding: "8px 14px", textAlign: "center", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>Calda Total</th>
                    <th style={{ padding: "8px 14px", textAlign: "center", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>Custo Total</th>
                    <th style={{ padding: "8px 14px", textAlign: "center", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}></th>
                  </tr>
                </thead>
                <tbody>
                  {pulverizacoes.map((p, i) => {
                    const tm = TIPOS[p.tipo];
                    return (
                      <tr key={p.id} style={{ borderBottom: i < pulverizacoes.length - 1 ? "0.5px solid var(--border-row)" : "none" }}>
                        <td style={{ padding: "10px 14px" }}>
                          <div style={{ color: "var(--text-1)", fontWeight: 600 }}>{cicloLabel(p.ciclo_id ?? "")}</div>
                          {(() => {
                            const vinculos = talhoesPorPulv[p.id];
                            if (vinculos && vinculos.length > 0) {
                              return <div style={{ fontSize: 11, color: "var(--text-2)" }}>{vinculos.map(v => v.talhao_nome || talhoesCliente.find(t => t.id === v.talhao_id)?.nome || "—").join(", ")}</div>;
                            }
                            if (p.talhao_id) {
                              return <div style={{ fontSize: 11, color: "var(--text-2)" }}>{(talhoesCliente.find(t => t.id === p.talhao_id) ?? talhoes.find(t => t.id === p.talhao_id))?.nome ?? "—"}</div>;
                            }
                            return null;
                          })()}
                        </td>
                        <td style={{ padding: "10px 14px", textAlign: "center" }}>
                          <span style={{ fontSize: 10, background: tm.bg, color: tm.color, padding: "2px 8px", borderRadius: 8, fontWeight: 600 }}>{tm.label}</span>
                          {p.pre_pos && <div style={{ fontSize: 10, color: "var(--text-2)", marginTop: 2 }}>{p.pre_pos === "pre" ? "Pré-emerg." : p.pre_pos === "pos" ? "Pós-emerg." : "Dessecação"}</div>}
                        </td>
                        <td style={{ padding: "10px 14px", textAlign: "center", color: "var(--text-1)" }}>{p.estadio_fenologico ?? "—"}</td>
                        <td style={{ padding: "10px 14px", textAlign: "center", color: "var(--text-1)" }}>{fmtData(p.data_inicio)}</td>
                        <td style={{ padding: "10px 14px", textAlign: "center", color: "var(--text-1)", fontWeight: 600 }}>{fmtN(p.area_ha)} ha</td>
                        <td style={{ padding: "10px 14px", textAlign: "center", color: "var(--text-1)" }}>
                          {p.calda_total_l ? `${fmtN(p.calda_total_l)} L` : "—"}
                        </td>
                        <td style={{ padding: "10px 14px", textAlign: "center", fontWeight: 600, color: "#E24B4A" }}>
                          {p.custo_total ? fmtBRL(p.custo_total) : (
                            <span style={{ color: "#EF9F27", fontSize: 11 }} title="Insumo sem preço no momento do registro">⚠️ s/ custo</span>
                          )}
                        </td>
                        <td style={{ padding: "10px 14px", textAlign: "right" }}>
                          <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                            <OperationalButton data-arato-button="secondary" style={btnE} onClick={async () => {
                              const itensList = await listarPulverizacaoItens(p.id);
                              // Recalcula com preço atual quando custo armazenado é zero
                              const itensRecalc = itensList.map(it => {
                                if ((it.custo_total ?? 0) > 0) return it;
                                const ins = insumos.find(i => i.id === it.insumo_id);
                                const vu = ins?.custo_medio ?? ins?.valor_unitario ?? 0;
                                if (!vu) return it;
                                const dose = it.dose_ha ?? 0;
                                const total = it.total_consumido ?? 0;
                                return { ...it, valor_unitario: vu, custo_ha: vu * dose, custo_total: vu * total };
                              });
                              setDetalhe({ pulv: p, itens: itensRecalc });
                            }}>Produtos</OperationalButton>
                            <OperationalButton data-arato-button="danger" style={btnX} onClick={() => { if (confirm("Excluir?")) excluirPulverizacao(p.id).then(() => setPulverizacoes(x => x.filter(r => r.id !== p.id))); }}>✕</OperationalButton>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </OperationalGrid>
            </div>
          </div>
        )}
      </main>

      {/* Modal Detalhe Produtos */}
      {detalhe && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex:2000 }}>
          <div data-arato-dialog="confirmation" style={{ background: "var(--bg-card)", borderRadius: 12, width: "100%", maxWidth: 640, maxHeight: "90vh", overflowY: "auto" as const, boxShadow: "0 20px 60px rgba(0,0,0,0.2)", padding: 26 }}>
            <div data-arato-dialog-body="true" style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 15, marginBottom: 4 }}>Produtos aplicados</div>
            <div data-arato-dialog-body="true" style={{ fontSize: 12, color: "var(--text-2)", marginBottom: detalhe.itens.some(it => (it.custo_total ?? 0) === 0 && (insumos.find(i => i.id === it.insumo_id)?.custo_medio ?? 0) > 0) ? 8 : 18 }}>
              {TIPOS[detalhe.pulv.tipo].label} · {fmtData(detalhe.pulv.data_inicio)} · {fmtN(detalhe.pulv.area_ha)} ha
            </div>
            {detalhe.itens.some(it => (it.custo_total ?? 0) === 0 && (insumos.find(i => i.id === it.insumo_id)?.custo_medio ?? 0) > 0) && (
              <div style={{ background: "#FBF3E0", border: "0.5px solid #EF9F27", borderRadius: 6, padding: "6px 10px", fontSize: 11, color: "#7A5200", marginBottom: 14 }}>
                ⚠️ Custo recalculado com o preço atual do insumo — valor original era R$0,00 (insumo sem preço no momento do registro).
              </div>
            )}
            <div data-arato-dialog-body="true" data-arato-grid-container="true" style={{ overflowX: "auto" }}>
              <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead><tr style={{ background: "var(--bg-page)" }}>
                  {["Produto", "Dose/ha", "Total Consumido", "Valor Unit.", "Custo/ha", "Custo Total"].map((h, i) => (
                    <th key={i} style={{ padding: "7px 12px", textAlign: i === 0 ? "left" : "right", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>{h}</th>
                  ))}
                </tr></thead>
                <tbody>
                  {detalhe.itens.map((it, i) => (
                    <tr key={it.id} style={{ borderBottom: i < detalhe.itens.length - 1 ? "0.5px solid var(--border-row)" : "none" }}>
                      <td style={{ padding: "8px 12px" }}>{insumos.find(x => x.id === it.insumo_id)?.nome ?? it.insumo_id}</td>
                      <td style={{ padding: "8px 12px", textAlign: "right" }}>{fmtN(it.dose_ha, 3)} {it.unidade}/ha</td>
                      <td style={{ padding: "8px 12px", textAlign: "right" }}>{fmtN(it.total_consumido, 3)} {it.unidade}</td>
                      <td style={{ padding: "8px 12px", textAlign: "right" }}>{fmtBRL(it.valor_unitario)}</td>
                      <td style={{ padding: "8px 12px", textAlign: "right", color: "#E24B4A" }}>{fmtBRL(it.custo_ha)}</td>
                      <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 600, color: "#E24B4A" }}>{fmtBRL(it.custo_total)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{ background: "var(--bg-page)", color: "var(--text-1)", fontWeight: 600 }}>
                    <td colSpan={4} style={{ padding: "7px 12px", textAlign: "right", fontSize: 11, color: "var(--text-2)" }}>TOTAL</td>
                    <td style={{ padding: "7px 12px", textAlign: "right", color: "#E24B4A" }}>{fmtBRL(detalhe.itens.reduce((s, it) => s + it.custo_ha, 0))}</td>
                    <td style={{ padding: "7px 12px", textAlign: "right", color: "#E24B4A" }}>{fmtBRL(detalhe.itens.reduce((s, it) => s + it.custo_total, 0))}</td>
                  </tr>
                </tfoot>
              </OperationalGrid>
            </div>
            <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", justifyContent: "flex-end", marginTop: 18 }}>
              <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => setDetalhe(null)}>Fechar</OperationalButton>
            </div>
          </div>
        </div>
      )}

      {/* Modal Registrar Aplicação */}
      {modal && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex:2000 }}>
          <div data-arato-dialog="page" style={{ background: "var(--bg-card)", borderRadius: 12, width: "100%", maxWidth: 740, maxHeight: "90vh", overflowY: "auto" as const, boxShadow: "0 20px 60px rgba(0,0,0,0.2)", padding: 26 }}>
            <div data-arato-dialog-body="true" style={{ marginBottom: 14 }}>
              <div data-arato-dialog-body="true" style={{ color: "var(--text-1)", fontWeight: 600, fontSize: 15 }}>Registrar Pulverização / Aplicação</div>
            </div>

            {/* Hierarquia: Fazenda → Safra → Ciclo → Talhão — Produtor/IE não se aplicam a
                lançamento de operação de campo (são dados fiscais, não de lavoura). */}
            <div data-arato-dialog-body="true" style={{ marginBottom: 14 }}>
              <CascadeSelector
                contaId={contaId}
                values={cascade}
                levels={["fazenda", "anoSafra", "ciclo"]}
                anoSafraRequired
                onChange={next => {
                  setCascade(next);
                  setF(p => ({ ...p, ano_safra_sel: next.anoSafraId ?? "", ciclo_id: next.cicloId ?? "" }));
                }}
              />
            </div>

            {/* Talhões — vários podem compartilhar a mesma calda/recomendação
                num único lançamento; custo fica único (não rateado), só a
                referência de quais talhões ele cobriu é N:1. */}
            <div data-arato-dialog-body="true" style={{ marginBottom: 14 }}>
              <label data-arato-label="true" style={lbl}>Talhões</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, border: "0.5px solid var(--border-table)", borderRadius: 8, padding: 10, maxHeight: 160, overflowY: "auto" as const }}>
                {talhoes.length === 0 && <span style={{ fontSize: 12, color: "var(--text-2)" }}>Selecione a fazenda para listar os talhões.</span>}
                {talhoes.map(t => {
                  const sel = talhaoIdsSelecionados.has(t.id);
                  return (
                    <label key={t.id} style={{ display: "flex", alignItems: "center", gap: 6, padding: "5px 10px", borderRadius: 6, border: "0.5px solid var(--border-table)", background: sel ? "#EAF0F6" : "transparent", fontSize: 12, cursor: "pointer" }}>
                      <input type="checkbox" checked={sel} onChange={() => alternarTalhao(t.id)} />
                      {t.nome} ({fmtN(t.area_ha, 1)} ha)
                    </label>
                  );
                })}
              </div>
              {talhaoIdsSelecionados.size > 0 && (
                <div style={{ marginTop: 6, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 11, color: "var(--text-2)" }}>
                    {talhaoIdsSelecionados.size} talhão(ões) selecionado(s) — soma: {fmtN(talhoes.filter(t => talhaoIdsSelecionados.has(t.id)).reduce((s, t) => s + t.area_ha, 0), 1)} ha
                  </span>
                  <OperationalButton data-arato-button="secondary" style={{ ...btnR, padding: "4px 10px", fontSize: 11 }}
                    onClick={() => setF(p => ({ ...p, area_ha: String(talhoes.filter(t => talhaoIdsSelecionados.has(t.id)).reduce((s, t) => s + t.area_ha, 0)) }))}>
                    Usar soma na Área (ha)
                  </OperationalButton>
                </div>
              )}
            </div>

            <div data-arato-dialog-body="true" style={{ background: "#E8E8E8", border: "0.5px solid #11111140", borderRadius: 8, padding: "10px 14px", marginBottom: 14, fontSize: 12, color: "#0D0D0D" }}>
              ⟳ Ao salvar: baixa automática do estoque de cada produto pelo custo médio. Não gera título no Contas a Pagar: o título nasce na NF de compra.
            </div>

            {erroCarregamento && (
              <div style={{ background: "#FCEBEB", border: "0.5px solid #E24B4A60", borderRadius: 8, padding: "8px 12px", marginBottom: 12, fontSize: 12, color: "#791F1F" }}>
                Erro ao carregar dados: {erroCarregamento}
              </div>
            )}

            {/* Identificação */}
            <div data-arato-dialog-body="true" style={secTit}>Identificação</div>
            <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginBottom: 16 }}>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Tipo de Aplicação *</label>
                <SelectField style={inp} value={f.tipo} onChange={e => setF(p => ({ ...p, tipo: e.target.value as PulverizacaoOp["tipo"] }))}>
                  {Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </SelectField>
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Pré / Pós Emergência</label>
                <SelectField style={inp} value={f.pre_pos} onChange={e => setF(p => ({ ...p, pre_pos: e.target.value as "" | "pre" | "pos" | "dessecacao" }))}>
                  <option value="">—</option>
                  <option value="pre">Pré-emergência</option>
                  <option value="pos">Pós-emergência</option>
                  <option value="dessecacao">Dessecação</option>
                </SelectField>
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Estádio Fenológico</label>
                <SelectField style={inp} value={f.estadio_fenologico} onChange={e => setF(p => ({ ...p, estadio_fenologico: e.target.value }))}>
                  <option value="">—</option>
                  {ESTADIOS.map(e => <option key={e} value={e}>{e}</option>)}
                </SelectField>
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Área (ha) *</label>
                <InputNumerico style={inp} placeholder="Ex: 500" value={f.area_ha} onChange={v => setF(p => ({ ...p, area_ha: v }))} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Data Início *</label>
                <InputData calendario style={inp} type="date" value={f.data_inicio} onChange={e => setF(p => ({ ...p, data_inicio: e.target.value }))} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Data Término</label>
                <InputData calendario style={inp} type="date" value={f.data_fim} onChange={e => setF(p => ({ ...p, data_fim: e.target.value }))} />
              </div>
            </div>

            {/* Calda */}
            <div data-arato-dialog-body="true" style={secTit}>Calda / Pulverizador</div>
            <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginBottom: 16 }}>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Cap. Tanque (L)</label>
                <InputNumerico style={inp} decimais={0} placeholder="Ex: 2000" value={f.cap_tanque_l} onChange={v => setF(p => ({ ...p, cap_tanque_l: v }))} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Vazão (L/ha)</label>
                <InputNumerico style={inp} placeholder="Ex: 100" value={f.vazao_l_ha} onChange={v => setF(p => ({ ...p, vazao_l_ha: v }))} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Nº de Tanques</label>
                <InputNumerico style={inp} decimais={0} placeholder="Ex: 25" value={f.num_tanques} onChange={v => setF(p => ({ ...p, num_tanques: v }))} />
              </div>
              <div data-arato-dialog-body="true" style={{ display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
                {caldaTotal !== null && (
                  <div style={{ background: "var(--bg-page)", border: "0.5px solid var(--border-table)", borderRadius: 8, padding: "8px 10px", fontSize: 12 }}>
                    <div style={{ color: "var(--text-2)", fontSize: 10, marginBottom: 2 }}>Calda Total</div>
                    <strong>{fmtN(caldaTotal)} L</strong>
                  </div>
                )}
              </div>
            </div>

            {/* Produtos */}
            <div data-arato-dialog-body="true" style={secTit}>Produtos Aplicados</div>
            <div data-arato-dialog-body="true" data-arato-grid-container="true" style={{ overflowX: "auto", marginBottom: 10 }}>
              <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead><tr style={{ background: "var(--bg-page)" }}>
                  {["Produto (estoque)", "Un.", "Dose/ha", "Total", "Custo/ha", "Custo Total", ""].map((h, i) => (
                    <th key={i} style={{ padding: "7px 10px", textAlign: i === 0 ? "left" : "center", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>{h}</th>
                  ))}
                </tr></thead>
                <tbody>
                  {itens.map((it, idx) => {
                    const ins = insumos.find(i => i.id === it.insumo_id);
                    const dose = parseFloat(it.dose_ha) || 0;
                    const total = dose * areaHa;
                    const vu = ins?.custo_medio ?? ins?.valor_unitario ?? 0;
                    const custoHa = vu * dose;
                    const custoTot = custoHa * areaHa;
                    return (
                      <tr key={idx} style={{ borderBottom: "0.5px solid var(--border-row)" }}>
                        <td style={{ padding: "6px 8px" }}>
                          <SelectField style={{ ...inp, fontSize: 12 }} value={it.insumo_id} onChange={e => setItens(p => p.map((x, j) => j === idx ? { ...x, insumo_id: e.target.value, unidade: insumos.find(i => i.id === e.target.value)?.unidade ?? "L" } : x))}>
                            <option value="">— Produto —</option>
                            {insumos.map(i => <option key={i.id} value={i.id}>{i.nome}{i.subgrupo ? ` (${i.subgrupo})` : ""} · Estoq: {fmtN(i.estoque)} {i.unidade}</option>)}
                          </SelectField>
                        </td>
                        <td style={{ padding: "6px 8px", width: 70 }}>
                          {it.insumo_id ? (
                            <div style={{ ...inp, fontSize: 12, background: "var(--bg-page)", color: "#111111", fontWeight: 600, textAlign: "center", cursor: "default" }}
                              title="Unidade travada pelo cadastro do insumo">
                              {it.unidade}
                            </div>
                          ) : (
                            <SelectField style={{ ...inp, fontSize: 12 }} value={it.unidade} onChange={e => setItens(p => p.map((x, j) => j === idx ? { ...x, unidade: e.target.value } : x))}>
                              <OpcoesUnidade base={["L","kg","mL","g","sc","t","un"]} atual={it.unidade} />
                            </SelectField>
                          )}
                        </td>
                        <td style={{ padding: "6px 8px", width: 90 }}>
                          <InputNumerico style={{ ...inp, fontSize: 12, textAlign: "right" }} decimais={3} placeholder="0,000" value={it.dose_ha} onChange={v => setItens(p => p.map((x, j) => j === idx ? { ...x, dose_ha: v } : x))} />
                        </td>
                        <td style={{ padding: "6px 8px", width: 100 }}>
                          <InputNumerico
                            style={{ ...inp, fontSize: 12, textAlign: "right" }}
                            decimais={2}
                            placeholder="0,00"
                            value={total > 0 ? total : ""}
                            disabled={areaHa <= 0}
                            title={areaHa <= 0 ? "Preencha a Área (ha) para lançar o total direto" : "Informe o total e o sistema calcula a dose/ha"}
                            onChange={v => {
                              if (areaHa <= 0) return;
                              const novoTotal = parseFloat(v) || 0;
                              setItens(p => p.map((x, j) => j === idx ? { ...x, dose_ha: String(novoTotal / areaHa) } : x));
                            }}
                          />
                        </td>
                        <td style={{ padding: "6px 8px", textAlign: "center", fontSize: 12, color: "#E24B4A" }}>{custoHa > 0 ? fmtBRL(custoHa) : "—"}</td>
                        <td style={{ padding: "6px 8px", textAlign: "center", fontSize: 12, fontWeight: 600, color: "#E24B4A" }}>{custoTot > 0 ? fmtBRL(custoTot) : "—"}</td>
                        <td style={{ padding: "6px 8px", width: 40 }}>
                          {itens.length > 1 && <OperationalButton data-arato-button="danger" style={btnX} onClick={() => setItens(p => p.filter((_, j) => j !== idx))}>✕</OperationalButton>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </OperationalGrid>
            </div>
            <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <OperationalButton data-arato-button="secondary" style={{ ...btnR, fontSize: 12 }} onClick={() => setItens(p => [...p, { insumo_id: "", dose_ha: "", unidade: "L" }])}>+ Produto</OperationalButton>
              {custoTotal > 0 && (
                <div style={{ fontSize: 12, color: "var(--text-2)" }}>
                  Custo total: <strong style={{ color: "#E24B4A" }}>{fmtBRL(custoTotal)}</strong>
                  {areaHa > 0 && <> · <strong style={{ color: "#E24B4A" }}>{fmtBRL(custoTotal / areaHa)}/ha</strong></>}
                </div>
              )}
            </div>

            <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 12, alignItems: "end" }}>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Observação</label>
                <input style={inp} value={f.observacao} onChange={e => setF(p => ({ ...p, observacao: e.target.value }))} />
              </div>
              <label data-arato-label="true" style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: 13, paddingBottom: 2 }}>
                <input type="checkbox" checked={f.fiscal} onChange={e => setF(p => ({ ...p, fiscal: e.target.checked }))} />
                Fiscal
              </label>
            </div>

            <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 22 }}>
              <OperationalButton data-arato-button="secondary" style={btnR} onClick={() => setModal(false)}>Cancelar</OperationalButton>
              <OperationalButton data-arato-button="primary" style={{ ...btnV, opacity: salvando || !f.ciclo_id || !f.area_ha || !f.data_inicio ? 0.5 : 1 }}
                disabled={salvando || !f.ciclo_id || !f.area_ha || !f.data_inicio}
                onClick={salvar}>{salvando ? "Salvando…" : "⟳ Registrar e baixar estoque"}</OperationalButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
