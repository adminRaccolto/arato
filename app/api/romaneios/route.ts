import { NextRequest, NextResponse } from "next/server";
import { createClient } from "../../../lib/supabase-servidor";
import { exigirAcessoRegistro } from "../../../lib/api-auth";
import { planoExclusaoCarga, type TituloDaCarga } from "../../../lib/expedicao/exclusao-carga";

// DELETE /api/romaneios?id=<romaneio_id>
// Exclui o romaneio e recalcula entregue_sc + status do contrato
export async function DELETE(req: NextRequest) {
  const admin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id obrigatório" }, { status: 400 });
  const negado = await exigirAcessoRegistro(req, "romaneios", id);
  if (negado) return negado;

  // Busca contrato_id antes de deletar
  const { data: rom, error: errGet } = await admin
    .from("romaneios")
    .select("id, contrato_id, sacas")
    .eq("id", id)
    .maybeSingle();

  if (errGet) return NextResponse.json({ error: errGet.message }, { status: 500 });
  if (!rom)   return NextResponse.json({ error: "Romaneio não encontrado" }, { status: 404 });

  const contratoId = rom.contrato_id;

  // Título a receber gerado pela carga: sai junto se ninguém mexeu nele; com recebimento, borderô, conciliação ou
  // adiantamento abatido, a exclusão é recusada (antes o título ficava órfão no CR — Aula 35, título 64086)
  const [{ data: titulos, error: errTit }, { count: nAplic, error: errApl }] = await Promise.all([
    admin.from("lancamentos").select("id, numero, status, valor, valor_pago, lote_id, conciliado").eq("romaneio_id", id),
    admin.from("aplicacoes_adiantamento").select("id", { count: "exact", head: true }).eq("romaneio_id", id),
  ]);
  if (errTit) return NextResponse.json({ error: errTit.message }, { status: 500 });
  if (errApl) return NextResponse.json({ error: errApl.message }, { status: 500 });
  const plano = planoExclusaoCarga((titulos ?? []) as TituloDaCarga[], nAplic ?? 0);
  if (!plano.ok) return NextResponse.json({ error: plano.motivo }, { status: 409 });
  if (plano.apagar.length) {
    const { error: errLanc } = await admin.from("lancamentos").delete().in("id", plano.apagar);
    if (errLanc) return NextResponse.json({ error: `Título a receber da carga não foi excluído: ${errLanc.message}` }, { status: 500 });
  }

  // Deleta o romaneio
  const { error: errDel } = await admin.from("romaneios").delete().eq("id", id);
  if (errDel) return NextResponse.json({ error: errDel.message }, { status: 500 });

  // O CR "previsto" do contrato foi reduzido quando a carga gerou o título: devolve o valor a ele
  if (plano.valorApagado > 0 && contratoId) {
    const { data: ctr } = await admin.from("contratos").select("lancamento_cr_id").eq("id", contratoId).maybeSingle();
    if (ctr?.lancamento_cr_id) {
      const { data: prev } = await admin.from("lancamentos").select("valor, status").eq("id", ctr.lancamento_cr_id).maybeSingle();
      if (prev && (prev.status === "previsto" || (prev.status === "cancelado" && Number(prev.valor) === 0))) {
        await admin.from("lancamentos").update({ valor: +(Number(prev.valor) + plano.valorApagado).toFixed(2), status: "previsto" }).eq("id", ctr.lancamento_cr_id);
      }
    }
  }

  // Recalcula entregue_sc a partir dos romaneios restantes
  const { data: restantes } = await admin
    .from("romaneios")
    .select("sacas")
    .eq("contrato_id", contratoId);

  const novoEntregue = (restantes ?? []).reduce((s: number, r: { sacas?: number }) => s + (r.sacas ?? 0), 0);

  const { data: contrato } = await admin
    .from("contratos")
    .select("quantidade_sc, status")
    .eq("id", contratoId)
    .maybeSingle();

  const novoStatus =
    (contrato?.status === "cancelado") ? "cancelado" :
    novoEntregue === 0                 ? "aberto"    :
    novoEntregue >= (contrato?.quantidade_sc ?? 0) ? "encerrado" : "parcial";

  await admin.from("contratos").update({ entregue_sc: novoEntregue, status: novoStatus }).eq("id", contratoId);

  return NextResponse.json({ ok: true, entregue_sc: novoEntregue, status: novoStatus });
}
