import { AGENTES_IA, montarCatalogo } from "../../../../../../../lib/gestao/api-gestao";
import { adminGestao, exigirChaveGestao, lerComposicaoPlanos } from "../../../../../../../lib/gestao/servidor";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
type Parametros = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Parametros) {
  const negado = exigirChaveGestao(req);
  if (negado) return negado;
  const { id } = await params;
  if (!uuid.test(id)) return Response.json({ ok: false }, { status: 422 });

  const sb = adminGestao();
  const { data: conta, error } = await sb.from("contas").select("pacote,gestao_contrato_atual_id,conta_modulos(modulo,habilitado,motivo,gestao_alterado_em)")
    .eq("id", id).maybeSingle();
  if (error) return Response.json({ ok: false }, { status: 503 });
  if (!conta) return Response.json({ ok: false }, { status: 404 });

  try {
    const composicao = await lerComposicaoPlanos();
    const plano = montarCatalogo(composicao.regras).pacotes.find(item => item.id === conta.pacote);
    const modulos = new Map(conta.conta_modulos.map(item => [item.modulo, item]));
    const agentes = AGENTES_IA.map(modulo => ({
      modulo,
      habilitado: modulos.get(modulo)?.habilitado ?? ((modulo === "whatsapp_agente" && !conta.gestao_contrato_atual_id) || Boolean(plano?.modulos.some(item => item.id === modulo))),
      alterado_em: modulos.get(modulo)?.motivo === "Ajuste individual (MentoraSys)" ? modulos.get(modulo)?.gestao_alterado_em ?? null : null,
      ajuste_individual: modulos.get(modulo)?.motivo === "Ajuste individual (MentoraSys)",
    }));
    return Response.json({ ok: true, agentes }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}

export async function PUT(req: Request, { params }: Parametros) {
  const negado = exigirChaveGestao(req);
  if (negado) return negado;
  const { id } = await params;
  const texto = await req.text();
  if (texto.length > 2048) return Response.json({ ok: false }, { status: 413 });
  let corpo;
  try { corpo = JSON.parse(texto); } catch { return Response.json({ ok: false }, { status: 400 }); }

  if (!uuid.test(id) || !AGENTES_IA.includes(corpo?.modulo) || typeof corpo.habilitado !== "boolean"
    || typeof corpo.operador !== "string" || !corpo.operador.trim() || corpo.operador.length > 120) {
    return Response.json({ ok: false }, { status: 422 });
  }

  const { data, error } = await adminGestao().rpc("gestao_alterar_agente_conta", {
    p_conta: id, p_modulo: corpo.modulo, p_habilitado: corpo.habilitado, p_operador: corpo.operador,
  });
  if (error || !data) return Response.json({ ok: false }, { status: 503 });
  if (data.estado === "nao_encontrado") return Response.json({ ok: false }, { status: 404 });
  return Response.json({ ok: true, modulo: corpo.modulo, habilitado: corpo.habilitado, ajuste_individual: true, alterado_em: data.alterado_em ?? null });
}
