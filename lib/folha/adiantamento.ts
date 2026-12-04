import type { SupabaseClient } from "@supabase/supabase-js";

export type DadosAdiantamento = {
  fazenda_id: string;
  funcionario_id: string;
  data: string;
  valor: number;
  competencia_ref?: string | null;
  descricao?: string | null;
  tipo?: "salario" | "gratificacao" | "decimo_terceiro";
  conta_bancaria?: string | null;
};
export type RequisicaoAdiantamento = { assinatura: string; id: string };

/** A mesma tentativa mantém a chave após falha de rede; mudar os dados inicia outra operação. */
export function requisicaoAdiantamento(
  anterior: RequisicaoAdiantamento | null,
  dados: DadosAdiantamento,
  gerarId: () => string = () => crypto.randomUUID(),
): RequisicaoAdiantamento {
  const assinatura = JSON.stringify([dados.fazenda_id, dados.funcionario_id, dados.data, Number(dados.valor),
    dados.competencia_ref || null, dados.descricao?.trim() || null, dados.tipo ?? "salario", dados.conta_bancaria || null]);
  return anterior?.assinatura === assinatura ? anterior : { assinatura, id: gerarId() };
}

export async function criarAdiantamentoFuncionario(
  db: SupabaseClient,
  dados: DadosAdiantamento,
  requisicao: string,
  usuario: string,
) {
  const { data, error } = await db.rpc("folha_criar_adiantamento", {
    p_dados: dados, p_requisicao: requisicao, p_usuario: usuario,
  });
  if (error) {
    if (["PGRST202", "42883", "42703", "PGRST204"].includes(error.code)) {
      throw new Error(dados.tipo === "decimo_terceiro" ? "Execute a Seção 468 do supabase_migrations.sql para lançar adiantamento do 13º." : "Execute a Seção 432 do supabase_migrations.sql para ativar o lançamento rápido e a baixa segura dos adiantamentos.");
    }
    // A rota já validou a competência AAAA-13; recusa por competência ou por tipo aqui = banco sem a Seção 468
    if (dados.tipo === "decimo_terceiro" && (/competência válida/.test(error.message) || error.code === "23514")) {
      throw new Error("Execute a Seção 468 do supabase_migrations.sql para lançar adiantamento do 13º.");
    }
    throw new Error(error.message);
  }
  return data;
}

export type TipoAdiantamentoEditavel = "salario" | "gratificacao" | "decimo_terceiro";

/**
 * Troca da fonte de desconto na edição (04/12/2026). Só adiantamento pendente (ainda não descontado em folha fechada
 * nem abatido no 13º) muda de tipo; a competência precisa estar no formato do tipo novo (13º: AAAA-13; demais: AAAA-MM).
 * O título do CP não muda: o dinheiro já saiu, muda só de onde o valor é descontado do funcionário.
 */
export function validarTrocaTipoAdiantamento(p: {
  tipoAnterior: string | null; statusAnterior: string | null; competenciaAnterior: string | null;
  tipoNovo: TipoAdiantamentoEditavel; competenciaNova: string | null;
}): string | null {
  const anterior = p.tipoAnterior ?? "salario";
  if (anterior === "decimo_terceiro" && p.statusAnterior !== "pendente") {
    return "Este adiantamento já foi abatido numa parcela do 13º. Estorne a parcela em Folha → 13º Salário antes de alterar.";
  }
  if (anterior !== p.tipoNovo) {
    if (!["salario", "gratificacao", "decimo_terceiro"].includes(anterior)) return "Este lançamento não é um adiantamento de salário, gratificação ou 13º e não pode mudar de tipo.";
    if (p.statusAnterior !== "pendente") return "Só adiantamento pendente (ainda não descontado) pode mudar a fonte de desconto. Use Corrigir para o que já foi descontado.";
  }
  const comp = p.competenciaNova ?? "";
  if (p.tipoNovo === "decimo_terceiro") {
    if (!/^\d{4}-13$/.test(comp)) return "Adiantamento do 13º: informe o ano do 13º.";
  } else {
    if (p.tipoNovo === "gratificacao" && !comp) return "Adiantamento de gratificação: informe a competência da gratificação.";
    if (comp && !/^\d{4}-(0[1-9]|1[0-2])$/.test(comp)) return "Informe a competência no formato mês/ano.";
  }
  return null;
}
