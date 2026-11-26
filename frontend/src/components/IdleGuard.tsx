import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import { api, lastApiCall } from "../api";

/* Contador visual de inatividade (V8/V9). O backend é quem decide (30 min sem chamadas à API
   encerram a sessão); aqui o navegador conta a inatividade do usuário, avisa nos últimos 2 minutos
   e, quando o usuário volta a interagir depois de um tempo sem falar com a API, avisa o backend
   (GET /me) para a última atividade da sessão não ficar defasada. */

const LIMITE = 30 * 60;               // segundos (igual ao INACTIVITY_MINUTES do backend)
const AVISO = 2 * 60;                 // mostra o aviso nos últimos 2 minutos
const BATIMENTO = 5 * 60 * 1000;      // ms sem API antes de avisar o backend que o usuário está ativo
const EVENTOS = ["mousemove", "mousedown", "keydown", "scroll", "touchstart"];

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export default function IdleGuard() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const ultimo = useRef(Date.now());
  const [resta, setResta] = useState(LIMITE);

  useEffect(() => {
    if (!user) return;
    ultimo.current = Date.now();
    setResta(LIMITE);

    const ativo = () => {
      ultimo.current = Date.now();
      if (Date.now() - lastApiCall() > BATIMENTO) api("/me").catch(() => {});
    };
    EVENTOS.forEach((e) => window.addEventListener(e, ativo, { passive: true }));

    const tick = window.setInterval(() => {
      const r = LIMITE - Math.floor((Date.now() - ultimo.current) / 1000);
      setResta(r);
      if (r <= 0) {
        window.clearInterval(tick);
        logout();
        nav("/login?expirou=inatividade", { replace: true });
      }
    }, 1000);

    return () => {
      EVENTOS.forEach((e) => window.removeEventListener(e, ativo));
      window.clearInterval(tick);
    };
  }, [user?.id]);

  if (!user || resta > AVISO) return null;
  return (
    <div role="alert" aria-live="polite" style={{
      position: "fixed", left: "50%", bottom: 16, transform: "translateX(-50%)", zIndex: 2000,
      background: "#192A51", color: "#fff", padding: "10px 16px", borderRadius: 10,
      boxShadow: "0 6px 24px rgba(0,0,0,.35)", display: "flex", gap: 12, alignItems: "center", fontSize: 14,
    }}>
      <span>Sua sessão expira por inatividade em <b>{mmss(Math.max(resta, 0))}</b></span>
      <button type="button" onClick={() => { ultimo.current = Date.now(); api("/me").catch(() => {}); setResta(LIMITE); }}
        style={{ background: "#fff", color: "#192A51", border: 0, borderRadius: 6, padding: "6px 12px", fontWeight: 600, cursor: "pointer" }}>
        Continuar conectado
      </button>
    </div>
  );
}
