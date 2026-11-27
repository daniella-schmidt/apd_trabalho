import { useEffect, useState } from "react";
import { useAuth } from "../auth";
import { accessExpiresAt, refreshExpiresAt } from "../api";
import { inactivityLeft } from "./IdleGuard";

/* Painel de sessão (V9): tempo restante de inatividade, do access token e do refresh token.
   O access token se renova sozinho antes de vencer; o refresh token é renovado a cada rotação. */

const fmt = (s: number | null) => {
  if (s === null) return "—";
  if (s <= 0) return "vencido";
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}min`;
  return `${m}:${String(s % 60).padStart(2, "0")}`;
};

/** Disponibilidade da API: GET /api/health com timeout de 2 s, a cada 30 s.
    Não envia token, então não conta como atividade da sessão. */
function useApiOnline() {
  const [online, setOnline] = useState<boolean | null>(null);
  useEffect(() => {
    const check = () => {
      const ctrl = new AbortController();
      const t = window.setTimeout(() => ctrl.abort(), 2000);
      fetch("/api/health", { signal: ctrl.signal })
        .then((r) => setOnline(r.ok))
        .catch(() => setOnline(false))
        .finally(() => window.clearTimeout(t));
    };
    check();
    const id = window.setInterval(check, 30_000);
    return () => window.clearInterval(id);
  }, []);
  return online;
}

export default function SessionInfo() {
  const { user } = useAuth();
  const online = useApiOnline();
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, []);
  if (!user) return null;

  const now = Date.now();
  const acc = accessExpiresAt();
  const ref = refreshExpiresAt();
  const rows: [string, string][] = [
    ["Inatividade (limite 30 min)", fmt(inactivityLeft())],
    ["Access token", fmt(acc ? Math.floor((acc - now) / 1000) : null)],
    ["Refresh token", fmt(ref ? Math.floor((ref - now) / 1000) : null)],
  ];
  return (
    <section className="pf-card" aria-label="Sessão">
      <p className={`api-status${online === false ? " down" : online ? " up" : ""}`} role="status">
        <span className="dot" aria-hidden="true" />
        {online === null ? "Verificando API..." : online ? "API online" : "API indisponível"}
      </p>
      <h3>Sessão</h3>
      <dl style={{ margin: 0, display: "grid", gap: 8 }}>
        {rows.map(([k, v]) => (
          <div key={k} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 14 }}>
            <dt className="muted">{k}</dt>
            <dd style={{ margin: 0, fontWeight: 600 }}>{v}</dd>
          </div>
        ))}
      </dl>
      <p className="muted small" style={{ marginTop: 10 }}>O access token é renovado sozinho antes de vencer.</p>
    </section>
  );
}
