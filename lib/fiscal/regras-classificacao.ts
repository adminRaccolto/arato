/**
 * Regras de Classificação de NF (tabela regras_classificacao_nf) — qual regra vale para um item.
 *
 * Usada pela importação do SIEG (/api/integracoes/sieg-sync) e pela tela de lançar a nota (ModalNf).
 * A regra só PREENCHE (insumo, centro de custo, Operação Gerencial): a nota continua pendente
 * ("pré-lançada") até alguém conferir, apontar ano-safra/ciclo e processar. Ano-safra e ciclo
 * nunca vêm da regra (decisão do dono, 11/12/2026: compra pode ser de competência diferente).
 *
 * Regras valem para o cliente inteiro: quem chama carrega as regras de todas as fazendas da conta.
 */

export type RegraNf = {
  id: string;
  nome_regra?: string | null;
  tipo_nf?: string | null;
  cnpj_emitente?: string | null;
  ncm?: string | null;
  descricao_contem?: string | null;
  insumo_id?: string | null;
  categoria?: string | null;
  centro_custo_id?: string | null;
  operacao_gerencial_id?: string | null;
  ativo?: boolean | null;
  created_at?: string | null;
  qtd_aplicacoes?: number | null;
};

export type ItemParaRegra = { ncm?: string | null; descricao?: string | null };

const digitos = (s?: string | null) => (s ?? "").replace(/\D/g, "");
const normTexto = (s?: string | null) =>
  (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

/** A regra bate com o fornecedor + item? Critérios preenchidos são cumulativos (E). */
export function regraBate(r: RegraNf, cnpjEmitente: string, item: ItemParaRegra, tipoNf: "produto" | "servico" = "produto"): boolean {
  if (r.ativo === false) return false;
  if ((r.tipo_nf ?? "produto") !== tipoNf) return false;
  const cnpjR = digitos(r.cnpj_emitente);
  if (cnpjR && cnpjR !== digitos(cnpjEmitente)) return false;
  const ncmR = digitos(r.ncm);
  if (ncmR && !digitos(item.ncm).startsWith(ncmR)) return false;
  const descR = normTexto(r.descricao_contem);
  if (descR && !normTexto(item.descricao).includes(descR)) return false;
  return true;
}

/** Quanto mais específica, maior: fornecedor pesa mais que descrição, que pesa mais que NCM. */
export function especificidade(r: RegraNf): number {
  let p = 0;
  if (digitos(r.cnpj_emitente)) p += 1000;
  const desc = normTexto(r.descricao_contem);
  if (desc) p += 100 + Math.min(desc.length, 80);
  const ncm = digitos(r.ncm);
  if (ncm) p += 10 + ncm.length;
  return p;
}

/** Regra mais específica que bate com o item (empate: a mais recente). Regra sem critério nenhum é ignorada. */
export function regraParaItem(regras: RegraNf[], cnpjEmitente: string, item: ItemParaRegra, tipoNf: "produto" | "servico" = "produto"): RegraNf | null {
  let melhor: RegraNf | null = null;
  let melhorP = -1;
  for (const r of regras) {
    const p = especificidade(r);
    if (p === 0) continue;
    if (!regraBate(r, cnpjEmitente, item, tipoNf)) continue;
    if (p > melhorP || (p === melhorP && (r.created_at ?? "") > (melhor?.created_at ?? ""))) { melhor = r; melhorP = p; }
  }
  return melhor;
}

/** Regra do fornecedor sem critério de item (só CNPJ) — usada para a Operação Gerencial do cabeçalho. */
export function regraDoFornecedor(regras: RegraNf[], cnpjEmitente: string, tipoNf: "produto" | "servico" = "produto"): RegraNf | null {
  const cnpj = digitos(cnpjEmitente);
  if (!cnpj) return null;
  const doForn = regras.filter(r => digitos(r.cnpj_emitente) === cnpj && !digitos(r.ncm) && !normTexto(r.descricao_contem));
  return regraParaItem(doForn, cnpjEmitente, {}, tipoNf);
}

export type Preenchimento = {
  insumo_id: string | null;
  centro_custo_id: string | null;
  /** true = item vai como apropriação direta (regra só com centro de custo, sem insumo) */
  direto: boolean;
  regra_id: string | null;
};

/**
 * O que a regra preenche no item. Com insumo (e o insumo existe no cliente) → item de estoque com o insumo.
 * Só com centro de custo → apropriação direta naquele centro de custo. Só categoria → nada a preencher no item.
 */
export function preenchimentoDoItem(regra: RegraNf | null, insumosValidos?: Set<string>, centrosValidos?: Set<string>): Preenchimento {
  const vazio: Preenchimento = { insumo_id: null, centro_custo_id: null, direto: false, regra_id: null };
  if (!regra) return vazio;
  const insumoOk = !!regra.insumo_id && (!insumosValidos || insumosValidos.has(regra.insumo_id));
  if (insumoOk) return { insumo_id: regra.insumo_id!, centro_custo_id: null, direto: false, regra_id: regra.id };
  const ccOk = !!regra.centro_custo_id && (!centrosValidos || centrosValidos.has(regra.centro_custo_id));
  if (ccOk) return { insumo_id: null, centro_custo_id: regra.centro_custo_id!, direto: true, regra_id: regra.id };
  return vazio;
}

/** Operação Gerencial sugerida para a nota: a do fornecedor; senão, a única OG comum às regras que bateram nos itens. */
export function ogDaNota(regras: RegraNf[], cnpjEmitente: string, regrasDosItens: (RegraNf | null)[]): string | null {
  const forn = regraDoFornecedor(regras, cnpjEmitente);
  if (forn?.operacao_gerencial_id) return forn.operacao_gerencial_id;
  const ogs = new Set(regrasDosItens.map(r => r?.operacao_gerencial_id).filter(Boolean) as string[]);
  return ogs.size === 1 ? [...ogs][0] : null;
}

/** Regra nova a partir de um item já classificado (botão "Guardar como regra" no processamento da nota). */
export function regraDoItemProcessado(args: {
  fazenda_id: string; cnpj: string; emitente: string; descricao: string; ncm?: string | null;
  insumo_id?: string | null; centro_custo_id?: string | null; direto: boolean; operacao_gerencial_id?: string | null;
}): Record<string, unknown> | null {
  const cnpj = digitos(args.cnpj);
  const desc = (args.descricao ?? "").trim();
  if (!cnpj || !desc) return null;
  const insumo = !args.direto && args.insumo_id ? args.insumo_id : null;
  const cc = args.direto && args.centro_custo_id ? args.centro_custo_id : null;
  if (!insumo && !cc) return null;
  return {
    fazenda_id: args.fazenda_id,
    nome_regra: `${(args.emitente || cnpj).slice(0, 40)} — ${desc.slice(0, 50)}`,
    tipo_nf: "produto",
    cnpj_emitente: cnpj,
    ncm: digitos(args.ncm) || null,
    descricao_contem: desc,
    insumo_id: insumo,
    centro_custo_id: cc,
    operacao_gerencial_id: args.operacao_gerencial_id || null,
    ativo: true,
    qtd_aplicacoes: 0,
    criada_por: "NF — processamento",
  };
}

/** Mesma regra (mesmo fornecedor + descrição + NCM)? Evita duplicar ao guardar de novo. */
export function mesmaChave(r: RegraNf, cnpj: string, descricao: string, ncm?: string | null): boolean {
  return digitos(r.cnpj_emitente) === digitos(cnpj)
    && normTexto(r.descricao_contem) === normTexto(descricao)
    && digitos(r.ncm) === digitos(ncm);
}
