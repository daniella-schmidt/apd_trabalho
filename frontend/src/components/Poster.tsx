import { Link } from "react-router-dom";
import { stars } from "../api";
export default function Poster({ m, score }: { m: any; score?: number }) {
  return (
    <div className="poster-wrap">
      <Link to={`/film/${m.id}`} className="poster" title={`${m.title} ${m.year || ""}`}>
        {m.poster ? <img src={m.poster} alt={m.title} loading="lazy" /> : <span className="noposter">{m.title}</span>}
      </Link>
      {score ? <div className="rated">{stars(score)}</div> : null}
    </div>
  );
}
export const Row = ({ title, items, more }: { title: string; items: any[]; more?: any }) => (
  <section className="block">
    <h2 className="sec">{title}{more}</h2>
    {items.length ? <div className="grid">{items.map((m) => <Poster key={m.log_id ?? m.id} m={m} score={m.score} />)}</div> : <p className="muted">Nada por aqui ainda.</p>}
  </section>
);
