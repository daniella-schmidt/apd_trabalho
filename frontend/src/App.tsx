import { useCallback, useEffect, useState } from "react";
import {
  Link,
  NavLink,
  Route,
  Routes,
  useNavigate,
  Navigate,
  useLocation,
} from "react-router-dom";
import { useAuth } from "./auth";
import IdleGuard from "./components/IdleGuard";
import MobileMenu from "./components/MobileMenu";
import SoundToggle from "./components/SoundToggle";
import { installClickSounds } from "./sound";
import Home from "./pages/Home";
import Films from "./pages/Films";
import Film from "./pages/Film";
import Auth from "./pages/Auth";
import Profile from "./pages/Profile";
import Admin from "./pages/Admin";

const Ico = ({ d }: { d: string }) => (
  <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} />
  </svg>
);

const I = {
  home: "M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  film: "M4 5h16v14H4zM8 5v14M16 5v14M4 12h16",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35",
  menu: "M4 7h16M4 12h16M4 17h16",
};

export default function App() {
  const { user, ready, logout } = useAuth();
  const [q, setQ] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const nav = useNavigate();
  const location = useLocation();
  const isHome = location.pathname === "/";
  const closeMenu = useCallback(() => setMenuOpen(false), []);

  // Cabeçalho ganha corpo ao rolar (na Home, depois de sair do topo da vitrine)
  useEffect(() => {
    const limit = isHome ? 120 : 8;
    const on = () => setScrolled(window.scrollY > limit);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, [isHome]);

  // Nova página: volta ao topo e fecha o menu móvel
  useEffect(() => {
    setMenuOpen(false);
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [location.pathname]);

  // Sons de clique (só tocam se o usuário ligou os efeitos sonoros)
  useEffect(() => installClickSounds(), []);

  if (!ready) return null;

  const doLogout = () => {
    logout();
    nav("/");
  };

  return (
    <>
    <IdleGuard />
    <Routes>
      <Route
        path="/admin/*"
        element={user?.role === "admin" ? <Admin /> : <Navigate to="/" />}
      />
      <Route
        path="*"
        element={
          <div className={`app-shell ${isHome ? "is-home-shell" : ""}`}>
            <a className="skip" href="#main">
              Pular para o conteúdo
            </a>

            <header className={`top ${isHome ? "top-cinema" : ""} ${scrolled ? "is-scrolled" : ""}`}>
              <div className="wrap bar">
                <Link to="/" className="logo" aria-label="Cinelog, página inicial">
                  <span className="logo-pill">CINE</span>
                  <span className="logo-word">LOG</span>
                </Link>

                <nav aria-label="Principal">
                  <NavLink to="/" end>
                    Início
                  </NavLink>
                  <NavLink to="/films">Filmes</NavLink>
                  {user ? (
                    <>
                      {user.role === "admin" && <NavLink to="/admin">Dashboard</NavLink>}
                      <NavLink to="/me">{user.username}</NavLink>

                      <a
                        href="/"
                        onClick={(e) => {
                          e.preventDefault();
                          doLogout();
                        }}
                      >
                        Sair
                      </a>
                    </>
                  ) : (
                    <>
                      <NavLink to="/login">Entrar</NavLink>
                    </>
                  )}
                </nav>

                <form
                  className={`search ${searchOpen ? "is-open" : ""}`}
                  role="search"
                  onSubmit={(e) => {
                    e.preventDefault();
                    nav(`/films?q=${encodeURIComponent(q)}`);
                  }}
                >
                  <span className="search-divider" aria-hidden="true" />
                  <input
                    type="search"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    onFocus={() => setSearchOpen(true)}
                    onBlur={() => setSearchOpen(false)}
                    placeholder="Pesquisar filmes"
                    aria-label="Pesquisar filmes"
                  />
                  <button
                    type="submit"
                    className="search-icon-btn"
                    aria-label="Buscar"
                  >
                    <Ico d={I.search} />
                  </button>
                </form>

                <span className="bar-sound"><SoundToggle /></span>

                <button
                  type="button"
                  className="menu-btn"
                  aria-label="Abrir menu"
                  aria-haspopup="dialog"
                  aria-expanded={menuOpen}
                  aria-controls="mobile-menu"
                  data-sfx="none"
                  onClick={() => setMenuOpen(true)}
                >
                  <Ico d={I.menu} />
                </button>
              </div>
            </header>

            {/* key: cada página nova remonta o <main> e repete a animação de entrada */}
            <main key={location.pathname} className={isHome ? "main-full" : "wrap"} id="main" tabIndex={-1}>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/films" element={<Films />} />
                <Route path="/film/:id" element={<Film />} />
                <Route path="/login" element={<Auth mode="login" />} />
                <Route path="/register" element={<Auth mode="register" />} />
                <Route
                  path="/me"
                  element={user ? <Profile /> : <Navigate to="/login" />}
                />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </main>

            <footer className="footer">
              <div className="wrap footer-content">
                <Link to="/" className="logo footer-logo" aria-label="Cinelog, página inicial">
                  <span className="logo-pill">CINE</span>
                  <span className="logo-word">LOG</span>
                </Link>
                <p>
                  <strong>CINELOG</strong>: Projeto acadêmico desenvolvido para a
                  disciplina de Aplicações Distribuídas.{"\u2003"}
                  UNOESC - Universidade do Oeste de Santa Catarina
                  <span className="footer-separator"> • </span>
                  Campus Videira
                </p>
                <nav className="footer-nav" aria-label="Rodapé">
                  <Link to="/">Início</Link>
                  <Link to="/films">Filmes</Link>
                  <Link to={user ? "/me" : "/login"}>{user ? "Perfil" : "Entrar"}</Link>
                </nav>
              </div>
            </footer>

            <nav className="tabbar" aria-label="Navegação móvel">
              <NavLink to="/" end>
                <Ico d={I.home} />
                Início
              </NavLink>
              <NavLink to="/films">
                <Ico d={I.film} />
                Filmes
              </NavLink>
              <NavLink to={user ? "/me" : "/login"}>
                <Ico d={I.user} />
                {user ? "Perfil" : "Entrar"}
              </NavLink>
            </nav>

            {menuOpen && <MobileMenu user={user} onClose={closeMenu} onLogout={doLogout} />}
          </div>
        }
      />
    </Routes>
    </>
  );
}