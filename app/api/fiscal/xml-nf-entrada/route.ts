/**
 * POST /api/fiscal/xml-nf-entrada  { ids: string[] }
 * Baixa o XML das NF-e de fornecedor (nf_entradas). Uma nota → o .xml; várias → um .zip.
 * Procura o XML gravado na própria NF (xml_content), depois no Storage (xml_storage_path e os caminhos
 * onde o SIEG e a importação guardam: nfs-sieg/{fazenda}/{chave}.xml e {fazenda}/nfe_entradas/{chave}.xml).
 * Nota sem XML (lançada à mão) não entra; no .zip, a lista delas vai em SEM-XML.txt.
 * service_role + exigirAcessoRegistros: imune a JWT expirado e restrito às fazendas do usuário.
 */
import { NextRequest, NextResponse } from "next/server";
import AdmZip from "adm-zip";
import { createClient } from "../../../../lib/supabase-servidor";
import { exigirAcessoRegistros } from "../../../../lib/api-auth";

type NfRow = { id: string; numero: string | null; serie: string | null; chave_acesso: string | null; fazenda_id: string; emitente_nome: string | null; xml_content: string | null; xml_storage_path: string | null };

const ehNfe = (x?: string | null) => !!x && (x.includes("<NFe") || x.includes("<nfeProc"));
const MAX_NOTAS = 500;

export async function POST(req: NextRequest) {
  let body: { ids?: string[] };
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: "Body inválido" }, { status: 400 }); }
  const ids = Array.from(new Set((body.ids ?? []).filter(Boolean)));
  if (!ids.length) return NextResponse.json({ ok: false, error: "Nenhuma NF informada" }, { status: 400 });
  if (ids.length > MAX_NOTAS) return NextResponse.json({ ok: false, error: `Selecione no máximo ${MAX_NOTAS} notas por vez.` }, { status: 400 });

  const negado = await exigirAcessoRegistros(req, "nf_entradas", ids);
  if (negado) return negado;

  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

  const notas: NfRow[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await sb.from("nf_entradas")
      .select("id, numero, serie, chave_acesso, fazenda_id, emitente_nome, xml_content, xml_storage_path")
      .in("id", ids.slice(i, i + 100));
    if (error) return NextResponse.json({ ok: false, error: `Erro ao ler as notas: ${error.message}` }, { status: 500 });
    notas.push(...((data ?? []) as NfRow[]));
  }

  async function xmlDaNota(n: NfRow): Promise<string | null> {
    if (ehNfe(n.xml_content)) return n.xml_content;
    const chave = (n.chave_acesso ?? "").replace(/\D/g, "");
    const caminhos = [n.xml_storage_path, ...(chave.length === 44 ? [`nfs-sieg/${n.fazenda_id}/${chave}.xml`, `${n.fazenda_id}/nfe_entradas/${chave}.xml`] : [])]
      .filter((c): c is string => !!c);
    for (const caminho of caminhos) {
      try {
        const { data, error } = await sb.storage.from("arquivos").download(caminho);
        if (!error && data) {
          const txt = await data.text();
          if (ehNfe(txt)) return txt;
        }
      } catch { /* tenta o próximo caminho */ }
    }
    return null;
  }

  // Nome do arquivo: a chave de acesso (padrão dos XMLs de NF-e); sem chave, número e emitente
  const nomeArquivo = (n: NfRow) => {
    const chave = (n.chave_acesso ?? "").replace(/\D/g, "");
    if (chave.length === 44) return `${chave}.xml`;
    const emit = (n.emitente_nome ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "_").slice(0, 40);
    return `NF_${n.numero ?? "sn"}${n.serie ? `_s${n.serie}` : ""}${emit ? `_${emit}` : ""}.xml`;
  };

  const achados: { nome: string; xml: string }[] = [];
  const semXml: NfRow[] = [];
  for (const n of notas) {
    const xml = await xmlDaNota(n);
    if (xml) achados.push({ nome: nomeArquivo(n), xml });
    else semXml.push(n);
  }

  if (!achados.length) {
    const msg = notas.length === 1
      ? `A NF ${notas[0].numero ?? ""} não tem XML guardado no Arato (nota lançada à mão, sem importar o XML).`
      : `Nenhuma das ${notas.length} notas tem XML guardado no Arato (notas lançadas à mão, sem importar o XML).`;
    return NextResponse.json({ ok: false, error: msg }, { status: 404 });
  }

  if (achados.length === 1 && notas.length === 1) {
    const a = achados[0];
    return new NextResponse(a.xml, {
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Content-Disposition": `attachment; filename="${a.nome}"`,
        "X-Arquivo": a.nome,
      },
    });
  }

  const zip = new AdmZip();
  const usados = new Set<string>();
  for (const a of achados) {
    let nome = a.nome;
    for (let k = 2; usados.has(nome); k++) nome = a.nome.replace(/\.xml$/, `_${k}.xml`);
    usados.add(nome);
    zip.addFile(nome, Buffer.from(a.xml, "utf-8"));
  }
  if (semXml.length) {
    const linhas = semXml.map(n => `NF ${n.numero ?? "s/n"}${n.serie ? ` série ${n.serie}` : ""} — ${n.emitente_nome ?? "sem emitente"}`);
    zip.addFile("SEM-XML.txt", Buffer.from(`Notas sem XML guardado no Arato (lançadas à mão, sem importar o XML):\r\n\r\n${linhas.join("\r\n")}\r\n`, "utf-8"));
  }
  const nomeZip = `xml-nfe-fornecedores-${new Date().toISOString().slice(0, 10)}.zip`;
  return new NextResponse(new Uint8Array(zip.toBuffer()), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${nomeZip}"`,
      "X-Arquivo": nomeZip,
      "X-Sem-Xml": String(semXml.length),
    },
  });
}
