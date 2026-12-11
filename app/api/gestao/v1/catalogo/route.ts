import { adminGestao, exigirChaveGestao, lerComposicaoPlanos } from "../../../../../lib/gestao/servidor";
import { montarCatalogo, RECURSOS_EDITAVEIS, validarMudancasCatalogo } from "../../../../../lib/gestao/api-gestao";

export async function GET(req: Request) {
  const negado = exigirChaveGestao(req);
  if (negado) return negado;
  try {
    const composicao = await lerComposicaoPlanos();
    return Response.json({
      ok: true, ...montarCatalogo(composicao.regras), versao: composicao.versao,
      recursos_editaveis: RECURSOS_EDITAVEIS, atualizado_em: composicao.atualizado_em,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ ok: false, erro: "Catálogo indisponível." }, { status: 503 });
  }
}

export async function PUT(req: Request) {
  const negado = exigirChaveGestao(req);
  if (negado) return negado;
  const texto = await req.text();
  if (texto.length > 32768) return Response.json({ ok: false }, { status: 413 });

  let corpo;
  try { corpo = JSON.parse(texto); } catch { return Response.json({ ok: false }, { status: 400 }); }
  const mudancas = validarMudancasCatalogo(corpo?.mudancas);
  if (!mudancas || typeof corpo.versao !== "string" || !/^[\da-f-]{36}$/i.test(corpo.versao)
    || typeof corpo.operador !== "string" || !corpo.operador.trim() || corpo.operador.length > 120) {
    return Response.json({ ok: false, erro: "Revise os recursos escolhidos." }, { status: 422 });
  }
  const { data, error } = await adminGestao().rpc("gestao_editar_composicao_planos", {
    p_versao: corpo.versao, p_mudancas: mudancas, p_operador: corpo.operador,
  });
  if (error || !data) return Response.json({ ok: false, erro: "Alteração do catálogo indisponível." }, { status: 503 });
  if (data.estado === "desatualizado") return Response.json({ ok: false, erro: "O catálogo foi alterado. Recarregue a página." }, { status: 409 });
  return Response.json({ ok: true, versao: data.versao });
}
