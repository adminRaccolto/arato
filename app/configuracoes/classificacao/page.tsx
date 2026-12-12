"use client";
import { OperationalButton, OperationalGrid, OperationalHeading } from "../../../components/OperationalUI";
import SelectField from "../../../components/SelectField";
import SelectBusca from "../../../components/SelectBusca";
import { confirmarAcao } from "../../../components/ConfirmarAcao";
import { useState, useEffect, useCallback } from "react";
import TopNav from "../../../components/TopNav";
import { useAuth } from "../../../components/AuthProvider";
import { supabase } from "../../../lib/supabase";
import type { RegraClassificacaoNf } from "../../../lib/supabase";
import { listarInsumosParaConta, listarCentrosCustoGeralDaConta, listarOperacoesGerenciaisAtivasDaConta } from "../../../lib/db";

type Insumo        = { id: string; nome: string; categoria?: string };
type CentroCusto   = { id: string; nome: string; codigo?: string; parent_id?: string };
type OGOption      = { id: string; descricao: string; classificacao: string };

const CATEGORIAS_PRODUTO = [
  "sementes", "fertilizantes", "defensivos", "correcao_solo",
  "combustivel", "pecas_manutencao", "outros",
];
const CATEGORIAS_SERVICO = [
  "servicos", "outros",
];
const CAT_LABEL: Record<string, string> = {
  sementes:         "Sementes",
  fertilizantes:    "Fertilizantes",
  defensivos:       "Defensivos",
  correcao_solo:    "Correção de Solo",
  combustivel:      "Combustível",
  pecas_manutencao: "Peças / Manutenção",
  servicos:         "Serviços",
  outros:           "Outros",
};

// ── Padrões Arato — NCMs de insumos agrícolas mais comuns no MT ──────────────
type PadraoNcm = { ncm: string; nome_regra: string; categoria: string; descricao_contem?: string };
const REGRAS_PADRAO_ARATO: PadraoNcm[] = [
  // Defensivos
  { ncm: "3808.91", nome_regra: "Inseticidas",                   categoria: "defensivos" },
  { ncm: "3808.92", nome_regra: "Fungicidas",                    categoria: "defensivos" },
  { ncm: "3808.93", nome_regra: "Herbicidas",                    categoria: "defensivos" },
  { ncm: "3808.94", nome_regra: "Desinfetantes Agrícolas",       categoria: "defensivos" },
  { ncm: "3808.99", nome_regra: "Outros Defensivos",             categoria: "defensivos" },
  { ncm: "3002.90", nome_regra: "Inoculantes Biológicos",        categoria: "defensivos" },
  // Fertilizantes nitrogenados
  { ncm: "3102.10", nome_regra: "Ureia (N)",                     categoria: "fertilizantes" },
  { ncm: "3102.21", nome_regra: "Sulfato de Amônio",             categoria: "fertilizantes" },
  // Fertilizantes fosfatados
  { ncm: "3103.10", nome_regra: "Superfosfato Simples / Triplo", categoria: "fertilizantes" },
  // Fertilizantes potássicos
  { ncm: "3104.20", nome_regra: "Cloreto de Potássio (KCl)",     categoria: "fertilizantes" },
  { ncm: "3104.30", nome_regra: "Sulfato de Potássio",           categoria: "fertilizantes" },
  // Fertilizantes compostos
  { ncm: "3105.20", nome_regra: "NPK Composto (N+P+K)",          categoria: "fertilizantes" },
  { ncm: "3105.30", nome_regra: "DAP — Diamônio Fosfato",        categoria: "fertilizantes" },
  { ncm: "3105.40", nome_regra: "MAP — Monoamônio Fosfato",      categoria: "fertilizantes" },
  { ncm: "3105.59", nome_regra: "Outros Adubos Compostos",       categoria: "fertilizantes" },
  { ncm: "3105.90", nome_regra: "Outros Fertilizantes",          categoria: "fertilizantes" },
  // Correção de solo
  { ncm: "2521.00", nome_regra: "Calcário Agrícola",             categoria: "correcao_solo" },
  { ncm: "2520.20", nome_regra: "Gesso Agrícola",                categoria: "correcao_solo" },
  // Sementes
  { ncm: "1201.90", nome_regra: "Sementes de Soja",              categoria: "sementes" },
  { ncm: "1005.10", nome_regra: "Sementes de Milho",             categoria: "sementes" },
  { ncm: "5201.00", nome_regra: "Sementes de Algodão",           categoria: "sementes" },
  { ncm: "1007.10", nome_regra: "Sementes de Sorgo",             categoria: "sementes" },
  { ncm: "1001.19", nome_regra: "Sementes de Trigo",             categoria: "sementes" },
  // Combustível
  // 2710.19.2x = diesel; 2710.19.3x = óleo lubrificante (não é combustível). O padrão antigo "2710.19" pegava os dois:
  // o tipo Combustível só é marcado quando o NCM do item é de combustível (lib/fiscal/regras-classificacao.ts).
  { ncm: "2710.19.2", nome_regra: "Óleo Diesel",                 categoria: "combustivel" },
  // Peças e manutenção
  { ncm: "3403.19", nome_regra: "Graxas / Lubrificantes",        categoria: "pecas_manutencao" },
  { ncm: "2710.19.3", nome_regra: "Óleos Lubrificantes",         categoria: "pecas_manutencao" },
  { ncm: "8708.99", nome_regra: "Peças para Máquinas Agrícolas", categoria: "pecas_manutencao" },
  { ncm: "4010.39", nome_regra: "Correias de Transmissão",       categoria: "pecas_manutencao" },
  // Embalagens
  { ncm: "6305.33", nome_regra: "Sacaria de Polipropileno",      categoria: "outros" },
];

const VAZIO: Omit<RegraClassificacaoNf, "id" | "created_at" | "qtd_aplicacoes" | "ultima_aplicacao"> = {
  fazenda_id:            "",
  nome_regra:            "",
  tipo_nf:               "produto",
  cnpj_emitente:         "",
  ncm:                   "",
  descricao_contem:      "",
  insumo_id:             "",
  categoria:             "",
  centro_custo_id:       "",
  operacao_gerencial_id: "",
  ativo:                 true,
};

export default function ClassificacaoPage() {
  const { fazendaId, fazendaIds, contaId } = useAuth();
  const [regras,          setRegras]          = useState<RegraClassificacaoNf[]>([]);
  const [loading,         setLoading]         = useState(true);
  const [modal,           setModal]           = useState(false);
  const [form,            setForm]            = useState({ ...VAZIO });
  const [editId,          setEditId]          = useState<string | null>(null);
  const [saving,          setSaving]          = useState(false);
  const [busca,           setBusca]           = useState("");
  const [carregandoPad,   setCarregandoPad]   = useState(false);
  const [msgPadroes,      setMsgPadroes]      = useState<string | null>(null);

  const [insumos,      setInsumos]      = useState<Insumo[]>([]);
  const [centrosCusto, setCentrosCusto] = useState<CentroCusto[]>([]);
  const [ogsDisponiveis, setOgsDisponiveis] = useState<OGOption[]>([]);

  const carregar = useCallback(async () => {
    if (!fazendaId) return;
    setLoading(true);
    const { data } = await supabase
      .from("regras_classificacao_nf")
      .select("*")
      .in("fazenda_id", fazendaIds.length ? fazendaIds : [fazendaId])
      .order("created_at", { ascending: false });
    setRegras((data ?? []) as RegraClassificacaoNf[]);
    setLoading(false);
  }, [fazendaId, fazendaIds]);

  useEffect(() => { carregar(); }, [carregar]);

  useEffect(() => {
    if (!fazendaId) return;
    // Catálogos do cliente (todas as fazendas), nunca só de uma fazenda.
    listarInsumosParaConta(contaId, fazendaId)
      .then(l => setInsumos(l.map(i => ({ id: i.id, nome: i.nome, categoria: i.categoria })) as Insumo[])).catch(() => {});
    listarCentrosCustoGeralDaConta(fazendaId)
      .then(l => setCentrosCusto(l.map(c => ({ id: c.id, nome: c.nome, codigo: c.codigo })) as CentroCusto[])).catch(() => {});
    listarOperacoesGerenciaisAtivasDaConta(undefined, fazendaId)
      .then(l => setOgsDisponiveis(l.map(o => ({ id: o.id, descricao: o.descricao, classificacao: o.classificacao })))).catch(() => {});
  }, [fazendaId, contaId]);

  function abrirNova() {
    setForm({ ...VAZIO, fazenda_id: fazendaId ?? "" });
    setEditId(null);
    setModal(true);
  }

  function abrirEditar(r: RegraClassificacaoNf) {
    setForm({
      fazenda_id:       r.fazenda_id,
      nome_regra:       r.nome_regra       ?? "",
      tipo_nf:          r.tipo_nf          ?? "produto",
      cnpj_emitente:    r.cnpj_emitente    ?? "",
      ncm:                   r.ncm                   ?? "",
      descricao_contem:      r.descricao_contem      ?? "",
      insumo_id:             r.insumo_id             ?? "",
      categoria:             r.categoria             ?? "",
      centro_custo_id:       r.centro_custo_id       ?? "",
      operacao_gerencial_id: r.operacao_gerencial_id ?? "",
      ativo:                 r.ativo,
    });
    setEditId(r.id);
    setModal(true);
  }

  async function salvar() {
    if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Salvar)", perigo: false }))) return;
    if (!fazendaId) return;
    setSaving(true);
    const payload = {
      fazenda_id:       fazendaId,
      nome_regra:       form.nome_regra       || null,
      tipo_nf:          form.tipo_nf          || "produto",
      cnpj_emitente:    form.cnpj_emitente    || null,
      ncm:              form.ncm              || null,
      descricao_contem: form.descricao_contem || null,
      categoria:        form.categoria        || null,
      // NF Produto: insumo = item de estoque; centro de custo = apropriação direta (frete, energia, peças…).
      // Ano-safra e ciclo nunca ficam na regra: são apontados ao processar a nota.
      insumo_id:             form.insumo_id       || null,
      centro_custo_id:       form.centro_custo_id || null,
      operacao_gerencial_id: form.operacao_gerencial_id || null,
      ativo:                 form.ativo,
    };
    if (editId) {
      await supabase.from("regras_classificacao_nf").update(payload).eq("id", editId);
    } else {
      await supabase.from("regras_classificacao_nf").insert({ ...payload, qtd_aplicacoes: 0 });
    }
    setSaving(false);
    setModal(false);
    carregar();
  }

  async function carregarPadroesArato() {
    if (!fazendaId) return;
    setCarregandoPad(true);
    setMsgPadroes(null);
    const rows = REGRAS_PADRAO_ARATO.map(p => ({
      nome_regra:       p.nome_regra,
      tipo_nf:          "produto",
      ncm:              p.ncm,
      categoria:        p.categoria,
      descricao_contem: p.descricao_contem || null,
      ativo:            true,
      qtd_aplicacoes:   0,
    }));
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch("/api/configuracoes/classificacao-padroes", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${session?.access_token ?? ""}` },
      body: JSON.stringify({ fazenda_id: fazendaId, rows }),
    });
    const json = await res.json();
    if (!res.ok) {
      setMsgPadroes(`Erro ao inserir: ${json.error ?? res.statusText}`);
      setCarregandoPad(false);
      return;
    }
    if (json.inseridos === 0) {
      setMsgPadroes(json.msg ?? "Todos os padrões Arato já estão cadastrados.");
    } else {
      setMsgPadroes(`${json.inseridos} regra(s) padrão carregada(s). Elas definem o tipo da nota (combustível, peças) e ordenam a busca do insumo; o insumo de cada produto vem do "Guardar como regra".`);
    }
    setCarregandoPad(false);
    carregar();
  }

  async function toggleAtivo(r: RegraClassificacaoNf) {
    if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Toggle ativo)", perigo: false }))) return;
    await supabase.from("regras_classificacao_nf").update({ ativo: !r.ativo }).eq("id", r.id);
    setRegras(prev => prev.map(x => x.id === r.id ? { ...x, ativo: !x.ativo } : x));
  }

  async function excluir(id: string) {
    if (!confirm("Excluir esta regra?")) return;
    await supabase.from("regras_classificacao_nf").delete().eq("id", id);
    setRegras(prev => prev.filter(r => r.id !== id));
  }

  const fmtDate = (d?: string) => d ? new Date(d).toLocaleDateString("pt-BR") : "Nunca";
  const fmtCnpj = (c?: string) => (c || "").replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");

  const regrasFiltradas = regras.filter(r =>
    !busca || [r.nome_regra, r.cnpj_emitente, r.ncm, r.descricao_contem].join(" ").toLowerCase().includes(busca.toLowerCase())
  );

  const ativas     = regras.filter(r => r.ativo).length;
  const aplicacoes = regras.reduce((s, r) => s + (r.qtd_aplicacoes ?? 0), 0);
  const ehProduto  = form.tipo_nf !== "servico";

  const btnTab = (ativo: boolean) => ({
    padding: "6px 18px", borderRadius: 6, border: "none", fontSize: 12, fontWeight: 600, cursor: "pointer",
    background: ativo ? "#111111" : "var(--bg-page)", color: ativo ? "#fff" : "var(--text-3)",
  } as React.CSSProperties);

  return (
    <>
      <TopNav />
      <main style={{ padding: "24px 28px", background: "var(--bg-page)", minHeight: "calc(100vh - 96px)", fontFamily: "system-ui, sans-serif" }}>

        <OperationalHeading data-arato-page-heading="true" style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 20, flexWrap: "wrap", gap: 12 }}>
          <div>
            <h1 data-arato-h1="true" style={{ fontSize: 20, fontWeight: 700, color: "var(--text-1)", margin: 0 }}>Regras de Classificação Automática</h1>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <OperationalButton data-arato-button="secondary"
              title="Regras por NCM: marcam a nota como Combustível ou Peças/Manutenção e põem no topo da busca os insumos da categoria. Não escolhem o insumo."
              onClick={carregarPadroesArato}
              disabled={carregandoPad}
              style={{ padding: "9px 16px", borderRadius: 8, border: "0.5px solid #C9921B", background: "#FBF3E0", color: "#7A4300", fontSize: 13, fontWeight: 600, cursor: "pointer" }}
            >
              {carregandoPad ? "Carregando…" : "Padrões Arato"}
            </OperationalButton>
            <OperationalButton data-arato-button="primary"
              onClick={abrirNova}
              style={{ padding: "9px 18px", borderRadius: 8, border: "none", background: "#111111", color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer" }}
            >
              + Nova Regra
            </OperationalButton>
          </div>
        </OperationalHeading>

        {msgPadroes && (
          <div style={{ background: "#F0FDF4", border: "0.5px solid #86EFAC", borderRadius: 8, padding: "10px 14px", marginBottom: 14, fontSize: 12, color: "#166534", display: "flex", justifyContent: "space-between" }}>
            {msgPadroes}
            <OperationalButton data-arato-button="icon" onClick={() => setMsgPadroes(null)} style={{ background: "none", border: "none", cursor: "pointer", color: "#166534", fontWeight: 700 }}>✕</OperationalButton>
          </div>
        )}

        {/* KPIs */}
        <div data-arato-kpis="true" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 20 }}>
          {[
            { label: "Regras Ativas",    valor: `${ativas} / ${regras.length}`,                                                cor: "#16A34A" },
            { label: "Total Aplicações", valor: aplicacoes.toLocaleString("pt-BR"),                                           cor: "#111111" },
            { label: "Eficácia",         valor: regras.length > 0 ? `${Math.round((ativas / regras.length) * 100)}%` : "—",  cor: "#C9921B" },
          ].map(k => (
            <div data-arato-statistic="display" key={k.label} style={{ background: "var(--bg-card)", border: "0.5px solid var(--border)", borderRadius: 10, padding: "16px 20px" }}>
              <div style={{ fontSize: 11, color: "var(--text-3)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 6 }}>{k.label}</div>
              <div style={{ fontSize: 26, fontWeight: 700, color: k.cor }}>{k.valor}</div>
            </div>
          ))}
        </div>

        {/* Banner */}
        <div style={{ background: "#EEEEEE", border: "0.5px solid #93C5FD", borderRadius: 10, padding: "12px 16px", marginBottom: 20, fontSize: 12, color: "#1e40af", lineHeight: 1.6 }}>
          <strong>Como funciona:</strong> as notas que chegam do SIEG (e as lançadas por XML) têm os itens preenchidos pela regra mais específica — fornecedor + descrição vale mais que só NCM. Insumo = entra no estoque; só centro de custo = apropriação direta. A nota fica <strong>Pré-lançada</strong> em Documentos Fiscais → Notas de Fornecedores: ano-safra e ciclo são sempre apontados por quem processa.
          Para criar regra sem digitar: ao processar uma nota, marque <strong>Guardar como regra</strong>.
          <br /><strong>Regra só com categoria</strong> (como os Padrões Arato) não escolhe o insumo — cada cliente tem o seu catálogo. Ela marca a nota como <strong>Combustível</strong> ou <strong>Peças/Manutenção</strong> quando todos os itens são dessa categoria, e põe os insumos da categoria no topo da busca do item (ex.: NCM de herbicida → defensivos primeiro).
        </div>

        {/* Busca */}
        <div style={{ marginBottom: 14 }}>
          <input
            value={busca}
            onChange={e => setBusca(e.target.value)}
            placeholder="Buscar por nome, CNPJ, NCM ou descrição..."
            style={{ padding: "8px 12px", borderRadius: 7, border: "0.5px solid var(--border)", fontSize: 12, width: 320, background: "var(--bg-card)" }}
          />
        </div>

        {loading ? (
          <div style={{ textAlign: "center", padding: 48, color: "var(--text-3)" }}>Carregando…</div>
        ) : regrasFiltradas.length === 0 ? (
          <div data-arato-statistic="action" style={{ background: "var(--bg-card)", border: "0.5px solid var(--border)", borderRadius: 10, padding: 48, textAlign: "center" }}>
            <div style={{ fontSize: 32, marginBottom: 8 }}>🤖</div>
            <div style={{ fontSize: 14, fontWeight: 600, color: "var(--text-2)", marginBottom: 6 }}>
              {regras.length === 0 ? "Nenhuma regra criada ainda" : "Nenhuma regra encontrada"}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-3)", marginBottom: 20 }}>
              Use <strong>Padrões Arato</strong> para carregar os NCMs mais comuns do agronegócio de uma vez: eles definem o tipo da nota (combustível, peças) e ordenam a busca do insumo. O insumo de cada produto vem do <strong>Guardar como regra</strong>.
            </div>
            {regras.length === 0 && (
              <OperationalButton data-arato-button="primary" onClick={carregarPadroesArato} disabled={carregandoPad}
                style={{ padding: "8px 18px", borderRadius: 7, border: "none", background: "#C9921B", color: "#fff", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                Carregar Padrões Arato
              </OperationalButton>
            )}
          </div>
        ) : (
          <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border)", borderRadius: 10, overflow: "hidden" }}>
            <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ background: "var(--bg-card)", borderBottom: "0.5px solid var(--border)" }}>
                  {["Regra", "Tipo NF", "Critérios de Match", "Classificação", "Aplicações", "Última", "Ativa", ""].map(h => (
                    <th key={h} style={{ padding: "10px 14px", textAlign: "left", fontSize: 11, fontWeight: 700, color: "var(--text-3)", textTransform: "uppercase", letterSpacing: "0.05em", whiteSpace: "nowrap" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {regrasFiltradas.map((r, i) => {
                  const insumo = insumos.find(ins => ins.id === r.insumo_id);
                  const cc     = centrosCusto.find(c => c.id === r.centro_custo_id);
                  const isProd = r.tipo_nf !== "servico";
                  return (
                    <tr key={r.id} style={{ borderBottom: "0.5px solid var(--bg-tag)", background: i % 2 === 1 ? "#FAFBFD" : "var(--bg-card)", opacity: r.ativo ? 1 : 0.5 }}>
                      <td style={{ padding: "10px 14px" }}>
                        <div style={{ fontWeight: 600 }}>{r.nome_regra || `Regra #${i + 1}`}</div>
                      </td>
                      <td style={{ padding: "10px 14px" }}>
                        <span style={{ fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 4,
                          background: isProd ? "#E8EEFA" : "#FBF3E0",
                          color:      isProd ? "#111111" : "#7A4300" }}>
                          {isProd ? "Produto" : "Serviço"}
                        </span>
                      </td>
                      <td style={{ padding: "10px 14px" }}>
                        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                          {r.cnpj_emitente    && <span style={{ fontSize: 11, color: "var(--text-2)" }}>CNPJ: {fmtCnpj(r.cnpj_emitente)}</span>}
                          {r.ncm              && <span style={{ fontSize: 11, color: "var(--text-2)" }}>NCM: {r.ncm}</span>}
                          {r.descricao_contem && <span style={{ fontSize: 11, color: "var(--text-2)" }}>Desc: &ldquo;{r.descricao_contem}&rdquo;</span>}
                          {!r.cnpj_emitente && !r.ncm && !r.descricao_contem && <span style={{ fontSize: 11, color: "var(--text-muted)" }}>Match universal</span>}
                        </div>
                      </td>
                      <td style={{ padding: "10px 14px" }}>
                        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                          {r.categoria && <span style={{ fontSize: 11, background: "#EEEEEE", color: "#111111", padding: "1px 7px", borderRadius: 8, display: "inline-block" }}>{CAT_LABEL[r.categoria] || r.categoria}</span>}
                          {insumo && <span style={{ fontSize: 11, color: "var(--text-2)" }}>↳ {insumo.nome}</span>}
                          {cc     && <span style={{ fontSize: 11, color: "var(--text-3)" }}>CC: {cc.nome}{isProd && !insumo ? " (apropriação direta)" : ""}</span>}
                          {isProd && !insumo && !cc && <span style={{ fontSize: 10, color: "var(--text-muted)" }}>Só categoria — insumo apontado ao processar</span>}
                        </div>
                      </td>
                      <td style={{ padding: "10px 14px", fontWeight: 700, color: "#111111" }}>{(r.qtd_aplicacoes ?? 0).toLocaleString("pt-BR")}</td>
                      <td style={{ padding: "10px 14px", color: "var(--text-3)", fontSize: 12 }}>{fmtDate(r.ultima_aplicacao)}</td>
                      <td style={{ padding: "10px 14px" }}>
                        <OperationalButton data-arato-button="toggle"
                          onClick={() => toggleAtivo(r)}
                          style={{ width: 40, height: 22, borderRadius: 11, border: "none", cursor: "pointer", background: r.ativo ? "#16A34A" : "var(--border)", position: "relative", transition: "background 0.2s" }}
                        >
                          <span style={{ position: "absolute", top: 3, left: r.ativo ? 21 : 3, width: 16, height: 16, borderRadius: "50%", background: "var(--bg-card)", transition: "left 0.2s", display: "block", boxShadow: "0 1px 3px rgba(0,0,0,0.2)" }} />
                        </OperationalButton>
                      </td>
                      <td style={{ padding: "10px 14px" }}>
                        <div style={{ display: "flex", gap: 6 }}>
                          <OperationalButton data-arato-button="secondary" onClick={() => abrirEditar(r)} style={{ padding: "4px 10px", borderRadius: 5, border: "0.5px solid var(--border)", background: "var(--bg-card)", fontSize: 11, cursor: "pointer" }}>Editar</OperationalButton>
                          <OperationalButton data-arato-button="secondary" onClick={() => excluir(r.id)} style={{ padding: "4px 10px", borderRadius: 5, border: "0.5px solid #FECACA", background: "var(--bg-card)", color: "#E24B4A", fontSize: 11, cursor: "pointer" }}>Excluir</OperationalButton>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </OperationalGrid>
          </div>
        )}
      </main>

      {/* ── Modal ── */}
      {modal && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 2000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div data-arato-dialog="page" style={{ background: "var(--bg-card)", borderRadius: 12, width: "min(640px, 97vw)", maxHeight: "90vh", overflow: "auto" }}>
            <div data-arato-dialog-body="true" style={{ padding: "18px 24px", borderBottom: "0.5px solid var(--border)" }}>
              <div data-arato-dialog-body="true" style={{ fontSize: 15, fontWeight: 700 }}>{editId ? "Editar Regra" : "Nova Regra de Classificação"}</div>
              <div data-arato-dialog-body="true" style={{ fontSize: 12, color: "var(--text-3)", marginTop: 2 }}>Os critérios de match são cumulativos (AND) — preencha apenas os que tornam a regra específica.</div>
            </div>

            <div data-arato-dialog-body="true" style={{ padding: 24 }}>

              {/* Tipo NF */}
              <div data-arato-dialog-body="true" style={{ marginBottom: 18 }}>
                <div style={{ fontSize: 11, color: "var(--text-3)", fontWeight: 700, textTransform: "uppercase", marginBottom: 8, letterSpacing: "0.05em" }}>Tipo de NF</div>
                <div style={{ display: "inline-flex", background: "var(--bg-page)", borderRadius: 8, padding: 3, gap: 2 }}>
                  <OperationalButton data-arato-button="secondary" style={btnTab(ehProduto)} onClick={() => setForm(f => ({ ...f, tipo_nf: "produto" }))}>NF Produto</OperationalButton>
                  <OperationalButton data-arato-button="secondary" style={btnTab(!ehProduto)} onClick={() => setForm(f => ({ ...f, tipo_nf: "servico" }))}>NFS Serviço</OperationalButton>
                </div>
                {ehProduto && (
                  <div style={{ marginTop: 8, fontSize: 11, color: "#1e40af", background: "#EEEEEE", border: "0.5px solid #93C5FD", borderRadius: 6, padding: "6px 10px" }}>
                    A nota chega do SIEG (ou do XML) com os itens que batem nesta regra já preenchidos e fica <strong>Pré-lançada</strong> em Notas de Fornecedores. Nada entra no estoque nem no financeiro até alguém conferir, apontar ano-safra/ciclo e processar.
                  </div>
                )}
              </div>

              {/* Nome */}
              <div data-arato-dialog-body="true" style={{ marginBottom: 18 }}>
                <label data-arato-label="true" style={{ fontSize: 11, color: "var(--text-3)", display: "block", marginBottom: 4, fontWeight: 600, textTransform: "uppercase" }}>Nome da Regra</label>
                <input
                  value={form.nome_regra ?? ""}
                  onChange={e => setForm(f => ({ ...f, nome_regra: e.target.value }))}
                  placeholder={ehProduto ? "Ex: Herbicidas — 3808.93" : "Ex: Serviço de Aviação Agrícola"}
                  style={{ width: "100%", padding: "8px 10px", borderRadius: 7, border: "0.5px solid var(--border)", fontSize: 13, boxSizing: "border-box" }}
                />
              </div>

              {/* Critérios */}
              <div data-arato-dialog-body="true" style={{ marginBottom: 18 }}>
                <div style={{ fontSize: 11, color: "var(--text-3)", fontWeight: 700, textTransform: "uppercase", marginBottom: 10, letterSpacing: "0.05em" }}>Critérios de Match (AND)</div>
                <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <div>
                    <label data-arato-label="true" style={{ fontSize: 11, color: "var(--text-3)", display: "block", marginBottom: 4 }}>NCM{ehProduto ? " (principal)" : " (opcional)"}</label>
                    <input
                      value={form.ncm ?? ""}
                      onChange={e => setForm(f => ({ ...f, ncm: e.target.value }))}
                      placeholder="3808.93"
                      style={{ width: "100%", padding: "8px 10px", borderRadius: 7, border: `0.5px solid ${ehProduto ? "#111111" : "var(--border)"}`, fontSize: 13, boxSizing: "border-box" }}
                    />
                  </div>
                  <div>
                    <label data-arato-label="true" style={{ fontSize: 11, color: "var(--text-3)", display: "block", marginBottom: 4 }}>CNPJ do Fornecedor (opcional)</label>
                    <input
                      value={form.cnpj_emitente ?? ""}
                      onChange={e => setForm(f => ({ ...f, cnpj_emitente: e.target.value }))}
                      placeholder="00.000.000/0000-00"
                      style={{ width: "100%", padding: "8px 10px", borderRadius: 7, border: "0.5px solid var(--border)", fontSize: 13, boxSizing: "border-box" }}
                    />
                  </div>
                  <div style={{ gridColumn: "1 / -1" }}>
                    <label data-arato-label="true" style={{ fontSize: 11, color: "var(--text-3)", display: "block", marginBottom: 4 }}>Descrição contém (opcional)</label>
                    <input
                      value={form.descricao_contem ?? ""}
                      onChange={e => setForm(f => ({ ...f, descricao_contem: e.target.value }))}
                      placeholder="Ex: GLIFOSATO, UREIA, NPK"
                      style={{ width: "100%", padding: "8px 10px", borderRadius: 7, border: "0.5px solid var(--border)", fontSize: 13, boxSizing: "border-box" }}
                    />
                  </div>
                </div>
              </div>

              {/* Classificação Destino */}
              <div data-arato-dialog-body="true" style={{ marginBottom: 18 }}>
                <div style={{ fontSize: 11, color: "var(--text-3)", fontWeight: 700, textTransform: "uppercase", marginBottom: 10, letterSpacing: "0.05em" }}>Classificação Destino</div>
                <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <div>
                    <label data-arato-label="true" style={{ fontSize: 11, color: "var(--text-3)", display: "block", marginBottom: 4 }}>Categoria</label>
                    <SelectField
                      value={form.categoria ?? ""}
                      onChange={e => setForm(f => ({ ...f, categoria: e.target.value }))}
                      style={{ width: "100%", padding: "8px 10px", borderRadius: 7, border: "0.5px solid var(--border)", fontSize: 13 }}
                    >
                      <option value="">— Nenhuma —</option>
                      {(ehProduto ? CATEGORIAS_PRODUTO : CATEGORIAS_SERVICO).map(c => <option key={c} value={c}>{CAT_LABEL[c]}</option>)}
                    </SelectField>
                  </div>

                  {/* OG esperada — disponível para ambos os tipos */}
                  <div>
                    <label data-arato-label="true" style={{ fontSize: 11, color: "var(--text-3)", display: "block", marginBottom: 4 }}>
                      Operação Gerencial
                      <span style={{ color: "var(--text-muted)", fontWeight: 400 }}> (preenche a nota)</span>
                    </label>
                    <SelectField
                      value={form.operacao_gerencial_id ?? ""}
                      onChange={e => setForm(f => ({ ...f, operacao_gerencial_id: e.target.value }))}
                      style={{ width: "100%", padding: "8px 10px", borderRadius: 7, border: "0.5px solid var(--border)", fontSize: 13 }}
                    >
                      <option value="">— Não verificar —</option>
                      {ogsDisponiveis.map(og => (
                        <option key={og.id} value={og.id}>{og.classificacao} — {og.descricao}</option>
                      ))}
                    </SelectField>
                  </div>

                  {/* Insumo (item de estoque) e centro de custo (apropriação direta) — produto e serviço */}
                  {(
                    <>
                      <div>
                        <label data-arato-label="true" style={{ fontSize: 11, color: "var(--text-3)", display: "block", marginBottom: 4 }}>Insumo{ehProduto ? " (entra no estoque)" : ""}</label>
                        <SelectBusca
                          value={form.insumo_id ?? ""}
                          onChange={v => setForm(f => ({ ...f, insumo_id: v }))}
                          placeholder="— Nenhum —"
                          style={{ width: "100%", padding: "8px 10px", borderRadius: 7, border: "0.5px solid var(--border)", fontSize: 13 }}
                          options={[{ value: "", label: "— Nenhum —" }, ...insumos.map(ins => ({ value: ins.id, label: ins.nome }))]}
                        />
                      </div>
                      <div>
                        <label data-arato-label="true" style={{ fontSize: 11, color: "var(--text-3)", display: "block", marginBottom: 4 }}>Centro de Custo{ehProduto ? " (apropriação direta)" : ""}</label>
                        <SelectField
                          value={form.centro_custo_id ?? ""}
                          onChange={e => setForm(f => ({ ...f, centro_custo_id: e.target.value }))}
                          style={{ width: "100%", padding: "8px 10px", borderRadius: 7, border: "0.5px solid var(--border)", fontSize: 13 }}
                        >
                          <option value="">— Nenhum —</option>
                          {centrosCusto.filter(c => !centrosCusto.some(x => x.parent_id === c.id)).map(cc => (
                            <option key={cc.id} value={cc.id}>{cc.codigo ? `${cc.codigo} · ` : ""}{cc.nome}</option>
                          ))}
                        </SelectField>
                      </div>
                    </>
                  )}
                </div>

                {ehProduto && (
                  <div style={{ marginTop: 8, fontSize: 11, color: "var(--text-3)" }}>
                    Com insumo, o item entra no estoque (o custo vai para a lavoura no consumo). Sem insumo e com centro de custo, a nota vira apropriação direta naquele centro de custo. Ano-safra e ciclo são sempre apontados ao processar.
                  </div>
                )}
              </div>

              <div data-arato-dialog-body="true" style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 24 }}>
                <input type="checkbox" id="ativo" checked={form.ativo} onChange={e => setForm(f => ({ ...f, ativo: e.target.checked }))} style={{ width: 16, height: 16 }} />
                <label data-arato-label="true" htmlFor="ativo" style={{ fontSize: 13, color: "var(--text-2)", cursor: "pointer" }}>Regra ativa</label>
              </div>

              <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                <OperationalButton data-arato-button="secondary" onClick={() => setModal(false)} style={{ padding: "8px 20px", borderRadius: 7, border: "0.5px solid var(--border)", background: "var(--bg-card)", color: "var(--text-2)", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>Cancelar</OperationalButton>
                <OperationalButton data-arato-button="primary" onClick={salvar} disabled={saving} style={{ padding: "8px 22px", borderRadius: 7, border: "none", background: "#111111", color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                  {saving ? "Salvando…" : editId ? "Salvar" : "Criar Regra"}
                </OperationalButton>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
