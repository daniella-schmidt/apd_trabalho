import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { api, clearTokens, getToken, saveTokens } from "./api";
const Ctx = createContext<any>(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<any>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // Access token vencido não derruba a sessão: o api() renova com o refresh token.
    if (!getToken()) { clearTokens(); return setReady(true); }
    // Só o api() decide encerrar a sessão (401). Falha de rede ou erro 5xx não apaga os tokens.
    api("/me").then(setUser).catch(() => {}).finally(() => setReady(true));
  }, []);

  const login = (access: string, u: any, refresh?: string, refreshIn?: number, idleIn?: number) => {
    saveTokens(access, refresh, refreshIn, idleIn);
    setUser(u);
  };

  // Encerra a sessão no backend (revoga os refresh tokens e invalida o sid) e limpa o navegador.
  // `reason="inatividade"` faz o backend registrar a sessão como expirada por inatividade (V9).
  const logout = (reason?: string) => {
    const refresh = localStorage.getItem("refresh_token");
    const access = getToken();
    if (access || refresh) {
      fetch("/api/auth/logout", {
        method: "POST",
        keepalive: true,
        headers: { "Content-Type": "application/json", ...(access ? { Authorization: `Bearer ${access}` } : {}) },
        body: JSON.stringify({ refresh_token: refresh, ...(reason ? { reason } : {}) }),
      }).catch(() => {});
    }
    clearTokens();
    setUser(null);
  };

  const updateUser = (u: any) => setUser((prev: any) => ({ ...prev, ...u }));

  return <Ctx.Provider value={{ user, ready, login, logout, updateUser }}>{children}</Ctx.Provider>;
}