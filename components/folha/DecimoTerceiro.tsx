"use client";
// 13º Salário (aba da Folha de Pagamento) — controle por funcionário e ano: avos, base, bruto, 1ª parcela (% escolhido, padrão 50%,
// sem descontos) e 2ª parcela (bruto − INSS − IRRF − 1ª). Cada parcela é lançada no Contas a Pagar no nome do funcionário (Seção 386,
// /api/folha/decimo-terceiro). Regra de cálculo em lib/folha/decimo-terceiro.ts (testada).
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useAuth } from "../AuthProvider";
import InputData from "../InputData";
import { OperationalButton } from "../OperationalUI";
import { confirmarAcao } from "../ConfirmarAcao";
import { supabase } from "../../lib/supabase";
import { abaterAdiantamento13, aplicarAjustesDecimo, avosDecimo, calcularDecimo, competencia13, PCT_PRIMEIRA_MINIMO, type AjustesDecimo } from "../../lib/folha/decimo-terceiro";

type Func = { id: string; nome: string; fazenda_id: string; data_admissao: string | null; data_demissao: string | null; salario_base: number | null; complemento_salarial?: number | null; area_trabalho: string | null; funcao?: string | null; ativo: boolean };
type Reg = { id: string; funcionario_id: string; avos: number; base: number; bruto: number; inss: number; irrf: number; parcela1_valor: number | null; parcela1_vencimento: string | null; parcela1_lancamento_id: string | null; parcela2_valor: number | null; parcela2_vencimento: string | null; parcela2_lancamento_id: string | null;
  parcela1_adiantado?: number | null; parcela1_adiantamentos?: string[] | null; parcela2_adiantado?: number | null; parcela2_adiantamentos?: string[] | null };
/** Adiantamentos do 13º do ano (Folha → Adiantamentos, tipo 13º salário, competência AAAA-13). */
type Adi13 = { id: string; funcionario_id: string; valor: number; status: string };
type StatusTit = { status: string; valor_pago: number | null };

const fmtBRL = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmtData = (s?: string | null) => s ? s.slice(0, 10).split("-").reverse().join("/") : "—";
const numBR = (v: string) => parseFloat(String(v ?? "").replace(/\./g, "").replace(",", ".")) || 0;
const fmtBase = (v: number) => v.toFixed(2).replace(".", ",");
const fmtPct = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
const baseCadastro = (f: Func, comComplemento: boolean) => Number(f.salario_base ?? 0) + (comComplemento ? Number(f.complemento_salarial ?? 0) : 0);
const th: CSSProperties = { padding: "7px 8px", fontSize: 11, fontWeight: 600, color: "var(--text-2)", textAlign: "right", whiteSpace: "nowrap", borderBottom: "0.5px solid var(--border-table)", background: "var(--bg-page)" };
const td: CSSProperties = { padding: "6px 8px", fontSize: 12, textAlign: "right", fontVariantNumeric: "tabular-nums", borderBottom: "0.5px solid var(--border-row)", verticalAlign: "top" };
const inp: CSSProperties = { padding: "6px 9px", border: "0.5px solid var(--border-table)", borderRadius: 7, fontSize: 12, background: "var(--bg-input)", color: "var(--text-1)" };
const SIT: Record<string, { rot: string; bg: string; cor: string }> = {
  lancar: { rot: "A lançar", bg: "#F4F6FA", cor: "var(--text-3)" },
  aberto: { rot: "Aberto", bg: "#D5E8F5", cor: "#0B2D50" },
  pago: { rot: "Pago", bg: "#DCFCE7", cor: "#166534" },
  parcial: { rot: "Parcial", bg: "#FBF3E0", cor: "#7A5200" },
  coberta: { rot: "Coberta pelo adiantamento", bg: "#DCFCE7", cor: "#166534" },
};

export default function DecimoTerceiro() {
  const { fazendaIds, fazendaId } = useAuth();
  const ids = useMemo(() => (fazendaIds?.length ? fazendaIds : fazendaId ? [fazendaId] : []), [fazendaIds, fazendaId]);
  const anoAtual = new Date().getFullYear();
  const [ano, setAno] = useState(anoAtual);
  const [funcs, setFuncs] = useState<Func[]>([]);
  const [regs, setRegs] = useState<Map<string, Reg>>(new Map());
  const [tits, setTits] = useState<Map<string, StatusTit>>(new Map());
  const [adis13, setAdis13] = useState<Adi13[]>([]);
  const [fazendas, setFazendas] = useState<Map<string, string>>(new Map());
  const [bases, setBases] = useState<Record<string, string>>({});
  // Base do 13º: só o salário da carteira ou salário + complemento salarial (escolha do usuário; lembrada no navegador)
  const [comComplemento, setComComplemento] = useState(false);
  const [avosEd, setAvosEd] = useState<Record<string, string>>({});
  // Valores digitados por cima do cálculo (espelhar a contabilidade): bruto, 1ª, INSS, IRRF e 2ª, por funcionário
  const [ajustes, setAjustes] = useState<Record<string, Partial<Record<keyof AjustesDecimo, string>>>>({});
  const [sel, setSel] = useState<Set<string>>(new Set());
  // % do 13º pago na 1ª parcela (padrão e mínimo legal 50%); os descontos ficam todos na 2ª. Lembrado no navegador.
  const [pct1Txt, setPct1Txt] = useState(String(PCT_PRIMEIRA_MINIMO));
  const pct1 = Math.max(0, Math.min(100, numBR(pct1Txt)));
  const [venc1, setVenc1] = useState(`${anoAtual}-11-30`);
  const [venc2, setVenc2] = useState(`${anoAtual}-12-20`);
  const [busca, setBusca] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [msg, setMsg] = useState("");
  const [erro, setErro] = useState("");

  async function carregar() {
    if (!ids.length) return;
    setCarregando(true); setErro("");
    try {
      const [{ data: fs, error: eF }, { data: fz }] = await Promise.all([
        supabase.from("funcionarios").select("id, nome, fazenda_id, data_admissao, data_demissao, salario_base, complemento_salarial, area_trabalho, funcao, ativo").in("fazenda_id", ids).order("nome"),
        supabase.from("fazendas").select("id, nome").in("id", ids),
      ]);
      if (eF) throw eF;
      setFazendas(new Map((fz ?? []).map(f => [f.id as string, f.nome as string])));
      const { data: rs, error: eR } = await supabase.from("decimo_terceiro").select("*").eq("ano", ano).in("fazenda_id", ids);
      if (eR && eR.code !== "42P01" && eR.code !== "PGRST205") throw eR;
      if (eR) setErro("Rode a Seção 386 do supabase_migrations.sql para gravar o controle do 13º.");
      const mapa = new Map(((rs ?? []) as Reg[]).map(r => [r.funcionario_id, r]));
      setRegs(mapa);
      // Quem teve rescisão lançada no ano recebe o 13º proporcional nela
      const ativos = ((fs ?? []) as Func[]).filter(f => f.ativo !== false);
      const comRescisao = new Set<string>();
      for (let i = 0; i < ativos.length; i += 200) {
        const { data: resc } = await supabase.from("funcionario_rescisoes").select("funcionario_id").in("funcionario_id", ativos.slice(i, i + 200).map(f => f.id))
          .eq("status", "lancada").gte("data_desligamento", `${ano}-01-01`).lte("data_desligamento", `${ano}-12-31`);
        for (const r of resc ?? []) comRescisao.add(r.funcionario_id as string);
      }
      // Todo funcionário ativo entra, mesmo com cadastro incoerente (data de demissão preenchida sem rescisão, admissão no
      // futuro): aparece com aviso para conferir, em vez de sumir da lista. Fica de fora só quem teve rescisão no ano e quem
      // ainda não trabalhou no ano (admissão depois do ano escolhido, quando a data não está no futuro).
      const hoje = new Date().toISOString().slice(0, 10);
      const lista = ativos.filter(f => mapa.has(f.id) || (!comRescisao.has(f.id)
        && (avosDecimo(f.data_admissao, null, ano) > 0 || (!!f.data_admissao && f.data_admissao > hoje))));
      setFuncs(lista);
      const adis: Adi13[] = [];
      for (let i = 0; i < lista.length; i += 200) {
        const { data: as } = await supabase.from("adiantamentos_salario").select("id, funcionario_id, valor, status")
          .in("funcionario_id", lista.slice(i, i + 200).map(f => f.id)).eq("tipo", "decimo_terceiro").eq("competencia_ref", competencia13(ano)).in("status", ["pendente", "descontado"]);
        adis.push(...((as ?? []) as Adi13[]).map(a => ({ ...a, valor: Number(a.valor) })));
      }
      setAdis13(adis);
      const idsT = [...mapa.values()].flatMap(r => [r.parcela1_lancamento_id, r.parcela2_lancamento_id]).filter((x): x is string => !!x);
      const { data: ts } = idsT.length ? await supabase.from("lancamentos").select("id, status, valor_pago").in("id", idsT) : { data: [] };
      setTits(new Map((ts ?? []).map(t => [t.id as string, { status: t.status as string, valor_pago: t.valor_pago as number | null }])));
      setBases(Object.fromEntries(lista.map(f => [f.id, fmtBase(Number(mapa.get(f.id)?.base ?? baseCadastro(f, comComplemento)))])));
      setAvosEd(Object.fromEntries(lista.map(f => [f.id, String(mapa.get(f.id)?.avos || avosDecimo(f.data_admissao, null, ano))])));
      setSel(new Set());
      setAjustes({});
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setCarregando(false);
    }
  }
  // Preferência lida após montar (evita divergência com o HTML do servidor)
  useEffect(() => { try { if (localStorage.getItem("decimo_base_complemento") === "1") trocarBase(true); } catch { /* sem storage */ } }, [funcs]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { const v = localStorage.getItem("decimo_pct_primeira"); if (v) setPct1Txt(v); } catch { /* sem storage */ } }, []);
  function trocarPct1(v: string) {
    const limpo = v.replace(/[^\d,]/g, "").slice(0, 6);
    setPct1Txt(limpo);
    try { localStorage.setItem("decimo_pct_primeira", limpo); } catch { /* sem storage */ }
  }
  useEffect(() => { carregar(); setVenc1(`${ano}-11-30`); setVenc2(`${ano}-12-20`); }, [ids.join(","), ano]); // eslint-disable-line react-hooks/exhaustive-deps

  // Trocar a base recalcula quem ainda não tem a 1ª parcela lançada (depois dela a base fica travada)
  function trocarBase(com: boolean) {
    setComComplemento(com);
    try { localStorage.setItem("decimo_base_complemento", com ? "1" : "0"); } catch { /* sem storage */ }
    setBases(prev => ({ ...prev, ...Object.fromEntries(funcs.filter(f => situacao(regs.get(f.id), 1) === "lancar").map(f => [f.id, fmtBase(baseCadastro(f, com))])) }));
  }

  // Cadastro incoerente: o funcionário aparece, mas com aviso para corrigir o cadastro (avos podem ser ajustados na linha)
  const avisosCadastro = (f: Func) => {
    const a: string[] = [];
    if (f.data_demissao) a.push(`Cadastro com demissão em ${fmtData(f.data_demissao)}, mas está ativo e sem rescisão lançada. Corrija o cadastro ou lance a rescisão.`);
    if (!f.data_admissao) a.push("Sem data de admissão: avos contados do ano inteiro.");
    else if (f.data_admissao.slice(0, 4) > String(ano)) a.push(`Admissão em ${fmtData(f.data_admissao)} (depois de ${ano}). Confira a data no cadastro e ajuste os avos.`);
    else if (f.data_demissao && f.data_demissao <= f.data_admissao) a.push("Demissão igual ou antes da admissão no cadastro.");
    return a;
  };
  const situacao = (reg: Reg | undefined, parcela: 1 | 2) => {
    const lancId = parcela === 1 ? reg?.parcela1_lancamento_id : reg?.parcela2_lancamento_id;
    if (!lancId) return Number((parcela === 1 ? reg?.parcela1_adiantado : reg?.parcela2_adiantado) ?? 0) > 0 ? "coberta" : "lancar";
    const t = tits.get(lancId);
    if (!t) return "lancar";   // título apagado no CP: a parcela volta a "a lançar"
    return t.status === "baixado" ? "pago" : t.status === "parcial" || Number(t.valor_pago ?? 0) > 0 ? "parcial" : "aberto";
  };
  const linhas = funcs.filter(f => !busca.trim() || f.nome.toLowerCase().includes(busca.trim().toLowerCase())).map(f => {
    const reg = regs.get(f.id);
    const avos = Math.max(0, Math.min(12, parseInt(avosEd[f.id] ?? "0") || 0));
    const base = numBR(bases[f.id] ?? "0");
    const s1 = situacao(reg, 1), s2 = situacao(reg, 2);
    // Complemento entra no 13º a pagar, mas INSS e IRRF incidem só sobre o salário base. Com a 1ª parcela lançada a base
    // fica travada: vale o que foi gravado nela, não o seletor atual.
    const compCadastro = Number(f.complemento_salarial ?? 0);
    const temComplemento = s1 === "lancar" ? comComplemento : compCadastro > 0 && base >= Number(f.salario_base ?? 0) + compCadastro - 0.01;
    const calc = calcularDecimo(base, avos, temComplemento ? compCadastro : 0, pct1);
    // Valores digitados valem sobre o cálculo; com a 1ª lançada, bruto/INSS/IRRF gravados nela são o ponto de partida da 2ª
    const aj = ajustes[f.id] ?? {};
    const num = (k: keyof AjustesDecimo) => (aj[k] !== undefined && aj[k] !== "" ? numBR(aj[k]!) : undefined);
    const r = aplicarAjustesDecimo(calc, {
      bruto: num("bruto") ?? (s1 !== "lancar" && reg ? Number(reg.bruto) : undefined),
      inss: num("inss") ?? (s1 !== "lancar" && reg ? Number(reg.inss) : undefined),
      irrf: num("irrf") ?? (s1 !== "lancar" && reg ? Number(reg.irrf) : undefined),
      p1: s1 !== "lancar" ? Number(reg?.parcela1_valor ?? calc.parcela1) : num("p1"),
      p2: s2 !== "lancar" ? Number(reg?.parcela2_valor ?? 0) : num("p2"),
    }, pct1);
    const c = { ...calc, bruto: r.bruto, inss: r.inss, irrf: r.irrf, pct1: r.pct1, limitada: r.limitada };
    // Adiantamento do 13º: o pendente abate a parcela a lançar; na 2ª entra também a sobra da 1ª (mesma regra da API)
    const meus = adis13.filter(a => a.funcionario_id === f.id);
    const pend = meus.filter(a => a.status === "pendente").reduce((t, a) => t + a.valor, 0);
    const ids1 = new Set(reg?.parcela1_adiantamentos ?? []);
    const sobra1 = Math.max(0, meus.filter(a => ids1.has(a.id)).reduce((t, a) => t + a.valor, 0) - Number(reg?.parcela1_adiantado ?? 0));
    const adi = {
      total: meus.reduce((t, a) => t + a.valor, 0), pend,
      a1: s1 === "lancar" ? abaterAdiantamento13(1, r.p1, pend) : null,
      a2: s2 === "lancar" ? abaterAdiantamento13(2, r.p2, pend + sobra1) : null,
    };
    return { f, reg, avos, base, c, s1, s2, p1: r.p1, p2: r.p2, adi, editado: Object.values(aj).some(v => v !== undefined && v !== "") };
  });
  const tot = linhas.reduce((t, l) => ({ bruto: t.bruto + l.c.bruto, p1: t.p1 + l.p1, inss: t.inss + l.c.inss, irrf: t.irrf + l.c.irrf, p2: t.p2 + l.p2 }), { bruto: 0, p1: 0, inss: 0, irrf: 0, p2: 0 });

  async function lancar(parcela: 1 | 2) {
    const alvo = linhas.filter(l => (sel.size ? sel.has(l.f.id) : true) && (parcela === 1 ? l.s1 === "lancar" : l.s2 === "lancar") && (parcela === 1 ? l.p1 : l.p2) > 0);
    if (!alvo.length) { setErro(`Nenhum funcionário${sel.size ? " marcado" : ""} com a ${parcela}ª parcela a lançar.`); return; }
    const venc = parcela === 1 ? venc1 : venc2;
    const total = alvo.reduce((t, l) => t + (parcela === 1 ? l.p1 : l.p2), 0);
    const abatido = alvo.reduce((t, l) => t + ((parcela === 1 ? l.adi.a1 : l.adi.a2)?.abatido ?? 0), 0);
    const excedentes = parcela === 2 ? alvo.filter(l => (l.adi.a2?.excedente ?? 0) > 0).length : 0;
    const limitados = parcela === 1 ? alvo.filter(l => l.c.limitada).length : 0;
    const avisos = parcela === 1 ? [
      pct1 < PCT_PRIMEIRA_MINIMO ? `Atenção: ${fmtPct(pct1)} está abaixo do mínimo legal de 50% para a 1ª parcela (Lei 4.749/65).` : "",
      limitados ? `${limitados} funcionário(s) com a 1ª limitada ao líquido (13º − INSS − IRRF), para a 2ª ter de onde descontar os impostos.` : "",
    ].filter(Boolean).join(" ") : "";
    const textoAdi = [
      abatido > 0 ? `Adiantamentos do 13º abatidos: ${fmtBRL(abatido)} (o título no CP sai pelo valor menos o adiantado; parcela coberta inteira não gera título).` : "",
      excedentes ? `${excedentes} funcionário(s) com adiantamento do 13º acima da 2ª parcela não serão lançados.` : "",
    ].filter(Boolean).join(" ");
    if (!(await confirmarAcao({ titulo: `Lançar ${parcela}ª parcela do 13º?`, perigo: parcela === 1 && pct1 < PCT_PRIMEIRA_MINIMO, textoConfirmar: "Lançar no Contas a Pagar",
      mensagem: `${alvo.length} funcionário(s), total ${fmtBRL(total)}, vencimento ${fmtData(venc)}${parcela === 1 ? `, ${fmtPct(pct1)} do 13º sem descontos` : ", com INSS e IRRF descontados"}. Cada um vira um título no Contas a Pagar no nome do funcionário (operação 13º Salário).${avisos ? ` ${avisos}` : ""}${textoAdi ? ` ${textoAdi}` : ""}` }))) return;
    setErro(""); setMsg("");
    const r = await fetch("/api/folha/decimo-terceiro", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
      acao: "lancar", ano, parcela, vencimento: venc,
      itens: alvo.map(l => ({ funcionario_id: l.f.id, avos: l.avos, base: l.base, bruto: l.c.bruto, inss: l.c.inss, irrf: l.c.irrf, valor: parcela === 1 ? l.p1 : l.p2, pct: parcela === 1 ? l.c.pct1 : undefined })),
    }) });
    const j = await r.json().catch(() => ({})) as { ok?: boolean; error?: string; lancados?: number; avisos?: string[] };
    if (!j.ok) { setErro(j.error ?? `Erro HTTP ${r.status}`); return; }
    setMsg(`✓ ${j.lancados} título(s) da ${parcela}ª parcela lançados no Contas a Pagar.${j.avisos?.length ? ` Avisos: ${j.avisos.join("; ")}` : ""}`);
    await carregar();
  }

  async function estornar(f: Func, parcela: 1 | 2) {
    if (!(await confirmarAcao({ titulo: `Estornar a ${parcela}ª parcela de ${f.nome}?`, perigo: true, textoConfirmar: "Estornar",
      mensagem: "O título do Contas a Pagar é apagado (só se ainda não foi pago, conciliado nem posto em borderô) e a parcela volta a \"a lançar\". Adiantamentos do 13º abatidos nela voltam a pendentes." }))) return;
    const r = await fetch("/api/folha/decimo-terceiro", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "estornar", ano, parcela, funcionario_id: f.id }) });
    const j = await r.json().catch(() => ({})) as { ok?: boolean; error?: string };
    if (!j.ok) { setErro(j.error ?? `Erro HTTP ${r.status}`); return; }
    setMsg(`✓ ${parcela}ª parcela de ${f.nome} estornada.`);
    await carregar();
  }

  // Valor editável enquanto a parcela não foi lançada; vazio = volta ao calculado
  const campo = (fid: string, k: keyof AjustesDecimo, valor: number, editavel: boolean) => !editavel ? fmtBRL(valor) : (
    <input value={ajustes[fid]?.[k] ?? fmtBase(valor)} inputMode="decimal"
      onChange={e => setAjustes(p => ({ ...p, [fid]: { ...p[fid], [k]: e.target.value.replace(/[^\d.,]/g, "") } }))}
      style={{ ...inp, width: 96, textAlign: "right", padding: "4px 6px", borderColor: ajustes[fid]?.[k] !== undefined ? "#C9921B" : undefined }}
      title="Calculado pelo Arato; digite o valor da contabilidade se for diferente" />
  );
  // Prévia (parcela a lançar) ou registro (parcela lançada) do adiantamento do 13º abatido
  const abatimento = (a: ReturnType<typeof abaterAdiantamento13> | null, gravado: number, s: string) => {
    if (s !== "lancar") return gravado > 0 ? <div style={{ fontSize: 10, color: "#166534" }}>adiantamento abatido {fmtBRL(gravado)}</div> : null;
    if (!a || (a.abatido <= 0 && a.excedente <= 0)) return null;
    return (<div style={{ fontSize: 10, color: a.excedente > 0 ? "#B91C1C" : "#166534", whiteSpace: "nowrap" }}>
      {a.abatido > 0 && <>− adiantado {fmtBRL(a.abatido)} · CP {fmtBRL(a.liquido)}</>}
      {a.sobra > 0 && <div style={{ color: "var(--text-3)" }}>{fmtBRL(a.sobra)} passa para a 2ª</div>}
      {a.excedente > 0 && <div>adiantado passa da parcela em {fmtBRL(a.excedente)}</div>}
    </div>);
  };
  const chip = (s: string, venc?: string | null) => (
    <span style={{ display: "inline-block", fontSize: 10, fontWeight: 600, padding: "1px 7px", borderRadius: 7, background: SIT[s].bg, color: SIT[s].cor }}>{SIT[s].rot}{venc && s !== "lancar" ? ` · ${fmtData(venc)}` : ""}</span>
  );

  return (
    <div>
      <div>
        <div style={{ fontSize: 12, color: "var(--text-3)", marginBottom: 10 }}>Avos de cada funcionário no ano, 1ª parcela (% escolhido do 13º, mínimo legal 50%, sem descontos, até 30/11) e 2ª parcela (o restante, com INSS e IRRF, até 20/12) lançadas no Contas a Pagar.</div>

        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end", background: "#fff", border: "0.5px solid #DDE2EE", borderRadius: 10, padding: "10px 14px", marginBottom: 10 }}>
          <div><div style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 3 }}>Ano</div>
            <select value={ano} onChange={e => setAno(Number(e.target.value))} style={inp}>{[anoAtual - 1, anoAtual, anoAtual + 1].map(a => <option key={a} value={a}>{a}</option>)}</select></div>
          <div><div style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 3 }}>Base do 13º</div>
            <select value={comComplemento ? "com" : "sem"} onChange={e => trocarBase(e.target.value === "com")} style={inp}>
              <option value="sem">Salário da carteira</option>
              <option value="com">Salário + complemento</option>
            </select></div>
          <div style={{ flex: "1 1 200px" }}><div style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 3 }}>Funcionário</div>
            <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="nome" style={{ ...inp, width: "100%", boxSizing: "border-box" }} /></div>
          <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
            <div><div style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 3 }}>% na 1ª parcela</div>
              <input value={pct1Txt} onChange={e => trocarPct1(e.target.value)} inputMode="decimal" title="Percentual do 13º bruto pago na 1ª parcela, sem descontos. A 2ª paga o restante com INSS e IRRF." style={{ ...inp, width: 58, textAlign: "right", borderColor: pct1 < PCT_PRIMEIRA_MINIMO ? "#E24B4A" : undefined }} />
              <span style={{ fontSize: 11, color: "var(--text-3)", marginLeft: 4 }}>2ª: {fmtPct(Math.max(0, 100 - pct1))}</span></div>
            <div><div style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 3 }}>Vencimento 1ª parcela</div><InputData type="date" value={venc1} onChange={e => setVenc1(e.target.value)} style={inp} /></div>
            <OperationalButton data-arato-button="primary" onClick={() => lancar(1)} style={{ ...inp, background: "#1A4870", color: "#fff", border: "none", fontWeight: 600, cursor: "pointer" }}>Lançar 1ª parcela</OperationalButton>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
            <div><div style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 3 }}>Vencimento 2ª parcela</div><InputData type="date" value={venc2} onChange={e => setVenc2(e.target.value)} style={inp} /></div>
            <OperationalButton data-arato-button="primary" onClick={() => lancar(2)} style={{ ...inp, background: "#1A4870", color: "#fff", border: "none", fontWeight: 600, cursor: "pointer" }}>Lançar 2ª parcela</OperationalButton>
          </div>
        </div>
        {pct1 < PCT_PRIMEIRA_MINIMO && <div style={{ padding: 8, background: "#FEF2F2", color: "#B91C1C", borderRadius: 8, fontSize: 12, marginBottom: 8 }}>A lei exige que a 1ª parcela seja de pelo menos metade do 13º (Lei 4.749/65, art. 2º). Com {fmtPct(pct1)} o pagamento fica abaixo do mínimo.</div>}
        <div style={{ fontSize: 11, color: "var(--text-3)", marginBottom: 8 }}>{sel.size ? `${sel.size} funcionário(s) marcado(s) — os botões lançam só os marcados.` : "Sem marcação, os botões lançam todos os que ainda não têm a parcela."} A base vem do salário da carteira (ou salário + complemento, conforme o seletor Base do 13º) e pode ser ajustada (ex.: média de horas extras e variáveis) antes de lançar. INSS e IRRF são estimativa pela tabela da folha — confira com o contador.</div>

        {msg && <div style={{ padding: 10, background: "#E8F5E9", color: "#1A6B3C", borderRadius: 8, fontSize: 12, marginBottom: 8 }}>{msg}</div>}
        {erro && <div style={{ padding: 10, background: "#FEF2F2", color: "#B91C1C", borderRadius: 8, fontSize: 12, marginBottom: 8 }}>{erro}</div>}

        <div style={{ background: "#fff", border: "0.5px solid #DDE2EE", borderRadius: 12, overflow: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 1180 }}>
            <thead><tr>
              <th style={{ ...th, textAlign: "center", width: 30 }}><input type="checkbox" checked={linhas.length > 0 && sel.size === linhas.length} onChange={e => setSel(e.target.checked ? new Set(linhas.map(l => l.f.id)) : new Set())} /></th>
              <th style={{ ...th, textAlign: "left" }}>Funcionário</th><th style={{ ...th, textAlign: "left" }}>Admissão</th>
              <th style={th}>Avos</th><th style={th}>Base</th><th style={th}>13º bruto</th><th style={th} title="Adiantamentos do 13º lançados em Folha → Adiantamentos (tipo 13º salário)">Adiantado</th>
              <th style={th}>1ª parcela ({fmtPct(pct1)})</th><th style={th}>INSS</th><th style={th}>IRRF</th><th style={th}>2ª parcela</th>
            </tr></thead>
            <tbody>
              {carregando ? <tr><td colSpan={11} style={{ ...td, textAlign: "center", padding: 24, color: "var(--text-3)" }}>Carregando…</td></tr>
                : !linhas.length ? <tr><td colSpan={11} style={{ ...td, textAlign: "center", padding: 24, color: "var(--text-3)" }}>Nenhum funcionário ativo em {ano}.</td></tr>
                : linhas.map(l => {
                  const travado = l.s1 !== "lancar";
                  return (
                    <tr key={l.f.id} style={{ background: sel.has(l.f.id) ? "#F4F6FA" : undefined }}>
                      <td style={{ ...td, textAlign: "center" }}><input type="checkbox" checked={sel.has(l.f.id)} onChange={() => setSel(p => { const n = new Set(p); if (n.has(l.f.id)) n.delete(l.f.id); else n.add(l.f.id); return n; })} /></td>
                      <td style={{ ...td, textAlign: "left" }}><div style={{ fontWeight: 600, color: "var(--text-1)" }}>{l.f.nome}</div><div style={{ fontSize: 11, color: "var(--text-3)" }}>{[l.f.funcao, l.f.area_trabalho === "administrativo" ? "ADM" : "Fazenda", fazendas.get(l.f.fazenda_id)].filter(Boolean).join(" · ")}</div>
                        {avisosCadastro(l.f).map(a => <div key={a} style={{ fontSize: 10, color: "#7A5200", background: "#FBF3E0", borderRadius: 5, padding: "1px 6px", marginTop: 3, whiteSpace: "normal" }}>⚠ {a}</div>)}</td>
                      <td style={{ ...td, textAlign: "left" }}>{fmtData(l.f.data_admissao)}</td>
                      <td style={td}><input value={avosEd[l.f.id] ?? ""} disabled={travado} onChange={e => setAvosEd(p => ({ ...p, [l.f.id]: e.target.value.replace(/\D/g, "").slice(0, 2) }))} style={{ ...inp, width: 44, textAlign: "right" }} title="Meses com 15 dias ou mais trabalhados no ano" />/12</td>
                      <td style={td}><input value={bases[l.f.id] ?? ""} disabled={travado} onChange={e => setBases(p => ({ ...p, [l.f.id]: e.target.value }))} style={{ ...inp, width: 100, textAlign: "right" }} /></td>
                      <td style={{ ...td, fontWeight: 600 }}>{campo(l.f.id, "bruto", l.c.bruto, l.s2 === "lancar")}{l.editado && <div><button type="button" onClick={() => setAjustes(p => { const n = { ...p }; delete n[l.f.id]; return n; })} style={{ border: "none", background: "none", color: "#1A4870", fontSize: 10, cursor: "pointer", padding: 0 }} title="Descartar os valores digitados nesta linha">voltar ao cálculo</button></div>}</td>
                      <td style={{ ...td, color: l.adi.total > 0 ? "var(--text-1)" : "var(--text-3)" }}>{l.adi.total > 0 ? fmtBRL(l.adi.total) : "—"}{l.adi.pend > 0 && l.adi.pend < l.adi.total && <div style={{ fontSize: 10, color: "var(--text-3)" }}>{fmtBRL(l.adi.pend)} a abater</div>}</td>
                      <td style={td}>{campo(l.f.id, "p1", l.p1, l.s1 === "lancar")}{abatimento(l.adi.a1, Number(l.reg?.parcela1_adiantado ?? 0), l.s1)}{l.s1 === "lancar" && l.c.limitada && <div style={{ fontSize: 10, color: "#7A5200" }} title="A 1ª não pode passar do 13º menos INSS e IRRF: a 2ª precisa ter valor para os descontos">limitada ao líquido ({fmtPct(l.c.pct1)})</div>}<div>{chip(l.s1, l.reg?.parcela1_vencimento)}{(l.s1 === "aberto" || l.s1 === "coberta") && <button type="button" onClick={() => estornar(l.f, 1)} style={{ marginLeft: 4, border: "none", background: "none", color: "#B91C1C", fontSize: 10, cursor: "pointer", textDecoration: "underline" }}>estornar</button>}</div></td>
                      <td style={{ ...td, color: "var(--text-2)" }} title={l.c.brutoTributavel !== l.c.bruto ? `INSS e IRRF sobre ${fmtBRL(l.c.brutoTributavel)}, sem o complemento` : undefined}>{campo(l.f.id, "inss", l.c.inss, l.s2 === "lancar")}{l.c.brutoTributavel !== l.c.bruto && <div style={{ fontSize: 10, color: "var(--text-3)" }}>sobre {fmtBRL(l.c.brutoTributavel)}</div>}</td>
                      <td style={{ ...td, color: "var(--text-2)" }}>{campo(l.f.id, "irrf", l.c.irrf, l.s2 === "lancar")}</td>
                      <td style={td}>{campo(l.f.id, "p2", l.p2, l.s2 === "lancar")}{abatimento(l.adi.a2, Number(l.reg?.parcela2_adiantado ?? 0), l.s2)}<div>{chip(l.s2, l.reg?.parcela2_vencimento)}{(l.s2 === "aberto" || l.s2 === "coberta") && <button type="button" onClick={() => estornar(l.f, 2)} style={{ marginLeft: 4, border: "none", background: "none", color: "#B91C1C", fontSize: 10, cursor: "pointer", textDecoration: "underline" }}>estornar</button>}</div></td>
                    </tr>
                  );
                })}
              {linhas.length > 0 && (
                <tr style={{ background: "var(--bg-page)", fontWeight: 700 }}>
                  <td colSpan={5} style={{ ...td, textAlign: "left", fontWeight: 700 }}>Total · {linhas.length} funcionário(s)</td>
                  <td style={{ ...td, fontWeight: 700 }}>{fmtBRL(tot.bruto)}</td><td style={td}>{fmtBRL(linhas.reduce((t, l) => t + l.adi.total, 0))}</td><td style={{ ...td, fontWeight: 700 }}>{fmtBRL(tot.p1)}</td>
                  <td style={td}>{fmtBRL(tot.inss)}</td><td style={td}>{fmtBRL(tot.irrf)}</td><td style={{ ...td, fontWeight: 700 }}>{fmtBRL(tot.p2)}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
