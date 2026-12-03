// /api/gestao/v1/contas — clientes do Arato para o MentoraSys (Gestão Arato, empresa AGB).
//   GET  → lista contas com pacote, status, datas, add-ons ligados e uso (usuários, fazendas, área, último acesso)
//   POST → cria cliente completo (conta + fazenda + produtor + usuário + e-mail com senha provisória),
//          já com pacote/status/datas e add-ons. E-mail que já tem login no Arato é recusado.
import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { adminGestao, exigirChaveGestao, logGestao, COLUNAS_CONTA_GESTAO } from "../../../../../lib/gestao/servidor";
import { validarNovoCliente, modulosVendaveisAParte } from "../../../../../lib/gestao/api-gestao";
import { criarClienteCompleto } from "../../../../../lib/criarClienteCompleto";

type Sb = ReturnType<typeof adminGestao>;

async function todas<T>(sb: Sb, tabela: string, colunas: string): Promise<T[]> {
  const out: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb.from(tabela).select(colunas).order("id").range(de, de + 999);
    if (error) throw new Error(`${tabela}: ${error.message}`);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return out;
  }
}

export async function GET(req: Request) {
  const negado = exigirChaveGestao(req);
  if (negado) return negado;
  const sb = adminGestao();
  try {
    const [contas, fazendas, perfis, modulos] = await Promise.all([
      todas<Record<string, unknown> & { id: string }>(sb, "contas", COLUNAS_CONTA_GESTAO),
      todas<{ id: string; conta_id: string | null; area_total_ha: number | null }>(sb, "fazendas", "id, conta_id, area_total_ha"),
      todas<{ id: string; user_id: string | null; conta_id: string | null; role: string | null; produto: string | null }>(sb, "perfis", "id, user_id, conta_id, role, produto"),
      sb.from("conta_modulos").select("conta_id, modulo, habilitado").eq("habilitado", true).in("modulo", modulosVendaveisAParte()),
    ]);
    if (modulos.error) throw new Error("conta_modulos: " + modulos.error.message);
    const ultimoAcesso = new Map<string, string>();
    for (let page = 1; page < 50; page++) {
      const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw new Error("Auth: " + error.message);
      for (const u of data.users) if (u.last_sign_in_at) ultimoAcesso.set(u.id, u.last_sign_in_at);
      if (data.users.length < 1000) break;
    }
    const lista = contas.map(c => {
      const fz = fazendas.filter(f => f.conta_id === c.id);
      const usuarios = perfis.filter(p => p.conta_id === c.id && !(p.role ?? "").startsWith("raccotlo") && p.role !== "bpo");
      const acessos = usuarios.map(p => (p.user_id ? ultimoAcesso.get(p.user_id) : undefined)).filter((x): x is string => !!x).sort();
      return {
        ...c,
        add_ons: (modulos.data ?? []).filter(m => m.conta_id === c.id).map(m => m.modulo).sort(),
        uso: {
          usuarios_arato: usuarios.filter(p => p.produto !== "campo").length,
          usuarios_campo: usuarios.filter(p => p.produto === "campo").length,
          fazendas: fz.length,
          area_total_ha: Math.round(fz.reduce((s, f) => s + (Number(f.area_total_ha) || 0), 0) * 100) / 100,
          ultimo_acesso: acessos.at(-1) ?? null,
        },
      };
    });
    return NextResponse.json({ ok: true, contas: lista }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ ok: false, erro: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const negado = exigirChaveGestao(req);
  if (negado) return negado;
  let body: unknown;
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, erro: "JSON inválido." }, { status: 400 }); }
  const v = validarNovoCliente(body);
  if (!v.ok) return NextResponse.json({ ok: false, erro: v.erro }, { status: 400 });
  const { dados, conta } = v;
  const sb = adminGestao();
  const referencia = (body as { provisionamento_id?: unknown })?.provisionamento_id;
  if (referencia !== undefined && (typeof referencia !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(referencia))) {
    return NextResponse.json({ ok: false, erro: "Referência de cadastro inválida." }, { status: 422 });
  }
  if (typeof referencia === "string") {
    const { data, error } = await sb.from("contas").select("id,gestao_provisionamento_pronto_em")
      .eq("gestao_provisionamento_id", referencia).maybeSingle();
    if (error) return NextResponse.json({ ok: false, erro: "O cadastro não pôde ser conferido." }, { status: 503 });
    if (data) return data.gestao_provisionamento_pronto_em
      ? NextResponse.json({ ok: true, conta_id: data.id })
      : NextResponse.json({ ok: false, erro: "Já existe um cadastro em andamento para este contrato." }, { status: 409 });
  }
  // Senha provisória forte; o cliente é obrigado a trocar no primeiro acesso (must_change_password).
  const senha = randomBytes(9).toString("base64").replace(/[+/=]/g, "x") + "#7";
  let criado;
  try {
    criado = await criarClienteCompleto({
      tipo: dados.tipo, nome: dados.nome, cpf_cnpj: dados.cpf_cnpj, email_cliente: dados.email_cliente, telefone: dados.telefone,
      municipio_cliente: dados.municipio_cliente, estado_cliente: dados.estado_cliente,
      fazenda_nome: dados.fazenda_nome, fazenda_municipio: dados.fazenda_municipio, fazenda_estado: dados.fazenda_estado, fazenda_area: dados.fazenda_area,
      user_nome: dados.user_nome, user_email: dados.user_email, user_senha: senha, recusar_email_existente: true,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ ok: false, erro: msg }, { status: /já cadastrado/.test(msg) ? 409 : 500 });
  }
  const avisos: string[] = [];
  const extras: Record<string, unknown> = { ...conta };
  if (dados.cpf_cnpj) extras.cpf_cnpj = dados.cpf_cnpj;
  if (dados.email_cliente) extras.email_contato = dados.email_cliente;
  if (dados.telefone) extras.telefone = dados.telefone;
  if (dados.municipio_cliente) extras.cidade = dados.municipio_cliente;
  if (dados.estado_cliente) extras.estado = dados.estado_cliente;
  const { error: eConta } = await sb.from("contas").update(extras).eq("id", criado.conta_id);
  if (eConta) avisos.push("Conta criada, mas pacote/status não gravados: " + eConta.message);
  if (dados.add_ons?.length) {
    const { error } = await sb.from("conta_modulos").upsert(
      dados.add_ons.map(m => ({ conta_id: criado.conta_id, modulo: m, habilitado: true, motivo: "Contrato (MentoraSys)" })),
      { onConflict: "conta_id,modulo" },
    );
    if (error) avisos.push("Add-ons não ligados: " + error.message);
  }
  if (typeof referencia === "string") {
    if (avisos.length) return NextResponse.json({ ok: false, erro: "Cadastro iniciado e pendente de conferência." }, { status: 409 });
    const { error } = await sb.from("contas").update({ gestao_provisionamento_pronto_em: new Date().toISOString() })
      .eq("id", criado.conta_id).eq("gestao_provisionamento_id", referencia);
    if (error) return NextResponse.json({ ok: false, erro: "A conclusão do cadastro não foi confirmada." }, { status: 503 });
  }
  await logGestao(sb, criado.conta_id, "insert", `Cliente criado pela Gestão Arato (pacote ${conta.pacote})`, null, { ...extras, add_ons: dados.add_ons ?? [] });
  return NextResponse.json({
    ok: true, conta_id: criado.conta_id, fazenda_id: criado.fazenda_id, user_email: criado.user_email,
    email_enviado: criado.email_enviado, avisos,
  }, { status: 201 });
}
