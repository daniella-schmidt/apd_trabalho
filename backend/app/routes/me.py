from flask import Blueprint, jsonify, request, g, abort
from ..models import (db, User, Movie, Rating, Watchlist, MovieList, ListItem, iso,
                      Activity, Like, Watched, Favorite, utcnow)
from ..schemas import RatingIn, ProfileIn, ListIn, ItemIn, FavoritesIn, body
from ..security import SCOPES, ApiError, auth_required, audit, client_ip, kv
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


def _released_movie(mid):
    """Como _movie, mas só aceita filmes já lançados (para marcar visto, avaliar e curtir)."""
    m = _movie(mid)
    if not m.release_date or m.release_date > utcnow().date().isoformat():
        abort(409, "Este filme ainda não foi lançado")
    return m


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
    """Único caminho para alterar curtidas. A tabela Like é a fonte de verdade;
    o registro mais recente do diário acompanha o estado atual."""
    cur = db.session.get(Like, (g.user.id, mid))
    if liked and not cur:
        db.session.add(Like(user_id=g.user.id, movie_id=mid))
        _act("liked", mid)
    elif not liked and cur:
        db.session.delete(cur)
    last = _latest_rating(mid)
    if last:
        last.liked = liked


@bp.get("")
@auth_required()
def profile():
    u = g.user
    # Permissões vigentes desta sessão (V7): escopos do token ∩ concedidos no login ∩ perfil atual
    return jsonify(**u.to_dict(), scopes=list(g.scopes),
                   scope_info={s: SCOPES.get(s, "") for s in g.scopes}, counts=dict(
        films=Watched.query.filter_by(user_id=u.id).count(),
        watchlist=Watchlist.query.filter_by(user_id=u.id).count(),
        lists=MovieList.query.filter_by(user_id=u.id).count()))


@bp.patch("")
@auth_required(scopes=["registros:update"])
def edit_profile():
    d = ProfileIn(**body())
    enviados = d.model_fields_set  # só altera o que veio no corpo (PATCH parcial não apaga bio/avatar)
    if "bio" in enviados and d.bio is not None:
        g.user.bio = d.bio
    if "avatar_url" in enviados and d.avatar_url is not None:
        g.user.avatar_url = d.avatar_url
    if d.username and d.username != g.user.username:
        if User.query.filter(User.username == d.username, User.id != g.user.id).first():
            abort(409, "Nome de usuário já em uso")
        g.user.username = d.username
    audit("profile.update", kv(campos=",".join(sorted(d.model_fields_set))))
    db.session.commit()
    return jsonify(g.user.to_dict())


# ---------- Favoritos (máx. 4) ----------
@bp.get("/favorites")
@auth_required(scopes=["registros:read"])
def favorites():
    fs = Favorite.query.filter_by(user_id=g.user.id).order_by(Favorite.position).all()
    return jsonify([f.movie.summary() for f in fs])


@bp.put("/favorites")
@auth_required(scopes=["registros:update"])
def set_favorites():
    d = FavoritesIn(**body())
    ids = list(dict.fromkeys(d.movie_ids))[:4]  # remove duplicados, limita a 4
    movies = [_movie(i) for i in ids]
    Favorite.query.filter_by(user_id=g.user.id).delete()
    for pos, m in enumerate(movies):
        db.session.add(Favorite(user_id=g.user.id, movie_id=m.id, position=pos))
    audit("favorites.update", kv(movies=",".join(str(m.id) for m in movies)))
    db.session.commit()
    return jsonify([m.summary() for m in movies])


# ---------- Visto / nota ----------
@bp.put("/movies/<int:mid>/watched")
@auth_required(scopes=["registros:create"])
def mark_watched(mid):
    _released_movie(mid)
    if not db.session.get(Watched, (g.user.id, mid)):
        _act("watched", mid)
        audit("movie.watched", kv(movie=mid))
    _mark_watched(mid)
    db.session.commit()
    return "", 204


@bp.delete("/movies/<int:mid>/watched")
@auth_required(scopes=["registros:delete"])
def unmark_watched(mid):
    """Desmarca como visto. Bloqueado se houver registros no diário (Watched é a fonte de verdade)."""
    if Rating.query.filter_by(user_id=g.user.id, movie_id=mid).first():
        abort(409, "Este filme tem registros no diário; remova-os antes de desmarcar como visto")
    Watched.query.filter_by(user_id=g.user.id, movie_id=mid).delete()
    audit("movie.unwatched", kv(movie=mid))
    db.session.commit()
    return "", 204


def _latest_rating(mid):
    return (Rating.query.filter_by(user_id=g.user.id, movie_id=mid)
            .order_by(Rating.watched_at.desc(), Rating.id.desc()).first())


def _save_rating(mid, new_entry):
    """Grava a avaliação. new_entry=True cria um registro novo no diário (rewatch);
    False edita o registro mais recente (ou cria, se ainda não houver nenhum)."""
    _released_movie(mid)
    d = RatingIn(**body())
    r = None if new_entry else _latest_rating(mid)
    created = r is None
    if created:
        liked = bool(d.liked) if d.liked is not None else db.session.get(Like, (g.user.id, mid)) is not None
        r = Rating(user_id=g.user.id, movie_id=mid, liked=liked)
        db.session.add(r)
        _act("rated", mid)
    r.score, r.review = d.score, d.review or ""
    audit("rating.create" if created else "rating.update", kv(movie=mid, score=d.score))
    _mark_watched(mid)          # avaliar = visto = sai da watchlist
    if d.liked is not None:
        _set_like(mid, bool(d.liked))   # também ajusta r.liked (registro mais recente)
    db.session.commit()
    return jsonify(log_id=r.id, score=r.score, review=r.review, liked=r.liked), 201 if new_entry else 200


@bp.put("/movies/<int:mid>/rating")
@auth_required(scopes=["registros:update"])
def rate(mid):
    """Avalia o filme editando o registro mais recente do diário (cria se não houver)."""
    if not _latest_rating(mid) and "registros:create" not in g.scopes:  # criar exige o escopo de criação
        audit("auth.denied", kv(path=request.path, method=request.method, requer="registros:create", ip=client_ip()),
              commit=True)
        raise ApiError(403, "Permissão insuficiente: requer 'registros:create'", "insufficient_scope")
    return _save_rating(mid, new_entry=False)


@bp.post("/movies/<int:mid>/rating")
@auth_required(scopes=["registros:create"])
def log_again(mid):
    """Cria um novo registro no diário (ex.: assistiu de novo)."""
    return _save_rating(mid, new_entry=True)


@bp.delete("/movies/<int:mid>/rating")
@auth_required(scopes=["registros:delete"])
def del_rating(mid):
    """Remove TODAS as avaliações do usuário neste filme (o filme continua como visto)."""
    Rating.query.filter_by(user_id=g.user.id, movie_id=mid).delete()
    audit("rating.delete_all", kv(movie=mid))
    db.session.commit()
    return "", 204


@bp.delete("/ratings/<int:log_id>")
@auth_required(scopes=["registros:delete"])
def del_log(log_id):
    """Remove um registro específico do diário."""
    r = db.session.get(Rating, log_id)
    if not r or r.user_id != g.user.id:
        abort(404, "Registro não encontrado")
    audit("rating.delete", kv(log_id=log_id, movie=r.movie_id))
    db.session.delete(r)
    db.session.commit()
    return "", 204


@bp.put("/movies/<int:mid>/like")
@auth_required(scopes=["registros:create"])
def like_movie(mid):
    _released_movie(mid)
    _set_like(mid, True)
    audit("movie.like", kv(movie=mid))
    db.session.commit()
    return "", 204


@bp.delete("/movies/<int:mid>/like")
@auth_required(scopes=["registros:delete"])
def unlike_movie(mid):
    _set_like(mid, False)
    audit("movie.unlike", kv(movie=mid))
    db.session.commit()
    return "", 204


@bp.put("/movies/<int:mid>/watchlist")
@auth_required(scopes=["registros:create"])
def add_watch(mid):
    _movie(mid)
    if not db.session.get(Watchlist, (g.user.id, mid)):
        db.session.add(Watchlist(user_id=g.user.id, movie_id=mid))
        _act("watchlisted", mid)
        audit("watchlist.add", kv(movie=mid))
        db.session.commit()
    return "", 204


@bp.delete("/movies/<int:mid>/watchlist")
@auth_required(scopes=["registros:delete"])
def del_watch(mid):
    Watchlist.query.filter_by(user_id=g.user.id, movie_id=mid).delete()
    audit("watchlist.remove", kv(movie=mid))
    db.session.commit()
    return "", 204


@bp.get("/ratings")
@auth_required(scopes=["registros:read"])
def ratings():
    rs = Rating.query.filter_by(user_id=g.user.id).order_by(Rating.watched_at.desc()).all()
    return jsonify([dict(**r.movie.summary(), log_id=r.id, score=r.score, review=r.review,
                         liked=r.liked, watched_at=iso(r.watched_at)) for r in rs])


@bp.get("/watched")
@auth_required(scopes=["registros:read"])
def watched():
    """Filmes vistos (sem repetição), com a nota do registro mais recente do diário."""
    ws = Watched.query.filter_by(user_id=g.user.id).order_by(Watched.created_at.desc()).all()
    latest = {}
    for r in Rating.query.filter_by(user_id=g.user.id).order_by(Rating.watched_at, Rating.id):
        latest[r.movie_id] = r.score  # o último a sobrescrever é o mais recente
    return jsonify([dict(**w.movie.summary(), score=latest.get(w.movie_id)) for w in ws])


@bp.get("/likes")
@auth_required(scopes=["registros:read"])
def likes():
    """Todos os filmes curtidos pelo usuário (mais recentes primeiro)."""
    ls = Like.query.filter_by(user_id=g.user.id).order_by(Like.created_at.desc()).all()
    movies = {m.id: m for m in Movie.query.filter(Movie.id.in_([l.movie_id for l in ls]))} if ls else {}
    return jsonify([movies[l.movie_id].summary() for l in ls if l.movie_id in movies])


@bp.get("/watchlist")
@auth_required(scopes=["registros:read"])
def watchlist():
    ws = Watchlist.query.filter_by(user_id=g.user.id).order_by(Watchlist.added_at.desc()).all()
    return jsonify([w.movie.summary() for w in ws])


@bp.get("/activity")
@auth_required(scopes=["registros:read"])
def activity():
    a = Activity.query.filter_by(user_id=g.user.id).order_by(Activity.id.desc()).limit(50)
    return jsonify([x.to_dict() for x in a])


@bp.get("/lists")
@auth_required(scopes=["registros:read"])
def lists():
    ls = MovieList.query.filter_by(user_id=g.user.id).order_by(MovieList.id.desc()).all()
    return jsonify([dict(id=l.id, name=l.name, description=l.description,
                         items=[i.movie.summary() for i in sorted(l.items, key=lambda i: i.position)]) for l in ls])


@bp.post("/lists")
@auth_required(scopes=["registros:create"])
def new_list():
    d = ListIn(**body())
    l = MovieList(user_id=g.user.id, name=d.name, description=d.description)
    db.session.add(l)
    db.session.flush()
    _act("list_created")
    audit("list.create", kv(list=l.id, nome=d.name))
    db.session.commit()
    return jsonify(id=l.id, name=l.name), 201


@bp.post("/lists/<int:lid>/items")
@auth_required(scopes=["registros:create"])
def add_item(lid):
    l = db.session.get(MovieList, lid)
    if not l or l.user_id != g.user.id:
        abort(404)
    mid = ItemIn(**body()).movie_id
    _movie(mid)
    if not db.session.get(ListItem, (lid, mid)):
        db.session.add(ListItem(list_id=lid, movie_id=mid, position=len(l.items)))
        _act("list_added", mid)
        audit("list.add_item", kv(list=lid, movie=mid))
        db.session.commit()
    return "", 204


@bp.delete("/lists/<int:lid>/items/<int:mid>")
@auth_required(scopes=["registros:delete"])
def del_item(lid, mid):
    l = db.session.get(MovieList, lid)
    if l and l.user_id == g.user.id:
        ListItem.query.filter_by(list_id=lid, movie_id=mid).delete()
        audit("list.remove_item", kv(list=lid, movie=mid))
        db.session.commit()
    return "", 204


@bp.delete("/lists/<int:lid>")
@auth_required(scopes=["registros:delete"])
def del_list(lid):
    l = db.session.get(MovieList, lid)
    if l and l.user_id == g.user.id:
        audit("list.delete", kv(list=lid, nome=l.name))
        db.session.delete(l)
        db.session.commit()
    return "", 204