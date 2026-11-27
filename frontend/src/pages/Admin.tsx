import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth";
import { BarChart, Card, Donut, HBar, Heatmap, LineChart, Scatter } from "../components/Charts";
import { useConfirm, useToast } from "../components/Feedback";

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

// Rótulos amigáveis para as colunas das tabelas (a API mantém os nomes dos campos)
const LABELS: Record<string, string> = {
  id: "ID", created_at: "Data/hora", quando: "Data/hora", usuario: "Usuário", user: "Usuário",
  username: "Usuário", action: "Operação", detail: "Detalhes", status: "Status", ip: "IP",
  navegador: "Navegador", email: "E-mail", role: "Perfil", active: "Ativo", bio: "Bio",
  avatar_url: "Avatar", name: "Nome", owner: "Dono", items: "Filmes", kind: "Tipo",
  recurso: "Recurso", recurso_id: "ID do recurso", resultado: "Resultado",
};

const toCsv = (rows: any[]) => {
  const keys = Object.keys(rows[0] || {}).filter((k) => k !== "movie");
  const esc = (v: any) => `"${fmt(v).replace(/"/g, '""')}"`;
  return [keys.join(","), ...rows.map((r) => keys.map((k) => esc(r[k])).join(","))].join("\n");
};

const Kpi = ({ label, value, sub, warn }: { label: string; value: any; sub?: string; warn?: boolean }) => (
  <div className={`kpi ${warn ? "warn" : ""}`}>
    <span className="kpi-label">{label}</span>
    <b className="kpi-value">{value}</b>
    {sub && <small className="kpi-sub">{sub}</small>}
  </div>
);

function Dashboard({ d }: { d: any }) {
  const t = d.totals, p = d.period;
  const loginsTotal = p.logins_ok + p.logins_failed;
  const failRate = loginsTotal ? Math.round((p.logins_failed / loginsTotal) * 100) : 0;
  
  return (
    <div className="dash-content">
      <div className="dash-section">
        <h2 className="dash-title">Totais Gerais</h2>
        <div className="kpi-grid">
          <Kpi label="Usuários" value={t.users} sub={`${t.active_users} ativos`} />
          <Kpi label="Avaliações" value={t.ratings} sub={`Média ${d.avg_score.toFixed(2)}`} />
          <Kpi label="Reviews" value={t.reviews} />
          <Kpi label="Listas" value={t.lists} />
          <Kpi label="Vistos" value={t.watched} />
          <Kpi label="Logins" value={t.logins_ok} />
          <Kpi label="Erros" value={t.errors} warn={t.errors > 0} />
        </div>
      </div>

      <div className="dash-section">
        <h2 className="dash-title">Últimos {d.days} dias</h2>
        <div className="kpi-grid">
          <Kpi label="Novos usuários" value={p.new_users} />
          <Kpi label="Novas avaliações" value={p.new_ratings} />
          <Kpi label="Usuários ativos" value={p.active_users} />
          <Kpi label="Logins" value={p.logins_ok} />
          <Kpi label="Falhas de login" value={p.logins_failed} sub={`${failRate}% dos logins`} warn={failRate >= 30} />
        </div>
      </div>

      <div className="dash-section">
        <h2 className="dash-title">Análise de Dados</h2>
        <div className="charts-grid">
          <Card title="Novos usuários por dia">
            <LineChart area series={[{ name: "Cadastros", points: d.signups }]} />
          </Card>
          <Card title="Logins por dia" sub="Sucessos e falhas">
            <LineChart series={[
              { name: "Sucesso", color: "#192A51", points: d.logins_ok },
              { name: "Falha", color: "#9B1C31", points: d.logins_failed },
            ]} />
          </Card>
          
          <Card title="Avaliações por dia"><BarChart data={d.ratings_per_day} /></Card>
          <Card title="Distribuição das notas"><BarChart data={d.histogram} color="#967AA1" /></Card>
          
          <Card title="Atividades por tipo">
            <Donut centerLabel="ações" data={d.activity_kinds.map((k: any) => ({ label: KIND[k.label] || k.label, value: k.value }))} />
          </Card>
          <Card title="Perfis de usuário"><Donut pie data={d.user_status} /></Card>
          
          <Card title="Filmes mais avaliados"><HBar data={d.top_movies} /></Card>
          <Card title="Gêneros mais avaliados"><HBar color="#967AA1" data={d.top_genres} /></Card>
          
          <Card title="Usuários mais ativos"><HBar color="#967AA1" data={d.top_users} /></Card>
          <Card title="Avaliações x nota média" sub="Cada ponto é um filme">
            <Scatter points={d.scatter} xTitle="Nº de avaliações" yTitle="Nota média" />
          </Card>

          <Card title="Falhas de login por IP" sub="Possível força bruta">
            <HBar color="#9B1C31" data={d.failed_by_ip} />
          </Card>
          <Card title="Falhas de login por conta" sub="Contas mais atacadas">
            <HBar color="#9B1C31" data={d.failed_by_user} />
          </Card>

          {/* "wide": o mapa de calor ocupa a largura toda */}
          <Card title="Horários de atividade" sub="Dia da semana x hora" wide>
            <Heatmap matrix={d.heatmap} rows={WEEK} />
          </Card>
        </div>
      </div>
    </div>
  );
}

export default function Admin() {
  const { user: eu } = useAuth();
  const { confirm, confirmEl } = useConfirm();
  const { notify, toastEl } = useToast();
  const [tab, setTab] = useState("dashboard");
  const [res, setRes] = useState<{ k: string; d: any } | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [days, setDays] = useState(30);
  const [limite, setLimite] = useState(100); // quantidade de registros da auditoria (25, 50, 100 ou 250)

  const key = `${tab}|${status}|${days}|${limite}`;
  const data = res && res.k === key ? res.d : null;

  const url = () => {
    const e = encodeURIComponent(q);
    switch (tab) {
      case "dashboard": return `/admin/analytics?days=${days}&tz=${new Date().getTimezoneOffset()}`;
      case "logins": return `/admin/logins?status=${status}&q=${e}`;
      case "users": return `/admin/users?q=${e}`;
      case "logs": return `/auditoria?action=${e}&limit=${limite}`; // GET /auditoria exige o escopo auditoria:read
      case "lists": return "/admin/lists";
      default: return "/admin/activity";
    }
  };
  
  const load = () => {
    const k = key;
    setErr("");
    return api(url()).then((d) => setRes({ k, d })).catch((e) => { setRes(null); setErr(e.message || "Erro ao carregar"); });
  };
  
  useEffect(() => { load(); }, [tab, days, status, limite]);

  const patch = (id: number, body: any, ok: string) => api(`/admin/users/${id}`, { method: "PATCH", body })
    .then(() => { notify(ok); return load(); })
    .catch((e) => notify(e.message || "Não foi possível alterar", "err"));

  const toggleActive = (r: any) => r.active
    ? confirm({
        title: `Desativar ${r.username}?`,
        text: "A pessoa perde o acesso na hora, inclusive a sessão que estiver aberta. Dá para reativar depois.",
        label: "Desativar",
        run: () => patch(r.id, { active: false }, `${r.username} foi desativado`),
      })
    : patch(r.id, { active: true }, `${r.username} foi reativado`);

  const toggleRole = (r: any) => {
    const toAdmin = r.role !== "admin";
    confirm({
      title: toAdmin ? `Tornar ${r.username} administrador?` : `Remover o acesso de admin de ${r.username}?`,
      text: toAdmin ? "A pessoa passa a ver este painel, os dados de todos os usuários e as ações de moderação."
        : "A pessoa deixa de acessar este painel.",
      label: toAdmin ? "Tornar admin" : "Remover admin",
      run: () => patch(r.id, { role: toAdmin ? "admin" : "user" }, toAdmin ? `${r.username} agora é admin` : `${r.username} agora é usuário`),
    });
  };

  const delList = (r: any) => confirm({
    title: `Excluir a lista "${r.name}"?`,
    text: `A lista de ${r.owner} será removida e a ação fica registrada na auditoria. Não pode ser desfeita.`,
    label: "Excluir lista",
    run: () => api(`/admin/lists/${r.id}`, { method: "DELETE" })
      .then(() => { notify("Lista excluída"); return load(); })
      .catch((e) => notify(e.message || "Não foi possível excluir", "err")),
  });
  
  const exportCsv = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([toCsv(data)], { type: "text/csv;charset=utf-8" }));
    a.download = `${tab}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const hasSearch = tab === "users" || tab === "logs" || tab === "logins";
  const placeholder = { users: "Buscar usuário ou e-mail", logs: "Filtrar por ação (ex.: auth., rating., list.)", logins: "Buscar usuário ou IP" }[tab as string];
  const hidden = ["movie"];

  return (
    <div className="adm-layout">
      <aside className="adm-sidebar">
        <div className="adm-brand">
          <h2>Cinelog <span>Admin</span></h2>
        </div>
        <nav className="adm-nav">
          {TABS.map((t) => (
            <button 
              key={t.k} 
              className={t.k === tab ? "active" : ""}
              aria-current={t.k === tab ? "page" : undefined}
              onClick={() => { setQ(""); setStatus("all"); setTab(t.k); }}
            >
              {t.t}
            </button>
          ))}
        </nav>
        <div className="adm-footer">
          <Link to="/" className="adm-back">Voltar ao site</Link>
        </div>
      </aside>

      <main className="adm-main">
        <header className="adm-header">
          <h1>{TABS.find((t) => t.k === tab)?.t}</h1>
          <div className="adm-toolbar">
            {tab === "dashboard" && (
              <div className="seg-control">
                {[7, 30, 90].map((n) => (
                  <button key={n} className={n === days ? "active" : ""} onClick={() => setDays(n)}>
                    {n} dias
                  </button>
                ))}
              </div>
            )}
            {tab === "logins" && (
              <div className="seg-control">
                {[["all", "Todos"], ["ok", "Sucesso"], ["failed", "Falha"]].map(([k, l]) => (
                  <button key={k} className={k === status ? "active" : ""} onClick={() => setStatus(k)}>
                    {l}
                  </button>
                ))}
              </div>
            )}
            {tab === "logs" && (
              <label className="adm-limit">Registros
                <select value={limite} onChange={(e) => setLimite(Number(e.target.value))}>
                  {[25, 50, 100, 250].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
            )}
            <button className="btn-outline" onClick={() => load()}>Atualizar</button>
            {tab !== "dashboard" && Array.isArray(data) && data.length > 0 && (
              <button className="btn-outline" onClick={exportCsv}>Exportar CSV</button>
            )}
          </div>
        </header>

        {hasSearch && (
          <form className="adm-search" onSubmit={(e) => { e.preventDefault(); load(); }}>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} />
            <button className="btn-solid">Filtrar</button>
          </form>
        )}

        {err ? (
          <div className="adm-error">{err}</div>
        ) : !data ? (
          <div className="adm-loading" role="status"><span className="spinner" aria-hidden="true" />Carregando dados...</div>
        ) : tab === "dashboard" ? (
          <Dashboard d={data} />
        ) : data.length === 0 ? (
          <div className="adm-empty">Nenhum registro encontrado.</div>
        ) : (
          <div className="adm-table-wrapper">
            <table className="adm-table">
              <thead>
                <tr>
                  {Object.keys(data[0]).filter((k) => !hidden.includes(k)).map((k) => <th key={k}>{LABELS[k] ?? k}</th>)}
                  <th className="actions-col">Ações</th>
                </tr>
              </thead>
              <tbody>
                {data.map((r: any, i: number) => (
                  <tr key={r.id ?? i}>
                    {Object.entries(r).filter(([k]) => !hidden.includes(k)).map(([k, v]: any) => (
                      <td key={k}>
                        {k === "status" ? (
                          <span className={`badge ${v === "sucesso" ? "ok" : "fail"}`}>{v}</span>
                        ) : k === "resultado" && v ? (
                          <span className={`badge ${v === "sucesso" ? "ok" : v === "encerrada" ? "" : "fail"}`}>{v}</span>
                        ) : (
                          fmt(v)
                        )}
                      </td>
                    ))}
                    <td className="actions-col">
                      {tab === "users" && r.id !== eu?.id && (
                        <div className="table-actions">
                          <button className="btn-sm" onClick={() => toggleActive(r)}>
                            {r.active ? "Desativar" : "Ativar"}
                          </button>
                          <button className="btn-sm" onClick={() => toggleRole(r)}>
                            {r.role === "admin" ? "Tornar user" : "Tornar admin"}
                          </button>
                        </div>
                      )}
                      {tab === "lists" && (
                        <div className="table-actions">
                          <button className="btn-sm danger" onClick={() => delList(r)}>Excluir</button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
      {confirmEl}
      {toastEl}
    </div>
  );
}