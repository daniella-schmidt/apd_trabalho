from django.utils import timezone
from ..models import Movie, Rating, Watchlist, MovieList, ListItem, Activity
from ..schemas import RatingIn, ProfileIn, ListIn, ItemIn
from ..security import api, ApiError


def _movie(mid):
    return Movie.objects.filter(pk=mid).first() or ApiError and (_ for _ in ()).throw(
        ApiError(404, "Filme não encontrado localmente; abra a página do filme primeiro"))


def _own(request, lid):
    return MovieList.objects.filter(pk=lid, user=request.me).first() or (_ for _ in ()).throw(
        ApiError(404, "Lista não encontrada"))


@api("GET", "PATCH", auth="user")
def profile(request):
    """Perfil e contadores (GET) / edição da bio (PATCH)."""
    u = request.me
    if request.method == "PATCH":
        u.bio = ProfileIn(**request.json).bio
        u.save()
        return u.to_dict()
    return {**u.to_dict(), "counts": {"films": Rating.objects.filter(user=u).count(),
                                      "watchlist": Watchlist.objects.filter(user=u).count(),
                                      "lists": MovieList.objects.filter(user=u).count()}}


@api("PUT", "DELETE", auth="user")
def rating(request, mid):
    """Marca como assistido com nota e resenha (PUT) / remove (DELETE)."""
    if request.method == "DELETE":
        Rating.objects.filter(user=request.me, movie_id=mid).delete()
        return None, 204
    m = _movie(mid)
    d = RatingIn(**request.json)
    Rating.objects.update_or_create(user=request.me, movie=m, defaults={
        "score": d.score, "review": d.review or "", "watched_at": timezone.now()})
    Watchlist.objects.filter(user=request.me, movie=m).delete()
    Activity.objects.create(user=request.me, kind="rated", movie=m)
    return {"score": d.score, "review": d.review or ""}


@api("PUT", "DELETE", auth="user")
def watch(request, mid):
    """Adiciona (PUT) ou remove (DELETE) da watchlist."""
    if request.method == "DELETE":
        Watchlist.objects.filter(user=request.me, movie_id=mid).delete()
    else:
        m = _movie(mid)
        _, created = Watchlist.objects.get_or_create(user=request.me, movie=m)
        if created:
            Activity.objects.create(user=request.me, kind="watchlisted", movie=m)
    return None, 204


@api("GET", auth="user")
def ratings(request):
    """Histórico de filmes assistidos/avaliados."""
    rs = Rating.objects.filter(user=request.me).select_related("movie").order_by("-watched_at")
    return [{**r.movie.summary(), "score": r.score, "review": r.review, "watched_at": r.watched_at.isoformat()} for r in rs]


@api("GET", auth="user")
def watchlist(request):
    """Watchlist."""
    return [w.movie.summary() for w in Watchlist.objects.filter(user=request.me).select_related("movie").order_by("-added_at")]


@api("GET", auth="user")
def activity(request):
    """Histórico de atividades."""
    return [a.to_dict() for a in Activity.objects.filter(user=request.me).select_related("movie", "user").order_by("-id")[:50]]


@api("GET", "POST", auth="user")
def lists(request):
    """Listas personalizadas (GET) / cria lista (POST)."""
    if request.method == "POST":
        d = ListIn(**request.json)
        l = MovieList.objects.create(user=request.me, name=d.name, description=d.description)
        Activity.objects.create(user=request.me, kind="list_created")
        return {"id": l.id, "name": l.name}, 201
    ls = MovieList.objects.filter(user=request.me).order_by("-id").prefetch_related("items__movie")
    return [{"id": l.id, "name": l.name, "description": l.description,
             "items": [i.movie.summary() for i in sorted(l.items.all(), key=lambda i: i.position)]} for l in ls]


@api("DELETE", auth="user")
def list_detail(request, lid):
    """Exclui lista."""
    _own(request, lid).delete()
    return None, 204


@api("POST", auth="user")
def list_add(request, lid):
    """Adiciona filme à lista."""
    l = _own(request, lid)
    m = _movie(ItemIn(**request.json).movie_id)
    _, created = ListItem.objects.get_or_create(list=l, movie=m, defaults={"position": l.items.count()})
    if created:
        Activity.objects.create(user=request.me, kind="list_added", movie=m)
    return None, 204


@api("DELETE", auth="user")
def list_remove(request, lid, mid):
    """Remove filme da lista."""
    _own(request, lid)
    ListItem.objects.filter(list_id=lid, movie_id=mid).delete()
    return None, 204
