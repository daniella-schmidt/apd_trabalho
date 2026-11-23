import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api";
import { Row } from "../components/Poster";
export default function Films() {
  const [sp, setSp] = useSearchParams();
  const [res, setRes] = useState<any>(null);
  const [genres, setGenres] = useState<any[]>([]);
  const qs = sp.toString();
  useEffect(() => { api("/movies/genres").then(setGenres); }, []);
  useEffect(() => { api("/movies/?" + qs).then(setRes).catch(() => setRes({ results: [] })); }, [qs]);
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); setSp(n); };
  return (
    <>
      <div className="filters">
        <select value={sp.get("genre") || ""} onChange={(e) => set("genre", e.target.value)} aria-label="Gênero">
          <option value="">Todos os gêneros</option>{genres.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
        <input placeholder="Ano" inputMode="numeric" maxLength={4} value={sp.get("year") || ""} onChange={(e) => set("year", e.target.value)} />
        <select value={sp.get("sort") || "popularity"} onChange={(e) => set("sort", e.target.value)} aria-label="Ordenar">
          <option value="popularity">Popularidade</option><option value="rating">Melhor avaliados</option>
        </select>
      </div>
      {res?.degraded && <p className="notice">TMDB indisponível: resultados do catálogo local.</p>}
      {res ? <Row title={sp.get("q") ? `Resultados para "${sp.get("q")}"` : "Filmes"} items={res.results} /> : <p className="muted">Carregando...</p>}
    </>
  );
}
