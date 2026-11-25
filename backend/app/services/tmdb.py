"""Camada de integração com o TMDB. A chave existe apenas no backend."""
import json, time

import requests
from flask import current_app
from ..models import db, Movie, Genre, img, utcnow


class TMDBError(Exception):
    pass


class TMDBNotFound(TMDBError):
    """O TMDB respondeu 404: o recurso não existe (não é indisponibilidade)."""


_cache = {}
TTL = 600
MAX_ENTRIES = 500


def _store(ck, value):
    """Grava no cache em memória sem deixá-lo crescer indefinidamente."""
    if len(_cache) >= MAX_ENTRIES:
        agora = time.time()
        for k in [k for k, (t, _) in _cache.items() if agora - t >= TTL]:
            del _cache[k]
        while len(_cache) >= MAX_ENTRIES:  # ainda cheio: descarta os mais antigos
            del _cache[min(_cache, key=lambda k: _cache[k][0])]
    _cache[ck] = (time.time(), value)
    return value


def get(path, **params):
    key = current_app.config["TMDB_API_KEY"]
    if not key:
        raise TMDBError("TMDB_API_KEY não configurada")
    ck = (path, tuple(sorted((k, str(v)) for k, v in params.items() if v is not None)))
    hit = _cache.get(ck)
    if hit and time.time() - hit[0] < TTL:
        return hit[1]
    try:
        r = requests.get(current_app.config["TMDB_BASE_URL"] + path, timeout=6,
                         params={"api_key": key, "language": "pt-BR", **params})
        if r.status_code == 404:
            raise TMDBNotFound("Não encontrado no TMDB")
        r.raise_for_status()
    except requests.RequestException as e:
        raise TMDBError(str(e))
    return _store(ck, r.json())


def summary(x):
    return dict(id=x["id"], title=x.get("title"), poster=img(x.get("poster_path"), "w342"),
                year=(x.get("release_date") or "")[:4], vote=round(x.get("vote_average") or 0, 1),
                genre_ids=x.get("genre_ids", []))


def sync(mid):
    """Busca detalhes no TMDB e persiste localmente (cache em banco)."""
    d = get(f"/movie/{mid}", append_to_response="credits")
    m = db.session.get(Movie, mid) or Movie(id=mid)
    m.title, m.original_title = d.get("title"), d.get("original_title")
    m.overview, m.runtime = d.get("overview") or "", d.get("runtime")
    m.poster_path, m.backdrop_path = d.get("poster_path"), d.get("backdrop_path")
    m.release_date, m.vote = d.get("release_date"), d.get("vote_average") or 0
    m.genres = [db.session.get(Genre, g["id"]) or Genre(id=g["id"], name=g["name"]) for g in d.get("genres", [])]
    cr = d.get("credits", {})
    m.director = next((c["name"] for c in cr.get("crew", []) if c.get("job") == "Director"), None)
    m.cast_json = json.dumps([{"name": c["name"], "character": c.get("character"),
                               "photo": img(c.get("profile_path"), "w185")} for c in cr.get("cast", [])[:12]])
    m.fetched_at = utcnow()
    db.session.add(m)
    db.session.commit()
    return m
