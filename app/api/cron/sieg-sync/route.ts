/**
 * ⚠ DESLIGADA em 11/12/2026: saiu do vercel.json e do card de Automações. Gravava num painel antigo
 * (nf_importadas_sieg, sem uso — 0 notas) e nunca rodou em nenhum cliente. A importação automática de
 * verdade é /api/cron/sieg-auto → /api/integracoes/sieg-sync (nf_entradas), que agora aplica as Regras
 * de Classificação (lib/fiscal/regras-classificacao.ts). Mantida só como referência; não religar.
 *
 * GET /api/cron/sieg-sync
 * Cron 1× ao dia: 11h UTC (8h BRT) — comentário antigo dizia "2× ao dia"
 * (11h + 20h UTC), mas vercel.json só tem a entrada das 11h; corrigido pra
 * refletir o agendamento real (dobrar a frequência pioraria o rate-limit
 * já apertado da API SIEG em contas de volume alto — ver lib/sieg.ts).
 *
 * Para cada fazenda com automação SIEG ativa (configuracoes_automacao):
 * 1. Consulta API SIEG via lib/sieg.ts (paginada, NF-e + NF-Se)
 * 2. Baixa XMLs novos (não existentes em nf_importadas_sieg)
 * 3. Verifica/cria fornecedor em pessoas
 * 4. Cria Conta a Pagar em lancamentos
 * 5. Arquiva XML no Supabase Storage (bucket "arquivos")
 * 6. Tenta classificar itens via regras_classificacao_nf
 * 7. NFs/itens não classificados ficam status="pendente" → tela de Pendências
 */

import { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "../../../../lib/supabase-servidor";
import { NextRequest, NextResponse }     from "next/server";
import { baixarXmlsSiegChunked, parseNFeXml, credenciaisEnv, baixarEventosCancelamentoSieg, parseEventoCancelamentoXml } from "../../../../lib/sieg";
import { classificarItemNF } from "../../../../lib/ai-classificador";

export const runtime = "nodejs";

function sb() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

// ── Tipos locais ──────────────────────────────────────────────

type Regra = {
  id: string;
  cnpj_emitente?: string | null;
  ncm?: string | null;
  descricao_contem?: string | null;
  insumo_id?: string | null;
  categoria?: string | null;
  centro_custo_id?: string | null;
  qtd_aplicacoes?: number;
};

function matchRegra(regras: Regra[], cnpj: string, ncm: string, descricao: string): Regra | null {
  const limpo = (s: string) => s.replace(/\D/g, "");
  for (const r of regras) {
    const okCnpj  = !r.cnpj_emitente  || limpo(r.cnpj_emitente) === limpo(cnpj);
    const okNcm   = !r.ncm            || r.ncm === ncm;
    const okDesc  = !r.descricao_contem || descricao.toLowerCase().includes(r.descricao_contem.toLowerCase());
    if (okCnpj && okNcm && okDesc) return r;
  }
  return null;
}

// ── Sincronização de uma fazenda ──────────────────────────────

async function syncFazenda(
  db: SupabaseClient,
  fazendaId: string,
  _apiKey: string,  // mantido por compatibilidade — credenciais lidas do env
  cnpjs: string[]
): Promise<{ importadas: number; classificadas: number; pendentes: number; ia_classificadas: number; erros: number; canceladas: number }> {
  const siegCreds = credenciaisEnv();

  // Conta da fazenda (para OGs e para o classificador IA)
  let contaId: string | null = null;
  let fazendaIdsDaConta: string[] = [fazendaId];
  try {
    const { data: faz } = await db.from("fazendas").select("conta_id").eq("id", fazendaId).maybeSingle();
    contaId = faz?.conta_id ?? null;
    if (contaId) {
      const { data: fzs } = await db.from("fazendas").select("id").eq("conta_id", contaId);
      if (fzs?.length) fazendaIdsDaConta = fzs.map(f => f.id as string);
    }
  } catch { /* segue sem conta_id — fazendaIdsDaConta fica só com a própria fazenda */ }

  // Última data importada (ou 30 dias atrás)
  const { data: last } = await db
    .from("nf_importadas_sieg")
    .select("created_at")
    .eq("fazenda_id", fazendaId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const dtIni = last?.created_at
    ? new Date(new Date(last.created_at).getTime() - 2 * 86400000).toISOString()   // -2 dias de segurança
    : new Date(Date.now() - 30 * 86400000).toISOString();
  const dtFim = new Date().toISOString();

  // Carrega regras de classificação
  const { data: regrasRaw } = await db
    .from("regras_classificacao_nf")
    .select("id, cnpj_emitente, ncm, descricao_contem, insumo_id, categoria, centro_custo_id, qtd_aplicacoes")
    .eq("fazenda_id", fazendaId)
    .eq("ativo", true);
  const regras = (regrasRaw ?? []) as Regra[];

  let importadas = 0, classificadas = 0, pendentes = 0, ia_classificadas = 0, erros = 0;

  for (const cnpj of cnpjs) {
    let xmls: string[] = [];
    try {
      xmls = await baixarXmlsSiegChunked(siegCreds, {
        TipoXml: 1,
        DataUploadInicio: dtIni,
        DataUploadFim:    dtFim,
        CnpjDest:         cnpj,
      });
    } catch (e) {
      console.error(`[sieg] erro ao baixar XMLs para fazenda ${fazendaId} cnpj ${cnpj}:`, e);
      erros++;
      continue;
    }

    for (const xml of xmls) {
      const nfe = parseNFeXml(xml);
      if (!nfe?.chave) { erros++; continue; }

      // Verifica duplicata dentro desta própria rotina (nf_importadas_sieg)
      const { data: dup } = await db
        .from("nf_importadas_sieg")
        .select("id")
        .eq("fazenda_id", fazendaId)
        .eq("chave_acesso", nfe.chave)
        .maybeSingle();
      if (dup) continue;

      // Verifica duplicata contra a outra rotina de sincronização SIEG (integracoes/sieg-sync,
      // disparada manualmente a partir de Compras → NF de Produtos, ou lançamento 100% manual da
      // mesma NF). Ambas gravam CP a partir da mesma NF em tabelas diferentes (nf_entradas vs
      // nf_importadas_sieg) sem se conhecerem — sem esta checagem, a mesma nota pode virar dois
      // lançamentos financeiros distintos. Achado real 23/09/2026: a checagem só olhava a MESMA
      // fazenda_id que este cron está processando — uma NF lançada manualmente numa fazenda
      // diferente da conta (comum: cliente com várias propriedades) não era encontrada, e o cron
      // criava um "pendente" próprio no painel do Sieg pra uma nota que já tinha entrada. Agora
      // busca em toda fazenda da mesma conta, igual ao padrão já usado na sincronização manual.
      const { data: dupEntrada } = await db
        .from("nf_entradas")
        .select("id")
        .in("fazenda_id", fazendaIdsDaConta)
        .eq("chave_acesso", nfe.chave)
        .maybeSingle();
      if (dupEntrada) continue;

      // Arquiva XML
      const xmlPath = `nfs-sieg/${fazendaId}/${nfe.chave}.xml`;
      const { error: uploadErr } = await db.storage.from("arquivos").upload(xmlPath, xml, {
        contentType: "application/xml",
        upsert: true,
      });
      if (uploadErr) {
        console.warn(`[sieg] upload XML falhou para chave ${nfe.chave}: ${uploadErr.message}`);
      }
      const xmlStorageOk = !uploadErr;

      // Verifica/cria fornecedor
      // Busca por CPF/CNPJ raw OU formatado ("06.315.338/0226-00") — cadastros
      // legados/importados guardam com máscara. Achado real: essa rotina só
      // checava o formato raw, então todo fornecedor pré-cadastrado com máscara
      // virava duplicado a cada NF processada (91 casos confirmados no catálogo).
      // limit(1) + array em vez de maybeSingle(): evita falha silenciosa
      // (PGRST116) quando já existe mais de um registro para o mesmo documento.
      let pessoaId: string | null = null;
      const cnpjEmit = nfe.cnpj_emitente.replace(/\D/g, "");
      if (cnpjEmit) {
        const cnpjFmt = cnpjEmit.length === 14
          ? cnpjEmit.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")
          : cnpjEmit.length === 11
            ? cnpjEmit.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4")
            : cnpjEmit;
        // Pessoa é da conta inteira — sem isso, o mesmo fornecedor virava
        // duplicado a cada fazenda diferente da conta que o SIEG sincronizava.
        const { data: pesList } = await db
          .from("pessoas")
          .select("id")
          .eq(contaId ? "conta_id" : "fazenda_id", contaId ?? fazendaId)
          .or(`cpf_cnpj.eq.${cnpjEmit},cpf_cnpj.eq.${cnpjFmt}`)
          .order("created_at", { ascending: true })
          .limit(1);
        const pes = pesList?.[0] ?? null;
        if (pes) {
          pessoaId = pes.id;
        } else {
          const { data: nova } = await db.from("pessoas").insert({
            fazenda_id:     fazendaId,
            conta_id:       contaId,
            nome:           nfe.nome_emitente || cnpjEmit,
            cpf_cnpj:       cnpjEmit,
            tipo:           cnpjEmit.length === 11 ? "pf" : "pj",
            fornecedor:     true,
            cliente:        false,
            importado_sieg: true,
          }).select("id").maybeSingle();
          pessoaId = nova?.id ?? null;
          // Gravação recusada por já existir o CPF/CNPJ no cliente (Seção 371) — usa o cadastro existente
          if (!pessoaId && contaId) {
            const { data: jaExiste } = await db.rpc("fn_pessoa_por_documento", { p_conta: contaId, p_doc: cnpjEmit });
            pessoaId = (jaExiste as string | null) ?? null;
          }
        }
      }

      // Cria Conta a Pagar
      let cpId: string | null = null;
      if ((nfe.valor_total ?? 0) > 0 && pessoaId) {
        const vencimento = new Date(Date.now() + 30 * 86400000).toISOString().substring(0, 10);
        const { data: cp } = await db.from("lancamentos").insert({
          fazenda_id:       fazendaId,
          tipo:             "pagar",
          descricao:        `NF ${nfe.numero}/${nfe.serie} — ${nfe.nome_emitente || cnpjEmit}`,
          valor:            nfe.valor_total,
          data_vencimento:  vencimento,
          data_competencia: nfe.data_emissao || null,
          pessoa_id:        pessoaId,
          status:           "pendente",
          origem:           "sieg",
          nf_chave:         nfe.chave,
          nf_numero:        nfe.numero,
          nf_serie:         nfe.serie,
        }).select("id").maybeSingle();
        cpId = cp?.id ?? null;
      }

      // Insere NF
      const { data: nfReg, error: nfErr } = await db.from("nf_importadas_sieg").insert({
        fazenda_id:       fazendaId,
        chave_acesso:     nfe.chave,
        numero:           nfe.numero     || null,
        serie:            nfe.serie      || null,
        data_emissao:     nfe.data_emissao || null,
        cnpj_emitente:    nfe.cnpj_emitente,
        nome_emitente:    nfe.nome_emitente || null,
        valor_total:      nfe.valor_total,
        xml_storage_path: xmlStorageOk ? xmlPath : null,
        status:           "pendente",
        pessoa_id:        pessoaId,
        cp_id:            cpId,
      }).select("id").maybeSingle();

      if (nfErr || !nfReg) { erros++; continue; }

      // Insere itens + tenta classificar (regra estática → IA → pendente)
      let todosOk = nfe.itens.length > 0;

      for (const item of nfe.itens) {
        const regra = matchRegra(regras, nfe.cnpj_emitente, item.ncm, item.descricao);

        // Quando nenhuma regra estática bate, tenta IA
        let iaResult = null;
        if (!regra) {
          try {
            iaResult = await classificarItemNF(
              db, contaId, fazendaId,
              {
                descricao:      item.descricao,
                ncm:            item.ncm      || null,
                cfop:           item.cfop     || null,
                valor_unitario: item.valor_unitario,
                valor_total:    item.valor_total,
                quantidade:     item.quantidade,
                unidade:        item.unidade  || null,
              },
              {
                cnpj_emitente: nfe.cnpj_emitente,
                nome_emitente: nfe.nome_emitente,
                natureza:      nfe.natureza,
              }
            );
          } catch (e) {
            console.warn("[sieg-ia] classificação IA falhou para item:", item.descricao, e);
          }
        }

        // Auto-classifica se regra ou IA com alta/media confiança
        const iaOk       = !!iaResult && iaResult.confianca !== "baixa";
        const itemOk     = !!regra || iaOk;
        if (!itemOk) todosOk = false;

        await db.from("nf_importada_itens_sieg").insert({
          nf_id:                        nfReg.id,
          numero_item:                  item.num,
          codigo_produto:               item.codigo   || null,
          descricao:                    item.descricao,
          ncm:                          item.ncm      || null,
          cfop:                         item.cfop     || null,
          quantidade:                   item.quantidade,
          unidade:                      item.unidade  || null,
          valor_unitario:               item.valor_unitario,
          valor_total:                  item.valor_total,
          // Classificação: regra tem prioridade, depois IA
          insumo_id:                    regra?.insumo_id       ?? (iaResult?.insumo_id ?? null),
          og_id:                        iaResult?.og_id        ?? null,
          categoria:                    regra?.categoria       ?? (iaResult?.categoria ?? null),
          centro_custo_id:              regra?.centro_custo_id ?? null,
          classificado_automaticamente: !!regra,
          regra_id:                     regra?.id              ?? null,
          // Rastro de auditoria IA
          ia_classificado:              !regra && iaOk,
          ia_confianca:                 iaResult?.confianca    ?? null,
          ia_motivo:                    iaResult?.motivo       ?? null,
          status_item:                  itemOk ? "classificado" : "pendente",
        });

        if (regra) {
          await db.from("regras_classificacao_nf").update({
            ultima_aplicacao: new Date().toISOString(),
            qtd_aplicacoes:   (regra.qtd_aplicacoes ?? 0) + 1,
          }).eq("id", regra.id);
        }

        if (!regra && iaOk) ia_classificadas++;
      }

      const statusFinal = todosOk ? "classificada" : "pendente";
      await db.from("nf_importadas_sieg").update({ status: statusFinal }).eq("id", nfReg.id);

      importadas++;
      if (statusFinal === "classificada") classificadas++;
      else pendentes++;
    }
  }

  // ── Eventos de cancelamento ─────────────────────────────────
  // Achado real 23/09/2026: a sincronização nunca buscava eventos (BaixarEventos sempre false) —
  // fornecedor cancelava a NF de verdade na SEFAZ e o painel do Sieg continuava mostrando ela
  // parada em "Pendente" pra sempre, o que levava o usuário a dar entrada nela também pelo
  // lançamento manual, duplicando a nota. NF ainda pendente (nada lançado) marca "Cancelada"
  // sozinha; NF já classificada (já gerou CP/estoque) NÃO tem o status mudado automaticamente —
  // só recebe um aviso, pra alguém decidir se estorna.
  let canceladas = 0;
  for (const cnpj of cnpjs) {
    let eventosXml: string[] = [];
    try {
      eventosXml = await baixarEventosCancelamentoSieg(siegCreds, {
        TipoXml: 1,
        DataUploadInicio: dtIni,
        DataUploadFim:    dtFim,
        CnpjDest:         cnpj,
      });
    } catch (e) {
      console.error(`[sieg] erro ao buscar eventos de cancelamento fazenda ${fazendaId} cnpj ${cnpj}:`, e);
      continue;
    }

    const chavesCanceladas = new Set<string>();
    for (const xmlEvento of eventosXml) {
      const chave = parseEventoCancelamentoXml(xmlEvento);
      if (chave) chavesCanceladas.add(chave);
    }
    if (chavesCanceladas.size === 0) continue;

    for (const chave of chavesCanceladas) {
      // Painel do Sieg (nf_importadas_sieg) — pendente/erro vira cancelada; classificada só avisa
      // (coluna de observação nessa tabela se chama "obs", não "observacao" — cuidado)
      const { data: nfSieg } = await db.from("nf_importadas_sieg")
        .select("id, status, obs").eq("fazenda_id", fazendaId).eq("chave_acesso", chave).maybeSingle();
      if (nfSieg) {
        if (nfSieg.status === "pendente" || nfSieg.status === "erro") {
          await db.from("nf_importadas_sieg").update({ status: "cancelada" }).eq("id", nfSieg.id);
          canceladas++;
        } else if (nfSieg.status === "classificada") {
          const aviso = "⚠ CANCELADA PELO EMITENTE NA SEFAZ — verifique se precisa estornar.";
          if (!nfSieg.obs?.includes(aviso)) {
            await db.from("nf_importadas_sieg")
              .update({ obs: [nfSieg.obs, aviso].filter(Boolean).join(" | ") })
              .eq("id", nfSieg.id);
          }
        }
      }

      // Lançamento manual/importação direta (nf_entradas) — mesma regra, buscando em toda a conta
      const { data: nfEntrada } = await db.from("nf_entradas")
        .select("id, status, observacao").in("fazenda_id", fazendaIdsDaConta).eq("chave_acesso", chave).maybeSingle();
      if (nfEntrada) {
        if (nfEntrada.status === "pendente" || nfEntrada.status === "digitando") {
          await db.from("nf_entradas").update({ status: "cancelada" }).eq("id", nfEntrada.id);
          canceladas++;
        } else if (nfEntrada.status === "processada") {
          const aviso = "⚠ CANCELADA PELO EMITENTE NA SEFAZ — verifique se precisa estornar.";
          if (!nfEntrada.observacao?.includes(aviso)) {
            await db.from("nf_entradas")
              .update({ observacao: [nfEntrada.observacao, aviso].filter(Boolean).join(" | ") })
              .eq("id", nfEntrada.id);
          }
        }
      }
    }
  }

  return { importadas, classificadas, pendentes, ia_classificadas, erros, canceladas };
}

// ── Handler HTTP ──────────────────────────────────────────────

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = req.headers.get("authorization");
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
    }
  }

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) {
    return NextResponse.json({ erro: "SUPABASE_SERVICE_ROLE_KEY não configurado" }, { status: 500 });
  }

  const db = sb();

  // Busca fazendas com SIEG ativo
  const { data: cfgList } = await db
    .from("configuracoes_automacao")
    .select("fazenda_id, config")
    .eq("automacao_id", "sieg-sync")
    .eq("ativa", true);

  if (!cfgList || cfgList.length === 0) {
    return NextResponse.json({ ok: true, msg: "Nenhuma fazenda com SIEG ativo", importadas: 0 });
  }

  // API key global (env) ou por fazenda (config)
  const globalKey = process.env.SIEG_API_KEY ?? "";

  const resumo: Record<string, { importadas: number; classificadas: number; ia_classificadas: number; pendentes: number; erros: number; canceladas: number }> = {};

  for (const row of cfgList) {
    const fazendaId = row.fazenda_id as string;
    const cfg       = (row.config ?? {}) as Record<string, string>;
    const apiKey    = cfg.api_key || globalKey;
    const cnpjs     = (cfg.cnpjs ?? cfg.cnpj ?? "")
      .split(",").map((c: string) => c.replace(/\D/g, "")).filter(Boolean);

    if (!apiKey || cnpjs.length === 0) continue;

    resumo[fazendaId] = await syncFazenda(db, fazendaId, apiKey, cnpjs);
  }

  const tot = (k: keyof typeof resumo[string]) =>
    Object.values(resumo).reduce((s, r) => s + r[k], 0);

  console.log(`[sieg-sync] ${Object.keys(resumo).length} fazendas — importadas=${tot("importadas")} classificadas=${tot("classificadas")} ia=${tot("ia_classificadas")} pendentes=${tot("pendentes")} canceladas=${tot("canceladas")} erros=${tot("erros")}`);

  return NextResponse.json({
    ok:              true,
    msg:             `${tot("importadas")} NF(s) importada(s): ${tot("classificadas")} classificadas (${tot("ia_classificadas")} via IA), ${tot("pendentes")} pendentes, ${tot("canceladas")} canceladas pelo emitente, ${tot("erros")} erros`,
    fazendas:        Object.keys(resumo).length,
    importadas:      tot("importadas"),
    classificadas:   tot("classificadas"),
    ia_classificadas: tot("ia_classificadas"),
    pendentes:       tot("pendentes"),
    canceladas:      tot("canceladas"),
    erros:           tot("erros"),
    detalhe:         resumo,
  });
}
