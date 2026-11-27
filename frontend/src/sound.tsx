/* Identidade sonora do Cinelog (destino: src/sound.ts).
   - Sons sintetizados com Web Audio API: nenhum arquivo de áudio, nenhum download.
   - Desligado por padrão (opt-in). A preferência fica em localStorage.
   - O AudioContext só é criado depois de um gesto do usuário (o clique no botão de som).
   - Volume baixo, notas curtas e limitador de frequência para evitar sons repetitivos.
   - Aba em segundo plano: silêncio. */
import { useSyncExternalStore } from "react";

export type Sfx = "click" | "tick" | "add" | "remove" | "confirm" | "open" | "close" | "success" | "error";

type Note = { f: number; t: number; d: number; v?: number; type?: OscillatorType };

const KEY = "cinelog:sound";
const MASTER = 0.06; // ganho de pico: discreto
const MIN_GAP = 70;  // ms entre dois sons do mesmo tipo

const SOUNDS: Record<Sfx, Note[]> = {
  click:   [{ f: 540, t: 0, d: 0.05, v: 0.55, type: "triangle" }],
  tick:    [{ f: 880, t: 0, d: 0.03, v: 0.3 }],
  add:     [{ f: 523.25, t: 0, d: 0.09 }, { f: 783.99, t: 0.07, d: 0.15 }],
  remove:  [{ f: 523.25, t: 0, d: 0.09 }, { f: 392, t: 0.07, d: 0.15 }],
  confirm: [{ f: 659.25, t: 0, d: 0.08 }, { f: 987.77, t: 0.08, d: 0.17 }],
  open:    [{ f: 392, t: 0, d: 0.08, v: 0.7 }, { f: 587.33, t: 0.06, d: 0.12, v: 0.7 }],
  close:   [{ f: 587.33, t: 0, d: 0.07, v: 0.6 }, { f: 392, t: 0.06, d: 0.1, v: 0.6 }],
  success: [{ f: 587.33, t: 0, d: 0.08 }, { f: 739.99, t: 0.07, d: 0.08 }, { f: 880, t: 0.14, d: 0.18 }],
  error:   [{ f: 196, t: 0, d: 0.12, type: "triangle" }, { f: 155.56, t: 0.11, d: 0.2, type: "triangle" }],
};

function readPref(): boolean {
  try { return localStorage.getItem(KEY) === "on"; } catch { return false; }
}

let enabled = readPref();
let ctx: AudioContext | null = null;
const last: Partial<Record<Sfx, number>> = {};
const listeners = new Set<() => void>();

function getCtx(): AudioContext | null {
  try {
    if (!ctx) {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}

function play(kind: Sfx) {
  if (!enabled || (typeof document !== "undefined" && document.hidden)) return;
  const now = Date.now();
  if (now - (last[kind] ?? 0) < MIN_GAP) return;
  last[kind] = now;
  const c = getCtx();
  if (!c) return;
  try {
    for (const n of SOUNDS[kind]) {
      const o = c.createOscillator();
      const g = c.createGain();
      const t0 = c.currentTime + n.t;
      o.type = n.type || "sine";
      o.frequency.value = n.f;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(MASTER * (n.v ?? 1), t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + n.d);
      o.connect(g).connect(c.destination);
      o.start(t0);
      o.stop(t0 + n.d + 0.03);
    }
  } catch { /* som é opcional: nunca deve quebrar a interface */ }
}

/** True se o som `kind` tocou nos últimos `ms` milissegundos. */
const recent = (kind: Sfx, ms: number) => Date.now() - (last[kind] ?? 0) < ms;

/** Som de um toast: erro sempre toca; sucesso é omitido logo após o som de confirmação. */
function feedback(kind: "ok" | "err", sound?: Sfx | false) {
  if (sound === false) return;
  const s: Sfx = sound ?? (kind === "ok" ? "success" : "error");
  if (s !== "error" && recent("confirm", 2500)) return;
  play(s);
}

export const sfx = { play, recent, feedback };

export function setSoundEnabled(on: boolean) {
  enabled = on;
  try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* modo privado */ }
  if (on) { getCtx(); last.confirm = 0; play("confirm"); }
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export function useSound() {
  const on = useSyncExternalStore(subscribe, () => enabled, () => false);
  return { enabled: on, toggle: () => setSoundEnabled(!enabled) };
}

/* Clique em botões importantes: um único listener delegado no document.
   Quem já tem som próprio (abrir diálogo, adicionar/remover) usa data-sfx="none". */
const CLICK = ".btn, .btn-solid, .btn-outline, .cinema-btn-solid, .cinema-btn-ghost, .nav-square, .auth-switch-item, .seg-control button, .adm-nav button, .profile-tabs button";
const TICK = ".rail-card, .top nav a, .tabbar a, .drawer-nav a, .poster, .footer-nav a";

export function installClickSounds() {
  const onClick = (e: MouseEvent) => {
    if (!enabled) return;
    const el = (e.target as Element | null)?.closest?.(`${CLICK}, ${TICK}`);
    if (!el || el.closest('[data-sfx="none"]')) return;
    if ((el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true") return;
    play(el.matches(TICK) ? "tick" : "click");
  };
  document.addEventListener("click", onClick);
  return () => document.removeEventListener("click", onClick);
}