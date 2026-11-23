import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { Row } from "../components/Poster";
export default function Home() {
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState("");
  useEffect(() => { api("/movies/home").then(setD).catch((e) => setErr(e.message)); }, []);
  if (err) return <p className="error">{err}</p>;
  if (!d) return <p className="muted">Carregando...</p>;
  return (
    <>
      <div className="hero"><h1>Registre os filmes que você assistiu. Guarde os que quer ver.</h1>
        <Link className="btn" to="/register">Comece agora</Link></div>
      {d.degraded && <p className="notice">TMDB indisponível: exibindo o catálogo salvo localmente.</p>}
      <Row title="Em alta nesta semana" items={d.trending} />
      <Row title="Populares" items={d.popular} />
      <Row title="Mais bem avaliados" items={d.top_rated} />
      <Row title="Em cartaz" items={d.now_playing} />
    </>
  );
}
