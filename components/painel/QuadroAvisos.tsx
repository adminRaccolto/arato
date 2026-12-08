"use client";
// Quadro de Avisos da tela inicial: vencimento das certidões (CND) dos produtores, do certificado digital A1 e dos
// documentos rurais das fazendas (CAR, CCIR, ITR, NIRF — Cadastros → Fazendas). Mostra vencidos e os que vencem em
// até 30 dias; o controle completo fica em Fiscal → Certidões (CND) e nas abas da fazenda.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "../AuthProvider";
import { supabase } from "../../lib/supabase";
import { listarProdutoresDaConta } from "../../lib/db";
import { hojeLocal } from "../../lib/data-local";
import { lerPaginas } from "../../lib/paginar";
import { avisosDocumentosRurais, type DocRural } from "../../lib/fazendas/documentos-rurais";
import { montarAvisos, semCndFederal, textoDias, type Aviso, type Certidao, type CertificadoA1, type SituacaoVenc } from "../../lib/fiscal/certidoes";

const COR: Record<SituacaoVenc, string> = { vencida: "#E24B4A", vence_15: "#EF9F27", vence_30: "#C9921B", em_dia: "#16A34A" };
const fmtData = (s: string) => s.slice(0, 10).split("-").reverse().join("/");

export default function QuadroAvisos() {
  const { contaId, fazendaIds } = useAuth();
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const [emDia, setEmDia] = useState(0);
  const [semFederal, setSemFederal] = useState(0);
  const [semVencDoc, setSemVencDoc] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [indisponivel, setIndisponivel] = useState(false);

  useEffect(() => {
    if (!contaId) return;
    let ativo = true;
    Promise.all([
      listarProdutoresDaConta(contaId).catch(() => []),
      supabase.from("produtor_certidoes").select("*").eq("conta_id", contaId).order("id").range(0, 4999),
      fazendaIds?.length
        ? fetch(`/api/cert-meta?fazenda_ids=${fazendaIds.join(",")}`).then(r => r.json()).then(j => (j.certs ?? []) as CertificadoA1[]).catch(() => [] as CertificadoA1[])
        : Promise.resolve([] as CertificadoA1[]),
      carregarDocumentosRurais(fazendaIds ?? []).catch(() => ({ docs: [] as DocRural[], nomes: new Map<string, string>() })),
    ]).then(([prods, cert, certs, rurais]) => {
      if (!ativo) return;
      const certidoes = cert.error ? [] : (cert.data ?? []) as Certidao[];
      setIndisponivel(!!cert.error);
      const nomes = new Map(prods.map(p => [p.id, p.nome]));
      const r = montarAvisos(certidoes, certs, id => nomes.get(id) ?? "", hojeLocal());
      const doc = avisosDocumentosRurais(rurais.docs, id => rurais.nomes.get(id) ?? "", hojeLocal());
      setAvisos([...r.avisos, ...doc.avisos].sort((a, b) => a.dias - b.dias || a.produtor.localeCompare(b.produtor)));
      setEmDia(r.emDia + doc.emDia); setSemVencDoc(doc.semVencimento);
      setSemFederal(cert.error ? 0 : semCndFederal(prods.map(p => p.id), certidoes).length);
      setCarregando(false);
    });
    return () => { ativo = false; };
  }, [contaId, fazendaIds?.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="native-home-panel" style={{ background: "var(--bg-card)", border: "0.5px solid var(--border)", borderRadius: 12, overflow: "hidden", marginTop: 16 }}>
      <div className="native-home-section-heading" style={{ padding: "12px 20px", borderBottom: "0.5px solid var(--border-table)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <span role="heading" aria-level={2} style={{ fontWeight: 700, fontSize: 14, color: "var(--text-1)" }}>Quadro de Avisos · CND, Certificado e Documentos da Fazenda</span>
        <Link href="/fiscal/certidoes" style={{ fontSize: 11, color: "var(--text-3)", textDecoration: "none", whiteSpace: "nowrap" }}>Controle →</Link>
      </div>
      {carregando ? (
        <div style={{ padding: "14px 20px", fontSize: 12, color: "var(--text-3)" }}>Verificando vencimentos…</div>
      ) : (
        <>
          {avisos.length === 0 ? (
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 20px" }}>
              <span style={{ color: "#16A34A", fontSize: 15 }}>✓</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: "#16A34A" }}>
                {emDia > 0 ? `Nenhum vencimento nos próximos 30 dias · ${emDia} em dia` : "Nenhuma certidão, certificado ou documento com vencimento cadastrado"}
              </span>
            </div>
          ) : avisos.map(a => (
            <Link className="native-home-alert" data-urgency={a.situacao === "vencida" ? "critico" : a.situacao === "vence_15" ? "alto" : "medio"} key={a.id}
              href={a.tipo === "certificado" ? "/fiscal?aba=certificado" : a.tipo === "documento_rural" ? "/cadastros?tab=fazendas" : `/fiscal/certidoes${a.produtorId ? "?produtor=" + a.produtorId : ""}`}
              style={{ display: "flex", alignItems: "center", gap: 12, padding: "9px 20px", borderBottom: "0.5px solid var(--border-table)", borderLeft: `3px solid ${COR[a.situacao]}`, textDecoration: "none", background: "var(--bg-card)" }}>
              <span style={{ fontSize: 10, fontWeight: 700, color: COR[a.situacao], letterSpacing: ".05em", textTransform: "uppercase", flexShrink: 0, padding: "2px 7px", borderRadius: 5, background: COR[a.situacao] + "14", whiteSpace: "nowrap" }}>
                {a.tipo === "certificado" ? "Certificado" : a.tipo === "documento_rural" ? a.sigla : "CND"}
              </span>
              <span style={{ flex: 1, fontSize: 12, color: "var(--text-2)", lineHeight: 1.4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                <b style={{ color: "var(--text-1)", fontWeight: 600 }}>{a.produtor}</b> · {a.titulo} · {textoDias(a.dias)} ({fmtData(a.validade)})
              </span>
              <span style={{ fontSize: 11, color: "var(--text-3)", flexShrink: 0 }}>{a.situacao === "vencida" ? "renovar →" : "ver →"}</span>
            </Link>
          ))}
          {(semFederal > 0 || semVencDoc > 0 || indisponivel || (avisos.length > 0 && emDia > 0)) && (
            <div style={{ padding: "8px 20px", fontSize: 11, color: "var(--text-3)", display: "flex", gap: 12, flexWrap: "wrap" }}>
              {avisos.length > 0 && emDia > 0 && <span>{emDia} em dia</span>}
              {semFederal > 0 && <Link href="/fiscal/certidoes" style={{ color: "#C9921B", textDecoration: "none", fontWeight: 600 }}>{semFederal} produtor{semFederal > 1 ? "es" : ""} sem CND Federal cadastrada</Link>}
              {semVencDoc > 0 && <Link href="/cadastros?tab=fazendas" style={{ color: "#C9921B", textDecoration: "none", fontWeight: 600 }}>{semVencDoc} documento{semVencDoc > 1 ? "s" : ""} da fazenda (CAR, CCIR, ITR, NIRF) sem vencimento cadastrado</Link>}
              {indisponivel && <span>Certidões indisponíveis — cadastro ainda não ativado.</span>}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** CAR, CCIR, ITR e NIRF das fazendas do usuário (abas da fazenda em Cadastros) e o nome de cada fazenda. */
async function carregarDocumentosRurais(fazendaIds: string[]): Promise<{ docs: DocRural[]; nomes: Map<string, string> }> {
  if (!fazendaIds.length) return { docs: [], nomes: new Map() };
  const ler = <T,>(tabela: string, colunas: string) =>
    lerPaginas<T>((de, ate) => supabase.from(tabela).select(colunas).in("fazenda_id", fazendaIds).order("id").range(de, ate) as unknown as PromiseLike<{ data: T[] | null; error: { message: string } | null }>);
  type Linha = Record<string, unknown>;
  const [faz, cars, ccirs, itrs, nirfs] = await Promise.all([
    supabase.from("fazendas").select("id, nome").in("id", fazendaIds),
    ler<Linha>("fazenda_cars", "id, fazenda_id, numero, status, vencimento").catch(() => []),
    ler<Linha>("fazenda_ccirs", "id, fazenda_id, numero, exercicio, situacao, vencimento").catch(() => []),
    ler<Linha>("fazenda_itrs", "id, fazenda_id, exercicio, status_pagamento, vencimento").catch(() => []),
    ler<Linha>("fazenda_nirfs", "*").catch(() => []),   // vencimento do NIRF entrou na Seção 477
  ]);
  const s = (v: unknown) => (v == null || v === "" ? null : String(v));
  const doc = (sigla: DocRural["sigla"], r: Linha, situacao: unknown): DocRural => ({
    id: String(r.id), sigla, fazenda_id: String(r.fazenda_id), vencimento: s(r.vencimento),
    numero: s(r.numero), exercicio: s(r.exercicio), situacao: s(situacao),
  });
  return {
    nomes: new Map((faz.data ?? []).map(f => [f.id as string, f.nome as string])),
    docs: [
      ...cars.map(r => doc("CAR", r, r.status)),
      ...ccirs.map(r => doc("CCIR", r, r.situacao)),
      ...itrs.map(r => doc("ITR", r, r.status_pagamento)),
      ...nirfs.map(r => doc("NIRF", r, r.situacao)),
    ],
  };
}
