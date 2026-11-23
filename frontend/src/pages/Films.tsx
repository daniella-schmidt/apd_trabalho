import { useEffect, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { api, stars } from "../api";
import { useAuth } from "../auth";
import ReviewModal from "../components/ReviewModal";

export default function Film() {
  const { id } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const [m, setM] = useState<any>(null);
  const [lists, setLists] = useState<any[]>([]);
  const [showReview, setShowReview] = useState(false);
  const [msg, setMsg] = useState("");

  const load = () => api(`/movies/${id}`).then(setM).catch((e) => setMsg(e.message));

  useEffect(() => { load(); if (user) api("/me/lists").then(setLists); }, [id, user]);

  const needLogin = () => { if (!user) { nav("/login"); return true; } return false; };
  const run = (p: Promise<any>, ok: string) => p.then(() => { setMsg(ok); load(); }).catch((e) => setMsg(e.message));

  const toggleWatched = () => {
    if (needLogin()) return;
    // Marcar como visto remove da watchlist no backend
    run(api(`/me/movies/${m.id}/watched`, { method: m.user?.watched ? "DELETE" : "PUT" }),
      m.user?.watched ? "Removido dos vistos" : "Marcado como visto");
  };

  const saveReview = (data: { score: number; review: string; liked: boolean }) =>
    api(`/me/movies/${m.id}/rating`, { method: "PUT", body: data })
      .then(() => { setShowReview(false); setMsg("Salvo!"); load(); })
      .catch((e) => setMsg(e.message));

  if (!m) return <p className={msg ? "error" : "muted"}>{msg || "Carregando..."}</p>;

  return (
    <>
      {m.backdrop && <div className="backdrop" style={{ backgroundImage: `url(${m.backdrop})` }} />}

      <div className="film-layout">
        <div className="poster-col">
          <div className="poster big">{m.poster ? <img src={m.poster} alt={m.title} /> : <span className="noposter">{m.title}</span>}</div>
        </div>

        <div className="main-col">
          <h1 className="title">{m.title} <small>{m.year}</small></h1>
          <p className="muted director">Direção: {m.director || "Desconhecido"}</p>
          <p className="over">{m.overview || "Sinopse indisponível."}</p>
          <p className="muted genres">{m.genres?.join(", ")} {m.vote ? ` • TMDB ${m.vote}` : ""}</p>
        </div>

        <div className="actions-col">
          <div className="action-buttons">
            <button className={`action-btn ${m.user?.watched ? "active" : ""}`} onClick={toggleWatched}>
              <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>
              {m.user?.watched ? "Visto" : "Marcar como visto"}
            </button>

            <button className="action-btn" onClick={() => !needLogin() && setShowReview(true)}>
              <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z" /></svg>
              {m.user?.rating ? "Editar review" : "Avaliar ou revisar"}
            </button>

            <button
              className={`action-btn ${m.user?.liked ? "active" : ""}`}
              onClick={() => !needLogin() && run(api(`/me/movies/${m.id}/like`, { method: m.user?.liked ? "DELETE" : "PUT" }), m.user?.liked ? "Descurtido" : "Curtido")}
            >
              <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-9.2-9A5 5 0 0 1 12 6a5 5 0 0 1 9.2 5C19 15.6 12 20 12 20z" /></svg>
              {m.user?.liked ? "Curtido" : "Curtir"}
            </button>

            <button
              className={`action-btn ${m.user?.watchlist ? "active watch" : ""}`}
              onClick={() => !needLogin() && run(api(`/me/movies/${m.id}/watchlist`, { method: m.user?.watchlist ? "DELETE" : "PUT" }), m.user?.watchlist ? "Removido da watchlist" : "Adicionado à watchlist")}
            >
              <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
              Watchlist
            </button>
          </div>

          <div className="rating-box">
            {user ? (
              <div className="rate-input">
                {m.user?.rating ? (
                  <>
                    <p className="rated-text">Sua nota</p>
                    <div className="feed-stars">{stars(Number(m.user.rating))}</div>
                    {m.user.review && <p className="muted small">"{m.user.review}"</p>}
                    <button className="btn ghost" onClick={() => run(api(`/me/movies/${m.id}/rating`, { method: "DELETE" }), "Avaliação removida")}>Remover avaliação</button>
                  </>
                ) : <p className="muted small">Você ainda não avaliou este filme.</p>}
                {lists.length > 0 && (
                  <select value="" onChange={(e) => e.target.value && run(api(`/me/lists/${e.target.value}/items`, { method: "POST", body: { movie_id: m.id } }), "Adicionado à lista")}>
                    <option value="">Adicionar a uma lista...</option>
                    {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                )}
                {msg && <p className="muted small">{msg}</p>}
              </div>
            ) : <p className="muted signin"><Link to="/login">Entre</Link> para avaliar</p>}
          </div>
        </div>
      </div>

      {showReview && (
        <ReviewModal
          movie={m}
          initialScore={m.user?.rating ? Number(m.user.rating) : 0}
          initialReview={m.user?.review || ""}
          initialLiked={!!m.user?.liked}
          onClose={() => setShowReview(false)}
          onSave={saveReview}
        />
      )}
    </>
  );
}