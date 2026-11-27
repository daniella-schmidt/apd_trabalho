from flask import Blueprint, jsonify, request, g, abort
from ..models import (db, User, Movie, Rating, Watchlist, MovieList, ListItem, iso,
                      Activity, Like, Watched, Favorite)
from ..schemas import RatingIn, ProfileIn, ListIn, ItemIn, FavoritesIn, body
from ..security import auth_required, audit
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
@auth_required("perfil:read")
def profile():
    """Perfil do usuário logado, com a sessão atual (sid) e as permissões efetivas (scopes)."""
    u = g.user
    return jsonify(**u.to_dict(), sid=g.sess.id, scopes=g.scopes, counts=dict(
        films=Watched.query.filter_by(user_id=u.id).count(),
        watchlist=Watchlist.query.filter_by(user_id=u.id).count(),
        lists=MovieList.query.filter_by(user_id=u.id).count()))


@bp.patch("")
@auth_required("perfil:write")
def edit_profile():
    d = ProfileIn(**body())
    if d.bio is not None:
        g.user.bio = d.bio
    if d.avatar_url is not None:
        g.user.avatar_url = d.avatar_url
    if d.username and d.username != g.user.username:
        if User.query.filter(User.username == d.username, User.id != g.user.id).first():
            audit("perfil.update", result="falha", resource="usuario", resource_id=g.user.id,
                  detail=f"Nome de usuário já em uso: {d.username}")
            db.session.commit()
            abort(409, "Nome de usuário já em uso")
        g.user.username = d.username
    audit("perfil.update", resource="usuario", resource_id=g.user.id)
    db.session.commit()
    return jsonify(g.user.to_dict())


# ---------- Favoritos (máx. 4) ----------
@bp.get("/favorites")
@auth_required("perfil:read")
def favorites():
    fs = Favorite.query.filter_by(user_id=g.user.id).order_by(Favorite.position).all()
    return jsonify([f.movie.summary() for f in fs])


@bp.put("/favorites")
@auth_required("perfil:write")
def set_favorites():
    d = FavoritesIn(**body())
    ids = list(dict.fromkeys(d.movie_ids))[:4]  # remove duplicados, limita a 4
    movies = [_movie(i) for i in ids]
    Favorite.query.filter_by(user_id=g.user.id).delete()
    for pos, m in enumerate(movies):
        db.session.add(Favorite(user_id=g.user.id, movie_id=m.id, position=pos))
    audit("favoritos.update", resource="usuario", resource_id=g.user.id, detail=f"filmes={ids}")
    db.session.commit()
    return jsonify([m.summary() for m in movies])


# ---------- Visto / nota ----------
@bp.put("/movies/<int:mid>/watched")
@auth_required("diario:write")
def mark_watched(mid):
    _movie(mid)
    if not db.session.get(Watched, (g.user.id, mid)):
        _act("watched", mid)
        audit("visto.create", resource="filme", resource_id=mid)
    _mark_watched(mid)
    db.session.commit()
    return "", 204


@bp.delete("/movies/<int:mid>/watched")
@auth_required("diario:write")
def unmark_watched(mid):
    """Desmarca como visto. Bloqueado se houver registros no diário (Watched é a fonte de verdade)."""
    if Rating.query.filter_by(user_id=g.user.id, movie_id=mid).first():
        audit("visto.delete", result="falha", resource="filme", resource_id=mid,
              detail="Filme com registros no diário")
        db.session.commit()
        abort(409, "Este filme tem registros no diário; remova-os antes de desmarcar como visto")
    if Watched.query.filter_by(user_id=g.user.id, movie_id=mid).delete():
        audit("visto.delete", resource="filme", resource_id=mid)
    db.session.commit()
    return "", 204


def _latest_rating(mid):
    return (Rating.query.filter_by(user_id=g.user.id, movie_id=mid)
            .order_by(Rating.watched_at.desc(), Rating.id.desc()).first())


def _save_rating(mid, new_entry):
    """Grava a avaliação. new_entry=True cria um registro novo no diário (rewatch);
    False edita o registro mais recente (ou cria, se ainda não houver nenhum)."""
    _movie(mid)
    d = RatingIn(**body())
    r = None if new_entry else _latest_rating(mid)
    created = r is None
    if created:
        liked = bool(d.liked) if d.liked is not None else db.session.get(Like, (g.user.id, mid)) is not None
        r = Rating(user_id=g.user.id, movie_id=mid, liked=liked)
        db.session.add(r)
        _act("rated", mid)
    r.score, r.review = d.score, d.review or ""
    _mark_watched(mid)          # avaliar = visto = sai da watchlist
    if d.liked is not None:
        _set_like(mid, bool(d.liked))   # também ajusta r.liked (registro mais recente)
    db.session.flush()  # garante o id do registro para a auditoria
    audit("diario.create" if created else "diario.update", resource="diario", resource_id=r.id,
          detail=f"filme={mid} nota={r.score}")
    db.session.commit()
    return jsonify(log_id=r.id, score=r.score, review=r.review, liked=r.liked), 201 if new_entry else 200


@bp.put("/movies/<int:mid>/rating")
@auth_required("diario:write")
def rate(mid):
    """Avalia o filme editando o registro mais recente do diário (cria se não houver)."""
    return _save_rating(mid, new_entry=False)


@bp.post("/movies/<int:mid>/rating")
@auth_required("diario:write")
def log_again(mid):
    """Cria um novo registro no diário (ex.: assistiu de novo)."""
    return _save_rating(mid, new_entry=True)


@bp.delete("/movies/<int:mid>/rating")
@auth_required("diario:write")
def del_rating(mid):
    """Remove TODAS as avaliações do usuário neste filme (o filme continua como visto)."""
    n = Rating.query.filter_by(user_id=g.user.id, movie_id=mid).delete()
    audit("diario.delete_all", resource="filme", resource_id=mid, detail=f"{n} registro(s) removido(s)")
    db.session.commit()
    return "", 204


@bp.delete("/ratings/<int:log_id>")
@auth_required("diario:write")
def del_log(log_id):
    """Remove um registro específico do diário."""
    r = db.session.get(Rating, log_id)
    if not r or r.user_id != g.user.id:
        audit("diario.delete", result="falha", resource="diario", resource_id=log_id,
              detail="Registro não encontrado")
        db.session.commit()
        abort(404, "Registro não encontrado")
    audit("diario.delete", resource="diario", resource_id=log_id, detail=f"filme={r.movie_id}")
    db.session.delete(r)
    db.session.commit()
    return "", 204


@bp.put("/movies/<int:mid>/like")
@auth_required("diario:write")
def like_movie(mid):
    _movie(mid)
    _set_like(mid, True)
    audit("curtida.create", resource="filme", resource_id=mid)
    db.session.commit()
    return "", 204


@bp.delete("/movies/<int:mid>/like")
@auth_required("diario:write")
def unlike_movie(mid):
    _set_like(mid, False)
    audit("curtida.delete", resource="filme", resource_id=mid)
    db.session.commit()
    return "", 204


@bp.put("/movies/<int:mid>/watchlist")
@auth_required("diario:write")
def add_watch(mid):
    _movie(mid)
    if not db.session.get(Watchlist, (g.user.id, mid)):
        db.session.add(Watchlist(user_id=g.user.id, movie_id=mid))
        _act("watchlisted", mid)
        audit("watchlist.create", resource="filme", resource_id=mid)
        db.session.commit()
    return "", 204


@bp.delete("/movies/<int:mid>/watchlist")
@auth_required("diario:write")
def del_watch(mid):
    if Watchlist.query.filter_by(user_id=g.user.id, movie_id=mid).delete():
        audit("watchlist.delete", resource="filme", resource_id=mid)
    db.session.commit()
    return "", 204


@bp.get("/ratings")
@auth_required("diario:read")
def ratings():
    rs = Rating.query.filter_by(user_id=g.user.id).order_by(Rating.watched_at.desc()).all()
    return jsonify([dict(**r.movie.summary(), log_id=r.id, score=r.score, review=r.review,
                         liked=r.liked, watched_at=iso(r.watched_at)) for r in rs])


@bp.get("/watched")
@auth_required("diario:read")
def watched():
    """Filmes vistos (sem repetição), com a nota do registro mais recente do diário."""
    ws = Watched.query.filter_by(user_id=g.user.id).order_by(Watched.created_at.desc()).all()
    latest = {}
    for r in Rating.query.filter_by(user_id=g.user.id).order_by(Rating.watched_at, Rating.id):
        latest[r.movie_id] = r.score  # o último a sobrescrever é o mais recente
    return jsonify([dict(**w.movie.summary(), score=latest.get(w.movie_id)) for w in ws])


@bp.get("/watchlist")
@auth_required("diario:read")
def watchlist():
    ws = Watchlist.query.filter_by(user_id=g.user.id).order_by(Watchlist.added_at.desc()).all()
    return jsonify([w.movie.summary() for w in ws])


@bp.get("/activity")
@auth_required("diario:read")
def activity():
    a = Activity.query.filter_by(user_id=g.user.id).order_by(Activity.id.desc()).limit(50)
    return jsonify([x.to_dict() for x in a])


@bp.get("/lists")
@auth_required("listas:read")
def lists():
    ls = MovieList.query.filter_by(user_id=g.user.id).order_by(MovieList.id.desc()).all()
    return jsonify([dict(id=l.id, name=l.name, description=l.description,
                         items=[i.movie.summary() for i in sorted(l.items, key=lambda i: i.position)]) for l in ls])


@bp.post("/lists")
@auth_required("listas:write")
def new_list():
    d = ListIn(**body())
    l = MovieList(user_id=g.user.id, name=d.name, description=d.description)
    db.session.add(l)
    _act("list_created")
    db.session.flush()
    audit("lista.create", resource="lista", resource_id=l.id, detail=l.name)
    db.session.commit()
    return jsonify(id=l.id, name=l.name), 201


@bp.post("/lists/<int:lid>/items")
@auth_required("listas:write")
def add_item(lid):
    l = db.session.get(MovieList, lid)
    if not l or l.user_id != g.user.id:
        audit("lista_item.create", result="falha", resource="lista", resource_id=lid, detail="Lista não encontrada")
        db.session.commit()
        abort(404, "Lista não encontrada")
    mid = ItemIn(**body()).movie_id
    _movie(mid)
    if not db.session.get(ListItem, (lid, mid)):
        db.session.add(ListItem(list_id=lid, movie_id=mid, position=len(l.items)))
        _act("list_added", mid)
        audit("lista_item.create", resource="lista", resource_id=lid, detail=f"filme={mid}")
        db.session.commit()
    return "", 204


@bp.delete("/lists/<int:lid>/items/<int:mid>")
@auth_required("listas:write")
def del_item(lid, mid):
    l = db.session.get(MovieList, lid)
    if l and l.user_id == g.user.id:
        if ListItem.query.filter_by(list_id=lid, movie_id=mid).delete():
            audit("lista_item.delete", resource="lista", resource_id=lid, detail=f"filme={mid}")
        db.session.commit()
    return "", 204


@bp.delete("/lists/<int:lid>")
@auth_required("listas:write")
def del_list(lid):
    l = db.session.get(MovieList, lid)
    if l and l.user_id == g.user.id:
        audit("lista.delete", resource="lista", resource_id=lid, detail=l.name)
        db.session.delete(l)
        db.session.commit()
    return "", 204