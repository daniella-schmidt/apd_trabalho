import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth";
export default function Auth({ mode }: { mode: "login" | "register" }) {
  const [f, setF] = useState({ username: "", email: "", password: "" });
  const [err, setErr] = useState("");
  const { login } = useAuth();
  const nav = useNavigate();
  const submit = (e: any) => {
    e.preventDefault();
    api(`/auth/${mode}`, { method: "POST", body: f }).then((r) => { login(r.token, r.user); nav("/"); }).catch((x) => setErr(x.message));
  };
  const field = (k: string, label: string, type = "text") => (
    <label>{label}<input type={type} value={(f as any)[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} required /></label>
  );
  return (
    <form className="card narrow" onSubmit={submit}>
      <h1 className="sec">{mode === "login" ? "Entrar" : "Criar conta"}</h1>
      {field("username", "Usuário")}
      {mode === "register" && field("email", "E-mail", "email")}
      {field("password", "Senha", "password")}
      {err && <p className="error">{err}</p>}
      <button className="btn">{mode === "login" ? "Entrar" : "Criar conta"}</button>
    </form>
  );
}
