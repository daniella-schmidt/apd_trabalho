import { FormEvent, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth";

interface AuthProps {
  mode: "login" | "register";
}

interface FeaturePoster {
  id: number | string;
  title: string;
  year?: string;
  poster_url?: string;
}

export default function Auth({ mode }: AuthProps) {
  const { login, user } = useAuth();
  const nav = useNavigate();

  const isLogin = mode === "login";

  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [featured, setFeatured] = useState<FeaturePoster | null>(null);

  useEffect(() => {
    setError(null);
    setPassword("");
  }, [mode]);

  useEffect(() => {
    if (user) {
      nav("/me", { replace: true });
    }
  }, [user, nav]);

  useEffect(() => {
    let alive = true;
    api("/movies/home")
      .then((d) => {
        const f = (d.trending?.length ? d.trending : d.popular || [])[0];
        if (alive && f) setFeatured({ id: f.id, title: f.title, year: f.year ? String(f.year) : undefined, poster_url: f.poster });
      })
      .catch(() => {}); // painel segue sem imagem se não houver dados
    return () => { alive = false; };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!password.trim()) {
      setError("Informe sua senha para continuar.");
      return;
    }

    if (isLogin && !username.trim() && !email.trim()) {
      setError("Informe seu usuário ou e-mail.");
      return;
    }

    if (!isLogin && (!username.trim() || !email.trim())) {
      setError("Preencha nome de usuário e e-mail.");
      return;
    }

    setSubmitting(true);
    try {
      if (isLogin) {
        const identifier = username.trim() || email.trim();
        const data = await api("/auth/login", {
          method: "POST",
          body: {
            username: identifier,
            email: identifier.includes("@") ? identifier : undefined,
            password,
          },
        });
        const token = data?.access_token || data?.token;
        const userData = data?.user || data;
        if (!token) throw new Error("Resposta de login inválida.");
        login(token, userData);
        nav("/me", { replace: true });
      } else {
        const data = await api("/auth/register", {
          method: "POST",
          body: { username: username.trim(), email: email.trim(), password },
        });
        const token = data?.access_token || data?.token;
        const userData = data?.user || data;
        if (token) {
          login(token, userData);
          nav("/me", { replace: true });
        } else {
          nav("/login", { replace: true });
        }
      }
    } catch (err: any) {
      setError(
        err?.message ||
          (isLogin
            ? "Não foi possível entrar. Verifique suas credenciais."
            : "Não foi possível criar a conta. Tente novamente.")
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      className="auth-split"
      aria-label={isLogin ? "Entrar no Cinelog" : "Criar conta no Cinelog"}
    >
      {/* COLUNA 1: PAINEL EDITORIAL / IDENTIDADE */}
      <aside className="auth-panel" aria-label="Sobre o Cinelog">
        <div className="auth-panel-content">
          <h2 className="auth-panel-title">
            {isLogin
              ? "Bem-vindo de volta à sua sessão."
              : "Comece hoje o seu arquivo pessoal de cinema."}
          </h2>
          <p className="auth-panel-copy">
            {isLogin
              ? "Acesse suas avaliações, atualize seu diário de sessões e acompanhe os filmes que marcaram sua trajetória."
              : "Registre os filmes que você assiste, atribua notas, monte seus favoritos e guarde suas impressões em um só lugar."}
          </p>

          <ul className="auth-highlights">
            <li>
              <strong>Diário cronológico</strong>
              <span>Organize datas e reimpressões de cada filme assistido.</span>
            </li>
            <li>
              <strong>Notas e críticas</strong>
              <span>Avalie com precisão e mantenha seu histórico organizado.</span>
            </li>
            <li>
              <strong>Lista de favoritos</strong>
              <span>Destaque as obras essenciais no seu perfil.</span>
            </li>
          </ul>
        </div>

        {featured && (
          <div className="auth-showcase-card">
            {featured.poster_url ? (
              <img
                src={featured.poster_url}
                alt={featured.title}
                className="auth-showcase-poster"
              />
            ) : (
              <div className="noposter auth-showcase-poster">
                {featured.title}
              </div>
            )}
            <div className="auth-showcase-meta">
              <span className="auth-showcase-label">EM DESTAQUE</span>
              <strong>{featured.title}</strong>
              {featured.year && <span>{featured.year}</span>}
            </div>
          </div>
        )}
      </aside>

      {/* COLUNA 2: FORMULÁRIO */}
      <div className="auth-form-col">
        <div className="auth-box">
          <div className="auth-switch" role="tablist" aria-label="Modo de acesso">
            <Link
              to="/login"
              role="tab"
              aria-selected={isLogin}
              className={`auth-switch-item ${isLogin ? "is-current" : ""}`}
            >
              Entrar
            </Link>
            <Link
              to="/register"
              role="tab"
              aria-selected={!isLogin}
              className={`auth-switch-item ${!isLogin ? "is-current" : ""}`}
            >
              Criar conta
            </Link>
          </div>

          <div className="auth-head">
            <h1>{isLogin ? "Entrar na conta" : "Criar nova conta"}</h1>
            <p className="muted">
              {isLogin
                ? "Preencha seus dados para acessar seu perfil."
                : "Crie seu acesso em poucos segundos."}
            </p>
          </div>

          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            {isLogin ? (
              <label>
                Usuário ou e-mail
                <input
                  type="text"
                  name="username"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="seu_usuario ou voce@exemplo.com"
                  required
                />
              </label>
            ) : (
              <>
                <label>
                  Nome de usuário
                  <input
                    type="text"
                    name="username"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="ex: daniella"
                    required
                  />
                </label>

                <label>
                  E-mail
                  <input
                    type="email"
                    name="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="voce@exemplo.com"
                    required
                  />
                </label>
              </>
            )}

            <label>
              Senha
              <input
                type="password"
                name="password"
                autoComplete={isLogin ? "current-password" : "new-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Digite sua senha"
                required
              />
            </label>

            <button
              type="submit"
              className="btn auth-submit"
              disabled={submitting}
            >
              {submitting
                ? isLogin
                  ? "Entrando..."
                  : "Criando conta..."
                : isLogin
                  ? "Entrar"
                  : "Criar conta"}
            </button>
          </form>

          <p className="auth-footer-note muted small">
            {isLogin ? (
              <>
                Ainda não tem conta? <Link to="/register">Criar conta</Link>
              </>
            ) : (
              <>
                Já possui uma conta? <Link to="/login">Entrar</Link>
              </>
            )}
          </p>
        </div>
      </div>
    </section>
  );
}