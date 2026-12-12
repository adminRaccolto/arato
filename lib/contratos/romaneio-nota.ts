import type { SupabaseClient } from "@supabase/supabase-js";

// Grava a NF-e autorizada no romaneio de saída (Expedição de Grãos reconhece a carga como faturada por aqui).
//
// Achado 11/12/2026: as três rotinas que ligam a nota ao romaneio (Faturamento, emissão que ficou pendente e
// "romaneio do recebedor × NF aproximada") gravavam `nfe_serie`, coluna que não existia em `romaneios` — o update
// inteiro falhava e o romaneio nunca recebia a nota. A Seção 485 cria a coluna; até ela rodar, grava sem a série.

export type NotaDoRomaneio = { chave?: string | null; numero?: string | null; serie?: string | null };

export async function gravarNotaNoRomaneio(db: SupabaseClient, romaneioId: string, nota: NotaDoRomaneio): Promise<string | null> {
  const base: Record<string, unknown> = { nfe_chave: nota.chave ?? null, nfe_numero: nota.numero ?? null, nfe_status: "autorizada" };
  const comSerie = nota.serie ? { ...base, nfe_serie: String(nota.serie) } : base;
  const { error } = await db.from("romaneios").update(comSerie).eq("id", romaneioId);
  if (!error) return null;
  if (comSerie !== base && /nfe_serie/.test(error.message)) {
    const { error: e2 } = await db.from("romaneios").update(base).eq("id", romaneioId);
    return e2 ? e2.message : null;
  }
  return error.message;
}
