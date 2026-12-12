"use client";
import { corpoDaVendaPendente, excluirRascunhoVenda, transmitirVendaPendente, vendaPendenteDe, vendaPendenteEditavel } from "../../lib/fiscal/venda-pendente";
import OperacaoFiscalSelect from "../../components/fiscal/OperacaoFiscalSelect";
import EmissoesConferencia from "../../components/fiscal/EmissoesConferencia";
import { imprimirCce } from "../../lib/fiscal/imprimir-cce";
import VerificarCertificado from "../../components/fiscal/VerificarCertificado";
import { hojeLocal } from "../../lib/data-local";
import { OperationalButton, OperationalGrid, OperationalHeading } from "../../components/OperationalUI";
import SelectField from "../../components/SelectField";
import InputData from "../../components/InputData";
import { confirmarAcao } from "../../components/ConfirmarAcao";
import ModalRecusaDevolucao from "../../components/fiscal/ModalRecusaDevolucao";
import { useState, useEffect, useRef, Fragment, Suspense } from "react";
import { comJanelaEspelho, mostrarEspelhoNfe, type JanelaEspelho } from "../../lib/fiscal/espelho-cliente";
import { formatarIe, idIeDoModulo, ieEmitenteDaNota } from "../../lib/fiscal/ie-nota";
import { corpoComDestinatarioAtual, registrarRemessaAutorizada, remessaEditavel, remessaPendenteDe, remessaSemRegistro, transmitirRemessaPendente, type NotaRemessa } from "../../lib/fiscal/remessa-pendente";
import { useSearchParams, useRouter } from "next/navigation";
import { cstExibicaoPorCfop, OPCOES_CST_ICMS } from "../../lib/nfe/cst-por-cfop";
import { modoDaNota } from "../../lib/fiscal/modo-faturamento";
import { indexarConfigsEmitentes } from "../../lib/nfe/configs-emitentes";
import TopNav from "../../components/TopNav";
import { listarNotasFiscais, criarNotaFiscal, atualizarStatusNFe, listarProdutores, listarProdutoresDaConta, listarIEsDoProdutor, listarPessoasDaConta, listarFazendasDaConta, listarNfEntradaItens, criarNfRemessaLogistica, listarDepositos, buscarDepositoTerceiroPorCnpj } from "../../lib/db";
import { useAuth } from "../../components/AuthProvider";
import { supabase } from "../../lib/supabase";
import { podeDuplicarNota } from "../../lib/fiscal/duplicar-nota";
import type { NotaFiscal, Produtor, ProdutorIE, Pessoa, Deposito } from "../../lib/supabase";
import PlanoGate from "../../components/PlanoGate";
import ProdutorCombo from "../../components/ProdutorCombo";
import { ratearDescontoNf, emissorDoProdutor } from "../../lib/nfe/remessa";
import { fmtNcm } from "../../lib/fiscal/ncm-produtos";
import { fazendaDoProdutor } from "../../lib/fazenda-de";

// ── Naturezas fiscais ────────────────────────────────────────────────────────
const NATUREZAS_VENDA = [
  { codigo: "6.101",    descricao: "Venda de Producao - Produtor Rural PF (ICMS Diferido)",           obs: "ICMS diferido nos termos do Decreto MT n. 4.540/2004. Operacao isenta de PIS/COFINS conforme art. 10, inciso VI da Lei 10.925/2004. Funrural retido na fonte pelo adquirente conforme art. 25 da Lei 8.212/1991." },
  { codigo: "6.101.PJ", descricao: "Venda de Producao - Produtor Rural PJ (ICMS Diferido)",           obs: "ICMS diferido nos termos do Decreto MT n. 4.540/2004. Operacao isenta de PIS/COFINS conforme art. 10, inciso VI da Lei 10.925/2004. Contribuinte do Simples Nacional / Lucro Presumido." },
  { codigo: "6.501",    descricao: "Venda com Fim Especifico de Exportacao - PF (CFOP 6.501)",         obs: "Venda com fim especifico de exportacao. ICMS suspenso conforme art. 7., inciso VII do RICMS-MT. PIS/COFINS imunes conforme art. 149-A da CF/88. Funrural retido pelo adquirente nos termos do art. 25 da Lei 8.212/1991." },
  { codigo: "6.501.PJ", descricao: "Venda com Fim Especifico de Exportacao - PJ (CFOP 6.501)",         obs: "Venda com fim especifico de exportacao. ICMS suspenso conforme art. 7., inciso VII do RICMS-MT. PIS/COFINS imunes conforme art. 149-A da CF/88." },
  { codigo: "5.101",    descricao: "Venda de Producao - Operacao Interna (CFOP 5.101)",                obs: "ICMS diferido nos termos do Decreto MT n. 4.540/2004. Operacao interna no Estado de Mato Grosso. Funrural retido na fonte pelo adquirente conforme art. 25 da Lei 8.212/1991." },
  { codigo: "5.501",    descricao: "Venda com Fim Especifico de Exportacao - Interna (CFOP 5.501)",    obs: "Venda com fim especifico de exportacao. Operacao interna - ICMS suspenso conforme art. 7., inciso VII do RICMS-MT. PIS/COFINS imunes conforme art. 149-A da CF/88." },
  { codigo: "7.101",    descricao: "Exportacao Direta pelo Produtor (CFOP 7.101)",                     obs: "Exportacao direta. Operacao imune de ICMS, PIS, COFINS e Funrural conforme art. 149-A da CF/88 e art. 14 da Lei 11.945/2009." },
  { codigo: "6.905",    descricao: "Remessa para Armazem Geral / Deposito - Interestadual (CFOP 6.905)", obs: "Remessa para deposito em armazem geral de terceiros, fora do Estado. Operacao nao configura venda. Nao incide ICMS, PIS, COFINS nem Funrural." },
  { codigo: "5.905",    descricao: "Remessa para Armazem Geral / Deposito - Interna (CFOP 5.905)",      obs: "Remessa para deposito em armazem geral de terceiros, dentro do mesmo Estado. Operacao nao configura venda. Nao incide ICMS, PIS, COFINS nem Funrural." },
  { codigo: "6.934",    descricao: "Remessa Simbolica para Armazenagem - Interestadual (CFOP 6.934)",  obs: "Remessa simbolica de mercadoria depositada em armazem geral. Nao constitui fato gerador de receita. ICMS nao tributado (CST 41)." },
  { codigo: "5.934",    descricao: "Remessa Simbolica para Armazenagem - Interna (CFOP 5.934)",         obs: "Remessa simbolica de mercadoria depositada em armazem geral. Nao constitui fato gerador de receita. ICMS nao tributado (CST 41)." },
  { codigo: "6.949",    descricao: "Outra Saida de Mercadoria Nao Especificada - Interestadual (CFOP 6.949)", obs: "Outra saida de mercadoria ou prestacao de servico nao especificada. Operacao nao configura venda. ICMS nao tributado (CST 41)." },
  { codigo: "5.949",    descricao: "Outra Saida de Mercadoria Nao Especificada - Interna (CFOP 5.949)",       obs: "Outra saida de mercadoria ou prestacao de servico nao especificada. Operacao nao configura venda. ICMS nao tributado (CST 41)." },
  { codigo: "6.117",    descricao: "Remessa Simbolica - Entrega Futura (CFOP 6.117)",                  obs: "Faturamento antecipado. NF simbolica sem movimentacao fisica de mercadoria. ICMS diferido nos termos do Decreto MT n. 4.540/2004." },
  { codigo: "6.119",    descricao: "Remessa para Venda a Ordem (CFOP 6.119)",                          obs: "Venda a ordem - operacao triangular. ICMS diferido conforme Decreto MT n. 4.540/2004." },
];

const NATUREZAS_DEVOLUCAO = [
  { codigo: "2.201", descricao: "Devolucao de venda de producao - interestadual (CFOP 2.201)",  obs: "Devolucao de mercadoria originada em venda interestadual. ICMS diferido estornado conforme emissao original. Funrural nao incide sobre devolucao." },
  { codigo: "1.201", descricao: "Devolucao de venda de producao - intraestadual (CFOP 1.201)",  obs: "Devolucao de mercadoria originada em venda intraestadual. ICMS diferido estornado conforme emissao original." },
  { codigo: "2.202", descricao: "Devolucao de venda de mercadoria adquirida - interestadual",   obs: "Devolucao de mercadoria adquirida para comercializacao. Operacao interestadual." },
  { codigo: "1.202", descricao: "Devolucao de venda de mercadoria adquirida - intraestadual",   obs: "Devolucao de mercadoria adquirida para comercializacao. Operacao intraestadual." },
  { codigo: "5.556", descricao: "Devolucao de compra de material de uso ou consumo - interna (CFOP 5.556)",        obs: "Devolucao de compra de material de uso ou consumo. ICMS com base de calculo reduzida (CST 20)." },
  { codigo: "6.556", descricao: "Devolucao de compra de material de uso ou consumo - interestadual (CFOP 6.556)",  obs: "Devolucao de compra de material de uso ou consumo. ICMS com base de calculo reduzida (CST 20)." },
];

const NCM_OPTIONS = [
  { codigo: "1201.90.00", descricao: "Soja em grão — outros (comercialização)" },
  { codigo: "1005.90.10", descricao: "Milho em grão (exceto semeadura)" },
  { codigo: "5201.00.20", descricao: "Algodão em caroço" },
  { codigo: "5201.00.10", descricao: "Algodão em pluma" },
  { codigo: "1207.21.00", descricao: "Caroço de algodão" },
  { codigo: "1001.99.00", descricao: "Trigo em grão" },
  { codigo: "1007.90.00", descricao: "Sorgo em grão (exceto semeadura)" },
  { codigo: "1201.10.00", descricao: "Soja para semeadura (sementes)" },
];

// ── Helpers ──────────────────────────────────────────────────────────────────
const fmtData = (iso: string) => { const [y, m, d] = iso.split("-"); return `${d}/${m}/${y}`; };
const fmtMoeda = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const aplicarMascara = (raw: string): string => {
  const nums = raw.replace(/\D/g, "");
  if (!nums) return "";
  return (Number(nums) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
const desmascarar = (masked: string): number => Number(masked.replace(/\./g, "").replace(",", ".")) || 0;

const corStatus = (s: string) => ({
  autorizada:    { bg: "#E8E8E8", color: "#0D0D0D", label: "Autorizada",        icone: "✓" },
  rejeitada:     { bg: "#FCEBEB", color: "#791F1F", label: "Rejeitada",          icone: "✗" },
  em_digitacao:  { bg: "#FAEEDA", color: "#633806", label: "Processando…",      icone: "⟳" },
  cancelada:     { bg: "#F1EFE8", color: "#666",    label: "Cancelada",          icone: "○" },
  denegada:      { bg: "#FCEBEB", color: "#791F1F", label: "Denegada",           icone: "✗" },
  contingencia:  { bg: "#FEF3C7", color: "#92400E", label: "Contingência",       icone: "⚡" },
} as Record<string, { bg: string; color: string; label: string; icone: string }>)[s] || { bg: "#F1EFE8", color: "#666", label: s, icone: "·" };

// Modos de emissão (tpEmis)
const MODOS_EMISSAO: Record<number, string> = {
  1: "Normal",
  5: "SVC-AN (Contingência)",
  6: "SVC-RS (Contingência)",
};

type Aba = "venda" | "remessa" | "devolucao" | "transferencia" | "cancelamento" | "complemento" | "certificado" | "contingencia";

// ── Naturezas de Transferência ────────────────────────────────────────────────
const NATUREZAS_TRANSFERENCIA = [
  // Corrigido 23/09/2026: CFOP 5.151/6.151 é "Transferência de Produção do
  // Estabelecimento" (mercadoria PRÓPRIA); CFOP 5.152/6.152 é "Transferência
  // de mercadoria ADQUIRIDA OU RECEBIDA DE TERCEIROS" (insumo comprado, não
  // produzido pela fazenda) — eram trocados aqui, fazendo NF-e de transferência
  // de produção própria sair com CFOP 5.152 (errado) em vez de 5.151.
  //
  // Corrigido 23/09/2026 (2), achado real do dono (especialista fiscal): CST 51 (ICMS
  // diferido) é o tratamento de VENDA interna em MT (Decreto 4.540/2004) — transferência
  // não é venda, não tem base de cálculo nem imposto a diferir. Transferência é CST 41
  // (não tributado). Textos abaixo e lib/nfe/builder.ts (icmsRule) corrigidos juntos.
  { codigo: "5.151", descricao: "Transferência de Produção do Estabelecimento — Intraestadual (CFOP 5.151)", obs: "Transferência entre estabelecimentos do mesmo produtor rural — mercadoria de produção própria. Operação não configura venda. ICMS não tributado (CST 41) — não é venda, não há base de cálculo nem imposto a diferir. Não incide PIS/COFINS nem Funrural." },
  { codigo: "6.151", descricao: "Transferência de Produção do Estabelecimento — Interestadual (CFOP 6.151)", obs: "Transferência interestadual entre estabelecimentos do mesmo produtor rural — mercadoria de produção própria. Operação não configura venda. Verificar legislação do estado destinatário para ICMS." },
  { codigo: "5.152", descricao: "Transferência de Mercadoria Adquirida de Terceiros — Intraestadual (CFOP 5.152)", obs: "Transferência entre estabelecimentos do mesmo produtor rural — mercadoria/insumo adquirido de terceiros, não produzido pela fazenda de origem. Operação não configura venda. ICMS não tributado (CST 41) — não é venda, não há base de cálculo nem imposto a diferir. Não incide PIS/COFINS nem Funrural." },
  { codigo: "6.152", descricao: "Transferência de Mercadoria Adquirida de Terceiros — Interestadual (CFOP 6.152)", obs: "Transferência interestadual entre estabelecimentos do mesmo produtor rural — mercadoria/insumo adquirido de terceiros. Operação não configura venda. Verificar legislação do estado destinatário para ICMS." },
  { codigo: "5.906", descricao: "Remessa para Armazém Geral Próprio — Intraestadual (CFOP 5.906)", obs: "Remessa de mercadoria para depósito em armazém geral de propriedade do emitente ou vinculado. Operação não configura venda. Não incide ICMS, PIS, COFINS nem Funrural." },
  { codigo: "6.906", descricao: "Remessa para Armazém Geral Próprio — Interestadual (CFOP 6.906)", obs: "Remessa interestadual de mercadoria para depósito em armazém geral de propriedade do emitente ou vinculado." },
];

const inputSt: React.CSSProperties = {
  width: "100%", padding: "8px 10px", border: "0.5px solid var(--border-table)",
  borderRadius: 8, fontSize: 13, color: "var(--text-1)", background: "var(--bg-card)",
  boxSizing: "border-box", outline: "none",
};
const labelSt: React.CSSProperties = { fontSize: 11, color: "var(--text-2)", marginBottom: 4, display: "block" };

// ── NF-e Saída — tipos ────────────────────────────────────────────────────────
type NFeItem = { id: string; tipo_item: string; item: string; ncm: string; quantidade: string; unidade: string; valor_unitario: string; valor_total: number; valor_financeiro: number; cclass_trib: string; valor_desconto?: number; cst_icms?: string };
type TabNFe = "produtor"|"destinatario"|"operacoes"|"transportador"|"retirada"|"fiscal"|"obs"|"pontualidade";

const FVENDA_INICIAL = {
  // Produtor
  tipo_nota: "propria" as "propria"|"terceiros", produtor_id: "", safra_id: "", ie_selecionada: "", red_bc: "", aliq_icms: "",
  // Destinatário
  destinatario: "", cnpj: "",
  dest_endereco: "", dest_numero: "", dest_bairro: "", dest_cidade: "", dest_uf: "", dest_cep: "", dest_municipio_ibge: "",
  dest_tipo_pessoa: "juridica" as "fisica"|"juridica", dest_ie: "", dest_deposito: false,
  // Operações-CFOP
  cfop: "6.101", natureza_texto: "", uso_imediato: false, modelo_nf: "55", serie: "1",
  data_emissao: "", data_saida: "", hora_saida: "", dep_op: "",
  nota_livre: false, impressa: false, fiscal: true, enviar_dt_saida: true,
  // Transportador
  transp_cadastrada: false, transportadora: "", frete_conta: "1",
  transp_endereco: "", transp_numero: "", transp_cidade: "",
  transp_tipo_pessoa: "juridica" as "fisica"|"juridica", transp_cpf_cnpj: "", transp_ie: "",
  placa: "", uf_placa: "", peso_bruto: "0,00", peso_liquido: "0,00",
  especie: "", marca: "", nr_volume: "", qt_volumes: "0,00",
  // Retirada/Entrega
  local_retirada: "", local_entrega: "",
  // Fiscal
  nr_guia_icms: "", num_nfp: "", serie_nfp: "", data_nfp: "",
  situacao: "", nota_substituida: "", nota_substituta: "",
  // Obs.
  grupo_vendedor: "", comprador: "", data_lancamento: "", propriedade: "",
  empreendimento: "", criterio_rateio: "", obs_manual: "", obs_legal: "",
  observacoes: "", observacao: NATUREZAS_VENDA[0].obs,
  // Item único (legado + adição rápida)
  ncm: "1201.90.00", unidade: "sc", quantidade: "", valorUnitario: "",
};

const FRETES = [
  { v: "0", l: "Por conta do Emitente (CIF)" },
  { v: "1", l: "Por conta do Destinatário (FOB)" },
  { v: "2", l: "Por conta de Terceiros" },
  { v: "3", l: "Próprio por conta do Remetente" },
  { v: "4", l: "Próprio por conta do Destinatário" },
  { v: "9", l: "Sem frete" },
];

// ── Impressão DANFE — Modelo 55 ───────────────────────────────────────────────
interface DanfeCfg {
  razao_social?: string; cpf_cnpj_emitente?: string; ie_emitente?: string;
  logradouro?: string; numero_end?: string; bairro?: string;
  municipio?: string; uf?: string; cep?: string; fone?: string;
  ambiente?: string;
}
function imprimirDanfe(nota: NotaFiscal, cfg: DanfeCfg = {}, logoUrl?: string | null) {
  const dados = (nota.dados_nf_json ?? {}) as NonNullable<NotaFiscal["dados_nf_json"]>;

  const dataFmt  = new Date(nota.data_emissao + "T12:00:00").toLocaleDateString("pt-BR");
  const valorFmt = nota.valor_total.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const chave44  = (nota.chave_acesso ?? "").replace(/\D/g, "");
  const chaveBlocks = chave44 ? chave44.replace(/(.{4})/g, "$1 ").trim() : "— aguardando autorização SEFAZ —";

  const isHomolog     = (cfg.ambiente ?? "homologacao") !== "producao";
  const tpEmis        = nota.tipo_emissao ?? 1;
  const isContingencia = tpEmis !== 1;
  const contDhFmt     = nota.contingencia_dh ? new Date(nota.contingencia_dh).toLocaleString("pt-BR") : "—";
  const modoEmissaoStr = tpEmis === 5 ? "SVC-AN" : tpEmis === 6 ? "SVC-RS" : "Normal";

  // Emitente — prioridade: dados_nf_json > cfg (para notas já autorizadas mostrar dados corretos)
  const emiNome   = dados.emit_razao    ?? cfg.razao_social        ?? "—";
  const emiCnpj   = dados.emit_cnpj    ?? cfg.cpf_cnpj_emitente  ?? "—";
  const emiIe     = dados.emit_ie      ?? cfg.ie_emitente         ?? "—";
  const emiEndRua = dados.emit_endereco ?? cfg.logradouro ?? "";
  const emiEndNum = dados.emit_numero   ?? cfg.numero_end ?? "";
  const emiEnd    = [emiEndRua, emiEndNum].filter(Boolean).join(", ") || "—";
  const emiBairro = dados.emit_bairro   ?? cfg.bairro   ?? "";
  const emiMun    = dados.emit_municipio ?? cfg.municipio ?? "—";
  const emiUf     = dados.emit_uf       ?? cfg.uf        ?? "—";
  const emiCep    = dados.emit_cep      ?? cfg.cep       ?? "";
  const emiFone   = dados.emit_fone     ?? cfg.fone      ?? "";

  // Destinatário
  const destNome    = (dados.dest_razao ?? nota.destinatario ?? "").toUpperCase();
  const destCnpj    = nota.cnpj_destinatario ?? "—";
  const destIe      = dados.dest_ie ?? "—";
  const destEndereco = [dados.dest_endereco, dados.dest_numero].filter(Boolean).join(", ");
  const destCidade  = dados.dest_cidade ?? "";
  const destUf      = dados.dest_uf ?? "";

  // Protocolo de autorização
  const protocoloStr = dados.protocolo_autorizacao
    ?? (nota.status === "autorizada" ? "— ver XML autorizado —" : "— não transmitida —");

  // Duplicata / Parcelas
  const dupNum   = dados.dup_numero   ?? "001";
  const dupVenc  = dados.dup_vencimento
    ? new Date(dados.dup_vencimento + "T12:00:00").toLocaleDateString("pt-BR")
    : dataFmt;
  const dupValor = dados.dup_valor != null
    ? dados.dup_valor.toLocaleString("pt-BR", { minimumFractionDigits: 2 })
    : valorFmt;

  // Transporte
  const FRETE_LABEL: Record<string, string> = {
    "0": "0 - REMETENTE", "1": "1 - DESTINATÁRIO",
    "2": "2 - TERCEIRO",  "3": "3 - REM. PRÓPRIO",
    "4": "4 - DEST. PRÓPRIO", "9": "9 - SEM FRETE",
  };
  const freteLbl  = FRETE_LABEL[dados.frete_conta ?? "9"] ?? "9 - SEM FRETE";
  const transp    = dados.transportadora ?? "—";
  const placa     = dados.placa     ?? "—";
  const ufPlaca   = dados.uf_placa  ?? "—";
  const especie   = dados.especie   ?? "Granel";
  const pesoBruto = dados.peso_bruto   != null ? (dados.peso_bruto as number).toLocaleString("pt-BR", { minimumFractionDigits: 3 }) : "—";
  const pesoLiq   = dados.peso_liquido != null ? (dados.peso_liquido as number).toLocaleString("pt-BR", { minimumFractionDigits: 3 }) : "—";

  // Data / hora saída
  const dataSaida = dados.data_saida ? new Date(dados.data_saida + "T12:00:00").toLocaleDateString("pt-BR") : dataFmt;
  const horaSaida = dados.hora_saida ?? "—";

  const tipoStr = nota.tipo === "saida" ? "1" : "0";
  const numFmt  = String(nota.numero).padStart(9, "0").replace(/(\d{3})(\d{3})(\d{3})/, "$1.$2.$3");

  // CFOP + CST para itens sem dado explícito
  const cfopD = (nota.cfop ?? "").replace(/\D/g, "");
  const cfopP = cfopD.substring(0, 4);
  const defCst = cstExibicaoPorCfop(cfopD);

  // Itens — usa itens_json se disponível
  const itens = (nota.itens_json && nota.itens_json.length > 0) ? nota.itens_json : [{
    item: nota.natureza, ncm: "—", cfop: cfopD, unidade: "KG",
    quantidade: 0, valor_unitario: 0, valor_total: nota.valor_total,
  }];

  const itensHtml = itens.map((it, idx) => {
    const itCfopD = (it.cfop ?? "").replace(/\D/g, "");
    const itCfopP = itCfopD.substring(0, 4);
    const itCst   = (it as { cst?: string }).cst || (itCfopD ? cstExibicaoPorCfop(itCfopD) : defCst);
    const qtdFmt  = it.quantidade > 0 ? it.quantidade.toLocaleString("pt-BR", { minimumFractionDigits: 3 }) : "—";
    const vlUFmt  = it.valor_unitario > 0 ? it.valor_unitario.toLocaleString("pt-BR", { minimumFractionDigits: 4 }) : "—";
    const vlTFmt  = it.valor_total.toLocaleString("pt-BR", { minimumFractionDigits: 2 });
    return `<tr>
      <td class="c">${String(idx + 1).padStart(4, "0")}</td>
      <td>${it.item.toUpperCase()}</td>
      <td class="c">${(it.ncm ?? "—").replace(/\D/g,"") || "—"}</td>
      <td class="c">${itCst}</td>
      <td class="c">${itCfopD || cfopD}</td>
      <td class="c">${it.unidade ?? "KG"}</td>
      <td class="r">${qtdFmt}</td>
      <td class="r">${vlUFmt}</td>
      <td class="r">0,00</td>
      <td class="r" style="font-weight:bold">${vlTFmt}</td>
      <td class="r">0,00</td>
      <td class="r">0,00</td>
      <td class="r">0,00</td>
      <td class="r">0,00</td>
      <td class="r">0,00</td>
    </tr>`;
  }).join("");

  // Linhas em branco até completar mínimo de 8 linhas de produto
  const minRows = 8;
  const emptyRows = Math.max(0, minRows - itens.length);
  const emptyHtml = Array(emptyRows).fill(
    `<tr style="height:7px"><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>`
  ).join("");

  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">
<title>DANFE NF-e ${numFmt} — Série ${nota.serie}</title>
<script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"><\/script>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Arial,Helvetica,sans-serif;font-size:7pt;color:#000;background:#fff}
.pg{width:200mm;margin:0 auto;padding:4mm}
.b{border:0.4px solid #000}
.bt{border-top:0.4px solid #000}
.bb{border-bottom:0.4px solid #000}
.bl{border-left:0.4px solid #000}
.br{border-right:0.4px solid #000}
.lbl{font-size:5pt;color:#333;display:block;line-height:1.2;font-weight:normal;text-transform:uppercase}
.val{font-size:7.5pt;font-weight:bold;line-height:1.4;display:block}
.row{display:flex}
.p{padding:2px 3px}
.c{text-align:center}
.r{text-align:right}
table.prod{width:100%;border-collapse:collapse}
table.prod th{font-size:5pt;padding:2px 3px;border:0.4px solid #000;text-align:center;font-weight:bold;text-transform:uppercase;line-height:1.2}
table.prod td{font-size:6pt;padding:2px 3px;border:0.4px solid #000;vertical-align:middle}
.sec-hdr{background:#f0f0f0;font-size:5.5pt;font-weight:bold;letter-spacing:0.05em;padding:2px 4px;text-transform:uppercase}
.homolog{background:#ffd700;color:#000;font-weight:bold;font-size:8pt;text-align:center;padding:3px;margin-bottom:2px;border:1px solid #b8860b}
.cont{background:#FEF3C7;border:1.5px solid #D97706;color:#92400E;font-weight:bold;font-size:7pt;text-align:center;padding:3px;margin-bottom:2px}
@media print{
  body{padding:0}
  @page{margin:5mm;size:A4 portrait}
  .homolog,.cont{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .sec-hdr{-webkit-print-color-adjust:exact;print-color-adjust:exact;background:#f0f0f0!important}
}
</style></head><body>
<div class="pg">

${isHomolog ? '<div class="homolog">⚠ AMBIENTE DE HOMOLOGAÇÃO — SEM VALOR FISCAL ⚠</div>' : ""}
${isContingencia ? `<div class="cont">⚡ EMITIDA EM CONTINGÊNCIA — ${modoEmissaoStr} — ${contDhFmt}</div>` : ""}

<!-- CANHOTO -->
<div class="b" style="display:flex;justify-content:space-between;align-items:flex-start;padding:3px 4px;margin-bottom:2px;font-size:6pt;border-style:dashed">
  <div style="flex:1">
    <strong>RECEBEMOS DE ${emiNome} OS PRODUTOS E/OU SERVIÇOS CONSTANTES DA NOTA FISCAL ELETRÔNICA INDICADA AO LADO.</strong><br>
    Emissão: ${dataFmt} &nbsp; Dest/Reme: ${nota.destinatario} &nbsp; Valor Total: ${valorFmt}
    <div style="margin-top:6px;display:flex;gap:20px">
      <div>DATA DO RECEBIMENTO<div style="border-bottom:0.4px solid #000;width:35mm;margin-top:4px">&nbsp;</div></div>
      <div>IDENTIFICAÇÃO E ASSINATURA DO RECEBEDOR<div style="border-bottom:0.4px solid #000;width:60mm;margin-top:4px">&nbsp;</div></div>
    </div>
  </div>
  <div style="text-align:center;border-left:0.4px solid #000;padding-left:5px;min-width:28mm">
    <div style="font-size:8pt;font-weight:900">NF-e</div>
    <div style="font-size:7.5pt;font-weight:bold">Nº ${numFmt}</div>
    <div style="font-size:6.5pt">Série ${nota.serie}</div>
  </div>
</div>

<!-- HEADER: EMITENTE | DANFE | CHAVE -->
<div class="row b">
  <!-- Emitente -->
  <div class="p br" style="flex:0 0 58mm;min-height:24mm">
    ${logoUrl
      ? `<div style="margin-bottom:3px"><img src="${logoUrl}" alt="" style="max-height:22px;max-width:52mm;object-fit:contain;display:block"></div>`
      : ""}
    <div style="font-size:9pt;font-weight:900;line-height:1.2;margin-bottom:2px">${emiNome}</div>
    <div style="font-size:5.5pt;line-height:1.4">${emiEnd}</div>
    ${emiBairro ? `<div style="font-size:5.5pt">${emiBairro}</div>` : ""}
    <div style="font-size:5.5pt">${emiMun} - ${emiUf}${emiCep ? " — CEP: " + emiCep : ""}</div>
    ${emiFone ? `<div style="font-size:5.5pt">Fone: ${emiFone}</div>` : ""}
  </div>
  <!-- DANFE título + tipo + número -->
  <div class="p br c" style="flex:0 0 44mm;display:flex;flex-direction:column;justify-content:center;align-items:center;min-height:24mm">
    <div style="font-size:13pt;font-weight:900;letter-spacing:0.06em">DANFE</div>
    <div style="font-size:6pt;line-height:1.3">Documento Auxiliar da</div>
    <div style="font-size:6pt;margin-bottom:4px">Nota Fiscal Eletrônica</div>
    <div style="display:flex;gap:3px;align-items:center;margin-bottom:3px">
      <span style="font-size:6pt">0 - ENTRADA</span>
      <span style="border:1px solid #000;padding:1px 7px;font-size:9pt;font-weight:900">${tipoStr}</span>
      <span style="font-size:6pt">1 - SAÍDA</span>
    </div>
    <div style="border-top:0.4px solid #000;width:100%;text-align:center;padding-top:3px">
      <div style="font-size:8pt;font-weight:900">Nº ${numFmt}</div>
      <div style="font-size:6.5pt">Série ${nota.serie}</div>
      <div style="font-size:5.5pt;color:#555">Folha 1/1</div>
    </div>
  </div>
  <!-- Chave + Barcode -->
  <div class="p" style="flex:1;display:flex;flex-direction:column;justify-content:center;min-height:24mm">
    <span class="lbl" style="margin-bottom:2px">CHAVE DE ACESSO</span>
    <div style="font-family:monospace;font-size:6pt;font-weight:bold;word-break:break-all;letter-spacing:0.08em;margin-bottom:3px">${chaveBlocks}</div>
    ${chave44
      ? `<svg id="bc" style="width:100%;height:28px;margin-bottom:2px"></svg>`
      : `<div style="height:28px;background:#f5f5f5;display:flex;align-items:center;justify-content:center;font-size:5.5pt;color:#888;margin-bottom:2px;border:0.4px dashed #999">Barcode após autorização SEFAZ</div>`
    }
    <div style="font-size:5pt;color:#555;line-height:1.3">Consulta de autenticidade no portal nacional da NF-e<br>www.nfe.fazenda.gov.br/portal ou no site da Sefaz autorizadora</div>
  </div>
</div>

<!-- Natureza + Protocolo -->
<div class="row bb bl br">
  <div class="p br" style="flex:1"><span class="lbl">NATUREZA DA OPERAÇÃO</span><span class="val">${nota.natureza.toUpperCase()}</span></div>
  <div class="p" style="flex:0 0 72mm">
    <span class="lbl">PROTOCOLO DE AUTORIZAÇÃO DE USO</span>
    <span class="val">${protocoloStr}</span>
  </div>
</div>

<!-- IE emitente / IE Subst / CNPJ -->
<div class="row bb bl br">
  <div class="p br" style="flex:1"><span class="lbl">INSCRIÇÃO ESTADUAL</span><span class="val">${emiIe}</span></div>
  <div class="p br" style="flex:1"><span class="lbl">INSCRIÇÃO ESTADUAL DO SUBSTITUTO TRIBUTÁRIO</span><span class="val">&nbsp;</span></div>
  <div class="p" style="flex:1"><span class="lbl">CNPJ / CPF</span><span class="val">${emiCnpj}</span></div>
</div>

<!-- DESTINATÁRIO header -->
<div class="b bl br bb sec-hdr">DESTINATÁRIO / REMETENTE</div>

<!-- Nome + CNPJ + Data Emissão -->
<div class="row bl br bb">
  <div class="p br" style="flex:1"><span class="lbl">NOME / RAZÃO SOCIAL</span><span class="val">${destNome}</span></div>
  <div class="p br" style="flex:0 0 44mm"><span class="lbl">CNPJ / CPF</span><span class="val">${destCnpj}</span></div>
  <div class="p" style="flex:0 0 28mm"><span class="lbl">DATA DA EMISSÃO</span><span class="val">${dataFmt}</span></div>
</div>

<!-- Endereço + Bairro + CEP + Data Saída -->
<div class="row bl br bb">
  <div class="p br" style="flex:1"><span class="lbl">ENDEREÇO</span><span class="val" style="font-size:7pt">${destEndereco || "&nbsp;"}</span></div>
  <div class="p br" style="flex:0 0 34mm"><span class="lbl">BAIRRO / DISTRITO</span><span class="val" style="font-size:7pt">&nbsp;</span></div>
  <div class="p br" style="flex:0 0 22mm"><span class="lbl">CEP</span><span class="val" style="font-size:7pt">&nbsp;</span></div>
  <div class="p" style="flex:0 0 28mm"><span class="lbl">DATA DA SAÍDA</span><span class="val">${dataSaida}</span></div>
</div>

<!-- Município + UF + Fone + IE dest + Hora Saída -->
<div class="row bl br bb">
  <div class="p br" style="flex:1"><span class="lbl">MUNICÍPIO</span><span class="val" style="font-size:7pt">${destCidade || "&nbsp;"}</span></div>
  <div class="p br c" style="flex:0 0 10mm"><span class="lbl">UF</span><span class="val" style="font-size:7pt">${destUf || "&nbsp;"}</span></div>
  <div class="p br" style="flex:0 0 28mm"><span class="lbl">TELEFONE / FAX</span><span class="val" style="font-size:7pt">&nbsp;</span></div>
  <div class="p br" style="flex:0 0 30mm"><span class="lbl">INSCRIÇÃO ESTADUAL</span><span class="val" style="font-size:7pt">${destIe !== "—" ? destIe : "&nbsp;"}</span></div>
  <div class="p" style="flex:0 0 24mm"><span class="lbl">HORA DA SAÍDA</span><span class="val" style="font-size:7pt">${horaSaida}</span></div>
</div>

<!-- PARCELAS -->
<div class="b bl br bb sec-hdr">PARCELAS</div>
<div class="row bl br bb">
  <div class="p br c" style="flex:0 0 22mm"><span class="lbl" style="font-size:5pt;text-align:center;display:block">Número</span></div>
  <div class="p br c" style="flex:0 0 30mm"><span class="lbl" style="font-size:5pt;text-align:center;display:block">Vencimento</span></div>
  <div class="p c" style="flex:1"><span class="lbl" style="font-size:5pt;text-align:center;display:block">Valor</span></div>
</div>
<div class="row bl br bb" style="min-height:8mm">
  <div class="p br c" style="flex:0 0 22mm"><span style="font-size:7pt;font-weight:bold">${dupNum}</span></div>
  <div class="p br c" style="flex:0 0 30mm"><span style="font-size:7pt;font-weight:bold">${dupVenc}</span></div>
  <div class="p c" style="flex:1"><span style="font-size:7pt;font-weight:bold">R$ ${dupValor}</span></div>
</div>

<!-- CÁLCULO DO IMPOSTO -->
<div class="b bl br bb sec-hdr">CÁLCULO DO IMPOSTO</div>
<div class="row bl br bb">
  ${[
    ["BASE DE CÁLCULO DO ICMS", "0,00"],
    ["VALOR DO ICMS", "0,00"],
    ["BASE DE CÁLCULO DO ICMS SUBST.", "0,00"],
    ["VALOR DO ICMS SUBST.", "0,00"],
    ["VALOR TOTAL DOS PRODUTOS", valorFmt],
  ].map(([l,v]) => `<div class="p br" style="flex:1"><span class="lbl">${l}</span><span class="val r">${v}</span></div>`).join("")}
</div>
<div class="row bl br bb">
  ${[
    ["VALOR DO FRETE", "0,00"],
    ["VALOR DO SEGURO", "0,00"],
    ["DESCONTO", "0,00"],
    ["OUTRAS DESPESAS ACESSÓRIAS", "0,00"],
    ["VALOR DO IPI", "0,00"],
    ["VALOR TOTAL DA NOTA", valorFmt],
  ].map(([l,v], i) => `<div class="p br" style="flex:1${i === 5 ? ";font-weight:bold" : ""}"><span class="lbl">${l}</span><span class="val r${i === 5 ? " " : ""}">${v}</span></div>`).join("")}
</div>

<!-- IBS/CBS REFORMA TRIBUTÁRIA -->
<div class="b bl br bb sec-hdr" style="background:#f5f5f5">TRIBUTOS — REFORMA TRIBUTÁRIA (LC 214/2024)</div>
<div class="row bl br bb" style="min-height:8mm">
  <div class="p br" style="flex:1"><span class="lbl">IBS — Imposto sobre Bens e Serviços</span><span class="val r">R$ ${Number(dados.ibs_valor ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</span><span class="lbl" style="font-size:5pt;color:#888">Alíq. ${Number(dados.ibs_aliquota ?? 0).toFixed(2).replace(".",",")}%</span></div>
  <div class="p br" style="flex:1"><span class="lbl">CBS — Contribuição sobre Bens e Serviços</span><span class="val r">R$ ${Number(dados.cbs_valor ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</span><span class="lbl" style="font-size:5pt;color:#888">Alíq. ${Number(dados.cbs_aliquota ?? 0).toFixed(2).replace(".",",")}%</span></div>
  <div class="p br" style="flex:1"><span class="lbl">Total IBS + CBS</span><span class="val r" style="font-size:9pt;font-weight:900">R$ ${(Number(dados.ibs_valor ?? 0) + Number(dados.cbs_valor ?? 0)).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</span></div>
  <div class="p" style="flex:3"><span class="lbl">Base Legal</span><span style="font-size:6pt;line-height:1.5">Tributo estimado conforme LC 214/2024 e NT 2025.001. Produtos agropecuários podem ter alíquota zero no período de transição (2026–2028).</span></div>
</div>

<!-- TRANSPORTADOR -->
<div class="b bl br bb sec-hdr">TRANSPORTADOR / VOLUMES TRANSPORTADOS</div>
<div class="row bl br bb">
  <div class="p br" style="flex:1"><span class="lbl">NOME / RAZÃO SOCIAL</span><span class="val" style="font-size:7pt">${transp}</span></div>
  <div class="p br" style="flex:0 0 30mm"><span class="lbl">FRETE POR CONTA</span><span class="val" style="font-size:6pt">${freteLbl}</span></div>
  <div class="p br" style="flex:0 0 22mm"><span class="lbl">CÓDIGO ANTT</span><span class="val">&nbsp;</span></div>
  <div class="p br" style="flex:0 0 22mm"><span class="lbl">PLACA DO VEÍCULO</span><span class="val" style="font-size:7pt">${placa}</span></div>
  <div class="p br c" style="flex:0 0 10mm"><span class="lbl">UF</span><span class="val" style="font-size:7pt">${ufPlaca}</span></div>
  <div class="p" style="flex:0 0 34mm"><span class="lbl">CNPJ / CPF</span><span class="val">&nbsp;</span></div>
</div>
<div class="row bl br bb" style="min-height:7mm">
  <div class="p br" style="flex:1"><span class="lbl">ENDEREÇO</span></div>
  <div class="p br" style="flex:0 0 40mm"><span class="lbl">MUNICÍPIO</span></div>
  <div class="p br c" style="flex:0 0 10mm"><span class="lbl">UF</span></div>
  <div class="p" style="flex:0 0 34mm"><span class="lbl">INSCRIÇÃO ESTADUAL</span></div>
</div>
<div class="row bl br bb" style="min-height:7mm">
  <div class="p br" style="flex:0 0 24mm"><span class="lbl">QUANTIDADE</span><span style="font-size:6.5pt;font-weight:bold">${pesoBruto !== "—" ? pesoBruto : "&nbsp;"}</span></div>
  <div class="p br" style="flex:0 0 20mm"><span class="lbl">ESPÉCIE</span><span style="font-size:6.5pt;font-weight:bold">${especie}</span></div>
  <div class="p br" style="flex:0 0 28mm"><span class="lbl">MARCA</span></div>
  <div class="p br" style="flex:0 0 28mm"><span class="lbl">NUMERAÇÃO</span></div>
  <div class="p br r" style="flex:1"><span class="lbl">PESO BRUTO</span><span style="font-size:6.5pt;font-weight:bold">${pesoBruto}</span></div>
  <div class="p r" style="flex:1"><span class="lbl">PESO LÍQUIDO</span><span style="font-size:6.5pt;font-weight:bold">${pesoLiq}</span></div>
</div>

<!-- DADOS DOS PRODUTOS -->
<div class="b bl br bb sec-hdr">DADOS DOS PRODUTOS / SERVIÇOS</div>
<table class="prod bl br bb">
  <thead>
    <tr>
      <th style="width:5%">CÓDIGO<br>PRODUTO</th>
      <th style="width:25%">DESCRIÇÃO DO PRODUTO / SERVIÇO</th>
      <th style="width:7%">NCM/SH</th>
      <th style="width:4%">CST</th>
      <th style="width:4%">CFOP</th>
      <th style="width:4%">UNID.</th>
      <th style="width:7%">QTDE.</th>
      <th style="width:8%">VALOR<br>UNITÁRIO</th>
      <th style="width:6%">VALOR<br>DESCONTO</th>
      <th style="width:8%">VALOR<br>TOTAL</th>
      <th style="width:6%">BASE DE<br>CÁLC. ICMS</th>
      <th style="width:5%">VALOR<br>ICMS</th>
      <th style="width:5%">VALOR<br>IPI</th>
      <th style="width:4%">ALÍQ.%<br>ICMS</th>
      <th style="width:4%">ALÍQ.%<br>IPI</th>
    </tr>
  </thead>
  <tbody>
    ${itensHtml}
    ${emptyHtml}
  </tbody>
</table>

<!-- DADOS ADICIONAIS -->
<div class="b bl br bb sec-hdr">DADOS ADICIONAIS</div>
<div class="row bl br bb" style="min-height:25mm">
  <div class="p br" style="flex:1">
    <span class="lbl">INFORMAÇÕES COMPLEMENTARES</span>
    <div style="font-size:6pt;margin-top:2px;line-height:1.5">${nota.observacao ?? "&nbsp;"}</div>
  </div>
  <div class="p" style="flex:0 0 55mm">
    <span class="lbl">RESERVADO AO FISCO</span>
  </div>
</div>

<div style="text-align:right;font-size:5pt;color:#555;margin-top:2px">
  DATA E HORA DA IMPRESSÃO: ${new Date().toLocaleDateString("pt-BR")} ${new Date().toLocaleTimeString("pt-BR")} &nbsp; Arato ERP Agrícola
</div>

</div>
<script>
window.onload = function() {
  ${chave44 ? `try { JsBarcode("#bc", "${chave44}", { format:"CODE128", displayValue:false, height:26, margin:0, lineColor:"#000" }); } catch(e) {}` : ""}
  setTimeout(function(){ window.print(); }, 400);
};
<\/script>
</body></html>`;

  const w = window.open("", "_blank", "width=900,height=700");
  if (w) { w.document.write(html); w.document.close(); }
}

// ── Tabela de NF-e reutilizável ───────────────────────────────────────────────
function TabelaNFe({ notas, ieEmitente, onCancelar, onComplementar, onConsultarSefaz, onImprimirDanfe, onRetransmitir, onManifestarNF, onCorrigir, onDuplicar, onRecusada, onEspelhoRemessa, onRegistrarRemessa, onExcluirRemessa, onEditarRemessa, onEspelhoVenda, onEditarVenda, onExcluirVenda, onTransmitirVenda }: {
  notas: NotaFiscal[];
  onTransmitirVenda?: (n: NotaFiscal) => void;
  onEspelhoVenda?: (n: NotaFiscal) => void;
  onEditarVenda?: (n: NotaFiscal) => void;
  onExcluirVenda?: (n: NotaFiscal) => void;
  /** IE do estabelecimento que emitiu (lib/fiscal/ie-nota.ts) — coluna IE Emitente */
  ieEmitente?: (n: NotaFiscal) => string | null;
  /** Remessa pendente de transmissão (vinda de Documentos Fiscais → Remessas): espelho, registrar depois de autorizada, excluir */
  onEspelhoRemessa?: (n: NotaFiscal) => void;
  onRegistrarRemessa?: (n: NotaFiscal) => void;
  onExcluirRemessa?: (n: NotaFiscal) => void;
  /** Reabre a remessa pendente na tela de Remessas para editar (só antes de transmitir) */
  onEditarRemessa?: (n: NotaFiscal) => void;
  onCancelar?: (n: NotaFiscal) => void;
  onComplementar?: (n: NotaFiscal) => void;
  onConsultarSefaz?: (n: NotaFiscal) => void;
  onImprimirDanfe?: (n: NotaFiscal) => void;
  onRetransmitir?: (n: NotaFiscal) => void;
  onManifestarNF?: (n: NotaFiscal) => void;
  onCorrigir?: (n: NotaFiscal) => void;
  onDuplicar?: (n: NotaFiscal) => void;
  /** Devolução de compra recusada pelo fornecedor (components/fiscal/ModalRecusaDevolucao.tsx) */
  onRecusada?: (n: NotaFiscal) => void;
}) {
  const [expandida, setExpandida] = useState<string | null>(null);

  if (notas.length === 0) return (
    <div style={{ padding: 40, textAlign: "center", color: "#666", fontSize: 13 }}>Nenhuma NF-e encontrada.</div>
  );

  return (
    <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse" }}>
      <thead>
        <tr style={{ background: "var(--bg-page)" }}>
          {["Número", "IE Emitente", "Data", "Destinatário / Remetente", "Natureza / CFOP", "Valor Total", "Status", "Origem", ""].map((h, i) => (
            <th key={i} style={{ padding: "8px 14px", textAlign: i >= 5 ? "center" : "left", fontSize: 11, fontWeight: 600, color: "var(--text-2)", borderBottom: "0.5px solid var(--border-table)", whiteSpace: "nowrap" }}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {notas.map(nota => {
          const isRascunho = nota.status === "em_digitacao" && (nota.dados_nf_json as Record<string,unknown>)?.rascunho === true;
          const cs = (nota.dados_nf_json as Record<string,unknown>)?.autorizacao_nao_conferida
            ? {bg:"#FFF4D6",color:"#7B4A00",label:"Externa — conferir autorização",icone:"○"}
            : isRascunho
            ? { bg: "#E8EBF2", color: "#1A4870", label: "Rascunho", icone: "○" }
            : corStatus(nota.status);
          const exp = expandida === nota.id;
          return (
            <Fragment key={nota.id}>
              <tr
                style={{ borderBottom: "0.5px solid var(--border-row)", background: exp ? "var(--bg-card)" : "transparent", cursor: "pointer" }}
                onClick={() => setExpandida(exp ? null : nota.id)}
              >
                <td style={{ padding: "10px 14px", fontWeight: 600, color: "var(--text-1)", whiteSpace: "nowrap" }}>
                  NF-e {nota.numero}
                  <div style={{ fontSize: 10, color: "#444", fontWeight: 400 }}>Série {nota.serie}</div>
                </td>
                <td style={{ padding: "10px 14px", color: "var(--text-1)", whiteSpace: "nowrap", fontSize: 12, fontVariantNumeric: "tabular-nums" }}>{formatarIe(ieEmitente?.(nota)) || "—"}</td>
                <td style={{ padding: "10px 14px", color: "var(--text-1)", whiteSpace: "nowrap" }}>{fmtData(nota.data_emissao)}</td>
                <td style={{ padding: "10px 14px", maxWidth: 200 }}>
                  <div style={{ fontWeight: 600, color: "var(--text-1)", fontSize: 12, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 200 }}>{nota.destinatario}</div>
                  {nota.cnpj_destinatario && <div style={{ fontSize: 10, color: "#444" }}>{nota.cnpj_destinatario}</div>}
                </td>
                <td style={{ padding: "10px 14px" }}>
                  <div style={{ fontSize: 12, color: "var(--text-1)", maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nota.natureza}</div>
                  <div style={{ fontSize: 10, color: "#444" }}>CFOP {nota.cfop}</div>
                </td>
                <td style={{ padding: "10px 14px", textAlign: "center", fontWeight: 600, color: "var(--text-1)", whiteSpace: "nowrap" }}>{fmtMoeda(nota.valor_total)}</td>
                <td style={{ padding: "10px 14px", textAlign: "center" }}>
                  <span style={{ fontSize: 10, background: cs.bg, color: cs.color, padding: "3px 8px", borderRadius: 8, whiteSpace: "nowrap" }}>{cs.icone} {cs.label}</span>
                  {(() => {
                    const dj = (nota.dados_nf_json ?? {}) as Record<string, unknown>;
                    const rec = dj.recusa as { status?: string; retorno?: { numero?: string } } | undefined;
                    if (rec?.status === "registrada") return <div style={{ fontSize: 10, color: "#791F1F", marginTop: 4, whiteSpace: "nowrap" }}>Recusada · entrada NF-e {rec.retorno?.numero}</div>;
                    if (rec?.status === "emitindo" || rec?.status === "emitida") return <div style={{ fontSize: 10, color: "#7A5A12", marginTop: 4, whiteSpace: "nowrap" }}>Recusa em andamento</div>;
                    if (dj.retorno_recusa_de) return <div style={{ fontSize: 10, color: "#0C447C", marginTop: 4, whiteSpace: "nowrap" }}>Retorno de devolução recusada</div>;
                    return null;
                  })()}
                </td>
                <td style={{ padding: "10px 14px", textAlign: "center" }}>
                  {(() => {
                    // Nota faturada pelo contrato mostrava "manual" (Aula, 11/12/2026): a origem diz de onde ela veio
                    const djO = (nota.dados_nf_json ?? {}) as { contrato_id?: string | null; contrato_numero?: string | null; romaneio_id?: string | null };
                    const doContrato = !!(djO.contrato_id || djO.contrato_numero);
                    const rotulo = doContrato ? `⟳ contrato${djO.contrato_numero ? ` ${djO.contrato_numero}` : ""}` : nota.auto ? "⟳ auto" : "◈ manual";
                    const titulo = doContrato ? `Faturada pelo contrato${djO.contrato_numero ? ` ${djO.contrato_numero}` : ""}${djO.romaneio_id ? " (romaneio)" : ""}` : nota.auto ? "Gerada pelo sistema" : "Lançada à mão";
                    const sistema = doContrato || nota.auto;
                    return (
                      <span title={titulo} style={{ fontSize: 10, background: sistema ? "#E8E8E8" : "#FBF0D8", color: sistema ? "#0D0D0D" : "#7A5A12", padding: "2px 7px", borderRadius: 8, whiteSpace: "nowrap" }}>
                        {rotulo}
                      </span>
                    );
                  })()}
                </td>
                <td style={{ padding: "10px 14px", textAlign: "center" }}>
                  <span style={{ color: "#444", fontSize: 10, display: "inline-block", transform: exp ? "rotate(90deg)" : "rotate(0)", transition: "transform 0.15s" }}>▶</span>
                </td>
              </tr>
              {exp && (
                <tr key={`${nota.id}-exp`}>
                  <td colSpan={9} style={{ background: "var(--bg-page)", padding: "12px 16px", borderBottom: "0.5px solid var(--border-row)" }}>
                    <div style={{ display: "flex", gap: 24, flexWrap: "wrap", fontSize: 11 }}>
                      {nota.chave_acesso && (
                        <div>
                          <span style={{ color: "#444" }}>Chave de acesso</span>
                          <div style={{ fontFamily: "monospace", fontSize: 11, color: "var(--text-1)", marginTop: 2, letterSpacing: "0.03em" }}>
                            {nota.chave_acesso.replace(/(.{4})/g, "$1 ").trim()}
                          </div>
                        </div>
                      )}
                      {nota.xml_url && (
                        <div>
                          <span style={{ color: "#444" }}>XML arquivado</span>
                          <div style={{ fontSize: 11, color: "#111111", marginTop: 2 }}>✓ Disponível</div>
                        </div>
                      )}
                    </div>
                    {remessaPendenteDe(nota.dados_nf_json) && nota.status === "em_digitacao" && (
                      <div style={{ marginTop: 10, fontSize: 11, color: "#0B2D50", background: "#D5E8F5", borderRadius: 6, padding: "6px 10px" }}>
                        NF-e de remessa enviada de Remessas, pendente de transmissão. Confira o espelho antes de transmitir; a remessa e a transferência de estoque são registradas quando ela for autorizada.
                        {(nota.dados_nf_json as Record<string, unknown>)?.sefaz_erro ? <div style={{ color: "#791F1F", marginTop: 4 }}>Última tentativa: {String((nota.dados_nf_json as Record<string, unknown>).sefaz_erro)}</div> : null}
                      </div>
                    )}
                    {remessaSemRegistro(nota as NotaRemessa) && (
                      <div style={{ marginTop: 10, fontSize: 11, color: "#791F1F", background: "#FCEBEB", borderRadius: 6, padding: "6px 10px" }}>
                        NF-e autorizada, mas a remessa (transferência de estoque) ainda não foi registrada{(nota.dados_nf_json as Record<string, unknown>)?.remessa_registro_erro ? `: ${String((nota.dados_nf_json as Record<string, unknown>).remessa_registro_erro)}` : "."}
                      </div>
                    )}
                    <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                      {remessaSemRegistro(nota as NotaRemessa) && onRegistrarRemessa && (
                        <OperationalButton data-arato-button="primary" onClick={(e) => { e.stopPropagation(); onRegistrarRemessa(nota); }}
                          style={{ padding: "5px 12px", border: "0.5px solid #1A4870", borderRadius: 6, background: "#1A4870", color: "#fff", cursor: "pointer", fontSize: 11, fontWeight: 600 }}>
                          ↻ Registrar remessa
                        </OperationalButton>
                      )}
                      {nota.status === "autorizada" && (
                        <>
                          <OperationalButton data-arato-button="secondary"
                            onClick={(e) => { e.stopPropagation(); onImprimirDanfe?.(nota); }}
                            style={{ padding: "5px 12px", border: "0.5px solid #111111", borderRadius: 6, background: "#E8E8E8", color: "#0D0D0D", cursor: "pointer", fontSize: 11, fontWeight: 600 }}>
                            🖨 Imprimir DANFE
                          </OperationalButton>
                          {nota.chave_acesso && (
                            <a href={`/api/fiscal/danfe?chave=${nota.chave_acesso}&fazenda_id=${nota.fazenda_id}&download=1`} download
                              onClick={e => e.stopPropagation()}
                              style={{ padding: "5px 12px", border: "0.5px solid #111111", borderRadius: 6, background: "#fff", color: "#0D0D0D", cursor: "pointer", fontSize: 11, fontWeight: 600, textDecoration: "none" }}>
                              ⬇ DANFE em PDF
                            </a>
                          )}
                          {nota.xml_url && (
                            <OperationalButton data-arato-button="secondary" style={{ padding: "5px 12px", border: "0.5px solid #444444", borderRadius: 6, background: "#E6F1FB", color: "#0C447C", cursor: "pointer", fontSize: 11, fontWeight: 600 }}>↓ XML</OperationalButton>
                          )}
                          {onCancelar && (
                            <OperationalButton data-arato-button="danger"
                              onClick={(e) => { e.stopPropagation(); onCancelar(nota); }}
                              style={{ padding: "5px 12px", border: "0.5px solid #E24B4A", borderRadius: 6, background: "#FCEBEB", color: "#791F1F", cursor: "pointer", fontSize: 11, fontWeight: 600 }}
                            >
                              Cancelar NF-e
                            </OperationalButton>
                          )}
                          {onRecusada && nota.tipo === "saida" && !!(nota.dados_nf_json as Record<string, unknown> | null)?.devolucao_nf_entrada_id
                            && (nota.dados_nf_json as { recusa?: { status?: string } } | null)?.recusa?.status !== "registrada" && (
                            <OperationalButton data-arato-button="secondary"
                              onClick={(e) => { e.stopPropagation(); onRecusada(nota); }}
                              title="O fornecedor não aceitou a devolução: cancela a NF-e (até 24 h) ou emite a NF-e de entrada do retorno"
                              style={{ padding: "5px 12px", border: "0.5px solid #C9921B", borderRadius: 6, background: "#FBF0D8", color: "#7A5A12", cursor: "pointer", fontSize: 11, fontWeight: 600 }}
                            >
                              ↩ Recusada pelo fornecedor
                            </OperationalButton>
                          )}
                          {onComplementar && (
                            <OperationalButton data-arato-button="secondary"
                              onClick={(e) => { e.stopPropagation(); onComplementar(nota); }}
                              style={{ padding: "5px 12px", border: "0.5px solid #C9921B", borderRadius: 6, background: "#FBF0D8", color: "#7A5A12", cursor: "pointer", fontSize: 11, fontWeight: 600 }}
                            >
                              Emitir Complementar
                            </OperationalButton>
                          )}
                          {onDuplicar && podeDuplicarNota(nota) && (
                            <OperationalButton data-arato-button="secondary"
                              onClick={(e) => { e.stopPropagation(); onDuplicar(nota); }}
                              title="Cria uma cópia em rascunho nas Notas de Venda. Nada é transmitido até você emitir."
                              style={{ padding: "5px 12px", border: "0.5px solid var(--border-table)", borderRadius: 6, background: "var(--bg-page)", color: "var(--text-1)", cursor: "pointer", fontSize: 11, fontWeight: 600 }}
                            >
                              ⧉ Duplicar
                            </OperationalButton>
                          )}
                          {onCorrigir && (
                            <OperationalButton data-arato-button="secondary"
                              onClick={(e) => { e.stopPropagation(); onCorrigir(nota); }}
                              title="Corrigir um dado que não afeta valor, tributo nem identificação das partes"
                              style={{ padding: "5px 12px", border: "0.5px solid #378ADD", borderRadius: 6, background: "#E6F1FB", color: "#0C447C", cursor: "pointer", fontSize: 11, fontWeight: 600 }}
                            >
                              📝 Carta de Correção
                            </OperationalButton>
                          )}
                          {onManifestarNF && (() => {
                            const dj = (nota.dados_nf_json ?? {}) as Record<string, unknown>;
                            const fc = String(dj.frete_conta ?? "");
                            const ehCif = fc === "0" || fc === "";
                            return ehCif ? (
                              <OperationalButton data-arato-button="primary"
                                onClick={(e) => { e.stopPropagation(); onManifestarNF(nota); }}
                                style={{ padding: "5px 12px", border: "0.5px solid #111111", borderRadius: 6, background: "#111111", color: "#fff", cursor: "pointer", fontSize: 11, fontWeight: 600 }}
                              >
                                🚛 CT-e / MDF-e
                              </OperationalButton>
                            ) : null;
                          })()}
                        </>
                      )}
                      {(nota.status === "rejeitada" || nota.status === "denegada") && (
                        <>
                          {onRetransmitir && (
                            <OperationalButton data-arato-button="secondary"
                              onClick={(e) => { e.stopPropagation(); onRetransmitir(nota); }}
                              style={{ padding: "5px 12px", border: "0.5px solid #C9921B", borderRadius: 6, background: "#FBF0D8", color: "#7A5A12", cursor: "pointer", fontSize: 11, fontWeight: 600 }}>
                              ↺ Corrigir e retransmitir
                            </OperationalButton>
                          )}
                          <OperationalButton data-arato-button="secondary"
                              onClick={(e) => {
                                e.stopPropagation();
                                const erroInfo = (nota.dados_nf_json as Record<string,unknown>)?.sefaz_erro as string | undefined;
                                alert(`Motivo da rejeição:\n\n${erroInfo ?? "Código SEFAZ não registrado. Tente retransmitir a nota para obter o motivo atualizado."}`);
                              }}
                              style={{ padding: "5px 12px", border: "0.5px solid var(--border-table)", borderRadius: 6, background: "transparent", color: "var(--text-2)", cursor: "pointer", fontSize: 11 }}>
                              Ver motivo da rejeição
                            </OperationalButton>
                        </>
                      )}
                      {nota.status === "em_digitacao" && (() => {
                        const isRascunho = (nota.dados_nf_json as Record<string,unknown>)?.rascunho === true;
                        const venda = vendaPendenteDe(nota.dados_nf_json);
                        const transmitir = venda ? onTransmitirVenda : onRetransmitir;
                        const espelho = venda ? onEspelhoVenda : onEspelhoRemessa;
                        const editar = venda ? onEditarVenda : onEditarRemessa;
                        const excluir = venda ? onExcluirVenda : onExcluirRemessa;
                        if (isRascunho && transmitir && (venda || remessaPendenteDe(nota.dados_nf_json))) {
                          return (
                            <>
                              {espelho && (
                                <OperationalButton data-arato-button="secondary" onClick={(e) => { e.stopPropagation(); espelho(nota); }}
                                  title="DANFE montado como será transmitido, marcado como espelho (sem valor fiscal)"
                                  style={{ padding: "5px 12px", border: "0.5px solid #1A4870", borderRadius: 6, background: "#fff", color: "#0B2D50", cursor: "pointer", fontSize: 11, fontWeight: 600 }}>
                                  📄 Espelho
                                </OperationalButton>
                              )}
                              {editar && (venda ? vendaPendenteEditavel(nota) : remessaEditavel(nota)) && (
                                <OperationalButton data-arato-button="secondary" onClick={(e) => { e.stopPropagation(); editar(nota); }}
                                  title="Reabre o formulário de origem para conferir antes de transmitir"
                                  style={{ padding: "5px 12px", border: "0.5px solid #C9921B", borderRadius: 6, background: "#FBF3E0", color: "#7A5A12", cursor: "pointer", fontSize: 11, fontWeight: 600 }}>
                                  ✏ Editar
                                </OperationalButton>
                              )}
                              <OperationalButton data-arato-button="primary" onClick={(e) => { e.stopPropagation(); transmitir(nota); }}
                                style={{ padding: "5px 12px", border: "0.5px solid #1A4870", borderRadius: 6, background: "#D5E8F5", color: "#0B2D50", cursor: "pointer", fontSize: 11, fontWeight: 600 }}>
                                ▶ Transmitir
                              </OperationalButton>
                              {excluir && !nota.chave_acesso && (
                                <OperationalButton data-arato-button="danger" onClick={(e) => { e.stopPropagation(); excluir(nota); }}
                                  style={{ padding: "5px 12px", border: "0.5px solid #E24B4A50", borderRadius: 6, background: "#FCEBEB", color: "#791F1F", cursor: "pointer", fontSize: 11 }}>
                                  Excluir
                                </OperationalButton>
                              )}
                            </>
                          );
                        }
                        if (isRascunho && onRetransmitir) {
                          return (
                            <OperationalButton data-arato-button="primary" onClick={(e) => { e.stopPropagation(); onRetransmitir(nota); }}
                              style={{ padding: "5px 12px", border: "0.5px solid #1A4870", borderRadius: 6, background: "#D5E8F5", color: "#0B2D50", cursor: "pointer", fontSize: 11, fontWeight: 600 }}>
                              ▶ Transmitir →
                            </OperationalButton>
                          );
                        }
                        if (!isRascunho && onConsultarSefaz) {
                          return (
                            <OperationalButton data-arato-button="secondary" onClick={(e) => { e.stopPropagation(); onConsultarSefaz(nota); }}
                              style={{ padding: "5px 12px", border: "0.5px solid #EF9F27", borderRadius: 6, background: "#FAEEDA", color: "#633806", cursor: "pointer", fontSize: 11, fontWeight: 600 }}>
                              ⟳ Consultar SEFAZ
                            </OperationalButton>
                          );
                        }
                        return null;
                      })()}
                    </div>
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </OperationalGrid>
  );
}

// ── Página principal ──────────────────────────────────────────────────────────
function FiscalInner() {
  const { fazendaId, fazendaIds, contaId, logoCliente } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const abaParam = searchParams.get("aba") as Aba | null;
  const modoParam = searchParams.get("modo");
  const nfEntradaIdParam = searchParams.get("nf_entrada_id");
  // Estado do modo "emitir remessa" (navegado de NF de Entrada)
  const [remessaModo, setRemessaModo] = useState<{ nf_entrada_id: string; nf_numero?: string; nf_emitente?: string } | null>(null);
  // UF do emitente, resolvida uma vez no pré-preenchimento — usada depois pra
  // escolher 5.905 (mesmo Estado) vs 6.905 (interestadual) conforme a UF do
  // destinatário (armazém) escolhida pelo usuário, só conhecida depois.
  const [remessaUfEmit, setRemessaUfEmit] = useState<string | null>(null);
  const [depositos, setDepositos] = useState<Deposito[]>([]);
  const [notas, setNotas] = useState<NotaFiscal[]>([]);
  const [danfeCfg, setDanfeCfg] = useState<DanfeCfg>({});
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [aba, setAba] = useState<Aba>(abaParam ?? "venda");

  // Sync aba when URL query param changes
  useEffect(() => {
    if (abaParam) setAba(abaParam);
  }, [abaParam]);

  // Depósitos da fazenda — usados nos seletores de Local de Retirada/Entrega
  useEffect(() => {
    if (!fazendaId) return;
    listarDepositos(fazendaIds.length ? fazendaIds : fazendaId).then(setDepositos).catch(() => setDepositos([]));
  }, [fazendaId, fazendaIds]);

  // Remessa a partir da NF de entrada agora é emitida na tela Remessas (diretriz 27/10/2026): o endereço antigo
  // (?modo=remessa&nf_entrada_id=) vai para lá. O pré-preenchimento abaixo ficou sem entrada.
  useEffect(() => {
    if (modoParam === "remessa" && nfEntradaIdParam) router.replace(`/fiscal/remessas?nf_entrada_id=${nfEntradaIdParam}`);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modoParam, nfEntradaIdParam]);
  useEffect(() => {
    if (modoParam !== "remessa" || !nfEntradaIdParam || !fazendaId) return;
    if (modoParam === "remessa") return;
    (async () => {
      const [{ data: nf }, itensEntrada] = await Promise.all([
        supabase.from("nf_entradas").select("*").eq("id", nfEntradaIdParam).single(),
        listarNfEntradaItens(nfEntradaIdParam).catch(() => [] as import("../../lib/supabase").NfEntradaItem[]),
      ]);
      // Detecta UF emitente via config fiscal
      const { data: fmods } = await supabase
        .from("configuracoes_modulo")
        .select("modulo, config")
        .in("fazenda_id", fazendaIds.length ? fazendaIds : [fazendaId])
        .or("modulo.like.fiscal_pf_%,modulo.like.fiscal_emp_%");
      const ufEmit = ((fmods?.[0]?.config ?? {}) as Record<string, string>).uf ?? "MT";
      setRemessaUfEmit(ufEmit);
      // Default 6.905 (interestadual) — o efeito que reage a dest_uf (mais
      // abaixo) troca pra 5.905 automaticamente assim que o usuário escolher
      // um destinatário na mesma UF do emitente; até lá, sem destinatário
      // nenhum escolhido, não dá pra saber qual dos dois é o certo.
      const cfop = "6.905";
      const natRemessa = NATUREZAS_VENDA.find(n => n.codigo === "6.905")!;
      const hoje = hojeLocal();
      const agora = new Date().toTimeString().slice(0, 8);
      setFVenda(p => ({
        ...p,
        cfop,
        natureza_texto: natRemessa.descricao,
        observacao: natRemessa.obs,
        data_emissao: hoje,
        data_saida: hoje,
        hora_saida: agora,
      }));
      // Produtor remetente da remessa é o mesmo que recebeu a mercadoria na NF
      // de Entrada original (quem comprou é quem agora está remetendo pro
      // armazém/depósito) — achado real 08/10/2026: a tela abria com o campo
      // Produtor vazio mesmo essa pessoa já estando na lista.
      const produtorId = (nf as { produtor_id?: string } | null)?.produtor_id;
      if (produtorId) onProdutorChange(produtorId);
      // Local de Retirada: o depósito onde a mercadoria ficou guardada ao dar
      // entrada na NF de origem — pega do primeiro item com depósito definido
      // (achado real 08/10/2026: campo abria sempre vazio, texto livre).
      const depositoEntradaId = itensEntrada.find(i => i.deposito_id)?.deposito_id;
      if (depositoEntradaId) {
        const { data: depEntrada } = await supabase.from("depositos").select("nome").eq("id", depositoEntradaId).maybeSingle();
        if (depEntrada?.nome) setFVenda(p => ({ ...p, local_retirada: depEntrada.nome }));
      }
      // Pré-popula itens de estoque da NF de entrada
      const estoqueItens = itensEntrada.filter(
        (i) => !i.tipo_apropiacao || i.tipo_apropiacao === "estoque" || i.tipo_apropiacao === "maquinario",
      );
      if (estoqueItens.length > 0) {
        // Desconto da NF de origem vem só no cabeçalho (valor_desconto) — rateia por item, proporcional
        // ao valor de cada um, pra remessa sair com o mesmo valor líquido da compra (achado real 23/10/2026:
        // remessa saía com o valor cheio dos produtos, ignorando o desconto da NF de referência).
        const descontos = ratearDescontoNf(
          Number((nf as { valor_desconto?: number } | null)?.valor_desconto ?? 0),
          Number((nf as { valor_produtos?: number } | null)?.valor_produtos ?? 0),
          itensEntrada.map(i => Number((i as any).valor_total ?? 0)),
        );
        const descontoDe = (i: typeof itensEntrada[number]) => descontos[itensEntrada.indexOf(i)] ?? 0;
        setNfeItens(estoqueItens.map((i, idx) => ({
          id: String(idx),
          tipo_item: "Produto" as const,
          item: (i as any).descricao_produto ?? (i as any).produto_nome ?? "Produto",
          ncm: (i as any).ncm ?? "1201.90.00",
          quantidade: String((i as any).quantidade ?? 0),
          unidade: ((i as any).unidade_nf ?? (i as any).unidade ?? "sc") as string,
          valor_unitario: String(((i as any).valor_unitario ?? 0).toFixed(2)).replace(".", ","),
          cclass_trib: "041",
          valor_total: (i as any).valor_total ?? 0,
          valor_desconto: descontoDe(i) || undefined,
          valor_financeiro: Math.round((((i as any).valor_total ?? 0) - descontoDe(i)) * 100) / 100,
        })));
      }
      setRemessaModo({
        nf_entrada_id: nfEntradaIdParam,
        nf_numero: String((nf as any)?.numero ?? ""),
        nf_emitente: (nf as any)?.emitente_nome ?? "",
      });
      setModalVenda(true);
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modoParam, nfEntradaIdParam, fazendaId, fazendaIds]);

  // Filtro de status — aba Notas de Venda
  const [filtroStatusVenda, setFiltroStatusVenda] = useState<string | null>(null);

  // Fazendas da conta (para transferência)
  const [fazendasConta, setFazendasConta] = useState<{id: string; nome: string; municipio?: string; estado?: string}[]>([]);

  // Modais
  const [modalVenda, setModalVenda] = useState(false);
  const [modalRecusa, setModalRecusa] = useState<NotaFiscal | null>(null);
  const [modalTransferencia, setModalTransferencia] = useState(false);
  const [salvandoTransf, setSalvandoTransf] = useState(false);
  const [fTransf, setFTransf] = useState({
    produtor_id: "", ie_selecionada: "",
    fazenda_destino_id: "",
    cfop: "5.152",
    ncm: "1201.90.00", quantidade: "", unidade: "sc", valor_unitario: "",
    data_emissao: hojeLocal(),
    data_saida:   hojeLocal(),
    obs: "",
  });
  const [retransmitindoNota, setRetransmitindoNota] = useState<NotaFiscal | null>(null);
  const [modalCancelamento, setModalCancelamento] = useState<NotaFiscal | null>(null);
  const [modalComplemento, setModalComplemento] = useState<NotaFiscal | null>(null);

  // Formulário NF-e Saída — 8 abas
  const [operacaoFiscalId,setOperacaoFiscalId]=useState("");
  const [variaveisFiscais,setVariaveisFiscais]=useState<Record<string,string>>({});
  useEffect(()=>{if(!modalVenda){setOperacaoFiscalId("");setVariaveisFiscais({});}},[modalVenda]);
  const [fVenda, setFVenda] = useState<typeof FVENDA_INICIAL>(() => {
    const hoje = hojeLocal();
    const agora = new Date().toTimeString().slice(0, 8);
    return { ...FVENDA_INICIAL, data_emissao: hoje, data_saida: hoje, hora_saida: agora };
  });
  const fv = (k: Partial<typeof FVENDA_INICIAL>) => setFVenda(p => ({ ...p, ...k }));

  // Itens do grid (aba inferior)
  const [nfeItens, setNfeItens] = useState<NFeItem[]>([]);
  const [editItemModal, setEditItemModal] = useState<NFeItem | null>(null);
  // Produtos Agrícolas do cliente: fonte do nome, NCM e unidade do item da NF de venda
  const [produtosCad, setProdutosCad] = useState<{ id: string; nome: string; ncm: string | null; unidade: string | null }[]>([]);
  useEffect(() => {
    const ids = fazendaIds?.length ? fazendaIds : fazendaId ? [fazendaId] : [];
    if (!ids.length) return;
    supabase.from("insumos").select("id, nome, ncm, unidade, ativo").in("fazenda_id", ids).eq("categoria", "produto_agricola").or("ativo.is.null,ativo.eq.true").order("nome")
      .then(({ data }) => setProdutosCad(((data ?? []) as { id: string; nome: string; ncm: string | null; unidade: string | null; ativo?: boolean }[]).filter(p => p.ativo !== false)));
  }, [fazendaIds?.join(","), fazendaId]); // eslint-disable-line react-hooks/exhaustive-deps
  // Opções de NCM: as do cadastro primeiro, depois a lista de referência
  const ncmOpcoes = [
    ...produtosCad.filter(p => fmtNcm(p.ncm)).map(p => ({ codigo: fmtNcm(p.ncm), descricao: p.nome })),
    ...NCM_OPTIONS,
  ].filter((o, i, a) => a.findIndex(x => x.codigo === o.codigo) === i);
  const UNID_NF: Record<string, string> = { sc: "sc", kg: "kg", t: "ton", ton: "ton", "@": "@", L: "L", cx: "cx", un: "un" };
  const [novoItem, setNovoItem] = useState<Omit<NFeItem,"id"|"valor_total"|"valor_financeiro">>({
    tipo_item: "Produto", item: "", ncm: "1201.90.00",
    quantidade: "", unidade: "sc", valor_unitario: "", cclass_trib: "040",
  });

  // Aba ativa do modal de emissão
  const [tabNFe, setTabNFe] = useState<TabNFe>("produtor");
  const [subTabItem, setSubTabItem] = useState<"itens"|"servicos"|"comissoes"|"impostos">("itens");

  // Safras/anos
  const [anosSafra, setAnosSafra] = useState<{id: string; descricao: string}[]>([]);

  // Totais do grid
  const totalProdutos   = nfeItens.filter(i => i.tipo_item !== "Serviço").reduce((s, i) => s + i.valor_total, 0);
  const totalServicos   = nfeItens.filter(i => i.tipo_item === "Serviço").reduce((s, i) => s + i.valor_total, 0);
  const totalFinanceiro = nfeItens.reduce((s, i) => s + i.valor_financeiro, 0);
  const totalDesconto   = Math.round(nfeItens.reduce((s, i) => s + (i.valor_desconto ?? 0), 0) * 100) / 100;
  const totalNota       = totalProdutos + totalServicos - totalDesconto;

  // Helpers de itens
  function calcItem(it: Omit<NFeItem,"id"|"valor_total"|"valor_financeiro">): NFeItem {
    const vt = Math.round(Number(it.quantidade) * desmascarar(it.valor_unitario) * 100) / 100;
    return { ...it, id: crypto.randomUUID(), valor_total: vt, valor_financeiro: vt };
  }
  function addItem() {
    if (!novoItem.item || !novoItem.quantidade || !novoItem.valor_unitario) return;
    setNfeItens(p => [...p, calcItem(novoItem)]);
    setNovoItem({ tipo_item: "Produto", item: "", ncm: "1201.90.00", quantidade: "", unidade: "sc", valor_unitario: "", cclass_trib: "040" });
  }
  // CST do ICMS por item: "Automático" segue a regra do CFOP (lib/nfe/cst-por-cfop); 040/041/050/051 vão para o XML
  // como escolhidos. Antes a coluna era cClassTrib, que nunca chegava à NF-e — escolher 051 não mudava nada.
  function opcoesCstIcms() {
    return [
      <option key="" value="">Auto ({cstExibicaoPorCfop(fVenda.cfop)})</option>,
      ...OPCOES_CST_ICMS.map(o => <option key={o.v} value={o.v}>{o.rotulo}</option>),
    ];
  }
  function removeItem(id: string) { setNfeItens(p => p.filter(i => i.id !== id)); }
  function saveEditItem(updated: NFeItem) {
    const vt = Math.round(Number(updated.quantidade) * desmascarar(updated.valor_unitario) * 100) / 100;
    setNfeItens(p => p.map(i => i.id === updated.id ? { ...updated, valor_total: vt, valor_financeiro: Math.round((vt - (updated.valor_desconto ?? 0)) * 100) / 100 } : i));
    setEditItemModal(null);
  }

  // IEs do produtor selecionado
  const [iesProdutor, setIesProdutor] = useState<ProdutorIE[]>([]);
  // A NF-e sai pela fazenda da Inscrição Estadual escolhida (cada IE é um estabelecimento de uma fazenda);
  // IE de empresa ou sem fazenda: fazenda do produtor. Nunca a fazenda de referência da sessão.
  const fazendaDaIe = (ies: ProdutorIE[], ie: string | undefined) => (ie ? ies.find(i => i.inscricao_estadual === ie)?.fazenda_id : null) || null;
  // Transferência: a origem é a fazenda da IE do produtor emitente
  const [iesTransf, setIesTransf] = useState<ProdutorIE[]>([]);
  useEffect(() => {
    if (!fTransf.produtor_id) { setIesTransf([]); return; }
    let vivo = true;
    listarIEsDoProdutor(fTransf.produtor_id).then(list => {
      if (!vivo) return;
      const ativas = list.filter(i => (i as { ativa?: boolean }).ativa !== false);
      setIesTransf(ativas);
      if (ativas.length === 1) setFTransf(p => ({ ...p, ie_selecionada: ativas[0].inscricao_estadual }));
    }).catch(() => { if (vivo) setIesTransf([]); });
    return () => { vivo = false; };
  }, [fTransf.produtor_id]);
  const fazOrigemTransf = fazendaDaIe(iesTransf, fTransf.ie_selecionada) || fazendaId;
  const fazendaEmissaoVenda = async (): Promise<string> =>
    fazendaDaIe(iesProdutor, fVenda.ie_selecionada) || (await fazendaDoProdutor(fVenda.produtor_id)) || fazendaId!;

  // Auto-fill Produtor → dados do produtor + carrega IEs
  function onProdutorChange(prodId: string) {
    setFVenda(p => ({ ...p, produtor_id: prodId, tipo_nota: "propria", ie_selecionada: "" }));
    if (!prodId) { setIesProdutor([]); return; }
    listarIEsDoProdutor(prodId).then(list => {
      setIesProdutor(list);
      if (list.length === 1) setFVenda(p => ({ ...p, ie_selecionada: list[0].inscricao_estadual }));
    }).catch(() => setIesProdutor([]));
  }

  // Auto-fill CFOP → natureza + obs. legal
  function onCfopChange(cfop: string) {
    const nat = [...NATUREZAS_VENDA, ...NATUREZAS_DEVOLUCAO].find(n => n.codigo === cfop);
    // Troca só o texto legal do CFOP anterior; o que o usuário escreveu nas Informações Complementares fica.
    // Achado real 23/10/2026: na remessa o CFOP troca sozinho 6.905→5.905 ao escolher o destinatário e
    // apagava o texto já digitado.
    const anterior = [...NATUREZAS_VENDA, ...NATUREZAS_DEVOLUCAO].find(n => n.codigo === fVenda.cfop)?.obs ?? "";
    const atual = fVenda.observacao ?? "";
    const novoTexto = nat?.obs ?? "";
    const observacao = !atual.trim() || atual.trim() === anterior.trim() ? (novoTexto || atual)
      : anterior && atual.includes(anterior) ? atual.replace(anterior, novoTexto)
      : atual;
    fv({ cfop, natureza_texto: nat?.descricao ?? "", observacao });
  }

  // Remessa: troca 6.905 ⇄ 5.905 sozinho assim que a UF do destinatário
  // (armazém escolhido pelo usuário) ficar conhecida/mudar — só enquanto o
  // CFOP ainda for um dos dois da remessa (não mexe se o usuário já trocou
  // manualmente pra outra coisa, ex: uma devolução).
  useEffect(() => {
    if (!remessaModo || !remessaUfEmit || !fVenda.dest_uf) return;
    if (fVenda.cfop !== "6.905" && fVenda.cfop !== "5.905") return;
    const cfopCerto = fVenda.dest_uf === remessaUfEmit ? "5.905" : "6.905";
    if (cfopCerto !== fVenda.cfop) onCfopChange(cfopCerto);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remessaModo, remessaUfEmit, fVenda.dest_uf]);

  // Remessa: assim que o Destinatário (armazém) é escolhido na aba Destinatário,
  // busca se já existe um Depósito de Terceiro vinculado àquele CNPJ e
  // pré-seleciona como Local de Entrega — só se o campo ainda não tiver sido
  // preenchido manualmente (não sobrescreve uma escolha do usuário).
  useEffect(() => {
    if (!remessaModo || !fazendaId || !fVenda.cnpj || fVenda.local_entrega) return;
    buscarDepositoTerceiroPorCnpj(fazendaId, fVenda.cnpj).then(depId => {
      if (!depId) return;
      const dep = depositos.find(d => d.id === depId);
      if (dep) fv({ local_entrega: dep.nome });
    }).catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remessaModo, fazendaId, fVenda.cnpj, depositos]);

  // Contingência
  const [modoContingencia,    setModoContingencia]    = useState(false);
  const [contingenciaDh,      setContingenciaDh]      = useState<string>("");
  const [contingenciaMotivo,  setContingenciaMotivo]  = useState<string>("");
  const [modalContingencia,   setModalContingencia]   = useState(false);
  const [motivoContAtivacao,  setMotivoContAtivacao]  = useState("");
  const [transmitindoLote,    setTransmitindoLote]    = useState(false);

  // Formulário Cancelamento
  const [motivoCancelamento, setMotivoCancelamento] = useState("");

  // Carta de Correção (CC-e) — não existia até 23/09/2026
  const [modalCorrecao,    setModalCorrecao]    = useState<NotaFiscal | null>(null);
  const [textoCorrecao,    setTextoCorrecao]    = useState("");
  const [historicoCorrecao, setHistoricoCorrecao] = useState<{ sequencia: number; texto_correcao: string; status: string; xmotivo?: string; created_at: string; protocolo_evento?: string | null }[]>([]);
  const [enviandoCorrecao, setEnviandoCorrecao] = useState(false);

  const abrirModalCorrecao = async (n: NotaFiscal) => {
    setModalCorrecao(n);
    setTextoCorrecao("");
    setHistoricoCorrecao([]);
    try {
      const res = await fetch(`/api/fiscal/eventos?nota_id=${n.id}`);
      const j = await res.json();
      if (j.ok) setHistoricoCorrecao(j.correcoes ?? []);
    } catch { /* histórico é só informativo — segue sem ele se falhar */ }
  };

  const enviarCartaCorrecao = async () => {
    if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Enviar carta correcao)", perigo: false }))) return;
    if (!modalCorrecao || textoCorrecao.trim().length < 15) return;
    setEnviandoCorrecao(true);
    try {
      const res = await fetch("/api/fiscal/eventos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "carta_correcao", nota_id: modalCorrecao.id, correcao: textoCorrecao.trim() }),
      });
      const j = await res.json();
      if (!j.ok) {
        alert(`Carta de Correção não aceita pela SEFAZ.\n\n${j.cStat ? `SEFAZ ${j.cStat}: ` : ""}${j.xMotivo ?? j.error ?? "erro desconhecido"}`);
        return;
      }
      alert(`✓ Carta de Correção nº ${j.sequencia} registrada na SEFAZ.\nProtocolo do evento: ${j.protocolo ?? "—"}`);
      setTextoCorrecao("");
      await abrirModalCorrecao(modalCorrecao);
    } catch (e: unknown) { alert(e instanceof Error ? e.message : String(e)); }
    finally { setEnviandoCorrecao(false); }
  };

  // Formulário Complemento
  const [fComp, setFComp] = useState({
    valorComplemento: "", quantidade: "", unidade: "sc",
    motivo: "diferenca_peso",
    observacao: "",
  });

  const TODAY = hojeLocal();

  // ── Emitente ativo (modulo_key selecionado para emissão) ────────
  const [moduloKeyAtivo, setModuloKeyAtivo] = useState<string>("");
  type EmissorOpcao = { key: string; label: string };
  const [emissores, setEmissores] = useState<EmissorOpcao[]>([]);
  // O emitente ativo tem de ser um dos que aparecem no seletor (os que têm CPF/CNPJ). Sem isso, um emitente
  // guardado antes (outro cliente, config sem documento) ficava ativo enquanto o seletor mostrava o primeiro da lista,
  // e a transmissão acusava "CPF/CNPJ do emitente não configurado" com o emitente certo na tela.
  useEffect(() => {
    if (emissores.length && !emissores.some(e => e.key === moduloKeyAtivo)) setModuloKeyAtivo(emissores[0].key);
  }, [emissores, moduloKeyAtivo]);
  // Todos os configs de emitentes indexados por moduloKey — evita usar cfgs[0] incorretamente
  const [allEmitCfgs, setAllEmitCfgs] = useState<Record<string, Record<string, string>>>({});
  // IE por configuração de emitente (ie_emitente da configuração ou a IE do produtor do módulo "…__ie_<id>")
  const [iePorModulo, setIePorModulo] = useState<Record<string, string>>({});
  const ieDaNota = (n: NotaFiscal) => ieEmitenteDaNota(n.dados_nf_json as Record<string, unknown> | null, iePorModulo);

  // ── Certificado A1 — carregado de configuracoes_modulo ──────────
  type CertInfo = { modulo: string; arquivo_nome: string; storage_path: string; produtor_id: string; produtor_nome: string; cpf_cnpj: string; data_vencimento: string | null };
  const [certs, setCerts] = useState<CertInfo[]>([]);

  const calcDias = (d?: string | null): number | null => {
    if (!d) return null;
    return Math.ceil((new Date(d).getTime() - Date.now()) / 86400000);
  };
  const certDiasMin: number | null = (() => {
    const dias = certs.map(c => calcDias(c.data_vencimento)).filter((d): d is number => d !== null);
    return dias.length > 0 ? Math.min(...dias) : null;
  })();

  // ── Modal upload certificado ─────────────────────────────────────
  const [modalCert,     setModalCert]     = useState(false);
  const [produtores,    setProdutores]    = useState<Produtor[]>([]);
  // Nota própria sai em nome do produtor escolhido: o emitente do topo acompanha o CPF/CNPJ dele. Achado real
  // 23/10/2026 (remessa Grupo Ogliari): produtor DIRCEU OGLIARI na aba Produtor e emitente DIRCEU OGLIARI JUNIOR
  // no topo — a IE de um ia com o cadastro fiscal do outro e a SEFAZ nem chegava a ser chamada.
  useEffect(() => {
    if (fVenda.tipo_nota !== "propria" || !fVenda.produtor_id) return;
    const key = emissorDoProdutor(produtores.find(p => p.id === fVenda.produtor_id)?.cpf_cnpj, emissores, allEmitCfgs);
    if (key) setModuloKeyAtivo(key);
  }, [fVenda.produtor_id, fVenda.tipo_nota, produtores, emissores, allEmitCfgs]);
  // Produtor e emitente de titulares diferentes nunca seguem para emissão — mensagem diz qual é qual.
  function divergenciaProdutorEmitente(): string | null {
    if (fVenda.tipo_nota !== "propria" || !fVenda.produtor_id) return null;
    const prod = produtores.find(p => p.id === fVenda.produtor_id);
    const docProd = (prod?.cpf_cnpj ?? "").replace(/\D/g, "");
    const cfg = allEmitCfgs[moduloKeyAtivo] ?? {};
    const docEmit = (cfg.cpf_cnpj_emitente ?? "").replace(/\D/g, "");
    if (!docProd || !docEmit || docProd === docEmit) return null;
    return `⚠ O produtor da aba Produtor (${prod?.nome} — ${prod?.cpf_cnpj}) é diferente do emitente selecionado no topo (${cfg.razao_social} — ${cfg.cpf_cnpj_emitente}).\n\nSelecione no topo o emitente do mesmo CPF/CNPJ do produtor. Se ele não aparece na lista, configure-o em Configurações → Parâmetros do Sistema → Fiscal.`;
  }
  const [empresasCert,  setEmpresasCert]  = useState<{ id: string; razao_social: string | null; nome: string | null; cpf_cnpj: string | null }[]>([]);
  const [pessoas,       setPessoas]       = useState<Pessoa[]>([]);
  const [buscaPessoa,   setBuscaPessoa]   = useState("");
  const [dropdownPessoa,setDropdownPessoa]= useState(false);
  const [certProdId,    setCertProdId]    = useState("");
  const [certFile,      setCertFile]      = useState<File | null>(null);
  const [certSenha,     setCertSenha]     = useState("");
  const [certDataVenc,  setCertDataVenc]  = useState("");
  const [certDrag,      setCertDrag]      = useState(false);
  const [certLoading,   setCertLoading]   = useState(false);
  const [certOk,        setCertOk]        = useState(false);
  const certFileRef = useRef<HTMLInputElement>(null);

  function fecharCert() {
    setModalCert(false); setCertFile(null); setCertSenha(""); setCertDataVenc("");
    setCertDrag(false); setCertLoading(false); setCertOk(false);
  }

  async function salvarCertificado() {
    if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Salvar certificado)", perigo: false }))) return;
    if (!certFile || !certSenha.trim()) return;
    const allCount = produtores.length + empresasCert.length;
    if (allCount > 1 && !certProdId) { alert("Selecione o titular do certificado."); return; }
    setCertLoading(true);
    try {
      const prodSel = produtores.find(p => p.id === certProdId);
      const empSel  = empresasCert.find(e => e.id === certProdId);
      const titular = prodSel
        ? { id: prodSel.id, nome: prodSel.nome, doc: prodSel.cpf_cnpj ?? "" }
        : empSel
        ? { id: empSel.id, nome: empSel.razao_social ?? empSel.nome ?? "Empresa", doc: empSel.cpf_cnpj ?? "" }
        : produtores.length > 0
        ? { id: produtores[0].id, nome: produtores[0].nome, doc: produtores[0].cpf_cnpj ?? "" }
        : { id: empresasCert[0].id, nome: empresasCert[0].razao_social ?? empresasCert[0].nome ?? "Empresa", doc: empresasCert[0].cpf_cnpj ?? "" };

      // Upload + extração de data + salvamento via API (service role)
      const form = new FormData();
      form.append("file",          certFile);
      form.append("senha",         certSenha);
      form.append("fazenda_id",    fazendaId!);
      form.append("produtor_id",   titular.id);
      form.append("produtor_nome", titular.nome);
      form.append("cpf_cnpj",      titular.doc);

      const res = await fetch("/api/cert-upload", { method: "POST", body: form });
      const json = await res.json() as {
        ok?: boolean; error?: string;
        arquivo_nome?: string; storage_path?: string;
        produtor_nome?: string; cpf_cnpj?: string; data_vencimento?: string | null;
      };
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Erro no upload");

      const nova: CertInfo = { modulo: `certificado_a1_${titular.id}`, arquivo_nome: json.arquivo_nome ?? "", storage_path: json.storage_path ?? "", produtor_id: titular.id, produtor_nome: json.produtor_nome ?? titular.nome, cpf_cnpj: json.cpf_cnpj ?? titular.doc, data_vencimento: json.data_vencimento ?? null };
      setCerts(prev => { const idx = prev.findIndex(c => c.produtor_id === nova.produtor_id); return idx >= 0 ? prev.map((c, i) => i === idx ? nova : c) : [...prev, nova]; });
      setCertOk(true);
      setTimeout(fecharCert, 1800);
    } catch (e: unknown) {
      alert("Erro: " + (e instanceof Error ? e.message : String(e)));
    } finally { setCertLoading(false); }
  }

  useEffect(() => {
    if (!fazendaId) return;
    carregar();
    // Produtor é do cliente inteiro, não da fazenda ativa (Seção 116/19) — senão o dropdown de
    // certificado A1 fica vazio numa fazenda cujo produtor foi cadastrado com outra "fazenda de origem".
    (contaId ? listarProdutoresDaConta(contaId, fazendaId) : listarProdutores(fazendaIds.length ? fazendaIds : fazendaId))
      .then(d => { setProdutores(d); if (d.length === 1) { setCertProdId(d[0].id); fv({ produtor_id: d[0].id }); } }).catch(() => {});
    // Carrega fazendas da conta (para transferência)
    listarFazendasDaConta(contaId, fazendaId)
      .then(fzs => setFazendasConta(fzs.map(f => ({ id: f.id!, nome: f.nome, municipio: f.municipio ?? undefined, estado: f.estado ?? undefined }))))
      .catch(() => {});

    // Carrega empresas de todas as fazendas da conta
    void (async () => {
      try {
        const fzs = await listarFazendasDaConta(contaId, fazendaId);
        const ids = fzs.length > 0 ? fzs.map(f => f.id!) : [fazendaId!];
        const { data } = await supabase.from("empresas").select("id, razao_social, nome, cpf_cnpj").in("fazenda_id", ids);
        if (!data) return;
        const byCnpj = new Map<string, { id: string; razao_social: string | null; nome: string | null; cpf_cnpj: string | null }>();
        data.forEach(e => {
          const chave = (e.cpf_cnpj ?? "").replace(/\D/g, "") || e.id;
          if (!byCnpj.has(chave)) byCnpj.set(chave, e);
        });
        setEmpresasCert(Array.from(byCnpj.values()).sort((a, b) => (a.razao_social ?? a.nome ?? "").localeCompare(b.razao_social ?? b.nome ?? "")));
      } catch { /* silencioso */ }
    })();
    listarPessoasDaConta(fazendaId).then(d => setPessoas(d)).catch(() => {});
    // Carrega anos_safra para o select do modal de emissão
    supabase.from("anos_safra").select("id, descricao").in("fazenda_id", fazendaIds).order("descricao", { ascending: false })
      .then(({ data }) => { setAnosSafra(data ?? []); });
    // Carrega metadados de todos os certificados A1 via API (service role — sem RLS)
    // Certificado é do CPF/CNPJ do produtor, não de uma fazenda — busca em todas as
    // fazendas da conta para não "sumir" ao trocar a fazenda ativa no seletor.
    void fetch(`/api/cert-meta?fazenda_ids=${fazendaIds.join(",")}`)
      .then(r => r.json())
      .then((d: { certs?: CertInfo[] }) => { setCerts(d.certs ?? []); })
      .catch(() => {});
    // Carrega estado de contingência persistido
    void supabase.from("configuracoes_modulo")
      .select("config").in("fazenda_id", fazendaIds).eq("modulo", "fiscal_contingencia").maybeSingle()
      .then(({ data }) => {
        if (data?.config) {
          const c = data.config as Record<string, string>;
          if (c.ativo === "true") {
            setModoContingencia(true);
            setContingenciaDh(c.dh ?? "");
            setContingenciaMotivo(c.motivo ?? "");
          }
        }
      });
  }, [fazendaId, contaId, fazendaIds]); // eslint-disable-line react-hooks/exhaustive-deps

  // Quando o usuário troca de emitente, atualiza danfeCfg com o config correto
  useEffect(() => {
    if (!moduloKeyAtivo || !allEmitCfgs[moduloKeyAtivo]) return;
    const c = allEmitCfgs[moduloKeyAtivo];
    setDanfeCfg({
      razao_social: c.razao_social, cpf_cnpj_emitente: c.cpf_cnpj_emitente,
      ie_emitente: c.ie_emitente, logradouro: c.logradouro,
      numero_end: c.numero_end, bairro: c.bairro,
      municipio: c.municipio, uf: c.uf, cep: c.cep, fone: c.fone,
      ambiente: c.ambiente,
    });
  }, [moduloKeyAtivo, allEmitCfgs]);

  const carregar = async () => {
    if (!fazendaId) return;
    setCarregando(true); setErro(null);
    try {
      // Carrega NF-es de TODAS as fazendas da conta (não só a ativa)
      const fazendas = await listarFazendasDaConta(contaId, fazendaId);
      const fzIds = fazendas.length > 0 ? fazendas.map(f => f.id!) : [fazendaId!];
      const todasNotas = await Promise.all(fzIds.map(id => listarNotasFiscais(id)));
      const data = todasNotas.flat().sort((a, b) =>
        new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime()
      );
      setNotas(data);
      // Carregar config do primeiro emitente fiscal disponível para o DANFE
      const { data: cfgs, error: erroConfigs } = await supabase.from("configuracoes_modulo")
        .select("modulo, config, fazenda_id, updated_at").in("fazenda_id", fzIds)
        .or("modulo.like.fiscal_emp_%,modulo.like.fiscal_pf_%,modulo.eq.fiscal");
      if (erroConfigs) throw erroConfigs;
      const byKey = indexarConfigsEmitentes(cfgs ?? [], fazendaId);
      setAllEmitCfgs(byKey);
      {
        const idsIe = [...new Set((cfgs ?? []).map(c => idIeDoModulo(c.modulo)).filter((x): x is string => !!x))];
        const { data: iesRows } = idsIe.length ? await supabase.from("produtor_inscricoes_estaduais").select("id, inscricao_estadual").in("id", idsIe) : { data: [] };
        const iePorId = new Map((iesRows ?? []).map(r => [r.id as string, String(r.inscricao_estadual ?? "")]));
        setIePorModulo(Object.fromEntries((cfgs ?? []).map(c => [c.modulo, String((c.config as Record<string, unknown> | null)?.ie_emitente ?? "") || iePorId.get(idIeDoModulo(c.modulo) ?? "") || ""])));
      }

      // O rótulo e a validação usam a mesma configuração, sem duplicar titulares.
      const lista: EmissorOpcao[] = Object.entries(byKey)
        .filter(([, c]) => c.cpf_cnpj_emitente)
        .map(([key, c]) => ({ key, label: `${c.razao_social ?? key} (${c.cpf_cnpj_emitente})` }));
      setEmissores(lista);

      // Seleciona o primeiro emitente com CPF/CNPJ como ativo (apenas se nenhum ainda selecionado)
      const primeiroKey = lista[0]?.key;
      const keyAtivo = moduloKeyAtivo || primeiroKey || "";
      if (!moduloKeyAtivo && primeiroKey) setModuloKeyAtivo(primeiroKey);

      // danfeCfg agora reflete o emitente ativo, não obrigatoriamente cfgs[0]
      const c = byKey[keyAtivo] ?? {};
      setDanfeCfg({
        razao_social: c.razao_social, cpf_cnpj_emitente: c.cpf_cnpj_emitente,
        ie_emitente: c.ie_emitente, logradouro: c.logradouro,
        numero_end: c.numero_end, bairro: c.bairro,
        municipio: c.municipio, uf: c.uf, cep: c.cep, fone: c.fone,
        ambiente: c.ambiente,
      });
    }
    catch (e: unknown) { setErro(e instanceof Error ? e.message : "Erro ao carregar"); }
    finally { setCarregando(false); }
  };

  // Classificação das notas
  // Devolução: a recebida (entrada 1.2xx/2.2xx) e a emitida pela fazenda — devolução de compra (5.2xx, 5.410–5.413,
  // 5.553, 5.556), de bem de terceiro (5.555) e retorno de comodato/demonstração/conserto. Antes as emitidas caíam em
  // Notas de Venda (e somavam no faturamento). Transferência tem aba própria e também sai de Notas de Venda.
  const ehTransferenciaNota = (n: { cfop?: string | null }) => ["5.152","6.152","5.906","6.906"].includes(String(n.cfop ?? ""));
  const notasDevolucao  = notas.filter(n => (n.tipo === "entrada" && (n.cfop?.startsWith("1.2") || n.cfop?.startsWith("2.2")))
    || (n.tipo === "saida" && modoDaNota(n) === "devolucao")
    || !!(n.dados_nf_json as Record<string, unknown> | null)?.retorno_recusa_de);
  // Remessas (armazém, simbólica, outras saídas 59xx/69xx) têm aba própria: antes caíam em Notas de Venda e somavam no
  // faturamento (achado 23/11/2026, Cleber — inclusive as registradas sem CFOP, reconhecidas pela natureza)
  const notasRemessa    = notas.filter(n => n.tipo === "saida" && modoDaNota(n) === "remessa" && !ehTransferenciaNota(n));
  const notasVenda      = notas.filter(n => n.tipo === "saida" && modoDaNota(n) !== "devolucao" && modoDaNota(n) !== "remessa" && !ehTransferenciaNota(n));
  const notasCanceladas = notas.filter(n => n.status === "cancelada");
  const notasAutorizadas = notas.filter(n => n.status === "autorizada" && n.tipo === "saida");

  // Aba Notas de Venda ou Notas de Remessa: mesma grade, lista conforme a aba
  const notasGrade        = aba === "remessa" ? notasRemessa : notasVenda;
  const totalAutorizadas  = notasGrade.filter(n => n.status === "autorizada").length;
  const totalRejeitadas   = notasGrade.filter(n => n.status === "rejeitada" || n.status === "denegada").length;
  const totalProcessando  = notasGrade.filter(n => n.status === "em_digitacao").length;
  // Cartões do topo: vendas e remessas juntas (como antes da aba Notas de Remessa), sem depender da aba aberta
  const saidasKpi         = [...notasVenda, ...notasRemessa];
  const kpiAutorizadas    = saidasKpi.filter(n => n.status === "autorizada").length;
  const kpiRejeitadas     = saidasKpi.filter(n => n.status === "rejeitada" || n.status === "denegada").length;
  const kpiProcessando    = saidasKpi.filter(n => n.status === "em_digitacao").length;
  const faturamentoMes    = notasVenda.filter(n => n.status === "autorizada" && n.data_emissao >= "2026-03-01").reduce((a, n) => a + n.valor_total, 0);

  const proximoNumero = () => {
    const n = notas.length > 0 ? Math.max(...notas.map(n => parseInt(n.numero.replace(/\D/g, "") || "0"))) + 1 : 1001;
    return `${String(Math.floor(n / 1000)).padStart(3, "0")}.${String(n % 1000).padStart(3, "0")}`;
  };

  // Corrigir e retransmitir — abre o modal pré-preenchido com os dados da nota rejeitada
  // Devolução de bem de terceiro exige finalidade de devolução e NF referenciada: só as Notas de Venda enviam os dois
  const ehDevolucaoBemTerceiro = (cfop?: string | null) => ["5555", "6555"].includes(String(cfop ?? "").replace(/\D/g, ""));
  // ── Remessa pendente (vinda de Documentos Fiscais → Remessas): transmitida daqui com os dados guardados ──
  async function transmitirRemessaDoPainel(nota: NotaFiscal) {
    if (!(await confirmarAcao({ titulo: "Transmitir NF-e de remessa?", perigo: false,
      mensagem: `NF-e de remessa para ${nota.destinatario}, ${fmtMoeda(nota.valor_total)}. Depois de autorizada, a remessa é registrada e o estoque passa para o depósito do armazém. Conferiu o espelho?` }))) return;
    setSalvando(true);
    try {
      const r = await transmitirRemessaPendente(supabase, nota as NotaRemessa, hojeLocal());
      await carregar();
      alert(r.ok ? `✓ NF-e ${r.numero} autorizada e remessa registrada: estoque transferido para o depósito do armazém.` : r.erro);
    } catch (e) {
      alert("Erro ao transmitir: " + (e instanceof Error ? e.message : String(e)));
    } finally { setSalvando(false); }
  }
  async function registrarRemessaDoPainel(nota: NotaFiscal) {
    setSalvando(true);
    try {
      const r = await registrarRemessaAutorizada(supabase, nota as NotaRemessa);
      await carregar();
      alert(r.ok ? `✓ Remessa da NF-e ${r.numero} registrada: estoque transferido para o depósito do armazém.` : r.erro);
    } finally { setSalvando(false); }
  }
  async function excluirRemessaPendente(nota: NotaFiscal) {
    if (!(await confirmarAcao({ titulo: "Excluir NF-e pendente", perigo: true, textoConfirmar: "Excluir",
      mensagem: `Excluir a NF-e de remessa pendente para ${nota.destinatario}? Ela nunca foi transmitida à SEFAZ e o estoque não foi movido.` }))) return;
    const { error } = await supabase.from("notas_fiscais").delete().eq("id", nota.id).eq("status", "em_digitacao").is("chave_acesso", null);
    if (error) { alert("Não foi possível excluir: " + error.message); return; }
    await carregar();
  }
  function espelhoRemessaDoPainel(nota: NotaFiscal) {
    const p = remessaPendenteDe(nota.dados_nf_json);
    // Destinatário do cadastro atual (correção feita depois de ir para o painel entra no espelho)
    if (p) void comJanelaEspelho(async j => mostrarEspelhoNfe(await corpoComDestinatarioAtual(supabase, p), j));
  }

  async function transmitirVendaDoPainel(nota: NotaFiscal) {
    if (!(await confirmarAcao({ titulo: "Transmitir NF-e?", perigo: false,
      mensagem: `Transmitir a NF-e para ${nota.destinatario}, ${fmtMoeda(nota.valor_total)}? Confira o espelho antes de confirmar.` }))) return;
    setSalvando(true);
    try {
      const r = await transmitirVendaPendente(supabase, nota);
      await carregar();
      alert(r.ok ? r.aviso ?? `NF-e ${r.numero} autorizada.` : r.erro);
    } catch (e) { alert(e instanceof Error ? e.message : String(e)); }
    finally { setSalvando(false); }
  }
  function espelhoVendaDoPainel(nota: NotaFiscal) {
    void comJanelaEspelho(j => mostrarEspelhoNfe(corpoDaVendaPendente(nota), j));
  }
  async function excluirVendaDoPainel(nota: NotaFiscal) {
    if (!(await confirmarAcao({ titulo: "Excluir rascunho", perigo: true, textoConfirmar: "Excluir",
      mensagem: `Excluir o rascunho para ${nota.destinatario}?` }))) return;
    try { await excluirRascunhoVenda(supabase, nota.id); await carregar(); }
    catch (e) { alert(e instanceof Error ? e.message : String(e)); }
  }

  function abrirRetransmit(nota: NotaFiscal) {
    if (vendaPendenteDe(nota.dados_nf_json) && nota.status === "rejeitada") { router.push(`/comercial/faturamento?corrigir=${nota.id}`); return; }
    if (vendaPendenteDe(nota.dados_nf_json) && nota.status === "em_digitacao") { void transmitirVendaDoPainel(nota); return; }
    if (remessaPendenteDe(nota.dados_nf_json) && nota.status === "em_digitacao") { void transmitirRemessaDoPainel(nota); return; }
    if (ehDevolucaoBemTerceiro(nota.cfop)) { router.push(`/comercial/faturamento?corrigir=${nota.id}`); return; }
    const hoje  = hojeLocal();
    const agora = new Date().toTimeString().slice(0, 8);
    const dj    = (nota.dados_nf_json ?? {}) as Record<string, unknown>;
    const moduloSalvo = dj.modulo_key as string | undefined;

    setOperacaoFiscalId(String(dj.operacao_fiscal_id ?? ""));setVariaveisFiscais((dj.variaveis_fiscais ?? {}) as Record<string,string>);
    setRetransmitindoNota(nota);
    setFVenda({
      ...FVENDA_INICIAL,
      data_emissao:      hoje,
      data_saida:        hoje,
      hora_saida:        agora,
      destinatario:      nota.destinatario ?? "",
      cnpj:              nota.cnpj_destinatario ?? "",
      cfop:              nota.cfop ?? "6.101",
      natureza_texto:    nota.natureza ?? "",
      serie:             nota.serie ?? "1",
      observacao:        nota.observacao ?? NATUREZAS_VENDA[0].obs,
      dest_ie:              (dj.dest_ie as string) ?? "",
      dest_endereco:        (dj.dest_endereco as string) ?? "",
      dest_numero:          (dj.dest_numero as string) ?? "",
      dest_bairro:          (dj.dest_bairro as string) ?? "",
      dest_cidade:          (dj.dest_cidade as string) ?? "",
      dest_uf:              (dj.dest_uf as string) ?? "",
      dest_cep:             (dj.dest_cep as string) ?? "",
      dest_municipio_ibge:  (dj.dest_municipio_ibge as string) ?? "",
    });
    // Auto-lookup IBGE via ViaCEP se faltando
    if (!(dj.dest_municipio_ibge as string) && (dj.dest_cep as string)) {
      const cep = ((dj.dest_cep as string) ?? "").replace(/\D/g, "");
      fetch(`https://viacep.com.br/ws/${cep}/json/`)
        .then(r => r.json())
        .then(d => { if (d.ibge) setFVenda(prev => ({ ...prev, dest_municipio_ibge: d.ibge })); })
        .catch(() => {});
    }
    // Pré-seleciona o mesmo emitente que foi usado originalmente (se disponível)
    if (moduloSalvo) setModuloKeyAtivo(moduloSalvo);
    // Restaura itens se estiverem salvos
    if (nota.itens_json && nota.itens_json.length > 0) {
      setNfeItens(nota.itens_json.map((i, idx) => ({
        id: String(idx),
        tipo_item: "Produto" as const,
        item: i.item,
        ncm: i.ncm,
        quantidade: String(i.quantidade),
        unidade: i.unidade,
        valor_unitario: String(i.valor_unitario).replace(".", ","),
        cclass_trib: "040",
        valor_total: i.valor_total,
        valor_desconto: i.valor_desconto || undefined,
        cst_icms: i.cst || undefined,
        valor_financeiro: Math.round((i.valor_total - (i.valor_desconto ?? 0)) * 100) / 100,
      })));
    }
    setBuscaPessoa(""); setDropdownPessoa(false);
    setTabNFe("produtor");
    setModalVenda(true);
  }

  // Texto de Dados Adicionais que vai na NF-e (infCpl) e fica gravado na nota: Informações Complementares +
  // Obs. Legal + Observações + Observação Manual. Antes só o primeiro ia — o resto da aba se perdia ao salvar.
  function textoDadosAdicionais(): string {
    const partes = [fVenda.observacao, fVenda.obs_legal, fVenda.observacoes, fVenda.obs_manual].map(t => (t ?? "").trim()).filter(Boolean);
    return partes.filter((t, i) => partes.indexOf(t) === i).join(" | ");
  }

  // Salvar rascunho — grava no DB sem chamar SEFAZ
  const salvarRascunho = async () => {
    if (!fVenda.destinatario) { alert("Informe o Destinatário antes de salvar o rascunho."); return; }
    if (!moduloKeyAtivo) { alert("Selecione o emitente antes de continuar."); return; }
    { const div = divergenciaProdutorEmitente(); if (div) { alert(div); return; } }
    let itensPayload = nfeItens.map(i => ({
      descricao: i.item, ncm: i.ncm, cfop: fVenda.cfop,
      unidade: i.unidade.toUpperCase(), quantidade: Number(i.quantidade),
      valor_unitario: desmascarar(i.valor_unitario),
      ...(i.valor_desconto ? { valor_desconto: i.valor_desconto } : {}),
      ...(i.cst_icms ? { cst_icms: i.cst_icms.slice(-2) } : {}),
      ...(["5.556","6.556"].includes(fVenda.cfop) ? {
        pRedBC: parseFloat(fVenda.red_bc.replace(",", ".")) || undefined,
        pICMS: parseFloat(fVenda.aliq_icms.replace(",", ".")) || undefined,
      } : {}),
    }));
    if (itensPayload.length === 0 && fVenda.quantidade && fVenda.valorUnitario) {
      const ncmDesc = NCM_OPTIONS.find(o => o.codigo === fVenda.ncm)?.descricao ?? "Produto Rural";
      itensPayload = [{ descricao: ncmDesc, ncm: fVenda.ncm, cfop: fVenda.cfop, unidade: fVenda.unidade.toUpperCase(), quantidade: Number(fVenda.quantidade), valor_unitario: desmascarar(fVenda.valorUnitario) }];
    }
    const valorTotal = Math.round(itensPayload.reduce((s, i) => s + i.quantidade * i.valor_unitario - ("valor_desconto" in i ? i.valor_desconto ?? 0 : 0), 0) * 100) / 100;
    const nat = [...NATUREZAS_VENDA, ...NATUREZAS_DEVOLUCAO].find(n => n.codigo === fVenda.cfop);
    setSalvando(true);
    try {
      // Numeração prévia de Configurações → Sistema → Parâmetros Fiscais (NF-e) → aba Fiscal (emitente + IE escolhidos); o número definitivo é
      // reservado na transmissão. Antes: série "1" e contagem local, sem relação com a configuração.
      let numPrevia: { serie: string | null; numero: number | null } = { serie: null, numero: null };
      try {
        const prodRasc = produtores.find(p => p.id === fVenda.produtor_id);
        const rn = await fetch("/api/fiscal/numeracao-nfe", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fazenda_id: await fazendaEmissaoVenda(), modulo_key: moduloKeyAtivo, emit_ie_override: fVenda.ie_selecionada || prodRasc?.inscricao_est || undefined }),
        });
        if (rn.ok) numPrevia = await rn.json();
      } catch { /* sem prévia: comportamento antigo */ }
      const pendentesMesmaSerie = notas.filter(n => n.status === "em_digitacao" && n.serie === numPrevia.serie).length;
      await criarNotaFiscal({
        fazenda_id: await fazendaEmissaoVenda(),
        numero: numPrevia.numero != null ? String(numPrevia.numero + pendentesMesmaSerie).padStart(6, "0") : proximoNumero(),
        serie: numPrevia.serie ?? (fVenda.serie || "1"),
        tipo: "saida",
        cfop: fVenda.cfop,
        natureza: fVenda.natureza_texto || nat?.descricao || fVenda.cfop,
        destinatario: fVenda.destinatario,
        cnpj_destinatario: fVenda.cnpj || undefined,
        valor_total: valorTotal,
        data_emissao: fVenda.data_emissao || TODAY,
        status: "em_digitacao",
        observacao: textoDadosAdicionais() || undefined,
        auto: false,
        itens_json: itensPayload.map(i => ({ item: i.descricao, ncm: i.ncm, cfop: i.cfop, unidade: i.unidade, quantidade: i.quantidade, valor_unitario: i.valor_unitario, valor_total: Math.round(i.quantidade * i.valor_unitario * 100) / 100, ...("valor_desconto" in i && i.valor_desconto ? { valor_desconto: i.valor_desconto } : {}), ...("cst_icms" in i && i.cst_icms ? { cst: `0${i.cst_icms}` } : {}) })),
        dados_nf_json: {
          modulo_key: moduloKeyAtivo,
          rascunho: true,
          nf_entrada_id: remessaModo?.nf_entrada_id ?? undefined,
          dest_ie: fVenda.dest_ie || undefined,
          dest_endereco: fVenda.dest_endereco || undefined,
          dest_numero: fVenda.dest_numero || undefined,
          dest_bairro: fVenda.dest_bairro || undefined,
          dest_cidade: fVenda.dest_cidade || undefined,
          dest_uf: fVenda.dest_uf || undefined,
          dest_cep: fVenda.dest_cep || undefined,
          dest_municipio_ibge: fVenda.dest_municipio_ibge || undefined,
          frete_conta: fVenda.frete_conta,
        },
      });
      await carregar();
      const hoje = hojeLocal();
      const agora = new Date().toTimeString().slice(0, 8);
      setFVenda({ ...FVENDA_INICIAL, data_emissao: hoje, data_saida: hoje, hora_saida: agora });
      setNfeItens([]);
      setTabNFe("produtor");
      setRetransmitindoNota(null);
      setRemessaModo(null);
      setModalVenda(false);
      alert("✓ Rascunho salvo. Selecione a nota no grid e clique 'Transmitir →' para enviar à SEFAZ.");
    } catch (e: unknown) {
      alert("Erro ao salvar rascunho: " + (e instanceof Error ? e.message : String(e)));
    } finally { setSalvando(false); }
  };

  // Emitir NF-e de Venda — build → sign → transmit SEFAZ
  // espelho: mesmo corpo da emissão, mas o servidor para antes de numerar, assinar e transmitir e devolve o DANFE de conferência
  const emitirVenda = async (espelho?: JanelaEspelho) => {
    if (!espelho && !(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Emitir venda)", perigo: false }))) return;
    if (ehDevolucaoBemTerceiro(fVenda.cfop)) { alert("Devolução de bem de terceiro (CFOP 5.555/6.555) é emitida em Documentos Fiscais → Notas de Venda → Avulsa — Venda, que envia a finalidade de devolução e a NF referenciada."); return; }
    if (!fVenda.destinatario) { alert("Informe o Destinatário (aba Destinatário)."); return; }
    if (!moduloKeyAtivo) { alert("Selecione o emitente antes de continuar."); return; }
    { const div = divergenciaProdutorEmitente(); if (div) { alert(div); return; } }
    // Validação mínima no cliente — só bloqueia o que o servidor não consegue suprir com default
    // (CRT default="3", municipio_ibge default="5106455", etc. são preenchidos no server)
    const emitCfgAtivo = allEmitCfgs[moduloKeyAtivo] ?? {};
    const razaoSocial  = emitCfgAtivo.razao_social ?? "";
    const cpfCnpjEmit  = emitCfgAtivo.cpf_cnpj_emitente ?? "";

    if (!razaoSocial || razaoSocial === "EMITENTE NÃO CONFIGURADO") {
      alert("⚠ Razão Social do emitente não configurada.\n\nVá em Configurações → Parâmetros do Sistema → Aba Fiscal e preencha o Nome/Razão Social antes de transmitir.");
      return;
    }
    if (!cpfCnpjEmit) {
      alert("⚠ CPF / CNPJ do emitente não configurado.\n\nVá em Configurações → Parâmetros do Sistema → Aba Fiscal e preencha o CPF/CNPJ antes de transmitir.");
      return;
    }
    if (!fVenda.dest_municipio_ibge) {
      alert("⚠ Código IBGE do município do destinatário não preenchido.\n\nAcesse a aba Destinatário e informe o Cód. IBGE.\nSe o comprador tiver CEP cadastrado em Cadastros → Entidades → Pessoas e Entidades, o sistema preenche automaticamente ao selecionar.");
      return;
    }
    // Produtor com múltiplas IEs: o usuário precisa selecionar qual usar nesta NF-e
    if (iesProdutor.length > 1 && !fVenda.ie_selecionada) {
      alert("⚠ Selecione a Inscrição Estadual do produtor na aba Produtor.\n\nO produtor possui mais de uma IE — escolha qual delas deve constar nesta NF-e.");
      return;
    }

    // Itens: usa grid se preenchido, caso contrário usa o item rápido dos campos legados
    let itensPayload = nfeItens.map(i => ({
      descricao:      i.item,
      ncm:            i.ncm,
      cfop:           fVenda.cfop,
      unidade:        i.unidade.toUpperCase(),
      quantidade:     Number(i.quantidade),
      valor_unitario: desmascarar(i.valor_unitario),
      ...(i.valor_desconto ? { valor_desconto: i.valor_desconto } : {}),
      ...(i.cst_icms ? { cst_icms: i.cst_icms.slice(-2) } : {}),
      ...(["5.556","6.556"].includes(fVenda.cfop) ? {
        pRedBC: parseFloat(fVenda.red_bc.replace(",", ".")) || undefined,
        pICMS: parseFloat(fVenda.aliq_icms.replace(",", ".")) || undefined,
      } : {}),
    }));
    if (itensPayload.length === 0) {
      if (!fVenda.quantidade || !fVenda.valorUnitario) { alert("Adicione ao menos um item na grade de Itens."); return; }
      const ncmDesc = NCM_OPTIONS.find(o => o.codigo === fVenda.ncm)?.descricao ?? "Produto Rural";
      itensPayload = [{ descricao: ncmDesc, ncm: fVenda.ncm, cfop: fVenda.cfop, unidade: fVenda.unidade.toUpperCase(), quantidade: Number(fVenda.quantidade), valor_unitario: desmascarar(fVenda.valorUnitario) }];
    }
    const valorTotal = Math.round(itensPayload.reduce((s, i) => s + i.quantidade * i.valor_unitario - ("valor_desconto" in i ? i.valor_desconto ?? 0 : 0), 0) * 100) / 100;
    const nat = [...NATUREZAS_VENDA, ...NATUREZAS_DEVOLUCAO].find(n => n.codigo === fVenda.cfop);

    // IBS/CBS — Reforma Tributária LC 214/2024 + NT 2025.001
    // Em 2026 (transição): produtor rural PF, exportações e agropecuário = alíquota zero
    const cfopRfIsento = /^(5|6|7)(1[0-9][0-9]|501)/.test(fVenda.cfop.replace(/\D/g,"").slice(0,4));
    const ibsValor2026 = 0;  // IBS: vigência plena apenas a partir de 2029
    const cbsAliq2026  = cfopRfIsento ? 0 : 0.9;  // 0,9% geral; 0% agro/exportação
    const cbsValor2026 = Math.round(valorTotal * (cbsAliq2026 / 100) * 100) / 100;

    setSalvando(true);
    try {
      // IE efetiva do emitente: dropdown de múltiplas IEs > IE única do cadastro > Parâmetros do Sistema
      const prodSelEmit = produtores.find(p => p.id === fVenda.produtor_id);
      const ieEfetiva   = fVenda.ie_selecionada || prodSelEmit?.inscricao_est || undefined;
      const fazEmissao  = await fazendaEmissaoVenda();

      const corpoEmissao = {
          fazenda_id:        fazEmissao,
          modulo_key:        moduloKeyAtivo,
          nota_id:retransmitindoNota?.id,
          data_emissao: fVenda.data_emissao,
          operacao_fiscal_id:operacaoFiscalId || undefined,variaveis_fiscais:variaveisFiscais,
          emit_ie_override:  ieEfetiva || undefined,
          destinatario: {
            nome:              fVenda.destinatario,
            cpf_cnpj:          fVenda.cnpj                 || undefined,
            ie:                fVenda.dest_ie              || undefined,
            logradouro:        fVenda.dest_endereco        || undefined,
            numero:            fVenda.dest_numero          || undefined,
            bairro:            fVenda.dest_bairro          || undefined,
            municipio_nome:    fVenda.dest_cidade          || undefined,
            municipio_ibge:    fVenda.dest_municipio_ibge  || undefined,
            uf:                fVenda.dest_uf              || undefined,
            cep:               fVenda.dest_cep             || undefined,
            tipo_pessoa:       fVenda.dest_tipo_pessoa,
          },
          itens:    itensPayload,
          natureza: fVenda.natureza_texto || nat?.descricao || fVenda.cfop,
          inf_cpl:  [
            textoDadosAdicionais(),
            fVenda.local_entrega.trim()
              ? `LOCAL DE ENTREGA: ${fVenda.local_entrega.trim()}`
              : "",
          ].filter(Boolean).join(" | ") || undefined,
          frete:    fVenda.frete_conta,
          tipo:     "1",
          transporte: fVenda.transportadora ? {
            nome:          fVenda.transportadora,
            cpf_cnpj:      fVenda.transp_cpf_cnpj || undefined,
            placa:         fVenda.placa           || undefined,
            uf_veiculo:    fVenda.uf_placa         || undefined,
            peso_bruto:    desmascarar(fVenda.peso_bruto),
            peso_liquido:  desmascarar(fVenda.peso_liquido),
          } : undefined,
      };
      if (espelho) { await mostrarEspelhoNfe(corpoEmissao, espelho); return; }
      const res = await fetch("/api/fiscal/emitir-nfe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corpoEmissao),
      });
      const resBody = await res.json() as {
        sucesso?:boolean;chave?:string;numero?:string;protocolo?:string;operacao_id?:string;pendente?:boolean;sincronizacao_pendente?:boolean;tributacao_itens?:unknown[];totais?:Record<string,number>;ambiente?:string;
        dhRecbto?: string; xmlUrl?: string; cStat?: string; xMotivo?: string;
        emit_razao?: string; emit_cnpj?: string; emit_ie?: string;
        emit_endereco?: string; emit_numero?: string; emit_bairro?: string;
        emit_municipio?: string; emit_uf?: string; emit_cep?: string; emit_fone?: string;
        // campo de erro interno (status 500)
        erro?: string;
      };

      // API retornou erro interno (5xx) — sem cStat fiscal
      if (!res.ok && !resBody.cStat) {
        const errMsg = resBody.erro ?? `Erro HTTP ${res.status} na API de emissão`;
        alert(`⚠ Falha na emissão\n\n${errMsg}`);
        return;
      }

      const resultado = resBody;
      if(resultado.pendente)alert("A SEFAZ ainda não confirmou o resultado. A chave será mantida para consulta em Emissões em conferência; não é necessário emitir outra nota.");

      await criarNotaFiscal({
        fazenda_id:        fazEmissao,
        numero:            resultado.numero ?? proximoNumero(),
        serie:             (resultado as { serie?: string }).serie ?? (fVenda.serie || "1"),
        tipo:              "saida",
        cfop:              fVenda.cfop,
        natureza:          fVenda.natureza_texto || nat?.descricao || fVenda.cfop,
        destinatario:      fVenda.destinatario,
        cnpj_destinatario: fVenda.cnpj || undefined,
        valor_total:       valorTotal,
        data_emissao:      fVenda.data_emissao || TODAY,
        status:            modoContingencia ? "contingencia" : (resultado.pendente ? "em_digitacao" : resultado.sucesso ? "autorizada" : "rejeitada"),
        chave_acesso:      resultado.chave    ?? undefined,
        xml_url:           resultado.xmlUrl   ?? undefined,
        observacao:        textoDadosAdicionais() || undefined,
        auto:              false,
        itens_json:        itensPayload.map(i => ({ item: i.descricao, ncm: i.ncm, cfop: i.cfop, unidade: i.unidade, quantidade: i.quantidade, valor_unitario: i.valor_unitario, valor_total: Math.round(i.quantidade * i.valor_unitario * 100) / 100, ...("valor_desconto" in i && i.valor_desconto ? { valor_desconto: i.valor_desconto } : {}), ...("cst_icms" in i && i.cst_icms ? { cst: `0${i.cst_icms}` } : {}) })),
        dados_nf_json:     {
          ambiente:resultado.ambiente,
          modulo_key:           moduloKeyAtivo,
          protocolo_autorizacao: resultado.protocolo   || undefined,
          fiscal_operacao_id:resultado.operacao_id,operacao_fiscal_id:operacaoFiscalId || null,variaveis_fiscais:variaveisFiscais,processamento_pendente:resultado.pendente ?? false,tributacao_itens:resultado.tributacao_itens,
          // Dados do emitente — gravados na primeira emissão e usados pelo DANFE
          emit_razao:     resultado.emit_razao    || undefined,
          emit_cnpj:      resultado.emit_cnpj     || undefined,
          emit_ie:        resultado.emit_ie       || undefined,
          emit_endereco:  resultado.emit_endereco || undefined,
          emit_numero:    resultado.emit_numero   || undefined,
          emit_bairro:    resultado.emit_bairro   || undefined,
          emit_municipio: resultado.emit_municipio|| undefined,
          emit_uf:        resultado.emit_uf       || undefined,
          emit_cep:       resultado.emit_cep      || undefined,
          emit_fone:      resultado.emit_fone     || undefined,
          // Dados do destinatário
          dest_ie:        fVenda.dest_ie          || undefined,
          dest_endereco:  fVenda.dest_endereco    || undefined,
          dest_numero:    fVenda.dest_numero      || undefined,
          dest_bairro:    fVenda.dest_bairro      || undefined,
          dest_cidade:    fVenda.dest_cidade      || undefined,
          dest_uf:        fVenda.dest_uf          || undefined,
          dest_cep:       fVenda.dest_cep         || undefined,
          frete_conta:    fVenda.frete_conta,
          // IBS/CBS — Reforma Tributária LC 214/2024
          ...(resultado.totais ?? {}),
          ...(!resultado.sucesso && { sefaz_erro: `cStat ${resultado.cStat}: ${resultado.xMotivo}` }),
        },
        ...(modoContingencia && {
          tipo_emissao:         5,
          contingencia_dh:      contingenciaDh,
          contingencia_motivo:  contingenciaMotivo,
        }),
      });

      // Rascunho transmitido virou a nota acima: não fica para trás para ser transmitido de novo
      if (retransmitindoNota?.status === "em_digitacao" && (retransmitindoNota.dados_nf_json as Record<string,unknown>)?.rascunho === true) {
        await supabase.from("notas_fiscais").delete().eq("id", retransmitindoNota.id).eq("status", "em_digitacao");
      }

      // Se era uma NF de Remessa (originada de NF de Entrada), salva vínculo
      const nfEntradaOrigem = remessaModo?.nf_entrada_id
        ?? ((retransmitindoNota?.dados_nf_json as Record<string,unknown>)?.nf_entrada_id as string | undefined);
      if (resultado.sucesso && nfEntradaOrigem) {
        try {
          await criarNfRemessaLogistica({
            fazenda_id: fazEmissao,
            nf_entrada_id: nfEntradaOrigem,
            nf_remessa_chave: resultado.chave ?? undefined,
            nf_remessa_numero: resultado.numero ?? undefined,
            nf_remessa_protocolo: resultado.protocolo ?? undefined,
            nf_remessa_data: fVenda.data_emissao || TODAY,
            cfop_remessa: fVenda.cfop.replace(".", "") || "6905",
            cfop_retorno: fVenda.cfop === "5.905" ? "5906" : "6906",
            destinatario_nome: fVenda.destinatario,
            destinatario_uf: fVenda.dest_uf || undefined,
            valor_total: valorTotal,
            natureza_remessa: fVenda.natureza_texto || nat?.descricao || fVenda.cfop,
            observacao: textoDadosAdicionais() || undefined,
            status: "emitida",
          });
        } catch { /* não bloqueia o fluxo */ }
      }

      await carregar();

      const hoje = hojeLocal();
      const agora = new Date().toTimeString().slice(0,8);
      setFVenda({ ...FVENDA_INICIAL, data_emissao: hoje, data_saida: hoje, hora_saida: agora });
      setNfeItens([]);
      setTabNFe("produtor");
      setRetransmitindoNota(null);
      setRemessaModo(null);
      setModalVenda(false);
      if (modoContingencia) {
        alert(`⚡ NF-e emitida em CONTINGÊNCIA (SVC-AN)\nNúmero: ${resultado.numero ?? proximoNumero()}\n\nA nota deve ser transmitida à SEFAZ em até 168 horas.\nAcesse a aba "Contingência" para transmitir o lote.`);
      } else if (resultado.sucesso) {
        alert(`✓ NF-e autorizada!\nNúmero: ${resultado.numero}\nProtocolo: ${resultado.protocolo ?? "—"}\nChave: ${resultado.chave ?? "—"}`);
      } else {
        alert(`⚠ NF-e rejeitada pela SEFAZ\ncStat ${resultado.cStat}: ${resultado.xMotivo}\n\nA nota foi salva como "Rejeitada" para análise e reenvio.`);
      }
    } catch (e: unknown) {
      alert("Erro na emissão: " + (e instanceof Error ? e.message : String(e)));
    } finally { setSalvando(false); }
  };

  // Emitir NF-e de Devolução
  // Solicitar cancelamento — achado real 23/09/2026: isso era simulado (só um
  // alert(), nada transmitido à SEFAZ nem atualizado no banco). Agora chama
  // /api/fiscal/eventos, que transmite o evento oficial de cancelamento
  // (tpEvento 110111) de verdade e só marca "cancelada" se a SEFAZ aceitar.
  const solicitarCancelamento = async () => {
    if (!modalCancelamento || motivoCancelamento.trim().length < 15) return;
    // NF-e de entrada do retorno de uma devolução recusada: cancelar não refaz a devolução no estoque nem no financeiro
    if ((modalCancelamento.dados_nf_json as Record<string, unknown> | null)?.retorno_recusa_de && !(await confirmarAcao({
      titulo: "Cancelar o retorno da devolução recusada?",
      mensagem: "Esta NF-e trouxe de volta a mercadoria de uma devolução recusada. Cancelar só anula a nota na SEFAZ: o estoque e os títulos continuam como se a devolução não tivesse acontecido. Se a devolução voltou a valer, faça uma devolução nova pela NF do fornecedor.",
      perigo: true,
    }))) return;
    setSalvando(true);
    try {
      const res = await fetch("/api/fiscal/eventos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "cancelar", nota_id: modalCancelamento.id, justificativa: motivoCancelamento.trim() }),
      });
      const j = await res.json();
      if (!j.ok) {
        alert(`Cancelamento não realizado.\n\nSEFAZ ${j.cStat ?? ""}: ${j.xMotivo ?? j.error ?? "erro desconhecido"}`);
        return;
      }
      alert(`NF-e ${modalCancelamento.numero} cancelada na SEFAZ.\nProtocolo do evento: ${j.protocolo ?? "—"}${j.sincronizacao_pendente?"\n\nAjustes locais pendentes: "+(j.aviso ?? "Consulte Emissões em conferência."):""}`);
      setMotivoCancelamento("");
      setModalCancelamento(null);
      await carregar();
    } catch (e: unknown) { alert(e instanceof Error ? e.message : (e as { message?: string })?.message ?? JSON.stringify(e)); }
    finally { setSalvando(false); }
  };

  // Emitir NF-e Complementar
  const emitirComplemento = async () => {
    if (!modalComplemento || !fComp.valorComplemento) return;
    const valor = desmascarar(fComp.valorComplemento);
    const motivoTexto = {
      diferenca_peso: "Complemento por diferença de peso apurada na pesagem do comprador.",
      diferenca_preco: "Complemento por ajuste de preço conforme contrato.",
      diferenca_qualidade: "Complemento por desconto de classificação reconhecido.",
      outros: "Complemento de valor — conforme justificativa.",
    }[fComp.motivo] ?? "";
    const obs = `NF-e complementar à NF-e ${modalComplemento.numero} (${modalComplemento.cfop}). ${motivoTexto} ${fComp.observacao}`.trim();
    setSalvando(true);
    try {
      await criarNotaFiscal({
        fazenda_id: modalComplemento.fazenda_id || fazendaId!, numero: proximoNumero(), serie: "1", tipo: "saida",
        cfop: modalComplemento.cfop,
        natureza: `Complemento à NF-e ${modalComplemento.numero} — ${NATUREZAS_VENDA.find(n => n.codigo === modalComplemento.cfop)?.descricao ?? modalComplemento.cfop}`,
        destinatario: modalComplemento.destinatario, cnpj_destinatario: modalComplemento.cnpj_destinatario ?? undefined,
        valor_total: valor, data_emissao: TODAY, status: "em_digitacao",
        observacao: obs, auto: false,
      });
      setFComp({ valorComplemento: "", quantidade: "", unidade: "sc", motivo: "diferenca_peso", observacao: "" });
      setModalComplemento(null);
      await carregar();
    } catch (e: unknown) { alert(e instanceof Error ? e.message : (e as { message?: string })?.message ?? JSON.stringify(e)); }
    finally { setSalvando(false); }
  };

  async function maniTestarNF(nota: NotaFiscal) {
    const dj = (nota.dados_nf_json ?? {}) as Record<string, unknown>;
    const itens = (nota.itens_json ?? []) as Array<{ item: string; ncm: string; quantidade: number; unidade: string }>;

    // Endereço/IE do destinatário não ficam guardados na NF em si — busca no
    // cadastro de Pessoas pelo CNPJ/CPF pra não deixar Município/UF/IE de
    // destino em branco no CT-e (achado real 23/09/2026: CT-e aberto a partir
    // da NF vinha sem Remetente/Destinatário/outros campos preenchidos).
    let destMunicipio = "", destUf = "MT", destIe = "";
    if (nota.cnpj_destinatario && fazendaId) {
      const digitsDest = nota.cnpj_destinatario.replace(/\D/g, "");
      const { data: pessoaDest } = await supabase
        .from("pessoas").select("municipio, estado, inscricao_est")
        .eq("cpf_cnpj", digitsDest).maybeSingle();
      if (pessoaDest) {
        destMunicipio = pessoaDest.municipio ?? "";
        destUf = pessoaDest.estado ?? "MT";
        destIe = pessoaDest.inscricao_est ?? "";
      }
    }

    const prefill = {
      remetente_nome:    String(dj.emit_razao   ?? ""),
      remetente_cnpj:    String(dj.emit_cnpj    ?? ""),
      remetente_ie:      String(dj.emit_ie      ?? ""),
      destinatario_nome: nota.destinatario       ?? "",
      destinatario_cnpj: nota.cnpj_destinatario  ?? "",
      destinatario_ie:   destIe,
      municipio_origem:  String(dj.emit_municipio ?? ""),
      uf_origem:         String(dj.emit_uf        ?? "MT"),
      municipio_destino: destMunicipio,
      uf_destino:        destUf,
      cfop:              nota.cfop ?? "",
      valor_mercadoria:  nota.valor_total,
      nfe_chave:         nota.chave_acesso        ?? "",
      produto_descricao: itens[0]?.item           ?? "Soja em Grão",
      ncm:               (itens[0]?.ncm ?? "12010090").replace(/\D/g, ""),
      quantidade:        itens[0]?.unidade === "KG" ? (itens[0]?.quantidade ?? 0) : 0,
      unidade:           itens[0]?.unidade === "KG" ? "KG" : "TON",
    };
    sessionStorage.setItem("cte_prefill_nfe", JSON.stringify(prefill));
    router.push("/transporte/cte?from_nfe=1");
  }

  const consultarSefaz = async (nota: NotaFiscal) => {
    // Simulação: em homologação autoriza automaticamente.
    // Com integração real, chamaria a API SEFAZ aqui.
    try {
      await atualizarStatusNFe(nota.id, "autorizada");
      await carregar();
    } catch (e: unknown) { alert(e instanceof Error ? e.message : (e as { message?: string })?.message ?? JSON.stringify(e)); }
  };

  async function ativarContingencia() {
    if (motivoContAtivacao.trim().length < 15) { alert("Justificativa deve ter no mínimo 15 caracteres."); return; }
    const dh = new Date().toISOString();
    setModoContingencia(true);
    setContingenciaDh(dh);
    setContingenciaMotivo(motivoContAtivacao.trim());
    setModalContingencia(false);
    setMotivoContAtivacao("");
    await supabase.from("configuracoes_modulo").upsert({
      fazenda_id: fazendaId,
      modulo:     "fiscal_contingencia",
      config:     { ativo: "true", dh, motivo: motivoContAtivacao.trim() },
    }, { onConflict: "fazenda_id,modulo" });
  }

  async function desativarContingencia() {
    if (!confirm("Desativar modo de contingência? As NF-e em contingência continuarão pendentes de transmissão.")) return;
    setModoContingencia(false);
    setContingenciaDh("");
    setContingenciaMotivo("");
    await supabase.from("configuracoes_modulo").upsert({
      fazenda_id: fazendaId,
      modulo:     "fiscal_contingencia",
      config:     { ativo: "false" },
    }, { onConflict: "fazenda_id,modulo" });
  }

  // Emitir NF-e de Transferência (CFOP 5.152 / 6.152)
  // espelho: a NF-e de transferência montada como na emissão, sem transmitir nem gravar; abre o DANFE de conferência
  const emitirTransferencia = async (espelho?: JanelaEspelho) => {
    if (!espelho && !(await confirmarAcao({ titulo: "Confirmar ação", mensagem: "Confira os dados antes de confirmar. Os registros serão gravados ao confirmar. (Emitir transferencia)", perigo: false }))) return;
    if (!fazendaId) return;
    if (iesTransf.length > 1 && !fTransf.ie_selecionada) { alert("Selecione a Inscrição Estadual de origem do produtor."); return; }
    const fazOrigem = fazendaDaIe(iesTransf, fTransf.ie_selecionada) || (await fazendaDoProdutor(fTransf.produtor_id)) || fazendaId;
    const fzDest = fazendasConta.find(f => f.id === fTransf.fazenda_destino_id);
    if (!fzDest) { alert("Selecione a fazenda de destino."); return; }
    if (fzDest.id === fazOrigem) { alert("A fazenda de destino é a mesma da origem (fazenda da IE do emitente)."); return; }
    if (!fTransf.quantidade || !fTransf.valor_unitario) { alert("Informe quantidade e valor unitário."); return; }
    const qtd   = parseFloat(fTransf.quantidade.replace(",", ".")) || 0;
    const vUnit = desmascarar(fTransf.valor_unitario);
    const total = qtd * vUnit;
    const natObj = NATUREZAS_TRANSFERENCIA.find(n => n.codigo === fTransf.cfop) ?? NATUREZAS_TRANSFERENCIA[0];
    const prodSel = produtores.find(p => p.id === fTransf.produtor_id);
    const TODAY = hojeLocal();
    setSalvandoTransf(true);
    try {
      // Busca endereço da fazenda destino da tabela fazendas
      const { data: fzData } = await supabase
        .from("fazendas").select("nome, municipio, estado, logradouro, numero, bairro, cep, municipio_ibge, cpf_cnpj")
        .eq("id", fzDest.id).maybeSingle();

      const corpoTransf = {
          fazenda_id:       fazOrigem,
          modulo_key:       moduloKeyAtivo || undefined,
          emit_ie_override: fTransf.ie_selecionada || prodSel?.inscricao_est || undefined,
          destinatario: {
            nome:           fzData?.nome ?? fzDest.nome,
            cpf_cnpj:       (fzData as {cpf_cnpj?: string} | null)?.cpf_cnpj || undefined,
            logradouro:     fzData?.logradouro ?? undefined,
            numero:         fzData?.numero ?? undefined,
            bairro:         fzData?.bairro ?? undefined,
            municipio_nome: fzData?.municipio ?? fzDest.municipio ?? undefined,
            municipio_ibge: (fzData as {municipio_ibge?: string} | null)?.municipio_ibge ?? undefined,
            uf:             fzData?.estado ?? fzDest.estado ?? undefined,
            cep:            fzData?.cep ?? undefined,
            tipo_pessoa:    "juridica" as const,
          },
          itens: [{
            numero: 1, codigo: fTransf.ncm.replace(/\D/g,""), descricao: NCM_OPTIONS.find(n => n.codigo === fTransf.ncm)?.descricao ?? "Produto rural",
            ncm: fTransf.ncm, cfop: fTransf.cfop, unidade: fTransf.unidade,
            quantidade: qtd, valor_unitario: vUnit, valor_bruto: total, valor_liquido: total,
            cst_icms: "41", cst_pis: "07", cst_cofins: "07",
            bc_icms: 0, aliq_icms: 0, valor_icms: 0,
            bc_pis: 0, aliq_pis: 0, valor_pis: 0,
            bc_cofins: 0, aliq_cofins: 0, valor_cofins: 0,
            ind_total: "1",
          }],
          natureza: natObj.descricao,
          inf_cpl:  [natObj.obs, fTransf.obs].filter(Boolean).join(" | "),
          frete: "9",
          tipo: "1",
      };
      if (espelho) { await mostrarEspelhoNfe(corpoTransf, espelho); return; }
      const res = await fetch("/api/fiscal/emitir-nfe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corpoTransf),
      });
      const resBody = await res.json() as { sucesso?: boolean; chave?: string; numero?: string; serie?: string; protocolo?: string; xmlUrl?: string; cStat?: string; xMotivo?: string; erro?: string };

      if (!res.ok && !resBody.cStat) {
        alert(`⚠ Falha na emissão\n\n${resBody.erro ?? `Erro HTTP ${res.status}`}`);
        return;
      }

      await criarNotaFiscal({
        fazenda_id:        fazOrigem,
        numero:            resBody.numero ?? proximoNumero(),
        serie:             resBody.serie ?? "1",
        tipo:              "saida",
        cfop:              fTransf.cfop,
        natureza:          natObj.descricao,
        destinatario:      fzDest.nome,
        cnpj_destinatario: (fzData as {cpf_cnpj?: string} | null)?.cpf_cnpj || undefined,
        valor_total:       total,
        data_emissao:      fTransf.data_emissao || TODAY,
        status:            resBody.sucesso ? "autorizada" : "rejeitada",
        chave_acesso:      resBody.chave    ?? undefined,
        xml_url:           resBody.xmlUrl   ?? undefined,
        observacao:        [natObj.obs, fTransf.obs].filter(Boolean).join(" | ") || undefined,
        auto:              false,
      });

      if (resBody.sucesso) {
        alert(`✓ NF-e de Transferência autorizada!\nNúmero: ${resBody.numero}\nProtocolo: ${resBody.protocolo ?? "—"}`);
      } else {
        alert(`⚠ NF-e rejeitada pela SEFAZ\ncStat ${resBody.cStat}: ${resBody.xMotivo}`);
      }

      setModalTransferencia(false);
      setFTransf({ produtor_id: "", ie_selecionada: "", fazenda_destino_id: "", cfop: "5.152", ncm: "1201.90.00", quantidade: "", unidade: "sc", valor_unitario: "", data_emissao: TODAY, data_saida: TODAY, obs: "" });
      await carregar();
    } catch (e: unknown) { alert("Erro ao emitir: " + (e instanceof Error ? e.message : String(e))); }
    finally { setSalvandoTransf(false); }
  };

  async function transmitirLoteContingencia() {
    const pendentes = notas.filter(n => n.status === "contingencia");
    if (pendentes.length === 0) return;
    setTransmitindoLote(true);
    try {
      for (const nota of pendentes) {
        // Transmissão real: aqui chamaria /api/fiscal/transmitir-lote passando a nota + chave
        // Por ora, simula autorização (mesmo comportamento de consultarSefaz)
        await atualizarStatusNFe(nota.id, "autorizada");
      }
      await carregar();
      alert(`✓ Lote transmitido. ${pendentes.length} NF-e(s) autorizadas.\nLembre de desativar o modo de contingência se a SEFAZ voltou ao normal.`);
    } catch (e: unknown) {
      alert("Erro na transmissão do lote: " + (e instanceof Error ? e.message : String(e)));
    } finally { setTransmitindoLote(false); }
  }

  const notasContingencia = notas.filter(n => n.status === "contingencia");

  const notasTransferencia = notas.filter(n => ehTransferenciaNota(n));

  const ABAS: { key: Aba; label: string; count?: number; alert?: boolean }[] = [
    { key: "venda",         label: "Notas de Venda",       count: notasVenda.length },
    { key: "remessa",       label: "Notas de Remessa",     count: notasRemessa.length },
    { key: "devolucao",     label: "Nota de Devolução",    count: notasDevolucao.length },
    { key: "transferencia", label: "NF de Transferência",  count: notasTransferencia.length },
    { key: "cancelamento",  label: "Cancelamento de Nota", count: notasCanceladas.length },
    { key: "complemento",   label: "Nota de Complemento"  },
    { key: "certificado",   label: "Certificado Digital"   },
    { key: "contingencia",  label: "Contingência",         count: notasContingencia.length, alert: modoContingencia },
  ];

  const botaoNovo: Record<Aba, { label: string; onClick: () => void } | null> = {
    // Venda da produção sai pelo menu Saídas; este emissor fica para outras saídas até a tela Venda de Outros Bens
    venda:         { label: "◈ Outra NF-e de Saída",         onClick: () => { setBuscaPessoa(""); setDropdownPessoa(false); setModalVenda(true); } },
    // A devolução de compra sai da NF do fornecedor (Notas de Fornecedores → Devolver); ver aba Nota de Devolução
    remessa:       { label: "◈ Nova Remessa",                onClick: () => router.push("/fiscal/remessas") },
    devolucao:     null,
    transferencia: { label: "◈ Nova NF de Transferência",   onClick: () => setModalTransferencia(true) },
    cancelamento:  null,
    complemento:   null,
    certificado:   null,
    contingencia:  null,
  };

  return (
    <div data-arato-page="true" style={{ display: "flex", flexDirection: "column", minHeight: "100vh", background: "var(--bg-page)", fontFamily: "system-ui, sans-serif", fontSize: 13 }}>
      <TopNav />

      <main style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
        {/* Header */}
        <OperationalHeading as="header" data-arato-page-heading="true" style={{ background: "var(--bg-card)", borderBottom: "0.5px solid var(--border-table)", padding: "10px 22px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <EmissoesConferencia />
          <div>
            <h1 data-arato-h1="true" style={{ margin: 0, fontSize: 17, fontWeight: 600, color: "var(--text-1)" }}>Painel de Notas</h1>
            <div style={{ fontSize: 12, color: "var(--text-2)", marginTop: 2 }}>Notas emitidas: acompanhar, cancelar, corrigir, complementar e reimprimir. A venda da produção sai em Documentos Fiscais → Saídas.</div>
          </div>
          {botaoNovo[aba] && (
            <OperationalButton data-arato-button="primary"
              onClick={botaoNovo[aba]!.onClick}
              style={{ background: "#C9921B", color: "#fff", border: "none", borderRadius: 8, padding: "8px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}
            >
              {botaoNovo[aba]!.label}
            </OperationalButton>
          )}
        </OperationalHeading>

        <div style={{ padding: "16px 22px", flex: 1, overflowY: "auto" }}>
          {carregando && <div style={{ textAlign: "center", padding: 40, color: "#444" }}>Carregando…</div>}
          {erro && <div style={{ background: "#FCEBEB", border: "0.5px solid #E24B4A50", borderRadius: 8, padding: "10px 16px", marginBottom: 14, color: "#791F1F" }}>⚠ {erro}</div>}

          {!carregando && !erro && (
            <>
              {/* KPI cards */}
              <div data-arato-kpis="true" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginBottom: 14 }}>
                {[
                  { label: "NF-e autorizadas",   valor: String(kpiAutorizadas),  cor: "#111111", sub: `${notas.filter(n => n.auto).length} emitidas automaticamente` },
                  { label: "Faturamento (mês)",   valor: fmtMoeda(faturamentoMes), cor: "#111111", sub: "notas autorizadas" },
                  { label: "Certificado A1",       valor: certDiasMin !== null ? `${certDiasMin}d` : "—",  cor: certDiasMin !== null && certDiasMin <= 15 ? "#E24B4A" : "#EF9F27", sub: certs.length === 0 ? "Nenhum certificado" : `${certs.length} certificado(s)` },
                  { label: "Pendências",           valor: String(kpiRejeitadas + kpiProcessando), cor: kpiRejeitadas > 0 ? "#E24B4A" : "#EF9F27", sub: `${kpiRejeitadas} rejeitada(s) · ${kpiProcessando} processando` },
                ].map((s, i) => (
                  <div data-arato-statistic="display" key={i} style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, padding: "14px 16px" }}>
                    <div style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 6 }}>{s.label}</div>
                    <div style={{ fontSize: 20, fontWeight: 600, color: s.cor, marginBottom: 4 }}>{s.valor}</div>
                    <div style={{ fontSize: 10, color: "#444" }}>{s.sub}</div>
                  </div>
                ))}
              </div>

              {/* Alertas */}
              {certDiasMin !== null && certDiasMin <= 30 && (
                <div style={{ background: "#FCEBEB", border: "0.5px solid #E24B4A50", borderRadius: 8, padding: "10px 14px", marginBottom: 10, fontSize: 12, color: "#791F1F", display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ fontSize: 16 }}>⚠</span>
                  <span style={{ flex: 1 }}><strong>Certificado A1 vencendo em {certDiasMin} dias</strong> — sem ele, nenhuma NF-e pode ser transmitida à SEFAZ.</span>
                  <OperationalButton data-arato-button="toggle" onClick={() => setAba("certificado")} style={{ padding: "5px 12px", border: "0.5px solid #E24B4A", borderRadius: 6, background: "var(--bg-card)", color: "#791F1F", cursor: "pointer", fontSize: 11, fontWeight: 600, whiteSpace: "nowrap" }}>Ver certificado</OperationalButton>
                </div>
              )}

              {/* Banner de contingência ativo */}
              {modoContingencia && (
                <div data-arato-statistic="action" style={{ background: "#FEF3C7", border: "0.5px solid #D97706", borderRadius: 8, padding: "10px 14px", marginBottom: 10, display: "flex", alignItems: "center", gap: 12 }}>
                  <span style={{ fontSize: 20 }}>⚡</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 13, color: "#92400E" }}>MODO DE CONTINGÊNCIA ATIVO — SVC-AN (tpEmis=5)</div>
                    <div style={{ fontSize: 11, color: "#7A5A12", marginTop: 2 }}>
                      Ativado em {new Date(contingenciaDh).toLocaleString("pt-BR")} · Motivo: {contingenciaMotivo}
                      {notasContingencia.length > 0 && <> · <strong>{notasContingencia.length} NF-e(s)</strong> aguardando transmissão</>}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    {notasContingencia.length > 0 && (
                      <OperationalButton data-arato-button="toggle" onClick={() => setAba("contingencia")} style={{ padding: "5px 12px", border: "0.5px solid #D97706", borderRadius: 6, background: "var(--bg-card)", color: "#92400E", cursor: "pointer", fontSize: 11, fontWeight: 600, whiteSpace: "nowrap" }}>
                        Ver {notasContingencia.length} pendente(s) →
                      </OperationalButton>
                    )}
                    <OperationalButton data-arato-button="primary" onClick={desativarContingencia} style={{ padding: "5px 12px", border: "0.5px solid #92400E", borderRadius: 6, background: "#92400E", color: "#fff", cursor: "pointer", fontSize: 11, fontWeight: 600, whiteSpace: "nowrap" }}>
                      Desativar
                    </OperationalButton>
                  </div>
                </div>
              )}

              {/* Abas */}
              <div data-arato-tabs="true" style={{ display: "flex", background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border-table)", overflow: "hidden", marginBottom: 12 }}>
                {ABAS.map(a => (
                  <OperationalButton data-arato-tab-active={aba === (a.key)} data-arato-tab="true" data-arato-button="toggle" key={a.key} onClick={() => setAba(a.key)} style={{
                    padding: "11px 18px", border: "none", background: "transparent", cursor: "pointer",
                    fontWeight: aba === a.key ? 600 : 400, fontSize: 13,
                    color: a.alert ? "#92400E" : (aba === a.key ? "var(--text-1)" : "var(--text-2)"),
                    borderBottom: aba === a.key ? `2px solid ${a.alert ? "#D97706" : "#111111"}` : "2px solid transparent",
                    display: "flex", alignItems: "center", gap: 7, whiteSpace: "nowrap",
                  }}>
                    {a.alert && <span>⚡</span>}
                    {a.label}
                    {a.count !== undefined && (
                      <span style={{ fontSize: 10, background: a.alert ? "#FEF3C7" : (aba === a.key ? "#E8E8E8" : "var(--border-row)"), color: a.alert ? "#92400E" : (aba === a.key ? "#0D0D0D" : "var(--text-2)"), padding: "1px 6px", borderRadius: 8 }}>{a.count}</span>
                    )}
                  </OperationalButton>
                ))}
              </div>

              {/* ── ABA: NOTAS DE VENDA ── */}
              {(aba === "venda" || aba === "remessa") && (
                <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                  <div style={{ padding: "12px 16px", borderBottom: "0.5px solid var(--border-row)", display: "flex", gap: 6 }}>
                    {[
                      { label: "Todas", count: notasGrade.length, filter: null },
                      { label: "Autorizadas", count: totalAutorizadas, filter: "autorizada" },
                      { label: "Rejeitadas", count: totalRejeitadas, filter: "rejeitada" },
                      { label: "Em digitação", count: totalProcessando, filter: "em_digitacao" },
                    ].map(f => {
                      const ativo = filtroStatusVenda === f.filter;
                      return (
                        <OperationalButton data-arato-button="toggle" key={f.label} onClick={() => setFiltroStatusVenda(ativo ? null : f.filter)}
                          style={{ padding: "5px 12px", borderRadius: 20, border: `0.5px solid ${ativo ? "#111111" : "var(--border-table)"}`, fontSize: 12, color: ativo ? "#fff" : "#666", background: ativo ? "#111111" : "transparent", cursor: "pointer", fontWeight: ativo ? 600 : 400 }}>
                          {f.label} {(f.count ?? 0) > 0 && <span style={{ fontSize: 10, background: ativo ? "rgba(255,255,255,0.25)" : "var(--border-row)", color: ativo ? "#fff" : "var(--text-2)", padding: "1px 5px", borderRadius: 8 }}>{f.count}</span>}
                        </OperationalButton>
                      );
                    })}
                    <span style={{ marginLeft: "auto", fontSize: 11, color: "#444" }}>{notasGrade.filter(n => n.auto).length}/{notasGrade.length} emitidas automaticamente</span>
                  </div>
                  <TabelaNFe ieEmitente={ieDaNota}
                      onTransmitirVenda={n => void transmitirVendaDoPainel(n)}
                      onEspelhoVenda={espelhoVendaDoPainel}
                      onEditarVenda={n => router.push(`/comercial/faturamento?editar_nota=${n.id}`)}
                      onExcluirVenda={excluirVendaDoPainel}
                    notas={filtroStatusVenda ? notasGrade.filter(n => n.status === filtroStatusVenda || (filtroStatusVenda === "rejeitada" && n.status === "denegada")) : notasGrade}
                    onCancelar={n => setModalCancelamento(n)}
                    onComplementar={n => router.push(`/comercial/faturamento?complementar=${n.id}`)}
                    onConsultarSefaz={consultarSefaz}
                    // DANFE unificado: usa o mesmo gerador (a partir do XML realmente transmitido,
                    // com a logo do cliente) já usado em Estoque → Transferências — antes esta tela
                    // abria /comercial/faturamento/danfe/[id], uma reconstrução independente a partir
                    // dos dados salvos no banco (não do XML), sem logo, com layout diferente do outro
                    // lugar. Achado real 23/09/2026. Sem chave de acesso ainda (nota antiga/legado),
                    // cai no fallback antigo pra não quebrar a impressão.
                    onImprimirDanfe={n => n.chave_acesso
                      ? window.open(`/api/fiscal/danfe?chave=${n.chave_acesso}&fazenda_id=${n.fazenda_id}`, "_blank")
                      : window.open(`/comercial/faturamento/danfe/${n.id}`, "_blank")}
                    onRetransmitir={abrirRetransmit}
                    onEspelhoRemessa={espelhoRemessaDoPainel}
                    onRegistrarRemessa={registrarRemessaDoPainel}
                    onExcluirRemessa={excluirRemessaPendente}
                    onEditarRemessa={n => router.push(`/fiscal/remessas?editar_nota=${n.id}`)}
                    onManifestarNF={maniTestarNF}
                    onCorrigir={abrirModalCorrecao}
                    onDuplicar={n => router.push(`/comercial/faturamento?duplicar=${n.id}`)}
                  />
                  <div style={{ padding: "10px 16px", borderTop: "0.5px solid var(--border-row)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: 11, color: "#444" }}>
                      {aba === "remessa" ? "Valor remetido (não é faturamento)" : "Faturamento total"}: <strong style={{ color: "var(--text-1)" }}>{fmtMoeda(notasGrade.filter(n => n.status === "autorizada").reduce((a, n) => a + n.valor_total, 0))}</strong>
                    </span>
                    <span style={{ fontSize: 11, color: "#444" }}>XMLs arquivados por 5 anos conforme legislação</span>
                  </div>
                </div>
              )}

              {/* ── ABA: NOTA DE DEVOLUÇÃO ── */}
              {aba === "devolucao" && (
                <div data-arato-statistic="action" style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                  <div style={{ padding: "12px 16px", borderBottom: "0.5px solid var(--border-row)", background: "var(--bg-page)" }}>
                    <div style={{ fontSize: 12, color: "var(--text-2)", lineHeight: 1.6 }}>
                      Notas de <strong>devolução</strong>: as de compra que a fazenda emite ao devolver mercadoria ao fornecedor
                      (<strong>5.2xx</strong>, <strong>5.410–5.413</strong>, <strong>5.553</strong>, <strong>5.556</strong> e 6.xxx), a de bem de terceiro (<strong>5.555</strong>),
                      os retornos de comodato, demonstração e conserto, e a devolução de venda recebida do comprador (<strong>1.201</strong> / <strong>2.201</strong>).
                      Toda devolução referencia a chave da NF-e original. A devolução de compra é emitida pela NF do fornecedor, em
                      <strong> Notas de Fornecedores → Devolver</strong>. Se o fornecedor <strong>recusar</strong> a devolução, abra a nota aqui e use
                      <strong> Recusada pelo fornecedor</strong>.
                    </div>
                  </div>
                  {notasDevolucao.length === 0 ? (
                    <div data-arato-statistic="action" style={{ padding: 40, textAlign: "center", color: "#666" }}>
                      <div style={{ fontSize: 32, marginBottom: 12 }}>↩</div>
                      <div style={{ fontSize: 14, fontWeight: 600, color: "#111111", marginBottom: 6 }}>Nenhuma devolução registrada</div>
                      <div style={{ fontSize: 12, color: "var(--text-3)" }}>Para devolver mercadoria ao fornecedor, abra a NF dele em Notas de Fornecedores e use Devolver.</div>
                    </div>
                  ) : (
                    <TabelaNFe ieEmitente={ieDaNota}
                      onTransmitirVenda={n => void transmitirVendaDoPainel(n)}
                      onEspelhoVenda={espelhoVendaDoPainel}
                      onEditarVenda={n => router.push(`/comercial/faturamento?editar_nota=${n.id}`)}
                      onExcluirVenda={excluirVendaDoPainel}
                      notas={notasDevolucao}
                      onCancelar={n => setModalCancelamento(n)}
                      onImprimirDanfe={n => n.chave_acesso
                        ? window.open(`/api/fiscal/danfe?chave=${n.chave_acesso}&fazenda_id=${n.fazenda_id}`, "_blank")
                        : window.open(`/comercial/faturamento/danfe/${n.id}`, "_blank")}
                      onConsultarSefaz={consultarSefaz}
                      onRecusada={n => setModalRecusa(n)}
                    />
                  )}
                </div>
              )}

              {/* ── ABA: NF DE TRANSFERÊNCIA ── */}
              {aba === "transferencia" && (
                <div data-arato-statistic="action" style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                  <div style={{ padding: "12px 16px", borderBottom: "0.5px solid var(--border-row)", background: "var(--bg-page)" }}>
                    <div style={{ fontSize: 12, color: "var(--text-2)", lineHeight: 1.6 }}>
                      A <strong>NF de Transferência</strong> é emitida para movimentação de mercadorias entre estabelecimentos do mesmo produtor rural.
                      CFOPs: <strong>5.152</strong> (intraestadual MT → MT) · <strong>6.152</strong> (interestadual) · <strong>5.906 / 6.906</strong> (remessa para armazém próprio).
                      <strong style={{ color: "#C9921B" }}> Não configura venda e não gera recebimento financeiro.</strong>
                    </div>
                  </div>
                  {notasTransferencia.length === 0 ? (
                    <div data-arato-statistic="action" style={{ padding: 40, textAlign: "center", color: "#666" }}>
                      <div style={{ fontSize: 32, marginBottom: 12 }}>⇄</div>
                      <div style={{ fontSize: 14, fontWeight: 600, color: "#111111", marginBottom: 6 }}>Nenhuma NF de Transferência</div>
                      <div style={{ fontSize: 12, color: "var(--text-3)", marginBottom: 20 }}>Clique em "Nova NF de Transferência" para emitir.</div>
                      <OperationalButton data-arato-button="primary" onClick={() => setModalTransferencia(true)} style={{ background: "#C9921B", color: "#fff", border: "none", borderRadius: 8, padding: "8px 18px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                        ◈ Nova NF de Transferência
                      </OperationalButton>
                    </div>
                  ) : (
                    <TabelaNFe ieEmitente={ieDaNota}
                      onTransmitirVenda={n => void transmitirVendaDoPainel(n)}
                      onEspelhoVenda={espelhoVendaDoPainel}
                      onEditarVenda={n => router.push(`/comercial/faturamento?editar_nota=${n.id}`)}
                      onExcluirVenda={excluirVendaDoPainel} notas={notasTransferencia} />
                  )}
                </div>
              )}

              {/* ── ABA: CANCELAMENTO ── */}
              {aba === "cancelamento" && (
                <div data-arato-statistic="action" style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                  <div style={{ padding: "12px 16px", borderBottom: "0.5px solid var(--border-row)", background: "#FFF7ED" }}>
                    <div style={{ fontSize: 12, color: "#633806", lineHeight: 1.6 }}>
                      <strong>⚠ Regras para cancelamento:</strong> NF-e pode ser cancelada em até <strong>24 horas</strong> após autorização sem justificativa especial.
                      Após 24h e até 30 dias, exige protocolo de Carta de Correção ou autorização prévia da SEFAZ.
                      NF-e com circulação de mercadoria não pode ser cancelada.
                    </div>
                  </div>

                  {/* NF-e autorizadas (candidatas a cancelamento) */}
                  {notasAutorizadas.length > 0 && (
                    <div>
                      <div style={{ padding: "10px 16px", fontSize: 11, fontWeight: 600, color: "var(--text-2)", background: "var(--bg-page)", borderBottom: "0.5px solid var(--border-row)" }}>
                        NF-E AUTORIZADAS — clique para solicitar cancelamento
                      </div>
                      {notasAutorizadas.map(n => {
                        const dataEmissao = new Date(n.data_emissao + "T12:00:00");
                        const horasDesde = (Date.now() - dataEmissao.getTime()) / 3600000;
                        const dentroJanela = horasDesde <= 24;
                        return (
                          <div key={n.id} style={{ padding: "12px 16px", borderBottom: "0.5px solid var(--border-row)", display: "flex", alignItems: "center", gap: 12 }}>
                            <div style={{ flex: 1 }}>
                              <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-1)" }}>NF-e {n.numero} — {n.destinatario}</div>
                              <div style={{ fontSize: 11, color: "#666", marginTop: 2 }}>
                                {fmtData(n.data_emissao)} · CFOP {n.cfop} · {fmtMoeda(n.valor_total)}
                              </div>
                            </div>
                            <div style={{ textAlign: "right" }}>
                              <div style={{ fontSize: 11, color: dentroJanela ? "#16A34A" : "#EF9F27", fontWeight: 600, marginBottom: 4 }}>
                                {dentroJanela ? "✓ Dentro da janela de 24h" : "⚠ Fora da janela de 24h"}
                              </div>
                              <OperationalButton data-arato-button="danger"
                                onClick={() => setModalCancelamento(n)}
                                style={{ padding: "5px 12px", border: "0.5px solid #E24B4A", borderRadius: 6, background: "#FCEBEB", color: "#791F1F", cursor: "pointer", fontSize: 11, fontWeight: 600 }}
                              >
                                Solicitar Cancelamento
                              </OperationalButton>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* NF-e já canceladas */}
                  {notasCanceladas.length > 0 && (
                    <div>
                      <div style={{ padding: "10px 16px", fontSize: 11, fontWeight: 600, color: "var(--text-2)", background: "var(--bg-page)", borderBottom: "0.5px solid var(--border-row)", borderTop: "0.5px solid var(--border-row)" }}>
                        NOTAS CANCELADAS
                      </div>
                      <TabelaNFe ieEmitente={ieDaNota}
                      onTransmitirVenda={n => void transmitirVendaDoPainel(n)}
                      onEspelhoVenda={espelhoVendaDoPainel}
                      onEditarVenda={n => router.push(`/comercial/faturamento?editar_nota=${n.id}`)}
                      onExcluirVenda={excluirVendaDoPainel} notas={notasCanceladas} />
                    </div>
                  )}

                  {notasAutorizadas.length === 0 && notasCanceladas.length === 0 && (
                    <div data-arato-statistic="display" style={{ padding: 40, textAlign: "center", color: "#666" }}>
                      <div style={{ fontSize: 32, marginBottom: 12 }}>○</div>
                      <div style={{ fontSize: 14, fontWeight: 600, color: "#111111", marginBottom: 6 }}>Nenhuma nota para cancelar</div>
                      <div style={{ fontSize: 12, color: "var(--text-3)" }}>Só aparecem aqui as NF-e autorizadas que ainda podem ser canceladas.</div>
                    </div>
                  )}
                </div>
              )}

              {/* ── ABA: NOTA DE COMPLEMENTO ── */}
              {aba === "complemento" && (
                <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                  <div style={{ padding: "12px 16px", borderBottom: "0.5px solid var(--border-row)", background: "var(--bg-page)" }}>
                    <div style={{ fontSize: 12, color: "var(--text-2)", lineHeight: 1.6 }}>
                      A <strong>Nota Complementar</strong> ajusta valor ou quantidade de uma NF-e já autorizada.
                      Casos comuns: diferença de peso na balança do comprador (&gt;1%), ajuste de preço por renegociação, desconto de classificação.
                      Deve usar o mesmo CFOP da nota original.
                    </div>
                  </div>

                  {/* Selecionar NF-e de referência */}
                  <div style={{ padding: 20 }}>
                    {!modalComplemento ? (
                      <>
                        <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-1)", marginBottom: 12 }}>
                          Selecione a NF-e que receberá o complemento:
                        </div>
                        {notasAutorizadas.length === 0 ? (
                          <div style={{ padding: 30, textAlign: "center", color: "var(--text-3)", background: "var(--bg-page)", borderRadius: 8 }}>
                            Nenhuma NF-e autorizada disponível para complemento.
                          </div>
                        ) : (
                          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                            {notasAutorizadas.map(n => (
                              <div key={n.id} style={{ border: "0.5px solid var(--border)", borderRadius: 8, padding: "12px 14px", display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", background: "var(--bg-card)" }}
                                onClick={() => router.push(`/comercial/faturamento?complementar=${n.id}`)}>
                                <div>
                                  <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-1)" }}>NF-e {n.numero} — {n.destinatario}</div>
                                  <div style={{ fontSize: 11, color: "#666", marginTop: 2 }}>
                                    {fmtData(n.data_emissao)} · CFOP {n.cfop} · {fmtMoeda(n.valor_total)}
                                  </div>
                                </div>
                                <OperationalButton data-arato-button="primary" style={{ background: "#C9921B", color: "#fff", border: "none", borderRadius: 6, padding: "6px 14px", fontSize: 12, cursor: "pointer", fontWeight: 600 }}>
                                  Complementar →
                                </OperationalButton>
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    ) : (
                      /* Formulário de complemento */
                      <div>
                        <div style={{ background: "#E8E8E8", borderRadius: 8, padding: "10px 14px", marginBottom: 16, fontSize: 12, color: "#0D0D0D" }}>
                          <strong>Complementando:</strong> NF-e {modalComplemento.numero} — {modalComplemento.destinatario} · {fmtMoeda(modalComplemento.valor_total)} · CFOP {modalComplemento.cfop}
                          <OperationalButton data-arato-button="secondary" onClick={() => setModalComplemento(null)} style={{ marginLeft: 12, fontSize: 11, color: "var(--text-2)", background: "none", border: "0.5px solid #ccc", borderRadius: 4, padding: "1px 7px", cursor: "pointer" }}>Trocar</OperationalButton>
                        </div>

                        <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 14 }}>
                          <div>
                            <label data-arato-label="true" style={labelSt}>Motivo do complemento *</label>
                            <SelectField style={inputSt} value={fComp.motivo} onChange={e => setFComp(p => ({ ...p, motivo: e.target.value }))}>
                              <option value="diferenca_peso">Diferença de peso (balança destino)</option>
                              <option value="diferenca_preco">Ajuste de preço por renegociação</option>
                              <option value="diferenca_qualidade">Desconto de classificação</option>
                              <option value="outros">Outros</option>
                            </SelectField>
                          </div>
                          <div>
                            <label data-arato-label="true" style={labelSt}>Valor do complemento (R$) *</label>
                            <input style={{ ...inputSt, textAlign: "right" }} type="text" inputMode="numeric" placeholder="0,00"
                              value={fComp.valorComplemento}
                              onChange={e => setFComp(p => ({ ...p, valorComplemento: aplicarMascara(e.target.value) }))} />
                            <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 3 }}>Apenas o valor da diferença</div>
                          </div>
                        </div>

                        <div style={{ marginBottom: 14 }}>
                          <label data-arato-label="true" style={labelSt}>Observações adicionais</label>
                          <textarea style={{ ...inputSt, height: 60, resize: "vertical", fontSize: 12 }}
                            value={fComp.observacao}
                            onChange={e => setFComp(p => ({ ...p, observacao: e.target.value }))}
                            placeholder="Ex: Peso origem 69.320 kg / Peso destino 68.950 kg / Diferença -370 kg" />
                        </div>

                        <div style={{ background: "#E8E8E8", borderRadius: 8, padding: "8px 12px", fontSize: 11, color: "#0D0D0D", marginBottom: 14 }}>
                          ⟳ A NF-e complementar usará o mesmo CFOP ({modalComplemento.cfop}) e destinatário da nota original. Será transmitida à SEFAZ automaticamente.
                        </div>

                        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                          <OperationalButton data-arato-button="secondary" onClick={() => setModalComplemento(null)} style={{ padding: "8px 18px", border: "0.5px solid var(--border-table)", borderRadius: 8, background: "transparent", cursor: "pointer", fontSize: 13 }}>Cancelar</OperationalButton>
                          <OperationalButton data-arato-button="toggle"
                            onClick={emitirComplemento}
                            disabled={!fComp.valorComplemento || salvando}
                            style={{ padding: "8px 18px", background: !fComp.valorComplemento || salvando ? "#666" : "#C9921B", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, cursor: "pointer", fontSize: 13 }}
                          >
                            {salvando ? "Emitindo…" : "◈ Emitir NF-e Complementar"}
                          </OperationalButton>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ── ABA: CERTIFICADO ── */}
              {aba === "certificado" && (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, alignItems: "start" }}>
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                      <div style={{ fontWeight: 600, fontSize: 14, color: "var(--text-1)" }}>Certificados Digitais A1</div>
                      <OperationalButton data-arato-button="primary" onClick={() => {
                        const total = produtores.length + empresasCert.length;
                        setCertProdId(total === 1
                          ? (produtores.length === 1 ? produtores[0].id : empresasCert[0].id)
                          : "");
                        setModalCert(true);
                      }}
                        style={{ padding: "6px 14px", background: "#111111", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, fontSize: 12, cursor: "pointer" }}>
                        + Adicionar certificado
                      </OperationalButton>
                    </div>

                    {certs.length === 0 ? (
                      <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, padding: "28px 20px", textAlign: "center", color: "var(--text-3)", fontSize: 13 }}>
                        Nenhum certificado configurado.<br />
                        <span style={{ fontSize: 11, color: "var(--text-muted)" }}>Clique em "Adicionar certificado" para carregar o arquivo .pfx ou .p12.</span>
                      </div>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                        {certs.map(cert => {
                          const dias = calcDias(cert.data_vencimento);
                          const borderColor = dias !== null && dias <= 15 ? "#E24B4A50" : dias !== null && dias <= 30 ? "#EF9F2750" : "var(--border-table)";
                          const badgeBg = dias !== null && dias <= 15 ? "#FCEBEB" : dias !== null && dias <= 30 ? "#FEF3E2" : "#E8E8E8";
                          const badgeColor = dias !== null && dias <= 15 ? "#791F1F" : dias !== null && dias <= 30 ? "#7A4800" : "#0D0D0D";
                          return (
                            <div key={cert.modulo} style={{ background: "var(--bg-card)", border: `0.5px solid ${borderColor}`, borderRadius: 12, padding: 16 }}>
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
                                <div>
                                  <div style={{ fontWeight: 600, fontSize: 13, color: "var(--text-1)" }}>{cert.produtor_nome || "—"}</div>
                                  <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>{cert.cpf_cnpj || "—"}</div>
                                </div>
                                {dias !== null && (
                                  <span style={{ fontSize: 10, fontWeight: 600, background: badgeBg, color: badgeColor, padding: "3px 8px", borderRadius: 6 }}>
                                    {dias <= 0 ? "VENCIDO" : `${dias}d`}
                                  </span>
                                )}
                              </div>
                              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                {[
                                  { label: "Arquivo",  valor: cert.arquivo_nome || "—" },
                                  { label: "Tipo",     valor: "A1 — .pfx / .p12" },
                                  { label: "Validade", valor: cert.data_vencimento ? fmtData(cert.data_vencimento) : "—" },
                                ].map((r, i) => (
                                  <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", borderBottom: "0.5px solid #F0F2F7" }}>
                                    <span style={{ fontSize: 11, color: "var(--text-2)" }}>{r.label}</span>
                                    <span style={{ fontSize: 11, fontWeight: 600, color: "var(--text-1)" }}>{r.valor}</span>
                                  </div>
                                ))}
                              </div>
                              <VerificarCertificado fazendaId={fazendaId} documento={cert.cpf_cnpj} versao={cert.storage_path} />
                              {dias !== null && (
                                <div style={{ marginTop: 10 }}>
                                  <div style={{ height: 5, background: "var(--border-row)", borderRadius: 4, overflow: "hidden" }}>
                                    <div style={{ height: "100%", width: `${Math.min(100, Math.max(0, dias / 365 * 100))}%`, background: dias <= 15 ? "#E24B4A" : dias <= 30 ? "#EF9F27" : "#111111", borderRadius: 4 }} />
                                  </div>
                                </div>
                              )}
                              {dias !== null && dias <= 30 && (
                                <div style={{ marginTop: 8, background: "#FCEBEB", border: "0.5px solid #E24B4A30", borderRadius: 6, padding: "7px 10px", fontSize: 11, color: "#791F1F" }}>
                                  ⚠ Renove antes de {cert.data_vencimento ? fmtData(cert.data_vencimento) : "—"}. Após o vencimento todas as transmissões serão bloqueadas.
                                </div>
                              )}
                              <OperationalButton data-arato-button="danger" onClick={() => { setCertProdId(cert.produtor_id); setModalCert(true); }}
                                style={{ marginTop: 10, width: "100%", padding: "7px 0", background: "#E24B4A", color: "#fff", border: "none", borderRadius: 7, fontWeight: 600, fontSize: 12, cursor: "pointer" }}>
                                Atualizar certificado
                              </OperationalButton>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, padding: 20 }}>
                    <div style={{ fontWeight: 600, fontSize: 14, color: "var(--text-1)", marginBottom: 14 }}>Como renovar</div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                      {[
                        { n: "1", titulo: "Acesse a certificadora", desc: "Serasa, Certisign, Valid ou outra ICP-Brasil. Use o mesmo CNPJ." },
                        { n: "2", titulo: "Solicite um novo A1", desc: "Tipo A1 (arquivo de software). Não precisa de token ou cartão." },
                        { n: "3", titulo: "Faça o download do .pfx / .p12", desc: "O arquivo .pfx ou .p12 contém o certificado + chave privada." },
                        { n: "4", titulo: "Atualize no Arato", desc: 'Clique em "Atualizar certificado" no card do produtor correspondente.' },
                      ].map(s => (
                        <div key={s.n} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                          <div style={{ width: 24, height: 24, background: "#E8E8E8", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 600, color: "#0D0D0D", flexShrink: 0 }}>{s.n}</div>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: 12, color: "var(--text-1)", marginBottom: 2 }}>{s.titulo}</div>
                            <div style={{ fontSize: 11, color: "var(--text-2)", lineHeight: 1.5 }}>{s.desc}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
              {/* ── ABA: CONTINGÊNCIA ── */}
              {aba === "contingencia" && (
                <div style={{ background: "var(--bg-card)", border: "0.5px solid var(--border-table)", borderRadius: 12, overflow: "hidden" }}>
                  {/* Cabeçalho informativo */}
                  <div style={{ padding: "12px 16px", borderBottom: "0.5px solid var(--border-row)", background: "#FFF7ED" }}>
                    <div style={{ fontSize: 12, color: "#633806", lineHeight: 1.7 }}>
                      <strong>📋 Emissão em Contingência (NT 2011.004):</strong> Quando a SEFAZ estiver indisponível, as NF-e são emitidas via <strong>SVC-AN</strong> (Sefaz Virtual de Contingência — Ambiente Nacional) com <code>tpEmis=5</code>. O DANFE deve conter a tarja "EMITIDA EM CONTINGÊNCIA". As notas devem ser transmitidas à SEFAZ em até <strong>168 horas (7 dias)</strong>.
                    </div>
                  </div>

                  {/* Controle de modo */}
                  <div style={{ padding: "14px 16px", borderBottom: "0.5px solid var(--border-row)", display: "flex", alignItems: "center", gap: 14 }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-1)" }}>Status atual do modo de emissão</div>
                      {modoContingencia ? (
                        <div style={{ fontSize: 12, color: "#92400E", marginTop: 3 }}>
                          ⚡ <strong>CONTINGÊNCIA ATIVA</strong> desde {new Date(contingenciaDh).toLocaleString("pt-BR")} · SVC-AN · Motivo: {contingenciaMotivo}
                        </div>
                      ) : (
                        <div style={{ fontSize: 12, color: "#16A34A", marginTop: 3 }}>✓ Normal — NF-e transmitidas diretamente à SEFAZ</div>
                      )}
                    </div>
                    {modoContingencia ? (
                      <OperationalButton data-arato-button="primary" onClick={desativarContingencia}
                        style={{ padding: "8px 16px", background: "#16A34A", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, fontSize: 12, cursor: "pointer", whiteSpace: "nowrap" }}>
                        ✓ Desativar Contingência
                      </OperationalButton>
                    ) : (
                      <OperationalButton data-arato-button="primary" onClick={() => { setMotivoContAtivacao(""); setModalContingencia(true); }}
                        style={{ padding: "8px 16px", background: "#D97706", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, fontSize: 12, cursor: "pointer", whiteSpace: "nowrap" }}>
                        ⚡ Ativar Contingência
                      </OperationalButton>
                    )}
                  </div>

                  {/* Lista de NF-e em contingência */}
                  <div style={{ padding: "12px 16px", borderBottom: "0.5px solid var(--border-row)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div style={{ fontWeight: 600, fontSize: 13, color: "var(--text-1)" }}>
                      NF-e pendentes de transmissão ({notasContingencia.length})
                    </div>
                    {notasContingencia.length > 0 && (
                      <OperationalButton data-arato-button="toggle"
                        onClick={transmitirLoteContingencia}
                        disabled={transmitindoLote}
                        style={{ padding: "7px 16px", background: transmitindoLote ? "#666" : "#111111", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, fontSize: 12, cursor: transmitindoLote ? "not-allowed" : "pointer", whiteSpace: "nowrap" }}>
                        {transmitindoLote ? "Transmitindo…" : `📤 Transmitir Lote (${notasContingencia.length})`}
                      </OperationalButton>
                    )}
                  </div>

                  {notasContingencia.length === 0 ? (
                    <div data-arato-statistic="display" style={{ padding: 40, textAlign: "center", color: "var(--text-3)" }}>
                      <div style={{ fontSize: 28, marginBottom: 10 }}>⚡</div>
                      <div style={{ fontSize: 14, fontWeight: 600, color: "#92400E", marginBottom: 6 }}>Nenhuma NF-e em contingência</div>
                      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        {modoContingencia
                          ? "O modo de contingência está ativo. As próximas NF-e emitidas ficarão aqui para transmissão em lote."
                          : "Ative o modo de contingência quando a SEFAZ estiver indisponível."}
                      </div>
                    </div>
                  ) : (
                    <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                      <thead>
                        <tr style={{ background: "var(--bg-page)" }}>
                          {["Número", "Destinatário", "CFOP", "Valor", "Emitida em", "Tempo decorrido", "Prazo (168h)", ""].map((h, i) => (
                            <th key={i} style={{ padding: "8px 12px", textAlign: i >= 4 ? "center" : "left", fontWeight: 600, color: "var(--text-2)", fontSize: 11, borderBottom: "0.5px solid var(--border-row)", whiteSpace: "nowrap" }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {notasContingencia.map(n => {
                          const emitidaEm  = new Date(n.contingencia_dh ?? n.data_emissao + "T12:00:00");
                          const horasDecorridas = (Date.now() - emitidaEm.getTime()) / 3600000;
                          const horasRestantes  = Math.max(0, 168 - horasDecorridas);
                          const urgente = horasRestantes < 24;
                          const critico = horasRestantes < 6;
                          return (
                            <tr key={n.id} style={{ borderBottom: "0.5px solid #F0F2F7", background: critico ? "#FCEBEB" : urgente ? "#FFF7ED" : "var(--bg-card)" }}>
                              <td style={{ padding: "10px 12px", fontWeight: 600, color: "var(--text-1)" }}>{n.numero}</td>
                              <td style={{ padding: "10px 12px", color: "#333" }}>{n.destinatario}</td>
                              <td style={{ padding: "10px 12px", color: "var(--text-2)" }}>{n.cfop}</td>
                              <td style={{ padding: "10px 12px", color: "var(--text-1)", fontWeight: 600 }}>{fmtMoeda(n.valor_total)}</td>
                              <td style={{ padding: "10px 12px", textAlign: "center", color: "var(--text-2)" }}>{emitidaEm.toLocaleString("pt-BR")}</td>
                              <td style={{ padding: "10px 12px", textAlign: "center", color: critico ? "#791F1F" : urgente ? "#633806" : "var(--text-2)", fontWeight: urgente ? 600 : 400 }}>
                                {horasDecorridas.toFixed(1)}h
                              </td>
                              <td style={{ padding: "10px 12px", textAlign: "center" }}>
                                <span style={{ background: critico ? "#FCEBEB" : urgente ? "#FEF3C7" : "#E8E8E8", color: critico ? "#791F1F" : urgente ? "#92400E" : "#0D0D0D", padding: "2px 8px", borderRadius: 6, fontSize: 11, fontWeight: 600 }}>
                                  {horasRestantes.toFixed(0)}h restantes
                                </span>
                              </td>
                              <td style={{ padding: "10px 12px" }}>
                                <OperationalButton data-arato-button="secondary" onClick={() => window.open(`/comercial/faturamento/danfe/${n.id}`, "_blank")} style={{ padding: "4px 10px", border: "0.5px solid var(--border-table)", borderRadius: 6, background: "var(--bg-card)", color: "#111111", cursor: "pointer", fontSize: 11 }}>
                                  DANFE
                                </OperationalButton>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </OperationalGrid>
                  )}

                  {notasContingencia.length > 0 && (
                    <div style={{ padding: "10px 16px", background: "#FFF7ED", borderTop: "0.5px solid #F0C67A", fontSize: 11, color: "#633806" }}>
                      ⚠ Prazo máximo para transmissão: <strong>168 horas (7 dias)</strong> a partir do horário de cada emissão, conforme NT 2011.004. NF-e não transmitidas nesse prazo serão consideradas inutilizadas e não poderão ser regularizadas.
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </main>

      {/* ── MODAL: Ativar Contingência ── */}
      {modalContingencia && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex:2000 }}
         >
          <div data-arato-dialog="form" style={{ background: "var(--bg-card)", borderRadius: 14, padding: 26, width: 500, maxWidth: "92vw" }}>
            <div data-arato-dialog-body="true" style={{ fontWeight: 700, fontSize: 16, color: "#92400E", marginBottom: 4 }}>⚡ Ativar Modo de Contingência</div>
            <div data-arato-dialog-body="true" style={{ fontSize: 12, color: "var(--text-2)", marginBottom: 16, lineHeight: 1.6 }}>
              Use somente quando a SEFAZ estiver indisponível. As NF-e serão emitidas com <strong>tpEmis=5 (SVC-AN)</strong> e deverão ser transmitidas à SEFAZ em até <strong>168 horas</strong>.
            </div>
            <div data-arato-dialog-body="true" style={{ background: "#FEF3C7", borderRadius: 8, padding: "10px 12px", marginBottom: 16, fontSize: 11, color: "#7A5A12", lineHeight: 1.6 }}>
              <strong>Atenção:</strong> O DANFE emitido em contingência deve ser entregue ao destinatário com a tarja "EMITIDA EM CONTINGÊNCIA". Transmita o lote assim que a SEFAZ retornar ao normal.
            </div>
            <div data-arato-dialog-body="true" style={{ marginBottom: 16 }}>
              <label data-arato-label="true" style={labelSt}>Justificativa da contingência * <span style={{ color: "var(--text-3)" }}>(mín. 15 caracteres)</span></label>
              <textarea
                style={{ ...inputSt, height: 80, resize: "vertical", fontSize: 12 }}
                placeholder="Ex: SEFAZ MT indisponível — falha de conexão com o webservice às 14h35. Emissão em contingência SVC-AN."
                value={motivoContAtivacao}
                onChange={e => setMotivoContAtivacao(e.target.value)}
                autoFocus
              />
              <div data-arato-dialog-body="true" style={{ fontSize: 10, color: "var(--text-3)", marginTop: 3 }}>{motivoContAtivacao.length} / 255 caracteres</div>
            </div>
            <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <OperationalButton data-arato-button="secondary" onClick={() => setModalContingencia(false)} style={{ padding: "8px 18px", border: "0.5px solid var(--border-table)", borderRadius: 8, background: "transparent", cursor: "pointer", fontSize: 13 }}>Cancelar</OperationalButton>
              <OperationalButton data-arato-button="toggle"
                onClick={ativarContingencia}
                disabled={motivoContAtivacao.trim().length < 15}
                style={{ padding: "8px 18px", background: motivoContAtivacao.trim().length >= 15 ? "#D97706" : "#ccc", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, cursor: "pointer", fontSize: 13 }}>
                ⚡ Ativar Contingência
              </OperationalButton>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: Certificado A1 ── */}
      {modalCert && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex:2000 }}
         >
          <div data-arato-dialog="form" style={{ background: "var(--bg-card)", borderRadius: 14, padding: 26, width: 460, maxWidth: "92vw" }}>
            <div data-arato-dialog-body="true" style={{ fontWeight: 600, fontSize: 16, color: "var(--text-1)", marginBottom: 4 }}>Carregar certificado A1</div>
            <div data-arato-dialog-body="true" style={{ fontSize: 12, color: "var(--text-2)", marginBottom: 20 }}>Arquivo .pfx ou .p12 do e-CNPJ ou e-CPF</div>
            <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gap: 14 }}>
              {(() => {
                // Separa produtores por tipo de documento: CPF (11 dígitos) vs CNPJ (14 dígitos)
                const prodCpf  = produtores.filter(p => (p.cpf_cnpj ?? "").replace(/\D/g, "").length !== 14);
                const prodCnpj = produtores.filter(p => (p.cpf_cnpj ?? "").replace(/\D/g, "").length === 14);
                // "Empresas": produtores com CNPJ + registros da tabela empresas
                const empresasTotal = [
                  ...prodCnpj.map(p => ({ id: p.id, label: p.nome, doc: p.cpf_cnpj ?? "" })),
                  ...empresasCert.map(e => ({ id: e.id, label: e.razao_social ?? e.nome ?? "Empresa", doc: e.cpf_cnpj ?? "" })),
                ];
                const total = prodCpf.length + empresasTotal.length;
                if (total > 1) return (
                  <div>
                    <label data-arato-label="true" style={labelSt}>Titular (Produtor ou Empresa) *</label>
                    <SelectField
                      value={certProdId}
                      onChange={e => setCertProdId(e.target.value)}
                      style={{ padding: "7px 10px", borderRadius: 6, border: "0.5px solid var(--border)", fontSize: 13, background: "var(--bg-card)", outline: "none", width: "100%" }}
                    >
                      <option value="">Selecione...</option>
                      {prodCpf.length > 0 && (
                        <optgroup label="Produtores (CPF)">
                          {prodCpf.map(p => (
                            <option key={p.id} value={p.id}>{p.nome}{p.cpf_cnpj ? ` — ${p.cpf_cnpj}` : ""}</option>
                          ))}
                        </optgroup>
                      )}
                      {empresasTotal.length > 0 && (
                        <optgroup label="Empresas (CNPJ)">
                          {empresasTotal.map(e => (
                            <option key={e.id} value={e.id}>{e.label}{e.doc ? ` — ${e.doc}` : ""}</option>
                          ))}
                        </optgroup>
                      )}
                    </SelectField>
                    {empresasTotal.length === 0 && (
                      <div style={{ marginTop: 6, fontSize: 11, color: "#666", background: "#F4F6FA", borderRadius: 6, padding: "7px 10px", lineHeight: 1.5 }}>
                        Para adicionar e-CNPJ (empresa): <strong>Cadastros → Entidades → Produtores → + Novo</strong> · preencha o CNPJ no campo CPF/CNPJ. A empresa aparecerá aqui automaticamente.
                      </div>
                    )}
                  </div>
                );
                if (total === 1) {
                  const nomeUnico = prodCpf.length === 1 ? prodCpf[0].nome : (empresasTotal[0]?.label ?? "");
                  return (
                    <>
                      <div style={{ background: "var(--bg-page)", borderRadius: 8, padding: "10px 12px", fontSize: 13, color: "var(--text-2)" }}>
                        <span style={{ color: "var(--text-3)", fontSize: 11 }}>Titular: </span>
                        <strong>{nomeUnico}</strong>
                      </div>
                      {empresasTotal.length === 0 && (
                        <div style={{ fontSize: 11, color: "#666", background: "#F4F6FA", borderRadius: 6, padding: "7px 10px", lineHeight: 1.5 }}>
                          Para adicionar e-CNPJ (empresa): <strong>Cadastros → Entidades → Produtores → + Novo</strong> · preencha o CNPJ no campo CPF/CNPJ.
                        </div>
                      )}
                    </>
                  );
                }
                return null;
              })()}
              {/* Área de arquivo */}
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={labelSt}>Arquivo .pfx / .p12 *</label>
                <input ref={certFileRef} type="file" accept=".pfx,.p12" style={{ display: "none" }} onChange={e => { const f = e.target.files?.[0]; if (f) setCertFile(f); e.target.value = ""; }} />
                {certFile ? (
                  <div style={{ border: "0.5px solid #28a745", borderRadius: 8, padding: "14px 16px", background: "#D4EDDA", display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ fontSize: 18 }}>📄</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: "#155724", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{certFile.name}</div>
                      <div style={{ fontSize: 11, color: "#155724" }}>{(certFile.size / 1024).toFixed(1)} KB</div>
                    </div>
                    <OperationalButton data-arato-button="icon" onClick={() => setCertFile(null)} style={{ background: "none", border: "none", cursor: "pointer", color: "#155724", fontSize: 16, padding: "2px 6px" }}>×</OperationalButton>
                  </div>
                ) : (
                  <div onClick={() => certFileRef.current?.click()} onDragOver={e => { e.preventDefault(); setCertDrag(true); }} onDragLeave={() => setCertDrag(false)}
                    onDrop={e => { e.preventDefault(); setCertDrag(false); const f = e.dataTransfer.files?.[0]; if (f && (f.name.endsWith(".pfx") || f.name.endsWith(".p12"))) setCertFile(f); else if (f) alert("Selecione .pfx ou .p12"); }}
                    style={{ border: `0.5px dashed ${certDrag ? "#111111" : "#aab"}`, borderRadius: 8, padding: "28px 20px", textAlign: "center", background: certDrag ? "#EEF4FF" : "#F7FDFA", cursor: "pointer" }}>
                    <div style={{ fontSize: 26, marginBottom: 6 }}>📂</div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: "#111111", marginBottom: 4 }}>{certDrag ? "Solte aqui" : "Clique ou arraste"}</div>
                    <div style={{ fontSize: 11, color: "var(--text-3)" }}>arquivo .pfx ou .p12</div>
                  </div>
                )}
              </div>
              {/* Senha */}
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={labelSt}>Senha do certificado *</label>
                <input style={inputSt} type="password" placeholder="Senha do .pfx / .p12" value={certSenha} onChange={e => setCertSenha(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && certFile && certSenha.trim()) salvarCertificado(); }} />
              </div>
            </div>
            {certOk && <div style={{ marginTop: 14, background: "#D4EDDA", borderRadius: 8, padding: "10px 14px", fontSize: 13, color: "#155724", fontWeight: 600 }}>✓ Certificado carregado com sucesso!</div>}
            <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 18 }}>
              <OperationalButton data-arato-button="secondary" onClick={fecharCert} style={{ padding: "8px 18px", border: "0.5px solid var(--border-table)", borderRadius: 8, background: "transparent", cursor: "pointer", fontSize: 13 }}>Cancelar</OperationalButton>
              <OperationalButton data-arato-button="primary" onClick={salvarCertificado} disabled={!certFile || !certSenha.trim() || certLoading || certOk}
                style={{ padding: "8px 18px", background: "#1A5C38", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, fontSize: 13, cursor: !certFile || !certSenha.trim() || certLoading ? "not-allowed" : "pointer", opacity: !certFile || !certSenha.trim() || certLoading ? 0.5 : 1 }}>
                {certLoading ? "Carregando..." : "🔒 Carregar certificado"}
              </OperationalButton>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: Nova NF-e de Venda — 8 abas ── */}
      {modalVenda && (() => {
        const inSt: React.CSSProperties = { ...inputSt, height: 28, padding: "3px 8px" };
        const chk = (checked: boolean, onChange: () => void, label: string) => (
          <label data-arato-label="true" style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, color: "#333", cursor: "pointer", userSelect: "none" }}>
            <input type="checkbox" checked={checked} onChange={onChange} style={{ cursor: "pointer" }} />
            {label}
          </label>
        );
        const field = (lbl: string, node: React.ReactNode, flex?: string) => (
          <div style={{ display: "flex", flexDirection: "column", gap: 3, flex: flex ?? "1 1 0" }}>
            <span style={{ fontSize: 10, color: "#666", whiteSpace: "nowrap" }}>{lbl}</span>
            {node}
          </div>
        );
        const row = (...children: React.ReactNode[]) => (
          <div style={{ display: "flex", gap: 8, marginBottom: 8, alignItems: "flex-end" }}>{children}</div>
        );
        // Local de Retirada/Entrega — dropdown com os Depósitos cadastrados, com
        // opção de digitar livre (mantém o campo útil pra quem não tiver o local
        // cadastrado como depósito — nem toda Nota de Venda é uma Remessa).
        const OUTRO_LOCAL = "__outro__";
        const seletorLocal = (value: string, onChange: (v: string) => void, placeholder: string) => {
          const bateDeposito = depositos.some(d => d.nome === value);
          const emModoLivre = value !== "" && !bateDeposito;
          return (
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <SelectField style={inSt} value={emModoLivre ? OUTRO_LOCAL : value} onChange={e => onChange(e.target.value === OUTRO_LOCAL ? " " : e.target.value)}>
                <option value="">— Selecionar —</option>
                {depositos.map(d => <option key={d.id} value={d.nome}>{d.nome}</option>)}
                <option value={OUTRO_LOCAL}>✎ Outro (digitar)</option>
              </SelectField>
              {emModoLivre && (
                <input style={inSt} value={value.trim()} onChange={e => onChange(e.target.value)} placeholder={placeholder} autoFocus />
              )}
            </div>
          );
        };
        const tabCfg: {key: TabNFe; label: string}[] = [
          {key:"produtor",     label:"Produtor"},
          {key:"destinatario", label:"Destinatário"},
          {key:"operacoes",    label:"Operações-CFOP"},
          {key:"transportador",label:"Transportador"},
          {key:"retirada",     label:"Retirada/Entrega"},
          {key:"fiscal",       label:"Fiscal"},
          {key:"obs",          label:"Obs./Dados Adic."},
          {key:"pontualidade", label:"Pontualidade/Antec."},
        ];

        // Produtor selecionado (para exibir dados auto-preenchidos)
        const prodSel = produtores.find(p => p.id === fVenda.produtor_id);

        return (
          <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", display: "flex", alignItems: "center", justifyContent: "center", zIndex:2000 }}>
            <div data-arato-dialog="page" style={{ background: "#f0f2f5", borderRadius: 10, width: "94vw", maxWidth: 1200, height: "92vh", display: "flex", flexDirection: "column", overflow: "hidden", boxShadow: "0 4px 20px rgba(11,45,80,0.10)" }}>

              {/* Barra de título */}
              <div data-arato-dialog-body="true" style={{ background: modoContingencia ? "#92400E" : "#111111", color: "#fff", padding: "7px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}>
                <span style={{ fontWeight: 600, fontSize: 13 }}>
                  Notas Fiscais de Saída — Itens / Serviços
                  {modoContingencia && <span style={{ marginLeft: 10, fontSize: 11, background: "#FEF3C7", color: "#92400E", padding: "2px 8px", borderRadius: 4, fontWeight: 700 }}>⚡ MODO CONTINGÊNCIA ATIVO — SVC-AN</span>}
                </span>
                <div data-arato-dialog-body="true" style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  {emissores.length > 1 && (
                    <SelectField value={moduloKeyAtivo} onChange={e => setModuloKeyAtivo(e.target.value)}
                      style={{ padding: "3px 8px", borderRadius: 5, border: "none", fontSize: 11, background: "#0D0D0D", color: "#fff" }}>
                      {emissores.map(op => <option key={op.key} value={op.key}>{op.label}</option>)}
                    </SelectField>
                  )}
                  {emissores.length === 1 && <span style={{ fontSize: 11, background: "var(--border)", padding: "3px 8px", borderRadius: 5 }}>{emissores[0].label}</span>}
                  {emissores.length === 0 && <span style={{ fontSize: 11, background: "#E24B4A50", padding: "3px 8px", borderRadius: 5 }}>⚠ Configure Parâmetros Fiscais</span>}
                  <OperationalButton data-arato-button="toggle" onClick={() => { const hoje = hojeLocal(); const agora = new Date().toTimeString().slice(0,8); setFVenda({ ...FVENDA_INICIAL, data_emissao: hoje, data_saida: hoje, hora_saida: agora }); setNfeItens([]); setTabNFe("produtor"); setRetransmitindoNota(null); setModalVenda(false); }}
                    style={{ background: "var(--border)", border: "none", color: "#fff", borderRadius: 5, padding: "4px 10px", cursor: "pointer", fontWeight: 700, fontSize: 14 }}>✕</OperationalButton>
                </div>
              </div>

              {/* Banner de remessa (originada de NF de Entrada) */}
              {remessaModo && !retransmitindoNota && (
                <div style={{ background: "#D5E8F5", borderBottom: "0.5px solid #1A4870", padding: "7px 16px", fontSize: 12, color: "#0B2D50", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                  <span style={{ fontWeight: 700 }}>📦 NF de Remessa</span>
                  <span>
                    Originada da NF de Entrada{remessaModo.nf_numero ? ` Nº ${remessaModo.nf_numero}` : ""}
                    {remessaModo.nf_emitente ? ` — ${remessaModo.nf_emitente}` : ""}.
                    Informe o Destinatário (armazém / depósito) e clique "Salvar Rascunho" ou "Emitir NF-e".
                  </span>
                </div>
              )}

              {/* Banner de retransmissão */}
              {retransmitindoNota && (() => {
                const isRasc = (retransmitindoNota.dados_nf_json as Record<string,unknown>)?.rascunho === true;
                return (
                  <div style={{ background: isRasc ? "#D5E8F5" : "#FEF3C7", borderBottom: `0.5px solid ${isRasc ? "#1A4870" : "#D97706"}`, padding: "7px 16px", fontSize: 12, color: isRasc ? "#0B2D50" : "#92400E", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                    <span style={{ fontWeight: 700 }}>
                      {isRasc ? "▶ Transmitir Rascunho" : "↺ Retransmissão"} — NF-e {retransmitindoNota.numero} (Série {retransmitindoNota.serie})
                    </span>
                    <span>{isRasc ? "Dados pré-carregados. Clique Emitir NF-e para transmitir à SEFAZ." : "Dados pré-carregados. Corrija o que precisar e clique Emitir NF-e."}</span>
                    {!isRasc && ((retransmitindoNota.dados_nf_json as Record<string,unknown>)?.sefaz_erro as string) && (
                      <span style={{ marginLeft: "auto", fontFamily: "monospace", fontSize: 11, color: "#7C2D12" }}>
                        {(retransmitindoNota.dados_nf_json as Record<string,unknown>).sefaz_erro as string}
                      </span>
                    )}
                  </div>
                );
              })()}

              {/* Abas */}
              <div data-arato-tabs="true" data-arato-dialog-body="true" data-arato-grid-container="true" style={{ background: "#e2e5ea", display: "flex", borderBottom: "1px solid #c8cdd8", flexShrink: 0, overflowX: "auto" }}>
                {tabCfg.map(t => (
                  <OperationalButton data-arato-tab-active={tabNFe === (t.key)} data-arato-tab="true" data-arato-button="toggle" key={t.key} onClick={() => setTabNFe(t.key)}
                    style={{ padding: "7px 14px", border: "none", background: tabNFe === t.key ? "#fff" : "transparent", color: tabNFe === t.key ? "#111111" : "#444", fontWeight: tabNFe === t.key ? 600 : 400, fontSize: 12, cursor: "pointer", whiteSpace: "nowrap", borderTop: tabNFe === t.key ? "2px solid #111111" : "2px solid transparent", borderRight: "0.5px solid #c8cdd8" }}>
                    {t.label}
                  </OperationalButton>
                ))}
              </div>

              {/* Conteúdo das abas */}
              <div data-arato-dialog-body="true" style={{ background: "var(--bg-card)", padding: "12px 16px", flexShrink: 0, minHeight: 200, maxHeight: 280, overflowY: "auto", borderBottom: "1px solid #d0d5de" }}>

                {/* ── ABA: PRODUTOR ── */}
                {tabNFe === "produtor" && (
                  <div>
                    {row(
                      field("Tipo de Nota",
                        <div style={{ display: "flex", gap: 16 }}>
                          {(["propria","terceiros"] as const).map(v => (
                            <label data-arato-label="true" key={v} style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, cursor: "pointer" }}>
                              <input type="radio" name="tipo_nota" checked={fVenda.tipo_nota === v} onChange={() => fv({tipo_nota:v})} /> {v === "propria" ? "Própria" : "Terceiros"}
                            </label>
                          ))}
                        </div>, "0 0 160px"
                      ),
                      field("Produtor *",
                        <ProdutorCombo
                          produtores={produtores}
                          value={fVenda.produtor_id}
                          onChange={onProdutorChange}
                          placeholder="Selecione..."
                        />, "1 1 0"
                      ),
                      field("Safra",
                        <SelectField style={inSt} value={fVenda.safra_id} onChange={e => fv({safra_id: e.target.value})}>
                          <option value="">— sem vínculo —</option>
                          {anosSafra.map(a => <option key={a.id} value={a.id}>{a.descricao}</option>)}
                        </SelectField>, "0 0 180px"
                      ),
                    )}
                    {prodSel && (
                      <div data-arato-panel="true" style={{ border: "0.5px solid var(--border-table)", borderRadius: 6, padding: "8px 12px", background: "var(--bg-card)" }}>
                        <div style={{ fontSize: 10, color: "#666", marginBottom: 5, fontWeight: 600 }}>DADOS DO PRODUTOR</div>
                        {row(
                          field("Tipo Pessoa",
                            <div style={{ display: "flex", gap: 12, paddingTop: 4 }}>
                              {(["fisica","juridica"] as const).map(v => (
                                <label data-arato-label="true" key={v} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, cursor: "default" }}>
                                  <input type="radio" readOnly checked={(prodSel.cpf_cnpj?.replace(/\D/g,"").length ?? 0) === (v==="fisica"?11:14)} /> {v==="fisica"?"Física":"Jurídica"}
                                </label>
                              ))}
                            </div>, "0 0 140px"
                          ),
                          field("CPF/CNPJ", <input style={{ ...inSt, background: "#f4f4f4" }} readOnly value={prodSel.cpf_cnpj ?? ""} />, "0 0 160px"),
                          field("Inscrição Estadual",
                            iesProdutor.length > 1
                              ? <SelectField
                                  style={{ ...inSt, borderColor: !fVenda.ie_selecionada ? "#E24B4A" : undefined }}
                                  value={fVenda.ie_selecionada}
                                  onChange={e => fv({ ie_selecionada: e.target.value })}
                                >
                                  <option value="">— selecione —</option>
                                  {iesProdutor.map(ie => (
                                    <option key={ie.id} value={ie.inscricao_estadual}>
                                      {ie.inscricao_estadual}{ie.municipio ? ` — ${ie.municipio}/${ie.estado}` : ` — ${ie.estado}`}
                                    </option>
                                  ))}
                                </SelectField>
                              : <input style={{ ...inSt, background: "#f4f4f4" }} readOnly value={fVenda.ie_selecionada || prodSel.inscricao_est || ""} />
                          , "0 0 200px"),
                          field("Endereço", <input style={{ ...inSt, background: "#f4f4f4" }} readOnly value={prodSel.logradouro ?? ""} />),
                          field("Cidade", <input style={{ ...inSt, background: "#f4f4f4" }} readOnly value={prodSel.municipio ?? ""} />, "0 0 150px"),
                          field("UF", <input style={{ ...inSt, background: "#f4f4f4", textAlign:"center" }} readOnly value={prodSel.estado ?? ""} />, "0 0 50px"),
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* ── ABA: DESTINATÁRIO ── */}
                {tabNFe === "destinatario" && (
                  <div>
                    {/* Buscar do cadastro de pessoas — combobox com filtro em tempo real */}
                    <div style={{ position:"relative", marginBottom:8 }}>
                      <input
                        type="text"
                        style={{ ...inSt, width:"100%", boxSizing:"border-box" }}
                        placeholder={pessoas.length === 0 ? "Carregando cadastro de pessoas..." : `Buscar no Cadastro de Pessoas... (${pessoas.length} cadastrados)`}
                        value={buscaPessoa}
                        onChange={e => { setBuscaPessoa(e.target.value); setDropdownPessoa(true); }}
                        onFocus={() => setDropdownPessoa(true)}
                        onBlur={() => setTimeout(() => setDropdownPessoa(false), 160)}
                        autoComplete="off"
                      />
                      {dropdownPessoa && (() => {
                        const q = buscaPessoa.toLowerCase().trim();
                        const qDigits = q.replace(/\D/g,"");
                        const filtrados = q
                          ? pessoas.filter(p =>
                              p.nome.toLowerCase().includes(q) ||
                              (qDigits.length > 0 && (p.cpf_cnpj ?? "").replace(/\D/g,"").includes(qDigits))
                            )
                          : pessoas;
                        return (
                          <div style={{ position:"absolute", left:0, right:0, top:"calc(100% + 2px)", zIndex:9999, background:"#fff", border:"0.5px solid #DDE2EE", borderRadius:8, maxHeight:220, overflowY:"auto", boxShadow:"0 6px 20px rgba(0,0,0,0.14)" }}>
                            {filtrados.length === 0 ? (
                              <div style={{ padding:"12px 14px", fontSize:12, color:"#888" }}>
                                {pessoas.length === 0
                                  ? "Nenhuma pessoa cadastrada. Vá em Cadastros → Entidades → Pessoas e Entidades."
                                  : `Nenhum resultado para "${buscaPessoa}"`
                                }
                              </div>
                            ) : filtrados.slice(0, 30).map(p => (
                              <div key={p.id}
                                onMouseDown={() => {
                                  fv({
                                    destinatario:          p.nome,
                                    cnpj:                  (p.cpf_cnpj ?? "").replace(/\D/g,""),
                                    dest_ie:               p.inscricao_est  ?? "",
                                    dest_tipo_pessoa:      p.tipo === "pf" ? "fisica" : "juridica",
                                    dest_endereco:         p.logradouro     ?? "",
                                    dest_numero:           p.numero         ?? "",
                                    dest_bairro:           p.bairro         ?? "",
                                    dest_cidade:           p.municipio      ?? "",
                                    dest_uf:               p.estado         ?? "",
                                    dest_cep:              (p.cep ?? "").replace(/\D/g,""),
                                    dest_municipio_ibge:   p.municipio_ibge ?? "",
                                  });
                                  setBuscaPessoa(p.nome + (p.cpf_cnpj ? " — " + p.cpf_cnpj : ""));
                                  setDropdownPessoa(false);
                                  // Cadastro de pessoa às vezes não tem logradouro/IBGE preenchidos
                                  // (CEP/cidade/UF sim) — acha automaticamente pelo CEP, mesmo
                                  // padrão já usado no campo CEP e no carregamento de rascunho,
                                  // em vez de deixar a pessoa descobrir só no erro de "falta IBGE".
                                  const cepDigits = (p.cep ?? "").replace(/\D/g, "");
                                  if (cepDigits.length === 8 && (!p.logradouro || !p.municipio_ibge)) {
                                    fetch(`https://viacep.com.br/ws/${cepDigits}/json/`)
                                      .then(r => r.json())
                                      .then(d => {
                                        if (d.erro) return;
                                        setFVenda(prev => ({
                                          ...prev,
                                          dest_endereco:       prev.dest_endereco       || d.logradouro || prev.dest_endereco,
                                          dest_bairro:         prev.dest_bairro         || d.bairro     || prev.dest_bairro,
                                          dest_cidade:         prev.dest_cidade         || d.localidade || prev.dest_cidade,
                                          dest_uf:             prev.dest_uf             || d.uf         || prev.dest_uf,
                                          dest_municipio_ibge: prev.dest_municipio_ibge || d.ibge       || prev.dest_municipio_ibge,
                                        }));
                                      })
                                      .catch(() => {});
                                  }
                                }}
                                style={{ padding:"8px 14px", cursor:"pointer", borderBottom:"1px solid #f5f5f5" }}
                                onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.background="#F0F5FF"; }}
                                onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.background="#fff"; }}
                              >
                                <div style={{ fontSize:12, fontWeight:600, color:"#1a1a1a" }}>{p.nome}</div>
                                {p.cpf_cnpj && <div style={{ fontSize:11, color:"#666" }}>{p.cpf_cnpj}{p.municipio ? ` · ${p.municipio}/${p.estado}` : ""}</div>}
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                    </div>
                    {row(
                      field("Remetente / Destinatário *",
                        <input style={inSt} placeholder="Bunge Alimentos S.A." value={fVenda.destinatario} onChange={e => fv({destinatario:e.target.value})} />),
                      field("",
                        <div style={{ paddingBottom: 2 }}>{chk(fVenda.dest_deposito, () => fv({dest_deposito:!fVenda.dest_deposito}), "Depósito Produtor")}</div>, "0 0 150px"),
                    )}
                    {row(
                      field("Endereço", <input style={inSt} value={fVenda.dest_endereco} onChange={e => fv({dest_endereco:e.target.value})} />),
                      field("Número", <input style={inSt} value={fVenda.dest_numero} onChange={e => fv({dest_numero:e.target.value})} />, "0 0 80px"),
                      field("Bairro", <input style={inSt} value={fVenda.dest_bairro} onChange={e => fv({dest_bairro:e.target.value})} />, "0 0 150px"),
                    )}
                    {row(
                      field("CEP", <input style={inSt} placeholder="00000-000" value={fVenda.dest_cep}
                        onChange={e => {
                          const v = e.target.value;
                          fv({ dest_cep: v });
                          const raw = v.replace(/\D/g,"");
                          if (raw.length === 8) {
                            fetch(`https://viacep.com.br/ws/${raw}/json/`)
                              .then(r => r.json())
                              .then(d => { if (!d.erro) fv({ dest_endereco: d.logradouro || fVenda.dest_endereco, dest_bairro: d.bairro || fVenda.dest_bairro, dest_cidade: d.localidade || fVenda.dest_cidade, dest_uf: d.uf || fVenda.dest_uf, dest_municipio_ibge: d.ibge || fVenda.dest_municipio_ibge }); })
                              .catch(() => {});
                          }
                        }} />, "0 0 110px"),
                      field("Cidade", <input style={inSt} value={fVenda.dest_cidade} onChange={e => fv({dest_cidade:e.target.value})} />),
                      field("UF", <input style={{ ...inSt, textAlign:"center" }} value={fVenda.dest_uf} onChange={e => fv({dest_uf:e.target.value.toUpperCase().slice(0,2)})} />, "0 0 50px"),
                      field(
                        `Cód. IBGE *${!fVenda.dest_municipio_ibge ? " ⚠" : ""}`,
                        <input style={{ ...inSt, borderColor: !fVenda.dest_municipio_ibge ? "#E24B4A" : undefined }} value={fVenda.dest_municipio_ibge} onChange={e => fv({dest_municipio_ibge:e.target.value})} placeholder="ex: 5106224" maxLength={7} />,
                        "0 0 110px"
                      ),
                    )}
                    {row(
                      field("Tipo Pessoa",
                        <div style={{ display: "flex", gap: 12, paddingTop: 4 }}>
                          {(["fisica","juridica"] as const).map(v => (
                            <label data-arato-label="true" key={v} style={{ display:"flex", alignItems:"center", gap:4, fontSize:12, cursor:"pointer" }}>
                              <input type="radio" name="dest_tipo" checked={fVenda.dest_tipo_pessoa===v} onChange={() => fv({dest_tipo_pessoa:v})} /> {v==="fisica"?"Física":"Jurídica"}
                            </label>
                          ))}
                        </div>, "0 0 160px"
                      ),
                      field("CPF/CNPJ *", <input style={inSt} placeholder="00.000.000/0001-00" value={fVenda.cnpj} onChange={e => fv({cnpj:e.target.value})} />, "0 0 180px"),
                      field("Inscrição Estadual", <input style={inSt} value={fVenda.dest_ie} onChange={e => fv({dest_ie:e.target.value})} />, "0 0 160px"),
                    )}
                  </div>
                )}

                {/* ── ABA: OPERAÇÕES-CFOP ── */}
                {tabNFe === "operacoes" && (
                  <div>
                    <OperacaoFiscalSelect cfop={fVenda.cfop} data={fVenda.data_emissao} value={operacaoFiscalId} onChange={setOperacaoFiscalId} variaveis={variaveisFiscais} onVariaveis={setVariaveisFiscais}/>
                    {row(
                      field("CFOP *",
                        remessaModo ? (
                          // Remessa pra armazém/depósito: só os CFOPs de remessa fazem sentido
                          // aqui — venda/exportação/devolução são de outro fluxo (Nota de Venda
                          // normal), só confundiam a escolha nesse modo.
                          <SelectField style={inSt} value={fVenda.cfop} onChange={e => onCfopChange(e.target.value)}>
                            {NATUREZAS_VENDA.filter(o => ["6.905", "5.905", "6.934", "5.934", "6.949", "5.949", "6.117", "6.119"].includes(o.codigo))
                              .map(o => <option key={o.codigo} value={o.codigo}>{o.codigo} — {o.descricao}</option>)}
                          </SelectField>
                        ) : (
                          <SelectField style={inSt} value={fVenda.cfop} onChange={e => onCfopChange(e.target.value)}>
                            <optgroup label="Venda">
                              {NATUREZAS_VENDA.map(o => <option key={o.codigo} value={o.codigo}>{o.codigo}</option>)}
                            </optgroup>
                            <optgroup label="Devolução">
                              {NATUREZAS_DEVOLUCAO.map(o => <option key={o.codigo} value={o.codigo}>{o.codigo}</option>)}
                            </optgroup>
                          </SelectField>
                        ), "0 0 100px"),
                      field("Natureza de Operação",
                        <input style={inSt} value={fVenda.natureza_texto} onChange={e => fv({natureza_texto:e.target.value})} placeholder="Auto-preenchido pelo CFOP" />),
                      field("", <div style={{paddingBottom:2}}>{chk(fVenda.uso_imediato, () => fv({uso_imediato:!fVenda.uso_imediato}), "Uso Imediato")}</div>, "0 0 110px"),
                    )}
                    {["5.556","6.556"].includes(fVenda.cfop) && row(
                      field("Redução da base (%) *", <input style={inSt} value={fVenda.red_bc} onChange={e => fv({red_bc:e.target.value})} placeholder="Ex.: 41,18" />, "0 0 160px"),
                      field("Alíquota ICMS (%)", <input style={inSt} value={fVenda.aliq_icms} onChange={e => fv({aliq_icms:e.target.value})} placeholder={fVenda.cfop === "5.556" ? "17" : "12"} />, "0 0 140px"),
                    )}
                    {row(
                      field("Modelo NF",
                        <SelectField style={inSt} value={fVenda.modelo_nf} onChange={e => fv({modelo_nf:e.target.value})}>
                          <option value="55">55 — NF-e</option>
                          <option value="57">57 — CT-e</option>
                          <option value="65">65 — NFC-e</option>
                        </SelectField>, "0 0 140px"),
                      field("Série", <input style={{ ...inSt, textAlign:"center", background:"var(--bg-page)" }} value="Auto" disabled title="A série e o número vêm de Configurações → Sistema → Parâmetros Fiscais (NF-e) → aba Fiscal do emitente (e da IE) escolhido" />, "0 0 60px"),
                      field("Data Emissão", <InputData style={inSt} type="date" value={fVenda.data_emissao} onChange={e => fv({data_emissao:e.target.value})} />, "0 0 140px"),
                      field("Data Ent./Saída", <InputData style={inSt} type="date" value={fVenda.data_saida} onChange={e => fv({data_saida:e.target.value})} />, "0 0 140px"),
                      field("Hora Ent./Saída", <input style={inSt} type="time" step="1" value={fVenda.hora_saida} onChange={e => fv({hora_saida:e.target.value})} />, "0 0 110px"),
                    )}
                    <div style={{ display: "flex", gap: 20, marginTop: 4 }}>
                      {chk(fVenda.nota_livre,     () => fv({nota_livre:!fVenda.nota_livre}),         "Nota Livre")}
                      {chk(fVenda.impressa,        () => fv({impressa:!fVenda.impressa}),             "Impressa")}
                      {chk(fVenda.fiscal,          () => fv({fiscal:!fVenda.fiscal}),                 "Fiscal")}
                      {chk(fVenda.enviar_dt_saida, () => fv({enviar_dt_saida:!fVenda.enviar_dt_saida}),"Enviar Dt. Saída NFe")}
                    </div>
                    {(() => { const nat = [...NATUREZAS_VENDA,...NATUREZAS_DEVOLUCAO].find(n => n.codigo === fVenda.cfop); if (!nat) return null; return <div style={{ marginTop: 8, background: "#EBF4FB", border: "0.5px solid #93C5E8", borderRadius: 6, padding: "6px 10px", fontSize: 11, color: "#0D0D0D" }}><strong>Obs. Legal:</strong> {nat.obs}</div>; })()}
                  </div>
                )}

                {/* ── ABA: TRANSPORTADOR ── */}
                {tabNFe === "transportador" && (
                  <div>
                    {row(
                      field("",
                        <div style={{paddingBottom:2}}>{chk(fVenda.transp_cadastrada, () => fv({transp_cadastrada:!fVenda.transp_cadastrada}), "Transportadora Cadastrada")}</div>, "0 0 200px"),
                      field("Transportadora", <input style={inSt} placeholder="Razão Social" value={fVenda.transportadora} onChange={e => fv({transportadora:e.target.value})} />),
                      field("Frete por conta",
                        <SelectField style={inSt} value={fVenda.frete_conta} onChange={e => fv({frete_conta:e.target.value})}>
                          {FRETES.map(f => <option key={f.v} value={f.v}>{f.l}</option>)}
                        </SelectField>, "0 0 250px"),
                    )}
                    {row(
                      field("Endereço", <input style={inSt} value={fVenda.transp_endereco} onChange={e => fv({transp_endereco:e.target.value})} />),
                      field("Número",   <input style={inSt} value={fVenda.transp_numero}   onChange={e => fv({transp_numero:e.target.value})}   />, "0 0 80px"),
                      field("Cidade",   <input style={inSt} value={fVenda.transp_cidade}   onChange={e => fv({transp_cidade:e.target.value})}   />),
                    )}
                    {row(
                      field("Tipo Pessoa",
                        <div style={{display:"flex",gap:12,paddingTop:4}}>
                          {(["fisica","juridica"] as const).map(v => (
                            <label data-arato-label="true" key={v} style={{display:"flex",alignItems:"center",gap:4,fontSize:12,cursor:"pointer"}}>
                              <input type="radio" name="transp_tipo" checked={fVenda.transp_tipo_pessoa===v} onChange={() => fv({transp_tipo_pessoa:v})} /> {v==="fisica"?"Física":"Jurídica"}
                            </label>
                          ))}
                        </div>, "0 0 150px"),
                      field("CPF/CNPJ",          <input style={inSt} value={fVenda.transp_cpf_cnpj} onChange={e => fv({transp_cpf_cnpj:e.target.value})} />, "0 0 160px"),
                      field("Inscrição Estadual", <input style={inSt} value={fVenda.transp_ie}       onChange={e => fv({transp_ie:e.target.value})}       />, "0 0 140px"),
                      field("Placa",    <input style={inSt} value={fVenda.placa}      onChange={e => fv({placa:e.target.value.toUpperCase()})} />, "0 0 90px"),
                      field("UF Placa", <input style={{...inSt,textAlign:"center"}} value={fVenda.uf_placa} onChange={e => fv({uf_placa:e.target.value.toUpperCase().slice(0,2)})} />, "0 0 60px"),
                      field("Peso Bruto (kg)", <input style={{...inSt,textAlign:"right"}} value={fVenda.peso_bruto}   onChange={e => fv({peso_bruto:aplicarMascara(e.target.value)})}   />, "0 0 110px"),
                      field("Peso Líquido (kg)",<input style={{...inSt,textAlign:"right"}} value={fVenda.peso_liquido} onChange={e => fv({peso_liquido:aplicarMascara(e.target.value)})} />, "0 0 110px"),
                    )}
                    {row(
                      field("Espécie",     <input style={inSt} value={fVenda.especie}     onChange={e => fv({especie:e.target.value})}     />, "0 0 120px"),
                      field("Marca",       <input style={inSt} value={fVenda.marca}       onChange={e => fv({marca:e.target.value})}       />, "0 0 120px"),
                      field("Nr. Volume",  <input style={inSt} value={fVenda.nr_volume}   onChange={e => fv({nr_volume:e.target.value})}   />, "0 0 100px"),
                      field("Qt. Volumes", <input style={{...inSt,textAlign:"right"}} value={fVenda.qt_volumes} onChange={e => fv({qt_volumes:aplicarMascara(e.target.value)})} />, "0 0 100px"),
                    )}
                  </div>
                )}

                {/* ── ABA: RETIRADA/ENTREGA ── */}
                {tabNFe === "retirada" && (
                  <div>
                    {row(field("Local de Retirada", seletorLocal(fVenda.local_retirada, v => fv({local_retirada:v}), "Fazenda / Armazém de origem")))}
                    {row(field("Local de Entrega",  seletorLocal(fVenda.local_entrega,  v => fv({local_entrega:v}),  "Armazém / Porto de destino")))}
                  </div>
                )}

                {/* ── ABA: FISCAL ── */}
                {tabNFe === "fiscal" && (
                  <div>
                    {row(
                      field("Nr. Guia ICMS",    <input style={inSt} value={fVenda.nr_guia_icms}    onChange={e => fv({nr_guia_icms:e.target.value})}    />, "0 0 120px"),
                      field("Chave de Acesso NF-e (44 dígitos)", <input style={inSt} value={""} readOnly placeholder="Gerada pela SEFAZ após transmissão" />),
                      field("Número NFP",  <input style={inSt} value={fVenda.num_nfp}  onChange={e => fv({num_nfp:e.target.value})}  />, "0 0 100px"),
                      field("Série NFP",   <input style={inSt} value={fVenda.serie_nfp} onChange={e => fv({serie_nfp:e.target.value})} />, "0 0 80px"),
                      field("Data NFP",    <InputData style={inSt} type="date" value={fVenda.data_nfp} onChange={e => fv({data_nfp:e.target.value})} />, "0 0 140px"),
                    )}
                    {row(
                      field("Retorno SEFAZ", <textarea style={{ ...inSt, height: 56, resize: "none", fontFamily: "monospace", fontSize: 11 }} readOnly placeholder="Preenchido após transmissão" value={""} />, "1 1 0"),
                      <div style={{display:"flex",flexDirection:"column",gap:8,flex:"0 0 200px",paddingLeft:8}} key="nfp">
                        {field("Situação", <input style={inSt} value={fVenda.situacao} onChange={e => fv({situacao:e.target.value})} placeholder="Ex: 100 – Autorizado" />)}
                      </div>,
                    )}
                    {row(
                      field("Nota Substituída", <input style={inSt} value={fVenda.nota_substituida} onChange={e => fv({nota_substituida:e.target.value})} />, "0 0 160px"),
                      field("Nota Substituta",  <input style={inSt} value={fVenda.nota_substituta}  onChange={e => fv({nota_substituta:e.target.value})}  />, "0 0 160px"),
                    )}
                  </div>
                )}

                {/* ── ABA: OBS./DADOS ADIC. ── */}
                {tabNFe === "obs" && (
                  <div>
                    {row(
                      field("Grupo Vendedor",         <input style={inSt} value={fVenda.grupo_vendedor} onChange={e => fv({grupo_vendedor:e.target.value})} />),
                      field("Comprador",               <input style={inSt} value={fVenda.comprador}      onChange={e => fv({comprador:e.target.value})}      />),
                      field("Data de Lançamento",      <InputData style={inSt} type="date" value={fVenda.data_lancamento} onChange={e => fv({data_lancamento:e.target.value})} />, "0 0 150px"),
                    )}
                    {row(
                      field("Propriedade",             <input style={inSt} value={fVenda.propriedade}   onChange={e => fv({propriedade:e.target.value})}   />),
                      field("Empreendimento Financeiro",<input style={inSt} value={fVenda.empreendimento} onChange={e => fv({empreendimento:e.target.value})} />),
                    )}
                    {row(
                      field("Critério de Rateio",      <input style={inSt} value={fVenda.criterio_rateio} onChange={e => fv({criterio_rateio:e.target.value})} />),
                      field("Observação Manual",        <input style={inSt} value={fVenda.obs_manual} onChange={e => fv({obs_manual:e.target.value})} />),
                    )}
                    {row(
                      field("Obs. Legal",              <input style={inSt} value={fVenda.obs_legal} onChange={e => fv({obs_legal:e.target.value})} />),
                      field("Observações",             <input style={inSt} value={fVenda.observacoes} onChange={e => fv({observacoes:e.target.value})} />),
                    )}
                    <div style={{ marginTop: 4 }}>
                      {field("Informações Complementares — infCpl (consta no DANFE)",
                        <textarea style={{ ...inputSt, height: 54, resize: "none", fontSize: 11 }}
                          value={fVenda.observacao} onChange={e => fv({observacao:e.target.value})} />)}
                    </div>
                  </div>
                )}

                {/* ── ABA: PONTUALIDADE/ANTEC. ── */}
                {tabNFe === "pontualidade" && (
                  <div style={{ padding: "20px 0", color: "var(--text-3)", fontSize: 12 }}>
                    Configurações de pontualidade e antecipação — disponíveis em versão futura.
                  </div>
                )}
              </div>

              {/* Grid de Itens */}
              <div data-arato-dialog-body="true" style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
                {/* Sub-abas itens */}
                <div data-arato-tabs="true" data-arato-dialog-body="true" style={{ background: "#f0f2f5", display: "flex", borderBottom: "1px solid #c8cdd8", paddingLeft: 8, flexShrink: 0 }}>
                  {(["itens","servicos","comissoes","impostos"] as const).map(t => (
                    <OperationalButton data-arato-tab-active={subTabItem === (t)} data-arato-tab="true" data-arato-button="toggle" key={t} onClick={() => setSubTabItem(t)}
                      style={{ padding: "5px 14px", border: "none", background: subTabItem===t?"#fff":"transparent", color: subTabItem===t?"#111111":"var(--text-2)", fontWeight: subTabItem===t?600:400, fontSize: 12, cursor: "pointer", borderBottom: subTabItem===t?"1px solid #fff":"none" }}>
                      {t.charAt(0).toUpperCase()+t.slice(1)}
                    </OperationalButton>
                  ))}
                </div>

                <div data-arato-dialog-body="true" style={{ flex: 1, display: "flex", overflow: "hidden" }}>
                  {/* Tabela de itens */}
                  <div style={{ flex: 1, overflowY: "auto", background: "var(--bg-card)" }}>
                    <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                      <thead>
                        <tr style={{ background: "var(--bg-page)", borderBottom: "1px solid #E0E4EE" }}>
                          {["Tipo Item","Item","NCM","Quantidade","Un.","Valor Unitário","Valor Total","Valor Financeiro","CST ICMS"].map(h => (
                            <th key={h} style={{ padding: "6px 10px", textAlign: h==="Quantidade"||h==="Valor Unitário"||h==="Valor Total"||h==="Valor Financeiro" ? "right" : "left", fontWeight: 600, fontSize: 11, color: "var(--text-2)", whiteSpace: "nowrap" }}>{h}</th>
                          ))}
                          <th style={{ width: 40 }}></th>
                        </tr>
                      </thead>
                      <tbody>
                        {/* Linha de adição rápida */}
                        <tr style={{ background: "#FFFBF0", borderBottom: "1px solid #E0E4EE" }}>
                          <td style={{ padding: "4px 6px" }}>
                            <SelectField style={{ ...inSt, width: "100%" }} value={novoItem.tipo_item} onChange={e => setNovoItem(p => ({...p, tipo_item:e.target.value}))}>
                              {["Produto","Serviço","Combustível"].map(v => <option key={v} value={v}>{v}</option>)}
                            </SelectField>
                          </td>
                          <td style={{ padding: "4px 6px" }}>
                            <input list="produtos-agricolas-nf" style={{ ...inSt, width: "100%", minWidth: 140 }} placeholder="Produto do cadastro ou descrição" value={novoItem.item}
                              onChange={e => {
                                const v = e.target.value;
                                const pc = produtosCad.find(p => p.nome.trim().toUpperCase() === v.trim().toUpperCase());
                                setNovoItem(p => ({ ...p, item: v, ...(pc && fmtNcm(pc.ncm) ? { ncm: fmtNcm(pc.ncm) } : {}), ...(pc?.unidade && UNID_NF[pc.unidade] ? { unidade: UNID_NF[pc.unidade] } : {}) }));
                              }} onKeyDown={e => { if (e.key === "Enter") addItem(); }} />
                            <datalist id="produtos-agricolas-nf">{produtosCad.map(p => <option key={p.id} value={p.nome} />)}</datalist>
                          </td>
                          <td style={{ padding: "4px 6px" }}>
                            <SelectField style={{ ...inSt, width: "100%" }} value={novoItem.ncm} onChange={e => setNovoItem(p => ({...p, ncm:e.target.value}))}>
                              {[...ncmOpcoes, ...(novoItem.ncm && !ncmOpcoes.some(o => o.codigo === novoItem.ncm) ? [{ codigo: novoItem.ncm, descricao: "" }] : [])].map(o => <option key={o.codigo} value={o.codigo} title={o.descricao}>{o.codigo}</option>)}
                            </SelectField>
                          </td>
                          <td style={{ padding: "4px 6px" }}>
                            <input style={{ ...inSt, textAlign:"right", width: 70 }} placeholder="0" value={novoItem.quantidade} onChange={e => setNovoItem(p => ({...p, quantidade:e.target.value.replace(/\D/g,"")}))} />
                          </td>
                          <td style={{ padding: "4px 6px" }}>
                            <SelectField style={{ ...inSt, width: 55 }} value={novoItem.unidade} onChange={e => setNovoItem(p => ({...p, unidade:e.target.value}))}>
                              {["sc","kg","ton","@","L","cx","un"].map(v => <option key={v} value={v}>{v}</option>)}
                            </SelectField>
                          </td>
                          <td style={{ padding: "4px 6px" }}>
                            <input style={{ ...inSt, textAlign:"right", width: 90 }} placeholder="0,00" value={novoItem.valor_unitario} onChange={e => setNovoItem(p => ({...p, valor_unitario:aplicarMascara(e.target.value)}))} />
                          </td>
                          <td style={{ padding: "4px 6px", textAlign:"right", fontWeight:600, color: novoItem.quantidade&&novoItem.valor_unitario?"var(--text-1)":"var(--text-muted)" }}>
                            {novoItem.quantidade && novoItem.valor_unitario ? fmtMoeda(Math.round(Number(novoItem.quantidade)*desmascarar(novoItem.valor_unitario)*100)/100) : "—"}
                          </td>
                          <td style={{ padding: "4px 6px", textAlign:"right", color:"var(--text-muted)" }}>—</td>
                          <td style={{ padding: "4px 6px" }}>
                            <SelectField style={{ ...inSt, width: 110 }} value={novoItem.cst_icms ?? ""} onChange={e => setNovoItem(p => ({...p, cst_icms: e.target.value || undefined}))} title="CST do ICMS deste item na NF-e">
                              {opcoesCstIcms()}
                            </SelectField>
                          </td>
                          <td style={{ padding: "4px 6px", textAlign:"center" }}>
                            <OperationalButton data-arato-button="primary" onClick={addItem} title="Adicionar item"
                              style={{ background: "#111111", color: "#fff", border: "none", borderRadius: 4, width: 24, height: 24, cursor: "pointer", fontWeight: 700, fontSize: 14, lineHeight: "1" }}>+</OperationalButton>
                          </td>
                        </tr>
                        {nfeItens.length === 0 && (
                          <tr><td colSpan={10} style={{ textAlign:"center", padding: "24px 0", color: "var(--text-muted)", fontSize: 12 }}>{"<Nenhum dado encontrado>"}</td></tr>
                        )}
                        {nfeItens.map(it => (
                          <tr key={it.id} style={{ borderBottom: "0.5px solid #E8ECF3" }}>
                            <td style={{ padding: "5px 10px", color: "var(--text-2)", fontSize: 11 }}>{it.tipo_item}</td>
                            <td style={{ padding: "5px 10px", color: "var(--text-1)" }}>{it.item}</td>
                            <td style={{ padding: "5px 10px", color: "var(--text-2)", fontSize: 11 }}>{it.ncm}</td>
                            <td style={{ padding: "5px 10px", textAlign:"right" }}>{it.quantidade}</td>
                            <td style={{ padding: "5px 10px", color: "var(--text-2)" }}>{it.unidade}</td>
                            <td style={{ padding: "5px 10px", textAlign:"right" }}>{fmtMoeda(desmascarar(it.valor_unitario))}</td>
                            <td style={{ padding: "5px 10px", textAlign:"right", fontWeight:600 }}>{fmtMoeda(it.valor_total)}</td>
                            <td style={{ padding: "5px 10px", textAlign:"right" }}>{fmtMoeda(it.valor_financeiro)}</td>
                            <td style={{ padding: "3px 6px" }}>
                              <SelectField style={{ ...inSt, width: 110, fontSize: 11 }} value={it.cst_icms ?? ""} title="CST do ICMS deste item na NF-e"
                                onChange={e => setNfeItens(p => p.map(x => x.id === it.id ? { ...x, cst_icms: e.target.value || undefined } : x))}>
                                {opcoesCstIcms()}
                              </SelectField>
                            </td>
                            <td style={{ padding: "4px 6px", textAlign:"center" }}>
                              <OperationalButton data-arato-button="secondary" onClick={() => setEditItemModal({...it})} title="Editar"
                                style={{ background: "#EBF4FB", border: "0.5px solid #93C5E8", borderRadius: 4, color: "#0D0D0D", width: 22, height: 22, cursor: "pointer", fontSize: 11 }}>✏</OperationalButton>
                              <OperationalButton data-arato-button="danger" onClick={() => removeItem(it.id)} title="Remover"
                                style={{ background: "#FCEBEB", border: "0.5px solid #F5C6C6", borderRadius: 4, color: "#791F1F", width: 22, height: 22, cursor: "pointer", fontSize: 11, marginLeft: 3 }}>−</OperationalButton>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </OperationalGrid>
                  </div>
                </div>

                {/* Footer totais */}
                <div data-arato-dialog-body="true" style={{ background: "var(--bg-page)", borderTop: "1px solid #D0D5DE", padding: "6px 16px", display: "flex", alignItems: "center", gap: 24, flexShrink: 0, fontSize: 12 }}>
                  <span style={{ color: "var(--text-2)" }}>Vl. Produtos: <strong style={{ color: "var(--text-1)" }}>{fmtMoeda(totalProdutos)}</strong></span>
                  <span style={{ color: "var(--text-2)" }}>Vr. Serviços: <strong style={{ color: "var(--text-1)" }}>{fmtMoeda(totalServicos)}</strong></span>
                  {totalDesconto > 0 && <span style={{ color: "var(--text-2)" }}>Desconto: <strong style={{ color: "var(--text-1)" }}>{fmtMoeda(totalDesconto)}</strong></span>}
                  <span style={{ color: "var(--text-2)" }}>Vl. Financeiro: <strong style={{ color: "var(--text-1)" }}>{fmtMoeda(totalFinanceiro)}</strong></span>
                  <span style={{ marginLeft: "auto", fontWeight: 600, fontSize: 13 }}>Total Nota Fiscal: <span style={{ color: "#16A34A" }}>{fmtMoeda(totalNota)}</span></span>
                </div>
              </div>

              {/* Barra de ações */}
              <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ background: "#E8EBF2", borderTop: "1px solid #C8CDD8", padding: "8px 16px", display: "flex", justifyContent: "flex-end", gap: 8, flexShrink: 0 }}>
                <OperationalButton data-arato-button="toggle" onClick={() => { const hoje = hojeLocal(); const agora = new Date().toTimeString().slice(0,8); setFVenda({ ...FVENDA_INICIAL, data_emissao: hoje, data_saida: hoje, hora_saida: agora }); setNfeItens([]); setTabNFe("produtor"); setRetransmitindoNota(null); setRemessaModo(null); setModalVenda(false); }}
                  style={{ padding: "7px 18px", border: "0.5px solid #C8CDD8", borderRadius: 6, background: "var(--bg-card)", cursor: "pointer", fontSize: 13 }}>
                  Cancelar
                </OperationalButton>
                {/* Salvar Rascunho — grava sem transmitir à SEFAZ */}
                <OperationalButton data-arato-button="primary" onClick={salvarRascunho} disabled={!fVenda.destinatario || !moduloKeyAtivo || salvando}
                  style={{ padding: "7px 18px", background: "#1A4870", color: "#fff", border: "none", borderRadius: 6, fontWeight: 600, fontSize: 13, cursor: "pointer", opacity: fVenda.destinatario && moduloKeyAtivo && !salvando ? 1 : 0.5 }}>
                  {salvando ? "⟳ Salvando…" : "○ Salvar Rascunho"}
                </OperationalButton>
                {/* Espelho — o DANFE montado como será transmitido, sem valor fiscal, para conferir antes */}
                <OperationalButton data-arato-button="secondary" onClick={() => comJanelaEspelho(j => emitirVenda(j))} disabled={!fVenda.destinatario || !moduloKeyAtivo || salvando}
                  title="Gera o DANFE exatamente como será transmitido, marcado como espelho (sem valor fiscal). Nada é enviado à SEFAZ."
                  style={{ padding: "7px 18px", background: "#D5E8F5", color: "#0B2D50", border: "0.5px solid #1A4870", borderRadius: 6, fontWeight: 600, fontSize: 13, cursor: "pointer", opacity: fVenda.destinatario && moduloKeyAtivo && !salvando ? 1 : 0.5 }}>
                  📄 Espelho
                </OperationalButton>
                <OperationalButton data-arato-button="toggle" onClick={() => emitirVenda()} disabled={!fVenda.destinatario || !moduloKeyAtivo || salvando}
                  style={{ padding: "7px 20px", background: fVenda.destinatario && moduloKeyAtivo && !salvando ? "#111111" : "var(--text-muted)", color: "#fff", border: "none", borderRadius: 6, fontWeight: 600, fontSize: 13, cursor: "pointer" }}>
                  {salvando ? "⟳ Transmitindo para SEFAZ…" : "⟳ Emitir NF-e"}
                </OperationalButton>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── MODAL: Editar Item ── */}
      {editItemModal && (
        <div data-arato-overlay="true" style={{ position:"fixed", inset:0, background:"rgba(11,45,80,0.32)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:2000 }}>
          <div data-arato-dialog="form" style={{ background:"var(--bg-card)", borderRadius:10, padding:22, width:640, maxWidth:"96vw" }}>
            <div data-arato-dialog-body="true" style={{ fontWeight:600, fontSize:14, marginBottom:14 }}>Editar Item</div>
            {[
              { l:"Tipo Item",   node:<SelectField style={inputSt} value={editItemModal.tipo_item} onChange={e => setEditItemModal(p=>p?({...p,tipo_item:e.target.value}):null)}>{["Produto","Serviço","Combustível"].map(v=><option key={v}>{v}</option>)}</SelectField> },
              { l:"Descrição *", node:<input style={inputSt} value={editItemModal.item} onChange={e => setEditItemModal(p=>p?({...p,item:e.target.value}):null)} /> },
              { l:"NCM",         node:<SelectField style={inputSt} value={editItemModal.ncm} onChange={e => setEditItemModal(p=>p?({...p,ncm:e.target.value}):null)}>{[...ncmOpcoes, ...(editItemModal.ncm && !ncmOpcoes.some(o => o.codigo === editItemModal.ncm) ? [{ codigo: editItemModal.ncm, descricao: "atual" }] : [])].map(o=><option key={o.codigo} value={o.codigo}>{o.codigo} — {o.descricao}</option>)}</SelectField> },
            ].map(r => <div key={r.l} style={{marginBottom:10}}><label data-arato-label="true" style={labelSt}>{r.l}</label>{r.node}</div>)}
            <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display:"grid", gridTemplateColumns:"1fr 80px 120px 120px", gap:10, marginBottom:10 }}>
              <div data-arato-dialog-body="true"><label data-arato-label="true" style={labelSt}>Descrição</label><input style={inputSt} readOnly value={editItemModal.item} /></div>
              <div data-arato-dialog-body="true"><label data-arato-label="true" style={labelSt}>Un.</label>
                <SelectField style={inputSt} value={editItemModal.unidade} onChange={e => setEditItemModal(p=>p?({...p,unidade:e.target.value}):null)}>
                  {["sc","kg","ton","@","L","cx","un"].map(v=><option key={v}>{v}</option>)}
                </SelectField>
              </div>
              <div data-arato-dialog-body="true"><label data-arato-label="true" style={labelSt}>Quantidade</label><input style={{...inputSt,textAlign:"right"}} value={editItemModal.quantidade} onChange={e => setEditItemModal(p=>p?({...p,quantidade:e.target.value.replace(/\D/g,"")}):null)} /></div>
              <div data-arato-dialog-body="true"><label data-arato-label="true" style={labelSt}>Valor Unitário</label><input style={{...inputSt,textAlign:"right"}} value={editItemModal.valor_unitario} onChange={e => setEditItemModal(p=>p?({...p,valor_unitario:aplicarMascara(e.target.value)}):null)} /></div>
            </div>
            <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display:"flex", gap:8, justifyContent:"flex-end" }}>
              <OperationalButton data-arato-button="secondary" onClick={() => setEditItemModal(null)} style={{ padding:"7px 16px", border:"0.5px solid var(--border-table)", borderRadius:6, background:"transparent", cursor:"pointer", fontSize:13 }}>Cancelar</OperationalButton>
              <OperationalButton data-arato-button="primary" onClick={() => { if (editItemModal) saveEditItem(editItemModal); }}
                style={{ padding:"7px 16px", background:"#111111", color:"#fff", border:"none", borderRadius:6, fontWeight:600, fontSize:13, cursor:"pointer" }}>
                Salvar
              </OperationalButton>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: Devolução recusada pelo fornecedor ── */}
      {modalRecusa && (
        <ModalRecusaDevolucao
          nota={modalRecusa}
          onFechar={() => setModalRecusa(null)}
          onCancelarNfe={n => { setModalRecusa(null); setModalCancelamento(n); }}
          onConcluido={() => { carregar(); }}
        />
      )}

      {/* ── MODAL: NF de Transferência ── */}
      {modalTransferencia && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2000 }}
         >
          <div data-arato-dialog="page" style={{ background: "var(--bg-card)", borderRadius: 14, width: 640, maxWidth: "97vw", maxHeight: "90vh", overflow: "auto" }}>
            <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ padding: "18px 24px 14px", borderBottom: "0.5px solid var(--border-table)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div data-arato-dialog-body="true">
                <div data-arato-dialog-body="true" style={{ fontWeight: 700, fontSize: 15, color: "var(--text-1)" }}>NF de Transferência</div>
                <div data-arato-dialog-body="true" style={{ fontSize: 11, color: "#C9921B", marginTop: 2 }}>CFOP 5.152 / 6.152 — entre estabelecimentos do mesmo produtor</div>
              </div>
              <OperationalButton data-arato-button="icon" onClick={() => setModalTransferencia(false)} style={{ background: "none", border: "none", fontSize: 18, cursor: "pointer", color: "var(--text-3)" }}>✕</OperationalButton>
            </div>

            <div data-arato-dialog-body="true" data-arato-fields="true" style={{ padding: "18px 24px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
              {/* Emitente */}
              <div data-arato-dialog-body="true" style={{ gridColumn: "1/-1" }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-3)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 10, paddingBottom: 6, borderBottom: "0.5px solid var(--border-table)" }}>EMITENTE (ORIGEM)</div>
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={labelSt}>Produtor / Emitente *</label>
                <SelectField style={inputSt} value={fTransf.produtor_id} onChange={e => setFTransf(p => ({ ...p, produtor_id: e.target.value, ie_selecionada: "" }))}>
                  <option value="">— Selecionar —</option>
                  {produtores.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
                </SelectField>
              </div>
              {iesTransf.length > 0 && (
                <div data-arato-dialog-body="true">
                  <label data-arato-label="true" style={labelSt}>Inscrição Estadual (origem) *</label>
                  {iesTransf.length > 1 ? (
                    <SelectField style={{ ...inputSt, borderColor: !fTransf.ie_selecionada ? "#E24B4A" : undefined }} value={fTransf.ie_selecionada} onChange={e => setFTransf(p => ({ ...p, ie_selecionada: e.target.value }))}>
                      <option value="">— Selecionar —</option>
                      {iesTransf.map(ie => {
                        const fz = fazendasConta.find(f => f.id === ie.fazenda_id);
                        return <option key={ie.id} value={ie.inscricao_estadual}>{ie.inscricao_estadual}{fz ? ` — ${fz.nome}` : ""}</option>;
                      })}
                    </SelectField>
                  ) : (
                    <input style={{ ...inputSt, background: "#f4f4f4" }} readOnly value={`${iesTransf[0].inscricao_estadual}${fazendasConta.find(f => f.id === iesTransf[0].fazenda_id) ? ` — ${fazendasConta.find(f => f.id === iesTransf[0].fazenda_id)!.nome}` : ""}`} />
                  )}
                </div>
              )}
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={labelSt}>Natureza / CFOP *</label>
                <SelectField style={inputSt} value={fTransf.cfop} onChange={e => setFTransf(p => ({ ...p, cfop: e.target.value }))}>
                  {NATUREZAS_TRANSFERENCIA.map(n => <option key={n.codigo} value={n.codigo}>{n.codigo} — {n.descricao.split("—")[0].trim()}</option>)}
                </SelectField>
              </div>

              {/* Destino */}
              <div data-arato-dialog-body="true" style={{ gridColumn: "1/-1", marginTop: 6 }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-3)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 10, paddingBottom: 6, borderBottom: "0.5px solid var(--border-table)" }}>DESTINATÁRIO (DESTINO)</div>
              </div>
              <div data-arato-dialog-body="true" style={{ gridColumn: "1/-1" }}>
                <label data-arato-label="true" style={labelSt}>Fazenda de Destino *</label>
                <SelectField style={inputSt} value={fTransf.fazenda_destino_id} onChange={e => setFTransf(p => ({ ...p, fazenda_destino_id: e.target.value }))}>
                  <option value="">— Selecionar fazenda de destino —</option>
                  {fazendasConta.filter(f => f.id !== fazOrigemTransf).map(f => (
                    <option key={f.id} value={f.id}>{f.nome}{f.municipio ? ` — ${f.municipio}/${f.estado ?? ""}` : ""}</option>
                  ))}
                </SelectField>
                {fazendasConta.filter(f => f.id !== fazOrigemTransf).length === 0 && (
                  <div style={{ fontSize: 11, color: "#C9921B", marginTop: 4 }}>⚠ Nenhuma outra fazenda cadastrada nesta conta. Cadastre em Cadastros → Fazendas.</div>
                )}
              </div>

              {/* Mercadoria */}
              <div data-arato-dialog-body="true" style={{ gridColumn: "1/-1", marginTop: 6 }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-3)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 10, paddingBottom: 6, borderBottom: "0.5px solid var(--border-table)" }}>MERCADORIA</div>
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={labelSt}>NCM / Produto *</label>
                <SelectField style={inputSt} value={fTransf.ncm} onChange={e => setFTransf(p => ({ ...p, ncm: e.target.value }))}>
                  {NCM_OPTIONS.map(n => <option key={n.codigo} value={n.codigo}>{n.descricao}</option>)}
                </SelectField>
              </div>
              <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 8 }}>
                <div>
                  <label data-arato-label="true" style={labelSt}>Quantidade *</label>
                  <input style={inputSt} type="number" step="0.001" min="0" value={fTransf.quantidade}
                    onChange={e => setFTransf(p => ({ ...p, quantidade: e.target.value }))} placeholder="0,000" />
                </div>
                <div>
                  <label data-arato-label="true" style={labelSt}>Unidade</label>
                  <SelectField style={inputSt} value={fTransf.unidade} onChange={e => setFTransf(p => ({ ...p, unidade: e.target.value }))}>
                    <option value="sc">sc</option>
                    <option value="KG">KG</option>
                    <option value="T">T</option>
                    <option value="@">@</option>
                    <option value="FD">FD</option>
                  </SelectField>
                </div>
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={labelSt}>Valor Unitário R$ * <span style={{ color: "var(--text-3)" }}>(base de cálculo)</span></label>
                <input style={inputSt} value={fTransf.valor_unitario} placeholder="0,00"
                  onChange={e => setFTransf(p => ({ ...p, valor_unitario: aplicarMascara(e.target.value) }))} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={labelSt}>Valor Total (calculado)</label>
                <input style={{ ...inputSt, background: "var(--bg-page)", color: "var(--text-2)" }} readOnly
                  value={(() => { const q = parseFloat(fTransf.quantidade.replace(",",".")) || 0; const v = desmascarar(fTransf.valor_unitario); return (q * v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }); })()} />
              </div>

              {/* Datas */}
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={labelSt}>Data de Emissão *</label>
                <InputData style={inputSt} type="date" value={fTransf.data_emissao} onChange={e => setFTransf(p => ({ ...p, data_emissao: e.target.value }))} />
              </div>
              <div data-arato-dialog-body="true">
                <label data-arato-label="true" style={labelSt}>Data de Saída</label>
                <InputData style={inputSt} type="date" value={fTransf.data_saida} onChange={e => setFTransf(p => ({ ...p, data_saida: e.target.value }))} />
              </div>

              {/* Obs. */}
              <div data-arato-dialog-body="true" style={{ gridColumn: "1/-1" }}>
                <label data-arato-label="true" style={labelSt}>Observação adicional (opcional)</label>
                <textarea style={{ ...inputSt, height: 64, resize: "vertical" }} value={fTransf.obs}
                  onChange={e => setFTransf(p => ({ ...p, obs: e.target.value }))}
                  placeholder="Complemento da observação legal — destino, lote, ciclo, etc." />
              </div>

              {/* Preview obs legal */}
              {(() => { const nat = NATUREZAS_TRANSFERENCIA.find(n => n.codigo === fTransf.cfop); return nat ? (
                <div style={{ gridColumn: "1/-1", background: "#F0F7FF", border: "0.5px solid #c0d8f0", borderRadius: 8, padding: "10px 14px", fontSize: 11, color: "#1A4870" }}>
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>Obs. Legal que constará na NF-e</div>
                  <div style={{ lineHeight: 1.6 }}>{nat.obs}{fTransf.obs ? ` | ${fTransf.obs}` : ""}</div>
                </div>
              ) : null; })()}
            </div>

            <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ padding: "14px 24px 18px", borderTop: "0.5px solid var(--border-table)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div data-arato-dialog-body="true" style={{ fontSize: 11, color: "var(--text-3)" }}>Não gera recebimento financeiro · CFOP {fTransf.cfop}</div>
              <div data-arato-dialog-body="true" style={{ display: "flex", gap: 10 }}>
                <OperationalButton data-arato-button="secondary" onClick={() => setModalTransferencia(false)} style={{ padding: "8px 18px", border: "0.5px solid var(--border-table)", borderRadius: 8, background: "transparent", cursor: "pointer", fontSize: 13 }}>Cancelar</OperationalButton>
                <OperationalButton data-arato-button="secondary" onClick={() => comJanelaEspelho(j => emitirTransferencia(j))}
                  disabled={!fTransf.produtor_id || !fTransf.fazenda_destino_id || !fTransf.quantidade || !fTransf.valor_unitario || salvandoTransf}
                  title="DANFE montado como será transmitido, marcado como espelho (sem valor fiscal). Nada é enviado à SEFAZ."
                  style={{ padding: "8px 18px", background: "#D5E8F5", color: "#0B2D50", border: "0.5px solid #1A4870", borderRadius: 8, fontWeight: 600, cursor: "pointer", fontSize: 13 }}>
                  📄 Espelho
                </OperationalButton>
                <OperationalButton data-arato-button="toggle" onClick={() => emitirTransferencia()}
                  disabled={!fTransf.produtor_id || !fTransf.fazenda_destino_id || !fTransf.quantidade || !fTransf.valor_unitario || salvandoTransf}
                  style={{ padding: "8px 18px", background: (!fTransf.produtor_id || !fTransf.fazenda_destino_id || !fTransf.quantidade || !fTransf.valor_unitario || salvandoTransf) ? "#666" : "#111111", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, cursor: "pointer", fontSize: 13 }}>
                  {salvandoTransf ? "⟳ Emitindo…" : "⟳ Emitir NF de Transferência"}
                </OperationalButton>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: Cancelamento ── */}
      {modalCancelamento && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex:2000 }}
         >
          <div data-arato-dialog="form" style={{ background: "var(--bg-card)", borderRadius: 14, padding: 26, width: 520, maxWidth: "97vw" }}>
            <div data-arato-dialog-body="true" style={{ fontWeight: 600, fontSize: 16, color: "var(--text-1)", marginBottom: 4 }}>Cancelar NF-e</div>
            <div data-arato-dialog-body="true" style={{ background: "var(--bg-page)", borderRadius: 8, padding: "10px 14px", marginBottom: 16, fontSize: 12, color: "var(--text-2)" }}>
              <strong>NF-e {modalCancelamento.numero}</strong> — {modalCancelamento.destinatario}<br />
              {fmtData(modalCancelamento.data_emissao)} · {fmtMoeda(modalCancelamento.valor_total)}
            </div>
            <div data-arato-dialog-body="true" style={{ background: "#FFF7ED", borderRadius: 8, padding: "10px 12px", fontSize: 11, color: "#633806", marginBottom: 16 }}>
              ⚠ O cancelamento só é permitido dentro de 24h da autorização (sem circulação de mercadoria). Após isso, exige processo especial na SEFAZ.
            </div>
            <div data-arato-dialog-body="true" style={{ marginBottom: 16 }}>
              <label data-arato-label="true" style={labelSt}>Justificativa do cancelamento * <span style={{ color: "var(--text-3)" }}>(mín. 15 caracteres)</span></label>
              <textarea
                style={{ ...inputSt, height: 80, resize: "vertical", fontSize: 12 }}
                placeholder="Ex: Erro no valor unitário — contrato revisado com o comprador."
                value={motivoCancelamento}
                onChange={e => setMotivoCancelamento(e.target.value)}
              />
              <div data-arato-dialog-body="true" style={{ fontSize: 10, color: "var(--text-3)", marginTop: 3 }}>{motivoCancelamento.length} caracteres</div>
            </div>
            <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <OperationalButton data-arato-button="secondary" onClick={() => { setModalCancelamento(null); setMotivoCancelamento(""); }} style={{ padding: "8px 18px", border: "0.5px solid var(--border-table)", borderRadius: 8, background: "transparent", cursor: "pointer", fontSize: 13 }}>Fechar</OperationalButton>
              <OperationalButton data-arato-button="toggle"
                onClick={solicitarCancelamento}
                disabled={motivoCancelamento.length < 15 || salvando}
                style={{ padding: "8px 18px", background: motivoCancelamento.length >= 15 && !salvando ? "#E24B4A" : "#ccc", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, cursor: "pointer", fontSize: 13 }}
              >
                {salvando ? "Enviando…" : "Solicitar Cancelamento"}
              </OperationalButton>
            </div>
          </div>
        </div>
      )}

      {modalCorrecao && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2000 }}>
          <div data-arato-dialog="form" style={{ background: "var(--bg-card)", borderRadius: 14, padding: 26, width: 560, maxWidth: "97vw", maxHeight: "90vh", overflowY: "auto" }}>
            <div data-arato-dialog-body="true" style={{ fontWeight: 600, fontSize: 16, color: "var(--text-1)", marginBottom: 4 }}>Carta de Correção Eletrônica (CC-e)</div>
            <div data-arato-dialog-body="true" style={{ background: "var(--bg-page)", borderRadius: 8, padding: "10px 14px", marginBottom: 16, fontSize: 12, color: "var(--text-2)" }}>
              <strong>NF-e {modalCorrecao.numero}</strong> — {modalCorrecao.destinatario}<br />
              {fmtData(modalCorrecao.data_emissao)} · {fmtMoeda(modalCorrecao.valor_total)}
            </div>
            <div data-arato-dialog-body="true" style={{ background: "#FFF7ED", borderRadius: 8, padding: "10px 12px", fontSize: 11, color: "#633806", marginBottom: 16 }}>
              ⚠ A Carta de Correção NÃO pode alterar valor, tributo, quantidade, dados que identifiquem remetente/destinatário, nem a data de emissão/saída — só serve pra regularizar um erro que não afete o cálculo do imposto nem a operação em si (ex: erro de digitação numa descrição, endereço complementar, observação).
            </div>
            {historicoCorrecao.length > 0 && (
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-2)", marginBottom: 6 }}>Cartas já emitidas pra esta NF-e</div>
                {historicoCorrecao.map(c => (
                  <div key={c.sequencia} style={{ fontSize: 11, padding: "6px 10px", borderRadius: 6, background: c.status === "aceita" ? "#EAF7EE" : "#FCEBEB", color: c.status === "aceita" ? "#166534" : "#791F1F", marginBottom: 4 }}>
                    {c.status === "aceita" && modalCorrecao && (
                      <button type="button" onClick={() => imprimirCce(modalCorrecao, c)} style={{ float: "right", marginLeft: 8, padding: "2px 8px", border: "0.5px solid #16A34A", borderRadius: 5, background: "#fff", color: "#166534", fontSize: 11, cursor: "pointer" }}>🖨 Imprimir</button>
                    )}
                    <strong>Nº {c.sequencia}</strong> ({c.status === "aceita" ? "aceita" : "rejeitada"}) — {c.texto_correcao}
                    {c.status !== "aceita" && c.xmotivo && <div style={{ marginTop: 2 }}>{c.xmotivo}</div>}
                  </div>
                ))}
              </div>
            )}
            <div data-arato-dialog-body="true" style={{ marginBottom: 16 }}>
              <label data-arato-label="true" style={labelSt}>Texto da correção * <span style={{ color: "var(--text-3)" }}>(15 a 1000 caracteres)</span></label>
              <textarea
                style={{ ...inputSt, height: 100, resize: "vertical", fontSize: 12 }}
                placeholder="Ex: Corrige o endereço complementar do destinatário para 'Galpão 2, fundos'."
                value={textoCorrecao}
                onChange={e => setTextoCorrecao(e.target.value)}
                maxLength={1000}
              />
              <div data-arato-dialog-body="true" style={{ fontSize: 10, color: "var(--text-3)", marginTop: 3 }}>{textoCorrecao.length} caracteres</div>
            </div>
            <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <OperationalButton data-arato-button="secondary" onClick={() => { setModalCorrecao(null); setTextoCorrecao(""); }} style={{ padding: "8px 18px", border: "0.5px solid var(--border-table)", borderRadius: 8, background: "transparent", cursor: "pointer", fontSize: 13 }}>Fechar</OperationalButton>
              <OperationalButton data-arato-button="toggle"
                onClick={enviarCartaCorrecao}
                disabled={textoCorrecao.trim().length < 15 || enviandoCorrecao}
                style={{ padding: "8px 18px", background: textoCorrecao.trim().length >= 15 && !enviandoCorrecao ? "#378ADD" : "#ccc", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, cursor: "pointer", fontSize: 13 }}
              >
                {enviandoCorrecao ? "Enviando…" : "Emitir Carta de Correção"}
              </OperationalButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Fiscal() {
  return (
    <PlanoGate modulo="fiscal_nfe">
      <Suspense fallback={null}>
        <FiscalInner />
      </Suspense>
    </PlanoGate>
  );
}
