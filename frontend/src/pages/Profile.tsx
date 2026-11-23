import { useEffect, useState } from "react";
import { api, stars } from "../api";
import { useAuth } from "../auth";
import { Row } from "../components/Poster";
import { Link } from "react-router-dom";

const DEFAULT_AVATAR = "https://a.ltrbxd.com/resized/avatar/twitter/5/9/1/8/1/6/shard/http___pbs.twimg.com_profile_images_1225867661633245185_9MpZw9lJ_400x400.jpg";

export default function Profile() {
  const { user, updateUser } = useAuth();
  const [me, setMe] = useState<any>(user);
  const [ratings, setR] = useState<any[]>([]);
  const [watch, setW] = useState<any[]>([]);
  
  // NOVO: Controle da aba ativa
  const [activeTab, setActiveTab] = useState("profile");
  
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(user.username || "");
  const [editBio, setEditBio] = useState(user.bio || "");
  const [editAvatar, setEditAvatar] = useState(user.avatar_url || "");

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
  };
  
  useEffect(load, [isEditing]);

  const handleSaveProfile = (e: any) => {
    e.preventDefault();
    api("/me", { method: "PATCH", body: { username: editName, bio: editBio, avatar_url: editAvatar } })
      .then((res) => {
        setMe(res);
        updateUser(res);
        setIsEditing(false);
      })
      .catch((err) => alert(err.message));
  };

  // Função para formatar data e hora (ex: "23 de nov, 14:30")
  const formatDateTime = (isoString: string) => {
    return new Date(isoString).toLocaleString('pt-BR', { 
      day: '2-digit', month: 'short', year: 'numeric', 
      hour: '2-digit', minute: '2-digit' 
    });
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
             <button className="edit-btn" onClick={() => setIsEditing(!isEditing)}>
               {isEditing ? "Cancel" : "Edit Profile"}
             </button>
           </h1>
           <p className="muted" style={{margin: '4px 0'}}>{me.bio || "Sem bio ainda."}</p>
        </div>
        
        <div className="profile-stats">
           <div><b>{me.counts?.films ?? ratings.length}</b><span>FILMS</span></div>
           <div><b>{me.counts?.watchlist ?? watch.length}</b><span>WATCHLIST</span></div>
        </div>
      </section>

      {isEditing && (
        <form className="edit-profile-form" onSubmit={handleSaveProfile}>
          <div className="form-row">
             <img src={editAvatar || DEFAULT_AVATAR} alt="Preview" className="avatar-preview" />
             <div style={{flex: 1}}>
                <label>Avatar URL</label>
                <input type="url" placeholder="https://..." value={editAvatar} onChange={e => setEditAvatar(e.target.value)} />
             </div>
          </div>
          <label>Username <input value={editName} onChange={e => setEditName(e.target.value)} required /></label>
          <label>Bio <textarea value={editBio} onChange={e => setEditBio(e.target.value)} maxLength={300} /></label>
          <button type="submit" className="btn">Save Changes</button>
        </form>
      )}

      {/* ABAS CLICÁVEIS */}
      <nav className="profile-tabs">
        <a href="#" className={activeTab === "profile" ? "active" : ""} onClick={(e) => { e.preventDefault(); setActiveTab("profile"); }}>Perfil</a>
        <a href="#" className={activeTab === "activity" ? "active" : ""} onClick={(e) => { e.preventDefault(); setActiveTab("activity"); }}>Atividade</a>
        <a href="#" className={activeTab === "films" ? "active" : ""} onClick={(e) => { e.preventDefault(); setActiveTab("films"); }}>Filmes</a>
        <a href="#" className={activeTab === "watchlist" ? "active" : ""} onClick={(e) => { e.preventDefault(); setActiveTab("watchlist"); }}>Watchlist</a>
      </nav>

      <div className="profile-layout">
        <div className="main-col">
          {/* CONTEÚDO DA ABA PERFIL */}
          {activeTab === "profile" && (
            <>
              <Row title="RECENT ACTIVITY" items={ratings} />
            </>
          )}

          {/* CONTEÚDO DA ABA ATIVIDADE (FEED COM HORÁRIO) */}
          {activeTab === "activity" && (
            <div className="activity-feed">
              <h2 className="sec">ACTIVITY FEED</h2>
              {ratings.length === 0 && <p className="muted">Nenhuma atividade registrada.</p>}
              
              {ratings.map((r) => (
                <div key={r.id} className="feed-item">
                  <div className="feed-time">
                    <span className="time">{new Date(r.watched_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
                    <span className="date">{new Date(r.watched_at).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}</span>
                  </div>
                  
                  <div className="feed-content">
                    <div className="feed-header">
                      <img src={r.poster} alt={r.title} className="feed-poster" />
                      <div className="feed-info">
                        <span className="feed-user">{me.username} watched <Link to={`/film/${r.id}`} className="feed-movie">{r.title}</Link></span>
                        <div className="feed-stars">{stars(r.score)}</div>
                      </div>
                    </div>
                    {r.review && (
                      <div className="feed-review">
                        <p>"{r.review}"</p>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* OUTRAS ABAS (Básico por enquanto) */}
          {activeTab === "films" && <Row title="ALL FILMS" items={ratings} />}
          {activeTab === "watchlist" && <Row title="WATCHLIST" items={watch} />}
        </div>
        
        <div className="sidebar">
          <div className="side-sec">
            <h3 className="sec-head">WATCHLIST <span>{watch.length}</span></h3>
            <Row title="" items={watch.slice(0, 4)} />
          </div>

          <div className="side-sec diary-sec">
             <h3 className="sec-head">RECENT DIARY <span>{ratings.length}</span></h3>
             <ul className="diary-list">
                {ratings.slice(0, 8).map((r) => (
                  <li key={r.id} className="diary-entry">
                    <div className="diary-date">
                      {new Date(r.watched_at).toLocaleString('pt-BR', { month: 'short', day: 'numeric' }).replace('.', '').toUpperCase()}
                    </div>
                    <div className="diary-content">
                      <Link to={`/film/${r.id}`} className="diary-movie-title">{r.title} <span>{r.year}</span></Link>
                      <div className="diary-stars">{stars(r.score)}</div>
                      {r.review && <p className="diary-review">"{r.review}"</p>}
                    </div>
                  </li>
                ))}
                {ratings.length === 0 && <li><span className="muted" style={{fontSize: '13px'}}>Nenhum registro no diário.</span></li>}
             </ul>
          </div>
        </div>
      </div>
    </>
  );
}