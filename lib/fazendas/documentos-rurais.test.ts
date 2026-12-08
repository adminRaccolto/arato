import test from "node:test";
import assert from "node:assert/strict";
import { avisosDocumentosRurais, documentosRuraisVigentes, type DocRural } from "./documentos-rurais.ts";

const d = (o: Partial<DocRural>): DocRural => ({ id: Math.random().toString(36).slice(2), sigla: "CAR", fazenda_id: "f1", vencimento: null, ...o });
const nome = (id: string) => ({ f1: "Fazenda Boa Vista", f2: "Fazenda Esperança" } as Record<string, string>)[id] ?? "";

test("vigentes: tira cancelado, ITR pago e CCIR de exercício antigo", () => {
  const docs = [
    d({ id: "car", sigla: "CAR", situacao: "ativo" }),
    d({ id: "car-x", sigla: "CAR", situacao: "cancelado" }),
    d({ id: "nirf-x", sigla: "NIRF", situacao: "cancelado" }),
    d({ id: "itr-pago", sigla: "ITR", exercicio: "2026", situacao: "pago" }),
    d({ id: "itr-pend", sigla: "ITR", exercicio: "2025", situacao: "pendente" }),
    d({ id: "ccir-velho", sigla: "CCIR", exercicio: "2025" }),
    d({ id: "ccir-novo", sigla: "CCIR", exercicio: "2026" }),
    d({ id: "ccir-outra", sigla: "CCIR", exercicio: "2025", fazenda_id: "f2" }),
  ];
  assert.deepEqual(documentosRuraisVigentes(docs).map(x => x.id).sort(), ["car", "ccir-novo", "ccir-outra", "itr-pend"]);
});

test("avisos: vencido e a vencer em 30 dias aparecem; em dia e sem data só contam", () => {
  const r = avisosDocumentosRurais([
    d({ sigla: "ITR", exercicio: "2026", vencimento: "2026-09-30", situacao: "pendente" }),
    d({ sigla: "CCIR", exercicio: "2026", vencimento: "2026-12-20", fazenda_id: "f2" }),
    d({ sigla: "CAR", numero: "MT-1", vencimento: "2027-06-01" }),
    d({ sigla: "NIRF", numero: "1234567" }),
  ], nome, "2026-12-08");
  assert.equal(r.emDia, 1);
  assert.equal(r.semVencimento, 1);
  assert.deepEqual(r.avisos.map(a => [a.sigla, a.titulo, a.produtor, a.situacao, a.dias]), [
    ["ITR", "ITR 2026", "Fazenda Boa Vista", "vencida", -69],
    ["CCIR", "CCIR 2026", "Fazenda Esperança", "vence_15", 12],
  ]);
  assert.equal(r.avisos[0].tipo, "documento_rural");
});
