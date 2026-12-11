// Definição dos planos SaaS do Arato
// Fonte de verdade dos preços: este arquivo. A tabela `planos` no banco só repete os preços (Seção 416).
// Os módulos de cada plano vêm do catálogo único (lib/modulos.ts, campo `planos`) — não liste módulos aqui.
import { modulosDoPlano } from "./modulos";

export type PlanoId = "essencial" | "gestao" | "performance";

export interface Plano {
  id: PlanoId;
  nome: string;
  descricao: string;
  preco_mensal: number;
  trial_dias: number;
  limite_usuarios: number | null;
  destaque: boolean;
  modulos: string[];
  features_marketing: string[];
}

// Preços e benefícios do catálogo comercial.
export const PLANOS_DEFAULT: Record<PlanoId, Plano> = {
  essencial: {
    id: "essencial",
    nome: "Essencial",
    descricao: "Gestão dos módulos operacionais do Arato com 3 usuários",
    preco_mensal: 1190,
    trial_dias: 14,
    limite_usuarios: 3,
    destaque: false,
    modulos: modulosDoPlano("essencial"),
    features_marketing: ["Todos os módulos operacionais", "3 usuários"],
  },
  gestao: {
    id: "gestao",
    nome: "Gestão 360",
    descricao: "Módulos operacionais e Arato Campo com 5 usuários",
    preco_mensal: 1590,
    trial_dias: 14,
    limite_usuarios: 5,
    destaque: true,
    modulos: modulosDoPlano("gestao"),
    features_marketing: ["Tudo do Essencial", "Aplicativo Arato Campo", "5 usuários"],
  },
  performance: {
    id: "performance",
    nome: "Performance",
    descricao: "Módulos operacionais, Arato Campo e IA no WhatsApp com usuários ilimitados",
    preco_mensal: 1890,
    trial_dias: 14,
    limite_usuarios: null,
    destaque: false,
    modulos: modulosDoPlano("performance"),
    features_marketing: ["Tudo do Gestão 360", "Agente de IA no WhatsApp", "Usuários ilimitados"],
  },
};

export function planoInclui(planoId: PlanoId | null | undefined, modulo: string): boolean {
  if (!planoId) return false;
  return PLANOS_DEFAULT[planoId]?.modulos.includes(modulo) ?? false;
}

// Preços definidos em PLANOS_DEFAULT (lib/planos.ts) — fonte de verdade única.
// Para alterar, edite preco_mensal acima e faça deploy.
export async function fetchPlanosPrecos(): Promise<Record<PlanoId, number>> {
  return {
    essencial:   PLANOS_DEFAULT.essencial.preco_mensal,
    gestao:      PLANOS_DEFAULT.gestao.preco_mensal,
    performance: PLANOS_DEFAULT.performance.preco_mensal,
  };
}

export function fmtPreco(v: number): string {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
