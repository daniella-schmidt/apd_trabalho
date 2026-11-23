import { useState } from "react";
import { Link, NavLink, Route, Routes, useNavigate, Navigate } from "react-router-dom";
import { useAuth } from "./auth";
import Home from "./pages/Home";
import Films from "./pages/Films";
import Film from "./pages/Film";
import Auth from "./pages/Auth";
import Profile from "./pages/Profile";
import Admin from "./pages/Admin";

export default function App() {
  const { user, ready, logout } = useAuth();
  const [q, setQ] = useState("");
  const nav = useNavigate();
  if (!ready) return null;
  return (
    <Routes>
      <Route path="/admin/*" element={user?.role === "admin" ? <Admin /> : <Navigate to="/" />} />
      <Route path="*" element={
        <>
          <header className="top"><div className="wrap bar">
            <Link to="/" className="logo"><i className="d o" /><i className="d g" /><i className="d b" /><b>Cinelog</b></Link>
            <nav>
              {user ? <><NavLink to="/me">{user.username}</NavLink><a href="#" onClick={(e) => { e.preventDefault(); logout(); nav("/"); }}>Sair</a></>
                : <><NavLink to="/login">Entrar</NavLink><NavLink to="/register">Criar conta</NavLink></>}
              <NavLink to="/films">Filmes</NavLink>
              {user?.role === "admin" && <NavLink to="/admin">Admin</NavLink>}
            </nav>
            <form className="search" onSubmit={(e) => { e.preventDefault(); nav(`/films?q=${encodeURIComponent(q)}`); }}>
              <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Pesquisar filmes" />
            </form>
          </div></header>
          <main className="wrap">
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/films" element={<Films />} />
              <Route path="/film/:id" element={<Film />} />
              <Route path="/login" element={<Auth mode="login" />} />
              <Route path="/register" element={<Auth mode="register" />} />
              <Route path="/me" element={user ? <Profile /> : <Navigate to="/login" />} />
            </Routes>
          </main>
          <footer className="wrap foot">
            Este produto usa a API do TMDB, mas não é endossado nem certificado pelo TMDB. Dados e imagens de filmes: The Movie Database (themoviedb.org). Projeto acadêmico, sem vínculo com o Letterboxd.
          </footer>
        </>
      } />
    </Routes>
  );
}
