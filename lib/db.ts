import { ogAceitaDocumento, type DocEntrada } from "./og-documentos";
import { lerPaginas } from "./paginar";
import { confirmarEmissaoPersistida } from "./fiscal/requisicao";
import { fetchFinanceiro } from "./financeiro/requisicao";
import { carregarPagamentosAdiantamentos, geraMovimentoBancario } from "./financeiro/adiantamentos-fornecedor";
/**
 * Arato — camada de acesso a dados
 * Todas as queries ao Supabase ficam aqui.
 * Os componentes importam essas funções e não chamam supabase diretamente.
 */

import { ehRetornoBemTerceiro } from "./fiscal/retorno-bem-terceiro";
import { motivoBloqueioExclusao, notaDoTitulo } from "./financeiro/bloqueio-exclusao";
import { statusDoContrato } from "./financeiro/refinanciamento";
import { cotacaoDoContrato } from "./financeiro/moeda";
import { itemDoCliente } from "./estoque/duplicados";
import { falharSeErro } from "./db-util";
import type { RomaneioParaTotal } from "./colheita/totais";
import { unificarPremiacoes, type OrigemPremiacao } from "./folha/premiacoes-origem";
import { ajustarSaldoPedidoNoFC } from "./financeiro/saldo-pedido";
import { ptaxDoDiaQualquerLado } from "./financeiro/ptax";
import { excluirTitulosDaNf } from "./financeiro/titulos-nf";
import { ncmPadraoDoProduto } from "./fiscal/ncm-produtos";
import { cobrancaDaNf } from "./fiscal/cfop-cobranca";
import { alocarRemessa, statusSaldoVef, type SaldoVef } from "./estoque/entrega-futura";
import { hojeLocal } from "./data-local";
import { atualizarSituacaoDevolucao, compensarDevolucao } from "./fiscal/devolucao-compensacao";
import { supabase } from "./supabase";
import type { DepositosDaTransferencia } from "./estoque/rotulo-transferencia";
import { rotularCiclos } from "./ciclos/visao-cliente";
import { validarItensBordero, vincularItensBordero } from "./financeiro/vincular-bordero";
import { cached, invalidateCache } from "./cache";
import { vencimentoSalario } from "./folha-calculo";
import type { Funcao, Conta, Fazenda, Talhao, Safra, Operacao, Insumo, MovimentacaoEstoque, Lancamento, Contrato, ContratoItem, ContratoCessaoDebito, Romaneio, RomaneioEntrada, NotaFiscal, Simulacao, Empresa, ContaBancaria, Produtor, ProdutorIE, MatriculaImovel, Pessoa, AnoSafra, Ciclo, Maquina, Veiculo, BombaCombustivel, Funcionario, FuncionarioPremiacao, FuncionarioFerias, GrupoUsuario, Usuario, Deposito, Benfeitoria, HistoricoManutencao, NfEntrada, NfEntradaItem, EstoqueTerceiro, ContratoFinanceiro, ParcelaLiberacao, ParcelaPagamento, GarantiaContrato, CentroCustoContrato, Arrendamento, ArrendamentoMatricula, LogSistema, PrincipioAtivo, NomeComercial, PASaldo, MovimentacaoPA, NfImportadaSieg, NfImportadaItemSieg, RegraClassificacaoNf, ConfiguracaoAutomacao, EmpresaAplicadora, AplicacaoAerea, AplicacaoAereaTalhao, AplicacaoAereaItem } from "./supabase";
import { alocarEntregaPorLinha, linhasSemConversao, statusPorEntrega } from "./compras/entrega-pedido";
import { recalcularEntregaPedido } from "./compras/recalcular-entrega-pedido";

// ————————————————————————————————————————
// LOGS DE AUDITORIA
// ————————————————————————————————————————

export async function registrarLog(
  fazendaId: string,
  acao: LogSistema["acao"],
  modulo: string,
  descricao: string,
  opts?: {
    usuarioId?: string;
    usuarioNome?: string;
    usuarioEmail?: string;
    entidade?: string;
    entidadeId?: string;
    dadosDepois?: Record<string, unknown>;
  }
): Promise<void> {
  // Fire-and-forget: nunca bloqueia a operação principal
  supabase.from("logs_sistema").insert({
    fazenda_id: fazendaId,
    acao,
    modulo,
    descricao,
    usuario_id:    opts?.usuarioId   ?? null,
    usuario_nome:  opts?.usuarioNome ?? null,
    usuario_email: opts?.usuarioEmail ?? null,
    entidade:      opts?.entidade    ?? null,
    entidade_id:   opts?.entidadeId  ?? null,
    dados_depois:  opts?.dadosDepois ?? null,
  }).then(({ error }) => {
    if (error) console.warn("[log] falha ao registrar:", error.message);
  });
}

export async function listarLogs(
  fazendaId: string,
  modulo?: string,
  limite = 200
): Promise<LogSistema[]> {
  let q = supabase.from("logs_sistema").select("*").eq("fazenda_id", fazendaId).order("created_at", { ascending: false }).limit(limite);
  if (modulo) q = q.eq("modulo", modulo);
  const { data } = await q;
  return (data ?? []) as LogSistema[];
}

// ————————————————————————————————————————
// CONTAS TENANT (entidade raiz do SaaS)
// ————————————————————————————————————————

export async function criarContaTenant(c: Omit<Conta, "id" | "created_at">): Promise<Conta> {
  const { data, error } = await supabase.from("contas").insert(c).select().single();
  if (error) throw error;
  return data;
}

export async function listarContasTenant(): Promise<Conta[]> {
  const { data, error } = await supabase.from("contas").select("*").order("nome");
  if (error) throw error;
  return data ?? [];
}

export async function listarContasAdmin(): Promise<(Conta & { fazendas_count: number })[]> {
  const { data, error } = await supabase
    .from("contas")
    .select("*, fazendas(id)")
    .order("nome");
  if (error) throw error;
  return (data ?? []).map((c: Conta & { fazendas?: { id: string }[] }) => ({
    ...c,
    fazendas_count: Array.isArray(c.fazendas) ? c.fazendas.length : 0,
    fazendas: undefined,
  }));
}

export async function atualizarConta(id: string, campos: Partial<Omit<Conta, "id" | "created_at">>): Promise<void> {
  const { error } = await supabase.from("contas").update(campos).eq("id", id);
  if (error) throw error;
}

// ————————————————————————————————————————
// FAZENDAS
// ————————————————————————————————————————

export async function listarFazendas(id?: string): Promise<Fazenda[]> {
  let q = supabase.from("fazendas").select("*").order("nome");
  if (id) {
    // Resolve TODAS as fazendas da mesma conta da fazenda informada — nunca uma única
    // fazenda. Antes fazia .eq("id", id) e devolvia sempre 1 registro; nenhum dos ~8
    // call sites do projeto queria esse comportamento — todos esperavam a lista completa
    // da conta e, por causa disso, tinham o seletor de fazenda silenciosamente desligado
    // (Contratos, Compras, Expedição, Propriedades, Financeiro/Seguros e Contratos, Lavoura).
    const { data: faz } = await supabase.from("fazendas").select("conta_id").eq("id", id).maybeSingle();
    if (faz?.conta_id) {
      q = q.eq("conta_id", faz.conta_id);
    } else {
      q = q.eq("id", id); // fallback: fazenda órfã, sem conta_id conhecida
    }
  } else {
    // Acesso por conta (não por usuário individual) — múltiplos usuários por conta, múltiplas fazendas por conta
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return [];
    const { data: perfil } = await supabase.from("perfis").select("conta_id, role").eq("user_id", user.id).maybeSingle();
    const role = perfil?.role ?? "";
    const isRaccotlo = role === "raccotlo" || role === "raccotlo_gestor" || role === "raccotlo_seletor" || role === "raccotlo_operacional";

    if (isRaccotlo) {
      // IMPORTANTE: verifica role ANTES de conta_id — raccotlo staff pode ter conta_id
      // de um cliente específico no perfil (ex: Gino está no perfil do Grupo Ogliari),
      // mas ao navegar entre clientes deve usar o cliente ativo do localStorage.
      const clienteContaId = typeof window !== "undefined"
        ? localStorage.getItem("raccotlo_cliente_conta_id")
        : null;
      if (clienteContaId && !clienteContaId.startsWith("sem_conta_")) {
        q = q.eq("conta_id", clienteContaId);
      } else {
        return []; // Sem cliente selecionado — retorna vazio para não vazar dados
      }
    } else if (perfil?.conta_id) {
      q = q.eq("conta_id", perfil.conta_id);
    } else {
      // Fallback para contas legadas ainda sem conta_id: filtra por owner_user_id
      q = q.eq("owner_user_id", user.id);
    }
  }
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

// Variante que aceita conta_id/fazenda_id já conhecidos — evita lookup auth interno
export async function listarFazendasDaConta(conta_id?: string | null, fazenda_id_fallback?: string | null): Promise<Fazenda[]> {
  return cached(`fazendas:${conta_id ?? ""}:${fazenda_id_fallback ?? ""}`, async () => {
    if (conta_id) {
      const { data, error } = await supabase.from("fazendas").select("*").eq("conta_id", conta_id).order("nome");
      if (!error && data?.length) return data;
    }
    if (fazenda_id_fallback) {
      const ids = await resolverFazendaIdsDaConta(fazenda_id_fallback);
      if (ids.length) {
        const { data } = await supabase.from("fazendas").select("*").in("id", ids).order("nome");
        if (data?.length) return data ?? [];
      }
      // último fallback: só a fazenda ativa
      const { data } = await supabase.from("fazendas").select("*").eq("id", fazenda_id_fallback);
      return data ?? [];
    }
    return listarFazendas();
  });
}

export async function criarFazenda(f: Omit<Fazenda, "id" | "created_at">): Promise<Fazenda> {
  const res = await fetch("/api/fazenda/salvar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(f),
  });
  const json = await res.json();
  if (!res.ok || json.error) throw new Error(json.error ?? "Erro ao criar fazenda.");
  invalidateCache("fazendas");
  return json.data as Fazenda;
}

export async function atualizarFazenda(id: string, f: Partial<Fazenda>): Promise<void> {
  const res = await fetch("/api/fazenda/salvar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, ...f }),
  });
  const json = await res.json();
  if (!res.ok || json.error) throw new Error(json.error ?? "Erro ao salvar fazenda.");
  invalidateCache("fazendas");
}

export async function excluirFazenda(id: string): Promise<void> {
  const { error } = await supabase.from("fazendas").delete().eq("id", id);
  if (error) throw error;
  invalidateCache("fazendas");
}

// ————————————————————————————————————————
// TALHÕES
// ————————————————————————————————————————

export async function listarTalhoes(fazenda_id: string | string[]): Promise<Talhao[]> {
  const { data, error } = await supabase.from("talhoes").select("*").in("fazenda_id", Array.isArray(fazenda_id) ? fazenda_id : [fazenda_id]).order("nome");
  if (error) throw error;
  return data ?? [];
}

export async function criarTalhao(t: Omit<Talhao, "id" | "created_at">): Promise<Talhao> {
  const { area_plantada_ha, ...rest } = t;
  const { data, error } = await supabase.from("talhoes").insert(rest).select().single();
  if (error) throw error;
  // Salva area_plantada_ha separadamente via rpc para contornar cache de schema desatualizado
  if (area_plantada_ha != null) {
    await supabase.rpc("set_talhao_area_plantada", { p_id: data.id, p_area: area_plantada_ha }).then(r => {
      if (r.error) {
        // Fallback: tenta update direto (funciona quando cache já foi recarregado)
        supabase.from("talhoes").update({ area_plantada_ha } as Partial<Talhao>).eq("id", data.id);
      }
    });
  }
  return { ...data, area_plantada_ha: area_plantada_ha ?? undefined };
}

export async function atualizarTalhao(id: string, t: Partial<Talhao>): Promise<void> {
  const { area_plantada_ha, ...rest } = t;
  if (Object.keys(rest).length > 0) {
    const { error } = await supabase.from("talhoes").update(rest).eq("id", id);
    if (error) throw error;
  }
  if (area_plantada_ha != null) {
    await supabase.rpc("set_talhao_area_plantada", { p_id: id, p_area: area_plantada_ha }).then(r => {
      if (r.error) {
        supabase.from("talhoes").update({ area_plantada_ha } as Partial<Talhao>).eq("id", id);
      }
    });
  }
}

export async function excluirTalhao(id: string): Promise<void> {
  await falharSeErro(supabase.from("talhao_arrendamentos").delete().eq("talhao_id", id), "excluir talhao_arrendamentos");
  const { error } = await supabase.from("talhoes").delete().eq("id", id);
  if (error) throw error;
}

export async function listarArrendamentosTalhao(talhao_id: string): Promise<string[]> {
  const res = await fetch(`/api/talhao-arrendamentos?talhao_id=${talhao_id}`);
  if (!res.ok) return [];
  const json = await res.json();
  return json.ids ?? [];
}

// Retorna ids de arrendamentos já vinculados a outros talhões da mesma fazenda
export async function listarArrendamentosUsadosFazenda(fazenda_id: string, exclude_talhao_id?: string): Promise<string[]> {
  const url = `/api/talhao-arrendamentos?fazenda_id=${fazenda_id}${exclude_talhao_id ? `&exclude_talhao=${exclude_talhao_id}` : ""}`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const json = await res.json();
  return json.ids ?? [];
}

export async function salvarArrendamentosTalhao(talhao_id: string, arrendamento_ids: string[]): Promise<void> {
  const res = await fetch("/api/talhao-arrendamentos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ talhao_id, arrendamento_ids }),
  });
  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    throw new Error(json.error ?? "Erro ao salvar arrendamentos do talhão");
  }
}

// ————————————————————————————————————————
// TALHÃO — DOCUMENTAÇÃO (matrículas e CARs)
// ————————————————————————————————————————

export async function listarDocumentacaoTalhao(talhao_id: string): Promise<{ matricula_ids: string[]; car_ids: string[] }> {
  const res = await fetch(`/api/talhao-documentacao?talhao_id=${talhao_id}`);
  if (!res.ok) return { matricula_ids: [], car_ids: [] };
  return res.json();
}

export async function salvarDocumentacaoTalhao(talhao_id: string, matricula_ids: string[], car_ids: string[]): Promise<void> {
  const res = await fetch("/api/talhao-documentacao", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ talhao_id, matricula_ids, car_ids }),
  });
  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    throw new Error(json.error ?? "Erro ao salvar documentação do talhão");
  }
}

// ————————————————————————————————————————
// SAFRAS
// ————————————————————————————————————————

export async function listarSafras(fazenda_id: string | string[]): Promise<Safra[]> {
  const { data, error } = await supabase.from("safras").select("*").in("fazenda_id", Array.isArray(fazenda_id) ? fazenda_id : [fazenda_id]).order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function criarSafra(s: Omit<Safra, "id" | "created_at">): Promise<Safra> {
  const { data, error } = await supabase.from("safras").insert(s).select().single();
  if (error) throw error;
  return data;
}

export async function atualizarSafra(id: string, s: Partial<Safra>): Promise<void> {
  const { error } = await supabase.from("safras").update(s).eq("id", id);
  if (error) throw error;
}
export async function excluirSafra(id: string): Promise<void> {
  const { error } = await supabase.from("safras").delete().eq("id", id);
  if (error) throw error;
}

// ————————————————————————————————————————
// OPERAÇÕES DE LAVOURA
// ————————————————————————————————————————

export async function listarOperacoes(safra_id: string): Promise<Operacao[]> {
  const { data, error } = await supabase
    .from("operacoes")
    .select("*")
    .eq("safra_id", safra_id)
    .order("data_prev");
  if (error) throw error;
  return data ?? [];
}

export async function criarOperacao(o: Omit<Operacao, "id" | "created_at">): Promise<Operacao> {
  const { data, error } = await supabase.from("operacoes").insert(o).select().single();
  if (error) throw error;
  return data;
}

export async function atualizarOperacao(id: string, o: Partial<Operacao>): Promise<void> {
  const { error } = await supabase.from("operacoes").update(o).eq("id", id);
  if (error) throw error;
}

// ————————————————————————————————————————
// INSUMOS
// ————————————————————————————————————————

// Leituras de estoque aceitam uma fazenda ou várias (modo "Todas as fazendas")
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const filtroFazenda = (q: any, f: string | string[]) =>
  Array.isArray(f) ? q.in("fazenda_id", f) : q.eq("fazenda_id", f);

// O CADASTRO de insumo é por conta_id (o mesmo produto usado por qualquer
// fazenda do cliente); só o ESTOQUE (via movimentacoes_estoque.fazenda_id) é
// por fazenda. listarInsumos recebe fazenda(s) por conveniência (é o que as
// telas têm em mãos), mas resolve pra conta e devolve o catálogo inteiro do
// cliente — sem isso, um insumo cadastrado a partir de uma fazenda nunca
// aparece pra seleção nas outras fazendas do mesmo cliente, e uma
// transferência entre fazendas do cliente gera cadastro duplicado. Corrigido
// 23/09/2026 — ver Seção "conta_id NUNCA fazenda_id" no histórico do projeto.
export async function listarInsumos(fazenda_id: string | string[]): Promise<Insumo[]> {
  const fazendaIds = Array.isArray(fazenda_id) ? fazenda_id : [fazenda_id];
  const { data: fzs } = await supabase.from("fazendas").select("id, conta_id").in("id", fazendaIds);
  const contaIds = Array.from(new Set((fzs ?? []).map(f => f.conta_id).filter(Boolean))) as string[];

  if (contaIds.length > 0) {
    const { data: fzsConta } = await supabase.from("fazendas").select("id").in("conta_id", contaIds);
    const idsConta = (fzsConta ?? []).map((f: { id: string }) => f.id);
    // Paginado: o Supabase devolve no máximo 1.000 linhas — catálogo maior perdia itens em silêncio.
    const ids = idsConta.length > 0 ? idsConta : fazendaIds;
    const todos: Insumo[] = [];
    for (let de = 0; ; de += 1000) {
      const { data, error } = await supabase.from("insumos").select("*").in("fazenda_id", ids).order("nome").order("id").range(de, de + 999);
      if (error) throw error;
      todos.push(...((data ?? []) as Insumo[]));
      if ((data ?? []).length < 1000) return semMesclados(todos);
    }
  }

  // Legado: fazenda sem conta_id (não deveria acontecer hoje) — mantém filtro antigo
  const { data, error } = await filtroFazenda(supabase.from("insumos").select("*"), fazenda_id).order("nome");
  if (error) throw error;
  return data ?? [];
}

// Cadastro mesclado em outro (fase 2 do item por cliente) fica inativo, com saldo zero e todo o histórico no item que
// ficou — não aparece mais em lista nenhuma. Filtro aqui (não na consulta) para funcionar antes e depois da Seção 366.
const semMesclados = (lista: Insumo[]) => lista.filter(i => !(i as { mesclado_em?: string | null }).mesclado_em);

// Busca insumos de TODAS as fazendas da conta — catálogo compartilhado
// fazendaIdFallback: obrigatório para admins raccotlo (conta_id = NULL no perfil deles)
export async function listarInsumosParaConta(contaIdDireto?: string | null, fazendaIdFallback?: string): Promise<Insumo[]> {
  let contaId: string | null = contaIdDireto ?? null;

  // Se não temos contaId direto (ex: raccotlo admin), resolve pela fazenda ativa
  if (!contaId && fazendaIdFallback) {
    const { data: faz } = await supabase.from("fazendas").select("conta_id").eq("id", fazendaIdFallback).maybeSingle();
    contaId = faz?.conta_id ?? null;
  }

  // Último recurso: tenta via perfil do usuário logado (legado)
  if (!contaId) {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      const { data: perfil } = await supabase.from("perfis").select("conta_id").eq("user_id", user.id).maybeSingle();
      contaId = perfil?.conta_id ?? null;
    }
  }

  if (!contaId) return [];

  const { data: fzs } = await supabase.from("fazendas").select("id").eq("conta_id", contaId);
  const ids = (fzs ?? []).map((f: { id: string }) => f.id);
  if (ids.length === 0) return [];

  // Paginado (catálogo pode passar de 1.000 itens) e sem os cadastros já mesclados em outro (Seção 366).
  const todos: Insumo[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase.from("insumos").select("*").in("fazenda_id", ids).order("nome").order("id").range(de, de + 999);
    if (error) throw error;
    todos.push(...((data ?? []) as Insumo[]));
    if ((data ?? []).length < 1000) return semMesclados(todos);
  }
}

// Insumo desativado (ativo=false) some dos seletores de uso (NF, pedido, lavoura),
// mas segue nas listas de histórico/Kardex/Posição. `ativo` ausente = ativo (compatível
// com banco sem a coluna, antes da Seção 337).
export const insumoAtivo = (i: { ativo?: boolean | null }) => i.ativo !== false;

// Normaliza nome de insumo para comparação: remove acento, caixa, pontuação e
// artigos comuns ("de"/"do"/"da") — pega duplicatas como "SEM. SOJA BRS 8381"
// vs "SEM. DE SOJA BRS 8381" que uma comparação exata (ilike) não detecta.
// Exportada pra tela de revisão de duplicados (app/estoque) usar o mesmo critério.
export function normalizarNomeInsumo(nome: string): string {
  return nome
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(de|do|da|dos|das)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export async function criarInsumo(i: Omit<Insumo, "id" | "created_at">): Promise<Insumo> {
  // Checagem de duplicado é por conta (mesmo catálogo compartilhado entre as
  // fazendas do cliente) — não só na fazenda que está cadastrando agora.
  let fazendaIdsConta: string[] = [i.fazenda_id];
  const { data: fazAtualRow } = await supabase.from("fazendas").select("conta_id").eq("id", i.fazenda_id).maybeSingle();
  if (fazAtualRow?.conta_id) {
    const { data: fzsConta } = await supabase.from("fazendas").select("id").eq("conta_id", fazAtualRow.conta_id);
    if (fzsConta && fzsConta.length > 0) fazendaIdsConta = fzsConta.map((f: { id: string }) => f.id);
  }
  const { data: existentes } = await supabase.from("insumos")
    .select("id, nome").in("fazenda_id", fazendaIdsConta);
  const alvoNorm = normalizarNomeInsumo(i.nome);
  const parecido = (existentes ?? []).find(e => normalizarNomeInsumo(e.nome) === alvoNorm);
  if (parecido && !confirm(`Já existe um insumo parecido no catálogo do cliente: "${parecido.nome}". Cadastrar "${i.nome}" mesmo assim vai criar um duplicado — considere usar o já existente. Cadastrar mesmo assim?`)) {
    throw new Error("Cadastro cancelado.");
  }
  const { data, error } = await supabase.from("insumos").insert(i).select().single();
  // Índice único por cliente (Seção 368): o mesmo nome já cadastrado em qualquer fazenda do cliente.
  if (error?.code === "23505" && /uq_insumos_cliente_nome/.test(error.message)) throw new Error(`"${i.nome}" já existe no cadastro do cliente (em alguma fazenda). Use o item existente — o estoque de cada fazenda fica nas movimentações dela.`);
  if (error) throw error;
  // Sem esta movimentação, a aba de movimentações mostra saldo negativo (só saídas,
  // sem a entrada correspondente) e a reconciliação de estoque destrói o saldo real.
  // Mesma lógica de app/api/insumos POST — mantidas em sincronia. O erro dessa
  // inserção NUNCA era checado antes — se falhasse (RLS, sessão expirada, etc.),
  // o cadastro ficava com o campo "estoque" preenchido mas ZERO movimentação
  // batendo com ele — o registro parecia certo na Posição, mas a Auditoria de
  // Saldo (e o Kardex) nunca bateriam com aquele valor. Achado real 23/09/2026.
  const estoqueInicial = Number(i.estoque ?? 0);
  // Com a Seção 365 o próprio banco lança o saldo inicial ao cadastrar o item — só lança aqui se ainda não existir
  // movimentação dele (antes da 365), para nunca entrar em dobro.
  const { count: movsJaCriadas } = estoqueInicial > 0
    ? await supabase.from("movimentacoes_estoque").select("id", { count: "exact", head: true }).eq("insumo_id", data.id)
    : { count: 0 };
  if (estoqueInicial > 0 && !movsJaCriadas) {
    const { error: movErr } = await supabase.from("movimentacoes_estoque").insert({
      insumo_id:  data.id,
      fazenda_id: i.fazenda_id,
      tipo:       "entrada",
      motivo:     "estoque_inicial",
      quantidade: estoqueInicial,
      data:       hojeLocal(),
      observacao: "Saldo inicial cadastrado",
      auto:       true,
    });
    if (movErr) throw new Error(`Insumo criado, mas a movimentação do saldo inicial falhou: ${movErr.message}. Ajuste o estoque manualmente em Estoque → Auditoria de Saldo.`);
  }
  return data;
}

// ── Revisão de possíveis duplicados no catálogo de insumos ─────────────────
export type DuplicadoRevisado = {
  id: string;
  conta_id: string;
  chave_normalizada: string;
  nomes: string[];
  status: "descartado" | "corrigido";
  observacao?: string | null;
  revisado_por?: string | null;
  created_at?: string;
};

export async function listarDuplicadosRevisados(contaId: string): Promise<DuplicadoRevisado[]> {
  const { data, error } = await supabase.from("insumos_duplicados_revisados").select("*").eq("conta_id", contaId);
  if (error) throw error;
  return data ?? [];
}

// ── Deduplicação por CNPJ/CPF — reaproveitável em qualquer tabela de parceiro
// de negócio (transportadoras, pessoas, etc.) ────────────────────────────────
// Mesmo padrão do catálogo de insumos: cadastro compartilhado por conta (todas
// as fazendas do cliente), busca por documento normalizado (só dígitos).
export async function buscarRegistroPorDocumentoNaConta(
  tabela: string,
  colunaDocumento: string,
  fazendaId: string,
  documento: string,
): Promise<{ id: string } | null> {
  const digitos = (documento || "").replace(/\D/g, "");
  if (!digitos) return null;

  let fazendaIds = [fazendaId];
  const { data: fazAtualRow } = await supabase.from("fazendas").select("conta_id").eq("id", fazendaId).maybeSingle();
  if (fazAtualRow?.conta_id) {
    const { data: fzsConta } = await supabase.from("fazendas").select("id").eq("conta_id", fazAtualRow.conta_id);
    if (fzsConta && fzsConta.length > 0) fazendaIds = fzsConta.map((f: { id: string }) => f.id);
  }

  const { data: existentes } = await supabase.from(tabela).select("*").in("fazenda_id", fazendaIds);
  const achado = ((existentes ?? []) as Record<string, unknown>[]).find(r =>
    String(r[colunaDocumento] ?? "").replace(/\D/g, "") === digitos
  );
  return achado ? { id: achado.id as string } : null;
}

/** Reabre um grupo já revisado (volta para a lista de Possíveis Duplicados). */
export async function reabrirDuplicadoRevisado(contaId: string, chaveNormalizada: string): Promise<void> {
  const { error } = await supabase.from("insumos_duplicados_revisados").delete().eq("conta_id", contaId).eq("chave_normalizada", chaveNormalizada);
  if (error) throw error;
}

export async function marcarDuplicadoRevisado(
  contaId: string,
  chaveNormalizada: string,
  nomes: string[],
  status: "descartado" | "corrigido",
  revisadoPor?: string,
): Promise<void> {
  const { error } = await supabase.from("insumos_duplicados_revisados").upsert({
    conta_id: contaId,
    chave_normalizada: chaveNormalizada,
    nomes,
    status,
    revisado_por: revisadoPor ?? null,
  }, { onConflict: "conta_id,chave_normalizada" });
  if (error) throw error;
}

// Insumo com movimentação de estoque ou item de NF não pode trocar a unidade de medida.
/** Unidade do insumo travada: tem movimentação de estoque ou está em NF de entrada PROCESSADA. NF pendente (ainda não
 *  processada, ou estornada) não trava — achado 30/10/2026: depois de estornar a NF, o item continuava ligado ao insumo
 *  e a unidade seguia bloqueada. */
export async function insumoTemMovimento(id: string): Promise<boolean> {
  const [mov, nfi] = await Promise.all([
    supabase.from("movimentacoes_estoque").select("id", { count: "exact", head: true }).eq("insumo_id", id),
    supabase.from("nf_entrada_itens").select("id, nf_entradas!inner(status)", { count: "exact", head: true }).eq("insumo_id", id).eq("nf_entradas.status", "processada"),
  ]);
  return (mov.count ?? 0) > 0 || (nfi.count ?? 0) > 0;
}

export async function atualizarInsumo(id: string, i: Partial<Insumo>): Promise<void> {
  if (i.unidade !== undefined) {
    const { data: atualIns } = await supabase.from("insumos").select("unidade").eq("id", id).maybeSingle();
    if (atualIns && atualIns.unidade !== i.unidade && await insumoTemMovimento(id)) {
      throw new Error("A unidade de medida não pode ser alterada: este insumo já tem movimentação de estoque ou NF lançada.");
    }
  }
  // Se o campo estoque está sendo alterado diretamente pelo cadastro, registra o
  // ajuste como movimentação — mesma lógica de app/api/insumos PATCH, mantidas em
  // sincronia. Sem isso, o saldo muda sem deixar rastro no kardex.
  if ("estoque" in i) {
    const { data: atual } = await supabase.from("insumos").select("estoque, fazenda_id").eq("id", id).maybeSingle();
    if (atual) {
      const delta = Number(i.estoque ?? 0) - Number(atual.estoque ?? 0);
      if (delta !== 0) {
        await supabase.from("movimentacoes_estoque").insert({
          insumo_id:  id,
          fazenda_id: atual.fazenda_id,
          tipo:       delta > 0 ? "entrada" : "saida",
          motivo:     "ajuste_manual",
          quantidade: Math.abs(delta),
          data:       hojeLocal(),
          observacao: "Ajuste via cadastro de insumos",
          auto:       false,
        });
      }
    }
  }
  const { error } = await supabase.from("insumos").update(i).eq("id", id);
  if (error) throw error;
}

export async function excluirInsumo(id: string): Promise<void> {
  const { error } = await supabase.from("insumos").delete().eq("id", id);
  if (error) throw error;
}

export async function excluirInsumos(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const { error } = await supabase.from("insumos").delete().in("id", ids);
  if (error) throw error;
}

// Saldo real por (insumo, depósito) — calculado a partir da soma de
// movimentacoes_estoque (view saldo_insumo_deposito, Seção 251), não do campo
// fixo insumos.deposito_id. É a única fonte confiável de "quanto tem de X no
// depósito Y" — o campo fixo no cadastro nunca reflete transferências entre
// depósitos nem insumos fisicamente divididos entre dois locais.
export async function listarSaldoPorDeposito(fazenda_id: string | string[]): Promise<{ insumo_id: string; deposito_id: string | null; saldo: number }[]> {
  const PAGE = 1000;
  let all: { insumo_id: string; deposito_id: string | null; saldo: number }[] = [];
  let from = 0;
  while (true) {
    const { data, error } = await filtroFazenda(supabase
      .from("saldo_insumo_deposito")
      .select("insumo_id, deposito_id, saldo"), fazenda_id)
      .order("insumo_id").order("deposito_id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    all = all.concat(data ?? []);
    if (!data || data.length < PAGE) break;
    from += PAGE;
  }
  return all;
}

export async function listarMovimentacoes(fazenda_id: string | string[], insumo_id?: string, dataInicio?: string, dataFim?: string): Promise<MovimentacaoEstoque[]> {
  // Embed nf_entradas(numero) — a coluna nf_entrada nunca foi populada na
  // gravação, então a tela mostrava o UUID de nf_entrada_id (ou tentava
  // "adivinhar" o número fazendo regex em cima do texto da observação, que
  // também guardava o UUID). Resolver pela FK de verdade corrige até o
  // histórico já gravado, sem precisar de backfill.
  // Paginado: o banco devolve no máximo 1.000 linhas por consulta e o relatório perdia o período mais antigo
  // (Grupo Ogliari: 1.301 movimentações desde janeiro, só as 1.000 mais recentes apareciam).
  const out: MovimentacaoEstoque[] = [];
  for (let de = 0; ; de += 1000) {
    let q = filtroFazenda(supabase.from("movimentacoes_estoque").select("*, nf_entradas(numero)"), fazenda_id)
      .order("data", { ascending: false }).order("id", { ascending: true });
    if (insumo_id) q = q.eq("insumo_id", insumo_id);
    if (dataInicio) q = q.gte("data", dataInicio);
    if (dataFim)    q = q.lte("data", dataFim);
    const { data, error } = await q.range(de, de + 999);
    if (error) throw error;
    out.push(...((data ?? []) as MovimentacaoEstoque[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** Nomes dos depósitos de origem e destino de cada transferência, por número (TRF-...), para os textos das telas de estoque. */
export async function listarDepositosDasTransferencias(fazendaIds: string[]): Promise<Map<string, DepositosDaTransferencia>> {
  const out = new Map<string, DepositosDaTransferencia>();
  if (!fazendaIds.length) return out;
  const transferencias: { numero: string; deposito_origem_id: string | null; deposito_destino_id: string | null }[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase.from("transferencias_estoque")
      .select("numero,deposito_origem_id,deposito_destino_id")
      .in("fazenda_origem_id", fazendaIds).order("id").range(de, de + 999);
    if (error) throw error;
    transferencias.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  const ids = [...new Set(transferencias.flatMap(t => [t.deposito_origem_id, t.deposito_destino_id]).filter((id): id is string => !!id))];
  const nomes = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase.from("depositos").select("id,nome").in("id", ids.slice(i, i + 200));
    if (error) throw error;
    for (const d of data ?? []) nomes.set(d.id, d.nome);
  }
  for (const t of transferencias) {
    out.set(t.numero, {
      origem: t.deposito_origem_id ? nomes.get(t.deposito_origem_id) : null,
      destino: t.deposito_destino_id ? nomes.get(t.deposito_destino_id) : null,
    });
  }
  return out;
}

/**
 * Lista movimentações já com insumo/depósito/ciclo/ano-safra/NF resolvidos e
 * valor_total calculado — lê direto rel_movimentacoes_estoque (Seção 318),
 * tabela física sincronizada por trigger a partir de movimentacoes_estoque.
 * Usada na aba Movimentações de /estoque no lugar do antigo listarMovimentacoes
 * + joins client-side (insumos.find/depositos.find).
 */
export async function listarMovimentacoesRel(fazenda_id: string | string[], insumo_id?: string, dataInicio?: string, dataFim?: string): Promise<import("./supabase").RelMovimentacaoEstoque[]> {
  const out: import("./supabase").RelMovimentacaoEstoque[] = [];
  for (let de = 0; ; de += 1000) {
    let qr = filtroFazenda(supabase.from("rel_movimentacoes_estoque").select("*"), fazenda_id)
      .order("data", { ascending: false }).order("id", { ascending: true });
    if (insumo_id) qr = qr.eq("insumo_id", insumo_id);
    if (dataInicio) qr = qr.gte("data", dataInicio);
    if (dataFim)    qr = qr.lte("data", dataFim);
    const { data, error } = await qr.range(de, de + 999);
    if (error) throw error;
    out.push(...((data ?? []) as import("./supabase").RelMovimentacaoEstoque[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/**
 * Movimentações para conferência da aba Movimentações: as da fazenda e também as que passaram por um depósito dela,
 * mesmo em nome de outra fazenda (a transferência tira o saldo da fazenda que o tem, mas o produto sai do depósito físico).
 * Só exibição: saldo e Kardex continuam contando por fazenda.
 */
export async function listarMovimentacoesRelComDepositos(fazenda_id: string | string[]): Promise<import("./supabase").RelMovimentacaoEstoque[]> {
  if (Array.isArray(fazenda_id)) return listarMovimentacoesRel(fazenda_id);
  const { data: deps, error: eDeps } = await supabase.from("depositos").select("id").eq("fazenda_id", fazenda_id);
  if (eDeps) throw eDeps;
  const depIds = (deps ?? []).map(d => d.id as string);
  if (!depIds.length) return listarMovimentacoesRel(fazenda_id);
  const out: import("./supabase").RelMovimentacaoEstoque[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase.from("rel_movimentacoes_estoque").select("*")
      .or(`fazenda_id.eq.${fazenda_id},deposito_id.in.(${depIds.join(",")})`)
      .order("data", { ascending: false }).order("id", { ascending: true })
      .range(de, de + 999);
    if (error) throw error;
    out.push(...((data ?? []) as import("./supabase").RelMovimentacaoEstoque[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

// Saldo de semente por lote — o saldo "de vitrine" do insumo é sempre o total
// agregado (insumos.estoque); esta função calcula a composição por trás dele,
// somando entradas e subtraindo saídas de movimentacoes_estoque agrupado por
// lote_semente. Usada onde o operador precisa escolher DE QUAL LOTE está saindo
// semente (transferência, consumo no plantio) — nunca para exibir o saldo geral.
export async function saldoPorLote(
  insumo_id: string,
  fazenda_id: string,
  deposito_id?: string,
): Promise<{ lote: string; saldo: number }[]> {
  const porLote: Record<string, number> = {};
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    let q = supabase
      .from("movimentacoes_estoque")
      .select("tipo, quantidade, lote_semente, deposito_id")
      .eq("insumo_id", insumo_id)
      .eq("fazenda_id", fazenda_id)
      .not("lote_semente", "is", null)
      .order("id")
      .range(from, from + PAGE - 1);
    const { data, error } = await q;
    if (error) throw error;
    for (const m of (data ?? [])) {
      if (deposito_id && m.deposito_id !== deposito_id) continue;
      const lote = m.lote_semente as string;
      const sinal = m.tipo === "entrada" ? 1 : -1;
      porLote[lote] = (porLote[lote] ?? 0) + sinal * (m.quantidade ?? 0);
    }
    if (!data || data.length < PAGE) break;
  }
  return Object.entries(porLote)
    .map(([lote, saldo]) => ({ lote, saldo: Math.round(saldo * 1000) / 1000 }))
    .filter(l => l.saldo > 0.01)
    .sort((a, b) => a.lote.localeCompare(b.lote));
}

// Mesma base de saldoPorLote, mas pro relatório "Saldo por Lote" — mantém
// entradas/saídas separadas (não só o saldo final) e não descarta lotes
// zerados, pra dar visibilidade de todo o histórico do lote, não só do que
// ainda sobrou.
export async function saldoPorLoteDetalhado(
  insumo_id: string,
  fazenda_id: string,
  deposito_id?: string,
): Promise<{ lote: string; entradas: number; saidas: number; saldo: number; ultima_movimentacao: string }[]> {
  const porLote: Record<string, { entradas: number; saidas: number; ultima: string }> = {};
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("movimentacoes_estoque")
      .select("tipo, quantidade, lote_semente, deposito_id, data")
      .eq("insumo_id", insumo_id)
      .eq("fazenda_id", fazenda_id)
      .not("lote_semente", "is", null)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    for (const m of (data ?? [])) {
      if (deposito_id && m.deposito_id !== deposito_id) continue;
      const lote = m.lote_semente as string;
      if (!porLote[lote]) porLote[lote] = { entradas: 0, saidas: 0, ultima: m.data as string };
      if (m.tipo === "entrada") porLote[lote].entradas += m.quantidade ?? 0;
      else porLote[lote].saidas += m.quantidade ?? 0;
      if ((m.data as string) > porLote[lote].ultima) porLote[lote].ultima = m.data as string;
    }
    if (!data || data.length < PAGE) break;
  }
  return Object.entries(porLote)
    .map(([lote, v]) => ({
      lote,
      entradas: Math.round(v.entradas * 1000) / 1000,
      saidas: Math.round(v.saidas * 1000) / 1000,
      saldo: Math.round((v.entradas - v.saidas) * 1000) / 1000,
      ultima_movimentacao: v.ultima,
    }))
    .sort((a, b) => a.lote.localeCompare(b.lote));
}

// Movimentação manual: atualiza saldo do insumo + registra movimentação
export async function criarMovimentacaoManual(
  fazenda_id: string,
  insumo_id: string,
  tipo: "entrada" | "saida" | "ajuste",
  motivo: MovimentacaoEstoque["motivo"],
  quantidade: number,          // positivo sempre; direção determinada pelo tipo
  deposito_id: string | undefined,
  data: string,
  observacao?: string,
  quantidade_nova?: number,    // para ajuste de saldo: valor absoluto desejado
  usuario_nome?: string,
  variedade?: string,
  lote_semente?: string,
): Promise<void> {
  const response = await fetchFinanceiro("/api/estoque/movimento", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fazenda_id, insumo_id, tipo, motivo, quantidade, deposito_id: deposito_id ?? null,
      data, observacao, quantidade_nova, variedade, lote_semente }),
  });
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error(result.error || "Movimentação não confirmada.");
}

/**
 * Transferência entre depósitos da mesma fazenda, sem NF: saída no depósito de origem e entrada no de destino,
 * gravadas juntas (um insert só). O saldo total do item não muda — só onde ele está.
 */
export async function transferirEntreDepositos(p: {
  fazenda_id: string; insumo_id: string; quantidade: number; deposito_origem_id: string; deposito_destino_id: string;
  origem_nome: string; destino_nome: string; data: string; observacao?: string; usuario_nome?: string;
  variedade?: string; lote_semente?: string;
}): Promise<void> {
  if (!(p.quantidade > 0)) throw new Error("Quantidade deve ser maior que zero.");
  if (p.deposito_origem_id === p.deposito_destino_id) throw new Error("Origem e destino são o mesmo depósito.");
  const base = { fazenda_id: p.fazenda_id, insumo_id: p.insumo_id, motivo: "transferencia" as const, quantidade: p.quantidade,
    data: p.data, auto: false, usuario_nome: p.usuario_nome ?? null, variedade: p.variedade || null, lote_semente: p.lote_semente || null };
  const obs = (rota: string) => [rota, p.observacao?.trim()].filter(Boolean).join(" · ");
  const { error } = await supabase.from("movimentacoes_estoque").insert([
    { ...base, tipo: "saida", deposito_id: p.deposito_origem_id, observacao: obs(`Transferência entre depósitos → ${p.destino_nome}`) },
    { ...base, tipo: "entrada", deposito_id: p.deposito_destino_id, observacao: obs(`Transferência entre depósitos ← ${p.origem_nome}`) },
  ]);
  if (error) throw error;
}

export async function registrarMovimentacao(m: Omit<MovimentacaoEstoque, "id" | "created_at">): Promise<void> {
  const { error } = await supabase.from("movimentacoes_estoque").insert(m);
  if (error) throw error;
  // O trigger do banco atualiza o estoque automaticamente
}

// ————————————————————————————————————————
// LANÇAMENTOS FINANCEIROS
// ————————————————————————————————————————

export async function listarLancamentos(fazenda_id: string): Promise<Lancamento[]> {
  const PAGE = 1000;
  let all: Lancamento[] = [];
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from("lancamentos")
      .select("*")
      .eq("fazenda_id", fazenda_id)
      .order("data_vencimento")
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    all = all.concat(data ?? []);
    if (!data || data.length < PAGE) break;
    from += PAGE;
  }
  return all;
}

export async function listarLancamentosPeriodo(
  fazenda_id: string,
  dataInicio: string,
  dataFim: string,
  tipo?: "pagar" | "receber",
): Promise<Lancamento[]> {
  const PAGE = 1000;
  let all: Lancamento[] = [];
  let from = 0;
  while (true) {
    let q = supabase
      .from("lancamentos")
      .select("*")
      .eq("fazenda_id", fazenda_id)
      .gte("data_vencimento", dataInicio)
      .lte("data_vencimento", dataFim)
      .order("data_vencimento")
      .order("id")
      .range(from, from + PAGE - 1);
    if (tipo) q = q.eq("tipo", tipo);
    const { data, error } = await q;
    if (error) throw error;
    all = all.concat(data ?? []);
    if (!data || data.length < PAGE) break;
    from += PAGE;
  }
  return all;
}

// Lança por conta inteira (todas as fazendas da conta) — nova arquitetura sem fazenda ativa
export async function listarLancamentosContaPeriodo(
  conta_id: string | null,
  dataInicio: string,
  dataFim: string,
  tipo?: "pagar" | "receber",
  fazenda_id_fallback?: string | null,
): Promise<Lancamento[]> {
  // conta_id "sem_conta_<id>" é sintético (seletor-cliente sem backfill) — trata como null
  const cidReal = (conta_id && !conta_id.startsWith("sem_conta_")) ? conta_id : null;

  // 1. Resolve todas as fazendas da conta via API route (service_role_key — imune a JWT expirado)
  let fazendaIds: string[] = [];
  try {
    const res = await fetch("/api/fazenda/da-conta", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conta_id: cidReal, fazenda_id: fazenda_id_fallback }),
    });
    if (res.ok) {
      const json = await res.json() as { ok: boolean; fazendas?: { id: string }[] };
      if (json.ok && json.fazendas?.length) {
        fazendaIds = json.fazendas.map((f: { id: string }) => f.id);
      }
    }
  } catch {
    // API inacessível (ex: SSR) — cai nos fallbacks abaixo
  }

  // Garante que a fazenda âncora está sempre incluída (segurança extra)
  if (fazenda_id_fallback && !fazendaIds.includes(fazenda_id_fallback)) {
    fazendaIds.push(fazenda_id_fallback);
  }

  // Último fallback: usa fazendas do usuário logado (clientes normais sem contaId)
  if (!fazendaIds.length) {
    const fzs = await listarFazendas();
    fazendaIds = fzs.map(f => f.id);
  }
  if (!fazendaIds.length) return [];

  // 2. Busca lancamentos via API route (service_role_key — imune a JWT expirado e RLS)
  try {
    const res = await fetch("/api/financeiro/lancamentos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fazenda_ids: fazendaIds, data_inicio: dataInicio, data_fim: dataFim, tipo }),
    });
    if (res.ok) {
      const json = await res.json() as { ok: boolean; lancamentos?: Lancamento[]; error?: string };
      if (json.ok) return json.lancamentos ?? [];
      throw new Error(json.error ?? "Erro ao carregar lançamentos");
    }
    throw new Error(`HTTP ${res.status}`);
  } catch (e) {
    // Fallback: tenta direto via supabase client (SSR ou API inacessível)
    const PAGE = 1000;
    let all: Lancamento[] = [];
    let from = 0;
    while (true) {
      let q = supabase
        .from("lancamentos")
        .select("*")
        .in("fazenda_id", fazendaIds)
        .gte("data_vencimento", dataInicio)
        .lte("data_vencimento", dataFim)
        .order("data_vencimento")
        .order("id")
        .range(from, from + PAGE - 1);
      if (tipo) q = q.eq("tipo", tipo);
      const { data, error } = await q;
      if (error) throw error;
      all = all.concat(data ?? []);
      if (!data || data.length < PAGE) break;
      from += PAGE;
    }
    console.warn("[listarLancamentosContaPeriodo] usando fallback client-side:", String(e));
    return all;
  }
}

// Soma líquida de todos os lançamentos baixados ANTES de dataInicio (saldo anterior ao período)
export async function calcularSaldoAnterior(fazenda_id: string, dataInicio: string): Promise<number> {
  const { data, error } = await supabase
    .from("lancamentos")
    .select("tipo, valor, valor_pago, cotacao_usd, moeda, forma_pagamento")
    .eq("fazenda_id", fazenda_id)
    .eq("status", "baixado")
    .lt("data_vencimento", dataInicio)
    .neq("moeda", "barter");
  if (error) throw error;
  return (data ?? []).filter(geraMovimentoBancario).reduce((acc, l) => {
    // valor_pago já é em reais, inclusive em títulos denominados em dólar.
    const brl = l.valor_pago ?? (l.moeda === "USD" ? Number(l.valor ?? 0) * (l.cotacao_usd ?? 5.12) : Number(l.valor ?? 0));
    return acc + (l.tipo === "receber" ? brl : -brl);
  }, 0);
}

export async function criarLancamento(l: Omit<Lancamento, "id" | "created_at">): Promise<Lancamento> {
  const { data, error } = await supabase.from("lancamentos").insert(l).select().single();
  if (error) throw error;
  return data;
}

/**
 * Busca um lançamento MANUAL já existente com o mesmo emissor (pessoa_id) e
 * número de documento — usado pra bloquear duplicação de título no
 * lançamento manual de CP/CR antes de salvar. Sem pessoa_id ou sem número de
 * documento não dá pra checar "mesmo emissor" — retorna null (não bloqueia).
 * Escopo por fazenda_id + tipo (pagar/receber) — mesmo emissor pode ter
 * títulos legítimos em fazendas diferentes; um mesmo nº como CP e CR não é a
 * mesma situação relatada (dois CPs ou dois CRs duplicados). Cancelado nunca
 * conta como duplicata — título cancelado e relançado com o mesmo número é
 * correção legítima. excluir_id serve pra edição não se flagar como
 * duplicata de si mesma.
 */
export async function buscarLancamentoDuplicado(
  fazenda_id: string,
  tipo: "pagar" | "receber",
  pessoa_id: string | undefined | null,
  numero_documento: string | undefined | null,
  excluir_id?: string,
): Promise<Lancamento | null> {
  if (!pessoa_id || !numero_documento?.trim()) return null;
  let q = supabase.from("lancamentos").select("*")
    .eq("fazenda_id", fazenda_id).eq("tipo", tipo).eq("pessoa_id", pessoa_id)
    .eq("numero_documento", numero_documento.trim())
    .neq("status", "cancelado");
  if (excluir_id) q = q.neq("id", excluir_id);
  const { data } = await q.limit(1).maybeSingle();
  return (data as Lancamento) ?? null;
}

export async function excluirLancamento(id: string): Promise<void> {
  // Parcela de consórcio: o CP é espelho do plano em Consórcios. Apagar aqui faria o plano
  // mostrar a parcela "a pagar" sem CP, e a próxima confirmação do plano recriaria o CP sem aviso.
  const { data: atual } = await supabase.from("lancamentos").select("consorcio_id").eq("id", id).maybeSingle();
  if (atual?.consorcio_id) throw new Error("Este CP é parcela de consórcio. Exclua a parcela na tela de Consórcios (plano de parcelas), que apaga o CP junto.");
  const bloqueio = motivoBloqueioExclusao(await notaDoTitulo(supabase, "lancamentos", id));
  if (bloqueio) throw new Error(bloqueio);
  const { error } = await supabase.from("lancamentos").delete().eq("id", id);
  if (error) throw error;
}

export async function atualizarLancamento(id: string, campos: Partial<Omit<Lancamento, "id" | "created_at">>, limparAusentes = false): Promise<void> {
  const payload = limparAusentes ? Object.fromEntries(Object.entries(campos).map(([k, v]) => [k, v === undefined ? null : v])) : campos;
  const { data, error } = await supabase.from("lancamentos").update(payload).eq("id", id).select("id");
  if (error) throw error;
  if (data?.length !== 1) throw new Error("O título não foi atualizado. Recarregue a lista e tente novamente.");
}

// Cria múltiplas parcelas do mesmo lançamento com agrupador único
export async function criarParcelamento(
  base: Omit<Lancamento, "id" | "created_at" | "num_parcela" | "total_parcelas" | "agrupador">,
  totalParcelas: number,
  intervaloMeses: number, // 1 = mensal, 3 = trimestral, etc.
): Promise<Lancamento[]> {
  // Pré-carrega anos-safra da fazenda para resolver ano_safra_id por data de vencimento
  // Somente quando o parcelamento tiver > 1 parcela (evita query desnecessária)
  let anosSafra: { id: string; data_inicio: string; data_fim: string }[] = [];
  if (totalParcelas > 1 && base.fazenda_id) {
    const { data: rows } = await supabase
      .from("anos_safra")
      .select("id, data_inicio, data_fim")
      .eq("fazenda_id", base.fazenda_id)
      .order("data_inicio");
    if (rows) anosSafra = rows;
  }

  // Resolve qual ano-safra cobre uma data de vencimento
  function resolverAnoSafra(dataVenc: string): string | undefined {
    if (!anosSafra.length) return base.ano_safra_id;
    const d = dataVenc.slice(0, 10);
    const match = anosSafra.find(a => d >= a.data_inicio.slice(0, 10) && d <= a.data_fim.slice(0, 10));
    // Fallback: se não cobre nenhuma safra, usa o mais próximo pelo fim
    return match?.id ?? base.ano_safra_id;
  }

  const agrupador = crypto.randomUUID();
  const criados: Lancamento[] = [];
  for (let i = 0; i < totalParcelas; i++) {
    const dataVenc = new Date(base.data_vencimento);
    dataVenc.setMonth(dataVenc.getMonth() + i * intervaloMeses);
    const dataVencStr = dataVenc.toISOString().slice(0, 10);
    const parcela: Omit<Lancamento, "id" | "created_at"> = {
      ...base,
      data_vencimento: dataVencStr,
      ano_safra_id:    resolverAnoSafra(dataVencStr),
      num_parcela:     i + 1,
      total_parcelas:  totalParcelas,
      agrupador,
    };
    const { data, error } = await supabase.from("lancamentos").insert(parcela).select().single();
    if (error) throw error;
    criados.push(data);
  }
  return criados;
}

export async function baixarLancamento(
  id: string,
  valor_pago_agora: number,   // valor DESTA operação (será acumulado ao que já foi pago)
  data_baixa: string,
  conta_bancaria: string,
  extras?: {
    pessoa_id?: string;
    operacao_gerencial_id?: string;
    ano_safra_id?: string;
    ciclo_id?: string;
    observacao?: string;
    multa_valor?: number;
    juros_valor?: number;
    desconto_valor?: number;
    salvar_classificacao?: boolean;
    nova_data_vencimento?: string;
    forma_pagamento?: string;
    cotacao_usd?: number;
  }
): Promise<void> {
  // Usa API route com service_role_key — imune a JWT expirado e RLS silenciosa
  const res = await fetchFinanceiro("/api/financeiro/baixar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      acao:                  "baixar",
      lancamento_id:         id,
      valor_pago_agora,
      data_baixa,
      conta_bancaria,
      pessoa_id:             extras?.pessoa_id,
      operacao_gerencial_id: extras?.operacao_gerencial_id,
      ano_safra_id:          extras?.ano_safra_id,
      ciclo_id:              extras?.ciclo_id,
      observacao:            extras?.observacao,
      multa_valor:           extras?.multa_valor,
      juros_valor:           extras?.juros_valor,
      desconto_valor:        extras?.desconto_valor,
      nova_data_vencimento:  extras?.nova_data_vencimento,
      forma_pagamento:       extras?.forma_pagamento,
      cotacao_usd:           extras?.cotacao_usd,
    }),
  });
  const json = await res.json() as { ok: boolean; error?: string };
  if (!json.ok) throw new Error(json.error ?? "Erro ao baixar lançamento");
}

/**
 * Reabre um lançamento baixado, voltando ao status em_aberto ou vencido.
 */
export async function reabrirLancamento(id: string): Promise<void> {
  const res = await fetchFinanceiro("/api/financeiro/baixar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ acao: "reabrir", lancamento_id: id }),
  });
  const json = await res.json() as { ok: boolean; error?: string };
  if (!json.ok) throw new Error(json.error ?? "Erro ao reabrir lançamento");
}

/**
 * Reabre múltiplos lançamentos baixados de uma vez.
 */
export async function reabrirLancamentos(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const hoje = hojeLocal();
  const { data: lancs } = await supabase.from("lancamentos").select("id, data_vencimento").in("id", ids);
  // Agrupa por status resultante e faz 2 updates em lote em vez de 1 por
  // lançamento — antes era N idas ao banco pra reabrir um borderô inteiro.
  const idsVencidos: string[] = [];
  const idsEmAberto: string[] = [];
  for (const l of (lancs ?? [])) {
    (l.data_vencimento && l.data_vencimento < hoje ? idsVencidos : idsEmAberto).push(l.id);
  }
  const base = { data_baixa: null, valor_pago: null, lote_id: null };
  await Promise.all([
    idsVencidos.length ? supabase.from("lancamentos").update({ ...base, status: "vencido" }).in("id", idsVencidos) : null,
    idsEmAberto.length ? supabase.from("lancamentos").update({ ...base, status: "em_aberto" }).in("id", idsEmAberto) : null,
  ]);
  // Títulos reabertos saem das linhas de extrato conciliadas (senão extrato verde × CP em aberto)
  await fetchFinanceiro("/api/financeiro/baixar", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ acao: "desvincular_extrato", ids }),
  }).catch(() => null);
}

/**
 * Cria um borderô pendente (agrupa títulos sem baixa) ou já pago (baixa imediata).
 * status='pendente' → só vincula lote_id nos lançamentos, sem baixar.
 * status='pago'     → comportamento original: baixa tudo de uma vez.
 *
 * Unificado 01/10/2026 pra aceitar itens de Produtor (lancamentos) e de
 * Empresa (empresa_lancamentos) no mesmo borderô — cada item carrega sua
 * origem_tabela e a baixa/vínculo é roteado pra tabela certa.
 */
export async function criarPagamentoLote(
  fazenda_id: string,
  tipo: "pagar" | "receber",
  data_pagamento: string | null,
  conta_bancaria: string | null,
  descricao: string,
  // O borderô É o título (ex: boleto mensal que agrega várias NFs) — o
  // valor_pago de cada item aqui é só o PESO dele (o valor cheio da NF/
  // lançamento, pra ratear proporcionalmente quando o título for pago), não
  // um valor editável por item. Pagamento parcial/juros/multa/desconto são
  // do título inteiro — ver confirmarPagamentoBordero.
  itens: { lancamento_id: string; origem_tabela?: "lancamentos" | "empresa_lancamentos"; valor_pago: number }[],
  status: "pendente" | "pago" = "pago",
  // Data alvo do borderô (ex: "vou pagar isso dia 15") — independente da
  // data_pagamento real, que só existe depois, na confirmação.
  data_vencimento: string | null = null,
  // Referência opcional do documento agregador. Sem ela, o banco gera o número de controle do borderô.
  numero_titulo: string | null = null,
): Promise<import("./supabase").PagamentoLote> {
  validarItensBordero(itens);
  const valor_total = itens.reduce((s, i) => s + i.valor_pago, 0);

  // 1. Cria o lote
  const { data: lote, error: le } = await supabase
    .from("pagamento_lotes")
    .insert({ fazenda_id, tipo, conta_bancaria: null, data_pagamento: null, data_vencimento, numero_titulo: numero_titulo?.trim() || null, valor_total, descricao, status: "pendente" })
    .select()
    .single();
  if (le) throw le;

  // Vínculo exclusivo antes de qualquer baixa; desfaz a criação se algum
  // título já estiver em outro borderô, inclusive em requisições concorrentes.
  await vincularItensBordero(supabase, lote.id, tipo, itens);

  if (status === "pago") {
    if (!data_pagamento || !conta_bancaria) throw new Error("Borderô criado em aberto. Informe data e conta para confirmar o pagamento.");
    await confirmarPagamentoBordero(lote.id, data_pagamento, conta_bancaria, { principal_anterior: 0 });
    const { data: confirmado, error } = await supabase.from("pagamento_lotes").select("*").eq("id", lote.id).single();
    if (error) throw error;
    return confirmado;
  }

  return lote;
}

/** Confirma um borderô pendente: define data/conta e baixa todos os títulos. */
// As 3 funções abaixo usam a API route /api/financeiro/bordero-acao
// (service_role_key) em vez do supabase direto do navegador — caso real:
// bordêros pendentes ficavam "vazios" (0 itens, mas o registro nunca era
// excluído) porque o DELETE do cliente anônimo falhava silenciosamente por
// RLS/JWT expirado sem dar pro usuário tentar de novo com sucesso.
async function chamarBorderoAcao(body: {
  acao: "cancelar" | "estornar" | "confirmar";
  lote_id: string;
  data_pagamento?: string;
  conta_bancaria?: string;
  // Juros/multa/desconto/valor pago são do TÍTULO (o borderô inteiro) — um
  // valor só, nunca por NF/item. O servidor rateia proporcionalmente entre
  // os itens pelo saldo de cada um, acumulando pagamentos anteriores.
  titulo?: { valor_pago?: number; valor_juros?: number; valor_multa?: number; valor_desconto?: number; numero_titulo?: string; principal_anterior?: number; novo_vencimento_saldo?: string; requisicao_id?: string; cotacao_usd?: number };
}): Promise<void> {
  const res = await fetch("/api/financeiro/bordero-acao", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json() as { ok: boolean; error?: string };
  if (!json.ok) throw new Error(json.error ?? "Erro ao processar borderô");
}

export async function confirmarPagamentoBordero(
  lote_id: string,
  data_pagamento: string,
  conta_bancaria: string,
  titulo?: { valor_pago?: number; valor_juros?: number; valor_multa?: number; valor_desconto?: number; numero_titulo?: string; principal_anterior?: number; novo_vencimento_saldo?: string; requisicao_id?: string; cotacao_usd?: number },
): Promise<void> {
  await chamarBorderoAcao({ acao: "confirmar", lote_id, data_pagamento, conta_bancaria, titulo: { ...titulo, requisicao_id: titulo?.requisicao_id ?? crypto.randomUUID() } });
}

/** Cancela um borderô pendente: remove vínculo dos lançamentos e exclui o lote. */
export async function cancelarBordero(lote_id: string): Promise<void> {
  await chamarBorderoAcao({ acao: "cancelar", lote_id });
}

/** Estorna um borderô já pago: desfaz o pagamento e ele volta a pendente, com os mesmos títulos. */
export async function estornarBordero(lote_id: string): Promise<void> {
  await chamarBorderoAcao({ acao: "estornar", lote_id });
}

/**
 * Lista borderôs já pagos/confirmados de um conjunto de fazendas.
 * O embed `lancamento:lancamentos(...)` saiu em 01/10/2026 — desde que o
 * borderô passou a aceitar itens de empresa_lancamentos também, a FK rígida
 * pagamento_lote_itens.lancamento_id → lancamentos(id) foi derrubada (um
 * item de empresa não existe em lancamentos), então o embed não tem mais
 * como resolver. Pra detalhe dos itens (descrição, pessoa, etc.) use
 * rel_lancamentos filtrado por lote_id — já traz os dois casos.
 */
export async function listarBorderosPagos(fazenda_ids: string[], tipo: "pagar" | "receber"): Promise<import("./supabase").PagamentoLote[]> {
  if (!fazenda_ids.length) return [];
  const rows = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase
      .from("pagamento_lotes")
      .select("*, itens:pagamento_lote_itens(*)")
      .in("fazenda_id", fazenda_ids)
      .eq("tipo", tipo)
      .eq("status", "pago")
      .order("data_pagamento", { ascending: false }).order("id").range(de, de + 999);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}

export async function listarPagamentoLotes(fazenda_id: string | string[], tipo: "pagar" | "receber"): Promise<import("./supabase").PagamentoLote[]> {
  const rows = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase
      .from("pagamento_lotes")
      .select("*, itens:pagamento_lote_itens(*)")
      .in("fazenda_id", Array.isArray(fazenda_id) ? fazenda_id : [fazenda_id])
      .eq("tipo", tipo)
      .order("created_at", { ascending: false }).order("id").range(de, de + 999);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}

/** Lista borderôs pendentes de um conjunto de fazendas (ver nota de listarBorderosPagos sobre o embed removido). */
export async function listarBorderosPendentes(fazenda_ids: string[], tipo: "pagar" | "receber"): Promise<import("./supabase").PagamentoLote[]> {
  if (!fazenda_ids.length) return [];
  const rows = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase
      .from("pagamento_lotes")
      .select("*, itens:pagamento_lote_itens(*)")
      .in("fazenda_id", fazenda_ids)
      .eq("tipo", tipo)
      .eq("status", "pendente")
      .order("created_at", { ascending: false }).order("id").range(de, de + 999);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}

// ————————————————————————————————————————
// CONTRATOS E ROMANEIOS
// ————————————————————————————————————————

export async function listarContratos(fazenda_id: string | string[]): Promise<Contrato[]> {
  const rows = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase.from("contratos").select("*").in("fazenda_id", Array.isArray(fazenda_id) ? fazenda_id : [fazenda_id]).order("data_contrato", { ascending: false }).order("id").range(de, de + 999);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}

export async function criarContrato(c: Omit<Contrato, "id" | "created_at">): Promise<Contrato> {
  const { data, error } = await supabase.from("contratos").insert(c).select().single();
  if (error) throw error;
  return data;
}

export async function listarRomaneios(fazenda_id: string | string[]): Promise<Romaneio[]> {
  const { data, error } = await supabase.from("romaneios").select("*").in("fazenda_id", Array.isArray(fazenda_id) ? fazenda_id : [fazenda_id]).order("data", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function criarRomaneio(r: Omit<Romaneio, "id" | "created_at">): Promise<Romaneio> {
  const { data, error } = await supabase.from("romaneios").insert(r).select().single();
  if (error) throw error;
  return data;
}

export async function atualizarRomaneio(id: string, r: Partial<Omit<Romaneio, "id" | "created_at">>): Promise<void> {
  const { error } = await supabase.from("romaneios").update(r).eq("id", id);
  if (error) throw error;
}

export async function excluirRomaneio(id: string): Promise<{ entregue_sc: number; status: string }> {
  const res = await fetch(`/api/romaneios?id=${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? `Erro ao excluir romaneio (${res.status})`);
  }
  return res.json();
}

export async function atualizarContrato(id: string, c: Partial<Contrato>): Promise<void> {
  const { error } = await supabase.from("contratos").update(c).eq("id", id);
  if (error) throw error;
}

// Pela rota do servidor: confere cargas/adiantamentos/faturamentos e exclui junto os títulos intocados do contrato
// (antes o "Pedido de Venda" ficava órfão no Contas a Receber — 12/12/2026)
export async function excluirContrato(id: string): Promise<void> {
  const res = await fetch(`/api/contratos?id=${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? `Erro ao excluir contrato (${res.status})`);
  }
}

export async function encerrarContratosPorSafras(
  fazendaId: string,
  anosSafraIds: string[]
): Promise<number> {
  if (anosSafraIds.length === 0) return 0;
  const { data: antes } = await supabase
    .from("contratos")
    .select("id, numero, dado_em_cessao")
    .eq("fazenda_id", fazendaId)
    .in("ano_safra_id", anosSafraIds)
    .in("status", ["aberto", "parcial"]);
  const count = antes?.length ?? 0;
  if (count === 0) return 0;
  const ids = (antes as { id: string; numero: string; dado_em_cessao?: boolean }[]).map(r => r.id);
  const { error } = await supabase
    .from("contratos")
    .update({ status: "encerrado" })
    .in("id", ids);
  if (error) throw error;

  // Baixa automática dos CPs vinculados a contratos de cessão de crédito
  const today = hojeLocal();
  for (const c of (antes as { id: string; numero: string; dado_em_cessao?: boolean }[])) {
    if (!c.dado_em_cessao) continue;
    const debs = await listarCessaoDebitos(c.id);
    for (const d of debs) {
      try {
        await baixarLancamento(d.lancamento_id, d.valor_cessao, today, "cessao", {
          observacao: `Baixa automática por cessão de crédito — Contrato ${c.numero}`,
        });
      } catch { /* ignora falhas individuais */ }
    }
  }

  return count;
}

export async function listarItensContrato(contrato_id: string): Promise<ContratoItem[]> {
  const { data, error } = await supabase.from("contrato_itens").select("*").eq("contrato_id", contrato_id).order("created_at");
  if (error) throw error;
  return data ?? [];
}

export async function salvarItensContrato(contrato_id: string, fazenda_id: string, itens: Omit<ContratoItem, "id" | "created_at">[]): Promise<ContratoItem[]> {
  await falharSeErro(supabase.from("contrato_itens").delete().eq("contrato_id", contrato_id), "excluir contrato_itens");
  if (itens.length === 0) return [];
  const { data, error } = await supabase.from("contrato_itens").insert(itens.map(i => ({ ...i, contrato_id, fazenda_id }))).select();
  if (error) throw error;
  return data ?? [];
}

// ── Cessão ───────────────────────────────────────────────────────────────────
export async function listarCessaoDebitos(contrato_id: string): Promise<(ContratoCessaoDebito & { descricao?: string; data_vencimento?: string; valor?: number })[]> {
  const { data, error } = await supabase
    .from("contrato_cessao_debitos")
    .select("*, lancamentos(descricao, data_vencimento, valor, status)")
    .eq("contrato_id", contrato_id)
    .order("created_at");
  if (error) throw error;
  return (data ?? []).map((r: Record<string, unknown>) => {
    const lanc = r.lancamentos as Record<string, unknown> | null;
    return { ...(r as ContratoCessaoDebito), descricao: String(lanc?.descricao ?? ""), data_vencimento: String(lanc?.data_vencimento ?? ""), valor: Number(lanc?.valor ?? 0) };
  });
}

export async function salvarCessaoDebitos(contrato_id: string, fazenda_id: string, debitos: { lancamento_id: string; valor_cessao: number; fornecedor_id?: string; pedido_compra_id?: string; obs?: string }[]): Promise<void> {
  await falharSeErro(supabase.from("contrato_cessao_debitos").delete().eq("contrato_id", contrato_id), "excluir contrato_cessao_debitos");
  if (debitos.length === 0) return;
  const { error } = await supabase.from("contrato_cessao_debitos").insert(debitos.map(d => ({ ...d, contrato_id, fazenda_id })));
  if (error) throw error;
}

// ————————————————————————————————————————
// NOTAS FISCAIS
// ————————————————————————————————————————

export async function listarNotasFiscais(fazenda_id:string):Promise<NotaFiscal[]> {
 return lerPaginas<NotaFiscal>((a,b)=>supabase.from("notas_fiscais").select("*").eq("fazenda_id",fazenda_id).order("data_emissao",{ascending:false}).order("id").range(a,b));
}

export async function criarNotaFiscal(n: Omit<NotaFiscal, "id" | "created_at">): Promise<NotaFiscal> {
  const { data, error } = await supabase.rpc("fiscal_gravar_nota",{p_dados:n});
  if (error) throw error;
  if(!data?.id)throw new Error("A NF não foi confirmada no banco.");
  if(data.chave_acesso) {
    if(data.status==="autorizada")confirmarEmissaoPersistida(data.chave_acesso);
    if(typeof window!=="undefined") {
      try {
        const r=await fetch("/api/fiscal/vincular-nota",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({nota_id:data.id})});
        if(!r.ok)console.warn("NF gravada; confirmação do vínculo fiscal pendente.");
      }catch{console.warn("NF gravada; confirmação do vínculo fiscal pendente.");}
    }
  }
  return data as NotaFiscal;
}

export async function atualizarStatusNFe(id: string, status: NotaFiscal["status"], chave_acesso?: string): Promise<void> {
  const { error } = await supabase.from("notas_fiscais").update({ status, chave_acesso }).eq("id", id);
  if (error) throw error;
}

// ————————————————————————————————————————
// UTILITÁRIOS
// ————————————————————————————————————————

// ————————————————————————————————————————
// SIMULAÇÕES
// ————————————————————————————————————————

export async function listarSimulacoes(conta_id: string): Promise<Simulacao[]> {
  const { data, error } = await supabase.from("simulacoes").select("*").eq("conta_id", conta_id).order("data");
  if (error) throw error;
  return data ?? [];
}

export async function criarSimulacao(s: Omit<Simulacao, "id" | "created_at">): Promise<Simulacao> {
  const { data, error } = await supabase.from("simulacoes").insert(s).select().single();
  if (error) throw error;
  return data;
}

export async function toggleSimulacao(id: string, ativa: boolean): Promise<void> {
  const { error } = await supabase.from("simulacoes").update({ ativa }).eq("id", id);
  if (error) throw error;
}

export async function atualizarSimulacao(id: string, patch: Partial<Omit<Simulacao, "id" | "conta_id" | "created_at">>): Promise<void> {
  const { error } = await supabase.from("simulacoes").update(patch).eq("id", id);
  if (error) throw error;
}

export async function excluirSimulacao(id: string): Promise<void> {
  const { error } = await supabase.from("simulacoes").delete().eq("id", id);
  if (error) throw error;
}

// ————————————————————————————————————————
// UTILITÁRIOS
// ————————————————————————————————————————

// ————————————————————————————————————————
// PRODUTORES
// ————————————————————————————————————————

export async function listarProdutores(fazenda_id: string | string[]): Promise<Produtor[]> {
  const { data, error } = await supabase.from("produtores").select("*").in("fazenda_id", Array.isArray(fazenda_id) ? fazenda_id : [fazenda_id]).order("nome");
  if (error) throw error;
  return data ?? [];
}
export async function criarProdutor(p: Omit<Produtor, "id" | "created_at">): Promise<Produtor> {
  // Usa API route com service_role_key para evitar falha de RLS quando o JWT do browser expira
  const res = await fetch("/api/produtores/criar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(p),
  });
  const json = await res.json();

  if (res.status === 409 && json.error === "duplicado") {
    const existente = json.produtor_existente as Produtor;
    if (confirm(`Já existe um produtor com esse CPF/CNPJ: "${existente.nome}".\n\nUsar o cadastro existente em vez de criar um novo?`)) {
      return existente;
    }
    throw new Error("Cadastro cancelado — CPF/CNPJ já usado por outro produtor.");
  }

  if (!res.ok) throw new Error(json.error ?? "Erro ao criar produtor");
  invalidateCache("produtores");
  return json.produtor as Produtor;
}
export async function atualizarProdutor(id: string, p: Partial<Produtor>): Promise<void> {
  const { error } = await supabase.from("produtores").update(p).eq("id", id);
  if (error) throw error;
  invalidateCache("produtores");
}
export async function excluirProdutor(id: string): Promise<void> {
  const { error } = await supabase.from("produtores").delete().eq("id", id);
  if (error) throw error;
  invalidateCache("produtores");
}

// Busca produtores via owner_user_id da fazenda (admin raccotlo sem conta real do cliente)
export async function listarProdutoresViaFazenda(fazenda_id: string): Promise<Produtor[]> {
  const { data: fz } = await supabase.from("fazendas").select("owner_user_id, conta_id").eq("id", fazenda_id).maybeSingle();
  if (!fz) return [];
  if (fz.conta_id && !fz.conta_id.startsWith("sem_conta_")) {
    const { data, error } = await supabase.from("produtores").select("*").eq("conta_id", fz.conta_id).order("nome");
    if (!error && data?.length) return data;
  }
  if (fz.owner_user_id) {
    const { data, error } = await supabase.from("produtores").select("*").eq("owner_user_id", fz.owner_user_id).order("nome");
    if (!error) return data ?? [];
  }
  return [];
}

export async function listarProdutoresDaConta(conta_id: string, fazenda_id?: string): Promise<Produtor[]> {
  return cached(`produtores:${conta_id}:${fazenda_id ?? ""}`, async () => {
    // Usa API route com service_role_key para evitar falha de RLS quando JWT expira
    const params = new URLSearchParams({ conta_id });
    if (fazenda_id) params.set("fazenda_id", fazenda_id);
    const res = await fetch(`/api/produtores/listar?${params}`);
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? "Erro ao listar produtores");
    return (json.produtores ?? []) as Produtor[];
  });
}

// ————————————————————————————————————————
// INSCRIÇÕES ESTADUAIS DO PRODUTOR
// ————————————————————————————————————————

export async function listarIEsDoProdutor(produtor_id: string, fazenda_id?: string): Promise<ProdutorIE[]> {
  let q = supabase
    .from("produtor_inscricoes_estaduais")
    .select("*")
    .eq("produtor_id", produtor_id);
  if (fazenda_id) q = q.eq("fazenda_id", fazenda_id);
  const { data } = await q.order("estado");
  return data ?? [];
}

// Achado real 28/09/2026 (auditoria de integridade): a versão antiga apagava TODAS as IEs do
// produtor e reinseria com UUID novo a cada salvamento — mesmo sem nenhuma alteração de verdade.
// Isso quebrava, em silêncio, o vínculo com contratos/arrendamentos (ON DELETE SET NULL) e órfava
// a configuração fiscal por IE (`fiscal_pf_<cpf>__ie_<id antigo>`, com série/número/CRT daquela IE)
// — confirmado em produção: 4 configurações órfãs, 2 produtores reais afetados. Agora preserva o
// id de cada IE (a tela já gera um UUID estável ao adicionar uma linha nova — `newIE` em
// app/cadastros/page.tsx): atualiza quem já existe, insere só quem é novo, e exclui só quem foi
// removido explicitamente da lista pelo usuário.
export async function salvarIEsDoProdutor(produtor_id: string, ies: (Omit<ProdutorIE, "created_at"> & { id: string })[], fazenda_id?: string): Promise<void> {
  let qExistentes = supabase.from("produtor_inscricoes_estaduais").select("id").eq("produtor_id", produtor_id);
  if (fazenda_id) qExistentes = qExistentes.eq("fazenda_id", fazenda_id);
  const { data: existentes } = await qExistentes;
  const idsAtuais = new Set((existentes ?? []).map(r => r.id as string));
  const idsNovos = new Set(ies.map(ie => ie.id));

  const idsParaExcluir = [...idsAtuais].filter(id => !idsNovos.has(id));
  if (idsParaExcluir.length > 0) {
    const { error: errDel } = await supabase.from("produtor_inscricoes_estaduais").delete().in("id", idsParaExcluir);
    if (errDel) throw errDel;
  }
  if (ies.length > 0) {
    const { error: errUp } = await supabase.from("produtor_inscricoes_estaduais").upsert(
      ies.map(ie => ({ ...ie, produtor_id, ...(fazenda_id ? { fazenda_id } : {}) })),
      { onConflict: "id" }
    );
    if (errUp) throw errUp;
  }
}

export async function adicionarIEAoProdutor(ie: Omit<ProdutorIE, "id" | "created_at">): Promise<void> {
  const { error } = await supabase.from("produtor_inscricoes_estaduais").insert(ie);
  if (error) throw error;
}

// Carrega IEs de múltiplos produtores em uma só query — para popular dropdowns
export async function listarIEsDeMultiplosProdutores(produtor_ids: string[]): Promise<ProdutorIE[]> {
  if (!produtor_ids.length) return [];
  const { data } = await supabase
    .from("produtor_inscricoes_estaduais")
    .select("*")
    .in("produtor_id", produtor_ids)
    .order("estado");
  return data ?? [];
}

// ————————————————————————————————————————
// MATRÍCULAS DE IMÓVEIS
// ————————————————————————————————————————

export async function listarMatriculas(fazenda_id: string | string[]): Promise<MatriculaImovel[]> {
  const { data, error } = await supabase.from("matriculas_imoveis").select("*").in("fazenda_id", Array.isArray(fazenda_id) ? fazenda_id : [fazenda_id]).order("numero");
  if (error) throw error;
  return data ?? [];
}
export async function criarMatricula(m: Omit<MatriculaImovel, "id" | "created_at">): Promise<MatriculaImovel> {
  const { data, error } = await supabase.from("matriculas_imoveis").insert(m).select().single();
  if (error) throw error;
  return data;
}
export async function atualizarMatricula(id: string, m: Partial<MatriculaImovel>): Promise<void> {
  const { error } = await supabase.from("matriculas_imoveis").update(m).eq("id", id);
  if (error) throw error;
}
export async function excluirMatricula(id: string): Promise<void> {
  const { error } = await supabase.from("matriculas_imoveis").delete().eq("id", id);
  if (error) throw error;
}

// ————————————————————————————————————————
// PESSOAS (CLIENTES / FORNECEDORES)
// ————————————————————————————————————————

const sortPessoas = (arr: Pessoa[]) =>
  [...arr].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" }));

// Pontuação de riqueza do cadastro — quanto maior, mais completo o registro.
// Usada para resolver duplicatas com mesmo CNPJ/CPF: mantemos o mais completo.
function riquezaPessoa(p: Pessoa): number {
  let score = 0;
  const doc = p.cpf_cnpj ?? "";
  if (/[.\-/]/.test(doc)) score += 4;         // tem máscara (formatado)
  if (p.email)            score += 3;
  if (p.municipio)        score += 2;
  if (p.telefone)         score += 1;
  if (p.cep)              score += 1;
  if (p.logradouro)       score += 1;
  return score;
}

// Deduplica por CNPJ/CPF normalizado, mantendo o registro mais completo.
function dedupPessoas(arr: Pessoa[]): Pessoa[] {
  const map = new Map<string, Pessoa>();
  for (const p of arr) {
    const key = (p.cpf_cnpj ?? "").replace(/\D/g, "") || p.id;
    const existing = map.get(key);
    if (!existing || riquezaPessoa(p) > riquezaPessoa(existing)) {
      map.set(key, p);
    }
  }
  return [...map.values()];
}

export async function listarPessoas(fazenda_id: string): Promise<Pessoa[]> {
  const PAGE = 1000;
  let all: Pessoa[] = [];
  let from = 0;
  while (true) {
    const { data, error } = await supabase.from("pessoas").select("*").eq("fazenda_id", fazenda_id).order("nome").order("id").range(from, from + PAGE - 1);
    if (error) throw error;
    all = [...all, ...(data ?? [])];
    if (!data || data.length < PAGE) break;
    from += PAGE;
  }
  return sortPessoas(dedupPessoas(all));
}

// Resolve IDs de fazendas dado contaId + fallback de fazenda individual
// Delega para /api/fazenda/da-conta (service_role — imune a RLS e a JWT
// expirado) em vez de consultar "fazendas" direto com o cliente anon. Mesma
// robustez que resolverFazendaIds() já usa; assinatura externa inalterada
// para não exigir mudança nos ~16 call sites existentes.
async function resolverFazendaIdsDaConta(fazenda_id_fallback?: string | null): Promise<string[]> {
  if (fazenda_id_fallback) {
    try {
      const res = await fetch("/api/fazenda/da-conta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fazenda_id: fazenda_id_fallback }),
      });
      if (res.ok) {
        const json = await res.json() as { ok: boolean; fazendas?: { id: string }[] };
        if (json.ok && json.fazendas?.length) {
          return [...new Set([...json.fazendas.map(f => f.id), fazenda_id_fallback])];
        }
      }
    } catch { /* cai no fallback abaixo */ }

    // Fallback: inclui sempre a fazenda âncora para garantir visibilidade
    return [fazenda_id_fallback];
  }
  const fzs = await listarFazendas();
  return fzs.map(f => f.id);
}

// Resolve só o conta_id de uma fazenda (reaproveita a mesma rota de
// resolverFazendaIdsDaConta, sem mexer na assinatura dela — usada em ~23
// outros lugares). Usado pra gravar Pessoa pelo dono real (conta_id), não
// mais pela fazenda que por acaso estava ativa na sessão.
async function resolverContaId(fazenda_id?: string | null): Promise<string | null> {
  if (!fazenda_id) return null;
  try {
    const res = await fetch("/api/fazenda/da-conta", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fazenda_id }),
    });
    if (!res.ok) return null;
    const json = await res.json() as { ok: boolean; fazendas?: { conta_id?: string | null }[] };
    return json.fazendas?.[0]?.conta_id ?? null;
  } catch { return null; }
}

// Carrega pessoas de TODAS as fazendas da conta (nova arquitetura multi-fazenda)
export async function listarPessoasDaConta(fazenda_id_fallback?: string | null): Promise<Pessoa[]> {
  return cached(`pessoas:${fazenda_id_fallback ?? ""}`, async () => {
    const ids = await resolverFazendaIdsDaConta(fazenda_id_fallback);
    if (!ids.length) return [];
    const PAGE = 1000;
    let all: Pessoa[] = [];
    let from = 0;
    while (true) {
      const { data, error } = await supabase.from("pessoas").select("*").in("fazenda_id", ids).order("nome").order("id").range(from, from + PAGE - 1);
      if (error) throw error;
      all = [...all, ...(data ?? [])];
      if (!data || data.length < PAGE) break;
      from += PAGE;
    }
    return sortPessoas(dedupPessoas(all));
  });
}

// Carrega contas bancárias de TODAS as fazendas da conta
export async function listarContasBancariasDaConta(fazenda_id_fallback?: string | null): Promise<{ id: string; nome: string; banco: string; agencia: string; conta: string; fazenda_id: string }[]> {
  return cached(`contasBancarias:${fazenda_id_fallback ?? ""}`, async () => {
    const ids = await resolverFazendaIdsDaConta(fazenda_id_fallback);
    if (!ids.length) return [];
    const { data, error } = await supabase.from("contas_bancarias").select("id, nome, banco, agencia, conta, fazenda_id").in("fazenda_id", ids).eq("ativa", true).order("nome");
    if (error) throw error;
    return data ?? [];
  });
}
export async function criarPessoa(p: Omit<Pessoa, "id" | "created_at">): Promise<Pessoa> {
  if (p.cpf_cnpj) {
    // Compara por dígitos puros e formatado, limit(1)+array em vez de
    // maybeSingle() — mesmo padrão de bug encontrado em auditoria (91
    // fornecedores duplicados por comparação exata de string).
    const docRaw = p.cpf_cnpj.replace(/\D/g, "");
    const docFmt = docRaw.length === 14
      ? docRaw.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")
      : docRaw.length === 11 ? docRaw.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4") : docRaw;
    // Comparado na CONTA inteira, não só na fazenda de destino — o cadastro de Pessoa é do
    // cliente, comum a todas as fazendas dele (mesma regra já aplicada a Produtores). Sem isso,
    // o mesmo fornecedor/cliente ganhava um cadastro novo a cada fazenda diferente usada.
    const idsConta = await resolverFazendaIdsDaConta(p.fazenda_id);
    const { data: existenteList } = await supabase.from("pessoas")
      .select("*").in("fazenda_id", idsConta.length ? idsConta : [p.fazenda_id])
      .or(`cpf_cnpj.eq.${docRaw},cpf_cnpj.eq.${docFmt}`)
      .order("created_at", { ascending: true })
      .limit(1);
    const existente = existenteList?.[0] ?? null;
    if (existente) {
      if (confirm(`Já existe um cadastro com esse CPF/CNPJ: "${existente.nome}".\n\nUsar o cadastro existente em vez de criar um novo?`)) {
        return existente;
      }
      throw new Error("Cadastro cancelado — CPF/CNPJ já usado por outro cadastro.");
    }
  }
  // conta_id é o dono real do cadastro (ver tipo Pessoa) — resolvido a partir
  // da fazenda informada, gravado junto com fazenda_id (que continua NOT NULL
  // na tabela, mas deixa de ser o campo de escopo).
  const contaId = p.conta_id ?? await resolverContaId(p.fazenda_id);
  const { data, error } = await supabase.from("pessoas").insert({ ...p, conta_id: contaId }).select().single();
  if (error) throw error;
  invalidateCache("pessoas");
  return data;
}
export async function atualizarPessoa(id: string, p: Partial<Pessoa>): Promise<void> {
  const { error } = await supabase.from("pessoas").update(p).eq("id", id);
  if (error) throw error;
  invalidateCache("pessoas");
}
export async function excluirPessoa(id: string): Promise<void> {
  // Null out FK references that lack ON DELETE SET NULL before deleting
  await supabase.from("contratos_financeiros").update({ pessoa_id: null }).eq("pessoa_id", id);
  await supabase.from("contratos").update({ pessoa_id: null }).eq("pessoa_id", id);
  await supabase.from("nf_entradas").update({ pessoa_id: null }).eq("pessoa_id", id);
  await supabase.from("nf_servicos").update({ prestador_id: null }).eq("prestador_id", id);
  const { error } = await supabase.from("pessoas").delete().eq("id", id);
  if (error) throw error;
  invalidateCache("pessoas");
}

// ————————————————————————————————————————
// ANOS SAFRA
// ————————————————————————————————————————

// Ano Safra é um período de calendário do CLIENTE (conta) inteiro, não de uma
// fazenda específica — "2026/2027" é o mesmo ano safra pra todas as fazendas
// do mesmo cliente. Resolve a conta da fazenda pedida e busca por conta_id;
// fazenda_id vira fallback só pra contas antigas sem conta_id preenchido.
export async function listarAnosSafra(fazenda_id: string): Promise<AnoSafra[]> {
  return cached(`anosSafra:${fazenda_id}`, async () => {
    const { data: faz } = await supabase.from("fazendas").select("conta_id").eq("id", fazenda_id).maybeSingle();
    if (faz?.conta_id) {
      // Não usa .throwOnError — enquanto a migration da Seção 254 (anos_safra.conta_id)
      // não roda em todo ambiente, essa query falha com "column does not exist"; sem
      // isso o erro subia e quebrava a tela inteira em vez de cair no fallback abaixo.
      const { data, error } = await supabase.from("anos_safra").select("*").eq("conta_id", faz.conta_id).order("descricao");
      if (!error && data && data.length > 0) return data;
    }
    const { data, error } = await supabase.from("anos_safra").select("*").eq("fazenda_id", fazenda_id).order("descricao");
    if (error) throw error;
    if (data && data.length > 0) return data;
    // Fallback: anos_safra referenciados pelos ciclos desta fazenda (dados sem fazenda_id/conta_id direto)
    const { data: ciclosData } = await supabase.from("ciclos").select("ano_safra_id").eq("fazenda_id", fazenda_id);
    if (!ciclosData || ciclosData.length === 0) return [];
    const anoIds = [...new Set(ciclosData.map((c: { ano_safra_id: string }) => c.ano_safra_id).filter(Boolean))];
    if (anoIds.length === 0) return [];
    const { data: anos, error: e2 } = await supabase.from("anos_safra").select("*").in("id", anoIds).order("descricao");
    if (e2) throw e2;
    return anos ?? [];
  });
}
export async function criarAnoSafra(a: Omit<AnoSafra, "id" | "created_at">): Promise<AnoSafra> {
  const { data, error } = await supabase.from("anos_safra").insert(a).select().single();
  // PGRST204 = coluna não existe no cache do schema — enquanto a migration da
  // Seção 254 (anos_safra.conta_id) não roda em todo ambiente, insere sem
  // conta_id em vez de falhar a criação inteira.
  if (error?.code === "PGRST204" && "conta_id" in a) {
    const { conta_id: _drop, ...semContaId } = a;
    const retry = await supabase.from("anos_safra").insert(semContaId).select().single();
    if (retry.error) throw retry.error;
    invalidateCache("anosSafra");
    return retry.data;
  }
  if (error) throw error;
  invalidateCache("anosSafra");
  return data;
}
export async function atualizarAnoSafra(id: string, a: Partial<AnoSafra>): Promise<void> {
  const { error } = await supabase.from("anos_safra").update(a).eq("id", id);
  if (error) throw error;
  invalidateCache("anosSafra");
}
export async function excluirAnoSafra(id: string): Promise<void> {
  const { error } = await supabase.from("anos_safra").delete().eq("id", id);
  if (error) throw error;
  invalidateCache("anosSafra");
}

export async function encerrarAnoSafra(id: string, fazendaId: string): Promise<number> {
  // Fecha a safra
  const { error: e1 } = await supabase.from("anos_safra").update({ status: "encerrada" }).eq("id", id);
  if (e1) throw e1;
  // Encerra todos os contratos abertos/parciais desta safra
  return encerrarContratosPorSafras(fazendaId, [id]);
}

export async function reabrirAnoSafra(id: string): Promise<void> {
  const { error } = await supabase.from("anos_safra").update({ status: "ativa" }).eq("id", id);
  if (error) throw error;
}

// ————————————————————————————————————————
// CICLOS
// ————————————————————————————————————————

export async function listarCiclos(ano_safra_id: string, fazenda_id?: string | null): Promise<Ciclo[]> {
  let q = supabase.from("ciclos").select("*").eq("ano_safra_id", ano_safra_id);
  if (fazenda_id) q = q.eq("fazenda_id", fazenda_id);
  const { data, error } = await q.order("data_inicio");
  if (error) throw error;
  return data ?? [];
}
/** Ciclos e talhões de várias fazendas (o cliente todo) — para mostrar nomes em listas que juntam as fazendas. */
export async function listarCiclosDasFazendas(fazenda_ids: string[]): Promise<Ciclo[]> {
  if (!fazenda_ids.length) return [];
  const { data, error } = await supabase.from("ciclos").select("*").in("fazenda_id", fazenda_ids).order("data_inicio");
  if (error) throw error;
  return data ?? [];
}
export async function listarTalhoesDasFazendas(fazenda_ids: string[]): Promise<Talhao[]> {
  if (!fazenda_ids.length) return [];
  const { data, error } = await supabase.from("talhoes").select("*").in("fazenda_id", fazenda_ids).order("nome");
  if (error) throw error;
  return data ?? [];
}
/**
 * Ciclos do cliente inteiro, com a fazenda no nome. Para comercial, financeiro e notas: o custo ou a venda pode ser de
 * ciclo de outra fazenda (o Armazém, que não planta, compra insumo para a lavoura). Operações de lavoura seguem por fazenda.
 */
export async function listarCiclosDoCliente(fazendaIds: string[], fazendaId?: string | null, ano_safra_id?: string): Promise<Ciclo[]> {
  const ids = fazendaIds.length ? fazendaIds : fazendaId ? [fazendaId] : [];
  if (!ids.length) return [];
  let q = supabase.from("ciclos").select("*").in("fazenda_id", ids);
  if (ano_safra_id) q = q.eq("ano_safra_id", ano_safra_id);
  const [{ data, error }, { data: fazendas, error: eFaz }] = await Promise.all([
    q.order("data_inicio").order("id"),
    supabase.from("fazendas").select("id,nome").in("id", ids),
  ]);
  if (error) throw error;
  if (eFaz) throw eFaz;
  const nomes = new Map((fazendas ?? []).map(f => [f.id as string, f.nome as string]));
  return rotularCiclos((data ?? []) as Ciclo[], id => nomes.get(id));
}
export async function listarTodosCiclos(fazenda_id: string | string[]): Promise<Ciclo[]> {
  const { data, error } = await supabase.from("ciclos").select("*").in("fazenda_id", Array.isArray(fazenda_id) ? fazenda_id : [fazenda_id]).order("data_inicio");
  if (error) throw error;
  return data ?? [];
}
export async function criarCiclo(c: Omit<Ciclo, "id" | "created_at">): Promise<Ciclo> {
  const { data, error } = await supabase.from("ciclos").insert(c).select().single();
  if (error) throw error;
  return data;
}
export async function atualizarCiclo(id: string, c: Partial<Ciclo>): Promise<void> {
  const { error } = await supabase.from("ciclos").update(c).eq("id", id);
  if (error) throw error;
}
export async function excluirCiclo(id: string): Promise<void> {
  const { error } = await supabase.from("ciclos").delete().eq("id", id);
  if (error) throw error;
}

// ————————————————————————————————————————
// MÁQUINAS
// ————————————————————————————————————————

export async function listarMaquinas(fazenda_id: string): Promise<Maquina[]> {
  // Máquinas são cadastradas numa fazenda só, mas em conta com várias fazendas
  // o seletor precisa listar as de toda a conta — mesmo padrão já corrigido em
  // Operações Gerenciais, Plano de Contas, Usuários e Grupos de Acesso. Sem
  // isso, uma NF processada numa fazenda sem máquina cadastrada mostrava o
  // seletor de veículo/frota vazio, mesmo a conta tendo centenas cadastradas.
  const ids = await resolverFazendaIdsDaConta(fazenda_id);
  const { data, error } = await supabase.from("maquinas").select("*").in("fazenda_id", ids.length ? ids : [fazenda_id]).order("nome");
  if (error) throw error;
  return data ?? [];
}

export type VeiculoUnificado = {
  ref: string;           // "m:uuid" para maquina, "v:uuid" para veiculo transportadora
  maquina_id?: string;
  veiculo_id?: string;
  label: string;         // "[ABC-1234] — Scania R450 (Fazenda X)"
  placa?: string;
  tipo: string;
  origem: "fazenda" | "transportadora";
  emplacado: boolean;    // tem placa registrada
};

const TIPOS_EMPLACADOS_MAQUINA = ["caminhao", "carreta", "carro"];

export async function listarVeiculosUnificados(
  fazendaIds: string[],
  filtro: "todos" | "emplacados" = "emplacados",
): Promise<VeiculoUnificado[]> {
  if (!fazendaIds.length) return [];

  const [maqRes, veiRes] = await Promise.all([
    supabase.from("maquinas").select("id,fazenda_id,nome,tipo,placa,ativa").in("fazenda_id", fazendaIds).eq("ativa", true).order("nome"),
    supabase.from("veiculos").select("id,fazenda_id,placa,tipo,proprietario,ativo").in("fazenda_id", fazendaIds).eq("ativo", true).order("placa"),
  ]);

  // Buscar nomes das fazendas para o label
  const fRes = await supabase.from("fazendas").select("id,nome").in("id", fazendaIds);
  const fMap: Record<string, string> = {};
  for (const f of fRes.data ?? []) fMap[f.id] = f.nome;

  const result: VeiculoUnificado[] = [];

  for (const m of (maqRes.data ?? []) as (Maquina & { fazenda_id: string })[]) {
    const emplacado = TIPOS_EMPLACADOS_MAQUINA.includes(m.tipo ?? "");
    if (filtro === "emplacados" && !emplacado) continue;
    const placa = m.placa?.toUpperCase() ?? "";
    const fazNome = fMap[m.fazenda_id] ?? "Fazenda";
    const label = placa
      ? `[${placa}] — ${m.nome} (${fazNome})`
      : `${m.nome} (${fazNome})`;
    result.push({ ref: `m:${m.id}`, maquina_id: m.id, label, placa: placa || undefined, tipo: m.tipo, origem: "fazenda", emplacado });
  }

  for (const v of (veiRes.data ?? []) as (Veiculo & { fazenda_id: string })[]) {
    const fazNome = fMap[v.fazenda_id] ?? "Transportadora";
    const placa = v.placa?.toUpperCase() ?? "";
    const nome = v.proprietario ? `${placa} — ${v.proprietario}` : placa;
    const label = `[${placa}] ${v.tipo ?? ""} (${fazNome})`.trim();
    result.push({ ref: `v:${v.id}`, veiculo_id: v.id, label, placa, tipo: v.tipo ?? "truck", origem: "transportadora", emplacado: true });
  }

  result.sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
  return result;
}
export async function criarMaquina(m: Omit<Maquina, "id" | "created_at">): Promise<Maquina> {
  const { data: existente } = await supabase.from("maquinas")
    .select("id").eq("fazenda_id", m.fazenda_id).ilike("nome", m.nome).maybeSingle();
  if (existente && !confirm(`Já existe uma máquina chamada "${m.nome}". Cadastrar mesmo assim?`)) {
    throw new Error("Cadastro cancelado.");
  }
  const { data, error } = await supabase.from("maquinas").insert(m).select().single();
  if (error) throw error;
  return data;
}
export async function atualizarMaquina(id: string, m: Partial<Maquina>): Promise<void> {
  const { error } = await supabase.from("maquinas").update(m).eq("id", id);
  if (error) throw error;
}
export async function excluirMaquina(id: string): Promise<void> {
  const { error } = await supabase.from("maquinas").delete().eq("id", id);
  if (error) throw error;
}

export async function excluirMaquinas(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const { error } = await supabase.from("maquinas").delete().in("id", ids);
  if (error) throw error;
}

// ————————————————————————————————————————
// BOMBAS DE COMBUSTÍVEL
// ————————————————————————————————————————

/**
 * Bombas e tanques de todas as fazendas do cliente, com o nome da fazenda. A NF de combustível pode ser descarregada
 * numa fazenda diferente da que recebeu a nota; buscar só a fazenda da NF deixava o seletor vazio (achado 05/11/2026).
 */
export async function listarBombasDoCliente(conta_id: string | null | undefined, fazendasReserva: string[]): Promise<(BombaCombustivel & { fazenda_nome?: string })[]> {
  // Fazendas do cliente pela conta; sem conta, a da reserva vira a conta (nunca só a fazenda da sessão)
  let fzs: { id: string; nome: string }[] = [];
  let conta = conta_id ?? null;
  if (!conta && fazendasReserva.filter(Boolean).length) {
    const { data } = await supabase.from("fazendas").select("conta_id").in("id", fazendasReserva.filter(Boolean)).not("conta_id", "is", null).limit(1);
    conta = (data?.[0]?.conta_id as string | undefined) ?? null;
  }
  if (conta) {
    const { data } = await supabase.from("fazendas").select("id, nome").eq("conta_id", conta);
    fzs = (data ?? []) as { id: string; nome: string }[];
  }
  if (!fzs.length && fazendasReserva.filter(Boolean).length) {
    const { data } = await supabase.from("fazendas").select("id, nome").in("id", fazendasReserva.filter(Boolean));
    fzs = (data ?? []) as { id: string; nome: string }[];
  }
  if (!fzs.length) return [];
  // Sem junção com fazendas: bombas_combustivel não tem chave estrangeira para fazendas e o select "*, fazendas(nome)"
  // falhava SEMPRE ("Could not find a relationship") — a NF de combustível ficava sem nenhuma bomba (achado 18/11/2026)
  const { data, error } = await supabase.from("bombas_combustivel").select("*").in("fazenda_id", fzs.map(f => f.id)).order("nome");
  if (error) throw error;
  const nome = new Map(fzs.map(f => [f.id, f.nome]));
  return ((data ?? []) as BombaCombustivel[]).filter(b => b.ativa !== false).map(b => ({ ...b, fazenda_nome: nome.get(b.fazenda_id) }));
}

export async function listarBombas(fazenda_id: string | string[]): Promise<BombaCombustivel[]> {
  const { data, error } = await supabase.from("bombas_combustivel").select("*").in("fazenda_id", Array.isArray(fazenda_id) ? fazenda_id : [fazenda_id]).order("nome");
  if (error) throw error;
  return data ?? [];
}
export async function criarBomba(b: Omit<BombaCombustivel, "id" | "created_at">): Promise<BombaCombustivel> {
  const { data, error } = await supabase.from("bombas_combustivel").insert(b).select().single();
  if (error) throw error;
  return data;
}
export async function atualizarBomba(id: string, b: Partial<BombaCombustivel>): Promise<void> {
  const { error } = await supabase.from("bombas_combustivel").update(b).eq("id", id);
  if (error) throw error;
}
export async function excluirBomba(id: string): Promise<void> {
  const { error } = await supabase.from("bombas_combustivel").delete().eq("id", id);
  if (error) throw error;
}

// ————————————————————————————————————————
// FUNCIONÁRIOS
// ————————————————————————————————————————

export async function listarFuncionarios(fazenda_id: string | string[]): Promise<Funcionario[]> {
  const query = supabase.from("funcionarios").select("*").order("nome");
  const { data, error } = Array.isArray(fazenda_id)
    ? await query.in("fazenda_id", fazenda_id)
    : await query.eq("fazenda_id", fazenda_id);
  if (error) throw error;
  return data ?? [];
}
export async function criarFuncionario(f: Omit<Funcionario, "id" | "created_at">): Promise<Funcionario> {
  if (f.cpf) {
    const { data: existente } = await supabase.from("funcionarios")
      .select("id, nome").eq("fazenda_id", f.fazenda_id).eq("cpf", f.cpf).maybeSingle();
    if (existente && !confirm(`Já existe um funcionário com esse CPF: "${existente.nome}". Cadastrar mesmo assim?`)) {
      throw new Error("Cadastro cancelado.");
    }
  }
  const { data, error } = await supabase.from("funcionarios").insert(f).select().single();
  if (error) throw error;
  return data;
}
export async function atualizarFuncionario(id: string, f: Partial<Funcionario>): Promise<void> {
  const { data, error } = await supabase.from("funcionarios").update(f).eq("id", id).select("id").single();
  if (error) throw error;
  if (!data) throw new Error("O funcionário não foi atualizado. Recarregue o cadastro e tente novamente.");
}
export async function excluirFuncionario(id: string): Promise<void> {
  const { error } = await supabase.from("funcionarios").delete().eq("id", id);
  if (error) throw error;
}

// — Premiações —
// Funções da fazenda — por cliente. Os gatilhos da Seção 406 mantêm o texto do funcionário e o motorista em dia.
export async function listarFuncoes(conta_id: string): Promise<Funcao[]> {
  const { data, error } = await supabase.from("funcoes").select("*").eq("conta_id", conta_id).order("nome");
  if (error) throw error;
  return data ?? [];
}
export async function salvarFuncao(f: Pick<Funcao, "conta_id" | "nome" | "descricao" | "eh_motorista">, id?: string): Promise<Funcao> {
  const query = id ? supabase.from("funcoes").update(f).eq("id", id) : supabase.from("funcoes").insert(f);
  const { data, error } = await query.select().single();
  if (error) throw new Error(error.code === "23505" ? `Já existe a função "${f.nome}".` : error.message);
  return data;
}
export async function excluirFuncao(id: string): Promise<void> {
  const { count, error: erroUso } = await supabase.from("funcionarios").select("id", { count: "exact", head: true })
    .or(`funcao_id.eq.${id},funcoes_secundarias.cs.{${id}}`);
  if (erroUso) throw erroUso;
  if (count) throw new Error(`Esta função está em ${count} funcionário(s). Troque a função deles antes de excluir.`);
  const { error } = await supabase.from("funcoes").delete().eq("id", id);
  if (error) throw error;
}

export async function listarPremiacoesFuncionario(funcionario_id: string): Promise<FuncionarioPremiacao[]> {
  const [atuais, historicas] = await Promise.all([
    supabase.from("funcionarios_premiacoes").select("*").eq("funcionario_id", funcionario_id),
    supabase.from("funcionario_premiacoes").select("*").eq("funcionario_id", funcionario_id),
  ]);
  if (atuais.error) throw atuais.error;
  if (historicas.error) throw historicas.error;
  return unificarPremiacoes<FuncionarioPremiacao>(atuais.data ?? [], historicas.data ?? []).sort((a,b)=>b.mes_referencia.localeCompare(a.mes_referencia));
}
export async function criarPremiacao(p: Omit<FuncionarioPremiacao, "id" | "created_at">): Promise<FuncionarioPremiacao> {
  const { data: { session } } = await supabase.auth.getSession();
  const res = await fetch("/api/folha/salvar", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token ?? ""}` },
    body: JSON.stringify({ operacao: "salvar_premiacao", fazenda_id: p.fazenda_id, funcionario_id: p.funcionario_id, mes_referencia: p.mes_referencia, data_pagamento: p.data_pagamento, descricao: p.descricao, valor: p.valor }) });
  const json = await res.json();
  if (!res.ok || !json.ok) throw new Error(json.error || "Não foi possível salvar a premiação.");
  return { ...json.data, origem_tabela: "funcionarios_premiacoes" };
}
export async function excluirPremiacao(id: string, origem: OrigemPremiacao = "funcionario_premiacoes"): Promise<void> {
  if (origem === "funcionario_premiacoes") throw new Error("Registro histórico: concilie o CP existente antes de alterar ou excluir a premiação.");
  const { data: { session } } = await supabase.auth.getSession();
  const res = await fetch("/api/folha/salvar", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token ?? ""}` }, body: JSON.stringify({ operacao: "excluir_premiacao", id }) });
  const json = await res.json();
  if (!res.ok || !json.ok) throw new Error(json.error || "Não foi possível excluir a premiação.");
}

// — Férias —
export async function listarFeriasFuncionario(funcionario_id: string): Promise<FuncionarioFerias[]> {
  const { data, error } = await supabase.from("funcionario_ferias").select("*").eq("funcionario_id", funcionario_id).order("periodo_inicio");
  if (error) throw error;
  return data ?? [];
}
export async function salvarFeriasGozo(id: string, dados: Partial<FuncionarioFerias>): Promise<void> {
  const { error } = await supabase.from("funcionario_ferias").update(dados).eq("id", id);
  if (error) throw error;
}
export async function sincronizarPeriodosFerias(funcionario_id: string, fazenda_id: string, data_admissao: string): Promise<void> {
  const admissao = new Date(data_admissao);
  const hoje = new Date();
  const { data: existentes } = await supabase.from("funcionario_ferias").select("periodo_inicio").eq("funcionario_id", funcionario_id);
  const existentesSet = new Set((existentes ?? []).map((r: { periodo_inicio: string }) => r.periodo_inicio.slice(0, 10)));

  const inserir: object[] = [];
  let ano = 1;
  while (true) {
    const inicio = new Date(admissao);
    inicio.setFullYear(inicio.getFullYear() + (ano - 1));
    const fim = new Date(inicio);
    fim.setFullYear(fim.getFullYear() + 1);
    fim.setDate(fim.getDate() - 1);
    if (inicio > hoje) break;
    const isoInicio = inicio.toISOString().slice(0, 10);
    if (!existentesSet.has(isoInicio)) {
      const status = fim > hoje ? "aquisindo" : "disponivel";
      inserir.push({ funcionario_id, fazenda_id, periodo_inicio: isoInicio, periodo_fim: fim.toISOString().slice(0, 10), status });
    }
    ano++;
    if (ano > 50) break;
  }
  if (inserir.length > 0) await supabase.from("funcionario_ferias").insert(inserir);
}

// — Folha mensal —
export async function processarFolhaMensal(fazenda_id: string, mes_referencia: string): Promise<{ gerados: number }> {
  const { data: funcs, error: funcionariosErro } = await supabase.from("funcionarios").select("*").eq("fazenda_id", fazenda_id).eq("ativo", true);
  if (funcionariosErro) throw funcionariosErro;
  if (!funcs || funcs.length === 0) return { gerados: 0 };

  // Busca IDs das operações gerenciais por classificação (FAZ = 2.01.01.10, ADM = 2.02.01.03)
  // Precisa cobrir as OGs globais/da conta (fazenda_id NULL), não só as legadas por fazenda —
  // senão os salários saem sempre sem classificação contábil.
  const contaIdFolha = await resolverContaIdDaFazenda(fazenda_id);
  // Plano de contas antigo pode estar gravado em outra fazenda do cliente: busca em todas, preferindo a da folha
  const fazendasCliente = await resolverFazendaIdsDaConta(fazenda_id);
  const { data: opsData } = await supabase.from("operacoes_gerenciais")
    .select("id, classificacao, fazenda_id").or(ogOrFilter(contaIdFolha, [...new Set([fazenda_id, ...fazendasCliente])]));
  const opsByClass: Record<string, string> = {};
  for (const op of (opsData ?? [])) if (!opsByClass[op.classificacao] || op.fazenda_id === fazenda_id) opsByClass[op.classificacao] = op.id;

  const anoMes = mes_referencia; // YYYY-MM
  let gerados = 0;

  for (const f of funcs) {
    if (!f.salario_base) continue;
    // Contas a Pagar de salário = valor que o funcionário recebe em mãos (líquido + complemento),
    // não o bruto da carteira.
    const sal = valorEmMaos(f);

    // FAZ = funcionários da fazenda, ADM = administrativos
    const prefixo = f.area_trabalho === "administrativo" ? "2.01.02.01.03" : "2.01.01.10";
    const dataComp = `${anoMes}-01`;

    // Apenas salário — FGTS, INSS, Sistema S, SAT/RAT e provisões são lançados manualmente via guias
    const lancamentos = [
      { descricao: `Salário — ${f.nome}`, valor: sal, class: `${prefixo}.001`, label: "SALÁRIOS" },
    ];

    for (const l of lancamentos) {
      if (l.valor <= 0) continue;
      const { data: existing, error: existenteErro } = await supabase.from("lancamentos").select("id")
        .eq("fazenda_id", fazenda_id).eq("descricao", l.descricao)
        .eq("data_lancamento", dataComp).eq("tipo", "pagar").maybeSingle();
      if (existenteErro) throw existenteErro;
      if (existing) continue;
      const { error: salarioErro } = await supabase.from("lancamentos").insert({
        fazenda_id,
        tipo: "pagar",
        moeda: "BRL",
        descricao: l.descricao,
        valor: l.valor,
        data_lancamento: dataComp,
        data_vencimento: vencimentoSalario(anoMes),
        status: "em_aberto",
        auto: true,
        operacao_gerencial_id: opsByClass[l.class] ?? null,
        categoria: l.label,
        // O funcionário é o "fornecedor" do título (coluna Fornecedor do CP); sem ele o título ficava sem nome
        funcionario_id: f.id,
        origem_lancamento: "manual",
      });
      if (salarioErro) throw new Error(`Salário de ${f.nome}: ${salarioErro.message}`);
      gerados++;
    }
  }
  return { gerados };
}

// ————————————————————————————————————————
// GRUPOS DE USUÁRIOS
// ————————————————————————————————————————

export async function listarGrupos(fazendaIds: string[]): Promise<GrupoUsuario[]> {
  if (!fazendaIds || fazendaIds.length === 0) return [];
  // Inclui grupos globais (fazenda_id NULL, templates compartilhados) além dos da conta
  const { data, error } = await supabase.from("grupos_usuarios").select("*")
    .or(`fazenda_id.in.(${fazendaIds.join(",")}),fazenda_id.is.null`)
    .order("nome");
  if (error) throw error;
  return data ?? [];
}
export async function criarGrupo(g: Omit<GrupoUsuario, "id" | "created_at">): Promise<GrupoUsuario> {
  const { data, error } = await supabase.from("grupos_usuarios").insert(g).select().single();
  if (error) throw error;
  return data;
}
export async function atualizarGrupo(id: string, g: Partial<GrupoUsuario>): Promise<void> {
  const { error } = await supabase.from("grupos_usuarios").update(g).eq("id", id);
  if (error) throw error;
}
export async function excluirGrupo(id: string): Promise<void> {
  const { error } = await supabase.from("grupos_usuarios").delete().eq("id", id);
  if (error) throw error;
}

// ————————————————————————————————————————
// USUÁRIOS
// ————————————————————————————————————————

export async function listarUsuarios(fazendaIds: string[]): Promise<Usuario[]> {
  if (!fazendaIds || fazendaIds.length === 0) return [];
  // Não confia só no array recebido — useAuth().fazendaIds pode vir incompleto
  // (ex: sessão raccotlo navegando pela conta de um cliente com várias
  // fazendas, exatamente como já visto em Operações Gerenciais e Plano de
  // Contas). Resolve de novo no servidor e junta com o que veio do chamador.
  const idsConta = await resolverFazendaIdsDaConta(fazendaIds[0]);
  const idsFiltro = [...new Set([...idsConta, ...fazendaIds])];
  const { data, error } = await supabase.from("usuarios").select("*").in("fazenda_id", idsFiltro).order("nome");
  if (error) throw error;
  const rows = (data ?? []) as Usuario[];
  // Enriquecer com role do perfis para exibição no cadastro
  const authIds = rows.map(r => r.auth_user_id).filter(Boolean) as string[];
  if (authIds.length > 0) {
    const { data: perfis } = await supabase.from("perfis").select("user_id, role").in("user_id", authIds);
    const roleMap: Record<string, string> = {};
    (perfis ?? []).forEach((p: { user_id: string; role: string }) => { roleMap[p.user_id] = p.role; });
    return rows.map(r => ({ ...r, role: r.auth_user_id ? roleMap[r.auth_user_id] : undefined }));
  }
  return rows;
}
export async function criarUsuario(u: Omit<Usuario, "id" | "created_at">): Promise<Usuario> {
  // Select-then-insert/update para não depender de constraint específico no banco
  if (u.fazenda_id && u.email) {
    const { data: existing } = await supabase
      .from("usuarios")
      .select("id")
      .eq("fazenda_id", u.fazenda_id)
      .eq("email", u.email)
      .maybeSingle();
    if (existing) {
      const { data, error } = await supabase
        .from("usuarios")
        .update(u)
        .eq("id", existing.id)
        .select()
        .single();
      if (error) throw error;
      return data;
    }
  }
  const { data, error } = await supabase.from("usuarios").insert(u).select().single();
  if (error) throw error;
  return data;
}
export async function atualizarUsuario(id: string, u: Partial<Usuario>): Promise<void> {
  const { error } = await supabase.from("usuarios").update(u).eq("id", id);
  if (error) throw error;
}
export async function excluirUsuario(id: string): Promise<void> {
  const { error } = await supabase.from("usuarios").delete().eq("id", id);
  if (error) throw error;
}

// ————————————————————————————————————————
// EMPRESAS (PRODUTORES PF / PJ)
// ————————————————————————————————————————

export async function listarEmpresas(fazenda_id: string | string[]): Promise<Empresa[]> {
  const { data, error } = await supabase.from("empresas").select("*").in("fazenda_id", Array.isArray(fazenda_id) ? fazenda_id : [fazenda_id]).order("nome");
  if (error) throw error;
  return data ?? [];
}

// Empresas (PJ) deste produtor específico, sem filtro de fazenda — usado na
// aba Inscrições Estaduais pra permitir vincular uma IE à empresa do produtor
// em vez de a uma fazenda (produtor pode ter empresas em mais de uma fazenda).
export async function listarEmpresasDoProdutor(produtor_id: string): Promise<Empresa[]> {
  const { data, error } = await supabase.from("empresas").select("*").eq("produtor_id", produtor_id).order("nome");
  if (error) throw error;
  return data ?? [];
}

export async function listarEmpresasDaConta(fazendaIds: string[]): Promise<Empresa[]> {
  if (!fazendaIds.length) return [];
  return cached(`empresas:${[...fazendaIds].sort().join(",")}`, async () => {
    const { data, error } = await supabase
      .from("empresas")
      .select("*")
      .in("fazenda_id", fazendaIds)
      .order("nome");
    if (error) throw error;
    // Deduplica por nome: cliente com múltiplas fazendas registra a mesma empresa em cada uma
    const seen = new Set<string>();
    return (data ?? []).filter(e => {
      const key = e.nome?.trim().toUpperCase() ?? e.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  });
}

// ─── empresa_lancamentos ────────────────────────────────────
import type { EmpresaLancamento } from "./supabase";

export async function listarEmpresaLancamentos(
  fazendaIds: string[],
  opts?: { empresaId?: string; tipo?: "pagar" | "receber"; de?: string; ate?: string; status?: string }
): Promise<EmpresaLancamento[]> {
  if (!fazendaIds.length) return [];
  let q = supabase
    .from("empresa_lancamentos")
    .select("*, empresas(nome), pessoas(nome_razao_social:nome)")
    .in("fazenda_id", fazendaIds)
    .order("data_vencimento", { ascending: true });
  if (opts?.empresaId) q = q.eq("empresa_id", opts.empresaId);
  if (opts?.tipo)      q = q.eq("tipo", opts.tipo);
  if (opts?.status)    q = q.eq("status", opts.status);
  if (opts?.de)        q = q.gte("data_vencimento", opts.de);
  if (opts?.ate)       q = q.lte("data_vencimento", opts.ate);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map((r: any) => ({
    ...r,
    empresa_nome: r.empresas?.nome ?? null,
    pessoa_nome:  r.pessoas?.nome_razao_social ?? null,
  }));
}

/**
 * Títulos de EMPRESA (empresa_lancamentos) no formato de Lancamento, para relatórios que leem a
 * tabela do produtor. Sem isso o relatório só enxergava os CP/CR de empresa antigos (que viviam em
 * lancamentos com empresa_id) e nunca os lançados depois — que vão para empresa_lancamentos.
 */
export async function listarEmpresaLancamentosComoLancamento(fazendaIds: string[], periodo?: { inicio: string; fim: string; base?: "data_vencimento" | "data_lancamento" | "data_baixa" }): Promise<Lancamento[]> {
  if (!fazendaIds.length) return [];
  const hoje = hojeLocal();
  let todos: Record<string, any>[] = [];
  for (let from = 0; ; from += 1000) {
    let consulta = supabase.from("empresa_lancamentos").select("*").in("fazenda_id", fazendaIds);
    if (periodo) {
      const campo = periodo.base === "data_baixa" ? "data_pagamento" : periodo.base === "data_lancamento" ? "created_at" : "data_vencimento";
      consulta = consulta.gte(campo, periodo.inicio).lte(campo, campo === "created_at" ? periodo.fim + "T23:59:59.999999" : periodo.fim);
    }
    const { data, error } = await consulta.order("data_vencimento", { ascending: true }).order("id", { ascending: true }).range(from, from + 999);
    if (error) throw error;
    todos = todos.concat(data ?? []);
    if (!data || data.length < 1000) break;
  }
  return todos.map(r => {
    const status = r.status === "pago" ? "baixado"
      : r.status === "parcial" ? "parcial"
      : r.status === "cancelado" ? "cancelado"
      : (r.data_vencimento && r.data_vencimento < hoje ? "vencido" : "em_aberto");
    return {
      id: r.id, fazenda_id: r.fazenda_id, tipo: r.tipo, moeda: r.moeda ?? "BRL",
      descricao: r.descricao, categoria: r.categoria ?? "",
      cotacao_usd: r.cotacao_usd ?? undefined, natureza: r.natureza ?? "real",
      centro_custo_id: r.centro_custo_id ?? undefined, produtor_id: r.produtor_id ?? undefined,
      origem_lancamento: r.origem_lancamento ?? r.origem ?? undefined,
      data_lancamento: (r.created_at ?? r.data_vencimento ?? "").slice(0, 10),
      data_vencimento: r.data_vencimento, data_baixa: r.data_pagamento ?? undefined,
      data_prorrogacao: r.data_prorrogacao ?? undefined,
      valor: Number(r.valor), valor_pago: r.valor_pago ?? undefined, status, auto: false,
      titulo_origem_id:r.titulo_origem_id,valor_titulo_origem:r.valor_titulo_origem,pagamento_parcial:r.pagamento_parcial,
      lote_id: r.lote_id ?? undefined, origem_tabela: "empresa_lancamentos", empresa_id: r.empresa_id, pessoa_id: r.pessoa_id ?? undefined, conta_bancaria: r.conta_bancaria ?? undefined,
      operacao_gerencial_id: r.operacao_gerencial_id ?? undefined, ano_safra_id: r.ano_safra_id ?? undefined,
      ciclo_id: r.ciclo_id ?? undefined, agrupador: r.agrupador ?? undefined,
      valor_multa: r.valor_multa ?? undefined, valor_juros: r.valor_juros ?? undefined, valor_desconto: r.valor_desconto ?? undefined,
      nfe_numero: r.numero_documento ?? undefined, nf_entrada_id: r.nf_entrada_id ?? undefined, conciliado: r.conciliado ?? false,
    } as unknown as Lancamento;
  });
}

export async function criarEmpresaLancamento(
  l: Omit<EmpresaLancamento, "id" | "numero" | "created_at" | "empresa_nome" | "pessoa_nome">
): Promise<EmpresaLancamento> {
  const { data, error } = await supabase.from("empresa_lancamentos").insert(l).select().single();
  if (error) throw error;
  return data;
}

export async function atualizarEmpresaLancamento(id: string, patch: Partial<EmpresaLancamento>, limparAusentes = false): Promise<void> {
  const payload = limparAusentes ? Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v === undefined ? null : v])) : patch;
  const { data, error } = await supabase.from("empresa_lancamentos").update(payload).eq("id", id).select("id");
  if (error) throw error;
  if (data?.length !== 1) throw new Error("O título da empresa não foi atualizado. Recarregue a lista.");
}

export async function excluirEmpresaLancamento(id: string): Promise<void> {
  const bloqueio = motivoBloqueioExclusao(await notaDoTitulo(supabase, "empresa_lancamentos", id));
  if (bloqueio) throw new Error(bloqueio);
  const { error } = await supabase.from("empresa_lancamentos").delete().eq("id", id);
  if (error) throw error;
}

export async function baixarEmpresaLancamento(
  id: string, dataPagamento: string, valorPago: number
): Promise<void> {
  const { error } = await supabase.from("empresa_lancamentos").update({
    status: "pago", data_pagamento: dataPagamento, valor_pago: valorPago,
  }).eq("id", id);
  if (error) throw error;
}

export async function criarEmpresa(e: Omit<Empresa, "id" | "created_at">): Promise<Empresa> {
  const { data, error } = await supabase.from("empresas").insert(e).select().single();
  if (error) throw error;
  invalidateCache("empresas");
  return data;
}

export async function atualizarEmpresa(id: string, e: Partial<Empresa>): Promise<void> {
  const { error } = await supabase.from("empresas").update(e).eq("id", id);
  if (error) throw error;
  invalidateCache("empresas");
}

export async function excluirEmpresa(id: string): Promise<void> {
  const { error } = await supabase.from("empresas").delete().eq("id", id);
  if (error) throw error;
  invalidateCache("empresas");
}

// ————————————————————————————————————————
// CONTAS BANCÁRIAS
// ————————————————————————————————————————

export async function listarBancos(): Promise<import("./supabase").Banco[]> {
  const { data, error } = await supabase.from("bancos").select("*").eq("ativo", true).order("nome_curto");
  if (error) throw error;
  return data ?? [];
}

export async function listarContas(fazenda_id: string | string[]): Promise<ContaBancaria[]> {
  const { data, error } = await supabase.from("contas_bancarias").select("*").in("fazenda_id", Array.isArray(fazenda_id) ? fazenda_id : [fazenda_id]).order("nome");
  if (error) throw error;
  return data ?? [];
}

// Contas bancárias do produtor de TODAS as fazendas da conta (não só da fazenda ativa) —
// exclui contas de empresa. Usado nos selects de Conta de Pagamento/Recebimento do lado Produtor.
// Seletores de conta mostram só contas ativas: conta desativada (ex.: recriada em outra fazenda) aparecia em dobro
// no CP/CR (achado 05/11/2026). Quem precisa das inativas pede incluirInativas.
type OpcoesContas = { incluirInativas?: boolean };
export async function listarContasProdutorDaConta(conta_id: string, opts?: OpcoesContas): Promise<ContaBancaria[]> {
  const { data: fzs, error: errFz } = await supabase.from("fazendas").select("id").eq("conta_id", conta_id);
  if (errFz) throw errFz;
  const ids = (fzs ?? []).map(f => f.id as string);
  if (ids.length === 0) return [];
  let q = supabase.from("contas_bancarias").select("*").in("fazenda_id", ids).is("empresa_id", null);
  if (!opts?.incluirInativas) q = q.or("ativa.is.null,ativa.eq.true");
  const { data, error } = await q.order("nome");
  if (error) throw error;
  return data ?? [];
}

export async function listarContasPorEmpresa(empresa_id: string, opts?: OpcoesContas): Promise<ContaBancaria[]> {
  let q = supabase.from("contas_bancarias").select("*").eq("empresa_id", empresa_id);
  if (!opts?.incluirInativas) q = q.or("ativa.is.null,ativa.eq.true");
  const { data, error } = await q.order("nome");
  if (error) throw error;
  return data ?? [];
}

/** Lançamento antigo gravado numa conta hoje inativa: a conta continua no seletor, marcada, para não sumir ao editar. */
export async function comContaAtual(lista: ContaBancaria[], id?: string | null): Promise<ContaBancaria[]> {
  if (!id || lista.some(c => c.id === id)) return lista;
  const { data } = await supabase.from("contas_bancarias").select("*").eq("id", id).maybeSingle();
  return data ? [...lista, { ...(data as ContaBancaria), nome: `${(data as ContaBancaria).nome} (inativa)` }] : lista;
}

export async function criarConta(c: Omit<ContaBancaria, "id" | "created_at">): Promise<ContaBancaria> {
  const { data, error } = await supabase.from("contas_bancarias").insert(c).select().single();
  if (error) throw error;
  invalidateCache("contasBancarias");
  return data;
}

export async function atualizarContaBancaria(id: string, c: Partial<ContaBancaria>): Promise<void> {
  const { error } = await supabase.from("contas_bancarias").update(c).eq("id", id);
  if (error) throw error;
  invalidateCache("contasBancarias");
}

export async function excluirConta(id: string): Promise<void> {
  const { error } = await supabase.from("contas_bancarias").delete().eq("id", id);
  if (error) throw error;
  invalidateCache("contasBancarias");
}

// ————————————————————————————————————————
// DEPÓSITOS
// ————————————————————————————————————————

// ── Benfeitorias ─────────────────────────────────────────────
export async function listarBenfeitorias(fazenda_id: string | string[]): Promise<Benfeitoria[]> {
  const { data, error } = await supabase.from("benfeitorias").select("*").in("fazenda_id", Array.isArray(fazenda_id) ? fazenda_id : [fazenda_id]).order("tipo").order("nome");
  if (error) throw error;
  return data ?? [];
}
export async function criarBenfeitoria(b: Omit<Benfeitoria, "id" | "created_at">): Promise<Benfeitoria> {
  const { data, error } = await supabase.from("benfeitorias").insert(b).select().single();
  if (error) throw error;
  return data;
}
export async function atualizarBenfeitoria(id: string, b: Partial<Benfeitoria>): Promise<void> {
  const { error } = await supabase.from("benfeitorias").update(b).eq("id", id);
  if (error) throw error;
}
export async function excluirBenfeitoria(id: string): Promise<void> {
  const { error } = await supabase.from("benfeitorias").delete().eq("id", id);
  if (error) throw error;
}

// ── Bens (patrimônio alienado a consórcios) ──────────────────
import type { Bem, BemConsorcioVinculo } from "./supabase";

export async function listarBens(conta_id: string): Promise<Bem[]> {
  const { data, error } = await supabase
    .from("bens")
    .select("*, bem_consorcios(id, consorcio_id, consorcio:consorcios(id,administradora,numero_cota,grupo,tipo_bem,valor_credito,valor_parcela_mensal,total_parcelas,parcelas_pagas,status))")
    .eq("conta_id", conta_id)
    .order("tipo")
    .order("descricao");
  if (error) throw error;
  return (data ?? []).map((b: Record<string, unknown>) => ({
    ...(b as Bem),
    consorcios_vinculados: (b.bem_consorcios as BemConsorcioVinculo[]) ?? [],
  }));
}

export async function criarBem(b: Omit<Bem, "id" | "created_at" | "consorcios_vinculados">): Promise<Bem> {
  const { data, error } = await supabase.from("bens").insert(b).select().single();
  if (error) throw error;
  return data;
}

export async function atualizarBem(id: string, b: Partial<Omit<Bem, "consorcios_vinculados">>): Promise<void> {
  const { error } = await supabase.from("bens").update(b).eq("id", id);
  if (error) throw error;
}

export async function excluirBem(id: string): Promise<void> {
  const { error } = await supabase.from("bens").delete().eq("id", id);
  if (error) throw error;
}

export async function vincularConsorciosBem(bem_id: string, consorcio_ids: string[]): Promise<void> {
  await falharSeErro(supabase.from("bem_consorcios").delete().eq("bem_id", bem_id), "excluir bem_consorcios");
  if (consorcio_ids.length > 0) {
    const { error } = await supabase.from("bem_consorcios").insert(
      consorcio_ids.map(consorcio_id => ({ bem_id, consorcio_id }))
    );
    if (error) throw error;
  }
}

export async function listarConsorciosContemplados(conta_id: string): Promise<{ id: string; administradora: string; numero_cota: string; grupo: string; tipo_bem: string; valor_credito: number; total_parcelas: number; parcelas_pagas: number; fazenda_id: string }[]> {
  // busca fazendas da conta
  const { data: fazs } = await supabase.from("fazendas").select("id").eq("conta_id", conta_id);
  const ids = (fazs ?? []).map((f: { id: string }) => f.id);
  if (ids.length === 0) return [];
  const { data, error } = await supabase
    .from("consorcios")
    .select("id, administradora, numero_cota, grupo, tipo_bem, valor_credito, total_parcelas, parcelas_pagas, fazenda_id")
    .in("fazenda_id", ids)
    .eq("status", "contemplado")
    .order("administradora");
  if (error) throw error;
  return data ?? [];
}

export async function listarBensPorConsorcio(consorcio_id: string): Promise<Bem[]> {
  const { data, error } = await supabase
    .from("bem_consorcios")
    .select("bem:bens(*)")
    .eq("consorcio_id", consorcio_id);
  if (error) throw error;
  return (data ?? []).map((r: Record<string, unknown>) => r.bem as Bem);
}

export async function listarDepositos(fazenda_id: string | string[]): Promise<Deposito[]> {
  const { data, error } = await supabase.from("depositos").select("*").in("fazenda_id", Array.isArray(fazenda_id) ? fazenda_id : [fazenda_id]).order("nome");
  if (error) throw error;
  return data ?? [];
}
export async function listarDepositosMulti(fazenda_ids: string[]): Promise<Deposito[]> {
  if (!fazenda_ids.length) return [];
  const { data, error } = await supabase.from("depositos").select("*").in("fazenda_id", fazenda_ids).order("nome");
  if (error) throw error;
  return data ?? [];
}
export async function criarDeposito(d: Omit<Deposito, "id" | "created_at">): Promise<Deposito> {
  const { data: existente } = await supabase.from("depositos")
    .select("id").eq("fazenda_id", d.fazenda_id).ilike("nome", d.nome).maybeSingle();
  if (existente && !confirm(`Já existe um depósito chamado "${d.nome}". Cadastrar mesmo assim?`)) {
    throw new Error("Cadastro cancelado.");
  }
  const { data, error } = await supabase.from("depositos").insert(d).select().single();
  if (error) throw error;
  return data;
}
export async function atualizarDeposito(id: string, d: Partial<Deposito>): Promise<void> {
  const { error } = await supabase.from("depositos").update(d).eq("id", id);
  if (error) throw error;
}
export async function excluirDeposito(id: string): Promise<void> {
  const { error } = await supabase.from("depositos").delete().eq("id", id);
  if (error) throw error;
}

// ————————————————————————————————————————
// HISTÓRICO DE MANUTENÇÃO
// ————————————————————————————————————————

export async function listarHistoricoMaquina(maquina_id: string): Promise<HistoricoManutencao[]> {
  const { data, error } = await supabase.from("historico_manutencao").select("*").eq("maquina_id", maquina_id).order("data", { ascending: false });
  if (error) throw error;
  return data ?? [];
}
export async function criarHistoricoManutencao(h: Omit<HistoricoManutencao, "id" | "created_at">): Promise<HistoricoManutencao> {
  const { data, error } = await supabase.from("historico_manutencao").insert(h).select().single();
  if (error) throw error;
  return data;
}
export async function excluirHistoricoManutencao(id: string): Promise<void> {
  const { error } = await supabase.from("historico_manutencao").delete().eq("id", id);
  if (error) throw error;
}

// ————————————————————————————————————————
// NF ENTRADAS
// ————————————————————————————————————————

export async function listarNfEntradas(fazenda_id: string | string[]): Promise<NfEntrada[]> {
  const { data, error } = await filtroFazenda(supabase.from("nf_entradas").select("*"), fazenda_id).order("data_emissao", { ascending: false });
  if (error) throw error;
  return data ?? [];
}
export async function listarNfEntradasPorFazendas(fazenda_ids: string[]): Promise<NfEntrada[]> {
  if (!fazenda_ids.length) return [];
  const { data, error } = await supabase.from("nf_entradas").select("*").in("fazenda_id", fazenda_ids).order("data_emissao", { ascending: false });
  if (error) throw error;
  return data ?? [];
}
export async function criarNfEntrada(n: Omit<NfEntrada, "id" | "created_at">): Promise<NfEntrada> {
  const { data, error } = await supabase.from("nf_entradas").insert(n).select().single();
  if (error) throw error;
  if (n.pedido_compra_id) await recalcularEntregaPedidoFiscal(n.pedido_compra_id);
  return data;
}
export async function atualizarNfEntrada(id: string, n: Partial<NfEntrada>): Promise<void> {
  // Status do pedido segue as NFs ligadas a ele. Caso real 04→10/12/2026 (pedido 207556): a NF foi estornada e, ao ser
  // salva de novo ainda pendente, voltou a ser ligada ao pedido sem recálculo — o pedido ficou "Entregue" sem NF
  // processada. Trocar/ligar/desligar o pedido ou tirar a NF de "processada" recalcula o pedido antigo e o novo.
  const mexePedido = "pedido_compra_id" in n || (n.status !== undefined && n.status !== "processada");
  const antes = mexePedido ? (await supabase.from("nf_entradas").select("pedido_compra_id").eq("id", id).maybeSingle()).data : null;
  const { error } = await supabase.from("nf_entradas").update(n).eq("id", id);
  if (error) throw error;
  if (!mexePedido) return;
  const pedidoAntes = (antes?.pedido_compra_id as string | null | undefined) ?? null;
  const pedidoDepois = "pedido_compra_id" in n ? (n.pedido_compra_id ?? null) : pedidoAntes;
  if (pedidoAntes && pedidoAntes !== pedidoDepois) await recalcularEntregaPedidoFiscal(pedidoAntes, { perdeuNf: true });
  if (pedidoDepois) await recalcularEntregaPedidoFiscal(pedidoDepois);
}
export async function listarNfEntradaItens(nf_entrada_id: string): Promise<NfEntradaItem[]> {
  const { data, error } = await supabase.from("nf_entrada_itens").select("*").eq("nf_entrada_id", nf_entrada_id).order("created_at");
  if (error) throw error;
  return data ?? [];
}
export async function listarNfEntradasPorPedido(pedido_id: string): Promise<{ nfs: NfEntrada[]; itens: NfEntradaItem[] }> {
  const { data: nfs, error: e1 } = await supabase
    .from("nf_entradas").select("*").eq("pedido_compra_id", pedido_id).order("data_emissao", { ascending: false });
  if (e1) throw e1;
  const allNfs = (nfs ?? []) as NfEntrada[];
  if (allNfs.length === 0) return { nfs: [], itens: [] };
  const { data: itens, error: e2 } = await supabase
    .from("nf_entrada_itens").select("*").in("nf_entrada_id", allNfs.map(n => n.id));
  if (e2) throw e2;
  return { nfs: allNfs, itens: (itens ?? []) as NfEntradaItem[] };
}
// Remove todos os itens de uma NF (chamado antes de re-inserir para evitar duplicação em retry)
export async function limparNfEntradaItens(nf_entrada_id: string): Promise<void> {
  const { error } = await supabase.from("nf_entrada_itens").delete().eq("nf_entrada_id", nf_entrada_id);
  if (error) throw error;
}

export async function criarNfEntradaItem(i: Omit<NfEntradaItem, "id" | "created_at">): Promise<NfEntradaItem> {
  const { data, error } = await supabase.from("nf_entrada_itens").insert(i).select().single();
  // PGRST204 = coluna não existe no cache do schema — enquanto a migration das colunas de ICMS
  // retido (cst_icms/icms_retido/valor_icms_st) não roda em todo ambiente, insere sem elas em vez
  // de bloquear o processamento da NF inteira (mesmo padrão de criarAnoSafra acima).
  if (error?.code === "PGRST204") {
    // produtor_id (abastecimento em posto, Seção 449) também sai: sem a seção, a NF processa sem ele
    const { cst_icms: _a, icms_retido: _b, valor_icms_st: _c, produtor_id: _d, ...semIcmsSt } = i;
    void _d;
    const retry = await supabase.from("nf_entrada_itens").insert(semIcmsSt).select().single();
    if (retry.error) throw retry.error;
    return retry.data;
  }
  if (error) throw error;
  return data;
}

// Busca o depósito de terceiro vinculado a um fornecedor pelo CNPJ
export async function buscarDepositoTerceiroPorCnpj(fazenda_id: string, cnpj: string): Promise<string | null> {
  if (!cnpj) return null;
  // 1. Localiza a pessoa pelo CPF/CNPJ — Pessoa é da conta inteira, não só
  // desta fazenda (o fornecedor pode ter sido cadastrado a partir de outra
  // fazenda do mesmo cliente). O depósito em si continua fazenda-scoped (é
  // físico) — só a busca da Pessoa precisa ser conta-wide.
  const contaId = await resolverContaId(fazenda_id);
  const { data: pessoas } = await supabase
    .from("pessoas")
    .select("id")
    .eq(contaId ? "conta_id" : "fazenda_id", contaId ?? fazenda_id)
    .eq("cpf_cnpj", cnpj)
    .limit(1);
  if (!pessoas || pessoas.length === 0) return null;
  const pessoa_id = pessoas[0].id;
  // 2. Localiza o depósito de terceiro vinculado à pessoa
  const { data: deps } = await supabase
    .from("depositos")
    .select("id")
    .eq("fazenda_id", fazenda_id)
    .eq("pessoa_id", pessoa_id)
    .in("tipo", ["terceiro", "armazem_terceiro"])
    .eq("ativo", true)
    .limit(1);
  return deps && deps.length > 0 ? deps[0].id : null;
}

// Atualiza custo médio ponderado e saldo do insumo
async function creditarInsumo(insumo_id: string, quantidade: number, valor_unitario: number, fazenda_id?: string, deposito_id?: string | null): Promise<void> {
  const { data: ins } = await supabase.from("insumos").select("estoque").eq("id", insumo_id).single();
  if (!ins) return;

  // Custo de baixa = média ponderada das entradas dos últimos 6 meses + esta nova entrada
  let novoCusto = valor_unitario;
  if (fazenda_id) {
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
    const { data: movs } = await supabase
      .from("movimentacoes_estoque")
      .select("quantidade, valor_unitario")
      .eq("insumo_id", insumo_id)
      .eq("fazenda_id", fazenda_id)
      .eq("tipo", "entrada")
      .gte("data", sixMonthsAgo.toISOString().split("T")[0])
      .not("valor_unitario", "is", null);
    const historico = movs ?? [];
    const todasEntradas = [...historico, { quantidade, valor_unitario }];
    const totalQtd  = todasEntradas.reduce((s, m) => s + (m.quantidade ?? 0), 0);
    const totalCust = todasEntradas.reduce((s, m) => s + (m.quantidade ?? 0) * ((m.valor_unitario as number) ?? 0), 0);
    novoCusto = totalQtd > 0 ? totalCust / totalQtd : valor_unitario;
  }

  await supabase.from("insumos").update({
    estoque:        (ins.estoque ?? 0) + quantidade,
    custo_medio:    Math.round(novoCusto * 10000) / 10000,
    valor_unitario, // sempre atualiza para o preço da última compra
    // Propaga depósito para o insumo quando informado (vindo de NF ou movimento manual)
    ...(deposito_id !== undefined ? { deposito_id: deposito_id ?? null } : {}),
  }).eq("id", insumo_id);
}

// Apaga tudo que uma NF já gerou (movimentações de estoque + reversão do saldo
// do insumo + lançamento(s) financeiro) usando nf_entrada_id como fonte única da
// verdade — nunca fica nulo, ao contrário de nf_entrada_item_id (que orfaniza se
// o item correspondente for apagado/recriado no meio de uma falha). Usada tanto
// por processarNfEntrada() (defesa antes de inserir de novo) quanto por
// estornarNfProcessamento() — centraliza a limpeza num lugar só, em vez de cada
// chamador ter sua própria versão (que foi exatamente como o bug real aconteceu:
// a limpeza existia, mas só olhava nf_entrada_item_id).
export async function limparMovimentacoesEFinanceiroDaNf(nfId: string): Promise<void> {
  // 1. Reverte o saldo de cada insumo afetado antes de apagar as movimentações
  const { data: movs } = await supabase
    .from("movimentacoes_estoque")
    .select("id, insumo_id, quantidade, tipo")
    .eq("nf_entrada_id", nfId);
  for (const mov of movs ?? []) {
    if (!mov.insumo_id) continue;
    const { data: ins } = await supabase.from("insumos").select("estoque").eq("id", mov.insumo_id).single();
    if (!ins) continue;
    const delta = mov.tipo === "entrada" ? -mov.quantidade : mov.quantidade;
    await supabase.from("insumos").update({ estoque: (ins.estoque ?? 0) + delta }).eq("id", mov.insumo_id);
  }
  if (movs?.length) {
    const { error: eMov } = await supabase.from("movimentacoes_estoque").delete().eq("nf_entrada_id", nfId);
    if (eMov) throw new Error(`Não foi possível remover as movimentações de estoque anteriores desta NF (${eMov.message}).`);
  }

  // 2. Lançamento(s) financeiro(s) — cobre parcelas múltiplas (via nf_entrada_id)
  //    e o registro único legado (via nf_entradas.lancamento_id, para NFs
  //    processadas antes desta coluna existir em movimentacoes_estoque)
  // Antes os erros destes DELETEs eram ignorados: título já baixado ou conciliado (FK) ou bloqueado por RLS
  // continuava lá, e o processamento criava OUTRO título ao lado — causa real dos CPs duplicados de 08/09/2026.
  // Agora a falha interrompe o processamento com uma mensagem clara, e confere que nada sobrou.
  const { error: eCp } = await supabase.from("lancamentos").delete().eq("nf_entrada_id", nfId);
  const { data: nfRow } = await supabase.from("nf_entradas").select("lancamento_id, pedido_compra_id").eq("id", nfId).single();
  let eCp2: { message: string } | null = null;
  if (nfRow?.lancamento_id) {
    ({ error: eCp2 } = await supabase.from("lancamentos").delete().eq("id", nfRow.lancamento_id));
  }
  const { data: sobrou } = await supabase.from("lancamentos").select("id, status").eq("nf_entrada_id", nfId).neq("status", "cancelado");
  // Títulos da Empresa (NF destinada a transportadora) também — antes ficavam e o reprocesso criava outro
  await excluirTitulosDaNf(supabase, nfId);
  if (eCp || eCp2 || sobrou?.length) {
    throw new Error(
      `Não foi possível remover o título a pagar anterior desta NF${eCp || eCp2 ? ` (${(eCp ?? eCp2)!.message})` : ""}` +
      `${sobrou?.length ? ` — ${sobrou.length} título(s) permanecem (${[...new Set(sobrou.map(x => x.status))].join(", ")})` : ""}. ` +
      `Se já foi baixado ou conciliado, estorne a baixa/conciliação antes de processar de novo.`);
  }
  // Limpa a referência em pedidos_compra se ela apontava justamente pro
  // lançamento que acabamos de apagar — senão a próxima tentativa de processar
  // acha que já existe um lançamento pra "atualizar", tenta contra um id
  // inexistente e viola a FK constraint nf_entradas_lancamento_id_fkey.
  if (nfRow?.pedido_compra_id) {
    const { data: pedRow } = await supabase.from("pedidos_compra").select("lancamento_id").eq("id", nfRow.pedido_compra_id).single();
    if (pedRow?.lancamento_id && pedRow.lancamento_id === nfRow.lancamento_id) {
      await supabase.from("pedidos_compra").update({ lancamento_id: null }).eq("id", nfRow.pedido_compra_id);
    }
  }
}

// Processa NF pendente: cria movimentações, atualiza custo médio, gera lançamento CP
// tipo_apropiacao:
//   "estoque"   → credita insumo + movimentação (compra normal)
//   "maquinario"→ lança manutenção
//   "terceiro"  → cria saldo em estoque_terceiros (legado)
//   "vef"       → NF de Venda c/ Entrega Futura: credita depósito de terceiro (busca por CNPJ)
//   "remessa"   → NF de Remessa/Entrega: debita estoque_terceiros + credita insumo_fazenda
//   "direto"    → custo direto, sem movimentação de estoque
// Checagem SEM efeitos colaterais: a NF está destinada a uma empresa (transportadora) cadastrada?
// Se sim, processar muda o financeiro para o CP da empresa e cancela os CPs do produtor gerados
// por esta NF. A tela pede autorização do usuário antes disso (e registra no log).
export async function verificarMovimentoEmpresaNf(nfId: string): Promise<{ empresa: string; cnpj: string; cps_produtor: { id: string; valor: number; status: string }[] } | null> {
  const { data: nf } = await supabase.from("nf_entradas").select("cnpj_destino, fazenda_id").eq("id", nfId).maybeSingle();
  if (!nf?.cnpj_destino) return null;
  const cd = nf.cnpj_destino.replace(/\D/g, "");
  const cdFmt = cd.length === 14
    ? cd.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")
    : cd.length === 11 ? cd.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4") : cd;
  const idsConta = await resolverFazendaIdsDaConta(nf.fazenda_id);
  const { data: emps } = await supabase
    .from("empresas").select("id, nome, razao_social, fazenda_id, finalidades")
    .in("fazenda_id", idsConta.length ? idsConta : [nf.fazenda_id])
    .or(`cpf_cnpj.eq.${cd},cpf_cnpj.eq.${cdFmt}`);
  const ehTransportadora = (emps ?? []).some(e => Array.isArray(e.finalidades) && e.finalidades.includes("transportadora"));
  if (!ehTransportadora) return null;
  const emp = (emps ?? [])[0];
  const { data: cps } = await supabase.from("lancamentos").select("id, valor, status")
    .eq("nf_entrada_id", nfId).neq("status", "cancelado");
  return { empresa: emp?.nome || emp?.razao_social || "", cnpj: cd, cps_produtor: (cps ?? []) as { id: string; valor: number; status: string }[] };
}

// Registro da autorização para o log do sistema (auditoria)
export function registrarAutorizacaoMovimentoEmpresa(fazendaId: string, nfId: string, numeroNf: string, empresa: string, cpsIds: string[]) {
  registrarLog(fazendaId, "update", "fiscal",
    `NF ${numeroNf} destinada à empresa ${empresa} — financeiro movido para o CP da empresa. Autorizado pelo usuário. CPs do produtor cancelados: ${cpsIds.length}`,
    { entidade: "nf_entradas", entidadeId: nfId, dadosDepois: { empresa, cps_produtor_cancelados: cpsIds } });
}

/**
 * Produtor dono da NF de entrada: o informado na própria NF ou, sem ele, o produtor da conta cujo CPF/CNPJ é o do
 * destinatário da nota. Se mais de um produtor da conta tem o mesmo documento, usa o produtor da fazenda da NF;
 * sem desempate seguro, devolve null (melhor em branco do que no produtor errado).
 */
export async function resolverProdutorDaNf(nfId: string, fazenda_id: string): Promise<string | null> {
  const { data: nf } = await supabase.from("nf_entradas").select("produtor_id, cnpj_destino").eq("id", nfId).maybeSingle();
  if (nf?.produtor_id) return nf.produtor_id as string;
  const doc = String(nf?.cnpj_destino ?? "").replace(/\D/g, "");
  if (doc.length < 11) return null;
  const [contaId, fazIds] = await Promise.all([resolverContaIdDaFazenda(fazenda_id), resolverFazendaIdsDaConta(fazenda_id)]);
  const filtros = [contaId ? `conta_id.eq.${contaId}` : "", fazIds.length ? `fazenda_id.in.(${fazIds.join(",")})` : ""].filter(Boolean).join(",");
  if (!filtros) return null;
  const { data: prods } = await supabase.from("produtores").select("id, cpf_cnpj").or(filtros);
  const iguais = (prods ?? []).filter(p => String(p.cpf_cnpj ?? "").replace(/\D/g, "") === doc);
  if (iguais.length === 1) return iguais[0].id as string;
  if (iguais.length > 1) {
    const { data: faz } = await supabase.from("fazendas").select("produtor_id").eq("id", fazenda_id).maybeSingle();
    const dono = iguais.find(p => p.id === faz?.produtor_id);
    return dono ? (dono.id as string) : null;
  }
  return null;
}

/** Outra cópia da mesma NF (mesma chave; sem chave, mesmo número + série + CNPJ) já processada em alguma fazenda da conta. */
export async function outraCopiaProcessadaDaNf(nfId: string): Promise<{ numero: string; fazenda: string | null } | null> {
  const { data: nf } = await supabase.from("nf_entradas").select("fazenda_id, numero, serie, chave_acesso, emitente_cnpj").eq("id", nfId).maybeSingle();
  if (!nf) return null;
  const fids = await resolverFazendaIdsDaConta(nf.fazenda_id as string);
  const chave = String(nf.chave_acesso ?? "").replace(/\D/g, "");
  const cnpj = String(nf.emitente_cnpj ?? "").replace(/\D/g, "");
  let q = supabase.from("nf_entradas").select("numero, fazenda_id, serie, emitente_cnpj, chave_acesso").eq("status", "processada").neq("id", nfId)
    .in("fazenda_id", fids.length ? fids : [nf.fazenda_id as string]);
  if (chave.length === 44) q = q.eq("chave_acesso", chave);
  else if (nf.numero && cnpj.length >= 11) q = q.eq("numero", nf.numero as string);
  else return null;
  const { data } = await q.limit(20);
  const achada = (data ?? []).find(x => chave.length === 44 ? true
    : String(x.emitente_cnpj ?? "").replace(/\D/g, "") === cnpj && (x.serie ?? "") === (nf.serie ?? ""));
  if (!achada) return null;
  const { data: faz } = await supabase.from("fazendas").select("nome").eq("id", achada.fazenda_id as string).maybeSingle();
  return { numero: String(achada.numero ?? ""), fazenda: (faz?.nome as string | undefined) ?? null };
}

// Parte física do processamento da NF: estoque, princípio ativo, manutenção, abastecimento, terceiros, entrega futura e bomba.
// Sem CP: quem chama cuida do financeiro. Roda ao processar ou, na NF enviada para aprovação, ao confirmar a entrega.
async function lancarItensDaNf(
  nfId: string, fazenda_id: string, itens: NfEntradaItem[], valorTotal: number, emitente: string, dataEntrada: string,
  cnpjRaw: string, cnpjFmt: string, vefNfIds?: string[],
): Promise<void> {
  // Fator que ajusta o custo de cada item pro que será REALMENTE pago: valorTotal (o parâmetro,
  // já líquido de IPI/ST/FCP-ST/DIFAL/Desconto/ICMS Desonerado do cabeçalho — é o que vira Conta a
  // Pagar) dividido pela soma bruta dos itens (que é só o valor dos produtos, sem esses ajustes).
  // Sem isso, o custo do insumo no estoque (e o custo de manutenção/abastecimento) ficava sempre
  // pelo valor bruto do produto, mesmo quando a nota tinha um ajuste que muda o valor de verdade
  // desembolsado — achado real: NF da CJ Selecta, produtos R$ 84.070,98, duplicata R$ 80.540,00.
  const somaItensValorTotal = itens.reduce((s, i) => s + (i.valor_total || 0), 0);
  const fatorAjuste = somaItensValorTotal > 0 && valorTotal > 0 ? valorTotal / somaItensValorTotal : 1;

  // Estoque físico × fiscal: a entrada vai para a fazenda do DEPÓSITO do item (onde a mercadoria fica), não para a
  // fazenda da NF (que segue a IE do produtor). Sem depósito, vale a fazenda da NF. Achado 24/10/2026: NF de uma
  // fazenda com depósito de outra creditava o saldo na fazenda errada.
  const depIds = Array.from(new Set(itens.map(i => i.deposito_id).filter((x): x is string => !!x)));
  const fazendaDoDeposito = new Map<string, string>();
  if (depIds.length) {
    const { data: deps } = await supabase.from("depositos").select("id, fazenda_id").in("id", depIds);
    for (const d of (deps ?? []) as { id: string; fazenda_id: string | null }[]) if (d.fazenda_id) fazendaDoDeposito.set(d.id, d.fazenda_id);
  }

  // Combustível com bomba: a entrada vai para o estoque do combustível NA FAZENDA DA BOMBA — o saldo da bomba é esse
  // estoque (Seção 467). Item com bomba precisa estar ligado ao produto do cadastro: antes, a NF creditava a bomba com
  // qualquer linha (ARLA, tampa, balde) e o diesel sem produto ficava fora do estoque (auditoria 30/11/2026).
  const bombaIds = Array.from(new Set(itens.map(i => i.bomba_id).filter((x): x is string => !!x)));
  const fazendaDaBomba = new Map<string, string>();
  if (bombaIds.length) {
    const { data: bs } = await supabase.from("bombas_combustivel").select("id, fazenda_id").in("id", bombaIds);
    for (const b of (bs ?? []) as { id: string; fazenda_id: string | null }[]) if (b.fazenda_id) fazendaDaBomba.set(b.id, b.fazenda_id);
    const semProduto = itens.find(i => i.bomba_id && !i.insumo_id && !i.principio_ativo_id);
    if (semProduto) throw new Error(`Item "${semProduto.descricao_produto}" vai para a bomba sem estar ligado a um produto do cadastro. Ligue o diesel ao combustível do cadastro (e ARLA ou peças aos produtos deles) antes de processar.`);
  }

  for (const item of itens) {
    const fazendaFisica = (item.bomba_id && fazendaDaBomba.get(item.bomba_id))
      || (item.deposito_id && fazendaDoDeposito.get(item.deposito_id)) || fazenda_id;
    if (!item.id) {
      throw new Error(`Item "${item.descricao_produto}" sem id — não é seguro gravar movimentação de estoque sem vínculo com a NF. Recarregue a NF e tente novamente.`);
    }
    // Valor do item já ajustado pra bater com o que a NF realmente cobra no total — usado em todo
    // cálculo de custo abaixo (estoque, manutenção, abastecimento). item.valor_total (bruto, o
    // valor de produto da NF) continua intocado no registro fiscal do item.
    const valorItemAjustado = item.valor_total * fatorAjuste;
    // Custo por unidade do catálogo — sempre derivado do total monetário AJUSTADO dividido pela
    // quantidade já convertida (armazenada em catalog units). Cobre dois cenários:
    //   a) BAG→KG automático: fator=1, mas valor_unitario ainda é R$/bag → total/kg_qty é correto
    //   b) Fator manual: quantidade_db = qNF × fator → total / (qNF × fator) = vUnit / fator
    const custoUnitarioCatalogo = item.quantidade > 0
      ? valorItemAjustado / item.quantidade
      : item.valor_unitario * fatorAjuste;

    // ── Defensivo/Fertilizante/Inoculante → estoque por Princípio Ativo ─
    if (item.tipo_apropiacao === "estoque" && item.principio_ativo_id) {
      await registrarEntradaPA({
        fazendaId:         fazenda_id,
        principioAtivoId:  item.principio_ativo_id,
        quantidade:        item.quantidade,
        custoUnitario:     custoUnitarioCatalogo,
        nomeComercialRef:  item.nome_comercial_ref ?? item.descricao_produto,
        nfEntradaId:       nfId,
        nfEntradaItemId:   item.id,
        data:              dataEntrada,
        obs:               `NF — ${item.descricao_produto}`,
      });
    }

    // ── Compra normal (semente/outro) → estoque insumo ──────────
    if (item.tipo_apropiacao === "estoque" && item.insumo_id && !item.principio_ativo_id) {
      // Guarda de idempotência: se já existe movimento para este item, pula (evita duplo crédito em retry)
      const { count: movExiste } = await supabase
        .from("movimentacoes_estoque")
        .select("id", { count: "exact", head: true })
        .eq("nf_entrada_item_id", item.id);
      if ((movExiste ?? 0) > 0) continue;

      const lotes = Array.isArray(item.lotes_semente) ? item.lotes_semente : [];
      const lotesComPeso = lotes.filter(l => l.numero && (l.quantidade_kg ?? 0) > 0);

      if (lotesComPeso.length > 1) {
        // Múltiplos lotes com peso individual → uma movimentação de estoque por lote.
        // O valor financeiro da NF é fixo (item.valor_total). O peso que vale é a soma
        // dos lotes físicos. Se houver divergência, ajusta o preço/kg para que
        // sum(qtd_lote × custo_ajustado) = valor_total_item — sem alterar o que é pago.
        const totalPesoLotes = lotesComPeso.reduce((s, l) => s + (l.quantidade_kg ?? 0), 0);
        const custoAjustado = totalPesoLotes > 0
          ? valorItemAjustado / totalPesoLotes
          : custoUnitarioCatalogo;
        for (const lote of lotesComPeso) {
          // Cada lote pode ser de uma variedade diferente da do item (a NF pode trazer mais
          // de uma variedade na mesma linha/nota) — usa o insumo do lote quando informado,
          // senão cai no insumo do item (caso comum: NF de variedade única).
          const insumoDoLote = lote.insumo_id || item.insumo_id;
          await supabase.from("movimentacoes_estoque").insert({
            insumo_id:          insumoDoLote,
            fazenda_id:         fazendaFisica,
            tipo:               "entrada",
            quantidade:         lote.quantidade_kg,
            valor_unitario:     custoAjustado,
            data:               dataEntrada,
            observacao:         `NF ${nfId} — ${item.descricao_produto} | Lote: ${lote.numero}`,
            auto:               true,
            deposito_id:        item.deposito_id ?? null,
            nf_entrada_id:      nfId,
            nf_entrada_item_id: item.id,
            lote_semente:       lote.numero,
          });
          await creditarInsumo(insumoDoLote, lote.quantidade_kg!, custoAjustado, fazendaFisica, item.deposito_id ?? null);
        }
      } else {
        // Um lote ou sem lotes → movimento único com quantidade total do item
        const loteMovStr = lotes.length > 0 && lotes[0].numero
          ? lotes[0].numero
          : (item.lote_semente ?? null);
        const insumoDoLote = lotes[0]?.insumo_id || item.insumo_id;
        await supabase.from("movimentacoes_estoque").insert({
          insumo_id:          insumoDoLote,
          fazenda_id:         fazendaFisica,
          tipo:               "entrada",
          quantidade:         item.quantidade,
          valor_unitario:     custoUnitarioCatalogo,
          data:               dataEntrada,
          observacao:         `NF ${nfId} — ${item.descricao_produto}${loteMovStr ? ` | Lote: ${loteMovStr}` : ""}`,
          auto:               true,
          deposito_id:        item.deposito_id ?? null,
          nf_entrada_id:      nfId,
          nf_entrada_item_id: item.id,
          lote_semente:       loteMovStr,
        });
        await creditarInsumo(insumoDoLote, item.quantidade, custoUnitarioCatalogo, fazendaFisica, item.deposito_id ?? null);
      }
    }

    // ── Manutenção de máquina ────────────────────────────────────
    if (item.tipo_apropiacao === "maquinario" && item.maquina_id) {
      await supabase.from("historico_manutencao").insert({
        fazenda_id,
        maquina_id:          item.maquina_id,
        data:                dataEntrada,
        tipo:                "corretiva",
        descricao:           item.descricao_produto,
        custo:               valorItemAjustado,
        nf_entrada_item_id:  item.id,
      });
    }
    // ── Manutenção ratada entre várias frotas (Apropriação Direta) ──
    // Mesmo destino (historico_manutencao, já usado pelo relatório de
    // manutenção por máquina) — um registro por máquina, custo proporcional
    // ao percentual informado no item, em vez de um único item/uma máquina.
    if (item.tipo_apropiacao === "direto" && item.maquinas_rateio?.length) {
      for (const r of item.maquinas_rateio) {
        if (!r.maquina_id) continue;
        await supabase.from("historico_manutencao").insert({
          fazenda_id,
          maquina_id:          r.maquina_id,
          data:                dataEntrada,
          tipo:                "corretiva",
          descricao:           `${item.descricao_produto} (${r.percentual}% ratado)`,
          custo:               valorItemAjustado * (r.percentual / 100),
          nf_entrada_item_id:  item.id,
        });
      }
    }
    // ── Combustível (Apropriação Direta) → histórico de abastecimento ──
    // Mesma tabela que o abastecimento pela bomba em Estoque já usa — aqui
    // sem bomba (comprado direto no posto, fora da fazenda): data, tipo de
    // combustível, valor/L e valor total já vêm da NF; só falta o
    // hodômetro/horímetro, informado no item. Atualiza também
    // maquinas.horimetro_atual, igual ao abastecimento pela bomba faz.
    if (item.tipo_apropiacao === "direto" && item.e_combustivel && (item.maquina_id || item.veiculo_id)) {
      // Veículo do cadastro de Transporte (Seção 426) ou máquina; o motorista vai em funcionario_id. Veículo grava km.
      // Produtor que abasteceu (Seção 449): produtor_id + o nome em "operador", que as telas de abastecimento já mostram.
      const { data: veic } = item.veiculo_id ? await supabase.from("veiculos").select("placa, tipo").eq("id", item.veiculo_id).maybeSingle() : { data: null };
      const { data: prodAbast } = item.produtor_id ? await supabase.from("produtores").select("nome").eq("id", item.produtor_id).maybeSingle() : { data: null };
      const extra: Record<string, unknown> = {
        ...(item.veiculo_id ? { veiculo_id: item.veiculo_id, maquina_descricao: [veic?.placa, veic?.tipo].filter(Boolean).join(" — ") || null, km: item.horimetro ?? null } : {}),
        ...(item.funcionario_id ? { funcionario_id: item.funcionario_id } : {}),
        ...(item.produtor_id ? { produtor_id: item.produtor_id, operador: prodAbast?.nome ?? null } : {}),
      };
      const base = {
        fazenda_id,
        bomba_id:            null,
        maquina_id:          item.maquina_id || null,
        quantidade_l:        item.quantidade,
        valor_unitario:      item.quantidade > 0 ? valorItemAjustado / item.quantidade : item.valor_unitario * fatorAjuste,
        valor_total:         valorItemAjustado,
        horimetro:           item.horimetro ?? null,
        data:                dataEntrada,
        observacao:          `NF ${nfId} — Apropriação Direta (${emitente})`,
        nf_entrada_item_id:  item.id,
      };
      let ab = await supabase.from("abastecimentos").insert({ ...base, ...extra, ...(item.veiculo_id ? { horimetro: null } : {}) });
      if (ab.error && /produtor_id/.test(ab.error.message ?? "")) { delete extra.produtor_id; ab = await supabase.from("abastecimentos").insert({ ...base, ...extra, ...(item.veiculo_id ? { horimetro: null } : {}) }); }
      if (ab.error && /veiculo_id/.test(ab.error.message ?? "")) { const { veiculo_id: _v, ...semVeiculo } = extra; void _v; ab = await supabase.from("abastecimentos").insert({ ...base, ...semVeiculo, horimetro: null }); }
      if (ab.error) throw ab.error;
      if (item.horimetro && item.maquina_id) {
        await supabase.from("maquinas").update({ horimetro_atual: item.horimetro }).eq("id", item.maquina_id);
      }
    }

    // ── Estoque de terceiros (legado / seleção manual) ───────────
    if (item.tipo_apropiacao === "terceiro") {
      await supabase.from("estoque_terceiros").insert({
        fazenda_id,
        insumo_id:           item.insumo_id ?? null,
        descricao:           item.descricao_produto,
        terceiro_nome:       emitente,
        terceiro_cnpj:       cnpjRaw || null,
        nf_entrada_id:       nfId,
        quantidade_original: item.quantidade,
        quantidade_saldo:    item.quantidade,
        status:              "aberto",
      });
    }

    // ── VEF — Venda com Entrega Futura ───────────────────────────
    // NF de faturamento antecipado: o insumo ainda está no fornecedor.
    // Credita o depósito de terceiro vinculado ao CNPJ do emitente.
    if (item.tipo_apropiacao === "vef") {
      const depositoId = await buscarDepositoTerceiroPorCnpj(fazenda_id, cnpjRaw);
      await supabase.from("estoque_terceiros").insert({
        fazenda_id,
        insumo_id:           item.insumo_id ?? null,
        descricao:           item.descricao_produto,
        terceiro_nome:       emitente,
        terceiro_cnpj:       cnpjRaw || null,
        nf_entrada_id:       nfId,
        deposito_id:         depositoId ?? null,
        quantidade_original: item.quantidade,
        quantidade_saldo:    item.quantidade,
        status:              "aberto",
      });
    }

    // ── Remessa — Entrega de VEF anterior ───────────────────────
    // NF de remessa: o fornecedor está entregando o que ficou pendente.
    // Debita estoque_terceiros (busca pelo CNPJ + insumo) e credita insumo_fazenda.
    if (item.tipo_apropiacao === "remessa" && item.insumo_id) {
      // 1–2. Baixa o saldo de terceiro dos faturamentos (VEF): os escolhidos na NF (opts.vefNfIds) ou, sem escolha,
      // os do mesmo fornecedor (CNPJ) — do mais antigo ao mais novo, passando ao próximo quando um acaba — e registra
      // cada baixa (Seção 387) para o estorno devolver o saldo e para o saldo a entregar por faturamento.
      let q = supabase.from("estoque_terceiros").select("id, nf_entrada_id, insumo_id, quantidade_saldo, quantidade_original, created_at")
        .eq("insumo_id", item.insumo_id).in("status", ["aberto", "parcial"]);
      if (vefNfIds?.length) q = q.in("nf_entrada_id", vefNfIds);
      else {
        q = q.eq("fazenda_id", fazenda_id);
        if (cnpjRaw) q = q.or(`terceiro_cnpj.eq.${cnpjRaw},terceiro_cnpj.eq.${cnpjFmt}`);
      }
      const { data: saldosVef } = await q.order("created_at", { ascending: true });
      const { baixas } = alocarRemessa((saldosVef ?? []) as SaldoVef[], [{ item_id: item.id, insumo_id: item.insumo_id, quantidade: Number(item.quantidade) }], vefNfIds);
      for (const bx of baixas) {
        const reg = (saldosVef ?? []).find(x => x.id === bx.estoque_terceiro_id)!;
        const novoSaldo = Math.max(0, Math.round((Number(reg.quantidade_saldo) - bx.quantidade) * 10000) / 10000);
        await supabase.from("estoque_terceiros").update({ quantidade_saldo: novoSaldo, status: statusSaldoVef(Number(reg.quantidade_original), novoSaldo) }).eq("id", reg.id);
        reg.quantidade_saldo = novoSaldo;
        const { error: eBx } = await supabase.from("estoque_terceiros_baixas").insert({
          fazenda_id, estoque_terceiro_id: reg.id, vef_nf_entrada_id: bx.vef_nf_entrada_id, remessa_nf_entrada_id: nfId,
          remessa_item_id: item.id, insumo_id: item.insumo_id, quantidade: bx.quantidade,
        });
        if (eBx) console.warn("[remessa VEF] baixa não registrada (rode a Seção 387):", eBx.message);
      }

      // 3. Credita insumo_fazenda: custo médio 6 meses + saldo
      // Insere movimento ANTES de calcular custo_medio (inclui esta entrada no cálculo)
      await supabase.from("movimentacoes_estoque").insert({
        insumo_id:          item.insumo_id,
        fazenda_id:         fazendaFisica,
        tipo:               "entrada",
        quantidade:         item.quantidade,
        valor_unitario:     item.valor_unitario,
        data:               dataEntrada,
        observacao:         `Remessa NF ${nfId} — ${item.descricao_produto} (${emitente})`,
        auto:               true,
        deposito_id:        item.deposito_id ?? null,
        nf_entrada_id:      nfId,
        nf_entrada_item_id: item.id,
      });
      await creditarInsumo(item.insumo_id, item.quantidade, item.valor_unitario, fazendaFisica, item.deposito_id ?? null);
    }

    // Compra de combustível com bomba: não há crédito à parte — a entrada no estoque acima (na fazenda da bomba)
    // já é o saldo da bomba (Seção 467).
  }
}

export async function processarNfEntrada(
  nfId: string,
  fazenda_id: string,
  itens: NfEntradaItem[],
  valorTotal: number,
  emitente: string,
  dataEntrada: string,
  emitenteCnpj?: string,
  opts?: {
    nfeNumero?: string;
    dataVencimentoCp?: string;
    formaPagamento?: string;
    tipoEntrada?: string;
    anoSafraId?: string;
    cicloId?: string;
    operacaoGerencialId?: string;
    centroCustoId?: string;
    pedidoCompraId?: string;
    produtorId?: string;
    maquinaId?: string;
    parcelas?: { data: string; valor: number }[];
    /** Forma de pagamento Cartão de Crédito: os títulos nascem no cartão (status 'cartao', na fatura do mês). */
    cartaoId?: string;
    /** false = sem CP: CFOP genérico 5949/6949 que o usuário disse não ser compra, ou OG habilitada só para Notas Fiscais
     *  (sem Contas a Pagar/Receber). Sem resposta, gera CP. */
    gerarCp?: boolean;
    /** Remessa de entrega futura: NFs de simples faturamento (VEF) que esta remessa baixa. Sem escolha, as do fornecedor. */
    vefNfIds?: string[];
    /** Enviar para Aprovação: gera o CP agora; o estoque só entra em confirmarEntregaNf. */
    aguardarEntrega?: boolean;
  },
): Promise<void> {
  // Normaliza CNPJ do emitente para dígitos puros — o XML entrega sem máscara,
  // mas pessoas.cpf_cnpj pode estar salvo com ou sem máscara dependendo da origem.
  // A busca usa OR das duas formas para cobrir ambos os casos.
  const cnpjRaw = (emitenteCnpj ?? "").replace(/\D/g, "");
  const cnpjFmt = cnpjRaw.length === 14
    ? cnpjRaw.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")
    : cnpjRaw.length === 11
      ? cnpjRaw.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4")
      : cnpjRaw;

  // Trava contra duplicação real (caso NF 26967, set/2026): a limpeza "antes de
  // recriar" nos chamadores (processarNF, Estornar) filtrava só por
  // nf_entrada_item_id — se uma movimentação ficasse órfã (item apagado/id
  // ausente no meio de uma falha), nenhuma limpeza a encontrava de novo, e cada
  // nova tentativa empilhava mais estoque e mais CP em vez de substituir.
  // Defesa aqui, na função que de fato cria os dados: apaga qualquer resíduo já
  // ligado a esta NF (por nf_entrada_id, que nunca fica nulo) antes de inserir
  // qualquer coisa nova — não depende de o chamador lembrar de limpar direito.
  // NF já processada nunca é processada de novo por aqui: processar duas vezes (lote repetido, clique duplo,
  // tela desatualizada) empilhava estoque e título. Para refazer, a NF precisa ser estornada antes (volta a pendente).
  let nfVinc: Record<string, string | null> = {};
  {
    const { data: nfSt } = await supabase.from("nf_entradas").select("status, numero, operacao_gerencial_id, centro_custo_id, ano_safra_id, ciclo_id").eq("id", nfId).maybeSingle();
    nfVinc = (nfSt ?? {}) as Record<string, string | null>;
    if (nfSt?.status === "processada") {
      throw new Error(`NF ${nfSt.numero ?? ""} já está processada. Para processar de novo, estorne antes (reverte estoque e financeiro).`);
    }
  }
  // A mesma NF (outra cópia: SIEG × XML × manual) já processada em qualquer fazenda da conta: recusa ANTES de lançar
  // estoque ou CP. O banco também recusa (Seção 362), mas só no fim, quando estoque/título já teriam sido criados.
  {
    const copia = await outraCopiaProcessadaDaNf(nfId);
    if (copia) throw new Error(`Esta NF (nº ${copia.numero}) já foi processada em outra cópia${copia.fazenda ? `, na fazenda ${copia.fazenda}` : ""}. Abra a NF já processada em vez de processar de novo; esta cópia pode ser excluída.`);
  }
  await limparMovimentacoesEFinanceiroDaNf(nfId);
  // Classificação do CP: a informada na tela ou, sem ela, a que a própria NF já guarda (antes o CP — principalmente o de
  // Empresa/PJ — saía sem operação gerencial, safra, ciclo e centro de custo quando o chamador não repassava esses campos).
  const ogEfetiva     = opts?.operacaoGerencialId || nfVinc.operacao_gerencial_id || undefined;
  const ccEfetivo     = opts?.centroCustoId       || nfVinc.centro_custo_id       || undefined;
  const safraEfetiva  = opts?.anoSafraId          || nfVinc.ano_safra_id          || undefined;
  const cicloEfetivo  = opts?.cicloId             || nfVinc.ciclo_id              || undefined;

  // Produtor do CP: o informado na tela ou, sem ele, o do CPF/CNPJ do destinatário da NF (antes ficava em branco
  // em todo CP de NF processada sem escolher o produtor, e o relatório/filtro por produtor perdia o título).
  const produtorEfetivo = opts?.produtorId || (await resolverProdutorDaNf(nfId, fazenda_id).catch(() => null)) || undefined;

  // Enviada para aprovação: o estoque (e o que depende da mercadoria chegar) fica para confirmarEntregaNf.
  if (!opts?.aguardarEntrega) {
    await lancarItensDaNf(nfId, fazenda_id, itens, valorTotal, emitente, dataEntrada, cnpjRaw, cnpjFmt, opts?.vefNfIds);
  }

  // ── Pessoa: lookup por CNPJ ou auto-cria fornecedor ──────────────────────
  // pessoas.cpf_cnpj pode estar formatado ("06.315.338/0226-00") ou raw ("06315338022600")
  // dependendo da origem do cadastro. Busca por ambos os formatos.
  // limit(1) + array em vez de maybeSingle(): se já existir mais de uma pessoa
  // com o mesmo CPF/CNPJ (duplicata legada), maybeSingle() falha silenciosamente
  // (PGRST116) e o código antigo entendia isso como "não encontrado" — criando
  // mais um duplicado a cada NF processada. Achado real: 91 fornecedores
  // duplicados no catálogo por causa exatamente desse padrão.
  let pessoaId: string | null = null;
  if (cnpjRaw) {
    // Pessoa é da conta inteira — o mesmo fornecedor pode já estar cadastrado
    // a partir de outra fazenda do mesmo cliente.
    const contaId = await resolverContaId(fazenda_id);
    const { data: pesExistList } = await supabase
      .from("pessoas").select("id")
      .eq(contaId ? "conta_id" : "fazenda_id", contaId ?? fazenda_id)
      .or(`cpf_cnpj.eq.${cnpjRaw},cpf_cnpj.eq.${cnpjFmt}`)
      .order("created_at", { ascending: true })
      .limit(1);
    const pesExist = pesExistList?.[0] ?? null;
    if (pesExist) {
      pessoaId = pesExist.id;
    } else {
      const { data: novaPes } = await supabase.from("pessoas").insert({
        fazenda_id,
        conta_id: contaId,
        nome: emitente,
        tipo: "pj",
        cliente: false,
        fornecedor: true,
        cpf_cnpj: cnpjRaw,  // armazena sempre sem máscara para consistência
      }).select("id").maybeSingle();
      pessoaId = novaPes?.id ?? null;
      // Gravação recusada por já existir o CPF/CNPJ no cliente (Seção 371) — usa o cadastro existente
      if (!pessoaId && contaId) {
        const { data: jaExiste } = await supabase.rpc("fn_pessoa_por_documento", { p_conta: contaId, p_doc: cnpjRaw });
        pessoaId = (jaExiste as string | null) ?? null;
      }
    }
  }

  // ── Verificar se NF é destinada a uma Empresa (não-rural) ────────────────
  // Se cnpj_destino da NF bate com o CNPJ de uma empresa cadastrada,
  // o CP vai para empresa_lancamentos em vez de lancamentos.
  let empresaDestinoId: string | null = null;
  let empresaDestinoFazendaId: string | null = null;
  {
    const { data: nfRow } = await supabase
      .from("nf_entradas").select("cnpj_destino").eq("id", nfId).maybeSingle();
    if (nfRow?.cnpj_destino) {
      const cd    = nfRow.cnpj_destino.replace(/\D/g, "");
      const cdFmt = cd.length === 14
        ? cd.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")
        : cd.length === 11 ? cd.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4") : cd;
      // Empresa da CONTA (não só da fazenda da NF): a mesma empresa/CNPJ pode estar cadastrada em
      // outra fazenda do cliente — buscar só na fazenda da NF deixava a NF sem CP no financeiro
      // da Empresa (achado 25/09/2026). Prefere o cadastro da própria fazenda.
      const idsContaEmp = await resolverFazendaIdsDaConta(fazenda_id);
      const { data: empsDest } = await supabase
        .from("empresas").select("id, fazenda_id, finalidades")
        .in("fazenda_id", idsContaEmp.length ? idsContaEmp : [fazenda_id])
        .or(`cpf_cnpj.eq.${cd},cpf_cnpj.eq.${cdFmt}`);
      // Por enquanto o financeiro da Empresa é SÓ das TRANSPORTADORAS (decisão do dono 25/09/2026).
      // O mesmo CNPJ pode estar cadastrado em várias fazendas com finalidades diferentes — basta
      // uma linha marcada como transportadora. Demais empresas (holding, armazém, agropecuária)
      // seguem no contas a pagar do produtor.
      const ehTransportadora = (empsDest ?? []).some(e => Array.isArray(e.finalidades) && e.finalidades.includes("transportadora"));
      const empDest = ehTransportadora ? ((empsDest ?? []).find(e => e.fazenda_id === fazenda_id) ?? (empsDest ?? [])[0]) : undefined;
      empresaDestinoId = empDest?.id ?? null;
      empresaDestinoFazendaId = (empDest?.fazenda_id as string | undefined) ?? null;
    }
  }

  // ── Gera lançamento CP (apenas para NFs que não sejam só remessa) ─────────
  const temVef     = itens.some(i => i.tipo_apropiacao === "vef");
  const temRemessa = itens.some(i => i.tipo_apropiacao === "remessa");
  const temOutros  = itens.some(i => !["vef","remessa"].includes(i.tipo_apropiacao));

  const nfUpdates: Record<string, unknown> = { status: "processada", data_entrada: dataEntrada };
  if (opts?.aguardarEntrega) {
    nfUpdates.entrega_status = "pendente";
    nfUpdates.entrega_opts = opts.vefNfIds?.length ? { vefNfIds: opts.vefNfIds } : null;
  }
  if (pessoaId) nfUpdates.pessoa_id = pessoaId;
  if (opts?.dataVencimentoCp) nfUpdates.data_vencimento_cp = opts.dataVencimentoCp;
  if (opts?.formaPagamento)   nfUpdates.forma_pagamento    = opts.formaPagamento;
  if (opts?.produtorId)       nfUpdates.produtor_id        = opts.produtorId;

  // Retorno/entrada de bem do imobilizado (CFOP 1554/1555/2554/2555/1552/2552): não há cobrança — sem CP.
  const { data: nfCfopRow } = await supabase.from("nf_entradas").select("cfop").eq("id", nfId).maybeSingle();
  const cfopNf = ((nfCfopRow?.cfop as string | null) ?? "").replace(/\D/g, "");
  // Retorno de armazém geral (5906/6906…) também não tem cobrança: os itens voltam ao estoque, sem CP
  // Remessa de entrega futura (o CP vem do simples faturamento), comodato, conserto, demonstração, industrialização,
  // armazenagem e vasilhame: sem cobrança, sem CP (lib/fiscal/cfop-cobranca). 5949 genérico: o que o usuário confirmou.
  const cobranca = cobrancaDaNf(cfopNf, itens.map(i => (i as { cfop?: string | null }).cfop));
  const nfSemPagamento = CFOPS_BEM_SEM_PAGAMENTO.has(cfopNf) || CFOPS_RETORNO_ARMAZENAGEM.has(cfopNf)
    || cobranca === "entrega_futura" || cobranca === "sem_cobranca" || opts?.gerarCp === false
    || (cobranca === "remessa_bem" && opts?.gerarCp !== true); // remessa de bem: só gera CP se o usuário disse que foi compra

  // Trava de duplicidade: se a NF JÁ tem título ativo do produtor, processar de novo nunca cria outro.
  // Achado 14/10/2026: reprocessamentos da mesma NF geraram um segundo CP em aberto ao lado do já baixado
  // (5 NFs, R$ 1.768,64 a pagar em dobro). Estornar a NF cancela os títulos, então o reprocesso legítimo segue livre.
  const { data: cpsAtivosProd } = await supabase.from("lancamentos").select("id").eq("nf_entrada_id", nfId).neq("status", "cancelado").limit(1);
  const jaTemCpAtivo = !!cpsAtivosProd?.length;

  if (!nfSemPagamento && (!temRemessa || temOutros || temVef)) {
    // NF com Condição de Pagamento "Parcelado" nunca reaproveita o lançamento único do
    // pedido — o reaproveitamento (abaixo) só sabe ATUALIZAR um título, nunca dividir em
    // vários. Achado real 09/10/2026: usuário configurava 2+ parcelas no processamento da
    // NF, mas se ela estivesse vinculada a um Pedido de Compra com lançamento_id já salvo,
    // o parcelamento era silenciosamente ignorado — o CP saía sempre como um título único.
    const parcelado = (opts?.parcelas?.length ?? 0) > 1;
    // Se NF está vinculada a um pedido que já tem lançamento → atualiza em vez de duplicar
    let lancamentoIdPedido: string | null = null;
    // O título do pedido NÃO é mais reaproveitado pela NF: ele fica no fluxo de caixa como SALDO do pedido (total menos
    // as NFs processadas) e cada NF tem o seu próprio título — ver lib/financeiro/saldo-pedido.ts.
    if (false as boolean && opts?.pedidoCompraId) {
      const { data: ped } = await supabase
        .from("pedidos_compra")
        .select("lancamento_id")
        .eq("id", opts.pedidoCompraId)
        .maybeSingle();
      const idCandidato = ped?.lancamento_id ?? null;
      if (idCandidato && parcelado) {
        // Parcelando: nunca atualiza o título único do pedido (vira várias parcelas
        // abaixo) — se ele ainda não tinha dono (placeholder criado na aprovação do
        // pedido, sem nf_entrada_id), apaga pra não sobrar um CP fantasma duplicado.
        const { data: lancPlaceholder } = await supabase.from("lancamentos").select("id, nf_entrada_id").eq("id", idCandidato).maybeSingle();
        if (lancPlaceholder && !lancPlaceholder.nf_entrada_id) {
          await falharSeErro(supabase.from("lancamentos").delete().eq("id", idCandidato), "excluir lancamentos");
          await supabase.from("pedidos_compra").update({ lancamento_id: null }).eq("id", opts.pedidoCompraId);
        }
      } else if (idCandidato && !parcelado) {
        // Confirma que o lançamento apontado ainda existe antes de reutilizá-lo.
        // Achado real: "insert or update on table nf_entradas violates foreign
        // key constraint nf_entradas_lancamento_id_fkey" — pedidos_compra.
        // lancamento_id ficava referenciando um lançamento já apagado (outra
        // NF do mesmo pedido reprocessada, ou reprocessamento concorrente da
        // mesma NF) e o código confiava nesse valor sem checar. Se sumiu,
        // trata como se não houvesse lançamento prévio (cria um novo abaixo)
        // e limpa a referência velha pra não repetir o problema depois.
        // Achado real 09/10/2026: um pedido pode ser entregue em VÁRIAS NFs (entrega parcial é
        // normal) — mas esse "lançamento do pedido" é feito pra UMA só. Sem checar o dono atual,
        // cada NF seguinte reaproveitava e REESCREVIA o mesmo lançamento (valor, nf_entrada_id,
        // descrição) com os próprios dados — apagando silenciosamente o CP da NF anterior. 9+ NFs
        // de um único pedido (Centro Oeste Mineração) colapsaram assim num só lançamento, cada
        // reprocessamento substituindo o anterior; mesmo padrão achado em Dipagro e CJ Selecta.
        // Só reaproveita se o lançamento ainda não tiver dono (nf_entrada_id nulo — pedido recém
        // aprovado, sem NF nenhuma ainda) ou já for desta MESMA NF (reprocessamento/correção);
        // se já pertence a outra NF, essa NF ganha seu próprio lançamento novo abaixo.
        const { data: lancExiste } = await supabase.from("lancamentos").select("id, nf_entrada_id").eq("id", idCandidato).maybeSingle();
        if (lancExiste && (!lancExiste.nf_entrada_id || lancExiste.nf_entrada_id === nfId)) {
          lancamentoIdPedido = idCandidato;
        } else if (!lancExiste) {
          await supabase.from("pedidos_compra").update({ lancamento_id: null }).eq("id", opts.pedidoCompraId);
        }
      }
    }

    if (lancamentoIdPedido) {
      // Atualiza o lançamento existente do pedido com os dados reais da NF.
      await supabase.from("lancamentos").update({
        moeda:                 "BRL",
        descricao:             `NF ${opts?.nfeNumero ? `${opts.nfeNumero} — ` : ""}${emitente}${temVef ? " (VEF)" : ""}`,
        valor:                 valorTotal,
        data_vencimento:       opts?.dataVencimentoCp ?? dataEntrada,
        nfe_numero:            opts?.nfeNumero ?? undefined,
        numero_documento:      opts?.nfeNumero ?? undefined,
        tipo_documento_lcdpr:  "NF",
        nf_entrada_id:         nfId,
        origem_lancamento:     "nf_entrada",
        pessoa_id:             pessoaId ?? undefined,
        produtor_id:           produtorEfetivo,
        maquina_id:            opts?.maquinaId ?? undefined,
        ano_safra_id:          safraEfetiva,
        ciclo_id:              cicloEfetivo,
        operacao_gerencial_id: ogEfetiva,
        centro_custo_id:       ccEfetivo,
      }).eq("id", lancamentoIdPedido);
      nfUpdates.lancamento_id = lancamentoIdPedido;

    } else if (jaTemCpAtivo && !empresaDestinoId) {
      // título já existe para esta NF — não duplica
      if (cpsAtivosProd?.[0]?.id) nfUpdates.lancamento_id = cpsAtivosProd[0].id;
    } else if (empresaDestinoId && opts?.cartaoId) {
      throw new Error("Cartão de Crédito ainda não está disponível para NF de Empresa — escolha outra forma de pagamento ou lance pelo Contas a Pagar do produtor.");
    } else if (empresaDestinoId) {
      // ── CP para Empresa (módulo Empresas) ───────────────────────────────────
      // cnpj_destino da NF bate com CNPJ de empresa cadastrada → empresa_lancamentos
      const categoriaEmp =
        opts?.tipoEntrada === "combustivel" ? "Combustível e Lubrificantes" :
        opts?.tipoEntrada === "pecas"       ? "Manutenção de Veículos"      :
        opts?.tipoEntrada === "custo_direto"? "Serviços de Terceiros"       :
        "Outros";

      const descricaoEmp = `NF ${opts?.nfeNumero ? `${opts.nfeNumero} — ` : ""}${emitente}`;
      const competenciaEmp = dataEntrada.slice(0, 7); // YYYY-MM

      const baseEmpCP = {
        fazenda_id:    empresaDestinoFazendaId ?? fazenda_id,
        empresa_id:    empresaDestinoId,
        tipo:          "pagar" as const,
        moeda:         "BRL",
        descricao:     descricaoEmp,
        categoria:     categoriaEmp,
        competencia:   competenciaEmp,
        status:        "pendente" as const,
        pessoa_id:     pessoaId ?? undefined,
        numero_documento: opts?.nfeNumero ?? undefined,
        forma_pagamento:  opts?.formaPagamento ?? undefined,
        origem:        "nf_entrada" as const,
        nf_entrada_id: nfId,
        // Mesmos vínculos do CP de produtor (safra, ciclo, OG, centro de custo) — antes ficavam vazios
        ano_safra_id:          safraEfetiva,
        ciclo_id:              cicloEfetivo,
        operacao_gerencial_id: ogEfetiva,
        centro_custo_id:       ccEfetivo,
      };

      // Usa API route com service_role_key — evita 42501 por JWT expirado
      const parcs = opts?.parcelas;
      const empRows = parcs && parcs.length > 1
        ? parcs.map((p, i) => ({
            ...baseEmpCP,
            data_vencimento: p.data,
            valor:           p.valor,
            observacao:      `Parcela ${i + 1}/${parcs.length}`,
          }))
        : [{
            ...baseEmpCP,
            data_vencimento: opts?.dataVencimentoCp ?? dataEntrada,
            valor:           valorTotal,
          }];
      const empRes = await fetch("/api/empresa-lancamentos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: empRows }),
      });
      const empJson = await empRes.json() as { ok: boolean; ids?: string[]; error?: string };
      if (!empJson.ok) throw new Error(`Erro ao criar CP empresa da NF: ${empJson.error}`);
      if (empJson.ids?.[0]) nfUpdates.emp_lancamento_id = empJson.ids[0];

    } else {
      // ── CP Agro (comportamento padrão) ──────────────────────────────────────
      const categoriaCP =
        opts?.tipoEntrada === "vef"          ? "Insumos — Sementes"      :
        opts?.tipoEntrada === "custo_direto" ? "Serviços Agrícolas"      :
        opts?.tipoEntrada === "combustivel"  ? "Combustível"             :
        opts?.tipoEntrada === "pecas"        ? "Peças / Manutenção"      :
        opts?.tipoEntrada === "insumos"      ? "Insumos — Fertilizantes" :
        "Outros";

      const baseCP = {
        fazenda_id,
        tipo:                    "pagar",
        moeda:                   "BRL",
        descricao:               `NF ${opts?.nfeNumero ? `${opts.nfeNumero} — ` : ""}${emitente}${temVef ? " (VEF)" : ""}`,
        categoria:               categoriaCP,
        data_lancamento:         dataEntrada,
        status:                  "em_aberto",
        auto:                    true,
        pessoa_id:               pessoaId ?? undefined,
        nfe_numero:              opts?.nfeNumero ?? undefined,
        numero_documento:        opts?.nfeNumero ?? undefined,
        tipo_documento_lcdpr:    "NF",
        nf_entrada_id:           nfId,
        pedido_compra_id:        opts?.pedidoCompraId ?? undefined,
        origem_lancamento:       "nf_entrada",
        produtor_id:             produtorEfetivo,
        maquina_id:              opts?.maquinaId ?? undefined,
        ano_safra_id:            safraEfetiva,
        ciclo_id:                cicloEfetivo,
        operacao_gerencial_id:   ogEfetiva,
        centro_custo_id:         ccEfetivo,
      };

      // Usa API route com service_role_key — evita 42501 por JWT expirado
      const parcs = opts?.parcelas;
      const agRows = parcs && parcs.length > 1
        ? (() => {
            const agrupador = crypto.randomUUID();
            const total = parcs.length;
            return parcs.map((p, i) => ({
              ...baseCP,
              data_vencimento: p.data,
              valor:           p.valor,
              num_parcela:     i + 1,
              total_parcelas:  total,
              agrupador,
            }));
          })()
        : [{
            ...baseCP,
            data_vencimento: opts?.dataVencimentoCp ?? dataEntrada,
            valor:           valorTotal,
          }];
      if (opts?.cartaoId) {
        // Paga no Cartão de Crédito: cada parcela vira um título no cartão (some do grid de CP, não mexe no caixa) e
        // entra na fatura do mês da sua data; o dinheiro só sai no "Pagar Fatura" (Financeiro → Cartões).
        const { data: cartao } = await supabase.from("cartoes_credito").select("*").eq("id", opts.cartaoId).maybeSingle();
        if (!cartao) throw new Error("Cartão de Crédito da NF não encontrado. Escolha o cartão de novo na NF.");
        const { data: fazRow } = await supabase.from("fazendas").select("conta_id").eq("id", fazenda_id).maybeSingle();
        const contaDaNf = (fazRow?.conta_id as string | null) ?? (cartao as CartaoCredito).conta_id;
        const ids: string[] = [];
        for (const row of agRows) {
          const { status: _st, ...semStatus } = row as typeof row & { status?: string }; void _st;
          const lanc = await criarLancamentoNoCartao(
            { ...semStatus, data_lancamento: row.data_vencimento, forma_pagamento: "Cartão de Crédito" } as unknown as Parameters<typeof criarLancamentoNoCartao>[0],
            cartao as CartaoCredito, contaDaNf);
          ids.push(lanc.id);
        }
        if (ids[0]) nfUpdates.lancamento_id = ids[0];
      } else {
        const agRes = await fetch("/api/lancamentos-cp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rows: agRows }),
        });
        const agJson = await agRes.json() as { ok: boolean; ids?: string[]; error?: string; duplicado?: boolean };
        if (!agJson.ok && agJson.duplicado) {
          // Outro processamento da mesma NF, ao mesmo tempo, já criou o título: usa o que existe (não duplica)
          const { data: ja } = await supabase.from("lancamentos").select("id").eq("nf_entrada_id", nfId).neq("status", "cancelado").order("created_at").limit(1);
          if (ja?.[0]?.id) nfUpdates.lancamento_id = ja[0].id;
        } else if (!agJson.ok) throw new Error(`Erro ao criar CP da NF: ${agJson.error}`);
        if (agJson.ids?.[0]) nfUpdates.lancamento_id = agJson.ids[0];
      }
    }
  }

  // Marca NF como processada (e vincula pessoa + lancamento em um único update)
  const { error: nfUpdateErr } = await supabase.from("nf_entradas").update(nfUpdates).eq("id", nfId);
  if (nfUpdateErr) throw nfUpdateErr;

  // Se a NF está vinculada a um Pedido de Compra fiscal, recalcula a quantidade
  // entregue e o status do pedido — sem isso o pedido fica travado em
  // "aprovado" mesmo depois de 100% recebido.
  if (opts?.pedidoCompraId) await recalcularEntregaPedidoFiscal(opts.pedidoCompraId);
}

// Verifica se uma NF pode ser excluída e retorna o status do lançamento associado
export async function verificarExclusaoNf(nfId: string): Promise<{
  lancamento: { id: string; status: string; lote_id: string | null; conta_bancaria: string | null } | null;
}> {
  const { data: nf } = await supabase.from("nf_entradas").select("lancamento_id").eq("id", nfId).single();
  if (!nf?.lancamento_id) return { lancamento: null };
  const { data: lanc } = await supabase
    .from("lancamentos").select("id, status, lote_id, conta_bancaria")
    .eq("id", nf.lancamento_id).single();
  return { lancamento: lanc ?? null };
}

// Confirma que a NF enviada para aprovação chegou na fazenda: lança o estoque. O CP já existe desde o processamento.
// A troca pendente→confirmada vem primeiro: dois cliques (ou duas pessoas) não lançam o estoque duas vezes.
export async function confirmarEntregaNf(nfId: string, dataEntrega: string, confirmadoPor?: string | null): Promise<void> {
  const { data: reservada, error: eRes } = await supabase.from("nf_entradas")
    .update({ entrega_status: "confirmada", entrega_data: dataEntrega, entrega_confirmada_por: confirmadoPor ?? null })
    .eq("id", nfId).eq("entrega_status", "pendente").eq("status", "processada")
    .select("id, fazenda_id, valor_total, emitente_nome, emitente_cnpj, entrega_opts, pedido_compra_id");
  if (eRes) throw eRes;
  const nf = reservada?.[0];
  if (!nf) throw new Error("Esta NF não está mais aguardando confirmação. Atualize a tela.");
  try {
    const { data: itens, error: eIt } = await supabase.from("nf_entrada_itens").select("*").eq("nf_entrada_id", nfId);
    if (eIt) throw eIt;
    const cnpjRaw = String(nf.emitente_cnpj ?? "").replace(/\D/g, "");
    const cnpjFmt = cnpjRaw.length === 14
      ? cnpjRaw.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")
      : cnpjRaw.length === 11 ? cnpjRaw.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4") : cnpjRaw;
    await lancarItensDaNf(nfId, nf.fazenda_id as string, (itens ?? []) as NfEntradaItem[], Number(nf.valor_total ?? 0),
      String(nf.emitente_nome ?? ""), dataEntrega, cnpjRaw, cnpjFmt, (nf.entrega_opts as { vefNfIds?: string[] } | null)?.vefNfIds);
  } catch (e) {
    await supabase.from("nf_entradas").update({ entrega_status: "pendente", entrega_data: null, entrega_confirmada_por: null }).eq("id", nfId);
    throw e;
  }
  if (nf.pedido_compra_id) await recalcularEntregaPedidoFiscal(nf.pedido_compra_id as string);
}

// Exclui NF e reverte todas as movimentações associadas
export async function excluirNfEntrada(nfId: string, fazendaId: string): Promise<void> {
  // 1. Itens da NF
  const { data: itens } = await supabase
    .from("nf_entrada_itens").select("id, insumo_id, quantidade, tipo_apropiacao")
    .eq("nf_entrada_id", nfId);
  const itemIds = (itens ?? []).map(i => i.id as string);

  if (itemIds.length > 0) {
    // 2a. Reverter movimentações de estoque insumo
    const { data: movs } = await supabase
      .from("movimentacoes_estoque").select("insumo_id, quantidade")
      .in("nf_entrada_item_id", itemIds).eq("tipo", "entrada");

    for (const mov of movs ?? []) {
      const { data: ins } = await supabase.from("insumos")
        .select("estoque").eq("id", mov.insumo_id).single();
      if (ins) {
        await supabase.from("insumos")
          .update({ estoque: (ins.estoque as number) - (mov.quantidade as number) })
          .eq("id", mov.insumo_id);
      }
    }
    await falharSeErro(supabase.from("movimentacoes_estoque").delete().in("nf_entrada_item_id", itemIds), "excluir movimentacoes_estoque");
    // 2b. Reverter movimentações de estoque PA
    await estornarMovimentacoesPA(nfId);

    await falharSeErro(supabase.from("historico_manutencao").delete().in("nf_entrada_item_id", itemIds), "excluir historico_manutencao");
    await falharSeErro(supabase.from("abastecimentos").delete().in("nf_entrada_item_id", itemIds), "excluir abastecimentos");
  }

  // 3. Estoque de terceiros vinculados a esta NF
  await falharSeErro(supabase.from("estoque_terceiros").delete().eq("nf_entrada_id", nfId), "excluir estoque_terceiros");
  // 4. Lançamento(s) financeiro(s) — inclui parcelas múltiplas
  await falharSeErro(supabase.from("lancamentos").delete().eq("nf_entrada_id", nfId), "excluir lancamentos");
  const { data: nf } = await supabase.from("nf_entradas")
    .select("lancamento_id, pedido_compra_id").eq("id", nfId).single();
  if (nf?.lancamento_id) {
    await falharSeErro(supabase.from("lancamentos").delete().eq("id", nf.lancamento_id), "excluir lancamentos");
  }

  // 5. Itens + NF
  await falharSeErro(supabase.from("nf_entrada_itens").delete().eq("nf_entrada_id", nfId), "excluir nf_entrada_itens");
  const { error } = await supabase.from("nf_entradas").delete().eq("id", nfId).eq("fazenda_id", fazendaId);
  if (error) throw new Error(error.message);

  // NF excluída pode ter sido a única entrega de um pedido fiscal — recalcula
  // a quantidade entregue/status do pedido pra não ficar "entregue" fantasma.
  if (nf?.pedido_compra_id) await recalcularEntregaPedidoFiscal(nf.pedido_compra_id, { perdeuNf: true });
}

// Estorna processamento de uma NF sem excluí-la: reverte estoque, deleta itens e CP, volta status para "rascunho"
export async function estornarNfProcessamento(nfId: string): Promise<void> {
  // Captura o pedido vinculado ANTES de mexer na NF — usado no final pra
  // recalcular a entrega/status do pedido fiscal (se houver).
  const { data: nfAntes } = await supabase.from("nf_entradas").select("pedido_compra_id").eq("id", nfId).maybeSingle();

  // 1 + 4. Reverter estoque (por nf_entrada_id — robusto mesmo se algum item ficou
  // órfão) e apagar o(s) lançamento(s) financeiro(s), com a mesma lógica usada em
  // processarNfEntrada() antes de reprocessar — uma função só, não duas versões
  // que podem divergir (foi exatamente essa divergência que causou a duplicação
  // real de estoque e CP na NF 26967, set/2026).
  await limparMovimentacoesEFinanceiroDaNf(nfId);

  // historico_manutencao (peças/manutenção) e abastecimentos (combustível)
  // ainda só linkam por item_id — mantém a limpeza por essa via, feita antes
  // de apagar os itens abaixo.
  const { data: itens } = await supabase.from("nf_entrada_itens").select("id").eq("nf_entrada_id", nfId);
  const itemIds = (itens ?? []).map(i => i.id as string);
  if (itemIds.length > 0) {
    await falharSeErro(supabase.from("historico_manutencao").delete().in("nf_entrada_item_id", itemIds), "excluir historico_manutencao");
    await falharSeErro(supabase.from("abastecimentos").delete().in("nf_entrada_item_id", itemIds), "excluir abastecimentos");
  }

  // 2. Reverter movimentações PA
  await estornarMovimentacoesPA(nfId);

  // 3. Estoque de terceiros
  await falharSeErro(supabase.from("estoque_terceiros").delete().eq("nf_entrada_id", nfId), "excluir estoque_terceiros");
  await supabase.from("nf_entradas").update({ lancamento_id: null }).eq("id", nfId);

  // 5. Itens + volta status para pendente (pronta para reprocessar)
  await falharSeErro(supabase.from("nf_entrada_itens").delete().eq("nf_entrada_id", nfId), "excluir nf_entrada_itens");
  await supabase.from("nf_entradas").update({ status: "pendente" }).eq("id", nfId);
  // Em separado: sem a Seção 409 a coluna não existe, e isso não pode impedir o estorno
  await supabase.from("nf_entradas").update({ entrega_status: null, entrega_data: null, entrega_confirmada_por: null, entrega_opts: null }).eq("id", nfId).not("entrega_status", "is", null);

  // Estorno reverte a entrega — pedido fiscal pode voltar de "entregue"/
  // "parcialmente_entregue" pra "aprovado".
  if (nfAntes?.pedido_compra_id) await recalcularEntregaPedidoFiscal(nfAntes.pedido_compra_id);
}

// Processa NF de Devolução de Compra:
//   - Para cada item devolvido: cria saída de estoque
//   - Cria CR (Conta a Receber) pelo valor devolvido — fornecedor deve o dinheiro de volta
//   - Cria registro na nf_entradas com tipo_entrada = "devolucao_compra"
export interface ItemDevolucao {
  insumo_id?: string;                       // só itens de estoque; Apropriação Direta não tem movimento de estoque
  origem_item_id?: string;                  // item da NF de origem que está sendo devolvido
  cfop?: string;                            // CFOP deste produto na NF de devolução
  tipo_apropiacao?: "estoque" | "direto";   // padrão "estoque"
  descricao_produto: string;
  unidade: string;
  deposito_id?: string;
  quantidade_devolver: number;
  valor_unitario: number;
  valor_total: number;
}

/** Quantidade já devolvida de cada item da NF de origem (devoluções registradas com origem_item_id). */
export async function devolvidoPorItem(origemItemIds: string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  if (!origemItemIds.length) return out;
  const { data, error } = await supabase.from("nf_entrada_itens").select("origem_item_id, quantidade").in("origem_item_id", origemItemIds);
  if (error) return out; // coluna ainda não existe (Seção 345): sem controle de devolvido
  for (const r of data ?? []) {
    const k = r.origem_item_id as string;
    out[k] = (out[k] ?? 0) + Number(r.quantidade || 0);
  }
  return out;
}

export async function processarDevolucaoCompra(
  fazenda_id:      string,
  nf_origem_id:    string,
  numero:          string,
  serie:           string,
  cfop:            string,
  emitente_nome:   string,
  emitente_cnpj:   string | undefined,
  pessoa_id:       string | undefined,
  data_emissao:    string,
  data_vencimento: string | undefined,
  itens:           ItemDevolucao[],
  fiscal?:         { chave_acesso: string; protocolo?: string },  // NF-e real já autorizada na SEFAZ
): Promise<NfEntrada> {
  const valorTotal = itens.reduce((s, i) => s + i.valor_total, 0);

  // 1. Cria NF de devolução — status inicial "pendente"; só vira "processada" no
  // final, depois que itens/estoque/CR forem confirmados (evita marcar como
  // concluída uma devolução que falhou no meio do caminho).
  const { data: nfDev, error: errNf } = await supabase
    .from("nf_entradas")
    .insert({
      fazenda_id,
      numero,
      serie,
      cfop,
      emitente_nome,
      emitente_cnpj: emitente_cnpj ?? null,
      pessoa_id:     pessoa_id    ?? null,
      data_emissao,
      data_entrada:  data_emissao,
      valor_total:   valorTotal,
      natureza:      "Devolução de Compra",
      status:        "pendente",
      origem:        "manual",
      tipo_entrada:  "devolucao_compra",
      nf_origem_id,
      chave_acesso:  fiscal?.chave_acesso ?? null,
    })
    .select()
    .single();
  if (errNf) throw errNf;

  // 2. Para cada item: cria item na NF de devolução + saída de estoque
  for (const item of itens) {
    const direto = item.tipo_apropiacao === "direto";
    // Apropriação Direta: antes de gravar a devolução, mede o que já foi devolvido desse item — a reversão
    // do consumo é proporcional ao que ainda restava.
    let qtdAntes = 0, qtdOrig = 0;
    if (direto && item.origem_item_id) {
      const { data: orig } = await supabase.from("nf_entrada_itens").select("quantidade").eq("id", item.origem_item_id).maybeSingle();
      qtdOrig = Number(orig?.quantidade || 0);
      qtdAntes = (await devolvidoPorItem([item.origem_item_id]))[item.origem_item_id] ?? 0;
    }
    // Insere item na NF
    const { data: nfItem, error: errItem } = await supabase
      .from("nf_entrada_itens")
      .insert({
        nf_entrada_id:    nfDev.id,
        fazenda_id,
        insumo_id:        item.insumo_id ?? null,
        ...(item.cfop ? { cfop: item.cfop } : {}),
        ...(item.origem_item_id ? { origem_item_id: item.origem_item_id } : {}),
        deposito_id:      item.deposito_id ?? null,
        descricao_produto: item.descricao_produto,
        descricao_nf:     item.descricao_produto,
        unidade:          item.unidade,
        unidade_nf:       item.unidade,
        fator_conversao:  1,
        quantidade:       item.quantidade_devolver,
        valor_unitario:   item.valor_unitario,
        valor_total:      item.valor_total,
        tipo_apropiacao:  (direto ? "direto" : "estoque") as NfEntradaItem["tipo_apropiacao"],
        alerta_preco:     false,
      })
      .select()
      .single();
    if (errItem) throw errItem;

    // ── Apropriação Direta: reverte o consumo, proporcional à quantidade devolvida ──
    // O custo de item direto puro vive no CP da NF (o DRE desconta o valor das devoluções registradas);
    // o que virou abastecimento ou manutenção de máquina vive nesses registros — reduzidos aqui.
    if (direto) {
      const restanteAntes = Math.max(0, qtdOrig - qtdAntes);
      const fator = restanteAntes > 0 ? Math.max(0, (restanteAntes - item.quantidade_devolver) / restanteAntes) : 0;
      if (item.origem_item_id) {
        const { data: manut } = await supabase.from("historico_manutencao").select("id, custo, descricao").eq("nf_entrada_item_id", item.origem_item_id);
        for (const m of manut ?? []) {
          await supabase.from("historico_manutencao").update({
            custo: Math.round(Number(m.custo || 0) * fator * 100) / 100,
            descricao: `${m.descricao ?? ""} [devolução NF ${numero}: -${item.quantidade_devolver}]`.trim(),
          }).eq("id", m.id);
        }
        const { data: abas } = await supabase.from("abastecimentos").select("id, quantidade_l, valor_total").eq("nf_entrada_item_id", item.origem_item_id);
        for (const a of abas ?? []) {
          await supabase.from("abastecimentos").update({
            quantidade_l: Math.round(Number(a.quantidade_l || 0) * fator * 1000) / 1000,
            valor_total:  Math.round(Number(a.valor_total || 0) * fator * 100) / 100,
          }).eq("id", a.id);
        }
      }
      continue; // sem movimento de estoque
    }

    // Saída do estoque (desbita o insumo que está sendo devolvido)
    const { error: errMov } = await supabase.from("movimentacoes_estoque").insert({
      insumo_id:          item.insumo_id!,
      fazenda_id,
      tipo:               "saida",
      quantidade:         item.quantidade_devolver,
      data:               data_emissao,
      observacao:         `Devolução NF ${nfDev.id} — ${item.descricao_produto}`,
      auto:               true,
      deposito_id:        item.deposito_id ?? null,
      nf_entrada_id:      nfDev.id,
      nf_entrada_item_id: nfItem?.id ?? null,
    });
    if (errMov) throw errMov;

    // Débita a quantidade diretamente (equivalente a uma saída)
    const { data: ins, error: errIns } = await supabase
      .from("insumos")
      .select("estoque")
      .eq("id", item.insumo_id!)
      .single();
    if (errIns) throw errIns;
    if (ins) {
      const novoSaldo = Math.max(0, (ins.estoque ?? 0) - item.quantidade_devolver);
      const { error: errUpdIns } = await supabase
        .from("insumos")
        .update({ estoque: novoSaldo })
        .eq("id", item.insumo_id!);
      if (errUpdIns) throw errUpdIns;
    }
  }

  // 3. Cria CR — fornecedor deve devolver o valor. Retorno de bem de terceiro (comodato, uso, demonstração,
  //    conserto) não teve compra: não gera Conta a Receber nem encontro de contas.
  const semFinanceiro = itens.length > 0 && itens.every(i => ehRetornoBemTerceiro(i.cfop));
  if (!semFinanceiro) {
  const ogDevolucao = await resolverOperacaoGerencialPorClassificacao(fazenda_id, "1.02.01.03.001");
  const { data: crDev, error: errCR } = await supabase.from("lancamentos").insert({
    fazenda_id,
    tipo:            "receber",
    moeda:           "BRL",
    descricao:       `Devolução de Compra NF ${numero} — ${emitente_nome}`,
    categoria:       "devolucao",
    operacao_gerencial_id: ogDevolucao ?? null,
    nf_entrada_id:   nfDev.id,   // liga o título à NF de devolução (estorno/cancelamento da devolução o encontra)
    data_lancamento: data_emissao,
    data_vencimento: data_vencimento ?? data_emissao,
    valor:           valorTotal,
    status:          "em_aberto",
    auto:            true,
  }).select("id").single();
  if (errCR) throw errCR;

  // 3b. Encontro de contas: o valor devolvido abate os CPs ainda em aberto da NF de compra (sem caixa); só o que
  //     sobrar continua a receber do fornecedor (lib/fiscal/devolucao-compensacao.ts, Seção 393)
  try {
    await compensarDevolucao(supabase, { nfDevId: nfDev.id, nfOrigemId: nf_origem_id, numeroDev: numero, valor: valorTotal, data: data_emissao, crId: crDev?.id ?? null });
  } catch (e) { console.error("[devolucao] encontro de contas não feito:", e); }
  }

  // 4. Só agora, com itens/estoque/CR confirmados, marca a devolução como concluída
  const { error: errStatus } = await supabase
    .from("nf_entradas")
    .update({ status: "processada" })
    .eq("id", nfDev.id);
  if (errStatus) throw errStatus;
  // NF de compra marcada como devolvida (total/parcial) — continua processada por dentro
  try { await atualizarSituacaoDevolucao(supabase, nf_origem_id); } catch { /* Seção 394 não rodada */ }

  return { ...nfDev, status: "processada" } as NfEntrada;
}

// ————————————————————————————————————————
// ESTOQUE DE TERCEIROS
// ————————————————————————————————————————

export async function listarEstoqueTerceiros(fazenda_id: string | string[]): Promise<EstoqueTerceiro[]> {
  const { data, error } = await filtroFazenda(supabase.from("estoque_terceiros").select("*"), fazenda_id).order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}
export async function criarEstoqueTerceiro(e: Omit<EstoqueTerceiro, "id" | "created_at">): Promise<EstoqueTerceiro> {
  const { data, error } = await supabase.from("estoque_terceiros").insert(e).select().single();
  if (error) throw error;
  return data;
}

export async function atualizarEstoqueTerceiro(id: string, e: Partial<EstoqueTerceiro>): Promise<void> {
  const { error } = await supabase.from("estoque_terceiros").update(e).eq("id", id);
  if (error) throw error;
}

// ————————————————————————————————————————
// CONTRATOS FINANCEIROS (custeio, CPR, etc.)
// ————————————————————————————————————————

// Mapeia tipos antigos/aliases → tipos válidos do TypeScript
const TIPO_CF_MAP: Record<string, ContratoFinanceiro["tipo"]> = {
  custeio: "custeio", financiamento: "investimento", investimento: "investimento",
  emprestimo: "outros", empréstimo: "outros", securitizacao: "securitizacao",
  securitização: "securitizacao", cpr: "cpr", egf: "egf", outros: "outros",
};

// Normaliza linha do banco: mapeia nomes antigos → nomes esperados pelo TypeScript
// O banco pode ter valor_total/cotacao_usd/tipo_amortizacao de dados migrados
function normalizarContrato(row: Record<string, unknown>): ContratoFinanceiro {
  const vf = (row.valor_financiado ?? row.valor_total ?? 0) as number;
  const vc = (row.valor_cotacao ?? row.cotacao_usd) as number | undefined;
  const vfbrl = (row.valor_financiado_brl as number | undefined)
    ?? (row.moeda === "USD" && vc ? vf * vc : vf);
  // O sistema de amortização é gravado em tipo_amortizacao (PRICE, SAC, SAC_CRESCENTE…). A coluna tipo_calculo
  // tem default 'sac' no banco e nunca era atualizada — lê-la primeiro fazia todo contrato PRICE/SACRE abrir como
  // SAC (e a tabela de parcelas ser calculada como SAC). tipo_amortizacao manda; tipo_calculo só entra se faltar.
  const taRaw = String(row.tipo_amortizacao ?? "").toLowerCase();
  const tcRaw = String(row.tipo_calculo ?? "").toLowerCase();
  const tc = taRaw || tcRaw || "sac";
  const tipoCalculo: ContratoFinanceiro["tipo_calculo"] =
    tc === "price" ? "price"
    : tc === "outros" ? "outros"
    : (tc === "sac_crescente" || tc === "sacre") ? "sac_crescente"
    : "sac";
  const tipoRaw = (row.tipo as string | undefined ?? "outros").toLowerCase();
  const tipo: ContratoFinanceiro["tipo"] = TIPO_CF_MAP[tipoRaw] ?? "outros";
  const statusNorm: ContratoFinanceiro["status"] = statusDoContrato(row.status as string | undefined);
  // Deriva taxa a.a. da taxa a.m. se só a mensal estiver no banco (dados migrados)
  const taxaAm  = (row.taxa_juros_am as number | undefined);
  const taxaAa  = (row.taxa_juros_aa as number | undefined)
    ?? (taxaAm ? (Math.pow(1 + taxaAm / 100, 12) - 1) * 100 : undefined);
  return {
    ...(row as Omit<ContratoFinanceiro, "tipo"|"status"|"valor_financiado"|"valor_cotacao"|"valor_financiado_brl"|"tipo_calculo"|"numero_documento"|"carencia_meses"|"periodicidade_meses"|"carencia_tipo"|"rateio_por_vencimento"|"fiscal"|"taxa_juros_aa"|"taxa_juros_am">),
    tipo,
    status:                statusNorm,
    valor_financiado:      vf,
    valor_cotacao:         vc,
    valor_financiado_brl:  vfbrl,
    tipo_calculo:          tipoCalculo,
    numero_documento:      (row.numero_documento ?? row.numero_contrato) as string | undefined,
    taxa_juros_am:         taxaAm,
    taxa_juros_aa:         taxaAa,
    carencia_meses:        (row.carencia_meses as number | undefined) ?? 0,
    periodicidade_meses:   (row.periodicidade_meses as number | undefined) ?? 1,
    carencia_tipo:         ((row.carencia_tipo as string | undefined) ?? "so_juros") as "so_juros" | "total",
    rateio_por_vencimento: (row.rateio_por_vencimento as boolean | undefined) ?? false,
    fiscal:                (row.fiscal as boolean | undefined) ?? true,
  } as ContratoFinanceiro;
}

export async function listarContratosFinanceiros(fazenda_id: string | string[]): Promise<ContratoFinanceiro[]> {
  const { data, error } = await supabase.from("contratos_financeiros").select("*").in("fazenda_id", Array.isArray(fazenda_id) ? fazenda_id : [fazenda_id]).order("data_contrato", { ascending: false });
  if (error) throw error;
  return (data ?? []).map(normalizarContrato);
}

// Versão multi-fazenda: busca via /api/fazenda/da-conta, igual ao padrão de listarLancamentosContaPeriodo
async function resolverFazendaIds(
  conta_id: string | null,
  fazenda_id_fallback: string | null | undefined,
  fazenda_ids_hint: string[] | undefined,
): Promise<string[]> {
  // Preferência: IDs fornecidos diretamente pelo caller (já estão no AuthProvider)
  if (fazenda_ids_hint && fazenda_ids_hint.length > 0) {
    const ids = [...fazenda_ids_hint];
    if (fazenda_id_fallback && !ids.includes(fazenda_id_fallback)) ids.push(fazenda_id_fallback);
    return ids;
  }
  const cidReal = (conta_id && !conta_id.startsWith("sem_conta_")) ? conta_id : null;
  let ids: string[] = [];
  try {
    const res = await fetch("/api/fazenda/da-conta", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conta_id: cidReal, fazenda_id: fazenda_id_fallback }),
    });
    if (res.ok) {
      const json = await res.json() as { ok: boolean; fazendas?: { id: string }[] };
      if (json.ok && json.fazendas?.length) ids = json.fazendas.map((f: { id: string }) => f.id);
    }
  } catch { /* ignora */ }
  if (fazenda_id_fallback && !ids.includes(fazenda_id_fallback)) ids.push(fazenda_id_fallback);
  return ids;
}

export async function listarContratosFinanceirosDaConta(
  conta_id: string | null,
  fazenda_id_fallback?: string | null,
  fazenda_ids_hint?: string[],
): Promise<ContratoFinanceiro[]> {
  const fazendaIds = await resolverFazendaIds(conta_id, fazenda_id_fallback, fazenda_ids_hint);
  if (!fazendaIds.length) return [];
  const { data, error } = await supabase.from("contratos_financeiros").select("*").in("fazenda_id", fazendaIds).order("data_contrato", { ascending: false });
  if (error) throw error;
  return (data ?? []).map(normalizarContrato);
}

// Versão multi-fazenda para contratos de grãos
export async function listarContratosDaConta(
  conta_id: string | null,
  fazenda_id_fallback?: string | null,
  fazenda_ids_hint?: string[],
): Promise<Contrato[]> {
  const fazendaIds = await resolverFazendaIds(conta_id, fazenda_id_fallback, fazenda_ids_hint);
  if (!fazendaIds.length) return [];
  const { data, error } = await supabase.from("contratos").select("*").in("fazenda_id", fazendaIds).order("data_contrato", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

// Converte campos TypeScript → colunas reais do banco (compatível com schema antigo e novo)
function desnormalizarContrato(c: Omit<ContratoFinanceiro, "id" | "created_at">): Record<string, unknown> {
  const vfBrl = c.valor_financiado_brl
    ?? (c.moeda === "USD" && c.valor_cotacao ? c.valor_financiado * c.valor_cotacao : c.valor_financiado);
  return {
    // campos originais do banco (manter para compatibilidade)
    fazenda_id:             c.fazenda_id,
    tipo:                   c.tipo,
    descricao:              c.descricao,
    numero_contrato:        c.numero_documento,
    pessoa_id:              c.pessoa_id,
    credor:                 c.credor,
    linha_credito:          c.linha_credito,
    valor_total:            c.valor_financiado,
    moeda:                  c.moeda,
    cotacao_usd:            c.valor_cotacao,
    data_contrato:          c.data_contrato,
    taxa_juros_aa:          c.taxa_juros_aa,
    taxa_juros_am:          c.taxa_juros_am,
    iof_pct:                c.iof_pct,
    // IOF/tarifas financiados em R$ (Seção 349) — só entram no payload quando informados, para não quebrar antes da migration
    ...(c.iof_valor != null ? { iof_valor: c.iof_valor } : {}),
    ...(c.tarifas_financiadas != null ? { tarifas_financiadas: c.tarifas_financiadas } : {}),
    tac_valor:              c.tac_valor,
    outros_custos:          c.outros_custos,
    conta_liberacao_id:     c.conta_liberacao_id,
    conta_pagamento_id:     c.conta_pagamento_id,
    tipo_amortizacao:       (c.tipo_calculo ?? "sac").toUpperCase(),
    tipo_calculo:           c.tipo_calculo ?? "sac",  // mantém a coluna legada em sincronia
    status:                 c.status,
    observacao:             c.observacao,
    produtor_id:            c.produtor_id,
    // campos novos (Migration 141)
    valor_financiado_brl:   vfBrl,
    periodicidade_meses:    c.periodicidade_meses ?? 1,
    carencia_meses:         c.carencia_meses ?? 0,
    carencia_tipo:          c.carencia_tipo ?? "so_juros",
    crescimento_pct:        c.crescimento_pct ?? null,
    rateio_por_vencimento:  c.rateio_por_vencimento ?? false,
    fiscal:                 c.fiscal ?? true,
    codigo:                 c.codigo ?? null,
    ano_safra_id:           c.safra_id ?? null,
    forma_pagamento:        c.forma_pagamento ?? null,
    local_pagamento:        c.local_pagamento ?? null,
    // Campos de PDF da cédula
    pdf_url:                c.pdf_url,
    pdf_nome:               c.pdf_nome,
    // Campos de taxa variável (CDI, IPCA…)
    taxa_tipo:              c.taxa_tipo,
    indexador:              c.indexador,
    taxa_variavel_ref:      c.taxa_variavel_ref,
    spread_aa:              c.spread_aa,
    spread_am:              c.spread_am,
  };
}

export async function criarContratoFinanceiro(c: Omit<ContratoFinanceiro, "id" | "created_at">): Promise<ContratoFinanceiro> {
  const row = desnormalizarContrato(c);
  let { data, error } = await supabase.from("contratos_financeiros").insert(row).select().single();
  if (error && /iof_valor|tarifas_financiadas/.test(error.message)) {
    // Seção 349 ainda não rodada: grava o contrato sem os valores de IOF/tarifas financiados (rode a migration para guardá-los)
    const { iof_valor: _a, tarifas_financiadas: _b, ...semNovos } = row; void _a; void _b;
    ({ data, error } = await supabase.from("contratos_financeiros").insert(semNovos).select().single());
  }
  if (error) throw error;
  return normalizarContrato(data as Record<string, unknown>);
}

export async function atualizarContratoFinanceiro(id: string, c: Partial<ContratoFinanceiro>): Promise<void> {
  const row = desnormalizarContrato(c as Omit<ContratoFinanceiro, "id" | "created_at">);
  // Remove campos undefined para não sobrescrever com null
  const clean = Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined));
  let { error } = await supabase.from("contratos_financeiros").update(clean).eq("id", id);
  if (error && /iof_valor|tarifas_financiadas/.test(error.message)) {
    const { iof_valor: _a, tarifas_financiadas: _b, ...semNovos } = clean; void _a; void _b;
    ({ error } = await supabase.from("contratos_financeiros").update(semNovos).eq("id", id));
  }
  if (error) throw error;
}

export async function excluirContratoFinanceiro(id: string): Promise<void> {
  // CASCADE no banco cuida de: parcelas_liberacao, parcelas_pagamento,
  // garantias_contrato, centros_custo_contrato, aditivos_contrato, lancamentos
  const { error } = await supabase.from("contratos_financeiros").delete().eq("id", id);
  if (error) throw error;
}

// Parcelas de liberação
export async function listarParcelasLiberacao(contrato_id: string): Promise<ParcelaLiberacao[]> {
  const { data, error } = await supabase.from("parcelas_liberacao").select("*").eq("contrato_id", contrato_id).order("num_parcela");
  if (error) throw error;
  return data ?? [];
}

export async function criarParcelaLiberacao(
  p: Omit<ParcelaLiberacao, "id" | "created_at">,
  contrato: ContratoFinanceiro,
): Promise<ParcelaLiberacao> {
  // O banco deposita em reais: em contrato em dólar a entrada de capital é o valor convertido, em R$
  const cotacao = cotacaoDoContrato(contrato);
  if (contrato.moeda === "USD" && !cotacao) throw new Error("Contrato em US$ sem cotação: informe a cotação no contrato antes de lançar a liberação.");
  const { data, error } = await supabase.from("parcelas_liberacao").insert(p).select().single();
  if (error) throw error;

  // Cria lançamento CR automático (entrada de capital)
  const valor = contrato.moeda === "USD" && cotacao
    ? Math.round(p.valor_liberado * cotacao * 100) / 100
    : p.valor_liberado;
  const ogMap = await buscarOgsCf(p.fazenda_id);
  const { data: lanc } = await supabase.from("lancamentos").insert({
    fazenda_id: p.fazenda_id,
    tipo: "receber",
    moeda: "BRL",
    descricao: `${contrato.descricao} — Liberação ${p.num_parcela}`,
    categoria: CAT_CAPTACAO[contrato.tipo],
    operacao_gerencial_id: ogMap.get(OG_CAPTACAO_CLASS) ?? null,
    pessoa_id: contrato.pessoa_id ?? null,
    produtor_id: contrato.produtor_id ?? null,
    data_lancamento: p.data_liberacao,
    data_vencimento: p.data_liberacao,
    valor,
    conta_bancaria: contrato.conta_liberacao_id ?? null,
    status: "em_aberto",
    auto: true,
    origem_lancamento: "contrato_financeiro",
    contrato_financeiro_id: contrato.id,
  }).select().single();

  if (lanc) {
    await supabase.from("parcelas_liberacao").update({ lancamento_id: lanc.id }).eq("id", data.id);
    return { ...data, lancamento_id: lanc.id };
  }
  return data;
}

/**
 * IOF/tarifas FINANCIADOS: o banco soma a despesa ao valor financiado e deposita só o líquido (ex.: contratado
 * 206.972,70 = liberado 200.000,00 + IOF 6.972,70). Para separar o capital da despesa — com a operação
 * gerencial própria (IOF / Tarifas bancárias) — cria, na data da liberação:
 *   • uma parcela de liberação do tipo 'despesa_financiada' + CR de captação (o capital financiado que cobre a despesa);
 *   • um CP da despesa (OG IOF ou Tarifas bancárias).
 * Os dois já nascem baixados e conciliados com o mesmo valor, então o caixa da conta de liberação continua
 * sendo só o líquido depositado, a dívida fica no valor contratado e a despesa aparece no DRE.
 */
export async function criarParcelaDespesaFinanciada(
  contrato: ContratoFinanceiro,
  fazenda_id: string,
  numParcela: number,
  dataLiberacao: string,
  valor: number,
  tipoDespesa: "iof" | "tarifas",
): Promise<ParcelaLiberacao> {
  const ogMap = await buscarOgsCf(fazenda_id);
  const cotacao = contrato.moeda === "USD" ? (contrato.valor_cotacao ?? null) : null;
  const rotulo = tipoDespesa === "iof" ? "IOF financiado" : "Tarifas/seguro financiados";
  const base = {
    fazenda_id, moeda: contrato.moeda, cotacao_usd: cotacao,
    pessoa_id: contrato.pessoa_id ?? null, produtor_id: contrato.produtor_id ?? null,
    data_lancamento: dataLiberacao, data_vencimento: dataLiberacao,
    conta_bancaria: contrato.conta_liberacao_id ?? null,
    status: "baixado" as const, valor_pago: valor, data_baixa: dataLiberacao, conciliado: true,
    auto: true, origem_lancamento: "contrato_financeiro" as const, contrato_financeiro_id: contrato.id,
    valor,
  };
  const { data: cr, error: eCr } = await supabase.from("lancamentos").insert({
    ...base, tipo: "receber",
    descricao: `${contrato.descricao} — ${rotulo} (capital)`,
    categoria: CAT_CAPTACAO[contrato.tipo],
    operacao_gerencial_id: ogMap.get(OG_CAPTACAO_CLASS) ?? null,
  }).select().single();
  if (eCr) throw eCr;
  const { data: cp, error: eCp } = await supabase.from("lancamentos").insert({
    ...base, tipo: "pagar",
    descricao: `${contrato.descricao} — ${rotulo}`,
    categoria: "Encargos Bancários",
    operacao_gerencial_id: ogMap.get(tipoDespesa === "iof" ? OG_ENCARGO_CLASS : OG_TARIFA_CLASS) ?? null,
  }).select().single();
  if (eCp) throw eCp;
  const { data, error } = await supabase.from("parcelas_liberacao").insert({
    contrato_id: contrato.id, fazenda_id, num_parcela: numParcela, data_liberacao: dataLiberacao,
    valor_liberado: valor, valor_liberado_brl: cotacao ? valor * cotacao : valor,
    lancamento_id: cr?.id ?? null, tipo: "despesa_financiada", despesa_lancamento_id: cp?.id ?? null,
  }).select().single();
  if (error) {
    // não deixa CR/CP órfãos se a parcela não pôde ser gravada (ex.: Seção 349 ainda não rodada no banco)
    await supabase.from("lancamentos").delete().in("id", [cr?.id, cp?.id].filter(Boolean) as string[]);
    throw new Error(`Não foi possível registrar o IOF/tarifas financiados (${error.message}). Confira se a Seção 349 do supabase_migrations.sql já foi executada.`);
  }
  return data as ParcelaLiberacao;
}

export async function excluirParcelaLiberacao(id: string): Promise<void> {
  // Busca lancamento_id antes de excluir para remover o CR vinculado
  const { data: parcela } = await supabase
    .from("parcelas_liberacao")
    .select("*")
    .eq("id", id)
    .single();

  const { error } = await supabase.from("parcelas_liberacao").delete().eq("id", id);
  if (error) throw error;

  // Remove o CR criado automaticamente junto com a liberação
  if (parcela?.lancamento_id) {
    await falharSeErro(supabase.from("lancamentos").delete().eq("id", parcela.lancamento_id), "excluir lancamentos");
  }
  // IOF/tarifas financiados: remove também o CP da despesa criado junto
  if (parcela?.despesa_lancamento_id) {
    await falharSeErro(supabase.from("lancamentos").delete().eq("id", parcela.despesa_lancamento_id), "excluir lancamentos");
  }
}

// Parcelas de pagamento
export async function listarParcelasPagamento(contrato_id: string): Promise<ParcelaPagamento[]> {
  const { data, error } = await supabase.from("parcelas_pagamento").select("*").eq("contrato_id", contrato_id).order("num_parcela");
  if (error) throw error;
  return data ?? [];
}

export async function salvarParcelasPagamento(contrato_id: string, fazenda_id: string, parcelas: Omit<ParcelaPagamento, "id" | "created_at" | "lancamento_id" | "contrato_id" | "fazenda_id">[]): Promise<ParcelaPagamento[]> {
  // Colunas de juros capitalizados (Seção 389) só vão quando há capitalização — o resto salva mesmo sem a Seção.
  // Confere a coluna ANTES de apagar as parcelas atuais (sem a Seção, o contrato não pode ficar sem cronograma).
  const temCap = parcelas.some(p => (p.juros_capitalizado ?? 0) > 0 || (p.juros_cap_pago ?? 0) > 0);
  if (temCap) {
    const { error: eCol } = await supabase.from("parcelas_pagamento").select("juros_capitalizado").limit(1);
    if (eCol && (eCol.code === "42703" || eCol.code === "PGRST204" || /juros_capitalizado/.test(eCol.message)))
      throw new Error("Carência com juros capitalizados precisa da Seção 389 do supabase_migrations.sql (colunas juros_capitalizado e juros_cap_pago). Rode a Seção no Supabase e calcule de novo — o cronograma atual não foi alterado.");
  }
  // Remove as existentes e recria (recalculo)
  await falharSeErro(supabase.from("parcelas_pagamento").delete().eq("contrato_id", contrato_id), "excluir parcelas_pagamento");
  const { data, error } = await supabase.from("parcelas_pagamento").insert(
    parcelas.map(p => {
      const { juros_capitalizado, juros_cap_pago, ...resto } = p;
      return { ...resto, ...(temCap ? { juros_capitalizado: juros_capitalizado ?? 0, juros_cap_pago: juros_cap_pago ?? 0 } : {}), contrato_id, fazenda_id };
    })
  ).select();
  if (error) throw error;
  return data ?? [];
}

const CAT_AMORT: Record<ContratoFinanceiro["tipo"], string> = {
  custeio:       "Pagamento de Custeio",
  investimento:  "Pagamento de Financiamento",
  securitizacao: "Pagamento de Securitização",
  cpr:           "Pagamento de CPR",
  egf:           "Pagamento de EGF",
  outros:        "Pagamento de Empréstimos",
};
const CAT_JUROS: Record<ContratoFinanceiro["tipo"], string> = {
  custeio:       "Juros de Custeio",
  investimento:  "Juros de Financiamento",
  securitizacao: "Juros de Securitização",
  cpr:           "Juros de CPR",
  egf:           "Juros de EGF",
  outros:        "Juros de Empréstimos",
};
const CAT_CAPTACAO: Record<ContratoFinanceiro["tipo"], string> = {
  custeio:       "Captação de Custeio",
  investimento:  "Captação de Financiamento",
  securitizacao: "Captação de Securitização",
  cpr:           "Captação de CPR",
  egf:           "Captação de EGF",
  outros:        "Captação de Empréstimos",
};

// Classificações OG para lançamentos de contratos financeiros
const OG_AMORT_CLASS: Record<ContratoFinanceiro["tipo"], string> = {
  custeio:       "2.02.01.02.002",
  investimento:  "2.02.01.02.007",
  securitizacao: "2.02.01.02.007",
  cpr:           "2.02.01.02.003",
  egf:           "2.02.01.02.001",
  outros:        "2.02.01.02.005",
};
const OG_JUROS_CLASS: Record<ContratoFinanceiro["tipo"], string> = {
  custeio:       "2.02.01.03.002",
  investimento:  "2.02.01.03.007",
  securitizacao: "2.02.01.03.007",
  cpr:           "2.02.01.03.003",
  egf:           "2.02.01.03.001",
  outros:        "2.02.01.03.005",
};
const OG_ENCARGO_CLASS = "2.02.01.01.001";  // IOF/TAC
const OG_TARIFA_CLASS = "2.02.01.01.002";   // Tarifas bancárias
const OG_CAPTACAO_CLASS = "1.03.01.01.003"; // Recebimento de financiamentos

export async function buscarOgsCf(fazenda_id: string): Promise<Map<string, string>> {
  const uniq = [...new Set([
    ...Object.values(OG_AMORT_CLASS),
    ...Object.values(OG_JUROS_CLASS),
    OG_ENCARGO_CLASS,
    OG_TARIFA_CLASS,
    OG_CAPTACAO_CLASS,
  ])];
  // As OGs padrão da Raccolto são globais (fazenda_id NULL) — filtrar só por
  // fazenda_id nunca as encontrava, e todo lançamento de contrato financeiro
  // saía sem classificação contábil (sumia do DRE e do SPED ECD).
  const contaIdOgCf = await resolverContaIdDaFazenda(fazenda_id);
  const { data } = await supabase
    .from("operacoes_gerenciais")
    .select("id, classificacao")
    .or(ogOrFilter(contaIdOgCf, fazenda_id))
    .in("classificacao", uniq);
  const m = new Map<string, string>();
  (data ?? []).forEach((o: { id: string; classificacao: string }) => m.set(o.classificacao, o.id));
  return m;
}

export async function baixarParcelaPagamento(
  id: string,
  fazenda_id: string,
  parcela: ParcelaPagamento,
  contrato: ContratoFinanceiro,
): Promise<void> {
  const hoje = hojeLocal();
  const moeda = contrato.moeda;
  const contaId = contrato.conta_pagamento_id;
  const descBase = `${contrato.descricao} — Parcela ${parcela.num_parcela}`;
  const ogMap = await buscarOgsCf(fazenda_id);

  const baseFields = {
    fazenda_id, moeda, tipo: "pagar" as const,
    data_lancamento: hoje, data_vencimento: parcela.data_vencimento,
    conta_bancaria: contaId ?? null, status: "em_aberto" as const, auto: true,
    contrato_financeiro_id: contrato.id,
    pessoa_id:    contrato.pessoa_id ?? null,
    produtor_id:  contrato.produtor_id ?? null,
    cotacao_usd:  contrato.moeda === "USD" ? (contrato.valor_cotacao ?? null) : null,
    origem_lancamento: "contrato_financeiro" as const,
  };

  // Lançamento de amortização (principal)
  if (parcela.amortizacao > 0) {
    await supabase.from("lancamentos").insert({
      ...baseFields,
      descricao: `${descBase} — Amortização`,
      categoria: CAT_AMORT[contrato.tipo],
      operacao_gerencial_id: ogMap.get(OG_AMORT_CLASS[contrato.tipo]) ?? null,
      valor: parcela.amortizacao,
    });
  }

  // Lançamento de juros
  if (parcela.juros > 0) {
    await supabase.from("lancamentos").insert({
      ...baseFields,
      descricao: `${descBase} — Juros`,
      categoria: CAT_JUROS[contrato.tipo],
      operacao_gerencial_id: ogMap.get(OG_JUROS_CLASS[contrato.tipo]) ?? null,
      valor: parcela.juros,
    });
  }

  // Lançamento de despesas acessórias (IOF, TAC, etc.)
  if (parcela.despesas_acessorios > 0) {
    await supabase.from("lancamentos").insert({
      ...baseFields,
      descricao: `${descBase} — Encargos (IOF/TAC)`,
      categoria: "Encargos Bancários",
      operacao_gerencial_id: ogMap.get(OG_ENCARGO_CLASS) ?? null,
      valor: parcela.despesas_acessorios,
    });
  }

  await supabase.from("parcelas_pagamento").update({ status: "pago" }).eq("id", id);

  // Se todas as parcelas do contrato foram pagas → quitação automática das máquinas financiadas
  const { data: abertas } = await supabase
    .from("parcelas_pagamento")
    .select("id")
    .eq("contrato_id", contrato.id)
    .neq("status", "pago");
  if ((abertas ?? []).length === 0) {
    await supabase
      .from("maquinas")
      .update({ status_financiamento: "quitado", data_quitacao: hoje })
      .eq("contrato_financiamento_id", contrato.id)
      .eq("status_financiamento", "financiado");
  }
}

// Garantias
export async function listarGarantias(contrato_id: string): Promise<GarantiaContrato[]> {
  const { data, error } = await supabase.from("garantias_contrato").select("*").eq("contrato_id", contrato_id);
  if (error) throw error;
  // Mapeia campo antigo `valor` → `valor_avaliacao` se coluna nova não existir ainda
  return (data ?? []).map((r: Record<string, unknown>) => ({
    ...(r as GarantiaContrato),
    valor_avaliacao: (r.valor_avaliacao ?? r.valor) as number | undefined,
  }));
}

export async function criarGarantia(g: Omit<GarantiaContrato, "id" | "created_at">): Promise<GarantiaContrato> {
  const row: Record<string, unknown> = {
    contrato_id: g.contrato_id,
    descricao:   g.descricao,
    valor:       g.valor_avaliacao,
  };
  if (g.fazenda_id)       row.fazenda_id       = g.fazenda_id;
  if (g.matricula_id)     row.matricula_id     = g.matricula_id;
  if (g.maquina_id)       row.maquina_id       = g.maquina_id;
  if (g.tipo_garantia)    row.tipo_garantia    = g.tipo_garantia;
  if (g.grau)             row.grau             = g.grau;
  if (g.tipo_bem)         row.tipo_bem         = g.tipo_bem;
  if (g.valor_avaliacao !== undefined) row.valor_avaliacao = g.valor_avaliacao;
  if (g.percentual_bem !== undefined)  row.percentual_bem  = g.percentual_bem;
  const { data, error } = await supabase.from("garantias_contrato").insert(row).select().single();
  if (error) throw error;
  return { ...(data as GarantiaContrato), valor_avaliacao: (data as Record<string, unknown>).valor_avaliacao as number | undefined ?? (data as Record<string, unknown>).valor as number | undefined };
}

export async function excluirGarantia(id: string): Promise<void> {
  const { error } = await supabase.from("garantias_contrato").delete().eq("id", id);
  if (error) throw error;
}

// Centro de custo
export async function listarCentrosCusto(contrato_id: string): Promise<CentroCustoContrato[]> {
  const { data, error } = await supabase.from("centros_custo_contrato").select("*").eq("contrato_id", contrato_id);
  if (error) throw error;
  return data ?? [];
}

export async function salvarCentrosCusto(contrato_id: string, itens: Omit<CentroCustoContrato, "id" | "created_at">[]): Promise<void> {
  await falharSeErro(supabase.from("centros_custo_contrato").delete().eq("contrato_id", contrato_id), "excluir centros_custo_contrato");
  if (itens.length > 0) {
    // Insere apenas colunas que o banco garante ter; `valor` é opcional
    const rows = itens.map(i => ({
      contrato_id:  i.contrato_id ?? contrato_id,
      descricao:    i.descricao,
      percentual:   i.percentual,
      ...(i.valor !== undefined ? { valor: i.valor } : {}),
    }));
    const { error } = await supabase.from("centros_custo_contrato").insert(rows);
    if (error) throw error;
  }
}

// ── Aditivos ──────────────────────────────────────────────────
import type { AditivoContrato } from "./supabase";

export async function listarAditivos(contrato_id: string): Promise<AditivoContrato[]> {
  const { data, error } = await supabase
    .from("aditivos_contrato")
    .select("*")
    .eq("contrato_id", contrato_id)
    .order("data_aditivo");
  if (error) throw error;
  return data ?? [];
}

export async function criarAditivo(a: Omit<AditivoContrato, "id" | "created_at">): Promise<AditivoContrato> {
  const { data, error } = await supabase.from("aditivos_contrato").insert(a).select().single();
  if (error) throw error;
  return data;
}

export async function excluirAditivo(id: string): Promise<void> {
  const { error } = await supabase.from("aditivos_contrato").delete().eq("id", id);
  if (error) throw error;
}

// ── Refinanciamento de Contratos ──────────────────────────────────────────────

import type { ContratoRefinanciamento } from "./supabase";

export async function listarOrigensRefinanciamento(contrato_novo_id: string): Promise<ContratoRefinanciamento[]> {
  const { data, error } = await supabase
    .from("contratos_refinanciamento")
    .select("*, contrato_origem:contratos_financeiros!contrato_origem_id(*)")
    .eq("contrato_novo_id", contrato_novo_id)
    .order("created_at");
  if (error) throw error;
  return (data ?? []) as ContratoRefinanciamento[];
}

// Vincular/desvincular refinanciamento: /api/financeiro/contratos/refinanciamento (encerra e devolve os títulos da origem)

// ————————————————————————————————————————
// MÓDULO LAVOURA — Plantio
// ————————————————————————————————————————

import type { Plantio, PulverizacaoOp, PulverizacaoItem, PulverizacaoTalhao, ColheitaRegistro, ColheitaRomaneio, CorrecaoSolo, CorrecaoSoloItem, AdubacaoBase, AdubacaoBaseItem } from "./supabase";

// ————————————————————————————————————————
// CORREÇÃO DE SOLO
// ————————————————————————————————————————
export async function listarCorrecoes(fazenda_id: string): Promise<CorrecaoSolo[]> {
  const { data, error } = await supabase.from("correcoes_solo").select("*").eq("fazenda_id", fazenda_id).order("data_aplicacao", { ascending: false });
  if (error) throw error;
  return data ?? [];
}
export async function criarCorrecao(c: Omit<CorrecaoSolo, "id" | "created_at">): Promise<CorrecaoSolo> {
  const { data, error } = await supabase.from("correcoes_solo").insert(c).select().single();
  if (error) throw error;
  return data;
}
export async function criarCorrecaoItem(i: Omit<CorrecaoSoloItem, "id" | "created_at">): Promise<CorrecaoSoloItem> {
  const { data, error } = await supabase.from("correcoes_solo_itens").insert(i).select().single();
  if (error) throw error;
  return data;
}
export async function listarCorrecaoItens(correcao_id: string): Promise<CorrecaoSoloItem[]> {
  const { data, error } = await supabase.from("correcoes_solo_itens").select("*").eq("correcao_id", correcao_id);
  if (error) throw error;
  return data ?? [];
}
export async function excluirCorrecao(id: string): Promise<void> {
  const { data: correcao } = await supabase.from("correcoes_solo").select("fazenda_id").eq("id", id).single();
  const { data: itens } = await supabase.from("correcoes_solo_itens").select("*").eq("correcao_id", id);
  if (itens && correcao) {
    for (const it of itens) {
      if (!it.insumo_id || !it.quantidade_ton) continue;
      const { data: ins } = await supabase.from("insumos").select("estoque, unidade").eq("id", it.insumo_id).single();
      if (ins) {
        const ton = it.quantidade_ton;
        const unidade: string = ins.unidade ?? "kg";
        let qtd: number;
        switch (unidade) {
          case "t":  qtd = ton; break;
          case "kg": qtd = ton * 1000; break;
          case "g":  qtd = ton * 1_000_000; break;
          case "sc": qtd = (ton * 1000) / 60; break;
          default:   qtd = ton * 1000; break;
        }
        await supabase.from("insumos").update({ estoque: (ins.estoque ?? 0) + qtd }).eq("id", it.insumo_id);
        const { error: errMov } = await supabase.from("movimentacoes_estoque").insert({
          insumo_id: it.insumo_id, fazenda_id: correcao.fazenda_id,
          tipo: "entrada", quantidade: qtd, data: hojeLocal(),
          motivo: "estorno_exclusao", observacao: "Estorno por exclusão de correção de solo", auto: true,
        });
        if (errMov) throw errMov;
      }
    }
  }
  await falharSeErro(supabase.from("correcoes_solo_itens").delete().eq("correcao_id", id), "excluir correcoes_solo_itens");
  const { error } = await supabase.from("correcoes_solo").delete().eq("id", id);
  if (error) throw error;
}
export async function processarCorrecao(correcao: CorrecaoSolo, itens: CorrecaoSoloItem[], nomes: Record<string, string>): Promise<void> {
  for (const it of itens) {
    if (!it.insumo_id || !it.quantidade_ton) continue;
    const { data: ins } = await supabase.from("insumos").select("estoque, unidade, custo_medio, valor_unitario").eq("id", it.insumo_id).single();
    if (ins) {
      // Converte quantidade (em toneladas) para a unidade nativa do insumo
      const ton = it.quantidade_ton;
      const unidade: string = ins.unidade ?? "kg";
      let qtdNativa: number;
      switch (unidade) {
        case "t":   qtdNativa = ton; break;
        case "kg":  qtdNativa = ton * 1000; break;
        case "g":   qtdNativa = ton * 1_000_000; break;
        case "sc":  qtdNativa = (ton * 1000) / 60; break; // saca = 60 kg
        default:    qtdNativa = ton * 1000; break;
      }
      await supabase.from("insumos").update({ estoque: (ins.estoque ?? 0) - qtdNativa }).eq("id", it.insumo_id);
      const { error: errMov } = await supabase.from("movimentacoes_estoque").insert({
        insumo_id:               it.insumo_id, fazenda_id: correcao.fazenda_id,
        tipo:                    "saida", quantidade: qtdNativa, data: correcao.data_aplicacao,
        custo_unitario_na_baixa: ins.custo_medio ?? ins.valor_unitario ?? undefined,
        ciclo_id: correcao.ciclo_id, motivo: "correcao_solo",
        observacao: `Correção de Solo — ${nomes[it.insumo_id] ?? "produto"}`,
      });
      if (errMov) throw errMov;
    }
  }
  // Não cria Conta a Pagar aqui — o insumo já foi pago (ou entrou em CP) na
  // NF de compra. Aplicar do estoque só consome o que já é do produtor; o
  // custo pra DRE/Custos já fica registrado em movimentacoes_estoque
  // (custo_unitario_na_baixa) acima. Criar CP de novo aqui duplicava a
  // dívida — reportado pelo dono como CP "fantasma" sem NF, origem sistema.
}

// ————————————————————————————————————————
// ADUBAÇÃO DE BASE
// ————————————————————————————————————————
export async function listarAdubacoes(fazenda_id: string): Promise<AdubacaoBase[]> {
  const { data, error } = await supabase.from("adubacoes_base").select("*").eq("fazenda_id", fazenda_id).order("data_aplicacao", { ascending: false });
  if (error) throw error;
  return data ?? [];
}
export async function criarAdubacao(a: Omit<AdubacaoBase, "id" | "created_at">): Promise<AdubacaoBase> {
  const { data, error } = await supabase.from("adubacoes_base").insert(a).select().single();
  if (error) throw error;
  return data;
}
export async function criarAdubacaoItem(i: Omit<AdubacaoBaseItem, "id" | "created_at">): Promise<AdubacaoBaseItem> {
  const { data, error } = await supabase.from("adubacoes_base_itens").insert(i).select().single();
  if (error) throw error;
  return data;
}
export async function listarAdubacaoItens(adubacao_id: string): Promise<AdubacaoBaseItem[]> {
  const { data, error } = await supabase.from("adubacoes_base_itens").select("*").eq("adubacao_id", adubacao_id);
  if (error) throw error;
  return data ?? [];
}
export async function excluirAdubacao(id: string): Promise<void> {
  const { data: adub } = await supabase.from("adubacoes_base").select("fazenda_id").eq("id", id).single();
  const { data: itens } = await supabase.from("adubacoes_base_itens").select("*").eq("adubacao_id", id);
  if (itens && adub) {
    for (const it of itens) {
      if (!it.insumo_id || !it.quantidade_kg) continue;
      const { data: ins } = await supabase.from("insumos").select("estoque, unidade").eq("id", it.insumo_id).single();
      if (ins) {
        const kg = it.quantidade_kg;
        const unidade: string = ins.unidade ?? "kg";
        let qtd: number;
        switch (unidade) {
          case "kg": qtd = kg; break;
          case "t":  qtd = kg / 1000; break;
          case "g":  qtd = kg * 1000; break;
          case "sc": qtd = kg / 60; break;
          case "L":  qtd = kg; break;
          default:   qtd = kg; break;
        }
        await supabase.from("insumos").update({ estoque: (ins.estoque ?? 0) + qtd }).eq("id", it.insumo_id);
        const { error: errMov } = await supabase.from("movimentacoes_estoque").insert({
          insumo_id: it.insumo_id, fazenda_id: adub.fazenda_id,
          tipo: "entrada", quantidade: qtd, data: hojeLocal(),
          motivo: "estorno_exclusao", observacao: "Estorno por exclusão de adubação de base", auto: true,
        });
        if (errMov) throw errMov;
      }
    }
  }
  await falharSeErro(supabase.from("adubacoes_base_itens").delete().eq("adubacao_id", id), "excluir adubacoes_base_itens");
  const { error } = await supabase.from("adubacoes_base").delete().eq("id", id);
  if (error) throw error;
}
export async function processarAdubacao(adubacao: AdubacaoBase, itens: AdubacaoBaseItem[], nomes: Record<string, string>): Promise<void> {
  for (const it of itens) {
    if (!it.insumo_id || !it.quantidade_kg) continue;
    const { data: ins } = await supabase.from("insumos").select("estoque, unidade, custo_medio, valor_unitario").eq("id", it.insumo_id).single();
    if (ins) {
      // Converte quantidade (em kg) para a unidade nativa do insumo
      const kg = it.quantidade_kg;
      const unidade: string = ins.unidade ?? "kg";
      let qtdNativa: number;
      switch (unidade) {
        case "kg":  qtdNativa = kg; break;
        case "t":   qtdNativa = kg / 1000; break;
        case "g":   qtdNativa = kg * 1000; break;
        case "sc":  qtdNativa = kg / 60; break; // saca = 60 kg
        case "L":   qtdNativa = kg; break; // fertilizante líquido: assume 1 kg ≈ 1 L (aproximação)
        default:    qtdNativa = kg; break;
      }
      await supabase.from("insumos").update({ estoque: (ins.estoque ?? 0) - qtdNativa }).eq("id", it.insumo_id);
      const { error: errMov } = await supabase.from("movimentacoes_estoque").insert({
        insumo_id:               it.insumo_id, fazenda_id: adubacao.fazenda_id,
        tipo:                    "saida", quantidade: qtdNativa, data: adubacao.data_aplicacao,
        custo_unitario_na_baixa: ins.custo_medio ?? ins.valor_unitario ?? undefined,
        ciclo_id: adubacao.ciclo_id, motivo: "adubacao_base",
        observacao: `Adubação de Base — ${nomes[it.insumo_id] ?? "fertilizante"}`,
      });
      if (errMov) throw errMov;
    }
  }
  // Não cria Conta a Pagar aqui — o insumo já foi pago (ou entrou em CP) na
  // NF de compra. Aplicar do estoque só consome o que já é do produtor; o
  // custo pra DRE/Custos já fica registrado em movimentacoes_estoque
  // (custo_unitario_na_baixa) acima. Criar CP de novo aqui duplicava a
  // dívida — reportado pelo dono como CP "fantasma" sem NF, origem sistema.
}

export async function listarPlantios(fazenda_id: string): Promise<Plantio[]> {
  const { data, error } = await supabase.from("plantios").select("*").eq("fazenda_id", fazenda_id).order("data_plantio", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function criarPlantio(p: Omit<Plantio, "id" | "created_at">): Promise<Plantio> {
  const { data, error } = await supabase.from("plantios").insert(p).select().single();
  if (error) throw error;
  return data;
}

export async function atualizarPlantio(id: string, p: Partial<Plantio>): Promise<void> {
  const { error } = await supabase.from("plantios").update(p).eq("id", id);
  if (error) throw error;
}

export async function excluirPlantio(id: string): Promise<void> {
  const { data: p } = await supabase.from("plantios").select("*").eq("id", id).single();
  if (p) {
    if (p.insumo_id && (p.quantidade_kg ?? 0) > 0) {
      const { data: ins } = await supabase.from("insumos").select("estoque").eq("id", p.insumo_id).single();
      if (ins) {
        await supabase.from("insumos").update({ estoque: (ins.estoque ?? 0) + p.quantidade_kg }).eq("id", p.insumo_id);
        const { error: errMov } = await supabase.from("movimentacoes_estoque").insert({
          insumo_id: p.insumo_id, fazenda_id: p.fazenda_id,
          tipo: "entrada", quantidade: p.quantidade_kg, data: hojeLocal(),
          motivo: "estorno_exclusao", observacao: "Estorno por exclusão de plantio", auto: true,
        });
        if (errMov) throw errMov;
      }
    }
    if (p.lancamento_id) {
      await falharSeErro(supabase.from("lancamentos").delete().eq("id", p.lancamento_id), "excluir lancamentos");
    }
  }
  const { error } = await supabase.from("plantios").delete().eq("id", id);
  if (error) throw error;
}

// Processa plantio: baixa estoque de semente
export async function processarPlantio(plantio: Plantio, insumoNome: string): Promise<string | null> {
  const qty = plantio.quantidade_kg ?? 0;

  // Baixa de estoque
  if (plantio.insumo_id && qty > 0) {
    const { data: ins } = await supabase.from("insumos").select("estoque, custo_medio, valor_unitario").eq("id", plantio.insumo_id).single();
    if (ins) {
      await supabase.from("insumos").update({ estoque: (ins.estoque ?? 0) - qty }).eq("id", plantio.insumo_id);
      await supabase.from("movimentacoes_estoque").insert({
        insumo_id:                plantio.insumo_id,
        fazenda_id:               plantio.fazenda_id,
        tipo:                     "saida",
        quantidade:               qty,
        custo_unitario_na_baixa:  ins.custo_medio ?? ins.valor_unitario ?? undefined,
        data:                     plantio.data_plantio,
        ciclo_id:                 plantio.ciclo_id,
        operacao:                 "plantio",
        observacao:               `Plantio — ${insumoNome} ${plantio.variedade ?? ""}`.trim(),
        auto:                     true,
        lote_semente:             plantio.lote_semente ?? null,
      });
    }
  }

  // Não cria Conta a Pagar aqui — a semente já foi pago (ou entrou em CP) na
  // NF de compra. Plantar do estoque só consome o que já é do produtor; o
  // custo pra DRE/Custos já fica registrado em movimentacoes_estoque
  // (custo_unitario_na_baixa) e em plantios.custo_sementes (calculado pela
  // página antes de chamar esta função). Criar CP de novo aqui duplicava a
  // dívida — reportado pelo dono como CP "fantasma" sem NF, origem sistema.
  return null;
}

// ————————————————————————————————————————
// MÓDULO LAVOURA — Pulverização
// ————————————————————————————————————————

export async function listarPulverizacoes(fazenda_id: string): Promise<PulverizacaoOp[]> {
  const { data, error } = await supabase.from("pulverizacoes").select("*").eq("fazenda_id", fazenda_id).order("data_inicio", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function criarPulverizacao(p: Omit<PulverizacaoOp, "id" | "created_at">): Promise<PulverizacaoOp> {
  const { data, error } = await supabase.from("pulverizacoes").insert(p).select().single();
  if (error) throw error;
  return data;
}

export async function listarPulverizacaoItens(pulverizacao_id: string): Promise<PulverizacaoItem[]> {
  const { data, error } = await supabase.from("pulverizacao_itens").select("*").eq("pulverizacao_id", pulverizacao_id);
  if (error) throw error;
  return data ?? [];
}

export async function criarPulverizacaoItem(i: Omit<PulverizacaoItem, "id" | "created_at">): Promise<PulverizacaoItem> {
  const { data, error } = await supabase.from("pulverizacao_itens").insert(i).select().single();
  if (error) throw error;
  return data;
}

// Registra quais talhões (um ou vários) uma pulverização cobriu — ver
// Seção 366. Chamar depois de criarPulverizacao, com a lista de talhões
// selecionados na tela.
export async function criarPulverizacaoTalhoes(
  pulverizacao_id: string,
  talhoes: { talhao_id: string; talhao_nome: string; area_ha: number }[],
): Promise<void> {
  if (talhoes.length === 0) return;
  const { error } = await supabase.from("pulverizacao_talhoes").insert(
    talhoes.map(t => ({ pulverizacao_id, talhao_id: t.talhao_id, talhao_nome: t.talhao_nome, area_ha: t.area_ha }))
  );
  if (error) throw error;
}

export async function listarPulverizacaoTalhoesPorIds(pulverizacao_ids: string[]): Promise<PulverizacaoTalhao[]> {
  if (pulverizacao_ids.length === 0) return [];
  // Em blocos: com centenas de pulverizações (lista do cliente todo) a consulta única passava do tamanho de endereço
  // aceito e falhava — a coluna Talhão ficava "—" em tudo.
  const out: PulverizacaoTalhao[] = [];
  for (let k = 0; k < pulverizacao_ids.length; k += 150) {
    const { data, error } = await supabase.from("pulverizacao_talhoes").select("*").in("pulverizacao_id", pulverizacao_ids.slice(k, k + 150));
    if (error) throw error;
    out.push(...((data ?? []) as PulverizacaoTalhao[]));
  }
  return out;
}

export async function excluirPulverizacao(id: string): Promise<void> {
  const { data: pulv } = await supabase.from("pulverizacoes").select("fazenda_id").eq("id", id).single();
  const { data: itens } = await supabase.from("pulverizacao_itens").select("*").eq("pulverizacao_id", id);
  if (itens && pulv) {
    for (const it of itens) {
      if (!it.insumo_id || !it.total_consumido) continue;
      const { data: ins } = await supabase.from("insumos").select("estoque").eq("id", it.insumo_id).single();
      if (ins) {
        await supabase.from("insumos").update({ estoque: (ins.estoque ?? 0) + it.total_consumido }).eq("id", it.insumo_id);
        const { error: errMov } = await supabase.from("movimentacoes_estoque").insert({
          insumo_id: it.insumo_id, fazenda_id: pulv.fazenda_id,
          tipo: "entrada", quantidade: it.total_consumido, data: hojeLocal(),
          motivo: "estorno_exclusao", observacao: "Estorno por exclusão de pulverização", auto: true,
        });
        if (errMov) throw errMov;
      }
    }
  }
  await falharSeErro(supabase.from("pulverizacao_itens").delete().eq("pulverizacao_id", id), "excluir pulverizacao_itens");
  const { error } = await supabase.from("pulverizacoes").delete().eq("id", id);
  if (error) throw error;
}

// Processa pulverização: baixa estoque de cada produto + lança CP
export async function processarPulverizacao(
  pulv: PulverizacaoOp,
  itens: PulverizacaoItem[],
  nomesInsumos: Record<string, string>,
): Promise<void> {
  let custoTotal = 0;

  for (const item of itens) {
    // baixa de estoque
    const { data: ins } = await supabase.from("insumos").select("estoque, custo_medio, valor_unitario").eq("id", item.insumo_id).single();
    if (ins) {
      await supabase.from("insumos").update({ estoque: (ins.estoque ?? 0) - item.total_consumido }).eq("id", item.insumo_id);
      await supabase.from("movimentacoes_estoque").insert({
        insumo_id:               item.insumo_id,
        fazenda_id:              item.fazenda_id,
        tipo:                    "saida",
        quantidade:              item.total_consumido,
        custo_unitario_na_baixa: ins.custo_medio ?? ins.valor_unitario ?? undefined,
        data:                    pulv.data_inicio,
        ciclo_id:                pulv.ciclo_id,
        operacao:                pulv.tipo,
        observacao:              `Pulverização ${pulv.tipo} — ${nomesInsumos[item.insumo_id] ?? item.insumo_id}`,
        auto:                    true,
      });
    }
    custoTotal += item.custo_total;
  }

  // Atualiza custo_total na pulverização
  await supabase.from("pulverizacoes").update({ custo_total: custoTotal }).eq("id", pulv.id);

  // Não cria Conta a Pagar aqui — o defensivo já foi pago (ou entrou em CP)
  // na NF de compra. Pulverizar do estoque só consome o que já é do
  // produtor; o custo pra DRE/Custos já fica registrado em
  // movimentacoes_estoque (custo_unitario_na_baixa) e em
  // pulverizacoes.custo_total acima. Criar CP de novo aqui duplicava a
  // dívida — reportado pelo dono como CP "fantasma" sem NF, origem sistema.
}

const TIPO_PULV_LABEL: Record<string, string> = {
  herbicida: "Herbicida", fungicida: "Fungicida", inseticida: "Inseticida",
  nematicida: "Nematicida", acaricida: "Acaricida", fertilizante_foliar: "Fertilizante Foliar",
  regulador: "Regulador de Crescimento", dessecacao: "Dessecação", outros: "Outros",
};

// ————————————————————————————————————————
// MÓDULO LAVOURA — Colheita
// ————————————————————————————————————————

export async function listarColheitas(fazenda_id: string): Promise<ColheitaRegistro[]> {
  const { data, error } = await supabase.from("colheitas").select("*").eq("fazenda_id", fazenda_id).order("data_colheita", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function criarColheita(c: Omit<ColheitaRegistro, "id" | "created_at">): Promise<ColheitaRegistro> {
  const { data, error } = await supabase.from("colheitas").insert(c).select().single();
  if (error) throw error;
  return data;
}

export async function atualizarColheita(id: string, c: Partial<ColheitaRegistro>): Promise<void> {
  const { error } = await supabase.from("colheitas").update(c).eq("id", id);
  if (error) throw error;
}

export async function excluirColheita(id: string): Promise<void> {
  await falharSeErro(supabase.from("colheita_romaneios").delete().eq("colheita_id", id), "excluir colheita_romaneios");
  const { error } = await supabase.from("colheitas").delete().eq("id", id);
  if (error) throw error;
}

export async function listarColheitaRomaneios(colheita_id: string): Promise<ColheitaRomaneio[]> {
  const { data, error } = await supabase.from("colheita_romaneios").select("*").eq("colheita_id", colheita_id).order("created_at");
  if (error) throw error;
  return data ?? [];
}

export async function criarColheitaRomaneio(r: Omit<ColheitaRomaneio, "id" | "created_at">): Promise<ColheitaRomaneio> {
  const { data, error } = await supabase.from("colheita_romaneios").insert(r).select().single();
  if (error) throw error;
  // Recalcula totais da colheita
  await recalcularColheita(r.colheita_id, r.fazenda_id);
  return data;
}

export async function excluirColheitaRomaneio(id: string, colheita_id: string, fazenda_id: string): Promise<void> {
  const { error } = await supabase.from("colheita_romaneios").delete().eq("id", id);
  if (error) throw error;
  await recalcularColheita(colheita_id, fazenda_id);
}

async function recalcularColheita(colheita_id: string, fazenda_id: string): Promise<void> {
  const { data: roms } = await supabase.from("colheita_romaneios").select("*").eq("colheita_id", colheita_id);
  if (!roms) return;
  const totalKgBruto = roms.reduce((s, r) => s + (r.peso_liquido_kg ?? 0), 0);
  const totalKgClass = roms.reduce((s, r) => s + (r.peso_classificado_kg ?? 0), 0);
  const totalSacas   = roms.reduce((s, r) => s + (r.sacas ?? 0), 0);
  const umidMedia    = roms.filter(r => r.umidade_pct).length > 0
    ? roms.reduce((s, r) => s + (r.umidade_pct ?? 0), 0) / roms.filter(r => r.umidade_pct).length : null;
  const impMedia     = roms.filter(r => r.impureza_pct).length > 0
    ? roms.reduce((s, r) => s + (r.impureza_pct ?? 0), 0) / roms.filter(r => r.impureza_pct).length : null;

  // Busca area_ha da colheita para calcular produtividade
  const { data: col } = await supabase.from("colheitas").select("area_ha, ciclo_id").eq("id", colheita_id).single();
  const prodSc = col?.area_ha ? totalSacas / col.area_ha : null;

  await supabase.from("colheitas").update({
    total_kg_bruto: totalKgBruto,
    total_kg_classificado: totalKgClass,
    total_sacas: totalSacas,
    umidade_media: umidMedia,
    impureza_media: impMedia,
    produtividade_sc_ha: prodSc,
  }).eq("id", colheita_id);

  // Atualiza produtividade do ciclo
  if (col?.ciclo_id && prodSc) {
    await supabase.from("ciclos").update({ status: "colhida" } as Record<string, unknown>).eq("id", col.ciclo_id);
  }

  void fazenda_id; // used by callers, suppress lint
}

// Finaliza colheita: fecha a colheita para novos romaneios (Seção 475).
// Achado 06/12/2026: o botão só tentava a entrada no estoque e não gravava nada — a colheita continuava aberta.
// Entrada no estoque: os romaneios confirmados já deram, um a um; só a colheita antiga, sem romaneio de entrada e com
// total lançado, ainda recebe a entrada aqui.
export async function finalizarColheita(colheita: ColheitaRegistro, insumoId: string | null): Promise<void> {
  const { data: roms, error: errRom } = await supabase.from("romaneios_entrada")
    .select("id, status, entrada_estoque").eq("colheita_id", colheita.id);
  if (errRom) throw errRom;
  const abertos = (roms ?? []).filter(r => r.status !== "confirmado").length;
  if (abertos) throw new Error(`Há ${abertos} romaneio(s) desta colheita ainda não confirmado(s) (em pesagem ou rascunho). Capture a tara e confirme, ou remova, antes de finalizar.`);
  const jaEntrou = (roms ?? []).some(r => r.entrada_estoque);
  if (!jaEntrou && colheita.total_sacas <= 0) throw new Error("Colheita sem romaneio confirmado: lance e confirme os romaneios antes de finalizar.");

  if (!jaEntrou && insumoId) {
    const qtd = colheita.total_sacas; // unit: sc
    const { data: ins } = await supabase.from("insumos").select("estoque, custo_medio").eq("id", insumoId).single();
    if (ins) {
      await supabase.from("insumos").update({ estoque: (ins.estoque ?? 0) + qtd }).eq("id", insumoId);
      const { error: errMov } = await supabase.from("movimentacoes_estoque").insert({
        insumo_id: insumoId,
        fazenda_id: colheita.fazenda_id,
        tipo: "entrada",
        quantidade: qtd,
        data: colheita.data_colheita,
        ciclo_id: colheita.ciclo_id,
        operacao: "colheita",
        observacao: `Colheita própria — ${colheita.produto}${colheita.variedade ? ` (${colheita.variedade})` : ""}`,
        deposito_id: colheita.deposito_id ?? null,
        auto: true,
      });
      if (errMov) throw errMov;
    }
  }

  const { data: u } = await supabase.auth.getUser();
  const { error } = await supabase.from("colheitas")
    .update({ finalizada_em: new Date().toISOString(), finalizada_por: u.user?.id ?? null }).eq("id", colheita.id);
  if (error) {
    if (/finalizada_(em|por)/.test(error.message ?? "")) throw new Error("O banco ainda não tem o campo de colheita finalizada: rode a Seção 475 no Supabase e tente de novo.");
    throw error;
  }
}

/** Reabre uma colheita finalizada para receber romaneios de novo. Não mexe em estoque. */
export async function reabrirColheita(id: string): Promise<void> {
  const { error } = await supabase.from("colheitas").update({ finalizada_em: null, finalizada_por: null }).eq("id", id);
  if (error) throw error;
}

// ————————————————————————————————————————
// TABELAS AUXILIARES
// ————————————————————————————————————————

import type { GrupoInsumo, SubgrupoInsumo, TipoPessoa, CentroCusto, CategoriaLancamento, PedidoCompra, PedidoCompraItem, PedidoCompraEntrega, RateioRegra, RateioRegraLinha, OperacaoCompra, OperacaoGerencial, FormaPagamento, RegraClassificacao, RateioGlobal, RateioGlobalFazenda, RateioGlobalCiclo } from "./supabase";

// Grupos de Insumos
export async function listarGruposInsumo(fazenda_id: string): Promise<GrupoInsumo[]> {
  const { data, error } = await supabase.from("grupos_insumos").select("*").eq("fazenda_id", fazenda_id).order("nome");
  if (error) throw error;
  return data ?? [];
}
export async function listarGruposInsumoDaConta(fazenda_id_fallback?: string | null): Promise<GrupoInsumo[]> {
  return cached(`gruposInsumo:${fazenda_id_fallback ?? ""}`, async () => {
    const ids = await resolverFazendaIdsDaConta(fazenda_id_fallback);
    if (!ids.length) return [];
    const { data, error } = await supabase.from("grupos_insumos").select("*").in("fazenda_id", ids).order("nome");
    if (error) throw error;
    return data ?? [];
  });
}
export async function criarGrupoInsumo(g: Omit<GrupoInsumo, "id" | "created_at">): Promise<GrupoInsumo> {
  const { data, error } = await supabase.from("grupos_insumos").insert(g).select().single();
  if (error) throw error;
  invalidateCache("gruposInsumo");
  return data;
}
export async function atualizarGrupoInsumo(id: string, g: Partial<GrupoInsumo>): Promise<void> {
  const { error } = await supabase.from("grupos_insumos").update(g).eq("id", id);
  if (error) throw error;
  invalidateCache("gruposInsumo");
}
export async function excluirGrupoInsumo(id: string): Promise<void> {
  const { error } = await supabase.from("grupos_insumos").delete().eq("id", id);
  if (error) throw error;
  invalidateCache("gruposInsumo");
}

// Subgrupos de Insumos
export async function listarSubgruposInsumo(fazenda_id: string, grupo_id?: string): Promise<SubgrupoInsumo[]> {
  let q = supabase.from("subgrupos_insumos").select("*").eq("fazenda_id", fazenda_id).order("nome");
  if (grupo_id) q = q.eq("grupo_id", grupo_id);
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}
export async function listarSubgruposInsumoDaConta(fazenda_id_fallback?: string | null, grupo_id?: string): Promise<SubgrupoInsumo[]> {
  return cached(`subgruposInsumo:${fazenda_id_fallback ?? ""}:${grupo_id ?? ""}`, async () => {
    const ids = await resolverFazendaIdsDaConta(fazenda_id_fallback);
    if (!ids.length) return [];
    let q = supabase.from("subgrupos_insumos").select("*").in("fazenda_id", ids).order("nome");
    if (grupo_id) q = q.eq("grupo_id", grupo_id);
    const { data, error } = await q;
    if (error) throw error;
    return data ?? [];
  });
}
export async function criarSubgrupoInsumo(s: Omit<SubgrupoInsumo, "id" | "created_at">): Promise<SubgrupoInsumo> {
  const { data, error } = await supabase.from("subgrupos_insumos").insert(s).select().single();
  if (error) throw error;
  invalidateCache("subgruposInsumo");
  return data;
}
export async function atualizarSubgrupoInsumo(id: string, s: Partial<SubgrupoInsumo>): Promise<void> {
  const { error } = await supabase.from("subgrupos_insumos").update(s).eq("id", id);
  if (error) throw error;
  invalidateCache("subgruposInsumo");
}
export async function excluirSubgrupoInsumo(id: string): Promise<void> {
  const { error } = await supabase.from("subgrupos_insumos").delete().eq("id", id);
  if (error) throw error;
  invalidateCache("subgruposInsumo");
}

// Seed — popula grupos e subgrupos padrão para produção agrícola (MT: soja, milho, algodão)
export async function seederGruposInsumo(fazenda_id: string): Promise<{ grupos: number; subgrupos: number }> {
  const GRUPOS: { nome: string; cor: string; subs: string[] }[] = [
    {
      nome: "Sementes",
      cor:  "#16A34A",
      subs: ["Soja", "Milho 1ª Safra", "Milho 2ª Safra (Safrinha)", "Algodão", "Sorgo", "Trigo / Triticale", "Braquiária / Pastagem", "Outras Culturas"],
    },
    {
      nome: "Fertilizantes",
      cor:  "#C9921B",
      subs: ["Macronutrientes — NPK Granel", "Macronutrientes — NPK Fórmula", "Nitrogênio (Ureia / Amônia)", "Fósforo (MAP / DAP / SSP)", "Potássio (KCl)", "Micronutrientes", "Calcário / Calcário Dolomítico", "Gesso Agrícola", "Organomineral", "Fertilizante Foliar", "Bioestimulante"],
    },
    {
      nome: "Defensivos",
      cor:  "#E24B4A",
      subs: ["Herbicida Pré-Emergente", "Herbicida Pós-Emergente", "Dessecante", "Fungicida Foliar", "Fungicida Tratamento de Sementes", "Inseticida Foliar", "Inseticida Tratamento de Sementes", "Acaricida", "Nematicida", "Regulador de Crescimento", "Adjuvante / Espalhante / Óleo"],
    },
    {
      nome: "Inoculantes",
      cor:  "#378ADD",
      subs: ["Inoculante Soja (Bradyrhizobium)", "Inoculante Milho", "Co-inoculante (Azospirillum)", "Bioestimulante Radicular", "Turfoso / Líquido / Gelado"],
    },
    {
      nome: "Produtos Agrícolas",
      cor:  "#1A4870",
      subs: ["Soja em Grão", "Milho em Grão", "Algodão — Pluma", "Algodão — Caroço", "Sorgo em Grão", "Farelo / Subproduto"],
    },
    {
      nome: "Combustíveis e Lubrificantes",
      cor:  "#555555",
      subs: ["Diesel S-10", "Diesel S-500", "Arla 32 (AdBlue)", "Gasolina", "Etanol", "Óleo de Motor", "Óleo Hidráulico", "Óleo de Transmissão / Câmbio", "Graxa", "Filtros (Ar / Óleo / Combustível / Hidráulico)"],
    },
    {
      nome: "Peças e Manutenção",
      cor:  "#374151",
      subs: ["Peças Originais — Colheitadeira", "Peças Originais — Trator", "Peças Originais — Plantadeira", "Peças Originais — Pulverizador", "Pneus e Câmaras", "Correias e Correntes", "Rolamentos e Buchas", "Material Elétrico / Eletrônico", "Serviço de Manutenção Terceirizado"],
    },
    {
      nome: "EPI e Segurança",
      cor:  "#6B21A8",
      subs: ["EPI — Proteção Individual", "Roupa de Proteção Química", "Máscaras e Respiradores", "Botas e Luvas", "Material de Higiene e Limpeza", "Equipamento de Emergência"],
    },
  ];

  let totalGrupos = 0;
  let totalSubgrupos = 0;

  for (const g of GRUPOS) {
    const { data: grp, error: eg } = await supabase
      .from("grupos_insumos")
      .insert({ fazenda_id, nome: g.nome, cor: g.cor })
      .select()
      .single();
    if (eg) throw eg;
    totalGrupos++;

    for (const nome of g.subs) {
      const { error: es } = await supabase
        .from("subgrupos_insumos")
        .insert({ fazenda_id, grupo_id: grp.id, nome });
      if (es) throw es;
      totalSubgrupos++;
    }
  }

  invalidateCache("gruposInsumo");
  invalidateCache("subgruposInsumo");
  return { grupos: totalGrupos, subgrupos: totalSubgrupos };
}

// Tipos de Pessoa
export async function listarTiposPessoa(fazenda_id: string): Promise<TipoPessoa[]> {
  const { data, error } = await supabase.from("tipos_pessoa").select("*").eq("fazenda_id", fazenda_id).order("nome");
  if (error) throw error;
  return data ?? [];
}
export async function listarTiposPessoaDaConta(fazenda_id_fallback?: string | null): Promise<TipoPessoa[]> {
  return cached(`tiposPessoa:${fazenda_id_fallback ?? ""}`, async () => {
    const ids = await resolverFazendaIdsDaConta(fazenda_id_fallback);
    if (!ids.length) return [];
    const { data, error } = await supabase.from("tipos_pessoa").select("*").in("fazenda_id", ids).order("nome");
    if (error) throw error;
    return data ?? [];
  });
}
export async function criarTipoPessoa(t: Omit<TipoPessoa, "id" | "created_at">): Promise<TipoPessoa> {
  const { data, error } = await supabase.from("tipos_pessoa").insert(t).select().single();
  if (error) throw error;
  invalidateCache("tiposPessoa");
  return data;
}
export async function atualizarTipoPessoa(id: string, t: Partial<TipoPessoa>): Promise<void> {
  const { error } = await supabase.from("tipos_pessoa").update(t).eq("id", id);
  if (error) throw error;
  invalidateCache("tiposPessoa");
}
export async function excluirTipoPessoa(id: string): Promise<void> {
  const { error } = await supabase.from("tipos_pessoa").delete().eq("id", id);
  if (error) throw error;
  invalidateCache("tiposPessoa");
}

// Centros de Custo (tabela de dados mestres — diferente de centros_custo_contrato)
export async function listarCentrosCustoGeral(fazenda_id: string): Promise<CentroCusto[]> {
  const { data, error } = await supabase.from("centros_custo").select("*").eq("fazenda_id", fazenda_id).order("codigo");
  if (error) throw error;
  return data ?? [];
}
export async function listarCentrosCustoGeralDaConta(fazenda_id_fallback?: string | null): Promise<CentroCusto[]> {
  return cached(`centrosCusto:${fazenda_id_fallback ?? ""}`, async () => {
    const ids = await resolverFazendaIdsDaConta(fazenda_id_fallback);
    if (!ids.length) return [];
    const { data, error } = await supabase.from("centros_custo").select("*").in("fazenda_id", ids).order("codigo");
    if (error) throw error;
    return data ?? [];
  });
}
export async function criarCentroCusto(c: Omit<CentroCusto, "id" | "created_at">): Promise<CentroCusto> {
  const { data, error } = await supabase.from("centros_custo").insert(c).select().single();
  if (error) throw error;
  invalidateCache("centrosCusto");
  return data;
}
export async function atualizarCentroCusto(id: string, c: Partial<CentroCusto>): Promise<void> {
  const { error } = await supabase.from("centros_custo").update(c).eq("id", id);
  if (error) throw error;
  invalidateCache("centrosCusto");
}
export async function excluirCentroCusto(id: string): Promise<void> {
  const { error } = await supabase.from("centros_custo").delete().eq("id", id);
  if (error) throw error;
  invalidateCache("centrosCusto");
}

// Categorias de Lançamento
export async function listarCategoriasLancamento(fazenda_id: string): Promise<CategoriaLancamento[]> {
  const { data, error } = await supabase.from("categorias_lancamento").select("*").eq("fazenda_id", fazenda_id).order("nome");
  if (error) throw error;
  return data ?? [];
}
export async function criarCategoriaLancamento(c: Omit<CategoriaLancamento, "id" | "created_at">): Promise<CategoriaLancamento> {
  const { data, error } = await supabase.from("categorias_lancamento").insert(c).select().single();
  if (error) throw error;
  return data;
}
export async function atualizarCategoriaLancamento(id: string, c: Partial<CategoriaLancamento>): Promise<void> {
  const { error } = await supabase.from("categorias_lancamento").update(c).eq("id", id);
  if (error) throw error;
}
export async function excluirCategoriaLancamento(id: string): Promise<void> {
  const { error } = await supabase.from("categorias_lancamento").delete().eq("id", id);
  if (error) throw error;
}

// ————————————————————————————————————————
// ARRENDAMENTOS
// ————————————————————————————————————————

export async function listarArrendamentos(fazenda_id: string): Promise<(Arrendamento & { _mats?: { id: string; numero: string; area_ha?: number; cartorio?: string }[] })[]> {
  const { data, error } = await supabase.from("arrendamentos").select("*").eq("fazenda_id", fazenda_id).order("created_at");
  if (error) throw error;
  const arrs = data ?? [];
  if (arrs.length === 0) return arrs;
  // Carrega matrículas de todos os arrendamentos em paralelo (fix: mats nunca eram carregadas ao reabrir modal)
  const ids = arrs.map((a: Arrendamento) => a.id);
  const { data: matsData } = await supabase.from("arrendamento_matriculas").select("*").in("arrendamento_id", ids);
  const matsByArr: Record<string, { id: string; numero: string; area_ha?: number; cartorio?: string }[]> = {};
  for (const m of matsData ?? []) {
    const row = m as { arrendamento_id: string; id: string; numero: string; area_ha?: number; cartorio?: string };
    if (!matsByArr[row.arrendamento_id]) matsByArr[row.arrendamento_id] = [];
    matsByArr[row.arrendamento_id].push({ id: row.id, numero: row.numero, area_ha: row.area_ha, cartorio: row.cartorio });
  }
  return arrs.map((a: Arrendamento) => ({ ...a, _mats: matsByArr[a.id] ?? [] }));
}

export async function criarArrendamento(a: Omit<Arrendamento, "id" | "created_at">): Promise<Arrendamento> {
  const { data, error } = await supabase.from("arrendamentos").insert(a).select().single();
  if (error) throw error;
  return data;
}

export async function atualizarArrendamento(id: string, a: Partial<Arrendamento>): Promise<void> {
  const { error } = await supabase.from("arrendamentos").update(a).eq("id", id);
  if (error) throw error;
}

export async function excluirArrendamento(id: string): Promise<void> {
  const { error } = await supabase.from("arrendamentos").delete().eq("id", id);
  if (error) throw error;
}

// ————————————————————————————————————————
// ARRENDAMENTO — MATRÍCULAS
// ————————————————————————————————————————

export async function listarArrendamentoMatriculas(arrendamento_id: string): Promise<ArrendamentoMatricula[]> {
  const { data, error } = await supabase.from("arrendamento_matriculas").select("*").eq("arrendamento_id", arrendamento_id).order("created_at");
  if (error) throw error;
  return data ?? [];
}

export async function criarArrendamentoMatricula(m: Omit<ArrendamentoMatricula, "id" | "created_at">): Promise<ArrendamentoMatricula> {
  const { data, error } = await supabase.from("arrendamento_matriculas").insert(m).select().single();
  if (error) throw error;
  return data;
}

export async function excluirArrendamentoMatricula(id: string): Promise<void> {
  const { error } = await supabase.from("arrendamento_matriculas").delete().eq("id", id);
  if (error) throw error;
}

/** Salva a lista completa de arrendamentos+matrículas de uma fazenda (upsert/delete). */
export async function salvarArrendamentos(
  fazenda_id: string,
  lista: Array<{
    id?: string;
    proprietario_id?: string;
    proprietario_nome?: string;
    area_ha: number;
    forma_pagamento: "sc_soja" | "sc_milho" | "sc_soja_milho" | "brl";
    sc_ha?: number;
    sc_milho_ha?: number;
    valor_brl?: number;
    ano_safra_id?: string;
    inicio?: string;
    vencimento?: string;
    renovacao_auto?: boolean;
    observacao?: string;
    produtor_id?: string;
    produtor_id_2?: string;
    ie_id?: string;
    mats: Array<{ id?: string; numero: string; area_ha?: number; cartorio?: string }>;
  }>
): Promise<void> {
  // Busca IDs existentes no banco
  const existentes = await listarArrendamentos(fazenda_id);
  const idsNovos = new Set(lista.filter(a => a.id).map(a => a.id as string));
  // Exclui os que foram removidos
  for (const ex of existentes) {
    if (!idsNovos.has(ex.id)) await excluirArrendamento(ex.id);
  }
  // Cria / atualiza cada arrendamento
  for (const a of lista) {
    const payload = {
      fazenda_id,
      proprietario_id: a.proprietario_id || undefined,
      proprietario_nome: a.proprietario_nome || undefined,
      area_ha: a.area_ha,
      forma_pagamento: a.forma_pagamento,
      sc_ha: a.sc_ha ?? undefined,
      sc_milho_ha: a.sc_milho_ha ?? undefined,
      valor_brl: a.valor_brl ?? undefined,
      ano_safra_id: a.ano_safra_id || undefined,
      inicio: a.inicio || undefined,
      vencimento: a.vencimento || undefined,
      renovacao_auto: a.renovacao_auto ?? false,
      observacao: a.observacao || undefined,
      produtor_id: a.produtor_id || undefined,
      produtor_id_2: a.produtor_id_2 || undefined,
      ie_id: a.ie_id || undefined,
    };
    let arrId = a.id;
    if (arrId) {
      await atualizarArrendamento(arrId, payload);
    } else {
      const criado = await criarArrendamento(payload);
      arrId = criado.id;
    }
    // Matrículas do arrendamento: delete all + recreate (simples para CRUD inline)
    const { error: delErr } = await supabase.from("arrendamento_matriculas").delete().eq("arrendamento_id", arrId);
    if (delErr) throw delErr;
    for (const m of a.mats) {
      if (m.numero.trim()) {
        await criarArrendamentoMatricula({ arrendamento_id: arrId!, fazenda_id, numero: m.numero.trim(), area_ha: m.area_ha ?? undefined, cartorio: m.cartorio || undefined });
      }
    }
  }
}

// ————————————————————————————————————————
// PEDIDOS DE COMPRA
// ————————————————————————————————————————

export async function listarPedidosCompra(fazenda_id: string): Promise<PedidoCompra[]> {
  const { data, error } = await supabase.from("pedidos_compra").select("*").eq("fazenda_id", fazenda_id).order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function criarPedidoCompra(p: Omit<PedidoCompra, "id" | "created_at" | "numero">): Promise<PedidoCompra> {
  const { data, error } = await supabase.from("pedidos_compra").insert(p).select().single();
  if (error) throw error;
  return data;
}

export async function atualizarPedidoCompra(id: string, p: Partial<PedidoCompra>): Promise<void> {
  const { error } = await supabase.from("pedidos_compra").update(p).eq("id", id);
  if (error) throw error;
}

export async function excluirPedidoCompra(id: string): Promise<void> {
  await falharSeErro(supabase.from("pedidos_compra_itens").delete().eq("pedido_id", id), "excluir pedidos_compra_itens");
  await falharSeErro(supabase.from("pedidos_compra_entregas").delete().eq("pedido_id", id), "excluir pedidos_compra_entregas");
  const { error } = await supabase.from("pedidos_compra").delete().eq("id", id);
  if (error) throw error;
}

export async function listarPedidoCompraItens(pedido_id: string): Promise<PedidoCompraItem[]> {
  const { data, error } = await supabase.from("pedidos_compra_itens").select("*").eq("pedido_id", pedido_id).order("created_at");
  if (error) throw error;
  return data ?? [];
}

// Achado real 23/09/2026: apagar tudo e reinserir gerava um `id` NOVO pra cada item TODA VEZ
// que o pedido era salvo, mesmo sem mudar nada na linha — qualquer vínculo externo capturado
// antes desse resave (ex.: NF de compra associada a um item específico via `pedido_item_id`)
// ficava apontando pra um id que não existia mais, e o Salvar da NF quebrava com
// "violates foreign key constraint nf_entrada_itens_pedido_item_id_fkey". Corrigido: agora só
// insere os itens novos (sem id) e atualiza os existentes (com id) no lugar — o id de um item
// que já existia antes do resave continua o mesmo depois. Itens removidos pelo usuário (id
// antigo que não está mais na lista nova) são apagados só esses, não o pedido inteiro.
export async function salvarPedidoCompraItens(
  pedido_id: string,
  fazenda_id: string,
  itens: (Omit<PedidoCompraItem, "id" | "created_at" | "valor_total"> & { id?: string })[],
): Promise<void> {
  const { data: existentes } = await supabase.from("pedidos_compra_itens").select("id").eq("pedido_id", pedido_id);
  const idsExistentes = new Set((existentes ?? []).map(r => r.id as string));
  const idsMantidos = new Set(itens.filter(i => i.id).map(i => i.id as string));
  const idsRemover = [...idsExistentes].filter(id => !idsMantidos.has(id));

  if (idsRemover.length > 0) {
    await falharSeErro(supabase.from("pedidos_compra_itens").delete().in("id", idsRemover), "excluir pedidos_compra_itens");
  }

  const novos = itens.filter(i => !i.id).map(({ id: _id, ...i }) => ({ ...i, pedido_id, fazenda_id }));
  if (novos.length > 0) {
    const { error } = await supabase.from("pedidos_compra_itens").insert(novos);
    if (error) throw error;
  }

  const atualizar = itens.filter(i => i.id);
  for (const i of atualizar) {
    const { id, ...patch } = i;
    const { error } = await supabase.from("pedidos_compra_itens").update({ ...patch, pedido_id, fazenda_id }).eq("id", id as string);
    if (error) throw error;
  }
}

export async function atualizarPedidoCompraItem(id: string, patch: Partial<PedidoCompraItem>): Promise<void> {
  const { error } = await supabase.from("pedidos_compra_itens").update(patch).eq("id", id);
  if (error) throw error;
}

export async function listarPedidoCompraEntregas(pedido_id: string): Promise<PedidoCompraEntrega[]> {
  const { data, error } = await supabase.from("pedidos_compra_entregas").select("*").eq("pedido_id", pedido_id).order("data_entrega");
  if (error) throw error;
  return data ?? [];
}

// Recalcula o status do pedido a partir do saldo atual de todos os itens —
// usado tanto ao registrar quanto ao editar/excluir uma entrega (pode andar
// para frente, entregue↔parcial, ou voltar a "aprovado" se tudo for desfeito).
async function recalcularStatusPedidoCompra(pedido_id: string): Promise<void> {
  const itens = await listarPedidoCompraItens(pedido_id);
  if (!itens.length) return;
  const { count: nfsProcessadas } = await supabase.from("nf_entradas").select("id", { count: "exact", head: true })
    .eq("pedido_compra_id", pedido_id).eq("status", "processada");
  const novoStatus = statusPorEntrega(itens, new Map(itens.map(it => [it.id, it.qtd_entregue ?? 0])), (nfsProcessadas ?? 0) > 0);
  await atualizarPedidoCompra(pedido_id, { status: novoStatus });
}

// Encerramento de pedido com divergência pequena (peso de carga, casas
// decimais) — não existia nenhuma rotina pra isso antes: um pedido com
// resíduo de saldo por causa de arredondamento ficava travado em
// "Parcialmente Entregue" pra sempre, sem forma de fechar. Cancela o saldo
// residual escolhido por item (soma em cima do que já estava cancelado —
// nunca sobrescreve) e registra o motivo em pedidos_compra.observacao com
// carimbo de data. Só atua em pedido já "parcialmente_entregue" — não serve
// pra cancelar um pedido do zero (isso já existe: status "Cancelado").
export async function encerrarPedidoCompra(
  pedido_id: string,
  ajustes: { item_id: string; qtd_cancelar: number }[],
  observacao: string,
): Promise<void> {
  const { data: ped } = await supabase.from("pedidos_compra").select("status, observacao").eq("id", pedido_id).maybeSingle();
  if (ped?.status !== "parcialmente_entregue") {
    throw new Error("Encerramento só se aplica a pedidos 'Parcialmente Entregue'.");
  }

  const itensAtuais = await listarPedidoCompraItens(pedido_id);
  const itemById = new Map(itensAtuais.map(i => [i.id, i]));

  for (const aj of ajustes) {
    if (aj.qtd_cancelar <= 0) continue;
    const item = itemById.get(aj.item_id);
    if (!item) continue;
    const novaCancelada = (item.qtd_cancelada ?? 0) + aj.qtd_cancelar;
    await atualizarPedidoCompraItem(aj.item_id, { qtd_cancelada: novaCancelada });
  }

  const carimbo = new Date().toLocaleDateString("pt-BR");
  const nota = `[Encerramento ${carimbo}] ${observacao.trim()}`;
  const observacaoFinal = ped?.observacao ? `${ped.observacao}\n${nota}` : nota;
  await atualizarPedidoCompra(pedido_id, { observacao: observacaoFinal });

  await recalcularStatusPedidoCompra(pedido_id);
}

// Aloca a quantidade entregue de itens de NF entre as linhas de um pedido —
// puro, sem I/O, pra poder ser reaproveitado nas duas rotas service_role que
// fazem a mesma limpeza de NF (estornar-nf, excluir-nf), além daqui.
//
// Achado real: pedido pode ter o mesmo produto em mais de uma linha
// (embalagens ou valor fiscal por unidade diferentes — ex: "FOX SUPRA" 760L
// numa linha e 560L noutra). Calcular a entrega só por insumo_id (somar tudo
// que chegou daquele produto e aplicar o MESMO total em cada linha) fazia
// uma linha aparecer com mais de 100% entregue enquanto a outra, que não
// recebeu nada de verdade, aparecia com o mesmo número.
//
// Prioriza o vínculo exato (nf_entrada_itens.pedido_item_id, escolhido na
// tela de Associação de Produtos quando há ambiguidade) — só cai no
// fallback por insumo_id pra itens sem esse vínculo (NFs de antes dessa
// coluna existir, ou pedidos sem ambiguidade onde o vínculo nunca foi
// necessário). O fallback preenche as linhas em ordem (a mais antiga
// primeiro) até completar a quantidade pedida de cada uma; sobra além da
// capacidade de todas as linhas vai pra última, pra nunca "sumir" valor
// que a NF realmente informou.
export { alocarEntregaPorLinha, linhasSemConversao };

// Pedido "fiscal" (vinculado a NF de Produtos, em vez de entrega manual) nunca
// passa por registrarEntrega — a quantidade entregue vem das NFs de entrada
// processadas vinculadas ao pedido. O modal "NFs Vinculadas" já calculava isso
// ao vivo (somando por insumo_id) só pra exibir na tela, mas nunca persistia
// em pedidos_compra_itens.qtd_entregue — então recalcularStatusPedidoCompra()
// nunca via entrega nenhuma e o pedido ficava travado em "aprovado" pra
// sempre, mesmo 100% recebido. Chamado após processar/estornar/excluir uma NF
// vinculada a um pedido. Sempre recalcula do zero (nunca soma incremental) —
// reprocessar a mesma NF ou linkar uma NF nova nunca deve contar em dobro.
export async function recalcularEntregaPedidoFiscal(pedido_id: string | null | undefined, opts?: { perdeuNf?: boolean }): Promise<void> {
  if (!pedido_id) return;
  // O título do pedido no fluxo de caixa vale só o saldo ainda não coberto por NF processada
  await ajustarSaldoPedidoNoFC(supabase, pedido_id, ptaxDoDiaQualquerLado).catch(e => console.error("[saldo-pedido]", e));
  // Achado real 01/10/2026: o gate era a flag `pedido.fiscal` — pedidos com NF de verdade vinculada ficavam presos em
  // "aprovado". O sinal confiável é ter NF vinculada; pedido manual nunca tem, e não é pisado (ver lib/compras/
  // recalcular-entrega-pedido.ts, que também cobre a NF que acabou de sair do pedido — perdeuNf, caso de 04/12/2026).
  await recalcularEntregaPedido(supabase, pedido_id, opts).catch(e => console.error("[entrega-pedido]", e));
}

// Depois de salvar o pedido: o status vem das entregas (NFs processadas ou entregas manuais), nunca do formulário.
// Achado real 28/10/2026: editar e salvar um pedido já 100% entregue gravava "Aprovado" por cima (pedido 46316).
export async function reavaliarStatusPedidoCompra(pedido_id: string): Promise<void> {
  const { data: ped } = await supabase.from("pedidos_compra").select("status").eq("id", pedido_id).maybeSingle();
  if (!ped || ped.status === "rascunho" || ped.status === "cancelado") return;
  const { count } = await supabase.from("nf_entradas").select("id", { count: "exact", head: true }).eq("pedido_compra_id", pedido_id);
  if ((count ?? 0) > 0) await recalcularEntregaPedidoFiscal(pedido_id);
  else await recalcularStatusPedidoCompra(pedido_id);
}

export async function registrarEntrega(e: Omit<PedidoCompraEntrega, "id" | "created_at">): Promise<PedidoCompraEntrega> {
  let item: { quantidade: number; qtd_entregue: number | null; qtd_cancelada: number | null; nome_item: string } | null = null;
  if (e.item_id) {
    const { data } = await supabase.from("pedidos_compra_itens")
      .select("quantidade, qtd_entregue, qtd_cancelada, nome_item").eq("id", e.item_id).single();
    item = data;
    if (item) {
      const saldo = item.quantidade - (item.qtd_cancelada ?? 0) - (item.qtd_entregue ?? 0);
      if (e.quantidade_entregue > saldo + 0.001) {
        throw new Error(`Quantidade entregue (${e.quantidade_entregue.toLocaleString("pt-BR")}) excede o saldo disponível de "${item.nome_item}" (${saldo.toLocaleString("pt-BR")}). Corrija o valor antes de confirmar.`);
      }
    }
  }
  const { data, error } = await supabase.from("pedidos_compra_entregas").insert(e).select().single();
  if (error) throw error;
  // Atualiza qtd_entregue no item
  if (e.item_id && item) {
    const novaQtd = (item.qtd_entregue ?? 0) + e.quantidade_entregue;
    await supabase.from("pedidos_compra_itens").update({ qtd_entregue: novaQtd }).eq("id", e.item_id);
  }
  await recalcularStatusPedidoCompra(e.pedido_id);
  return data;
}

// Corrige uma entrega já registrada (ex: erro de digitação) sem precisar excluir e recriar.
export async function editarEntrega(id: string, novaQuantidade: number): Promise<void> {
  const { data: entrega, error: e1 } = await supabase.from("pedidos_compra_entregas")
    .select("pedido_id, item_id, quantidade_entregue").eq("id", id).single();
  if (e1) throw e1;
  if (entrega.item_id) {
    const { data: item, error: e2 } = await supabase.from("pedidos_compra_itens")
      .select("quantidade, qtd_entregue, qtd_cancelada, nome_item").eq("id", entrega.item_id).single();
    if (e2) throw e2;
    if (item) {
      // Saldo disponível sem contar esta entrega (que está prestes a ser substituída)
      const qtdSemEstaEntrega = (item.qtd_entregue ?? 0) - entrega.quantidade_entregue;
      const saldo = item.quantidade - (item.qtd_cancelada ?? 0) - qtdSemEstaEntrega;
      if (novaQuantidade > saldo + 0.001) {
        throw new Error(`Quantidade entregue (${novaQuantidade.toLocaleString("pt-BR")}) excede o saldo disponível de "${item.nome_item}" (${saldo.toLocaleString("pt-BR")}). Corrija o valor antes de salvar.`);
      }
      await supabase.from("pedidos_compra_itens").update({ qtd_entregue: qtdSemEstaEntrega + novaQuantidade }).eq("id", entrega.item_id);
    }
  }
  const { error: e3 } = await supabase.from("pedidos_compra_entregas").update({ quantidade_entregue: novaQuantidade }).eq("id", id);
  if (e3) throw e3;
  await recalcularStatusPedidoCompra(entrega.pedido_id);
}

// Remove uma entrega registrada por engano, devolvendo a quantidade ao saldo do item.
export async function excluirEntrega(id: string): Promise<void> {
  const { data: entrega, error: e1 } = await supabase.from("pedidos_compra_entregas")
    .select("pedido_id, item_id, quantidade_entregue").eq("id", id).single();
  if (e1) throw e1;
  const { error: e2 } = await supabase.from("pedidos_compra_entregas").delete().eq("id", id);
  if (e2) throw e2;
  if (entrega.item_id) {
    const { data: item } = await supabase.from("pedidos_compra_itens").select("qtd_entregue").eq("id", entrega.item_id).single();
    if (item) {
      const novaQtd = Math.max(0, (item.qtd_entregue ?? 0) - entrega.quantidade_entregue);
      await supabase.from("pedidos_compra_itens").update({ qtd_entregue: novaQtd }).eq("id", entrega.item_id);
    }
  }
  await recalcularStatusPedidoCompra(entrega.pedido_id);
}

// ————————————————————————————————————————
// REGRAS DE RATEIO
// ————————————————————————————————————————

export async function listarRegrasRateio(fazenda_id: string): Promise<RateioRegra[]> {
  const { data: regras, error } = await supabase
    .from("regras_rateio").select("*").eq("fazenda_id", fazenda_id).order("nome");
  if (error) throw error;
  if (!regras || regras.length === 0) return [];
  const ids = regras.map(r => r.id);
  const { data: linhas } = await supabase
    .from("regras_rateio_linhas").select("*").in("regra_id", ids).order("ordem");
  return regras.map(r => ({
    ...r,
    linhas: (linhas ?? []).filter(l => l.regra_id === r.id),
  }));
}

export async function listarRegrasRateioTodasFazendas(fazenda_ids: string[]): Promise<RateioRegra[]> {
  if (!fazenda_ids.length) return [];
  const { data: regras, error } = await supabase
    .from("regras_rateio").select("*").in("fazenda_id", fazenda_ids).order("nome");
  if (error) throw error;
  if (!regras || regras.length === 0) return [];
  const ids = regras.map(r => r.id);
  const { data: linhas } = await supabase
    .from("regras_rateio_linhas").select("*").in("regra_id", ids).order("ordem");
  return regras.map(r => ({
    ...r,
    linhas: (linhas ?? []).filter(l => l.regra_id === r.id),
  }));
}

export async function criarRateioRegra(
  r: Omit<RateioRegra, "id" | "created_at" | "linhas">,
  linhas: Omit<RateioRegraLinha, "id" | "regra_id" | "created_at">[],
): Promise<RateioRegra> {
  const { linhas: _l, ...payload } = r as RateioRegra;
  void _l;
  const { data, error } = await supabase.from("regras_rateio").insert(payload).select().single();
  if (error) throw error;
  if (linhas.length > 0) {
    const rows = linhas.map((l, i) => ({ ...l, regra_id: data.id, ordem: i }));
    const { error: le } = await supabase.from("regras_rateio_linhas").insert(rows);
    if (le) throw le;
  }
  return data;
}

export async function atualizarRateioRegra(
  id: string,
  r: Partial<Omit<RateioRegra, "linhas">>,
  linhas?: Omit<RateioRegraLinha, "id" | "regra_id" | "created_at">[],
): Promise<void> {
  const { error } = await supabase.from("regras_rateio").update(r).eq("id", id);
  if (error) throw error;
  if (linhas !== undefined) {
    await falharSeErro(supabase.from("regras_rateio_linhas").delete().eq("regra_id", id), "excluir regras_rateio_linhas");
    if (linhas.length > 0) {
      const rows = linhas.map((l, i) => ({ ...l, regra_id: id, ordem: i }));
      const { error: le } = await supabase.from("regras_rateio_linhas").insert(rows);
      if (le) throw le;
    }
  }
}

export async function excluirRateioRegra(id: string): Promise<void> {
  // linhas são deletadas em cascata pelo ON DELETE CASCADE
  const { error } = await supabase.from("regras_rateio").delete().eq("id", id);
  if (error) throw error;
}

// ── Rateio Global (inter-fazendas) ────────────────────────────

type FazendaPayload = {
  fazenda_id: string;
  percentual: number;
  ciclos: { ciclo_id: string; percentual: number; descricao?: string }[];
};

export async function listarRegrasRateioGlobal(conta_id: string): Promise<RateioGlobal[]> {
  const { data: regras, error } = await supabase
    .from("regras_rateio_global")
    .select("*")
    .eq("conta_id", conta_id)
    .order("nome");
  if (error) throw error;
  const ids = (regras ?? []).map(r => r.id);
  if (ids.length === 0) return [];

  const { data: fazLinhas } = await supabase
    .from("rateio_global_fazendas")
    .select("*")
    .in("regra_global_id", ids)
    .order("ordem");

  const fazIds = (fazLinhas ?? []).map(f => f.id);
  const { data: cicloLinhas } = fazIds.length > 0
    ? await supabase.from("rateio_global_ciclos").select("*").in("rateio_fazenda_id", fazIds).order("ordem")
    : { data: [] as RateioGlobalCiclo[] };

  return (regras ?? []).map(r => ({
    ...r,
    fazendas: (fazLinhas ?? [])
      .filter(f => f.regra_global_id === r.id)
      .map(f => ({ ...f, ciclos: (cicloLinhas ?? []).filter(c => c.rateio_fazenda_id === f.id) })),
  }));
}

async function _inserirFazendasGlobal(regra_id: string, fazendas: FazendaPayload[]) {
  for (let i = 0; i < fazendas.length; i++) {
    const faz = fazendas[i];
    const { data: fazLinha, error: fe } = await supabase
      .from("rateio_global_fazendas")
      .insert({ regra_global_id: regra_id, fazenda_id: faz.fazenda_id, percentual: faz.percentual, ordem: i })
      .select().single();
    if (fe) throw fe;
    for (let j = 0; j < faz.ciclos.length; j++) {
      const { error: ce } = await supabase.from("rateio_global_ciclos").insert({
        rateio_fazenda_id: fazLinha.id,
        ciclo_id: faz.ciclos[j].ciclo_id,
        percentual: faz.ciclos[j].percentual,
        descricao: faz.ciclos[j].descricao,
        ordem: j,
      });
      if (ce) throw ce;
    }
  }
}

export async function criarRateioGlobal(
  header: Omit<RateioGlobal, "id" | "created_at" | "fazendas">,
  fazendas: FazendaPayload[],
): Promise<void> {
  const { data: regra, error } = await supabase
    .from("regras_rateio_global").insert(header).select().single();
  if (error) throw error;
  await _inserirFazendasGlobal(regra.id, fazendas);
}

export async function atualizarRateioGlobal(
  id: string,
  header: Partial<Omit<RateioGlobal, "id" | "created_at" | "fazendas">>,
  fazendas?: FazendaPayload[],
): Promise<void> {
  const { error } = await supabase.from("regras_rateio_global").update(header).eq("id", id);
  if (error) throw error;
  if (fazendas) {
    await falharSeErro(supabase.from("rateio_global_fazendas").delete().eq("regra_global_id", id), "excluir rateio_global_fazendas");
    await _inserirFazendasGlobal(id, fazendas);
  }
}

export async function excluirRateioGlobal(id: string): Promise<void> {
  const { error } = await supabase.from("regras_rateio_global").delete().eq("id", id);
  if (error) throw error;
}

// ————————————————————————————————————————
// REGRAS DE CLASSIFICAÇÃO AUTOMÁTICA
// ————————————————————————————————————————

export async function listarRegrasClassificacao(fazenda_id: string | string[]): Promise<RegraClassificacao[]> {
  const { data, error } = await supabase
    .from("regras_classificacao")
    .select("*")
    .in("fazenda_id", Array.isArray(fazenda_id) ? fazenda_id : [fazenda_id])
    .order("prioridade", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function criarRegraClassificacao(r: Omit<RegraClassificacao, "id" | "created_at">): Promise<RegraClassificacao> {
  const { data, error } = await supabase.from("regras_classificacao").insert(r).select().single();
  if (error) throw error;
  return data;
}

export async function atualizarRegraClassificacao(id: string, r: Partial<RegraClassificacao>): Promise<void> {
  const { error } = await supabase.from("regras_classificacao").update(r).eq("id", id);
  if (error) throw error;
}

export async function excluirRegraClassificacao(id: string): Promise<void> {
  const { error } = await supabase.from("regras_classificacao").delete().eq("id", id);
  if (error) throw error;
}

/**
 * Dado um conjunto de regras ativas, o CNPJ do emitente e os dados de um item,
 * retorna a primeira regra que bate (ordenadas por prioridade DESC).
 * Todos os critérios preenchidos na regra devem bater (AND).
 */
export function aplicarRegraClassificacao(
  regras: RegraClassificacao[],
  emitenteCnpj: string,
  emitenteNome: string,
  itemNcm: string,
  itemCfop: string,
  itemDescricao: string,
): RegraClassificacao | null {
  const cnpjNorm = emitenteCnpj.replace(/\D/g, "");
  const nomeUp   = emitenteNome.toUpperCase();
  const descUp   = itemDescricao.toUpperCase();

  for (const r of regras) {
    if (!r.ativo) continue;
    let bate = true;
    if (r.fornecedor_cnpj) {
      if (r.fornecedor_cnpj.replace(/\D/g, "") !== cnpjNorm) { bate = false; }
    }
    if (bate && r.fornecedor_nome_contem) {
      if (!nomeUp.includes(r.fornecedor_nome_contem.toUpperCase())) { bate = false; }
    }
    if (bate && r.ncm) {
      if (!itemNcm.startsWith(r.ncm)) { bate = false; }
    }
    if (bate && r.cfop) {
      if (!itemCfop.startsWith(r.cfop)) { bate = false; }
    }
    if (bate && r.descricao_contem) {
      if (!descUp.includes(r.descricao_contem.toUpperCase())) { bate = false; }
    }
    if (bate) return r;
  }
  return null;
}

// ————————————————————————————————————————
// OPERAÇÕES DE COMPRA (simples — campo operação nos pedidos de compra)
// ————————————————————————————————————————

export async function listarOperacoesCompra(fazenda_id: string): Promise<OperacaoCompra[]> {
  const { data, error } = await supabase.from("operacoes_compra").select("*").eq("fazenda_id", fazenda_id).order("nome");
  if (error) throw error;
  return data ?? [];
}
export async function criarOperacaoCompra(o: Omit<OperacaoCompra, "id" | "created_at">): Promise<OperacaoCompra> {
  const { data, error } = await supabase.from("operacoes_compra").insert(o).select().single();
  if (error) throw error;
  return data;
}
export async function atualizarOperacaoCompra(id: string, o: Partial<OperacaoCompra>): Promise<void> {
  const { error } = await supabase.from("operacoes_compra").update(o).eq("id", id);
  if (error) throw error;
}
export async function excluirOperacaoCompra(id: string): Promise<void> {
  const { error } = await supabase.from("operacoes_compra").delete().eq("id", id);
  if (error) throw error;
}

/**
 * Sincroniza Operações de Compra a partir das Operações Gerenciais.
 * Regras de elegibilidade:
 *   - tipo === "despesa" (compras são sempre saídas de caixa)
 *   - permite_notas_fiscais === true  →  aparece em NF de entrada
 *   - permite_cp_cr === true          →  aparece em Contas a Pagar / Pedidos
 *   - !inativo
 *   - exclui grupos (classificação sem ponto OU sem nenhuma flag de tela ativa)
 *
 * Mapeamento de tipo:
 *   permite_notas_fiscais && permite_cp_cr  →  "ambos"
 *   apenas permite_notas_fiscais            →  "nf"
 *   apenas permite_cp_cr                   →  "pedido"
 *
 * Substitui todas as operações de compra existentes da fazenda.
 */
export async function sincronizarOperacoesCompra(fazenda_id: string): Promise<{ inseridos: number }> {
  // 1. Busca gerenciais elegíveis
  const { data: gers, error: errG } = await supabase
    .from("operacoes_gerenciais")
    .select("*")
    .eq("fazenda_id", fazenda_id)
    .eq("tipo", "despesa")
    .eq("inativo", false)
    .or("permite_notas_fiscais.eq.true,permite_cp_cr.eq.true");
  if (errG) throw new Error(errG.message);

  // Filtra grupos puros (sem nenhuma flag de tela)
  const elegíveis = (gers ?? []).filter(g =>
    g.permite_notas_fiscais || g.permite_cp_cr
  );

  // 2. Limpa existentes
  const { error: errD } = await supabase
    .from("operacoes_compra")
    .delete()
    .eq("fazenda_id", fazenda_id);
  if (errD) throw new Error(errD.message);

  if (elegíveis.length === 0) return { inseridos: 0 };

  // 3. Monta linhas para inserção
  const rows = elegíveis.map(g => ({
    fazenda_id,
    nome: g.descricao,
    descricao: g.classificacao,   // classificação como referência (ex: "2.01.003")
    tipo: (g.permite_notas_fiscais && g.permite_cp_cr)
      ? "ambos"
      : g.permite_notas_fiscais
        ? "nf"
        : "pedido",
  }));

  // 4. Insere em bulk
  const { error: errI } = await supabase.from("operacoes_compra").insert(rows);
  if (errI) throw new Error(errI.message);

  return { inseridos: rows.length };
}

// ————————————————————————————————————————
// FORMAS DE PAGAMENTO
// ————————————————————————————————————————

export async function listarFormasPagamento(fazenda_id: string): Promise<FormaPagamento[]> {
  const { data, error } = await supabase.from("formas_pagamento").select("*").eq("fazenda_id", fazenda_id).order("nome");
  if (error) throw error;
  return data ?? [];
}
export async function listarFormasPagamentoDaConta(fazenda_id_fallback?: string | null): Promise<FormaPagamento[]> {
  return cached(`formasPagamento:${fazenda_id_fallback ?? ""}`, async () => {
    const ids = await resolverFazendaIdsDaConta(fazenda_id_fallback);
    if (!ids.length) return [];
    const { data, error } = await supabase.from("formas_pagamento").select("*").in("fazenda_id", ids).order("nome");
    if (error) throw error;
    return data ?? [];
  });
}
export async function criarFormaPagamento(f: Omit<FormaPagamento, "id" | "created_at">): Promise<FormaPagamento> {
  const { data, error } = await supabase.from("formas_pagamento").insert(f).select().single();
  if (error) throw error;
  invalidateCache("formasPagamento");
  return data;
}
export async function atualizarFormaPagamento(id: string, f: Partial<FormaPagamento>): Promise<void> {
  const { error } = await supabase.from("formas_pagamento").update(f).eq("id", id);
  if (error) throw error;
  invalidateCache("formasPagamento");
}
export async function excluirFormaPagamento(id: string): Promise<void> {
  const { error } = await supabase.from("formas_pagamento").delete().eq("id", id);
  if (error) throw error;
  invalidateCache("formasPagamento");
}

// ————————————————————————————————————————
// OPERAÇÕES GERENCIAIS / PLANO DE CONTAS
// ————————————————————————————————————————

// Resolve conta_id de uma fazenda (para filtros Option A)
async function resolverContaIdDaFazenda(fazenda_id: string | null | undefined): Promise<string | null> {
  if (!fazenda_id) return null;
  const { data } = await supabase.from("fazendas").select("conta_id").eq("id", fazenda_id).maybeSingle();
  const cid = data?.conta_id as string | null | undefined;
  return cid && !cid.startsWith("sem_conta_") ? cid : null;
}

// Filtro OR unificado: global (ambos null) + tenant + legado por fazenda
function ogOrFilter(conta_id: string | null, fazenda_id: string | string[] | null): string {
  const parts: string[] = ["and(fazenda_id.is.null,conta_id.is.null)"];
  if (conta_id)  parts.push(`conta_id.eq.${conta_id}`);
  if (fazenda_id) {
    const ids = Array.isArray(fazenda_id) ? fazenda_id : [fazenda_id];
    parts.push(...ids.map(id => `fazenda_id.eq.${id}`));
  }
  return parts.join(",");
}

// Resolve o id da Operação Gerencial pela classificação padrão (ex: "2.01.01.01.003" — Compra de Sementes),
// escopada à fazenda/conta. Usada pelos fluxos automáticos que ainda não têm seletor de OG na tela.
export async function resolverOperacaoGerencialPorClassificacao(fazenda_id: string, classificacao: string): Promise<string | undefined> {
  const conta_id = await resolverContaIdDaFazenda(fazenda_id);
  const { data } = await supabase.from("operacoes_gerenciais")
    .select("id")
    .or(ogOrFilter(conta_id, fazenda_id))
    .eq("classificacao", classificacao)
    .eq("inativo", false)
    .limit(1)
    .maybeSingle();
  return data?.id ?? undefined;
}

export async function listarOperacoesGerenciais(fazenda_id: string | string[]): Promise<OperacaoGerencial[]> {
  const idsCallerArr = Array.isArray(fazenda_id) ? fazenda_id : [fazenda_id];
  return cached(`operacoesGerenciais:list:${[...idsCallerArr].sort().join(",")}`, async () => {
    const primeiroId = Array.isArray(fazenda_id) ? fazenda_id[0] : fazenda_id;
    // Resolve a lista de fazendas da conta direto no servidor (via
    // resolverFazendaIdsDaConta / /api/fazenda/da-conta) em vez de confiar só
    // no array que o chamador passou — useAuth().fazendaIds pode vir
    // incompleto (ex: sessão raccotlo navegando pela conta de um cliente),
    // exatamente como já visto no LCDPR (contaNome). Sem isso, uma operação
    // gerencial cadastrada numa fazenda que não seja a "ativa" nunca resolvia,
    // mesmo já tendo o array (às vezes incompleto) do caller como reforço.
    const [conta_id, idsConta] = await Promise.all([
      resolverContaIdDaFazenda(primeiroId),
      resolverFazendaIdsDaConta(primeiroId),
    ]);
    const idsFiltro = [...new Set([...idsConta, ...idsCallerArr])];
    const orFilter = ogOrFilter(conta_id, idsFiltro.length ? idsFiltro : primeiroId);
    // Contas com múltiplas fazendas (catálogo global + legado por fazenda) passam
    // facilmente de 1000 linhas casando esse OR — o limite padrão do Supabase por
    // página — e a chamada sem paginação truncava silenciosamente o resultado,
    // fazendo operações gerenciais recém-criadas (que ordenam depois do corte)
    // desaparecerem para todo mundo, não só por permissão.
    const PAGE = 1000;
    let data: OperacaoGerencial[] = [];
    let from = 0;
    while (true) {
      const { data: page, error } = await supabase.from("operacoes_gerenciais")
        .select("*")
        .or(orFilter)
        .order("classificacao")
        .order("id")
        .range(from, from + PAGE - 1);
      if (error) throw error;
      data = data.concat(page ?? []);
      if (!page || page.length < PAGE) break;
      from += PAGE;
    }
    // Deduplicar por classificação: a OG do CLIENTE tem prioridade, depois cópia legada de fazenda, depois o modelo
    // global — editar a OG nas telas de configuração não pode alterar o modelo do sistema (vale para todos os clientes).
    // Cada OG leva os ids de todas as cópias (documento gravado com outra cópia continua achando a OG).
    const score = (op: OperacaoGerencial) => op.conta_id ? 2 : op.fazenda_id ? 1 : 0;
    const ordenadas = [...data].sort((a, b) => (a.classificacao ?? "").localeCompare(b.classificacao ?? "") || score(b) - score(a) || a.id.localeCompare(b.id));
    const equivalentes = new Map<string, string[]>();
    for (const op of data) { const k = op.classificacao ?? op.id; equivalentes.set(k, [...(equivalentes.get(k) ?? []), op.id]); }
    const seen = new Set<string>();
    return ordenadas.filter(op => {
      const key = op.classificacao ?? op.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).map(op => ({ ...op, ids_equivalentes: equivalentes.get(op.classificacao ?? op.id) ?? [op.id] }));
  });
}

// Retorna apenas operações folha (com gerar_financeiro=true e não grupos)
export async function listarOperacoesGerenciaisAtivas(
  fazenda_id: string,
  filtro?: { tipo?: "receita" | "despesa"; permite?: "notas_fiscais" | "cp_cr" | "tesouraria" | "estoque" }
): Promise<OperacaoGerencial[]> {
  return listarOperacoesGerenciaisAtivasDaConta(filtro, fazenda_id);
}

// Carrega operações gerenciais ativas: global + conta + TODAS as fazendas (Option A)
export async function listarOperacoesGerenciaisAtivasDaConta(
  filtro?: { tipo?: "receita" | "despesa"; permite?: "notas_fiscais" | "cp_cr" | "tesouraria" | "estoque" | DocEntrada; semDedup?: boolean },
  fazenda_id_fallback?: string | null,
): Promise<OperacaoGerencial[]> {
  return cached(`operacoesGerenciais:ativasConta:${JSON.stringify(filtro ?? {})}:${fazenda_id_fallback ?? ""}`, async () => {
    const conta_id = await resolverContaIdDaFazenda(fazenda_id_fallback);
    const ids = await resolverFazendaIdsDaConta(fazenda_id_fallback);

    // Monta filtro OR: global + conta + fazendas legadas
    const parts: string[] = ["and(fazenda_id.is.null,conta_id.is.null)"];
    if (conta_id) parts.push(`conta_id.eq.${conta_id}`);
    if (ids.length) parts.push(...ids.map(id => `fazenda_id.eq.${id}`));

    // Busca TODAS as cópias (sem filtrar tipo/tela/inativo no banco): primeiro decide qual cópia vale para o cliente,
    // depois aplica os filtros nela. Achado 30/10/2026: o cliente editou "2.02.01.05.001" para só Notas Fiscais; filtrando
    // "Contas a Pagar" antes de escolher a cópia, a do cliente saía e o modelo global antigo (com CP) aparecia no lugar.
    const orFilter = parts.join(",");
    const PAGE = 1000;
    let data: OperacaoGerencial[] = [];
    let from = 0;
    while (true) {
      const { data: page, error } = await supabase.from("operacoes_gerenciais").select("*")
        .or(orFilter)
        .order("classificacao")
        .order("id")
        .range(from, from + PAGE - 1);
      if (error) throw error;
      data = data.concat(page ?? []);
      if (!page || page.length < PAGE) break;
      from += PAGE;
    }

    const passa = (op: OperacaoGerencial) => {
      if ((op as { inativo?: boolean }).inativo) return false;
      if (filtro?.tipo && op.tipo !== filtro.tipo) return false;
      if (filtro?.permite === "notas_fiscais" && !op.permite_notas_fiscais) return false;
      if (filtro?.permite === "cp_cr" && !op.permite_cp_cr) return false;
      if (filtro?.permite === "tesouraria" && !op.permite_tesouraria) return false;
      if (filtro?.permite === "estoque" && !op.permite_estoque) return false;
      // Documento de entrada (NF de Produtos / NFS-e / CT-e): só a marca do documento decide (Seção 455)
      if (filtro?.permite === "nf_produtos" || filtro?.permite === "nfs" || filtro?.permite === "cte") return ogAceitaDocumento(op, filtro.permite);
      return !!(op.permite_cp_cr || op.permite_notas_fiscais || op.permite_tesouraria || op.permite_adiantamentos || op.permite_baixas || op.permite_estoque);
    };

    // semDedup=true: retorna todas as OGs sem deduplicar — usado para lookup de ids em lançamentos
    if (filtro?.semDedup) return data.filter(passa);

    // Uma OG por classificação: a do cliente > cópia legada de fazenda > modelo global. Desempate pelo id (a mesma cópia
    // vence sempre). A escolhida decide se a OG aparece: se a do cliente não serve para esta tela, o modelo global
    // não entra no lugar dela.
    const score = (op: OperacaoGerencial) => op.conta_id ? 2 : op.fazenda_id ? 1 : 0;
    const ordenadas = [...data].sort((a, b) => (a.classificacao ?? "").localeCompare(b.classificacao ?? "") || score(b) - score(a) || a.id.localeCompare(b.id));
    // Cada OG da lista leva os ids de todas as suas cópias: título gravado com a cópia de outra fazenda (ou a global)
    // continua achando a OG na lista (achado 30/10/2026: "SALÁRIOS - FAZ/ADM" ficavam "indisponíveis" às vezes)
    const equivalentes = new Map<string, string[]>();
    for (const op of data) { const k = op.classificacao ?? op.id; equivalentes.set(k, [...(equivalentes.get(k) ?? []), op.id]); }
    const seen = new Set<string>();
    return ordenadas.filter(op => {
      const key = op.classificacao ?? op.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).filter(passa).map(op => ({ ...op, ids_equivalentes: equivalentes.get(op.classificacao ?? op.id) ?? [op.id] }));
  });
}

/** OG da lista deduplicada que corresponde ao id gravado no título (qualquer cópia da mesma classificação). */
export function ogDaLista<T extends { id: string; ids_equivalentes?: string[] }>(ops: T[], id: string | null | undefined): T | undefined {
  if (!id) return undefined;
  return ops.find(o => o.id === id) ?? ops.find(o => o.ids_equivalentes?.includes(id));
}

// ── CFOP Fiscal ──────────────────────────────────────────────────────────────
import type { OperacaoCfopFiscal } from "./supabase";

export async function listarCfopsPorOperacao(operacao_gerencial_id: string): Promise<OperacaoCfopFiscal[]> {
  const { data, error } = await supabase.from("operacao_cfop_fiscal")
    .select("*")
    .eq("operacao_gerencial_id", operacao_gerencial_id)
    .eq("ativo", true)
    .order("cfop");
  if (error) throw error;
  return data ?? [];
}

export async function buscarCstPorCfop(operacao_gerencial_id: string, cfop: string): Promise<OperacaoCfopFiscal | null> {
  const { data } = await supabase.from("operacao_cfop_fiscal")
    .select("*")
    .eq("operacao_gerencial_id", operacao_gerencial_id)
    .eq("cfop", cfop)
    .eq("ativo", true)
    .maybeSingle();
  return data ?? null;
}

export async function salvarCfopFiscal(cfop: Omit<OperacaoCfopFiscal, "id" | "created_at">): Promise<OperacaoCfopFiscal> {
  const { data, error } = await supabase.from("operacao_cfop_fiscal").insert(cfop).select().single();
  if (error) throw error;
  return data;
}

export async function excluirCfopFiscal(id: string): Promise<void> {
  const { error } = await supabase.from("operacao_cfop_fiscal").delete().eq("id", id);
  if (error) throw error;
}

export async function listarTodosCfops(fazenda_id: string): Promise<OperacaoCfopFiscal[]> {
  const { data, error } = await supabase.from("operacao_cfop_fiscal")
    .select("*, operacoes_gerenciais(classificacao, descricao)")
    .eq("fazenda_id", fazenda_id)
    .eq("ativo", true)
    .order("cfop");
  if (error) throw error;
  return data ?? [];
}
// Cria adição do cliente (conta_id = tenant; fazenda_id = null)
export async function criarOperacaoGerencialCustom(
  conta_id: string,
  o: Omit<OperacaoGerencial, "id" | "created_at" | "conta_id" | "fazenda_id">
): Promise<OperacaoGerencial> {
  const { data, error } = await supabase.from("operacoes_gerenciais")
    .insert({ ...o, conta_id, fazenda_id: null })
    .select().single();
  if (error) throw error;
  invalidateCache("operacoesGerenciais");
  return data;
}

export async function criarOperacaoGerencial(o: Omit<OperacaoGerencial, "id" | "created_at">): Promise<OperacaoGerencial> {
  // OG é do cliente: veio com a fazenda (telas antigas) → grava no cliente da fazenda, sem fazenda
  const reg = { ...o } as Record<string, unknown>;
  if (reg.fazenda_id && !reg.conta_id) {
    const conta = await resolverContaIdDaFazenda(reg.fazenda_id as string);
    if (conta) { reg.conta_id = conta; reg.fazenda_id = null; }
  }
  const { data, error } = await supabase.from("operacoes_gerenciais").insert(reg).select().single();
  if (error) throw error;
  invalidateCache("operacoesGerenciais");
  return data;
}
export async function atualizarOperacaoGerencial(id: string, o: Partial<OperacaoGerencial>): Promise<void> {
  const patch = { ...o } as Record<string, unknown>;
  for (const key of ["parent_id", "tipo_lcdpr", "operacao_estoque", "obs_legal", "natureza_receita", "tipo_formula", "modelo_contabil", "conta_debito", "conta_credito", "historico_tesouraria_id", "historico_tesouraria_nome"]) {
    if (key in patch && (patch[key] === undefined || patch[key] === "")) patch[key] = null;
  }
  const { data, error } = await supabase.from("operacoes_gerenciais").update(patch).eq("id", id).select("id").maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("A operação gerencial não foi atualizada. Recarregue a lista e confira seu acesso.");
  invalidateCache("operacoesGerenciais");
}
export async function excluirOperacaoGerencial(id: string): Promise<void> {
  const { data, error } = await supabase.from("operacoes_gerenciais").delete().eq("id", id).select("id").maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("A operação gerencial não foi excluída. Recarregue a lista.");
  invalidateCache("operacoesGerenciais");
}

// ————————————————————————————————————————
// LEARNING / APRENDIZAGEM
// ————————————————————————————————————————
import type { LearningProgress, ControllerAlerta, SuporteConversa, SuporteMensagem } from "./supabase";

export async function listarProgressoLearning(fazenda_id: string, user_id: string): Promise<LearningProgress[]> {
  const { data, error } = await supabase
    .from("learning_progress")
    .select("*")
    .eq("fazenda_id", fazenda_id)
    .eq("user_id", user_id);
  if (error) throw error;
  return data ?? [];
}

export async function marcarLicaoConcluida(fazenda_id: string, user_id: string, lesson_id: string): Promise<void> {
  const { error } = await supabase.from("learning_progress").upsert(
    { fazenda_id, user_id, lesson_id, completed: true, completed_at: new Date().toISOString() },
    { onConflict: "fazenda_id,user_id,lesson_id" }
  );
  if (error) throw error;
}

export async function desmarcarLicao(fazenda_id: string, user_id: string, lesson_id: string): Promise<void> {
  const { error } = await supabase
    .from("learning_progress")
    .delete()
    .eq("fazenda_id", fazenda_id)
    .eq("user_id", user_id)
    .eq("lesson_id", lesson_id);
  if (error) throw error;
}

// ————————————————————————————————————————
// CONTROLLER / ALERTAS
// ————————————————————————————————————————

export async function listarAlertasController(fazenda_id: string | string[]): Promise<ControllerAlerta[]> {
  const { data, error } = await supabase
    .from("controller_alertas")
    .select("*")
    .in("fazenda_id", Array.isArray(fazenda_id) ? fazenda_id : [fazenda_id])
    .is("resolved_at", null)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function upsertAlertaController(alerta: Omit<ControllerAlerta, "id" | "created_at" | "first_seen_at">): Promise<void> {
  const { error } = await supabase.from("controller_alertas").upsert(
    { ...alerta, first_seen_at: new Date().toISOString() },
    { onConflict: "fazenda_id,check_key,affected_id" }
  );
  if (error) throw error;
}

export async function reconhecerAlerta(id: string, user_id: string): Promise<void> {
  const { error } = await supabase
    .from("controller_alertas")
    .update({ acknowledged_at: new Date().toISOString(), acknowledged_by: user_id })
    .eq("id", id);
  if (error) throw error;
}

export async function resolverAlerta(id: string): Promise<void> {
  const { error } = await supabase
    .from("controller_alertas")
    .update({ resolved_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

// ————————————————————————————————————————
// SUPORTE IA — CONVERSAS
// ————————————————————————————————————————

function sbErr(error: { message?: string; code?: string } | null, ctx: string): never {
  throw new Error(`${ctx}: ${error?.message ?? JSON.stringify(error)}`);
}

export async function listarConversasSuporte(fazenda_id: string, user_id: string): Promise<SuporteConversa[]> {
  const { data, error } = await supabase
    .from("suporte_conversas")
    .select("*")
    .eq("fazenda_id", fazenda_id)
    .eq("user_id", user_id)
    .order("updated_at", { ascending: false });
  if (error) sbErr(error, "listarConversas");
  return data ?? [];
}

export async function criarConversaSuporte(fazenda_id: string, user_id: string, titulo?: string): Promise<SuporteConversa> {
  const { data, error } = await supabase
    .from("suporte_conversas")
    .insert({ fazenda_id, user_id, titulo: titulo ?? "Nova conversa", updated_at: new Date().toISOString() })
    .select()
    .single();
  if (error) sbErr(error, "criarConversa");
  return data!;
}

export async function atualizarTituloConversa(id: string, titulo: string): Promise<void> {
  const { error } = await supabase
    .from("suporte_conversas")
    .update({ titulo, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) sbErr(error, "atualizarTitulo");
}

export async function excluirConversa(id: string): Promise<void> {
  await falharSeErro(supabase.from("suporte_mensagens").delete().eq("conversa_id", id), "excluir suporte_mensagens");
  const { error } = await supabase.from("suporte_conversas").delete().eq("id", id);
  if (error) sbErr(error, "excluirConversa");
}

export async function listarMensagensSuporte(conversa_id: string): Promise<SuporteMensagem[]> {
  const { data, error } = await supabase
    .from("suporte_mensagens")
    .select("*")
    .eq("conversa_id", conversa_id)
    .order("created_at", { ascending: true });
  if (error) sbErr(error, "listarMensagens");
  return data ?? [];
}

export async function salvarMensagemSuporte(msg: Omit<SuporteMensagem, "id" | "created_at">): Promise<SuporteMensagem> {
  const { data, error } = await supabase
    .from("suporte_mensagens")
    .insert(msg)
    .select()
    .single();
  if (error) sbErr(error, "salvarMensagem");
  await supabase
    .from("suporte_conversas")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", msg.conversa_id);
  return data!;
}

// ————————————————————————————————————————
// PENDÊNCIAS OPERACIONAIS
// ————————————————————————————————————————

export type PendenciaRow = {
  id: string;
  fazenda_id: string;
  tipo: string;
  subtipo?: string;
  status: "pendente" | "resolvida" | "cancelada";
  motivo?: string;
  descricao?: string;
  dados_originais: Record<string, unknown>;
  operacao_id?: string;
  produto_nome_pendente?: string;
  talhao_nome_pendente?: string;
  origem?: string;
  usuario_nome?: string;
  usuario_whatsapp?: string;
  criado_em?: string;
  resolvido_em?: string;
};

export async function listarPendenciasOperacionais(fazendaId: string | string[]): Promise<PendenciaRow[]> {
  const { data, error } = await supabase
    .from("pendencias_operacionais")
    .select("*")
    .in("fazenda_id", Array.isArray(fazendaId) ? fazendaId : [fazendaId])
    .order("criado_em", { ascending: false });
  if (error) throw error;
  return (data ?? []) as PendenciaRow[];
}

export async function contarPendenciasOperacionais(fazendaId: string): Promise<number> {
  const { count, error } = await supabase
    .from("pendencias_operacionais")
    .select("id", { count: "exact", head: true })
    .eq("fazenda_id", fazendaId)
    .eq("status", "pendente");
  if (error) return 0;
  return count ?? 0;
}

export async function cancelarPendenciaOperacional(id: string): Promise<void> {
  const { error } = await supabase
    .from("pendencias_operacionais")
    .update({ status: "cancelada" })
    .eq("id", id);
  if (error) throw error;
}

// ————————————————————————————————————————
// ————————————————————————————————————————
// PLANO DE CONTAS CONTÁBIL
// ————————————————————————————————————————

import type { ContaContabil } from "./planoContas";

export async function listarPlanoContas(fazenda_id: string): Promise<ContaContabil[]> {
  // Plano de Contas é cadastrado uma vez por conta (não por fazenda) na prática —
  // igual Operações Gerenciais — mas até aqui a leitura filtrava só pela fazenda
  // ativa do chamador. Em conta com múltiplas fazendas, se o plano foi cadastrado
  // com uma fazenda diferente da ativa (comum: o titular cadastrou numa vez só,
  // outros usuários da conta têm fazenda ativa diferente), a tela mostrava
  // "Plano de Contas não cadastrado" mesmo ele existindo — resolve pra todas as
  // fazendas da conta, igual listarOperacoesGerenciais já faz.
  const ids = await resolverFazendaIdsDaConta(fazenda_id);
  const { data, error } = await supabase
    .from("plano_contas")
    .select("*")
    .in("fazenda_id", ids.length ? ids : [fazenda_id])
    .order("codigo");
  if (error) throw error;
  const seen = new Set<string>();
  const dedup = (data ?? []).filter(r => {
    if (seen.has(r.codigo)) return false;
    seen.add(r.codigo);
    return true;
  });
  return dedup.map(r => ({
    codigo:      r.codigo,
    nome:        r.nome,
    tipo:        r.tipo as ContaContabil["tipo"],
    nivel:       r.nivel,
    pai:         r.pai ?? undefined,
    natureza:    r.natureza as ContaContabil["natureza"] ?? undefined,
    transitoria: r.transitoria ?? undefined,
    operacional: r.operacional ?? undefined,
    lcdpr:       r.lcdpr ?? null,
  }));
}

export async function salvarContaContabil(fazenda_id: string, conta: ContaContabil): Promise<void> {
  const { error } = await supabase
    .from("plano_contas")
    .upsert({ fazenda_id, ...conta }, { onConflict: "fazenda_id,codigo" });
  if (error) throw error;
}

export async function excluirContaContabil(fazenda_id: string, codigo: string): Promise<void> {
  const { error } = await supabase
    .from("plano_contas")
    .delete()
    .eq("fazenda_id", fazenda_id)
    .eq("codigo", codigo);
  if (error) throw error;
}

export async function seedPlanoContas(fazenda_id: string, contas: ContaContabil[]): Promise<void> {
  const rows = contas.map(c => ({ fazenda_id, ...c }));
  const { error } = await supabase
    .from("plano_contas")
    .upsert(rows, { onConflict: "fazenda_id,codigo" });
  if (error) throw error;
}

// ————————————————————————————————————————
// PRINCÍPIOS ATIVOS + NOMES COMERCIAIS
// ————————————————————————————————————————

export async function listarPrincipiosAtivos(): Promise<PrincipioAtivo[]> {
  const { data, error } = await supabase
    .from("principios_ativos").select("*").order("categoria").order("nome");
  if (error) throw error;
  return data ?? [];
}

export async function criarPrincipioAtivo(p: Omit<PrincipioAtivo, "id" | "created_at">): Promise<PrincipioAtivo> {
  const { data, error } = await supabase.from("principios_ativos").insert(p).select().single();
  if (error) throw error;
  return data as PrincipioAtivo;
}

export async function atualizarPrincipioAtivo(id: string, p: Partial<PrincipioAtivo>): Promise<void> {
  const { error } = await supabase.from("principios_ativos").update(p).eq("id", id);
  if (error) throw error;
}

export async function excluirPrincipioAtivo(id: string): Promise<void> {
  const { error } = await supabase.from("principios_ativos").delete().eq("id", id);
  if (error) throw error;
}

export async function listarNomesComerciais(principio_ativo_id?: string): Promise<NomeComercial[]> {
  let q = supabase.from("nomes_comerciais")
    .select("*, principio_ativo:principios_ativos(id,nome,categoria,unidade)")
    .order("nome_comercial");
  if (principio_ativo_id) q = q.eq("principio_ativo_id", principio_ativo_id) as typeof q;
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as NomeComercial[];
}

export async function salvarNomeComercial(n: Omit<NomeComercial, "id" | "created_at" | "principio_ativo">): Promise<NomeComercial> {
  const { data, error } = await supabase
    .from("nomes_comerciais")
    .upsert({ ...n }, { onConflict: "nome_comercial" })
    .select("*, principio_ativo:principios_ativos(id,nome,categoria,unidade)")
    .single();
  if (error) throw error;
  return data as NomeComercial;
}

export async function excluirNomeComercial(id: string): Promise<void> {
  const { error } = await supabase.from("nomes_comerciais").delete().eq("id", id);
  if (error) throw error;
}

/**
 * Resolve um nome comercial para o insumo correspondente na fazenda.
 * Fluxo: nome → nomes_comerciais → principio_ativo → insumo da fazenda com esse principio_ativo_id
 * Retorna { principioAtivo, insumo } — insumo pode ser null se a fazenda não tem cadastro.
 */
export async function resolverNomeComercial(
  nomeProduto: string,
  fazendaId: string
): Promise<{ principioAtivo: PrincipioAtivo; insumo: Insumo | null } | null> {
  if (!nomeProduto?.trim()) return null;

  // Busca por match exato ou parcial no nome comercial
  const termos = nomeProduto.trim().split(/\s+/).filter(w => w.length > 2);
  const tentativas = [nomeProduto, ...termos];

  for (const termo of tentativas) {
    const { data } = await supabase
      .from("nomes_comerciais")
      .select("*, principio_ativo:principios_ativos(*)")
      .ilike("nome_comercial", `%${termo}%`)
      .limit(1)
      .maybeSingle();

    if (data?.principio_ativo) {
      const pa = data.principio_ativo as PrincipioAtivo;

      // Busca insumo da fazenda vinculado a esse princípio ativo
      const { data: ins } = await supabase
        .from("insumos")
        .select("*")
        .eq("fazenda_id", fazendaId)
        .eq("principio_ativo_id", pa.id)
        .limit(1)
        .maybeSingle();

      // Fallback: busca insumo pelo nome do princípio ativo
      if (!ins) {
        const { data: ins2 } = await supabase
          .from("insumos")
          .select("*")
          .eq("fazenda_id", fazendaId)
          .ilike("nome", `%${pa.nome.split(" ")[0]}%`)
          .limit(1)
          .maybeSingle();
        return { principioAtivo: pa, insumo: (ins2 as Insumo | null) };
      }

      return { principioAtivo: pa, insumo: ins as Insumo };
    }
  }

  return null;
}

/**
 * Busca ou cria o insumo canônico do PA na fazenda.
 * O nome do insumo É o nome do PA — nunca o nome comercial.
 */
export async function obterOuCriarInsumoDoPA(
  fazendaId: string,
  pa: PrincipioAtivo
): Promise<{ insumo: Insumo; criado: boolean }> {
  const PA_CAT_PARA_INSUMO: Record<string, Insumo["categoria"]> = {
    herbicida: "defensivo", fungicida: "defensivo",
    inseticida: "defensivo", acaricida: "defensivo",
    fertilizante: "fertilizante", inoculante: "inoculante",
    outro: "outros",
  };

  const { data: existente } = await supabase
    .from("insumos").select("*")
    .eq("fazenda_id", fazendaId)
    .eq("principio_ativo_id", pa.id)
    .limit(1).maybeSingle();
  if (existente) return { insumo: existente as Insumo, criado: false };

  const { data: novo, error } = await supabase
    .from("insumos")
    .insert({
      fazenda_id: fazendaId,
      nome: pa.nome,
      categoria: PA_CAT_PARA_INSUMO[pa.categoria] ?? "defensivo",
      unidade: pa.unidade,
      principio_ativo_id: pa.id,
      estoque: 0,
      estoque_minimo: 0,
      valor_unitario: 0,
      tipo: "insumo",
    })
    .select().single();
  if (error) throw error;
  return { insumo: novo as Insumo, criado: true };
}

// ————————————————————————————————————————
// ESTOQUE POR PRINCÍPIO ATIVO (PA)
// ————————————————————————————————————————

/** Categorias de PA que gerenciam estoque diretamente (sem insumo intermediário) */
const PA_CATS_ESTOQUE = new Set(["herbicida","fungicida","inseticida","acaricida","fertilizante","inoculante","outro"]);
export function isCategoriaPA(categoria: PrincipioAtivo["categoria"]): boolean {
  return PA_CATS_ESTOQUE.has(categoria);
}

export async function listarPASaldos(fazendaId: string | string[]): Promise<PASaldo[]> {
  const { data, error } = await filtroFazenda(supabase
    .from("pa_saldos")
    .select("*, principio_ativo:principios_ativos(id,nome,categoria,unidade)"), fazendaId)
    .order("updated_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as PASaldo[];
}

export async function registrarEntradaPA(params: {
  fazendaId: string;
  principioAtivoId: string;
  quantidade: number;
  custoUnitario: number;
  nomeComercialRef?: string;
  nfEntradaId?: string;
  nfEntradaItemId?: string;
  data?: string;
  obs?: string;
}): Promise<void> {
  const { fazendaId, principioAtivoId, quantidade, custoUnitario,
          nomeComercialRef, nfEntradaId, nfEntradaItemId, data, obs } = params;

  const { data: saldoRow } = await supabase
    .from("pa_saldos").select("saldo_atual, custo_medio")
    .eq("fazenda_id", fazendaId).eq("principio_ativo_id", principioAtivoId).maybeSingle();

  const saldoAtual = Number(saldoRow?.saldo_atual ?? 0);
  const custoAtual = Number(saldoRow?.custo_medio ?? 0);
  const novoSaldo  = saldoAtual + quantidade;
  const novoCusto  = novoSaldo > 0
    ? (saldoAtual * custoAtual + quantidade * custoUnitario) / novoSaldo
    : custoUnitario;

  await supabase.from("pa_saldos").upsert({
    fazenda_id: fazendaId, principio_ativo_id: principioAtivoId,
    saldo_atual: novoSaldo,
    custo_medio: Math.round(novoCusto * 10000) / 10000,
    updated_at: new Date().toISOString(),
  }, { onConflict: "fazenda_id,principio_ativo_id" });

  await supabase.from("movimentacoes_pa").insert({
    fazenda_id: fazendaId, principio_ativo_id: principioAtivoId,
    tipo: "entrada", quantidade, custo_unitario: custoUnitario,
    data: data ?? hojeLocal(),
    nome_comercial_ref: nomeComercialRef ?? null,
    nf_entrada_id: nfEntradaId ?? null,
    nf_entrada_item_id: nfEntradaItemId ?? null,
    origem_tipo: nfEntradaId ? "nf_entrada" : "manual",
    obs: obs ?? null,
  });
}

export async function registrarSaidaPA(params: {
  fazendaId: string;
  principioAtivoId: string;
  quantidade: number;
  origemTipo?: MovimentacaoPA["origem_tipo"];
  nomeComercialRef?: string;
  data?: string;
  obs?: string;
}): Promise<void> {
  const { fazendaId, principioAtivoId, quantidade, origemTipo, nomeComercialRef, data, obs } = params;

  const { data: saldoRow } = await supabase
    .from("pa_saldos").select("saldo_atual, custo_medio")
    .eq("fazenda_id", fazendaId).eq("principio_ativo_id", principioAtivoId).maybeSingle();

  const novoSaldo = Math.max(0, Number(saldoRow?.saldo_atual ?? 0) - quantidade);
  await supabase.from("pa_saldos").upsert({
    fazenda_id: fazendaId, principio_ativo_id: principioAtivoId,
    saldo_atual: novoSaldo, updated_at: new Date().toISOString(),
  }, { onConflict: "fazenda_id,principio_ativo_id" });

  await supabase.from("movimentacoes_pa").insert({
    fazenda_id: fazendaId, principio_ativo_id: principioAtivoId,
    tipo: "saida", quantidade,
    custo_unitario: saldoRow?.custo_medio ?? null,
    data: data ?? hojeLocal(),
    nome_comercial_ref: nomeComercialRef ?? null,
    origem_tipo: origemTipo ?? "manual",
    obs: obs ?? null,
  });
}

export async function listarMovimentacoesPA(fazendaId: string | string[], principioAtivoId?: string): Promise<MovimentacaoPA[]> {
  let q = filtroFazenda(supabase.from("movimentacoes_pa")
    .select("*, principio_ativo:principios_ativos(id,nome,categoria,unidade), nf_entradas(numero)"), fazendaId)
    .order("data", { ascending: false })
    .order("created_at", { ascending: false });
  if (principioAtivoId) q = q.eq("principio_ativo_id", principioAtivoId) as typeof q;
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as MovimentacaoPA[];
}

export async function estornarMovimentacoesPA(nfEntradaId: string): Promise<void> {
  const { data: movs } = await supabase.from("movimentacoes_pa")
    .select("*").eq("nf_entrada_id", nfEntradaId).eq("tipo", "entrada");
  if (!movs?.length) return;
  for (const m of movs) {
    const { data: s } = await supabase.from("pa_saldos").select("saldo_atual")
      .eq("fazenda_id", m.fazenda_id).eq("principio_ativo_id", m.principio_ativo_id).maybeSingle();
    await supabase.from("pa_saldos").upsert({
      fazenda_id: m.fazenda_id, principio_ativo_id: m.principio_ativo_id,
      saldo_atual: Math.max(0, Number(s?.saldo_atual ?? 0) - Number(m.quantidade)),
      updated_at: new Date().toISOString(),
    }, { onConflict: "fazenda_id,principio_ativo_id" });
  }
  await falharSeErro(supabase.from("movimentacoes_pa").delete().eq("nf_entrada_id", nfEntradaId), "excluir movimentacoes_pa");
}

// ————————————————————————————————————————
// SIEG — INTEGRAÇÃO FISCAL AUTOMÁTICA
// ————————————————————————————————————————

export async function listarNfsImportadas(fazendaId: string, status?: string): Promise<NfImportadaSieg[]> {
  let q = supabase.from("nf_importadas_sieg").select("*").eq("fazenda_id", fazendaId).order("data_emissao", { ascending: false });
  if (status) q = q.eq("status", status);
  const { data } = await q;
  return (data ?? []) as NfImportadaSieg[];
}

export async function listarItensSieg(nfId: string): Promise<NfImportadaItemSieg[]> {
  const { data } = await supabase.from("nf_importada_itens_sieg").select("*").eq("nf_id", nfId).order("numero_item");
  return (data ?? []) as NfImportadaItemSieg[];
}

export async function classificarItemSieg(
  itemId: string,
  nfId: string,
  dados: { insumo_id?: string | null; categoria?: string | null; centro_custo_id?: string | null; status_item: string }
): Promise<void> {
  await supabase.from("nf_importada_itens_sieg").update(dados).eq("id", itemId);
  const { data: itens } = await supabase.from("nf_importada_itens_sieg").select("status_item").eq("nf_id", nfId);
  const pendentes = (itens ?? []).filter(i => i.status_item === "pendente");
  if (pendentes.length === 0) {
    await supabase.from("nf_importadas_sieg").update({ status: "classificada", classificada_em: new Date().toISOString() }).eq("id", nfId);
  }
}

export async function ignorarNfSieg(nfId: string): Promise<void> {
  await supabase.from("nf_importadas_sieg").update({ status: "ignorada" }).eq("id", nfId);
  await supabase.from("nf_importada_itens_sieg").update({ status_item: "ignorado" }).eq("nf_id", nfId);
}

export async function reabrirNfSieg(nfId: string): Promise<void> {
  await supabase.from("nf_importadas_sieg").update({ status: "pendente", classificada_em: null }).eq("id", nfId);
}

export async function contarPendenciasSieg(fazendaId: string): Promise<number> {
  const { count } = await supabase.from("nf_importadas_sieg").select("id", { count: "exact", head: true }).eq("fazenda_id", fazendaId).eq("status", "pendente");
  return count ?? 0;
}

// ————————————————————————————————————————
// REGRAS DE CLASSIFICAÇÃO NF
// ————————————————————————————————————————

export async function listarRegrasClassificacaoNf(fazendaId: string): Promise<RegraClassificacaoNf[]> {
  const { data } = await supabase.from("regras_classificacao_nf").select("*").eq("fazenda_id", fazendaId).order("created_at", { ascending: false });
  return (data ?? []) as RegraClassificacaoNf[];
}

export async function criarRegraClassificacaoNf(r: Omit<RegraClassificacaoNf, "id" | "created_at" | "qtd_aplicacoes" | "ultima_aplicacao">): Promise<RegraClassificacaoNf> {
  const { data, error } = await supabase.from("regras_classificacao_nf").insert({ ...r, qtd_aplicacoes: 0 }).select().single();
  if (error) throw error;
  return data;
}

export async function atualizarRegraClassificacaoNf(id: string, r: Partial<RegraClassificacaoNf>): Promise<void> {
  await supabase.from("regras_classificacao_nf").update(r).eq("id", id);
}

export async function excluirRegraClassificacaoNf(id: string): Promise<void> {
  await falharSeErro(supabase.from("regras_classificacao_nf").delete().eq("id", id), "excluir regras_classificacao_nf");
}

// ————————————————————————————————————————
// CONFIGURAÇÕES DE AUTOMAÇÃO
// ————————————————————————————————————————

export async function listarConfigAutomacoes(fazendaId: string): Promise<ConfiguracaoAutomacao[]> {
  const { data } = await supabase.from("configuracoes_automacao").select("*").eq("fazenda_id", fazendaId);
  return (data ?? []) as ConfiguracaoAutomacao[];
}

export async function salvarConfigAutomacao(
  fazendaId: string,
  automacaoId: string,
  ativa: boolean,
  config?: Record<string, unknown>
): Promise<void> {
  const { data: exists } = await supabase.from("configuracoes_automacao").select("id").eq("fazenda_id", fazendaId).eq("automacao_id", automacaoId).maybeSingle();
  if (exists) {
    await supabase.from("configuracoes_automacao").update({ ativa, ...(config !== undefined ? { config } : {}) }).eq("fazenda_id", fazendaId).eq("automacao_id", automacaoId);
  } else {
    await supabase.from("configuracoes_automacao").insert({ fazenda_id: fazendaId, automacao_id: automacaoId, ativa, config: config ?? {} });
  }
}

export async function buscarConfigAutomacao(fazendaId: string, automacaoId: string): Promise<ConfiguracaoAutomacao | null> {
  const { data } = await supabase.from("configuracoes_automacao").select("*").eq("fazenda_id", fazendaId).eq("automacao_id", automacaoId).maybeSingle();
  return data as ConfiguracaoAutomacao | null;
}

// ————————————————————————————————————————
// ADIANTAMENTOS A FORNECEDORES
// ————————————————————————————————————————

import type { AdiantamentoFornecedor, AdiantamentoAplicacao } from "./supabase";

// Adiantamentos do fornecedor com saldo disponível (em_aberto ou parcial),
// pra oferecer na tela de baixa de CP — "usar adiantamento como pagamento".
export async function listarAdiantamentosDisponiveis(
  fazenda_id: string, pessoa_id: string, moeda?: string, lancamento_cp_id?: string,
): Promise<AdiantamentoFornecedor[]> {
  if (!pessoa_id || !lancamento_cp_id) return [];
  // Pelo servidor: direto do navegador, sessão vencida devolvia lista vazia sem erro (usuário não via o adiantamento).
  const { data: { session } } = await supabase.auth.getSession();
  const r = await fetch("/api/financeiro/adiantamentos/disponiveis", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token ?? ""}` }, body: JSON.stringify({ lancamento_id: lancamento_cp_id }) });
  const d = await r.json().catch(() => ({})) as { ok?: boolean; error?: string; adiantamentos?: AdiantamentoFornecedor[] };
  if (!r.ok || !d.ok) throw new Error(d.error ?? "Não foi possível consultar os adiantamentos do fornecedor.");
  return d.adiantamentos ?? [];
}

// Aplica um adiantamento diretamente na baixa de um CP — abate o saldo do
// CP (parcial ou total, mesma lógica de baixarLancamento) e reduz o saldo
// do adiantamento, atomicamente via service_role. Diferente de
// aplicarAdiantamento() abaixo, que só registra uma anotação no histórico
// do adiantamento sem tocar em nenhum CP real.
export async function aplicarAdiantamentoEmCP(
  adiantamento_id: string,
  lancamento_cp_id: string,
  valor_aplicado: number,
  data_aplicacao: string,
  descricao?: string,
  cotacao_usd?: number,
): Promise<{ novoStatusCp: string; novoTotalCp: number; novoSaldoAdiantamento: number; novoValorCp: number; novoSaldoCp: number; aviso?: string }> {
  const res = await fetchFinanceiro("/api/financeiro/baixar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      acao: "aplicar_adiantamento", cotacao_usd,
      adiantamento_id,
      lancamento_id: lancamento_cp_id,
      valor_aplicado,
      data_aplicacao,
      descricao,
    }),
  });
  const json = await res.json() as { ok: boolean; error?: string; novo_status_cp?: string; novo_total_cp?: number; novo_saldo_adiantamento?: number; novo_valor_cp?: number; novo_saldo_cp?: number; aviso?: string };
  if (!json.ok) throw new Error(json.error ?? "Erro ao aplicar adiantamento");
  return {
    novoStatusCp: json.novo_status_cp!,
    novoTotalCp: json.novo_total_cp!,
    novoSaldoAdiantamento: json.novo_saldo_adiantamento!,
    novoValorCp: json.novo_valor_cp!, novoSaldoCp: json.novo_saldo_cp!, aviso: json.aviso,
  };
}

export async function listarAdiantamentos(fazenda_id: string): Promise<AdiantamentoFornecedor[]> {
  const { data, error } = await supabase.rpc("listar_creditos_fornecedor", { p_fazenda: fazenda_id });
  if (error) throw new Error(error.code === "PGRST202" ? "Execute a Seção 421 do supabase_migrations.sql." : error.message);
  return carregarPagamentosAdiantamentos(supabase, (data ?? []) as AdiantamentoFornecedor[]);
}

/** Adiantamentos do cliente (conta_id, Seção 478). A fazenda do adiantamento é só a do título no CP, não um filtro.
 *  Sem a Seção 478 (função ausente), soma as fazendas da conta como antes. */
export async function listarAdiantamentosDaConta(fazendaIds: string[], contaId?: string | null): Promise<AdiantamentoFornecedor[]> {
  if (contaId) {
    const { data, error } = await supabase.rpc("listar_creditos_fornecedor_conta", { p_conta: contaId });
    if (!error) return carregarPagamentosAdiantamentos(supabase, (data ?? []) as AdiantamentoFornecedor[]);
    if (error.code !== "PGRST202") throw new Error(error.message);
  }
  const ids = [...new Set(fazendaIds.filter(Boolean))];
  const listas = await Promise.all(ids.map(id => listarAdiantamentos(id)));
  return listas.flat().sort((a, b) => String(b.data_emissao ?? "").localeCompare(String(a.data_emissao ?? "")) || String(a.id).localeCompare(String(b.id)));
}

/** Adiantamentos programados e crédito efetivamente pago do pedido. */
export async function listarAdiantamentosDoPedido(pedido_compra_id: string): Promise<AdiantamentoFornecedor[]> {
  const { data, error } = await supabase.rpc("listar_creditos_fornecedor", { p_pedido: pedido_compra_id });
  if (error) throw new Error(error.code === "PGRST202" ? "Execute a Seção 421 do supabase_migrations.sql." : error.message);
  return ((data ?? []) as AdiantamentoFornecedor[]).filter(a => a.status !== "cancelado");
}

export async function listarAplicacoesAdiantamento(adiantamento_id: string): Promise<AdiantamentoAplicacao[]> {
  const { data, error } = await supabase
    .from("adiantamentos_aplicacoes")
    .select("*")
    .eq("adiantamento_id", adiantamento_id)
    .order("data_aplicacao", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

// Grava pelo servidor (app/api/financeiro/adiantamentos/criar): pelo navegador a regra de acesso do banco recusava
// a ficha ("new row violates row-level security policy") com a sessão sem usuário ou para quem opera pelo seletor.
export async function criarAdiantamento(
  a: Omit<AdiantamentoFornecedor, "id" | "created_at" | "valor_aplicado" | "lancamento_id">,
  jaQuitado: boolean,
  produtorId?: string | null,
): Promise<AdiantamentoFornecedor> {
  const og = await resolverOperacaoGerencialPorClassificacao(a.fazenda_id, "2.01.01.09.001");
  const { data: { session } } = await supabase.auth.getSession();
  const r = await fetch("/api/financeiro/adiantamentos/criar", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token ?? ""}` },
    body: JSON.stringify({ dados: a, quitado: jaQuitado, og: og ?? null, produtor_id: produtorId || null }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(r.status === 401 ? "Sua sessão expirou. Entre novamente no sistema e salve de novo." : d.error ?? "Não foi possível salvar o adiantamento.");
  await reajustarPedidoDoAdiantamento(a.pedido_compra_id);
  return d.adiantamento as AdiantamentoFornecedor;
}

// O título do pedido vale o saldo menos os adiantamentos ligados: recalcula sempre que um deles muda.
async function reajustarPedidoDoAdiantamento(pedido_id?: string | null): Promise<void> {
  if (pedido_id) await ajustarSaldoPedidoNoFC(supabase, pedido_id, ptaxDoDiaQualquerLado).catch(e => console.error("[saldo-pedido]", e));
}

export async function atualizarAdiantamento(id: string, data: Partial<AdiantamentoFornecedor>): Promise<void> {
  const trocaPedido = "pedido_compra_id" in data;
  const anterior = trocaPedido
    ? (await supabase.from("adiantamentos_fornecedor").select("pedido_compra_id").eq("id", id).maybeSingle()).data?.pedido_compra_id as string | null | undefined
    : null;
  const { error } = await supabase.from("adiantamentos_fornecedor").update(data).eq("id", id);
  if (error) throw error;
  if (trocaPedido && anterior !== data.pedido_compra_id) {
    await reajustarPedidoDoAdiantamento(anterior);
    await reajustarPedidoDoAdiantamento(data.pedido_compra_id);
  }
}

export async function cancelarAdiantamento(id: string): Promise<void> {
  const { data: atual } = await supabase.from("adiantamentos_fornecedor").select("*").eq("id", id).maybeSingle();
  const { error } = await supabase.rpc("cancelar_adiantamento_fornecedor", { p_id: id });
  if (error) throw new Error(error.code === "PGRST202" ? "Execute a Seção 421 do supabase_migrations.sql." : error.message);
  await reajustarPedidoDoAdiantamento((atual as AdiantamentoFornecedor | null)?.pedido_compra_id);
}

/** Títulos do CP com NF e saldo em aberto (total ou parcial) do fornecedor do adiantamento, em todas as fazendas do
 *  cliente — opções do campo "NF" ao aplicar o adiantamento (25/11/2026). A regra final é do banco
 *  (adiantamentos_disponiveis_cp), conferida de novo ao aplicar. */
export type TituloNfAberto = { id: string; nf: string; descricao: string; vencimento: string | null; saldo: number; parcial: boolean; fazenda_id: string };
export async function listarNfsAbertasDoFornecedor(fazendaIds: string[], a: Pick<AdiantamentoFornecedor, "pessoa_id" | "moeda">): Promise<TituloNfAberto[]> {
  if (!a.pessoa_id || !fazendaIds.length) return [];
  // Mesmo CPF/CNPJ em outro cadastro de pessoa também vale (mesma regra do banco)
  const { data: p } = await supabase.from("pessoas").select("cpf_cnpj").eq("id", a.pessoa_id).maybeSingle();
  const doc = String(p?.cpf_cnpj ?? "").replace(/\D/g, "");
  let pessoaIds = [a.pessoa_id];
  if (doc.length === 11 || doc.length === 14) {
    const fmt = doc.length === 11 ? doc.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : doc.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
    const { data: ps } = await supabase.from("pessoas").select("id").in("cpf_cnpj", [doc, fmt]);
    pessoaIds = [...new Set([a.pessoa_id, ...(ps ?? []).map(x => x.id as string)])];
  }
  const { data, error } = await supabase.from("lancamentos")
    .select("id,fazenda_id,descricao,data_vencimento,valor,valor_pago,moeda,nfe_numero,numero_documento,nf_entrada_id,origem_lancamento,natureza,lote_id,fatura_cartao_id,contrato_financeiro_id,titulo_origem_id")
    .in("fazenda_id", fazendaIds).in("pessoa_id", pessoaIds).eq("tipo", "pagar")
    .in("status", ["em_aberto", "vencido", "vencendo", "parcial"]).order("data_vencimento").limit(500);
  if (error) throw error;
  return (data ?? [])
    .filter(t => (t.natureza ?? "real") !== "previsao" && !t.lote_id && !t.fatura_cartao_id && !t.contrato_financeiro_id && !(Number(t.valor_pago ?? 0) > 0)
      && (t.moeda ?? "BRL") === (a.moeda ?? "BRL") && !(t.origem_lancamento === "pedido_compra" && !t.nf_entrada_id)
      && !!(t.nfe_numero || t.nf_entrada_id || (/^nf/.test(t.origem_lancamento ?? "") && t.numero_documento)))
    .map(t => ({ id: t.id, fazenda_id: t.fazenda_id, nf: String(t.nfe_numero || t.numero_documento || ""), descricao: t.descricao ?? "",
      vencimento: t.data_vencimento ?? null, saldo: Number(t.valor ?? 0), parcial: !!t.titulo_origem_id }));
}

export async function aplicarAdiantamento(
  adiantamento: AdiantamentoFornecedor,
  valorAplicado: number,
  dataAplicacao: string,
  descricao: string,
  nrNf?: string,
  nfEntradaId?: string,
  lancamentoId?: string,
): Promise<AdiantamentoAplicacao> {
  let q = supabase.from("lancamentos").select("id,nf_entrada_id,cotacao_usd,moeda")
    .eq("tipo", "pagar").in("status", ["em_aberto", "vencido", "vencendo", "parcial"]);
  if (lancamentoId) q = q.eq("id", lancamentoId); // título escolhido na lista de NFs em aberto do fornecedor
  else if (nfEntradaId) q = q.eq("fazenda_id", adiantamento.fazenda_id).eq("nf_entrada_id", nfEntradaId);
  else if (nrNf) {
    const { data: nfs, error } = await supabase.from("nf_entradas").select("id")
      .eq("fazenda_id", adiantamento.fazenda_id).eq("numero", nrNf);
    if (error) throw error;
    q = q.eq("fazenda_id", adiantamento.fazenda_id).in("nf_entrada_id", (nfs ?? []).map(n => n.id));
  } else throw new Error("Informe a NF ou aplique o crédito diretamente na baixa do CP. Uma anotação isolada não abate o financeiro.");
  const { data: titulos, error } = await q;
  if (error) throw error;
  if (titulos?.length !== 1) throw new Error("Selecione o título na tela de Contas a Pagar e use Aplicar adiantamento na baixa (NF sem título único em aberto).");
  const cp = titulos[0];
  const cot = cp.moeda === "USD" ? Number(cp.cotacao_usd) : 1;
  if (!(cot > 0)) throw new Error("Informe a cotação na baixa do CP para aplicar este adiantamento.");
  await aplicarAdiantamentoEmCP(adiantamento.id, cp.id, valorAplicado * cot, dataAplicacao, descricao, cot);
  const { data: apl, error: erroApl } = await supabase.from("adiantamentos_aplicacoes").select("*")
    .eq("adiantamento_id", adiantamento.id).order("created_at", { ascending: false }).limit(1).single();
  if (erroApl) throw erroApl;
  return apl;
}

import type { ImovelUrbano } from "./supabase";

// ————————————————————————————————————————
// IMÓVEIS URBANOS
// ————————————————————————————————————————

export async function listarImoveisUrbanos(fazenda_id: string | string[]): Promise<ImovelUrbano[]> {
  const { data, error } = await supabase.from("imoveis_urbanos").select("*").in("fazenda_id", Array.isArray(fazenda_id) ? fazenda_id : [fazenda_id]).order("descricao");
  if (error) throw error;
  return data ?? [];
}

export async function criarImovelUrbano(i: Omit<ImovelUrbano, "id" | "created_at">): Promise<ImovelUrbano> {
  const { data, error } = await supabase.from("imoveis_urbanos").insert(i).select().single();
  if (error) throw error;
  return data;
}

export async function atualizarImovelUrbano(id: string, i: Partial<ImovelUrbano>): Promise<void> {
  const { error } = await supabase.from("imoveis_urbanos").update(i).eq("id", id);
  if (error) throw error;
}

export async function excluirImovelUrbano(id: string): Promise<void> {
  const { error } = await supabase.from("imoveis_urbanos").delete().eq("id", id);
  if (error) throw error;
}

// ————————————————————————————————————————
// SEEDER — Produtos Agrícolas Padrão
// ————————————————————————————————————————

const PRODUTOS_AGRICOLAS_PADRAO: {
  nome: string;
  subgrupo: string;
  unidade: string;
}[] = [
  { nome: "Soja Convencional",  subgrupo: "soja",        unidade: "sc" },
  { nome: "Soja Transgênica",   subgrupo: "soja",        unidade: "sc" },
  { nome: "Milho",              subgrupo: "milho",       unidade: "sc" },
  { nome: "Milho Pipoca",       subgrupo: "milho_pipoca",unidade: "sc" },
  { nome: "Algodão",            subgrupo: "algodao",     unidade: "@"  },
  { nome: "Gergelim",           subgrupo: "gergelim",    unidade: "kg" },
  { nome: "Trigo",              subgrupo: "trigo",       unidade: "sc" },
  { nome: "Girassol",           subgrupo: "girassol",    unidade: "kg" },
  { nome: "Brachiaria",         subgrupo: "brachiaria",  unidade: "sc" },
  { nome: "Sorgo",              subgrupo: "sorgo",       unidade: "sc" },
  { nome: "Milheto",            subgrupo: "milheto",     unidade: "sc" },
];

/**
 * "Carregar Padrões" de Produtos Agrícolas: cadastra os padrões que faltam (já com o NCM de grão) e completa o NCM
 * vazio dos produtos agrícolas do cliente pela tabela de referência — nunca troca um NCM já preenchido.
 */
export async function seederProdutosAgricolas(fazenda_id: string): Promise<{ novos: number; ncmPreenchidos: number }> {
  // O cadastro é do CLIENTE: confere os produtos de todas as fazendas dele (antes só a fazenda → repetia por fazenda).
  const { data: faz } = await supabase.from("fazendas").select("conta_id").eq("id", fazenda_id).maybeSingle();
  const { data: fzs } = faz?.conta_id ? await supabase.from("fazendas").select("id").eq("conta_id", faz.conta_id) : { data: [{ id: fazenda_id }] };
  const idsFaz = (fzs ?? []).map((f: { id: string }) => f.id);
  const { data: existentes } = await supabase
    .from("insumos")
    .select("id, nome, tipo, ativo, mesclado_em, ncm, categoria")
    .in("fazenda_id", idsFaz)
    .or("tipo.eq.produto,categoria.eq.produto_agricola");

  const novos = PRODUTOS_AGRICOLAS_PADRAO.filter(
    p => !itemDoCliente(((existentes ?? []) as { nome: string; tipo?: string | null }[]).filter(e => e.tipo === "produto"), p.nome, "produto")
  );
  if (novos.length) {
    const { error } = await supabase.from("insumos").insert(
      novos.map(p => ({
        fazenda_id,
        nome:           p.nome,
        categoria:      "produto_agricola",
        subgrupo:       p.subgrupo,
        unidade:        p.unidade,
        tipo:           "produto",
        ncm:            ncmPadraoDoProduto(p.nome)?.ncm.replace(/\D/g, "") || null,
        estoque:        0,
        estoque_minimo: 0,
        valor_unitario: 0,
      }))
    );
    if (error) throw error;
  }
  let ncmPreenchidos = 0;
  for (const e of (existentes ?? []) as { id: string; nome: string; ncm: string | null; categoria: string | null }[]) {
    if (e.categoria !== "produto_agricola" || (e.ncm ?? "").replace(/\D/g, "")) continue;
    const ref = ncmPadraoDoProduto(e.nome);
    if (!ref) continue;
    const { error } = await supabase.from("insumos").update({ ncm: ref.ncm.replace(/\D/g, "") }).eq("id", e.id);
    if (!error) ncmPreenchidos++;
  }
  return { novos: novos.length, ncmPreenchidos };
}

// ═══════════════════════════════════════════
// PARCERIAS AGRÍCOLAS & GRUPOS ECONÔMICOS
// ═══════════════════════════════════════════

import type {
  Parceria, ParceriaParticipante, ParceriaArea,
  ParceriaDistribuicao, ParceriaApuracao, ParceriaApuracaoCota,
  GrupoEconomico, GrupoEconomicoMembro,
} from "./supabase";

// ── Parcerias ──────────────────────────────

export async function listarParcerias(conta_id: string): Promise<Parceria[]> {
  const { data, error } = await supabase
    .from("parcerias")
    .select("*")
    .eq("conta_id", conta_id)
    .order("nome");
  if (error) throw error;
  return data ?? [];
}

export async function salvarParceria(
  p: Omit<Parceria, "id" | "created_at"> & { id?: string }
): Promise<Parceria> {
  const { id, ...campos } = p;
  if (id) {
    const { data, error } = await supabase.from("parcerias").update(campos).eq("id", id).select().single();
    if (error) throw error;
    return data;
  }
  const { data, error } = await supabase.from("parcerias").insert(campos).select().single();
  if (error) throw error;
  return data;
}

export async function excluirParceria(id: string): Promise<void> {
  const { error } = await supabase.from("parcerias").delete().eq("id", id);
  if (error) throw error;
}

// ── Participantes ──────────────────────────

export async function listarParticipantes(parceria_id: string): Promise<ParceriaParticipante[]> {
  const { data, error } = await supabase
    .from("parceria_participantes")
    .select("*, produtor:produtores(nome, cpf_cnpj)")
    .eq("parceria_id", parceria_id)
    .order("percentual", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function salvarParticipantes(
  parceria_id: string,
  participantes: Array<Omit<ParceriaParticipante, "id" | "created_at" | "produtor"> & { id?: string }>
): Promise<void> {
  const { data: existentes } = await supabase
    .from("parceria_participantes").select("id").eq("parceria_id", parceria_id);

  const idsEnviados = participantes.filter(p => p.id).map(p => p.id!);
  const idsRemover = (existentes ?? []).map((e: { id: string }) => e.id).filter((id: string) => !idsEnviados.includes(id));

  if (idsRemover.length > 0) {
    await falharSeErro(supabase.from("parceria_participantes").delete().in("id", idsRemover), "excluir parceria_participantes");
  }
  for (const pt of participantes) {
    const { id, ...campos } = { ...pt, parceria_id };
    if (id) {
      await supabase.from("parceria_participantes").update(campos).eq("id", id);
    } else {
      await supabase.from("parceria_participantes").insert(campos);
    }
  }
}

// ── Áreas vinculadas ───────────────────────

export async function listarAreasParcerias(parceria_id: string): Promise<ParceriaArea[]> {
  const { data, error } = await supabase
    .from("parceria_areas")
    .select("*, talhao:talhoes(nome, area_ha), ciclo:ciclos(descricao)")
    .eq("parceria_id", parceria_id);
  if (error) throw error;
  return data ?? [];
}

export async function salvarAreasParcerias(
  parceria_id: string,
  areas: Array<Omit<ParceriaArea, "id" | "created_at" | "talhao" | "ciclo"> & { id?: string }>
): Promise<void> {
  await falharSeErro(supabase.from("parceria_areas").delete().eq("parceria_id", parceria_id), "excluir parceria_areas");
  if (areas.length > 0) {
    await supabase.from("parceria_areas").insert(areas.map(a => ({ ...a, parceria_id })));
  }
}

// ── Distribuição de custos ─────────────────

export async function listarDistribuicao(parceria_id: string): Promise<ParceriaDistribuicao[]> {
  const { data, error } = await supabase
    .from("parceria_distribuicao")
    .select("*")
    .eq("parceria_id", parceria_id);
  if (error) throw error;
  return data ?? [];
}

export async function salvarDistribuicao(
  parceria_id: string,
  regras: Array<Omit<ParceriaDistribuicao, "id"> & { id?: string }>
): Promise<void> {
  await falharSeErro(supabase.from("parceria_distribuicao").delete().eq("parceria_id", parceria_id), "excluir parceria_distribuicao");
  if (regras.length > 0) {
    await supabase.from("parceria_distribuicao").insert(
      regras.map(({ id: _id, ...r }) => ({ ...r, parceria_id }))
    );
  }
}

// ── Apuração de resultado ──────────────────

export async function listarApuracoes(parceria_id: string): Promise<ParceriaApuracao[]> {
  const { data, error } = await supabase
    .from("parceria_apuracoes")
    .select("*")
    .eq("parceria_id", parceria_id)
    .order("data_apuracao", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function salvarApuracao(
  apuracao: Omit<ParceriaApuracao, "id" | "created_at"> & { id?: string },
  cotas: Array<Omit<ParceriaApuracaoCota, "id">>
): Promise<string> {
  const { id, ...campos } = apuracao;
  let apuracaoId = id;
  if (apuracaoId) {
    await supabase.from("parceria_apuracoes").update(campos).eq("id", apuracaoId);
    await falharSeErro(supabase.from("parceria_apuracao_cotas").delete().eq("apuracao_id", apuracaoId), "excluir parceria_apuracao_cotas");
  } else {
    const { data, error } = await supabase.from("parceria_apuracoes").insert(campos).select("id").single();
    if (error) throw error;
    apuracaoId = data.id;
  }
  if (cotas.length > 0) {
    await supabase.from("parceria_apuracao_cotas").insert(
      cotas.map(c => ({ ...c, apuracao_id: apuracaoId }))
    );
  }
  return apuracaoId!;
}

export async function listarCotasApuracao(apuracao_id: string): Promise<ParceriaApuracaoCota[]> {
  const { data, error } = await supabase
    .from("parceria_apuracao_cotas").select("*").eq("apuracao_id", apuracao_id);
  if (error) throw error;
  return data ?? [];
}

// ── Grupos Econômicos ──────────────────────

export async function listarGruposEconomicos(conta_id: string): Promise<GrupoEconomico[]> {
  const { data, error } = await supabase
    .from("grupos_economicos").select("*").eq("conta_id", conta_id).order("nome");
  if (error) throw error;
  return data ?? [];
}

export async function salvarGrupoEconomico(
  g: Omit<GrupoEconomico, "id" | "created_at"> & { id?: string }
): Promise<GrupoEconomico> {
  const { id, ...campos } = g;
  if (id) {
    const { data, error } = await supabase.from("grupos_economicos").update(campos).eq("id", id).select().single();
    if (error) throw error;
    return data;
  }
  const { data, error } = await supabase.from("grupos_economicos").insert(campos).select().single();
  if (error) throw error;
  return data;
}

export async function excluirGrupoEconomico(id: string): Promise<void> {
  const { error } = await supabase.from("grupos_economicos").delete().eq("id", id);
  if (error) throw error;
}

export async function listarMembrosGrupo(grupo_id: string): Promise<GrupoEconomicoMembro[]> {
  const { data, error } = await supabase
    .from("grupo_economico_membros")
    .select("*, fazenda:fazendas(nome), produtor:produtores(nome, cpf_cnpj)")
    .eq("grupo_id", grupo_id);
  if (error) throw error;
  return data ?? [];
}

export async function salvarMembrosGrupo(
  grupo_id: string,
  membros: Array<Omit<GrupoEconomicoMembro, "id" | "created_at" | "fazenda" | "produtor"> & { id?: string }>
): Promise<void> {
  await falharSeErro(supabase.from("grupo_economico_membros").delete().eq("grupo_id", grupo_id), "excluir grupo_economico_membros");
  if (membros.length > 0) {
    await supabase.from("grupo_economico_membros").insert(
      membros.map(({ id: _id, ...m }) => ({ ...m, grupo_id }))
    );
  }
}

// Calcula rateio de uma apuração conforme regras de distribuição
export function calcularCotas(
  participantes: ParceriaParticipante[],
  distribuicao: ParceriaDistribuicao[],
  receita: number,
  custos: Record<string, number>,
): ParceriaApuracaoCota[] {
  const cotas: ParceriaApuracaoCota[] = participantes.map(pt => ({
    id: "",
    apuracao_id: "",
    participante_id: pt.id,
    receita_cota: 0,
    custo_cota: 0,
    resultado_cota: 0,
    lancado_sped: false,
  }));

  for (const cota of cotas) {
    const pt = participantes.find(p => p.id === cota.participante_id)!;
    cota.receita_cota = receita * (pt.percentual / 100);
  }

  for (const [tipoCusto, valorCusto] of Object.entries(custos)) {
    for (const cota of cotas) {
      const pt = participantes.find(p => p.id === cota.participante_id)!;
      const regra = distribuicao.find(d => d.participante_id === pt.id && d.tipo_custo === tipoCusto)
                 ?? distribuicao.find(d => d.participante_id === pt.id && d.tipo_custo === "todos");
      const pct = regra ? regra.percentual : pt.percentual;
      cota.custo_cota += valorCusto * (pct / 100);
    }
  }

  for (const cota of cotas) {
    cota.resultado_cota = cota.receita_cota - cota.custo_cota;
  }
  return cotas;
}

// ————————————————————————————————————————
// UTILITÁRIOS
// ————————————————————————————————————————

/** ID fixo da fazenda demo — substituir por auth.user() quando implementar login */
export const FAZENDA_ID = "00000000-0000-0000-0000-000000000001";

// ————————————————————————————————————————
// ROMANEIOS DE ENTRADA
// ————————————————————————————————————————

export async function listarRomaneiosEntrada(fazenda_id: string): Promise<RomaneioEntrada[]> {
  const { data, error } = await supabase
    .from("romaneios_entrada")
    .select("*")
    .eq("fazenda_id", fazenda_id)
    .order("data", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function criarRomaneioEntrada(r: Omit<RomaneioEntrada, "id" | "created_at" | "peso_liquido_kg">): Promise<RomaneioEntrada> {
  const { data, error } = await supabase.from("romaneios_entrada").insert(r).select().single();
  if (error) throw error;
  return data;
}

export async function atualizarRomaneioEntrada(id: string, r: Partial<Omit<RomaneioEntrada, "id" | "created_at" | "peso_liquido_kg">>): Promise<void> {
  const { error } = await supabase.from("romaneios_entrada").update(r).eq("id", id);
  if (error) throw error;
}

export async function excluirRomaneioEntrada(id: string): Promise<void> {
  // Romaneio com entrada no estoque não é apagado direto: a movimentação ficaria solta (FK ON DELETE SET NULL) e os
  // grãos continuariam no saldo. Estornar antes (lib/estoque/estorno-romaneio.ts).
  const { data: movs, error: errMov } = await supabase.from("movimentacoes_estoque").select("id").eq("romaneio_entrada_id", id).limit(1);
  if (errMov) throw errMov;
  if (movs?.length) throw new Error("Este romaneio já deu entrada no estoque. Estorne a entrada antes de excluir.");
  const { error } = await supabase.from("romaneios_entrada").delete().eq("id", id);
  if (error) throw error;
}

// ————————————————————————————————————————
// VARIANTES MULTI-FAZENDA (DaConta) — carregam de todas as fazendas da conta
// ————————————————————————————————————————

export async function listarPlantiosDaConta(fazenda_id_fallback?: string | null): Promise<Plantio[]> {
  const ids = await resolverFazendaIdsDaConta(fazenda_id_fallback);
  if (!ids.length) return [];
  const { data, error } = await supabase.from("plantios").select("*").in("fazenda_id", ids).order("data_plantio", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function listarPulverizacoesDaConta(fazenda_id_fallback?: string | null): Promise<PulverizacaoOp[]> {
  const ids = await resolverFazendaIdsDaConta(fazenda_id_fallback);
  if (!ids.length) return [];
  const { data, error } = await supabase.from("pulverizacoes").select("*").in("fazenda_id", ids).order("data_inicio", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function listarColheitasDaConta(fazenda_id_fallback?: string | null): Promise<ColheitaRegistro[]> {
  const ids = await resolverFazendaIdsDaConta(fazenda_id_fallback);
  if (!ids.length) return [];
  const { data, error } = await supabase.from("colheitas").select("*").in("fazenda_id", ids).order("data_colheita", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function listarAdubacoesDaConta(fazenda_id_fallback?: string | null): Promise<AdubacaoBase[]> {
  const ids = await resolverFazendaIdsDaConta(fazenda_id_fallback);
  if (!ids.length) return [];
  const { data, error } = await supabase.from("adubacoes_base").select("*").in("fazenda_id", ids).order("data_aplicacao", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function listarCorrecoesDaConta(fazenda_id_fallback?: string | null): Promise<CorrecaoSolo[]> {
  const ids = await resolverFazendaIdsDaConta(fazenda_id_fallback);
  if (!ids.length) return [];
  const { data, error } = await supabase.from("correcoes_solo").select("*").in("fazenda_id", ids).order("data_aplicacao", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function listarPedidosCompraDaConta(fazenda_id_fallback?: string | null): Promise<PedidoCompra[]> {
  const ids = await resolverFazendaIdsDaConta(fazenda_id_fallback);
  if (!ids.length) return [];
  const { data, error } = await supabase.from("pedidos_compra").select("*").in("fazenda_id", ids).order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/**
 * Lista pedidos de compra já com fornecedor/produtor/ano-safra/ciclo/operação
 * resolvidos e totais de NF calculados — lê direto rel_pedidos_compra
 * (Seções 310/311/320), tabela física sincronizada por trigger a partir de
 * pedidos_compra. Usada na GRID/filtro de /compras no lugar do antigo
 * listarPedidosCompraDaConta — editar um pedido específico sempre busca o
 * registro completo fresco via buscarPedidoCompraPorId, nunca a partir
 * desta lista (rel_pedidos_compra é só exibição, não tem os campos de
 * escrita do pedido completo).
 */
export async function listarPedidosCompraRelDaConta(fazenda_id_fallback?: string | null): Promise<import("./supabase").RelPedidoCompra[]> {
  const ids = await resolverFazendaIdsDaConta(fazenda_id_fallback);
  if (!ids.length) return [];
  const { data, error } = await supabase.from("rel_pedidos_compra").select("*").in("fazenda_id", ids).order("numero", { ascending: false });
  if (error) throw error;
  return (data ?? []) as import("./supabase").RelPedidoCompra[];
}

/** Busca o registro COMPLETO de um pedido de compra por id — usado ao abrir
 * um pedido pra editar (nunca usa os campos reduzidos de rel_pedidos_compra). */
export async function buscarPedidoCompraPorId(id: string): Promise<PedidoCompra | null> {
  const { data, error } = await supabase.from("pedidos_compra").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data ?? null;
}

export async function listarRomaneiosEntradaDaColheita(colheita_id: string): Promise<RomaneioEntrada[]> {
  const { data, error } = await supabase
    .from("romaneios_entrada")
    .select("*")
    .eq("colheita_id", colheita_id)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/** Romaneios confirmados das colheitas informadas — base dos totais do card (lib/colheita/totais.ts). Paginado. */
export async function listarRomaneiosConfirmadosDasColheitas(colheita_ids: string[]): Promise<(RomaneioParaTotal & { id: string; colheita_id: string | null })[]> {
  const out: (RomaneioParaTotal & { id: string; colheita_id: string | null })[] = [];
  for (let i = 0; i < colheita_ids.length; i += 150) {
    const lote = colheita_ids.slice(i, i + 150);
    for (let o = 0; ; o += 1000) {
      const { data, error } = await supabase.from("romaneios_entrada")
        .select("id, colheita_id, status, status_campo, sacas, peso_bruto_kg, tara_kg, peso_liquido_kg, peso_classificado_kg, umidade_pct, impureza_pct, avariados_pct")
        .in("colheita_id", lote).eq("status", "confirmado").order("id").range(o, o + 999);
      if (error) throw error;
      out.push(...(data ?? []));
      if ((data ?? []).length < 1000) break;
    }
  }
  return out;
}

export async function listarRomaneiosEntradaDaConta(fazenda_id_fallback?: string | null): Promise<RomaneioEntrada[]> {
  const ids = await resolverFazendaIdsDaConta(fazenda_id_fallback);
  if (!ids.length) return [];
  const { data, error } = await supabase.from("romaneios_entrada").select("*").in("fazenda_id", ids).order("data", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function confirmarRomaneioEntrada(
  romaneio: RomaneioEntrada,
  fazenda_id: string,
): Promise<void> {
  if (romaneio.entrada_estoque) return; // idempotente
  // Antes confirmava em silêncio sem gerar estoque quando faltava produto/depósito.
  if (!romaneio.insumo_id || !romaneio.deposito_id) {
    throw new Error("Romaneio sem produto ou depósito: informe os dois para gerar a entrada no estoque.");
  }
  const pl    = (romaneio.peso_bruto_kg ?? 0) - (romaneio.tara_kg ?? 0);
  const sacas = romaneio.sacas ?? pl / 60;

  // Movimentação de estoque: entrada.
  // Achado real 28/09/2026: este insert usava 3 colunas que não existem em movimentacoes_estoque
  // ("unidade", "custo_unitario", "referencia_id" — os nomes certos são "valor_unitario" e a nova
  // "romaneio_entrada_id") e buscava custo médio numa tabela "estoque" que também não existe (o
  // custo médio mora em insumos.custo_medio). O erro do insert nunca era checado, então a falha
  // era silenciosa: o romaneio ficava "Confirmado" com entrada_estoque=true, mas NENHUMA
  // movimentação era criada — Kardex e Estoque não mostravam nada. Corrigido, com o erro agora
  // propagando (se falhar, o romaneio não é marcado como confirmado).
  if (romaneio.insumo_id && romaneio.deposito_id) {
    const { data: ins } = await supabase.from("insumos").select("custo_medio").eq("id", romaneio.insumo_id).maybeSingle();
    const { error: errMov } = await supabase.from("movimentacoes_estoque").insert({
      fazenda_id,
      insumo_id:            romaneio.insumo_id,
      deposito_id:          romaneio.deposito_id,
      tipo:                 "entrada",
      quantidade:           sacas,
      valor_unitario:       ins?.custo_medio ?? 0,
      data:                 romaneio.data,
      origem:               romaneio.tipo === "proprio" ? "romaneio_entrada_proprio" : "romaneio_entrada_terceiro",
      romaneio_entrada_id:  romaneio.id,
      observacao:           romaneio.obs ?? undefined,
    });
    if (errMov) throw errMov;
  }
  // Marca como confirmado
  const { error } = await supabase
    .from("romaneios_entrada")
    .update({ status: "confirmado", entrada_estoque: true })
    .eq("id", romaneio.id);
  if (error) throw error;
}

// ─── Aplicação Aérea ─────────────────────────────────────────────────────────

export async function listarEmpresasAplicadoras(conta_id: string): Promise<EmpresaAplicadora[]> {
  const { data, error } = await supabase
    .from("empresas_aplicadoras")
    .select("*")
    .eq("conta_id", conta_id)
    .eq("ativo", true)
    .order("razao_social");
  if (error) throw error;
  return data ?? [];
}

export async function salvarEmpresaAplicadora(e: Omit<EmpresaAplicadora, "id" | "created_at"> & { id?: string }): Promise<EmpresaAplicadora> {
  if (e.id) {
    const { id, ...rest } = e as EmpresaAplicadora;
    const { data, error } = await supabase.from("empresas_aplicadoras").update(rest).eq("id", id).select().single();
    if (error) throw error;
    return data;
  }
  const { data, error } = await supabase.from("empresas_aplicadoras").insert(e).select().single();
  if (error) throw error;
  return data;
}

export async function excluirEmpresaAplicadora(id: string): Promise<void> {
  const { error } = await supabase.from("empresas_aplicadoras").update({ ativo: false }).eq("id", id);
  if (error) throw error;
}

export async function listarAplicacoesAereas(fazenda_id: string): Promise<AplicacaoAerea[]> {
  const { data, error } = await supabase
    .from("aplicacoes_aereas")
    .select("*, empresa_aplicadora:empresa_aplicadora_id(razao_social), ciclo:ciclo_id(cultura, descricao)")
    .eq("fazenda_id", fazenda_id)
    .order("data_aplicacao", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function listarAplicacoesAereasDaConta(fazenda_id_fallback?: string | null): Promise<AplicacaoAerea[]> {
  const { data: perfil } = await supabase.from("perfis").select("conta_id, fazenda_id").eq("user_id", (await supabase.auth.getUser()).data.user?.id ?? "").maybeSingle();
  const cid = perfil?.conta_id;
  if (!cid) return fazenda_id_fallback ? listarAplicacoesAereas(fazenda_id_fallback) : [];
  const { data: fazendas } = await supabase.from("fazendas").select("id").eq("conta_id", cid);
  const ids = (fazendas ?? []).map(f => f.id);
  if (!ids.length) return [];
  const { data, error } = await supabase
    .from("aplicacoes_aereas")
    .select("*, empresa_aplicadora:empresa_aplicadora_id(razao_social), ciclo:ciclo_id(cultura, descricao)")
    .in("fazenda_id", ids)
    .order("data_aplicacao", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function criarAplicacaoAerea(a: Omit<AplicacaoAerea, "id" | "created_at" | "empresa_aplicadora" | "ciclo">): Promise<AplicacaoAerea> {
  const { data, error } = await supabase.from("aplicacoes_aereas").insert(a).select().single();
  if (error) throw error;
  return data;
}

export async function atualizarAplicacaoAerea(id: string, a: Partial<AplicacaoAerea>): Promise<void> {
  const { error } = await supabase.from("aplicacoes_aereas").update(a).eq("id", id);
  if (error) throw error;
}

export async function excluirAplicacaoAerea(id: string): Promise<void> {
  const { error } = await supabase.from("aplicacoes_aereas").delete().eq("id", id);
  if (error) throw error;
}

export async function listarAplicacaoAereaTalhoes(aplicacao_id: string): Promise<AplicacaoAereaTalhao[]> {
  const { data, error } = await supabase
    .from("aplicacoes_aereas_talhoes")
    .select("*, talhao:talhao_id(nome, area_ha)")
    .eq("aplicacao_id", aplicacao_id);
  if (error) throw error;
  return data ?? [];
}

export async function salvarAplicacaoAereaTalhoes(aplicacao_id: string, talhoes: { talhao_id: string; area_ha: number }[]): Promise<void> {
  await falharSeErro(supabase.from("aplicacoes_aereas_talhoes").delete().eq("aplicacao_id", aplicacao_id), "excluir aplicacoes_aereas_talhoes");
  if (!talhoes.length) return;
  const rows = talhoes.map(t => ({ aplicacao_id, talhao_id: t.talhao_id, area_ha: t.area_ha }));
  const { error } = await supabase.from("aplicacoes_aereas_talhoes").insert(rows);
  if (error) throw error;
}

export async function listarAplicacaoAereaItens(aplicacao_id: string): Promise<AplicacaoAereaItem[]> {
  const { data, error } = await supabase.from("aplicacoes_aereas_itens").select("*").eq("aplicacao_id", aplicacao_id).order("nome_produto");
  if (error) throw error;
  return data ?? [];
}

export async function salvarAplicacaoAereaItens(aplicacao_id: string, fazenda_id: string, itens: Omit<AplicacaoAereaItem, "id" | "aplicacao_id" | "fazenda_id">[]): Promise<void> {
  await falharSeErro(supabase.from("aplicacoes_aereas_itens").delete().eq("aplicacao_id", aplicacao_id), "excluir aplicacoes_aereas_itens");
  if (!itens.length) return;
  const rows = itens.map(i => ({ ...i, aplicacao_id, fazenda_id }));
  const { error } = await supabase.from("aplicacoes_aereas_itens").insert(rows);
  if (error) throw error;
}

// ─── Tratamento de Sementes ───────────────────────────────────────────────────

import type {
  TratamentoSemente,
  TratamentoSementeItem,
  TratamentoReceita,
  TratamentoReceitaItem,
} from "./supabase";

export async function listarTratamentos(fazenda_id: string): Promise<TratamentoSemente[]> {
  const { data, error } = await supabase
    .from("tratamento_sementes")
    .select("*, tratamento_sementes_itens(*)")
    .eq("fazenda_id", fazenda_id)
    .order("numero", { ascending: false });
  if (error) throw error;
  return (data ?? []) as TratamentoSemente[];
}

export async function criarTratamento(
  fazenda_id: string,
  dados: Omit<TratamentoSemente, "id" | "fazenda_id" | "created_at" | "tratamento_sementes_itens">,
): Promise<TratamentoSemente> {
  const { data, error } = await supabase
    .from("tratamento_sementes")
    .insert({ ...dados, fazenda_id })
    .select()
    .single();
  if (error) throw error;
  return data as TratamentoSemente;
}

export async function atualizarTratamento(
  id: string,
  dados: Partial<Omit<TratamentoSemente, "id" | "fazenda_id" | "created_at" | "tratamento_sementes_itens">>,
): Promise<void> {
  const { error } = await supabase
    .from("tratamento_sementes")
    .update({ ...dados, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

export async function excluirTratamento(id: string): Promise<void> {
  const { error } = await supabase.from("tratamento_sementes").delete().eq("id", id);
  if (error) throw error;
}

export async function salvarItensTratamento(
  tratamento_id: string,
  itens: Omit<TratamentoSementeItem, "id" | "tratamento_id" | "created_at">[],
): Promise<void> {
  await falharSeErro(supabase.from("tratamento_sementes_itens").delete().eq("tratamento_id", tratamento_id), "excluir tratamento_sementes_itens");
  if (!itens.length) return;
  const rows = itens.map((it, i) => ({ ...it, tratamento_id, ordem: i }));
  const { error } = await supabase.from("tratamento_sementes_itens").insert(rows);
  if (error) throw error;
}

export async function listarReceitas(fazenda_id: string): Promise<TratamentoReceita[]> {
  const { data, error } = await supabase
    .from("tratamento_receitas")
    .select("*, tratamento_receitas_itens(*)")
    .eq("fazenda_id", fazenda_id)
    .order("nome");
  if (error) throw error;
  return (data ?? []) as TratamentoReceita[];
}

export async function salvarReceita(
  fazenda_id: string,
  dados: Omit<TratamentoReceita, "id" | "fazenda_id" | "created_at" | "tratamento_receitas_itens">,
  itens: Omit<TratamentoReceitaItem, "id" | "receita_id" | "created_at">[],
): Promise<TratamentoReceita> {
  const { data, error } = await supabase
    .from("tratamento_receitas")
    .insert({ ...dados, fazenda_id })
    .select()
    .single();
  if (error) throw error;
  const receita = data as TratamentoReceita;
  if (itens.length > 0) {
    const rows = itens.map((it, i) => ({ ...it, receita_id: receita.id, ordem: i }));
    await supabase.from("tratamento_receitas_itens").insert(rows);
  }
  return receita;
}

export async function atualizarReceita(
  id: string,
  dados: Partial<Omit<TratamentoReceita, "id" | "fazenda_id" | "created_at" | "tratamento_receitas_itens">>,
  itens: Omit<TratamentoReceitaItem, "id" | "receita_id" | "created_at">[],
): Promise<void> {
  const { error } = await supabase.from("tratamento_receitas").update(dados).eq("id", id);
  if (error) throw error;
  await falharSeErro(supabase.from("tratamento_receitas_itens").delete().eq("receita_id", id), "excluir tratamento_receitas_itens");
  if (itens.length > 0) {
    const rows = itens.map((it, i) => ({ ...it, receita_id: id, ordem: i }));
    await supabase.from("tratamento_receitas_itens").insert(rows);
  }
}

export async function excluirReceita(id: string): Promise<void> {
  const { error } = await supabase.from("tratamento_receitas").delete().eq("id", id);
  if (error) throw error;
}

// ─── NF Remessas Logísticas ──────────────────────────────────────────────────

import type { NfRemessaLogistica } from "./supabase";

export async function listarNfRemessasLogisticas(
  contaId: string,
): Promise<NfRemessaLogistica[]> {
  const fazIds = await supabase
    .from("fazendas")
    .select("id")
    .eq("conta_id", contaId);
  const ids = (fazIds.data ?? []).map((f: { id: string }) => f.id);
  if (!ids.length) return [];

  const { data, error } = await supabase
    .from("nf_remessas_logisticas")
    .select("*")
    .in("fazenda_id", ids)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as NfRemessaLogistica[];
}

export async function criarNfRemessaLogistica(
  dados: Omit<NfRemessaLogistica, "id" | "created_at">,
): Promise<NfRemessaLogistica> {
  const { data, error } = await supabase
    .from("nf_remessas_logisticas")
    .insert(dados)
    .select("*")
    .single();
  if (error) throw error;
  return data as NfRemessaLogistica;
}

export async function atualizarNfRemessaLogistica(
  id: string,
  dados: Partial<Omit<NfRemessaLogistica, "id" | "created_at">>,
): Promise<void> {
  const { error } = await supabase
    .from("nf_remessas_logisticas")
    .update(dados)
    .eq("id", id);
  if (error) throw error;
}

// ════════════════════════════════════════════════════════════
// TRANSFERÊNCIA DE MÁQUINAS E EQUIPAMENTOS (Remessa/Retorno)
// ════════════════════════════════════════════════════════════
import type { TransferenciaMaquina } from "./supabase";
import { CFOPS_BEM_SEM_PAGAMENTO, CFOPS_RETORNO_ARMAZENAGEM } from "./cfop-imobilizado";
import { valorEmMaos } from "./folha-calculo";

export async function listarTransferenciasMaquinas(contaId: string): Promise<TransferenciaMaquina[]> {
  const { data: fazIds } = await supabase.from("fazendas").select("id").eq("conta_id", contaId);
  const ids = (fazIds ?? []).map((f: { id: string }) => f.id);
  if (!ids.length) return [];
  const { data, error } = await supabase
    .from("transferencias_maquinas")
    .select("*")
    .in("fazenda_id", ids)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as TransferenciaMaquina[];
}

export async function criarTransferenciaMaquina(
  dados: Omit<TransferenciaMaquina, "id" | "created_at">,
): Promise<TransferenciaMaquina> {
  const { data, error } = await supabase.from("transferencias_maquinas").insert(dados).select("*").single();
  if (error) throw error;
  return data as TransferenciaMaquina;
}

export async function atualizarTransferenciaMaquina(
  id: string,
  dados: Partial<Omit<TransferenciaMaquina, "id" | "created_at">>,
): Promise<void> {
  const { error } = await supabase.from("transferencias_maquinas").update(dados).eq("id", id);
  if (error) throw error;
}

// ════════════════════════════════════════════════════════════
// CARTÕES DE CRÉDITO
// ════════════════════════════════════════════════════════════

import type { CartaoCredito, FaturaCartao } from "./supabase";

export async function listarCartoesDaConta(contaId: string): Promise<CartaoCredito[]> {
  return cached(`cartoes:${contaId}`, async () => {
    const { data, error } = await supabase
      .from("cartoes_credito")
      .select("*")
      .eq("conta_id", contaId)
      .eq("ativo", true)
      .order("titular");
    if (error) throw error;
    return (data ?? []) as CartaoCredito[];
  });
}

export async function criarCartao(cartao: Omit<CartaoCredito, "id" | "created_at">): Promise<CartaoCredito> {
  const { data, error } = await supabase
    .from("cartoes_credito")
    .insert(cartao)
    .select()
    .single();
  if (error) throw error;
  invalidateCache("cartoes");
  return data as CartaoCredito;
}

export async function atualizarCartao(id: string, dados: Partial<CartaoCredito>): Promise<void> {
  const { error } = await supabase.from("cartoes_credito").update(dados).eq("id", id);
  if (error) throw error;
  invalidateCache("cartoes");
}

export async function excluirCartao(id: string): Promise<void> {
  const { error } = await supabase.from("cartoes_credito").update({ ativo: false }).eq("id", id);
  if (error) throw error;
  invalidateCache("cartoes");
}

// Calcula a competência (mes/ano) de uma fatura dado o cartão e a data da compra
export function competenciaFatura(cartao: CartaoCredito, dataCompra: string): { mes: number; ano: number } {
  const d = new Date(dataCompra + "T12:00:00");
  const dia = d.getDate();
  if (dia <= cartao.dia_fechamento) {
    return { mes: d.getMonth() + 1, ano: d.getFullYear() };
  }
  // passou do fechamento → próxima fatura
  const prox = new Date(d.getFullYear(), d.getMonth() + 1, 1);
  return { mes: prox.getMonth() + 1, ano: prox.getFullYear() };
}

// Datas de fechamento e vencimento para uma competência
function datasCompetencia(cartao: CartaoCredito, mes: number, ano: number) {
  const anoFech = ano;
  const mesFech = mes;
  const diaFech = Math.min(cartao.dia_fechamento, new Date(anoFech, mesFech, 0).getDate());
  const dataFechamento = `${anoFech}-${String(mesFech).padStart(2,"0")}-${String(diaFech).padStart(2,"0")}`;

  // Vencimento = dia_vencimento do mês seguinte
  const mesVenc = mes === 12 ? 1 : mes + 1;
  const anoVenc = mes === 12 ? ano + 1 : ano;
  const diaVenc = Math.min(cartao.dia_vencimento, new Date(anoVenc, mesVenc, 0).getDate());
  const dataVencimento = `${anoVenc}-${String(mesVenc).padStart(2,"0")}-${String(diaVenc).padStart(2,"0")}`;
  return { dataFechamento, dataVencimento };
}

// Obtém ou cria a fatura do mês correto e adiciona o valor ao total
export async function vincularLancamentoFatura(
  lancamentoId: string,
  cartao: CartaoCredito,
  dataCompra: string,
  valor: number,
  contaId: string,
  fazendaId: string,
): Promise<FaturaCartao> {
  const { mes, ano } = competenciaFatura(cartao, dataCompra);
  const { dataFechamento, dataVencimento } = datasCompetencia(cartao, mes, ano);

  // Upsert da fatura
  const { data: fatura, error: errFatura } = await supabase
    .from("faturas_cartao")
    .upsert(
      { cartao_id: cartao.id, conta_id: contaId, fazenda_id: fazendaId, mes, ano, data_fechamento: dataFechamento, data_vencimento: dataVencimento },
      { onConflict: "cartao_id,mes,ano", ignoreDuplicates: false }
    )
    .select()
    .single();
  if (errFatura) throw errFatura;

  // Soma o valor deste lançamento ao total acumulado da fatura. Sem RPC
  // atômico (nunca existiu de verdade no banco — achado real 08/10/2026: a
  // chamada supabase.rpc("incrementar_fatura_cartao", ...) sempre falhava
  // silenciosamente e caía neste mesmo update manual) — aceitável pro volume
  // de uso (lançamento manual, não há concorrência real).
  void valor;
  // Vincula o lançamento à fatura
  await supabase
    .from("lancamentos")
    .update({ cartao_id: cartao.id, fatura_cartao_id: fatura.id })
    .eq("id", lancamentoId);

  // Total da fatura = soma dos títulos dela (no cartão). Antes só somava este valor ao total gravado — e nada
  // descontava quando um título era alterado/apagado (estorno de NF), deixando a fatura errada. Com a Seção 370 o
  // banco também recalcula sozinho a cada mudança.
  const { data: itens } = await supabase.from("lancamentos").select("valor").eq("fatura_cartao_id", fatura.id).eq("status", "cartao");
  const total = Math.round((itens ?? []).reduce((s2, i) => s2 + Number(i.valor ?? 0), 0) * 100) / 100;
  await supabase.from("faturas_cartao").update({ valor_total: total }).eq("id", fatura.id);

  return { ...(fatura as FaturaCartao), valor_total: total };
}

// Cria um lançamento de CP já "no cartão" — status 'cartao' (não é saldo em
// aberto do fornecedor, não movimenta conta bancária) e acumula o valor na
// fatura da competência certa, criando-a se necessário. Usado pelo modal de
// Novo Lançamento (Contas a Pagar) e, no futuro, pela NF de Produtos quando
// a forma de pagamento escolhida for Cartão de Crédito.
export async function criarLancamentoNoCartao(
  base: Omit<Lancamento, "id" | "created_at" | "status" | "cartao_id">,
  cartao: CartaoCredito,
  contaId: string,
): Promise<Lancamento> {
  const lanc = await criarLancamento({ ...base, status: "cartao", cartao_id: cartao.id });
  await vincularLancamentoFatura(lanc.id, cartao, base.data_vencimento, base.valor, contaId, base.fazenda_id);
  return lanc;
}

// "Pagar fatura" — o único evento que move dinheiro de verdade neste fluxo.
// Gera UM lançamento consolidado (já baixado, com conta bancária e data real
// de pagamento) pelo valor total acumulado da fatura, e fecha o círculo:
// fatura.lancamento_cp_id aponta pro lançamento, status vira 'paga'. Os
// lançamentos individuais que compuseram a fatura (status 'cartao') não são
// alterados — continuam servindo de detalhe/auditoria de o que formou esse
// total; o DRE já os reconhece pela OG de cada um, na data de cada compra.
export async function pagarFaturaCartao(
  fatura: FaturaCartao,
  cartao: CartaoCredito,
  contaBancaria: string,
  dataPagamento: string,
): Promise<Lancamento> {
  if (fatura.status === "paga") throw new Error("Esta fatura já foi paga.");
  const fazendaId = fatura.fazenda_id ?? cartao.fazenda_id;
  if (!fazendaId) throw new Error("Fatura sem fazenda vinculada.");
  const lanc = await criarLancamento({
    fazenda_id: fazendaId,
    tipo: "pagar",
    moeda: "BRL",
    descricao: `Fatura ${cartao.titular} — ${String(fatura.mes).padStart(2, "0")}/${fatura.ano}`,
    categoria: "Pagamento Cartão de Crédito",
    data_lancamento: dataPagamento,
    data_vencimento: fatura.data_vencimento,
    data_baixa: dataPagamento,
    valor: fatura.valor_total,
    valor_pago: fatura.valor_total,
    status: "baixado",
    auto: false,
    conta_bancaria: contaBancaria,
    cartao_id: cartao.id,
    origem_lancamento: "cartao_fatura",
  });
  await supabase
    .from("faturas_cartao")
    .update({ status: "paga", lancamento_cp_id: lanc.id })
    .eq("id", fatura.id);
  return lanc;
}

// Fecha automaticamente faturas 'aberta' cuja data_fechamento já passou — a
// próxima fatura (mês seguinte) nasce sozinha na primeira compra lançada
// nela, via vincularLancamentoFatura (upsert), não precisa ser criada aqui
// de antemão. Chamado ao carregar a tela de Cartões (sem cron — acordado
// como suficiente: "fechamento" só importa a próxima vez que alguém olhar
// a fatura ou tentar lançar uma compra nova).
export async function autoFecharFaturasVencidas(contaId: string): Promise<void> {
  const hoje = hojeLocal();
  await supabase
    .from("faturas_cartao")
    .update({ status: "fechada" })
    .eq("conta_id", contaId)
    .eq("status", "aberta")
    .lt("data_fechamento", hoje);
}

export async function listarFaturasDaConta(contaId: string): Promise<FaturaCartao[]> {
  const { data, error } = await supabase
    .from("faturas_cartao")
    .select("*, cartao:cartoes_credito(*)")
    .eq("conta_id", contaId)
    .order("ano", { ascending: false })
    .order("mes", { ascending: false });
  if (error) throw error;
  return (data ?? []) as FaturaCartao[];
}

export async function listarLancamentosDaFatura(faturaId: string) {
  const { data, error } = await supabase
    .from("lancamentos")
    .select("*")
    .eq("fatura_cartao_id", faturaId)
    .order("data_baixa");
  if (error) throw error;
  return data ?? [];
}

export async function fecharFatura(faturaId: string): Promise<void> {
  const { error } = await supabase.from("faturas_cartao").update({ status: "fechada" }).eq("id", faturaId);
  if (error) throw error;
}

export async function reabrirFatura(faturaId: string): Promise<void> {
  const { error } = await supabase.from("faturas_cartao").update({ status: "aberta" }).eq("id", faturaId);
  if (error) throw error;
}

// ————————————————————————————————————————
// NOTAS PRÓPRIAS DE OUTRO SISTEMA (Seção 316)
// ————————————————————————————————————————
import type { NotaPropriaExterna, NotaPropriaExternaItem } from "./supabase";

export async function listarNotasPropriasExternas(fazenda_ids: string[]): Promise<NotaPropriaExterna[]> {
  if (!fazenda_ids.length) return [];
  const { data, error } = await supabase.from("notas_proprias_externas")
    .select("*").in("fazenda_id", fazenda_ids).order("data_emissao", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function listarItensNotaPropriaExterna(nota_id: string): Promise<NotaPropriaExternaItem[]> {
  const { data, error } = await supabase.from("notas_proprias_externas_itens")
    .select("*").eq("nota_id", nota_id).order("created_at");
  if (error) throw error;
  return data ?? [];
}

export async function criarNotaPropriaExterna(
  n: Omit<NotaPropriaExterna, "id" | "created_at">
): Promise<NotaPropriaExterna> {
  const { data, error } = await supabase.from("notas_proprias_externas").insert(n).select().single();
  if (error) throw error;
  return data;
}

export async function atualizarNotaPropriaExterna(id: string, n: Partial<NotaPropriaExterna>): Promise<void> {
  const { error } = await supabase.from("notas_proprias_externas").update(n).eq("id", id);
  if (error) throw error;
}

export async function salvarItensNotaPropriaExterna(
  nota_id: string,
  itens: Omit<NotaPropriaExternaItem, "id" | "nota_id" | "created_at">[]
): Promise<void> {
  await falharSeErro(supabase.from("notas_proprias_externas_itens").delete().eq("nota_id", nota_id), "excluir notas_proprias_externas_itens");
  if (!itens.length) return;
  const { error } = await supabase.from("notas_proprias_externas_itens")
    .insert(itens.map(it => ({ ...it, nota_id })));
  if (error) throw error;
}

// Baixa o estoque (saída) de cada item com insumo associado — só roda quando
// movimenta_estoque=true. Idempotente: se já processada, não roda de novo
// (evita duplicar a baixa se clicar duas vezes).
export async function processarNotaPropriaExterna(id: string, processado_por?: string): Promise<void> {
  const { data: nota, error: errNota } = await supabase.from("notas_proprias_externas")
    .select("*").eq("id", id).single();
  if (errNota) throw errNota;
  if (nota.status === "processada") return;

  if (nota.movimenta_estoque) {
    const itens = await listarItensNotaPropriaExterna(id);
    for (const it of itens) {
      if (!it.insumo_id || !it.quantidade) continue;
      const { error: errMov } = await supabase.from("movimentacoes_estoque").insert({
        insumo_id: it.insumo_id, fazenda_id: nota.fazenda_id, tipo: "saida",
        quantidade: it.quantidade, data: nota.data_emissao || hojeLocal(),
        observacao: `Nota própria (outro sistema) ${nota.numero ?? ""}/${nota.serie ?? ""} — ${it.descricao_produto}`,
        auto: true, deposito_id: nota.deposito_origem_id ?? null, nota_propria_externa_id: nota.id,
      });
      if (errMov) throw errMov;

      const { data: ins, error: errIns } = await supabase.from("insumos").select("estoque").eq("id", it.insumo_id).single();
      if (errIns) throw errIns;
      if (ins) {
        const { error: errUpd } = await supabase.from("insumos")
          .update({ estoque: Math.max(0, (ins.estoque ?? 0) - it.quantidade) }).eq("id", it.insumo_id);
        if (errUpd) throw errUpd;
      }
    }
  }

  const { error: errUpdNota } = await supabase.from("notas_proprias_externas")
    .update({ status: "processada", processado_por: processado_por ?? undefined }).eq("id", id);
  if (errUpdNota) throw errUpdNota;
}

// Reverte a baixa de estoque (se houve) e volta o status pra "registrada".
export async function estornarNotaPropriaExterna(id: string): Promise<void> {
  const { data: movs } = await supabase.from("movimentacoes_estoque")
    .select("id, insumo_id, quantidade").eq("nota_propria_externa_id", id);
  for (const mov of movs ?? []) {
    if (!mov.insumo_id) continue;
    const { data: ins } = await supabase.from("insumos").select("estoque").eq("id", mov.insumo_id).single();
    if (ins) {
      await supabase.from("insumos").update({ estoque: (ins.estoque ?? 0) + mov.quantidade }).eq("id", mov.insumo_id);
    }
  }
  if (movs?.length) await supabase.from("movimentacoes_estoque").delete().eq("nota_propria_externa_id", id);
  const { error } = await supabase.from("notas_proprias_externas").update({ status: "estornada" }).eq("id", id);
  if (error) throw error;
}

export async function excluirNotaPropriaExterna(id: string): Promise<void> {
  const { error } = await supabase.from("notas_proprias_externas").delete().eq("id", id);
  if (error) throw error;
}

/** Baixa o pagamento do adiantamento na própria rotina, sem criar outra obrigação. */
export async function baixarAdiantamentoFornecedor(p: { adiantamento_id: string; lancamento_id: string; valor_pago: number; data: string; conta_bancaria: string; cotacao?: number; requisicao_id: string }): Promise<{ saldo_a_pagar: number; credito_disponivel: number }> {
  const { data: { session } } = await supabase.auth.getSession();
  const r=await fetch("/api/financeiro/adiantamentos/baixar",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${session?.access_token ?? ""}`},body:JSON.stringify(p)});
  const d=await r.json();
  if (!r.ok || !d.ok) throw new Error(d.error ?? "Não foi possível baixar o adiantamento.");
  return d;
}

/** Estorna um pagamento do adiantamento (Seção 459): o valor volta ao saldo a pagar e a conciliação é desfeita. */
export async function estornarPagamentoAdiantamento(lancamento_id: string): Promise<{ adiantamento_id: string; saldo_a_pagar: number | null; credito_disponivel: number | null }> {
  const { data: { session } } = await supabase.auth.getSession();
  const r = await fetch("/api/financeiro/adiantamentos/estornar", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token ?? ""}` }, body: JSON.stringify({ lancamento_id }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(d.error ?? "Não foi possível estornar o pagamento do adiantamento.");
  await reajustarPedidoDoAdiantamento(d.pedido_compra_id);
  return d;
}

/** Adiantamento a fornecedor a que pertence um título do CP (o próprio título ou a parte de um pagamento parcial). */
export async function adiantamentoDoTitulo(lancamento_id: string): Promise<{ id: string; pedido_compra_id: string | null } | null> {
  const { data: l, error } = await supabase.from("lancamentos").select("id,titulo_origem_id").eq("id", lancamento_id).maybeSingle();
  if (error) throw error;
  if (!l) return null;
  const { data, error: e2 } = await supabase.from("adiantamentos_fornecedor").select("id,pedido_compra_id")
    .in("lancamento_id", [l.id, l.titulo_origem_id].filter(Boolean)).neq("status", "cancelado").limit(1);
  if (e2) throw e2;
  return data?.[0] ?? null;
}

/** Baixa pelo CP de um título de adiantamento: usa a mesma rotina da tela de Adiantamentos (sem juros/multa/desconto). */
export async function baixarTituloDeAdiantamento(lancamento_id: string, valor_pago: number, data: string, conta_bancaria: string, cotacao?: number): Promise<void> {
  const a = await adiantamentoDoTitulo(lancamento_id);
  if (!a) throw new Error("Adiantamento deste título não encontrado. Atualize a lista.");
  await baixarAdiantamentoFornecedor({ adiantamento_id: a.id, lancamento_id, valor_pago, data, conta_bancaria, cotacao, requisicao_id: crypto.randomUUID() });
  await reajustarPedidoDoAdiantamento(a.pedido_compra_id);
}
