// API da Gestão Arato (03/12/2026) — regras puras das rotas /api/gestao/v1/*, chamadas pelo MentoraSys (empresa AGB).
// A gestão comercial (CRM, contratos, implantação, cobrança) mora no MentoraSys; o Arato só executa: cria o cliente,
// troca pacote/status/datas e liga/desliga add-ons. Decisão do dono (opção B): os três pacotes continuam definidos no
// código do Arato (lib/modulos.ts + lib/planos.ts); o MentoraSys escolhe pacote + add-ons de cada cliente, nunca
// monta pacote sob medida nem desliga módulo que vem no pacote.
import { createHash, timingSafeEqual } from "node:crypto";
import { MODULOS } from "../modulos.ts";
import { PLANOS_DEFAULT, type PlanoId } from "../planos.ts";

export const PACOTES: PlanoId[] = ["essencial", "gestao", "performance"];
export const STATUS_CONTA = ["trial", "ativo", "inativo", "inadimplente", "pro_bono", "cancelado"] as const;
export type StatusConta = (typeof STATUS_CONTA)[number];

/** Itens vendidos à parte que o MentoraSys pode ligar/desligar por cliente. */
export const EXTRAS_FORA_DO_CATALOGO = [
  { id: "app_campo", nome: "Arato Campo" },
] as const;

/** Add-ons habilitáveis e módulos de contratos anteriores. */
export function modulosVendaveisAParte(): string[] {
  const doCatalogo = MODULOS.filter(m => (m.addon && !m.emBreve) || m.id === "empresas").map(m => m.id);
  return [...doCatalogo, ...EXTRAS_FORA_DO_CATALOGO.map(e => e.id)];
}

const PLANOS_COM_CAMPO: PlanoId[] = ["gestao", "performance"];
export const ID_USUARIOS_ADICIONAIS = "usuarios_adicionais";

export function validarUsuariosAdicionais(valor: unknown, pacote: PlanoId): valor is number {
  return typeof valor === "number" && Number.isInteger(valor) && valor >= 0 && valor <= 10000
    && (pacote !== "performance" || valor === 0);
}

export const AGENTES_IA = ["whatsapp_agente", ...MODULOS.filter(m => m.id.startsWith("ia_") && !m.emBreve).map(m => m.id)];
export const RECURSOS_EDITAVEIS = [
  ...MODULOS.filter(m => m.contratavel && !m.emBreve && !m.exclusivoRaccolto)
    .map(({ id, nome, grupo }) => ({ id, nome, grupo: AGENTES_IA.includes(id) ? "Agentes de IA" : grupo })),
  { id: "app_campo", nome: "Arato Campo", grupo: "Produtos" },
];
const IDS_EDITAVEIS = new Set(RECURSOS_EDITAVEIS.map(item => item.id));

/** Etiqueta das chaves gravadas pela composição do contrato de cada cliente (Gestão Arato). A edição dos pacotes-base
 *  e a herança na troca de pacote só mexem nas etiquetas delas, então esta fica como o contrato mandou. */
export const MOTIVO_COMPOSICAO_CONTRATO = "Composição do contrato (Gestão Arato)";

/**
 * Módulos de uma conta pelo contrato: { modulos: { [id]: true|false } }, só recursos que podem entrar ou sair dos
 * pacotes (módulo base, exclusivo Raccolto e em breve ficam de fora). Devolve a lista pronta para gravar.
 */
export function validarComposicaoConta(body: unknown): { ok: true; modulos: { modulo: string; habilitado: boolean }[] } | { ok: false; erro: string } {
  const mapa = (body as { modulos?: unknown } | null)?.modulos;
  if (!mapa || typeof mapa !== "object" || Array.isArray(mapa)) return { ok: false, erro: "Envie { modulos: { modulo: true|false } }." };
  const entradas = Object.entries(mapa as Record<string, unknown>);
  if (!entradas.length || entradas.length > IDS_EDITAVEIS.size) return { ok: false, erro: "Envie pelo menos um módulo, sem repetir." };
  const ruins = entradas.filter(([id]) => !IDS_EDITAVEIS.has(id)).map(([id]) => id);
  if (ruins.length) return { ok: false, erro: `Módulo que não pode ser ligado por conta: ${ruins.join(", ")}.` };
  if (entradas.some(([, v]) => typeof v !== "boolean")) return { ok: false, erro: "Cada módulo precisa de true ou false." };
  return { ok: true, modulos: entradas.map(([modulo, habilitado]) => ({ modulo, habilitado: habilitado as boolean })).sort((a, b) => a.modulo.localeCompare(b.modulo)) };
}

export type MudancaCatalogo = { pacote: PlanoId; modulo: string; habilitado: boolean };
export type ComposicaoPlanos = Partial<Record<PlanoId, Record<string, boolean>>>;

export function validarMudancasCatalogo(valor: unknown): MudancaCatalogo[] | null {
  if (!Array.isArray(valor) || !valor.length || valor.length > PACOTES.length * IDS_EDITAVEIS.size) return null;
  const chaves = new Set<string>();
  const mudancas: MudancaCatalogo[] = [];
  for (const item of valor) {
    if (!PACOTES.includes(item?.pacote) || !IDS_EDITAVEIS.has(item?.modulo) || typeof item?.habilitado !== "boolean") return null;
    const chave = `${item.pacote}:${item.modulo}`;
    if (chaves.has(chave)) return null;
    chaves.add(chave);
    mudancas.push({ pacote: item.pacote, modulo: item.modulo, habilitado: item.habilitado });
  }
  return mudancas;
}

export type Catalogo = {
  pacotes: { id: PlanoId; nome: string; descricao: string; preco_mensal: number; trial_dias: number; limite_usuarios: number | null; modulos: { id: string; nome: string; grupo: string }[] }[];
  add_ons: { id: string; nome: string; grupo: string; em_breve: boolean; incluido_em: PlanoId[]; preco_mensal?: number; por_quantidade?: boolean; venda_suspensa?: boolean; vendido_em?: PlanoId[] }[];
};

export function montarCatalogo(composicao: ComposicaoPlanos = {}): Catalogo {
  const nome = new Map(MODULOS.map(m => [m.id, m]));
  const recursos = new Map(RECURSOS_EDITAVEIS.map(recurso => [recurso.id, recurso]));
  const pacotes = PACOTES.map(id => {
    const p = PLANOS_DEFAULT[id];
    const modulos = new Set(p.modulos.filter(m => !nome.get(m)?.exclusivoRaccolto));
    if (PLANOS_COM_CAMPO.includes(id)) modulos.add("app_campo");
    for (const [modulo, habilitado] of Object.entries(composicao[id] ?? {})) {
      if (!recursos.has(modulo)) continue;
      if (habilitado) modulos.add(modulo);
      else modulos.delete(modulo);
    }
    return {
      id, nome: p.nome, descricao: p.descricao, preco_mensal: p.preco_mensal, trial_dias: p.trial_dias, limite_usuarios: p.limite_usuarios,
      modulos: [...modulos].map(m => recursos.get(m) ?? { id: m, nome: nome.get(m)?.nome ?? m, grupo: nome.get(m)?.grupo ?? "" }),
    };
  });
  const incluido = (id: string) => pacotes.filter(p => p.modulos.some(m => m.id === id)).map(p => p.id);
  return {
    pacotes,
    add_ons: [
      ...MODULOS.filter(m => m.addon || m.id === "empresas").map(m => ({
        id: m.id, nome: m.nome, grupo: m.grupo, em_breve: !!m.emBreve, incluido_em: incluido(m.id),
        preco_mensal: m.id === "algodao" || m.id === "pecuaria" ? 340 : m.id.startsWith("ia_") ? 50 : undefined,
      })),
      { ...EXTRAS_FORA_DO_CATALOGO[0], grupo: "Produtos", em_breve: false, incluido_em: incluido("app_campo"), vendido_em: ["essencial"], preco_mensal: 360 },
      { id: ID_USUARIOS_ADICIONAIS, nome: "Usuários adicionais", grupo: "Usuários", em_breve: false, incluido_em: ["performance"], preco_mensal: 50, por_quantidade: true },
    ],
  };
}

const ehData = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

export type AtualizacaoConta = Partial<{
  pacote: PlanoId; status: StatusConta; data_inicio: string | null; data_vencimento: string | null;
  valor_mensalidade: number | null; pro_bono: boolean; pro_bono_motivo: string | null;
}>;

/** Só estes campos da conta podem ser mudados pelo MentoraSys; qualquer outro é recusado (nada de campo livre). */
export function validarAtualizacaoConta(body: unknown): { ok: true; campos: AtualizacaoConta } | { ok: false; erro: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, erro: "Corpo deve ser um objeto JSON." };
  const b = body as Record<string, unknown>;
  const permitidos = ["pacote", "status", "data_inicio", "data_vencimento", "valor_mensalidade", "pro_bono", "pro_bono_motivo"];
  const estranhos = Object.keys(b).filter(k => !permitidos.includes(k));
  if (estranhos.length) return { ok: false, erro: `Campo(s) não permitido(s): ${estranhos.join(", ")}. Permitidos: ${permitidos.join(", ")}.` };
  const campos: AtualizacaoConta = {};
  if ("pacote" in b) {
    if (!PACOTES.includes(b.pacote as PlanoId)) return { ok: false, erro: `pacote inválido. Use: ${PACOTES.join(", ")}.` };
    campos.pacote = b.pacote as PlanoId;
  }
  if ("status" in b) {
    if (!STATUS_CONTA.includes(b.status as StatusConta)) return { ok: false, erro: `status inválido. Use: ${STATUS_CONTA.join(", ")}.` };
    campos.status = b.status as StatusConta;
  }
  for (const k of ["data_inicio", "data_vencimento"] as const) {
    if (!(k in b)) continue;
    if (b[k] !== null && !ehData(b[k])) return { ok: false, erro: `${k} deve ser AAAA-MM-DD ou null.` };
    campos[k] = b[k] as string | null;
  }
  if ("valor_mensalidade" in b) {
    const v = b.valor_mensalidade;
    if (v !== null && (typeof v !== "number" || !Number.isFinite(v) || v < 0)) return { ok: false, erro: "valor_mensalidade deve ser número ≥ 0 ou null." };
    campos.valor_mensalidade = v as number | null;
  }
  if ("pro_bono" in b) {
    if (typeof b.pro_bono !== "boolean") return { ok: false, erro: "pro_bono deve ser true ou false." };
    campos.pro_bono = b.pro_bono;
  }
  if ("pro_bono_motivo" in b) {
    if (b.pro_bono_motivo !== null && typeof b.pro_bono_motivo !== "string") return { ok: false, erro: "pro_bono_motivo deve ser texto ou null." };
    campos.pro_bono_motivo = (b.pro_bono_motivo as string | null)?.trim() || null;
  }
  if (!Object.keys(campos).length) return { ok: false, erro: "Nenhum campo para atualizar." };
  // Pro bono e status andam juntos: a tela do Arato lê os dois.
  if (campos.status === "pro_bono" && campos.pro_bono === false) return { ok: false, erro: "status pro_bono com pro_bono = false é contraditório." };
  if (campos.status === "pro_bono" && campos.pro_bono === undefined) campos.pro_bono = true;
  return { ok: true, campos };
}

export function validarModulos(body: unknown): { ok: true; modulos: { modulo: string; habilitado: boolean }[] } | { ok: false; erro: string } {
  const lista = (body as { modulos?: unknown } | null)?.modulos;
  if (!Array.isArray(lista) || !lista.length) return { ok: false, erro: "Envie { modulos: [{ modulo, habilitado }] } com pelo menos um item." };
  const vendaveis = new Set(modulosVendaveisAParte());
  const emBreve = new Set(MODULOS.filter(m => m.emBreve).map(m => m.id));
  const saida: { modulo: string; habilitado: boolean }[] = [];
  for (const item of lista) {
    const it = item as { modulo?: unknown; habilitado?: unknown };
    if (typeof it?.modulo !== "string" || typeof it?.habilitado !== "boolean") return { ok: false, erro: "Cada item precisa de modulo (texto) e habilitado (true/false)." };
    if (emBreve.has(it.modulo)) return { ok: false, erro: `${it.modulo} ainda não está pronto (em breve) e não pode ser liberado.` };
    if (!vendaveis.has(it.modulo)) return { ok: false, erro: `${it.modulo} não é vendido à parte. Módulos de pacote mudam trocando o pacote; permitidos aqui: ${[...vendaveis].join(", ")}.` };
    saida.push({ modulo: it.modulo, habilitado: it.habilitado });
  }
  return { ok: true, modulos: saida };
}

export type NovoClienteGestao = {
  tipo: "pf" | "pj"; nome: string; cpf_cnpj?: string; email_cliente?: string; telefone?: string;
  municipio_cliente?: string; estado_cliente?: string;
  fazenda_nome: string; fazenda_municipio?: string; fazenda_estado?: string; fazenda_area?: string;
  user_nome: string; user_email: string;
  pacote?: PlanoId; status?: StatusConta; data_inicio?: string | null; data_vencimento?: string | null; valor_mensalidade?: number | null;
  pro_bono?: boolean; pro_bono_motivo?: string | null;
  add_ons?: string[];
};

export function validarNovoCliente(body: unknown): { ok: true; dados: NovoClienteGestao; conta: AtualizacaoConta } | { ok: false; erro: string } {
  if (!body || typeof body !== "object") return { ok: false, erro: "Corpo deve ser um objeto JSON." };
  const b = body as Record<string, unknown>;
  const texto = (k: string) => (typeof b[k] === "string" ? (b[k] as string).trim() : "");
  if (b.tipo !== "pf" && b.tipo !== "pj") return { ok: false, erro: "tipo deve ser pf ou pj." };
  for (const k of ["nome", "fazenda_nome", "user_nome", "user_email"]) if (!texto(k)) return { ok: false, erro: `${k} é obrigatório.` };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(texto("user_email"))) return { ok: false, erro: "user_email inválido." };
  if ("user_senha" in b) return { ok: false, erro: "Não envie senha: o Arato gera uma senha provisória e manda por e-mail ao cliente." };
  const contaCampos: Record<string, unknown> = {};
  for (const k of ["pacote", "status", "data_inicio", "data_vencimento", "valor_mensalidade", "pro_bono", "pro_bono_motivo"]) if (k in b) contaCampos[k] = b[k];
  let conta: AtualizacaoConta = {};
  if (Object.keys(contaCampos).length) {
    const v = validarAtualizacaoConta(contaCampos);
    if (!v.ok) return v;
    conta = v.campos;
  }
  if (!conta.pacote) return { ok: false, erro: `pacote é obrigatório (${PACOTES.join(", ")}).` };
  let addOns: string[] = [];
  if (b.add_ons !== undefined) {
    if (!Array.isArray(b.add_ons) || b.add_ons.some(x => typeof x !== "string")) return { ok: false, erro: "add_ons deve ser uma lista de ids." };
    if (b.add_ons.length) {
      const v = validarModulos({ modulos: (b.add_ons as string[]).map(m => ({ modulo: m, habilitado: true })) });
      if (!v.ok) return v;
    }
    addOns = b.add_ons as string[];
  }
  const dados: NovoClienteGestao = {
    tipo: b.tipo, nome: texto("nome"), cpf_cnpj: texto("cpf_cnpj") || undefined, email_cliente: texto("email_cliente") || undefined,
    telefone: texto("telefone") || undefined, municipio_cliente: texto("municipio_cliente") || undefined, estado_cliente: texto("estado_cliente") || undefined,
    fazenda_nome: texto("fazenda_nome"), fazenda_municipio: texto("fazenda_municipio") || undefined, fazenda_estado: texto("fazenda_estado") || undefined,
    fazenda_area: b.fazenda_area != null ? String(b.fazenda_area) : undefined,
    user_nome: texto("user_nome"), user_email: texto("user_email").toLowerCase(), add_ons: addOns,
  };
  return { ok: true, dados, conta };
}

/** Compara a chave enviada com a configurada sem vazar tempo de comparação. */
export function chaveConfere(enviada: string | null | undefined, configurada: string | null | undefined): boolean {
  if (!enviada || !configurada || configurada.length < 32) return false;
  const a = createHash("sha256").update(enviada).digest();
  const b = createHash("sha256").update(configurada).digest();
  return timingSafeEqual(a, b);
}
