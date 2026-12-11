import { adminGestao, exigirChaveGestao } from "../../../../../../lib/gestao/servidor";
import { modulosVendaveisAParte } from "../../../../../../lib/gestao/api-gestao";

const limite = 1000;
const colunas = "id,nome,pacote,status,data_vencimento,valor_mensalidade,pro_bono,conta_modulos(modulo,motivo)";

export async function GET(req: Request) {
  const negado = exigirChaveGestao(req);
  if (negado) return negado;

  const sb = adminGestao();
  const vendaveis = new Set(modulosVendaveisAParte());
  const contas = [];
  for (let inicio = 0; ; inicio += limite) {
    const { data, error } = await sb.from("contas")
      .select(colunas)
      .eq("conta_modulos.habilitado", true)
      .order("id")
      .range(inicio, inicio + limite - 1);
    if (error) return Response.json({ ok: false, erro: "Carteira comercial indisponível." }, { status: 500 });

    contas.push(...data.map(({ conta_modulos, ...conta }) => ({
      ...conta,
      add_ons: conta_modulos.filter(item => vendaveis.has(item.modulo) && item.motivo !== "Composição do pacote" && item.motivo !== "Arato Campo do plano contratado").map(item => item.modulo).sort(),
    })));
    if (data.length < limite) break;
  }

  return Response.json({ ok: true, visao: "comercial", contas }, { headers: { "Cache-Control": "no-store" } });
}
