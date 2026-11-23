import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth";
import StarRating from "../components/StarRating";

export default function Film() {
  const { id } = useParams();
  const { user } = useAuth();
  const [m, setM] = useState<any>(null);
  const [lists, setLists] = useState<any[]>([]);
  const [score, setScore] = useState<number>(0);
  const [review, setReview] = useState("");
  const [msg, setMsg] = useState("");
  
  const load = () => api(`/movies/${id}`).then((d) => { 
    setM(d); 
    setScore(d.user?.rating ? Number(d.user.rating) : 0); 
    setReview(d.user?.review || ""); 
  }).catch((e) => setMsg(e.message));
  
  useEffect(() => { load(); if (user) api("/me/lists").then(setLists); }, [id, user]);
  
  const run = (p: Promise<any>, ok: string) => p.then(() => { setMsg(ok); load(); }).catch((e) => setMsg(e.message));
  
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
          <p className="muted" style={{marginBottom: '20px'}}>Directed by <a href="#" style={{color: '#fff'}}>{m.director || "Unknown"}</a></p>
          <p className="over">{m.overview || "Sinopse indisponível."}</p>
          <p className="muted" style={{marginTop: '20px'}}>{m.genres?.join(", ")} {m.vote ? ` • TMDB ${m.vote}` : ""}</p>
        </div>

        <div className="actions-col">
          <div className="action-buttons">
             <button className="action-btn">
                <span style={{fontSize: '20px', lineHeight: 1}}>👁️</span> 
                {m.user?.rating ? 'Reviewed' : 'Review'}
             </button>
             
             {/* BOTÃO LIKE FUNCIONAL */}
             <button 
               className={`action-btn ${m.user?.liked ? 'active' : ''}`} 
               onClick={() => run(api(`/me/movies/${m.id}/like`, { method: m.user?.liked ? "DELETE" : "PUT" }), m.user?.liked ? "Descurtido" : "Curtido")}
             >
                <span style={{fontSize: '20px', lineHeight: 1, color: m.user?.liked ? '#ff8000' : '#9ab'}}>♥</span> 
                {m.user?.liked ? 'Liked' : 'Like'}
             </button>
             
             <button className="action-btn" onClick={() => run(api(`/me/movies/${m.id}/watchlist`, { method: m.user?.watchlist ? "DELETE" : "PUT" }), m.user?.watchlist ? "Removido" : "Adicionado")}>
                <span style={{fontSize: '20px', lineHeight: 1, color: m.user?.watchlist ? '#40bcf4' : '#9ab'}}>🕒</span> 
                Watchlist
             </button>
          </div>
          
          <div className="rating-box">
            <p className="rated-text">Rated</p>
            {user ? (
              <div className="rate-input">
                 <StarRating value={score} onChange={setScore} />
                 <textarea placeholder="Add review..." value={review} onChange={(e) => setReview(e.target.value)} maxLength={2000} />
                 <button className="btn" disabled={score === 0} onClick={() => run(api(`/me/movies/${m.id}/rating`, { method: "PUT", body: { score: Number(score), review } }), "Salvo!")}>Save</button>
                 {m.user?.rating && <button className="btn ghost" onClick={() => run(api(`/me/movies/${m.id}/rating`, { method: "DELETE" }), "Removido")}>Remove rating</button>}
                 {lists.length > 0 && <select value="" onChange={(e) => e.target.value && run(api(`/me/lists/${e.target.value}/items`, { method: "POST", body: { movie_id: m.id } }), "Adicionado")}>
                    <option value="">Add to list...</option>{lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                 </select>}
                 {msg && <p className="muted" style={{fontSize: '12px'}}>{msg}</p>}
              </div>
            ) : <p className="muted" style={{fontSize: '13px', marginTop: '10px'}}><Link to="/login" style={{color: '#fff'}}>Sign in</Link> to rate</p>}
          </div>
        </div>
      </div>
    </>
  );
}