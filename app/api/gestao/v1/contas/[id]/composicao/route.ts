// PUT /api/gestao/v1/contas/{conta_id}/composicao — módulos que o contrato do cliente liga (Gestão Arato).
// Corpo: { modulos: { [modulo]: true|false } }, mapa dos recursos que podem entrar ou sair dos pacotes.
// Grava com etiqueta própria: mudar a composição de um pacote-base (PUT /catalogo) ou trocar o pacote da conta não
// mexe nela. Ajuste individual feito no painel (Admin Arato ou agentes de IA) fica e volta em "mantidos".
// GET devolve o que está gravado por esta rota.
import { NextResponse } from "next/server";
import { adminGestao, exigirChaveGestao, logGestao } from "../../../../../../../lib/gestao/servidor";
import { MOTIVO_COMPOSICAO_CONTRATO, validarComposicaoConta } from "../../../../../../../lib/gestao/api-gestao";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const negado = exigirChaveGestao(req);
  if (negado) return negado;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ ok: false, erro: "conta_id inválido." }, { status: 400 });
  const { data, error } = await adminGestao().from("conta_modulos").select("modulo, habilitado").eq("conta_id", id).eq("motivo", MOTIVO_COMPOSICAO_CONTRATO);
  if (error) return NextResponse.json({ ok: false, erro: "Composição indisponível." }, { status: 500 });
  return NextResponse.json({ ok: true, modulos: Object.fromEntries((data ?? []).map(m => [m.modulo, m.habilitado])) }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const negado = exigirChaveGestao(req);
  if (negado) return negado;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ ok: false, erro: "conta_id inválido." }, { status: 400 });
  let body: unknown;
  try {
    const texto = await req.text();
    if (Buffer.byteLength(texto) > 8192) return NextResponse.json({ ok: false, erro: "Dados muito longos." }, { status: 413 });
    body = JSON.parse(texto);
  } catch {
    return NextResponse.json({ ok: false, erro: "JSON inválido." }, { status: 400 });
  }
  const v = validarComposicaoConta(body);
  if (!v.ok) return NextResponse.json({ ok: false, erro: v.erro }, { status: 422 });

  const sb = adminGestao();
  const { data, error } = await sb.rpc("gestao_definir_composicao_conta", { p_conta: id, p_modulos: v.modulos, p_operador: "Gestão Arato" });
  if (error) {
    const faltaSecao = error.code === "PGRST202" || /could not find the function/i.test(error.message);
    return NextResponse.json({ ok: false, erro: faltaSecao ? "A composição por cliente ainda não foi instalada no banco do Arato." : "Não foi possível gravar a composição." }, { status: 503 });
  }
  if (data?.estado === "nao_encontrada") return NextResponse.json({ ok: false, erro: "Conta não encontrada no Arato." }, { status: 404 });

  const alterados = (data?.alterados ?? []) as { modulo: string; habilitado: boolean }[];
  if (alterados.length) {
    await logGestao(sb, id, "update",
      `Gestão Arato aplicou os módulos do contrato (${alterados.map(m => `${m.modulo}: ${m.habilitado ? "ligado" : "desligado"}`).join("; ")})`,
      null, { modulos: alterados });
  }
  return NextResponse.json({ ok: true, alterado: alterados.length > 0, mantidos: (data?.mantidos ?? []) as string[] });
}
