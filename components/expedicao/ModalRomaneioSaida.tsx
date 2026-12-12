"use client";
// Romaneio de saída (a carga do caminhão) — registro único da Expedição de Grãos.
// Decisão do dono (11/12/2026): a Expedição é a tela única da saída de grãos; o romaneio deixa de ser criado na tela
// de Contratos e a "carga" própria da Expedição (cargas_expedicao) deixa de existir. As regras são as mesmas que
// moravam em app/contratos/page.tsx: pesagem + classificação, CR da entrega (salvo contrato com recebimento por
// carga, cujo CR nasce da NF), adiantamento do cliente abatido por FIFO e "romaneio do recebedor × NF aproximada".
import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../lib/supabase";
import type { AdiantamentoCliente, Contrato, NotaFiscal, Romaneio } from "../../lib/supabase";
import { criarRomaneio, atualizarRomaneio, resolverOperacaoGerencialPorClassificacao } from "../../lib/db";
import { hojeLocal } from "../../lib/data-local";
import { classeDoProduto, calcDescAvariados, calcDescImpureza, calcDescUmidade, classificacaoVendaPorProduto } from "../../lib/contratos/classificacao-graos";
import { notaAguardaRomaneio, pesoDaNota } from "../../lib/contratos/romaneio-nf";
import { ROTA_LABEL, type RotaCarga } from "../../lib/expedicao/etapas";
import { confirmarAcao } from "../ConfirmarAcao";
import { OperationalButton } from "../OperationalUI";
import SelectField from "../SelectField";
import InputNumerico from "../InputNumerico";
import InputData from "../InputData";
import BalancaSerial from "../BalancaSerial";

const fmtR$ = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmtPeso = (kg: number) => `${kg.toLocaleString("pt-BR")} kg`;
const fmtData = (iso?: string | null) => { if (!iso) return "—"; const [y, m, d] = iso.split("-"); return `${d}/${m}/${y}`; };
const msgErro = (e: unknown) => {
  if (e instanceof Error) return e.message;
  if (typeof e === "object" && e !== null) { const o = e as Record<string, unknown>; return String(o.message ?? o.details ?? JSON.stringify(e)); }
  return String(e);
};

const inp: React.CSSProperties = { width: "100%", padding: "7px 9px", border: "0.5px solid var(--border-table)", borderRadius: 7, fontSize: 12, color: "var(--text-1)", background: "var(--bg-input)", boxSizing: "border-box", outline: "none" };
const lbl: React.CSSProperties = { fontSize: 10, color: "var(--text-2)", marginBottom: 3, display: "block" };
const btnV: React.CSSProperties = { padding: "8px 18px", background: "#2A2A2A", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, cursor: "pointer", fontSize: 13 };
const btnR: React.CSSProperties = { padding: "8px 18px", border: "0.5px solid var(--border-table)", borderRadius: 8, background: "transparent", cursor: "pointer", fontSize: 13, color: "var(--text-1)" };

type Form = {
  data: string; rota: RotaCarga; placa: string; pesoBruto: string; tara: string;
  pesoEstimado: boolean; pesoEstimadoKg: string;
  transportadora_id: string; veiculo_id: string; motorista_id: string; motorista_nome: string;
  umidade: string; impureza: string; ph: string;
  ardidos: string; mofados: string; fermentados: string; germinados: string;
  esverdeados: string; quebrados: string; carunchados: string; outros_avariados: string;
  peso_destino: string; sacas_faturadas: string; obs_divergencia: string;
  aplicarAdiant: boolean; adiantValor: string;
};

const s = (v: unknown) => (v == null ? "" : String(v));

function formInicial(r?: Romaneio | null): Form {
  return {
    data: r?.data ?? hojeLocal(),
    rota: (r?.rota as RotaCarga) ?? "direto_comprador",
    placa: r?.placa ?? "",
    pesoBruto: r && !r.is_peso_estimado ? s(r.peso_bruto_kg) : "",
    tara: r && !r.is_peso_estimado ? s(r.tara_kg) : "",
    pesoEstimado: !!r?.is_peso_estimado,
    pesoEstimadoKg: r?.is_peso_estimado ? s(r.peso_bruto_kg) : "",
    transportadora_id: r?.transportadora_id ?? "", veiculo_id: r?.veiculo_id ?? "",
    motorista_id: r?.motorista_id ?? "", motorista_nome: r?.motorista_nome ?? "",
    umidade: s(r?.umidade_pct), impureza: s(r?.impureza_pct), ph: s(r?.ph_hl),
    ardidos: s(r?.ardidos_pct), mofados: s(r?.mofados_pct), fermentados: s(r?.fermentados_pct), germinados: s(r?.germinados_pct),
    esverdeados: s(r?.esverdeados_pct), quebrados: s(r?.quebrados_pct), carunchados: s(r?.carunchados_pct), outros_avariados: s(r?.outros_avariados_pct),
    peso_destino: s(r?.peso_liquido_destino), sacas_faturadas: s(r?.sacas_faturadas), obs_divergencia: r?.obs_divergencia ?? "",
    aplicarAdiant: false, adiantValor: "",
  };
}

// Colunas criadas pela Seção 485: enquanto ela não roda, grava sem elas (o romaneio não pode deixar de ser salvo)
const COLUNAS_485 = ["is_peso_estimado", "rota", "nfe_serie"];
const faltaColuna485 = (e: unknown) => COLUNAS_485.some(c => msgErro(e).includes(c));
const semColunas485 = <T extends Record<string, unknown>>(p: T): T => {
  const c = { ...p }; for (const k of COLUNAS_485) delete (c as Record<string, unknown>)[k]; return c;
};

type ContratoRom = Contrato & { recebimento_por_carga?: boolean | null; adiantamento_aplicado?: number | null; data_pagamento?: string | null };
type Ref = { id: string; nome: string };

type Props = {
  contratoId: string;
  romaneio?: Romaneio | null;
  fazendaId: string;
  fazendaIds: string[];
  /** NF aproximada já escolhida (ex.: "Registrar romaneio do destino" a partir da nota na Expedição) */
  notaDiretaInicial?: string;
  /** Abre já na parte do peso no destino (próximo passo "Informar peso no destino") */
  focoDestino?: boolean;
  onClose: () => void;
  onSaved: () => void;
};

export default function ModalRomaneioSaida({ contratoId, romaneio, fazendaId, fazendaIds, notaDiretaInicial, focoDestino, onClose, onSaved }: Props) {
  const router = useRouter();
  const [f, setF] = useState<Form>(() => formInicial(romaneio));
  const [contrato, setContrato] = useState<ContratoRom | null>(null);
  const [compradorNome, setCompradorNome] = useState("");
  const [adiantamentos, setAdiantamentos] = useState<AdiantamentoCliente[]>([]);
  const [nfsDiretas, setNfsDiretas] = useState<NotaFiscal[]>([]);
  const [notaDiretaId, setNotaDiretaId] = useState(notaDiretaInicial ?? "");
  const [culturas, setCulturas] = useState<{ nome: string; fator_conversao_kg?: number | null }[]>([]);
  const [produtosAgr, setProdutosAgr] = useState<{ nome: string; subgrupo?: string | null; unidade?: string | null }[]>([]);
  const [transportadoras, setTransportadoras] = useState<Ref[]>([]);
  const [veiculos, setVeiculos] = useState<{ id: string; placa: string }[]>([]);
  const [motoristas, setMotoristas] = useState<Ref[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [erroCarga, setErroCarga] = useState("");

  const fids = useMemo(() => (fazendaIds.length ? fazendaIds : [fazendaId]).filter(Boolean), [fazendaIds, fazendaId]);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const { data: c, error } = await supabase.from("contratos").select("*").eq("id", contratoId).maybeSingle();
      if (!vivo) return;
      if (error || !c) { setErroCarga(error?.message ?? "Contrato não encontrado."); return; }
      const ct = c as ContratoRom;
      const [pes, adi, nfs, cult, prods, tr, ve, mo] = await Promise.all([
        ct.pessoa_id ? supabase.from("pessoas").select("nome").eq("id", ct.pessoa_id).maybeSingle() : Promise.resolve({ data: null }),
        supabase.from("adiantamentos_cliente").select("*").eq("contrato_id", contratoId).order("data"),
        supabase.from("notas_fiscais").select("*").eq("dados_nf_json->>contrato_id", contratoId).eq("status", "autorizada"),
        supabase.from("culturas").select("nome, fator_conversao_kg, fazenda_id").in("fazenda_id", fids).eq("ativa", true),
        supabase.from("insumos").select("nome, subgrupo, unidade").in("fazenda_id", fids).eq("categoria", "produto_agricola").or("ativo.is.null,ativo.eq.true"),
        supabase.from("transportadoras").select("id, razao_social").in("fazenda_id", fids).eq("ativa", true).order("razao_social"),
        supabase.from("veiculos").select("id, placa").in("fazenda_id", fids).eq("ativo", true).order("placa"),
        supabase.from("motoristas").select("id, nome").in("fazenda_id", fids).eq("ativo", true).order("nome"),
      ]);
      if (!vivo) return;
      setContrato(ct);
      setCompradorNome((pes.data as { nome?: string } | null)?.nome ?? ct.comprador ?? "");
      setAdiantamentos((adi.data ?? []) as AdiantamentoCliente[]);
      const abertas = ((nfs.data ?? []) as NotaFiscal[]).filter(notaAguardaRomaneio);
      setNfsDiretas(abertas);
      if (!notaDiretaInicial && !romaneio?.nfe_numero && abertas.length === 1) setNotaDiretaId(abertas[0].id);
      // Romaneio do destino de uma NF aproximada: a carga já saiu com o peso da nota (sem balança na fazenda)
      const daNota = notaDiretaInicial && !romaneio ? abertas.find(n => n.id === notaDiretaInicial) : undefined;
      if (daNota) {
        const dj = (daNota.dados_nf_json ?? {}) as Record<string, unknown>;
        setF(p => ({ ...p, pesoEstimado: true, pesoEstimadoKg: String(pesoDaNota(daNota.itens_json)), data: daNota.data_emissao?.slice(0, 10) || p.data,
          placa: p.placa || String(dj.transp_placa ?? dj.placa ?? "") }));
      }
      setCulturas((cult.data ?? []) as { nome: string; fator_conversao_kg?: number | null }[]);
      setProdutosAgr((prods.data ?? []) as { nome: string; subgrupo?: string | null; unidade?: string | null }[]);
      setTransportadoras(((tr.data ?? []) as { id: string; razao_social: string }[]).map(t => ({ id: t.id, nome: t.razao_social })));
      setVeiculos((ve.data ?? []) as { id: string; placa: string }[]);
      setMotoristas((mo.data ?? []) as Ref[]);
    })();
    return () => { vivo = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contratoId]);

  // ── cálculos em tempo real (mesmas fórmulas da classificação ABIOVE/MAPA) ──
  const produto = contrato?.produto ?? "Soja";
  const cls = classeDoProduto(produto, culturas, produtosAgr);
  const isSoja = produto.toLowerCase().startsWith("soja");
  const isMilho = produto.toLowerCase().startsWith("milho");
  const plCalc = f.pesoEstimado ? (Number(f.pesoEstimadoKg) || 0) : (f.pesoBruto && f.tara ? Number(f.pesoBruto) - Number(f.tara) : 0);
  const romUmidade = parseFloat(f.umidade) || 0;
  const romImpureza = parseFloat(f.impureza) || 0;
  const pArd = parseFloat(f.ardidos) || 0, pMof = parseFloat(f.mofados) || 0, pFer = parseFloat(f.fermentados) || 0;
  const pGer = parseFloat(f.germinados) || 0, pEsv = parseFloat(f.esverdeados) || 0, pQue = parseFloat(f.quebrados) || 0;
  const pCar = parseFloat(f.carunchados) || 0, pOut = parseFloat(f.outros_avariados) || 0;
  const romAvariados = +(pArd + pMof + pFer + pGer + pEsv + pQue + pCar + pOut).toFixed(2);
  const descUmid = plCalc > 0 ? calcDescUmidade(plCalc, romUmidade, cls.umidade_padrao) : 0;
  const descImpur = plCalc > 0 ? calcDescImpureza(plCalc, romImpureza, cls.impureza_padrao) : 0;
  const descAvar = plCalc > 0 ? calcDescAvariados(plCalc, romAvariados, cls.avariados_padrao) : 0;
  const pesoClass = plCalc > 0 ? Math.max(0, +(plCalc - descUmid - descImpur - descAvar).toFixed(2)) : 0;
  const sacasCalc = pesoClass > 0 ? +(pesoClass / cls.kg_saca).toFixed(3) : 0;
  const temClassif = romUmidade > 0 || romImpureza > 0 || romAvariados > 0;
  const pesoDest = parseFloat(f.peso_destino) || 0;
  const sacasFat = parseFloat(f.sacas_faturadas) || 0;
  const difKg = pesoDest > 0 && pesoClass > 0 ? +(pesoClass - pesoDest).toFixed(2) : 0;
  const notaDireta = nfsDiretas.find(n => n.id === notaDiretaId);
  const adiantSaldo = adiantamentos.reduce((t, a) => t + a.valor - a.valor_aplicado, 0);
  const saldoSc = Math.max(0, (contrato?.quantidade_sc ?? 0) - (contrato?.entregue_sc ?? 0));

  const fechar = () => { if (!salvando) onClose(); };

  async function proximoNumero(): Promise<string> {
    const { data } = await supabase.from("romaneios").select("numero").in("fazenda_id", fids);
    const max = (data ?? []).reduce((m: number, r: { numero?: string | null }) => {
      const n = Number(/(\d+)\s*$/.exec(String(r.numero ?? ""))?.[1] ?? 0);
      return n > m ? n : m;
    }, 0);
    return `ROM-${String(max + 1).padStart(4, "0")}`;
  }

  // O romaneio do recebedor passa a valer como peso real: liga à NF aproximada e oferece a complementar quando veio mais peso
  async function vincularRomaneioNf(romaneioId: string): Promise<boolean> {
    if (!notaDiretaId) return false;
    const r = await fetch("/api/contratos/vincular-romaneio-nf", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ romaneio_id: romaneioId, nota_id: notaDiretaId }) });
    const j = await r.json().catch(() => ({})) as { ok?: boolean; error?: string; aviso?: string; nota_numero?: string; conferencia?: { situacao: string; diferenca_kg: number; valor_diferenca: number } };
    if (!j.ok || !j.conferencia) { alert(`O romaneio foi salvo, mas não foi ligado à NF: ${j.error ?? `HTTP ${r.status}`}`); return false; }
    if (j.aviso) alert(j.aviso);
    if (j.conferencia.situacao === "complemento") {
      const ok = await confirmarAcao({ titulo: "Emitir NF complementar", perigo: false, textoConfirmar: "Abrir complementar",
        mensagem: `O romaneio veio com ${j.conferencia.diferenca_kg.toLocaleString("pt-BR")} kg a mais que a NF ${j.nota_numero} (${fmtR$(j.conferencia.valor_diferenca)}). Abrir a NF complementar agora? Você também pode emitir depois, pelo botão "Emitir complementar" da carga na Expedição.` });
      if (ok) { router.push(`/comercial/faturamento?complementar=${notaDiretaId}`); return true; }
    } else if (j.conferencia.situacao === "a_menor") {
      alert(`O romaneio veio com ${Math.abs(j.conferencia.diferenca_kg).toLocaleString("pt-BR")} kg a menos que a NF ${j.nota_numero}. O título e o contrato seguem o peso real. Não há documento fiscal definido para esse caso: confira com o contador.`);
    }
    return false;
  }

  async function salvar() {
    if (!contrato) return;
    if (!f.placa.trim() || plCalc <= 0) return;
    if (!f.pesoEstimado && (!f.pesoBruto || !f.tara)) { alert("Informe Peso Bruto e Tara."); return; }
    if (!(await confirmarAcao({ titulo: "Confirmar ação", mensagem: `Confira os dados antes de confirmar. ${romaneio ? "As alterações do romaneio serão gravadas." : "O romaneio será gravado e consome o saldo do contrato."}`, perigo: false }))) return;
    setSalvando(true);
    try {
      const motoristaNome = f.motorista_id ? (motoristas.find(m => m.id === f.motorista_id)?.nome ?? f.motorista_nome) : f.motorista_nome;
      const comum = {
        placa: f.placa.toUpperCase().trim(),
        peso_bruto_kg: f.pesoEstimado ? plCalc : Number(f.pesoBruto),
        tara_kg: f.pesoEstimado ? 0 : Number(f.tara),
        is_peso_estimado: f.pesoEstimado,
        rota: f.rota,
        transportadora_id: f.transportadora_id || null,
        veiculo_id: f.veiculo_id || null,
        motorista_id: f.motorista_id || null,
        motorista_nome: motoristaNome || null,
        umidade_pct: romUmidade || undefined,
        umidade_padrao_pct: temClassif ? cls.umidade_padrao : undefined,
        desconto_umidade_kg: descUmid || undefined,
        impureza_pct: romImpureza || undefined,
        impureza_padrao_pct: temClassif ? cls.impureza_padrao : undefined,
        desconto_impureza_kg: descImpur || undefined,
        avariados_pct: romAvariados || undefined,
        avariados_padrao_pct: temClassif ? cls.avariados_padrao : undefined,
        desconto_avariados_kg: descAvar || undefined,
        // Ligado à NF aproximada, o peso do destino é o real e é ele que consome o contrato
        peso_classificado_kg: notaDiretaId && pesoDest > 0 ? pesoDest : temClassif ? pesoClass : plCalc,
        data: f.data || hojeLocal(),
        ph_hl: parseFloat(f.ph) || undefined,
        ardidos_pct: pArd || undefined, mofados_pct: pMof || undefined, fermentados_pct: pFer || undefined,
        germinados_pct: pGer || undefined, esverdeados_pct: pEsv || undefined, quebrados_pct: pQue || undefined,
        carunchados_pct: pCar || undefined, outros_avariados_pct: pOut || undefined,
        peso_liquido_destino: pesoDest || undefined,
        sacas_faturadas: sacasFat || undefined,
        diferenca_kg: pesoDest > 0 && pesoClass > 0 ? difKg : undefined,
        obs_divergencia: f.obs_divergencia || undefined,
      };
      let aviso485 = false;

      // ── EDIÇÃO ──
      if (romaneio) {
        try { await atualizarRomaneio(romaneio.id, comum); }
        catch (e) { if (!faltaColuna485(e)) throw e; aviso485 = true; await atualizarRomaneio(romaneio.id, semColunas485(comum)); }
        if (aviso485) alert("Romaneio salvo. Rota e \"peso estimado\" só ficam gravados depois que a Seção 485 rodar no banco.");
        const saiu = await vincularRomaneioNf(romaneio.id);
        if (!saiu) onSaved();
        return;
      }

      // ── CRIAÇÃO ──
      const novo = {
        ...comum,
        contrato_id: contrato.id,
        fazenda_id: contrato.fazenda_id ?? fazendaId,
        produtor_id: contrato.produtor_id ?? undefined,
        numero: await proximoNumero(),
      };
      let criado: Romaneio;
      try { criado = await criarRomaneio(novo); }
      catch (e) { if (!faltaColuna485(e)) throw e; aviso485 = true; criado = await criarRomaneio(semColunas485(novo)); }

      // Saldo do banco após o gatilho atualizar entregue_sc
      const { data: cAtual } = await supabase.from("contratos")
        .select("lancamento_cr_id, preco, moeda, pessoa_id, ciclo_id, ano_safra_id").eq("id", contrato.id).maybeSingle();

      // ── CR da entrega ── (contrato com recebimento por carga: o CR nasce da NF-e de venda, não do romaneio)
      if (!f.aplicarAdiant && !contrato.recebimento_por_carga) {
        const preco = contrato.preco ?? cAtual?.preco ?? 0;
        const moeda = contrato.moeda ?? cAtual?.moeda ?? "BRL";
        const scs = sacasFat > 0 ? sacasFat : notaDiretaId && pesoDest > 0 ? +(pesoDest / cls.kg_saca).toFixed(3) : sacasCalc;
        const valorEnt = +(scs * preco).toFixed(2);
        if (valorEnt > 0) {
          const nome = (compradorNome || contrato.comprador || "").split(" ").slice(0, 3).join(" ");
          const og = await resolverOperacaoGerencialPorClassificacao(contrato.fazenda_id ?? fazendaId, classificacaoVendaPorProduto(contrato.produto) ?? "");
          const { error: eCr } = await supabase.from("lancamentos").insert({
            fazenda_id: contrato.fazenda_id ?? fazendaId,
            tipo: "receber",
            descricao: `Receita Grãos — ${nome} (${criado.numero})`,
            categoria: "Receita Grãos",
            operacao_gerencial_id: og ?? null,
            data_lancamento: hojeLocal(),
            data_vencimento: contrato.data_pagamento ?? hojeLocal(),
            valor: valorEnt,
            moeda,
            status: "em_aberto",
            ciclo_id: cAtual?.ciclo_id ?? contrato.ciclo_id ?? null,
            ano_safra_id: cAtual?.ano_safra_id ?? contrato.ano_safra_id ?? null,
            contrato_id: contrato.id,
            romaneio_id: criado.id,
            pessoa_id: contrato.pessoa_id ?? null,
            observacao: `Faturamento de romaneio ${criado.numero} · ${scs.toFixed(3)} sc`,
            auto: true,
          });
          if (eCr) alert(`Romaneio salvo, mas o título a receber não foi criado: ${eCr.message}`);
          // Reduz o CR "previsto" do contrato pelo mesmo valor
          const crPrevId = contrato.lancamento_cr_id ?? cAtual?.lancamento_cr_id;
          if (!eCr && crPrevId) {
            const { data: crPrev } = await supabase.from("lancamentos").select("valor, status").eq("id", crPrevId).maybeSingle();
            if (crPrev && crPrev.status === "previsto") {
              const novoValor = Math.max(0, +(crPrev.valor - valorEnt).toFixed(2));
              await supabase.from("lancamentos").update({ valor: novoValor, status: novoValor <= 0 ? "cancelado" : "previsto" }).eq("id", crPrevId);
            }
          }
        }
      }

      // ── Adiantamento do cliente abatido nesta entrega (FIFO) ──
      if (f.aplicarAdiant && f.adiantValor) {
        const valorEntrega = sacasCalc * (contrato.preco ?? 0);
        const valorAplicar = Math.min(Math.max(0, parseFloat(f.adiantValor.replace(",", "."))), valorEntrega, adiantSaldo);
        if (valorAplicar > 0) {
          const valorCR = Math.max(0, valorEntrega - valorAplicar);
          let crId: string | null = null;
          if (valorCR > 0) {
            const og = await resolverOperacaoGerencialPorClassificacao(contrato.fazenda_id ?? fazendaId, classificacaoVendaPorProduto(contrato.produto) ?? "");
            const { data: crRow } = await supabase.from("lancamentos").insert({
              fazenda_id: contrato.fazenda_id ?? fazendaId,
              tipo: "receber",
              descricao: `Venda — ${(contrato.comprador || "").split(" ").slice(0, 3).join(" ")} (${criado.numero})`,
              categoria: "Receita Grãos",
              operacao_gerencial_id: og ?? null,
              data_lancamento: hojeLocal(), data_vencimento: hojeLocal(),
              valor: Math.round(valorCR * 100) / 100,
              moeda: contrato.moeda,
              status: "em_aberto",
              auto: true,
              observacao: `Adiantamento abatido: ${fmtR$(valorAplicar)} · Valor bruto: ${fmtR$(valorEntrega)}`,
            }).select("id").maybeSingle();
            crId = crRow?.id ?? null;
          }
          let restante = valorAplicar;
          const pendentes = adiantamentos.filter(a => a.status !== "quitado").sort((a, b) => a.data.localeCompare(b.data));
          for (const adiant of pendentes) {
            if (restante <= 0) break;
            const aplicar = Math.min(restante, adiant.valor - adiant.valor_aplicado);
            const novoApl = adiant.valor_aplicado + aplicar;
            await supabase.from("adiantamentos_cliente")
              .update({ valor_aplicado: Math.round(novoApl * 100) / 100, status: novoApl >= adiant.valor ? "quitado" : "parcial" })
              .eq("id", adiant.id);
            await supabase.from("aplicacoes_adiantamento").insert({
              fazenda_id: contrato.fazenda_id ?? fazendaId, adiantamento_id: adiant.id,
              lancamento_id: crId, romaneio_id: criado.id,
              data_aplicacao: hojeLocal(), valor_aplicado: Math.round(aplicar * 100) / 100,
              observacao: `Romaneio ${criado.numero}`,
            });
            restante -= aplicar;
          }
          const novoContrApl = (contrato.adiantamento_aplicado ?? 0) + valorAplicar;
          await supabase.from("contratos").update({ adiantamento_aplicado: Math.round(novoContrApl * 100) / 100 }).eq("id", contrato.id);
        }
      }
      if (aviso485) alert("Romaneio salvo. Rota e \"peso estimado\" só ficam gravados depois que a Seção 485 rodar no banco.");
      const saiu = await vincularRomaneioNf(criado.id);
      if (!saiu) onSaved();
    } catch (e) {
      alert("Erro ao salvar romaneio: " + msgErro(e));
    } finally {
      setSalvando(false);
    }
  }

  const avariadosCampos: { key: keyof Form; label: string }[] = (isSoja || !isMilho)
    ? [
      { key: "ardidos", label: "Ardidos / Queimados (%)" }, { key: "mofados", label: "Mofados (%)" },
      { key: "fermentados", label: "Fermentados (%)" }, { key: "germinados", label: "Germinados (%)" },
      { key: "esverdeados", label: "Esverdeados / Imaturos (%)" }, { key: "quebrados", label: "Quebrados / Amassados (%)" },
      { key: "outros_avariados", label: "Outros Avariados (%)" },
    ]
    : [
      { key: "ardidos", label: "Ardidos e Brotados (%)" }, { key: "mofados", label: "Mofados (%)" },
      { key: "fermentados", label: "Fermentados (%)" }, { key: "carunchados", label: "Carunchados / Atacados por Insetos (%)" },
      { key: "quebrados", label: "Quebrados e Abaulados (%)" }, { key: "outros_avariados", label: "Outros Avariados (%)" },
    ];

  const podeSalvar = !!contrato && !!f.placa.trim() && plCalc > 0 && !salvando;

  return (
    <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.50)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2000 }}>
      <div data-arato-dialog="page" style={{ background: "var(--bg-card)", borderRadius: 14, padding: 26, width: 800, maxWidth: "97vw", maxHeight: "95vh", overflowY: "auto" }}>
        <div data-arato-dialog-body="true" style={{ fontWeight: 600, fontSize: 15, color: "var(--text-1)", marginBottom: 2 }}>
          {romaneio ? `Carga ${romaneio.numero}` : "Nova carga (romaneio de saída)"}
        </div>
        <div data-arato-dialog-body="true" style={{ fontSize: 12, color: "var(--text-2)", marginBottom: 14 }}>
          {romaneio ? "Corrija os dados ou informe o peso no destino. Lançamentos financeiros existentes não são alterados." : "Pesagem, classificação e transporte. Depois de salvar, a carga segue na Expedição: NF-e → MDF-e → peso no destino."}
        </div>

        {erroCarga && <div role="alert" style={{ background: "#FCEBEB", color: "#791F1F", borderRadius: 8, padding: "8px 12px", fontSize: 12, marginBottom: 12 }}>{erroCarga}</div>}

        {contrato && (
          <div style={{ background: "#E8E8E8", borderRadius: 8, padding: "8px 14px", fontSize: 11, display: "flex", gap: 20, flexWrap: "wrap", marginBottom: 14 }}>
            <span>Contrato: <strong>{contrato.numero}</strong></span>
            <span>Comprador: <strong>{(compradorNome || contrato.comprador || "").split(" ").slice(0, 3).join(" ")}</strong></span>
            <span>Produto: <strong>{produto}</strong></span>
            {contrato.modalidade === "fixo" && <span>Preço: <strong>{fmtR$(contrato.preco ?? 0)}/sc</strong></span>}
            <span>Saldo a entregar: <strong>{saldoSc.toLocaleString("pt-BR")} sc</strong></span>
          </div>
        )}

        {/* Rota e transporte */}
        <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 12, marginBottom: 12 }}>
          <div>
            <label data-arato-label="true" style={lbl}>Data de saída *</label>
            <InputData style={inp} value={f.data} onChange={e => setF(p => ({ ...p, data: e.target.value }))} />
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Rota *</label>
            <SelectField style={inp} value={f.rota} onChange={e => setF(p => ({ ...p, rota: e.target.value as RotaCarga }))}>
              {(Object.keys(ROTA_LABEL) as RotaCarga[]).map(r => <option key={r} value={r}>{ROTA_LABEL[r]}</option>)}
            </SelectField>
          </div>
        </div>
        <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, marginBottom: 14 }}>
          <div>
            <label data-arato-label="true" style={lbl}>Transportadora</label>
            <SelectField style={inp} value={f.transportadora_id} onChange={e => setF(p => ({ ...p, transportadora_id: e.target.value }))}>
              <option value="">— própria / não informada —</option>
              {transportadoras.map(t => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </SelectField>
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Veículo (cadastro)</label>
            <SelectField style={inp} value={f.veiculo_id} onChange={e => {
              const v = veiculos.find(x => x.id === e.target.value);
              setF(p => ({ ...p, veiculo_id: e.target.value, placa: v ? v.placa : p.placa }));
            }}>
              <option value="">— digitar a placa —</option>
              {veiculos.map(v => <option key={v.id} value={v.id}>{v.placa}</option>)}
            </SelectField>
          </div>
          <div>
            <label data-arato-label="true" style={lbl}>Motorista</label>
            {motoristas.length > 0 ? (
              <SelectField style={inp} value={f.motorista_id} onChange={e => setF(p => ({ ...p, motorista_id: e.target.value }))}>
                <option value="">— não informado —</option>
                {motoristas.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}
              </SelectField>
            ) : (
              <input style={inp} placeholder="Nome do motorista" value={f.motorista_nome} onChange={e => setF(p => ({ ...p, motorista_nome: e.target.value }))} />
            )}
          </div>
        </div>

        {/* Pesagem */}
        <div data-arato-panel="true" style={{ display: "flex", gap: 8, marginBottom: 10, background: "#F4F6FA", borderRadius: 8, padding: "6px 10px", border: "0.5px solid var(--border-table)", alignItems: "center" }}>
          <label data-arato-label="true" style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: 12 }}>
            <input type="checkbox" checked={f.pesoEstimado} onChange={e => setF(p => ({ ...p, pesoEstimado: e.target.checked, pesoBruto: "", tara: "", pesoEstimadoKg: "" }))} />
            <strong>Peso Estimado (sem balança)</strong>
          </label>
          <span style={{ fontSize: 11, color: "var(--text-3)" }}>
            {f.pesoEstimado ? "Sem balança na fazenda: informe o peso estimado; a NF sai aproximada e o peso real vem do destino" : "Balança própria: informe Peso Bruto e Tara para calcular o Peso Líquido"}
          </span>
        </div>
        {!f.pesoEstimado && (
          <BalancaSerial
            onCapturarBruto={kg => setF(p => ({ ...p, pesoBruto: String(Math.round(kg)) }))}
            onCapturarTara={kg => setF(p => ({ ...p, tara: String(Math.round(kg)) }))}
          />
        )}
        <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: f.pesoEstimado ? "1fr 1fr" : "1fr 1fr 1fr", gap: 12, marginBottom: 14 }}>
          <div>
            <label data-arato-label="true" style={lbl}>Placa do caminhão *</label>
            <input style={{ ...inp, textTransform: "uppercase" }} placeholder="ABC-1D23" value={f.placa} onChange={e => setF(p => ({ ...p, placa: e.target.value }))} />
          </div>
          {f.pesoEstimado ? (
            <div>
              <label data-arato-label="true" style={lbl}>Peso Estimado (kg) *</label>
              <InputNumerico style={{ ...inp, borderColor: "#C9921B" }} decimais={0} placeholder="26500" value={f.pesoEstimadoKg} onChange={v => setF(p => ({ ...p, pesoEstimadoKg: v }))} />
              <div style={{ fontSize: 10, marginTop: 2, color: "#C9921B" }}>≈ {plCalc > 0 ? (plCalc / cls.kg_saca).toFixed(0) : "—"} sc estimadas</div>
            </div>
          ) : (
            <>
              <div>
                <label data-arato-label="true" style={lbl}>Peso bruto (kg) *</label>
                <InputNumerico style={inp} decimais={0} placeholder="43800" value={f.pesoBruto} onChange={v => setF(p => ({ ...p, pesoBruto: v }))} />
              </div>
              <div>
                <label data-arato-label="true" style={lbl}>Tara — caminhão vazio (kg) *</label>
                <InputNumerico style={inp} decimais={0} placeholder="17200" value={f.tara} onChange={v => setF(p => ({ ...p, tara: v }))} />
              </div>
            </>
          )}
        </div>

        {plCalc > 0 && (
          <>
            {/* Classificação */}
            <div data-arato-dialog-heading="true" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "0.5px solid var(--border-table)", paddingBottom: 6, marginBottom: 12 }}>
              <div>
                <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-2)" }}>Classificação do Grão</span>
                <span style={{ marginLeft: 10, fontSize: 10, color: "var(--text-3)" }}>
                  Padrão {produto}: Umidade {cls.umidade_padrao}% · Impureza {cls.impureza_padrao}% · Avariados {cls.avariados_padrao}%
                </span>
              </div>
              <OperationalButton data-arato-button="secondary" type="button"
                onClick={() => setF(p => ({ ...p, umidade: String(cls.umidade_padrao), impureza: String(cls.impureza_padrao),
                  ardidos: "0", mofados: "0", fermentados: "0", germinados: "0", esverdeados: "0", quebrados: "0", carunchados: "0", outros_avariados: "0" }))}
                style={{ fontSize: 11, fontWeight: 600, color: "#111111", background: "#E8E8E8", border: "0.5px solid #A8C8E8", borderRadius: 6, padding: "4px 10px", cursor: "pointer", whiteSpace: "nowrap" }}>
                ✦ Class. Padrão
              </OperationalButton>
            </div>
            <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, marginBottom: 12 }}>
              <div>
                <label data-arato-label="true" style={lbl}>Umidade (%)</label>
                <InputNumerico style={inp} placeholder={String(cls.umidade_padrao)} value={f.umidade} onChange={v => setF(p => ({ ...p, umidade: v }))} />
                {descUmid > 0 && <div style={{ fontSize: 10, color: "#E24B4A", marginTop: 2 }}>Desconto: {fmtPeso(descUmid)}</div>}
              </div>
              <div>
                <label data-arato-label="true" style={lbl}>Impureza / Matérias Estranhas (%)</label>
                <InputNumerico style={inp} placeholder={String(cls.impureza_padrao)} value={f.impureza} onChange={v => setF(p => ({ ...p, impureza: v }))} />
                {descImpur > 0 && <div style={{ fontSize: 10, color: "#E24B4A", marginTop: 2 }}>Desconto: {fmtPeso(descImpur)}</div>}
              </div>
              <div>
                <label data-arato-label="true" style={lbl}>PH — Peso Hectolítrico (kg/hl)</label>
                <InputNumerico style={inp} placeholder={isSoja ? "78" : isMilho ? "74" : "—"} value={f.ph} onChange={v => setF(p => ({ ...p, ph: v }))} />
              </div>
            </div>
            <div data-arato-panel="true" style={{ background: "#F8F9FC", border: "0.5px solid var(--border)", borderRadius: 10, padding: "12px 14px", marginBottom: 12 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-2)", marginBottom: 10, display: "flex", justifyContent: "space-between" }}>
                <span>Avariados — detalhamento{isSoja ? " (ABIOVE / IN MAPA 11/2007)" : isMilho ? " (IN MAPA 60/2011)" : ""}</span>
                {romAvariados > 0 && (
                  <span style={{ fontWeight: 700, color: romAvariados > cls.avariados_padrao ? "#E24B4A" : "#16A34A" }}>
                    Total: {romAvariados.toFixed(2)}%{romAvariados > cls.avariados_padrao ? ` (desc: ${fmtPeso(descAvar)})` : " ✓"}
                  </span>
                )}
              </div>
              <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: (isSoja || !isMilho) ? "repeat(4,1fr)" : "repeat(3,1fr)", gap: 10 }}>
                {avariadosCampos.map(({ key, label }) => (
                  <div key={key}>
                    <label data-arato-label="true" style={lbl}>{label}</label>
                    <InputNumerico style={{ ...inp, padding: "5px 8px" }} value={f[key] as string} onChange={v => setF(p => ({ ...p, [key]: v }))} />
                  </div>
                ))}
              </div>
            </div>

            {/* Apuração */}
            <div style={{ background: "#E8E8E8", borderRadius: 8, padding: "12px 14px", marginBottom: 12, display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 8, textAlign: "center" }}>
              <div><div style={{ fontSize: 10, color: "var(--text-2)" }}>Peso Líquido</div><div style={{ fontSize: 13, fontWeight: 600 }}>{fmtPeso(plCalc)}</div></div>
              <div><div style={{ fontSize: 10, color: "var(--text-2)" }}>Descontos (U+I+A)</div><div style={{ fontSize: 13, fontWeight: 600, color: "#E24B4A" }}>{temClassif ? `−${fmtPeso(descUmid + descImpur + descAvar)}` : "—"}</div></div>
              <div><div style={{ fontSize: 10, color: "var(--text-2)" }}>Peso Classificado</div><div style={{ fontSize: 13, fontWeight: 600 }}>{fmtPeso(temClassif ? pesoClass : plCalc)}</div></div>
              <div>
                <div style={{ fontSize: 10, color: "var(--text-2)" }}>Sacas ({cls.kg_saca} kg)</div>
                <div style={{ fontSize: 15, fontWeight: 600 }}>{sacasCalc.toLocaleString("pt-BR")} sc</div>
                {contrato?.modalidade === "fixo" && <div style={{ fontSize: 10, color: "var(--text-2)" }}>{fmtR$(sacasCalc * (contrato.preco ?? 0))}</div>}
              </div>
            </div>

            {/* Peso no destino */}
            <div data-arato-panel="true" style={{ background: focoDestino ? "#FFF7ED" : "#FBF3E0", border: `0.5px solid ${focoDestino ? "#F97316" : "#F6C87A"}`, borderRadius: 10, padding: "12px 14px", marginBottom: 12 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: "#7A5A12", marginBottom: 8 }}>
                Peso no destino <span style={{ fontWeight: 400, color: "var(--text-3)" }}>— preencha com o ticket de pesagem do comprador/armazém</span>
              </div>
              {nfsDiretas.length > 0 && (
                <div style={{ marginBottom: 10, background: "#FBF3E0", borderRadius: 7, padding: "8px 12px" }}>
                  <label data-arato-label="true" style={{ ...lbl, fontWeight: 600, color: "#7A5200", fontSize: 11 }}>NF aproximada desta carga (romaneio do recebedor)</label>
                  <SelectField style={inp} value={notaDiretaId} onChange={e => setNotaDiretaId(e.target.value)}>
                    <option value="">Não ligar a nenhuma NF</option>
                    {nfsDiretas.map(n => <option key={n.id} value={n.id}>NF {n.numero} · {fmtData(n.data_emissao)} · {pesoDaNota(n.itens_json).toLocaleString("pt-BR")} kg · {fmtR$(n.valor_total)}</option>)}
                  </SelectField>
                  {notaDireta && (() => {
                    const real = pesoDest > 0 ? pesoDest : temClassif ? pesoClass : plCalc;
                    const dif = +(real - pesoDaNota(notaDireta.itens_json)).toFixed(2);
                    return real > 0 ? (
                      <div style={{ fontSize: 11, marginTop: 5, color: dif < 0 ? "#B91C1C" : "#7A5200" }}>
                        Peso real {real.toLocaleString("pt-BR")} kg: {dif > 0 ? `${dif.toLocaleString("pt-BR")} kg a mais, gera NF complementar` : dif < 0 ? `${Math.abs(dif).toLocaleString("pt-BR")} kg a menos que a NF` : "igual à NF"}.
                      </div>
                    ) : null;
                  })()}
                </div>
              )}
              <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
                <div>
                  <label data-arato-label="true" style={lbl}>Peso classificado no destino (kg)</label>
                  <InputNumerico style={inp} decimais={0} placeholder="Ex: 26480" value={f.peso_destino} onChange={v => setF(p => ({ ...p, peso_destino: v }))} />
                  {pesoDest > 0 && pesoClass > 0 && (
                    <div style={{ fontSize: 10, marginTop: 2, color: Math.abs(difKg) / pesoClass > 0.005 ? "#E24B4A" : "#16A34A" }}>
                      {difKg > 0 ? `Quebra: −${fmtPeso(difKg)} (${Math.abs(difKg / pesoClass * 100).toFixed(2)}%)` : difKg < 0 ? `Acréscimo: +${fmtPeso(-difKg)} (${Math.abs(difKg / pesoClass * 100).toFixed(2)}%)` : "Sem divergência ✓"}
                    </div>
                  )}
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Sacas faturadas pelo comprador</label>
                  <InputNumerico style={inp} decimais={3} placeholder={String(sacasCalc)} value={f.sacas_faturadas} onChange={v => setF(p => ({ ...p, sacas_faturadas: v }))} />
                </div>
                <div>
                  <label data-arato-label="true" style={lbl}>Obs. divergência</label>
                  <input style={inp} placeholder="Ex: rejeição por ardidos" value={f.obs_divergencia} onChange={e => setF(p => ({ ...p, obs_divergencia: e.target.value }))} />
                </div>
              </div>
            </div>
          </>
        )}

        {/* Adiantamento do cliente (só na carga nova) */}
        {!romaneio && contrato && sacasCalc > 0 && adiantSaldo > 0 && (
          <div data-arato-panel="true" style={{ background: "#E8E8E8", border: "0.5px solid #111111", borderRadius: 10, padding: "12px 14px", marginBottom: 12 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: f.aplicarAdiant ? 10 : 0 }}>
              <div style={{ fontSize: 11, fontWeight: 600 }}>Adiantamento disponível: <strong>{fmtR$(adiantSaldo)}</strong></div>
              <label data-arato-label="true" style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                <input type="checkbox" checked={f.aplicarAdiant} onChange={e => {
                  const on = e.target.checked;
                  setF(p => ({ ...p, aplicarAdiant: on, adiantValor: on ? String(Math.min(adiantSaldo, sacasCalc * (contrato.preco ?? 0)).toFixed(2)) : "" }));
                }} />
                <span style={{ fontSize: 12, fontWeight: 600 }}>Aplicar nesta entrega</span>
              </label>
            </div>
            {f.aplicarAdiant && (
              <div>
                <label data-arato-label="true" style={lbl}>Valor a abater (R$) — máx. {fmtR$(Math.min(adiantSaldo, sacasCalc * (contrato.preco ?? 0)))}</label>
                <InputNumerico style={inp} value={f.adiantValor} onChange={v => setF(p => ({ ...p, adiantValor: v }))} />
              </div>
            )}
          </div>
        )}

        <div data-arato-dialog-actions="true" style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 8 }}>
          <OperationalButton data-arato-button="secondary" style={btnR} onClick={fechar}>Cancelar</OperationalButton>
          <OperationalButton data-arato-button="toggle" onClick={salvar} disabled={!podeSalvar}
            title={!contrato ? "Carregando o contrato…" : !f.placa.trim() ? "Informe a placa do caminhão" : plCalc <= 0 ? (f.pesoEstimado ? "Informe o peso estimado (kg)" : "Informe o Peso Bruto e a Tara") : undefined}
            style={{ ...btnV, opacity: podeSalvar ? 1 : 0.5, background: f.pesoEstimado ? "#C9921B" : "#1A5CB8" }}>
            {salvando ? "Salvando…" : romaneio ? "Salvar alterações" : "Salvar carga"}
          </OperationalButton>
        </div>
      </div>
    </div>
  );
}
