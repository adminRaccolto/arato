// PATCH /api/gestao/v1/contas/{conta_id} — o MentoraSys muda pacote, status (ativo, inadimplente, cancelado...),
// datas, mensalidade e pro bono. Só esses campos; qualquer outro é recusado. Cancelar não apaga dados.
import { NextResponse } from "next/server";
import { adminGestao, exigirChaveGestao, logGestao, COLUNAS_CONTA_GESTAO } from "../../../../../../lib/gestao/servidor";
import { validarAtualizacaoConta } from "../../../../../../lib/gestao/api-gestao";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const negado = exigirChaveGestao(req);
  if (negado) return negado;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ ok: false, erro: "conta_id inválido." }, { status: 400 });
  const { data, error } = await adminGestao().from("contas").select(COLUNAS_CONTA_GESTAO).eq("id", id).maybeSingle();
  if (error) return NextResponse.json({ ok: false, erro: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ ok: false, erro: "Conta não encontrada." }, { status: 404 });
  return NextResponse.json({ ok: true, conta: data });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const negado = exigirChaveGestao(req);
  if (negado) return negado;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ ok: false, erro: "conta_id inválido." }, { status: 400 });
  let body: unknown;
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, erro: "JSON inválido." }, { status: 400 }); }
  const v = validarAtualizacaoConta(body);
  if (!v.ok) return NextResponse.json({ ok: false, erro: v.erro }, { status: 400 });
  const sb = adminGestao();
  const { data: antes, error: eAntes } = await sb.from("contas").select(COLUNAS_CONTA_GESTAO).eq("id", id).maybeSingle();
  if (eAntes) return NextResponse.json({ ok: false, erro: eAntes.message }, { status: 500 });
  if (!antes) return NextResponse.json({ ok: false, erro: "Conta não encontrada." }, { status: 404 });
  const { data: depois, error } = await sb.from("contas").update(v.campos).eq("id", id).select(COLUNAS_CONTA_GESTAO).single();
  if (error) return NextResponse.json({ ok: false, erro: error.message }, { status: 500 });
  const mudou = Object.keys(v.campos).map(k => `${k}: ${String((antes as Record<string, unknown>)[k] ?? "—")} → ${String((v.campos as Record<string, unknown>)[k] ?? "—")}`).join("; ");
  await logGestao(sb, id, "update", `Gestão Arato alterou a conta (${mudou})`, antes, depois);
  return NextResponse.json({ ok: true, conta: depois });
}
