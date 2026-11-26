import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { api } from "./api";
const Ctx = createContext<any>(null);
export const useAuth = () => useContext(Ctx);

// Lê o "exp" do JWT (sem validar a assinatura; quem valida é o backend)
function isExpired(token: string) {
  try {
    const p = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof p.exp === "number" && p.exp * 1000 < Date.now();
  } catch {
    return true;
  }
}
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<any>(null);
  const [ready, setReady] = useState(false);
  
  useEffect(() => {
    const t = localStorage.getItem("token");
    if (t && isExpired(t)) localStorage.removeItem("token"); // venceu enquanto o app estava fechado
    if (!localStorage.getItem("token")) return setReady(true);
    api("/me").then(setUser).catch(() => localStorage.removeItem("token")).finally(() => setReady(true));
  }, []);
  
  const login = (t: string, u: any) => { localStorage.setItem("token", t); setUser(u); };
  const logout = () => { localStorage.removeItem("token"); setUser(null); };
  const updateUser = (u: any) => setUser((prev: any) => ({ ...prev, ...u })); // <-- NOVA FUNÇÃO

  return <Ctx.Provider value={{ user, ready, login, logout, updateUser }}>{children}</Ctx.Provider>;
}