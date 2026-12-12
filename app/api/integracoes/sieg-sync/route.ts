/**
 * POST /api/integracoes/sieg-sync
 * Busca documentos novos no Sieg DFe Monitor e importa como NF de Entrada.
 *
 * A API Key Sieg é GLOBAL (Raccolto) — lida de process.env.SIEG_API_KEY.
 * Cada fazenda filtra pelo próprio CNPJ/CPF (cnpj_destino em configuracoes_modulo).
 *
 * Retorna: { importados_nfe, duplicados_nfe, erros, total_xmls }
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "../../../../lib/supabase-servidor";
import { baixarXmlsSieg, baixarXmlsSiegChunked, buscarXmlNfePorChaveSieg, baixarEventosCancelamentoSieg, parseEventoCancelamentoXml, parseNFeXml, parseCTeXml, parseEventoCancelamentoCteXml, credenciaisEnv, credenciaisValidas } from "../../../../lib/sieg";
import { exigirAcessoFazenda, ehChamadaInterna } from "../../../../lib/api-auth";
import { atualizarFalhas, documentosMonitorados, falhasParaTentar, janelaDaEmissao, type FalhaRodada, type FalhaSieg } from "../../../../lib/fiscal/sieg-monitoramento";
import { regraParaItem, preenchimentoDoItem, ogDaNota, tipoDaNotaPelaCategoria, type RegraNf } from "../../../../lib/fiscal/regras-classificacao";
import { prepararConsultaSieg, periodoSieg, correspondeConsultaSieg, autenticacaoSiegRecusada, mensagemCredencialSieg, type PedidoConsultaSieg } from "../../../../lib/fiscal/sieg-consulta";

// Teto de trabalho por chamada: passou disso, para de buscar/processar (sem avançar a marca) e responde normalmente,
// em vez de a Vercel matar a função aos 300 s sem gravar nada. A próxima rodada continua de onde parou.
const ORCAMENTO_MS = 240_000;

export const runtime = "nodejs";
// "Forçar re-importação" reprocessa TODAS as notas do período (não só as novas) — com muitas
// pendentes isso passa fácil do timeout padrão da função e a Vercel devolve uma página de erro em
// vez de JSON, o navegador tenta interpretar aquilo como JSON e mostra um erro genérico do
// próprio navegador ("SyntaxError: The string did not match the expected pattern" no Safari) em
// vez do erro de verdade. Teto elevado pro máximo do plano.
export const maxDuration = 300;

// GET — health check / validação de URL pelo portal Sieg
export async function GET() {
  return Response.json({
    servico: "Arato — Integração Sieg DFe Monitor",
    status:  "ativo",
    metodo:  "POST",
    descricao: "Endpoint de importação de NF-e via Sieg DFe Monitor. Envie POST com { fazenda_id } para acionar a sincronização.",
    documentacao: "https://web.arato.agr.br",
  });
}

function sb() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

export async function POST(req: NextRequest) {
  const inicioMs = Date.now();
  const semTempo = () => Date.now() - inicioMs > ORCAMENTO_MS;
  try {
    const body = await req.json() as PedidoConsultaSieg & { fazenda_id: string; force_reimport?: boolean };
    const { fazenda_id, data_inicio: dataInicioParam, data_fim: dataFimParam, force_reimport: forceReimport, chaves_acesso: chavesAcesso } = body;
    if (!fazenda_id) return NextResponse.json({ erro: "fazenda_id obrigatório" }, { status: 400 });
    // Tela do cliente (login) ou o robô diário do SIEG (cron/sieg-auto, chave interna).
    const negado = ehChamadaInterna(req) ? null : await exigirAcessoFazenda(req, fazenda_id);
    if (negado) return negado;
    let consulta;
    try { consulta = prepararConsultaSieg(body); }
    catch (e) { return NextResponse.json({ erro: (e as Error).message }, { status: 400 }); }

    const db = sb();

    // ── 0. Todas as fazendas da conta (para anti-duplicata cross-fazenda) ────
    // Busca conta_id da fazenda recebida, depois lista todas as fazendas dessa conta
    let fazendaIdsDaConta: string[] = [fazenda_id];
    let contaIdDoc: string | null = null;
    try {
      const { data: fazRow } = await db.from("fazendas").select("conta_id").eq("id", fazenda_id).maybeSingle();
      contaIdDoc = (fazRow?.conta_id as string | null) ?? null;
      if (fazRow?.conta_id) {
        const { data: fazRows } = await db.from("fazendas").select("id").eq("conta_id", fazRow.conta_id);
        if (fazRows && fazRows.length > 0) fazendaIdsDaConta = fazRows.map(f => f.id);
      }
    } catch { /* usa só fazenda_id como fallback */ }

    // ── 1. Config do SIEG do cliente ─────────────────────────────────────────
    // A config (e a marca da última sincronização) mora numa linha por fazenda; usa a da fazenda recebida
    // ou, se ela não tiver, a que o cliente já tem noutra fazenda — nunca cria uma cópia desencontrada.
    const { data: rowsCfg } = await db
      .from("configuracoes_modulo")
      .select("config, fazenda_id")
      .in("fazenda_id", fazendaIdsDaConta)
      .eq("modulo", "sieg")
      .order("fazenda_id");
    const row = (rowsCfg ?? []).find(r => r.fazenda_id === fazenda_id) ?? (rowsCfg ?? [])[0] ?? null;
    const fazCfg: string = (row?.fazenda_id as string | undefined) ?? fazenda_id;

    // NF importada vai para a fazenda do destinatário (produtor dono da fazenda ou empresa), senão a recebida
    const soDig = (v: unknown) => String(v ?? "").replace(/\D/g, "");
    const fazendaDoDestino = new Map<string, string>();
    const docsDoCliente: string[] = [];   // CPF/CNPJ de todos os produtores e empresas do cliente
    {
      const [{ data: prods }, { data: emps }, { data: fzsDono }] = await Promise.all([
        // Produtores e empresas do cliente: pela conta ou por uma fazenda dele
        db.from("produtores").select("id, cpf_cnpj, fazenda_id").or(contaIdDoc ? `conta_id.eq.${contaIdDoc},fazenda_id.in.(${fazendaIdsDaConta.join(",")})` : `fazenda_id.in.(${fazendaIdsDaConta.join(",")})`),
        db.from("empresas").select("cpf_cnpj, fazenda_id").or(contaIdDoc ? `conta_id.eq.${contaIdDoc},fazenda_id.in.(${fazendaIdsDaConta.join(",")})` : `fazenda_id.in.(${fazendaIdsDaConta.join(",")})`),
        db.from("fazendas").select("id, produtor_id, created_at").in("id", fazendaIdsDaConta).order("created_at"),
      ]);
      for (const e of emps ?? []) { const d = soDig(e.cpf_cnpj); if (!d) continue; docsDoCliente.push(d); if (e.fazenda_id && !fazendaDoDestino.has(d)) fazendaDoDestino.set(d, e.fazenda_id as string); }
      for (const p of prods ?? []) {
        const d = soDig(p.cpf_cnpj); if (!d) continue;
        docsDoCliente.push(d);
        const dono = (fzsDono ?? []).find(f => f.produtor_id === p.id)?.id as string | undefined;
        if (dono) fazendaDoDestino.set(d, dono);
        else if (p.fazenda_id && !fazendaDoDestino.has(d)) fazendaDoDestino.set(d, p.fazenda_id as string);
      }
    }

    const cfg = (row?.config ?? {}) as Record<string, string>;

    // ── Credenciais SIEG (env global) ────────────────────────────────────────
    const siegCreds = credenciaisEnv();
    if (!credenciaisValidas(siegCreds)) {
      return NextResponse.json(
        { erro: "Credenciais SIEG incompletas. Configure SIEG_API_KEY, SIEG_SECRET_KEY e SIEG_CLIENTE_ID nas variáveis de ambiente da Vercel." },
        { status: 500 }
      );
    }
    console.log("[sieg-sync] consulta de documentos iniciada");

    // CPFs/CNPJs monitorados — suporta array (novo) e string única (legado)
    let cnpjs: string[] = [];
    if (Array.isArray(cfg.cnpjs_destino)) {
      cnpjs = (cfg.cnpjs_destino as unknown as string[]).map(c => c.replace(/\D/g, "")).filter(Boolean);
    } else if (cfg.cnpj_destino) {
      cnpjs = [cfg.cnpj_destino.replace(/\D/g, "")];
    }

    // Não achou na fazenda enviada — o CNPJ pode estar configurado numa
    // fazenda IRMÃ da mesma conta (achado real: sync falhava com "nenhum
    // CPF/CNPJ configurado" mesmo com CNPJ cadastrado, só que salvo noutra
    // fazenda da conta — fazenda_id aqui é só a fazenda ativa no momento,
    // nunca deveria restringir a busca de config sozinha). Busca em todas as
    // fazendas da conta antes de desistir.
    if (cnpjs.length === 0 && fazendaIdsDaConta.length > 1) {
      const { data: siegRows } = await db
        .from("configuracoes_modulo")
        .select("config")
        .in("fazenda_id", fazendaIdsDaConta)
        .eq("modulo", "sieg");
      for (const r of (siegRows ?? [])) {
        const c = (r.config ?? {}) as Record<string, string>;
        if (Array.isArray(c.cnpjs_destino)) {
          for (const doc of (c.cnpjs_destino as unknown as string[])) {
            const n = doc.replace(/\D/g, "");
            if (n && !cnpjs.includes(n)) cnpjs.push(n);
          }
        } else if (c.cnpj_destino) {
          const n = c.cnpj_destino.replace(/\D/g, "");
          if (n && !cnpjs.includes(n)) cnpjs.push(n);
        }
      }
    }

    if (cnpjs.length === 0) {
      // Tenta auto-detectar do módulo fiscal — também em todas as fazendas da conta
      const { data: fiscalRows } = await db
        .from("configuracoes_modulo")
        .select("config")
        .in("fazenda_id", fazendaIdsDaConta)
        .like("modulo", "fiscal%");
      for (const r of (fiscalRows ?? [])) {
        const doc = (r.config as Record<string, string>)?.cpf_cnpj_emitente?.replace(/\D/g, "");
        if (doc && !cnpjs.includes(doc)) cnpjs.push(doc);
      }
    }

    // Além da lista configurada, todos os produtores e empresas do cliente (nota para um CPF/CNPJ fora da lista
    // nunca chegava). A lista gravada na configuração continua sendo só a que o usuário montou.
    const cnpjsConfigurados = [...cnpjs];
    cnpjs = documentosMonitorados(cnpjs, docsDoCliente);
    if (cnpjs.length === 0) {
      return NextResponse.json(
        { erro: "Nenhum CPF/CNPJ configurado — acesse Configurações → Integrações → Sieg." },
        { status: 400 }
      );
    }
    const falhasAnteriores = (Array.isArray((cfg as Record<string, unknown>).falhas_sieg) ? (cfg as Record<string, unknown>).falhas_sieg : []) as FalhaSieg[];
    const falhasRodada: FalhaRodada[] = [];
    const resolvidas = new Set<string>();
    let cortado = false;

    // Data inicial: última sync ou 365 dias atrás (sempre datetime completo — API Sieg exige)
    // Pode ser sobrescrita pelo parâmetro data_inicio enviado no body da requisição
    const toISO = (d: string) => d.length === 10 ? d + "T00:00:00.000Z" : d;
    const dataInicioOverride = dataInicioParam ? toISO(dataInicioParam) : null;
    const umAnoAtras = new Date(Date.now() - 365 * 86_400_000).toISOString();
    const uploadInicio = consulta.inicio ?? dataInicioOverride ?? (
      (cfg.ultima_sync_ts ?? cfg.ultima_sync_data)
        ? toISO(cfg.ultima_sync_ts ?? cfg.ultima_sync_data!)
        : umAnoAtras
    );
    const uploadFim = consulta.fim ?? (dataFimParam ? toISO(dataFimParam).replace("T00:00:00.000Z", "T23:59:59.999Z") : new Date().toISOString());

    // ── 2. Buscar NF-e no Sieg para cada CPF/CNPJ ───────────────────────────
    const xmlsNFe: { xml: string; cnpj_destino: string }[] = [];
    const falhaDownload: string[] = [];
    for (const chave of consulta.chaves) {
      if (semTempo()) { cortado = true; break; }
      try {
        const xml = await buscarXmlNfePorChaveSieg(siegCreds, chave, cnpjs);
        if (xml) xmlsNFe.push({ xml, cnpj_destino: parseNFeXml(xml)?.cnpj_destinatario ?? "" });
      } catch (e) {
        if (autenticacaoSiegRecusada(e)) return NextResponse.json({ erro: mensagemCredencialSieg, situacao: "falha" }, { status: 502 });
        falhaDownload.push(`Consulta individual da NF-e não concluída: ${String(e).slice(0, 160)}`);
        cortado = true;
        break;
      }
    }
    for (const cnpj of consulta.chaves.length ? [] : cnpjs) {
      if (semTempo()) { cortado = true; break; }
      try {
        const docs = await baixarXmlsSiegChunked(siegCreds, {
          TipoXml: 1,
          ...periodoSieg(consulta.base, uploadInicio, uploadFim),
          ...(consulta.emitente ? { CnpjEmit: consulta.emitente } : {}),
          CnpjDest:         cnpj,
        });
        for (const xml of docs) xmlsNFe.push({ xml, cnpj_destino: cnpj });
      } catch (e) {
        if (autenticacaoSiegRecusada(e)) return NextResponse.json({ erro: mensagemCredencialSieg, situacao: "falha" }, { status: 502 });
        // Um CPF/CNPJ com falha (ex.: SIEG ocupado, 429) não derruba os outros: segue, avisa e não avança a marca
        falhaDownload.push(`NF-e de ${cnpj} não consultadas: ${String(e).slice(0, 160)}`);
        cortado = true;
      }
    }

    // Na busca pontual, o índice do destinatário não deve ser a única forma de encontrar a nota.
    // O XML da consulta complementar continua sujeito ao número, série, período e titularidade do cliente.
    if (consulta.numero && !cortado && !falhaDownload.length && !xmlsNFe.some(x => {
      const n = parseNFeXml(x.xml);
      return n && correspondeConsultaSieg(n, consulta, cnpjs);
    })) {
      try {
        if (semTempo()) cortado = true;
        else {
          const docs = await baixarXmlsSiegChunked(siegCreds, { TipoXml: 1,
            ...periodoSieg("emissao", uploadInicio, uploadFim), CnpjEmit: consulta.emitente });
          for (const xml of docs) xmlsNFe.push({ xml, cnpj_destino: parseNFeXml(xml)?.cnpj_destinatario ?? "" });
        }
      } catch (e) {
        if (autenticacaoSiegRecusada(e)) return NextResponse.json({ erro: mensagemCredencialSieg, situacao: "falha" }, { status: 502 });
        falhaDownload.push(`Consulta complementar do fornecedor não concluída: ${String(e).slice(0, 160)}`);
        cortado = true;
      }
    }

    // ── 2b. Notas que falharam ao gravar em rodadas anteriores: baixa de novo pela data de emissão ──────────
    const avisosRetry: string[] = [];
    for (const f of consulta.pontual ? [] : falhasParaTentar(falhasAnteriores, "nfe")) {
      if (semTempo()) { cortado = true; break; }
      if (xmlsNFe.some(x => x.xml.includes(f.chave))) continue;
      try {
        const j = janelaDaEmissao(f.emissao);
        const docs = await baixarXmlsSieg(siegCreds, { TipoXml: 1, DataEmissaoInicio: j.inicio, DataEmissaoFim: j.fim, CnpjDest: soDig(f.destino) });
        const achado = docs.find(x => x.includes(f.chave));
        if (achado) xmlsNFe.push({ xml: achado, cnpj_destino: soDig(f.destino) });
      } catch (e) {
        if (autenticacaoSiegRecusada(e)) return NextResponse.json({ erro: mensagemCredencialSieg, situacao: "falha" }, { status: 502 });
        avisosRetry.push(`Nota pendente ${f.numero} não consultada: ${String(e).slice(0, 120)}`);
      }
    }

    // ── 3. Processar cada XML ────────────────────────────────────────────────
    if (consulta.numero) {
      const candidatas = new Set(xmlsNFe.map(x => parseNFeXml(x.xml)).filter(n => n && correspondeConsultaSieg(n, consulta, cnpjs)).map(n => n!.chave));
      if (candidatas.size > 1) return NextResponse.json({ erro: "Mais de uma NF-e corresponde à busca. Informe a série ou a chave de acesso; nenhuma nota foi importada." }, { status: 409 });
    }
    // Regras de Classificação do cliente (todas as fazendas da conta): preenchem insumo / centro de custo / OG dos itens.
    // A nota continua pendente ("pré-lançada") — ano-safra, ciclo e a confirmação ficam com o usuário ao processar.
    const { data: regrasRows } = await db.from("regras_classificacao_nf")
      .select("id, tipo_nf, cnpj_emitente, ncm, descricao_contem, insumo_id, centro_custo_id, operacao_gerencial_id, ativo, created_at, qtd_aplicacoes")
      .in("fazenda_id", fazendaIdsDaConta).eq("ativo", true);
    const regrasNf = (regrasRows ?? []) as RegraNf[];
    const idsInsumoRegras = [...new Set(regrasNf.map(r => r.insumo_id).filter(Boolean) as string[])];
    const idsCcRegras = [...new Set(regrasNf.map(r => r.centro_custo_id).filter(Boolean) as string[])];
    const insumosValidos = new Set<string>();
    const centrosValidos = new Set<string>();
    for (let i = 0; i < idsInsumoRegras.length; i += 200) {
      const { data } = await db.from("insumos").select("id").in("id", idsInsumoRegras.slice(i, i + 200)).is("mesclado_em", null);
      (data ?? []).forEach(x => insumosValidos.add(x.id as string));
    }
    for (let i = 0; i < idsCcRegras.length; i += 200) {
      const { data } = await db.from("centros_custo").select("id").in("id", idsCcRegras.slice(i, i + 200));
      (data ?? []).forEach(x => centrosValidos.add(x.id as string));
    }
    const aplicacoesRegra = new Map<string, number>();
    /** Itens com o que a regra preenche + OG / tipo de entrada da nota (só quando todos os itens são apropriação direta). */
    function classificarPelasRegras<T extends { descricao_produto: string; ncm: string | null }>(cnpjEmit: string, itens: T[], cfopNota?: string | null) {
      if (!regrasNf.length || !itens.length) return { itens, og: null as string | null, tipoEntrada: null as string | null };
      const regras = itens.map(it => regraParaItem(regrasNf, cnpjEmit, { ncm: it.ncm, descricao: it.descricao_produto }));
      const pre = regras.map(r => preenchimentoDoItem(r, insumosValidos, centrosValidos));
      const todosDiretos = pre.every(p => p.direto);
      const saida = itens.map((it, i) => {
        const p = pre[i];
        if (p.insumo_id) return { ...it, insumo_id: p.insumo_id };
        // Centro de custo só faz sentido em apropriação direta: aplica quando a nota inteira é direta
        if (p.direto && todosDiretos) return { ...it, centro_custo_id: p.centro_custo_id, tipo_apropiacao: "direto" };
        return it;
      });
      for (const p of pre) {
        if (p.regra_id && (p.insumo_id || (p.direto && todosDiretos))) aplicacoesRegra.set(p.regra_id, (aplicacoesRegra.get(p.regra_id) ?? 0) + 1);
      }
      // Sem apropriação direta, a categoria das regras (Padrões Arato) define combustível / peças quando todos os itens são dela
      const pelaCategoria = todosDiretos ? null : tipoDaNotaPelaCategoria(itens.map(it => ({ ncm: it.ncm, descricao: it.descricao_produto })), regras, cfopNota);
      if (pelaCategoria) for (const id of new Set(regras.map(r => r?.id).filter(Boolean) as string[])) aplicacoesRegra.set(id, (aplicacoesRegra.get(id) ?? 0) + 1);
      return { itens: saida, og: ogDaNota(regrasNf, cnpjEmit, regras), tipoEntrada: todosDiretos ? "custo_direto" : pelaCategoria };
    }

    let importados_nfe = 0;
    let duplicados_nfe = 0;
    const erros: string[] = [...falhaDownload, ...avisosRetry];
    const encontradas = new Set<string>();
    const notas: { id: string; numero: string; data_emissao: string }[] = [];

    const falha = (nfe: { chave: string; numero?: string | null; nome_emitente?: string | null; data_emissao?: string | null; cnpj_destinatario?: string | null }, dest: string, erro: string) =>
      falhasRodada.push({ chave: nfe.chave, tipo: "nfe", numero: String(nfe.numero ?? ""), emitente: String(nfe.nome_emitente ?? ""), destino: soDig(nfe.cnpj_destinatario || dest), emissao: String(nfe.data_emissao ?? ""), erro: erro.slice(0, 300) });
    for (const { xml, cnpj_destino } of xmlsNFe) {
      if (semTempo()) { cortado = true; break; }
      const nfe = parseNFeXml(xml);
      if (!nfe) { erros.push("XML sem Id NFe válido"); continue; }
      if (!nfe.numero || !nfe.data_emissao) { erros.push(`NF ${nfe.chave}: campos obrigatórios ausentes`); falha(nfe, cnpj_destino, "Campos obrigatórios ausentes no XML (número ou data de emissão)"); continue; }

      // Mesmo na recuperação pontual, o XML deve ser destinado a um documento monitorado deste cliente.
      if (!correspondeConsultaSieg(nfe, consulta, cnpjs)) continue;
      if (encontradas.has(nfe.chave)) continue;
      encontradas.add(nfe.chave);

      // Verificar duplicata pela chave de acesso em qualquer fazenda da conta
      // Usa limit(1) + array: maybeSingle() falha silenciosamente quando há >1 linha
      // (retorna {data:null, error:PGRST116}), causando criação de mais duplicatas.
      const { data: dups, error: dupErr } = await db
        .from("nf_entradas")
        .select("id, status, fazenda_id")
        .in("fazenda_id", fazendaIdsDaConta)
        .eq("chave_acesso", nfe.chave)
        .order("created_at", { ascending: true })
        .limit(1);
      if (dupErr) { erros.push(`NF ${nfe.numero}: ${dupErr.message}`); falha(nfe, cnpj_destino, dupErr.message); continue; }
      const dup = dups?.[0] ?? null;

      // Verifica duplicata contra a outra rotina de sincronização SIEG (cron/sieg-sync, automática
      // 2×/dia) — grava a mesma NF em nf_importadas_sieg com seu próprio CP, sem se conhecerem.
      // Sem esta checagem, uma NF já importada automaticamente pelo cron seria reimportada aqui
      // manualmente, gerando um segundo lançamento financeiro para a mesma compra.
      if (!dup) {
        const { data: dupCron, error: legadoErr } = await db
          .from("nf_importadas_sieg")
          .select("id")
          .in("fazenda_id", fazendaIdsDaConta)
          .eq("chave_acesso", nfe.chave)
          .limit(1);
        if (legadoErr) { erros.push(`NF ${nfe.numero}: ${legadoErr.message}`); falha(nfe, cnpj_destino, legadoErr.message); continue; }
        if (dupCron?.length) {
          if (consulta.pontual) erros.push(`NF ${nfe.numero} já registrada na integração anterior. Regularize o vínculo existente antes de recuperar, para preservar o financeiro.`);
          else duplicados_nfe++;
          resolvidas.add(nfe.chave); continue;
        }
      }
      // Já processada e sem "forçar": nada a fazer — pula antes de regravar o XML no Storage (economiza tempo)
      if (dup && dup.status !== "pendente" && !forceReimport) {
        duplicados_nfe++; resolvidas.add(nfe.chave);
        notas.push({ id: dup.id, numero: nfe.numero, data_emissao: nfe.data_emissao }); continue;
      }

      const fazNf = fazendaDoDestino.get(soDig(nfe.cnpj_destinatario || cnpj_destino)) ?? fazenda_id;
      const itensBrutos = nfe.itens.map(item => ({
        fazenda_id: dup?.fazenda_id ?? fazNf,
        descricao_produto: item.descricao,
        descricao_nf:      item.descricao,
        ncm:               item.ncm   || null,
        cfop:              item.cfop  || nfe.cfop || null,
        unidade:           item.unidade || "UN",
        unidade_nf:        item.unidade || "UN",
        quantidade:        item.quantidade,
        valor_unitario:    item.valor_unitario,
        valor_total:       item.valor_total,
        tipo_apropiacao:   "estoque",
        alerta_preco:      false,
      }));
      const pelasRegras = classificarPelasRegras(nfe.cnpj_emitente, itensBrutos, nfe.cfop);
      const itensPayload = pelasRegras.itens;

      // Salva XML no Storage (sempre — novo ou reimport)
      const xmlPath = `nfs-sieg/${fazenda_id}/${nfe.chave}.xml`;
      const { error: uploadErr } = await db.storage.from("arquivos").upload(xmlPath, xml, {
        contentType: "application/xml",
        upsert: true,
      });
      if (uploadErr) {
        console.warn(`[sieg-sync] upload XML falhou para chave ${nfe.chave}: ${uploadErr.message}`);
      }
      const xmlStorageOk = !uploadErr;

      if (dup) {
        // Achado real 07/10/2026: um resync comum (sem "Forçar re-importação") já regravava o
        // XML certo no Storage, mas pulava a atualização do cabeçalho no banco se a NF já
        // existisse — uma NF cujo cabeçalho tinha sido gravado errado numa importação anterior
        // (ex.: emitente de uma nota diferente) continuava errada no banco mesmo depois do XML
        // correto já estar salvo. Agora, se a NF ainda está pendente (não afetou nenhum CP/
        // estoque), o cabeçalho é sempre atualizado com os dados reais do XML; só quando já foi
        // processada/cancelada é que exige "forçar", porque aí já existe efeito financeiro.
        if (dup.status !== "pendente" && !forceReimport) { duplicados_nfe++; continue; }
        // Atualiza o XML/cabeçalho sem apagar associações de itens já feitas pelo usuário.
        const { data: atualizada, error: updateErr } = await db.from("nf_entradas").update({
          numero:            nfe.numero,
          serie:             nfe.serie,
          data_emissao:      nfe.data_emissao,
          emitente_nome:     nfe.nome_emitente,
          emitente_cnpj:     nfe.cnpj_emitente,
          valor_total:       nfe.valor_total,
          ...nfe.totais,   // valor_produtos, desconto, IPI, ST, FCP-ST, DIFAL, ICMS deson. do <ICMSTot>
          natureza:          nfe.natureza,
          duplicatas_xml:    nfe.duplicatas.length > 0 ? nfe.duplicatas : null,
          cfop:              nfe.cfop,
          cnpj_destino:      nfe.cnpj_destinatario,   // CNPJ/CPF exato do <dest> — essencial para Manifestação
          nome_destinatario: nfe.nome_destinatario,
          xml_storage_path:  xmlStorageOk ? xmlPath : null,
          observacao:        `Re-importado via Sieg DFe em ${new Date().toLocaleDateString("pt-BR")}${nfe.ie_emitente ? ` — IE: ${nfe.ie_emitente}` : ""}`,
        }).eq("id", dup.id).select("id").maybeSingle();
        if (updateErr || !atualizada) {
          const motivo = updateErr?.message ?? "Nota não encontrada ao confirmar a atualização.";
          erros.push(`NF ${nfe.numero}: ${motivo}`); falha(nfe, cnpj_destino, motivo); continue;
        }
        if (dup.status === "pendente" && itensPayload.length > 0) {
          const { data: itensExistentes, error: itensConsultaErr } = await db.from("nf_entrada_itens").select("id").eq("nf_entrada_id", dup.id).limit(1);
          if (itensConsultaErr) { erros.push(`NF ${nfe.numero}: ${itensConsultaErr.message}`); falha(nfe, cnpj_destino, itensConsultaErr.message); continue; }
          if (!itensExistentes?.length) {
            const { error: itensErr } = await db.from("nf_entrada_itens").insert(itensPayload.map(it => ({ ...it, nf_entrada_id: dup.id })));
            if (itensErr) { erros.push(`NF ${nfe.numero}: ${itensErr.message}`); falha(nfe, cnpj_destino, itensErr.message); continue; }
            const extrasCab = { ...(pelasRegras.og ? { operacao_gerencial_id: pelasRegras.og } : {}), ...(pelasRegras.tipoEntrada ? { tipo_entrada: pelasRegras.tipoEntrada } : {}) };
            if (Object.keys(extrasCab).length) await db.from("nf_entradas").update(extrasCab).eq("id", dup.id).is("operacao_gerencial_id", null);
          }
        }
        importados_nfe++;
        notas.push({ id: dup.id, numero: nfe.numero, data_emissao: nfe.data_emissao });
        resolvidas.add(nfe.chave);
        continue;
      }

      // Inserir NF nova
      const { data: nfRow, error: nfErr } = await db
        .from("nf_entradas")
        .insert({
          fazenda_id:        fazNf,
          numero:            nfe.numero,
          serie:             nfe.serie,
          chave_acesso:      nfe.chave,
          data_emissao:      nfe.data_emissao,
          emitente_nome:     nfe.nome_emitente,
          emitente_cnpj:     nfe.cnpj_emitente,
          valor_total:       nfe.valor_total,
          ...nfe.totais,   // valor_produtos, desconto, IPI, ST, FCP-ST, DIFAL, ICMS deson. do <ICMSTot>
          natureza:          nfe.natureza,
          duplicatas_xml:    nfe.duplicatas.length > 0 ? nfe.duplicatas : null,
          cfop:              nfe.cfop,
          cnpj_destino:      nfe.cnpj_destinatario,   // CNPJ/CPF exato do <dest> — essencial para Manifestação
          nome_destinatario: nfe.nome_destinatario,
          status:            "pendente",
          origem:            "sieg",
          // Preenchido pelas Regras de Classificação (nota segue pendente até alguém confirmar)
          ...(pelasRegras.og ? { operacao_gerencial_id: pelasRegras.og } : {}),
          ...(pelasRegras.tipoEntrada ? { tipo_entrada: pelasRegras.tipoEntrada } : {}),
          xml_storage_path:  xmlStorageOk ? xmlPath : null,
          observacao:        `Importado via Sieg DFe em ${new Date().toLocaleDateString("pt-BR")}${nfe.ie_emitente ? ` — IE: ${nfe.ie_emitente}` : ""}`,
        })
        .select("id")
        .single();

      if (nfErr || !nfRow) {
        erros.push(`NF ${nfe.numero} (…${nfe.chave.slice(-8)}): ${nfErr?.message ?? "erro ao salvar"}`);
        falha(nfe, cnpj_destino, nfErr?.message ?? "erro ao salvar");
        continue;
      }

      // Inserir itens
      if (itensPayload.length > 0) {
        const { error: iErr } = await db.from("nf_entrada_itens").insert(
          itensPayload.map(it => ({ ...it, nf_entrada_id: nfRow.id }))
        );
        if (iErr) {
          erros.push(`Itens NF ${nfe.numero}: ${iErr.message}`); falha(nfe, cnpj_destino, `Itens não gravados: ${iErr.message}`);
          // Não conta cabeçalho sem itens como importação concluída. A fila retomará esta nota.
          continue;
        }
        else resolvidas.add(nfe.chave);
      } else resolvidas.add(nfe.chave);

      importados_nfe++;
      notas.push({ id: nfRow.id, numero: nfe.numero, data_emissao: nfe.data_emissao });
    }

    // ── 3b. Cancelamentos do emitente (evento 110111) na mesma janela ────────
    // NF pendente vira Cancelada; NF processada (já tem CP/estoque) não muda de status — recebe aviso para alguém
    // estornar. Falha ao buscar eventos não trava a sincronização nem a marca: a próxima rodada tenta de novo.
    let canceladas_nfe = 0;
    const avisos: string[] = [];
    const AVISO_CANCELADA = "⚠ CANCELADA PELO EMITENTE NA SEFAZ — verifique se precisa estornar.";
    for (const cnpj of consulta.pontual ? [] : cnpjs) {
      if (semTempo()) { cortado = true; break; }
      let eventos: string[] = [];
      try {
        eventos = await baixarEventosCancelamentoSieg(siegCreds, { TipoXml: 1, ...periodoSieg(consulta.base, uploadInicio, uploadFim), CnpjDest: cnpj });
      } catch (e) {
        avisos.push(`Cancelamentos (${cnpj}) não consultados: ${String(e).slice(0, 200)}`);
        erros.push(autenticacaoSiegRecusada(e) ? mensagemCredencialSieg : "Consulta de cancelamentos de NF-e incompleta."); cortado = true;
        continue;
      }
      const chaves = [...new Set(eventos.map(parseEventoCancelamentoXml).filter((c): c is string => !!c))];
      for (const chave of chaves) {
        const { data: nfs } = await db.from("nf_entradas").select("id, status, observacao")
          .in("fazenda_id", fazendaIdsDaConta).eq("chave_acesso", chave);
        for (const nf of nfs ?? []) {
          if (nf.status === "pendente" || nf.status === "digitando") {
            await db.from("nf_entradas").update({ status: "cancelada" }).eq("id", nf.id);
            canceladas_nfe++;
          } else if (nf.status === "processada" && !nf.observacao?.includes(AVISO_CANCELADA)) {
            await db.from("nf_entradas").update({ observacao: [nf.observacao, AVISO_CANCELADA].filter(Boolean).join(" | ") }).eq("id", nf.id);
            avisos.push(`NF ${chave.slice(25, 34).replace(/^0+/, "")} cancelada pelo emitente, mas já processada — estorne.`);
          }
        }
      }
    }

    // ── 3c. CT-e de frete contratado (o cliente é o TOMADOR) — Seção 381 ─────
    // Entra pendente em cte_entradas; o CP para a transportadora nasce ao processar em Documentos Fiscais.
    // CT-e emitido pela própria conta (Fretes e Transporte) não entra: já tem o financeiro da emissão.
    // Falha aqui não derruba a sincronização das NF-e: vira aviso.
    let importados_cte = 0, duplicados_cte = 0, canceladas_cte = 0;
    const dig = (v: unknown) => String(v ?? "").replace(/\D/g, "");
    let contaIdCte: string | null = null;
    { const { data: fz } = await db.from("fazendas").select("conta_id").eq("id", fazenda_id).maybeSingle(); contaIdCte = (fz?.conta_id as string | null) ?? null; }
    cteLoop: for (const cnpj of consulta.pontual ? [] : cnpjs) {
      if (semTempo()) { cortado = true; break; }
      let docs: string[] = [];
      try {
        docs = await baixarXmlsSiegChunked(siegCreds, { TipoXml: 2, ...periodoSieg(consulta.base, uploadInicio, uploadFim), CnpjTom: cnpj });
      } catch (e) {
        avisos.push(`CT-e (${cnpj}) não consultados: ${String(e).slice(0, 200)}`);
        erros.push(autenticacaoSiegRecusada(e) ? mensagemCredencialSieg : "Consulta de CT-e incompleta."); cortado = true;
        continue;
      }
      for (const xml of docs) {
        const c = parseCTeXml(xml);
        if (!c || !c.numero) continue;
        if (dig(c.tomador.cnpj) !== cnpj) continue;   // só o frete que este CPF/CNPJ paga
        if (chavesAcesso && chavesAcesso.length > 0 && !chavesAcesso.includes(c.chave)) continue;
        const { data: proprio } = await db.from("ctes").select("id").in("fazenda_id", fazendaIdsDaConta).eq("chave_acesso", c.chave).limit(1);
        if (proprio?.length) { duplicados_cte++; continue; }
        const { data: ja, error: eJa } = await db.from("cte_entradas").select("id, status").eq("conta_id", contaIdCte ?? "").eq("chave", c.chave).limit(1);
        if (eJa) {
          avisos.push(eJa.code === "42P01" || eJa.code === "PGRST205" ? "CT-e não importados: rode a Seção 381 do supabase_migrations.sql." : `CT-e: ${eJa.message}`);
          break cteLoop;
        }
        const xmlPath = `ctes-sieg/${fazenda_id}/${c.chave}.xml`;
        const up = await db.storage.from("arquivos").upload(xmlPath, xml, { contentType: "application/xml", upsert: true });
        const dados = {
          numero: c.numero, serie: c.serie, data_emissao: c.data_emissao || null, cfop: c.cfop, natureza_operacao: c.natureza,
          emitente_nome: c.emitente.nome, emitente_cnpj: c.emitente.cnpj, emitente_ie: c.emitente.ie, emitente_uf: c.emitente.uf,
          tomador_tipo: c.tomador.tipo, tomador_nome: c.tomador.nome, tomador_cnpj: c.tomador.cnpj,
          remetente_nome: c.remetente.nome, remetente_cnpj: c.remetente.cnpj, destinatario_nome: c.destinatario.nome, destinatario_cnpj: c.destinatario.cnpj,
          municipio_origem: c.municipio_origem, uf_origem: c.uf_origem, municipio_destino: c.municipio_destino, uf_destino: c.uf_destino,
          produto_descricao: c.produto || null, peso_kg: c.peso_kg, valor_mercadoria: c.valor_mercadoria,
          valor_prestacao: c.valor_prestacao, valor_receber: c.valor_receber, valor_icms: c.valor_icms, nfe_chaves: c.nfe_chaves,
          xml_storage_path: up.error ? null : xmlPath,
        };
        if (ja?.length) {
          if (ja[0].status === "pendente") await db.from("cte_entradas").update(dados).eq("id", ja[0].id);
          duplicados_cte++;
          resolvidas.add(c.chave);
          continue;
        }
        const { error: eIns } = await db.from("cte_entradas").insert({ ...dados, conta_id: contaIdCte, fazenda_id, chave: c.chave, origem: "sieg", status: "pendente" });
        if (eIns) {
          erros.push(`CT-e ${c.numero} (…${c.chave.slice(-8)}): ${eIns.message}`);
          falhasRodada.push({ chave: c.chave, tipo: "cte", numero: String(c.numero), emitente: String(c.emitente.nome ?? ""), destino: cnpj, emissao: String(c.data_emissao ?? ""), erro: eIns.message.slice(0, 300) });
        } else { importados_cte++; resolvidas.add(c.chave); }
      }
      // Cancelamento pelo emitente (110111): pendente vira Cancelado; processado recebe aviso para estornar
      try {
        const eventos = await baixarEventosCancelamentoSieg(siegCreds, { TipoXml: 2, DataUploadInicio: uploadInicio, DataUploadFim: uploadFim, CnpjTom: cnpj });
        for (const chave of [...new Set(eventos.map(parseEventoCancelamentoCteXml).filter((x): x is string => !!x))]) {
          const { data: cs } = await db.from("cte_entradas").select("id, status, observacao, numero").eq("conta_id", contaIdCte ?? "").eq("chave", chave);
          for (const ce of cs ?? []) {
            if (ce.status === "pendente") { await db.from("cte_entradas").update({ status: "cancelada" }).eq("id", ce.id); canceladas_cte++; }
            else if (ce.status === "processada" && !String(ce.observacao ?? "").includes(AVISO_CANCELADA)) {
              await db.from("cte_entradas").update({ observacao: [ce.observacao, AVISO_CANCELADA].filter(Boolean).join(" | ") }).eq("id", ce.id);
              avisos.push(`CT-e ${ce.numero} cancelado pelo emitente, mas já processado — estorne.`);
            }
          }
        }
      } catch (e) {
        avisos.push(`Cancelamentos de CT-e (${cnpj}) não consultados: ${String(e).slice(0, 200)}`);
      }
    }

    // ── 4. Persistir última sync ─────────────────────────────────────────────
    // A marca da última sincronização é o FIM DA JANELA CONSULTADA (menos 1 dia de folga), nunca "agora":
    // antes ela era gravada ao terminar o processamento (minutos depois da consulta), e as NFs que o SIEG
    // recebeu nesse intervalo ficavam fora da próxima janela para sempre. Duplicatas da folga são
    // descartadas pela chave de acesso. Também NÃO avança quando (a) a sincronização foi de um período
    // escolhido à mão — não cobre o presente — ou (b) alguma NF falhou ao salvar: assim a próxima rodada
    // tenta de novo em vez de perder a nota.
    // Nota que falhou ao gravar não segura mais a marca: vai para a lista de pendências (falhas_sieg) e é tentada de
    // novo nas próximas rodadas pela data de emissão. A marca só não avança em período manual ou se o tempo acabou.
    const periodoManual = consulta.pontual || consulta.base === "emissao" || !!(dataInicioParam || dataFimParam);
    const avancaMarca = !periodoManual && !cortado;
    const falhasSieg = atualizarFalhas(falhasAnteriores, falhasRodada, resolvidas, new Date().toISOString());
    avisos.push(...falhaDownload, ...avisosRetry);
    if (cortado) avisos.push("Consulta incompleta: revise os erros e tente novamente o período pendente.");
    if (falhasSieg.length) avisos.push(`${falhasSieg.length} nota(s) com erro ao gravar — veja em Configurações → Integrações → Sieg. O sistema tenta de novo a cada sincronização.`);
    const marcaTs = new Date(new Date(uploadFim).getTime() - 86_400_000).toISOString();
    const novoCfg = {
      cnpjs_destino:    cnpjsConfigurados.length ? cnpjsConfigurados : cnpjs,
      falhas_sieg:      falhasSieg,
      ...(avancaMarca ? { ultima_sync_data: marcaTs.slice(0, 10), ultima_sync_ts: marcaTs } : {}),
      total_importado:  String((parseInt(String(cfg.total_importado || "0")) + importados_nfe)),
      ultima_execucao_ts: new Date().toISOString(),
    };

    // Contador da tela de regras (Aplicações / Última)
    const agoraRegra = new Date().toISOString();
    for (const [regraId, n] of aplicacoesRegra) {
      const atual = regrasNf.find(r => r.id === regraId)?.qtd_aplicacoes ?? 0;
      await db.from("regras_classificacao_nf").update({ qtd_aplicacoes: atual + n, ultima_aplicacao: agoraRegra }).eq("id", regraId);
    }

    // relê a config antes de gravar: a sincronização de NFS-e pode ter gravado a marca dela neste intervalo
    const { data: fresca } = await db.from("configuracoes_modulo").select("config").eq("fazenda_id", fazCfg).eq("modulo", "sieg").maybeSingle();
    const cfgFresca = (fresca?.config ?? {}) as Record<string, unknown>;
    const { error: configErr } = await db
      .from("configuracoes_modulo")
      .upsert({ fazenda_id: fazCfg, modulo: "sieg", config: { ...cfg, ...cfgFresca, ...novoCfg } });
    if (configErr) erros.push(`Não foi possível salvar o acompanhamento da consulta: ${configErr.message}`);

    return NextResponse.json({
      sucesso:       erros.length === 0 && !cortado,
      situacao: erros.length || cortado ? (importados_nfe || duplicados_nfe || importados_cte ? "parcial" : "falha") : consulta.pontual && !encontradas.size ? "nao_encontrada" : "concluida",
      consulta_completa: !cortado && erros.length === 0,
      base_periodo: consulta.base,
      encontradas_nfe: encontradas.size,
      notas: consulta.pontual ? notas : undefined,
      importados_nfe,
      duplicados_nfe,
      canceladas_nfe,
      importados_cte,
      duplicados_cte,
      canceladas_cte,
      avisos,
      total_xmls:    xmlsNFe.length,
      erros:         erros.slice(0, 20),
      marca_avancou: avancaMarca && !configErr,
    });

  } catch (err) {
    console.error("[sieg-sync]", err);
    return NextResponse.json({ erro: String(err) }, { status: 500 });
  }
}
