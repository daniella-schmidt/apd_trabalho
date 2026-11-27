import { useRef } from "react";
import { NavLink } from "react-router-dom";
import { useDialog, useExit } from "./Feedback";
import SoundToggle from "./SoundToggle";

/* Menu móvel em gaveta (destino: src/components/MobileMenu.tsx).
   Renderizado fora do <header>: o backdrop-filter do cabeçalho prenderia o position: fixed. */

const P = {
  home: "M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  film: "M4 5h16v14H4zM8 5v14M16 5v14M4 12h16",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  chart: "M4 19V9M10 19V5M16 19v-8M22 19H2",
  out: "M9 21H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h4M16 17l5-5-5-5M21 12H9",
  in: "M15 3h4a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1h-4M10 17l5-5-5-5M15 12H3",
  plus: "M12 5v14M5 12h14",
};

const Ico = ({ d }: { d: string }) => (
  <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>
);

export default function MobileMenu({ user, onClose, onLogout }: { user: any; onClose: () => void; onLogout: () => void }) {
  const box = useRef<HTMLElement>(null);
  const { closing, close } = useExit(onClose);
  useDialog(box, close);
  const go = () => close(true);

  return (
    <div className={`drawer-root${closing ? " is-closing" : ""}`}>
      <div className="drawer-scrim" onClick={() => close()} aria-hidden="true" />
      <aside ref={box} id="mobile-menu" className="drawer" role="dialog" aria-modal="true" aria-label="Menu">
        <div className="drawer-head">
          {user ? (
            <div className="drawer-user">
              <span className="drawer-avatar" aria-hidden="true">{(user.username || "?").charAt(0).toUpperCase()}</span>
              <span><small className="muted">Conectado como</small><b>{user.username}</b></span>
            </div>
          ) : (
            <b className="drawer-title">Menu</b>
          )}
          <button type="button" className="drawer-close" data-sfx="none" onClick={() => close()} aria-label="Fechar menu">×</button>
        </div>

        <nav className="drawer-nav" aria-label="Menu móvel">
          <NavLink to="/" end onClick={go}><Ico d={P.home} />Início</NavLink>
          <NavLink to="/films" onClick={go}><Ico d={P.film} />Filmes</NavLink>
          {user ? (
            <>
              <NavLink to="/me" onClick={go}><Ico d={P.user} />Meu perfil</NavLink>
              {user.role === "admin" && <NavLink to="/admin" onClick={go}><Ico d={P.chart} />Dashboard</NavLink>}
            </>
          ) : (
            <>
              <NavLink to="/login" onClick={go}><Ico d={P.in} />Entrar</NavLink>
              <NavLink to="/register" onClick={go}><Ico d={P.plus} />Criar conta</NavLink>
            </>
          )}
        </nav>

        <div className="drawer-foot">
          <SoundToggle withLabel />
          {user && (
            <button type="button" className="btn ghost" onClick={onLogout}>
              <Ico d={P.out} />Sair
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}