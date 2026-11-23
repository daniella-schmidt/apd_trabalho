from flask import Blueprint, jsonify, request, g, abort
from ..models import (db, User, Movie, Rating, Watchlist, MovieList, ListItem,
                      Activity, Like, Watched, Favorite)
from ..schemas import RatingIn, ProfileIn, ListIn, ItemIn, FavoritesIn
from ..security import auth_required
from ..services import tmdb
from ..services.tmdb import TMDBError

bp = Blueprint("me", __name__, url_prefix="/api/me")


def _movie(mid):
    """Garante o filme no banco local: se não existir, busca no TMDB e salva."""
    m = db.session.get(Movie, mid)
    if m:
        return m
    try:
        return tmdb.sync(mid)
    except TMDBError:
        abort(404, "Filme não encontrado")


def _act(kind, mid=None):
    db.session.add(Activity(user_id=g.user.id, kind=kind, movie_id=mid))


def _mark_watched(mid):
    """Marca como visto e SEMPRE tira da watchlist."""
    if not db.session.get(Watched, (g.user.id, mid)):
        db.session.add(Watched(user_id=g.user.id, movie_id=mid))
    w = db.session.get(Watchlist, (g.user.id, mid))
    if w:
        db.session.delete(w)


def _set_like(mid, liked):
    cur = db.session.get(Like, (g.user.id, mid))
    if liked and not cur:
        db.session.add(Like(user_id=g.user.id, movie_id=mid))
        _act("liked", mid)
    elif not liked and cur:
        db.session.delete(cur)


@bp.get("")
@auth_required()
def profile():
    u = g.user
    rated = {r[0] for r in db.session.query(Rating.movie_id).filter_by(user_id=u.id)}
    seen = {w[0] for w in db.session.query(Watched.movie_id).filter_by(user_id=u.id)}
    return jsonify(**u.to_dict(), counts=dict(
        films=len(rated | seen),
        watchlist=Watchlist.query.filter_by(user_id=u.id).count(),
        lists=MovieList.query.filter_by(user_id=u.id).count()))


@bp.patch("")
@auth_required()
def edit_profile():
    d = ProfileIn(**(request.get_json(silent=True) or {}))
    if d.bio is not None:
        g.user.bio = d.bio
    if d.avatar_url is not None:
        g.user.avatar_url = d.avatar_url
    if d.username and d.username != g.user.username:
        if User.query.filter(User.username == d.username, User.id != g.user.id).first():
            abort(409, "Nome de usuário já em uso")
        g.user.username = d.username
    db.session.commit()
    return jsonify(g.user.to_dict())


# ---------- Favoritos (máx. 4) ----------
@bp.get("/favorites")
@auth_required()
def favorites():
    fs = Favorite.query.filter_by(user_id=g.user.id).order_by(Favorite.position).all()
    return jsonify([f.movie.summary() for f in fs])


@bp.put("/favorites")
@auth_required()
def set_favorites():
    d = FavoritesIn(**(request.get_json(silent=True) or {}))
    ids = list(dict.fromkeys(d.movie_ids))[:4]  # remove duplicados, limita a 4
    movies = [_movie(i) for i in ids]
    Favorite.query.filter_by(user_id=g.user.id).delete()
    for pos, m in enumerate(movies):
        db.session.add(Favorite(user_id=g.user.id, movie_id=m.id, position=pos))
    db.session.commit()
    return jsonify([m.summary() for m in movies])


# ---------- Visto / nota ----------
@bp.put("/movies/<int:mid>/watched")
@auth_required()
def mark_watched(mid):
    _movie(mid)
    if not db.session.get(Watched, (g.user.id, mid)):
        _act("watched", mid)
    _mark_watched(mid)
    db.session.commit()
    return "", 204


@bp.delete("/movies/<int:mid>/watched")
@auth_required()
def unmark_watched(mid):
    Watched.query.filter_by(user_id=g.user.id, movie_id=mid).delete()
    db.session.commit()
    return "", 204


@bp.put("/movies/<int:mid>/rating")
@auth_required()
def rate(mid):
    _movie(mid)
    d = RatingIn(**(request.get_json(silent=True) or {}))
    liked = bool(d.liked) if d.liked is not None else db.session.get(Like, (g.user.id, mid)) is not None
    # Novo log no diário a cada avaliação
    r = Rating(user_id=g.user.id, movie_id=mid, score=d.score, review=d.review or "", liked=liked)
    db.session.add(r)
    _mark_watched(mid)          # avaliar = visto = sai da watchlist
    if d.liked is not None:
        _set_like(mid, liked)
    _act("rated", mid)
    db.session.commit()
    return jsonify(score=r.score, review=r.review, liked=liked)


@bp.delete("/movies/<int:mid>/rating")
@auth_required()
def del_rating(mid):
    r = (Rating.query.filter_by(user_id=g.user.id, movie_id=mid)
         .order_by(Rating.watched_at.desc()).first())
    if r:
        db.session.delete(r)
        db.session.commit()
    return "", 204


@bp.put("/movies/<int:mid>/like")
@auth_required()
def like_movie(mid):
    _movie(mid)
    _set_like(mid, True)
    db.session.commit()
    return "", 204


@bp.delete("/movies/<int:mid>/like")
@auth_required()
def unlike_movie(mid):
    Like.query.filter_by(user_id=g.user.id, movie_id=mid).delete()
    db.session.commit()
    return "", 204


@bp.put("/movies/<int:mid>/watchlist")
@auth_required()
def add_watch(mid):
    _movie(mid)
    if not db.session.get(Watchlist, (g.user.id, mid)):
        db.session.add(Watchlist(user_id=g.user.id, movie_id=mid))
        _act("watchlisted", mid)
        db.session.commit()
    return "", 204


@bp.delete("/movies/<int:mid>/watchlist")
@auth_required()
def del_watch(mid):
    Watchlist.query.filter_by(user_id=g.user.id, movie_id=mid).delete()
    db.session.commit()
    return "", 204


@bp.get("/ratings")
@auth_required()
def ratings():
    rs = Rating.query.filter_by(user_id=g.user.id).order_by(Rating.watched_at.desc()).all()
    return jsonify([dict(**r.movie.summary(), log_id=r.id, score=r.score, review=r.review,
                         liked=r.liked, watched_at=r.watched_at.isoformat()) for r in rs])


@bp.get("/watchlist")
@auth_required()
def watchlist():
    ws = Watchlist.query.filter_by(user_id=g.user.id).order_by(Watchlist.added_at.desc()).all()
    return jsonify([w.movie.summary() for w in ws])


@bp.get("/activity")
@auth_required()
def activity():
    a = Activity.query.filter_by(user_id=g.user.id).order_by(Activity.id.desc()).limit(50)
    return jsonify([x.to_dict() for x in a])


@bp.get("/lists")
@auth_required()
def lists():
    ls = MovieList.query.filter_by(user_id=g.user.id).order_by(MovieList.id.desc()).all()
    return jsonify([dict(id=l.id, name=l.name, description=l.description,
                         items=[i.movie.summary() for i in sorted(l.items, key=lambda i: i.position)]) for l in ls])


@bp.post("/lists")
@auth_required()
def new_list():
    d = ListIn(**(request.get_json(silent=True) or {}))
    l = MovieList(user_id=g.user.id, name=d.name, description=d.description)
    db.session.add(l)
    _act("list_created")
    db.session.commit()
    return jsonify(id=l.id, name=l.name), 201


@bp.post("/lists/<int:lid>/items")
@auth_required()
def add_item(lid):
    l = db.session.get(MovieList, lid)
    if not l or l.user_id != g.user.id:
        abort(404)
    mid = ItemIn(**(request.get_json(silent=True) or {})).movie_id
    _movie(mid)
    if not db.session.get(ListItem, (lid, mid)):
        db.session.add(ListItem(list_id=lid, movie_id=mid, position=len(l.items)))
        _act("list_added", mid)
        db.session.commit()
    return "", 204


@bp.delete("/lists/<int:lid>/items/<int:mid>")
@auth_required()
def del_item(lid, mid):
    l = db.session.get(MovieList, lid)
    if l and l.user_id == g.user.id:
        ListItem.query.filter_by(list_id=lid, movie_id=mid).delete()
        db.session.commit()
    return "", 204


@bp.delete("/lists/<int:lid>")
@auth_required()
def del_list(lid):
    l = db.session.get(MovieList, lid)
    if l and l.user_id == g.user.id:
        db.session.delete(l)
        db.session.commit()
    return "", 204