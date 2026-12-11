// Webhook principal — Evolution API
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "../../../../lib/supabase-servidor";
import { planoInclui, type PlanoId } from "../../../../lib/planos";
import { transcreverAudio } from "../../../../lib/whatsapp-ai";
import { enviarTexto, baixarMidiaBase64 } from "../../../../lib/whatsapp-evolution";
import { buscarSessao, salvarSessao, limparSessao } from "../../../../lib/whatsapp-flows";
import { processarMensagemIA, type Mensagem, type IAResult } from "../../../../lib/whatsapp-claude";
import { executarInsercao } from "../../../../lib/whatsapp-inserir";
import { extrairCedula, formatarConfirmacaoWhatsApp } from "../../../../lib/extrair-cedula";
import { webhookWhatsappAutorizado, CABECALHO_INTERNO, chaveInterna } from "../../../../lib/api-auth";

function sb() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );
}

type AuthResult = {
  usuarioId: string;
  usuarioNome: string;
  usuarioWhatsapp: string;
  fazendaId: string;
  fazendaNome: string;
  authUserId: string | null;
  contaId: string | null;
  todasFazendas: { id: string; nome: string }[];
};

// ── Autenticar número ──────────────────────────────────────────────────────
// Mesmo critério do webhook: o número pode chegar com ou sem o 9 depois do DDD.
function variantesTelefone(telefone: string): string[] {
  const v = [telefone];
  if (telefone.startsWith("55") && telefone.length === 12) v.push(telefone.slice(0, 4) + "9" + telefone.slice(4));
  else if (telefone.startsWith("55") && telefone.length === 13) v.push(telefone.slice(0, 4) + telefone.slice(5));
  return v;
}

async function autenticarNumero(telefone: string): Promise<AuthResult | null> {
  const variantes = [telefone];
  if (telefone.startsWith("55") && telefone.length === 12) {
    variantes.push(telefone.slice(0, 4) + "9" + telefone.slice(4));
  } else if (telefone.startsWith("55") && telefone.length === 13) {
    variantes.push(telefone.slice(0, 4) + telefone.slice(5));
  }

  const { data: rows } = await sb().from("usuarios")
    .select("id, nome, whatsapp, fazenda_id, auth_user_id, fazendas(nome)")
    .in("whatsapp", variantes)
    .eq("ativo", true)
    .limit(1);
  const data = rows?.[0] ?? null;
  if (!data) return null;

  // Prioriza perfis.fazenda_id (fazenda ativa no app) sobre usuarios.fazenda_id
  let fazendaId: string = data.fazenda_id;
  let fazendaNome: string = (Array.isArray(data.fazendas) ? data.fazendas[0] : data.fazendas as { nome: string } | null)?.nome ?? "";
  let contaId: string | null = null;
  let todasFazendas: { id: string; nome: string }[] = [];

  if (data.auth_user_id) {
    const { data: perfil } = await sb().from("perfis")
      .select("fazenda_id, conta_id, fazendas(nome)")
      .eq("user_id", data.auth_user_id)
      .maybeSingle();
    if (perfil?.fazenda_id) {
      fazendaId = perfil.fazenda_id;
      const pfaz = (Array.isArray(perfil.fazendas) ? perfil.fazendas[0] : perfil.fazendas) as { nome: string } | null;
      if (pfaz?.nome) fazendaNome = pfaz.nome;
    }
    contaId = perfil?.conta_id ?? null;

    // Lista todas as fazendas da conta (para farm switcher)
    if (contaId) {
      const { data: fazs } = await sb().from("fazendas")
        .select("id, nome")
        .eq("conta_id", contaId)
        .order("nome");
      todasFazendas = fazs ?? [];
    }
  }

  if (todasFazendas.length === 0) todasFazendas = [{ id: fazendaId, nome: fazendaNome }];

  console.log("[WH] auth: usuario", data.id, "fazenda_id =>", fazendaId, fazendaNome, "| fazendas:", todasFazendas.length);
  return {
    usuarioId: data.id,
    usuarioNome: (data as { nome?: string }).nome ?? "",
    usuarioWhatsapp: (data as { whatsapp?: string }).whatsapp ?? telefone,
    fazendaId, fazendaNome, authUserId: data.auth_user_id ?? null, contaId, todasFazendas,
  };
}

// ── Extrair número limpo do JID ────────────────────────────────────────────
function jidParaTelefone(jid: string): string {
  return jid.replace(/@.*$/, "").replace(/\D/g, "");
}

function ehGrupo(jid: string): boolean {
  return jid.includes("@g.us");
}

function ehNumeroValido(telefone: string): boolean {
  return telefone.length >= 10 && telefone.length <= 15;
}

// ── Handler principal ──────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ ok: true }); }
  // Sem isto qualquer um forjava uma mensagem "de um número cadastrado" e o sistema lançava dados em nome dele.
  if (!webhookWhatsappAutorizado(req, body)) return NextResponse.json({ ok: false, error: "Webhook não autorizado" }, { status: 401 });

  const event = String(body.event ?? "");
  const eventNorm = event.toLowerCase().replace(/_/g, ".");
  if (eventNorm !== "messages.upsert") return NextResponse.json({ ok: true });

  const rawData = body.data;
  const data = (Array.isArray(rawData) ? rawData[0] : rawData) as Record<string, unknown> | undefined;
  if (!data) return NextResponse.json({ ok: true });

  const key = data.key as Record<string, unknown> | undefined;
  if (!key) return NextResponse.json({ ok: true });

  // Idempotência — Evolution API/Baileys pode reentregar o mesmo evento (ex: se não
  // recebe confirmação a tempo). Sem isso, uma reentrega reprocessa a mensagem do
  // zero — inclusive um "sim" de confirmação que dispara executarInsercao() de novo,
  // criando NF/lançamento/operação duplicados.
  const messageId = typeof key.id === "string" ? key.id : undefined;
  if (messageId) {
    const { error: dupErr } = await sb().from("whatsapp_mensagens_processadas").insert({ message_id: messageId });
    if (dupErr) {
      if (dupErr.code === "23505") return NextResponse.json({ ok: true, duplicado: true });
      // Erro diferente de duplicidade (ex: tabela ainda não migrada) — não bloqueia o
      // webhook por isso, apenas segue sem a proteção de idempotência desta mensagem.
      console.warn("[WH] falha ao registrar idempotência:", dupErr.message);
    }
  }

  const remoteJid = String(key.remoteJid ?? "");
  if (key.fromMe === true) return NextResponse.json({ ok: true });
  if (!remoteJid) return NextResponse.json({ ok: true });
  if (ehGrupo(remoteJid)) return NextResponse.json({ ok: true });

  const telefone = jidParaTelefone(remoteJid);
  if (!telefone || !ehNumeroValido(telefone)) return NextResponse.json({ ok: true });

  // Implantação em andamento neste número: o agente de implantação conduz a conversa (ele mesmo
  // responde pelo WhatsApp). Se a tabela ainda não existir, a consulta falha em silêncio e o
  // fluxo operacional segue normalmente.
  const { data: implantacoes } = await sb().from("agente_onboarding")
    .select("conta_id, concluido").in("telefone", variantesTelefone(telefone)).limit(1);
  const implantacao = implantacoes?.[0];
  if (implantacao?.conta_id && !implantacao.concluido) {
    try {
      await fetch(new URL("/api/agente/implantar", req.nextUrl.origin), {
        method: "POST", headers: { "Content-Type": "application/json", [CABECALHO_INTERNO]: chaveInterna() }, body: JSON.stringify(body),
      });
    } catch (e) { console.error("[WH] falha ao encaminhar para implantação:", e); }
    return NextResponse.json({ ok: true, encaminhado: "implantacao" });
  }

  const messageType = String(data.messageType ?? "");
  const message = data.message as Record<string, unknown> | undefined;
  if (!message) return NextResponse.json({ ok: true });

  // ── Autenticar ─────────────────────────────────────────────────────────────
  const auth = await autenticarNumero(telefone);
  if (!auth) return NextResponse.json({ ok: true });
  const { fazendaId, fazendaNome } = auth;
  const { usuarioId, usuarioNome, usuarioWhatsapp, authUserId, todasFazendas, contaId } = auth;

  const banco = sb();
  const fazenda = contaId ? null : await banco.from("fazendas").select("conta_id").eq("id", fazendaId).maybeSingle();
  if (fazenda?.error) return NextResponse.json({ ok: true });
  const contaComercialId = contaId ?? fazenda?.data?.conta_id;
  if (contaComercialId) {
    const [conta, agente] = await Promise.all([
      banco.from("contas").select("pacote, gestao_contrato_atual_id").eq("id", contaComercialId).maybeSingle(),
      banco.from("conta_modulos").select("habilitado").eq("conta_id", contaComercialId)
        .eq("modulo", "whatsapp_agente").maybeSingle(),
    ]);
    if (conta.error || agente.error) return NextResponse.json({ ok: true });
    const ligado = agente.data?.habilitado ?? (
      !conta.data?.gestao_contrato_atual_id || planoInclui(conta.data.pacote as PlanoId, "whatsapp_agente")
    );
    if (!ligado) {
      await enviarTexto(telefone, "O agente do Arato no WhatsApp está desativado para esta conta.");
      return NextResponse.json({ ok: true });
    }
  }

  let textoMensagem = "";
  let imagemBase64: string | undefined;
  let imagemMime: string | undefined;

  if (messageType === "conversation" || messageType === "extendedTextMessage") {
    textoMensagem = String(
      message.conversation ??
      (message.extendedTextMessage as Record<string, unknown> | undefined)?.text ??
      ""
    ).trim();

  } else if (messageType === "audioMessage" || messageType === "pttMessage") {
    try {
      const { base64, mimetype } = await baixarMidiaBase64({ key, message });
      const buf = Buffer.from(base64, "base64");
      textoMensagem = await transcreverAudio(buf, mimetype || "audio/ogg");
      await enviarTexto(telefone, `🎤 _"${textoMensagem}"_`);
    } catch {
      await enviarTexto(telefone, "❌ Não consegui ouvir o áudio. Pode repetir em texto?");
      return NextResponse.json({ ok: true });
    }

  } else if (messageType === "imageMessage") {
    // Legenda da foto (se o usuário escreveu algo junto)
    const legenda = String(
      (message.imageMessage as Record<string, unknown> | undefined)?.caption ?? ""
    ).trim();
    if (legenda) textoMensagem = legenda;
    try {
      const { base64, mimetype } = await baixarMidiaBase64({ key, message });
      imagemBase64 = base64;
      imagemMime   = mimetype || "image/jpeg";
    } catch {
      await enviarTexto(telefone, "❌ Não consegui baixar a imagem. Tente novamente.");
      return NextResponse.json({ ok: true });
    }

  } else if (messageType === "documentMessage") {
    // Arquivo enviado — verificar se é imagem (HEIC, PNG, JPEG etc.)
    const doc = message.documentMessage as Record<string, unknown> | undefined;
    const docMime = String(doc?.mimetype ?? "").toLowerCase();
    const legenda = String(doc?.caption ?? "").trim();
    if (legenda) textoMensagem = legenda;

    if (docMime.startsWith("image/")) {
      if (docMime.includes("heic") || docMime.includes("heif")) {
        await enviarTexto(telefone,
          "📎 _Arquivo HEIC recebido, mas esse formato não é lido automaticamente._\n\n" +
          "Por favor, envie a NF como *foto* (não como arquivo): segure o botão da câmera no WhatsApp e tire a foto direto, ou escolha da galeria sem usar o ícone de clipe 📎.\n\n" +
          "O WhatsApp converte automaticamente para JPEG e consigo ler! 📷"
        );
        return NextResponse.json({ ok: true });
      }
      try {
        const { base64, mimetype } = await baixarMidiaBase64({ key, message });
        imagemBase64 = base64;
        imagemMime   = mimetype || "image/jpeg";
      } catch {
        await enviarTexto(telefone, "❌ Não consegui abrir o arquivo. Tente enviar como foto.");
        return NextResponse.json({ ok: true });
      }

    } else if (docMime === "application/pdf") {
      try {
        const { base64 } = await baixarMidiaBase64({ key, message });
        imagemBase64 = base64;
        imagemMime   = "application/pdf";
      } catch {
        await enviarTexto(telefone, "❌ Não consegui abrir o PDF. Tente enviar novamente.");
        return NextResponse.json({ ok: true });
      }

    } else {
      return NextResponse.json({ ok: true });
    }
  } else {
    return NextResponse.json({ ok: true });
  }

  if (!textoMensagem && !imagemBase64) return NextResponse.json({ ok: true });


  // ── Sessão e histórico ─────────────────────────────────────────────────────
  console.log("[WH] telefone:", telefone, "usuario:", usuarioId, "fazenda:", fazendaId);
  const sessao = await buscarSessao(telefone);
  const historico: Mensagem[] = (sessao?.dados?.historico as Mensagem[] | undefined) ?? [];
  console.log("[WH] sessão:", sessao ? `encontrada (id=${sessao.id})` : "nova", "histórico:", historico.length, "msgs");

  // Comando global de reset
  const textLower = textoMensagem.toLowerCase().trim();
  if (["cancelar", "cancel", "sair", "reiniciar"].includes(textLower)) {
    await limparSessao(telefone);
    await enviarTexto(telefone, `Ok, conversa reiniciada. Fazenda ativa: *${fazendaNome}*. Como posso ajudar?`);
    return NextResponse.json({ ok: true });
  }

  // ── Comando: trocar fazenda ────────────────────────────────────────────────
  // Detecta "trocar para X", "mudar para X", "fazenda X"
  const trocaMatch = textLower.match(/^(?:trocar?|mudar?|ir\s+para?|selecionar?)\s+(?:para\s+|de\s+|pra\s+)?(.+)/);
  if (trocaMatch && todasFazendas.length > 1) {
    const nomeBuscado = trocaMatch[1].trim();
    const fazMatch = todasFazendas.find(f =>
      f.nome.toLowerCase().includes(nomeBuscado) || nomeBuscado.includes(f.nome.toLowerCase())
    );
    if (fazMatch && fazMatch.id !== fazendaId) {
      if (authUserId) {
        await sb().from("perfis").update({ fazenda_id: fazMatch.id }).eq("user_id", authUserId);
      }
      await limparSessao(telefone);
      await enviarTexto(telefone, `✅ Trocado para *${fazMatch.nome}*.\nPróximas operações serão registradas nessa fazenda.`);
      return NextResponse.json({ ok: true });
    } else if (!fazMatch && todasFazendas.length > 1) {
      const lista = todasFazendas.map(f => `• ${f.nome}${f.id === fazendaId ? " ✓" : ""}`).join("\n");
      await enviarTexto(telefone, `❓ Não encontrei "${nomeBuscado}". Suas fazendas:\n${lista}\n\nDiga _"trocar para [nome]"_ para mudar.`);
      return NextResponse.json({ ok: true });
    }
  }

  // Comando: listar fazendas disponíveis
  if (["fazendas", "minhas fazendas", "listar fazendas"].includes(textLower) && todasFazendas.length > 1) {
    const lista = todasFazendas.map(f => `• ${f.nome}${f.id === fazendaId ? " ✓ _(ativa)_" : ""}`).join("\n");
    await enviarTexto(telefone, `🏡 Suas fazendas:\n${lista}\n\nDiga _"trocar para [nome]"_ para mudar a fazenda ativa.`);
    return NextResponse.json({ ok: true });
  }

  // ── Imagem — passa diretamente para Claude (sem pré-extração) ────────────────
  let textoParaIA = textoMensagem;
  if (imagemBase64) {
    await enviarTexto(telefone, "🔍 Lendo a imagem...");
    // textoParaIA continua sendo a legenda/texto do usuário
    // A imagem vai como content block separado no processarMensagemIA
  }

  // ── Pagamento já efetuado: injeta hint obrigatório antes de Claude ─────────
  const pagoPalavras = [
    "paguei em dinheiro", "pago em dinheiro", "paguei no dinheiro",
    "paguei em pix", "paguei no pix", "paguei via pix",
    "paguei à vista", "paguei a vista", "foi pago à vista", "foi a vista",
    "paguei agora", "já paguei", "ja paguei", "pago na hora",
    "paguei em débito", "paguei no débito",
  ];
  if (pagoPalavras.some(k => textLower.includes(k))) {
    textoParaIA = `[SISTEMA — OBRIGATÓRIO: O produtor confirmou pagamento já efetuado. Use ja_pago='sim' em TODAS as ferramentas desta mensagem, sem exceção.]\n${textoParaIA}`;
  }

  // ── Contexto multi-fazenda ──────────────────────────────────────────────────
  // Quando há múltiplas fazendas, informar fazenda ativa SEM bloquear registros.
  // Auto-confirma a fazenda quando detecta intenção de registro para não conflitar
  // com tool_choice:any — bloqueio via [SISTEMA OBRIGATÓRIO] impede tool_use.
  let autoConfirmFarm = false;
  if (todasFazendas.length > 1) {
    const fazendaConfirmadaSessao = sessao?.dados?.fazenda_confirmada_id as string | undefined;
    const jaConfirmou = fazendaConfirmadaSessao === fazendaId;
    const outrasNomes = todasFazendas.filter(f => f.id !== fazendaId).map(f => f.nome).join(", ");

    // Detecta intenção de registro (mesma lógica de deveForcarFerramenta no Claude)
    const regKw = [
      "plantio","plantei","plantou","plantar",
      "pulveriz","apliquei","aplicou","aplicar",
      "abasteç","abasteceu","abasteci","abastecimento",
      "adub","fertiliz","correção de solo","calcário","calcario","gessagem",
      "registrar","registrei","registrou","lançar",
      "conta a pagar","cp de","cr de","conta a receber",
      "comprei","compra de","paguei","recebi","gastei",
    ];
    const ehRegistro = regKw.some(k => textLower.includes(k));

    if (!jaConfirmou && ehRegistro) {
      // Registro detectado → auto-confirma fazenda desta sessão sem bloquear
      autoConfirmFarm = true;
    }
    textoParaIA = `[SISTEMA: Fazenda ativa: *${fazendaNome}*${outrasNomes ? `. Outras fazendas: ${outrasNomes}. Para trocar, diga "trocar para [nome]".` : "."}]\n${textoParaIA}`;
  }

  // ── Atalho: confirmação de contrato de grãos pendente ───────────────────────
  const pendingContrato = sessao?.dados?.pending_contrato as Record<string, unknown> | undefined;
  const ehConfirmacaoSimples = /^(sim|confirmo|confirmar|pode|ok|isso|correto|certo|pode salvar|salva)[\s!.]*$/i.test(textoMensagem.trim());
  if (pendingContrato && ehConfirmacaoSimples) {
    console.log("[WH] confirmação de contrato pendente detectada — inserindo direto");
    let respostaContrato: string;
    try {
      const res = await executarInsercao(
        "contrato_graos",
        { ...pendingContrato, confirmado: true },
        fazendaId,
        usuarioId,
        usuarioNome,
        usuarioWhatsapp,
      );
      respostaContrato = res.mensagem;
    } catch (err) {
      console.error("[WH] ERRO inserção contrato:", err);
      respostaContrato = "❌ Erro ao salvar contrato. Tente novamente.";
    }
    const novoHist: Mensagem[] = [
      ...historico,
      { role: "user" as const, content: textoMensagem },
      { role: "assistant" as const, content: respostaContrato },
    ].slice(-20);
    await salvarSessao(telefone, {
      fazenda_id: fazendaId,
      fazenda_nome: fazendaNome,
      dados: { historico: novoHist, fazenda_confirmada_id: sessao?.dados?.fazenda_confirmada_id as string | undefined, pending_contrato: null },
    });
    await enviarTexto(telefone, respostaContrato);
    return NextResponse.json({ ok: true });
  }

  // ── Atalho: confirmação de NF de compra por foto pendente ───────────────────
  const pendingNfCompra = sessao?.dados?.pending_nf_compra as Record<string, unknown> | undefined;
  if (pendingNfCompra && ehConfirmacaoSimples) {
    console.log("[WH] confirmação de NF compra pendente detectada — inserindo direto");
    let respostaNf: string;
    try {
      const res = await executarInsercao(
        "nf_compra_foto",
        { ...pendingNfCompra, confirmado: true },
        fazendaId,
        usuarioId,
        usuarioNome,
        usuarioWhatsapp,
      );
      respostaNf = res.mensagem;
    } catch (err) {
      console.error("[WH] ERRO inserção NF compra:", err);
      respostaNf = "❌ Erro ao salvar a NF. Tente novamente.";
    }
    const novoHistNf: Mensagem[] = [
      ...historico,
      { role: "user" as const, content: textoMensagem },
      { role: "assistant" as const, content: respostaNf },
    ].slice(-20);
    await salvarSessao(telefone, {
      fazenda_id: fazendaId,
      fazenda_nome: fazendaNome,
      dados: { historico: novoHistNf, fazenda_confirmada_id: sessao?.dados?.fazenda_confirmada_id as string | undefined, pending_nf_compra: null },
    });
    await enviarTexto(telefone, respostaNf);
    return NextResponse.json({ ok: true });
  }

  // ── Atalho: confirmação de contrato financeiro (cédula) pendente ─────────────
  const pendingCF = sessao?.dados?.pending_contrato_financeiro as Record<string, unknown> | undefined;
  if (pendingCF && ehConfirmacaoSimples) {
    console.log("[WH] confirmação de cédula pendente detectada — inserindo direto");
    let respostaCF: string;
    try {
      const res = await executarInsercao("contrato_financeiro", pendingCF, fazendaId, usuarioId, usuarioNome, usuarioWhatsapp);
      respostaCF = res.mensagem;
    } catch (err) {
      console.error("[WH] ERRO inserção cédula:", err);
      respostaCF = "❌ Erro ao salvar contrato financeiro. Tente novamente.";
    }
    await salvarSessao(telefone, {
      fazenda_id: fazendaId,
      fazenda_nome: fazendaNome,
      dados: { historico: historico, fazenda_confirmada_id: sessao?.dados?.fazenda_confirmada_id as string | undefined, pending_contrato_financeiro: null },
    });
    await enviarTexto(telefone, respostaCF);
    return NextResponse.json({ ok: true });
  }

  // ── Cancelamento de cédula pendente ──────────────────────────────────────────
  const ehCorrecao = /^(corrigir|nao|não|errado|cancelar|sair)[\s!.]*$/i.test(textoMensagem.trim());
  if (pendingCF && ehCorrecao) {
    await salvarSessao(telefone, {
      fazenda_id: fazendaId,
      fazenda_nome: fazendaNome,
      dados: { historico: historico, fazenda_confirmada_id: sessao?.dados?.fazenda_confirmada_id as string | undefined, pending_contrato_financeiro: null },
    });
    await enviarTexto(telefone, "Ok, cancelado. Acesse o sistema em *Financeiro → Contratos Financeiros* para lançar manualmente com os dados corretos.");
    return NextResponse.json({ ok: true });
  }

  // ── PDF recebido → tenta extrair como cédula financeira (Add-on ia_cedula) ──
  if (imagemMime === "application/pdf" && imagemBase64 && !textoMensagem) {
    // Verificar se conta tem o add-on ia_cedula habilitado
    let iaCedulaAtivo = false;
    if (contaId) {
      const { data: mod } = await sb().from("conta_modulos")
        .select("habilitado").eq("conta_id", contaId).eq("modulo", "ia_cedula").maybeSingle();
      iaCedulaAtivo = mod?.habilitado === true;
    }
    if (!iaCedulaAtivo) {
      await enviarTexto(telefone, "📄 PDF recebido, mas a extração automática de cédulas (Add-on IA) não está habilitada nesta conta. Acesse o sistema para lançar o contrato manualmente.");
      return NextResponse.json({ ok: true });
    }
    console.log("[WH] PDF recebido — tentando extrair como cédula financeira");
    await enviarTexto(telefone, "📄 Recebi o PDF. Lendo a cédula... aguarde um instante.");
    try {
      const extraido = await extrairCedula(imagemBase64);
      if (extraido && extraido.credor_nome && extraido.valor_financiado) {
        const confirmacao = formatarConfirmacaoWhatsApp(extraido);
        await salvarSessao(telefone, {
          fazenda_id: fazendaId,
          fazenda_nome: fazendaNome,
          dados: {
            historico: historico,
            fazenda_confirmada_id: sessao?.dados?.fazenda_confirmada_id as string | undefined,
            pending_contrato_financeiro: {
              ...extraido,
              descricao: extraido.descricao ?? extraido.credor_nome,
            },
          },
        });
        await enviarTexto(telefone, confirmacao);
        return NextResponse.json({ ok: true });
      }
      await enviarTexto(telefone, "⚠️ Não consegui identificar os dados da cédula neste PDF. Tente enviar o arquivo novamente ou acesse o sistema para lançar manualmente.");
    } catch (err) {
      console.error("[WH] ERRO extrair cédula:", err);
      await enviarTexto(telefone, "❌ Erro ao processar o PDF. Tente novamente ou acesse o sistema.");
    }
    return NextResponse.json({ ok: true });
  }

  // ── Claude processa com tool use ────────────────────────────────────────────
  console.log("[WH] processando com Claude:", textoParaIA.slice(0, 80), imagemBase64 ? "(+ imagem)" : "");
  let iaResult: IAResult;
  try {
    iaResult = await processarMensagemIA(
      textoParaIA,
      { fazendaId, fazendaNome, usuarioId, usuarioNome, usuarioWhatsapp },
      historico,
      imagemBase64 ? { base64: imagemBase64, mime: imagemMime ?? "image/jpeg" } : undefined,
    );
  } catch (err) {
    console.error("[WH] ERRO Claude:", err);
    iaResult = { texto: "⚠️ Serviço temporariamente indisponível. Tente novamente em instantes." };
  }
  const { texto: resposta, pendingContrato: novoPending, pendingNfCompra: novoPendingNf } = iaResult;

  // Captura confirmação de fazenda e remove o token interno da resposta
  let fazendaConfirmadaId = sessao?.dados?.fazenda_confirmada_id as string | undefined;
  let respostaLimpa = resposta;
  if (resposta.includes("[FAZENDA_OK]")) {
    fazendaConfirmadaId = fazendaId;
    respostaLimpa = resposta.replace(/\[FAZENDA_OK\]\s*/g, "").trim();
  }
  // Auto-confirma a fazenda quando detectamos intenção de registro no webhook
  if (autoConfirmFarm) fazendaConfirmadaId = fazendaId;

  // Salva histórico ANTES de enviar — elimina race condition
  // Quando havia imagem, salva apenas o texto (não o base64) para não explodir o storage
  const textoHistorico = imagemBase64
    ? `[usuário enviou foto de NF]${textoParaIA ? `\n${textoParaIA}` : ""}`
    : textoParaIA;
  const novoHistorico: Mensagem[] = [
    ...historico,
    { role: "user" as const, content: textoHistorico },
    { role: "assistant" as const, content: respostaLimpa },
  ].slice(-20);
  console.log("[WH] salvando histórico:", novoHistorico.length, "msgs para telefone:", telefone);
  await salvarSessao(telefone, {
    fazenda_id: fazendaId,
    fazenda_nome: fazendaNome,
    dados: {
      historico: novoHistorico,
      fazenda_confirmada_id: fazendaConfirmadaId,
      // Persiste dados pendentes para o próximo turno de confirmação
      ...(novoPending ? { pending_contrato: novoPending } : {}),
      ...(novoPendingNf ? { pending_nf_compra: novoPendingNf } : { pending_nf_compra: null }),
    },
  });
  console.log("[WH] histórico salvo OK");

  // Envia resposta após salvar
  await enviarTexto(telefone, respostaLimpa);

  return NextResponse.json({ ok: true });
}

export async function GET() {
  return NextResponse.json({ status: "Arato WhatsApp IA ativo — Evolution API" });
}
