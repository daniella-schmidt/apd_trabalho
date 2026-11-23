import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
const TABS = ["Dashboard", "Usuários", "Listas", "Auditoria e erros", "Atividades"];
export default function Admin() {
  const [tab, setTab] = useState(0);
  const [data, setData] = useState<any>(null);
  const [q, setQ] = useState("");
  const path = ["/admin/stats", "/admin/users?q=", "/admin/lists", "/admin/logs?action=", "/admin/activity"][tab];
  const load = () => api(path + (tab === 1 || tab === 3 ? encodeURIComponent(q) : "")).then(setData).catch(() => setData(null));
  useEffect(() => { setData(null); load(); }, [tab]);
  const patch = (id: number, body: any) => api(`/admin/users/${id}`, { method: "PATCH", body }).then(load).catch((e) => alert(e.message));
  return (
    <div className="adm">
      <aside><h2>Cinelog Admin</h2>
        {TABS.map((t, i) => <button key={t} className={i === tab ? "on" : ""} onClick={() => { setQ(""); setTab(i); }}>{t}</button>)}
        <Link to="/">Voltar ao site</Link></aside>
      <section>
        <h1>{TABS[tab]}</h1>
        {(tab === 1 || tab === 3) && <form onSubmit={(e) => { e.preventDefault(); load(); }}><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === 1 ? "Buscar usuário ou e-mail" : "Filtrar por ação (ex.: error, auth, admin)"} /><button>Filtrar</button></form>}
        {!data ? <p>Carregando...</p> : tab === 0 ? (
          <div className="kpis">{Object.entries(data).map(([k, v]: any) => <div key={k}><b>{v}</b><span>{k}</span></div>)}</div>
        ) : (
          <table><thead><tr>{Object.keys(data[0] || { vazio: 1 }).filter((k) => k !== "movie").map((k) => <th key={k}>{k}</th>)}<th /></tr></thead>
            <tbody>{data.map((r: any, i: number) => <tr key={i}>
              {Object.entries(r).filter(([k]) => k !== "movie").map(([k, v]: any) => <td key={k}>{String(v)}</td>)}
              <td>{tab === 1 && <><button onClick={() => patch(r.id, { active: !r.active })}>{r.active ? "Desativar" : "Ativar"}</button>
                <button onClick={() => patch(r.id, { role: r.role === "admin" ? "user" : "admin" })}>{r.role === "admin" ? "Tornar usuário" : "Tornar admin"}</button></>}
                {tab === 2 && <button onClick={() => api(`/admin/lists/${r.id}`, { method: "DELETE" }).then(load)}>Excluir</button>}</td></tr>)}</tbody></table>
        )}
      </section>
    </div>
  );
}
