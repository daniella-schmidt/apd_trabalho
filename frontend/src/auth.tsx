import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { api } from "./api";
const Ctx = createContext<any>(null);
export const useAuth = () => useContext(Ctx);
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<any>(null);
  const [ready, setReady] = useState(false);
  
  useEffect(() => {
    if (!localStorage.getItem("token")) return setReady(true);
    api("/me").then(setUser).catch(() => localStorage.removeItem("token")).finally(() => setReady(true));
  }, []);
  
  const login = (t: string, u: any) => { localStorage.setItem("token", t); setUser(u); };
  const logout = () => { localStorage.removeItem("token"); setUser(null); };
  const updateUser = (u: any) => setUser((prev: any) => ({ ...prev, ...u })); // <-- NOVA FUNÇÃO

  return <Ctx.Provider value={{ user, ready, login, logout, updateUser }}>{children}</Ctx.Provider>;
}