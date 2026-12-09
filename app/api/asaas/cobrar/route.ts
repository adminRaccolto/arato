export async function POST() {
  return Response.json(
    { ok: false, error: "A emissão de novas cobranças nesta tela foi encerrada." },
    { status: 410 },
  );
}
