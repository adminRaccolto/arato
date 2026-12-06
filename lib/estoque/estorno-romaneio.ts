// Estorno de romaneio de entrada confirmado: a entrada dos grãos no estoque é desfeita e o romaneio volta a ser editável.
// Achado 06/12/2026: a tela Romaneio de Entrada não tinha como desfazer um romaneio confirmado (só "Fechar"), e o "×" da
// Colheita Própria apagava o romaneio confirmado deixando a movimentação de entrada solta no estoque (a FK é
// ON DELETE SET NULL) — os grãos continuavam no saldo sem romaneio nenhum por trás.
//
// Este arquivo não importa nada do servidor: as regras puras e a chamada do navegador ficam aqui; a rota
// /api/estoque/romaneio-entrada/estornar faz a gravação com a chave de serviço.

/** Para onde o romaneio volta: o da colheita volta para "Em Pesagem" (Capturar Tara reabre com os dados), o avulso para rascunho. */
export function statusAposEstorno(rom: { colheita_id?: string | null }): "em_pesagem" | "rascunho" {
  return rom.colheita_id ? "em_pesagem" : "rascunho";
}

/** Quanto o saldo do item muda ao apagar as movimentações do romaneio (entrada sai do saldo; saída, se houver, volta). */
export function deltaDoEstorno(movs: { tipo: string | null; quantidade: number | null }[]): number {
  return movs.reduce((s, m) => s + (m.tipo === "saida" ? 1 : -1) * Number(m.quantidade ?? 0), 0);
}

export type RespostaEstornoRomaneio =
  | { ok: true; status: "em_pesagem" | "rascunho"; sacas: number }
  | { ok: false; cancelado?: boolean; error: string };

/**
 * Chamada do navegador. Se o estorno deixar o saldo do grão negativo (parte já saiu em venda/expedição), a rota avisa
 * e a pergunta é feita aqui antes de repetir a chamada.
 */
export async function estornarRomaneioEntradaNoServidor(
  id: string,
  perguntar: (mensagem: string) => Promise<boolean>,
): Promise<RespostaEstornoRomaneio> {
  const chamar = (extra: Record<string, unknown> = {}) => fetch("/api/estoque/romaneio-entrada/estornar", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...extra }),
  });
  let res = await chamar();
  let json = await res.json().catch(() => ({})) as Record<string, unknown>;
  if (res.status === 409 && json.codigo === "SALDO_NEGATIVO") {
    if (!(await perguntar(String(json.error ?? "O saldo do estoque ficará negativo. Estornar mesmo assim?")))) return { ok: false, cancelado: true, error: "" };
    res = await chamar({ aceitar_saldo_negativo: true });
    json = await res.json().catch(() => ({})) as Record<string, unknown>;
  }
  if (!res.ok) return { ok: false, error: String(json.error ?? `Erro HTTP ${res.status}`) };
  return { ok: true, status: json.status as "em_pesagem" | "rascunho", sacas: Number(json.sacas ?? 0) };
}
