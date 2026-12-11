"use client";
import { hojeLocal } from "../../../lib/data-local";
import { OperationalButton, OperationalGrid, OperationalHeading } from "../../../components/OperationalUI";
import SelectField from "../../../components/SelectField";
import InputData from "../../../components/InputData";
import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import TopNav from "../../../components/TopNav";
import InputMonetario from "../../../components/InputMonetario";
import InputNumerico from "../../../components/InputNumerico";
import { useAuth } from "../../../components/AuthProvider";
import CascadeSelector, { type CascadeValues } from "../../../components/CascadeSelector";
import {
  listarColheitasDaConta,
  criarColheita,
  excluirColheita,
  listarRomaneiosEntradaDaColheita,
  criarRomaneioEntrada,
  atualizarRomaneioEntrada,
  confirmarRomaneioEntrada,
  excluirRomaneioEntrada,
  finalizarColheita,
  reabrirColheita,
  listarRomaneiosConfirmadosDasColheitas,
  listarTodosCiclos,
  listarAnosSafra,
  listarTalhoes,
  listarDepositos,
  listarInsumos,
  listarFazendas,
} from "../../../lib/db";
import type { ColheitaRegistro, RomaneioEntrada, Ciclo, AnoSafra, Talhao, Deposito, Insumo, Fazenda } from "../../../lib/supabase";
import { listarCiclosDasFazendas, listarTalhoesDasFazendas } from "../../../lib/db";
import { confirmarAcao } from "../../../components/ConfirmarAcao";
import { totaisDaColheita, type RomaneioParaTotal } from "../../../lib/colheita/totais";
import { estornarRomaneioEntradaNoServidor } from "../../../lib/estoque/estorno-romaneio";

// ────────────────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────────────────

const hoje = () => hojeLocal();
const fmt  = (n: number, d = 0) => n.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });

/** Desconto umidade: ((U - U_pad) / (100 - U_pad)) × PL  — só se U > U_pad */
function descontoUmidade(pl: number, u: number, u_pad: number): number {
  if (u <= u_pad) return 0;
  return ((u - u_pad) / (100 - u_pad)) * pl;
}

/** Tolerância: soja 1% impureza e 0% avariados grátis; milho 1% impureza / 0.5% avariados */
function descontoImpureza(pl: number, pct: number): number {
  const tolerancia = 1;
  const excedente  = Math.max(0, pct - tolerancia);
  return (excedente / 100) * pl;
}

function descontoAvariados(pl: number, pct: number): number {
  const tolerancia = 0.5;
  const excedente  = Math.max(0, pct - tolerancia);
  return (excedente / 100) * pl;
}

function calcRomaneio(
  peso_bruto_kg: number,
  tara_kg: number,
  umidade_pct: number,
  umidade_padrao_pct: number,
  impureza_pct: number,
  avariados_pct: number,
) {
  const pl           = Math.max(0, peso_bruto_kg - tara_kg);
  const d_umid       = descontoUmidade(pl, umidade_pct, umidade_padrao_pct);
  const d_imp        = descontoImpureza(pl, impureza_pct);
  const d_avar       = descontoAvariados(pl, avariados_pct);
  const classificado = Math.max(0, pl - d_umid - d_imp - d_avar);
  const sacas        = classificado / 60;
  return { pl, d_umid, d_imp, d_avar, classificado, sacas };
}

const PRODUTOS_PADRAO: Record<string, { umPad: number; label: string }> = {
  "soja":    { umPad: 14,   label: "Soja" },
  "milho":   { umPad: 14.5, label: "Milho" },
  "milho1":  { umPad: 14.5, label: "Milho 1ª" },
  "milho2":  { umPad: 14.5, label: "Milho 2ª" },
  "algodao": { umPad: 12,   label: "Algodão" },
  "trigo":   { umPad: 13,   label: "Trigo" },
  "sorgo":   { umPad: 13,   label: "Sorgo" },
};

type CommodityClass = { umidade_padrao: number; impureza_padrao: number; avariados_padrao: number; kg_saca: number };
const CLASSE_COMMODITY: Record<string, CommodityClass> = {
  "soja":    { umidade_padrao: 14.0, impureza_padrao: 1.0, avariados_padrao: 8.0, kg_saca: 60 },
  "milho":   { umidade_padrao: 14.5, impureza_padrao: 1.0, avariados_padrao: 6.0, kg_saca: 60 },
  "milho1":  { umidade_padrao: 14.5, impureza_padrao: 1.0, avariados_padrao: 6.0, kg_saca: 60 },
  "milho2":  { umidade_padrao: 14.5, impureza_padrao: 1.0, avariados_padrao: 6.0, kg_saca: 60 },
  "algodao": { umidade_padrao: 12.0, impureza_padrao: 1.5, avariados_padrao: 0.0, kg_saca: 15 },
  "trigo":   { umidade_padrao: 13.0, impureza_padrao: 1.0, avariados_padrao: 2.0, kg_saca: 60 },
  "sorgo":   { umidade_padrao: 13.0, impureza_padrao: 1.0, avariados_padrao: 6.0, kg_saca: 60 },
};
const getClasse = (produto: string): CommodityClass =>
  CLASSE_COMMODITY[produto] ?? { umidade_padrao: 14, impureza_padrao: 1, avariados_padrao: 8, kg_saca: 60 };

function nomeProdutoParaClasse(nome: string): string {
  const n = nome.toLowerCase();
  if (n.includes("algodão") || n.includes("algodao")) return "algodao";
  if (n.includes("trigo")) return "trigo";
  if (n.includes("sorgo")) return "sorgo";
  if (n.includes("milho")) return (n.includes("safrinha") || n.includes("2ª") || n.includes("2a")) ? "milho2" : "milho";
  return "soja";
}

const calcDescUmid  = (pl: number, u: number, uPad: number) => u > uPad ? +(pl * (u - uPad) / (100 - uPad)).toFixed(2) : 0;
const calcDescImp   = (pl: number, i: number, iPad: number) => i > iPad ? +(pl * (i - iPad) / 100).toFixed(2)          : 0;
const calcDescAvar  = (pl: number, a: number, aPad: number) => a > aPad ? +(pl * (a - aPad) / 100).toFixed(2)          : 0;

// ────────────────────────────────────────────────────────────
// Tipos auxiliares
// ────────────────────────────────────────────────────────────

type ColheitaComRomaneios = ColheitaRegistro & { romaneios?: RomaneioEntrada[]; romaneios_confirmados?: number };

// Totais do card vêm dos romaneios confirmados (romaneios_entrada), não dos campos gravados na colheita — estes só
// passam a acompanhar depois da Seção 474. Colheita sem romaneio confirmado mantém o que está gravado.
function aplicarTotais(c: ColheitaComRomaneios, roms: RomaneioParaTotal[]): ColheitaComRomaneios {
  const t = totaisDaColheita(c.area_ha, roms);
  return { ...c, ...t, umidade_media: t.umidade_media ?? undefined, impureza_media: t.impureza_media ?? undefined,
    avariados_media: t.avariados_media ?? undefined, produtividade_sc_ha: t.produtividade_sc_ha ?? undefined };
}
// roms = todos os romaneios da colheita: zerar é certo se nenhum está confirmado (p. ex. depois de estornar o último)
function comRomaneios(c: ColheitaComRomaneios, roms: RomaneioEntrada[]): ColheitaComRomaneios {
  const base = { ...c, romaneios: roms };
  return roms.length > 0 || (c.romaneios_confirmados ?? 0) > 0 ? aplicarTotais(base, roms) : base;
}
async function comTotais(cs: ColheitaComRomaneios[]): Promise<ColheitaComRomaneios[]> {
  if (!cs.length) return cs;
  const roms = await listarRomaneiosConfirmadosDasColheitas(cs.map(c => c.id));
  const porColheita = new Map<string, RomaneioParaTotal[]>();
  for (const r of roms) if (r.colheita_id) porColheita.set(r.colheita_id, [...(porColheita.get(r.colheita_id) ?? []), r]);
  return cs.map(c => { const rs = porColheita.get(c.id); return rs?.length ? aplicarTotais(c, rs) : { ...c, romaneios_confirmados: 0 }; });
}

const COLHEITA_VAZIO: Omit<ColheitaRegistro, "id" | "created_at"> = {
  fazenda_id:            "",
  ciclo_id:              "",
  talhao_id:             "",
  data_colheita:         hoje(),
  deposito_id:           "",
  produto:               "soja",
  variedade:             "",
  area_ha:               0,
  total_kg_bruto:        0,
  total_kg_classificado: 0,
  total_sacas:           0,
};

const ROMANEIO_VAZIO = {
  numero:             "",
  placa:              "",
  motorista:          "",
  peso_bruto_kg:      0,
  tara_kg:            0,
  umidade_pct:        0,
  umidade_padrao_pct: 14,
  impureza_pct:       0,
  avariados_pct:      0,
  ph:                 "",
  ardidos:            "",
  mofados:            "",
  fermentados:        "",
  germinados:         "",
  esverdeados:        "",
  quebrados:          "",
  carunchados:        "",
  outros_avariados:   "",
  data:               hoje(),
  depositoId:         "",
};

// ────────────────────────────────────────────────────────────
// Hook mobile
// ────────────────────────────────────────────────────────────

// ────────────────────────────────────────────────────────────
// Página principal
// ────────────────────────────────────────────────────────────

export default function ColheitaPage() {
  const { fazendaId, fazendaIds, contaId } = useAuth();
  // Nomes de ciclo e talhão da LISTA vêm do cliente todo: a lista junta as fazendas, e um lançamento de outra fazenda
  // aparecia com Safra/Ciclo e Talhão "—" (os do formulário são só da fazenda escolhida).
  const [ciclosCliente, setCiclosCliente] = useState<Ciclo[]>([]);
  const [talhoesCliente, setTalhoesCliente] = useState<Talhao[]>([]);
  useEffect(() => {
    const ids = fazendaIds?.length ? fazendaIds : (fazendaId ? [fazendaId] : []);
    listarCiclosDasFazendas(ids).then(setCiclosCliente).catch(() => {});
    listarTalhoesDasFazendas(ids).then(setTalhoesCliente).catch(() => {});
  }, [fazendaIds?.join(","), fazendaId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [cascade, setCascade] = useState<Partial<CascadeValues>>({});
  const fid = cascade.fazendaId ?? fazendaId ?? "";

  const [colheitas,   setColheitas]   = useState<ColheitaComRomaneios[]>([]);
  const [todosCiclos, setTodosCiclos] = useState<Ciclo[]>([]);
  const [anosSafra,   setAnosSafra]   = useState<AnoSafra[]>([]);
  const [talhoes,     setTalhoes]     = useState<Talhao[]>([]);
  const [depositos,   setDepositos]   = useState<Deposito[]>([]);
  const [insumos,     setInsumos]     = useState<Insumo[]>([]);
  const [fazendas,    setFazendas]    = useState<Fazenda[]>([]);
  const [fazendaFiltro, setFazendaFiltro] = useState("");
  const [anoSafraSel, setAnoSafraSel] = useState("");
  const [expandido,  setExpandido]  = useState<string | null>(null);
  const [loading,    setLoading]    = useState(true);
  const [salvando,   setSalvando]   = useState(false);
  const [erro,       setErro]       = useState<string | null>(null);

  // Modais
  const [modalColheita,  setModalColheita]  = useState(false);
  const [modalRomaneio,  setModalRomaneio]  = useState<string | null>(null); // colheita_id
  const [editRomaneio,   setEditRomaneio]   = useState<RomaneioEntrada | null>(null);
  const [modalFinalizar, setModalFinalizar] = useState<ColheitaComRomaneios | null>(null);

  // Formulários
  const [formColheita, setFormColheita] = useState({ ...COLHEITA_VAZIO });
  const [formRomaneio, setFormRomaneio] = useState({ ...ROMANEIO_VAZIO });
  const [insumoIdFinal, setInsumoIdFinal] = useState("");
  const [insumoIdColheita, setInsumoIdColheita] = useState("");
  const [filtroTipoDeposito, setFiltroTipoDeposito] = useState<"todos"|"proprio"|"terceiro">("todos");
  const [romParaImprimir, setRomParaImprimir] = useState<{ rom: RomaneioEntrada; col: ColheitaComRomaneios } | null>(null);
  // Culturas para pré-seleção automática do produto na finalização

  // ── Carregamento ──────────────────────────────────────────

  const carregar = useCallback(async () => {
    if (!fazendaId) return;
    setLoading(true);
    try {
      const [allC, t, d, ins] = await Promise.all([
        listarColheitasDaConta(fazendaId),
        listarTalhoes(fazendaIds.length ? fazendaIds : fazendaId),
        listarDepositos(fazendaIds.length ? fazendaIds : fazendaId),
        listarInsumos(fazendaId),
      ]);
      const c = fazendaFiltro ? allC.filter(x => x.fazenda_id === fazendaFiltro) : allC;
      setColheitas(await comTotais(c));
      setTalhoes(t);
      setDepositos(d);
      setInsumos(ins.filter(i => i.categoria === "produto_agricola"));
      listarFazendas(fazendaId).then(setFazendas).catch(() => {});
      listarAnosSafra(fazendaId).then(setAnosSafra).catch(() => {});
      listarTodosCiclos(fazendaIds.length ? fazendaIds : fazendaId).then(setTodosCiclos).catch(() => {});
    } catch (e: unknown) {
      setErro(e instanceof Error ? e.message : "Erro ao carregar");
    } finally {
      setLoading(false);
    }
  }, [fazendaId, fazendaIds, fazendaFiltro]);

  useEffect(() => { carregar(); }, [carregar]);

  // Expande colheita e carrega romaneios de entrada
  const toggleExpandir = async (id: string) => {
    if (expandido === id) { setExpandido(null); return; }
    setExpandido(id);
    const roms = await listarRomaneiosEntradaDaColheita(id);
    setColheitas(prev => prev.map(c => c.id === id ? comRomaneios(c, roms) : c));
  };

  // ── Stats ─────────────────────────────────────────────────

  const totalSacas      = colheitas.reduce((s, c) => s + (c.total_sacas ?? 0), 0);
  const totalKgClass    = colheitas.reduce((s, c) => s + (c.total_kg_classificado ?? 0), 0);
  const totalArea       = colheitas.reduce((s, c) => s + (c.area_ha ?? 0), 0);
  const prodMedia       = totalArea > 0 ? totalSacas / totalArea : 0;

  // ── Criar colheita ────────────────────────────────────────

  const abrirModalColheita = () => {
    setCascade({});
    setFormColheita({ ...COLHEITA_VAZIO, fazenda_id: "" });
    setInsumoIdColheita("");
    setModalColheita(true);
  };

  const salvarColheita = async () => {
    if (!fid || !formColheita.ciclo_id) { setErro("Selecione a safra"); return; }
    // O grão escolhido precisa ir junto: é por ele que o romaneio entra no estoque. Antes a tela mandava só o nome
    // ("soja") e a colheita ficava "sem produto vinculado" (achado 06/12/2026).
    if (!insumoIdColheita) { setErro("Escolha o produto (grão). Sem ele o romaneio não entra no estoque. Se o grão não aparece, cadastre-o em Cadastros → Agrícola → Produtos Agrícolas."); return; }
    setSalvando(true);
    setErro(null);
    try {
      await criarColheita({
        ...formColheita,
        fazenda_id:  fid,
        insumo_id:   insumoIdColheita,
        talhao_id:   formColheita.talhao_id   || undefined,
        deposito_id: formColheita.deposito_id  || undefined,
        variedade:   formColheita.variedade    || undefined,
        observacao:  formColheita.observacao   || undefined,
      });
      setModalColheita(false);
      await carregar();
    } catch (e: unknown) {
      setErro(e instanceof Error ? e.message : "Erro ao salvar");
    } finally {
      setSalvando(false);
    }
  };

  // ── Romaneio ──────────────────────────────────────────────

  const abrirRomaneio = (colheitaId: string) => {
    const col = colheitas.find(c => c.id === colheitaId);
    const umPad = PRODUTOS_PADRAO[col?.produto ?? "soja"]?.umPad ?? 14;
    setEditRomaneio(null);
    setFormRomaneio({ ...ROMANEIO_VAZIO, umidade_padrao_pct: umPad, umidade_pct: umPad, data: hoje() });
    setModalRomaneio(colheitaId);
  };

  const abrirCapturarTara = (rom: RomaneioEntrada, colheitaId: string) => {
    setEditRomaneio(rom);
    setFormRomaneio({
      numero:             rom.ticket_numero ?? "",
      placa:              rom.placa ?? "",
      motorista:          rom.motorista ?? "",
      peso_bruto_kg:      rom.peso_bruto_kg,
      tara_kg:            0,
      umidade_pct:        rom.umidade_pct ?? 0,
      umidade_padrao_pct: rom.umidade_padrao_pct ?? 14,
      impureza_pct:       rom.impureza_pct ?? 0,
      avariados_pct:      rom.avariados_pct ?? 0,
      ph:                 rom.ph_hl ? String(rom.ph_hl) : "",
      ardidos:            rom.ardidos_pct ? String(rom.ardidos_pct) : "",
      mofados:            rom.mofados_pct ? String(rom.mofados_pct) : "",
      fermentados:        rom.fermentados_pct ? String(rom.fermentados_pct) : "",
      germinados:         rom.germinados_pct ? String(rom.germinados_pct) : "",
      esverdeados:        rom.esverdeados_pct ? String(rom.esverdeados_pct) : "",
      quebrados:          rom.quebrados_pct ? String(rom.quebrados_pct) : "",
      carunchados:        rom.carunchados_pct ? String(rom.carunchados_pct) : "",
      outros_avariados:   rom.outros_avariados_pct ? String(rom.outros_avariados_pct) : "",
      data:               rom.data,
      depositoId:         rom.deposito_id ?? "",
    });
    setModalRomaneio(colheitaId);
  };

  const calcRom = () => {
    const col     = colheitas.find(c => c.id === modalRomaneio);
    const cls     = getClasse(col?.produto ?? "soja");
    const pl      = Math.max(0, formRomaneio.peso_bruto_kg - formRomaneio.tara_kg);
    // sub-parâmetros avariados
    const pArd = parseFloat(formRomaneio.ardidos)          || 0;
    const pMof = parseFloat(formRomaneio.mofados)          || 0;
    const pFer = parseFloat(formRomaneio.fermentados)      || 0;
    const pGer = parseFloat(formRomaneio.germinados)       || 0;
    const pEsv = parseFloat(formRomaneio.esverdeados)      || 0;
    const pQue = parseFloat(formRomaneio.quebrados)        || 0;
    const pCar = parseFloat(formRomaneio.carunchados)      || 0;
    const pOut = parseFloat(formRomaneio.outros_avariados) || 0;
    const temSub   = pArd + pMof + pFer + pGer + pEsv + pQue + pCar + pOut > 0;
    const avar_pct = temSub ? +(pArd + pMof + pFer + pGer + pEsv + pQue + pCar + pOut).toFixed(2) : formRomaneio.avariados_pct;
    const d_umid   = calcDescUmid(pl, formRomaneio.umidade_pct, cls.umidade_padrao);
    const d_imp    = calcDescImp (pl, formRomaneio.impureza_pct, cls.impureza_padrao);
    const d_avar   = calcDescAvar(pl, avar_pct, cls.avariados_padrao);
    const classificado = Math.max(0, pl - d_umid - d_imp - d_avar);
    const sacas        = +(classificado / cls.kg_saca).toFixed(3);
    return { cls, pl, d_umid, d_imp, d_avar, avar_pct, classificado, sacas,
             pArd, pMof, pFer, pGer, pEsv, pQue, pCar, pOut, temSub };
  };

  const buildPayload = (colheitaId: string) => {
    const col = colheitas.find(c => c.id === colheitaId);
    const { cls, pl, d_umid, d_imp, d_avar, avar_pct, classificado, sacas,
            pArd, pMof, pFer, pGer, pEsv, pQue, pCar, pOut, temSub } = calcRom();
    const temClassif = formRomaneio.umidade_pct > 0 || formRomaneio.impureza_pct > 0 || avar_pct > 0;
    return {
      fazenda_id:           col?.fazenda_id ?? fazendaId!,
      tipo:                 "proprio" as const,
      colheita_id:          colheitaId,
      data:                 formRomaneio.data,
      placa:                formRomaneio.placa.toUpperCase(),
      motorista:            formRomaneio.motorista || null,
      ticket_numero:        formRomaneio.numero || null,
      insumo_id:            col?.insumo_id ?? null,
      produto_nome:         insumos.find(i => i.id === col?.insumo_id)?.nome ?? col?.produto ?? null,
      ciclo_id:             col?.ciclo_id ?? null,
      talhao_id:            col?.talhao_id ?? null,
      peso_bruto_kg:        formRomaneio.peso_bruto_kg,
      tara_kg:              formRomaneio.tara_kg,
      umidade_pct:          formRomaneio.umidade_pct || null,
      umidade_padrao_pct:   temClassif ? cls.umidade_padrao : null,
      desconto_umidade_kg:  d_umid || null,
      impureza_pct:         formRomaneio.impureza_pct || null,
      impureza_padrao_pct:  temClassif ? cls.impureza_padrao : null,
      desconto_impureza_kg: d_imp || null,
      avariados_pct:        avar_pct || null,
      avariados_padrao_pct: temClassif ? cls.avariados_padrao : null,
      desconto_avariados_kg: d_avar || null,
      ardidos_pct:          temSub ? pArd || null : null,
      mofados_pct:          temSub ? pMof || null : null,
      fermentados_pct:      temSub ? pFer || null : null,
      germinados_pct:       temSub ? pGer || null : null,
      esverdeados_pct:      temSub ? pEsv || null : null,
      quebrados_pct:        temSub ? pQue || null : null,
      carunchados_pct:      temSub ? pCar || null : null,
      outros_avariados_pct: temSub ? pOut || null : null,
      ph_hl:                parseFloat(formRomaneio.ph) || null,
      peso_classificado_kg: temClassif ? classificado : pl,
      sacas,
      deposito_id:          formRomaneio.depositoId || null,
      entrada_estoque:      false as const,
    };
  };

  // Passo 1: registra apenas o Peso Bruto → status em_pesagem (sem movimentar estoque)
  const salvarPesoBruto = async () => {
    if (!fazendaId || !modalRomaneio) return;
    if (!formRomaneio.placa.trim()) { setErro("Informe a placa do caminhão"); return; }
    if (formRomaneio.peso_bruto_kg <= 0) { setErro("Informe o peso bruto"); return; }
    setSalvando(true);
    setErro(null);
    try {
      const payload = { ...buildPayload(modalRomaneio), tara_kg: 0, status: "em_pesagem" as const };
      await criarRomaneioEntrada(payload);
      const colId = modalRomaneio;
      setModalRomaneio(null);
      setEditRomaneio(null);
      const roms = await listarRomaneiosEntradaDaColheita(colId);
      setColheitas(prev => prev.map(c => c.id === colId ? comRomaneios(c, roms) : c));
      setExpandido(colId);
    } catch (e: unknown) {
      setErro(e instanceof Error ? e.message : "Erro ao salvar peso bruto");
    } finally {
      setSalvando(false);
    }
  };

  // Passo 2: captura tara, confirma → gera entrada no estoque
  const confirmarEntrada = async () => {
    if (!fazendaId || !modalRomaneio) return;
    if (!formRomaneio.depositoId) { setErro("Selecione o depósito de destino"); return; }
    {
      const colSel = colheitas.find(c => c.id === modalRomaneio);
      if (!colSel?.insumo_id) { setErro("Esta colheita não tem produto (grão) vinculado — sem ele a entrada no estoque não é gerada. Edite a colheita e informe o produto."); return; }
    }
    if (formRomaneio.peso_bruto_kg <= 0) { setErro("Informe o peso bruto"); return; }
    if (formRomaneio.tara_kg <= 0) { setErro("Informe o peso tara"); return; }
    setSalvando(true);
    setErro(null);
    try {
      const payload = { ...buildPayload(modalRomaneio), status: "confirmado" as const };
      let rom: RomaneioEntrada;
      if (editRomaneio) {
        await atualizarRomaneioEntrada(editRomaneio.id, payload);
        rom = { ...editRomaneio, ...payload };
      } else {
        rom = await criarRomaneioEntrada(payload);
      }
      if (!rom.entrada_estoque) {
        await confirmarRomaneioEntrada(rom, fazendaId);
      }
      const colId = modalRomaneio;
      setModalRomaneio(null);
      setEditRomaneio(null);
      const roms = await listarRomaneiosEntradaDaColheita(colId);
      const cols = await comTotais(await listarColheitasDaConta(fazendaId));
      setColheitas(cols.map(c => c.id === colId ? comRomaneios(c, roms) : c));
      setExpandido(colId);
    } catch (e: unknown) {
      setErro(e instanceof Error ? e.message : "Erro ao confirmar entrada");
    } finally {
      setSalvando(false);
    }
  };

  const removerRomaneio = async (rom: RomaneioEntrada, colheitaId: string) => {
    // Confirmado: antes apagava o romaneio e deixava a entrada solta no estoque (os grãos ficavam no saldo).
    // Agora a entrada é estornada primeiro; só então o romaneio sai.
    const confirmado = rom.status === "confirmado" || !!rom.entrada_estoque;
    const sc = rom.sacas ?? ((rom.peso_bruto_kg ?? 0) - (rom.tara_kg ?? 0)) / 60;
    if (!(await confirmarAcao({
      titulo: "Remover romaneio",
      mensagem: confirmado
        ? `Este romaneio já deu entrada de ${fmt(sc, 2)} sc no estoque. A entrada será estornada e o romaneio removido.`
        : "Remover este romaneio?",
      perigo: true,
      textoConfirmar: confirmado ? "Estornar e remover" : "Remover",
    }))) return;
    try {
      if (confirmado) {
        const res = await estornarRomaneioEntradaNoServidor(rom.id, mensagem => confirmarAcao({ titulo: "Saldo ficará negativo", mensagem, perigo: true, textoConfirmar: "Estornar mesmo assim" }));
        if (!res.ok) { if (!res.cancelado) setErro("Não foi possível estornar a entrada no estoque: " + res.error); return; }
      }
      await excluirRomaneioEntrada(rom.id);
      const roms = await listarRomaneiosEntradaDaColheita(colheitaId);
      setColheitas(prev => prev.map(c => c.id === colheitaId ? comRomaneios(c, roms) : c));
    } catch (e: unknown) {
      setErro(e instanceof Error ? e.message : "Erro ao remover");
    }
  };

  // ── Finalizar colheita ────────────────────────────────────

  const finalizarColheitaModal = async () => {
    if (!modalFinalizar || !fazendaId) return;
    setSalvando(true);
    setErro(null);
    try {
      await finalizarColheita(modalFinalizar, insumoIdFinal || null);
      setModalFinalizar(null);
      await carregar();
    } catch (e: unknown) {
      setErro(e instanceof Error ? e.message : "Erro ao finalizar");
    } finally {
      setSalvando(false);
    }
  };

  const reabrir = async (col: ColheitaComRomaneios) => {
    if (!(await confirmarAcao({ titulo: "Reabrir colheita", mensagem: "A colheita volta a aceitar romaneios. Estoque e DRE não mudam.", textoConfirmar: "Reabrir" }))) return;
    try {
      await reabrirColheita(col.id);
      setColheitas(prev => prev.map(c => c.id === col.id ? { ...c, finalizada_em: null, finalizada_por: null } : c));
    } catch (e: unknown) {
      setErro(e instanceof Error ? e.message : "Erro ao reabrir");
    }
  };

  // ── Labels helpers ────────────────────────────────────────

  const CULTURAS: Record<string, string> = { soja: "Soja", milho1: "Milho 1ª", milho2: "Milho 2ª", algodao: "Algodão", trigo: "Trigo", sorgo: "Sorgo" };
  const cicloLabel = (id: string) => {
    const c = ciclosCliente.find(x => x.id === id) ?? todosCiclos.find(x => x.id === id);
    if (!c) return "—";
    const ano = anosSafra.find(a => a.id === c.ano_safra_id)?.descricao ?? "";
    // A descrição do ciclo já traz a safra ("Soja 2026/2027") — não depende da lista de anos safra carregada.
    const base = (c as { descricao?: string | null }).descricao || (CULTURAS[c.cultura] ?? c.cultura);
    return ano && !base.includes(ano) ? `${base} · ${ano}` : base;
  };
  const ciclosDisponiveis = anoSafraSel
    ? todosCiclos.filter(c => c.ano_safra_id === anoSafraSel)
    : todosCiclos;
  const nomeTalhao  = (id?: string) => id ? ((talhoesCliente.find(t => t.id === id) ?? talhoes.find(t => t.id === id))?.nome ?? id) : "—";
  const nomeDeposito = (id?: string) => id ? (depositos.find(d => d.id === id)?.nome ?? id) : "—";

  // ────────────────────────────────────────────────────────────
  // Render
  // ────────────────────────────────────────────────────────────

  return (
    <div data-arato-page="true" style={{ display: "flex", flexDirection: "column", minHeight: "100vh", background: "var(--bg-page)" }}>
      <TopNav />

      <main style={{ flex: 1, padding: "24px 28px" }}>
        {/* Header */}
        <OperationalHeading data-arato-page-heading="true" style={{ display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 24 }}>
          <div>
            <h1 data-arato-h1="true" style={{ fontSize: 22, fontWeight: 600, color: "var(--text-1)", margin: 0 }}>Colheita Própria</h1>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            {fazendas.length > 1 && (
              <SelectField
                value={fazendaFiltro}
                onChange={e => setFazendaFiltro(e.target.value)}
                style={{ padding: "7px 10px", border: "0.5px solid var(--border-table)", borderRadius: 8, fontSize: 13, color: "var(--text-1)", background: "var(--bg-input)" }}
              >
                <option value="">Todas as fazendas</option>
                {fazendas.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}
              </SelectField>
            )}
            <Link href="/estoque/romaneio-entrada" style={{
              background: "#F0F4FA", color: "#2A2A2A", border: "0.5px solid #B8CEED",
              borderRadius: 8, padding: "9px 16px", fontSize: 13, fontWeight: 600,
              textDecoration: "none", display: "inline-block",
            }}>
              ⚖ Romaneio de Entrada
            </Link>
            <OperationalButton data-arato-button="primary"
              onClick={abrirModalColheita}
              style={{
                background: "#1A5C38", color: "#fff", border: "none", borderRadius: 8,
                padding: "9px 18px", fontSize: 13, fontWeight: 600, cursor: "pointer",
              }}
            >
              + Nova Colheita
            </OperationalButton>
          </div>
        </OperationalHeading>

        {/* Stats */}
        <div data-arato-kpis="true" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginBottom: 24 }}>
          {[
            { label: "Registros de colheita", valor: colheitas.length.toString(), cor: "#111111" },
            { label: "Total sacas colhidas",  valor: fmt(totalSacas) + " sc", cor: "#444444" },
            { label: "Total kg classificado", valor: fmt(totalKgClass / 1000, 1) + " t", cor: "#EF9F27" },
            { label: "Produtividade média",   valor: totalArea > 0 ? fmt(prodMedia, 1) + " sc/ha" : "—", cor: "#C9921B" },
          ].map(st => (
            <div data-arato-statistic="display" key={st.label} style={{
              background: "var(--bg-card)", borderRadius: 10, padding: "16px 18px",
              border: "0.5px solid var(--border-table)",
            }}>
              <div style={{ fontSize: 11, color: "#444", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                {st.label}
              </div>
              <div style={{ fontSize: 20, fontWeight: 600, color: st.cor }}>{st.valor}</div>
            </div>
          ))}
        </div>

        {/* Erros */}
        {erro && (
          <div style={{
            background: "#FFF5F5", border: "0.5px solid #FECACA", borderRadius: 8,
            padding: "10px 16px", color: "#E24B4A", fontSize: 13, marginBottom: 16,
            display: "flex", justifyContent: "space-between", alignItems: "center",
          }}>
            {erro}
            <OperationalButton data-arato-button="icon" onClick={() => setErro(null)} style={{ background: "none", border: "none", cursor: "pointer", color: "#E24B4A", fontSize: 16 }}>×</OperationalButton>
          </div>
        )}

        {/* Lista de colheitas */}
        {loading ? (
          <div style={{ textAlign: "center", color: "#444", padding: 48, fontSize: 14 }}>Carregando...</div>
        ) : colheitas.length === 0 ? (
          <div data-arato-statistic="display" style={{
            background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border-table)",
            padding: 48, textAlign: "center", color: "#444",
          }}>
            <div style={{ fontSize: 32, marginBottom: 8 }}>🌾</div>
            <div style={{ fontSize: 15, fontWeight: 600, color: "var(--text-2)", marginBottom: 4 }}>Nenhuma colheita registrada</div>
            <div style={{ fontSize: 13 }}>Clique em "Nova Colheita" para iniciar o registro</div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {colheitas.map(col => {
              const isExp = expandido === col.id;
              const finalizada = !!col.finalizada_em;
              const prodLabel = PRODUTOS_PADRAO[col.produto]?.label ?? col.produto;
              return (
                <div key={col.id} style={{
                  background: "var(--bg-card)", borderRadius: 12, border: "0.5px solid var(--border-table)", overflow: "hidden",
                }}>
                  {/* Cabeçalho do card */}
                  <div style={{ padding: "16px 20px", display: "flex", flexDirection: "row", alignItems: "center", gap: 14 }}>
                    {/* Ícone produto */}
                    <div data-arato-statistic="display" style={{
                      width: 40, height: 40, background: "#E8E8E8", borderRadius: 10,
                      display: "flex", alignItems: "center", justifyContent: "center",
                      fontSize: 18, flexShrink: 0,
                    }}>
                      🌾
                    </div>

                    {/* Infos principais */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 14, color: "var(--text-1)" }}>
                        {prodLabel}{col.variedade ? ` — ${col.variedade}` : ""}
                      </div>
                      <div style={{ fontSize: 12, color: "var(--text-2)", marginTop: 2 }}>
                        {cicloLabel(col.ciclo_id ?? "")} · {nomeTalhao(col.talhao_id)} · {nomeDeposito(col.deposito_id)}
                      </div>
                    </div>

                    {/* Métricas */}
                    <div style={{ display: "flex", gap: 20, flexWrap: "nowrap", flexShrink: 0, alignItems: "center" }}>
                      <div style={{ textAlign: "center" }}>
                        <div style={{ fontSize: 11, color: "#444" }}>Área</div>
                        <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-1)" }}>{fmt(col.area_ha ?? 0, 1)} ha</div>
                      </div>
                      {col.total_sacas > 0 ? (<>
                      <div style={{ textAlign: "center" }}>
                        <div style={{ fontSize: 11, color: "#444" }}>Peso Liq.</div>
                        <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-1)" }}>{fmt(col.total_kg_bruto / 1000, 1)} t</div>
                      </div>
                      <div style={{ textAlign: "center" }}>
                        <div style={{ fontSize: 11, color: "#444" }}>Classificado</div>
                        <div style={{ fontSize: 13, fontWeight: 600, color: "#111111" }}>{fmt(col.total_kg_classificado / 1000, 1)} t</div>
                      </div>
                      <div style={{ textAlign: "center" }}>
                        <div style={{ fontSize: 11, color: "#444" }}>Sacas</div>
                        <div style={{ fontSize: 15, fontWeight: 700, color: "#111111" }}>{fmt(col.total_sacas, 1)} sc</div>
                      </div>
                      {col.produtividade_sc_ha && (
                        <div style={{ textAlign: "center" }}>
                          <div style={{ fontSize: 11, color: "#444" }}>Prod.</div>
                          <div style={{ fontSize: 13, fontWeight: 600, color: "#C9921B" }}>{fmt(col.produtividade_sc_ha, 1)} sc/ha</div>
                        </div>
                      )}
                      {col.umidade_media && (
                        <div style={{ textAlign: "center" }}>
                          <div style={{ fontSize: 11, color: "#444" }}>Umid. méd.</div>
                          <div style={{ fontSize: 13, fontWeight: 600, color: "#EF9F27" }}>{fmt(col.umidade_media, 1)}%</div>
                        </div>
                      )}
                      </>) : (
                        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 12px", background: "#FBF3E0", borderRadius: 8, border: "0.5px solid #F0D888" }}>
                          <span style={{ fontSize: 11, color: "#C9921B", fontWeight: 600 }}>⚖ Aguardando pesagem</span>
                          <OperationalButton data-arato-button="secondary" onClick={() => abrirRomaneio(col.id)} style={{ fontSize: 11, color: "#2A2A2A", background: "#EBF3FF", border: "0.5px solid #B8CEED", borderRadius: 6, padding: "3px 10px", cursor: "pointer", fontWeight: 600 }}>
                            + 1º Romaneio
                          </OperationalButton>
                        </div>
                      )}
                    </div>

                    {/* Botões ação */}
                    <div style={{ display: "flex", gap: 8, flexShrink: 0, flexWrap: "nowrap", width: "auto", alignItems: "center" }}>
                      {finalizada ? (<>
                      <span title={`Finalizada em ${new Date(col.finalizada_em!).toLocaleString("pt-BR")}`}
                        style={{ fontSize: 12, fontWeight: 600, color: "#16A34A", background: "#ECFDF5", border: "0.5px solid #BBF7D0", borderRadius: 7, padding: "6px 12px", whiteSpace: "nowrap" }}>
                        ✓ Finalizada em {new Date(col.finalizada_em!).toLocaleDateString("pt-BR")}
                      </span>
                      <OperationalButton data-arato-button="secondary" onClick={() => reabrir(col)}
                        style={{ background: "#FBF3E0", color: "#7A5200", border: "0.5px solid #F0D888", borderRadius: 7, padding: "6px 12px", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                        Reabrir
                      </OperationalButton>
                      </>) : (<>
                      <OperationalButton data-arato-button="secondary"
                        onClick={() => abrirRomaneio(col.id)}
                        style={{
                          background: "#F0FAF6", color: "#111111", border: "0.5px solid #111111",
                          borderRadius: 7, padding: "6px 12px", fontSize: 12, fontWeight: 600, cursor: "pointer",
                        }}
                      >
                        + Romaneio
                      </OperationalButton>
                      <OperationalButton data-arato-button="primary"
                        onClick={() => {
                          // Auto-seleciona produto vinculado ao ciclo (definido no planejamento)
                          const ciclo = todosCiclos.find(ci => ci.id === col.ciclo_id);
                          setInsumoIdFinal(ciclo?.produto_agricola_id ?? "");
                          setModalFinalizar(col);
                        }}
                        style={{
                          background: "#1A5C38", color: "#fff", border: "none",
                          borderRadius: 7, padding: "6px 12px", fontSize: 12, fontWeight: 600, cursor: "pointer",
                        }}
                      >
                        Finalizar
                      </OperationalButton>
                      </>)}
                      <OperationalButton data-arato-button="secondary"
                        onClick={() => toggleExpandir(col.id)}
                        style={{
                          background: "none", border: "0.5px solid var(--border-table)", borderRadius: 7,
                          padding: "6px 10px", fontSize: 12, cursor: "pointer", color: "var(--text-2)",
                        }}
                      >
                        {isExp ? "▲" : "▼"}
                      </OperationalButton>
                      <OperationalButton data-arato-button="icon"
                        onClick={async () => { if (confirm("Excluir esta colheita e todos os romaneios?")) { await excluirColheita(col.id); await carregar(); } }}
                        style={{
                          background: "none", border: "0.5px solid #FECACA", borderRadius: 7,
                          padding: "6px 10px", fontSize: 12, cursor: "pointer", color: "#E24B4A",
                        }}
                      >
                        ×
                      </OperationalButton>
                    </div>
                  </div>

                  {/* Romaneios expandidos — agrupados por status */}
                  {isExp && (() => {
                    const emPesagem   = (col.romaneios ?? []).filter(r => r.status === "em_pesagem");
                    const confirmados = (col.romaneios ?? []).filter(r => r.status === "confirmado");
                    const thStyle: React.CSSProperties = { padding: "7px 12px", fontWeight: 600, color: "#666", textAlign: "left" as const, whiteSpace: "nowrap" as const, borderBottom: "0.5px solid var(--border-table)" };
                    const thR: React.CSSProperties = { ...thStyle, textAlign: "right" as const };
                    const RomTabela = ({ roms, grupo }: { roms: RomaneioEntrada[]; grupo: "em_pesagem" | "confirmado" }) => (
                      <div data-arato-grid-container="true" style={{ overflowX: "auto" }}>
                        <OperationalGrid data-arato-grid="true" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                          <thead>
                            <tr style={{ background: grupo === "em_pesagem" ? "#FBF3E0" : "#E8F0E8" }}>
                              <th style={thStyle}>Nº</th>
                              <th style={thStyle}>Placa</th>
                              <th style={thR}>Data</th>
                              <th style={thR}>Peso Bruto</th>
                              <th style={thR}>Tara</th>
                              <th style={thR}>Peso Líq.</th>
                              {grupo === "confirmado" && <>
                                <th style={thR}>Umid %</th>
                                <th style={thR}>Imp %</th>
                                <th style={thR}>Avar %</th>
                                <th style={thR}>Classificado</th>
                                <th style={thR}>Sacas</th>
                              </>}
                              <th style={thStyle}></th>
                            </tr>
                          </thead>
                          <tbody>
                            {roms.map(rom => (
                              <tr key={rom.id} style={{ borderBottom: "0.5px solid var(--border-row)" }}>
                                <td style={{ padding: "8px 12px" }}>{rom.ticket_numero || "—"}</td>
                                <td style={{ padding: "8px 12px", fontWeight: 600 }}>{rom.placa || "—"}</td>
                                <td style={{ padding: "8px 12px", textAlign: "right" }}>{rom.data ? new Date(rom.data + "T12:00").toLocaleDateString("pt-BR") : "—"}</td>
                                <td style={{ padding: "8px 12px", textAlign: "right" }}>{fmt(rom.peso_bruto_kg)} kg</td>
                                <td style={{ padding: "8px 12px", textAlign: "right" }}>{rom.tara_kg > 0 ? `${fmt(rom.tara_kg)} kg` : "—"}</td>
                                <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 600 }}>
                                  {rom.tara_kg > 0 ? `${fmt(rom.peso_bruto_kg - rom.tara_kg)} kg` : "—"}
                                </td>
                                {grupo === "confirmado" && <>
                                  <td style={{ padding: "8px 12px", textAlign: "right", color: (rom.umidade_pct ?? 0) > (rom.umidade_padrao_pct ?? 14) ? "#E24B4A" : undefined }}>
                                    {rom.umidade_pct ? `${fmt(rom.umidade_pct, 1)}%` : "—"}
                                  </td>
                                  <td style={{ padding: "8px 12px", textAlign: "right" }}>{rom.impureza_pct ? `${fmt(rom.impureza_pct, 1)}%` : "—"}</td>
                                  <td style={{ padding: "8px 12px", textAlign: "right" }}>{rom.avariados_pct ? `${fmt(rom.avariados_pct, 1)}%` : "—"}</td>
                                  <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 600, color: "#0D0D0D" }}>{fmt(rom.peso_classificado_kg ?? 0, 1)} kg</td>
                                  <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 700, color: "#0D0D0D" }}>{fmt(rom.sacas ?? 0, 2)} sc</td>
                                </>}
                                <td style={{ padding: "8px 12px", whiteSpace: "nowrap", display: "flex", gap: 6 }}>
                                  {grupo === "em_pesagem" && (
                                    <OperationalButton data-arato-button="primary" onClick={() => abrirCapturarTara(rom, col.id)}
                                      style={{ background: "#1A5C38", color: "#fff", border: "none", borderRadius: 6, padding: "4px 10px", fontSize: 11, fontWeight: 600, cursor: "pointer" }}>
                                      ⚖ Capturar Tara
                                    </OperationalButton>
                                  )}
                                  {!finalizada && (
                                  <OperationalButton data-arato-button="icon" onClick={() => removerRomaneio(rom, col.id)}
                                    style={{ background: "none", border: "none", cursor: "pointer", color: "#E24B4A", fontSize: 14 }}>
                                    ×
                                  </OperationalButton>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </OperationalGrid>
                      </div>
                    );
                    return (
                      <div style={{ borderTop: "0.5px solid var(--border-row)", background: "var(--bg-card)" }}>
                        {/* Em pesagem */}
                        {emPesagem.length > 0 && (
                          <>
                            <div style={{ padding: "8px 20px 4px", display: "flex", alignItems: "center", gap: 8 }}>
                              <span style={{ fontSize: 11, fontWeight: 700, color: "#C9921B", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                                ⚖ Em Pesagem — Aguardando Tara ({emPesagem.length})
                              </span>
                            </div>
                            <RomTabela roms={emPesagem} grupo="em_pesagem" />
                          </>
                        )}
                        {/* Confirmados */}
                        {confirmados.length > 0 && (
                          <>
                            <div style={{ padding: "8px 20px 4px" }}>
                              <span style={{ fontSize: 11, fontWeight: 700, color: "#1A5C38", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                                ✓ Entrada Confirmada ({confirmados.length})
                              </span>
                            </div>
                            <RomTabela roms={confirmados} grupo="confirmado" />
                            <div style={{ padding: "8px 20px", background: "#E8E8E8", display: "flex", gap: 24, fontSize: 12 }}>
                              <span><strong>{fmt(confirmados.reduce((s, r) => s + (r.peso_classificado_kg ?? 0), 0), 1)} kg</strong> classificados</span>
                              <span style={{ fontWeight: 700 }}>{fmt(confirmados.reduce((s, r) => s + (r.sacas ?? 0), 0), 2)} sc</span>
                            </div>
                          </>
                        )}
                        {emPesagem.length === 0 && confirmados.length === 0 && (
                          <div style={{ padding: "12px 20px", fontSize: 13, color: "#444" }}>
                            Nenhum romaneio lançado. Clique em "+ Romaneio" para adicionar.
                          </div>
                        )}
                        {finalizada ? (
                          <div style={{ padding: "8px 20px", fontSize: 12, color: "#666" }}>Colheita finalizada: para lançar ou remover romaneios, clique em Reabrir.</div>
                        ) : <div style={{ padding: "8px 20px" }}>
                          <OperationalButton data-arato-button="secondary" onClick={() => abrirRomaneio(col.id)}
                            style={{ fontSize: 12, color: "#1A5CB8", background: "#EBF3FF", border: "0.5px solid #B8CEED", borderRadius: 6, padding: "5px 12px", cursor: "pointer", fontWeight: 600 }}>
                            + Novo Romaneio
                          </OperationalButton>
                        </div>}
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* ──────────────────────────────────────────
          MODAL — Nova Colheita
      ────────────────────────────────────────── */}
      {modalColheita && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex:2000 }}>
          <div data-arato-dialog="form" style={{ background: "var(--bg-card)", borderRadius: 12, width: "100%", maxWidth: 520, maxHeight: "90vh", overflowY: "auto" as const, boxShadow: "0 20px 60px rgba(0,0,0,0.2)" }}>
            <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ padding: "20px 24px", borderBottom: "0.5px solid var(--border-table)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h2 data-arato-h2="true" style={{ margin: 0, fontSize: 17, color: "var(--text-1)", fontWeight: 600 }}>Nova Colheita</h2>
              <OperationalButton data-arato-button="icon" onClick={() => setModalColheita(false)} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "#444" }}>×</OperationalButton>
            </div>
            <div data-arato-dialog-body="true" style={{ padding: 24, display: "flex", flexDirection: "column", gap: 16 }}>

              {/* Hierarquia: Fazenda → Safra → Ciclo → Talhão — Produtor/IE não se aplicam a
                  lançamento de operação de campo (são dados fiscais, não de lavoura). */}
              <CascadeSelector
                contaId={contaId}
                fazendaIdFallback={fazendaId}
                values={cascade}
                levels={["fazenda", "anoSafra", "ciclo", "talhao"]}
                anoSafraRequired
                onChange={next => {
                  setCascade(next);
                  setAnoSafraSel(next.anoSafraId ?? "");
                  setFormColheita(p => ({ ...p, fazenda_id: next.fazendaId ?? "", ciclo_id: next.cicloId ?? "", talhao_id: next.talhaoId ?? "" }));
                  // Grão já vem escolhido: o do ciclo (definido no planejamento) ou, havendo um só cadastrado, esse.
                  const ciclo = next.cicloId ? todosCiclos.find(c => c.id === next.cicloId) : undefined;
                  const sugerido = insumos.find(i => i.id === ciclo?.produto_agricola_id) ?? (insumos.length === 1 ? insumos[0] : undefined);
                  if (sugerido && !insumoIdColheita) {
                    setInsumoIdColheita(sugerido.id);
                    setFormColheita(f => ({ ...f, produto: nomeProdutoParaClasse(sugerido.nome) }));
                  }
                }}
              />

              {/* Produto e Variedade */}
              <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 12 }}>
                <label data-arato-label="true">
                  <div style={lbStyle}>Produto *</div>
                  {/* Só os grãos cadastrados: a colheita exige o produto do cadastro (é por ele que o romaneio
                      entra no estoque). A lista "Padrão (classificação)" saiu daqui porque vinha marcada e era recusada ao salvar. */}
                  <SelectField
                    value={insumoIdColheita}
                    onChange={e => {
                      const ins = insumos.find(i => i.id === e.target.value);
                      setInsumoIdColheita(ins ? ins.id : "");
                      if (ins) setFormColheita(f => ({ ...f, produto: nomeProdutoParaClasse(ins.nome) }));
                    }}
                    style={inpStyle}
                  >
                    <option value="">{insumos.length ? "Selecione o grão…" : "Nenhum grão cadastrado"}</option>
                    {insumos.map(i => <option key={i.id} value={i.id}>{i.nome}</option>)}
                  </SelectField>
                  {!insumos.length && (
                    <div style={{ fontSize: 11, color: "#666", marginTop: 4 }}>Cadastre o grão em Cadastros → Agrícola → Produtos Agrícolas.</div>
                  )}
                </label>
                <label data-arato-label="true">
                  <div style={lbStyle}>Variedade / Cultivar</div>
                  <input value={formColheita.variedade ?? ""} onChange={e => setFormColheita(f => ({ ...f, variedade: e.target.value }))} style={inpStyle} placeholder="Ex: TMG 7063" />
                </label>
              </div>

              {/* Área e Data */}
              <div data-arato-dialog-body="true" data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 12 }}>
                <label data-arato-label="true">
                  <div style={lbStyle}>Área colhida (ha)</div>
                  <InputMonetario value={formColheita.area_ha ?? ""} onChange={v => setFormColheita(f => ({ ...f, area_ha: v }))} style={inpStyle} min={0} />
                </label>
                <label data-arato-label="true">
                  <div style={lbStyle}>Data de colheita</div>
                  <InputData calendario type="date" value={formColheita.data_colheita} onChange={e => setFormColheita(f => ({ ...f, data_colheita: e.target.value }))} style={inpStyle} />
                </label>
              </div>

              {/* Armazém de destino */}
              <div data-arato-dialog-body="true">
                <div style={lbStyle}>Armazém de destino</div>
                <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                  {(["todos", "proprio", "terceiro"] as const).map(tp => (
                    <OperationalButton data-arato-button="toggle" key={tp} type="button" onClick={() => setFiltroTipoDeposito(tp)} style={{
                      padding: "4px 12px", borderRadius: 20, fontSize: 12, cursor: "pointer", border: "0.5px solid",
                      background: filtroTipoDeposito === tp ? "#1A5CB8" : "transparent",
                      color: filtroTipoDeposito === tp ? "#fff" : "var(--text-2)",
                      borderColor: filtroTipoDeposito === tp ? "#1A5CB8" : "var(--border-table)",
                    }}>
                      {tp === "todos" ? "Todos" : tp === "proprio" ? "Próprio" : "Terceiro"}
                    </OperationalButton>
                  ))}
                </div>
                <SelectField value={formColheita.deposito_id ?? ""} onChange={e => setFormColheita(f => ({ ...f, deposito_id: e.target.value }))} style={inpStyle}>
                  <option value="">Selecione o armazém...</option>
                  {depositos
                    .filter(d => {
                      if (filtroTipoDeposito === "proprio")   return ["armazem_fazenda", "almoxarifado"].includes(d.tipo);
                      if (filtroTipoDeposito === "terceiro")  return ["armazem_terceiro", "terceiro"].includes(d.tipo);
                      return ["armazem_fazenda", "almoxarifado", "armazem_terceiro", "terceiro"].includes(d.tipo);
                    })
                    .map(d => {
                      const tipoLabel = d.tipo === "armazem_fazenda" ? "próprio" : d.tipo === "almoxarifado" ? "almoxarifado" : d.tipo === "armazem_terceiro" ? "armazém 3°" : "3° parceiro";
                      return <option key={d.id} value={d.id}>{d.nome} ({tipoLabel})</option>;
                    })}
                </SelectField>
              </div>

              {/* Observação */}
              <label data-arato-label="true">
                <div style={lbStyle}>Observação</div>
                <textarea value={formColheita.observacao ?? ""} onChange={e => setFormColheita(f => ({ ...f, observacao: e.target.value }))} style={{ ...inpStyle, height: 60, resize: "vertical" }} placeholder="Observações gerais" />
              </label>

              {erro && <div style={{ color: "#E24B4A", fontSize: 13, background: "#FFF5F5", padding: "8px 12px", borderRadius: 7 }}>{erro}</div>}

              <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", gap: 10, justifyContent: "flex-end", paddingTop: 4 }}>
                <OperationalButton data-arato-button="secondary" onClick={() => setModalColheita(false)} style={btnCancelStyle}>Cancelar</OperationalButton>
                <OperationalButton data-arato-button="primary" onClick={salvarColheita} disabled={salvando} style={btnPrimStyle}>
                  {salvando ? "Salvando..." : "Criar Colheita"}
                </OperationalButton>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ──────────────────────────────────────────
          MODAL — Adicionar Romaneio
      ────────────────────────────────────────── */}
      {modalRomaneio && (() => {
        const { cls, pl, d_umid, d_imp, d_avar, avar_pct, classificado, sacas,
                pArd, pMof, pFer, pGer, pEsv, pQue, pCar, pOut, temSub } = calcRom();
        const totalDescKg = d_umid + d_imp + d_avar;
        const pctDesconto = pl > 0 ? (totalDescKg / pl) * 100 : 0;
        const temClassif  = formRomaneio.umidade_pct > 0 || formRomaneio.impureza_pct > 0 || avar_pct > 0;
        const colheitaSel = colheitas.find(c => c.id === modalRomaneio);
        const produto     = colheitaSel?.produto ?? "soja";
        const isSoja      = produto === "soja";
        const isMilho     = produto === "milho" || produto === "milho1" || produto === "milho2";
        const isCapturarTara = !!editRomaneio;

        const applyPadrao = () => setFormRomaneio(f => ({
          ...f,
          umidade_pct:      cls.umidade_padrao,
          impureza_pct:     cls.impureza_padrao,
          ardidos:          "0",
          mofados:          "0",
          fermentados:      "0",
          germinados:       "0",
          esverdeados:      "0",
          quebrados:        "0",
          carunchados:      "0",
          outros_avariados: "0",
        }));

        return (
          <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex:2000 }}>
            <div data-arato-dialog="page" style={{ background: "var(--bg-card)", borderRadius: 12, width: "100%", maxWidth: 680, maxHeight: "92vh", overflowY: "auto" as const, boxShadow: "0 20px 60px rgba(0,0,0,0.2)" }}>
              <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ padding: "20px 24px", borderBottom: "0.5px solid var(--border-table)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div data-arato-dialog-body="true">
                  <h2 data-arato-h2="true" style={{ margin: 0, fontSize: 17, color: "var(--text-1)", fontWeight: 600 }}>
                    {isCapturarTara ? `Capturar Tara — ${editRomaneio.placa ?? ""}` : "Romaneio de Entrada — Colheita"}
                  </h2>
                  <div data-arato-dialog-body="true" style={{ fontSize: 12, color: "var(--text-2)", marginTop: 3 }}>
                    {PRODUTOS_PADRAO[produto]?.label ?? produto}
                    {colheitaSel?.variedade ? ` — ${colheitaSel.variedade}` : ""}
                    {" · "}Padrão: {cls.umidade_padrao}% umid · {cls.impureza_padrao}% imp · {cls.avariados_padrao}% avar
                    {isCapturarTara && <span style={{ marginLeft: 8, background: "#FBF3E0", color: "#C9921B", padding: "2px 8px", borderRadius: 4, fontWeight: 600 }}>Passo 2: Peso Tara</span>}
                  </div>
                </div>
                <OperationalButton data-arato-button="icon" onClick={() => { setModalRomaneio(null); setEditRomaneio(null); }} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "#444" }}>×</OperationalButton>
              </div>
              <div data-arato-dialog-body="true" style={{ padding: 24, display: "flex", flexDirection: "column", gap: 20 }}>

                {/* Seção 1 — Identificação */}
                <div data-arato-dialog-body="true">
                  <div style={secTitle}>Identificação</div>
                  <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 }}>
                    <label data-arato-label="true">
                      <div style={lbStyle}>Nº Romaneio</div>
                      <input value={formRomaneio.numero} onChange={e => setFormRomaneio(f => ({ ...f, numero: e.target.value }))} style={inpStyle} placeholder="001" />
                    </label>
                    <label data-arato-label="true">
                      <div style={lbStyle}>Placa do Caminhão *</div>
                      <input value={formRomaneio.placa} onChange={e => setFormRomaneio(f => ({ ...f, placa: e.target.value.toUpperCase() }))}
                        style={inpStyle} placeholder="ABC1D234" maxLength={8} readOnly={isCapturarTara} />
                    </label>
                    <label data-arato-label="true">
                      <div style={lbStyle}>Motorista</div>
                      <input value={formRomaneio.motorista} onChange={e => setFormRomaneio(f => ({ ...f, motorista: e.target.value }))}
                        style={inpStyle} placeholder="Nome do motorista" readOnly={isCapturarTara} />
                    </label>
                    <label data-arato-label="true">
                      <div style={lbStyle}>Data</div>
                      <InputData calendario type="date" value={formRomaneio.data} onChange={e => setFormRomaneio(f => ({ ...f, data: e.target.value }))} style={inpStyle} />
                    </label>
                  </div>
                </div>

                {/* Seção 2 — Pesagem */}
                <div data-arato-dialog-body="true">
                  <div style={secTitle}>
                    {isCapturarTara ? "Passo 2 — Peso Tara (caminhão vazio)" : "Pesagem"}
                  </div>
                  <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
                    <label data-arato-label="true">
                      <div style={lbStyle}>Peso Bruto (kg) *</div>
                      {isCapturarTara ? (
                        <div style={{ ...inpStyle, background: "var(--bg-page)", fontWeight: 700, fontSize: 14, color: "#111111", display: "flex", alignItems: "center" }}>
                          {fmt(formRomaneio.peso_bruto_kg)} kg
                        </div>
                      ) : (
                        <InputNumerico decimais={0} value={formRomaneio.peso_bruto_kg || ""} onChange={v => setFormRomaneio(f => ({ ...f, peso_bruto_kg: parseFloat(v) || 0 }))} style={inpStyle} min={0} placeholder="Ex: 45000" />
                      )}
                    </label>
                    <label data-arato-label="true">
                      <div style={lbStyle}>Tara (kg) {isCapturarTara ? "*" : "(opcional)"}</div>
                      <InputNumerico decimais={0} value={formRomaneio.tara_kg || ""} onChange={v => setFormRomaneio(f => ({ ...f, tara_kg: parseFloat(v) || 0 }))} style={inpStyle} min={0} placeholder="Ex: 14000" />
                    </label>
                    <div>
                      <div style={lbStyle}>Peso Líquido (calculado)</div>
                      <div style={{ ...inpStyle, background: "var(--bg-page)", fontWeight: 700, fontSize: 15, color: pl > 0 ? "#111111" : "var(--text-3)", display: "flex", alignItems: "center" }}>
                        {pl > 0 ? `${fmt(pl)} kg` : "—"}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Depósito de destino */}
                <div data-arato-dialog-body="true">
                  <div style={lbStyle}>Armazém / Depósito de Destino {isCapturarTara ? "*" : "(para confirmar)"}</div>
                  <SelectField value={formRomaneio.depositoId} onChange={e => setFormRomaneio(f => ({ ...f, depositoId: e.target.value }))} style={inpStyle}>
                    <option value="">Selecione o depósito...</option>
                    {depositos.filter(d => ["armazem_fazenda", "almoxarifado", "armazem_terceiro", "terceiro"].includes(d.tipo))
                      .map(d => <option key={d.id} value={d.id}>{d.nome}</option>)}
                  </SelectField>
                </div>

                {/* Seção 3 — Classificação do Grão */}
                {pl > 0 && (
                  <div>
                    {/* cabeçalho com botão Class. Padrão */}
                    <div data-arato-dialog-heading="true" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "0.5px solid var(--border-table)", paddingBottom: 6, marginBottom: 14 }}>
                      <div data-arato-dialog-body="true" style={{ fontSize: 12, fontWeight: 600, color: "var(--text-2)" }}>Classificação do Grão</div>
                      <OperationalButton data-arato-button="secondary" type="button" onClick={applyPadrao}
                        style={{ fontSize: 11, fontWeight: 600, color: "#111111", background: "#E8E8E8", border: "0.5px solid #A8C8E8", borderRadius: 6, padding: "4px 10px", cursor: "pointer" }}>
                        ✦ Class. Padrão
                      </OperationalButton>
                    </div>

                    {/* Umidade + Impureza + PH */}
                    <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, marginBottom: 12 }}>
                      <div>
                        <label data-arato-label="true" style={lbStyle}>Umidade (%)</label>
                        <InputNumerico style={{ ...inpStyle, color: formRomaneio.umidade_pct > cls.umidade_padrao ? "#E24B4A" : "var(--text-1)" }}
                          min="0" max="40"
                          placeholder={String(cls.umidade_padrao)}
                          value={formRomaneio.umidade_pct || ""}
                          onChange={v => setFormRomaneio(f => ({ ...f, umidade_pct: parseFloat(v) || 0 }))} />
                        {d_umid > 0 && <div style={{ fontSize: 10, color: "#E24B4A", marginTop: 2 }}>Desc: −{fmt(d_umid, 1)} kg</div>}
                        {formRomaneio.umidade_pct > 0 && formRomaneio.umidade_pct <= cls.umidade_padrao && <div style={{ fontSize: 10, color: "#16A34A", marginTop: 2 }}>Dentro do padrão ✓</div>}
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbStyle}>Impureza / Mat. Estranhas (%)</label>
                        <InputNumerico style={{ ...inpStyle, color: formRomaneio.impureza_pct > cls.impureza_padrao ? "#EF9F27" : "var(--text-1)" }}
                          min="0" max="20"
                          placeholder={String(cls.impureza_padrao)}
                          value={formRomaneio.impureza_pct || ""}
                          onChange={v => setFormRomaneio(f => ({ ...f, impureza_pct: parseFloat(v) || 0 }))} />
                        {d_imp > 0 && <div style={{ fontSize: 10, color: "#EF9F27", marginTop: 2 }}>Desc: −{fmt(d_imp, 1)} kg</div>}
                        {formRomaneio.impureza_pct > 0 && formRomaneio.impureza_pct <= cls.impureza_padrao && <div style={{ fontSize: 10, color: "#16A34A", marginTop: 2 }}>Dentro do padrão ✓</div>}
                      </div>
                      <div>
                        <label data-arato-label="true" style={lbStyle}>PH — Peso Hectolítrico (kg/hl)</label>
                        <InputNumerico style={inpStyle} min="50" max="100"
                          placeholder={isSoja ? "78" : isMilho ? "74" : "—"}
                          value={formRomaneio.ph}
                          onChange={v => setFormRomaneio(f => ({ ...f, ph: v }))} />
                        {formRomaneio.ph && (
                          <div style={{ fontSize: 10, color: parseFloat(formRomaneio.ph) >= (isSoja ? 78 : 74) ? "#16A34A" : "#EF9F27", marginTop: 2 }}>
                            {parseFloat(formRomaneio.ph) >= (isSoja ? 78 : 74) ? "Dentro do padrão ✓" : "Abaixo do mínimo ↓"}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Avariados — detalhamento por commodity */}
                    <div data-arato-panel="true" style={{ background: "#F8F9FC", border: "0.5px solid var(--border)", borderRadius: 10, padding: "12px 14px", marginBottom: 12 }}>
                      <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-2)", marginBottom: 10, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                        <span>Avariados{isSoja ? " — ABIOVE / IN MAPA 11/2007" : isMilho ? " — IN MAPA 60/2011" : ""}</span>
                        {avar_pct > 0 && (
                          <span style={{ fontSize: 11, fontWeight: 700, color: avar_pct > cls.avariados_padrao ? "#E24B4A" : "#16A34A" }}>
                            Total: {avar_pct.toFixed(2)}%
                            {avar_pct > cls.avariados_padrao ? ` (desc: −${fmt(d_avar, 1)} kg)` : " ✓"}
                          </span>
                        )}
                      </div>
                      {(isSoja || !isMilho) ? (
                        <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10 }}>
                          {([
                            { key: "ardidos",          label: "Ardidos / Queimados (%)" },
                            { key: "mofados",          label: "Mofados (%)" },
                            { key: "fermentados",      label: "Fermentados (%)" },
                            { key: "germinados",       label: "Germinados (%)" },
                            { key: "esverdeados",      label: "Esverdeados / Imaturos (%)" },
                            { key: "quebrados",        label: "Quebrados / Amassados (%)" },
                            { key: "outros_avariados", label: "Outros Avariados (%)" },
                          ] as { key: keyof typeof formRomaneio; label: string }[]).map(({ key, label }) => (
                            <div key={String(key)}>
                              <label data-arato-label="true" style={{ fontSize: 10, color: "var(--text-2)", marginBottom: 3, display: "block" }}>{label}</label>
                              <InputNumerico style={{ ...inpStyle, fontSize: 12, padding: "5px 8px" }} min="0" max="100"
                                value={formRomaneio[key] as string}
                                onChange={v => setFormRomaneio(f => ({ ...f, [key]: v }))} />
                            </div>
                          ))}
                          {/* Avariados direto (sem sub-parâmetros) */}
                          {!temSub && (
                            <div>
                              <label data-arato-label="true" style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 3, display: "block" }}>Total direto (%)</label>
                              <InputNumerico style={{ ...inpStyle, fontSize: 12, padding: "5px 8px" }} min="0" max="100"
                                value={formRomaneio.avariados_pct || ""}
                                onChange={v => setFormRomaneio(f => ({ ...f, avariados_pct: parseFloat(v) || 0 }))} />
                              <div style={{ fontSize: 9, color: "var(--text-muted)", marginTop: 2 }}>somente se não detalhar acima</div>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div data-arato-fields="true" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
                          {([
                            { key: "ardidos",          label: "Ardidos e Brotados (%)" },
                            { key: "mofados",          label: "Mofados (%)" },
                            { key: "fermentados",      label: "Fermentados (%)" },
                            { key: "carunchados",      label: "Carunchados / Atacados por Insetos (%)" },
                            { key: "quebrados",        label: "Quebrados e Abaulados (%)" },
                            { key: "outros_avariados", label: "Outros Avariados (%)" },
                          ] as { key: keyof typeof formRomaneio; label: string }[]).map(({ key, label }) => (
                            <div key={String(key)}>
                              <label data-arato-label="true" style={{ fontSize: 10, color: "var(--text-2)", marginBottom: 3, display: "block" }}>{label}</label>
                              <InputNumerico style={{ ...inpStyle, fontSize: 12, padding: "5px 8px" }} min="0" max="100"
                                value={formRomaneio[key] as string}
                                onChange={v => setFormRomaneio(f => ({ ...f, [key]: v }))} />
                            </div>
                          ))}
                          {!temSub && (
                            <div>
                              <label data-arato-label="true" style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 3, display: "block" }}>Total direto (%)</label>
                              <InputNumerico style={{ ...inpStyle, fontSize: 12, padding: "5px 8px" }} min="0" max="100"
                                value={formRomaneio.avariados_pct || ""}
                                onChange={v => setFormRomaneio(f => ({ ...f, avariados_pct: parseFloat(v) || 0 }))} />
                              <div style={{ fontSize: 9, color: "var(--text-muted)", marginTop: 2 }}>somente se não detalhar acima</div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Apuração */}
                    <div style={{ background: temClassif && totalDescKg > 0 ? "#FFF3E0" : "#E8E8E8", borderRadius: 8, padding: "12px 14px" }}>
                      <div style={{ fontSize: 11, fontWeight: 600, color: "#0D0D0D", marginBottom: 8 }}>Apuração — Balança de Entrada (Fazenda)</div>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
                        <div style={{ textAlign: "center" }}>
                          <div style={{ fontSize: 10, color: "var(--text-2)" }}>Peso Líquido</div>
                          <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-1)" }}>{fmt(pl)} kg</div>
                        </div>
                        {temClassif && (
                          <div style={{ textAlign: "center" }}>
                            <div style={{ fontSize: 10, color: "var(--text-2)" }}>Descontos (U+I+A)</div>
                            <div style={{ fontSize: 13, fontWeight: 600, color: "#E24B4A" }}>−{fmt(totalDescKg, 1)} kg ({fmt(pctDesconto, 1)}%)</div>
                          </div>
                        )}
                        <div style={{ textAlign: "center" }}>
                          <div style={{ fontSize: 10, color: "var(--text-2)" }}>Peso Classificado</div>
                          <div style={{ fontSize: 13, fontWeight: 600, color: "#0D0D0D" }}>{fmt(temClassif ? classificado : pl, 1)} kg</div>
                        </div>
                        <div style={{ textAlign: "center" }}>
                          <div style={{ fontSize: 10, color: "var(--text-2)" }}>Sacas ({cls.kg_saca} kg/sc)</div>
                          <div style={{ fontSize: 16, fontWeight: 700, color: "#111111" }}>{fmt(sacas, 2)} sc</div>
                        </div>
                      </div>
                      {!temClassif && <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 6 }}>Preencha a classificação para calcular descontos.</div>}
                    </div>
                  </div>
                )}

                {erro && <div style={{ color: "#E24B4A", fontSize: 13, background: "#FFF5F5", padding: "8px 12px", borderRadius: 7 }}>{erro}</div>}

                <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
                  <OperationalButton data-arato-button="secondary" onClick={() => { setModalRomaneio(null); setEditRomaneio(null); }} style={btnCancelStyle}>Cancelar</OperationalButton>
                  {!isCapturarTara && (
                    <OperationalButton data-arato-button="primary" onClick={salvarPesoBruto} disabled={salvando || formRomaneio.peso_bruto_kg <= 0}
                      style={{ ...btnPrimStyle, background: "#C9921B" }}>
                      {salvando ? "Salvando..." : "⚖ Registrar Peso Bruto"}
                    </OperationalButton>
                  )}
                  <OperationalButton data-arato-button="primary" onClick={confirmarEntrada} disabled={salvando || formRomaneio.tara_kg <= 0 || !formRomaneio.depositoId}
                    style={{ ...btnPrimStyle, background: "#1A5C38" }}>
                    {salvando ? "Confirmando..." : "✓ Confirmar Entrada no Estoque"}
                  </OperationalButton>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ──────────────────────────────────────────
          MODAL — Finalizar Colheita
      ────────────────────────────────────────── */}
      {modalFinalizar && (
        <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex:2000 }}>
          <div data-arato-dialog="form" style={{ background: "var(--bg-card)", borderRadius: 12, width: "100%", maxWidth: 480, maxHeight: "90vh", overflowY: "auto" as const, boxShadow: "0 20px 60px rgba(0,0,0,0.2)" }}>
            <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ padding: "20px 24px", borderBottom: "0.5px solid var(--border-table)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h2 data-arato-h2="true" style={{ margin: 0, fontSize: 17, color: "var(--text-1)", fontWeight: 600 }}>Finalizar Colheita</h2>
              <OperationalButton data-arato-button="icon" onClick={() => setModalFinalizar(null)} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "#444" }}>×</OperationalButton>
            </div>
            <div data-arato-dialog-body="true" style={{ padding: 24, display: "flex", flexDirection: "column", gap: 16 }}>

              {/* Resumo */}
              <div data-arato-dialog-body="true" style={{ background: "#E8E8E8", borderRadius: 10, padding: 16 }}>
                <div style={{ fontWeight: 600, fontSize: 14, color: "#0D0D0D", marginBottom: 8 }}>
                  {PRODUTOS_PADRAO[modalFinalizar.produto]?.label ?? modalFinalizar.produto}
                  {modalFinalizar.variedade ? ` — ${modalFinalizar.variedade}` : ""}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
                  <div style={{ textAlign: "center" }}>
                    <div style={{ fontSize: 10, color: "var(--text-2)" }}>Peso Líquido</div>
                    <div style={{ fontWeight: 600, color: "#0D0D0D" }}>{fmt(modalFinalizar.total_kg_bruto / 1000, 2)} t</div>
                  </div>
                  <div style={{ textAlign: "center" }}>
                    <div style={{ fontSize: 10, color: "var(--text-2)" }}>Classificado</div>
                    <div style={{ fontWeight: 600, color: "#0D0D0D" }}>{fmt(modalFinalizar.total_kg_classificado / 1000, 2)} t</div>
                  </div>
                  <div style={{ textAlign: "center" }}>
                    <div style={{ fontSize: 10, color: "var(--text-2)" }}>Sacas</div>
                    <div style={{ fontWeight: 700, fontSize: 16, color: "#111111" }}>{fmt(modalFinalizar.total_sacas, 1)} sc</div>
                  </div>
                </div>
                {modalFinalizar.produtividade_sc_ha && (
                  <div style={{ marginTop: 8, textAlign: "center", fontSize: 13, color: "#0D0D0D" }}>
                    Produtividade: <strong>{fmt(modalFinalizar.produtividade_sc_ha, 1)} sc/ha</strong>
                  </div>
                )}
              </div>

              {/* Produto para entrada de estoque */}
              {(() => {
                // Romaneios confirmados já deram entrada no estoque um a um — Finalizar não lança de novo (lib/db.ts)
                if ((modalFinalizar.romaneios_confirmados ?? 0) > 0) return (
                  <div style={{ fontSize: 12, background: "#ECFDF5", color: "#14532D", padding: "8px 12px", borderRadius: 8 }}>
                    A entrada no estoque já foi feita pelos <strong>{modalFinalizar.romaneios_confirmados} romaneios confirmados</strong> ({fmt(modalFinalizar.total_sacas, 1)} sc), cada um ao ser confirmado. Finalizar não lança de novo.
                  </div>
                );
                const ciclo = todosCiclos.find(ci => ci.id === modalFinalizar.ciclo_id);
                const produtoNoCiclo = ciclo?.produto_agricola_id ? insumos.find(i => i.id === ciclo.produto_agricola_id) : null;
                return (
                  <label data-arato-label="true">
                    <div style={lbStyle}>Produto colhido — entrada no estoque</div>
                    {produtoNoCiclo ? (
                      <div style={{ fontSize: 12, background: "#E8E8E8", color: "#0D0D0D", padding: "8px 12px", borderRadius: 8, marginBottom: 8, display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: 16 }}>⚡</span>
                        <span>Definido no planejamento do ciclo: <strong>{produtoNoCiclo.nome}</strong></span>
                      </div>
                    ) : (
                      <div style={{ fontSize: 11, background: "#FBF3E0", color: "#7A5200", padding: "8px 12px", borderRadius: 8, marginBottom: 8 }}>
                        Produto não definido no ciclo. Configure em <strong>Cadastros → Safras → editar o ciclo</strong> e selecione o produto colhido. Ou selecione manualmente abaixo.
                      </div>
                    )}
                    <SelectField value={insumoIdFinal} onChange={e => setInsumoIdFinal(e.target.value)} style={inpStyle}>
                      <option value="">Não lançar no estoque agora</option>
                      {insumos.map(i => <option key={i.id} value={i.id}>{i.nome} ({i.unidade})</option>)}
                    </SelectField>
                    {insumos.length === 0 && (
                      <div style={{ fontSize: 11, color: "#C9921B", marginTop: 4 }}>
                        Nenhum produto agrícola cadastrado. Crie em Cadastros → Insumos com categoria Produto Agrícola.
                      </div>
                    )}
                    {insumoIdFinal && (
                      <div style={{ fontSize: 11, color: "#1A5C38", marginTop: 4 }}>
                        Vai dar entrada de <strong>{fmt(modalFinalizar.total_sacas, 1)} sc</strong> de <strong>{insumos.find(i => i.id === insumoIdFinal)?.nome}</strong> no estoque.
                      </div>
                    )}
                  </label>
                );
              })()}

              <div data-arato-dialog-body="true" style={{ background: "#FFFBF0", border: "0.5px solid #FDE68A", borderRadius: 8, padding: "10px 14px", fontSize: 12, color: "#92400E" }}>
                ⚠️ Ao finalizar, a colheita fica fechada: não recebe novos romaneios e os existentes não podem ser removidos por aqui. Se precisar, use <strong>Reabrir</strong>. A produção e a produtividade já estão no DRE pelos romaneios confirmados.
              </div>

              {erro && <div style={{ color: "#E24B4A", fontSize: 13, background: "#FFF5F5", padding: "8px 12px", borderRadius: 7 }}>{erro}</div>}

              <div data-arato-dialog-body="true" data-arato-dialog-actions="true" style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                <OperationalButton data-arato-button="secondary" onClick={() => setModalFinalizar(null)} style={btnCancelStyle}>Cancelar</OperationalButton>
                <OperationalButton data-arato-button="primary" onClick={finalizarColheitaModal} disabled={salvando} style={btnPrimStyle}>
                  {salvando ? "Finalizando..." : "Finalizar Colheita"}
                </OperationalButton>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* ── Modal Imprimir Romaneio ── */}
      {romParaImprimir && (() => {
        const { rom, col } = romParaImprimir;
        const produto = PRODUTOS_PADRAO[col.produto]?.label ?? col.produto;
        return (
          <>
            <style>{`@media print { body * { visibility: hidden; } #rom-print-area, #rom-print-area * { visibility: visible; } #rom-print-area { position: fixed; left: 0; top: 0; width: 100%; padding: 24px; background: #fff; } }`}</style>
            <div data-arato-overlay="true" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 3000 }}>
              <div data-arato-dialog="confirmation" style={{ background: "var(--bg-card)", borderRadius: 12, width: "100%", maxWidth: 480, maxHeight: "90vh", overflowY: "auto", boxShadow: "0 20px 60px rgba(0,0,0,0.2)" }}>
                <div data-arato-dialog-body="true" data-arato-dialog-heading="true" style={{ padding: "16px 24px", borderBottom: "0.5px solid var(--border-table)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <h2 data-arato-h2="true" style={{ margin: 0, fontSize: 16, fontWeight: 600, color: "var(--text-1)" }}>Romaneio de Colheita</h2>
                  <div data-arato-dialog-body="true" style={{ display: "flex", gap: 8 }}>
                    <OperationalButton data-arato-button="primary" onClick={() => window.print()} style={{ background: "#1A5CB8", color: "#fff", border: "none", borderRadius: 7, padding: "7px 14px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>Imprimir</OperationalButton>
                    <OperationalButton data-arato-button="icon" onClick={() => setRomParaImprimir(null)} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "#444" }}>×</OperationalButton>
                  </div>
                </div>
                <div id="rom-print-area" style={{ padding: 24, fontFamily: "monospace", fontSize: 13, color: "#000" }}>
                  <div style={{ textAlign: "center", marginBottom: 16 }}>
                    <div style={{ fontWeight: 700, fontSize: 16 }}>ROMANEIO DE COLHEITA</div>
                    <div style={{ fontSize: 12, color: "#555", marginTop: 4 }}>Nº {rom.ticket_numero || "—"}</div>
                  </div>
                  <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 16 }}>
                    <tbody>
                      {[
                        ["Produto",        produto],
                        ["Variedade",      col.variedade || "—"],
                        ["Data",           rom.data],
                        ["Placa",          rom.placa],
                      ].map(([k, v]) => (
                        <tr key={k} style={{ borderBottom: "0.5px solid #ddd" }}>
                          <td style={{ padding: "5px 8px", fontWeight: 600, width: "40%" }}>{k}</td>
                          <td style={{ padding: "5px 8px" }}>{v}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div style={{ fontWeight: 700, marginBottom: 6, fontSize: 12, textTransform: "uppercase", letterSpacing: "0.05em" }}>Pesagem</div>
                  <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 16 }}>
                    <tbody>
                      {[
                        ["Peso Bruto",     `${fmt(rom.peso_bruto_kg, 0)} kg`],
                        ["Tara",           `${fmt(rom.tara_kg, 0)} kg`],
                        ["Peso Líquido",   `${fmt(rom.peso_bruto_kg - rom.tara_kg, 0)} kg`],
                      ].map(([k, v]) => (
                        <tr key={k} style={{ borderBottom: "0.5px solid #ddd" }}>
                          <td style={{ padding: "5px 8px", fontWeight: 600, width: "40%" }}>{k}</td>
                          <td style={{ padding: "5px 8px" }}>{v}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div style={{ fontWeight: 700, marginBottom: 6, fontSize: 12, textTransform: "uppercase", letterSpacing: "0.05em" }}>Classificação</div>
                  <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 16 }}>
                    <tbody>
                      {[
                        ["Umidade",        `${fmt(rom.umidade_pct ?? 0, 1)}%  (desc: ${fmt(rom.desconto_umidade_kg ?? 0, 1)} kg)`],
                        ["Impureza",       `${fmt(rom.impureza_pct ?? 0, 1)}%  (desc: ${fmt(rom.desconto_impureza_kg ?? 0, 1)} kg)`],
                        ["Avariados",      `${fmt(rom.avariados_pct ?? 0, 1)}%  (desc: ${fmt(rom.desconto_avariados_kg ?? 0, 1)} kg)`],
                        ["Peso Classif.",  `${fmt(rom.peso_classificado_kg ?? 0, 1)} kg`],
                        ["Sacas",          `${fmt(rom.sacas ?? 0, 2)} sc`],
                      ].map(([k, v]) => (
                        <tr key={k} style={{ borderBottom: "0.5px solid #ddd" }}>
                          <td style={{ padding: "5px 8px", fontWeight: 600, width: "40%" }}>{k}</td>
                          <td style={{ padding: "5px 8px" }}>{v}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div style={{ marginTop: 32, borderTop: "1px solid #000", paddingTop: 8, textAlign: "center", fontSize: 12, color: "#555" }}>
                    Assinatura do motorista / responsável
                  </div>
                  <div style={{ marginTop: 4, textAlign: "center", fontSize: 10, color: "#888" }}>Emitido via Arato</div>
                </div>
              </div>
            </div>
          </>
        );
      })()}


    </div>
  );
}

// ── Estilos compartilhados ────────────────────────────────────

const inpStyle: React.CSSProperties = {
  width: "100%", padding: "8px 10px", fontSize: 13, borderRadius: 8,
  border: "0.5px solid #d0d0cc", outline: "none", boxSizing: "border-box",
  background: "var(--bg-input)",
};

const lbStyle: React.CSSProperties = {
  fontSize: 11, color: "#666", marginBottom: 5, fontWeight: 600,
};

const secTitle: React.CSSProperties = {
  fontSize: 12, fontWeight: 700, color: "#444", textTransform: "uppercase",
  letterSpacing: "0.05em", marginBottom: 10, paddingBottom: 6,
  borderBottom: "0.5px solid var(--border-row)",
};

const btnPrimStyle: React.CSSProperties = {
  background: "#111111", color: "#fff", border: "none", borderRadius: 8,
  padding: "9px 20px", fontSize: 13, fontWeight: 600, cursor: "pointer",
};

const btnCancelStyle: React.CSSProperties = {
  background: "var(--bg-page)", color: "#666", border: "0.5px solid #d0d0cc", borderRadius: 8,
  padding: "9px 20px", fontSize: 13, fontWeight: 500, cursor: "pointer",
};

// ── Componente auxiliar ────────────────────────────────────────

function DescontoBox({ label, valor }: { label: string; valor: number }) {
  return (
    <div style={{
      background: valor > 0 ? "#FFF5F5" : "var(--bg-page)",
      borderRadius: 8, padding: "8px 10px", textAlign: "center",
    }}>
      <div style={{ fontSize: 10, color: "var(--text-2)", marginBottom: 2 }}>{label}</div>
      <div style={{ fontWeight: 600, color: valor > 0 ? "#E24B4A" : "#444", fontSize: 13 }}>
        {valor > 0 ? `-${(valor / 1000).toFixed(2)} t` : "—"}
      </div>
    </div>
  );
}
