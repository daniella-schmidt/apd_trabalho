import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { BarChart, Card, Donut, HBar, Heatmap, LineChart, Scatter } from "../components/Charts";

const TABS = [
  { k: "dashboard", t: "Dashboard" },
  { k: "logins", t: "Logins" },
  { k: "users", t: "Usuários" },
  { k: "lists", t: "Listas" },
  { k: "logs", t: "Auditoria e erros" },
  { k: "activity", t: "Atividades" },
];
const KIND: Record<string, string> = {
  joined: "Cadastros", rated: "Avaliações", liked: "Curtidas", watchlisted: "Watchlist",
  watched: "Vistos", list_created: "Listas criadas", list_added: "Itens em listas",
};
const WEEK = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

const fmt = (v: any) => {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Sim" : "Não";
  if (typeof v === "string" && /^\d{4}-\d\d-\d\dT/.test(v))
    return new Date(/Z|[+-]\d\d:\d\d$/.test(v) ? v : v + "Z").toLocaleString("pt-BR");
  return typeof v === "object" ? JSON.stringify(v) : String(v);
};

const toCsv = (rows: any[]) => {
  const keys = Object.keys(rows[0] || {}).filter((k) => k !== "movie");
  const esc = (v: any) => `"${fmt(v).replace(/"/g, '""')}"`;
  return [keys.join(","), ...rows.map((r) => keys.map((k) => esc(r[k])).join(","))].join("\n");
};

const Kpi = ({ label, value, sub, warn }: { label: string; value: any; sub?: string; warn?: boolean }) => (
  <div className={warn ? "kpi warn" : "kpi"}><b>{value}</b><span>{label}</span>{sub && <small>{sub}</small>}</div>
);

function Dashboard({ d }: { d: any }) {
  const t = d.totals, p = d.period;
  const loginsTotal = p.logins_ok + p.logins_failed;
  const failRate = loginsTotal ? Math.round((p.logins_failed / loginsTotal) * 100) : 0;
  return (
    <>
      <h2 className="sub">Totais</h2>
      <div className="kpis">
        <Kpi label="Usuários" value={t.users} sub={`${t.active_users} ativos`} />
        <Kpi label="Filmes no catálogo" value={t.movies} />
        <Kpi label="Avaliações" value={t.ratings} sub={`média ${d.avg_score.toFixed(2)}`} />
        <Kpi label="Reviews escritas" value={t.reviews} />
        <Kpi label="Listas" value={t.lists} />
        <Kpi label="Curtidas" value={t.likes} />
        <Kpi label="Watchlist" value={t.watchlist} />
        <Kpi label="Filmes vistos" value={t.watched} />
        <Kpi label="Favoritos" value={t.favorites} />
        <Kpi label="Logins com sucesso" value={t.logins_ok} />
        <Kpi label="Logins falhos" value={t.logins_failed} warn={t.logins_failed > 0} />
        <Kpi label="Erros registrados" value={t.errors} warn={t.errors > 0} />
      </div>

      <h2 className="sub">Últimos {d.days} dias</h2>
      <div className="kpis">
        <Kpi label="Novos usuários" value={p.new_users} />
        <Kpi label="Novas avaliações" value={p.new_ratings} />
        <Kpi label="Usuários ativos" value={p.active_users} />
        <Kpi label="Logins" value={p.logins_ok} />
        <Kpi label="Falhas de login" value={p.logins_failed} sub={`${failRate}% das tentativas`} warn={failRate >= 30} />
      </div>

      <div className="charts-grid">
        <Card title="Novos usuários por dia" wide><LineChart area series={[{ name: "Cadastros", points: d.signups }]} /></Card>
        <Card title="Logins por dia" sub="Sucessos e falhas" wide>
          <LineChart series={[
            { name: "Sucesso", color: "#00e054", points: d.logins_ok },
            { name: "Falha", color: "#e5484d", points: d.logins_failed },
          ]} />
        </Card>
        <Card title="Avaliações por dia"><BarChart data={d.ratings_per_day} /></Card>
        <Card title="Distribuição das notas" sub="Quantas avaliações por nota"><BarChart data={d.histogram} color="#f5c518" /></Card>
        <Card title="Atividades por tipo"><Donut centerLabel="ações" data={d.activity_kinds.map((k: any) => ({ label: KIND[k.label] || k.label, value: k.value }))} /></Card>
        <Card title="Perfis de usuário"><Donut pie data={d.user_status} /></Card>
        <Card title="Filmes mais avaliados"><HBar data={d.top_movies} /></Card>
        <Card title="Gêneros mais avaliados"><HBar color="#a78bfa" data={d.top_genres} /></Card>
        <Card title="Usuários mais ativos" sub="Por número de avaliações"><HBar color="#2dd4bf" data={d.top_users} /></Card>
        <Card title="Popularidade x nota" sub="Cada ponto é um filme">
          <Scatter points={d.scatter} xTitle="Nº de avaliações" yTitle="Nota média" />
        </Card>
        <Card title="Falhas de login por IP" sub="Muitas tentativas no mesmo IP podem indicar ataque"><HBar color="#e5484d" data={d.failed_by_ip} /></Card>
        <Card title="Contas mais visadas" sub="Usuários com mais tentativas falhas"><HBar color="#ff8000" data={d.failed_by_user} /></Card>
        <Card title="Horários de maior atividade" sub="Dia da semana x hora (seu fuso horário)" wide>
          <Heatmap matrix={d.heatmap} rows={WEEK} />
        </Card>
      </div>
    </>
  );
}

export default function Admin() {
  const [tab, setTab] = useState("dashboard");
  const [res, setRes] = useState<{ k: string; d: any } | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [days, setDays] = useState(30);
  // Os dados só valem para a aba/filtros que os pediram (evita renderizar o dado de outra aba)
  const key = `${tab}|${status}|${days}`;
  const data = res && res.k === key ? res.d : null;

  const url = () => {
    const e = encodeURIComponent(q);
    switch (tab) {
      case "dashboard": return `/admin/analytics?days=${days}&tz=${new Date().getTimezoneOffset()}`;
      case "logins": return `/admin/logins?status=${status}&q=${e}`;
      case "users": return `/admin/users?q=${e}`;
      case "logs": return `/admin/logs?action=${e}`;
      case "lists": return "/admin/lists";
      default: return "/admin/activity";
    }
  };
  const load = () => {
    const k = key;
    setErr("");
    return api(url()).then((d) => setRes({ k, d })).catch((e) => { setRes(null); setErr(e.message || "Erro ao carregar"); });
  };
  useEffect(() => { load(); }, [tab, days, status]);

  const patch = (id: number, body: any) => api(`/admin/users/${id}`, { method: "PATCH", body }).then(load).catch((e) => alert(e.message));
  const delList = (id: number) => confirm("Excluir esta lista?") && api(`/admin/lists/${id}`, { method: "DELETE" }).then(load).catch((e) => alert(e.message));
  const exportCsv = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([toCsv(data)], { type: "text/csv;charset=utf-8" }));
    a.download = `${tab}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const hasSearch = tab === "users" || tab === "logs" || tab === "logins";
  const placeholder = { users: "Buscar usuário ou e-mail", logs: "Filtrar por ação (ex.: error, auth, admin)", logins: "Buscar usuário ou IP" }[tab as string];
  const hidden = ["movie"];

  return (
    <div className="adm">
      <aside>
        <h2>Cinelog Admin</h2>
        {TABS.map((t) => <button key={t.k} className={t.k === tab ? "on" : ""} onClick={() => { setQ(""); setStatus("all"); setTab(t.k); }}>{t.t}</button>)}
        <Link to="/">Voltar ao site</Link>
      </aside>

      <section>
        <div className="adm-head">
          <h1>{TABS.find((t) => t.k === tab)?.t}</h1>
          <div className="toolbar">
            {tab === "dashboard" && (
              <div className="seg">
                {[7, 30, 90].map((n) => <button key={n} className={n === days ? "on" : ""} onClick={() => setDays(n)}>{n} dias</button>)}
              </div>
            )}
            {tab === "logins" && (
              <div className="seg">
                {[["all", "Todos"], ["ok", "Sucesso"], ["failed", "Falha"]].map(([k, l]) => <button key={k} className={k === status ? "on" : ""} onClick={() => setStatus(k)}>{l}</button>)}
              </div>
            )}
            <button onClick={() => load()}>Atualizar</button>
            {tab !== "dashboard" && Array.isArray(data) && data.length > 0 && <button onClick={exportCsv}>Exportar CSV</button>}
          </div>
        </div>

        {hasSearch && (
          <form onSubmit={(e) => { e.preventDefault(); load(); }}>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} />
            <button>Filtrar</button>
          </form>
        )}

        {err ? <p className="error">{err}</p> : !data ? <p>Carregando...</p> : tab === "dashboard" ? (
          <Dashboard d={data} />
        ) : data.length === 0 ? (
          <p className="muted">Nenhum registro encontrado.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr>{Object.keys(data[0]).filter((k) => !hidden.includes(k)).map((k) => <th key={k}>{k}</th>)}<th /></tr></thead>
              <tbody>
                {data.map((r: any, i: number) => (
                  <tr key={r.id ?? i}>
                    {Object.entries(r).filter(([k]) => !hidden.includes(k)).map(([k, v]: any) => (
                      <td key={k}>{k === "status" ? <span className={`badge ${v === "sucesso" ? "ok" : "fail"}`}>{v}</span> : fmt(v)}</td>
                    ))}
                    <td>
                      {tab === "users" && <>
                        <button onClick={() => patch(r.id, { active: !r.active })}>{r.active ? "Desativar" : "Ativar"}</button>
                        <button onClick={() => patch(r.id, { role: r.role === "admin" ? "user" : "admin" })}>{r.role === "admin" ? "Tornar usuário" : "Tornar admin"}</button>
                      </>}
                      {tab === "lists" && <button onClick={() => delList(r.id)}>Excluir</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}