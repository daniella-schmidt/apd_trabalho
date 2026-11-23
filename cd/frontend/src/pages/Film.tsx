import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, stars } from "../api";
import { useAuth } from "../auth";
export default function Film() {
  const { id } = useParams();
  const { user } = useAuth();
  const [m, setM] = useState<any>(null);
  const [lists, setLists] = useState<any[]>([]);
  const [score, setScore] = useState("");
  const [review, setReview] = useState("");
  const [msg, setMsg] = useState("");
  const load = () => api(`/movies/${id}`).then((d) => { setM(d); setScore(d.user?.rating ? String(d.user.rating) : ""); setReview(d.user?.review || ""); }).catch((e) => setMsg(e.message));
  useEffect(() => { load(); if (user) api("/me/lists").then(setLists); }, [id, user]);
  const run = (p: Promise<any>, ok: string) => p.then(() => { setMsg(ok); load(); }).catch((e) => setMsg(e.message));
  if (!m) return <p className={msg ? "error" : "muted"}>{msg || "Carregando..."}</p>;
  return (
    <>
      {m.backdrop && <div className="backdrop" style={{ backgroundImage: `url(${m.backdrop})` }} />}
      <div className="film">
        <div className="poster big">{m.poster ? <img src={m.poster} alt={m.title} /> : <span className="noposter">{m.title}</span>}</div>
        <div>
          <h1 className="title">{m.title} <small>{m.year}</small></h1>
          <p className="muted">{m.director && <>Direção de <b>{m.director}</b></>} {m.runtime ? `  ${m.runtime} min` : ""}</p>
          <p className="over">{m.overview || "Sinopse indisponível (conecte o TMDB para carregar os detalhes)."}</p>
          <p className="muted">{m.genres.join(", ")} {m.vote ? `  Nota TMDB ${m.vote}` : ""}</p>
        </div>
        <aside className="actions">
          {user ? <>
            <label>Sua nota <select value={score} onChange={(e) => setScore(e.target.value)}>
              <option value="">Sem nota</option>{[0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map((n) => <option key={n} value={n}>{stars(n)} ({n})</option>)}
            </select></label>
            <textarea placeholder="Escreva uma resenha..." value={review} onChange={(e) => setReview(e.target.value)} maxLength={2000} />
            <button className="btn" disabled={!score} onClick={() => run(api(`/me/movies/${m.id}/rating`, { method: "PUT", body: { score: Number(score), review } }), "Filme marcado como assistido")}>Salvar como assistido</button>
            {m.user?.rating && <button className="btn ghost" onClick={() => run(api(`/me/movies/${m.id}/rating`, { method: "DELETE" }), "Avaliação removida")}>Remover avaliação</button>}
            <button className="btn ghost" onClick={() => run(api(`/me/movies/${m.id}/watchlist`, { method: m.user?.watchlist ? "DELETE" : "PUT" }), m.user?.watchlist ? "Removido da watchlist" : "Adicionado à watchlist")}>{m.user?.watchlist ? "Remover da watchlist" : "Adicionar à watchlist"}</button>
            {lists.length > 0 && <select value="" onChange={(e) => e.target.value && run(api(`/me/lists/${e.target.value}/items`, { method: "POST", body: { movie_id: m.id } }), "Adicionado à lista")}>
              <option value="">Adicionar a uma lista...</option>{lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>}
            {msg && <p className="muted">{msg}</p>}
          </> : <p className="muted"><Link to="/login">Entre</Link> para avaliar e organizar filmes.</p>}
        </aside>
      </div>
      {m.cast.length > 0 && <section className="block"><h2 className="sec">Elenco</h2>
        <div className="cast">{m.cast.map((c: any) => <span key={c.name} title={c.character}>{c.name}</span>)}</div></section>}
    </>
  );
}
