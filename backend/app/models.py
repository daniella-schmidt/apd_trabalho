import json
import re
from datetime import datetime, timezone
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import event

db = SQLAlchemy()
IMG = "https://image.tmdb.org/t/p/"
def utcnow():
    """UTC "ingênuo" (sem tzinfo), compatível com as colunas DateTime existentes.
    Substitui datetime.utcnow(), deprecado no Python 3.12+."""
    return datetime.now(timezone.utc).replace(tzinfo=None)

now = utcnow


def iso(dt):
    """Data UTC em ISO 8601 com "Z", para o navegador não interpretar como hora local."""
    return dt.isoformat() + "Z" if dt else None

movie_genres = db.Table(
    "movie_genres",
    db.Column("movie_id", db.ForeignKey("movies.id"), primary_key=True),
    db.Column("genre_id", db.ForeignKey("genres.id"), primary_key=True))

def img(path, size):
    return f"{IMG}{size}{path}" if path else None

class User(db.Model):
    __tablename__ = "users"
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(30), unique=True, nullable=False)
    email = db.Column(db.String(120), unique=True, nullable=False)
    password_hash = db.Column(db.String(255), nullable=False)
    role = db.Column(db.String(10), default="user", nullable=False)
    active = db.Column(db.Boolean, default=True, nullable=False)
    bio = db.Column(db.String(300), default="")
    avatar_url = db.Column(db.String(500), default="") # NOVO: Avatar
    created_at = db.Column(db.DateTime, default=now)

    def to_dict(self):
        return dict(id=self.id, username=self.username, email=self.email, role=self.role,
                    active=self.active, bio=self.bio, avatar_url=self.avatar_url, 
                    created_at=iso(self.created_at))

class Genre(db.Model):
    __tablename__ = "genres"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(50), nullable=False)

class Movie(db.Model):
    __tablename__ = "movies"
    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(300), nullable=False)
    original_title = db.Column(db.String(300))
    overview = db.Column(db.Text, default="")
    poster_path = db.Column(db.String(100))
    backdrop_path = db.Column(db.String(100))
    release_date = db.Column(db.String(10))
    runtime = db.Column(db.Integer)
    vote = db.Column(db.Float, default=0)
    director = db.Column(db.String(200))
    cast_json = db.Column(db.Text, default="[]")
    fetched_at = db.Column(db.DateTime)
    genres = db.relationship("Genre", secondary=movie_genres)

    def summary(self):
        return dict(id=self.id, title=self.title, poster=img(self.poster_path, "w342"),
                    year=(self.release_date or "")[:4], vote=round(self.vote or 0, 1))

    def to_dict(self):
        d = self.summary()
        d.update(original_title=self.original_title, overview=self.overview,
                 backdrop=img(self.backdrop_path, "w1280"), runtime=self.runtime,
                 director=self.director, genres=[g.name for g in self.genres],
                 cast=json.loads(self.cast_json or "[]"))
        return d

class Rating(db.Model):
    __tablename__ = "ratings"
    # Removemos o UniqueConstraint para permitir múltiplos logs (rewatches) no diário
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.ForeignKey("users.id"), nullable=False)
    movie_id = db.Column(db.ForeignKey("movies.id"), nullable=False)
    score = db.Column(db.Float, nullable=False)
    review = db.Column(db.Text, default="")
    liked = db.Column(db.Boolean, default=False) # NOVO: Curtir a review
    watched_at = db.Column(db.DateTime, default=now)
    movie = db.relationship("Movie")

class Like(db.Model):
    __tablename__ = "likes"
    user_id = db.Column(db.ForeignKey("users.id"), primary_key=True)
    movie_id = db.Column(db.ForeignKey("movies.id"), primary_key=True)
    created_at = db.Column(db.DateTime, default=now)

class Watchlist(db.Model):
    __tablename__ = "watchlist"
    user_id = db.Column(db.ForeignKey("users.id"), primary_key=True)
    movie_id = db.Column(db.ForeignKey("movies.id"), primary_key=True)
    added_at = db.Column(db.DateTime, default=now)
    movie = db.relationship("Movie")

class MovieList(db.Model):
    __tablename__ = "lists"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.ForeignKey("users.id"), nullable=False)
    name = db.Column(db.String(100), nullable=False)
    description = db.Column(db.String(300), default="")
    created_at = db.Column(db.DateTime, default=now)
    items = db.relationship("ListItem", cascade="all, delete-orphan")

class ListItem(db.Model):
    __tablename__ = "list_items"
    list_id = db.Column(db.ForeignKey("lists.id"), primary_key=True)
    movie_id = db.Column(db.ForeignKey("movies.id"), primary_key=True)
    position = db.Column(db.Integer, default=0)
    movie = db.relationship("Movie")

class Activity(db.Model):
    __tablename__ = "activities"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.ForeignKey("users.id"), nullable=False)
    kind = db.Column(db.String(30), nullable=False)
    movie_id = db.Column(db.ForeignKey("movies.id"))
    created_at = db.Column(db.DateTime, default=now)
    movie = db.relationship("Movie")
    user = db.relationship("User")

    def to_dict(self):
        return dict(id=self.id, kind=self.kind, user=self.user.username, created_at=iso(self.created_at),
                    movie=self.movie.summary() if self.movie else None)

class AuditLog(db.Model):
    __tablename__ = "audit_logs"
    id = db.Column(db.Integer, primary_key=True)
    actor_id = db.Column(db.ForeignKey("users.id"))
    action = db.Column(db.String(60), nullable=False)     # operação (ex.: auth.login_ok, rating.create)
    recurso = db.Column(db.String(30))                    # recurso afetado (V9): autenticacao, sessao, avaliacao, lista...
    recurso_id = db.Column(db.Integer)                    # id do recurso afetado, quando aplicável
    resultado = db.Column(db.String(20))                  # sucesso | falha | negado | encerrada
    detail = db.Column(db.String(500), default="")
    created_at = db.Column(db.DateTime, default=now)

    def to_dict(self):
        return dict(id=self.id, actor_id=self.actor_id, action=self.action, recurso=self.recurso,
                    recurso_id=self.recurso_id, resultado=self.resultado, detail=self.detail,
                    created_at=iso(self.created_at))


# Classificação automática dos eventos: preenche recurso, resultado e recurso_id a partir de
# `action` e `detail`, então todo AuditLog gravado (em qualquer rota) segue o formato da V9.
_ESPECIAIS = {
    "auth.login_ok": ("autenticacao", "sucesso"), "auth.login_failed": ("autenticacao", "falha"),
    "auth.register": ("autenticacao", "sucesso"), "auth.refresh": ("sessao", "sucesso"),
    "auth.refresh_reuse": ("sessao", "negado"), "auth.logout": ("sessao", "encerrada"),
    "auth.session_expired": ("sessao", "encerrada"), "auth.denied": ("acesso", "negado"),
    "error.unhandled": ("sistema", "falha"), "admin.list_delete": ("lista", "sucesso"),
}
_RECURSOS = {"auth": "sessao", "profile": "perfil", "favorites": "favoritos", "movie": "filme",
             "rating": "avaliacao", "watchlist": "watchlist", "list": "lista", "error": "sistema",
             "admin": "usuario"}
_CHAVE_ID = {"avaliacao": ("log_id", "movie"), "lista": ("list",), "filme": ("movie",), "watchlist": ("movie",)}


def classificar(action, detail=""):
    """Devolve (recurso, resultado, recurso_id) de um evento de auditoria."""
    if action in _ESPECIAIS:
        recurso, resultado = _ESPECIAIS[action]
    else:
        recurso, resultado = _RECURSOS.get(action.split(".")[0], "outro"), "sucesso"
    rid = None
    for chave in _CHAVE_ID.get(recurso, ()):
        m = re.search(rf"(?:^|\|){chave}=(\d+)", detail or "")
        if m:
            rid = int(m.group(1))
            break
    return recurso, resultado, rid


@event.listens_for(AuditLog, "before_insert")
def _preencher_auditoria(mapper, connection, alvo):
    recurso, resultado, rid = classificar(alvo.action or "", alvo.detail or "")
    alvo.recurso = alvo.recurso or recurso
    alvo.resultado = alvo.resultado or resultado
    if alvo.recurso_id is None:
        alvo.recurso_id = rid
        
class Watched(db.Model):
    __tablename__ = "watched"
    user_id = db.Column(db.ForeignKey("users.id"), primary_key=True)
    movie_id = db.Column(db.ForeignKey("movies.id"), primary_key=True)
    created_at = db.Column(db.DateTime, default=now)
    movie = db.relationship("Movie")

class Favorite(db.Model):
    __tablename__ = "favorites"
    user_id = db.Column(db.ForeignKey("users.id"), primary_key=True)
    movie_id = db.Column(db.ForeignKey("movies.id"), primary_key=True)
    position = db.Column(db.Integer, default=0)
    movie = db.relationship("Movie")

class UserSession(db.Model):
    """Sessão controlada pelo backend (V9). O id é o `sid` presente nos tokens."""
    __tablename__ = "sessions"
    id = db.Column(db.String(32), primary_key=True)
    user_id = db.Column(db.ForeignKey("users.id"), nullable=False, index=True)
    scope = db.Column(db.String(300), default="")          # escopos concedidos no login (V7)
    created_at = db.Column(db.DateTime, default=now)
    last_activity = db.Column(db.DateTime, default=now)    # base do limite de inatividade
    ended_at = db.Column(db.DateTime)
    end_reason = db.Column(db.String(20))                  # logout | inatividade | desativada | reuso


class RefreshToken(db.Model):
    """Refresh token opaco: só o hash SHA-256 é guardado (V8)."""
    __tablename__ = "refresh_tokens"
    id = db.Column(db.Integer, primary_key=True)
    sid = db.Column(db.ForeignKey("sessions.id"), nullable=False, index=True)
    token_hash = db.Column(db.String(64), unique=True, nullable=False)
    created_at = db.Column(db.DateTime, default=now)
    expires_at = db.Column(db.DateTime, nullable=False)
    revoked_at = db.Column(db.DateTime)
    replaced_by = db.Column(db.Integer)                    # id do token que o substituiu na rotação