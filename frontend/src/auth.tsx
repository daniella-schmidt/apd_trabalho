import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { api, clearSession, expireSession, hasLiveSession, idleMs, saveSession, touch } from "./api";

const Ctx = createContext<any>(null);
export const useAuth = () => useContext(Ctx);

/** Avisa o backend para revogar a sessão (aceita access token expirado). */
function serverLogout(motivo: "logout" | "inatividade" = "logout") {
  const t = localStorage.getItem("token");
  if (t) fetch("/api/auth/logout", {
    method: "POST",
    headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
    body: JSON.stringify({ motivo }),
  }).catch(() => {});
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<any>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // Sessão vencida (refresh expirado ou inatividade) enquanto o app estava fechado: descarta em silêncio
    if (!hasLiveSession()) clearSession();
    if (!localStorage.getItem("token")) return setReady(true);
    api("/me").then(setUser).catch(() => clearSession()).finally(() => setReady(true));
  }, []);

  // Contador local de inatividade: encerra a sessão após o limite sem requisições. O backend também aplica o limite.
  useEffect(() => {
    if (!user) return;
    const id = window.setInterval(() => {
      const last = Number(localStorage.getItem("last_activity")) || Date.now();
      if (Date.now() - last > idleMs()) { serverLogout("inatividade"); expireSession("inatividade"); }
    }, 5000);
    return () => window.clearInterval(id);
  }, [user]);

  /** Recebe a resposta de /auth/token ou /auth/register. */
  const login = (d: any) => { saveSession(d); touch(); setUser(d.user); };
  const logout = () => { serverLogout(); clearSession(); setUser(null); };
  const updateUser = (u: any) => setUser((prev: any) => ({ ...prev, ...u }));

  return <Ctx.Provider value={{ user, ready, login, logout, updateUser }}>{children}</Ctx.Provider>;
}
