import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/* Feedback sem alert()/confirm() nativos: diálogo de confirmação e toast,
   com o mesmo visual do modal de review e dos toasts da página do filme.
   Renderizados no <body> (portal): o main.wrap tem animação com transform, que
   faria o position: fixed se posicionar em relação ao <main> e não à tela. */

type Ask = { title: string; text?: string; label?: string; run: () => Promise<any> | void };

function ConfirmDialog({ ask, onClose }: { ask: Ask; onClose: () => void }) {
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const confirm = async () => {
    setBusy(true);
    try { await ask.run(); } finally { setBusy(false); onClose(); }
  };

  return createPortal(
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal modal-sm" role="alertdialog" aria-modal="true" aria-labelledby="confirm-t">
        <h2 id="confirm-t">{ask.title}</h2>
        {ask.text && <p className="muted">{ask.text}</p>}
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>Cancelar</button>
          <button type="button" className="btn" onClick={confirm} disabled={busy} autoFocus>
            {busy ? "Aguarde..." : ask.label || "Confirmar"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/** confirm({ title, text, label, run }) abre o diálogo; run só executa se o usuário confirmar. */
export function useConfirm() {
  const [ask, setAsk] = useState<Ask | null>(null);
  const close = useCallback(() => setAsk(null), []);
  return { confirm: setAsk, confirmEl: ask && <ConfirmDialog ask={ask} onClose={close} /> };
}

type Toast = { text: string; kind: "ok" | "err" } | null;

/** notify("texto", "ok" | "err") mostra um aviso temporário no rodapé da tela. */
export function useToast() {
  const [toast, setToast] = useState<Toast>(null);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const notify = useCallback((text: string, kind: "ok" | "err" = "ok") => {
    setToast({ text, kind });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), 3500);
  }, []);

  const toastEl = createPortal(
    <div className="toast-region" aria-live="polite">
      {toast && <div className={`toast ${toast.kind}`}>{toast.text}</div>}
    </div>,
    document.body
  );
  return { notify, toastEl };
}
