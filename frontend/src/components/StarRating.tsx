import { useState } from "react";

export default function StarRating({ value, onChange }: { value: number; onChange: (val: number) => void }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div className="star-rating" role="group" aria-label={`Nota: ${value || "sem nota"} de 5`} onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((star) => {
        const fill = shown >= star ? 100 : shown >= star - 0.5 ? 50 : 0;
        return (
          <div key={star} className="star-wrapper">
            <span className="star-bg" aria-hidden="true">★</span>
            <div className="star-fill" aria-hidden="true" style={{ width: `${fill}%` }}>★</div>
            {[star - 0.5, star].map((v, i) => (
              <button key={v} type="button" className={`star-half ${i ? "right" : "left"}`}
                aria-label={`${v} ${v === 1 ? "estrela" : "estrelas"}`} aria-pressed={value === v}
                onClick={() => onChange(v)} onMouseEnter={() => setHover(v)}
                onFocus={() => setHover(v)} onBlur={() => setHover(0)} />
            ))}
          </div>
        );
      })}
    </div>
  );
}