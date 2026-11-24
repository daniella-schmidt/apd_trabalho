import { FormEvent, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api";
import Poster from "../components/Poster";

export default function Films() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") || "";
  const genre = params.get("genre") || "";
  const year = params.get("year") || "";
  const sort = params.get("sort") || "popularity";

  const [text, setText] = useState(q);
  const [yearText, setYearText] = useState(year);
  const [genres, setGenres] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [degraded, setDegraded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  useEffect(() => { api("/movies/genres").then(setGenres).catch(() => {}); }, []);
  useEffect(() => { setText(q); }, [q]);
  useEffect(() => { setYearText(year); }, [year]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setErr("");
    const qs = new URLSearchParams();
    if (q) qs.set("q", q);
    if (genre) qs.set("genre", genre);
    if (/^\d{4}$/.test(year)) qs.set("year", year);
    qs.set("sort", sort);
    api(`/movies/?${qs}`)
      .then((r) => { if (alive) { setItems(r.results || []); setDegraded(!!r.degraded); } })
      .catch((e) => alive && setErr(e.message || "Erro ao carregar filmes"))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [q, genre, year, sort]);

  const set = (k: string, v: string) => {
    const n = new URLSearchParams(params);
    v ? n.set(k, v) : n.delete(k);
    setParams(n);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const n = new URLSearchParams(params);
    text.trim() ? n.set("q", text.trim()) : n.delete("q");
    /^\d{4}$/.test(yearText) ? n.set("year", yearText) : n.delete("year");
    setParams(n);
  };

  return (
    <section>
      <h1>Filmes</h1>
      <form className="filters" onSubmit={submit} role="search">
        <label>Título<input value={text} onChange={(e) => setText(e.target.value)} placeholder="Pesquisar filme" /></label>
        <label>Gênero
          <select value={genre} onChange={(e) => set("genre", e.target.value)}>
            <option value="">Todos</option>
            {genres.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </label>
        <label>Ano<input inputMode="numeric" maxLength={4} value={yearText} onChange={(e) => setYearText(e.target.value)} placeholder="2024" /></label>
        <label>Ordenar
          <select value={sort} onChange={(e) => set("sort", e.target.value)}>
            <option value="popularity">Popularidade</option>
            <option value="rating">Melhor nota</option>
          </select>
        </label>
        <button className="btn" type="submit">Filtrar</button>
      </form>

      {degraded && <p className="notice" role="status">O TMDB está indisponível. Mostrando apenas os filmes salvos no banco local.</p>}
      {err && <p className="error" role="alert">{err}</p>}

      {loading ? (
        <div className="grid" role="status" aria-label="Carregando">{Array.from({ length: 12 }).map((_, i) => <div key={i} className="poster skel" />)}</div>
      ) : items.length ? (
        <div className="grid">{items.map((m) => <Poster key={m.id} m={m} />)}</div>
      ) : !err ? (
        <div className="empty"><h2>Nenhum filme encontrado</h2><p className="muted">Tente outro título ou remova algum filtro.</p></div>
      ) : null}
    </section>
  );
}