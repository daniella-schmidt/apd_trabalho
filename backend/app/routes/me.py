from flask import Blueprint, jsonify, request, g, abort
from ..models import db, Movie, Rating, Watchlist, MovieList, ListItem, Activity
from ..schemas import RatingIn, ProfileIn, ListIn, ItemIn
from ..security import auth_required

bp = Blueprint("me", __name__, url_prefix="/api/me")


def _movie(mid):
    m = db.session.get(Movie, mid)
    return m or abort(404, "Filme não encontrado localmente; abra a página do filme primeiro")


def _act(kind, mid=None):
    db.session.add(Activity(user_id=g.user.id, kind=kind, movie_id=mid))


@bp.get("")
@auth_required()
def profile():
    """Perfil e contadores do usuário logado."""
    u = g.user
    return jsonify(**u.to_dict(), counts=dict(
        films=Rating.query.filter_by(user_id=u.id).count(),
        watchlist=Watchlist.query.filter_by(user_id=u.id).count(),
        lists=MovieList.query.filter_by(user_id=u.id).count()))


@bp.patch("")
@auth_required()
def edit_profile():
    """Edita a bio."""
    g.user.bio = ProfileIn(**(request.get_json(silent=True) or {})).bio
    db.session.commit()
    return jsonify(g.user.to_dict())


@bp.put("/movies/<int:mid>/rating")
@auth_required()
def rate(mid):
    """Marca como assistido, com nota e resenha."""
    _movie(mid)
    d = RatingIn(**(request.get_json(silent=True) or {}))
    r = Rating.query.filter_by(user_id=g.user.id, movie_id=mid).first() or Rating(user_id=g.user.id, movie_id=mid)
    r.score, r.review = d.score, d.review or ""
    db.session.add(r)
    w = db.session.get(Watchlist, (g.user.id, mid))
    if w:
        db.session.delete(w)
    _act("rated", mid)
    db.session.commit()
    return jsonify(score=r.score, review=r.review)


@bp.delete("/movies/<int:mid>/rating")
@auth_required()
def unrate(mid):
    """Remove avaliação."""
    Rating.query.filter_by(user_id=g.user.id, movie_id=mid).delete()
    db.session.commit()
    return "", 204


@bp.put("/movies/<int:mid>/watchlist")
@auth_required()
def add_watch(mid):
    """Adiciona à watchlist."""
    _movie(mid)
    if not db.session.get(Watchlist, (g.user.id, mid)):
        db.session.add(Watchlist(user_id=g.user.id, movie_id=mid))
        _act("watchlisted", mid)
        db.session.commit()
    return "", 204


@bp.delete("/movies/<int:mid>/watchlist")
@auth_required()
def del_watch(mid):
    """Remove da watchlist."""
    Watchlist.query.filter_by(user_id=g.user.id, movie_id=mid).delete()
    db.session.commit()
    return "", 204


@bp.get("/ratings")
@auth_required()
def ratings():
    """Histórico de filmes assistidos/avaliados."""
    rs = Rating.query.filter_by(user_id=g.user.id).order_by(Rating.watched_at.desc()).all()
    return jsonify([dict(**r.movie.summary(), score=r.score, review=r.review,
                         watched_at=r.watched_at.isoformat()) for r in rs])


@bp.get("/watchlist")
@auth_required()
def watchlist():
    """Watchlist."""
    ws = Watchlist.query.filter_by(user_id=g.user.id).order_by(Watchlist.added_at.desc()).all()
    return jsonify([w.movie.summary() for w in ws])


@bp.get("/activity")
@auth_required()
def activity():
    """Histórico de atividades."""
    a = Activity.query.filter_by(user_id=g.user.id).order_by(Activity.id.desc()).limit(50)
    return jsonify([x.to_dict() for x in a])


@bp.get("/lists")
@auth_required()
def lists():
    """Listas personalizadas com itens."""
    ls = MovieList.query.filter_by(user_id=g.user.id).order_by(MovieList.id.desc()).all()
    return jsonify([dict(id=l.id, name=l.name, description=l.description,
                         items=[i.movie.summary() for i in sorted(l.items, key=lambda i: i.position)]) for l in ls])


@bp.post("/lists")
@auth_required()
def new_list():
    """Cria lista."""
    d = ListIn(**(request.get_json(silent=True) or {}))
    l = MovieList(user_id=g.user.id, name=d.name, description=d.description)
    db.session.add(l)
    _act("list_created")
    db.session.commit()
    return jsonify(id=l.id, name=l.name), 201


def _own(lid):
    l = db.session.get(MovieList, lid)
    return l if l and l.user_id == g.user.id else abort(404, "Lista não encontrada")


@bp.post("/lists/<int:lid>/items")
@auth_required()
def add_item(lid):
    """Adiciona filme à lista."""
    l = _own(lid)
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
    """Remove filme da lista."""
    _own(lid)
    ListItem.query.filter_by(list_id=lid, movie_id=mid).delete()
    db.session.commit()
    return "", 204


@bp.delete("/lists/<int:lid>")
@auth_required()
def del_list(lid):
    """Exclui lista."""
    db.session.delete(_own(lid))
    db.session.commit()
    return "", 204
