// PUT /api/gestao/v1/contas/{conta_id}/modulos — liga/desliga itens vendidos à parte (add-ons, Empresas, App Campo).
// Corpo: { modulos: [{ modulo, habilitado }] }. Módulo que vem no pacote não passa aqui: muda trocando o pacote.
import { NextResponse } from "next/server";
import { adminGestao, exigirChaveGestao, logGestao } from "../../../../../../../lib/gestao/servidor";
import { validarModulos, modulosVendaveisAParte } from "../../../../../../../lib/gestao/api-gestao";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function ligados(sb: ReturnType<typeof adminGestao>, id: string) {
  const { data, error } = await sb.from("conta_modulos").select("modulo, habilitado").eq("conta_id", id).in("modulo", modulosVendaveisAParte());
  if (error) throw new Error(error.message);
  return (data ?? []).filter(m => m.habilitado).map(m => m.modulo).sort();
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const negado = exigirChaveGestao(req);
  if (negado) return negado;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ ok: false, erro: "conta_id inválido." }, { status: 400 });
  try {
    return NextResponse.json({ ok: true, add_ons: await ligados(adminGestao(), id) });
  } catch (e) {
    return NextResponse.json({ ok: false, erro: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const negado = exigirChaveGestao(req);
  if (negado) return negado;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ ok: false, erro: "conta_id inválido." }, { status: 400 });
  let body: unknown;
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, erro: "JSON inválido." }, { status: 400 }); }
  const v = validarModulos(body);
  if (!v.ok) return NextResponse.json({ ok: false, erro: v.erro }, { status: 400 });
  const sb = adminGestao();
  const { data: conta } = await sb.from("contas").select("id").eq("id", id).maybeSingle();
  if (!conta) return NextResponse.json({ ok: false, erro: "Conta não encontrada." }, { status: 404 });
  try {
    const antes = await ligados(sb, id);
    const { error } = await sb.from("conta_modulos").upsert(
      v.modulos.map(m => ({ conta_id: id, modulo: m.modulo, habilitado: m.habilitado, motivo: "Contrato (MentoraSys)" })),
      { onConflict: "conta_id,modulo" },
    );
    if (error) throw new Error(error.message);
    const depois = await ligados(sb, id);
    await logGestao(sb, id, "update", `Gestão Arato alterou add-ons (${v.modulos.map(m => `${m.modulo}: ${m.habilitado ? "ligado" : "desligado"}`).join("; ")})`, { add_ons: antes }, { add_ons: depois });
    return NextResponse.json({ ok: true, add_ons: depois });
  } catch (e) {
    return NextResponse.json({ ok: false, erro: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
