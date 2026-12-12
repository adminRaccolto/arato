"use client";
import { EditorNfe, SecaoNfe } from "../../../components/fiscal/EditorNfe";
import "../../../components/fiscal/EditorNfe.css";
import type { AbaEmissaoNfe } from "../../../lib/fiscal/editor-nfe";
import Link from "next/link";
// Remessas — tela própria para a remessa de mercadoria a armazém geral, depósito ou condomínio logístico (ex.: LUFT).
// Diretriz do dono 27/10/2026: compra, remessa e retorno em telas separadas, cada uma com as suas variáveis.
// Aqui: emitir a NF-e de remessa pelo Arato OU registrar a remessa emitida em outro sistema; os itens vêm da NF de
// entrada de origem ou do cadastro; o estoque é TRANSFERIDO do depósito próprio para o depósito do armazém (continua
// sendo do cliente). O retorno (NF recebida do armazém, emitida pelo Arato ou fora) fica na tela Retornos.
import { Fragment, Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { hojeLocal } from "../../../lib/data-local";
import { OperationalButton, OperationalFilters, OperationalHeading } from "../../../components/OperationalUI";
import SelectField from "../../../components/SelectField";
import SelectBusca from "../../../components/SelectBusca";
import TopNav from "../../../components/TopNav";
import { useAuth } from "../../../components/AuthProvider";
import { confirmarAcao } from "../../../components/ConfirmarAcao";
import { supabase } from "../../../lib/supabase";
import type { Deposito, Insumo, NfRemessaLogistica, Pessoa } from "../../../lib/supabase";
import { listarNfRemessasLogisticas, listarPessoasDaConta, listarInsumosParaConta, listarDepositosMulti, listarNfEntradaItens, insumoAtivo } from "../../../lib/db";
import { CFOP_RETORNO, lerXmlNfe } from "../../../lib/fiscal/nfe-xml";
import { cstExibicaoPorCfop } from "../../../lib/nfe/cst-por-cfop";
import { OPERACOES_REMESSA, infoFiscalPorCfop, infoFiscalRemessa, opcoesCfopRemessa, operacaoPorCfop, type OperacaoFiscalCadastro } from "../../../lib/fiscal/remessa-operacoes";
import { ratearDescontoNf } from "../../../lib/nfe/remessa";
import { BlocoTransporte, SeletorIE, TRANSP_VAZIO, ieSugerida, montarTransporte, resolverEmitente, useDadosEmissao, type Transp } from "../../../components/fiscal/EmissaoNfe";
import RemessasMaquinas from "../../../components/fiscal/RemessasMaquinas";
import { comJanelaEspelho, mostrarEspelhoNfe, type JanelaEspelho } from "../../../lib/fiscal/espelho-cliente";
import { motoristaDoInfCpl, notaPendenteDaRemessa, remessaEditavel, remessaPendenteDe, remessaTemTransmissaoAtiva, type RemessaTela } from "../../../lib/fiscal/remessa-pendente";

const fmtBRL = (v?: number | null) => (v ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmtData = (s?: string | null) => s ? s.slice(0, 10).split("-").reverse().join("/") : "—";
const numBR = (s: string) => parseFloat(String(s).replace(/\./g, "").replace(",", ".")) || 0;
// Número vindo do banco/XML para o campo digitável (formato brasileiro): "2.08" lido por numBR virava 208 — achado
// real 28/10/2026, remessa com XML externo mostrava os totais ×100.
const paraCampo = (n: number | null | undefined) => n == null || !Number.isFinite(Number(n)) ? "" : String(n).replace(".", ",");
const inp: React.CSSProperties = { width: "100%", padding: "8px 10px", border: "0.5px solid var(--border-table)", borderRadius: 8, fontSize: 13, color: "var(--text-1)", background: "var(--bg-input)", boxSizing: "border-box", outline: "none" };
const lbl: React.CSSProperties = { fontSize: 11, color: "var(--text-2)", marginBottom: 4, display: "block", fontWeight: 600 };
const btnV: React.CSSProperties = { padding: "8px 20px", background: "#1A4870", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, cursor: "pointer", fontSize: 13 };
const th: React.CSSProperties = { padding: "8px 12px", textAlign: "left", fontSize: 11, fontWeight: 700, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)", background: "var(--bg-page)", whiteSpace: "nowrap" };
const td: React.CSSProperties = { padding: "8px 12px", fontSize: 12, borderBottom: "0.5px solid var(--border-row)", verticalAlign: "top" };
const ehDepTerceiro = (d: Deposito) => ["terceiro", "armazem_terceiro"].includes(d.tipo);

const STATUS_BADGE: Record<string, { bg: string; cl: string; label: string }> = {
  emitida:   { bg: "#D5E8F5", cl: "#0B2D50", label: "Aguardando retorno" },
  retornada: { bg: "#E8F5E9", cl: "#1A6B3C", label: "Retornada" },
  cancelada: { bg: "#FDECEA", cl: "#B91C1C", label: "Cancelada" },
};

// Valor remetido: soma dos itens (o cabeçalho de remessas antigas pode estar errado); sem itens, o total
const valorRemetido = (r: NfRemessaLogistica) => {
  const its = Array.isArray(r.itens_json) ? (r.itens_json as { valor_total?: number }[]) : [];
  const soma = its.reduce((s, i) => s + Number(i.valor_total ?? 0), 0);
  return soma > 0 ? soma : Number(r.valor_total ?? 0);
};

type ItemRem = { key: string; insumo_id: string; descricao: string; descricao_nf?: string; ncm: string; unidade: string; quantidade: string; valor_unitario: string; unidade_xml?: string };
type NfOrigem = { id: string; numero: string; emitente_nome: string | null; data_emissao: string | null; valor_total: number | null; produtor_id: string | null; fazenda_id: string };
// Volume da remessa por unidade: remetido, já voltou e falta voltar. O retorno guarda só o valor; a quantidade que
// voltou é proporcional ao valor (mesma regra do estoque no registro do retorno: quantidade × valor retornado ÷ remetido).
type ItemVol = { quantidade?: number; unidade?: string; unidade_nf?: string };
function fracaoRetornada(r: NfRemessaLogistica) {
  const rem = valorRemetido(r);
  if (r.status === "retornada") return 1;
  return rem > 0 ? Math.min(1, Number(r.valor_retornado ?? 0) / rem) : 0;
}
function volumes(r: NfRemessaLogistica) {
  const its = (Array.isArray(r.itens_json) ? r.itens_json : []) as ItemVol[];
  const f = fracaoRetornada(r);
  const por = new Map<string, number>();
  for (const it of its) { const u = String(it.unidade ?? it.unidade_nf ?? "").toUpperCase() || "UN"; por.set(u, (por.get(u) ?? 0) + Number(it.quantidade ?? 0)); }
  const fmt = (q: number, u: string) => `${q.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${u}`;
  const lista = [...por.entries()];
  return {
    remetido: lista.map(([u, q]) => fmt(q, u)).join(" + "),
    voltou: lista.map(([u, q]) => fmt(Math.round(q * f * 1000) / 1000, u)).join(" + "),
    falta: lista.map(([u, q]) => fmt(Math.round(q * (1 - f) * 1000) / 1000, u)).join(" + "),
  };
}
const novoItem = (): ItemRem => ({ key: crypto.randomUUID(), insumo_id: "", descricao: "", ncm: "", unidade: "", quantidade: "", valor_unitario: "" });

function RemessasConteudo() {
  const { contaId, fazendaId, fazendaIds } = useAuth();
  const params = useSearchParams();
  const router = useRouter();
  const [aba, setAba] = useState<"mercadorias" | "maquinas">(params.get("aba") === "maquinas" ? "maquinas" : "mercadorias");
  const ids = useMemo(() => (fazendaIds?.length ? fazendaIds : fazendaId ? [fazendaId] : []), [fazendaIds, fazendaId]);
  const dados = useDadosEmissao(ids, contaId);

  const [remessas, setRemessas] = useState<NfRemessaLogistica[]>([]);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [depositos, setDepositos] = useState<Deposito[]>([]);
  const [ufFazenda, setUfFazenda] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [busca, setBusca] = useState("");
  const [filtroSt, setFiltroSt] = useState("");
  const [msg, setMsg] = useState("");
  // Remessas abertas (seta) e as NF de compra de origem já buscadas para elas
  const [expandidas, setExpandidas] = useState<Set<string>>(new Set());
  const [nfOrigemInfo, setNfOrigemInfo] = useState<Record<string, { numero: string | null; emitente_nome: string | null; data_emissao: string | null; valor_total: number | null } | null>>({});
  function alternarRemessa(r: NfRemessaLogistica) {
    setExpandidas(p => { const n = new Set(p); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; });
    if (r.nf_entrada_id && !(r.nf_entrada_id in nfOrigemInfo)) {
      supabase.from("nf_entradas").select("numero, emitente_nome, data_emissao, valor_total").eq("id", r.nf_entrada_id).maybeSingle()
        .then(({ data }) => setNfOrigemInfo(p => ({ ...p, [r.nf_entrada_id!]: data as { numero: string | null; emitente_nome: string | null; data_emissao: string | null; valor_total: number | null } | null })));
    }
  }

  // Excluir remessa sem retorno (emitida fora ou pelo Arato): o estoque volta para o depósito de origem
  async function excluirRemessa(r: NfRemessaLogistica) {
    if (!(await confirmarAcao({ titulo: `Excluir a remessa NF ${r.nf_remessa_numero ?? ""}?`, perigo: true, textoConfirmar: "Excluir remessa",
      mensagem: `A transferência de estoque é desfeita (os itens voltam ao depósito de origem)${r.emissao === "externa" ? " e a NF sai do Monitor de NF-e" : ""}. NF-e emitida pelo Arato e autorizada precisa ser cancelada antes no Monitor de NF-e.` }))) return;
    const resp = await fetch("/api/fiscal/remessas", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ acao: "excluir", fazenda_id: r.fazenda_id, remessa_id: r.id }) });
    const j = await resp.json().catch(() => ({})) as { ok?: boolean; error?: string };
    if (!j.ok) { alert(j.error ?? `Erro HTTP ${resp.status}`); return; }
    await carregar();
  }

  async function carregar() {
    if (!contaId || !ids.length) return;
    setLoading(true);
    const [r, p, ins, dep, { data: fz }, { data: opsF }] = await Promise.all([
      listarNfRemessasLogisticas(contaId), listarPessoasDaConta(fazendaId ?? ids[0]),
      listarInsumosParaConta(contaId, fazendaId ?? undefined), listarDepositosMulti(ids),
      supabase.from("fazendas").select("id, estado").in("id", ids),
      supabase.from("operacoes_fiscais").select("fazenda_id, nome, cfop_interno, cfop_externo, icms_cst_interno, icms_cst_externo, inf_cpl_template, ativa").in("fazenda_id", ids),
    ]);
    setOpsFiscais((opsF ?? []) as (OperacaoFiscalCadastro & { fazenda_id: string })[]);
    setRemessas(r); setPessoas(p); setInsumos(ins.filter(insumoAtivo)); setDepositos(dep);
    setUfFazenda(new Map(((fz ?? []) as { id: string; estado: string | null }[]).map(f => [f.id, f.estado ?? ""])));
    setLoading(false);
  }
  useEffect(() => { carregar(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [contaId, ids.join(",")]);

  // ── Nova remessa ─────────────────────────────────────────────────────────────
  const [modal, setModal] = useState(false);
  const [abaEmissao, setAbaEmissao] = useState<AbaEmissaoNfe>("emitente");
  const [modo, setModo] = useState<"arato" | "externa">("arato");
  const [nfOrigem, setNfOrigem] = useState<NfOrigem | null>(null);
  const [buscaNf, setBuscaNf] = useState("");
  const [nfsOrigem, setNfsOrigem] = useState<NfOrigem[]>([]);
  const [itens, setItens] = useState<ItemRem[]>([novoItem()]);
  const [armazemId, setArmazemId] = useState("");
  const [depOrigem, setDepOrigem] = useState("");
  const [depTerceiro, setDepTerceiro] = useState("");
  const [cfop, setCfop] = useState("5905");
  // Operação da remessa (o CFOP sai dela pela UF); "outro" = CFOP digitado; cfopXml = CFOP da remessa emitida fora
  const [tipoRem, setTipoRem] = useState("armazem");
  const [cfopOutro, setCfopOutro] = useState("");
  const [cfopXml, setCfopXml] = useState("");
  const [opsFiscais, setOpsFiscais] = useState<(OperacaoFiscalCadastro & { fazenda_id: string })[]>([]);
  const [cstRem, setCstRem] = useState("");   // CST do ICMS escolhido à mão ("" = automático pelo CFOP)
  // CFOP escolhido no seletor de Operações Fiscais ("" = o sugerido pela operação da remessa e a UF)
  const [cfopManual, setCfopManual] = useState("");
  const [natureza, setNatureza] = useState("Remessa para depósito em armazém geral");
  const [dataRem, setDataRem] = useState(hojeLocal());
  const [obs, setObs] = useState("");
  const [emitenteSel, setEmitenteSel] = useState("");
  const [ieSel, setIeSel] = useState("");
  // IE para a qual a NF de referência foi emitida (destinatário da compra): a remessa sai por essa IE (17/11/2026 —
  // antes vinha a IE sugerida pela fazenda do depósito e o usuário corrigia à mão)
  const [ieRefNf, setIeRefNf] = useState("");   // IE (estabelecimento) emitente; sugerida pela fazenda do depósito de origem
  const [tr, setTr] = useState<Transp>(TRANSP_VAZIO);
  const [ext, setExt] = useState({ numero: "", serie: "", chave: "", xml: "" });
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  // Remessa pendente do Painel de Notas reaberta para editar (17/11/2026): salvar regrava a mesma nota, não cria outra
  const [editNota, setEditNota] = useState<{ id: string; numero: string | null } | null>(null);
  // Escolhas do rascunho aplicadas depois dos efeitos que sugerem CFOP e IE (senão eles sobrescrevem o que estava salvo)
  const [restaurar, setRestaurar] = useState<{ cfop?: { manual: string; salvo: string; cst: string }; ie?: { id: string; numero: string } } | null>(null);

  const insumoPorId = useMemo(() => new Map(insumos.map(i => [i.id, i])), [insumos]);
  const armazem = pessoas.find(p => p.id === armazemId);
  // Armazém (CNPJ) sem IE no cadastro: a NF-e sairia sem a IE do destinatário (achado 17/11/2026, LUFT no Cleber)
  const armazemSemIe = !!armazem && (armazem.cpf_cnpj ?? "").replace(/\D/g, "").length === 14 && !(armazem.inscricao_est ?? "").replace(/\D/g, "");
  const [buscandoIe, setBuscandoIe] = useState(false);
  // Consulta o cadastro de contribuintes da SEFAZ pelo CNPJ e grava a IE no cadastro do armazém (com confirmação)
  async function buscarIeArmazem() {
    if (!armazem) return;
    setBuscandoIe(true);
    try {
      const res = await fetch("/api/fiscal/consultar-cadastro", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fazenda_id: fazendaRem || fazendaId, uf: armazem.estado || "MT", cnpj: (armazem.cpf_cnpj ?? "").replace(/\D/g, "") }) });
      const d = await res.json().catch(() => ({ error: `Resposta inválida do servidor (HTTP ${res.status}).` })) as { error?: string; encontrados?: number; xMotivo?: string; opcoes?: { ie?: string; situacao?: string; municipio?: string }[] };
      if (!res.ok || d.error) { alert(d.error || "Falha ao consultar a SEFAZ."); return; }
      const ies = (d.opcoes ?? []).filter(o => o.ie && o.situacao !== "desabilitada");
      if (!ies.length) { alert(d.xMotivo || "A SEFAZ não retornou Inscrição Estadual habilitada para esse CNPJ."); return; }
      const ie = ies.length === 1 ? ies[0].ie! : prompt(`A SEFAZ retornou ${ies.length} inscrições para esse CNPJ:\n${ies.map(o => `${o.ie} — ${o.municipio ?? ""}`).join("\n")}\n\nDigite a IE a usar:`, ies[0].ie)?.replace(/\D/g, "");
      if (!ie) return;
      if (!(await confirmarAcao({ titulo: "Gravar a Inscrição Estadual?", perigo: false, mensagem: `Gravar a IE ${ie} no cadastro de ${armazem.nome}? Ela passa a ir em todas as notas para esse destinatário.` }))) return;
      const { error } = await supabase.from("pessoas").update({ inscricao_est: ie }).eq("id", armazem.id);
      if (error) { alert(`Não foi possível gravar a IE: ${error.message}`); return; }
      setPessoas(ps => ps.map(p => p.id === armazem.id ? { ...p, inscricao_est: ie } : p));
    } catch (e) {
      alert(`Falha ao consultar a SEFAZ: ${e instanceof Error ? e.message : e}`);
    } finally { setBuscandoIe(false); }
  }
  const fazendaRem = nfOrigem?.fazenda_id ?? depositos.find(d => d.id === depOrigem)?.fazenda_id ?? fazendaId ?? ids[0];
  // Informações fiscais da operação: CFOP pela UF do emitente × destinatário; CST e texto do cadastro de Operações
  // Fiscais da fazenda emitente quando houver, senão da regra do CFOP
  const opRem = OPERACOES_REMESSA.find(o => o.chave === tipoRem);
  const ufEmitRem = ufFazenda.get(fazendaRem ?? "") ?? "", ufDestRem = armazem?.estado ?? "";
  // Operações Fiscais são do cliente (ficam espalhadas entre as fazendas dele): as da fazenda emitente vêm primeiro e
  // ganham no empate, como na emissão (lib/fiscal/tributacao-nfe.ts). Achado 16/11/2026: só a emitente sumia com o 5934.
  const opsFazendaRem = [...opsFiscais.filter(o => o.fazenda_id === fazendaRem), ...opsFiscais.filter(o => o.fazenda_id !== fazendaRem)];
  const fiscal = opRem ? infoFiscalRemessa(opRem, ufEmitRem, ufDestRem, opsFazendaRem) : null;
  const cfopSugerido = modo === "externa" && cfopXml ? cfopXml : tipoRem === "outro" ? cfopOutro.replace(/\D/g, "").slice(0, 4) : fiscal?.cfop ?? "";
  const cfopEfetivo = modo === "arato" && cfopManual ? cfopManual : cfopSugerido;
  // CFOP escolhido no seletor: CST, texto legal e natureza vêm da Operação Fiscal cadastrada com esse CFOP
  const fiscalEscolhido = modo === "arato" && cfopManual && cfopManual !== fiscal?.cfop ? infoFiscalPorCfop(cfopManual, ufEmitRem, ufDestRem, opsFazendaRem) : null;
  const fiscalUso = fiscalEscolhido ?? (tipoRem !== "outro" ? fiscal : null);
  const opcoesCfop = opcoesCfopRemessa(ufEmitRem, ufDestRem, opsFazendaRem, cfopSugerido);
  useEffect(() => { setCfop(cfopEfetivo); }, [cfopEfetivo]);
  // Mudou a UF do emitente ou do armazém: o CFOP escolhido pode ter mudado de lado (5xxx × 6xxx) — volta ao sugerido
  useEffect(() => { setCfopManual(""); }, [ufEmitRem, ufDestRem]);
  function escolherTipoRem(chave: string) {
    setTipoRem(chave); setCfopXml(""); setCfopManual("");
    const op = OPERACOES_REMESSA.find(o => o.chave === chave);
    if (op) setNatureza(op.natureza);
  }
  // IEs do emitente escolhido (ou de todos, no automático) e a sugerida pela fazenda da remessa
  const cpfEmitenteSel = dados.emitentes.find(e => `${e.modulo}|${e.fazenda_id}` === emitenteSel)?.cpf ?? "";
  const iesRemessa = dados.inscricoes.filter(i => !cpfEmitenteSel || i.cpf === cpfEmitenteSel.replace(/\D/g, ""));
  useEffect(() => {
    if (ieSel && iesRemessa.some(i => i.id === ieSel)) return;
    setIeSel(ieSugerida(iesRemessa, fazendaRem, cpfEmitenteSel)?.id ?? "");
  }, [fazendaRem, cpfEmitenteSel, dados.inscricoes.length]); // eslint-disable-line react-hooks/exhaustive-deps
  // NF de referência escolhida: a IE dela manda (troca manual depois continua valendo — só roda quando a referência muda)
  const ieDaReferencia = ieRefNf ? iesRemessa.find(i => i.ie.replace(/\D/g, "") === ieRefNf) : undefined;
  useEffect(() => {
    if (ieDaReferencia) setIeSel(ieDaReferencia.id);
  }, [ieRefNf, ieDaReferencia?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Rascunho reaberto: CFOP/CST e IE como estavam salvos (fica depois dos efeitos de sugestão para valer sobre eles)
  useEffect(() => {
    if (!restaurar) return;
    // Só a IE pendente e as IEs ainda não carregaram: espera (regravar o estado aqui faria o efeito rodar sem parar)
    if (!restaurar.cfop && !dados.inscricoes.length) return;
    const r = { ...restaurar };
    if (r.cfop) {
      // Sem a escolha guardada (rascunho antigo), só força o CFOP quando o salvo difere do sugerido
      setCfopManual(r.cfop.manual || (r.cfop.salvo && r.cfop.salvo !== cfopSugerido ? r.cfop.salvo : ""));
      setCstRem(r.cfop.cst);
      delete r.cfop;
    }
    if (r.ie && dados.inscricoes.length) {
      const ie = dados.inscricoes.find(i => i.id === r.ie!.id) ?? dados.inscricoes.find(i => i.ie.replace(/\D/g, "") === r.ie!.numero);
      if (ie) setIeSel(ie.id);
      delete r.ie;
    }
    setRestaurar(r.cfop || r.ie ? r : null);
  }, [restaurar, dados.inscricoes.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // "+ Nova Remessa" = emitir pelo Arato (abre em Emitente); "Registrar remessa de outro sistema" = NF emitida fora
  // (abre em Origem da operação, onde ficam número, série, chave e o XML que preenche itens e armazém)
  function abrirNova(m: "arato" | "externa" = "arato") {
    setModo(m); setAbaEmissao(m === "externa" ? "origem" : "emitente"); setNfOrigem(null); setIeRefNf(""); setBuscaNf(""); setNfsOrigem([]); setItens([novoItem()]); setArmazemId("");
    setDepOrigem(""); setDepTerceiro(""); setCfop("5905"); setTipoRem("armazem"); setCfopOutro(""); setCfopXml(""); setCstRem(""); setCfopManual(""); setNatureza("Remessa para depósito em armazém geral");
    setDataRem(hojeLocal()); setObs(""); setEmitenteSel(""); setTr(TRANSP_VAZIO); setExt({ numero: "", serie: "", chave: "", xml: "" });
    setEditNota(null); setRestaurar(null); setErro(""); setModal(true);
  }

  // Reabre a NF-e de remessa pendente do Painel de Notas com tudo que foi escolhido, para corrigir antes de transmitir.
  // Só enquanto não houver transmissão viva: com operação reservada/enviada, a SEFAZ receberia (ou recebeu) a versão antiga.
  async function abrirEdicao(notaId: string) {
    const { data: n } = await supabase.from("notas_fiscais").select("id, numero, status, chave_acesso, dados_nf_json").eq("id", notaId).maybeSingle();
    const p = n ? remessaPendenteDe(n.dados_nf_json) : null;
    if (!n || !p) { setMsg("⚠ NF-e de remessa pendente não encontrada."); return; }
    if (!remessaEditavel(n)) { setMsg(`⚠ A NF-e ${n.numero ?? ""} não está mais pendente (já foi transmitida) e não pode ser editada.`); return; }
    try {
      if (await remessaTemTransmissaoAtiva(supabase, n.id)) {
        setMsg(`⚠ A NF-e ${n.numero ?? ""} tem uma transmissão em andamento na SEFAZ. Consulte a situação no Painel de Notas antes de editar.`); return;
      }
    } catch (e) { setMsg(`⚠ ${e instanceof Error ? e.message : e}`); return; }
    type ItemReg = { insumo_id: string; descricao?: string; descricao_nf?: string; ncm?: string; unidade?: string; quantidade: number; valor_unitario: number };
    const reg = p.registro as { nf_entrada_id?: string | null; cfop?: string; natureza?: string; data?: string; observacao?: string;
      destinatario?: { pessoa_id?: string }; deposito_origem_id?: string; deposito_terceiro_id?: string; itens?: ItemReg[] };
    const corpo = p.corpo as { emit_ie_override?: string; frete?: Transp["frete"]; inf_cpl?: string;
      transporte?: { cpf_cnpj?: string; placa?: string; uf_veiculo?: string } };
    const tela: RemessaTela = p.tela ?? {};
    let nfo: NfOrigem | null = null, ieRef = "";
    if (reg.nf_entrada_id) {
      const { data } = await supabase.from("nf_entradas").select("id, numero, emitente_nome, data_emissao, valor_total, produtor_id, fazenda_id, ie_produtor, xml_content").eq("id", reg.nf_entrada_id).maybeSingle();
      if (data) {
        const { ie_produtor, xml_content, ...cab } = data as NfOrigem & { ie_produtor: string | null; xml_content: string | null };
        nfo = cab;
        ieRef = String(ie_produtor ?? "").replace(/\D/g, "") || (/<dest>[\s\S]*?<IE>(\d+)<\/IE>/.exec(String(xml_content ?? ""))?.[1] ?? "");
      }
    }
    // Transporte: o guardado na tela; rascunho antigo reconstrói pelo corpo (transportadora pelo CNPJ, veículo pela placa)
    let tr0: Transp = tela.tr ?? TRANSP_VAZIO;
    if (!tela.tr) {
      const doc = (corpo.transporte?.cpf_cnpj ?? "").replace(/\D/g, ""), placa = (corpo.transporte?.placa ?? "").toUpperCase();
      const transp = doc ? dados.transportadoras.find(t => (t.cnpj || t.cpf || "").replace(/\D/g, "") === doc) : undefined;
      const veic = placa ? dados.veiculos.find(v => v.placa.toUpperCase() === placa) : undefined;
      const mot = motoristaDoInfCpl(corpo.inf_cpl);
      tr0 = { frete: corpo.frete ?? "9", transportadora_id: transp?.id ?? "", veiculo_id: veic?.id ?? "", placa: veic ? "" : placa,
        uf_placa: veic ? "" : (corpo.transporte?.uf_veiculo ?? ""), motorista_nome: mot.nome, motorista_cpf: mot.cpf };
    }
    const cf = String(reg.cfop ?? "").replace(/\D/g, "");
    const op = tela.tipo_rem ? null : operacaoPorCfop(cf);
    abrirNova();
    setEditNota({ id: n.id, numero: n.numero ?? null });
    setNfOrigem(nfo); setIeRefNf(ieRef);
    setItens((reg.itens ?? []).length ? (reg.itens ?? []).map(i => ({ key: crypto.randomUUID(), insumo_id: i.insumo_id, descricao: i.descricao ?? "", descricao_nf: i.descricao_nf ?? "",
      ncm: i.ncm ?? "", unidade: i.unidade ?? "", quantidade: paraCampo(i.quantidade), valor_unitario: paraCampo(i.valor_unitario) })) : [novoItem()]);
    setArmazemId(reg.destinatario?.pessoa_id ?? ""); setDepOrigem(reg.deposito_origem_id ?? ""); setDepTerceiro(reg.deposito_terceiro_id ?? "");
    setTipoRem(tela.tipo_rem ?? op?.chave ?? "outro"); setCfopOutro(tela.cfop_outro ?? (tela.tipo_rem || op ? "" : cf));
    if (reg.natureza) setNatureza(reg.natureza);
    if (reg.data) setDataRem(reg.data);
    setObs(reg.observacao ?? ""); setEmitenteSel(tela.emitente_sel ?? ""); setTr(tr0);
    setRestaurar({ cfop: { manual: tela.cfop_manual ?? "", salvo: cf, cst: tela.cst ?? "" },
      ie: { id: tela.ie_id ?? "", numero: String(corpo.emit_ie_override ?? "").replace(/\D/g, "") } });
  }

  async function buscarNfsOrigem(t: string) {
    setBuscaNf(t);
    if (t.trim().length < 2) { setNfsOrigem([]); return; }
    let q = supabase.from("nf_entradas").select("id, numero, emitente_nome, data_emissao, valor_total, produtor_id, fazenda_id").in("fazenda_id", ids).eq("status", "processada");
    q = /^\d+$/.test(t.trim()) ? q.ilike("numero", `%${t.trim().replace(/^0+/, "")}%`) : q.ilike("emitente_nome", `%${t.trim()}%`);
    const { data } = await q.order("data_emissao", { ascending: false }).limit(30);
    setNfsOrigem((data ?? []) as NfOrigem[]);
  }

  async function escolherNfOrigem(nf: NfOrigem) {
    setNfOrigem(nf); setNfsOrigem([]); setIeRefNf("");
    const [its, { data: cabNf }] = await Promise.all([
      listarNfEntradaItens(nf.id),
      supabase.from("nf_entradas").select("valor_desconto, valor_produtos, ie_produtor, xml_content").eq("id", nf.id).maybeSingle(),
    ]);
    // IE da NF de referência: a escolhida no processamento; sem ela, a do destinatário no XML
    const ieXml = /<dest>[\s\S]*?<IE>(\d+)<\/IE>/.exec(String(cabNf?.xml_content ?? ""))?.[1] ?? "";
    setIeRefNf(String(cabNf?.ie_produtor ?? "").replace(/\D/g, "") || ieXml);
    // Desconto da NF de compra (só no cabeçalho) rateado pelos itens, proporcional ao valor de cada um: a remessa sai
    // com o valor líquido da compra (mesma regra da remessa feita pelas Notas de Venda). Antes saía com o valor cheio.
    const descontos = ratearDescontoNf(Number(cabNf?.valor_desconto ?? 0), Number(cabNf?.valor_produtos ?? 0), its.map(i => Number(i.valor_total ?? 0)));
    const liquido = (i: (typeof its)[number]) => Number(i.valor_total ?? 0) - (descontos[its.indexOf(i)] ?? 0);
    const doEstoque = its.filter(i => i.insumo_id);
    setItens(doEstoque.length ? doEstoque.map(i => ({
      key: crypto.randomUUID(), insumo_id: i.insumo_id!, descricao: insumoPorId.get(i.insumo_id!)?.nome ?? i.descricao_produto,
      ncm: i.ncm ?? insumoPorId.get(i.insumo_id!)?.ncm ?? "", unidade: insumoPorId.get(i.insumo_id!)?.unidade ?? i.unidade,
      quantidade: paraCampo(i.quantidade), valor_unitario: i.quantidade ? paraCampo(Math.round((liquido(i) / Number(i.quantidade)) * 1e6) / 1e6) : "",
    })) : [novoItem()]);
    const dep = its.find(i => i.deposito_id)?.deposito_id;
    if (dep) setDepOrigem(dep);
  }

  function escolherArmazem(id: string) {
    setArmazemId(id);
    const p = pessoas.find(x => x.id === id);
    const dep = depositos.find(d => ehDepTerceiro(d) && d.pessoa_id === id);
    setDepTerceiro(dep?.id ?? "");
    void p;   // o CFOP interno/interestadual sai da operação escolhida pela UF do destinatário (cfopEfetivo)
  }

  async function criarDepositoArmazem() {
    if (!armazem || !fazendaRem) return;
    const { data, error } = await supabase.from("depositos").insert({ fazenda_id: fazendaRem, nome: `Armazém ${armazem.nome}`.slice(0, 80), tipo: "armazem_terceiro", pessoa_id: armazem.id, ativo: true }).select("*").single();
    if (error) { setErro(`Não foi possível criar o depósito do armazém: ${error.message}`); return; }
    setDepositos(p => [...p, data as Deposito]); setDepTerceiro((data as Deposito).id);
  }

  function setItem(key: string, patch: Partial<ItemRem>) { setItens(p => p.map(i => i.key === key ? { ...i, ...patch } : i)); }
  function escolherInsumo(key: string, id: string) {
    const ins = insumoPorId.get(id);
    // Valor que veio da NF/XML fica; o custo médio só preenche o que está vazio
    setItens(p => p.map(i => i.key !== key ? i : { ...i, insumo_id: id, descricao: ins?.nome ?? "", ncm: ins?.ncm || i.ncm, unidade: ins?.unidade ?? "",
      valor_unitario: i.valor_unitario || (ins?.custo_medio ? paraCampo(Math.round(ins.custo_medio * 10000) / 10000) : "") }));
  }
  const totalItens = itens.reduce((s, i) => s + numBR(i.quantidade) * numBR(i.valor_unitario), 0);

  function lerXmlExterno(xml: string) {
    const x = lerXmlNfe(xml);
    setExt({ numero: x.numero, serie: x.serie, chave: x.chave, xml });
    if (x.data_emissao) setDataRem(x.data_emissao);
    if (x.natureza) setNatureza(x.natureza);
    const c = (x.itens[0]?.cfop ?? "").replace(/\D/g, "");
    if (c) { const op = operacaoPorCfop(c); setTipoRem(op?.chave ?? "outro"); if (!op) setCfopOutro(c); setCfopXml(c); }
    const doc = x.cnpj_destinatario.replace(/\D/g, "");
    const p = pessoas.find(pp => (pp.cpf_cnpj ?? "").replace(/\D/g, "") === doc);
    if (p) escolherArmazem(p.id);
    if (!itens.some(i => i.insumo_id) && x.itens.length) vincularItensXml(x.itens).then(setItens);
  }

  // Liga cada item do XML externo ao produto do cadastro, para entrar no estoque na unidade dele (o XML de outro
  // sistema pode vir em outra unidade — achado real 28/10/2026: remessa em "L" de inoculante comprado em doses).
  // 1) NF de origem escolhida: o item dela com a mesma quantidade e valor unitário (ou a mesma descrição);
  // 2) senão, a mesma descrição de produto já processada numa NF de entrada da conta, ligada a um único produto.
  async function vincularItensXml(xmlItens: ReturnType<typeof lerXmlNfe>["itens"]): Promise<ItemRem[]> {
    const norm = (t: unknown) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
    const origem = nfOrigem ? (await listarNfEntradaItens(nfOrigem.id)).filter(i => i.insumo_id) : [];
    const usados = new Set<number>();
    const porDescricao = new Map<string, Set<string>>();
    if (!origem.length && ids.length) {
      const descs = [...new Set(xmlItens.map(i => i.descricao).filter(Boolean))];
      if (descs.length) {
        const { data } = await supabase.from("nf_entrada_itens").select("descricao_nf, insumo_id, nf_entradas!inner(fazenda_id, status)")
          .in("descricao_nf", descs).not("insumo_id", "is", null).in("nf_entradas.fazenda_id", ids).eq("nf_entradas.status", "processada").limit(1000);
        for (const h of (data ?? []) as { descricao_nf: string; insumo_id: string }[]) {
          const k = norm(h.descricao_nf); (porDescricao.get(k) ?? porDescricao.set(k, new Set()).get(k)!).add(h.insumo_id);
        }
      }
    }
    return xmlItens.map(i => {
      let insumoId = "";
      if (origem.length) {
        const achar = (cond: (o: (typeof origem)[number]) => boolean) => origem.findIndex((o, k) => !usados.has(k) && cond(o));
        let k = achar(o => Math.abs(Number(o.qtd_nf ?? o.quantidade) - i.quantidade) < 0.001 && Math.abs(Number(o.valor_unitario ?? 0) - i.valor_unitario) < 0.01);
        if (k < 0) k = achar(o => norm(o.descricao_nf) === norm(i.descricao));
        if (k >= 0) { usados.add(k); insumoId = origem[k].insumo_id!; }
      } else {
        const cand = porDescricao.get(norm(i.descricao));
        if (cand?.size === 1) insumoId = [...cand][0];
      }
      // Sem NF de origem nem histórico: nome do XML igual ao de um único produto do cadastro do cliente (30/11/2026 —
      // remessa externa do Habio com "PLATINUM NEO (4X5)L" ficava sem vínculo, embora o cadastro tenha o mesmo nome)
      if (!insumoId) {
        const mesmos = insumos.filter(s => norm(s.nome) === norm(i.descricao));
        if (mesmos.length === 1) insumoId = mesmos[0].id!;
      }
      const ins = insumoId ? insumoPorId.get(insumoId) : undefined;
      return { key: crypto.randomUUID(), insumo_id: insumoId, descricao: ins?.nome ?? i.descricao, descricao_nf: i.descricao, ncm: i.ncm || ins?.ncm || "",
        unidade: insumoId ? (ins?.unidade ?? i.unidade) : i.unidade, unidade_xml: i.unidade,
        quantidade: paraCampo(i.quantidade), valor_unitario: paraCampo(i.valor_unitario) };
    });
  }

  // acao: "agora" transmite na hora; "painel" grava a NF-e como pendente de transmissão no Painel de Notas (Documentos
  // Fiscais), para conferir no espelho e transmitir de lá; uma janela = só o espelho, nada é gravado.
  // Em todos os casos a remessa (transferência de estoque) só é registrada com a NF-e autorizada.
  async function salvar(acao: "agora" | "painel" | JanelaEspelho = "agora") {
    const espelho = typeof acao === "object" ? acao : null;
    const cf = cfop.replace(/\D/g, "");
    if (!armazem) { setAbaEmissao("destinatario"); setErro("Escolha o armazém (destinatário)."); return; }
    if (!depOrigem || !depTerceiro) { setAbaEmissao("origem"); setErro("Escolha o depósito de origem e o depósito do armazém."); return; }
    if (itens.some(i => !i.insumo_id || !(numBR(i.quantidade) > 0))) { setAbaEmissao("itens"); setErro("Todo item precisa estar ligado a um produto do cadastro e ter quantidade."); return; }
    if (!/^\d{4}$/.test(cf)) { setAbaEmissao("itens"); setErro("Informe o CFOP da remessa (ex.: 5905)."); return; }
    if (modo === "externa" && !ext.numero.trim()) { setAbaEmissao("origem"); setErro("Informe o número da NF emitida."); return; }
    if (!espelho && modo === "arato" && armazemSemIe && !(await confirmarAcao({ titulo: "Destinatário sem Inscrição Estadual", perigo: true, textoConfirmar: "Emitir sem a IE",
      mensagem: `O cadastro de ${armazem.nome} está sem Inscrição Estadual: a NF-e sai sem a IE do destinatário. Use "Buscar IE na SEFAZ" abaixo do armazém para preencher antes. Emitir assim mesmo?` }))) return;
    const deDepositos = `O estoque passa de "${depositos.find(d => d.id === depOrigem)?.nome}" para "${depositos.find(d => d.id === depTerceiro)?.nome}"`;
    if (!espelho && !(await confirmarAcao(acao === "painel" && modo === "arato" && editNota
      ? { titulo: "Salvar as alterações da NF-e pendente?", perigo: false,
          mensagem: `${itens.length} item(ns), ${fmtBRL(totalItens)}, para ${armazem.nome}. A NF-e continua pendente no Painel de Notas: confira o espelho e transmita de lá. ${deDepositos} só quando ela for autorizada.` }
      : acao === "painel" && modo === "arato"
      ? { titulo: "Enviar a NF-e de remessa ao painel?", perigo: false,
          mensagem: `${itens.length} item(ns), ${fmtBRL(totalItens)}, para ${armazem.nome}. A NF-e fica pendente de transmissão no Painel de Notas (Documentos Fiscais): confira o espelho e transmita de lá. ${deDepositos} só quando ela for autorizada. Não gera CP/CR.` }
      : { titulo: modo === "arato" ? "Emitir NF-e de remessa?" : "Registrar remessa?", perigo: false,
          mensagem: `${itens.length} item(ns), ${fmtBRL(totalItens)}, para ${armazem.nome}. ${deDepositos}. Não gera CP/CR.` }))) return;
    setSalvando(true); setErro("");
    try {
      const itensReg = itens.map(i => ({ insumo_id: i.insumo_id, descricao: i.descricao || insumoPorId.get(i.insumo_id)?.nome || "", ...(modo === "externa" && i.descricao_nf?.trim() ? { descricao_nf: i.descricao_nf.trim() } : {}), ncm: i.ncm, unidade: (i.unidade || "UN").toUpperCase(), quantidade: numBR(i.quantidade), valor_unitario: numBR(i.valor_unitario), valor_total: Math.round(numBR(i.quantidade) * numBR(i.valor_unitario) * 100) / 100 }));
      let nf: { numero: string; serie?: string; chave?: string | null; protocolo?: string | null; xml?: string | null; xml_url?: string | null; emit?: Record<string, string | undefined> };
      let fazEmissao = fazendaRem;
      // Registro da remessa (sem a NF): enviado já com a NF autorizada, aqui ou depois pelo painel
      const registroDe = (faz: string) => ({
        acao: "registrar", fazenda_id: faz, nf_entrada_id: nfOrigem?.id ?? null, emissao: modo, cfop: cf, cfop_retorno: CFOP_RETORNO[cf] ?? cf, natureza,
        destinatario: { pessoa_id: armazem.id, nome: armazem.nome, uf: armazem.estado ?? null },
        deposito_origem_id: depOrigem, deposito_terceiro_id: depTerceiro, data: dataRem, observacao: obs || undefined, itens: itensReg,
      });
      if (modo === "arato") {
        let cpfHint: string | undefined;
        if (nfOrigem?.produtor_id) { const { data: pr } = await supabase.from("produtores").select("cpf_cnpj").eq("id", nfOrigem.produtor_id).maybeSingle(); cpfHint = pr?.cpf_cnpj ?? undefined; }
        // A IE escolhida define o titular (CPF/CNPJ) do emitente; sem IE, cai na regra antiga (dono da NF de origem)
        const ie = dados.inscricoes.find(i => i.id === ieSel);
        if (ie && !ie.serie) { setAbaEmissao("emitente"); setErro(`A IE ${ie.ie} não tem série NF-e configurada. Configure em Configurações → Sistema → Parâmetros Fiscais (NF-e) → aba Fiscal → Inscrições Estaduais ou escolha outra IE.`); setSalvando(false); return; }
        const em = resolverEmitente(dados.emitentes, emitenteSel, ie?.cpf ?? cpfHint);
        if ("erro" in em) { setAbaEmissao("emitente"); setErro(em.erro); setSalvando(false); return; }
        fazEmissao = em.fazenda_id;
        const { transporte, motorista } = montarTransporte(dados, tr);
        const corpo = {
            fazenda_id: em.fazenda_id, modulo_key: em.modulo, cpf_cnpj_hint: em.cpf, emit_ie_override: ie?.ie || undefined,
            destinatario: {
              nome: armazem.nome, cpf_cnpj: (armazem.cpf_cnpj ?? "").replace(/\D/g, "") || undefined, ie: armazem.inscricao_est || undefined,
              logradouro: armazem.logradouro || undefined, numero: armazem.numero || undefined, bairro: armazem.bairro || undefined,
              municipio_ibge: armazem.municipio_ibge || undefined, municipio_nome: armazem.municipio || undefined, uf: armazem.estado || undefined,
              cep: (armazem.cep ?? "").replace(/\D/g, "") || undefined,
            },
            itens: itensReg.map(i => ({ descricao: i.descricao, ncm: i.ncm || "00000000", cfop: cf, unidade: i.unidade, quantidade: i.quantidade, valor_unitario: i.valor_unitario, cst_icms: cstRem || (fiscalUso?.cstDoCadastro ? fiscalUso.cst : undefined) })),
            natureza, inf_cpl: [fiscalUso?.infCpl, obs, nfOrigem ? `Ref. NF de compra ${nfOrigem.numero} — ${nfOrigem.emitente_nome ?? ""}` : "", motorista].filter(Boolean).join(" | ") || undefined,
            frete: tr.frete, transporte, tipo: "1",
        };
        if (espelho) { await mostrarEspelhoNfe(corpo, espelho); return; }
        if (acao === "painel") {
          // Número prévio (o próximo da série); o definitivo é reservado na transmissão
          let previa: { serie: string | null; numero: number | null } = { serie: null, numero: null };
          try {
            const rn = await fetch("/api/fiscal/numeracao-nfe", { method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ fazenda_id: em.fazenda_id, modulo_key: em.modulo, cpf_cnpj_hint: em.cpf, emit_ie_override: ie?.ie || undefined }) });
            if (rn.ok) previa = await rn.json();
          } catch { /* sem prévia: número provisório */ }
          const tela: RemessaTela = { tr, emitente_sel: emitenteSel, ie_id: ieSel, tipo_rem: tipoRem, cfop_manual: cfopManual, cfop_outro: cfopOutro, cst: cstRem };
          const linha = notaPendenteDaRemessa({
            fazenda_id: em.fazenda_id, numero: previa.numero != null ? String(previa.numero).padStart(6, "0") : "PREVIA", serie: previa.serie ?? "1",
            cfop: cf, natureza, destinatario: armazem.nome, cnpj_destinatario: armazem.cpf_cnpj, data: dataRem, observacao: obs || null,
            itens: itensReg, pendente: { corpo, registro: registroDe(em.fazenda_id), tela },
            destino: { ie: armazem.inscricao_est, endereco: armazem.logradouro, numero: armazem.numero, bairro: armazem.bairro, cidade: armazem.municipio,
              uf: armazem.estado, cep: armazem.cep, ibge: armazem.municipio_ibge },
          });
          if (editNota) {
            // Regrava a mesma nota, só se ainda estiver pendente e sem transmissão viva (pode ter sido transmitida em outra aba)
            if (await remessaTemTransmissaoAtiva(supabase, editNota.id)) throw new Error("A NF-e passou a ter uma transmissão em andamento na SEFAZ. Nada foi alterado: consulte a situação no Painel de Notas.");
            const { data: upd, error: eUpd } = await supabase.from("notas_fiscais").update(linha).eq("id", editNota.id).eq("status", "em_digitacao").is("chave_acesso", null).select("id");
            if (eUpd) throw new Error(`Não foi possível salvar a NF-e: ${eUpd.message}`);
            if (!upd?.length) throw new Error("A NF-e não está mais pendente (foi transmitida ou excluída). Nada foi alterado.");
            setModal(false); setEditNota(null);
            router.push("/fiscal");
            return;
          }
          const { error: eIns } = await supabase.from("notas_fiscais").insert(linha);
          if (eIns) throw new Error(`Não foi possível enviar a NF-e ao painel: ${eIns.message}`);
          setMsg(`✓ NF-e de remessa para ${armazem.nome} enviada ao Painel de Notas como pendente de transmissão. Confira o espelho e transmita em Documentos Fiscais → Painel de Notas; o estoque passa para "${depositos.find(d => d.id === depTerceiro)?.nome}" quando ela for autorizada.`);
          setModal(false);
          return;
        }
        const resp = await fetch("/api/fiscal/emitir-nfe", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(corpo),
        });
        const res = await resp.json() as { sucesso: boolean; chave?: string; numero?: string; serie?: string; protocolo?: string; xmlUrl?: string; cStat?: string; xMotivo?: string } & Record<string, string | undefined>;
        if (!res.sucesso || !res.chave) throw new Error(`SEFAZ [${res.cStat}]: ${res.xMotivo}`);
        nf = { numero: res.numero ?? "", serie: res.serie, chave: res.chave, protocolo: res.protocolo, xml_url: res.xmlUrl,
          emit: { emit_razao: res.emit_razao, emit_cnpj: res.emit_cnpj, emit_ie: res.emit_ie, emit_endereco: res.emit_endereco, emit_numero: res.emit_numero, emit_bairro: res.emit_bairro, emit_municipio: res.emit_municipio, emit_uf: res.emit_uf, emit_cep: res.emit_cep, emit_fone: res.emit_fone } };
      } else {
        const x = ext.xml ? lerXmlNfe(ext.xml) : null;
        nf = { numero: ext.numero.trim(), serie: ext.serie.trim() || undefined, chave: ext.chave.replace(/\D/g, "") || null, protocolo: x?.protocolo || null, xml: ext.xml || null, emit: x?.emit_dados };
      }
      const r = await fetch("/api/fiscal/remessas", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...registroDe(fazEmissao), nf }),
      });
      const j = await r.json() as { ok: boolean; error?: string };
      if (!j.ok) throw new Error(modo === "arato" ? `A NF-e ${nf.numero} foi autorizada, mas o registro da remessa falhou: ${j.error}. Avise o suporte antes de emitir de novo.` : j.error);
      setMsg(`✓ Remessa NF ${nf.numero} ${modo === "arato" ? "emitida" : "registrada"}: estoque transferido para ${depositos.find(d => d.id === depTerceiro)?.nome}.`);
      setModal(false);
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao salvar a remessa.");
    } finally {
      setSalvando(false);
    }
  }

  // Painel de Notas → "Editar" na remessa pendente
  useEffect(() => {
    const id = params.get("editar_nota");
    if (!id || loading || modal) return;
    void abrirEdicao(id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  // Botão "Emitir NF Remessa" da NF de entrada: abre já com a NF de origem
  useEffect(() => {
    const id = params.get("nf_entrada_id");
    if (!id || loading || modal) return;
    (async () => {
      const { data } = await supabase.from("nf_entradas").select("id, numero, emitente_nome, data_emissao, valor_total, produtor_id, fazenda_id").eq("id", id).maybeSingle();
      abrirNova();
      if (data) await escolherNfOrigem(data as NfOrigem);
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  const filtradas = remessas.filter(r => {
    if (filtroSt && r.status !== filtroSt) return false;
    // Busca: armazém, nº/chave da remessa, nº das NFs de retorno, produto e CFOP
    const norm = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const q = norm(busca.trim());
    if (!q) return true;
    const retornos = (r.retornos ?? []) as { numero?: string; chave?: string }[];
    const itensR = (r.itens_json ?? []) as { descricao?: string; nome?: string }[];
    return [r.destinatario_nome, r.nf_remessa_numero, r.nf_remessa_chave, r.nf_retorno_numero, r.cfop_remessa, r.natureza_remessa,
      ...retornos.flatMap(x => [x.numero, x.chave]), ...itensR.map(i => i.descricao ?? i.nome)].some(c => norm(c).includes(q));
  });
  const depsProprios = depositos.filter(d => !ehDepTerceiro(d));
  const depsTerceiros = depositos.filter(ehDepTerceiro);

  return (
    <>
      <TopNav />
      <main style={{ maxWidth: 1300, margin: "0 auto", padding: "28px 24px" }}>
        <OperationalHeading data-arato-page-heading="true" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18, flexWrap: "wrap", gap: 12 }}>
          <div>
            <h1 data-arato-h1="true" style={{ fontSize: 20, fontWeight: 700, color: "var(--text-1)", margin: 0 }}>Remessas</h1>
            <div style={{ fontSize: 12, color: "var(--text-3)", marginTop: 2 }}>Mercadoria ou máquina que sai e depois volta: armazém geral, depósito, conserto, empréstimo, comodato. O retorno recebido fica em Entradas → Retornos Recebidos.</div>
          </div>
          {aba === "mercadorias" && <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <OperationalButton data-arato-button="secondary" onClick={() => abrirNova("externa")} style={{ ...btnV, background: "var(--bg-card)", color: "#1A4870", border: "0.5px solid #1A4870" }}>Registrar remessa de outro sistema</OperationalButton>
            <OperationalButton data-arato-button="primary" onClick={() => abrirNova()} style={btnV}>+ Nova Remessa</OperationalButton>
          </div>}
        </OperationalHeading>

        <div style={{ display: "flex", gap: 4, borderBottom: "0.5px solid var(--border-table)", marginBottom: 16 }}>
          {([["mercadorias", "Mercadorias (armazém / depósito)"], ["maquinas", "Máquinas e equipamentos"]] as const).map(([k, t]) => (
            <button key={k} type="button" onClick={() => setAba(k)} style={{ background: "none", border: "none", borderBottom: aba === k ? "2px solid #1A4870" : "2px solid transparent", color: aba === k ? "#1A4870" : "var(--text-2)", fontWeight: aba === k ? 700 : 500, fontSize: 13, padding: "8px 14px", cursor: "pointer" }}>{t}</button>
          ))}
          {/* Remessa de grãos (armazém geral, entrega futura, venda à ordem) e retorno de armazém geral saem pela tela de venda da produção */}
          <Link href="/comercial/faturamento?modo=remessa" style={{ fontSize: 13, padding: "8px 14px", color: "var(--text-2)", fontWeight: 500, textDecoration: "none" }}>Grãos (armazém geral, entrega futura, venda à ordem) →</Link>
        </div>

        {aba === "maquinas" ? <RemessasMaquinas retornoId={params.get("retorno_maquina")} /> : <>

        {msg && <div style={{ marginBottom: 12, padding: 10, background: "#E8F5E9", color: "#1A6B3C", borderRadius: 8, fontSize: 13 }}>{msg}</div>}

        <OperationalFilters data-arato-filters="true" style={{ display: "flex", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
          <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar por armazém, nº, chave, produto ou NF de retorno…" style={{ ...inp, maxWidth: 320 }} />
          <SelectField value={filtroSt} onChange={e => setFiltroSt(e.target.value)} style={{ ...inp, maxWidth: 200 }}>
            <option value="">Todos os status</option>
            <option value="emitida">Aguardando retorno</option>
            <option value="retornada">Retornada</option>
            <option value="cancelada">Cancelada</option>
          </SelectField>
        </OperationalFilters>

        <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 980 }}>
            <thead><tr>{["NF remessa", "Data", "Armazém", "CFOP", "Emissão", "Remetido", "Já voltou", "Falta voltar", "Status", ""].map(h => <th key={h} style={{ ...th, textAlign: ["Remetido", "Já voltou", "Falta voltar"].includes(h) ? "right" : "left" }}>{h}</th>)}</tr></thead>
            <tbody>
              {loading && <tr><td colSpan={10} style={{ ...td, textAlign: "center", padding: 20, color: "var(--text-3)" }}>Carregando…</td></tr>}
              {!loading && filtradas.length === 0 && <tr><td colSpan={10} style={{ ...td, textAlign: "center", padding: 20, color: "var(--text-3)" }}>Nenhuma remessa.</td></tr>}
              {filtradas.map(r => {
                const sb = STATUS_BADGE[r.status] ?? STATUS_BADGE.emitida;
                const falta = Math.max(0, valorRemetido(r) - Number(r.valor_retornado ?? 0));
                const aberta = expandidas.has(r.id);
                const itensR = (Array.isArray(r.itens_json) ? r.itens_json : []) as { descricao?: string; descricao_produto?: string; nome?: string; quantidade?: number; unidade?: string; unidade_nf?: string; valor_total?: number }[];
                const nfo = r.nf_entrada_id ? nfOrigemInfo[r.nf_entrada_id] : null;
                const vol = volumes(r);
                const fRet = fracaoRetornada(r);
                const subVol: React.CSSProperties = { fontSize: 10, color: "var(--text-3)", fontWeight: 400 };
                return (
                  <Fragment key={r.id}>
                  <tr style={{ background: aberta ? "#F4F6FA" : undefined }}>
                    <td style={{ ...td, fontWeight: 600, whiteSpace: "nowrap" }}>
                      <button type="button" onClick={() => alternarRemessa(r)} title={aberta ? "Fechar" : "Ver as NFs ligadas a esta remessa"} aria-expanded={aberta}
                        style={{ background: "none", border: "none", cursor: "pointer", color: "#1A4870", fontSize: 11, padding: "0 6px 0 0" }}>{aberta ? "▼" : "▶"}</button>
                      {r.nf_remessa_numero ?? "—"}
                    </td>
                    <td style={td}>{fmtData(r.nf_remessa_data)}</td>
                    <td style={td}>{r.destinatario_nome}</td>
                    <td style={td}>{r.cfop_remessa}</td>
                    <td style={td}>{r.emissao === "externa" ? "Fora do Arato" : r.emissao === "arato" ? "Arato" : "—"}{r.estoque_transferido ? "" : <div style={{ fontSize: 10, color: "var(--text-3)" }}>estoque baixado (antiga)</div>}</td>
                    <td style={{ ...td, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmtBRL(valorRemetido(r))}{vol.remetido && <div style={subVol}>{vol.remetido}</div>}</td>
                    <td style={{ ...td, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmtBRL(r.status === "retornada" && !r.valor_retornado ? valorRemetido(r) : r.valor_retornado ?? 0)}{vol.voltou && <div style={subVol}>{vol.voltou}</div>}</td>
                    <td style={{ ...td, textAlign: "right", fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>{r.status === "retornada" ? fmtBRL(0) : fmtBRL(falta)}{vol.falta && <div style={subVol}>{vol.falta}</div>}</td>
                    <td style={td}><span style={{ fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 8, background: sb.bg, color: sb.cl }}>{sb.label}</span></td>
                    <td style={{ ...td, textAlign: "right", whiteSpace: "nowrap" }}>
                      {r.nf_remessa_chave && <a href={`/api/fiscal/danfe?chave=${r.nf_remessa_chave}&fazenda_id=${r.fazenda_id}`} target="_blank" rel="noreferrer" style={{ fontSize: 11, color: "#1A4870", fontWeight: 600, marginRight: 10 }}>🖨 DANFE</a>}
                      {r.status === "emitida" && <Link href="/fiscal/retornos" style={{ fontSize: 11, color: "#1A6B3C", fontWeight: 600 }}>Retorno →</Link>}
                      {r.status === "emitida" && !Number(r.valor_retornado ?? 0) && !(r.retornos ?? []).length && (
                        <button type="button" onClick={e => { e.stopPropagation(); excluirRemessa(r); }}
                          style={{ marginLeft: 10, fontSize: 11, color: "#791F1F", fontWeight: 600, background: "none", border: "none", cursor: "pointer", padding: 0 }}>Excluir</button>
                      )}
                    </td>
                  </tr>
                  {aberta && (
                    <tr>
                      <td colSpan={10} style={{ padding: "10px 16px 14px 34px", background: "#F4F6FA", borderBottom: "0.5px solid var(--border-table)" }}>
                        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.2fr)", gap: 16 }}>
                          <div>
                            <div style={{ fontSize: 11, fontWeight: 700, color: "#0B2D50", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 6 }}>NF de compra de origem</div>
                            {r.nf_entrada_id
                              ? (nfo === undefined ? <div style={{ fontSize: 12, color: "var(--text-3)" }}>Carregando…</div>
                                : nfo ? <div style={{ fontSize: 12 }}>NF {nfo.numero} · {nfo.emitente_nome} · {fmtData(nfo.data_emissao)} · {fmtBRL(nfo.valor_total)}</div>
                                : <div style={{ fontSize: 12, color: "var(--text-3)" }}>NF de origem não encontrada.</div>)
                              : <div style={{ fontSize: 12, color: "var(--text-3)" }}>{r.nf_compra_chave ? `Chave ${r.nf_compra_chave}` : "Sem NF de compra ligada."}</div>}
                            <div style={{ fontSize: 11, fontWeight: 700, color: "#0B2D50", textTransform: "uppercase", letterSpacing: "0.04em", margin: "12px 0 6px" }}>Itens remetidos</div>
                            {itensR.length === 0 ? <div style={{ fontSize: 12, color: "var(--text-3)" }}>Sem itens registrados.</div> : (
                              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                                <thead><tr>{["Produto", "Remetido", "Já voltou", "Falta voltar", "Valor"].map((h, k) => <th key={h} style={{ padding: "2px 0 4px", paddingRight: k && k < 4 ? 8 : 0, textAlign: k ? "right" : "left", fontSize: 10, color: "var(--text-3)", fontWeight: 600 }}>{h}</th>)}</tr></thead>
                                <tbody>
                                  {itensR.map((it, k) => {
                                    const q = Number(it.quantidade ?? 0), u = it.unidade ?? it.unidade_nf ?? "";
                                    const fq = (n: number) => `${(Math.round(n * 1000) / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${u}`;
                                    return (
                                    <tr key={k}>
                                      <td style={{ padding: "3px 0", color: "var(--text-1)" }}>{it.descricao ?? it.descricao_produto ?? it.nome ?? "—"}</td>
                                      <td style={{ padding: "3px 8px", textAlign: "right", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{fq(q)}</td>
                                      <td style={{ padding: "3px 8px", textAlign: "right", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{fq(q * fRet)}</td>
                                      <td style={{ padding: "3px 8px", textAlign: "right", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>{fq(q * (1 - fRet))}</td>
                                      <td style={{ padding: "3px 0", textAlign: "right", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{fmtBRL(it.valor_total)}</td>
                                    </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            )}
                          </div>
                          <div>
                            <div style={{ fontSize: 11, fontWeight: 700, color: "#0B2D50", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 6 }}>NFs de retorno ligadas ({(r.retornos ?? []).length})</div>
                            {(r.retornos ?? []).length === 0
                              ? <div style={{ fontSize: 12, color: "var(--text-3)" }}>{r.status === "retornada" && r.nf_retorno_numero ? `NF ${r.nf_retorno_numero} (${fmtData(r.nf_retorno_data)})` : "Nenhum retorno ainda."}</div>
                              : (
                              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                                <thead><tr>{["NF", "Data", "Emitente", "Valor"].map(h => <th key={h} style={{ textAlign: h === "Valor" ? "right" : "left", fontSize: 10, color: "var(--text-3)", fontWeight: 600, padding: "2px 0" }}>{h}</th>)}</tr></thead>
                                <tbody>
                                  {(r.retornos ?? []).map((x, k) => (
                                    <tr key={k}>
                                      <td style={{ padding: "3px 0", fontWeight: 600 }}>
                                        {x.chave ? <a href={`/api/fiscal/danfe?chave=${x.chave}&fazenda_id=${r.fazenda_id}`} target="_blank" rel="noreferrer" style={{ color: "#1A4870" }} title="Abrir DANFE">{x.numero}</a> : x.numero}
                                      </td>
                                      <td style={{ padding: "3px 6px" }}>{fmtData(x.data)}</td>
                                      <td style={{ padding: "3px 6px", color: "var(--text-2)" }}>{x.emitente ?? "—"}</td>
                                      <td style={{ padding: "3px 0", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmtBRL(x.valor)}</td>
                                    </tr>
                                  ))}
                                  <tr><td colSpan={3} style={{ padding: "4px 0", fontWeight: 600, borderTop: "0.5px solid var(--border-table)" }}>Total retornado</td>
                                    <td style={{ padding: "4px 0", textAlign: "right", fontWeight: 600, borderTop: "0.5px solid var(--border-table)", fontVariantNumeric: "tabular-nums" }}>{fmtBRL((r.retornos ?? []).reduce((t, x) => t + Number(x.valor ?? 0), 0))}</td></tr>
                                </tbody>
                              </table>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        </>}
      </main>

      {modal && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2000 }}>
          <EditorNfe
            titulo={
              editNota
                ? `NF-e de remessa — Rascunho${editNota.numero && editNota.numero !== "PREVIA" ? ` (prévia nº ${editNota.numero})` : ""}`
                : "NF-e de remessa"
            }
            subtitulo={
              modo === "externa"
                ? "Registro de nota emitida em outro sistema"
                : armazem
                  ? `Destinatário: ${armazem.nome}`
                  : "Preencha os dados da nota"
            }
            aba={abaEmissao}
            onAba={setAbaEmissao}
            onFechar={() => setModal(false)}
            onVoltar={() => setAbaEmissao("origem")}
            ocupado={salvando}
            total={fmtBRL(totalItens)}
            erro={erro}
            onEspelho={
              modo === "arato" ? () => comJanelaEspelho((j) => salvar(j)) : undefined
            }
            onSalvar={modo === "arato" ? () => void salvar("painel") : undefined}
            onEmitir={
              modo === "arato" && !editNota ? () => void salvar("agora") : undefined
            }
            onRegistrarExterno={modo === "externa" ? () => void salvar() : undefined}
          >
            {abaEmissao === "emitente" && (
              <SecaoNfe
                titulo="Emitente"
                descricao="Confira o titular, a inscrição estadual e o estabelecimento da nota."
              >
                <div className="nfe-editor-fields">
                  {modo === "arato" && (
                    <div>
                      <label style={lbl}>Emitente da NF</label>
                      <select
                        value={emitenteSel}
                        onChange={(e) => setEmitenteSel(e.target.value)}
                        style={inp}
                      >
                        <option value="">
                          {dados.emitentes.length === 1
                            ? dados.emitentes[0].nome
                            : "Automático (dono da NF de origem)"}
                        </option>
                        {dados.emitentes.length > 1 &&
                          dados.emitentes.map((e) => (
                            <option
                              key={`${e.modulo}|${e.fazenda_id}`}
                              value={`${e.modulo}|${e.fazenda_id}`}
                            >
                              {e.nome} — {e.cpf}
                              {e.ie ? ` · IE ${e.ie}` : ""}
                            </option>
                          ))}
                      </select>
                    </div>
                  )}
                  {modo === "arato" && (
                    <>
                      <div>
                        {iesRemessa.length === 1 && iesRemessa[0].serie && (
                          <div>
                            <label style={lbl}>IE emitente (estabelecimento)</label>
                            <input style={inp} readOnly value={`IE ${iesRemessa[0].ie} · série ${iesRemessa[0].serie}`} />
                          </div>
                        )}
                        <SeletorIE
                          ies={iesRemessa}
                          value={ieSel}
                          onChange={setIeSel}
                          inp={inp}
                          lbl={lbl}
                        />
                        {ieRefNf && !ieDaReferencia && (
                          <div style={{ marginTop: 4, fontSize: 11, color: "#7A4800" }}>
                            A NF de referência foi emitida para a IE {ieRefNf}, que não
                            está entre as IEs ativas cadastradas do emitente. Confira a
                            IE.
                          </div>
                        )}
                        {ieRefNf && ieDaReferencia && ieSel !== ieDaReferencia.id && (
                          <div style={{ marginTop: 4, fontSize: 11, color: "#7A4800" }}>
                            A NF de referência foi emitida para a IE {ieDaReferencia.ie}
                            ; a IE escolhida é outra.
                          </div>
                        )}
                      </div>
                    </>
                  )}{" "}
                  <div>
                    <label style={lbl}>Data da remessa</label>
                    <input
                      type="date"
                      value={dataRem}
                      onChange={(e) => setDataRem(e.target.value)}
                      style={inp}
                    />
                  </div>
                </div>
                {modo === "externa" && (
                  <p className="nfe-editor-note">
                    Os dados fiscais do emitente são os da nota já emitida. Informe o
                    número, a série e a chave em Origem da operação.
                  </p>
                )}
              </SecaoNfe>
            )}
            {abaEmissao === "destinatario" && (
              <SecaoNfe
                titulo="Destinatário"
                descricao="Selecione o armazém e confira seu cadastro."
              >
                <div className="nfe-editor-fields">
                  <div>
                    <label style={lbl}>Armazém (destinatário) *</label>
                    <SelectBusca
                      value={armazemId}
                      onChange={escolherArmazem}
                      placeholder="— selecionar —"
                      options={pessoas.map((p) => ({
                        value: p.id,
                        label: `${p.nome}${p.cpf_cnpj ? " · " + p.cpf_cnpj : ""}`,
                      }))}
                    />
                    {armazemSemIe && modo === "arato" && (
                      <div
                        style={{
                          marginTop: 6,
                          padding: "6px 10px",
                          background: "#FBF3E0",
                          border: "0.5px solid #C9921B",
                          borderRadius: 8,
                          fontSize: 11,
                          color: "#7A4800",
                        }}
                      >
                        Cadastro do armazém sem Inscrição Estadual: a NF-e sairia sem a
                        IE do destinatário.{" "}
                        <button
                          type="button"
                          onClick={buscarIeArmazem}
                          disabled={buscandoIe}
                          style={{
                            border: "none",
                            background: "none",
                            color: "#1A4870",
                            fontWeight: 700,
                            cursor: "pointer",
                            padding: 0,
                            fontSize: 11,
                            textDecoration: "underline",
                          }}
                        >
                          {buscandoIe ? "Consultando SEFAZ…" : "Buscar IE na SEFAZ"}
                        </button>
                      </div>
                    )}
                  </div>
                  {armazem && (
                    <>
                      <div>
                        <label style={lbl}>CPF/CNPJ</label>
                        <input style={inp} value={armazem.cpf_cnpj ?? ""} readOnly />
                      </div>
                      <div>
                        <label style={lbl}>Inscrição estadual</label>
                        <input
                          style={inp}
                          value={armazem.inscricao_est ?? ""}
                          readOnly
                        />
                      </div>
                      <div className="nfe-editor-wide">
                        <label style={lbl}>Endereço do cadastro</label>
                        <input
                          style={inp}
                          value={[
                            armazem.logradouro,
                            armazem.numero,
                            armazem.bairro,
                            armazem.municipio,
                            armazem.estado,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                          readOnly
                        />
                      </div>
                    </>
                  )}
                </div>
              </SecaoNfe>
            )}
            {abaEmissao === "itens" && (
              <>
                <SecaoNfe titulo="Operação e tributos">
                  <div className="nfe-editor-fields">
                    <div>
                      <label style={lbl}>Operação da remessa *</label>
                      <select
                        value={tipoRem}
                        onChange={(e) => escolherTipoRem(e.target.value)}
                        style={inp}
                      >
                        {OPERACOES_REMESSA.map((o) => (
                          <option key={o.chave} value={o.chave}>
                            {o.nome} — {o.interno}/{o.externo}
                          </option>
                        ))}
                        <option value="outro">Outro CFOP (digitar)</option>
                      </select>
                      {tipoRem === "outro" && (
                        <input
                          value={cfopOutro}
                          onChange={(e) =>
                            setCfopOutro(e.target.value.replace(/\D/g, "").slice(0, 4))
                          }
                          placeholder="CFOP, ex.: 5949"
                          style={{ ...inp, marginTop: 6 }}
                        />
                      )}
                    </div>
                    <div>
                      <label style={lbl}>Natureza da operação</label>
                      <input
                        value={natureza}
                        onChange={(e) => setNatureza(e.target.value)}
                        style={inp}
                      />
                    </div>
                  </div>
                  {modo === "arato" && (
                    <>
                      <div className="nfe-editor-fields">
                        <div>
                          <label style={lbl}>CFOP</label>
                          <select
                            value={cfopManual || cfopSugerido}
                            style={inp}
                            onChange={(e) => {
                              const v = e.target.value;
                              setCfopManual(v === cfopSugerido ? "" : v);
                              const natureza = opcoesCfop.find(
                                (o) => o.cfop === v,
                              )?.natureza;
                              if (v === cfopSugerido && opRem)
                                setNatureza(opRem.natureza);
                              else if (natureza) setNatureza(natureza);
                            }}
                          >
                            {!cfopSugerido && !cfopManual && (
                              <option value="">Selecionar…</option>
                            )}
                            {opcoesCfop.map((o) => (
                              <option key={o.cfop} value={o.cfop}>
                                {o.cfop} — {o.nome}
                                {o.cfop === cfopSugerido ? " (sugerido)" : ""}
                              </option>
                            ))}
                          </select>
                          <div
                            style={{
                              fontSize: 11,
                              color: "var(--text-3)",
                              marginTop: 4,
                            }}
                          >
                            {cfopManual
                              ? "CST e texto legal da Operação Fiscal escolhida"
                              : "Operações Fiscais da fazenda (Fiscal → Operações Fiscais)"}
                          </div>
                        </div>
                        <div>
                          <label style={lbl}>CST do ICMS</label>
                          <select
                            value={cstRem}
                            onChange={(e) => setCstRem(e.target.value)}
                            style={inp}
                          >
                            <option value="">
                              Automático —{" "}
                              {fiscalUso ? fiscalUso.cst : cstExibicaoPorCfop(cfop)}
                            </option>
                            <option value="40">040 — Isenta</option>
                            <option value="41">041 — Não tributada</option>
                            <option value="50">
                              050 — Suspensão (industrialização, conserto…)
                            </option>
                            <option value="51">051 — Diferimento</option>
                          </select>
                        </div>
                      </div>
                    </>
                  )}
                  {cfop && (
                    <div
                      style={{
                        display: "flex",
                        gap: 14,
                        flexWrap: "wrap",
                        alignItems: "center",
                        padding: "8px 12px",
                        background: "#F4F6FA",
                        border: "0.5px solid var(--border-table)",
                        borderRadius: 8,
                        fontSize: 12,
                        color: "var(--text-2)",
                      }}
                    >
                      <span>
                        <strong style={{ color: "#0B2D50" }}>CFOP {cfop}</strong>
                        {fiscalUso
                          ? fiscalUso.ufIndefinida
                            ? " · interno (informe a UF do destinatário para conferir)"
                            : fiscalUso.interestadual
                              ? " · interestadual"
                              : " · dentro do estado"
                          : ""}
                      </span>
                      <span>
                        CST ICMS{" "}
                        <strong>
                          {cstRem ||
                            (fiscalUso ? fiscalUso.cst : cstExibicaoPorCfop(cfop))}
                        </strong>
                        {cstRem
                          ? " (escolhido à mão)"
                          : fiscalUso?.cstDoCadastro
                            ? ` (Operação Fiscal "${fiscalUso.operacaoFiscal}")`
                            : " (regra do CFOP)"}
                      </span>
                      {fiscalUso?.infCpl && (
                        <span title={fiscalUso.infCpl}>
                          Texto legal:{" "}
                          {fiscalUso.infCpl.length > 70
                            ? fiscalUso.infCpl.slice(0, 70) + "…"
                            : fiscalUso.infCpl}
                        </span>
                      )}
                      {fiscalUso && !fiscalUso.operacaoFiscal && (
                        <span style={{ color: "#7A5500" }}>
                          Sem Operação Fiscal com este CFOP no cadastro: CST pela regra,
                          sem texto legal. Cadastre em Fiscal → Operações Fiscais.
                        </span>
                      )}
                    </div>
                  )}
                </SecaoNfe>
                <SecaoNfe
                  titulo="Itens da nota"
                  descricao="Mantenha o produto e a unidade vinculados ao estoque da remessa."
                >
                  <div>
                    <label style={lbl}>
                      Itens (no cadastro e na unidade do estoque)
                    </label>
                    <div className="nfe-editor-grid">
                      <table
                        style={{
                          width: "100%",
                          borderCollapse: "collapse",
                          minWidth: 760,
                        }}
                      >
                        <thead>
                          <tr>
                            {[
                              ...(modo === "externa" ? ["Item da NF"] : []),
                              "Produto do cadastro",
                              "NCM",
                              "Un.",
                              "Quantidade",
                              "Valor unit.",
                              "Total",
                              "",
                            ].map((h) => (
                              <th key={h} style={th}>
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {itens.map((i) => (
                            <tr key={i.key}>
                              {modo === "externa" && (
                                <td style={{ ...td, minWidth: 200 }}>
                                  <input
                                    value={i.descricao_nf ?? ""}
                                    onChange={(e) => setItem(i.key, { descricao_nf: e.target.value })}
                                    placeholder="Descrição na NF"
                                    style={inp}
                                  />
                                  {i.unidade_xml && <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 2 }}>Un. na NF: {i.unidade_xml}</div>}
                                </td>
                              )}
                              <td style={{ ...td, minWidth: 260 }}>
                                <SelectBusca
                                  value={i.insumo_id}
                                  onChange={(v) => escolherInsumo(i.key, v)}
                                  placeholder={modo === "externa" ? "Associar ao cadastro…" : "Escolha o produto do cadastro…"}
                                  options={insumos.map((s) => ({
                                    value: s.id,
                                    label: `${s.nome} (${s.unidade})`,
                                  }))}
                                />
                              </td>
                              <td style={td}>
                                <input
                                  value={i.ncm}
                                  onChange={(e) =>
                                    setItem(i.key, {
                                      ncm: e.target.value
                                        .replace(/\D/g, "")
                                        .slice(0, 8),
                                    })
                                  }
                                  style={{ ...inp, width: 100 }}
                                />
                              </td>
                              <td style={td}>
                                {i.unidade || "—"}
                                {i.insumo_id &&
                                  i.unidade_xml &&
                                  i.unidade_xml.toLowerCase() !==
                                    i.unidade.toLowerCase() && (
                                    <div
                                      style={{ fontSize: 10, color: "var(--text-3)" }}
                                      title="Unidade escrita no XML da remessa. A quantidade entra no estoque na unidade do cadastro — confira se precisa converter."
                                    >
                                      XML: {i.unidade_xml}
                                    </div>
                                  )}
                              </td>
                              <td style={td}>
                                <input
                                  value={i.quantidade}
                                  onChange={(e) =>
                                    setItem(i.key, { quantidade: e.target.value })
                                  }
                                  style={{ ...inp, width: 110 }}
                                />
                              </td>
                              <td style={td}>
                                <input
                                  value={i.valor_unitario}
                                  onChange={(e) =>
                                    setItem(i.key, { valor_unitario: e.target.value })
                                  }
                                  style={{ ...inp, width: 110 }}
                                />
                              </td>
                              <td
                                style={{
                                  ...td,
                                  textAlign: "right",
                                  fontVariantNumeric: "tabular-nums",
                                }}
                              >
                                {fmtBRL(numBR(i.quantidade) * numBR(i.valor_unitario))}
                              </td>
                              <td style={td}>
                                {itens.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setItens((p) => p.filter((x) => x.key !== i.key))
                                    }
                                    style={{
                                      background: "none",
                                      border: "none",
                                      color: "#B91C1C",
                                      cursor: "pointer",
                                    }}
                                  >
                                    ×
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        marginTop: 6,
                        fontSize: 12,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setItens((p) => [...p, novoItem()])}
                        style={{
                          background: "none",
                          border: "none",
                          color: "#1A4870",
                          cursor: "pointer",
                          fontSize: 12,
                          padding: 0,
                        }}
                      >
                        + item
                      </button>
                      <strong>Total {fmtBRL(totalItens)}</strong>
                    </div>
                  </div>
                </SecaoNfe>
              </>
            )}
            {abaEmissao === "transporte" && (
              <SecaoNfe titulo="Transporte">
                {modo === "arato" ? (
                  <BlocoTransporte d={dados} t={tr} set={setTr} inp={inp} lbl={lbl} />
                ) : (
                  <p className="nfe-editor-note">
                    O transporte permanece conforme a NF-e emitida em outro sistema.
                  </p>
                )}
              </SecaoNfe>
            )}
            {abaEmissao === "referencias" && (
              <SecaoNfe titulo="Referências e observações">
                {nfOrigem && (
                  <p className="nfe-editor-note">
                    NF de entrada {nfOrigem.numero} · {nfOrigem.emitente_nome ?? ""}.
                    Para trocar o documento, abra Origem da operação.
                  </p>
                )}
                <div>
                  <label style={lbl}>Observação / informações complementares</label>
                  <textarea
                    rows={4}
                    value={obs}
                    onChange={(e) => setObs(e.target.value)}
                    style={inp}
                  />
                </div>
              </SecaoNfe>
            )}
            {abaEmissao === "origem" && (
              <>
                <SecaoNfe
                  titulo="Origem da operação"
                  descricao={modo === "externa" ? "Dados da NF de remessa emitida em outro sistema. O XML, se tiver, preenche itens e armazém." : "Nota emitida pelo Arato."}
                >
                  {modo === "externa" && (
                    <div className="nfe-editor-fields">
                      <div>
                        <label style={lbl}>Número *</label>
                        <input
                          value={ext.numero}
                          onChange={(e) =>
                            setExt((p) => ({ ...p, numero: e.target.value }))
                          }
                          style={inp}
                        />
                      </div>
                      <div>
                        <label style={lbl}>Série</label>
                        <input
                          value={ext.serie}
                          onChange={(e) =>
                            setExt((p) => ({ ...p, serie: e.target.value }))
                          }
                          style={inp}
                        />
                      </div>
                      <div>
                        <label style={lbl}>Chave de acesso</label>
                        <input
                          value={ext.chave}
                          onChange={(e) =>
                            setExt((p) => ({ ...p, chave: e.target.value }))
                          }
                          style={inp}
                        />
                      </div>
                      <div>
                        <label style={lbl}>XML (opcional)</label>
                        <input
                          type="file"
                          accept=".xml"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (f) lerXmlExterno(await f.text());
                          }}
                          style={{ fontSize: 11 }}
                        />
                      </div>
                    </div>
                  )}
                  <div className="nfe-editor-fields">
                    <div>
                      <label style={lbl}>
                        NF de entrada de origem (opcional — traz os itens)
                      </label>
                      {nfOrigem ? (
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            padding: "7px 10px",
                            border: "0.5px solid #1A4870",
                            borderRadius: 8,
                            background: "#D5E8F5",
                            fontSize: 12,
                          }}
                        >
                          <span>
                            <strong>NF {nfOrigem.numero}</strong> ·{" "}
                            {nfOrigem.emitente_nome ?? "—"} ·{" "}
                            {fmtData(nfOrigem.data_emissao)} ·{" "}
                            {fmtBRL(nfOrigem.valor_total)}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setNfOrigem(null);
                              setIeRefNf("");
                            }}
                            style={{
                              background: "none",
                              border: "none",
                              color: "#1A4870",
                              cursor: "pointer",
                              fontSize: 12,
                              textDecoration: "underline",
                            }}
                          >
                            trocar
                          </button>
                        </div>
                      ) : (
                        <>
                          <input
                            value={buscaNf}
                            onChange={(e) => buscarNfsOrigem(e.target.value)}
                            style={inp}
                            placeholder="Nº da NF ou fornecedor"
                          />
                          {nfsOrigem.length > 0 && (
                            <div
                              style={{
                                border: "0.5px solid var(--border-table)",
                                borderRadius: 8,
                                marginTop: 4,
                                maxHeight: 160,
                                overflowY: "auto",
                              }}
                            >
                              {nfsOrigem.map((n) => (
                                <button
                                  key={n.id}
                                  type="button"
                                  onClick={() => escolherNfOrigem(n)}
                                  style={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    width: "100%",
                                    padding: "6px 10px",
                                    background: "none",
                                    border: "none",
                                    borderBottom: "0.5px solid var(--border-table)",
                                    cursor: "pointer",
                                    fontSize: 12,
                                    color: "var(--text-1)",
                                    textAlign: "left",
                                  }}
                                >
                                  <span>
                                    NF {n.numero} · {n.emitente_nome ?? "—"} ·{" "}
                                    {fmtData(n.data_emissao)}
                                  </span>
                                  <span>{fmtBRL(n.valor_total)}</span>
                                </button>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </SecaoNfe>
                <SecaoNfe
                  titulo="Depósitos da remessa"
                  descricao="O estoque é transferido somente após a autorização da NF-e, ou ao registrar uma nota externa já emitida."
                >
                  <div className="nfe-editor-fields">
                    <div>
                      <label style={lbl}>Depósito de origem *</label>
                      <select
                        value={depOrigem}
                        onChange={(e) => setDepOrigem(e.target.value)}
                        style={inp}
                      >
                        <option value="">Selecionar…</option>
                        {depsProprios.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.nome}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={lbl}>Depósito do armazém *</label>
                      <select
                        value={depTerceiro}
                        onChange={(e) => setDepTerceiro(e.target.value)}
                        style={inp}
                      >
                        <option value="">Selecionar…</option>
                        {depsTerceiros.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.nome}
                          </option>
                        ))}
                      </select>
                      {armazem && !depTerceiro && (
                        <button
                          type="button"
                          onClick={criarDepositoArmazem}
                          style={{
                            marginTop: 4,
                            background: "none",
                            border: "none",
                            color: "#1A4870",
                            cursor: "pointer",
                            fontSize: 11,
                            textDecoration: "underline",
                            padding: 0,
                          }}
                        >
                          + criar depósito &quot;Armazém {armazem.nome}&quot;
                        </button>
                      )}
                    </div>
                  </div>
                </SecaoNfe>
              </>
            )}
          </EditorNfe>
        </div>
      )}
    </>
  );
}

export default function RemessasPage() {
  return <Suspense fallback={null}><RemessasConteudo /></Suspense>;
}
