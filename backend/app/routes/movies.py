from datetime import timedelta
from flask import Blueprint, jsonify, request, current_app
from ..models import db, Movie, Genre, Rating, Watchlist, Like, Watched, utcnow
from ..security import optional_user
from ..services import tmdb
from ..services.tmdb import TMDBError

bp = Blueprint("movies", __name__, url_prefix="/api/movies")
LISTS = {"trending": "/trending/movie/week", "popular": "/movie/popular",
         "top_rated": "/movie/top_rated", "now_playing": "/movie/now_playing"}

@bp.get("/home")
def home():
    """Listas da home (TMDB, com fallback para o banco local)."""
    try:
        data = {k: [tmdb.summary(x) for x in tmdb.get(p)["results"][:18]] for k, p in LISTS.items()}
        data["degraded"] = False
    except TMDBError as e:
        current_app.logger.warning(f"home fallback local: {e}")
        local = [m.summary() for m in Movie.query.order_by(Movie.vote.desc()).limit(18)]
        data = {k: local for k in LISTS}
        data["degraded"] = True
    return jsonify(data)

@bp.get("/genres")
def genres():
    """Gêneros disponíveis."""
    return jsonify([{"id": g.id, "name": g.name} for g in Genre.query.order_by(Genre.name)])

@bp.get("/")
def search():
    """Pesquisa e filtros: q, genre, year, sort (popularity|rating)."""
    q = request.args.get("q", "").strip()
    # Parâmetros inválidos são ignorados
    genre = request.args.get("genre", type=int)
    year = request.args.get("year", type=int)
    if year is not None and not 1870 <= year <= utcnow().year + 1:
        year = None
    sort = request.args.get("sort", "popularity")
    if sort not in ("popularity", "rating"):
        sort = "popularity"
    try:
        if q:
            data = tmdb.get("/search/movie", query=q, primary_release_year=year)["results"]
            res = [tmdb.summary(x) for x in data]
            if genre:
                res = [r for r in res if genre in r["genre_ids"]]
            if sort == "rating":  # /search do TMDB não ordena; ordena aqui
                res.sort(key=lambda r: r["vote"], reverse=True)
        else:
            data = tmdb.get("/discover/movie", with_genres=genre, primary_release_year=year,
                            sort_by="vote_average.desc" if sort == "rating" else "popularity.desc",
                            **{"vote_count.gte": 200})["results"]
            res = [tmdb.summary(x) for x in data]
        return jsonify(results=res, degraded=False)
    except TMDBError:
        qs = Movie.query
        if q:
            qs = qs.filter(Movie.title.ilike(f"%{q}%"))
        if year:
            qs = qs.filter(Movie.release_date.like(f"{year}%"))
        if genre:
            qs = qs.filter(Movie.genres.any(Genre.id == genre))
        qs = qs.order_by(Movie.vote.desc() if sort == "rating" else Movie.title)
        return jsonify(results=[m.summary() for m in qs.limit(40)], degraded=True)

@bp.get("/<int:mid>")
def detail(mid):
    """Detalhes do filme (local primeiro; sincroniza com TMDB se ausente/antigo)."""
    m = db.session.get(Movie, mid)
    if not m or not m.fetched_at or utcnow() - m.fetched_at > timedelta(days=7):
        try:
            m = tmdb.sync(mid)
        except TMDBError:
            if not m:
                raise
    
    out = m.to_dict()
    out["release_date"] = m.release_date
    out["released"] = bool(m.release_date) and m.release_date <= utcnow().date().isoformat()
    u = optional_user()
    if u:
        # Pega a avaliação mais recente do diário
        r = (Rating.query.filter_by(user_id=u.id, movie_id=mid)
             .order_by(Rating.watched_at.desc(), Rating.id.desc()).first())
        out["user"] = {
           "rating": r.score if r else None,
            "review": r.review if r else "",
            "watchlist": db.session.get(Watchlist, (u.id, mid)) is not None,
            "liked": db.session.get(Like, (u.id, mid)) is not None,
            "watched": db.session.get(Watched, (u.id, mid)) is not None,
        }
    return jsonify(out)