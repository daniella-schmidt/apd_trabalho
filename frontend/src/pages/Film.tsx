import { useEffect, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { api, stars } from "../api";
import { useAuth } from "../auth";
import ReviewModal from "../components/ReviewModal";
import { useConfirm, useToast } from "../components/Feedback";
import type { Sfx } from "../sound";


const runtimeLabel = (mins?: number) => {
  if (!mins) return null;
  const h = Math.floor(mins / 60);
  return h > 0 ? `${h}h ${mins % 60}min` : `${mins}min`;
};

const Toggle = ({ on, onClick, icon, label, onLabel, busy, locked, cls = "" }: any) => (
  <button type="button" className="fm-act" aria-pressed={on} disabled={busy || (locked && !on)} onClick={onClick}
    title={locked && !on ? "Disponível após o lançamento" : undefined}>
    <svg className={`ico ${cls}`} viewBox="0 0 24 24" aria-hidden="true">{icon}</svg>
    <span>{label}</span>
    <span className="state">{on ? onLabel : "Adicionar"}</span>
  </button>
);

export default function Film() {
  const { id } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const { confirm, confirmEl } = useConfirm();
  const { notify, toastEl } = useToast();
  const [m, setM] = useState<any>(null);
  const [lists, setLists] = useState<any[]>([]);
  const [mode, setMode] = useState<"edit" | "new" | null>(null); // modal: editar o último registro ou criar um novo
  const [loadErr, setLoadErr] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () =>
    api(`/movies/${id}`).then(setM).catch((e) => setLoadErr(e.message || "Erro ao carregar o filme"));

  useEffect(() => {
    setM(null);
    setLoadErr("");
    load();
    if (user) api("/me/lists").then(setLists).catch(() => {});
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [id, user]);

  const needLogin = () => { if (!user) { nav("/login"); return true; } return false; };

  const run = (p: Promise<any>, ok: string, snd?: Sfx) => {
    setBusy(true);
    return p
      .then(() => { notify(ok, "ok", snd); return load(); })
      .catch((e) => notify(e.message || "Algo deu errado", "err"))
      .finally(() => setBusy(false));
  };

  const saveReview = (data: { score: number; review: string; liked: boolean }) =>
    // PUT edita o registro mais recente; POST cria um novo (assistiu de novo)
    api(`/me/movies/${m.id}/rating`, { method: mode === "new" ? "POST" : "PUT", body: data })
      .then(() => { notify(mode === "new" ? "Novo registro adicionado ao diário" : "Registro salvo no diário"); setMode(null); return load(); })
      .catch((e) => notify(e.message || "Não foi possível salvar", "err"));

  if (loadErr) return <div className="empty"><h2>Filme não encontrado</h2><p className="error" role="alert">{loadErr}</p><Link to="/films" className="btn">Voltar ao catálogo</Link></div>;
  if (!m) return (
    <div className="fm" role="status" aria-label="Carregando filme">
      <div className="fm-hero skel" style={{ minHeight: 380 }} />
      <div className="fm-body"><div className="skel" style={{ height: 220, borderRadius: 16 }} /><div className="skel" style={{ height: 260, borderRadius: 16 }} /></div>
    </div>
  );

  const u = m.user || {};
  const released = m.released !== false;
  const estreia = m.release_date ? new Date(m.release_date + "T12:00:00").toLocaleDateString("pt-BR") : "data a confirmar";
  const meta = [m.year, runtimeLabel(m.runtime)].filter(Boolean);
  // O elenco vem do backend (cast); aceita lista de nomes ou de objetos com `name`
  const elenco: string[] = (Array.isArray(m.cast) ? m.cast : [])
    .map((c: any) => (typeof c === "string" ? c : c?.name || ""))
    .filter(Boolean)
    .slice(0, 12);

  return (
    <article className="fm">
      <header className="fm-hero">
        <div className="fm-hero-bg" aria-hidden="true">
          {m.backdrop && <div style={{ backgroundImage: `url(${m.backdrop})` }} />}
        </div>
        <div className="fm-hero-inner">
          <div className="fm-poster">
            {m.poster ? <img src={m.poster} alt={`Pôster de ${m.title}`} /> : <span className="noposter">{m.title}</span>}
          </div>
          <div className="fm-head">
            {m.vote ? <span className="imdb-tag"><span className="imdb-badge">TMDB</span><strong>{Number(m.vote).toFixed(1)}</strong></span> : null}
            <h1>{m.title}</h1>
            {meta.length > 0 && <p className="fm-meta">{meta.map((x, i) => <span key={i}>{x}</span>)}</p>}
            <p className="fm-director">Direção <strong>{m.director || "Desconhecido"}</strong></p>
            {m.genres?.length > 0 && <ul className="chips">{m.genres.map((g: string) => <li key={g} className="chip">{g}</li>)}</ul>}
          </div>
        </div>
      </header>

      <div className="fm-body">
        <div className="fm-main">
          <section className="fm-card">
            <h2>Sinopse</h2>
            <p className="over">{m.overview || "Sinopse indisponível."}</p>
          </section>

          {elenco.length > 0 && (
            <section className="fm-card">
              <h2>Elenco</h2>
              <ul className="chips">{elenco.map((n) => <li key={n} className="chip">{n}</li>)}</ul>
            </section>
          )}

          <section className="fm-card fm-record" aria-labelledby="rec-h">
            <h2 id="rec-h">Seu registro</h2>
            {!user ? (
              <p className="muted"><Link to="/login">Entre</Link> para avaliar e guardar este filme no seu diário.</p>
            ) : u.rating ? (
              <>
                <div className="fm-stars" aria-label={`Sua nota: ${u.rating} de 5`}>{stars(Number(u.rating))}</div>
                {u.review ? <blockquote>{u.review}</blockquote> : <p className="muted">Sem review escrita.</p>}
                <div className="fm-row">
                  <button type="button" className="btn" data-sfx="none" onClick={() => setMode("edit")}>Editar registro</button>
                  <button type="button" className="btn ghost" data-sfx="none" onClick={() => setMode("new")}>Registrar de novo</button>
                  <button type="button" className="btn ghost" data-sfx="none" disabled={busy}
                    onClick={() => confirm({
                      title: "Remover sua avaliação?",
                      text: "Todos os registros deste filme no diário serão apagados. O filme continua marcado como visto.",
                      label: "Remover avaliação",
                      run: () => run(api(`/me/movies/${m.id}/rating`, { method: "DELETE" }), "Avaliação removida", "remove"),
                    })}>Remover avaliação</button>
                </div>
              </>
            ) : !released ? (
              <p className="muted">Este filme ainda não foi lançado (estreia: {estreia}). Você poderá avaliar, marcar como visto e curtir depois do lançamento.</p>
            ) : (
              <div className="fm-empty">
                <p className="muted">Você ainda não avaliou este filme.</p>
                <button type="button" className="btn" data-sfx="none" onClick={() => setMode("edit")}>Registrar este filme</button>
              </div>
            )}
          </section>
        </div>

        <aside className="fm-actions" aria-label="Ações do filme">
          <h2>Ações</h2>
          <Toggle busy={busy} locked={!released} on={!!u.watched} label="Visto" onLabel="Marcado"
            icon={<><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>}
            onClick={() => !needLogin() && run(api(`/me/movies/${m.id}/watched`, { method: u.watched ? "DELETE" : "PUT" }), u.watched ? "Removido dos vistos" : "Marcado como visto", u.watched ? "remove" : "add")} />
          <Toggle busy={busy} locked={!released} on={!!u.liked} label="Curtir" onLabel="Curtido" cls="ico-like"
            icon={<path d="M12 20s-7-4.4-9.2-9A5 5 0 0 1 12 6a5 5 0 0 1 9.2 5C19 15.6 12 20 12 20z" />}
            onClick={() => !needLogin() && run(api(`/me/movies/${m.id}/like`, { method: u.liked ? "DELETE" : "PUT" }), u.liked ? "Curtida removida" : "Filme curtido", u.liked ? "remove" : "add")} />
          <Toggle busy={busy} on={!!u.watchlist} label="Watchlist" onLabel="Na lista"
            icon={<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>}
            onClick={() => !needLogin() && run(api(`/me/movies/${m.id}/watchlist`, { method: u.watchlist ? "DELETE" : "PUT" }), u.watchlist ? "Removido da watchlist" : "Adicionado à watchlist", u.watchlist ? "remove" : "add")} />
          {!released && <p className="muted small" role="status">Ainda não lançado (estreia: {estreia}). Só a watchlist está disponível.</p>}
          <button type="button" className="fm-act primary" disabled={!released} onClick={() => !needLogin() && setMode("edit")}>
            <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z" /></svg>
            <span>{u.rating ? "Editar review" : "Avaliar ou revisar"}</span>
          </button>

          {user && lists.length > 0 && (
            <label className="fm-select">Adicionar a uma lista
              <select value="" disabled={busy}
                onChange={(e) => e.target.value && run(api(`/me/lists/${e.target.value}/items`, { method: "POST", body: { movie_id: m.id } }), "Adicionado à lista", "add")}>
                <option value="">Escolher lista...</option>
                {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </label>
          )}
        </aside>
      </div>

      {toastEl}

      {mode && (
        <ReviewModal movie={m} initialLiked={!!u.liked} onClose={() => setMode(null)} onSave={saveReview}
          {...(mode === "new"
            ? { heading: "Assistiu de novo? Novo registro no diário" }
            : { heading: u.rating ? "Editar registro" : "Registrar filme",
                initialScore: u.rating ? Number(u.rating) : 0, initialReview: u.review || "" })} />
      )}
      {confirmEl}
    </article>
  );
}