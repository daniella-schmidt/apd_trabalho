/* Cliente da API com renovação automática de sessão (V8/V9).
   - access token curto (15 min) em localStorage["token"]; refresh token em localStorage["refresh_token"]
   - antes de cada chamada, se o access token vai vencer, renova em segundo plano
   - se a API responder 401 "token_expired", renova e repete a chamada uma vez
   - qualquer outro 401 (sessão encerrada, inatividade, conta desativada) volta ao login */

const ACCESS = "token";
const REFRESH = "refresh_token";

export const getToken = () => localStorage.getItem(ACCESS);

export function saveTokens(access: string, refresh?: string | null) {
  localStorage.setItem(ACCESS, access);
  if (refresh) localStorage.setItem(REFRESH, refresh);
}

export function clearTokens() {
  localStorage.removeItem(ACCESS);
  localStorage.removeItem(REFRESH);
}

/** Instante (ms) da última chamada à API: o IdleGuard usa para avisar o backend de que o usuário está ativo. */
let lastCall = Date.now();
export const lastApiCall = () => lastCall;

/** Lê o "exp" do JWT (em ms). Sem validar a assinatura: quem valida é o backend. */
function expiresAt(token: string): number {
  try {
    const p = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof p.exp === "number" ? p.exp * 1000 : 0;
  } catch {
    return 0;
  }
}

/** Volta ao login limpando a sessão local. `motivo` aparece como aviso na tela de login. */
export function endSession(motivo = "sessao"): Promise<never> {
  clearTokens();
  if (!window.location.pathname.startsWith("/login")) window.location.assign(`/login?expirou=${motivo}`);
  return new Promise(() => {}); // a página será recarregada; não segue o fluxo
}

type Renovacao = "ok" | "negado" | "offline";
let renovando: Promise<Renovacao> | null = null;

async function chamarRefresh(tokenAntigo: string | null): Promise<Renovacao> {
  // Outra aba pode já ter renovado enquanto esperávamos o lock: nesse caso só reaproveita.
  const atual = getToken();
  if (atual && atual !== tokenAntigo && expiresAt(atual) - Date.now() > 20_000) return "ok";
  const rt = localStorage.getItem(REFRESH);
  if (!rt) return "negado";
  try {
    const r = await fetch("/api/auth/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: rt }),
    });
    if (!r.ok) return "negado";
    const j = await r.json();
    saveTokens(j.access_token, j.refresh_token);
    return "ok";
  } catch {
    return "offline"; // sem rede: mantém os tokens e deixa o erro chegar à tela
  }
}

/** Renova o par de tokens. Uma única renovação por vez, também entre abas (Web Locks), porque a
    rotação invalida o refresh token anterior. */
function renovar(): Promise<Renovacao> {
  if (renovando) return renovando;
  const antigo = getToken();
  const locks = (navigator as any).locks;
  const run = () => chamarRefresh(antigo);
  renovando = (locks ? locks.request("cinelog-refresh", run) : run()).finally(() => { renovando = null; });
  return renovando!;
}

function enviar(path: string, opts: { method?: string; body?: any }) {
  const t = getToken();
  const form = opts.body instanceof URLSearchParams;
  lastCall = Date.now();
  return fetch("/api" + path, {
    method: opts.method || "GET",
    headers: {
      "Content-Type": form ? "application/x-www-form-urlencoded" : "application/json",
      ...(t ? { Authorization: `Bearer ${t}` } : {}),
    },
    body: opts.body ? (form ? opts.body.toString() : JSON.stringify(opts.body)) : undefined,
  });
}

export async function api(path: string, opts: { method?: string; body?: any } = {}) {
  const rotaAuth = path.startsWith("/auth/");
  const t = getToken();

  // Access token perto de vencer: renova antes, para a chamada não falhar
  if (t && !rotaAuth && expiresAt(t) - Date.now() < 20_000) {
    if ((await renovar()) === "negado") return endSession("sessao");
  }

  let r = await enviar(path, opts);

  if (r.status === 401 && getToken() && !rotaAuth) {
    const j = await r.clone().json().catch(() => ({}));
    if (j.code === "token_expired") {
      const res = await renovar();
      if (res === "negado") return endSession("sessao");
      if (res === "offline") throw new Error("Sem conexão com o servidor");
      r = await enviar(path, opts); // repete a chamada com o token novo
    }
    if (r.status === 401) {
      const j2 = await r.clone().json().catch(() => ({}));
      return endSession(j2.code === "session_inactive" ? "inatividade" : "sessao");
    }
  }

  if (r.status === 204) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.details ? j.details.join("; ") : j.error || "Erro " + r.status);
  return j;
}

export const stars = (n: number) => "★".repeat(Math.floor(n)) + (n % 1 ? "½" : "");
