// Relatório "Movimentos de Tesouraria" (02/12/2026).
// A Tesouraria, a Conciliação, as regras de conciliação e a tela de Aplicações gravam cada movimento entre contas como
// títulos baixados: saída numa conta, entrada na outra (no resgate, mais IOF e IR). Este arquivo junta esses títulos em
// operações e aponta o que está quebrado: ponta faltando, em aberto, sem conta, com valor ou data diferentes, ou não
// conciliada quando o extrato da conta já cobre a data. Foi uma ponta em aberto (transferência de R$ 1 mi do BB para o
// Itaú, 13/11/2026) que fez o Fluxo de Caixa mostrar dinheiro que não existia. Só leitura: nada aqui altera títulos.

export type TipoMovTesouraria =
  | "transferencia" | "aplicacao" | "resgate" | "ajuste" | "taxa" | "iof_ir" | "seguro" | "consorcio" | "mutuo" | "outros";

export const ROTULO_TIPO_TESOURARIA: Record<TipoMovTesouraria, string> = {
  transferencia: "Transferência entre contas",
  aplicacao: "Aplicação",
  resgate: "Resgate",
  ajuste: "Ajuste de saldo",
  taxa: "Taxa bancária",
  iof_ir: "IOF / IR",
  seguro: "Seguro",
  consorcio: "Consórcio",
  mutuo: "Mútuo",
  outros: "Outros",
};

/** Categorias que movem dinheiro entre contas do próprio cliente (vêm em duas pontas). */
const CATEGORIA_MOVIMENTO: Record<string, "transferencia" | "aplicacao" | "resgate"> = {
  "Transferência entre Contas": "transferencia",
  "Aplicação Financeira": "aplicacao",
  "Aporte em Aplicação Financeira": "aplicacao",
  "Resgate de Aplicação Financeira": "resgate",
  "Resgate de Aplicação": "resgate",
};
export const CATEGORIAS_MOVIMENTO_TESOURARIA = Object.keys(CATEGORIA_MOVIMENTO);
/** Origens gravadas pelas telas de tesouraria (Tesouraria, Conciliação, regras de conciliação, Aplicações). */
export const ORIGENS_TESOURARIA = ["tesouraria", "aplicacao_financeira"];

export function tipoDaCategoria(categoria?: string | null): TipoMovTesouraria {
  const c = String(categoria ?? "").trim();
  if (CATEGORIA_MOVIMENTO[c]) return CATEGORIA_MOVIMENTO[c];
  const n = c.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  if (n.startsWith("ajuste de saldo")) return "ajuste";
  if (n.startsWith("taxa")) return "taxa";
  if (n.startsWith("iof") || n.startsWith("ir ")) return "iof_ir";
  if (n.startsWith("seguro")) return "seguro";
  if (n.startsWith("consorcio")) return "consorcio";
  if (n.startsWith("mutuo")) return "mutuo";
  return "outros";
}
const ehMovimento = (t: TipoMovTesouraria) => t === "transferencia" || t === "aplicacao" || t === "resgate";

export type PernaTesouraria = {
  id: string;
  tipo: "pagar" | "receber";
  valor: number;
  status?: string | null;
  categoria?: string | null;
  origem_lancamento?: string | null;
  conta_bancaria?: string | null;
  created_at?: string | null;
  data_lancamento?: string | null;
  data_vencimento?: string | null;
  data_baixa?: string | null;
  descricao?: string | null;
  conciliado?: boolean | null;
  produtor_id?: string | null;
  fazenda_id?: string | null;
};

export type CodigoPendencia = "sem_par" | "ponta_aberta" | "sem_conta" | "valor_diferente" | "data_diferente" | "mesma_conta" | "nao_conciliada";
export type PendenciaTesouraria = { codigo: CodigoPendencia; texto: string; pernaId?: string };

export type OperacaoTesouraria = {
  id: string;
  tipo: TipoMovTesouraria;
  data: string;
  /** Valor da operação: o que saiu (no resgate, o bruto); sem saída, o que entrou. */
  valor: number;
  saida?: PernaTesouraria;
  entrada?: PernaTesouraria;
  /** IOF e IR gravados junto com o resgate. */
  encargos: PernaTesouraria[];
  pernas: PernaTesouraria[];
  pendencias: PendenciaTesouraria[];
};

export const dataDaPerna = (p: PernaTesouraria) => (p.data_baixa ?? p.data_vencimento ?? p.data_lancamento ?? "").slice(0, 10);
const r2 = (n: number) => Math.round(n * 100) / 100;
const fmtValor = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmtD = (iso: string) => iso ? iso.split("-").reverse().join("/") : "—";

export type OpcoesOperacoes = {
  /** Última data de extrato importado por conta: ponta baixada até essa data e não conciliada vira pendência. */
  ultimoExtratoPorConta?: Map<string, string>;
  /** Contas que não se conciliam (caixa, transitória): nunca acusam "não conciliada". */
  contasSemConciliacao?: Set<string>;
  nomeConta?: (id?: string | null) => string;
};

/**
 * Junta os títulos em operações. As pontas de um movimento nascem no mesmo INSERT (mesmo created_at); dentro do grupo,
 * cada saída casa com uma entrada do mesmo tipo de movimento. O que sobra fica sozinho e é acusado como "sem par".
 * Títulos que não são movimento (taxa, ajuste, seguro...) viram uma operação cada, sem conferência de pontas.
 */
export function montarOperacoes(pernas: PernaTesouraria[], opts: OpcoesOperacoes = {}): OperacaoTesouraria[] {
  const nome = opts.nomeConta ?? ((id?: string | null) => id ?? "—");
  const grupos = new Map<string, PernaTesouraria[]>();
  for (const p of pernas) {
    const k = p.created_at ? `c|${p.created_at}` : `s|${p.id}`;
    grupos.set(k, [...(grupos.get(k) ?? []), p]);
  }
  const ops: OperacaoTesouraria[] = [];
  for (const grupo of grupos.values()) {
    const movs = grupo.filter(p => ehMovimento(tipoDaCategoria(p.categoria)));
    const encargosLivres = grupo.filter(p => tipoDaCategoria(p.categoria) === "iof_ir");
    const usados = new Set<string>();
    for (const tipoMov of ["transferencia", "aplicacao", "resgate"] as const) {
      const doTipo = movs.filter(p => tipoDaCategoria(p.categoria) === tipoMov);
      const saidas = doTipo.filter(p => p.tipo === "pagar");
      const entradas = doTipo.filter(p => p.tipo === "receber");
      const n = Math.max(saidas.length, entradas.length);
      for (let i = 0; i < n; i++) {
        const saida = saidas[i], entrada = entradas[i];
        const encargos = tipoMov === "resgate" && saida && entrada && i === 0 ? encargosLivres : [];
        for (const e of encargos) usados.add(e.id);
        const ps = [saida, entrada, ...encargos].filter((x): x is PernaTesouraria => !!x);
        ops.push({
          id: (saida ?? entrada)!.id, tipo: tipoMov, data: dataDaPerna((saida ?? entrada)!),
          valor: r2((saida ?? entrada)!.valor), saida, entrada, encargos, pernas: ps,
          pendencias: pendenciasDoMovimento(saida, entrada, encargos, opts, nome),
        });
      }
    }
    for (const p of grupo) {
      if (ehMovimento(tipoDaCategoria(p.categoria)) || usados.has(p.id)) continue;
      ops.push({
        id: p.id, tipo: tipoDaCategoria(p.categoria), data: dataDaPerna(p), valor: r2(p.valor),
        saida: p.tipo === "pagar" ? p : undefined, entrada: p.tipo === "receber" ? p : undefined,
        encargos: [], pernas: [p], pendencias: [],
      });
    }
  }
  return ops.sort((a, b) => b.data.localeCompare(a.data) || a.id.localeCompare(b.id));
}

function pendenciasDoMovimento(
  saida: PernaTesouraria | undefined, entrada: PernaTesouraria | undefined, encargos: PernaTesouraria[],
  opts: OpcoesOperacoes, nome: (id?: string | null) => string,
): PendenciaTesouraria[] {
  const out: PendenciaTesouraria[] = [];
  if (!saida || !entrada) {
    const p = (saida ?? entrada)!;
    out.push({
      codigo: "sem_par", pernaId: p.id,
      texto: saida
        ? `Só a saída de ${nome(saida.conta_bancaria)} está lançada; falta a entrada na outra conta`
        : `Só a entrada em ${nome(entrada!.conta_bancaria)} está lançada; falta a saída da outra conta`,
    });
  }
  for (const p of [saida, entrada]) {
    if (!p) continue;
    const lado = p.tipo === "pagar" ? "saída" : "entrada";
    if (p.status !== "baixado") out.push({ codigo: "ponta_aberta", pernaId: p.id, texto: `A ${lado} está em aberto (${p.status ?? "sem situação"}): o dinheiro aparece num lado e não no outro` });
    if (!p.conta_bancaria) out.push({ codigo: "sem_conta", pernaId: p.id, texto: `A ${lado} não tem conta bancária` });
  }
  if (saida && entrada) {
    const enc = encargos.reduce((s, e) => s + (Number(e.valor) || 0), 0);
    const esperado = r2(saida.valor - enc);
    if (Math.abs(esperado - r2(entrada.valor)) > 0.01) {
      out.push({ codigo: "valor_diferente", texto: `Saiu ${fmtValor(saida.valor)}${enc ? ` (menos ${fmtValor(enc)} de IOF/IR)` : ""} e entrou ${fmtValor(entrada.valor)}` });
    }
    const ds = dataDaPerna(saida), de = dataDaPerna(entrada);
    if (ds && de && ds !== de) out.push({ codigo: "data_diferente", texto: `Saída em ${fmtD(ds)} e entrada em ${fmtD(de)}` });
    if (saida.conta_bancaria && saida.conta_bancaria === entrada.conta_bancaria) out.push({ codigo: "mesma_conta", texto: `Saída e entrada na mesma conta (${nome(saida.conta_bancaria)})` });
  }
  for (const p of [saida, entrada]) {
    if (!p || p.status !== "baixado" || p.conciliado || !p.conta_bancaria) continue;
    if (opts.contasSemConciliacao?.has(p.conta_bancaria)) continue;
    const ult = opts.ultimoExtratoPorConta?.get(p.conta_bancaria);
    const d = dataDaPerna(p);
    if (ult && d && d <= ult) {
      out.push({ codigo: "nao_conciliada", pernaId: p.id, texto: `A ${p.tipo === "pagar" ? "saída" : "entrada"} em ${nome(p.conta_bancaria)} não foi conciliada, e o extrato da conta já vai até ${fmtD(ult)}` });
    }
  }
  return out;
}

export const ROTULO_PENDENCIA: Record<CodigoPendencia, string> = {
  sem_par: "Uma ponta só",
  ponta_aberta: "Ponta em aberto",
  sem_conta: "Sem conta bancária",
  valor_diferente: "Valores diferentes",
  data_diferente: "Datas diferentes",
  mesma_conta: "Mesma conta",
  nao_conciliada: "Não conciliada",
};

/** Pendências que distorcem saldo e fluxo (as demais são de conferência). */
export const PENDENCIA_GRAVE = new Set<CodigoPendencia>(["sem_par", "ponta_aberta", "sem_conta", "valor_diferente"]);

export type FiltroOperacoes = {
  de?: string; ate?: string;
  contas?: string[]; tipos?: TipoMovTesouraria[]; produtores?: string[];
  situacao?: "" | "pendente" | "ok";
};

export function filtrarOperacoes(ops: OperacaoTesouraria[], f: FiltroOperacoes): OperacaoTesouraria[] {
  const contas = new Set(f.contas ?? []), tipos = new Set(f.tipos ?? []), prods = new Set(f.produtores ?? []);
  return ops.filter(o => {
    if (f.de && o.data < f.de) return false;
    if (f.ate && o.data > f.ate) return false;
    if (tipos.size && !tipos.has(o.tipo)) return false;
    if (contas.size && !o.pernas.some(p => p.conta_bancaria && contas.has(p.conta_bancaria))) return false;
    if (prods.size && !o.pernas.some(p => p.produtor_id && prods.has(p.produtor_id))) return false;
    if (f.situacao === "pendente" && !o.pendencias.length) return false;
    if (f.situacao === "ok" && o.pendencias.length) return false;
    return true;
  });
}

export type LinhaResumoConta = {
  conta: string;
  transfEntrada: number; transfSaida: number;
  aplicResgEntrada: number; aplicResgSaida: number;
  encargos: number; ajustes: number; outros: number; liquido: number;
};

/** Quanto cada conta recebeu e mandou, por tipo de movimento. Ponta sem conta entra na linha "" (sem conta). */
export function resumoPorConta(ops: OperacaoTesouraria[], contasFiltro?: string[]): LinhaResumoConta[] {
  const filtro = new Set(contasFiltro ?? []);
  const m = new Map<string, LinhaResumoConta>();
  const linha = (c: string) => m.get(c) ?? (m.set(c, { conta: c, transfEntrada: 0, transfSaida: 0, aplicResgEntrada: 0, aplicResgSaida: 0, encargos: 0, ajustes: 0, outros: 0, liquido: 0 }), m.get(c)!);
  for (const o of ops) {
    for (const p of o.pernas) {
      const c = p.conta_bancaria ?? "";
      if (filtro.size && !filtro.has(c)) continue;
      const l = linha(c);
      const v = Number(p.valor) || 0;
      const sinal = p.tipo === "receber" ? 1 : -1;
      const t = tipoDaCategoria(p.categoria);
      if (t === "transferencia") { if (sinal > 0) l.transfEntrada += v; else l.transfSaida += v; }
      else if (t === "aplicacao" || t === "resgate") { if (sinal > 0) l.aplicResgEntrada += v; else l.aplicResgSaida += v; }
      else if (t === "taxa" || t === "iof_ir") l.encargos += sinal * v;
      else if (t === "ajuste") l.ajustes += sinal * v;
      else l.outros += sinal * v;
      l.liquido += sinal * v;
    }
  }
  return [...m.values()].map(l => ({
    ...l, transfEntrada: r2(l.transfEntrada), transfSaida: r2(l.transfSaida), aplicResgEntrada: r2(l.aplicResgEntrada),
    aplicResgSaida: r2(l.aplicResgSaida), encargos: r2(l.encargos), ajustes: r2(l.ajustes), outros: r2(l.outros), liquido: r2(l.liquido),
  }));
}

export type LinhaResumoTipo = { tipo: TipoMovTesouraria; operacoes: number; valor: number; comPendencia: number };

export function resumoPorTipo(ops: OperacaoTesouraria[]): LinhaResumoTipo[] {
  const m = new Map<TipoMovTesouraria, LinhaResumoTipo>();
  for (const o of ops) {
    const l = m.get(o.tipo) ?? { tipo: o.tipo, operacoes: 0, valor: 0, comPendencia: 0 };
    l.operacoes++; l.valor = r2(l.valor + o.valor); if (o.pendencias.length) l.comPendencia++;
    m.set(o.tipo, l);
  }
  const ordem = Object.keys(ROTULO_TIPO_TESOURARIA) as TipoMovTesouraria[];
  return [...m.values()].sort((a, b) => ordem.indexOf(a.tipo) - ordem.indexOf(b.tipo));
}

export const COLUNAS_PERNA_TESOURARIA =
  "id, fazenda_id, tipo, valor, status, categoria, origem_lancamento, conta_bancaria, created_at, data_lancamento, data_vencimento, data_baixa, descricao, conciliado, produtor_id, natureza, moeda";

/** Filtro PostgREST: tudo que as telas de tesouraria gravam + categorias de movimento gravadas com outra origem (antigas). */
export function filtroOrPernasTesouraria(): string {
  const cats = CATEGORIAS_MOVIMENTO_TESOURARIA.map(c => `"${c}"`).join(",");
  return `origem_lancamento.in.(${ORIGENS_TESOURARIA.join(",")}),categoria.in.(${cats})`;
}

/** Lê todos os títulos de tesouraria das fazendas (paginado; o Supabase devolve no máximo 1.000 por consulta). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function carregarPernasTesouraria(sb: any, fazendaIds: string[]): Promise<PernaTesouraria[]> {
  if (!fazendaIds.length) return [];
  const out: PernaTesouraria[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await sb.from("lancamentos").select(COLUNAS_PERNA_TESOURARIA)
      .in("fazenda_id", fazendaIds).or(filtroOrPernasTesouraria())
      .order("id").range(i, i + 999);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as (PernaTesouraria & { status?: string | null; natureza?: string | null; moeda?: string | null })[];
    out.push(...rows.filter(r => r.status !== "cancelado").map(r => ({ ...r, valor: Number(r.valor) || 0 })));
    if (rows.length < 1000) break;
  }
  return out;
}
