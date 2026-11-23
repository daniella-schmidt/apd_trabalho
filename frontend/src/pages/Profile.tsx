import { useEffect, useState } from "react";
import { api, stars } from "../api";
import { useAuth } from "../auth";
import { Row } from "../components/Poster";
const KIND: any = { rated: "avaliou", watchlisted: "quer ver", list_created: "criou uma lista", list_added: "adicionou a uma lista", joined: "entrou no Cinelog" };
export default function Profile() {
  const { user } = useAuth();
  const [me, setMe] = useState<any>(user);
  const [ratings, setR] = useState<any[]>([]);
  const [watch, setW] = useState<any[]>([]);
  const [lists, setL] = useState<any[]>([]);
  const [acts, setA] = useState<any[]>([]);
  const [bio, setBio] = useState(user.bio || "");
  const [name, setName] = useState("");
  const load = () => {
    api("/me").then(setMe); api("/me/ratings").then(setR); api("/me/watchlist").then(setW);
    api("/me/lists").then(setL); api("/me/activity").then(setA);
  };
  useEffect(load, []);
  return (
    <>
      <section className="head">
        <div><h1 className="title">{me.username}</h1><p className="muted">{me.bio || "Sem bio ainda."}</p></div>
        <div className="stats"><div><b>{me.counts?.films ?? 0}</b><span>Filmes</span></div>
          <div><b>{me.counts?.watchlist ?? 0}</b><span>Watchlist</span></div><div><b>{me.counts?.lists ?? 0}</b><span>Listas</span></div></div>
      </section>
      <form className="inline" onSubmit={(e) => { e.preventDefault(); api("/me", { method: "PATCH", body: { bio } }).then(load); }}>
        <input value={bio} maxLength={300} onChange={(e) => setBio(e.target.value)} placeholder="Sua bio" aria-label="Bio" />
        <button className="btn">Salvar perfil</button>
      </form>
      <Row title="Assistidos" items={ratings} />
      <Row title="Watchlist" items={watch} />
      <section className="block"><h2 className="sec">Listas</h2>
        <form className="inline" onSubmit={(e) => { e.preventDefault(); api("/me/lists", { method: "POST", body: { name } }).then(() => { setName(""); load(); }); }}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome da nova lista" required />
          <button className="btn">Criar lista</button>
        </form>
        {lists.map((l) => <div key={l.id}><h3 className="lt">{l.name} <a href="#" onClick={(e) => { e.preventDefault(); api(`/me/lists/${l.id}`, { method: "DELETE" }).then(load); }}>excluir</a></h3>
          <Row title="" items={l.items} /></div>)}
      </section>
      <section className="block"><h2 className="sec">Atividade recente</h2>
        <ul className="acts">{acts.map((a) => <li key={a.id}>{KIND[a.kind] || a.kind} {a.movie?.title} <span className="muted">{new Date(a.created_at).toLocaleString("pt-BR")}</span></li>)}</ul>
      </section>
    </>
  );
}
