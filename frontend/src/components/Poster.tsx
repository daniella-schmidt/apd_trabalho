import type { CSSProperties, ReactNode } from "react";
import { Link } from "react-router-dom";
import { stars } from "../api";
import Reveal from "./Reveal";

/* `index` escalona a entrada dos cards na grade (atraso máximo limitado). */
export default function Poster({ m, score, index }: { m: any; score?: number; index?: number }) {
  const style = index === undefined ? undefined : ({ "--i": Math.min(index, 14) } as CSSProperties);
  return (
    <div className="poster-wrap" style={style}>
      <Link to={`/film/${m.id}`} className="poster" title={`${m.title} ${m.year || ""}`}>
        {m.poster ? <img src={m.poster} alt={m.title} loading="lazy" decoding="async" /> : <span className="noposter">{m.title}</span>}
        <span className="poster-info" aria-hidden="true">
          <b>{m.title}</b>
          {m.year ? <small>{m.year}</small> : null}
        </span>
      </Link>
      {score ? <div className="rated" aria-label={`Nota ${score} de 5`}>{stars(score)}</div> : null}
    </div>
  );
}

export const Row = ({ title, items, more }: { title: string; items: any[]; more?: any }) => (
  <section className="block">
    <h2 className="sec">{title}{more}</h2>
    {items.length ? <div className="grid">{items.map((m, i) => <Poster key={m.log_id ?? m.id} m={m} score={m.score} index={i} />)}</div> : <p className="muted">Nada por aqui ainda.</p>}
  </section>
);

/** Fileira horizontal com rolagem (usada na Home). */
export const Shelf = ({ title, items, action }: { title: string; items: any[]; action?: ReactNode }) =>
  items.length ? (
    <Reveal as="section" className="block shelf">
      <div className="sec-head">
        <h2 className="sec">{title}</h2>
        {action}
      </div>
      <div className="shelf-track">{items.map((m, i) => <Poster key={m.id} m={m} index={i} />)}</div>
    </Reveal>
  ) : null;