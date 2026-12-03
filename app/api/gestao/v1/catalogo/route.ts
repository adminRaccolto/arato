// GET /api/gestao/v1/catalogo — pacotes do Arato (com preço e módulos) e itens vendidos à parte (add-ons, App Campo).
// Fonte: lib/planos.ts + lib/modulos.ts. O MentoraSys usa para montar propostas; não guarda cópia editável.
import { NextResponse } from "next/server";
import { exigirChaveGestao } from "../../../../../lib/gestao/servidor";
import { montarCatalogo } from "../../../../../lib/gestao/api-gestao";

export async function GET(req: Request) {
  const negado = exigirChaveGestao(req);
  if (negado) return negado;
  return NextResponse.json({ ok: true, ...montarCatalogo() }, { headers: { "Cache-Control": "no-store" } });
}
