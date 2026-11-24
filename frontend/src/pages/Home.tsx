import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";

type Film = {
  id: number;
  title: string;
  year?: string | number;
  poster?: string;
  backdrop?: string;
  overview?: string;
  genres?: string[];
  vote?: number;
  vote_count?: number;
  runtime?: number;
};

const formatRuntime = (mins?: number) => {
  if (!mins) return null;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}min` : `${m}min`;
};

export default function Home() {
  const [showcase, setShowcase] = useState<Film[]>([]);
  const [extra, setExtra] = useState<Record<number, Partial<Film>>>({});
  const [activeIdx, setActiveIdx] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const rail = useRef<HTMLDivElement>(null);

  // Listas da home vêm do backend (a chave do TMDB fica só no servidor)
  useEffect(() => {
    let alive = true;
    api("/movies/home")
      .then((d) => {
        if (!alive) return;
        const hero = (d.trending?.length ? d.trending : d.popular) || [];
        setShowcase(hero.slice(0, 10));
      })
      .catch((e) => alive && setError(e.message || "Erro ao carregar os filmes"))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, []);

  const base = showcase[activeIdx];

  // Completa fundo, sinopse, gêneros e duração do filme ativo
  useEffect(() => {
    if (!base || extra[base.id]) return;
    let alive = true;
    api(`/movies/${base.id}`)
      .then((d) => alive && setExtra((p) => ({ ...p, [base.id]: d })))
      .catch(() => alive && setExtra((p) => ({ ...p, [base.id]: {} })));
    return () => { alive = false; };
  }, [base?.id]);

  const current: Film | undefined = base ? { ...base, ...(extra[base.id] || {}) } : undefined;
  const bg = current?.backdrop || current?.poster;

  const go = (i: number) => { setExpanded(false); setActiveIdx(i); };
  const prev = () => go(activeIdx > 0 ? activeIdx - 1 : Math.max(0, showcase.length - 1));
  const next = () => go(activeIdx < showcase.length - 1 ? activeIdx + 1 : 0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowLeft") prev();
      if (e.key === "ArrowRight") next();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Mantém o pôster ativo visível na fileira
  useEffect(() => {
    const el = rail.current?.children[activeIdx] as HTMLElement | undefined;
    el?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [activeIdx]);

  return (
    <div className="home-page">
      <section className="cinema-hero" aria-label="Destaques da semana">
        {bg && <div className="cinema-backdrop" style={{ backgroundImage: `url(${bg})` }} aria-hidden="true" />}
        <div className="cinema-scrim" aria-hidden="true" />

        <div className="wrap cinema-inner">
          {loading ? (
            <div className="cinema-skeleton" role="status" aria-label="Carregando">
              <div className="skel skel-title" /><div className="skel skel-meta" /><div className="skel skel-text" />
            </div>
          ) : current ? (
            <div className="cinema-info" key={current.id}>
              <h1 className="cinema-title">{current.title}</h1>

              <div className="cinema-meta">
                {current.vote ? (
                  <span className="imdb-tag">
                    <span className="imdb-badge">TMDB</span>
                    <strong>{Number(current.vote).toFixed(1)}</strong>
                    {current.vote_count ? <span className="meta-sub">({current.vote_count})</span> : null}
                  </span>
                ) : (
                  <span className="imdb-tag"><span className="imdb-badge">DESTAQUE</span></span>
                )}
                {current.year && <><span className="meta-dot" aria-hidden="true">•</span><span>{current.year}</span></>}
                {formatRuntime(current.runtime) && <><span className="meta-sep" aria-hidden="true">|</span><span>{formatRuntime(current.runtime)}</span></>}
                {current.genres && current.genres.length > 0 && <><span className="meta-sep" aria-hidden="true">|</span><span>{current.genres.slice(0, 2).join(", ")}</span></>}
              </div>

              <p className={`cinema-overview ${expanded ? "is-expanded" : ""}`}>
                {current.overview || "Sinopse indisponível. Abra a página do filme para avaliar e registrar no diário."}
                {current.overview && current.overview.length > 170 && (
                  <button type="button" className="see-more-btn" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}>
                    {expanded ? "Ver menos" : "Ver mais"}
                  </button>
                )}
              </p>

              <div className="cinema-actions">
                <Link to={`/film/${current.id}`} className="cinema-btn-solid">
                  <svg className="ico-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
                  Avaliar agora
                </Link>
              </div>
            </div>
          ) : (
            <div className="cinema-info">
              <h1 className="cinema-title">Seu diário de cinema</h1>
              <p className="cinema-overview">{error || "Nenhum filme disponível no momento. Verifique o TMDB_API_KEY e o SEED do backend."}</p>
              <div className="cinema-actions"><Link to="/films" className="cinema-btn-solid">Explorar catálogo</Link></div>
            </div>
          )}

          {showcase.length > 0 && (
            <div className="cinema-dock">
              <div className="carousel-nav" role="group" aria-label="Controles do carrossel">
                <button type="button" className="nav-square" onClick={prev} aria-label="Filme anterior">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
                </button>
                <button type="button" className="nav-square" onClick={next} aria-label="Próximo filme">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18l6-6-6-6" /></svg>
                </button>
              </div>

              <div className="poster-rail" ref={rail} role="listbox" aria-label="Filmes em destaque">
                {showcase.map((f, i) => (
                  <button key={f.id} type="button" role="option" aria-selected={i === activeIdx}
                    aria-label={f.title} className={`rail-card ${i === activeIdx ? "is-active" : ""}`} onClick={() => go(i)}>
                    {f.poster ? <img src={f.poster} alt="" loading="lazy" /> : <span className="noposter">{f.title}</span>}
                  </button>
                ))}
                {/* Card final: leva para a aba Filmes */}
                <Link to="/films" className="rail-card rail-more">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
                  <span>Ver mais filmes</span>
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}