// Classificação do grão no romaneio de saída — padrões ABIOVE/ANEC/MAPA por commodity.
// Fórmula umidade: PL × (U − Upad) / (100 − Upad)   [ABIOVE — correta para soja e milho]
// Fórmula impureza: PL × (I − Ipad) / 100
// Fórmula avariados: PL × (A − Apad) / 100
// Usado pela Expedição de Grãos (components/expedicao/ModalRomaneioSaida.tsx) e pela tela de Contratos de Grãos.

export type CommodityClass = { umidade_padrao: number; impureza_padrao: number; avariados_padrao: number; kg_saca: number };

export const CLASSE_COMMODITY: Record<string, CommodityClass> = {
  "Soja":                 { umidade_padrao: 14.0, impureza_padrao: 1.0, avariados_padrao: 8.0, kg_saca: 60 },
  "Milho 1ª":             { umidade_padrao: 14.5, impureza_padrao: 1.0, avariados_padrao: 6.0, kg_saca: 60 },
  "Milho 2ª (Safrinha)":  { umidade_padrao: 14.5, impureza_padrao: 1.0, avariados_padrao: 6.0, kg_saca: 60 },
  "Algodão":              { umidade_padrao: 12.0, impureza_padrao: 1.5, avariados_padrao: 0.0, kg_saca: 15 },
  "Sorgo":                { umidade_padrao: 13.0, impureza_padrao: 1.0, avariados_padrao: 6.0, kg_saca: 60 },
  "Trigo":                { umidade_padrao: 13.0, impureza_padrao: 1.0, avariados_padrao: 2.0, kg_saca: 60 },
  "Feijão":               { umidade_padrao: 14.0, impureza_padrao: 1.0, avariados_padrao: 0.5, kg_saca: 60 },
};

export const SUBGRUPO_CLASSE: Record<string, string> = {
  soja: "Soja", milho: "Milho 1ª", milho_pipoca: "Milho 1ª",
  algodao: "Algodão", algodão: "Algodão",
  sorgo: "Sorgo", trigo: "Trigo", feijao: "Feijão", feijão: "Feijão",
};

const PADRAO: CommodityClass = { umidade_padrao: 14, impureza_padrao: 1, avariados_padrao: 8, kg_saca: 60 };

export const calcDescUmidade = (pl: number, u: number, uPad: number) => u > uPad ? +(pl * (u - uPad) / (100 - uPad)).toFixed(2) : 0;
export const calcDescImpureza = (pl: number, i: number, iPad: number) => i > iPad ? +(pl * (i - iPad) / 100).toFixed(2) : 0;
export const calcDescAvariados = (pl: number, a: number, aPad: number) => a > aPad ? +(pl * (a - aPad) / 100).toFixed(2) : 0;

type CulturaKg = { nome: string; fator_conversao_kg?: number | null };
type ProdutoAgricola = { nome: string; subgrupo?: string | null; unidade?: string | null };

/** Padrão de classificação do produto do contrato: tabela fixa → produto agrícola (subgrupo) → cultura; kg/saca da cultura. */
export function classeDoProduto(produto: string, culturas: CulturaKg[] = [], produtos: ProdutoAgricola[] = []): CommodityClass {
  if (CLASSE_COMMODITY[produto]) {
    const cult = culturas.find(c => c.nome === produto);
    return { ...CLASSE_COMMODITY[produto], kg_saca: cult?.fator_conversao_kg ?? CLASSE_COMMODITY[produto].kg_saca };
  }
  const prodAgr = produtos.find(p => p.nome === produto);
  if (prodAgr?.subgrupo) {
    const chave = SUBGRUPO_CLASSE[prodAgr.subgrupo] ?? null;
    const base = chave ? CLASSE_COMMODITY[chave] : null;
    if (base) return { ...base, kg_saca: prodAgr.unidade === "sc" ? 60 : base.kg_saca };
  }
  const cult = culturas.find(c => c.nome === produto);
  return { ...PADRAO, kg_saca: cult?.fator_conversao_kg ?? PADRAO.kg_saca };
}

// Classificação gerencial de venda por commodity — liga o CR de "Receita Grãos" à Operação Gerencial certa.
const CLASSIFICACAO_VENDA_POR_PRODUTO: Record<string, string> = {
  soja: "1.01.01.01.001", milho: "1.01.01.01.002", algodao: "1.01.01.01.003",
  sorgo: "1.01.01.01.004", trigo: "1.01.01.01.005",
};
export function classificacaoVendaPorProduto(produto: string | undefined | null): string | undefined {
  if (!produto) return undefined;
  const norm = produto.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const chave = Object.keys(CLASSIFICACAO_VENDA_POR_PRODUTO).find(k => norm.includes(k));
  return chave ? CLASSIFICACAO_VENDA_POR_PRODUTO[chave] : undefined;
}
