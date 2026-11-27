/* Cliente HTTP da API:
   - access token curto + refresh token (rotação a cada renovação);
   - renova sozinho antes de o access token expirar e, se ainda assim receber 401,
     renova e repete a chamada uma vez;
   - guarda o horário da última atividade para o contador de inatividade. */

const K = { access: "token", refresh: "refresh_token", refreshExp: "refresh_exp", idle: "idle_ms", activity: "last_activity" };
const DEFAULT_IDLE_MS = 30 * 60 * 1000;

export function decodeJwt(t: string | null): any {
  try {
    return JSON.parse(atob(t!.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
  } catch {
    return null;
  }
}

/** Guarda os tokens devolvidos por /auth/token, /auth/register ou /auth/refresh. */
export function saveSession(d: any) {
  localStorage.setItem(K.access, d.access_token);
  localStorage.setItem(K.refresh, d.refresh_token);
  localStorage.setItem(K.refreshExp, String(Date.now() + d.refresh_expires_in * 1000));
  if (d.idle_timeout) localStorage.setItem(K.idle, String(d.idle_timeout * 1000));
}

export function clearSession() {
  Object.values(K).forEach((k) => localStorage.removeItem(k));
}

/** Marca atividade do usuário (reinicia o contador local de inatividade). */
export const touch = () => localStorage.setItem(K.activity, String(Date.now()));

export const idleMs = () => Number(localStorage.getItem(K.idle)) || DEFAULT_IDLE_MS;

/** Sessão salva ainda utilizável: refresh token válido e sem estourar a inatividade. */
export function hasLiveSession() {
  const last = Number(localStorage.getItem(K.activity)) || 0;
  return !!localStorage.getItem(K.refresh)
    && Number(localStorage.getItem(K.refreshExp)) > Date.now()
    && Date.now() - last < idleMs();
}

/** Dados da sessão para o painel: scopes, sid e prazos. */
export function sessionInfo() {
  const p = decodeJwt(localStorage.getItem(K.access));
  if (!p) return null;
  return {
    scopes: String(p.scope || "").split(" ").filter(Boolean),
    sid: String(p.sid || ""),
    role: p.role,
    accessExp: p.exp * 1000,
    refreshExp: Number(localStorage.getItem(K.refreshExp)) || 0,
    lastActivity: Number(localStorage.getItem(K.activity)) || Date.now(),
    idleMs: idleMs(),
  };
}

let refreshing: Promise<boolean> | null = null;
let lastRefreshError = "";

/** Troca o refresh token por um par novo. Chamadas simultâneas compartilham a mesma renovação. */
export function refreshTokens(): Promise<boolean> {
  const rt = localStorage.getItem(K.refresh);
  if (!rt) return Promise.resolve(false);
  if (!refreshing) {
    refreshing = fetch("/api/auth/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: rt }),
    })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { lastRefreshError = j.error || ""; return false; }
        saveSession(j);
        return true;
      })
      .catch(() => false)
      .finally(() => { refreshing = null; });
  }
  return refreshing;
}

/** Renova antes da hora se o access token estiver para vencer (evita 401 desnecessário). */
async function ensureFresh() {
  const p = decodeJwt(localStorage.getItem(K.access));
  if (p && p.exp * 1000 - Date.now() < 20_000 && localStorage.getItem(K.refresh)) await refreshTokens();
}

/** Encerra a sessão local e volta ao login com o motivo. */
export function expireSession(motivo: "expirou" | "inatividade") {
  clearSession();
  window.location.assign(`/login?motivo=${motivo}`);
}

export async function api(path: string, opts: { method?: string; body?: any } = {}, retry = true): Promise<any> {
  const isAuth = path.startsWith("/auth/");
  if (!isAuth) await ensureFresh();
  const t = localStorage.getItem(K.access);
  const r = await fetch("/api" + path, {
    method: opts.method || "GET",
    headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });

  // 401 com sessão aberta: tenta renovar e repetir a chamada uma vez
  if (r.status === 401 && t && !isAuth) {
    const j = await r.json().catch(() => ({}));
    const idle = /inatividade/i.test(j.error || "");
    if (retry && !idle && (await refreshTokens())) return api(path, opts, false);
    expireSession(idle || /inatividade/i.test(lastRefreshError) ? "inatividade" : "expirou");
    return new Promise(() => {}); // a página será recarregada; não segue o fluxo
  }

  if (t && r.ok) touch(); // requisição autenticada bem-sucedida = atividade
  if (r.status === 204) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.details ? j.details.join("; ") : j.error || "Erro " + r.status);
  return j;
}

export const stars = (n: number) => "★".repeat(Math.floor(n)) + (n % 1 ? "½" : "");
