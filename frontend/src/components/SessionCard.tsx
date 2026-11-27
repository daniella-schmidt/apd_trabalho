import { useEffect, useState } from "react";
import { sessionInfo } from "../api";

/* Painel da sessão: disponibilidade da API, contador de inatividade, validade dos tokens
   e permissões (scopes) do usuário. Atualiza a cada segundo. */

const mmss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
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

export default function SessionCard({ className = "pf-card" }: { className?: string }) {
  const [now, setNow] = useState(Date.now());
  const online = useApiOnline();
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const s = sessionInfo();
  if (!s) return null;
  const idleLeft = s.lastActivity + s.idleMs - now;
  const accessLeft = s.accessExp - now;
  const days = Math.max(0, (s.refreshExp - now) / 86_400_000);

  return (
    <section className={`${className} session-card`} aria-label="Sessão atual">
      <p className={`api-status ${online === false ? "down" : online ? "up" : ""}`} role="status">
        <span className="dot" aria-hidden="true" />
        {online === null ? "Verificando API..." : online ? "API online" : "API indisponível"}
      </p>
      <h3>Sessão</h3>
      <p className="muted small">Expira por inatividade em</p>
      <p className={`session-clock${idleLeft < 5 * 60_000 ? " warn" : ""}`} role="timer">{mmss(idleLeft)}</p>
      <p className="small">
        Access token {accessLeft > 0 ? <>expira em <b>{mmss(accessLeft)}</b></> : <b>expirado</b>}: renovação
        automática na próxima chamada.
      </p>
      <p className="small">Refresh token: <b>{days.toFixed(1)} dias</b> restantes.</p>
      <h4>Permissões</h4>
      <ul className="scope-list">
        {s.scopes.map((x) => <li key={x}><code>{x}</code></li>)}
      </ul>
      <p className="muted small">Sessão <code>{s.sid.slice(0, 8)}</code></p>
    </section>
  );
}
