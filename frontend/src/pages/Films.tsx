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

  const clearFilters = () => {
    setText("");
    setYearText("");
    setParams(new URLSearchParams({ sort }));
  };

  const hasActiveFilters = q || genre || year || sort !== "popularity";

  return (
    <section className="films-page">
      <div className="films-header">
        <h1>Catálogo de Filmes</h1>
        <p className="muted">Explore nosso acervo, filtre por gênero ou ano e encontre sua próxima sessão.</p>
      </div>

      <form className="filters" onSubmit={submit} role="search">
        <label className="filter-field">
          <span>Título</span>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Pesquisar filme..." />
        </label>
        
        <label className="filter-field">
          <span>Gênero</span>
          <select value={genre} onChange={(e) => set("genre", e.target.value)}>
            <option value="">Todos os gêneros</option>
            {genres.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </label>
        
        <label className="filter-field">
          <span>Ano</span>
          <input inputMode="numeric" maxLength={4} value={yearText} onChange={(e) => setYearText(e.target.value)} placeholder="Ex: 2024" />
        </label>
        
        <label className="filter-field">
          <span>Ordenar por</span>
          <select value={sort} onChange={(e) => set("sort", e.target.value)}>
            <option value="popularity">Popularidade</option>
            <option value="rating">Melhor nota</option>
          </select>
        </label>

        <div className="filter-actions">
          <button className="btn" type="submit">Filtrar</button>
          {hasActiveFilters && (
            <button type="button" className="btn ghost" onClick={clearFilters}>Limpar</button>
          )}
        </div>
      </form>

      {degraded && <p className="notice" role="status">O TMDB está indisponível. Mostrando apenas os filmes salvos no banco local.</p>}
      {err && <p className="error" role="alert">{err}</p>}

      {loading ? (
        <div className="grid" role="status" aria-label="Carregando">
          {Array.from({ length: 12 }).map((_, i) => <div key={i} className="poster skel" />)}
        </div>
      ) : items.length ? (
        <>
          <p className="results-count muted small" role="status">{items.length} {items.length === 1 ? "filme" : "filmes"}</p>
          <div className="grid">{items.map((m, i) => <Poster key={m.id} m={m} index={i} />)}</div>
        </>
      ) : !err ? (
        <div className="empty">
          <svg viewBox="0 0 24 24" className="empty-icon" aria-hidden="true">
            <path d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none"/>
          </svg>
          <h2>Nenhum filme encontrado</h2>
          <p className="muted">Não encontramos resultados para a sua busca atual. Tente remover os filtros.</p>
          <button className="btn ghost" onClick={clearFilters} style={{ marginTop: "var(--s3)" }}>Limpar filtros</button>
        </div>
      ) : null}
    </section>
  );
}