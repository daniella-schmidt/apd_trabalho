import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import { api, lastApiCall } from "../api";

export const LIMITE = 30 * 60;
const AVISO = 2 * 60;
const BATIMENTO = 5 * 60 * 1000;
const EVENTOS = ["mousemove", "mousedown", "keydown", "scroll", "touchstart"];

let ultimoUso = Date.now();
export const inactivityLeft = () => Math.max(0, LIMITE - Math.floor((Date.now() - ultimoUso) / 1000));
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export default function IdleGuard() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [resta, setResta] = useState(LIMITE);

  useEffect(() => {
    if (!user) return;
    ultimoUso = Date.now();
    setResta(LIMITE);

    const ativo = () => {
      ultimoUso = Date.now();
      if (Date.now() - lastApiCall() > BATIMENTO) api("/me").catch(() => {});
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

  if (!user || resta > AVISO) return null;
  return (
    <div role="alert" aria-live="polite" className="idle-warning">
      <span>Sua sessão expira por inatividade em <b>{mmss(Math.max(resta, 0))}</b></span>
      <button
        type="button"
        onClick={() => { ultimoUso = Date.now(); api("/me").catch(() => {}); setResta(LIMITE); }}
      >
        Continuar conectado
      </button>
    </div>
  );
}