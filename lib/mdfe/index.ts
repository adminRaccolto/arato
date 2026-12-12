import { validarReferenciasCliente } from "../api-referencias";
import { abrirOperacaoFiscal, prepararEnvioFiscal, registrarRetornoFiscal, retornoOperacaoExistente } from "../fiscal/operacao";
import { sincronizarDocumentoFiscal } from "../fiscal/persistencia";
/**
 * lib/mdfe/index.ts
 * Ponto central da emissão de MDF-e:
 *   1. Busca config do emitente (mdfe_emp_{CNPJ} + fiscal_emp_{CNPJ})
 *   2. Carrega certificado A1
 *   3. Resolve veículo/motorista/município de descarga (a partir dos CT-e vinculados)
 *   4. Gera XML → assina → transmite
 *   5. Salva XML autorizado no Storage e retorna resultado
 *
 * O CIOT continua sendo uma rotina separada (gerado via ANTT antes, na tela) — aqui só
 * incorporamos o código já gerado (se houver) no grupo infANTT/infCIOT do XML; a emissão do
 * MDF-e nunca fica bloqueada esperando CIOT (ele é opcional no schema, minOccurs=0).
 */

import { montarProcAutorizado } from "../fiscal/documento-autorizado";
import { ciotExigido } from "./ciot-regra";
import { createClient } from "../supabase-servidor";
import { buildMDFe } from "./builder";
import { assinarMDFe } from "./signer";
import { transmitirMDFe } from "./transmitter";
import type { PemPair } from "../nfe/signer";
import { carregarCertificadoEmitente } from "../nfe/certificado-emitente";
import { resolverConfigMDFe } from "./config";
import { validarProdutoMDFe } from "./produto";
import type { MDFeInput, EmitenteMDFe, MunicipioDescarga, ReboqueMDFe } from "./builder";
import { tpCarPorCarroceria, tpRodDoVeiculo, faltasVeiculoManual, placaLimpa, type VeiculoManual } from "../transporte/conjuntos";
import { emitenteUnicoDasNfes, ieUnicaDasNfes, tpEmitDoEmitente } from "./emitente-pf";
import { municipioDescargaDoXmlNfe } from "./descarga-nfe";
import { ibgeDoMunicipio } from "../fiscal/municipios-ibge";
import { produtoresDoDocumento } from "../nfe/titular-cadastro";
import { aplicarInscricaoFiscal, selecionarInscricaoFiscal, type InscricaoFiscal } from "../nfe/identidade-fiscal";

export type { MDFeInput };

function sb() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}


// Numeração reservada em transação antes da assinatura/transmissão.
const QR_BASE: Record<string, string> = {
  producao:    "https://dfe-portal.svrs.rs.gov.br/mdfe/qrCode",
  homologacao: "https://dfe-portal.svrs.rs.gov.br/mdfe/qrCode",
};

function buildQrCodeMDFe(chave: string, tpAmb: string): string {
  return `${QR_BASE[tpAmb === "1" ? "producao" : "homologacao"]}?chMDFe=${chave}&tpAmb=${tpAmb}`;
}

function inserirInfMDFeSupl(xmlAssinado: string, qrUrl: string): string {
  const qrUrlXml = qrUrl.replace(/&/g, "&amp;");
  const supl = `<infMDFeSupl><qrCodMDFe>${qrUrlXml}</qrCodMDFe></infMDFeSupl>`;
  if (xmlAssinado.includes("</infMDFe><Signature")) {
    return xmlAssinado.replace("</infMDFe><Signature", `</infMDFe>${supl}<Signature`);
  }
  return xmlAssinado.replace("</MDFe>", `${supl}</MDFe>`);
}

async function salvarXml(fazendaId: string, chave: string, xml: string): Promise<string> {
  const path = `${fazendaId}/mdfe_emitidos/${chave}.xml`;
  const { error } = await sb().storage.from("arquivos").upload(path, new Blob([xml], { type: "application/xml" }), { upsert: true });
  if (error) throw error;
  const { data } = sb().storage.from("arquivos").getPublicUrl(path);
  return data.publicUrl;
}

export interface ResultadoEmissaoMDFe {
  operacao_id?:string;pendente?:boolean;sincronizacao_pendente?:boolean;
  sucesso:      boolean;
  chave?:       string;
  numero?:      string;
  protocolo?:   string;
  dhRecbto?:    string;
  xmlUrl?:      string;
  cStat:        string;
  xMotivo:      string;
  respostaSefaz?: boolean;
  xmlPrevia?:   string;   // espelho: XML montado, sem assinatura e sem transmissão
}

/** Resolve município + IBGE de destino a partir dos CT-e/NF-e vinculados ao MDF-e. */
// XML autorizado da NF-e emitida pelo Arato (xml_url = endereço público do Storage)
async function xmlDaNfe(xmlUrl: string | null | undefined): Promise<string | null> {
  const partes = (xmlUrl ?? "").match(/\/storage\/v1\/object\/(?:public|sign)\/([^/]+)\/([^?]+)/);
  if (!partes) return null;
  const { data, error } = await sb().storage.from(partes[1]).download(decodeURIComponent(partes[2]));
  return error || !data ? null : await data.text();
}

async function resolverMunicipiosDescarga(
  documentos: { tipo: string; chave: string; descarga_ibge?: string | null; descarga_nome?: string | null }[],
  fazendaIds:string[],
): Promise<{ municipios: MunicipioDescarga[]; ctesCanceladas: string[]; contratanteCnpjCpf?: string; valorFrete: number; nfeSemMunicipio: string[] }> {
  const ctesChaves = documentos.filter(d => d.tipo === "cte").map(d => d.chave.replace(/\D/g, ""));
  const nfeChaves  = documentos.filter(d => d.tipo === "nfe").map(d => d.chave.replace(/\D/g, ""));

  const grupos = new Map<string, MunicipioDescarga>();
  const ctesCanceladas: string[] = [];
  let contratanteCnpjCpf: string | undefined;
  let valorFrete = 0;

  if (ctesChaves.length > 0) {
    const { data: ctes, error: erroCtes } = await sb().from("ctes")
      .select("chave_acesso, valor_frete, municipio_destino, ibge_destino, status, tomador_tipo, remetente_cnpj, destinatario_cnpj, expedidor_cnpj, recebedor_cnpj")
      .in("chave_acesso", ctesChaves).in("fazenda_id",fazendaIds);
    if(erroCtes)throw erroCtes;
    if(new Set((ctes ?? []).map(c=>c.chave_acesso)).size!==new Set(ctesChaves).size)throw new Error("Há CT-e vinculado não localizado neste cliente.");
    for (const c of ctes ?? []) {
      // CT-e cancelado não pode sustentar um MDF-e — referenciar ele provavelmente também seria
      // rejeitado pela SEFAZ (ou pior, aceito indevidamente referenciando um documento inválido).
      // Acha isso aqui, localmente, em vez de deixar a SEFAZ recusar sem explicação clara.
      if (c.status === "cancelado") { ctesCanceladas.push(c.chave_acesso as string); continue; }
      valorFrete += Number((c as { valor_frete?: number }).valor_frete) || 0;
      const ibge = (c as { ibge_destino?: string }).ibge_destino;
      if (!ibge) continue;
      if (!grupos.has(ibge)) grupos.set(ibge, { municipio_ibge: ibge, municipio_nome: c.municipio_destino, cte_chaves: [], nfe_chaves: [] });
      grupos.get(ibge)!.cte_chaves.push(c.chave_acesso as string);
      // Contratante do MDF-e (<infContratante>) — a SEFAZ exige o documento de quem contratou o
      // transporte (rejeição 578: "Informações dos tomadores é obrigatória para esta operação")
      // pra emitente Prestador de Serviço. Usa o Tomador do Serviço já indicado no CT-e vinculado
      // (o mesmo campo que já decide se o Remetente ou o Destinatário é quem contratou o frete).
      // Achado real 23/09/2026.
      if (!contratanteCnpjCpf) {
        const tomadorTipo = (c as { tomador_tipo?: string }).tomador_tipo;
        const doc = tomadorTipo === "destinatario" ? c.destinatario_cnpj
          : tomadorTipo === "expedidor" ? (c as { expedidor_cnpj?: string }).expedidor_cnpj
          : tomadorTipo === "recebedor" ? (c as { recebedor_cnpj?: string }).recebedor_cnpj
          : c.remetente_cnpj;
        if (doc) contratanteCnpjCpf = doc as string;
      }
    }
  }

  // NF-e avulsas sem CT-e próprio no mesmo MDF-e: agrupa no primeiro município já resolvido
  // (caso comum — carga com um único destino) em vez de deixar de fora do MDF-e.
  const primeiroGrupo = Array.from(grupos.values())[0];
  for (const chave of nfeChaves) {
    if (primeiroGrupo) primeiroGrupo.nfe_chaves.push(chave);
  }

  // Só NF-e, sem CT-e (carga própria — ex.: produtor levando a própria produção): a descarga é onde cada nota é
  // entregue. Município informado no MDF-e; senão o local de entrega / destinatário do XML da nota; senão a cidade
  // do destinatário gravada na emissão.
  const nfeSemMunicipio: string[] = [];
  if (!primeiroGrupo && nfeChaves.length) {
    const { data: notas, error: erroNotas } = await sb().from("notas_fiscais").select("chave_acesso, xml_url, dados_nf_json")
      .in("chave_acesso", nfeChaves).in("fazenda_id", fazendaIds);
    if (erroNotas) throw erroNotas;
    for (const doc of documentos.filter(d => d.tipo === "nfe")) {
      const chave = doc.chave.replace(/\D/g, "");
      let mun: { ibge: string; nome: string } | null = doc.descarga_ibge && /^\d{7}$/.test(doc.descarga_ibge) ? { ibge: doc.descarga_ibge, nome: doc.descarga_nome ?? "" } : null;
      const nota = (notas ?? []).find(n => n.chave_acesso === chave);
      if (!mun && nota) mun = municipioDescargaDoXmlNfe(await xmlDaNfe(nota.xml_url as string | null));
      if (!mun && nota) {
        const dj = (nota.dados_nf_json ?? {}) as { dest_cidade?: string; dest_uf?: string };
        const ibge = ibgeDoMunicipio(dj.dest_uf, dj.dest_cidade);
        if (ibge) mun = { ibge, nome: dj.dest_cidade ?? "" };
      }
      if (!mun) { nfeSemMunicipio.push(chave); continue; }
      if (!grupos.has(mun.ibge)) grupos.set(mun.ibge, { municipio_ibge: mun.ibge, municipio_nome: mun.nome, cte_chaves: [], nfe_chaves: [] });
      grupos.get(mun.ibge)!.nfe_chaves.push(chave);
    }
  }

  return { municipios: Array.from(grupos.values()), ctesCanceladas, contratanteCnpjCpf, valorFrete: Math.round(valorFrete * 100) / 100, nfeSemMunicipio };
}

export async function emitirMDFe(
  fazendaId: string,
  mdfeId: string,
  requisicaoId?:string,
  previa=false,   // espelho: monta o XML como na transmissão e para antes de reservar número, assinar e enviar
): Promise<ResultadoEmissaoMDFe> {
  const { data: m, error: erroDocumento } = await sb().from("mdfes").select("*").eq("id", mdfeId).maybeSingle();
  if (erroDocumento) throw erroDocumento;
  if (!m) return { sucesso: false, cStat: "500", xMotivo: "MDF-e não encontrado." };
  if (m.fazenda_id !== fazendaId) return { sucesso: false, cStat: "ACESSO", xMotivo: "O MDF-e não pertence à fazenda informada." };

  if(["cancelado","encerrado"].includes(m.status))return {sucesso:false,cStat:"ESTADO_FINAL",xMotivo:"MDF-e cancelado/encerrado não pode ser reemitido."};

  // 1. Empresa emitente — resolvida do CT-e vinculado quando existir (é ele quem sabe de
  //    verdade qual transportadora está fazendo o frete). SEM isso, achado real 23/09/2026: uma
  //    conta com mais de uma empresa (ex: 2 transportadoras do mesmo grupo) sempre lia
  //    "a primeira empresa cadastrada" (sem ORDER BY nenhum — na prática arbitrário), então a
  //    config de Parâmetros → MDF-e configurada numa empresa (ex: Muriana marcada como Carga
  //    Própria) nunca era lida — a emissão silenciosamente usava outra empresa da conta,
  //    cuja config de Seguro da Carga continuava incompleta. Só cai no fallback "primeira
  //    empresa da conta" quando o MDF-e não tem CT-e nenhum vinculado (NF-e avulsas puras).
  const { data: faz, error: erroFaz } = await sb().from("fazendas").select("conta_id").eq("id", fazendaId).maybeSingle();
  if(erroFaz)throw erroFaz;
  const listaFazendas=faz?.conta_id?await sb().from("fazendas").select("id").eq("conta_id",faz.conta_id):{data:[{id:fazendaId}],error:null};
  if(listaFazendas.error)throw listaFazendas.error;
  const fazendaIds=(listaFazendas.data ?? []).map(f=>f.id);
  await validarReferenciasCliente(sb(),fazendaId,[{tabela:"veiculos",id:m.veiculo_id},{tabela:"motoristas",id:m.motorista_id},
    ...((m.implemento_ids ?? []) as string[]).map(id=>({tabela:"veiculos",id}))]);
  // Emitente escolhido no próprio MDF-e (seletor) tem prioridade sobre o do CT-e vinculado
  let empresaCnpj: string | undefined = (m.emitente_cnpj as string | null)?.replace(/\D/g, "") || undefined;
  const docs = (typeof m.documentos === "string" ? JSON.parse(m.documentos) : m.documentos) as { tipo: string; chave: string }[] | null;
  const primeiraCteChave = (docs ?? []).find(d => d.tipo === "cte")?.chave?.replace(/\D/g, "");
  if (primeiraCteChave) {
    const { data: cteRow } = await sb().from("ctes").select("emitente_cnpj, ciot").eq("chave_acesso", primeiraCteChave).in("fazenda_id",fazendaIds).maybeSingle().throwOnError();
    if (!empresaCnpj) empresaCnpj = (cteRow?.emitente_cnpj as string | undefined) ?? undefined;
    // CIOT emitido no CT-e (Seção 296) vale para o MDF-e vinculado quando o MDF-e não tem o seu
    if (!m.ciot && cteRow?.ciot) m.ciot = cteRow.ciot as string;
  }
  // Sem emitente escolhido nem CT-e: as NF-e são todas do mesmo produtor pessoa física e ele tem Parâmetros → MDF-e →
  // o MDF-e sai pelo produtor (carga própria). Sem os parâmetros dele, segue a regra antiga (empresa da conta).
  const chavesNfe = (docs ?? []).filter(d => d.tipo === "nfe").map(d => d.chave);
  if (!empresaCnpj && !primeiraCteChave) {
    const docNfe = emitenteUnicoDasNfes(chavesNfe);
    if (docNfe.length === 11 && (await resolverConfigMDFe(fazendaId, docNfe))?.mdfeConfigEncontrada) empresaCnpj = docNfe;
  }
  if (!empresaCnpj && faz?.conta_id) {
    const { data: fzs } = await sb().from("fazendas").select("id").eq("conta_id", faz.conta_id);
    const idsConta = (fzs ?? []).map(f => f.id as string);
    // Sem emitente escolhido no MDF-e nem CT-e vinculado: só assume a empresa se houver UMA. Com
    // várias, escolher a "primeira" emitia por empresa/certificado errado (risco apontado
    // 25/09/2026) — exige o seletor "Emitente do MDF-e".
    const { data: emps } = await sb().from("empresas").select("cpf_cnpj").in("fazenda_id", idsConta);
    const distintas = Array.from(new Set((emps ?? []).map(e => String(e.cpf_cnpj ?? "").replace(/\D/g, "")).filter(Boolean)));
    if (distintas.length > 1) {
      return { sucesso: false, cStat: "VALIDACAO_LOCAL", xMotivo: "Há mais de uma empresa cadastrada: escolha o Emitente do MDF-e (seletor em Dados do MDF-e) ou vincule um CT-e." };
    }
    empresaCnpj = distintas[0] || undefined;
  }

  // 2. Config MDF-e + Fiscal + Certificado
  const resolved = await resolverConfigMDFe(fazendaId, empresaCnpj);
  if (!resolved || !resolved.mdfeConfigEncontrada) {
    return { sucesso: false, cStat: "500", xMotivo: "Configuração MDF-e não encontrada — configure em Parâmetros → MDF-e." };
  }
  const confg = resolved.mdfeConfig;
  let fc = resolved.fiscalConfig;
  // Produtor pessoa física: a IE (e o endereço do estabelecimento) é a da NF-e transportada; sem ela gravada na nota,
  // a da fazenda do MDF-e; sem isso, a única IE do produtor.
  const docEmitente = (resolved.emitenteDigits || empresaCnpj || "").replace(/\D/g, "");
  if (docEmitente.length === 11) {
    try {
      const produtores = await produtoresDoDocumento(sb(), fazendaIds, docEmitente, "id, nome, cpf_cnpj");
      const titular = [...produtores].sort((a, b) => (a.nome ?? "").length - (b.nome ?? "").length)[0];
      if (!titular) return { sucesso: false, cStat: "VALIDACAO_LOCAL", xMotivo: `Produtor de CPF ${docEmitente} não encontrado em Cadastros → Entidades → Produtores deste cliente.` };
      const { data: ies, error: erroIes } = await sb().from("produtor_inscricoes_estaduais").select("*")
        .in("produtor_id", produtores.map(p => p.id)).eq("ativa", true);
      if (erroIes) throw erroIes;
      const chavesLimpas = chavesNfe.map(c => (c ?? "").replace(/\D/g, "")).filter(Boolean);
      const { data: notas } = chavesLimpas.length
        ? await sb().from("notas_fiscais").select("dados_nf_json").in("chave_acesso", chavesLimpas)
        : { data: [] as { dados_nf_json: unknown }[] };
      const ieNfe = ieUnicaDasNfes((notas ?? []).map(n => (n.dados_nf_json as { emit_ie?: string } | null)?.emit_ie));
      const inscricao = selecionarInscricaoFiscal((ies ?? []) as InscricaoFiscal[], ieNfe || null, m.fazenda_id as string);
      if (inscricao) fc = aplicarInscricaoFiscal({ ...fc, cpf_cnpj_emitente: docEmitente }, inscricao, { nome: titular.nome, cpf_cnpj: docEmitente });
      if (!(fc.ie_emitente ?? "").replace(/\D/g, "")) {
        return { sucesso: false, cStat: "VALIDACAO_LOCAL", xMotivo: `O produtor ${titular.nome} não tem Inscrição Estadual cadastrada. O MDF-e do produtor pessoa física sai com a IE da fazenda de origem: cadastre em Cadastros → Entidades → Produtores.` };
      }
      // Emitente escolhido automaticamente (pelas NF-e): fica gravado no MDF-e para o DAMDFE e a lista mostrarem o produtor
      if (!previa && !(m.emitente_cnpj as string | null)) {
        const { error: erroEmit } = await sb().from("mdfes").update({ emitente_cnpj: docEmitente, emitente_razao_social: titular.nome }).eq("id", mdfeId);
        if (erroEmit) throw erroEmit;
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      // selecionarInscricaoFiscal: várias IEs e nenhuma da fazenda do MDF-e (o MDF-e não tem seletor de IE)
      if (msg.includes("várias inscrições")) return { sucesso: false, cStat: "VALIDACAO_LOCAL", xMotivo: "O produtor tem várias Inscrições Estaduais e nenhuma está ligada à fazenda deste MDF-e. Em Cadastros → Entidades → Produtores, informe a fazenda de cada IE (ou emita a NF-e da carga pelo Arato, que registra a IE usada)." };
      return { sucesso: false, cStat: "VALIDACAO_LOCAL", xMotivo: msg || "Não foi possível definir a Inscrição Estadual do produtor." };
    }
  }
  let pem!: PemPair;
  if (!previa) {   // o espelho não assina: não depende do certificado
    try {pem=(await carregarCertificadoEmitente(sb(),fazendaId,resolved.emitenteDigits || fc.cpf_cnpj_emitente || '')).pem;}
    catch(e){return {sucesso:false,cStat:"CERTIFICADO_A1",xMotivo:e instanceof Error ? e.message : "Não foi possível validar o certificado A1."};}
  }

  // 3. Veículo (placa + tara) e motorista(es)
  // Conjunto digitado sem cadastro (Seção 384): placas, UF, tara e capacidade lançadas no próprio MDF-e.
  const vm = (m as { veiculo_manual?: VeiculoManual | null }).veiculo_manual ?? null;
  type VeicMDFe = { placa: string; renavam?: string | null; tara_kg: number; uf_placa?: string | null; uf?: string | null; tipo?: string | null; tipo_carroceria?: string | null; proprietario_tipo?: string | null };
  let veic: VeicMDFe;
  const reboques: ReboqueMDFe[] = [];
  if (!m.veiculo_id && vm) {
    const faltas = faltasVeiculoManual(vm, true);
    if (faltas.length) return { sucesso: false, cStat: "VALIDACAO_LOCAL", xMotivo: `Veículo sem cadastro — falta: ${faltas.join(", ")}.` };
    veic = { placa: placaLimpa(vm.cavalo.placa), tara_kg: Number(vm.cavalo.tara_kg), uf: vm.cavalo.uf, tipo: null, tipo_carroceria: null, proprietario_tipo: null };
    for (const r of vm.reboques) reboques.push({ placa: placaLimpa(r.placa), tara_kg: Number(r.tara_kg), cap_kg: Number(r.cap_kg), tpCar: "03", uf: r.uf || vm.cavalo.uf || undefined });
  } else {
    if (!m.veiculo_id) return { sucesso: false, cStat: "VALIDACAO_LOCAL", xMotivo: "Selecione o Veículo (ou digite as placas do conjunto sem cadastro) antes de autorizar — a tara é obrigatória no MDF-e." };
    const { data: vc } = await sb().from("veiculos").select("*").eq("id", m.veiculo_id).maybeSingle();
    if (!vc) return { sucesso: false, cStat: "VALIDACAO_LOCAL", xMotivo: "Veículo selecionado não encontrado no cadastro." };
    if (!vc.tara_kg) return { sucesso: false, cStat: "VALIDACAO_LOCAL", xMotivo: `Veículo ${vc.placa} sem Tara (kg) cadastrada — obrigatório pra montar o MDF-e. Preencha em Cadastros → Veículos.` };
    veic = vc as VeicMDFe;

    // Implementos do conjunto escolhido (Seção 363) → <veicReboque>, na ordem do engate. Tara e capacidade são obrigatórias.
    const implementoIds = ((m as { implemento_ids?: string[] | null }).implemento_ids ?? []).filter(Boolean);
    if (implementoIds.length) {
      const { data: imps } = await sb().from("veiculos").select("*").in("id", implementoIds);
      for (const id of implementoIds) {
        const r = (imps ?? []).find(x => x.id === id);
        if (!r) return { sucesso: false, cStat: "VALIDACAO_LOCAL", xMotivo: "Um implemento do conjunto não foi encontrado no cadastro. Escolha o conjunto de novo no MDF-e." };
        if (!r.tara_kg || !r.cap_kg) return { sucesso: false, cStat: "VALIDACAO_LOCAL", xMotivo: `Implemento ${r.placa} sem Tara ou Capacidade (kg) — obrigatórios pro reboque no MDF-e. Preencha em Fretes e Transporte → Transportadoras e Veículos.` };
        reboques.push({ placa: r.placa, renavam: r.renavam ?? undefined, tara_kg: r.tara_kg, cap_kg: r.cap_kg, tpCar: tpCarPorCarroceria(r.tipo_carroceria), uf: (r.uf_placa || r.uf) ?? undefined });
      }
    }
  }

  const condutores: { nome: string; cpf: string }[] = [];
  let motoristaTipo: string | null = null;
  if (m.motorista_id) {
    const { data: mot } = await sb().from("motoristas").select("nome, cpf, tipo").eq("id", m.motorista_id).maybeSingle();
    if (mot?.cpf) condutores.push({ nome: mot.nome, cpf: mot.cpf });
    motoristaTipo = (mot?.tipo as string | null) ?? null;
  }
  if (condutores.length === 0 && m.motorista_nome && m.motorista_cpf) {
    condutores.push({ nome: m.motorista_nome, cpf: m.motorista_cpf });
  }
  if (condutores.length === 0) return { sucesso: false, cStat: "VALIDACAO_LOCAL", xMotivo: "Selecione o Motorista antes de autorizar." };

  // 4. Município de início — precisa do código IBGE (Seção 281: ibge_inicio)
  if (!m.ibge_inicio) {
    return {
      sucesso: false, cStat: "VALIDACAO_LOCAL",
      xMotivo: `Falta o Código IBGE do Município de Início (${m.municipio_inicio}/${m.uf_inicio}) — reabra o MDF-e, edite o Município de Início pra disparar a busca automática, e tente autorizar de novo.`,
    };
  }

  // 5. Municípios de descarga — resolvidos a partir dos CT-e/NF-e vinculados
  const documentos = (typeof m.documentos === "string" ? JSON.parse(m.documentos) : m.documentos) as { tipo: string; chave: string }[];
  const { municipios: municipiosDescarga, ctesCanceladas, contratanteCnpjCpf, valorFrete, nfeSemMunicipio } = await resolverMunicipiosDescarga(documentos ?? [],fazendaIds);
  if (ctesCanceladas.length > 0) {
    return {
      sucesso: false, cStat: "VALIDACAO_LOCAL",
      xMotivo: `O(s) CT-e a seguir está(ão) CANCELADO(S) e não pode(m) sustentar este MDF-e: ${ctesCanceladas.join(", ")}. Desmarque-o(s) em "CT-e Vinculados" e marque o CT-e válido (autorizado) que substituiu ele antes de tentar de novo.`,
    };
  }
  if (nfeSemMunicipio.length > 0) {
    return {
      sucesso: false, cStat: "VALIDACAO_LOCAL",
      xMotivo: `Não foi possível saber onde a carga da NF-e ${nfeSemMunicipio.map(c => c.slice(25, 34).replace(/^0+/, "")).join(", ")} é descarregada (a nota não foi emitida pelo Arato). Informe o Município de descarga no MDF-e, abaixo das NF-e Avulsas.`,
    };
  }
  if (municipiosDescarga.length === 0) {
    return {
      sucesso: false, cStat: "VALIDACAO_LOCAL",
      xMotivo: "Nenhum município de descarga pôde ser determinado — o(s) CT-e(s) vinculado(s) precisa(m) ter o Código IBGE de Destino preenchido (abra o CT-e e confira o campo \"Cód. IBGE Destino\").",
    };
  }

  const emitente: EmitenteMDFe = {
    cpf_cnpj:       fc.cpf_cnpj_emitente ?? confg.cpf_cnpj_emitente ?? empresaCnpj ?? resolved.emitenteDigits,
    razao_social:   fc.razao_social   ?? confg.razao_social   ?? "",
    ie:             fc.ie_emitente    ?? confg.ie_emitente    ?? "",
    logradouro:     fc.logradouro     ?? confg.logradouro     ?? "",
    numero:         fc.numero         ?? confg.numero         ?? "S/N",
    bairro:         fc.bairro         ?? confg.bairro         ?? "",
    municipio_ibge: fc.municipio_ibge ?? confg.municipio_ibge ?? "5106224",
    municipio_nome: fc.municipio_nome ?? fc.municipio ?? confg.municipio_nome ?? confg.municipio ?? "Nova Mutum",
    uf:             fc.uf_emitente    ?? confg.uf_emitente    ?? "MT",
    cep:            fc.cep            ?? confg.cep            ?? "00000000",
    fone:           fc.fone           ?? confg.fone,
    rntrc:          confg.rntrc       ?? "",
    // tpEmit: 1=Prestador de Serviço de Transporte (cobra frete de terceiros) · 2=Transportador
    // de Carga Própria (não cobra frete — comum em transportadora do mesmo grupo do produtor).
    // Só o "1" exige Seguro da Carga (RCTR-C) — Lei 11.442/07 é sobre quem presta serviço
    // remunerado de transporte, não sobre quem é dono da empresa. Configurável em Parâmetros →
    // MDF-e ("Este transporte é"), campo `carga_propria`. Default "false" (prestador de
    // serviço) preserva o comportamento anterior pra quem não configurou nada. Achado real
    // 23/09/2026 — cliente com transportadora própria (mesmo grupo) sem apólice RCTR-C, que não
    // deveria ser exigida nesse caso.
    //
    // NUNCA ler confg.tpEmit pra isso: esse campo na tela guarda o Tipo de Transportador
    // (TAC/ETC/CTC — tpTransp no schema, conceito diferente).
    // Produtor pessoa física é sempre carga própria (emitente-pf.ts)
    tpEmit:         tpEmitDoEmitente(docEmitente, confg.carga_propria),
    // (mapeamento futuro) A tela guarda "1 – Autônomo (TAC) · 2 – ETC · 3 – CTC"; o schema usa
    // tpTransp 1=ETC · 2=TAC · 3=CTC — posições 1 e 2 invertidas: {"1":"2","2":"1","3":"3"}. Antes o valor
    // ia direto: uma ETC marcada como "2 – ETC" saía como TAC no XML (achado 24/09/2026).
    // SEFAZ 745: "O tipo de transportador não pode ser informado quando não estiver informado o
    // proprietário do veículo de tração" (<prop> em veicTracao). O sistema ainda não envia <prop>,
    // então tpTransp NÃO vai no XML (é opcional/informativo para o prestador tpEmit=1). A tradução
    // abaixo fica pronta para quando o proprietário do veículo for enviado.
    tpTransp:       undefined as "1" | "2" | "3" | undefined,
    ambiente:       (confg.ambiente as "producao" | "homologacao") ?? "homologacao",
    serie:          confg.serie_mdfe ?? "1",
    numero_mdfe:    0, // preenchido abaixo
    // Dados preenchidos no próprio MDF-e (aba Seguro e Averbação) prevalecem sobre o cadastro
    // do emitente em Parâmetros → MDF-e — a averbação, em especial, é informada por viagem.
    seguradora_nome:  (m.seguradora_nome  as string | null) || confg.seguradora_nome,
    seguradora_cnpj:  (m.seguradora_cnpj  as string | null) || confg.seguradora_cnpj,
    apolice_numero:   (m.apolice_numero   as string | null) || confg.apolice_numero,
    averbacao_numero: (m.averbacao_numero as string | null) || undefined, // por viagem: só a aba do MDF-e (não usa o cadastro)
  };

  // CIOT: exigido em transporte remunerado com TAC / veículo de terceiro (regra em ciot-regra.ts).
  if (!m.ciot && ciotExigido({ tpEmit: emitente.tpEmit, motoristaTipo, veiculoProprietarioTipo: veic.proprietario_tipo as string | null })) {
    return { sucesso: false, cStat: "VALIDACAO_LOCAL", xMotivo: "CIOT obrigatório: o transporte usa motorista TAC ou veículo de terceiro. Gere o CIOT na aba do MDF-e antes de autorizar. (Motorista CLT em veículo próprio da transportadora não exige CIOT.)" };
  }

  // Carga Própria (tpEmit=2) e CT-e vinculado são mutuamente excludentes por definição — um
  // CT-e É um contrato de transporte remunerado, o que já deixa de ser "carga própria". SEFAZ
  // rejeita com "Não deve ser informado Conhecimento de Transporte para tipo de emitente
  // Transporte de Carga Própria" (achado real 23/09/2026). Bloqueia aqui, localmente, com a
  // explicação de fundo — sem isso o usuário fica preso num loop (marca carga própria pra
  // fugir do seguro, mas o MDF-e tem CT-e vinculado, que exige exatamente o oposto).
  if (emitente.tpEmit === "2" && documentos.some(d => d.tipo === "cte")) {
    return {
      sucesso: false, cStat: "VALIDACAO_LOCAL",
      xMotivo: "Este MDF-e tem CT-e vinculado, mas o emitente está configurado como \"Carga Própria\" em Parâmetros → MDF-e — as duas coisas são incompatíveis (um CT-e já é, por definição, um contrato de transporte remunerado). Se este transporte cobra frete de verdade, volte a marcar \"Prestação de serviço\" e preencha o Seguro da Carga (RCTR-C). Se é realmente carga própria, o transporte não deveria ter CT-e nenhum vinculado.",
    };
  }

  // SEFAZ rejeita o MDF-e rodoviário sem os dados de Seguro da Carga completos — mas só quando
  // o emitente presta serviço remunerado (tpEmit=1). Carga própria (tpEmit=2) não tem essa
  // exigência. Bloqueia aqui com um aviso claro em vez de gastar uma tentativa real na SEFAZ.
  if (emitente.tpEmit === "1" && (!emitente.seguradora_nome || !emitente.seguradora_cnpj || !emitente.apolice_numero || !emitente.averbacao_numero)) {
    return {
      sucesso: false, cStat: "VALIDACAO_LOCAL",
      xMotivo: "Dados do Seguro da Carga (RCTR-C) incompletos — preencha Nome/CNPJ da Seguradora, Nº da Apólice e Nº da Averbação (a SEFAZ rejeita com 699 sem a averbação quando o emitente é prestador de serviço). Preencha na aba Seguro e Averbação do MDF-e; a apólice pode vir de Parâmetros → MDF-e. Se este transporte não cobra frete de terceiros, marque \"Este transporte é: Carga própria\" em Parâmetros → MDF-e pra dispensar o seguro.",
    };
  }

  // Contratante do transporte (<infContratante>) — obrigatório pra emitente Prestador de
  // Serviço (tpEmit=1) ou CT-e Globalizado (tpEmit=3): SEFAZ rejeita com "Informações dos
  // tomadores é obrigatória para esta operação" (rejeição 578) sem isso. Resolvido a partir do
  // Tomador do Serviço já indicado no CT-e vinculado — bloqueia localmente se não tiver CT-e
  // nenhum vinculado nesse caso (não tem de onde tirar o contratante). Carga própria (tpEmit=2)
  // não precisa disso. Achado real 23/09/2026.
  if ((emitente.tpEmit === "1" || emitente.tpEmit === "3") && !contratanteCnpjCpf) {
    return {
      sucesso: false, cStat: "VALIDACAO_LOCAL",
      xMotivo: "Não foi possível determinar o Contratante do transporte — vincule pelo menos um CT-e autorizado a este MDF-e (é dali que vem o Tomador do Serviço).",
    };
  }

  // NF-e avulsa precisa de município de descarga próprio. Antes ela era anexada ao PRIMEIRO
  // município encontrado (ou sumia sem nenhum) — atribuição arbitrária num documento fiscal.
  const nfesAvulsas = (documentos ?? []).filter(d => d.tipo === "nfe").length;
  if (nfesAvulsas > 0 && municipiosDescarga.length !== 1) {
    return { sucesso: false, cStat: "VALIDACAO_LOCAL", xMotivo: municipiosDescarga.length === 0
      ? "NF-e avulsa sem município de descarga: o MDF-e ainda não tem destino informado para ela. Vincule o CT-e correspondente (o destino vem dele)."
      : "MDF-e com NF-e avulsa e mais de um município de descarga: não dá para saber a qual município a NF-e pertence. Separe em MDF-e distintos." };
  }

  const quantidadeDocumentos = municipiosDescarga.reduce((total, mun) => total + mun.cte_chaves.length + mun.nfe_chaves.length, 0);

  // Pagamento do contrato (<infPag>) — rejeição 302 (NT 2025.001 F55b): obrigatório em carga
  // lotação (um único DF-e) quando tpEmit é 1/3 ou 2 com tpTransp. Favorecido = transportadora
  // emitente; valor = soma do frete dos CT-e; PIX/banco da aba do MDF-e ou de Parâmetros → MDF-e.
  const exigePagamento = quantidadeDocumentos === 1 && (emitente.tpEmit !== "2" || !!emitente.tpTransp);
  const pix = ((m.pag_pix as string | null) || confg.pag_pix || "").trim();
  const codBanco = ((m.pag_cod_banco as string | null) || confg.pag_cod_banco || "").trim();
  const codAgencia = ((m.pag_agencia as string | null) || confg.pag_agencia || "").trim();
  const pagamento = (valorFrete > 0 && (pix || (codBanco && codAgencia)))
    ? { nome: emitente.razao_social, doc: emitente.cpf_cnpj, valor: valorFrete, aVista: true, pix: pix || undefined, codBanco: codBanco || undefined, codAgencia: codAgencia || undefined }
    : null;
  if (exigePagamento && !pagamento) {
    return {
      sucesso: false, cStat: "VALIDACAO_LOCAL",
      xMotivo: valorFrete > 0
        ? "Carga lotação (um único documento) exige as informações de pagamento do frete (SEFAZ 302). Informe a chave PIX (ou banco e agência) do favorecido na aba Seguro e Pagamento do MDF-e, ou em Parâmetros → MDF-e."
        : "Carga lotação exige as informações de pagamento do frete (SEFAZ 302), mas o valor do frete não foi encontrado: o CT-e vinculado está sem valor de frete.",
    };
  }
  const erroProduto = validarProdutoMDFe(m.produto_predominante, emitente.tpEmit !== "2" || !!emitente.tpTransp, quantidadeDocumentos);
  if (erroProduto) return { sucesso: false, cStat: "VALIDACAO_LOCAL", xMotivo: erroProduto };

  // Carga total (qCarga) obrigatória e maior que zero — bloqueia aqui em vez de gastar tentativa.
  if (!(Number(m.peso_total_kg) > 0)) {
    return { sucesso: false, cStat: "VALIDACAO_LOCAL", xMotivo: "Informe o Peso Total (kg) da carga em Dados da Carga — o MDF-e não pode ser transmitido com peso zero ou vazio." };
  }

  const numero = 1;
  emitente.numero_mdfe = numero;

  const input: MDFeInput = {
    emitente,
    uf_ini: m.uf_inicio,
    municipio_ini_ibge: m.ibge_inicio,
    municipio_ini_nome: m.municipio_inicio,
    uf_fim: m.uf_fim,
    percurso_ufs: m.percurso_ufs ?? [],
    municipios_descarga: municipiosDescarga,
    // UF da placa: o cadastro grava em uf_placa (uf ficava sempre vazio e saía a UF do emitente).
    veiculo: { placa: veic.placa, renavam: veic.renavam ?? undefined, tara_kg: veic.tara_kg, uf: veic.uf_placa || veic.uf || emitente.uf,
      tpRod: tpRodDoVeiculo(veic.tipo, reboques.length > 0), tpCar: reboques.length ? "00" : tpCarPorCarroceria(veic.tipo_carroceria) },
    reboques,
    condutores,
    // infCIOT: CPF/CNPJ do responsável pela geração do CIOT = contratante que declarou (a transportadora), não o motorista.
    ciot: m.ciot ? { codigo: m.ciot, cpf_cnpj: emitente.cpf_cnpj || condutores[0].cpf } : null,
    peso_bruto_kg: m.peso_total_kg || 0,
    valor_carga: m.valor_total_carga || 0,
    produto_predominante: m.produto_predominante,
    observacao: m.observacao ?? undefined,
    contratante_cnpj_cpf: emitente.tpEmit !== "2" ? contratanteCnpjCpf : undefined,
    pagamento,
  };

  buildMDFe(input);
  if (previa) {
    // Espelho: o mesmo XML que iria para a SEFAZ, com o próximo número da série (o definitivo é reservado na transmissão)
    const proximo = parseInt(String(confg.numero_inicial ?? ""), 10);
    emitente.numero_mdfe = Number.isFinite(proximo) && proximo > 0 ? proximo : 1;
    const esp = buildMDFe(input);
    return { sucesso: true, cStat: "PREVIA", xMotivo: "Espelho gerado. Nada foi transmitido à SEFAZ.", chave: esp.chave, numero: String(emitente.numero_mdfe), xmlPrevia: esp.xml };
  }
  const dadosOperacao={mdfe_id:mdfeId};
  const operacao=await abrirOperacaoFiscal(sb(),{id:requisicaoId,fazenda:fazendaId,modelo:58,documento:emitente.cpf_cnpj,serie:emitente.serie,ambiente:emitente.ambiente,
    dados:dadosOperacao,modulo:resolved.mdfeModulo,proximo:confg.numero_inicial,registro:mdfeId});
  if(!operacao.executar)return retornoOperacaoExistente(operacao) as ResultadoEmissaoMDFe;
  emitente.numero_mdfe=operacao.numero;
  const built = buildMDFe(input);

  let xmlAssinado: string;
  try { xmlAssinado = assinarMDFe(built.xml, pem); }
  catch (e) { const r={sucesso:false,cStat:"ASSINATURA",xMotivo:`Erro na assinatura: ${e}`,operacao_id:operacao.id};await registrarRetornoFiscal(sb(),operacao,"cancelada_pre_envio",null,r);return r; }

  const tpAmb = emitente.ambiente === "producao" ? "1" : "2";
  xmlAssinado = inserirInfMDFeSupl(xmlAssinado, buildQrCodeMDFe(built.chave, tpAmb));

  await prepararEnvioFiscal(sb(),operacao,xmlAssinado,built.chave);
  let resposta;
  try{resposta=await transmitirMDFe(xmlAssinado,pem,emitente.ambiente);}
  catch(e){
    const pendente={sucesso:false,cStat:"PROCESSAMENTO_PENDENTE",xMotivo:"Resultado da SEFAZ ainda não confirmado. Consulte Emissões em conferência antes de reenviar. "+String(e),operacao_id:operacao.id,pendente:true,chave:built.chave,numero:built.numero};
    try{await registrarRetornoFiscal(sb(),operacao,"pendente",null,pendente);}catch{}
    return pendente;
  }
  const autorizada=resposta.sucesso&&!!resposta.xmlProt&&!!resposta.protocolo;
  const pendente=!resposta.cStat || ["103","104","105","106","999","108","109","204","539"].includes(resposta.cStat) || (resposta.sucesso&&!autorizada);
  const proc=autorizada?montarProcAutorizado("mdfe",xmlAssinado,resposta.xmlProt!,"3.00"):undefined;
  const resultado:ResultadoEmissaoMDFe={sucesso:autorizada,chave:built.chave,numero:built.numero,protocolo:resposta.protocolo,dhRecbto:resposta.dhRecbto,
    cStat:resposta.cStat ?? "ERR",xMotivo:resposta.xMotivo,respostaSefaz:resposta.cStat!==null,
    operacao_id:operacao.id,pendente,sincronizacao_pendente:autorizada};
  const estado=autorizada?"autorizada":pendente?"pendente":"rejeitada";
  try{
    await registrarRetornoFiscal(sb(),operacao,estado,resposta,resultado,proc);
    if(proc){
      const sync=await sincronizarDocumentoFiscal(sb(),{...operacao,chave:built.chave,xml_assinado:xmlAssinado},resultado as unknown as Record<string,unknown>,proc);
      resultado.xmlUrl=sync.xmlUrl;resultado.sincronizacao_pendente=false;
      await registrarRetornoFiscal(sb(),operacao,"sincronizada",resposta,resultado,proc);
    }
  }catch(e){resultado.sincronizacao_pendente=true;resultado.xMotivo="Resultado fiscal recebido; sincronização local pendente: "+(e as Error).message;}
  return resultado;
}
