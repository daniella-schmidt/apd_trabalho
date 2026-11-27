import { useSound } from "../sound";

/* Botão de efeitos sonoros (destino: src/components/SoundToggle.tsx).
   Desligado por padrão; a escolha persiste no navegador. */
export default function SoundToggle({ withLabel = false }: { withLabel?: boolean }) {
  const { enabled, toggle } = useSound();
  return (
    <button
      type="button"
      className={`sound-toggle${withLabel ? " with-label" : ""}`}
      data-sfx="none"
      aria-pressed={enabled}
      aria-label="Efeitos sonoros"
      title={enabled ? "Efeitos sonoros ativados" : "Efeitos sonoros desativados"}
      onClick={toggle}
    >
      <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 9v6h4l5 4V5L8 9H4z" />
        {enabled ? (
          <>
            <path d="M16.5 9a4 4 0 0 1 0 6" />
            <path d="M19 6.5a8 8 0 0 1 0 11" />
          </>
        ) : (
          <path d="M17 9.5l5 5M22 9.5l-5 5" />
        )}
      </svg>
      {withLabel && <span>Efeitos sonoros: {enabled ? "ativados" : "desativados"}</span>}
    </button>
  );
}