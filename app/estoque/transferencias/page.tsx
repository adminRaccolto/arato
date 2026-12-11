"use client";
import { hojeLocal } from "../../../lib/data-local";
import { OperationalButton, OperationalGrid, OperationalHeading } from "../../../components/OperationalUI";
import SelectField from "../../../components/SelectField";
import InputData from "../../../components/InputData";
import CampoMotorista from "../../../components/transporte/CampoMotorista";
import { confirmarAcao } from "../../../components/ConfirmarAcao";
import { useState, useEffect, useCallback } from "react";
import { useAuth } from "../../../components/AuthProvider";
import TopNav from "../../../components/TopNav";
import SelectBusca from "../../../components/SelectBusca";
import { supabase } from "../../../lib/supabase";
import type { Fazenda, Deposito, Insumo, TransferenciaEstoque, TransferenciaEstoqueItem, Produtor, ProdutorIE } from "../../../lib/supabase";
import { saldoPorLote, listarProdutoresDaConta, listarIEsDoProdutor, insumoAtivo } from "../../../lib/db";

// ─── Tipos locais ─────────────────────────────────────────────────────────────

interface TransferenciaComItens extends TransferenciaEstoque {
  itens?: TransferenciaEstoqueItem[];
  fazenda_origem_nome?: string;
  fazenda_destino_nome?: string;
  deposito_origem_nome?: string;
  deposito_destino_nome?: string;
}

interface ItemForm {
  insumo_id: string;
  quantidade: string;
  unidade_medida: string;
  custo_unitario: string;
  variedade: string;
  lote_semente: string;
  /** Fazenda dona do estoque no depósito de origem (quando o depósito guarda produto de mais de uma fazenda) */
  fazenda_estoque_id?: string;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

const fmtBRL = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmtData = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("pt-BR");
const hoje = () => hojeLocal();

// CFOPs comuns para transferência de insumos (sufixo = últimos 3 dígitos)
const CFOP_OPCOES: { sufixo: string; label: string }[] = [
  { sufixo: "152", label: "5152/6152 — Mercadoria adquirida de terceiros (sem ST)" },
  { sufixo: "151", label: "5151/6151 — Produção do próprio estabelecimento (sem ST)" },
  { sufixo: "409", label: "5409/6409 — Produção própria com substituição tributária (ST)" },
  { sufixo: "410", label: "5410/6410 — Mercadoria de terceiros com substituição tributária (ST)" },
  { sufixo: "949", label: "5949/6949 — Outra saída de mercadoria" },
];

function prefixoCfop(estadoOrigem?: string, estadoDestino?: string): "5" | "6" {
  if (!estadoOrigem || !estadoDestino) return "5";
  return estadoOrigem === estadoDestino ? "5" : "6";
}

// ─── Estilos ─────────────────────────────────────────────────────────────────

const card: React.CSSProperties = {
  background: "#fff", border: "0.5px solid #DDE2EE", borderRadius: 12, padding: "20px 24px",
};

const th: React.CSSProperties = {
  padding: "9px 12px", textAlign: "left", fontSize: 11, fontWeight: 700,
  color: "#555", background: "#F4F6FA", borderBottom: "0.5px solid #DDE2EE", whiteSpace: "nowrap",
};

const td: React.CSSProperties = {
  padding: "9px 12px", fontSize: 13, color: "#1a1a1a", borderBottom: "0.5px solid #EEF0F5", verticalAlign: "middle",
};

const btn = (bg: string, color = "#fff"): React.CSSProperties => ({
  padding: "7px 16px", background: bg, color, border: "none", borderRadius: 7,
  fontWeight: 600, cursor: "pointer", fontSize: 12, whiteSpace: "nowrap",
});

const inp: React.CSSProperties = {
  width: "100%", padding: "8px 10px", border: "0.5px solid #DDE2EE", borderRadius: 8,
  fontSize: 13, color: "#1a1a1a", background: "#fff", outline: "none", boxSizing: "border-box",
};

const lbl: React.CSSProperties = {
  fontSize: 11, color: "#555", fontWeight: 600, display: "block", marginBottom: 4,
};

const STATUS_LABEL: Record<string, { txt: string; bg: string; cor: string }> = {
  solicitada:          { txt: "Solicitada (App)",  bg: "#FBF3E0", cor: "#C9921B" },
  rascunho:            { txt: "Rascunho",           bg: "#F4F6FA", cor: "#555"    },
  emitida:             { txt: "NF Emitida",         bg: "#F2F2F2", cor: "#111111" },
  entrada_confirmada:  { txt: "Entrada Confirmada", bg: "#F0FDF4", cor: "#16A34A" },
  cancelada:           { txt: "Cancelada",          bg: "#FFF1F1", cor: "#E24B4A" },
};

// ─── Componente ───────────────────────────────────────────────────────────────

// Custo do item na transferência: custo médio; sem ele, o valor do cadastro (o mesmo que as operações usam na baixa).
// Item criado em Cadastros com saldo inicial não tem custo médio até a 1ª NF, e a semente vinha a R$ 0,00 (aula 11/12/2026).
function custoDoItem(ins?: { custo_medio?: number | null; valor_unitario?: number | null } | null): number {
  return Number(ins?.custo_medio) || Number(ins?.valor_unitario) || 0;
}

export default function TransferenciasEstoquePage() {
  const { fazendaId, contaId } = useAuth();

  // ── Dados ─────────────────────────────────────────────────────────────────
  const [transferencias, setTransferencias] = useState<TransferenciaComItens[]>([]);
  const [todasFazendas, setTodasFazendas] = useState<Fazenda[]>([]);
  const [depositosPorFazenda, setDepositosPorFazenda] = useState<Record<string, Deposito[]>>({});
  const [insumosPorFazenda, setInsumosPorFazenda] = useState<Record<string, Insumo[]>>({});
  const [carregando, setCarregando] = useState(false);

  // ── Cadastros de transporte ────────────────────────────────────────────────
  // TrRow unifica registros da tabela transportadoras + empresas com finalidade "transportadora"
  type TrRow = { id: string; razao_social?: string; nome?: string; nome_fantasia?: string; cnpj?: string; rntrc?: string; _origem?: "tabela" | "empresa" };
  type VeRow = { id: string; placa: string; tipo?: string; rntrc?: string; uf_placa?: string | null; uf?: string | null };
  type MoRow = { id: string; nome: string; cpf?: string };
  const [transportadoras, setTransportadoras] = useState<TrRow[]>([]);
  const [veiculos, setVeiculos]               = useState<VeRow[]>([]);
  const [motoristas, setMotoristas]           = useState<MoRow[]>([]);

  // Produtores da conta — pra sugerir CNPJ/CPF do emitente/destinatário; e as
  // IEs do produtor selecionado — pra sugerir a IE já mostrando a qual
  // município ela pertence (o mesmo CPF pode ter IEs em municípios diferentes).
  // A lista de produtores é uma só (da conta inteira); usada nos dois lados.
  const [produtoresDestino, setProdutoresDestino] = useState<Produtor[]>([]);
  const [iesProdutorOrigem, setIesProdutorOrigem] = useState<ProdutorIE[]>([]);
  const [iesProdutorDestino, setIesProdutorDestino] = useState<ProdutorIE[]>([]);

  // ── Abas ──────────────────────────────────────────────────────────────────
  const [aba, setAba] = useState<"lista" | "solicitacoes">("lista");
  // Sub-filtro dentro de "Transferências" — a lista misturava rascunho/emitida/cancelada tudo
  // junto, dificultando achar rapidamente as canceladas (ex: pra conferir se algum cancelamento
  // precisa de atenção). Pedido do dono 23/09/2026.
  const [subAbaLista, setSubAbaLista] = useState<"todas" | "emitidas" | "canceladas">("todas");

  // ── Modal emissão ─────────────────────────────────────────────────────────
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({
    fazendaOrigemId: fazendaId ?? "",
    depositoOrigemId: "",
    fazendaDestinoId: "",
    depositoDestinoId: "",
    dataTransferencia: hoje(),
    cfopSufixo: "152",
    entradaAutomatica: true,
    observacao: "",
    transportadoraId: "",
    veiculoId: "",
    veiculoPlaca: "",
    veiculoUfPlaca: "",
    motoristaId: "",
    motoristaNome: "",
    motoristaCpf: "",
    freteConta: "9",   // 9 = sem frete
    // CNPJ/CPF e IE do emitente (origem) — pré-preenchidos com o titular padrão
    // cadastrado pra fazenda de origem, mas editáveis: a fazenda é só o LOCAL
    // do estoque, não necessariamente quem responde fiscalmente por essa
    // transferência específica (ex: fazenda arrendada, depósito compartilhado).
    cpfCnpjOrigem: "",
    ieOrigem: "",
    // CNPJ/CPF e IE do destinatário — pré-preenchidos com o cadastro fiscal da fazenda
    // de destino, mas editáveis: a entrada pode ser numa IE diferente da do produtor
    // responsável (ex: IE própria daquele imóvel/depósito).
    cpfCnpjDestino: "",
    ieDestino: "",
    // NF de remessa própria já emitida no sistema anterior, antes da
    // implantação do Arato — registra só o histórico (movimentação de
    // estoque saída+entrada) com os dados da nota que o cliente já tinha,
    // sem tentar emitir/transmitir nada de novo à SEFAZ.
    historica: false,
    nfNumeroHistorico: "",
    nfSerieHistorico: "",
    nfChaveHistorico: "",
    dataEmissaoHistorica: hoje(),
  });
  // Cache local de config fiscal por fazenda — evita rebuscar a cada troca de destino
  const [cfgFiscalCache, setCfgFiscalCache] = useState<Record<string, Record<string, string>>>({});
  const [itens, setItens] = useState<ItemForm[]>([
    { insumo_id: "", quantidade: "", unidade_medida: "kg", custo_unitario: "", variedade: "", lote_semente: "" },
  ]);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // Saldo por lote de semente (origem+depósito escolhidos) — populado mais abaixo,
  // depois que `todosInsumos` existe (ver useEffect próximo a essa const)
  const [lotesPorInsumo, setLotesPorInsumo] = useState<Record<string, { lote: string; saldo: number }[]>>({});

  // ── Detalhe / Preview DANFE ───────────────────────────────────────────────
  const [detalhe, setDetalhe] = useState<TransferenciaComItens | null>(null);
  const [acaoId, setAcaoId] = useState<string | null>(null);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  // Config fiscal do emitente e do destinatário (carregadas ao abrir preview —
  // cada fazenda tem sua própria config em configuracoes_modulo, então o
  // destinatário precisa da MESMA busca feita pro emitente, não reaproveitar)
  const [emitenteCfg, setEmitenteCfg] = useState<Record<string, string>>({});
  const [destinatarioCfg, setDestinatarioCfg] = useState<Record<string, string>>({});


  // ── Helper API route (service_role_key) ─────────────────────────────────
  async function acao(
    tipo: string,
    id?: string,
    transferencia?: Record<string, unknown>,
    itensList?: Array<Record<string, unknown>>,
  ): Promise<{ ok: boolean; error?: string; [k: string]: unknown }> {
    if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira antes de confirmar. Os registros serão alterados ao confirmar (acao).", perigo: false }))) return { ok: false, error: "Ação cancelada" };
    const res = await fetch("/api/campo/transferencia-acao", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ acao: tipo, transferencia_id: id, transferencia, itens: itensList }),
    });
    return res.json();
  }

  // ── Carregar dados ────────────────────────────────────────────────────────
  const carregar = useCallback(async () => {
    if (!fazendaId) return;
    setCarregando(true);
    try {
      // Todas as fazendas da conta para seleção
      const res = await fetch("/api/fazenda/da-conta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fazenda_id: fazendaId, conta_id: contaId }),
      });
      const json = await res.json() as { ok: boolean; fazendas?: Fazenda[] };
      const fazendas = json.fazendas ?? [];
      setTodasFazendas(fazendas);

      // Depósitos de todas as fazendas
      const depMap: Record<string, Deposito[]> = {};
      await Promise.all(fazendas.map(async (f) => {
        const { data } = await supabase.from("depositos").select("*").eq("fazenda_id", f.id).order("nome");
        depMap[f.id] = (data ?? []) as Deposito[];
      }));
      setDepositosPorFazenda(depMap);

      // Insumos de todas as fazendas — paginado: o Supabase corta em 1.000
      // linhas por padrão, e uma fazenda com catálogo grande passava disso
      // silenciosamente, sumindo com os insumos cadastrados depois do corte
      // no seletor da transferência.
      const insMap: Record<string, Insumo[]> = {};
      await Promise.all(fazendas.map(async (f) => {
        const PAGE = 1000;
        let all: Insumo[] = [];
        let from = 0;
        while (true) {
          const { data } = await supabase
            .from("insumos").select("*")
            .eq("fazenda_id", f.id).order("nome")
            .order("id", { ascending: true }).range(from, from + PAGE - 1);
          all = all.concat((data ?? []) as Insumo[]);
          if (!data || data.length < PAGE) break;
          from += PAGE;
        }
        insMap[f.id] = all;
      }));
      setInsumosPorFazenda(insMap);

      // Transferências via API route (service_role_key, sem RLS)
      const fazIds = fazendas.map(f => f.id);
      const trRes = await fetch("/api/campo/transferencias-lista", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fazenda_ids: fazIds }),
      });
      const trJson = await trRes.json() as { ok: boolean; data?: Record<string, unknown>[] };
      const transfs = trJson.data ?? [];

      const fazMap = Object.fromEntries(fazendas.map(f => [f.id, f.nome]));
      const enriched: TransferenciaComItens[] = transfs.map((t: Record<string, unknown>) => ({
        ...t as unknown as TransferenciaEstoque,
        itens: (t.transferencias_estoque_itens as TransferenciaEstoqueItem[]) ?? [],
        fazenda_origem_nome:  fazMap[t.fazenda_origem_id as string] ?? "—",
        fazenda_destino_nome: fazMap[t.fazenda_destino_id as string] ?? "—",
        deposito_origem_nome: depMap[t.fazenda_origem_id as string]?.find(d => d.id === t.deposito_origem_id)?.nome ?? "—",
        deposito_destino_nome: depMap[t.fazenda_destino_id as string]?.find(d => d.id === t.deposito_destino_id)?.nome ?? "—",
      }));
      setTransferencias(enriched);

      // Transportadoras: tabela transportadoras + empresas com finalidade "transportadora"
      const [trRes2, veRes, moRes, empRes] = await Promise.all([
        supabase.from("transportadoras").select("id,razao_social,nome_fantasia,cnpj,rntrc").in("fazenda_id", fazIds).order("razao_social"),
        supabase.from("veiculos").select("id,placa,tipo,rntrc,uf_placa,uf").in("fazenda_id", fazIds).order("placa"),
        supabase.from("motoristas").select("id,nome,cpf").in("fazenda_id", fazIds).order("nome"),
        supabase.from("empresas").select("id,razao_social,nome,cpf_cnpj,rntrc,finalidades").in("fazenda_id", fazIds).order("nome"),
      ]);
      // Mescla: tabela de transportadoras + empresas com finalidade "transportadora"
      const tabelaTransp = ((trRes2.data ?? []) as TrRow[]).map(t => ({ ...t, _origem: "tabela" as const }));
      const cnpjsNaTabela = new Set(tabelaTransp.map(t => (t.cnpj ?? "").replace(/\D/g, "")).filter(Boolean));
      const empresasTransp = ((empRes.data ?? []) as { id: string; razao_social?: string; nome?: string; cpf_cnpj?: string; rntrc?: string; finalidades?: string[] }[])
        .filter(e => (e.finalidades ?? []).includes("transportadora"))
        .filter(e => {
          const digits = (e.cpf_cnpj ?? "").replace(/\D/g, "");
          return !digits || !cnpjsNaTabela.has(digits); // evita duplicata por CNPJ
        })
        .map(e => ({ id: e.id, razao_social: e.razao_social ?? e.nome, nome: e.nome, cnpj: e.cpf_cnpj, rntrc: e.rntrc, _origem: "empresa" as const }));
      const todasTransp = [...tabelaTransp, ...empresasTransp].sort((a, b) => (a.razao_social ?? "").localeCompare(b.razao_social ?? ""));
      setTransportadoras(todasTransp);
      setVeiculos((veRes.data ?? []) as VeRow[]);
      setMotoristas((moRes.data ?? []) as MoRow[]);

      if (contaId) {
        listarProdutoresDaConta(contaId).then(setProdutoresDestino).catch(() => {});
      }
    } finally {
      setCarregando(false);
    }
  }, [fazendaId, contaId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { carregar(); }, [carregar]);
  useEffect(() => {
    if (fazendaId) setForm(f => ({ ...f, fazendaOrigemId: fazendaId }));
  }, [fazendaId]);

  // Pré-preenche CNPJ/CPF e IE do emitente com o cadastro fiscal da fazenda de
  // origem ao selecioná-la — só sugestão: a fazenda é só o local do estoque,
  // não necessariamente quem responde fiscalmente por essa transferência. Só
  // preenche se os campos ainda estiverem vazios, pra não sobrescrever um
  // valor que o operador já editou manualmente.
  useEffect(() => {
    if (!form.fazendaOrigemId || (form.cpfCnpjOrigem && form.ieOrigem)) return;
    (async () => {
      const cached = cfgFiscalCache[form.fazendaOrigemId];
      const cfg = cached ?? await buscarCfgFiscalFazenda(form.fazendaOrigemId);
      if (!cached) setCfgFiscalCache(prev => ({ ...prev, [form.fazendaOrigemId]: cfg }));
      setForm(f => (f.fazendaOrigemId !== form.fazendaOrigemId ? f : {
        ...f,
        cpfCnpjOrigem: f.cpfCnpjOrigem || cfg.cpf_cnpj_emitente || "",
        ieOrigem:      f.ieOrigem      || cfg.ie_emitente       || "",
      }));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.fazendaOrigemId]);

  // Pré-preenche CNPJ/CPF e IE do destinatário com o cadastro fiscal da fazenda de
  // destino ao selecioná-la — só se os campos ainda estiverem vazios, pra não
  // sobrescrever um valor que o operador já editou manualmente (ex: IE diferente
  // da do produtor responsável pelo depósito).
  useEffect(() => {
    if (!form.fazendaDestinoId || (form.cpfCnpjDestino && form.ieDestino)) return;
    (async () => {
      const cached = cfgFiscalCache[form.fazendaDestinoId];
      const cfg = cached ?? await buscarCfgFiscalFazenda(form.fazendaDestinoId);
      if (!cached) setCfgFiscalCache(prev => ({ ...prev, [form.fazendaDestinoId]: cfg }));
      setForm(f => (f.fazendaDestinoId !== form.fazendaDestinoId ? f : {
        ...f,
        cpfCnpjDestino: f.cpfCnpjDestino || cfg.cpf_cnpj_emitente || "",
        ieDestino:      f.ieDestino      || cfg.ie_emitente       || "",
      }));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.fazendaDestinoId]);

  // Ao digitar/selecionar o CNPJ/CPF do emitente, acha o produtor cadastrado
  // com esse documento e carrega as IEs dele — a sugestão de IE (datalist) passa
  // a mostrar só as IEs desse produtor, cada uma já com o município.
  useEffect(() => {
    const digits = form.cpfCnpjOrigem.replace(/\D/g, "");
    if (digits.length < 11) { setIesProdutorOrigem([]); return; }
    const prod = produtoresDestino.find(p => (p.cpf_cnpj ?? "").replace(/\D/g, "") === digits);
    if (!prod) { setIesProdutorOrigem([]); return; }
    listarIEsDoProdutor(prod.id).then(setIesProdutorOrigem).catch(() => setIesProdutorOrigem([]));
  }, [form.cpfCnpjOrigem, produtoresDestino]);

  // Ao digitar/selecionar o CNPJ/CPF do destinatário, acha o produtor cadastrado
  // com esse documento e carrega as IEs dele — a sugestão de IE (datalist) passa
  // a mostrar só as IEs desse produtor, cada uma já com o município.
  useEffect(() => {
    const digits = form.cpfCnpjDestino.replace(/\D/g, "");
    if (digits.length < 11) { setIesProdutorDestino([]); return; }
    const prod = produtoresDestino.find(p => (p.cpf_cnpj ?? "").replace(/\D/g, "") === digits);
    if (!prod) { setIesProdutorDestino([]); return; }
    listarIEsDoProdutor(prod.id).then(setIesProdutorDestino).catch(() => setIesProdutorDestino([]));
  }, [form.cpfCnpjDestino, produtoresDestino]);

  // ── Computed ──────────────────────────────────────────────────────────────
  const fazendaOrigem = todasFazendas.find(f => f.id === form.fazendaOrigemId);
  const fazendaDestino = todasFazendas.find(f => f.id === form.fazendaDestinoId);
  // Depósito de terceiro (armazém externo, ex: BUNGE/G-8) não é um local físico
  // nosso — não faz sentido aparecer como origem/destino de uma transferência
  // entre fazendas próprias, mesmo que exista cadastrado pra outros fluxos
  // (ex: romaneio de expedição). Filtra pelos dois tipos "terceiro".
  const TIPOS_DEPOSITO_TERCEIRO = new Set(["terceiro", "armazem_terceiro"]);
  // Pedido do dono 23/09/2026: mostrar TODOS os depósitos (de qualquer fazenda
  // da conta) nos dois seletores, em vez de restringir pela fazenda escolhida
  // — só sinaliza com 🟢/🔴 se o depósito é da fazenda selecionada ou não,
  // deixando o usuário escolher livremente mesmo assim (ex: depósito
  // compartilhado, ou a fazenda do depósito ainda não foi corrigida no
  // cadastro). Ordenado por nome pra facilitar achar.
  const todosDepositos = Object.values(depositosPorFazenda).flat()
    .filter(d => !TIPOS_DEPOSITO_TERCEIRO.has(d.tipo))
    .sort((a, b) => a.nome.localeCompare(b.nome));
  // Todos os insumos da conta (todas as fazendas) para lookup de nome e unidade
  const todosInsumos = Object.values(insumosPorFazenda).flat();
  const insumosOrigem = (form.fazendaOrigemId ? (insumosPorFazenda[form.fazendaOrigemId] ?? []) : todosInsumos).filter(insumoAtivo);

  // Saldo de cada insumo no depósito de origem, separado por fazenda dona do estoque. Um depósito pode guardar produto
  // de outra fazenda da conta (NF de compra da Frei Galvão guardada no depósito do Armazém Santa Rita); a saída sai
  // da fazenda que tem o saldo — antes saía sempre da fazenda de origem, que muitas vezes não tinha o produto.
  const [saldoDeposito, setSaldoDeposito] = useState<Record<string, Record<string, number>>>({});
  useEffect(() => {
    if (!form.fazendaOrigemId || !todasFazendas.length) return;
    const ids = Array.from(new Set(itens.map(it => it.insumo_id).filter(Boolean)));
    const faltando = ids.filter(id => !(`${id}|${form.depositoOrigemId}` in saldoDeposito));
    if (!faltando.length) return;
    (async () => {
      const novos: Record<string, Record<string, number>> = {};
      const fazIds = todasFazendas.map(f => f.id);
      for (const id of faltando) {
        const saldo: Record<string, number> = {};
        for (let de = 0; ; de += 1000) {
          let q = supabase.from("movimentacoes_estoque").select("fazenda_id, tipo, quantidade").eq("insumo_id", id).in("fazenda_id", fazIds);
          q = form.depositoOrigemId ? q.eq("deposito_id", form.depositoOrigemId) : q.is("deposito_id", null);
          const { data } = await q.order("id").range(de, de + 999);
          for (const m of (data ?? []) as { fazenda_id: string; tipo: string; quantidade: number }[]) {
            saldo[m.fazenda_id] = (saldo[m.fazenda_id] ?? 0) + (m.tipo === "entrada" ? 1 : m.tipo === "saida" ? -1 : 0) * Number(m.quantidade ?? 0);
          }
          if (!data || data.length < 1000) break;
        }
        novos[`${id}|${form.depositoOrigemId}`] = saldo;
      }
      setSaldoDeposito(prev => ({ ...prev, ...novos }));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itens, form.fazendaOrigemId, form.depositoOrigemId, todasFazendas]);
  /** Fazenda de onde sai o estoque do item: escolhida > origem com saldo > única com saldo; null = precisa escolher */
  function donoDoItem(it: ItemForm): { dono: string | null; comSaldo: [string, number][] } {
    const saldo = saldoDeposito[`${it.insumo_id}|${form.depositoOrigemId}`] ?? {};
    const comSaldo = Object.entries(saldo).filter(([, v]) => v > 0.0001) as [string, number][];
    if (it.fazenda_estoque_id) return { dono: it.fazenda_estoque_id, comSaldo };
    const qtd = parseFloat((it.quantidade || "0").replace(",", ".")) || 0;
    if ((saldo[form.fazendaOrigemId] ?? 0) >= qtd - 0.0001 && (saldo[form.fazendaOrigemId] ?? 0) > 0) return { dono: form.fazendaOrigemId, comSaldo };
    if (comSaldo.length === 1) return { dono: comSaldo[0][0], comSaldo };
    if (comSaldo.length > 1) return { dono: null, comSaldo };
    return { dono: form.fazendaOrigemId, comSaldo };
  }
  const nomeFazenda = (id: string) => todasFazendas.find(f => f.id === id)?.nome ?? "—";

  // Saldo por lote: um lote só faz sentido pra uma fazenda/depósito de origem
  // específica — a chave composta invalida o cache sozinha quando a origem muda.
  useEffect(() => {
    if (!form.fazendaOrigemId) return;
    const sementeIds = Array.from(new Set(
      itens.map(it => it.insumo_id).filter(id => todosInsumos.find(x => x.id === id)?.categoria === "semente")
    ));
    const donoDe = (id: string) => { const it = itens.find(x => x.insumo_id === id); return (it && donoDoItem(it).dono) || form.fazendaOrigemId; };
    const faltando = sementeIds.filter(id => !(`${id}|${donoDe(id)}|${form.depositoOrigemId}` in lotesPorInsumo));
    if (faltando.length === 0) return;
    (async () => {
      const novos: Record<string, { lote: string; saldo: number }[]> = {};
      for (const id of faltando) {
        const chave = `${id}|${donoDe(id)}|${form.depositoOrigemId}`;
        try {
          novos[chave] = await saldoPorLote(id, donoDe(id), form.depositoOrigemId || undefined);
        } catch { novos[chave] = []; }
      }
      setLotesPorInsumo(prev => ({ ...prev, ...novos }));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itens, form.fazendaOrigemId, form.depositoOrigemId, saldoDeposito]);
  const prefixo = prefixoCfop(fazendaOrigem?.estado, fazendaDestino?.estado);
  const cfopCalculado = prefixo + form.cfopSufixo;
  const estadosDiferentes = fazendaOrigem?.estado !== fazendaDestino?.estado && !!fazendaOrigem && !!fazendaDestino;

  const solicitacoes = transferencias.filter(t => t.status === "solicitada");
  const historico = transferencias.filter(t => t.status !== "solicitada");

  // ── Itens form helpers ─────────────────────────────────────────────────────
  function addItem() {
    setItens(prev => [...prev, { insumo_id: "", quantidade: "", unidade_medida: "kg", custo_unitario: "", variedade: "", lote_semente: "" }]);
  }
  function removeItem(i: number) {
    setItens(prev => prev.filter((_, idx) => idx !== i));
  }
  function updateItem(i: number, field: keyof ItemForm, value: string) {
    setItens(prev => prev.map((it, idx) => {
      if (idx !== i) return it;
      const updated = { ...it, [field]: value };
      // Auto-fill unidade do insumo selecionado
      if (field === "insumo_id" && value) {
        const ins = todosInsumos.find(x => x.id === value);
        if (ins) updated.unidade_medida = ins.unidade ?? "kg";
        // Custo vem preenchido de verdade (não só como dica cinza): custo médio ou valor do cadastro
        const c = custoDoItem(ins);
        updated.custo_unitario = c > 0 ? String(Number(c.toFixed(4))).replace(".", ",") : "";
      }
      return updated;
    }));
  }

  // ── Salvar transferência ──────────────────────────────────────────────────
  async function salvar(status: "rascunho" | "emitida") {
    if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Salvar)", perigo: false }))) return;
    if (!form.fazendaOrigemId || !form.fazendaDestinoId) {
      setErro("Selecione origem e destino."); return;
    }
    if (itens.some(it => !it.insumo_id || !it.quantidade)) {
      setErro("Preencha todos os itens."); return;
    }
    const ambiguo = itens.find(it => it.insumo_id && donoDoItem(it).dono === null);
    if (ambiguo) {
      setErro(`${todosInsumos.find(x => x.id === ambiguo.insumo_id)?.nome ?? "Um item"}: o depósito guarda este produto em nome de mais de uma fazenda. Escolha no item de qual fazenda sai o estoque.`); return;
    }
    if (form.fazendaOrigemId === form.fazendaDestinoId && form.depositoOrigemId === form.depositoDestinoId) {
      setErro("Origem e destino não podem ser iguais."); return;
    }
    setSalvando(true); setErro(null);
    try {
      // Se a transportadora selecionada vem de empresas (não da tabela transportadoras),
      // auto-criar o registro em transportadoras para satisfazer a FK
      let transpId: string | null = form.transportadoraId || null;
      if (transpId) {
        const trSel = transportadoras.find(t => t.id === transpId);
        if (trSel?._origem === "empresa") {
          // Reaproveita a transportadora que já existe (mesmo CNPJ, em qualquer fazenda do cliente); só cria se não houver
          const digitos = (trSel.cnpj ?? "").replace(/\D/g, "");
          if (digitos) {
            const { data: jaExiste } = await supabase.from("transportadoras").select("id, cnpj")
              .in("fazenda_id", todasFazendas.length ? todasFazendas.map(f => f.id) : [fazendaId!]);
            const achada = (jaExiste ?? []).find(t => (t.cnpj ?? "").replace(/\D/g, "") === digitos);
            if (achada) transpId = achada.id;
          }
        }
        if (trSel?._origem === "empresa" && transpId === form.transportadoraId) {
          const ins = {
            fazenda_id:   fazendaId,
            razao_social: trSel.razao_social ?? trSel.nome ?? "Transportadora",
            cnpj:         trSel.cnpj || undefined,
            rntrc:        trSel.rntrc || undefined,
            ativa:        true,
          };
          const { data: nova } = await supabase.from("transportadoras").insert(ins).select("id").single();
          if (nova) transpId = nova.id;
        }
      }

      const itensParsed = itens.map(it => ({
        insumo_id:      it.insumo_id,
        quantidade:     parseFloat(it.quantidade.replace(",", ".")),
        unidade_medida: it.unidade_medida,
        // Em branco: grava o custo que a tela mostrou (custo médio ou valor do cadastro) — a entrada no destino fica valorizada
        custo_unitario: it.custo_unitario ? parseFloat(it.custo_unitario.replace(",", ".")) : (custoDoItem(todosInsumos.find(x => x.id === it.insumo_id)) || null),
        variedade:      it.variedade || null,
        lote_semente:   it.lote_semente || null,
        ...(() => { const d = donoDoItem(it).dono; return d && d !== form.fazendaOrigemId ? { fazenda_estoque_id: d } : {}; })(),
      }));
      // NF histórica (já emitida no sistema anterior): força status "emitida"
      // direto — o "salvar" já cria as movimentações de estoque quando
      // status="emitida" (linhas 452+ da rota), sem chamar SEFAZ (isso só
      // acontece na ação separada "emitir", disparada pelo botão da lista).
      const statusFinal = form.historica ? "emitida" : status;
      const payload = {
        fazenda_origem_id:    form.fazendaOrigemId,
        deposito_origem_id:   form.depositoOrigemId || null,
        fazenda_destino_id:   form.fazendaDestinoId,
        deposito_destino_id:  form.depositoDestinoId || null,
        cfop:                 cfopCalculado,
        ie_diferentes:        estadosDiferentes,
        cpf_cnpj_origem:      form.cpfCnpjOrigem.trim() || null,
        ie_origem:            form.ieOrigem.trim() || null,
        cpf_cnpj_destino:     form.cpfCnpjDestino.trim() || null,
        ie_destino:           form.ieDestino.trim() || null,
        entrada_automatica:   form.entradaAutomatica,
        status:               statusFinal,
        data_transferencia:   form.dataTransferencia,
        data_emissao:         form.historica
          ? (form.dataEmissaoHistorica || form.dataTransferencia)
          : (statusFinal === "emitida" ? new Date().toISOString() : null),
        nf_numero:            form.historica ? (form.nfNumeroHistorico.trim() || null) : null,
        nf_chave:             form.historica ? (form.nfChaveHistorico.trim() || null) : null,
        nf_serie:             form.historica ? (form.nfSerieHistorico.trim() || null) : null,
        observacao:           [form.observacao || null, form.historica ? "NF de remessa registrada como histórico — emitida no sistema anterior à implantação, sem transmissão à SEFAZ pelo Arato." : null].filter(Boolean).join(" | ") || null,
        via_app:              false,
        transportadora_id:    transpId,
        veiculo_id:           form.veiculoId || null,
        veiculo_placa:        form.veiculoPlaca.trim() || null,
        veiculo_uf_placa:     form.veiculoUfPlaca.trim() || null,
        motorista_id:         form.motoristaId || null,
        motorista_nome:       form.motoristaNome.trim() || null,
        motorista_cpf:        form.motoristaCpf.trim() || null,
        frete_conta:          form.freteConta || "9",
      };
      const res = editandoId
        ? await acao("atualizar", editandoId, payload, itensParsed)
        : await acao("salvar", undefined, { ...payload, numero: `TRF-${Date.now().toString().slice(-6)}` }, itensParsed);
      if (!res.ok) throw new Error(res.error ?? "Erro ao salvar");
      setModal(false);
      resetForm();
      await carregar();
    } catch (e) {
      setErro(String(e));
    } finally {
      setSalvando(false);
    }
  }

  async function confirmarEntrada(t: TransferenciaComItens) {
    setAcaoId(t.id);
    try {
      const res = await acao("confirmar_entrada", t.id);
      if (!res.ok) alert(res.error ?? "Erro ao confirmar entrada");
      else await carregar();
    } finally { setAcaoId(null); }
  }

  async function emitirSolicitacao(t: TransferenciaComItens) {
    setAcaoId(t.id);
    try {
      const res = await acao("emitir", t.id);
      if (!res.ok) alert(res.error ?? "Erro ao emitir NF");
      else {
        // "ok: true" com aviso = caiu no fallback de novo (config fiscal ainda
        // ausente) — sem isso o usuário clica em "Tentar Emitir NF-e" e não
        // percebe que continuou sem gerar NF real nenhuma.
        if ((res as { aviso?: string }).aviso) alert((res as { aviso?: string }).aviso!);
        await carregar();
      }
    } finally { setAcaoId(null); }
  }

  async function cancelar(t: TransferenciaComItens) {
    let justificativa = "";
    // NF já autorizada de verdade pela SEFAZ (chave real) — o cancelamento
    // precisa do evento oficial, que exige justificativa com ≥15 caracteres.
    if (t.nf_chave) {
      const resp = window.prompt(
        "Esta NF-e já foi autorizada pela SEFAZ. Informe a justificativa do cancelamento (mín. 15 caracteres) — será enviada oficialmente à SEFAZ:"
      );
      if (resp === null) return;
      justificativa = resp.trim();
      if (justificativa.length < 15) {
        alert("Justificativa precisa ter pelo menos 15 caracteres.");
        return;
      }
    } else {
      if (!confirm("Cancelar esta transferência? O estoque movimentado será revertido.")) return;
    }
    setAcaoId(t.id);
    try {
      const res = await acao("cancelar", t.id, justificativa ? { justificativa } : undefined);
      if (!res.ok) alert(res.error ?? "Erro ao cancelar");
      else await carregar();
    } finally { setAcaoId(null); }
  }

  function resetForm() {
    setForm({ fazendaOrigemId: fazendaId ?? "", depositoOrigemId: "", fazendaDestinoId: "", depositoDestinoId: "", dataTransferencia: hoje(), cfopSufixo: "152", entradaAutomatica: true, observacao: "", transportadoraId: "", veiculoId: "", veiculoPlaca: "", veiculoUfPlaca: "", motoristaId: "", motoristaNome: "", motoristaCpf: "", freteConta: "9", cpfCnpjOrigem: "", ieOrigem: "", cpfCnpjDestino: "", ieDestino: "", historica: false, nfNumeroHistorico: "", nfSerieHistorico: "", nfChaveHistorico: "", dataEmissaoHistorica: hoje() });
    setItens([{ insumo_id: "", quantidade: "", unidade_medida: "kg", custo_unitario: "", variedade: "", lote_semente: "" }]);
    setErro(null);
    setEditandoId(null);
  }

  // Busca a config fiscal (produtor_ ou empresa_) de uma fazenda específica —
  // usada tanto pro emitente (origem) quanto pro destinatário (destino), que
  // são fazendas diferentes com configs próprias em configuracoes_modulo.
  async function buscarCfgFiscalFazenda(fazenda_id?: string | null): Promise<Record<string, string>> {
    if (!fazenda_id) return {};
    for (const prefix of ["produtor_", "empresa_"]) {
      const { data } = await supabase
        .from("configuracoes_modulo")
        .select("config")
        .eq("fazenda_id", fazenda_id)
        .like("modulo", `${prefix}%`)
        .limit(1)
        .single();
      if (data?.config) return data.config as Record<string, string>;
    }
    return {};
  }

  async function abrirDetalhe(t: TransferenciaComItens) {
    setDetalhe(t);
    setEmitenteCfg({});
    setDestinatarioCfg({});
    try {
      const [cfgOrigem, cfgDestino] = await Promise.all([
        buscarCfgFiscalFazenda(t.fazenda_origem_id ?? fazendaId),
        buscarCfgFiscalFazenda(t.fazenda_destino_id),
      ]);
      setEmitenteCfg(cfgOrigem);
      setDestinatarioCfg(cfgDestino);
    } catch { /* sem config fiscal */ }
  }

  function abrirEditar(t: TransferenciaComItens) {
    const cfopSufixo = t.cfop ? t.cfop.replace(/^[56]/, "") : "152";
    setForm({
      fazendaOrigemId:   t.fazenda_origem_id ?? "",
      depositoOrigemId:  t.deposito_origem_id ?? "",
      fazendaDestinoId:  t.fazenda_destino_id ?? "",
      depositoDestinoId: t.deposito_destino_id ?? "",
      dataTransferencia: t.data_transferencia ? t.data_transferencia.slice(0, 10) : hoje(),
      cfopSufixo,
      entradaAutomatica: t.entrada_automatica ?? true,
      observacao:        t.observacao ?? "",
      transportadoraId:  (t as unknown as Record<string, string>).transportadora_id ?? "",
      veiculoId:         (t as unknown as Record<string, string>).veiculo_id ?? "",
      veiculoPlaca:      (t as unknown as Record<string, string>).veiculo_placa ?? "",
      veiculoUfPlaca:    (t as unknown as Record<string, string>).veiculo_uf_placa ?? "",
      motoristaId:       (t as unknown as Record<string, string>).motorista_id ?? "",
      motoristaNome:     (t as unknown as Record<string, string>).motorista_nome ?? "",
      motoristaCpf:      (t as unknown as Record<string, string>).motorista_cpf ?? "",
      freteConta:        (t as unknown as Record<string, string>).frete_conta ?? "9",
      cpfCnpjOrigem:     t.cpf_cnpj_origem ?? "",
      ieOrigem:          t.ie_origem ?? "",
      cpfCnpjDestino:    t.cpf_cnpj_destino ?? "",
      ieDestino:         t.ie_destino ?? "",
      // Edição é sempre de uma transferência já existente (rascunho ou
      // emitida) — o modo "histórica" só se aplica na criação.
      historica: false, nfNumeroHistorico: "", nfSerieHistorico: "", nfChaveHistorico: "", dataEmissaoHistorica: hoje(),
    });
    setItens(
      (t.itens ?? []).length > 0
        ? (t.itens ?? []).map(i => ({
            insumo_id:      i.insumo_id,
            quantidade:     String(i.quantidade),
            unidade_medida: i.unidade_medida ?? "kg",
            custo_unitario: i.custo_unitario != null ? String(i.custo_unitario) : "",
            variedade:      i.variedade ?? "",
            lote_semente:   i.lote_semente ?? "",
            fazenda_estoque_id: (i as { fazenda_estoque_id?: string | null }).fazenda_estoque_id ?? "",
          }))
        : [{ insumo_id: "", quantidade: "", unidade_medida: "kg", custo_unitario: "", variedade: "", lote_semente: "" }]
    );
    setEditandoId(t.id);
    setErro(null);
    setModal(true);
  }

  // ── Replicar — pedido do dono 23/09/2026: abre uma transferência JÁ
  // EMITIDA (ou cancelada) como um RASCUNHO NOVO, com os mesmos dados, pra
  // editar o que for preciso (CFOP, custo, depósito etc.) e emitir de novo —
  // sem ter que redigitar tudo do zero a cada tentativa/ajuste. Mesma lógica
  // de abrirEditar(), só que grava como registro novo (editandoId = null) em
  // vez de atualizar o original.
  function abrirReplica(t: TransferenciaComItens) {
    abrirEditar(t);
    setEditandoId(null);
  }

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <>
    <TopNav />
    <div style={{ padding: "24px 28px", width: "100%", boxSizing: "border-box", fontFamily: "system-ui, sans-serif" }}>

      {/* Header */}
      <OperationalHeading data-arato-page-heading="true" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 data-arato-h1="true" style={{ fontSize: 20, fontWeight: 700, color: "#1a1a1a", margin: 0 }}>Transferência entre Fazendas</h1>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <OperationalButton data-arato-button="secondary" onClick={() => carregar()} style={btn("#F4F6FA", "#555")} title="Atualizar lista">
            🔄 Atualizar
          </OperationalButton>
          <OperationalButton data-arato-button="secondary" onClick={() => { resetForm(); setModal(true); }} style={btn("#111111")}>
            + Nova Transferência
          </OperationalButton>
        </div>
      </OperationalHeading>

      {/* KPI */}
      <div data-arato-kpis="true" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12, marginBottom: 22 }}>
        {[
          { label: "Aguardando Emissão",      val: historico.filter(t => t.status === "rascunho").length,            cor: historico.filter(t => t.status === "rascunho").length > 0 ? "#C9921B" : "#888" },
          { label: "Solicitações App Campo",  val: solicitacoes.length,                                              cor: solicitacoes.length > 0 ? "#C9921B" : "#888" },
          { label: "NFs Emitidas",            val: historico.filter(t => t.status === "emitida").length,             cor: "#111111" },
          { label: "Entradas Confirmadas",    val: historico.filter(t => t.status === "entrada_confirmada").length,  cor: "#16A34A" },
        ].map(k => (
          <div data-arato-statistic="display" key={k.label} style={{ ...card, borderLeft: `3px solid ${k.cor}`, padding: "14px 18px" }}>
            <div style={{ fontSize: 11, color: "#888", fontWeight: 600, marginBottom: 4 }}>{k.label}</div>
            <div style={{ fontSize: 24, fontWeight: 700, color: k.cor }}>{k.val}</div>
          </div>
        ))}
      </div>

      {/* Abas */}
      <div data-arato-tabs="true" style={{ display: "flex", borderBottom: "0.5px solid #DDE2EE", marginBottom: 20 }}>
        {([
          { id: "solicitacoes", label: `Solicitações App Campo${solicitacoes.length > 0 ? ` (${solicitacoes.length})` : ""}` },
          { id: "lista",        label: `Transferências (${historico.length})` },
        ] as const).map(t => (
          <OperationalButton data-arato-tab-active={aba === (t.id)} data-arato-tab="true" data-arato-button="toggle" key={t.id} onClick={() => setAba(t.id)} style={{
            padding: "10px 20px", border: "none", background: "transparent", cursor: "pointer",
            fontSize: 13, fontWeight: aba === t.id ? 700 : 400,
            color: aba === t.id ? "#111111" : "#666",
            borderBottom: aba === t.id ? "2.5px solid #111111" : "2.5px solid transparent",
          }}>
            {t.label}
            {t.id === "solicitacoes" && solicitacoes.length > 0 && (
              <span style={{ marginLeft: 6, padding: "1px 6px", background: "#C9921B", color: "#fff", borderRadius: 10, fontSize: 10, fontWeight: 700 }}>
                {solicitacoes.length}
              </span>
            )}
          </OperationalButton>
        ))}
      </div>

      {/* ── Aba Solicitações ──────────────────────────────────────────────── */}
      {aba === "solicitacoes" && (
        <div style={{ ...card, padding: 0, overflow: "hidden" }}>
          <div data-arato-grid-container="true" style={{ overflowX: "auto" }}>
            <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  {["Data","Solicitante","Urgência","Origem","Destino","Itens","Depósito Origem","Depósito Destino","Ações"].map(h => (
                    <th key={h} style={th}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {solicitacoes.length === 0 && (
                  <tr><td colSpan={9} style={{ ...td, textAlign: "center", color: "#888", padding: 40 }}>
                    {carregando ? "Carregando…" : "Nenhuma solicitação pendente do app campo."}
                  </td></tr>
                )}
                {solicitacoes.map(t => (
                  <tr key={t.id} style={{ background: t.urgencia === "urgente" ? "#FFFBEB" : "#fff" }}>
                    <td style={td}>{fmtData(t.data_transferencia)}</td>
                    <td style={td}>{t.solicitante_nome ?? "—"}</td>
                    <td style={td}>
                      <span style={{
                        padding: "2px 8px", borderRadius: 4, fontSize: 11, fontWeight: 700,
                        background: t.urgencia === "urgente" ? "#FEF2F2" : "#F0FDF4",
                        color: t.urgencia === "urgente" ? "#E24B4A" : "#16A34A",
                      }}>
                        {t.urgencia === "urgente" ? "🔴 Urgente" : "🟢 Programado"}
                      </span>
                    </td>
                    <td style={td}><strong>{t.fazenda_origem_nome}</strong></td>
                    <td style={td}><strong>{t.fazenda_destino_nome}</strong></td>
                    <td style={{ ...td, textAlign: "center" }}>{t.itens?.length ?? 0}</td>
                    <td style={{ ...td, color: "#666", fontSize: 12 }}>{t.deposito_origem_nome}</td>
                    <td style={{ ...td, color: "#666", fontSize: 12 }}>{t.deposito_destino_nome}</td>
                    <td style={td}>
                      <div style={{ display: "flex", gap: 6 }}>
                        <OperationalButton data-arato-button="secondary" onClick={() => abrirDetalhe(t)} style={btn("#F4F6FA", "#555")}>Ver</OperationalButton>
                        <OperationalButton data-arato-button="secondary"
                          onClick={() => emitirSolicitacao(t)}
                          disabled={acaoId === t.id}
                          style={btn("#111111")}
                        >
                          {acaoId === t.id ? "…" : "Emitir NF"}
                        </OperationalButton>
                        <OperationalButton data-arato-button="secondary" onClick={() => cancelar(t)} disabled={acaoId === t.id} style={btn("#E24B4A")}>
                          Cancelar
                        </OperationalButton>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </OperationalGrid>
          </div>
        </div>
      )}

      {/* ── Aba Lista ─────────────────────────────────────────────────────── */}
      {aba === "lista" && (() => {
        const listaFiltrada = historico.filter(t => {
          if (subAbaLista === "emitidas")   return t.status === "emitida" || t.status === "entrada_confirmada";
          if (subAbaLista === "canceladas") return t.status === "cancelada";
          return true;
        });
        const qtdEmitidas   = historico.filter(t => t.status === "emitida" || t.status === "entrada_confirmada").length;
        const qtdCanceladas = historico.filter(t => t.status === "cancelada").length;
        return (
        <div style={{ ...card, padding: 0, overflow: "hidden" }}>
          <div data-arato-tabs="true" style={{ display: "flex", gap: 6, padding: "12px 16px 0" }}>
            {([
              { id: "todas",       label: `Todas (${historico.length})` },
              { id: "emitidas",    label: `NFs Emitidas (${qtdEmitidas})` },
              { id: "canceladas",  label: `Canceladas (${qtdCanceladas})` },
            ] as const).map(s => (
              <OperationalButton data-arato-tab-active={subAbaLista === (s.id)} data-arato-tab="true" data-arato-button="toggle" key={s.id} onClick={() => setSubAbaLista(s.id)} style={{
                padding: "6px 14px", borderRadius: 20, border: "0.5px solid",
                borderColor: subAbaLista === s.id ? "#111111" : "#DDE2EE",
                background: subAbaLista === s.id ? "#111111" : "transparent",
                color: subAbaLista === s.id ? "#fff" : "#555",
                fontSize: 12, fontWeight: 600, cursor: "pointer",
              }}>
                {s.label}
              </OperationalButton>
            ))}
          </div>
          <div data-arato-grid-container="true" style={{ overflowX: "auto" }}>
            <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  {["Nº","Data","Origem","Destino","CFOP","Status","Itens","NF Número","Ações"].map(h => (
                    <th key={h} style={th}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {listaFiltrada.length === 0 && (
                  <tr><td colSpan={9} style={{ ...td, textAlign: "center", color: "#888", padding: 40 }}>
                    {carregando ? "Carregando…" : "Nenhuma transferência nesse filtro."}
                  </td></tr>
                )}
                {listaFiltrada.map(t => {
                  // "emitida" sem nf_chave = caiu no fallback (sem configuração fiscal
                  // na fazenda de origem) — o estoque já foi movimentado, mas não existe
                  // NF-e real nenhuma. Precisa ficar visualmente diferente de "NF Emitida"
                  // de verdade, senão parece que o DANFE devia existir e não existe.
                  const semNfReal = t.status === "emitida" && !t.nf_chave;
                  const st = semNfReal
                    ? { txt: "Sem NF-e (config. fiscal)", bg: "#FEF3C7", cor: "#92400E" }
                    : (STATUS_LABEL[t.status] ?? STATUS_LABEL.rascunho);
                  return (
                    <tr key={t.id}>
                      <td style={{ ...td, fontFamily: "monospace", fontSize: 12, color: "#888" }}>{t.numero ?? "—"}</td>
                      <td style={td}>{fmtData(t.data_transferencia)}</td>
                      <td style={td}>
                        <div style={{ fontWeight: 600 }}>{t.fazenda_origem_nome}</div>
                        <div style={{ fontSize: 11, color: "#888" }}>{t.deposito_origem_nome !== "—" ? t.deposito_origem_nome : ""}</div>
                      </td>
                      <td style={td}>
                        <div style={{ fontWeight: 600 }}>{t.fazenda_destino_nome}</div>
                        <div style={{ fontSize: 11, color: "#888" }}>{t.deposito_destino_nome !== "—" ? t.deposito_destino_nome : ""}</div>
                      </td>
                      <td style={{ ...td, fontFamily: "monospace", fontSize: 12 }}>{t.cfop}</td>
                      <td style={td}>
                        <span style={{ padding: "3px 8px", borderRadius: 5, fontSize: 11, fontWeight: 700, background: st.bg, color: st.cor }}>
                          {st.txt}
                        </span>
                        {t.ie_diferentes && (
                          <div style={{ fontSize: 10, color: "#C9921B", marginTop: 3 }}>⚠ IEs distintas</div>
                        )}
                      </td>
                      <td style={{ ...td, textAlign: "center" }}>{t.itens?.length ?? 0}</td>
                      <td style={{ ...td, fontFamily: "monospace", fontSize: 12, color: "#666" }}>
                        {t.nf_numero ?? "—"}
                      </td>
                      <td style={td}>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <OperationalButton data-arato-button="secondary" onClick={() => abrirDetalhe(t)} style={btn("#F4F6FA", "#555")}>
                            {t.status === "emitida" || t.status === "entrada_confirmada" ? "Visualizar NF" : "Visualizar"}
                          </OperationalButton>
                          {t.status === "rascunho" && (
                            <OperationalButton data-arato-button="secondary" onClick={() => abrirEditar(t)} style={btn("#1A4870")}>
                              Editar
                            </OperationalButton>
                          )}
                          {t.status === "rascunho" && (
                            <OperationalButton data-arato-button="secondary" onClick={() => emitirSolicitacao(t)} disabled={acaoId === t.id} style={btn("#111111")}>
                              {acaoId === t.id ? "…" : "Emitir NF"}
                            </OperationalButton>
                          )}
                          {t.nf_chave && (
                            <a
                              href={`/api/fiscal/danfe?chave=${t.nf_chave}&fazenda_id=${t.fazenda_origem_id}`}
                              target="_blank"
                              rel="noreferrer"
                              style={{ ...btn("#378ADD"), textDecoration: "none", display: "inline-flex", alignItems: "center" }}
                            >
                              DANFE
                            </a>
                          )}
                          {semNfReal && (
                            <OperationalButton data-arato-button="secondary"
                              onClick={() => emitirSolicitacao(t)}
                              disabled={acaoId === t.id}
                              title="Configure Parâmetros → Fiscal na fazenda de origem antes de tentar de novo"
                              style={btn("#C9921B")}
                            >
                              {acaoId === t.id ? "…" : "Tentar Emitir NF-e"}
                            </OperationalButton>
                          )}
                          {t.status === "emitida" && !t.entrada_automatica && (
                            <OperationalButton data-arato-button="secondary" onClick={() => confirmarEntrada(t)} disabled={acaoId === t.id} style={btn("#16A34A")}>
                              {acaoId === t.id ? "…" : "Confirmar Entrada"}
                            </OperationalButton>
                          )}
                          {(t.status === "rascunho" || t.status === "emitida") && (
                            <OperationalButton data-arato-button="secondary" onClick={() => cancelar(t)} disabled={acaoId === t.id} style={btn("#E24B4A")}>
                              Cancelar
                            </OperationalButton>
                          )}
                          <OperationalButton data-arato-button="secondary" onClick={() => abrirReplica(t)} style={btn("#F4F6FA", "#555")} title="Abre uma cópia nova (rascunho) com os mesmos dados, pra editar e emitir de novo">
                            ⧉ Replicar
                          </OperationalButton>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </OperationalGrid>
          </div>
        </div>
        );
      })()}

      {/* ── Modal Nova Transferência ─────────────────────────────────────── */}
      {modal && (
        <div data-arato-overlay="true" onClick={() => setModal(false)} style={{
          position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", zIndex: 1000,
          display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "20px 12px", overflowY: "auto",
        }}>
          <div data-arato-dialog="page" onClick={e => e.stopPropagation()} style={{
            ...card, width: 860, maxWidth: "98vw", boxShadow: "0 12px 40px rgba(0,0,0,0.18)",
          }}>
            <h3 data-arato-h3="true" style={{ margin: "0 0 20px", fontSize: 16, fontWeight: 700 }}>
              {editandoId ? "Editar Transferência de Insumos" : "Nova Transferência de Insumos"}
            </h3>

            {/* Alertas */}
            {estadosDiferentes && (
              <div style={{ background: "#FBF3E0", border: "0.5px solid #C9921B", borderRadius: 8, padding: "10px 14px", marginBottom: 16, fontSize: 12, color: "#7A5A12" }}>
                ⚠️ <strong>IEs distintas (estados diferentes):</strong> CFOP {cfopCalculado} será usado.
                Se os estabelecimentos tiverem IEs distintas, pode ser necessário emitir uma NF de entrada no destino.
                A opção "Entrada Automática" lança o crédito no estoque destino sem NF de entrada formal.
              </div>
            )}

            {/* Origem / Destino */}
            <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
              {/* Origem */}
              <div data-arato-dialog-body="true" data-arato-panel="true" style={{ border: "0.5px solid #DDE2EE", borderRadius: 10, padding: "14px 16px" }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#111111", marginBottom: 12, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  Origem
                </div>
                <div style={{ marginBottom: 10 }}>
                  <label data-arato-label="true" style={lbl}>Fazenda Origem *</label>
                  <SelectField value={form.fazendaOrigemId} onChange={e => setForm(f => ({ ...f, fazendaOrigemId: e.target.value, depositoOrigemId: "", cpfCnpjOrigem: "", ieOrigem: "" }))} style={inp}>
                    <option value="">— Selecione —</option>
                    {todasFazendas.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}
                  </SelectField>
                </div>
                <div style={{ marginBottom: 10 }}>
                  <label data-arato-label="true" style={lbl}>Depósito Origem *</label>
                  {todosDepositos.length === 0 ? (
                    <p style={{ fontSize: 12, color: "#E24B4A", margin: 0 }}>
                      ⚠️ Nenhum depósito cadastrado. Cadastre em Cadastros → Depósitos antes de continuar.
                    </p>
                  ) : (
                    <>
                      <SelectField value={form.depositoOrigemId} onChange={e => setForm(f => ({ ...f, depositoOrigemId: e.target.value }))} style={inp}>
                        <option value="">— Selecione o depósito —</option>
                        {todosDepositos.map(d => (
                          <option key={d.id} value={d.id}>
                            {(d.fazenda_id === form.fazendaOrigemId ? "🟢 " : "🔴 ") + d.nome}
                          </option>
                        ))}
                      </SelectField>
                      <p style={{ fontSize: 10, color: "var(--text-3)", margin: "4px 0 0" }}>🟢 depósito da Fazenda Origem · 🔴 depósito de outra fazenda</p>
                    </>
                  )}
                </div>
                <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <div>
                    <label data-arato-label="true" style={lbl}>CNPJ/CPF Emitente</label>
                    <input
                      list="produtoresOrigemList"
                      value={form.cpfCnpjOrigem}
                      onChange={e => setForm(f => ({ ...f, cpfCnpjOrigem: e.target.value }))}
                      placeholder="Auto (editável) — digite pra buscar um produtor"
                      style={inp}
                      disabled={!form.fazendaOrigemId}
                    />
                    <datalist id="produtoresOrigemList">
                      {produtoresDestino.map(p => (
                        <option key={p.id} value={p.cpf_cnpj ?? ""} label={p.nome} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label data-arato-label="true" style={lbl}>IE Emitente</label>
                    <input
                      list="iesOrigemList"
                      value={form.ieOrigem}
                      onChange={e => setForm(f => ({ ...f, ieOrigem: e.target.value }))}
                      placeholder="Auto (editável)"
                      style={inp}
                      disabled={!form.fazendaOrigemId}
                    />
                    <datalist id="iesOrigemList">
                      {iesProdutorOrigem.map(ie => (
                        <option key={ie.id} value={ie.inscricao_estadual} label={`${ie.municipio ?? "—"} / ${ie.estado}`} />
                      ))}
                    </datalist>
                  </div>
                </div>
                <p style={{ fontSize: 10, color: "var(--text-3)", margin: "4px 0 0" }}>
                  Pré-preenchido com o cadastro fiscal da fazenda — a fazenda é só o local do estoque; edite se o responsável fiscal por esta transferência for outro produtor/IE.
                </p>
              </div>

              {/* Destino */}
              <div data-arato-dialog-body="true" data-arato-panel="true" style={{ border: "0.5px solid #DDE2EE", borderRadius: 10, padding: "14px 16px" }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#C9921B", marginBottom: 12, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  Destino
                </div>
                <div style={{ marginBottom: 10 }}>
                  <label data-arato-label="true" style={lbl}>Fazenda Destino *</label>
                  <SelectField value={form.fazendaDestinoId} onChange={e => setForm(f => ({ ...f, fazendaDestinoId: e.target.value, depositoDestinoId: "", cpfCnpjDestino: "", ieDestino: "" }))} style={inp}>
                    <option value="">— Selecione —</option>
                    {todasFazendas.filter(f => f.id !== form.fazendaOrigemId).map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}
                  </SelectField>
                </div>
                <div style={{ marginBottom: 10 }}>
                  <label data-arato-label="true" style={lbl}>Depósito Destino *</label>
                  {todosDepositos.length === 0 ? (
                    <p style={{ fontSize: 12, color: "#E24B4A", margin: 0 }}>
                      ⚠️ Nenhum depósito cadastrado. Cadastre em Cadastros → Depósitos antes de continuar.
                    </p>
                  ) : (
                    <>
                      <SelectField value={form.depositoDestinoId} onChange={e => setForm(f => ({ ...f, depositoDestinoId: e.target.value }))} style={inp}>
                        <option value="">— Selecione o depósito —</option>
                        {todosDepositos.map(d => (
                          <option key={d.id} value={d.id}>
                            {(d.fazenda_id === form.fazendaDestinoId ? "🟢 " : "🔴 ") + d.nome}
                          </option>
                        ))}
                      </SelectField>
                      <p style={{ fontSize: 10, color: "var(--text-3)", margin: "4px 0 0" }}>🟢 depósito da Fazenda Destino · 🔴 depósito de outra fazenda</p>
                    </>
                  )}
                </div>
                <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <div>
                    <label data-arato-label="true" style={lbl}>CNPJ/CPF Destinatário</label>
                    <input
                      list="produtoresDestinoList"
                      value={form.cpfCnpjDestino}
                      onChange={e => setForm(f => ({ ...f, cpfCnpjDestino: e.target.value }))}
                      placeholder="Auto (editável) — digite pra buscar um produtor"
                      style={inp}
                      disabled={!form.fazendaDestinoId}
                    />
                    <datalist id="produtoresDestinoList">
                      {produtoresDestino.map(p => (
                        <option key={p.id} value={p.cpf_cnpj ?? ""} label={p.nome} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label data-arato-label="true" style={lbl}>IE Destinatário</label>
                    <input
                      list="iesDestinoList"
                      value={form.ieDestino}
                      onChange={e => setForm(f => ({ ...f, ieDestino: e.target.value }))}
                      placeholder="Auto (editável)"
                      style={inp}
                      disabled={!form.fazendaDestinoId}
                    />
                    <datalist id="iesDestinoList">
                      {iesProdutorDestino.map(ie => (
                        <option key={ie.id} value={ie.inscricao_estadual} label={`${ie.municipio ?? "—"} / ${ie.estado}`} />
                      ))}
                    </datalist>
                  </div>
                </div>
                <p style={{ fontSize: 10, color: "var(--text-3)", margin: "4px 0 0" }}>
                  Pré-preenchido com o cadastro fiscal da fazenda — edite se a entrada for numa IE diferente da do produtor responsável.
                </p>
              </div>
            </div>

            {/* Config geral */}
            <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14, marginBottom: 16 }}>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>Data de Transferência</label>
                <InputData type="date" value={form.dataTransferencia} onChange={e => setForm(f => ({ ...f, dataTransferencia: e.target.value }))} style={inp} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={lbl}>CFOP — <span style={{ color: "#1A4870", fontWeight: 700 }}>{cfopCalculado}</span></label>
                <SelectField
                  value={form.cfopSufixo}
                  onChange={e => setForm(f => ({ ...f, cfopSufixo: e.target.value }))}
                  style={inp}
                  title="O prefixo 5 (mesmo estado) ou 6 (inter-estadual) é calculado automaticamente"
                >
                  {CFOP_OPCOES.map(o => (
                    <option key={o.sufixo} value={o.sufixo}>{o.label}</option>
                  ))}
                </SelectField>
              </div>
              <div data-arato-dialog-body="true" style={{ display: "flex", flexDirection: "column" }}>
                <label data-arato-label="true" style={lbl}>Opções</label>
                <label data-arato-label="true" style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", marginTop: 4 }}>
                  <input
                    type="checkbox"
                    checked={form.entradaAutomatica}
                    onChange={e => setForm(f => ({ ...f, entradaAutomatica: e.target.checked }))}
                  />
                  <span style={{ fontSize: 13, color: "#1a1a1a" }}>Entrada automática no destino</span>
                </label>
                <span style={{ fontSize: 11, color: "#888", marginTop: 3 }}>
                  {form.entradaAutomatica ? "✓ Estoque destino será creditado ao emitir" : "Entrada deve ser confirmada manualmente"}
                </span>
              </div>
            </div>

            {/* Itens */}
            <div data-arato-dialog-body="true" style={{ marginBottom: 16 }}>
              <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: "#1a1a1a" }}>Itens da Transferência</span>
                <OperationalButton data-arato-button="secondary" onClick={addItem} style={{ ...btn("#F4F6FA", "#111111"), border: "0.5px solid #111111" }}>+ Adicionar Item</OperationalButton>
              </div>
              {/* overflowX auto (e não hidden): a tabela tem 8 colunas de largura fixa — com hidden
                  a coluna Lote e o botão remover eram cortados e sumiam do modal */}
              <div data-arato-dialog-body="true" data-arato-grid-container="true" style={{ border: "0.5px solid #DDE2EE", borderRadius: 8, overflowX: "auto" }}>
                <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr>
                      {["Insumo *","Qtd *","Unidade","Custo Unit. (R$)","Valor Total","Variedade","Lote",""].map(h => (
                        <th key={h} style={{ ...th, fontSize: 11 }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {itens.map((it, i) => {
                      const insumoSel = todosInsumos.find(x => x.id === it.insumo_id);
                      const qtd = parseFloat(it.quantidade.replace(",", ".")) || 0;
                      const custo = parseFloat(it.custo_unitario.replace(",", ".")) || custoDoItem(insumoSel);
                      const total = qtd * custo;
                      const isSemente = insumoSel?.categoria === "semente";
                      return (
                        <tr key={i}>
                          <td style={td}>
                            <SelectBusca
                              value={it.insumo_id}
                              onChange={v => updateItem(i, "insumo_id", v)}
                              placeholder="— Selecione —"
                              style={{ ...inp, width: 190 }}
                              // Itens sem saldo também podem ser transferidos (decisão do dono 27/10/2026): aparecem depois
                              // dos que têm saldo, marcados "sem saldo"; a saída fica na fazenda de origem.
                              options={todosInsumos
                                .filter(ins => (insumoAtivo(ins) && !(ins as { mesclado_em?: string | null }).mesclado_em) || ins.id === it.insumo_id)
                                .sort((a, b) => Number((b.estoque ?? 0) > 0) - Number((a.estoque ?? 0) > 0) || a.nome.localeCompare(b.nome))
                                .map(ins => ({
                                  value: ins.id,
                                  label: (ins.estoque ?? 0) > 0
                                    ? `${ins.nome} (Est: ${(ins.estoque ?? 0).toFixed(2)} ${ins.unidade})`
                                    : `${ins.nome} (${ins.unidade}) — sem saldo`,
                                }))}
                            />
                            {it.insumo_id && (() => {
                              const { dono, comSaldo } = donoDoItem(it);
                              const un = insumoSel?.unidade ?? "";
                              if (!comSaldo.length) return <div style={{ fontSize: 10, color: "#B45309", marginTop: 2 }}>Sem saldo neste depósito em nenhuma fazenda — a saída fica na fazenda de origem.</div>;
                              return (
                                <div style={{ fontSize: 10, color: "var(--text-2)", marginTop: 2, maxWidth: 260 }}>
                                  Neste depósito: {comSaldo.map(([f, v]) => `${nomeFazenda(f)} ${v.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${un}`).join(" · ")}
                                  {comSaldo.length > 1 ? (
                                    <SelectField value={it.fazenda_estoque_id ?? ""} onChange={e => updateItem(i, "fazenda_estoque_id", e.target.value)}
                                      style={{ ...inp, width: 200, marginTop: 3, borderColor: dono ? undefined : "#E24B4A" }}>
                                      <option value="">{dono ? `Sai de: ${nomeFazenda(dono)}` : "Escolha de qual fazenda sai *"}</option>
                                      {comSaldo.map(([f]) => <option key={f} value={f}>Sai de: {nomeFazenda(f)}</option>)}
                                    </SelectField>
                                  ) : dono && dono !== form.fazendaOrigemId ? (
                                    <div style={{ color: "#1A4870", fontWeight: 600 }}>Sai do estoque de: {nomeFazenda(dono)}</div>
                                  ) : null}
                                </div>
                              );
                            })()}
                          </td>
                          <td style={td}>
                            <input type="text" value={it.quantidade} onChange={e => updateItem(i, "quantidade", e.target.value)} placeholder="0,000" style={{ ...inp, width: 78 }} />
                          </td>
                          <td style={td}>
                            <input type="text" value={it.unidade_medida} onChange={e => updateItem(i, "unidade_medida", e.target.value)} style={{ ...inp, width: 56 }} />
                          </td>
                          <td style={td}>
                            <input type="text" value={it.custo_unitario} onChange={e => updateItem(i, "custo_unitario", e.target.value)} placeholder={custo ? custo.toFixed(4) : "0,0000"} style={{ ...inp, width: 92 }} />
                          </td>
                          <td style={{ ...td, fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>
                            {total > 0 ? fmtBRL(total) : "—"}
                          </td>
                          <td style={td}>
                            {isSemente
                              ? <input type="text" value={it.variedade} onChange={e => updateItem(i, "variedade", e.target.value)} placeholder="Ex: TMG 7062" style={{ ...inp, width: 96 }} />
                              : <span style={{ color: "var(--text-3)", fontSize: 11 }}>—</span>}
                          </td>
                          <td style={td}>
                            {isSemente ? (() => {
                              const chave = `${it.insumo_id}|${donoDoItem(it).dono || form.fazendaOrigemId}|${form.depositoOrigemId}`;
                              const lotes = lotesPorInsumo[chave];
                              // Sem lote com saldo conhecido (dado legado sem rastreio, ou ainda carregando) → texto livre
                              if (!lotes || lotes.length === 0) {
                                return <input type="text" value={it.lote_semente} onChange={e => updateItem(i, "lote_semente", e.target.value)} placeholder="Ex: L2025-001" style={{ ...inp, width: 118 }} />;
                              }
                              const loteSel = lotes.find(l => l.lote === it.lote_semente);
                              const excedeSaldo = loteSel && qtd > loteSel.saldo + 0.01;
                              return (
                                <div>
                                  <SelectField value={it.lote_semente} onChange={e => updateItem(i, "lote_semente", e.target.value)} style={{ ...inp, width: 124, borderColor: excedeSaldo ? "#E24B4A" : undefined }}>
                                    <option value="">— Selecione o lote —</option>
                                    {lotes.map(l => (
                                      <option key={l.lote} value={l.lote}>{l.lote} — {l.saldo.toLocaleString("pt-BR")} kg</option>
                                    ))}
                                  </SelectField>
                                  {excedeSaldo && (
                                    <div style={{ fontSize: 9, color: "#E24B4A", marginTop: 2 }}>Excede o saldo do lote ({loteSel!.saldo.toLocaleString("pt-BR")} kg)</div>
                                  )}
                                </div>
                              );
                            })() : <span style={{ color: "var(--text-3)", fontSize: 11 }}>—</span>}
                          </td>
                          <td style={td}>
                            {itens.length > 1 && (
                              <OperationalButton data-arato-button="icon" onClick={() => removeItem(i)} style={btn("#FEF2F2", "#E24B4A")}>✕</OperationalButton>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </OperationalGrid>
              </div>
            </div>

            {/* Transporte */}
            <div data-arato-dialog-body="true" style={{ marginBottom: 20 }}>
              <div data-arato-dialog-body="true" style={{ fontSize: 11, fontWeight: 700, color: "#555", textTransform: "uppercase", letterSpacing: "0.05em", borderBottom: "0.5px solid #DDE2EE", paddingBottom: 6, marginBottom: 14 }}>
                Transporte (opcional)
              </div>
              <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr 70px 150px", gap: "10px 16px" }}>
                <div>
                  <label data-arato-label="true" style={lbl}>Transportadora</label>
                  <SelectField value={form.transportadoraId} onChange={e => setForm(f => ({ ...f, transportadoraId: e.target.value }))} style={inp}>
                    <option value="">— Sem transportadora —</option>
                    {transportadoras.map(t => (
                      <option key={t.id} value={t.id}>{t.razao_social || t.nome}</option>
                    ))}
                  </SelectField>
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Placa</label>
                  {/* Digite livre (sem precisar cadastrar) ou escolha uma sugestão do cadastro. */}
                  <input list="transf-est-veiculos" value={form.veiculoPlaca} maxLength={8}
                    onChange={e => {
                      const placa = e.target.value.toUpperCase();
                      const achado = veiculos.find(v => v.placa.toUpperCase() === placa.trim());
                      setForm(f => ({
                        ...f, veiculoPlaca: placa, veiculoId: achado?.id ?? "",
                        veiculoUfPlaca: achado?.uf_placa || achado?.uf || (f.veiculoId ? "" : f.veiculoUfPlaca),
                        // Com placa informada há transporte: "sem frete" deixa de valer
                        freteConta: placa.trim() && f.freteConta === "9" ? "0" : f.freteConta,
                      }));
                    }}
                    style={inp} placeholder="Escolha ou digite" />
                  <datalist id="transf-est-veiculos">
                    {veiculos.map(v => <option key={v.id} value={v.placa} />)}
                  </datalist>
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>UF</label>
                  <input value={form.veiculoUfPlaca} maxLength={2} onChange={e => setForm(f => ({ ...f, veiculoUfPlaca: e.target.value.toUpperCase() }))} style={inp} placeholder="MT" />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Frete por conta</label>
                  <SelectField value={form.freteConta} onChange={e => setForm(f => ({ ...f, freteConta: e.target.value }))} style={inp}>
                    <option value="0">0 - Emitente</option>
                    <option value="1">1 - Destinatário</option>
                    <option value="2">2 - Terceiros</option>
                    <option value="9">9 - Sem frete</option>
                  </SelectField>
                </div>
                <div style={{ gridColumn: "1 / -1" }}>
                  <label data-arato-label="true" style={lbl}>Motorista</label>
                  <CampoMotorista id="transf-est-motoristas" motoristas={motoristas} style={inp}
                    valor={{ motorista_id: form.motoristaId, motorista_nome: form.motoristaNome, motorista_cpf: form.motoristaCpf }}
                    onChange={v => setForm(f => ({ ...f, motoristaId: v.motorista_id, motoristaNome: v.motorista_nome, motoristaCpf: v.motorista_cpf }))} />
                </div>
              </div>
            </div>

            {/* Observação */}
            <div data-arato-dialog-body="true" style={{ marginBottom: 20 }}>
              <label data-arato-label="true" style={lbl}>Observação</label>
              <input type="text" value={form.observacao} onChange={e => setForm(f => ({ ...f, observacao: e.target.value }))} style={inp} placeholder="Motivo da transferência, referências…" />
            </div>

            {/* NF já emitida no sistema anterior — implantação de cliente */}
            {!editandoId && (
              <div data-arato-panel="true" style={{ marginBottom: 20, background: "#F4F6FA", border: "0.5px solid #DDE2EE", borderRadius: 10, padding: 14 }}>
                <label data-arato-label="true" style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 12, fontWeight: 600, color: "#333" }}>
                  <input type="checkbox" checked={form.historica} onChange={e => setForm(f => ({ ...f, historica: e.target.checked }))} />
                  📋 Esta NF de remessa já foi emitida no sistema anterior (implantação — não transmitir à SEFAZ)
                </label>
                {form.historica && (
                  <>
                    <div style={{ fontSize: 11, color: "#666", marginTop: 6, marginBottom: 10 }}>
                      Registra só o histórico: cria a movimentação de estoque (saída na origem, entrada no destino) com os dados da nota que o cliente já tinha. Nenhuma NF-e é transmitida à SEFAZ pelo Arato.
                    </div>
                    <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 2fr 1fr", gap: 10 }}>
                      <div>
                        <label data-arato-label="true" style={lbl}>Nº da NF</label>
                        <input type="text" value={form.nfNumeroHistorico} onChange={e => setForm(f => ({ ...f, nfNumeroHistorico: e.target.value }))} style={inp} placeholder="Ex: 12345" />
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Série</label>
                        <input type="text" value={form.nfSerieHistorico} onChange={e => setForm(f => ({ ...f, nfSerieHistorico: e.target.value }))} style={inp} placeholder="Ex: 1" />
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Chave de Acesso (opcional)</label>
                        <input type="text" value={form.nfChaveHistorico} onChange={e => setForm(f => ({ ...f, nfChaveHistorico: e.target.value.replace(/\D/g, "").slice(0, 44) }))} style={{ ...inp, fontFamily: "monospace" }} placeholder="44 dígitos" maxLength={44} />
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbl}>Data de Emissão</label>
                        <InputData type="date" value={form.dataEmissaoHistorica} onChange={e => setForm(f => ({ ...f, dataEmissaoHistorica: e.target.value }))} style={inp} />
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {erro && (
              <div style={{ padding: "10px 14px", background: "#FFF1F1", border: "0.5px solid #E24B4A", borderRadius: 8, fontSize: 12, color: "#B91C1C", marginBottom: 14 }}>
                {erro}
              </div>
            )}

            <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <OperationalButton data-arato-button="secondary" onClick={() => setModal(false)} style={{ ...btn("#F4F6FA", "#555"), border: "0.5px solid #DDE2EE" }}>
                Cancelar
              </OperationalButton>
              <OperationalButton data-arato-button="secondary" onClick={() => salvar("rascunho")} disabled={salvando} style={btn(form.historica ? "#C9921B" : "#111111")}>
                {salvando ? "…" : form.historica ? "📋 Registrar NF Histórica" : editandoId ? "Salvar Alterações" : "Salvar Transferência"}
              </OperationalButton>
            </div>
          </div>
        </div>
      )}

      {/* ── Preview DANFE (layout oficial sem código de barras) ──────────── */}
      {detalhe && (() => {
        const isRascunho = detalhe.status === "rascunho";
        const c = emitenteCfg;
        const itensD = detalhe.itens ?? [];
        const totalProd = itensD.reduce((s, it) => {
          const ins = todosInsumos.find(x => x.id === it.insumo_id);
          return s + (it.valor_total ?? (it.custo_unitario ?? custoDoItem(ins)) * it.quantidade);
        }, 0);

        // Monta infCpl
        const infCplPartes: string[] = [];
        if (c.inf_cpl_transferencia) infCplPartes.push(c.inf_cpl_transferencia.trim());
        if (c.inf_cpl_padrao) infCplPartes.push(c.inf_cpl_padrao.trim());
        if (c.inf_cpl_cnd) infCplPartes.push(c.inf_cpl_cnd.trim());
        // "icms_diferido_ativo" removido do preview de transferência 23/09/2026 — esse flag é o
        // tratamento de VENDA (CST 51, Decreto MT 4.540/2004); transferência usa CST 41 (não
        // tributado), sem diferimento nenhum a declarar. Ver lib/nfe/builder.ts (icmsRule).
        if (c.inf_cpl_base_reduzida) infCplPartes.push(c.inf_cpl_base_reduzida.trim());
        if (c.funrural_retido === "true") infCplPartes.push(c.inf_cpl_funrural || "Funrural retido pelo adquirente.");
        if (detalhe.observacao) infCplPartes.push(detalhe.observacao);
        const infCpl = infCplPartes.filter(Boolean).join(" ");

        // Dados de transporte
        const tData = detalhe as unknown as Record<string, string>;
        const transp  = transportadoras.find(t => t.id === tData.transportadora_id);
        const veiculo = veiculos.find(v => v.id === tData.veiculo_id);
        const motor   = motoristas.find(m => m.id === tData.motorista_id);
        const freteLabel: Record<string, string> = { "0": "0 - EMITENTE", "1": "1 - DESTINATÁRIO", "2": "2 - TERCEIROS", "9": "9 - SEM FRETE" };

        const B = "1px solid #aaa"; // borda DANFE
        const lbl: React.CSSProperties = { fontSize: 8, color: "#555", textTransform: "uppercase", letterSpacing: 0.3, display: "block", marginBottom: 2 };
        const val: React.CSSProperties = { fontSize: 11, color: "#000", fontWeight: 600 };
        const box = (label: string, value: string, style?: React.CSSProperties): React.ReactNode => (
          <div style={{ padding: "4px 6px", borderRight: B, ...style }}>
            <span style={lbl}>{label}</span>
            <span style={val}>{value || "—"}</span>
          </div>
        );
        const emitEndereco = [c.logradouro, c.numero, c.bairro].filter(Boolean).join(", ");
        const emitCidade = [c.municipio, c.uf_emitente].filter(Boolean).join(" / ");
        const d = destinatarioCfg;
        const destEndereco = [d.logradouro, d.numero, d.bairro].filter(Boolean).join(", ");

        return (
          <div data-arato-overlay="true" onClick={() => setDetalhe(null)} style={{
            position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 1000,
            display: "flex", alignItems: "flex-start", justifyContent: "center",
            padding: "20px 8px", overflowY: "auto",
          }}>
            <div data-arato-dialog="page" onClick={e => e.stopPropagation()} style={{ width: "min(860px, 99vw)", fontFamily: "Arial, sans-serif", fontSize: 11, color: "#000" }}>

              {/* Barra do sistema (fora do DANFE) */}
              <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: "#fff", background: isRascunho ? "#C9921B" : "#15803D", padding: "3px 10px", borderRadius: 4 }}>
                  {isRascunho ? "PRÉ-VISUALIZAÇÃO — RASCUNHO" : "NF-e AUTORIZADA"}
                </span>
                <div data-arato-dialog-body="true" style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  {detalhe.nf_chave && (
                    <a href={`/api/fiscal/danfe?chave=${detalhe.nf_chave}&fazenda_id=${detalhe.fazenda_origem_id}`}
                       target="_blank" rel="noopener noreferrer"
                       style={{ fontSize: 12, fontWeight: 700, color: "#fff", background: "#1A4870", padding: "3px 12px", borderRadius: 4, textDecoration: "none" }}>
                      DANFE PDF
                    </a>
                  )}
                  <OperationalButton data-arato-button="icon" onClick={() => setDetalhe(null)} style={{ fontSize: 20, background: "none", border: "none", cursor: "pointer", color: "#fff", lineHeight: 1 }}>✕</OperationalButton>
                </div>
              </div>

              {/* ── DANFE ── */}
              <div data-arato-dialog-body="true" style={{ background: "#fff", border: B, boxShadow: "0 4px 24px rgba(0,0,0,0.25)" }}>

                {/* Bloco 1: Cabeçalho — Emitente | DANFE | NF Número */}
                <div data-arato-dialog-body="true" style={{ display: "grid", gridTemplateColumns: "1fr 180px 160px", borderBottom: B }}>
                  {/* Emitente */}
                  <div style={{ padding: "8px 10px", borderRight: B }}>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>{c.razao_social || detalhe.fazenda_origem_nome}</div>
                    {emitEndereco && <div style={{ fontSize: 10, color: "#333", marginTop: 2 }}>{emitEndereco}</div>}
                    {emitCidade && <div style={{ fontSize: 10, color: "#333" }}>{emitCidade}{c.cep ? ` — CEP ${c.cep}` : ""}</div>}
                    {c.fone && <div style={{ fontSize: 10, color: "#333" }}>Fone: {c.fone}</div>}
                    <div style={{ marginTop: 4, display: "flex", gap: 16, flexWrap: "wrap" }}>
                      {c.cpf_cnpj_emitente && <span style={{ fontSize: 10 }}>CNPJ/CPF: <b>{c.cpf_cnpj_emitente}</b></span>}
                      {c.ie_emitente && <span style={{ fontSize: 10 }}>IE: <b>{c.ie_emitente}</b></span>}
                    </div>
                  </div>
                  {/* Centro: DANFE */}
                  <div style={{ padding: "8px 10px", borderRight: B, textAlign: "center" }}>
                    <div style={{ fontSize: 16, fontWeight: 900, letterSpacing: 2, color: "#000" }}>DANFE</div>
                    <div style={{ fontSize: 8, color: "#444", lineHeight: 1.4 }}>Documento Auxiliar da{"\n"}Nota Fiscal Eletrônica</div>
                    <div style={{ marginTop: 6, fontSize: 9, border: B, display: "inline-block", padding: "2px 8px" }}>
                      0 - ENTRADA &nbsp;&nbsp; <b>1 - SAÍDA ☑</b>
                    </div>
                    <div style={{ marginTop: 6, fontSize: 9, color: "#444" }}>Modelo <b>55</b> &nbsp; Série <b>001</b></div>
                  </div>
                  {/* Direita: Número */}
                  <div style={{ padding: "8px 10px", textAlign: "center" }}>
                    <div style={{ fontSize: 8, color: "#555" }}>NF-e Nº</div>
                    <div style={{ fontSize: 20, fontWeight: 900, letterSpacing: 1 }}>
                      {detalhe.nf_numero ? String(detalhe.nf_numero).padStart(9, "0") : "000.000.000"}
                    </div>
                    <div style={{ fontSize: 8, color: "#555", marginTop: 4 }}>Folha 1/1</div>
                    {isRascunho && <div style={{ marginTop: 6, fontSize: 9, color: "#C9921B", fontWeight: 700 }}>⚠ RASCUNHO</div>}
                  </div>
                </div>

                {/* Bloco 2: Natureza da Operação | Protocolo */}
                <div data-arato-dialog-body="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", borderBottom: B }}>
                  {box("NATUREZA DA OPERAÇÃO", "Transferência de Insumos entre Estabelecimentos")}
                  <div style={{ padding: "4px 6px" }}>
                    <span style={lbl}>PROTOCOLO DE AUTORIZAÇÃO DE USO</span>
                    <span style={val}>{detalhe.nf_chave ? `Autorizada — ${fmtData(detalhe.data_emissao ?? detalhe.data_transferencia ?? "")}` : "Aguardando autorização SEFAZ"}</span>
                  </div>
                </div>

                {/* Bloco 3: Chave de Acesso */}
                <div data-arato-dialog-body="true" style={{ padding: "4px 8px", borderBottom: B, background: "#f9f9f9" }}>
                  <span style={lbl}>CHAVE DE ACESSO</span>
                  <span style={{ fontSize: 10, fontFamily: "monospace", letterSpacing: 1, color: "#000" }}>
                    {detalhe.nf_chave
                      ? detalhe.nf_chave.replace(/(\d{4})/g, "$1 ").trim()
                      : "0000 0000 0000 0000 0000 0000 0000 0000 0000 0000 0000   (gerada após emissão)"}
                  </span>
                </div>

                {/* Bloco 4: Destinatário */}
                <div data-arato-dialog-body="true" style={{ borderBottom: B }}>
                  <div style={{ padding: "3px 8px", background: "#eee", borderBottom: B }}>
                    <span style={{ fontSize: 9, fontWeight: 700, textTransform: "uppercase" }}>DESTINATÁRIO / REMETENTE</span>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr", borderBottom: B }}>
                    {box("NOME / RAZÃO SOCIAL", d.razao_social || detalhe.fazenda_destino_nome || "—")}
                    {box("CNPJ / CPF", detalhe.cpf_cnpj_destino || d.cpf_cnpj_emitente || "—")}
                    {box("DATA DE EMISSÃO", fmtData(detalhe.data_transferencia), { borderRight: "none" })}
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 80px", borderBottom: B }}>
                    {box("ENDEREÇO", destEndereco || (detalhe.deposito_destino_nome && detalhe.deposito_destino_nome !== "—" ? detalhe.deposito_destino_nome : "—"))}
                    {box("BAIRRO / DISTRITO", d.bairro ?? "—")}
                    {box("CEP", d.cep ?? "—")}
                    {box("DATA DE ENTRADA/SAÍDA", "—", { borderRight: "none" })}
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 60px 1fr", borderBottom: "none" }}>
                    {box("MUNICÍPIO", d.municipio ?? "—")}
                    {box("UF", d.uf_emitente ?? "—")}
                    {box("FONE", d.fone ?? "—")}
                    {box("INSCRIÇÃO ESTADUAL", detalhe.ie_destino || d.ie_emitente || "Isento", { borderRight: "none" })}
                  </div>
                </div>

                {/* Bloco 5: Cálculo do Imposto */}
                <div data-arato-dialog-body="true" style={{ borderBottom: B }}>
                  <div style={{ padding: "3px 8px", background: "#eee", borderBottom: B }}>
                    <span style={{ fontSize: 9, fontWeight: 700, textTransform: "uppercase" }}>CÁLCULO DO IMPOSTO</span>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)" }}>
                    {box("BC ICMS", "0,00")}
                    {box("VLR ICMS", "0,00")}
                    {box("BC ICMS ST", "0,00")}
                    {box("VLR ICMS ST", "0,00")}
                    {box("VLR IPI", "0,00")}
                    {box("DESCONTO", "0,00")}
                    {box("VLR TOTAL DA NF", totalProd ? fmtBRL(totalProd) : "0,00", { borderRight: "none", fontWeight: 700 })}
                  </div>
                </div>

                {/* Bloco 6: Transportador */}
                <div data-arato-dialog-body="true" style={{ borderBottom: B }}>
                  <div style={{ padding: "3px 8px", background: "#eee", borderBottom: B }}>
                    <span style={{ fontSize: 9, fontWeight: 700, textTransform: "uppercase" }}>TRANSPORTADOR / VOLUMES TRANSPORTADOS</span>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr", borderBottom: B }}>
                    {box("RAZÃO SOCIAL", transp ? (transp.razao_social || transp.nome || "—") : "—")}
                    {box("FRETE POR CONTA", freteLabel[tData.frete_conta ?? "9"] ?? "9 - SEM FRETE")}
                    {box("CÓDIGO ANTT / RNTRC", transp?.rntrc ?? "—")}
                    {box("PLACA DO VEÍCULO", veiculo?.placa ?? tData.veiculo_placa ?? "—", { borderRight: "none" })}
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr" }}>
                    {box("MOTORISTA", motor?.nome ?? tData.motorista_nome ?? "—")}
                    {box("CPF MOTORISTA", motor?.cpf ?? tData.motorista_cpf ?? "—")}
                    {box("TIPO VEÍCULO", veiculo?.tipo ?? "—")}
                    {box("RNTRC VEÍCULO", veiculo?.rntrc ?? "—", { borderRight: "none" })}
                  </div>
                </div>

                {/* Bloco 7: Dados dos Produtos */}
                <div data-arato-dialog-body="true" style={{ borderBottom: B }}>
                  <div style={{ padding: "3px 8px", background: "#eee", borderBottom: B }}>
                    <span style={{ fontSize: 9, fontWeight: 700, textTransform: "uppercase" }}>DADOS DOS PRODUTOS / SERVIÇOS</span>
                  </div>
                  <div data-arato-grid-container="true" style={{ overflowX: "auto" }}>
                    <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 10 }}>
                      <thead>
                        <tr>
                          {["CÓD.","DESCRIÇÃO DO PRODUTO / SERVIÇO","NCM/SH","O/CST","CFOP","UN","QTD","VLR UNIT.","VLR TOTAL","BC ICMS","VLR ICMS","VLR IPI","AL ICMS","AL IPI"].map((h, i) => (
                            <th key={h} style={{ padding: "3px 4px", fontSize: 8, fontWeight: 700, background: "#f0f0f0", borderRight: B, borderBottom: B, textAlign: i > 5 ? "right" : "left", whiteSpace: "nowrap" }}>
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {itensD.map((it, idx) => {
                          const ins = todosInsumos.find(x => x.id === it.insumo_id);
                          const nome = ins?.nome ?? it.insumo_id;
                          const vlUnit = it.custo_unitario ?? custoDoItem(ins);
                          const vlTotal = it.valor_total ?? vlUnit * it.quantidade;
                          const tdSt: React.CSSProperties = { padding: "3px 4px", borderRight: B, borderBottom: idx < itensD.length - 1 ? B : "none", verticalAlign: "top" };
                          return (
                            <tr key={it.id ?? idx}>
                              <td style={tdSt}>{(idx + 1).toString().padStart(3, "0")}</td>
                              <td style={{ ...tdSt, fontWeight: 600, minWidth: 160 }}>
                                {nome}
                                {it.variedade && <div style={{ fontSize: 9, color: "#666", fontWeight: 400 }}>Variedade: {it.variedade}</div>}
                                {it.lote_semente && <div style={{ fontSize: 9, color: "#666", fontWeight: 400 }}>Lote: {it.lote_semente}</div>}
                              </td>
                              <td style={tdSt}>—</td>
                              <td style={tdSt}>051</td>
                              <td style={tdSt}>{detalhe.cfop}</td>
                              <td style={tdSt}>{it.unidade_medida}</td>
                              <td style={{ ...tdSt, textAlign: "right" }}>{it.quantidade.toFixed(3)}</td>
                              <td style={{ ...tdSt, textAlign: "right" }}>{vlUnit ? vlUnit.toFixed(2) : "0,00"}</td>
                              <td style={{ ...tdSt, textAlign: "right", fontWeight: 600 }}>{vlTotal ? vlTotal.toFixed(2) : "0,00"}</td>
                              <td style={{ ...tdSt, textAlign: "right" }}>0,00</td>
                              <td style={{ ...tdSt, textAlign: "right" }}>0,00</td>
                              <td style={{ ...tdSt, textAlign: "right" }}>0,00</td>
                              <td style={{ ...tdSt, textAlign: "right" }}>0%</td>
                              <td style={{ ...tdSt, textAlign: "right", borderRight: "none" }}>0%</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </OperationalGrid>
                  </div>
                </div>

                {/* Bloco 8: Totais dos Produtos */}
                <div data-arato-dialog-body="true" style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", borderBottom: B }}>
                  {box("BC ICMS", "0,00")}
                  {box("VLR ICMS", "0,00")}
                  {box("BC ICMS ST", "0,00")}
                  {box("VLR ICMS ST", "0,00")}
                  {box("VLR IPI", "0,00")}
                  {box("DESCONTO", "0,00")}
                  <div style={{ padding: "4px 6px", background: "#f0f0f0" }}>
                    <span style={lbl}>VLR TOTAL DA NF</span>
                    <span style={{ ...val, fontSize: 14 }}>{totalProd ? fmtBRL(totalProd) : "0,00"}</span>
                  </div>
                </div>

                {/* Bloco 9: Informações Complementares */}
                <div data-arato-dialog-body="true" style={{ display: "grid", gridTemplateColumns: "3fr 1fr", borderBottom: "none" }}>
                  <div style={{ padding: "6px 8px", borderRight: B }}>
                    <span style={lbl}>INFORMAÇÕES COMPLEMENTARES</span>
                    {infCpl ? (
                      <div style={{ fontSize: 10, lineHeight: 1.6, color: "#000", marginTop: 2 }}>{infCpl}</div>
                    ) : (
                      <div style={{ fontSize: 10, color: "#aaa", fontStyle: "italic", marginTop: 2 }}>
                        Nenhum texto configurado.{" "}
                        <a href="/configuracoes/modulos?aba=fiscal" target="_blank" style={{ color: "#1A4870" }}>
                          Configurar em Parâmetros do Sistema → Fiscal
                        </a>
                      </div>
                    )}
                  </div>
                  <div style={{ padding: "6px 8px" }}>
                    <span style={lbl}>RESERVADO AO FISCO</span>
                    <div style={{ fontSize: 10, color: "#ccc", fontStyle: "italic" }}>&nbsp;</div>
                  </div>
                </div>
              </div>

              {/* Botões do sistema */}
              <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 10 }}>
                {isRascunho && (
                  <OperationalButton data-arato-button="secondary" onClick={() => { setDetalhe(null); abrirEditar(detalhe); }} style={{ ...btn("#1A4870") }}>
                    Editar Rascunho
                  </OperationalButton>
                )}
                <OperationalButton data-arato-button="secondary" onClick={() => setDetalhe(null)} style={{ padding: "8px 20px", background: "#fff", border: "1px solid #ccc", borderRadius: 6, fontSize: 13, cursor: "pointer", color: "#333" }}>
                  Fechar
                </OperationalButton>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
    </>
  );
}
