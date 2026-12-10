// Quantidade entregue e status do pedido de compra a partir das NFs processadas vinculadas a ele.
// Uma função só para as rotas do servidor (estornar/excluir NF) e para lib/db.ts — eram três cópias da mesma lógica.
//
// Caso real 04/12/2026: estornar a única NF de um pedido desvinculava a NF (pedido_compra_id = null) antes do
// recálculo; o recálculo não achava mais nenhuma NF ligada ao pedido, entendia "pedido manual" e saía sem fazer nada.
// O pedido ficava "Entregue" com a quantidade entregue antiga e a próxima NF não conseguia ser vinculada a ele.
// Agora quem acabou de tirar uma NF do pedido avisa (perdeuNf) e o pedido volta para o que as entregas manuais
// registradas dizem (nenhuma → Aprovado).
import type { SupabaseClient } from "@supabase/supabase-js";
import { alocarEntregaPorLinha, statusPorEntrega } from "./entrega-pedido.ts";

type ItemPedido = { id: string; insumo_id: string | null; quantidade: number; qtd_cancelada: number | null; qtd_entregue: number | null; unidade: string | null };
type NfVinculada = { id: string; status: string | null; entrega_status?: string | null };
type ItemNf = { insumo_id: string | null; pedido_item_id: string | null; quantidade: number; unidade: string | null };
type EntregaManual = { item_id: string | null; quantidade_entregue: number | null };

/** NF que conta como entrega: processada e já confirmada na fazenda. */
export function nfsQueContamComoEntrega(nfs: NfVinculada[]): string[] {
  return nfs.filter(n => n.status === "processada" && n.entrega_status !== "pendente").map(n => n.id);
}

/**
 * Decide a entrega por linha e o status do pedido. Devolve null quando o pedido não deve ser tocado: pedido manual de
 * verdade (nunca teve NF), cujas entregas são registradas à mão e não podem ser pisadas por este recálculo.
 */
export function decidirEntregaPedido(args: {
  itens: ItemPedido[];
  nfsVinculadas: NfVinculada[];
  nfItens: ItemNf[];
  entregasManuais: EntregaManual[];
  perdeuNf: boolean;
}): { entregue: Map<string, number>; status: "entregue" | "parcialmente_entregue" | "aprovado" } | null {
  const { itens, nfsVinculadas, nfItens, entregasManuais, perdeuNf } = args;
  if (!itens.length) return null;
  if (!nfsQueContamComoEntrega(nfsVinculadas).length) {
    if (!nfsVinculadas.length && !perdeuNf) return null;
    // Nenhuma NF processada (saiu a última, ou as ligadas estão pendentes/estornadas): o que fica entregue é só o que
    // foi registrado à mão no pedido
    const entregue = new Map<string, number>(itens.map(it => [it.id, 0]));
    for (const e of entregasManuais) {
      if (e.item_id && entregue.has(e.item_id)) entregue.set(e.item_id, (entregue.get(e.item_id) ?? 0) + Number(e.quantidade_entregue ?? 0));
    }
    return { entregue, status: statusPorEntrega(itens, entregue, false) };
  }
  const entregue = alocarEntregaPorLinha(itens, nfItens);
  return { entregue, status: statusPorEntrega(itens, entregue, nfsQueContamComoEntrega(nfsVinculadas).length > 0) };
}

/**
 * Recalcula qtd_entregue das linhas e o status do pedido. perdeuNf: a chamada vem de uma NF que acabou de sair do
 * pedido (estorno que desvincula, exclusão) — sem isso, um pedido sem NF ligada é tratado como manual e fica como está.
 */
export async function recalcularEntregaPedido(sb: SupabaseClient, pedido_id: string | null | undefined, opts?: { perdeuNf?: boolean }): Promise<void> {
  if (!pedido_id) return;
  const { data: ped } = await sb.from("pedidos_compra").select("status").eq("id", pedido_id).maybeSingle();
  if (!ped) return;
  // Nunca promove rascunho pra aprovado nem reabre um pedido cancelado.
  if (ped.status === "rascunho" || ped.status === "cancelado") return;

  const { data: itens, error: errItens } = await sb.from("pedidos_compra_itens")
    .select("id, insumo_id, quantidade, qtd_cancelada, qtd_entregue, unidade").eq("pedido_id", pedido_id);
  if (errItens) throw new Error(`Erro ao ler itens do pedido: ${errItens.message}`);
  if (!itens?.length) return;

  // Gate por NF de verdade vinculada, não pela flag `fiscal` (pode estar desatualizada — achado 01/10/2026).
  const { data: nfs, error: errNfs } = await sb.from("nf_entradas").select("*").eq("pedido_compra_id", pedido_id);
  if (errNfs) throw new Error(`Erro ao ler NFs do pedido: ${errNfs.message}`);
  const nfsVinculadas = (nfs ?? []) as NfVinculada[];
  if (!nfsVinculadas.length && !opts?.perdeuNf) return; // pedido manual de verdade — nunca recebeu NF

  const nfIds = nfsQueContamComoEntrega(nfsVinculadas);
  let nfItens: ItemNf[] = [];
  if (nfIds.length) {
    const { data, error } = await sb.from("nf_entrada_itens").select("insumo_id, pedido_item_id, quantidade, unidade").in("nf_entrada_id", nfIds);
    if (error) throw new Error(`Erro ao ler itens das NFs do pedido: ${error.message}`);
    nfItens = (data ?? []) as ItemNf[];
  }
  let entregasManuais: EntregaManual[] = [];
  if (!nfIds.length) {
    const { data, error } = await sb.from("pedidos_compra_entregas").select("item_id, quantidade_entregue").eq("pedido_id", pedido_id);
    if (error) throw new Error(`Erro ao ler entregas do pedido: ${error.message}`);
    entregasManuais = (data ?? []) as EntregaManual[];
  }

  const decisao = decidirEntregaPedido({ itens: itens as ItemPedido[], nfsVinculadas, nfItens, entregasManuais, perdeuNf: !!opts?.perdeuNf });
  if (!decisao) return;

  for (const it of itens as ItemPedido[]) {
    const novaQtd = decisao.entregue.get(it.id) ?? 0;
    if (Math.abs(novaQtd - (it.qtd_entregue ?? 0)) > 0.001) {
      const { error } = await sb.from("pedidos_compra_itens").update({ qtd_entregue: novaQtd }).eq("id", it.id);
      if (error) throw new Error(`Erro ao atualizar entrega do pedido: ${error.message}`);
    }
  }
  if (decisao.status !== ped.status) {
    const { error } = await sb.from("pedidos_compra").update({ status: decisao.status }).eq("id", pedido_id);
    if (error) throw new Error(`Erro ao atualizar status do pedido: ${error.message}`);
  }
}
