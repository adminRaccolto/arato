import { adminGestao, exigirChaveGestao, logGestao } from "../../../../../../../lib/gestao/servidor";
import { montarCatalogo, modulosVendaveisAParte, validarUsuariosAdicionais } from "../../../../../../../lib/gestao/api-gestao";

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const negado = exigirChaveGestao(req);
  if (negado) return negado;

  const { id } = await params;
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)) {
    return Response.json({ ok: false, erro: "Conta inválida." }, { status: 400 });
  }

  let entrada: { pacote?: unknown; add_ons?: unknown; usuarios_adicionais?: unknown } | null;
  try {
    const texto = await req.text();
    if (Buffer.byteLength(texto) > 4096) return Response.json({ ok: false, erro: "Dados muito longos." }, { status: 413 });
    entrada = JSON.parse(texto);
  } catch {
    return Response.json({ ok: false, erro: "Dados inválidos." }, { status: 400 });
  }

  const catalogo = montarCatalogo();
  const pacote = catalogo.pacotes.find(item => item.id === entrada?.pacote);
  const adicionais = entrada?.add_ons;
  const usuariosAdicionais = entrada?.usuarios_adicionais ?? 0;
  if (!pacote || !validarUsuariosAdicionais(usuariosAdicionais, pacote.id) || !Array.isArray(adicionais) || adicionais.length > catalogo.add_ons.length) {
    return Response.json({ ok: false, erro: "Confira o pacote e os adicionais do contrato." }, { status: 422 });
  }

  const vendaveis = new Set(modulosVendaveisAParte());
  if (adicionais.some(item => typeof item !== "string" || !vendaveis.has(item))) {
    return Response.json({ ok: false, erro: "Revise os adicionais disponíveis para o pacote contratado." }, { status: 422 });
  }

  const sb = adminGestao();
  const { data, error } = await sb.rpc("gestao_aplicar_plano_comercial", {
    p_conta: id,
    p_usuarios_adicionais: usuariosAdicionais,
    p_pacote: pacote.id,
    p_adicionais: [...new Set<string>(adicionais)],
  });
  if (error || typeof data?.encontrada !== "boolean") {
    return Response.json({ ok: false, erro: "Não foi possível aplicar o pacote contratado." }, { status: 503 });
  }
  if (!data?.encontrada) return Response.json({ ok: false, erro: "Conta não encontrada no Arato." }, { status: 404 });

  if (data.alterado) {
    await logGestao(sb, id, "update", "Pacote contratado aplicado pela Gestão Arato",
      { pacote: data.pacote_anterior },
      { pacote: pacote.id, adicionais_habilitados: data.adicionais_habilitados },
    );
  }

  return Response.json({ ok: true, alterado: data.alterado === true });
}
