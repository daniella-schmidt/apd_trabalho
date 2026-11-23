from datetime import timedelta
from django.utils import timezone
from ..models import Movie, Genre, Rating, Watchlist
from ..security import api
from ..services import tmdb
from ..services.tmdb import TMDBError
from ..middleware import jlog
import logging

LISTS = {"trending": "/trending/movie/week", "popular": "/movie/popular",
         "top_rated": "/movie/top_rated", "now_playing": "/movie/now_playing"}


@api("GET")
def home(request):
    """Listas da home (TMDB, com fallback para o banco local)."""
    try:
        data = {k: [tmdb.summary(x) for x in tmdb.get(p)["results"][:18]] for k, p in LISTS.items()}
        data["degraded"] = False
    except TMDBError as e:
        jlog(logging.WARNING, "home fallback local", detail=str(e))
        local = [m.summary() for m in Movie.objects.order_by("-vote")[:18]]
        data = {**{k: local for k in LISTS}, "degraded": True}
    return data


@api("GET")
def genres(request):
    """Gêneros disponíveis."""
    return [{"id": g.id, "name": g.name} for g in Genre.objects.order_by("name")]


@api("GET")
def search(request):
    """Pesquisa e filtros: q, genre, year, sort (popularity|rating)."""
    g = request.GET
    q, genre, year, sort = g.get("q", "").strip(), g.get("genre"), g.get("year"), g.get("sort", "popularity")
    try:
        if q:
            res = [tmdb.summary(x) for x in tmdb.get("/search/movie", query=q, primary_release_year=year)["results"]]
            if genre:
                res = [r for r in res if int(genre) in r["genre_ids"]]
        else:
            data = tmdb.get("/discover/movie", with_genres=genre, primary_release_year=year,
                            sort_by="vote_average.desc" if sort == "rating" else "popularity.desc",
                            **{"vote_count.gte": 200})["results"]
            res = [tmdb.summary(x) for x in data]
        return {"results": res, "degraded": False}
    except TMDBError:
        qs = Movie.objects.all()
        if q:
            qs = qs.filter(title__icontains=q)
        if year:
            qs = qs.filter(release_date__startswith=year)
        if genre:
            qs = qs.filter(genres__id=int(genre))
        qs = qs.order_by("-vote" if sort == "rating" else "title")[:40]
        return {"results": [m.summary() for m in qs], "degraded": True}


@api("GET")
def detail(request, mid):
    """Detalhes do filme (local primeiro; sincroniza com o TMDB se ausente/antigo)."""
    m = Movie.objects.filter(pk=mid).first()
    if not m or not m.fetched_at or timezone.now() - m.fetched_at > timedelta(days=7):
        try:
            m = tmdb.sync(mid)
        except TMDBError:
            if not m:
                raise
    out = m.to_dict()
    if request.me:
        r = Rating.objects.filter(user=request.me, movie=m).first()
        out["user"] = {"rating": r.score if r else None, "review": r.review if r else "",
                       "watchlist": Watchlist.objects.filter(user=request.me, movie=m).exists()}
    return out
