import { useEffect, useState } from "react";
import { api, stars } from "../api";
import { useAuth } from "../auth";
import { Row } from "../components/Poster";
import { Link } from "react-router-dom";

const DEFAULT_AVATAR = "https://a.ltrbxd.com/resized/avatar/twitter/5/9/1/8/1/6/shard/http___pbs.twimg.com_profile_images_1225867661633245185_9MpZw9lJ_400x400.jpg";
const MAX_FAVS = 4;

export default function Profile() {
  const { user, updateUser } = useAuth();
  const [me, setMe] = useState<any>(user);
  const [ratings, setR] = useState<any[]>([]);
  const [watch, setW] = useState<any[]>([]);
  const [favs, setFavs] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState("profile");

  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(user.username || "");
  const [editBio, setEditBio] = useState(user.bio || "");
  const [editAvatar, setEditAvatar] = useState(user.avatar_url || "");

  // Favoritos em edição + busca
  const [editFavs, setEditFavs] = useState<any[]>([]);
  const [favQuery, setFavQuery] = useState("");
  const [favResults, setFavResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);

  const load = () => {
    api("/me").then((data) => {
      setMe(data);
      if (!isEditing) {
        setEditName(data.username || "");
        setEditBio(data.bio || "");
        setEditAvatar(data.avatar_url || "");
      }
    });
    api("/me/ratings").then(setR);
    api("/me/watchlist").then(setW);
    api("/me/favorites").then(setFavs);
  };

  useEffect(load, [isEditing]);

  // Busca com debounce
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
    if (!isEditing) setEditFavs(favs);
    setFavQuery("");
    setFavResults([]);
    setIsEditing(!isEditing);
  };

  const addFav = (m: any) => {
    if (editFavs.length >= MAX_FAVS || editFavs.some((f) => f.id === m.id)) return;
    setEditFavs([...editFavs, m]);
  };
  const removeFav = (id: number) => setEditFavs(editFavs.filter((f) => f.id !== id));

  const handleSaveProfile = (e: any) => {
    e.preventDefault();
    api("/me", { method: "PATCH", body: { username: editName, bio: editBio, avatar_url: editAvatar } })
      .then((res) => {
        setMe(res);
        updateUser(res);
        return api("/me/favorites", { method: "PUT", body: { movie_ids: editFavs.map((f) => f.id) } });
      })
      .then((saved) => { setFavs(saved); setIsEditing(false); })
      .catch((err) => alert(err.message));
  };

  return (
    <>
      <section className="profile-header">
        <div className="avatar">
          <img src={me.avatar_url || DEFAULT_AVATAR} alt="avatar" />
        </div>
        <div className="info">
          <h1>
            {me.username}
            <button className="edit-btn" onClick={toggleEdit}>
              {isEditing ? "Cancelar" : "Editar perfil"}
            </button>
          </h1>
          <p className="muted bio">{me.bio || "Sem bio ainda."}</p>
        </div>

        <div className="profile-stats">
          <div><b>{me.counts?.films ?? ratings.length}</b><span>FILMES</span></div>
          <div><b>{me.counts?.watchlist ?? watch.length}</b><span>WATCHLIST</span></div>
        </div>
      </section>

      {isEditing && (
        <form className="edit-profile-form" onSubmit={handleSaveProfile}>
          <div className="form-row">
            <img src={editAvatar || DEFAULT_AVATAR} alt="Prévia" className="avatar-preview" />
            <div className="grow">
              <label>URL do avatar</label>
              <input type="url" placeholder="https://..." value={editAvatar} onChange={(e) => setEditAvatar(e.target.value)} />
            </div>
          </div>
          <label>Usuário <input value={editName} onChange={(e) => setEditName(e.target.value)} required /></label>
          <label>Bio <textarea value={editBio} onChange={(e) => setEditBio(e.target.value)} maxLength={300} /></label>

          <div className="fav-picker">
            <label>Filmes favoritos ({editFavs.length}/{MAX_FAVS})</label>
            <div className="fav-selected">
              {editFavs.map((f) => (
                <div key={f.id} className="fav-chip" title={f.title}>
                  {f.poster ? <img src={f.poster} alt={f.title} /> : <span>{f.title}</span>}
                  <button type="button" onClick={() => removeFav(f.id)} aria-label={`Remover ${f.title}`}>×</button>
                </div>
              ))}
              {editFavs.length === 0 && <p className="muted small">Pesquise abaixo para escolher até {MAX_FAVS} filmes.</p>}
            </div>
            <input
              placeholder="Pesquisar filme..."
              value={favQuery}
              onChange={(e) => setFavQuery(e.target.value)}
              disabled={editFavs.length >= MAX_FAVS}
            />
            {searching && <p className="muted small">Buscando...</p>}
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

          <button type="submit" className="btn">Salvar alterações</button>
        </form>
      )}

      <nav className="profile-tabs">
        {[["profile", "Perfil"], ["activity", "Atividade"], ["films", "Filmes"], ["watchlist", "Watchlist"]].map(([k, label]) => (
          <a key={k} href="#" className={activeTab === k ? "active" : ""} onClick={(e) => { e.preventDefault(); setActiveTab(k); }}>{label}</a>
        ))}
      </nav>

      <div className="profile-layout">
        <div className="main-col">
          {activeTab === "profile" && (
            <>
              <Row title="FILMES FAVORITOS" items={favs} />
              <Row title="ATIVIDADE RECENTE" items={ratings.slice(0, 12)} />
            </>
          )}

          {activeTab === "activity" && (
            <div className="activity-feed">
              <h2 className="sec">ATIVIDADE</h2>
              {ratings.length === 0 && <p className="muted">Nenhuma atividade registrada.</p>}
              {ratings.map((r) => (
                <div key={r.log_id} className="feed-item">
                  <div className="feed-time">
                    <span className="time">{new Date(r.watched_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>
                    <span className="date">{new Date(r.watched_at).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })}</span>
                  </div>
                  <div className="feed-content">
                    <div className="feed-header">
                      <img src={r.poster} alt={r.title} className="feed-poster" />
                      <div className="feed-info">
                        <span className="feed-user">{me.username} assistiu <Link to={`/film/${r.id}`} className="feed-movie">{r.title}</Link></span>
                        <div className="feed-stars">{stars(r.score)}</div>
                      </div>
                    </div>
                    {r.review && <div className="feed-review"><p>"{r.review}"</p></div>}
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === "films" && <Row title="TODOS OS FILMES" items={ratings} />}
          {activeTab === "watchlist" && <Row title="WATCHLIST" items={watch} />}
        </div>

        <div className="sidebar">
          <div className="side-sec">
            <h3 className="sec-head">WATCHLIST <span>{watch.length}</span></h3>
            <Row title="" items={watch.slice(0, 4)} />
          </div>

          <div className="side-sec diary-sec">
            <h3 className="sec-head">DIÁRIO RECENTE <span>{ratings.length}</span></h3>
            <ul className="diary-list">
              {ratings.slice(0, 8).map((r) => (
                <li key={r.log_id} className="diary-entry">
                  <div className="diary-date">
                    {new Date(r.watched_at).toLocaleString("pt-BR", { month: "short", day: "numeric" }).replace(".", "").toUpperCase()}
                  </div>
                  <div className="diary-content">
                    <Link to={`/film/${r.id}`} className="diary-movie-title">{r.title} <span>{r.year}</span></Link>
                    <div className="diary-stars">{stars(r.score)}</div>
                    {r.review && <p className="diary-review">"{r.review}"</p>}
                  </div>
                </li>
              ))}
              {ratings.length === 0 && <li><span className="muted small">Nenhum registro no diário.</span></li>}
            </ul>
          </div>
        </div>
      </div>
    </>
  );
}