"use client";
// Movimentos de Tesouraria (02/12/2026): transferências, aplicações, resgates, ajustes, taxas, IOF/IR, seguro, consórcio,
// mútuo e outros lançados pela Tesouraria, Conciliação e Aplicações — uma linha por operação, com as duas pontas lado a
// lado. O bloco de pendências (todo o histórico) mostra o que distorce saldo e fluxo: ponta faltando, em aberto, sem
// conta, valores diferentes; e o que pede conferência: datas diferentes, mesma conta, ponta não conciliada com extrato
// já importado. Só leitura: a correção é feita na Tesouraria ou na Conciliação.
import { useEffect, useMemo, useState } from "react";
import TopNav from "../../../../components/TopNav";
import { useAuth } from "../../../../components/AuthProvider";
import { useClienteRelatorio } from "../../../../components/useClienteRelatorio";
import { OperationalButton, OperationalHeading } from "../../../../components/OperationalUI";
import InputData from "../../../../components/InputData";
import { supabase } from "../../../../lib/supabase";
import { abrirPreviewImpressao, nomeRelatorio } from "../../../../lib/print";
import { hojeLocal } from "../../../../lib/data-local";
import {
  carregarPernasTesouraria, montarOperacoes, filtrarOperacoes, resumoPorConta, resumoPorTipo,
  ROTULO_TIPO_TESOURARIA, ROTULO_PENDENCIA, PENDENCIA_GRAVE,
  type PernaTesouraria, type OperacaoTesouraria, type TipoMovTesouraria,
} from "../../../../lib/financeiro/tesouraria-relatorio";

type ContaBanc = { id: string; nome?: string | null; banco?: string | null; agencia?: string | null; conta?: string | null; tipo_conta?: string | null };

const fmtBRL = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmtData = (iso?: string | null) => { if (!iso) return "—"; const [y, m, d] = iso.slice(0, 10).split("-"); return `${d}/${m}/${y}`; };
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const rotuloConta = (c: ContaBanc) => c.nome || `${c.banco ?? ""} ${c.agencia ? `Ag. ${c.agencia}` : ""} ${c.conta ? `C/C ${c.conta}` : ""}`.trim() || c.id;
const inicioPadrao = () => { const d = new Date(); d.setMonth(d.getMonth() - 2, 1); return d.toISOString().slice(0, 10); };
const ehGrave = (o: OperacaoTesouraria) => o.pendencias.some(p => PENDENCIA_GRAVE.has(p.codigo));

function situacaoPerna(p?: PernaTesouraria): string {
  if (!p) return "não lançada";
  const s = p.status === "baixado" ? "baixada" : p.status === "em_aberto" ? "em aberto" : (p.status ?? "—");
  return p.conciliado ? `${s} · conciliada` : s;
}

export default function RelatorioMovimentosTesouraria() {
  const { fazendaIds, contaId } = useAuth();
  const cliente = useClienteRelatorio();
  const [pernas, setPernas] = useState<PernaTesouraria[]>([]);
  const [contas, setContas] = useState<ContaBanc[]>([]);
  const [ultimoExtrato, setUltimoExtrato] = useState<Map<string, string>>(new Map());
  const [produtores, setProdutores] = useState<{ id: string; nome: string; cpf_cnpj?: string | null }[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [carregado, setCarregado] = useState(false);
  const [erro, setErro] = useState("");

  const [de, setDe] = useState(inicioPadrao());
  const [ate, setAte] = useState(hojeLocal());
  const [fConta, setFConta] = useState("");
  const [fTipo, setFTipo] = useState<"" | TipoMovTesouraria>("");
  const [fProdutor, setFProdutor] = useState("");
  const [fSituacao, setFSituacao] = useState<"" | "pendente" | "ok">("");

  const idsKey = fazendaIds.join(",");

  async function carregar() {
    if (!fazendaIds.length) return;
    setCarregando(true); setErro("");
    try {
      const [ps, cbRes, prodRes] = await Promise.all([
        carregarPernasTesouraria(supabase, fazendaIds),
        supabase.from("contas_bancarias").select("id, nome, banco, agencia, conta, tipo_conta").in("fazenda_id", fazendaIds),
        contaId ? supabase.from("produtores").select("id, nome, cpf_cnpj").eq("conta_id", contaId).order("nome") : Promise.resolve({ data: [] }),
      ]);
      const cbs = (cbRes.data ?? []) as ContaBanc[];
      // Última data de extrato importado por conta: ponta baixada até ali e não conciliada é pendência de conferência
      const ult = new Map<string, string>();
      await Promise.all(cbs.map(async c => {
        const { data } = await supabase.from("extrato_transacoes").select("data").eq("conta_bancaria_id", c.id).order("data", { ascending: false }).limit(1);
        const d = (data?.[0] as { data?: string } | undefined)?.data;
        if (d) ult.set(c.id, d.slice(0, 10));
      }));
      setPernas(ps);
      setContas(cbs.sort((a, b) => rotuloConta(a).localeCompare(rotuloConta(b), "pt-BR")));
      setUltimoExtrato(ult);
      setProdutores((prodRes.data ?? []) as { id: string; nome: string; cpf_cnpj?: string | null }[]);
      setCarregado(true);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao carregar");
    } finally {
      setCarregando(false);
    }
  }
  // carrega ao abrir (fora do corpo do efeito: o estado de "carregando" muda já na primeira linha de carregar)
  useEffect(() => { void Promise.resolve().then(carregar); }, [idsKey, contaId]); // eslint-disable-line react-hooks/exhaustive-deps

  const nomeConta = (id?: string | null) => { if (!id) return "sem conta"; const c = contas.find(x => x.id === id); return c ? rotuloConta(c) : id; };
  const operacoes = useMemo(() => montarOperacoes(pernas, {
    ultimoExtratoPorConta: ultimoExtrato,
    contasSemConciliacao: new Set(contas.filter(c => c.tipo_conta === "caixa" || c.tipo_conta === "transitoria").map(c => c.id)),
    nomeConta: id => { if (!id) return "sem conta"; const c = contas.find(x => x.id === id); return c ? rotuloConta(c) : id; },
    documentosDoGrupo: new Set(produtores.map(p => String(p.cpf_cnpj ?? "").replace(/\D/g, "")).filter(Boolean)),
  }), [pernas, ultimoExtrato, contas, produtores]);

  const filtroBase = { contas: fConta ? [fConta] : [], tipos: fTipo ? [fTipo] : [], produtores: fProdutor ? [fProdutor] : [] };
  const noPeriodo = filtrarOperacoes(operacoes, { ...filtroBase, de, ate, situacao: fSituacao });
  // Pendências: todo o histórico (uma ponta antiga quebrada ainda distorce o saldo de hoje); graves primeiro
  const pendencias = filtrarOperacoes(operacoes, { ...filtroBase, situacao: "pendente" })
    .sort((a, b) => Number(ehGrave(b)) - Number(ehGrave(a)) || b.data.localeCompare(a.data));
  const graves = pendencias.filter(ehGrave);
  const porConta = resumoPorConta(noPeriodo, fConta ? [fConta] : undefined).sort((a, b) => nomeConta(a.conta).localeCompare(nomeConta(b.conta), "pt-BR"));
  const porTipo = resumoPorTipo(noPeriodo);
  const somaTipo = (t: TipoMovTesouraria[]) => noPeriodo.filter(o => t.includes(o.tipo)).reduce((s, o) => s + o.valor, 0);
  const ajustesLiq = noPeriodo.filter(o => o.tipo === "ajuste").reduce((s, o) => s + (o.entrada ? o.valor : -o.valor), 0);

  const descOp = (o: OperacaoTesouraria) => (o.saida ?? o.entrada)?.descricao ?? "";
  const textoPend = (o: OperacaoTesouraria) => o.pendencias.map(p => p.texto).join("; ");
  const filtrosTexto = [
    { rotulo: "Período", valor: `${fmtData(de)} a ${fmtData(ate)}` },
    ...(fConta ? [{ rotulo: "Conta", valor: nomeConta(fConta) }] : []),
    ...(fTipo ? [{ rotulo: "Tipo", valor: ROTULO_TIPO_TESOURARIA[fTipo] }] : []),
    ...(fProdutor ? [{ rotulo: "Produtor", valor: produtores.find(p => p.id === fProdutor)?.nome ?? "" }] : []),
    ...(fSituacao ? [{ rotulo: "Situação", valor: fSituacao === "pendente" ? "Com pendência" : "Sem pendência" }] : []),
  ];

  function pdf() {
    const tabela = (cab: string[], linhas: string[][], alinhaDir: number[] = []) => `<table style="width:100%;border-collapse:collapse;font-size:8.5px;table-layout:fixed;margin-bottom:10px">
      <thead><tr style="background:#1A4870;color:#fff;text-align:left">${cab.map((h, i) => `<th style="${alinhaDir.includes(i) ? "text-align:right" : ""}">${h}</th>`).join("")}</tr></thead>
      <tbody>${linhas.length ? linhas.map((l, j) => `<tr style="background:${j % 2 ? "#F7F9FC" : "#fff"}">${l.map((c, i) => `<td style="${alinhaDir.includes(i) ? "text-align:right" : ""}">${c}</td>`).join("")}</tr>`).join("") : `<tr><td colspan="${cab.length}" style="color:#888">Nada.</td></tr>`}</tbody></table>`;
    const h3 = (t: string, cor = "#1A4870") => `<h3 style="font-size:12px;color:${cor};margin:12px 0 4px">${t}</h3>`;
    const html = [
      h3(`Pendências — todo o histórico (${pendencias.length}; ${graves.length} distorcem saldo e fluxo)`, pendencias.length ? "#E24B4A" : "#1A4870"),
      tabela(["Data", "Tipo", "Saiu de", "Entrou em", "Valor", "Problema"], pendencias.map(o => [
        fmtData(o.data), ROTULO_TIPO_TESOURARIA[o.tipo], esc(nomeConta(o.saida?.conta_bancaria) + (o.saida ? "" : " (não lançada)")),
        esc(nomeConta(o.entrada?.conta_bancaria) + (o.entrada ? "" : " (não lançada)")), fmtBRL(o.valor), esc(textoPend(o)),
      ]), [4]),
      h3("Resumo por conta"),
      tabela(["Conta", "Transf. entrada", "Transf. saída", "Aplic./resgate entrada", "Aplic./resgate saída", "Taxas, IOF e IR", "Ajustes", "Outros", "Líquido"],
        porConta.map(l => [esc(nomeConta(l.conta)), fmtBRL(l.transfEntrada), fmtBRL(l.transfSaida), fmtBRL(l.aplicResgEntrada), fmtBRL(l.aplicResgSaida), fmtBRL(l.encargos), fmtBRL(l.ajustes), fmtBRL(l.outros), fmtBRL(l.liquido)]),
        [1, 2, 3, 4, 5, 6, 7, 8]),
      h3("Resumo por tipo"),
      tabela(["Tipo", "Operações", "Valor", "Com pendência"], porTipo.map(l => [ROTULO_TIPO_TESOURARIA[l.tipo], String(l.operacoes), fmtBRL(l.valor), String(l.comPendencia)]), [1, 2, 3]),
      h3(`Operações do período (${noPeriodo.length})`),
      tabela(["Data", "Tipo", "Descrição", "Saiu de", "Entrou em", "Valor", "Pontas", "Pendência"], noPeriodo.map(o => [
        fmtData(o.data), ROTULO_TIPO_TESOURARIA[o.tipo], esc(descOp(o)), esc(o.saida ? nomeConta(o.saida.conta_bancaria) : "—"),
        esc(o.entrada ? nomeConta(o.entrada.conta_bancaria) : "—"), fmtBRL(o.valor),
        o.pernas.length > 1 ? `Saída ${situacaoPerna(o.saida)} / Entrada ${situacaoPerna(o.entrada)}` : situacaoPerna(o.pernas[0]), esc(textoPend(o)),
      ]), [5]),
      `<style>td,th{padding:3px 4px;word-wrap:break-word;vertical-align:top}</style>`,
    ].join("");
    abrirPreviewImpressao("Movimentos de Tesouraria", html, { orientation: "landscape", fazenda: cliente ?? undefined, filtros: filtrosTexto, nomeArquivo: nomeRelatorio("MOVIMENTOS DE TESOURARIA", cliente, de, ate) });
  }

  async function excel() {
    const XLSX = await import("xlsx");
    const resumo = [
      ["Relatório", "Movimentos de Tesouraria"], ["Cliente", cliente ?? ""],
      ...filtrosTexto.map(f => [f.rotulo, f.valor]), [],
      ["Pendências (todo o histórico)", pendencias.length], ["Que distorcem saldo e fluxo", graves.length, graves.reduce((s, o) => s + o.valor, 0)], [],
      ["Tipo", "Operações", "Valor", "Com pendência"],
      ...porTipo.map(l => [ROTULO_TIPO_TESOURARIA[l.tipo], l.operacoes, l.valor, l.comPendencia]),
    ];
    const linhaOp = (o: OperacaoTesouraria) => ({
      "Data": fmtData(o.data), "Tipo": ROTULO_TIPO_TESOURARIA[o.tipo], "Descrição": descOp(o),
      "Saiu de": o.saida ? nomeConta(o.saida.conta_bancaria) : "", "Situação da saída": o.pernas.length > 1 || o.saida ? situacaoPerna(o.saida) : "",
      "Entrou em": o.entrada ? nomeConta(o.entrada.conta_bancaria) : "", "Situação da entrada": o.pernas.length > 1 || o.entrada ? situacaoPerna(o.entrada) : "",
      "Valor": o.valor, "IOF/IR": o.encargos.reduce((s, e) => s + e.valor, 0) || "",
      "Pendência": o.pendencias.map(p => ROTULO_PENDENCIA[p.codigo]).join(", "), "Detalhe": textoPend(o),
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(resumo), "Resumo");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pendencias.map(linhaOp)), "Pendências");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(noPeriodo.map(linhaOp)), "Operações");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(porConta.map(l => ({
      "Conta": nomeConta(l.conta), "Transf. entrada": l.transfEntrada, "Transf. saída": l.transfSaida, "Aplic./resgate entrada": l.aplicResgEntrada,
      "Aplic./resgate saída": l.aplicResgSaida, "Taxas, IOF e IR": l.encargos, "Ajustes": l.ajustes, "Outros": l.outros, "Líquido": l.liquido,
    }))), "Por conta");
    XLSX.writeFile(wb, `${nomeRelatorio("MOVIMENTOS DE TESOURARIA", cliente, de, ate)}.xlsx`);
  }

  const lbl: React.CSSProperties = { display: "block", fontSize: 11, color: "#555", marginBottom: 4, fontWeight: 600 };
  const inp: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: "7px 10px", border: "0.5px solid #DDE2EE", borderRadius: 8, fontSize: 13, background: "#fff" };
  const th: React.CSSProperties = { padding: "7px 10px", textAlign: "left", fontSize: 11, fontWeight: 700, color: "#555", borderBottom: "0.5px solid #DDE2EE", whiteSpace: "nowrap", background: "#F4F6FA", position: "sticky", top: 0 };
  const td: React.CSSProperties = { padding: "6px 10px", fontSize: 12, borderBottom: "0.5px solid #EEF1F6", verticalAlign: "top" };
  const tdNum: React.CSSProperties = { ...td, textAlign: "right", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" };
  const card: React.CSSProperties = { background: "#fff", border: "0.5px solid #DDE2EE", borderRadius: 12, overflow: "auto" };
  const h2: React.CSSProperties = { margin: "18px 0 6px", fontSize: 15, fontWeight: 700, color: "#1a1a1a" };
  const btnSec: React.CSSProperties = { padding: "7px 14px", border: "0.5px solid #DDE2EE", borderRadius: 8, background: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer" };

  const chipPend = (o: OperacaoTesouraria) => o.pendencias.map((p, i) => {
    const grave = PENDENCIA_GRAVE.has(p.codigo);
    return <span key={i} title={p.texto} style={{ display: "inline-block", margin: "0 4px 2px 0", fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 6, background: grave ? "#FCEBEB" : "#FEF5E7", color: grave ? "#791F1F" : "#7A4A06" }}>{ROTULO_PENDENCIA[p.codigo]}</span>;
  });
  const celPonta = (p: PernaTesouraria | undefined, mostrar: boolean) => !mostrar ? <span style={{ color: "#888" }}>—</span> : (
    <>{p ? nomeConta(p.conta_bancaria) : <span style={{ color: "#E24B4A", fontWeight: 600 }}>não lançada</span>}
      {p && <div style={{ fontSize: 11, color: p.status === "baixado" ? "#666" : "#E24B4A" }}>{situacaoPerna(p)}</div>}</>
  );
  const ehPar = (o: OperacaoTesouraria) => o.tipo === "transferencia" || o.tipo === "aplicacao" || o.tipo === "resgate";

  const kpis = [
    { rotulo: "Operações no período", valor: String(noPeriodo.length) },
    { rotulo: "Transferido entre contas", valor: fmtBRL(somaTipo(["transferencia"])) },
    { rotulo: "Aplicado", valor: fmtBRL(somaTipo(["aplicacao"])) },
    { rotulo: "Resgatado (bruto)", valor: fmtBRL(somaTipo(["resgate"])) },
    { rotulo: "Taxas, IOF e IR", valor: fmtBRL(somaTipo(["taxa", "iof_ir"])) },
    { rotulo: "Ajustes de saldo (líquido)", valor: fmtBRL(ajustesLiq) },
  ];

  return (
    <div style={{ minHeight: "100vh", background: "#F4F6FA" }}>
      <TopNav />
      <main style={{ padding: "16px 24px", maxWidth: 1600, margin: "0 auto" }}>
        <OperationalHeading data-arato-page-heading="true">
          <div>
            <h1 data-arato-h1="true" style={{ margin: 0, fontSize: 20, fontWeight: 700, color: "#111111" }}>Movimentos de Tesouraria</h1>
            <div style={{ fontSize: 12, color: "#666", marginTop: 2 }}>Transferências, aplicações, resgates, ajustes, taxas e demais lançamentos da Tesouraria, com as duas pontas de cada movimento conferidas.</div>
          </div>
        </OperationalHeading>

        <div style={{ background: "#fff", border: "0.5px solid #DDE2EE", borderRadius: 12, padding: 14, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12, alignItems: "end", marginTop: 12 }}>
          <div><label style={lbl}>De</label><InputData type="date" value={de} onChange={e => setDe(e.target.value)} style={inp} /></div>
          <div><label style={lbl}>Até</label><InputData type="date" value={ate} onChange={e => setAte(e.target.value)} style={inp} /></div>
          <div><label style={lbl}>Conta bancária</label>
            <select value={fConta} onChange={e => setFConta(e.target.value)} style={inp}>
              <option value="">Todas</option>
              {contas.map(c => <option key={c.id} value={c.id}>{rotuloConta(c)}</option>)}
            </select></div>
          <div><label style={lbl}>Tipo</label>
            <select value={fTipo} onChange={e => setFTipo(e.target.value as "" | TipoMovTesouraria)} style={inp}>
              <option value="">Todos</option>
              {(Object.keys(ROTULO_TIPO_TESOURARIA) as TipoMovTesouraria[]).map(t => <option key={t} value={t}>{ROTULO_TIPO_TESOURARIA[t]}</option>)}
            </select></div>
          <div><label style={lbl}>Produtor</label>
            <select value={fProdutor} onChange={e => setFProdutor(e.target.value)} style={inp}>
              <option value="">Todos</option>
              {produtores.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select></div>
          <div><label style={lbl}>Situação</label>
            <select value={fSituacao} onChange={e => setFSituacao(e.target.value as "" | "pendente" | "ok")} style={inp}>
              <option value="">Todas</option>
              <option value="pendente">Com pendência</option>
              <option value="ok">Sem pendência</option>
            </select></div>
          <div style={{ display: "flex", gap: 8 }}>
            <OperationalButton data-arato-button="primary" onClick={carregar} disabled={carregando || !fazendaIds.length}
              style={{ padding: "8px 16px", background: "#1A4870", color: "#fff", border: "none", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
              {carregando ? "Carregando..." : "Atualizar"}
            </OperationalButton>
          </div>
        </div>

        {erro && <div style={{ marginTop: 12, padding: 10, background: "#FCEBEB", color: "#791F1F", borderRadius: 8, fontSize: 13 }}>{erro}</div>}

        {carregado && (
          <>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 12 }}>
              <OperationalButton data-arato-button="secondary" onClick={pdf} style={btnSec}>Imprimir / PDF</OperationalButton>
              <OperationalButton data-arato-button="secondary" onClick={excel} style={btnSec}>⬇ Excel</OperationalButton>
            </div>

            {/* Pendências — todo o histórico */}
            <div style={{ display: "flex", alignItems: "baseline", flexWrap: "wrap", gap: 10 }}>
              <h2 style={h2}>Pendências</h2>
              <span style={{ fontSize: 12, color: "#666" }}>todo o histórico, com os filtros de conta, tipo e produtor</span>
              <span style={{ flex: 1 }} />
              {graves.length > 0 && <span style={{ fontSize: 12, fontWeight: 600, color: "#E24B4A" }}>{graves.length} distorcem saldo e fluxo · {fmtBRL(graves.reduce((s, o) => s + o.valor, 0))}</span>}
              {pendencias.length - graves.length > 0 && <span style={{ fontSize: 12, fontWeight: 600, color: "#EF9F27" }}>{pendencias.length - graves.length} para conferir</span>}
            </div>
            {pendencias.length === 0 ? (
              <div style={{ ...card, padding: 14, fontSize: 13, color: "#16A34A", fontWeight: 600 }}>✓ Nenhuma pendência: todos os movimentos entre contas têm as duas pontas certas.</div>
            ) : (
              <div style={{ ...card, borderLeft: `3px solid ${graves.length ? "#E24B4A" : "#EF9F27"}`, maxHeight: 420 }}>
                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 1100 }}>
                  <thead><tr>{["Data", "Tipo", "Saiu de", "Entrou em", "Valor", "Pendência", "O que está errado"].map(h => <th key={h} style={{ ...th, textAlign: h === "Valor" ? "right" : "left" }}>{h}</th>)}</tr></thead>
                  <tbody>
                    {pendencias.map(o => (
                      <tr key={o.id}>
                        <td style={{ ...td, whiteSpace: "nowrap" }}>{fmtData(o.data)}</td>
                        <td style={td}>{ROTULO_TIPO_TESOURARIA[o.tipo]}</td>
                        <td style={td}>{celPonta(o.saida, true)}</td>
                        <td style={td}>{celPonta(o.entrada, true)}</td>
                        <td style={tdNum}>{fmtBRL(o.valor)}</td>
                        <td style={td}>{chipPend(o)}</td>
                        <td style={{ ...td, fontSize: 11, color: "#555" }}>{textoPend(o)}<div style={{ color: "#888", marginTop: 2 }}>{descOp(o)}</div></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* KPIs do período */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, marginTop: 16 }}>
              {kpis.map(k => (
                <div key={k.rotulo} style={{ background: "#fff", border: "0.5px solid #DDE2EE", borderRadius: 12, padding: "10px 14px" }}>
                  <div style={{ fontSize: 11, color: "#555" }}>{k.rotulo}</div>
                  <div style={{ fontSize: 17, fontWeight: 600, color: "#1a1a1a", fontVariantNumeric: "tabular-nums", marginTop: 2 }}>{k.valor}</div>
                </div>
              ))}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 3fr) minmax(0, 1fr)", gap: 14, alignItems: "start" }}>
              <div>
                <h2 style={h2}>Resumo por conta</h2>
                <div style={card}>
                  <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 900 }}>
                    <thead><tr>{["Conta", "Transf. entrada", "Transf. saída", "Aplic./resgate entrada", "Aplic./resgate saída", "Taxas, IOF e IR", "Ajustes", "Outros", "Líquido"].map((h, i) => <th key={h} style={{ ...th, textAlign: i ? "right" : "left" }}>{h}</th>)}</tr></thead>
                    <tbody>
                      {porConta.length === 0 && <tr><td colSpan={9} style={{ ...td, textAlign: "center", color: "#888", padding: 18 }}>Nenhum movimento no período.</td></tr>}
                      {porConta.map(l => (
                        <tr key={l.conta || "sem"}>
                          <td style={{ ...td, fontWeight: 600, color: l.conta ? "#1a1a1a" : "#E24B4A" }}>{l.conta ? nomeConta(l.conta) : "Sem conta bancária"}</td>
                          {[l.transfEntrada, l.transfSaida, l.aplicResgEntrada, l.aplicResgSaida, l.encargos, l.ajustes, l.outros].map((v, i) => <td key={i} style={{ ...tdNum, color: v ? "#1a1a1a" : "#888" }}>{v ? fmtBRL(v) : "—"}</td>)}
                          <td style={{ ...tdNum, fontWeight: 600, color: l.liquido < 0 ? "#E24B4A" : "#1a1a1a" }}>{fmtBRL(l.liquido)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <div>
                <h2 style={h2}>Resumo por tipo</h2>
                <div style={card}>
                  <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead><tr>{["Tipo", "Qtd.", "Valor"].map((h, i) => <th key={h} style={{ ...th, textAlign: i ? "right" : "left" }}>{h}</th>)}</tr></thead>
                    <tbody>
                      {porTipo.length === 0 && <tr><td colSpan={3} style={{ ...td, textAlign: "center", color: "#888", padding: 18 }}>—</td></tr>}
                      {porTipo.map(l => (
                        <tr key={l.tipo}>
                          <td style={td}>{ROTULO_TIPO_TESOURARIA[l.tipo]}{l.comPendencia > 0 && <span style={{ marginLeft: 6, fontSize: 10, fontWeight: 700, color: "#E24B4A" }}>{l.comPendencia} c/ pend.</span>}</td>
                          <td style={tdNum}>{l.operacoes}</td>
                          <td style={tdNum}>{fmtBRL(l.valor)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <h2 style={h2}>Operações do período ({noPeriodo.length})</h2>
            <div style={{ ...card, maxHeight: 640 }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 1200 }}>
                <thead><tr>{["Data", "Tipo", "Descrição", "Saiu de", "Entrou em", "Valor", "Pendência"].map(h => <th key={h} style={{ ...th, textAlign: h === "Valor" ? "right" : "left" }}>{h}</th>)}</tr></thead>
                <tbody>
                  {noPeriodo.length === 0 && <tr><td colSpan={7} style={{ ...td, textAlign: "center", color: "#888", padding: 18 }}>Nenhuma operação com esses filtros.</td></tr>}
                  {noPeriodo.map(o => (
                    <tr key={o.id} style={{ background: ehGrave(o) ? "#FFF8F8" : undefined }}>
                      <td style={{ ...td, whiteSpace: "nowrap" }}>{fmtData(o.data)}</td>
                      <td style={td}>{ROTULO_TIPO_TESOURARIA[o.tipo]}</td>
                      <td style={td}>{descOp(o)}{o.encargos.length > 0 && <div style={{ fontSize: 11, color: "#666" }}>IOF/IR {fmtBRL(o.encargos.reduce((s, e) => s + e.valor, 0))}</div>}</td>
                      <td style={td}>{celPonta(o.saida, ehPar(o) || !!o.saida)}</td>
                      <td style={td}>{celPonta(o.entrada, ehPar(o) || !!o.entrada)}</td>
                      <td style={tdNum}>{fmtBRL(o.valor)}</td>
                      <td style={td}>{o.pendencias.length ? chipPend(o) : <span style={{ color: "#16A34A", fontSize: 11 }}>✓</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
