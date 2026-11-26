import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import StarRating from "./StarRating";


type Props = {
  movie: any;
  initialScore?: number;
  initialReview?: string;
  initialLiked?: boolean;
  heading?: string;
  onClose: () => void;
  onSave: (data: { score: number; review: string; liked: boolean }) => Promise<any> | void;
};

export default function ReviewModal({ movie, initialScore = 0, initialReview = "", initialLiked = false, heading = "Registrar filme", onClose, onSave }: Props) {
  const [score, setScore] = useState(initialScore);
  const [review, setReview] = useState(initialReview);
  const [liked, setLiked] = useState(initialLiked);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [onClose]);

  const save = async () => {
    setSaving(true);
    try { await onSave({ score, review, liked }); } finally { setSaving(false); }
  };

  // Portal no <body>: o transform da animação do <main> quebraria o position: fixed
  return createPortal(
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={`Review de ${movie.title}`}>
        <button className="modal-close" onClick={onClose} aria-label="Fechar">×</button>
        <div className="modal-body">
          {movie.poster && <img className="modal-poster" src={movie.poster} alt={movie.title} />}
          <div className="modal-form">
            <p className="muted small">{heading}</p>
            <h2>{movie.title} <small>{movie.year}</small></h2>
            <textarea placeholder="Escreva sua review..." value={review} maxLength={2000}
              onChange={(e) => setReview(e.target.value)} autoFocus />
            <div className="modal-row">
              <div>
                <span className="muted small">Nota</span>
                <StarRating value={score} onChange={setScore} />
              </div>
              <button type="button" className={`action-btn ${liked ? "active" : ""}`} onClick={() => setLiked(!liked)}>
                <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-9.2-9A5 5 0 0 1 12 6a5 5 0 0 1 9.2 5C19 15.6 12 20 12 20z" /></svg>
                {liked ? "Curtido" : "Curtir"}
              </button>
            </div>
            <div className="modal-actions">
              <button className="btn ghost" onClick={onClose}>Cancelar</button>
              <button className="btn" disabled={score === 0 || saving} onClick={save}>
                {saving ? "Salvando..." : "Salvar"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}