"""Camada de integração com o TMDB. A chave existe apenas no backend (.env)."""
import json, time
import requests
from django.conf import settings
from django.utils import timezone
from ..models import Movie, Genre, img


class TMDBError(Exception):
    pass


_cache = {}
TTL = 600


def get(path, **params):
    if not settings.TMDB_API_KEY:
        raise TMDBError("TMDB_API_KEY não configurada")
    ck = (path, tuple(sorted((k, str(v)) for k, v in params.items() if v is not None)))
    hit = _cache.get(ck)
    if hit and time.time() - hit[0] < TTL:
        return hit[1]
    try:
        r = requests.get(settings.TMDB_BASE_URL + path, timeout=6,
                         params={"api_key": settings.TMDB_API_KEY, "language": "pt-BR", **params})
        r.raise_for_status()
    except requests.RequestException as e:
        raise TMDBError(str(e))
    _cache[ck] = (time.time(), r.json())
    return _cache[ck][1]


def summary(x):
    return dict(id=x["id"], title=x.get("title"), poster=img(x.get("poster_path"), "w342"),
                year=(x.get("release_date") or "")[:4], vote=round(x.get("vote_average") or 0, 1),
                genre_ids=x.get("genre_ids", []))


def sync(mid):
    """Busca detalhes no TMDB e persiste localmente."""
    d = get(f"/movie/{mid}", append_to_response="credits")
    cr = d.get("credits", {})
    m, _ = Movie.objects.update_or_create(id=mid, defaults=dict(
        title=d.get("title") or "", original_title=d.get("original_title"), overview=d.get("overview") or "",
        runtime=d.get("runtime"), poster_path=d.get("poster_path"), backdrop_path=d.get("backdrop_path"),
        release_date=d.get("release_date"), vote=d.get("vote_average") or 0,
        director=next((c["name"] for c in cr.get("crew", []) if c.get("job") == "Director"), None),
        cast_json=json.dumps([{"name": c["name"], "character": c.get("character"),
                               "photo": img(c.get("profile_path"), "w185")} for c in cr.get("cast", [])[:12]]),
        fetched_at=timezone.now()))
    m.genres.set([Genre.objects.get_or_create(id=g["id"], defaults={"name": g["name"]})[0] for g in d.get("genres", [])])
    return m
