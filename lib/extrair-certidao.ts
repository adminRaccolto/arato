// Leitura de certidões (CND) em PDF via IA (30/11/2026) — mesmo padrão de extrair-apolice/extrair-cedula.
// A tela Fiscal → Certidões (CND) anexa o PDF, preenche o formulário com o que vier daqui e o usuário confere e salva.
import Anthropic from "@anthropic-ai/sdk";
import type { TipoCertidao } from "./fiscal/certidoes";

const claude = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

export interface CertidaoExtraida {
  tipo: TipoCertidao | null;
  orgao: string | null;
  titular_nome: string | null;
  titular_cpf_cnpj: string | null;
  numero: string | null;
  codigo_autenticacao: string | null;
  data_emissao: string | null;   // YYYY-MM-DD
  data_validade: string | null;  // YYYY-MM-DD
  positiva_efeito_negativa: boolean | null;
  positiva: boolean | null;      // certidão POSITIVA (há débitos) — não serve como CND
}

const PROMPT = `Você lê certidões negativas de débitos (CND) brasileiras. Responda SOMENTE com um JSON, sem texto antes ou depois.

REGRAS:
- Use null para o que não estiver no documento. Nunca invente.
- Datas no formato YYYY-MM-DD.
- CPF/CNPJ como aparece no documento (com pontuação).

CAMPOS:
- tipo: "federal" (Receita Federal/PGFN — Certidão de Débitos Relativos a Créditos Tributários Federais e à Dívida Ativa da União),
  "estadual" (SEFAZ / Secretaria de Fazenda do Estado / PGE), "municipal" (Prefeitura), "trabalhista" (CNDT — TST / Justiça do Trabalho),
  "fgts" (CRF — Certificado de Regularidade do FGTS, Caixa), "ambiental" (IBAMA, SEMA, órgão ambiental), "outra".
- orgao: órgão emissor por extenso curto (ex.: "Receita Federal / PGFN", "SEFAZ-MT", "Prefeitura de Nova Mutum", "TST", "Caixa").
- titular_nome: nome do contribuinte/titular da certidão.
- titular_cpf_cnpj: CPF ou CNPJ do titular.
- numero: número da certidão (ex.: "Certidão nº", "Número da certidão", "Nº do CRF", "Certidão nº ... /2026").
- codigo_autenticacao: código de controle / de autenticidade / de validação, quando houver (diferente do número).
- data_emissao: data em que a certidão foi emitida.
- data_validade: data até a qual a certidão é válida ("Válida até", "Validade", "período de validade ... a ..." → a data final).
  Se o documento só disser "válida por N dias a partir da emissão", calcule a partir da data_emissao.
- positiva_efeito_negativa: true se for "Positiva com Efeitos de Negativa" (CPEND); senão false.
- positiva: true se for certidão POSITIVA (consta débito) sem efeito de negativa; senão false.

FORMATO:
{"tipo": null, "orgao": null, "titular_nome": null, "titular_cpf_cnpj": null, "numero": null, "codigo_autenticacao": null,
 "data_emissao": null, "data_validade": null, "positiva_efeito_negativa": false, "positiva": false}`;

const TIPOS: TipoCertidao[] = ["federal", "estadual", "municipal", "trabalhista", "fgts", "ambiental", "outra"];
const data = (s: unknown) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
const txt = (s: unknown) => typeof s === "string" && s.trim() ? s.trim() : null;

/** Normaliza a resposta da IA: tipo fora da lista vira "outra", datas inválidas viram null. */
export function normalizarCertidaoExtraida(j: Record<string, unknown>): CertidaoExtraida {
  const tipo = typeof j.tipo === "string" && (TIPOS as string[]).includes(j.tipo) ? j.tipo as TipoCertidao : (j.tipo ? "outra" : null);
  return {
    tipo, orgao: txt(j.orgao), titular_nome: txt(j.titular_nome), titular_cpf_cnpj: txt(j.titular_cpf_cnpj),
    numero: txt(j.numero), codigo_autenticacao: txt(j.codigo_autenticacao),
    data_emissao: data(j.data_emissao), data_validade: data(j.data_validade),
    positiva_efeito_negativa: j.positiva_efeito_negativa === true, positiva: j.positiva === true,
  };
}

export async function extrairCertidao(pdfBase64: string): Promise<CertidaoExtraida | null> {
  const response = await claude.beta.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 1024,
    betas: ["pdfs-2024-09-25"],
    messages: [{
      role: "user",
      content: [
        { type: "document", source: { type: "base64", media_type: "application/pdf", data: pdfBase64 } } as unknown as Anthropic.ContentBlockParam,
        { type: "text", text: PROMPT },
      ],
    }],
  });
  const raw = response.content.filter(b => b.type === "text").map(b => (b as Anthropic.TextBlock).text).join("").trim();
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) throw new Error(`Resposta não contém JSON válido: ${raw.substring(0, 200)}`);
  return normalizarCertidaoExtraida(JSON.parse(m[0]) as Record<string, unknown>);
}
