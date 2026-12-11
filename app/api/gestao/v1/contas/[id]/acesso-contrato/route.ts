import { adminGestao, exigirChaveGestao, logGestao } from "../../../../../../../lib/gestao/servidor";
import { montarCatalogo, modulosVendaveisAParte, validarUsuariosAdicionais } from "../../../../../../../lib/gestao/api-gestao";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const negado = exigirChaveGestao(req);
  if (negado) return negado;
  const { id } = await params;
  let entrada: { contrato_id?: string; acao?: string; pacote?: string; add_ons?: string[]; usuarios_adicionais?: unknown; pro_bono?: boolean } | null;
  try {
    const texto = await req.text();
    if (Buffer.byteLength(texto) > 4096) return Response.json({ ok: false }, { status: 413 });
    entrada = JSON.parse(texto);
  } catch { return Response.json({ ok: false }, { status: 400 }); }

  if (!uuid.test(id) || typeof entrada?.contrato_id !== "string" || !uuid.test(entrada.contrato_id)
    || !["ATIVAR", "BLOQUEAR", "REATIVAR"].includes(entrada?.acao ?? "")) {
    return Response.json({ ok: false, erro: "Confira a ação, a conta e o contrato." }, { status: 422 });
  }
  const catalogo = montarCatalogo();
  const pacote = catalogo.pacotes.find(item => item.id === entrada.pacote);
  const adicionais = entrada.add_ons ?? [];
  const usuariosAdicionais = entrada.usuarios_adicionais ?? 0;
  if (entrada.acao === "ATIVAR") {
    const disponiveis = new Set(modulosVendaveisAParte());
    if (!pacote || !validarUsuariosAdicionais(usuariosAdicionais, pacote.id) || !Array.isArray(adicionais) || adicionais.some(item => !disponiveis.has(item))
      || typeof entrada.pro_bono !== "boolean") return Response.json({ ok: false, erro: "Revise a configuração do contrato." }, { status: 422 });
  }
  const sb = adminGestao();
  const { data, error } = await sb.rpc("gestao_acesso_plano_comercial", {
    p_conta: id, p_contrato: entrada.contrato_id, p_acao: entrada.acao,
    p_pacote: pacote?.id ?? null, p_adicionais: entrada.acao === "ATIVAR" ? [...new Set(adicionais)] : [],
    p_usuarios_adicionais: entrada.acao === "ATIVAR" ? usuariosAdicionais : 0,
    p_pro_bono: entrada.pro_bono === true,
  });
  if (error || !data?.estado) return Response.json({ ok: false, erro: "A alteração do acesso não foi confirmada." }, { status: 503 });
  if (data.estado === "nao_encontrada") return Response.json({ ok: false }, { status: 404 });
  if (data.estado === "contrato_diferente") return Response.json({ ok: false, erro: "Outro contrato administra esta conta." }, { status: 409 });
  await logGestao(sb, id, "update", `Acesso de contrato: ${entrada.acao}`, null, { status: data.status });
  return Response.json({ ok: true, status: data.status });
}
