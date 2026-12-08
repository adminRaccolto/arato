// Vencimentos dos documentos rurais da fazenda (CAR, CCIR, ITR, NIRF) para o Quadro de Avisos da tela inicial.
// Os documentos ficam nas abas da fazenda em Cadastros → Fazendas (tabelas fazenda_cars, fazenda_ccirs, fazenda_itrs,
// fazenda_nirfs). Mesma régua das certidões (lib/fiscal/certidoes.ts): vencido, até 15 dias, até 30 dias, em dia.
import { diasAteData, situacaoVenc, type Aviso } from "../fiscal/certidoes";

export type SiglaDocRural = "CAR" | "CCIR" | "ITR" | "NIRF";

export type DocRural = {
  id: string;
  sigla: SiglaDocRural;
  fazenda_id: string;
  vencimento: string | null;
  numero?: string | null;
  exercicio?: string | null;
  situacao?: string | null;      // CAR: status · CCIR/NIRF: situacao · ITR: status_pagamento
};

const CANCELADO = new Set(["cancelado", "cancelada", "inativo", "inativa"]);

/** Documentos que ainda contam: sem os cancelados, sem ITR pago e, no CCIR, só o do exercício mais recente da fazenda. */
export function documentosRuraisVigentes(docs: DocRural[]): DocRural[] {
  const ultimoCcir = new Map<string, string>();
  for (const d of docs) if (d.sigla === "CCIR") {
    const ex = d.exercicio ?? "";
    if (ex > (ultimoCcir.get(d.fazenda_id) ?? "")) ultimoCcir.set(d.fazenda_id, ex);
  }
  return docs.filter(d => {
    const sit = (d.situacao ?? "").toLowerCase();
    if (CANCELADO.has(sit)) return false;
    if (d.sigla === "ITR" && sit === "pago") return false;
    if (d.sigla === "CCIR" && (d.exercicio ?? "") < (ultimoCcir.get(d.fazenda_id) ?? "")) return false;
    return true;
  });
}

function titulo(d: DocRural): string {
  if (d.sigla === "ITR") return d.exercicio ? `ITR ${d.exercicio}` : "ITR";
  if (d.sigla === "CCIR") return d.exercicio ? `CCIR ${d.exercicio}` : "CCIR";
  return d.numero ? `${d.sigla} ${d.numero}` : d.sigla;
}

/** Avisos (vencidos e a vencer em até 30 dias), quantos estão em dia e quantos não têm vencimento cadastrado. */
export function avisosDocumentosRurais(
  docs: DocRural[], nomeFazenda: (id: string) => string, hoje: string,
): { avisos: Aviso[]; emDia: number; semVencimento: number } {
  const avisos: Aviso[] = [];
  let emDia = 0, semVencimento = 0;
  for (const d of documentosRuraisVigentes(docs)) {
    if (!d.vencimento) { semVencimento++; continue; }
    const situacao = situacaoVenc(d.vencimento, hoje);
    if (situacao === "em_dia") { emDia++; continue; }
    avisos.push({
      id: `doc-${d.sigla}-${d.id}`, tipo: "documento_rural", sigla: d.sigla, produtorId: null,
      produtor: nomeFazenda(d.fazenda_id) || "Fazenda", titulo: titulo(d),
      validade: d.vencimento.slice(0, 10), dias: diasAteData(d.vencimento, hoje), situacao,
    });
  }
  return { avisos, emDia, semVencimento };
}
