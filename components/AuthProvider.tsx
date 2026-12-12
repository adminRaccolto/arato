"use client";
import { hojeLocal } from "../lib/data-local";
import { createContext, useContext, useEffect, useState, ReactNode, useCallback, useRef } from "react";
import { supabase } from "../lib/supabase";
import { instalarFetchComToken } from "../lib/fetch-com-token";
import { calcularStepsCompletos } from "../lib/onboarding";
import { planoInclui } from "../lib/planos";
import { ehAddon, ehExclusivoRaccolto, ehModuloBase } from "../lib/modulos";
import { grupoPermite } from "../lib/permissoes-grupo";
import { definirPermissoesEscrita } from "../lib/permissao-escrita";
import { ehConfiguracaoPorGrupo } from "../lib/permissoes-configuracao";
import type { PlanoId } from "../lib/planos";
import { useRouter } from "next/navigation";

function statusDaConta(conta: Record<string, unknown>): string | null {
  if (conta.origem === "site_teste" && (
    conta.status === "inativo" ||
    (conta.status === "trial" && typeof conta.data_vencimento === "string" && conta.data_vencimento < hojeLocal())
  )) return "teste_expirado";

  return typeof conta.status === "string" ? conta.status : null;
}

const INACTIVITY_MS  = 8 * 60 * 60 * 1000; // 8 horas — usuários agrícolas trabalham o dia todo
const LAST_ACTIVE_KEY = "ractech_last_active";

// Permissões por módulo — values: 'escrita' | 'leitura' | 'nenhum'
// Vazio = sem restrição (raccotlo ou usuário sem grupo)
export type ModuloPermissao = "escrita" | "leitura" | "nenhum";

// Módulos opcionais (add-ons) habilitados por conta via conta_modulos
// Ex: { algodao: true, cerealista: false }
export type ContaModulosOverrides = Record<string, boolean>;

type AuthCtx = {
  fazendaId:              string | null;
  fazendaIds:             string[];        // todas as fazendas da conta (multi-fazenda)
  contaId:                string | null;
  contaNome:              string | null;   // nome da conta/cliente (exibido no TopNav)
  nomeUsuario:            string | null;
  emailUsuario:           string | null;
  userRole:               string | null;   // 'client' | 'raccotlo' | 'bpo' | null
  raccotloGestor:         boolean;         // true = gestor (admin+clientes); false = operacional (só clientes)
  isBpo:                  boolean;         // true = usuário de empresa BPO parceira
  parceiroId:             string | null;   // ID do parceiro BPO do usuário
  nomeFazendaSelecionada: string | null;
  nomeProdutor:           string | null;   // nome do produtor/agricultor (exibido no topo)
  logoCliente:            string | null;   // logo da conta (por cliente SaaS)
  onboardingAtivo:        boolean;
  stepsCompletos:         number;
  // Plano SaaS
  planoAtual:             PlanoId | null;
  contaStatus:            string | null;   // 'trial' | 'ativo' | 'inadimplente' | 'inativo' | 'cancelado'
  inadimplente:           boolean;
  // Permissões por módulo do grupo do usuário
  permissoes:             Record<string, ModuloPermissao>;
  // Add-ons habilitados por conta (via conta_modulos)
  contaModulosOverrides:  ContaModulosOverrides;
  // Ano Safra Vigente (calculado por data_inicio/data_fim vs hoje)
  anoSafraVigenteId:      string | null;
  anoSafraVigenteDesc:    string | null; // ex: "2025/2026"
  // Helpers
  podeAcessar:            (modulo: string) => boolean;  // false quando 'nenhum'
  podeEscrever:           (modulo: string) => boolean;  // true quando 'escrita'
  podeAcao:               (modulo: string, acao: string) => boolean;  // ação específica (ex.: folha → reprocessar)
  podeAcessarPlano:       (modulo: string) => boolean;  // false se módulo não está no plano nem em add-on
  modulosCarregados:      boolean;  // true quando plano e overrides foram carregados
  refetchOnboarding:      () => void;
  selectFazenda:          (id: string, fazendaNome: string, produtorNome?: string | null) => void;
  setLogoCliente:         (url: string | null) => void;
  clearFazenda:           () => void;
  signOut:                () => Promise<void>;
};

const Ctx = createContext<AuthCtx>({
  fazendaId:              null,
  fazendaIds:             [],
  contaId:                null,
  contaNome:              null,
  nomeUsuario:            null,
  emailUsuario:           null,
  userRole:               null,
  raccotloGestor:         true,
  isBpo:                  false,
  parceiroId:             null,
  nomeFazendaSelecionada: null,
  nomeProdutor:           null,
  logoCliente:            null,
  onboardingAtivo:        false,
  stepsCompletos:         0,
  planoAtual:             null,
  contaStatus:            null,
  inadimplente:           false,
  permissoes:             {},
  contaModulosOverrides:  {},
  anoSafraVigenteId:      null,
  anoSafraVigenteDesc:    null,
  podeAcessar:            () => true,
  podeEscrever:           () => true,
  podeAcao:               () => true,
  podeAcessarPlano:       () => true,
  modulosCarregados:      false,
  refetchOnboarding:      () => {},
  selectFazenda:          () => {},
  setLogoCliente:         () => {},
  clearFazenda:           () => {},
  signOut:                async () => {},
});

export function useAuth() { return useContext(Ctx); }

// Usuário interno da Raccolto (ou BPO) — nunca deve cair na tela de implantação de um
// cliente, independente da tag da conta: a implantação é do cliente, não de quem o atende.
function ehStaffInterno(role: string | null): boolean {
  return role === "raccotlo" || role === "raccotlo_gestor" || role === "raccotlo_seletor" || role === "raccotlo_operacional" || role === "bpo";
}

// Instala antes do primeiro render: toda chamada a /api/ leva o token renovado da sessão
instalarFetchComToken();

// Fazenda técnica do cliente: a primeira cadastrada (mesma regra para cliente, Raccolto e BPO). Só serve de
// carimbo interno em dado que é do cliente — nunca é escolhida nem aparece como "fazenda ativa".
function ordenarFazendasDoCliente<T extends { id: string; created_at?: string | null }>(fzs: T[]): T[] {
  return [...fzs].sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? "") || a.id.localeCompare(b.id));
}

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [fazendaId,              setFazendaId]              = useState<string | null>(null);
  const [fazendaIds,             setFazendaIdsRaw]          = useState<string[]>([]);
  // Mesma lista de fazendas = mesma referência: as telas recarregam quando a lista muda de verdade
  // (ex.: chega a lista completa do cliente), e não a cada nova consulta com o mesmo conteúdo.
  const setFazendaIds = useCallback((ids: string[]) => {
    setFazendaIdsRaw(prev => (prev.length === ids.length && prev.every((v, i) => v === ids[i]) ? prev : ids));
  }, []);
  const [contaId,                setContaId]                = useState<string | null>(null);
  const [contaNome,              setContaNome]              = useState<string | null>(null);
  const [nomeUsuario,            setNomeUsuario]            = useState<string | null>(null);
  const [emailUsuario,           setEmailUsuario]           = useState<string | null>(null);
  const [userRole,               setUserRole]               = useState<string | null>(null);
  const [raccotloGestor,         setRaccotloGestor]         = useState<boolean>(true);
  const [isBpo,                  setIsBpo]                  = useState<boolean>(false);
  const [parceiroId,             setParceiroId]             = useState<string | null>(null);
  const [nomeFazendaSelecionada, setNomeFazendaSelecionada] = useState<string | null>(null);
  const [nomeProdutor,           setNomeProdutor]           = useState<string | null>(null);
  const [onboardingAtivo,        setOnboardingAtivo]        = useState<boolean>(false);
  const [stepsCompletos,         setStepsCompletos]         = useState<number>(0);
  const [permissoes,             setPermissoes]             = useState<Record<string, ModuloPermissao>>({});
  const [contaModulosOverrides,  setContaModulosOverrides]  = useState<ContaModulosOverrides>({});
  const [modulosCarregados,      setModulosCarregados]      = useState<boolean>(false);
  const [logoCliente,            setLogoCliente]            = useState<string | null>(null);
  const [planoAtual,             setPlanoAtual]             = useState<PlanoId | null>(null);
  const [contaStatus,            setContaStatus]            = useState<string | null>(null);
  const [anoSafraVigenteId,      setAnoSafraVigenteId]      = useState<string | null>(null);
  const [anoSafraVigenteDesc,    setAnoSafraVigenteDesc]    = useState<string | null>(null);
  const router = useRouter();
  const inactivityTimer     = useRef<ReturnType<typeof setTimeout> | null>(null);
  const realtimeChannelRef  = useRef<ReturnType<typeof supabase.channel> | null>(null);
  // Usuário já inicializado: o supabase-js reemite SIGNED_IN a cada volta à aba, e refazer o init
  // zerava fazendaIds (provisório) e recarregava todas as telas sem o usuário ter feito nada.
  const initUserIdRef = useRef<string | null>(null);
  const realtimeModulosRef  = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const selectFazenda = useCallback((id: string, fazendaNome: string, produtorNome?: string | null) => {
    localStorage.setItem("raccotlo_fazenda_id",       id);
    localStorage.setItem("raccotlo_fazenda_nome",     fazendaNome);
    if (produtorNome) localStorage.setItem("raccotlo_produtor_nome", produtorNome);
    else              localStorage.removeItem("raccotlo_produtor_nome");
    setFazendaId(id);
    setFazendaIds([id]); // provisório até a API responder
    setNomeFazendaSelecionada(fazendaNome);
    setNomeProdutor(produtorNome ?? null);
    // Sincroniza logo e contaId com o que acessarCliente() escreveu no localStorage
    // O AuthProvider não remonta entre navegações no App Router, então é necessário atualizar explicitamente
    const logoUrl         = localStorage.getItem("raccotlo_cliente_logo");
    const clienteContaId  = localStorage.getItem("raccotlo_cliente_conta_id");
    setLogoCliente(logoUrl ?? null);
    const cidReal = clienteContaId && !clienteContaId.startsWith("sem_conta_") ? clienteContaId : null;
    setContaId(cidReal);
    // Status da conta nova (implantação, plano) — sem isso, ficava com o valor da conta
    // anterior até o próximo login: trocar de cliente podia prender (ou liberar) a tela de
    // implantação errada, achado real 07/10/2026.
    if (cidReal) {
      supabase.from("contas").select("nome, pacote, status, origem, data_vencimento, onboarding_ativo")
        .eq("id", cidReal).maybeSingle()
        .then(({ data: conta }) => {
          if (!conta) return;
          if (conta.nome) setContaNome(conta.nome as string);
          setPlanoAtual((conta.pacote as PlanoId) ?? null);
          setContaStatus(statusDaConta(conta));
          const ativo = !ehStaffInterno(userRole) && ((conta.onboarding_ativo as boolean) ?? false);
          setOnboardingAtivo(ativo);
          setStepsCompletos(0);
          if (ativo) calcularStepsCompletos(id).then(setStepsCompletos).catch(() => {});
        });
    } else {
      setOnboardingAtivo(false);
      setPlanoAtual(null);
      setContaStatus(null);
      setStepsCompletos(0);
    }
    // Resolve todas as fazendas da conta para queries multi-fazenda
    fetch("/api/fazenda/da-conta", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conta_id: cidReal, fazenda_id: id }),
    }).then(r => r.ok ? r.json() : null).then((json: { ok: boolean; fazendas?: { id: string; created_at?: string | null }[] } | null) => {
      if (json?.ok && json.fazendas?.length) {
        const fzs = ordenarFazendasDoCliente(json.fazendas);
        setFazendaIds(fzs.map(f => f.id));
        if (cidReal) { setFazendaId(fzs[0].id); localStorage.setItem("raccotlo_fazenda_id", fzs[0].id); }
      }
    }).catch(() => {});
    router.push("/");
  }, [router, userRole]);

  const clearFazenda = useCallback(() => {
    localStorage.removeItem("raccotlo_fazenda_id");
    localStorage.removeItem("raccotlo_fazenda_nome");
    localStorage.removeItem("raccotlo_produtor_nome");
    localStorage.removeItem("raccotlo_cliente_logo");
    localStorage.removeItem("raccotlo_cliente_conta_id");
    setFazendaId(null);
    setFazendaIds([]);
    setContaId(null);
    setNomeFazendaSelecionada(null);
    setNomeProdutor(null);
    setLogoCliente(null);
    // BPO vai ao seu seletor próprio; raccotlo ao padrão
    router.push(isBpo ? "/bpo/seletor-cliente" : "/seletor-cliente");
  }, [router, isBpo]);

  useEffect(() => {
    async function init() {
      // Se o usuário ficou ausente por mais de 30 min (aba fechada / navegador fechado),
      // encerra a sessão ao retornar — cobre o caso "fechamento de navegador"
      const lastActiveStr = localStorage.getItem(LAST_ACTIVE_KEY);
      if (lastActiveStr) {
        const elapsed = Date.now() - parseInt(lastActiveStr, 10);
        if (elapsed > INACTIVITY_MS) {
          localStorage.removeItem(LAST_ACTIVE_KEY);
          localStorage.removeItem("raccotlo_fazenda_id");
          localStorage.removeItem("raccotlo_fazenda_nome");
          await supabase.auth.signOut(); // dispara SIGNED_OUT → redirect /login
          return;
        }
      }
      // Registra atividade ao iniciar a sessão
      localStorage.setItem(LAST_ACTIVE_KEY, Date.now().toString());

      const { data: { user } } = await supabase.auth.getUser();
      if (user) initUserIdRef.current = user.id;
      if (!user) {
        const path = typeof window !== "undefined" ? window.location.pathname : "";
        const isPublic = ["/login", "/planos", "/auth/", "/api/"].some(p => path.startsWith(p)) || path === "/cadastro" || path.startsWith("/cadastro/");
        if (!isPublic && path) router.push("/login?next=" + encodeURIComponent(path));
        return;
      }

      if (user.user_metadata?.must_change_password) {
        if (typeof window !== "undefined" && window.location.pathname !== "/alterar-senha") {
          router.push("/alterar-senha");
        }
        return;
      }

      setEmailUsuario(user.email ?? null);

      const { data: perfil } = await supabase
        .from("perfis")
        .select("fazenda_id, conta_id, nome, role, parceiro_id")
        .eq("user_id", user.id)
        .maybeSingle();

      const nome = perfil?.nome || user.email || null;
      setNomeUsuario(nome);

      const dbRole = (perfil as { role?: string } | null)?.role ?? "client";
      // Apenas gino@raccolto.com.br mantém elevação automática para raccotlo.
      // Todos os outros usuários @raccolto.com.br usam o role definido no banco.
      const isGino = (user.email ?? "").toLowerCase() === "gino@raccolto.com.br";
      const role = isGino && dbRole !== "raccotlo" ? "raccotlo" : dbRole;
      if (isGino && dbRole !== "raccotlo") {
        supabase.from("perfis").update({ role: "raccotlo" }).eq("user_id", user.id).then(() => {});
      }
      setUserRole(role);

      // raccotlo / raccotlo_gestor = acesso ao admin panel + seletor
      // raccotlo_seletor = apenas seletor de clientes; raccotlo_operacional = seletor + BI, sem admin panel
      const isRaccotloAny = role === "raccotlo" || role === "raccotlo_gestor" || role === "raccotlo_seletor" || role === "raccotlo_operacional";
      const isGestor = role === "raccotlo" || role === "raccotlo_gestor";
      setRaccotloGestor(isGestor);

      // BPO — parceiro com seletor de clientes próprio (similar ao raccotlo, mas escopo limitado)
      const isBpoRole = role === "bpo";
      const dbParceiroId = (perfil as { parceiro_id?: string } | null)?.parceiro_id ?? null;
      setIsBpo(isBpoRole);
      setParceiroId(dbParceiroId);

      if (isRaccotloAny || isBpoRole) {
        const seletorPath = isBpoRole ? "/bpo/seletor-cliente" : "/seletor-cliente";

        // Usuário interno/BPO — usa fazenda salva no localStorage (persiste entre sessões)
        const savedId           = localStorage.getItem("raccotlo_fazenda_id");
        const savedNome         = localStorage.getItem("raccotlo_fazenda_nome");
        const savedProdutorNome = localStorage.getItem("raccotlo_produtor_nome");
        const savedLogoUrl      = localStorage.getItem("raccotlo_cliente_logo");
        const savedClienteContaId = localStorage.getItem("raccotlo_cliente_conta_id");
        if (savedId) {
          setFazendaId(savedId);
          setFazendaIds([savedId]); // provisório
          setNomeFazendaSelecionada(savedNome);
          setNomeProdutor(savedProdutorNome);
          if (savedLogoUrl)       setLogoCliente(savedLogoUrl);
          // Ignora IDs sintéticos "sem_conta_<fazenda_id>" — deixa contaId=null nesses casos
          const cidReal = savedClienteContaId && !savedClienteContaId.startsWith("sem_conta_") ? savedClienteContaId : null;
          if (cidReal) {
            setContaId(cidReal);
            // Carrega add-ons do cliente para impersonação fiel (respeita overrides de conta_modulos)
            Promise.resolve(
              supabase.from("conta_modulos").select("modulo, habilitado").eq("conta_id", cidReal)
            ).then(({ data }) => {
              const overrides: ContaModulosOverrides = {};
              (data ?? []).forEach((r: { modulo: string; habilitado: boolean }) => { overrides[r.modulo] = r.habilitado; });
              setContaModulosOverrides(overrides);
              setModulosCarregados(true);
            }).catch(() => { setModulosCarregados(true); });
          }
          // Resolve todas as fazendas da conta para queries multi-fazenda (fire-and-forget)
          fetch("/api/fazenda/da-conta", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ conta_id: cidReal, fazenda_id: savedId }),
          }).then(r => r.ok ? r.json() : null).then((json: { ok: boolean; fazendas?: { id: string; created_at?: string | null }[] } | null) => {
            if (json?.ok && json.fazendas?.length) {
              const fzs = ordenarFazendasDoCliente(json.fazendas);
              setFazendaIds(fzs.map(f => f.id));
              if (cidReal) { setFazendaId(fzs[0].id); localStorage.setItem("raccotlo_fazenda_id", fzs[0].id); }
            }
          }).catch(() => {});
        } else {
          // Sem farm selecionada: rotas de gestão interna são livres; rotas de dados do cliente requerem farm
          const pathname = typeof window !== "undefined" ? window.location.pathname : "";
          const rotasLivres = isBpoRole
            ? ["/bpo", "/login"]
            : ["/raccotlo", "/seletor-cliente", "/admin", "/configuracoes", "/cadastros", "/bi"];
          if (!rotasLivres.some(r => pathname.startsWith(r))) {
            router.push(role === "raccotlo_seletor" ? "/seletor-cliente" : seletorPath);
          }
        }
        // raccotlo/bpo não têm restrições de módulo por grupo
        setPermissoes({});
        return;
      }

      // Usuário cliente normal. Não existe "fazenda ativa": o ativo é o cliente (conta). `fazendaId` é só a fazenda de
      // REFERÊNCIA do cliente (a primeira cadastrada — a mesma para todos os usuários dele), usada como carimbo técnico
      // em dado que é do cliente. Dado físico de uma fazenda escolhe a fazenda na própria tela/operação. A fazenda
      // gravada no perfil (perfis.fazenda_id) só vale para usuário legado sem conta.
      const fidPerfil: string | null = (perfil as { fazenda_id?: string } | null)?.fazenda_id ?? null;
      const cid: string | null = (perfil as { conta_id?: string } | null)?.conta_id ?? null;
      setContaId(cid);
      if (cid) {
        try {
          const { data: fazs } = await supabase.from("fazendas").select("id").eq("conta_id", cid).order("created_at").order("id");
          const ids = (fazs ?? []).map((f: { id: string }) => f.id).filter(Boolean);
          setFazendaIds(ids.length > 0 ? ids : (fidPerfil ? [fidPerfil] : []));
          setFazendaId(ids[0] ?? fidPerfil);
        } catch { setFazendaId(fidPerfil); if (fidPerfil) setFazendaIds([fidPerfil]); }
      } else {
        setFazendaId(fidPerfil);
        if (fidPerfil) setFazendaIds([fidPerfil]);
      }
      const fid: string | null = fidPerfil;

      // Carrega conta + usuário + add-ons em paralelo (evita round-trips sequenciais)
      const [contaRes, usuarioRes, modulosRes] = await Promise.allSettled([
        cid
          ? supabase.from("contas")
              .select("nome, pacote, status, origem, data_vencimento, onboarding_ativo, logo_url")
              .eq("id", cid)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        supabase.from("usuarios")
          .select("grupo_id, grupos_usuarios(nome, permissoes)")
          .eq("auth_user_id", user.id)
          .maybeSingle(),
        cid
          ? supabase.from("conta_modulos").select("modulo, habilitado").eq("conta_id", cid)
          : Promise.resolve({ data: null, error: null }),
      ]);

      // Processa conta
      if (contaRes.status === "fulfilled") {
        const conta = contaRes.value.data as Record<string, unknown> | null;
        if (conta) {
          if (conta.nome) setContaNome(conta.nome as string);
          setPlanoAtual((conta.pacote as PlanoId) ?? null);
          setContaStatus(statusDaConta(conta));
          const ativo = !ehStaffInterno(role) && ((conta.onboarding_ativo as boolean) ?? false);
          setOnboardingAtivo(ativo);
          if (conta.logo_url) setLogoCliente(conta.logo_url as string);
          // Calcula steps só se onboarding ativo (evita 7 queries desnecessárias)
          if (ativo && fid) {
            calcularStepsCompletos(fid).then(setStepsCompletos).catch(() => {});
          }
        }
      }

      // Processa permissões e detecta grupo Operador de Campo
      if (usuarioRes.status === "fulfilled") {
        try {
          const usuarioData = usuarioRes.value.data;
          const grupoData = (
            Array.isArray(usuarioData?.grupos_usuarios)
              ? usuarioData?.grupos_usuarios[0]
              : usuarioData?.grupos_usuarios
          ) as { nome?: string; permissoes?: Record<string, string> } | null;
          const perms = grupoData?.permissoes ?? {};
          setPermissoes(perms as Record<string, ModuloPermissao>);

        } catch {
          setPermissoes({});
        }
      } else {
        setPermissoes({});
      }

      // Processa add-ons da conta (conta_modulos)
      {
        const rows = modulosRes.status === "fulfilled"
          ? ((modulosRes.value as { data?: { modulo: string; habilitado: boolean }[] | null }).data ?? [])
          : [];
        const overrides: ContaModulosOverrides = {};
        rows.forEach(r => { overrides[r.modulo] = r.habilitado; });
        setContaModulosOverrides(overrides);
        setModulosCarregados(true); // flag: overrides disponíveis — podeAcessarPlano pode decidir
      }

      // Assina mudanças em usuarios para recarregar permissões em tempo real
      // quando o admin altera o grupo_id sem precisar de re-login
      if (realtimeChannelRef.current) {
        supabase.removeChannel(realtimeChannelRef.current);
      }
      realtimeChannelRef.current = supabase
        .channel(`perms-${user.id}`)
        .on("postgres_changes", {
          event: "UPDATE",
          schema: "public",
          table: "usuarios",
          filter: `auth_user_id=eq.${user.id}`,
        }, async () => {
          try {
            const { data } = await supabase
              .from("usuarios")
              .select("grupo_id, grupos_usuarios(nome, permissoes)")
              .eq("auth_user_id", user.id)
              .maybeSingle();
            const grupoRt = (
              Array.isArray(data?.grupos_usuarios)
                ? data?.grupos_usuarios[0]
                : data?.grupos_usuarios
            ) as { nome?: string; permissoes?: Record<string, string> } | null;
            const perms = grupoRt?.permissoes ?? {};
            setPermissoes(perms as Record<string, ModuloPermissao>);
          } catch { /* silent */ }
        })
        .subscribe();

      // Realtime para add-ons: qualquer mudança em conta_modulos propagada imediatamente
      // sem precisar recarregar a página ou fazer novo login
      if (cid) {
        if (realtimeModulosRef.current) supabase.removeChannel(realtimeModulosRef.current);
        realtimeModulosRef.current = supabase
          .channel(`modulos-${cid}`)
          .on("postgres_changes", {
            event: "*",
            schema: "public",
            table: "conta_modulos",
            filter: `conta_id=eq.${cid}`,
          }, async () => {
            try {
              const { data: rows } = await supabase
                .from("conta_modulos")
                .select("modulo, habilitado")
                .eq("conta_id", cid);
              const overrides: ContaModulosOverrides = {};
              (rows ?? []).forEach((r: { modulo: string; habilitado: boolean }) => {
                overrides[r.modulo] = r.habilitado;
              });
              setContaModulosOverrides(overrides);
            } catch { /* silent */ }
          })
          .subscribe();
      }
    }

    init();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        initUserIdRef.current = null;
        setFazendaId(null);
        setFazendaIds([]);
        setContaId(null);
        setNomeUsuario(null);
        setEmailUsuario(null);
        setUserRole(null);
        setNomeFazendaSelecionada(null);
        const path = typeof window !== "undefined" ? window.location.pathname : "";
        const isPublic = ["/login", "/planos", "/auth/", "/api/"].some(p => path.startsWith(p)) || path === "/cadastro" || path.startsWith("/cadastro/");
        router.push(isPublic || !path ? "/login" : "/login?next=" + encodeURIComponent(path));
      }
      if (event === "SIGNED_IN") {
        if (session?.user?.id && session.user.id === initUserIdRef.current) return;
        init();
      }
    });

    return () => {
      subscription.unsubscribe();
      if (realtimeChannelRef.current) {
        supabase.removeChannel(realtimeChannelRef.current);
        realtimeChannelRef.current = null;
      }
      if (realtimeModulosRef.current) {
        supabase.removeChannel(realtimeModulosRef.current);
        realtimeModulosRef.current = null;
      }
    };
  }, []);

  // Re-executa só os steps (chamar após o usuário completar um passo do onboarding)
  const refetchOnboarding = useCallback(() => {
    if (fazendaId && onboardingAtivo) {
      calcularStepsCompletos(fazendaId).then(setStepsCompletos).catch(() => {});
    }
  }, [fazendaId, onboardingAtivo]);

  // Rastreamento de inatividade — ativo somente quando há sessão autenticada
  useEffect(() => {
    if (!fazendaId && !userRole) return; // ainda não autenticado

    const doSignOut = async () => {
      if (inactivityTimer.current) clearTimeout(inactivityTimer.current);
      localStorage.removeItem(LAST_ACTIVE_KEY);
      localStorage.removeItem("raccotlo_fazenda_id");
      localStorage.removeItem("raccotlo_fazenda_nome");
      await supabase.auth.signOut();
    };

    const resetTimer = () => {
      localStorage.setItem(LAST_ACTIVE_KEY, Date.now().toString());
      if (inactivityTimer.current) clearTimeout(inactivityTimer.current);
      inactivityTimer.current = setTimeout(doSignOut, INACTIVITY_MS);
    };

    // Ao voltar para a aba após ausência, verifica se o tempo expirou
    const handleVisibility = () => {
      if (document.visibilityState !== "visible") return;
      const last = parseInt(localStorage.getItem(LAST_ACTIVE_KEY) ?? "0", 10);
      if (last && Date.now() - last > INACTIVITY_MS) {
        doSignOut().catch(() => {});
      } else {
        resetTimer();
      }
    };

    const events = ["mousemove", "keydown", "scroll", "click", "touchstart"] as const;
    events.forEach(e => window.addEventListener(e, resetTimer, { passive: true }));
    document.addEventListener("visibilitychange", handleVisibility);
    resetTimer(); // inicia o contador

    return () => {
      if (inactivityTimer.current) clearTimeout(inactivityTimer.current);
      events.forEach(e => window.removeEventListener(e, resetTimer));
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [fazendaId, userRole]); // eslint-disable-line react-hooks/exhaustive-deps

  // Carrega o Ano Safra vigente (data_inicio <= hoje <= data_fim). A safra é do CLIENTE: busca pela conta (e pelas
  // fazendas dele), nunca só pela fazenda ativa — achado 12/11/2026: no Ogliari a 2026/2027 está cadastrada na Frei
  // Galvão e a 2025/2026 na Fazenda Ogliari; a busca só pela fazenda ativa caía no "mais recente já iniciado" (2025/2026)
  // e, chegando depois da busca completa, sobrescrevia a certa. Resposta de busca antiga é descartada.
  const anoSafraSeq = useRef(0);
  useEffect(() => {
    if (!fazendaId) return;
    const seq = ++anoSafraSeq.current;
    const hoje = hojeLocal();
    const ids = fazendaIds.length ? fazendaIds : [fazendaId];
    const doCliente = contaId ? `conta_id.eq.${contaId},fazenda_id.in.(${ids.join(",")})` : `fazenda_id.in.(${ids.join(",")})`;
    (async () => {
      const { data: vig } = await supabase.from("anos_safra").select("id, descricao, data_inicio")
        .or(doCliente).lte("data_inicio", hoje).gte("data_fim", hoje)
        .order("data_inicio", { ascending: false }).limit(1);
      let escolhido = vig?.[0] ?? null;
      if (!escolhido) {
        // Sem safra cobrindo hoje: a mais recente já iniciada
        const { data: ant } = await supabase.from("anos_safra").select("id, descricao, data_inicio")
          .or(doCliente).lte("data_inicio", hoje).order("data_inicio", { ascending: false }).limit(1);
        escolhido = ant?.[0] ?? null;
      }
      if (seq !== anoSafraSeq.current) return;   // chegou uma busca mais nova (ex.: lista completa de fazendas)
      setAnoSafraVigenteId(escolhido?.id ?? null);
      setAnoSafraVigenteDesc(escolhido?.descricao ?? null);
    })().catch(() => {});
  }, [fazendaId, fazendaIds, contaId]);

  // Criar/Editar/Excluir valendo nas gravações do navegador (lib/permissao-escrita.ts) — mesmo papel e grupo da tela
  useEffect(() => {
    definirPermissoesEscrita({ role: userRole, permissoes: permissoes as Record<string, unknown>, carregado: modulosCarregados });
  }, [userRole, permissoes, modulosCarregados]);

  // Regra das permissões por grupo: lib/permissoes-grupo.ts (grupo legado × grupo v2; usuário sem grupo vê tudo).
  const podeAcessar = useCallback((modulo: string) => {
    const isAnyRaccotlo = ["raccotlo","raccotlo_gestor","raccotlo_operacional","raccotlo_seletor","bpo"].includes(userRole ?? "");
    if (isAnyRaccotlo) return true; // raccotlo/bpo vêem tudo, inclusive conf_raccotlo
    if (modulo === "conf_raccotlo") return false;  // clientes bloqueados de páginas raccotlo
    return grupoPermite(permissoes as Record<string, unknown>, modulo);
  }, [permissoes, userRole]);

  // Ação específica de um módulo (ex.: "reprocessar" da Folha).
  const podeAcao = useCallback((modulo: string, acao: string) => {
    if (["raccotlo","raccotlo_gestor","raccotlo_operacional","raccotlo_seletor","bpo"].includes(userRole ?? "")) return true;
    return grupoPermite(permissoes as Record<string, unknown>, modulo, acao);
  }, [permissoes, userRole]);

  const podeEscrever = useCallback((modulo: string) => {
    if (["raccotlo","raccotlo_gestor","raccotlo_operacional","raccotlo_seletor","bpo"].includes(userRole ?? "")) return true;
    const p = permissoes as Record<string, unknown>;
    return grupoPermite(p, modulo, "criar") || grupoPermite(p, modulo, "editar");
  }, [permissoes, userRole]);

  // raccotlo/bpo têm acesso irrestrito a tudo; clientes verificam add-on + permissão de grupo
  const podeAcessarPlano = useCallback((modulo: string) => {
    // Raccotlo staff e BPO têm acesso irrestrito — inclusive ao visualizar contexto de cliente
    if (userRole === "raccotlo" || userRole === "raccotlo_gestor" || userRole === "raccotlo_seletor" || userRole === "raccotlo_operacional" || userRole === "bpo") return true;

    // Exclusivo da equipe Raccolto (ex.: BI): cliente nunca, nem com plano ou chave ligada
    if (ehExclusivoRaccolto(modulo)) return false;
    // Configuração não depende de plano: quem decide é o grupo de usuários (podeAcessar)
    if (ehConfiguracaoPorGrupo(modulo)) return true;
    // Módulo base (Cadastros, Folha, Auditoria…): sempre no plano; chave antiga em conta_modulos não o desliga
    if (ehModuloBase(modulo)) return true;
    // Override explícito false bloqueia o cliente (mas não raccotlo, já tratado acima)
    if (contaModulosOverrides[modulo] === false) return false;
    // Override explícito true (add-on habilitado para a conta)
    if (modulo in contaModulosOverrides) {
      return contaModulosOverrides[modulo];
    }
    // Aguarda overrides carregarem antes de decidir — evita flicker de add-ons em clientes sem o módulo
    if (!modulosCarregados) return false;
    // Add-ons opcionais são opt-in: sem override explícito true em conta_modulos = bloqueado.
    // Isso garante que desabilitar um add-on no painel admin sempre remove o item do TopNav,
    // mesmo que a conta não tenha plano configurado (trial/implantação sem pacote).
    // A lista de add-ons vem do catálogo único (lib/modulos.ts) — antes era repetida aqui e faltavam Proteção de Margem,
    // Apoio Financeiro e as IAs novas.
    if (ehAddon(modulo)) return false;
    // Sem plano configurado na conta: acesso liberado (implantação inicial / trial sem pacote)
    if (!planoAtual) return true;
    // Plano desconhecido (ID inválido ou legado) → não bloquear para evitar sumiço de menus
    if (!["essencial", "gestao", "performance"].includes(planoAtual)) return true;
    return planoInclui(planoAtual, modulo);
  }, [planoAtual, userRole, contaModulosOverrides, modulosCarregados, permissoes]);

  async function signOut() {
    if (inactivityTimer.current) clearTimeout(inactivityTimer.current);
    localStorage.removeItem(LAST_ACTIVE_KEY);
    localStorage.removeItem("raccotlo_fazenda_id");
    localStorage.removeItem("raccotlo_fazenda_nome");
    localStorage.removeItem("raccotlo_produtor_nome");
    await supabase.auth.signOut();
  }

  const inadimplente = contaStatus === "inadimplente";

  return (
    <Ctx.Provider value={{
      fazendaId, fazendaIds, contaId, contaNome, nomeUsuario, emailUsuario, userRole, raccotloGestor,
      isBpo, parceiroId,
      // Nome exibido em relatórios e telas é o do cliente, nunca o de uma fazenda
      nomeFazendaSelecionada: contaNome ?? nomeProdutor ?? nomeFazendaSelecionada, nomeProdutor, logoCliente, setLogoCliente,
      onboardingAtivo, stepsCompletos, refetchOnboarding,
      planoAtual, contaStatus, inadimplente,
      permissoes, contaModulosOverrides, podeAcessar, podeEscrever, podeAcao, podeAcessarPlano, modulosCarregados,
      anoSafraVigenteId, anoSafraVigenteDesc,
      selectFazenda, clearFazenda, signOut,
    }}>
      {children}
    </Ctx.Provider>
  );
}
