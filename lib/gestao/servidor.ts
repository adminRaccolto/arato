// Peças de servidor da API da Gestão Arato (/api/gestao/v1/*): autenticação por chave e registro no log do sistema.
// Chave: variável GESTAO_ARATO_API_KEY (mín. 32 caracteres) no Arato e a mesma no MentoraSys, enviada no cabeçalho
// x-gestao-key. Só servidor-a-servidor — nunca do navegador.
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { chaveConfere } from "./api-gestao.ts";

export function adminGestao() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
}

/** null = autorizado; senão a resposta de erro pronta. */
export function exigirChaveGestao(req: Request): NextResponse | null {
  const configurada = process.env.GESTAO_ARATO_API_KEY;
  if (!configurada || configurada.length < 32) {
    return NextResponse.json({ ok: false, erro: "API da Gestão desligada: configure GESTAO_ARATO_API_KEY (mín. 32 caracteres) no Arato." }, { status: 503 });
  }
  if (!chaveConfere(req.headers.get("x-gestao-key"), configurada)) {
    return NextResponse.json({ ok: false, erro: "Chave inválida." }, { status: 401 });
  }
  return null;
}

/** Registra a ação no Log do Sistema da fazenda principal da conta (o log é por fazenda). Nunca derruba a chamada. */
export async function logGestao(
  sb: ReturnType<typeof adminGestao>, contaId: string, acao: "insert" | "update", descricao: string,
  antes: unknown, depois: unknown,
) {
  try {
    const { data: faz } = await sb.from("fazendas").select("id").eq("conta_id", contaId).order("created_at").limit(1).maybeSingle();
    if (!faz?.id) return;
    await sb.from("logs_sistema").insert({
      fazenda_id: faz.id, usuario_nome: "MentoraSys (Gestão Arato)", acao, modulo: "gestao_arato",
      entidade: "contas", entidade_id: contaId, descricao, dados_antes: antes ?? null, dados_depois: depois ?? null,
    });
  } catch (e) {
    console.warn("[gestao] log não gravado:", e);
  }
}

export const COLUNAS_CONTA_GESTAO =
  "id, nome, tipo, cpf_cnpj, email_contato, telefone, cidade, estado, pacote, status, data_inicio, data_vencimento, valor_mensalidade, pro_bono, pro_bono_motivo, parceiro_id, created_at";

export async function lerComposicaoPlanos() {
  const { data, error } = await adminGestao().from("gestao_composicao_planos")
    .select("versao, regras, atualizado_em").eq("id", true).single();
  if (error) throw new Error("Composição dos planos indisponível.");
  return data as { versao: string; regras: import("./api-gestao").ComposicaoPlanos; atualizado_em: string | null };
}
