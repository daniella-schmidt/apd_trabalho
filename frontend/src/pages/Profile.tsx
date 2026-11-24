import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api, stars } from "../api";
import { useAuth } from "../auth";
import Poster, { Row } from "../components/Poster";
import { BarChart } from "../components/Charts";

const MAX_FAVS = 4;
const TABS: [string, string][] = [
  ["profile", "Perfil"], ["activity", "Atividade"], ["films", "Filmes"], ["watchlist", "Watchlist"], ["lists", "Listas"],
];

function Avatar({ url, name, small }: { url?: string; name: string; small?: boolean }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  return (
    <div className={`pf-avatar${small ? " sm" : ""}`}>
      {url && !failed ? <img src={url} alt="" onError={() => setFailed(true)} /> : <span aria-hidden="true">{(name || "?").charAt(0).toUpperCase()}</span>}
    </div>
  );
}

const Empty = ({ title, text }: { title: string; text: string }) => (
  <div className="empty"><h2>{title}</h2><p className="muted">{text}</p></div>
);

export default function Profile() {
  const { user, updateUser } = useAuth();
  const [me, setMe] = useState<any>(user);
  const [ratings, setR] = useState<any[]>([]);
  const [watch, setW] = useState<any[]>([]);
  const [favs, setFavs] = useState<any[]>([]);
  const [lists, setLists] = useState<any[]>([]);
  const [tab, setTab] = useState("profile");
  const [loading, setLoading] = useState(true);
  const [formErr, setFormErr] = useState("");
  const [saving, setSaving] = useState(false);

  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(user.username || "");
  const [editBio, setEditBio] = useState(user.bio || "");
  const [editAvatar, setEditAvatar] = useState(user.avatar_url || "");
  const [editFavs, setEditFavs] = useState<any[]>([]);
  const [favQuery, setFavQuery] = useState("");
  const [favResults, setFavResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);

  const [listName, setListName] = useState("");
  const [listDesc, setListDesc] = useState("");
  const [listErr, setListErr] = useState("");

  const loadLists = () => api("/me/lists").then(setLists).catch(() => {});
  const load = () => {
    api("/me").then(setMe).catch(() => {});
    api("/me/ratings").then(setR).catch(() => {}).finally(() => setLoading(false));
    api("/me/watchlist").then(setW).catch(() => {});
    api("/me/favorites").then(setFavs).catch(() => {});
    loadLists();
  };
  useEffect(load, []);

  // Busca de favoritos com debounce
  useEffect(() => {
    const q = favQuery.trim();
    if (q.length < 2) { setFavResults([]); return; }
    setSearching(true);
    const t = setTimeout(() => {
      api("/movies/?q=" + encodeURIComponent(q))
        .then((r) => setFavResults((r.results || []).slice(0, 8)))
        .catch(() => setFavResults([]))
        .finally(() => setSearching(false));
    }, 350);
    return () => clearTimeout(t);
  }, [favQuery]);

  const toggleEdit = () => {
    if (!isEditing) {
      setEditName(me.username || ""); setEditBio(me.bio || ""); setEditAvatar(me.avatar_url || "");
      setEditFavs(favs); setFormErr("");
    }
    setFavQuery(""); setFavResults([]);
    setIsEditing(!isEditing);
  };
  const addFav = (m: any) => {
    if (editFavs.length >= MAX_FAVS || editFavs.some((f) => f.id === m.id)) return;
    setEditFavs([...editFavs, m]);
  };
  const removeFav = (id: number) => setEditFavs(editFavs.filter((f) => f.id !== id));

  const saveProfile = (e: FormEvent) => {
    e.preventDefault();
    setSaving(true); setFormErr("");
    api("/me", { method: "PATCH", body: { username: editName, bio: editBio, avatar_url: editAvatar } })
      .then((res) => {
        setMe((p: any) => ({ ...p, ...res }));
        updateUser(res);
        return api("/me/favorites", { method: "PUT", body: { movie_ids: editFavs.map((f) => f.id) } });
      })
      .then((saved) => { setFavs(saved); setIsEditing(false); api("/me").then(setMe).catch(() => {}); })
      .catch((err) => setFormErr(err.message || "Não foi possível salvar"))
      .finally(() => setSaving(false));
  };

  const createList = (e: FormEvent) => {
    e.preventDefault();
    if (!listName.trim()) return;
    setListErr("");
    api("/me/lists", { method: "POST", body: { name: listName.trim(), description: listDesc.trim() } })
      .then(() => { setListName(""); setListDesc(""); loadLists(); api("/me").then(setMe).catch(() => {}); })
      .catch((err) => setListErr(err.message || "Não foi possível criar a lista"));
  };
  const deleteList = (id: number) =>
    confirm("Excluir esta lista?") && api(`/me/lists/${id}`, { method: "DELETE" }).then(loadLists).catch((e) => alert(e.message));

  const avg = useMemo(() => (ratings.length ? ratings.reduce((a, r) => a + Number(r.score || 0), 0) / ratings.length : 0), [ratings]);
  const histogram = useMemo(
    () => Array.from({ length: 10 }, (_, i) => {
      const s = (i + 1) / 2;
      return { label: String(s), value: ratings.filter((r) => Number(r.score) === s).length };
    }),
    [ratings]
  );
  const dateOf = (iso: string) => new Date(iso);
  const showSide = tab === "profile";

  return (
    <div className="pf">
      <section className="pf-head" aria-label="Resumo do perfil">
        <div className="pf-cover" aria-hidden="true" />
        <div className="pf-head-body">
          <Avatar url={me.avatar_url} name={me.username} />
          <div className="pf-id">
            <h1>{me.username}</h1>
            <p className="muted bio">{me.bio || "Sem bio ainda."}</p>
          </div>
          <button type="button" className="btn ghost pf-edit-btn" onClick={toggleEdit} aria-expanded={isEditing} aria-controls="pf-edit">
            {isEditing ? "Cancelar" : "Editar perfil"}
          </button>
        </div>
        <div className="pf-stats">
          <div><b>{me.counts?.films ?? ratings.length}</b><span>Filmes</span></div>
          <div><b>{me.counts?.watchlist ?? watch.length}</b><span>Watchlist</span></div>
          <div><b>{me.counts?.lists ?? lists.length}</b><span>Listas</span></div>
          <div><b>{ratings.length ? avg.toFixed(1) : "—"}</b><span>Nota média</span></div>
        </div>
      </section>

      {isEditing && (
        <form id="pf-edit" className="edit-profile-form" onSubmit={saveProfile}>
          <h2>Editar perfil</h2>
          <div className="form-row">
            <Avatar url={editAvatar} name={editName} small />
            <label className="grow">URL do avatar
              <input type="url" placeholder="https://..." value={editAvatar} onChange={(e) => setEditAvatar(e.target.value)} />
            </label>
          </div>
          <label>Usuário<input value={editName} onChange={(e) => setEditName(e.target.value)} required /></label>
          <label>Bio<textarea value={editBio} onChange={(e) => setEditBio(e.target.value)} maxLength={300} /></label>

          <div className="fav-picker">
            <label htmlFor="fav-search">Filmes favoritos ({editFavs.length}/{MAX_FAVS})</label>
            <div className="fav-selected">
              {editFavs.map((f) => (
                <div key={f.id} className="fav-chip" title={f.title}>
                  {f.poster ? <img src={f.poster} alt={f.title} /> : <span>{f.title}</span>}
                  <button type="button" onClick={() => removeFav(f.id)} aria-label={`Remover ${f.title}`}>×</button>
                </div>
              ))}
              {editFavs.length === 0 && <p className="muted small">Pesquise abaixo para escolher até {MAX_FAVS} filmes.</p>}
            </div>
            <input id="fav-search" placeholder="Pesquisar filme..." value={favQuery}
              onChange={(e) => setFavQuery(e.target.value)} disabled={editFavs.length >= MAX_FAVS} />
            {searching && <p className="muted small" role="status">Buscando...</p>}
            {favResults.length > 0 && (
              <ul className="fav-results">
                {favResults.map((r) => {
                  const picked = editFavs.some((f) => f.id === r.id);
                  return (
                    <li key={r.id}>
                      <button type="button" disabled={picked} onClick={() => addFav(r)}>
                        {r.poster ? <img src={r.poster} alt="" /> : <span className="noposter" />}
                        <span>{r.title} <small className="muted">{r.year}</small></span>
                        <em>{picked ? "Adicionado" : "Adicionar"}</em>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {formErr && <p className="error" role="alert">{formErr}</p>}
          <div className="fm-row">
            <button type="submit" className="btn" disabled={saving}>{saving ? "Salvando..." : "Salvar alterações"}</button>
            <button type="button" className="btn ghost" onClick={toggleEdit}>Cancelar</button>
          </div>
        </form>
      )}

      <div className="profile-tabs" role="tablist" aria-label="Seções do perfil">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? "active" : ""} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>

      <div className={`pf-layout${showSide ? "" : " single"}`}>
        <div className="pf-main" role="tabpanel">
          {tab === "profile" && (
            <>
              <section className="block">
                <h2 className="sec">Favoritos</h2>
                <div className="fav-slots">
                  {Array.from({ length: MAX_FAVS }).map((_, i) => {
                    const f = favs[i];
                    return f ? (
                      <Link key={f.id} to={`/film/${f.id}`} className="fav-slot" title={f.title} aria-label={f.title}>
                        {f.poster ? <img src={f.poster} alt="" loading="lazy" /> : <span className="noposter">{f.title}</span>}
                      </Link>
                    ) : (
                      <button key={`e${i}`} type="button" className="fav-slot empty" onClick={() => !isEditing && toggleEdit()}>
                        {i === 0 && favs.length === 0 ? "Escolha seus 4 filmes favoritos" : "Vazio"}
                      </button>
                    );
                  })}
                </div>
              </section>
              {loading ? <div className="grid">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="poster skel" />)}</div>
                : <Row title="Atividade recente" items={ratings.slice(0, 12)} />}
            </>
          )}

          {tab === "activity" && (
            ratings.length === 0 ? <Empty title="Nenhuma atividade ainda" text="Avalie um filme para ele aparecer aqui." /> : (
              <ol className="timeline">
                {ratings.map((r) => (
                  <li key={r.log_id} className="tl-item">
                    <time className="feed-time" dateTime={r.watched_at}>
                      <span className="time">{dateOf(r.watched_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>
                      <span className="date">{dateOf(r.watched_at).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })}</span>
                    </time>
                    <div className="tl-body">
                      {r.poster && <img src={r.poster} alt="" className="feed-poster" />}
                      <div>
                        <p className="feed-user">{me.username} assistiu <Link to={`/film/${r.id}`} className="feed-movie">{r.title}</Link></p>
                        <div className="feed-stars" aria-label={`Nota ${r.score} de 5`}>{stars(r.score)}</div>
                        {r.review && <p className="tl-review">{r.review}</p>}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            )
          )}

          {tab === "films" && (ratings.length ? <Row title="Todos os filmes" items={ratings} /> : <Empty title="Nenhum filme registrado" text="Os filmes que você avaliar aparecem aqui." />)}
          {tab === "watchlist" && (watch.length ? <Row title="Watchlist" items={watch} /> : <Empty title="Watchlist vazia" text="Guarde aqui os filmes que você quer ver." />)}

          {tab === "lists" && (
            <>
              <form className="list-form" onSubmit={createList}>
                <label>Nome da lista<input value={listName} onChange={(e) => setListName(e.target.value)} maxLength={80} required placeholder="Ex.: Clássicos para rever" /></label>
                <label>Descrição<input value={listDesc} onChange={(e) => setListDesc(e.target.value)} maxLength={200} placeholder="Opcional" /></label>
                <button className="btn" type="submit">Criar lista</button>
              </form>
              {listErr && <p className="error" role="alert">{listErr}</p>}
              {lists.length === 0 ? <Empty title="Nenhuma lista ainda" text="Crie uma lista e adicione filmes pela página de cada filme." /> : (
                <div className="lists-grid">
                  {lists.map((l) => (
                    <article key={l.id} className="list-card">
                      <div className="list-thumbs">
                        {Array.from({ length: 4 }).map((_, i) => {
                          const it = l.items?.[i];
                          return it?.poster ? <img key={i} src={it.poster} alt="" loading="lazy" /> : <span key={i} className="thumb-empty" />;
                        })}
                      </div>
                      <h3>{l.name}</h3>
                      {l.description && <p className="muted small">{l.description}</p>}
                      <div className="list-foot">
                        <span className="muted small">{l.items?.length || 0} filmes</span>
                        <button type="button" className="btn ghost sm" onClick={() => deleteList(l.id)} aria-label={`Excluir lista ${l.name}`}>Excluir</button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {showSide && (
          <aside className="pf-side">
            <section className="pf-card">
              <h3>Watchlist <span>{watch.length}</span></h3>
              {watch.length ? <div className="mini-grid">{watch.slice(0, 4).map((m) => <Poster key={m.id} m={m} />)}</div> : <p className="muted small">Nada na watchlist.</p>}
            </section>

            <section className="pf-card">
              <h3>Suas notas <span>{ratings.length}</span></h3>
              {ratings.length ? <BarChart data={histogram} height={150} /> : <p className="muted small">Sem notas ainda.</p>}
            </section>

            <section className="pf-card">
              <h3>Diário recente <span>{ratings.length}</span></h3>
              <ul className="diary-list">
                {ratings.slice(0, 8).map((r) => (
                  <li key={r.log_id} className="diary-entry">
                    <div className="diary-date">{dateOf(r.watched_at).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }).replace(".", "").toUpperCase()}</div>
                    <div className="diary-content">
                      <Link to={`/film/${r.id}`} className="diary-movie-title">{r.title} <span>{r.year}</span></Link>
                      <div className="diary-stars">{stars(r.score)}</div>
                      {r.review && <p className="diary-review">"{r.review}"</p>}
                    </div>
                  </li>
                ))}
                {ratings.length === 0 && <li><span className="muted small">Nenhum registro no diário.</span></li>}
              </ul>
            </section>
          </aside>
        )}
      </div>
    </div>
  );
}