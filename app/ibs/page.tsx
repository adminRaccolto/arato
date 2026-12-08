"use client";
import { OperationalButton, OperationalGrid, OperationalHeading } from "../../components/OperationalUI";
import { useEffect, useState } from "react";
import TopNav from "../../components/TopNav";
import InputNumerico from "../../components/InputNumerico";
import { supabase } from "../../lib/supabase";
import { lerAliquotasIbsCbs, aliquotaNaData, type AliquotaIbsCbs } from "../../lib/fiscal/ibs-cbs-aliquotas";

// ─────────────────────────────────────────────────────────────
// Cronograma de transição — EC 132/2023 e LC 214/2025. Alíquotas efetivas de cada ano vêm da tabela nacional
// (Gestão Arato → Alíquotas IBS/CBS, Seção 476); aqui fica só o desenho da transição, que é fixo na lei.
// ─────────────────────────────────────────────────────────────
const CRONOGRAMA = [
  { ano: 2026, cbs: "0,9% (teste)",            ibsPct: 0,   ibsTxt: "0,1% (teste)",          desc: "Ano de teste — valores destacados na nota e compensáveis com PIS/COFINS" },
  { ano: 2027, cbs: "Referência − 0,1 ponto",  ibsPct: 0,   ibsTxt: "0,05% UF + 0,05% mun.", desc: "CBS passa a valer de verdade; PIS e COFINS são extintos" },
  { ano: 2028, cbs: "Referência − 0,1 ponto",  ibsPct: 0,   ibsTxt: "0,05% UF + 0,05% mun.", desc: "Mesmas regras de 2027" },
  { ano: 2029, cbs: "Referência cheia",        ibsPct: 10,  ibsTxt: "10% da alíquota cheia", desc: "ICMS e ISS caem para 90%" },
  { ano: 2030, cbs: "Referência cheia",        ibsPct: 20,  ibsTxt: "20% da alíquota cheia", desc: "ICMS e ISS caem para 80%" },
  { ano: 2031, cbs: "Referência cheia",        ibsPct: 30,  ibsTxt: "30% da alíquota cheia", desc: "ICMS e ISS caem para 70%" },
  { ano: 2032, cbs: "Referência cheia",        ibsPct: 40,  ibsTxt: "40% da alíquota cheia", desc: "ICMS e ISS caem para 60%" },
  { ano: 2033, cbs: "Referência cheia",        ibsPct: 100, ibsTxt: "Alíquota cheia",        desc: "ICMS e ISS extintos — IBS e CBS integrais" },
];

// Reduções do agro na LC 214/2025 (o CST/cClassTrib de cada NCM fica em Parâmetros → NCM)
const REDUCOES_AGRO = [
  { ncm: "1201.90",   produto: "Soja em grão",              reducao: 60, obs: "Produto agropecuário in natura (CST 200 · cClassTrib 200036)" },
  { ncm: "1005.90",   produto: "Milho em grão",             reducao: 60, obs: "Produto agropecuário in natura (CST 200 · cClassTrib 200036)" },
  { ncm: "5201.00",   produto: "Algodão não cardado",       reducao: 60, obs: "Produto agropecuário in natura (CST 200 · cClassTrib 200036)" },
  { ncm: "1001.99",   produto: "Trigo",                     reducao: 60, obs: "Produto agropecuário in natura (CST 200 · cClassTrib 200036)" },
  { ncm: "3105.20",   produto: "Fertilizantes N-P-K",       reducao: 60, obs: "Insumo agropecuário do Anexo IX (CST 200 · cClassTrib 200038)" },
  { ncm: "3808.91",   produto: "Defensivos agrícolas",      reducao: 60, obs: "Insumo agropecuário do Anexo IX (CST 200 · cClassTrib 200038)" },
  { ncm: "1209.91",   produto: "Sementes para semeadura",   reducao: 60, obs: "Insumo agropecuário do Anexo IX (CST 200 · cClassTrib 200038)" },
  { ncm: "8432.00",   produto: "Máquinas agrícolas",        reducao: 0,  obs: "Sem redução — o imposto pago vira crédito integral" },
];

const diasAte2027 = Math.max(0, Math.ceil((new Date("2027-01-01").getTime() - new Date().getTime()) / 86400000));

type Aba = "visao" | "calculo" | "impacto" | "cronograma";

export default function IBSCBS() {
  const [aba, setAba] = useState<Aba>("visao");

  // Configuração de alíquotas (simulação)
  // Ponto de partida: alíquotas de 2027 da tabela nacional (o usuário pode ajustar para simular outros anos)
  const [aliqCBS,    setAliqCBS]    = useState(11.2);
  const [aliqIBSest, setAliqIBSest] = useState(0.05);
  const [aliqIBSmun, setAliqIBSmun] = useState(0.05);
  const [ref2027, setRef2027] = useState<AliquotaIbsCbs | null>(null);
  useEffect(() => {
    lerAliquotasIbsCbs(supabase).then(b => {
      let a: AliquotaIbsCbs | null = null;
      try { a = aliquotaNaData(b.linhas, "2027-01-01"); } catch { a = null; }
      if (!a) return;
      setRef2027(a); setAliqCBS(a.cbs_aliq); setAliqIBSest(a.ibs_uf_aliq); setAliqIBSmun(a.ibs_mun_aliq);
    }).catch(() => undefined);
  }, []);
  const [receitaAnual, setReceitaAnual] = useState(0);
  const [creditosInsumos, setCreditosInsumos] = useState(0);

  const aliqIBS   = aliqIBSest + aliqIBSmun;
  const aliqTotal = aliqCBS + aliqIBS;
  const tribBruto = receitaAnual * aliqTotal / 100;
  const creditos  = creditosInsumos * aliqTotal / 100;
  const tribLiq   = Math.max(0, tribBruto - creditos);
  const economia  = tribBruto - tribLiq;

  const fmtBRL = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  return (
    <div data-arato-page="true" style={{ display: "flex", flexDirection: "column", minHeight: "100vh", background: "var(--bg-page)", fontFamily: "system-ui, sans-serif", fontSize: 13 }}>
      <TopNav />
      <main style={{ flex: 1, display: "flex", flexDirection: "column" }}>

        {/* Header */}
        <OperationalHeading as="header" data-arato-page-heading="true" style={{ background: "var(--bg-card)", borderBottom: "0.5px solid var(--border-table)", padding: "10px 22px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <h1 data-arato-h1="true" style={{ margin: 0, fontSize: 17, fontWeight: 600, color: "var(--text-1)" }}>IBS / CBS — Reforma Tributária 2027</h1>
          </div>
          <div data-arato-statistic="display" style={{ background: diasAte2027 <= 180 ? "#FCEBEB" : "#FBF3E0", border: `0.5px solid ${diasAte2027 <= 180 ? "#E24B4A" : "#C9921B"}40`, borderRadius: 10, padding: "8px 16px", textAlign: "center" }}>
            <div style={{ fontSize: 22, fontWeight: 800, color: diasAte2027 <= 180 ? "#E24B4A" : "#C9921B" }}>{diasAte2027.toLocaleString("pt-BR")}</div>
          </div>
        </OperationalHeading>

        <div style={{ padding: "16px 22px", flex: 1 }}>

          {/* Abas */}
          <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
            <div data-arato-tabs="true" style={{ display: "flex", borderBottom: "0.5px solid var(--border-table)" }}>
              {([
                ["visao",      "Visão Geral"],
                ["calculo",    "Calculadora"],
                ["impacto",    "Agro — Reduções"],
                ["cronograma", "Cronograma"],
              ] as [Aba, string][]).map(([key, label]) => (
                <OperationalButton data-arato-tab-active={aba === (key)} data-arato-tab="true" data-arato-button="toggle" key={key} onClick={() => setAba(key)} style={{
                  padding: "10px 20px", border: "none",
                  background: aba === key ? "#fff" : "var(--bg-card)",
                  borderBottom: aba === key ? "2px solid #1A5C38" : "2px solid transparent",
                  cursor: "pointer", fontSize: 13,
                  fontWeight: aba === key ? 600 : 400,
                  color: aba === key ? "#1A5C38" : "var(--text-2)",
                }}>
                  {label}
                </OperationalButton>
              ))}
            </div>

            {/* ── ABA: VISÃO GERAL ── */}
            {aba === "visao" && (
              <div style={{ padding: 24 }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>

                  {/* O que muda */}
                  <div>
                    <div style={{ fontWeight: 600, color: "var(--text-1)", marginBottom: 14 }}>O que muda com a Reforma</div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      {[
                        { de: "PIS + COFINS (federal)", para: "CBS — Contribuição sobre Bens e Serviços", cor: "#111111" },
                        { de: "ICMS (estadual)",        para: "IBS — estadual",                          cor: "#1A5C38" },
                        { de: "ISS (municipal)",        para: "IBS — municipal",                         cor: "#1A5C38" },
                        { de: "IPI (federal)",          para: "IS — Imposto Seletivo (bens nocivos)",    cor: "#C9921B" },
                      ].map((r, i) => (
                        <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, background: "var(--bg-card)", borderRadius: 8, padding: "10px 12px", border: "0.5px solid var(--border-row)" }}>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontSize: 11, color: "var(--text-3)", textDecoration: "line-through" }}>{r.de}</div>
                          </div>
                          <div style={{ fontSize: 14, color: "#bbb" }}>→</div>
                          <div style={{ flex: 1.5 }}>
                            <div style={{ fontSize: 12, fontWeight: 600, color: r.cor }}>{r.para}</div>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div style={{ marginTop: 20 }}>
                      <div style={{ fontWeight: 600, color: "var(--text-1)", marginBottom: 12 }}>Princípios fundamentais</div>
                      {[
                        { icon: "◈", titulo: "Não-cumulatividade plena", desc: "Crédito total sobre todos os insumos, bens de capital e serviços adquiridos na atividade rural." },
                        { icon: "▦", titulo: "Princípio de destino",     desc: "O imposto fica no estado/município onde o produto é consumido, não onde é produzido." },
                        { icon: "⟳", titulo: "Split payment",            desc: "O imposto é retido automaticamente pelo sistema financeiro no momento do pagamento." },
                        { icon: "◉", titulo: "Alíquota de referência",   desc: "Alíquota única nacional com ajustes estaduais/municipais dentro de bandas definidas." },
                      ].map((p, i) => (
                        <div key={i} style={{ display: "flex", gap: 10, padding: "10px 0", borderBottom: i < 3 ? "0.5px solid var(--border-row)" : "none" }}>
                          <span style={{ fontSize: 16, color: "#1A5C38", flexShrink: 0 }}>{p.icon}</span>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: 12, color: "var(--text-1)" }}>{p.titulo}</div>
                            <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>{p.desc}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Alíquotas */}
                  <div>
                    <div style={{ fontWeight: 600, color: "var(--text-1)", marginBottom: 14 }}>Alíquotas de referência (2027)</div>
                    <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, padding: "16px 18px", marginBottom: 14 }}>
                      {[
                        { label: "CBS — federal",         val: `${(ref2027?.cbs_aliq ?? 11.2).toFixed(2)}%`,  cor: "#111111", sub: ref2027?.cbs_referencia != null ? `Substitui PIS + COFINS · referência ${ref2027.cbs_referencia.toFixed(2)}% − 0,1 ponto` : "Substitui PIS + COFINS · referência − 0,1 ponto" },
                        { label: "IBS — estadual",        val: `${(ref2027?.ibs_uf_aliq ?? 0.05).toFixed(2)}%`,  cor: "#1A5C38", sub: "Fixo na lei para 2027 e 2028" },
                        { label: "IBS — municipal",       val: `${(ref2027?.ibs_mun_aliq ?? 0.05).toFixed(2)}%`, cor: "#1A5C38", sub: "Fixo na lei para 2027 e 2028" },
                        { label: "TOTAL 2027",            val: `${((ref2027?.cbs_aliq ?? 11.2) + (ref2027?.ibs_uf_aliq ?? 0.05) + (ref2027?.ibs_mun_aliq ?? 0.05)).toFixed(2)}%`, cor: "var(--text-1)", sub: ref2027 ? ref2027.fonte : "Sobre receita bruta, com crédito pleno", bold: true },
                      ].map((r, i) => (
                        <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: i < 3 ? "0.5px solid var(--border-row)" : "none" }}>
                          <div>
                            <div style={{ fontSize: 13, fontWeight: r.bold ? 700 : 500, color: r.cor }}>{r.label}</div>
                            <div style={{ fontSize: 10, color: "var(--text-3)" }}>{r.sub}</div>
                          </div>
                          <div style={{ fontSize: r.bold ? 18 : 15, fontWeight: r.bold ? 800 : 600, color: r.cor }}>{r.val}</div>
                        </div>
                      ))}
                    </div>

                    <div style={{ background: "#EAF3DE", border: "0.5px solid #1A5C3840", borderRadius: 10, padding: "14px 16px" }}>
                      <div style={{ fontWeight: 600, color: "#1A5C38", marginBottom: 8, fontSize: 13 }}>✓ Vantagens para o agronegócio</div>
                      {[
                        "Grãos e demais produtos in natura (soja, milho, algodão, trigo) com redução de 60%",
                        "Insumos do Anexo IX (fertilizantes, defensivos, sementes) com redução de 60%",
                        "Produtor com receita anual até R$ 3,6 milhões pode optar por não ser contribuinte (o comprador recebe crédito presumido)",
                        "Crédito pleno sobre todos os insumos da cadeia",
                        "Devolução de créditos acumulados em 60 dias (prazo legal)",
                      ].map((t, i) => (
                        <div key={i} style={{ display: "flex", gap: 8, marginBottom: 6, fontSize: 12 }}>
                          <span style={{ color: "#1A5C38", flexShrink: 0 }}>✓</span>
                          <span style={{ color: "var(--text-1)" }}>{t}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ── ABA: CALCULADORA ── */}
            {aba === "calculo" && (
              <div style={{ padding: 24 }}>
                <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24 }}>

                  <div>
                    <div style={{ fontWeight: 600, color: "var(--text-1)", marginBottom: 16 }}>Simulação IBS/CBS — sua propriedade</div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                      <div>
                        <label data-arato-label="true" style={{ fontSize: 11, color: "var(--text-2)", display: "block", marginBottom: 5 }}>Receita bruta anual estimada (R$)</label>
                        <InputNumerico decimais={0} value={receitaAnual || ""} onChange={v => setReceitaAnual(Number(v))} placeholder="Ex: 5.000.000" style={{ width: "100%", padding: "10px 12px", border: "1px solid var(--border-table)", borderRadius: 8, fontSize: 13, color: "var(--text-1)", boxSizing: "border-box" }} />
                      </div>
                      <div>
                        <label data-arato-label="true" style={{ fontSize: 11, color: "var(--text-2)", display: "block", marginBottom: 5 }}>Total de insumos e serviços comprados com nota (R$)</label>
                        <InputNumerico decimais={0} value={creditosInsumos || ""} onChange={v => setCreditosInsumos(Number(v))} placeholder="Ex: 2.000.000" style={{ width: "100%", padding: "10px 12px", border: "1px solid var(--border-table)", borderRadius: 8, fontSize: 13, color: "var(--text-1)", boxSizing: "border-box" }} />
                      </div>

                      <div style={{ borderTop: "0.5px solid var(--border-row)", paddingTop: 14 }}>
                        <div style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 10 }}>Alíquotas de 2027 (tabela nacional) — ajuste para simular outro ano</div>
                        {[
                          { label: "CBS (federal)", val: aliqCBS, set: setAliqCBS },
                          { label: "IBS estadual", val: aliqIBSest, set: setAliqIBSest },
                          { label: "IBS municipal", val: aliqIBSmun, set: setAliqIBSmun },
                        ].map((r, i) => (
                          <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
                            <label data-arato-label="true" style={{ fontSize: 12, color: "var(--text-2)", width: 130, flexShrink: 0 }}>{r.label}</label>
                            <InputNumerico value={r.val} onChange={v => r.set(Number(v))} style={{ width: 80, padding: "5px 8px", border: "0.5px solid var(--border-table)", borderRadius: 6, fontSize: 12, color: "var(--text-1)" }} />
                            <span style={{ fontSize: 11, color: "var(--text-3)" }}>%</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div>
                    <div style={{ fontWeight: 600, color: "var(--text-1)", marginBottom: 16 }}>Resultado da simulação</div>
                    {receitaAnual === 0 ? (
                      <div style={{ background: "var(--bg-page)", borderRadius: 12, padding: 24, textAlign: "center", color: "var(--text-3)", fontSize: 12 }}>
                        Informe a receita anual para simular
                      </div>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                        {[
                          { label: "Receita bruta",        val: receitaAnual,  cor: "var(--text-1)" },
                          { label: `IBS/CBS bruto (${aliqTotal.toFixed(2)}%)`, val: tribBruto, cor: "#E24B4A" },
                          { label: `(-) Créditos insumos`, val: -creditos,     cor: "#1A5C38" },
                          { label: "IBS/CBS líquido",      val: tribLiq,       cor: "#E24B4A", bold: true },
                          { label: "Economia com créditos",val: economia,      cor: "#1A5C38", bold: true },
                          { label: "Carga efetiva",        val: receitaAnual > 0 ? tribLiq / receitaAnual * 100 : 0, pct: true, cor: "var(--text-1)" },
                        ].map((l, i) => (
                          <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px", background: l.bold ? "var(--bg-page)" : "var(--bg-card)", border: "0.5px solid var(--border-row)", borderRadius: 8 }}>
                            <span style={{ fontSize: 12, color: "var(--text-2)" }}>{l.label}</span>
                            <span style={{ fontSize: l.bold ? 16 : 13, fontWeight: l.bold ? 700 : 500, color: l.cor }}>
                              {l.pct ? `${(l.val as number).toFixed(2)}%` : fmtBRL(Math.abs(l.val as number))}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ── ABA: REDUÇÕES AGRO ── */}
            {aba === "impacto" && (
              <div style={{ padding: 24 }}>
                <div style={{ marginBottom: 14, fontSize: 12, color: "var(--text-2)", background: "#EAF3DE", border: "0.5px solid #1A5C3840", borderRadius: 8, padding: "10px 14px" }}>
                  <strong style={{ color: "#1A5C38" }}>Agronegócio beneficiado:</strong> A LC 214/2025 reduz em 60% as alíquotas de IBS e CBS sobre produtos agropecuários in natura e sobre os insumos do Anexo IX. Máquinas não têm redução, mas o imposto pago vira crédito.
                </div>
                <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ background: "var(--bg-page)" }}>
                      {["NCM", "Produto / Insumo", "Redução", "Alíquota efetiva", "Observação"].map((h, i) => (
                        <th key={i} style={{ padding: "8px 14px", textAlign: i >= 2 ? "center" : "left", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)" }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {REDUCOES_AGRO.map((r, i) => {
                      const efetiva = aliqTotal * (1 - r.reducao / 100);
                      return (
                        <tr key={i} style={{ borderBottom: i < REDUCOES_AGRO.length - 1 ? "0.5px solid var(--border-row)" : "none" }}>
                          <td style={{ padding: "9px 14px", color: "var(--text-1)", fontFamily: "monospace", fontSize: 12 }}>{r.ncm}</td>
                          <td style={{ padding: "9px 14px", color: "var(--text-1)", fontWeight: 600 }}>{r.produto}</td>
                          <td style={{ padding: "9px 14px", textAlign: "center" }}>
                            <span style={{ background: r.reducao > 0 ? "#FBF3E0" : "var(--bg-page)", color: r.reducao > 0 ? "#7A5A12" : "var(--text-2)", fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 6 }}>
                              {r.reducao > 0 ? `${r.reducao}%` : "—"}
                            </span>
                          </td>
                          <td style={{ padding: "9px 14px", textAlign: "center", fontWeight: 700, color: r.reducao > 0 ? "#C9921B" : "var(--text-1)" }}>
                            {`${efetiva.toFixed(2)}%`}
                          </td>
                          <td style={{ padding: "9px 14px", color: "var(--text-2)", fontSize: 11 }}>{r.obs}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </OperationalGrid>
              </div>
            )}

            {/* ── ABA: CRONOGRAMA ── */}
            {aba === "cronograma" && (
              <div style={{ padding: 24 }}>
                <div style={{ fontWeight: 600, color: "var(--text-1)", marginBottom: 16 }}>Calendário de transição — 2026 a 2033</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {CRONOGRAMA.map((c, i) => {
                    const passado   = c.ano < new Date().getFullYear();
                    const corrente  = c.ano === new Date().getFullYear();
                    return (
                      <div key={i} style={{
                        display: "flex", alignItems: "center", gap: 16,
                        padding: "12px 16px", borderRadius: 10,
                        background: corrente ? "#EAF3DE" : passado ? "var(--bg-card)" : "var(--bg-card)",
                        border: `0.5px solid ${corrente ? "#1A5C38" : "var(--border-table)"}`,
                        opacity: passado ? 0.7 : 1,
                      }}>
                        <div style={{ width: 54, textAlign: "center", flexShrink: 0 }}>
                          <div style={{ fontSize: 16, fontWeight: 800, color: corrente ? "#1A5C38" : "var(--text-1)" }}>{c.ano}</div>
                          {corrente && <div style={{ fontSize: 9, color: "#1A5C38", fontWeight: 600 }}>ATUAL</div>}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-1)", marginBottom: 2 }}>{c.desc}</div>
                          <div style={{ display: "flex", gap: 12 }}>
                            <span style={{ fontSize: 11, color: "#111111" }}>CBS: <strong>{c.cbs}</strong></span>
                            <span style={{ fontSize: 11, color: "#1A5C38" }}>IBS: <strong>{c.ibsTxt}</strong></span>
                          </div>
                        </div>
                        <div style={{ width: 200, flexShrink: 0 }}>
                          <div style={{ height: 8, background: "var(--border-row)", borderRadius: 4, overflow: "hidden" }}>
                            <div style={{ height: "100%", width: `${c.ibsPct}%`, background: "#1A5C38", borderRadius: 4, transition: "width 0.3s" }} />
                          </div>
                          <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 2, textAlign: "right" }}>IBS {c.ibsPct}% implementado</div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div style={{ marginTop: 20, background: "#FBF3E0", border: "0.5px solid #C9921B40", borderRadius: 10, padding: "14px 16px", fontSize: 12 }}>
                  <div style={{ fontWeight: 600, color: "#C9921B", marginBottom: 8 }}>⚠ O que o Arato irá adaptar automaticamente</div>
                  {[
                    "Campos IBS e CBS na NF-e e no CT-e com a alíquota nacional da data da nota (já em uso desde 2026)",
                    "Apuração de créditos de IBS/CBS sobre compras de insumos",
                    "Relatório mensal de apuração IBS/CBS para entrega ao fisco",
                    "Controle de devolução de créditos acumulados (prazo 60 dias)",
                    "Split payment: conciliação automática do imposto retido na fonte",
                    "Alíquotas de cada ano numa tabela nacional mantida pela equipe Raccolto — nenhum cliente precisa digitar",
                  ].map((t, i) => (
                    <div key={i} style={{ display: "flex", gap: 8, marginBottom: 5 }}>
                      <span style={{ color: "#C9921B" }}>→</span>
                      <span style={{ color: "var(--text-1)" }}>{t}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
