import { NextResponse } from "next/server";
import { createClient } from "../../../../lib/supabase-servidor";
import { Resend } from "resend";
import { exigirAcessoFazenda, exigirAcessoConta, exigirRaccoltoAdmin } from "../../../../lib/api-auth";
import { PLANOS_DEFAULT, type PlanoId } from "../../../../lib/planos";
import { RACCOTLO_SUPERADMIN, ehHubAcessoValido } from "../../../../lib/raccotlo-auth";

function adminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );
}

export async function POST(req: Request) {
  try {
    const {
      fazenda_id,
      conta_id,
      user_nome,
      user_email,
      user_senha,
      grupo_id,
      fazenda_nome,
      fazenda_municipio,
      fazenda_estado,
      enviar_email = true,
      whatsapp = null,
      hub_acesso = null,  // "raccotlo_gestor" | "raccotlo_seletor" | "client" — só para usuários Raccotlo
    } = await req.json();

    if (!fazenda_id || !user_nome || !user_email || !user_senha) {
      return NextResponse.json({ ok: false, error: "Campos obrigatórios faltando" }, { status: 400 });
    }
    if (hub_acesso != null && !ehHubAcessoValido(hub_acesso)) {
      return NextResponse.json({ ok: false, error: "Acesso interno inválido" }, { status: 400 });
    }

    // Segurança (23/10/2026): a rota aceitava pedido sem login — dava para criar usuário com acesso interno
    // Raccolto ou trocar a senha de qualquer usuário só sabendo o e-mail. Agora: acesso à fazenda (e à conta, se
    // informada), acesso interno só a pedido da equipe Raccolto, e senha só é redefinida para usuário do mesmo cliente.
    const negado = await exigirAcessoFazenda(req, fazenda_id) ?? (conta_id ? await exigirAcessoConta(req, conta_id) : null)
      ?? (hub_acesso && hub_acesso !== "client" ? await exigirRaccoltoAdmin(req) : null);
    if (negado) return negado;

    const supabase = adminClient();

    // Se conta_id não foi informado, busca da fazenda (garante que o novo usuário
    // sempre herde o conta_id correto mesmo quando raccotlo impersona cliente antigo)
    let contaIdFinal: string | null = conta_id ?? null;
    if (!contaIdFinal && fazenda_id) {
      const { data: faz } = await supabase
        .from("fazendas")
        .select("conta_id")
        .eq("id", fazenda_id)
        .maybeSingle();
      contaIdFinal = (faz as { conta_id?: string } | null)?.conta_id ?? null;
    }

    // Limite de usuários do plano: vale para o cliente; a equipe Raccolto pode passar dele numa implantação.
    if (contaIdFinal && (await exigirRaccoltoAdmin(req))) {
      const { data: contaPlano, error: erroPlano } = await supabase.from("contas").select("pacote, gestao_usuarios_adicionais").eq("id", contaIdFinal).maybeSingle();
      if (erroPlano) throw new Error("Não foi possível consultar o limite de usuários da conta.");
      const limiteBase = PLANOS_DEFAULT[contaPlano?.pacote as PlanoId]?.limite_usuarios ?? null;
      if (limiteBase !== null) {
        const limite = limiteBase + (contaPlano?.gestao_usuarios_adicionais ?? 0);
        const { data: daConta } = await supabase.from("perfis").select("user_id, role, produto").eq("conta_id", contaIdFinal);
        const atuais = (daConta ?? []).filter(p => p.produto !== "campo" && !String(p.role ?? "").startsWith("raccotlo"));
        const { data: { users: comEmail } } = await supabase.auth.admin.listUsers({ perPage: 1000 });
        const jaEhDaConta = comEmail.some(u => u.email?.toLowerCase() === String(user_email).toLowerCase() && atuais.some(p => p.user_id === u.id));
        if (!jaEhDaConta && atuais.length >= limite) {
          return NextResponse.json({ ok: false, error: `O plano permite ${limite} usuários e a conta já tem ${atuais.length}. Fale com a Raccolto para ampliar.` }, { status: 409 });
        }
      }
    }

    // Determinar role antes da criação para incluir no user_metadata
    const emailLower = (user_email ?? "").toLowerCase();
    const isGino = emailLower === RACCOTLO_SUPERADMIN;
    const roleMeta = isGino ? "raccotlo" : (hub_acesso ?? "client");

    // ── 1. Criar ou recuperar usuário no Supabase Auth ──
    let authUserId: string;
    let senhaRedefinida = false;

    const { data: authData, error: authErr } = await supabase.auth.admin.createUser({
      email:         user_email,
      password:      user_senha,
      email_confirm: true,
      user_metadata: { must_change_password: true, nome: user_nome, role: roleMeta },
    });

    if (authErr) {
      if (!authErr.message.includes("already been registered")) {
        throw new Error("Auth: " + authErr.message);
      }
      // Usuário já existe no Auth → buscar pelo email
      const { data: lista, error: listErr } = await supabase.auth.admin.listUsers();
      if (listErr) throw new Error("Busca Auth: " + listErr.message);
      const existente = lista.users.find(u => u.email?.toLowerCase() === user_email.toLowerCase());
      if (!existente) throw new Error("Usuário não encontrado após conflito de e-mail.");
      authUserId = existente.id;
      // Usuário Raccolto tem conta_id vazio — nunca conta como "mesmo cliente".
      const { data: perfilDoExistente } = await supabase.from("perfis").select("conta_id, role").eq("user_id", authUserId).maybeSingle();
      const doMesmoCliente = !perfilDoExistente
        || (!perfilDoExistente.role?.startsWith("raccotlo") && !!perfilDoExistente.conta_id && perfilDoExistente.conta_id === contaIdFinal);
      if (!doMesmoCliente && await exigirRaccoltoAdmin(req)) {
        return NextResponse.json({ ok: false, error: "Este e-mail já é usado por um usuário de outro cliente." }, { status: 409 });
      }
      // Atualiza a senha para a nova senha informada
      await supabase.auth.admin.updateUserById(authUserId, {
        password:      user_senha,
        user_metadata: { must_change_password: true, nome: user_nome, role: roleMeta },
      });
      senhaRedefinida = true;
    } else {
      authUserId = authData.user.id;
    }

    // ── 2. Criar perfil (upsert) ──
    const { data: perfilExistente } = await supabase.from("perfis").select("role").eq("user_id", authUserId).maybeSingle();
    const roleFinal = isGino
      ? "raccotlo"
      : perfilExistente?.role === "raccotlo"
        ? "raccotlo"                                  // preserva superadmin existente
        : (hub_acesso ?? "client");                   // usa role explícito ou padrão client
    const { error: perfErr } = await supabase.from("perfis").upsert({
      user_id:    authUserId,
      fazenda_id: fazenda_id,
      conta_id:   contaIdFinal,
      nome:       user_nome,
      role:       roleFinal,
    }, { onConflict: "user_id" });
    if (perfErr) {
      if (!senhaRedefinida) await supabase.auth.admin.deleteUser(authUserId);
      throw new Error("Perfil: " + perfErr.message);
    }

    // ── 3. Criar/atualizar registro na tabela usuarios ──
    // O usuário é do cliente: procura o cadastro em qualquer fazenda dele (senão duplicava por fazenda)
    let fazendasDoCliente: string[] = [fazenda_id];
    if (contaIdFinal) {
      const { data: fzsCli } = await supabase.from("fazendas").select("id").eq("conta_id", contaIdFinal);
      if (fzsCli?.length) fazendasDoCliente = [...new Set([fazenda_id, ...fzsCli.map(f => f.id as string)])];
    }
    // Usa select-then-update para não depender de constraint específico
    const { data: usuExist } = await supabase
      .from("usuarios")
      .select("id")
      .in("fazenda_id", fazendasDoCliente)
      .eq("email",      user_email)
      .order("created_at")
      .limit(1)
      .maybeSingle();

    let usuarioRow: { id: string } | null = null;
    if (usuExist) {
      const { data, error: updErr } = await supabase.from("usuarios")
        .update({ auth_user_id: authUserId, nome: user_nome, ativo: true, grupo_id: grupo_id || null, whatsapp: whatsapp || null })
        .eq("id", usuExist.id)
        .select("id").single();
      if (updErr) throw new Error("Usuario: " + updErr.message);
      usuarioRow = data;
    } else {
      const { data, error: insErr } = await supabase.from("usuarios")
        .insert({ fazenda_id, auth_user_id: authUserId, nome: user_nome, email: user_email, ativo: true, grupo_id: grupo_id || null, whatsapp: whatsapp || null })
        .select("id").single();
      if (insErr) throw new Error("Usuario: " + insErr.message);
      usuarioRow = data;
    }

    // ── 4. Enviar e-mail de boas-vindas (opcional) ──
    let emailEnviado = false;
    if (enviar_email) {
      const appUrl    = process.env.NEXT_PUBLIC_APP_URL ?? "https://web.arato.agr.br";
      const resendKey = process.env.RESEND_API_KEY;
      const fromAddr  = process.env.RESEND_FROM ?? "noreply@agr.com.br";
      const nomeFaz   = fazenda_nome ?? "o seu cliente no Arato";
      const munFaz    = fazenda_municipio ?? "";
      const estFaz    = fazenda_estado ?? "";

      if (resendKey) {
        try {
          const resend = new Resend(resendKey);
          await resend.emails.send({
            from:    fromAddr,
            to:      user_email,
            subject: `Seu acesso ao Arato — ${nomeFaz}`,
            html: `
<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#F4F6FA;font-family:system-ui,-apple-system,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#F4F6FA;padding:32px 0;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;border:0.5px solid #DDE2EE;overflow:hidden;">

        <tr>
          <td style="background:#1A4870;padding:28px 32px;">
            <div style="font-size:22px;font-weight:700;color:#ffffff;letter-spacing:-0.3px;">Arato</div>
            <div style="font-size:13px;color:rgba(255,255,255,0.65);margin-top:3px;">Gestão Agrícola</div>
          </td>
        </tr>

        <tr>
          <td style="padding:32px;">
            <p style="margin:0 0 8px;font-size:20px;font-weight:700;color:#1a1a1a;">Bem-vindo, ${user_nome}!</p>
            <p style="margin:0 0 24px;font-size:14px;color:#555;line-height:1.6;">
              Sua conta no Arato foi criada para <strong>${nomeFaz}</strong>.
              Use as credenciais abaixo para fazer seu primeiro acesso.
            </p>

            <table width="100%" cellpadding="0" cellspacing="0" style="background:#F4F6FA;border-radius:8px;border:0.5px solid #DDE2EE;margin-bottom:24px;">
              <tr>
                <td style="padding:20px 24px;">
                  <div style="font-size:11px;color:#888;font-weight:600;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:12px;">Suas credenciais de acesso</div>
                  <table cellpadding="0" cellspacing="0">
                    <tr>
                      <td style="font-size:13px;color:#555;padding-bottom:8px;padding-right:16px;">E-mail</td>
                      <td style="font-size:13px;color:#1a1a1a;font-weight:600;padding-bottom:8px;">${user_email}</td>
                    </tr>
                    <tr>
                      <td style="font-size:13px;color:#555;padding-right:16px;">Senha provisória</td>
                      <td style="font-size:14px;color:#1A4870;font-weight:700;font-family:monospace,monospace;">${user_senha}</td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>

            <table width="100%" cellpadding="0" cellspacing="0" style="background:#FBF3E0;border-radius:8px;border:0.5px solid #C9921B;margin-bottom:28px;">
              <tr>
                <td style="padding:14px 18px;font-size:13px;color:#7A5A12;">
                  <strong>⚠️ Troque a senha no primeiro acesso.</strong> O sistema solicitará automaticamente que você crie uma nova senha segura.
                </td>
              </tr>
            </table>

            <table cellpadding="0" cellspacing="0" style="margin-bottom:28px;">
              <tr>
                <td style="background:#1A4870;border-radius:8px;">
                  <a href="${appUrl}/login" style="display:inline-block;padding:13px 28px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;">
                    Acessar o Arato →
                  </a>
                </td>
              </tr>
            </table>

            <p style="margin:0;font-size:12px;color:#888;line-height:1.6;">
              Se tiver dúvidas, entre em contato com sua consultoria Raccolto.<br>
              Link direto: <a href="${appUrl}/login" style="color:#1A4870;">${appUrl}/login</a>
            </p>
          </td>
        </tr>

        <tr>
          <td style="background:#F4F6FA;padding:16px 32px;border-top:0.5px solid #DDE2EE;">
            <p style="margin:0;font-size:11px;color:#aaa;">
              Arato · Gestão Agrícola${munFaz ? ` · ${munFaz}${estFaz ? ` — ${estFaz}` : ""}` : ""}
            </p>
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`,
          });
          emailEnviado = true;
        } catch {
          // Não bloqueia — usuário já foi criado
        }
      }
    }

    return NextResponse.json({ ok: true, usuario_id: usuarioRow?.id, email_enviado: emailEnviado });
  } catch (err) {
    return NextResponse.json({ ok: false, error: String(err) }, { status: 400 });
  }
}
