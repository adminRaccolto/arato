import type { SupabaseClient } from "@supabase/supabase-js";

export function destinoCrmArato() {
  const endpoint = process.env.ARATO_ERP_CRM_WEBHOOK_URL;
  const token = process.env.ARATO_ERP_CRM_WEBHOOK_TOKEN;
  if (!endpoint || !token || token.length < 32) return null;
  const url = URL.parse(endpoint);
  if (!url || url.protocol !== "https:" || url.username || url.password
    || url.hostname === "app.raccolto.com.br" || /^(mentora|mentorasys)(-|\.)/i.test(url.hostname)) return null;
  return { url, token };
}

type Destino = NonNullable<ReturnType<typeof destinoCrmArato>>;

type CadastroDeTeste = {
  conta_id: string;
  nome: string;
  empresa: string;
  email: string;
  telefone?: string | null;
};

export async function enviarOportunidadeTeste(
  supabase: SupabaseClient,
  destino: Destino,
  cadastro: CadastroDeTeste,
): Promise<boolean> {
  try {
    const response = await fetch(destino.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${destino.token}` },
      body: JSON.stringify({
        interesse: "teste",
        conta_id: cadastro.conta_id,
        nome: cadastro.nome.trim().slice(0, 150),
        empresa: cadastro.empresa.trim().slice(0, 150),
        email: cadastro.email.trim().toLowerCase(),
        telefone: cadastro.telefone?.replace(/\D/g, "").slice(0, 15),
      }),
      signal: AbortSignal.timeout(6000),
      redirect: "error",
    });

    if (!response.ok) return false;
    const resultado = await response.json();
    if (resultado?.ok !== true || typeof resultado.oportunidade_id !== "string") return false;

    const { error } = await supabase.from("contas")
      .update({ crm_mentorasys_enviado_em: new Date().toISOString() })
      .eq("id", cadastro.conta_id)
      .eq("origem", "site_teste")
      .is("crm_mentorasys_enviado_em", null);
    return !error;
  } catch {
    return false;
  }
}
