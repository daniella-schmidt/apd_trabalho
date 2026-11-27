import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import { api, getIdleLimit, lastApiCall } from "../api";

// O limite vem do backend (session_idle_seconds, salvo no login); 30 min se ainda não informado.
export const limite = () => getIdleLimit();
const AVISO = 2 * 60;
const batimento = () => Math.min(5 * 60 * 1000, (limite() * 1000) / 3);
const EVENTOS = ["mousemove", "mousedown", "keydown", "scroll", "touchstart"];

let ultimoUso = Date.now();
export const inactivityLeft = () => Math.max(0, limite() - Math.floor((Date.now() - ultimoUso) / 1000));
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export default function IdleGuard() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [resta, setResta] = useState(limite());

  useEffect(() => {
    if (!user) return;
    ultimoUso = Date.now();
    setResta(limite());

    const ativo = () => {
      ultimoUso = Date.now();
      if (Date.now() - lastApiCall() > batimento()) api("/me").catch(() => {});
    };
    EVENTOS.forEach((e) => window.addEventListener(e, ativo, { passive: true }));

    const tick = window.setInterval(() => {
      const r = inactivityLeft();
      setResta(r);
      if (r <= 0) {
        window.clearInterval(tick);
        logout("inatividade");
        nav("/login?expirou=inatividade", { replace: true });
      }
    }, 1000);

    return () => {
      EVENTOS.forEach((e) => window.removeEventListener(e, ativo));
      window.clearInterval(tick);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  if (!user || resta > Math.min(AVISO, limite())) return null;
  return (
    <div role="alert" aria-live="polite" className="idle-warning">
      <span>Sua sessão expira por inatividade em <b>{mmss(Math.max(resta, 0))}</b></span>
      <button
        type="button"
        onClick={() => { ultimoUso = Date.now(); api("/me").catch(() => {}); setResta(limite()); }}
      >
        Continuar conectado
      </button>
    </div>
  );
}