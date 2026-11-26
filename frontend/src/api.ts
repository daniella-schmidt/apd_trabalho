export async function api(path: string, opts: { method?: string; body?: any } = {}) {
  const t = localStorage.getItem("token");
  const r = await fetch("/api" + path, {
    method: opts.method || "GET",
    headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  // Token expirado ou conta desativada: encerra a sessão e volta ao login
  if (r.status === 401 && t && !path.startsWith("/auth/")) {
    localStorage.removeItem("token");
    window.location.assign("/login?expirou=1");
    return new Promise(() => {}); // a página será recarregada; não segue o fluxo
  }
  if (r.status === 204) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.details ? j.details.join("; ") : j.error || "Erro " + r.status);
  return j;
}
export const stars = (n: number) => "★".repeat(Math.floor(n)) + (n % 1 ? "½" : "");
