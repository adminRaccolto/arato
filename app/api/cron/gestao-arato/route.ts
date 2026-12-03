import { createClient } from "../../../../lib/supabase-servidor";
import { destinoCrmArato, enviarOportunidadeTeste } from "../../../../lib/gestao/oportunidades";

export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ ok: false }, { status: 401 });
  }

  const destino = destinoCrmArato();
  if (!destino) return Response.json({ ok: true, integracao_configurada: false });

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const { data: contas, error } = await supabase.from("contas")
    .select("id,nome,email_contato,telefone")
    .eq("origem", "site_teste")
    .is("crm_mentorasys_enviado_em", null)
    .not("email_contato", "is", null)
    .order("crm_mentorasys_tentativa_em", { nullsFirst: true })
    .order("created_at")
    .limit(30);
  if (error) return Response.json({ ok: false, erro: "Falha ao consultar cadastros pendentes." }, { status: 500 });
  if (!contas.length) return Response.json({ ok: true, enviados: 0, pendentes: 0 });

  const ids = contas.map(conta => conta.id);
  const [perfis, fazendas] = await Promise.all([
    supabase.from("perfis").select("conta_id,nome").in("conta_id", ids).eq("role", "client"),
    supabase.from("fazendas").select("conta_id").in("conta_id", ids).not("produtor_id", "is", null),
  ]);
  if (perfis.error || fazendas.error) {
    return Response.json({ ok: false, erro: "Falha ao conferir os cadastros de teste." }, { status: 500 });
  }

  const nomes = new Map(perfis.data.map(perfil => [perfil.conta_id, perfil.nome]));
  const contasComFazenda = new Set(fazendas.data.map(fazenda => fazenda.conta_id));
  const { error: erroTentativa } = await supabase.from("contas")
    .update({ crm_mentorasys_tentativa_em: new Date().toISOString() })
    .in("id", ids)
    .is("crm_mentorasys_enviado_em", null);
  if (erroTentativa) return Response.json({ ok: false, erro: "Falha ao marcar a tentativa." }, { status: 500 });

  let enviados = 0;
  for (let indice = 0; indice < contas.length; indice += 5) {
    const resultados = await Promise.all(contas.slice(indice, indice + 5).map(conta => {
      const nome = nomes.get(conta.id);
      if (!nome || !conta.email_contato || !contasComFazenda.has(conta.id)) return false;
      return enviarOportunidadeTeste(supabase, destino, {
        conta_id: conta.id,
        nome,
        empresa: conta.nome,
        email: conta.email_contato,
        telefone: conta.telefone,
      });
    }));
    enviados += resultados.filter(Boolean).length;
  }

  return Response.json({ ok: true, enviados, pendentes: contas.length - enviados });
}
