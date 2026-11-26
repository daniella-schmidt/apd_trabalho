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
    api("/me").then(setUser).catch(() => clearTokens()).finally(() => setReady(true));
  }, []);

  const login = (access: string, u: any, refresh?: string) => { saveTokens(access, refresh); setUser(u); };

  // Encerra a sessão no backend (revoga os refresh tokens e invalida o sid) e limpa o navegador.
  const logout = () => {
    const refresh = localStorage.getItem("refresh_token");
    const access = getToken();
    if (access || refresh) {
      fetch("/api/auth/logout", {
        method: "POST",
        keepalive: true,
        headers: { "Content-Type": "application/json", ...(access ? { Authorization: `Bearer ${access}` } : {}) },
        body: JSON.stringify({ refresh_token: refresh }),
      }).catch(() => {});
    }
    clearTokens();
    setUser(null);
  };

  const updateUser = (u: any) => setUser((prev: any) => ({ ...prev, ...u }));

  return <Ctx.Provider value={{ user, ready, login, logout, updateUser }}>{children}</Ctx.Provider>;
}
