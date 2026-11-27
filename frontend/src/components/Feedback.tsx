import { RefObject, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { sfx, Sfx } from "../sound";

/* Feedback sem alert()/confirm() nativos: diálogo de confirmação e toast,
   com o mesmo visual do modal de review e dos toasts da página do filme.
   Renderizados no <body> (portal): o main.wrap tem animação com transform, que
   faria o position: fixed se posicionar em relação ao <main> e não à tela. */

const EXIT_MS = 170;

/** Fecha com animação de saída (a classe is-closing) e só então chama onClose. */
export function useExit(onClose: () => void, ms = EXIT_MS) {
  const [closing, setClosing] = useState(false);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const close = useCallback((silent = false) => {
    if (timer.current) return;
    if (!silent) sfx.play("close");
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) { onClose(); return; }
    setClosing(true);
    timer.current = window.setTimeout(onClose, ms);
  }, [onClose, ms]);

  return { closing, close };
}

const FOCUSABLE = 'a[href],button:not([disabled]),textarea,input,select,[tabindex]:not([tabindex="-1"])';

/** Acessibilidade de diálogo: Esc fecha, Tab fica preso dentro, rolagem do fundo travada, foco volta a quem abriu. */
export function useDialog(ref: RefObject<HTMLElement>, onClose: () => void, locked = false) {
  const lockedRef = useRef(locked);
  const closeRef = useRef(onClose);
  lockedRef.current = locked;
  closeRef.current = onClose;

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sfx.play("open");

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !lockedRef.current) { e.preventDefault(); closeRef.current(); return; }
      const box = ref.current;
      if (e.key !== "Tab" || !box) return;
      const items = Array.from(box.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0], lastEl = items[items.length - 1], active = document.activeElement;
      if (e.shiftKey && (active === first || !box.contains(active))) { e.preventDefault(); lastEl.focus(); }
      else if (!e.shiftKey && (active === lastEl || !box.contains(active))) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      prev?.focus?.();
    };
  }, [ref]);
}

type Ask = { title: string; text?: string; label?: string; run: () => Promise<any> | void };

function ConfirmDialog({ ask, onClose }: { ask: Ask; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const { closing, close } = useExit(onClose);
  useDialog(box, close, busy);

  const confirm = async () => {
    setBusy(true);
    sfx.play("confirm");
    try { await ask.run(); } finally { setBusy(false); close(true); }
  };

  return createPortal(
    <div className={`modal-overlay${closing ? " is-closing" : ""}`} onMouseDown={(e) => e.target === e.currentTarget && !busy && close()}>
      <div ref={box} className="modal modal-sm" role="alertdialog" aria-modal="true" aria-labelledby="confirm-t" aria-describedby={ask.text ? "confirm-d" : undefined}>
        <h2 id="confirm-t">{ask.title}</h2>
        {ask.text && <p id="confirm-d" className="muted">{ask.text}</p>}
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={() => close()} disabled={busy}>Cancelar</button>
          <button type="button" className="btn" data-sfx="none" onClick={confirm} disabled={busy} aria-busy={busy} autoFocus>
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

type Toast = { id: number; text: string; kind: "ok" | "err"; ms: number } | null;

/** notify("texto", "ok" | "err", som?) mostra um aviso temporário. `som`: nome do efeito, ou false para silêncio. */
export function useToast() {
  const [toast, setToast] = useState<Toast>(null);
  const timer = useRef<number>();
  const seq = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const dismiss = useCallback(() => { window.clearTimeout(timer.current); setToast(null); }, []);

  const notify = useCallback((text: string, kind: "ok" | "err" = "ok", sound?: Sfx | false) => {
    const ms = kind === "err" ? 5000 : 3500;
    seq.current += 1;
    setToast({ id: seq.current, text, kind, ms });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), ms);
    sfx.feedback(kind, sound);
  }, []);

  const toastEl = createPortal(
    <div className="toast-region" aria-live="polite">
      {toast && (
        <div key={toast.id} className={`toast ${toast.kind}`}>
          <svg className="toast-ico" viewBox="0 0 24 24" aria-hidden="true">
            {toast.kind === "ok"
              ? <path d="M5 12.5l4.5 4.5L19 7.5" />
              : <><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5M12 16h.01" /></>}
          </svg>
          <span className="toast-text">{toast.kind === "err" && <span className="sr-only">Erro: </span>}{toast.text}</span>
          <button type="button" className="toast-x" data-sfx="none" onClick={dismiss} aria-label="Fechar aviso">×</button>
          <span className="toast-bar" aria-hidden="true" style={{ animationDuration: `${toast.ms}ms` }} />
        </div>
      )}
    </div>,
    document.body
  );
  return { notify, toastEl };
}