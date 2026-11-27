import pytest
from app import create_app


@pytest.fixture()
def client():
    app = create_app({"SQLALCHEMY_DATABASE_URI": "sqlite://", "TESTING": True, "TMDB_API_KEY": ""})
    return app.test_client()


def auth(c, u="demo", p="demo12345"):
    t = c.post("/api/auth/token", data={"username": u, "password": p}).json["access_token"]
    return {"Authorization": f"Bearer {t}"}


def test_register_validation(client):
    assert client.post("/api/auth/register", json={"username": "a", "email": "x", "password": "1"}).status_code == 422
    r = client.post("/api/auth/register", json={"username": "ana", "email": "ana@x.com", "password": "senha1234"})
    assert r.status_code == 201
    assert client.post("/api/auth/register", json={"username": "ana", "email": "ana@x.com", "password": "senha1234"}).status_code == 409


def test_login_fail_is_audited(client):
    assert client.post("/api/auth/login", json={"username": "demo", "password": "errada"}).status_code == 401
    logs = client.get("/api/admin/logs?action=auth.login_failed", headers=auth(client, "admin", "admin12345")).json
    assert logs and logs[0]["action"] == "auth.login_failed"


def test_rate_and_watchlist_flow(client):
    h = auth(client, "demo", "demo12345")
    assert client.put("/api/me/movies/603/watchlist", headers=h).status_code == 204
    assert len(client.get("/api/me/watchlist", headers=h).json) == 1
    assert client.put("/api/me/movies/603/rating", json={"score": 4.5}, headers=h).status_code == 200
    assert client.get("/api/me/watchlist", headers=h).json == []
    assert client.put("/api/me/movies/603/rating", json={"score": 9}, headers=h).status_code == 422


def test_degraded_home_and_permissions(client):
    assert client.get("/api/movies/home").json["degraded"] is True
    h = auth(client, "demo", "demo12345")
    assert client.get("/api/admin/stats", headers=h).status_code == 403
    assert client.get("/api/admin/stats").status_code == 401
    assert client.get("/api/admin/stats", headers=auth(client, "admin", "admin12345")).json["users"] == 2


# ---------- Marcação de "visto" consistente ----------
def test_unmark_watched_blocked_when_rated(client):
    h = auth(client, "demo", "demo12345")
    client.put("/api/me/movies/603/rating", json={"score": 4}, headers=h)
    assert client.get("/api/movies/603", headers=h).json["user"]["watched"] is True
    r = client.delete("/api/me/movies/603/watched", headers=h)
    assert r.status_code == 409 and "diário" in r.json["error"]
    assert client.get("/api/movies/603", headers=h).json["user"]["watched"] is True


def test_mark_and_unmark_watched_without_rating(client):
    h = auth(client, "demo", "demo12345")
    assert client.put("/api/me/movies/550/watched", headers=h).status_code == 204
    assert client.get("/api/me", headers=h).json["counts"]["films"] == 1
    assert client.delete("/api/me/movies/550/watched", headers=h).status_code == 204
    assert client.get("/api/movies/550", headers=h).json["user"]["watched"] is False
    assert client.get("/api/me", headers=h).json["counts"]["films"] == 0


# ---------- Curtida com uma fonte de verdade ----------
def test_unlike_updates_latest_diary_entry(client):
    h = auth(client, "demo", "demo12345")
    client.put("/api/me/movies/603/rating", json={"score": 4, "liked": True}, headers=h)
    assert client.get("/api/movies/603", headers=h).json["user"]["liked"] is True
    assert client.delete("/api/me/movies/603/like", headers=h).status_code == 204
    assert client.get("/api/movies/603", headers=h).json["user"]["liked"] is False
    assert client.get("/api/me/ratings", headers=h).json[0]["liked"] is False


# ---------- Remoção de avaliação ----------
def test_delete_rating_removes_all_logs_but_keeps_watched(client):
    h = auth(client, "demo", "demo12345")
    client.put("/api/me/movies/603/rating", json={"score": 3}, headers=h)
    client.post("/api/me/movies/603/rating", json={"score": 5}, headers=h)
    assert len(client.get("/api/me/ratings", headers=h).json) == 2
    assert client.delete("/api/me/movies/603/rating", headers=h).status_code == 204
    u = client.get("/api/movies/603", headers=h).json["user"]
    assert u["rating"] is None and u["watched"] is True
    assert client.get("/api/me/ratings", headers=h).json == []


def test_delete_single_diary_entry_and_ownership(client):
    h = auth(client, "demo", "demo12345")
    client.put("/api/me/movies/603/rating", json={"score": 3}, headers=h)
    client.post("/api/me/movies/603/rating", json={"score": 5}, headers=h)
    logs = client.get("/api/me/ratings", headers=h).json
    latest = logs[0]["log_id"]
    # outro usuário não pode apagar o registro
    ha = auth(client, "admin", "admin12345")
    assert client.delete(f"/api/me/ratings/{latest}", headers=ha).status_code == 404
    assert client.delete(f"/api/me/ratings/{latest}", headers=h).status_code == 204
    assert client.get("/api/movies/603", headers=h).json["user"]["rating"] == 3


# ---------- Validações ----------
def test_invalid_search_params_do_not_crash(client):
    for qs in ("genre=abc", "year=abcd", "year=99999", "sort=xyz", "q=matrix&genre=abc"):
        r = client.get(f"/api/movies/?{qs}")
        assert r.status_code == 200, qs
        assert r.json["degraded"] is True


def test_non_object_json_body_is_400(client):
    assert client.post("/api/auth/login", json=[]).status_code == 400
    assert client.post("/api/auth/login", json="texto").status_code == 400
    assert client.post("/api/auth/login").status_code == 422  # sem corpo: validação acusa os campos


def test_profile_username_and_avatar_validation(client):
    h = auth(client, "demo", "demo12345")
    assert client.patch("/api/me", json={"username": "a b"}, headers=h).status_code == 422
    assert client.patch("/api/me", json={"username": "x|y_z"}, headers=h).status_code == 422
    assert client.patch("/api/me", json={"avatar_url": "javascript:alert(1)"}, headers=h).status_code == 422
    r = client.patch("/api/me", json={"username": "demo_2", "avatar_url": "https://ex.com/a.png"}, headers=h)
    assert r.status_code == 200 and r.json["username"] == "demo_2"


# ---------- Inicialização ----------
def test_auto_init_disabled_and_init_db_command():
    app = create_app({"SQLALCHEMY_DATABASE_URI": "sqlite://", "TESTING": True, "AUTO_INIT": False})
    from sqlalchemy import inspect
    from app.models import db
    with app.app_context():
        assert "users" not in inspect(db.engine).get_table_names()
    res = app.test_cli_runner().invoke(args=["init-db"])
    assert res.exit_code == 0, res.output
    with app.app_context():
        assert "users" in inspect(db.engine).get_table_names()


# ---------- Cache limitado e listas do admin ----------
def test_tmdb_cache_is_bounded(monkeypatch):
    from app.services import tmdb
    monkeypatch.setattr(tmdb, "MAX_ENTRIES", 3)
    monkeypatch.setattr(tmdb, "_cache", {})
    for i in range(10):
        tmdb._store(("k", i), i)
    assert len(tmdb._cache) <= 3 and ("k", 9) in tmdb._cache


def test_admin_lists_show_owner(client):
    h = auth(client, "demo", "demo12345")
    client.post("/api/me/lists", json={"name": "Favoritos"}, headers=h)
    rows = client.get("/api/admin/lists", headers=auth(client, "admin", "admin12345")).json
    assert rows[0]["owner"] == "demo" and rows[0]["name"] == "Favoritos"


# ---------- Datas com fuso (Z) ----------
def test_dates_are_serialized_as_utc(client):
    h = auth(client, "demo", "demo12345")
    client.put("/api/me/movies/603/rating", json={"score": 4}, headers=h)
    assert client.get("/api/me", headers=h).json["created_at"].endswith("Z")
    assert client.get("/api/me/ratings", headers=h).json[0]["watched_at"].endswith("Z")
    assert client.get("/api/me/activity", headers=h).json[0]["created_at"].endswith("Z")
    ha = auth(client, "admin", "admin12345")
    assert client.get("/api/admin/logins", headers=ha).json[0]["quando"].endswith("Z")


# ---------- PUT edita, POST cria novo registro ----------
def test_put_edits_latest_entry_instead_of_duplicating(client):
    h = auth(client, "demo", "demo12345")
    r1 = client.put("/api/me/movies/603/rating", json={"score": 3, "review": "ok"}, headers=h)
    r2 = client.put("/api/me/movies/603/rating", json={"score": 4.5, "review": "melhor"}, headers=h)
    assert r1.status_code == r2.status_code == 200
    assert r1.json["log_id"] == r2.json["log_id"]
    logs = client.get("/api/me/ratings", headers=h).json
    assert len(logs) == 1 and logs[0]["score"] == 4.5 and logs[0]["review"] == "melhor"
    kinds = [a["kind"] for a in client.get("/api/me/activity", headers=h).json]
    assert kinds.count("rated") == 1  # edição não gera atividade nova


def test_post_creates_new_diary_entry(client):
    h = auth(client, "demo", "demo12345")
    client.put("/api/me/movies/603/rating", json={"score": 3}, headers=h)
    r = client.post("/api/me/movies/603/rating", json={"score": 5}, headers=h)
    assert r.status_code == 201
    logs = client.get("/api/me/ratings", headers=h).json
    assert [x["score"] for x in logs] == [5, 3]
    assert client.get("/api/movies/603", headers=h).json["user"]["rating"] == 5
    # PUT seguinte edita o registro mais recente (o do POST)
    client.put("/api/me/movies/603/rating", json={"score": 2}, headers=h)
    assert [x["score"] for x in client.get("/api/me/ratings", headers=h).json] == [2, 3]


def test_put_keeps_liked_when_not_sent(client):
    h = auth(client, "demo", "demo12345")
    client.put("/api/me/movies/603/rating", json={"score": 3, "liked": True}, headers=h)
    client.put("/api/me/movies/603/rating", json={"score": 4}, headers=h)
    assert client.get("/api/me/ratings", headers=h).json[0]["liked"] is True
    assert client.get("/api/movies/603", headers=h).json["user"]["liked"] is True


# ---------- Login por e-mail ----------
def test_login_with_email_case_insensitive(client):
    for ident in ("demo", "demo@cinelog.dev", "Demo@Cinelog.DEV", " demo@cinelog.dev "):
        r = client.post("/api/auth/login", json={"username": ident, "password": "demo12345"})
        assert r.status_code == 200, ident
    assert client.post("/api/auth/login", json={"username": "demo@cinelog.dev", "password": "x"}).status_code == 401
    # e-mail é salvo em minúsculas e o duplicado com outra caixa é barrado
    r = client.post("/api/auth/register", json={"username": "bia", "email": "Bia@X.com", "password": "senha1234"})
    assert r.status_code == 201 and r.json["user"]["email"] == "bia@x.com"
    assert client.post("/api/auth/register", json={"username": "bia2", "email": "BIA@x.com",
                                                   "password": "senha1234"}).status_code == 409


# ---------- Busca com texto respeita sort=rating ----------
def test_text_search_sorted_by_rating(client, monkeypatch):
    from app.services import tmdb
    fake = {"results": [{"id": i, "title": f"F{i}", "vote_average": v} for i, v in ((1, 6.1), (2, 8.7), (3, 7.4))]}
    monkeypatch.setattr(tmdb, "get", lambda path, **kw: fake)
    votes = [r["vote"] for r in client.get("/api/movies/?q=f&sort=rating").json["results"]]
    assert votes == [8.7, 7.4, 6.1]
    assert [r["id"] for r in client.get("/api/movies/?q=f").json["results"]] == [1, 2, 3]


# ---------- Filme inexistente no TMDB é 404, não 502 ----------
def test_tmdb_404_is_not_found(monkeypatch):
    from app.services import tmdb
    app = create_app({"SQLALCHEMY_DATABASE_URI": "sqlite://", "TESTING": True, "TMDB_API_KEY": "x"})
    c = app.test_client()
    resp = type("R", (), {"status_code": 404, "raise_for_status": lambda self: None})()
    monkeypatch.setattr(tmdb.requests, "get", lambda *a, **k: resp)
    monkeypatch.setattr(tmdb, "_cache", {})
    r = c.get("/api/movies/999999999")
    assert r.status_code == 404 and r.json["error"] == "Filme não encontrado"
    h = auth(c, "demo", "demo12345")
    assert c.put("/api/me/movies/999999999/watchlist", headers=h).status_code == 404


# ---------- Filmes vistos do perfil ----------
def test_watched_list_matches_counter(client):
    h = auth(client, "demo", "demo12345")
    client.put("/api/me/movies/550/watched", headers=h)                       # visto sem nota
    client.put("/api/me/movies/603/rating", json={"score": 3}, headers=h)    # avaliado
    client.post("/api/me/movies/603/rating", json={"score": 5}, headers=h)   # rewatch
    films = client.get("/api/me/watched", headers=h).json
    assert sorted(f["id"] for f in films) == [550, 603]                      # sem duplicar
    assert {f["id"]: f["score"] for f in films} == {550: None, 603: 5}       # nota mais recente
    assert client.get("/api/me", headers=h).json["counts"]["films"] == len(films)

def login(c, u="demo", p="demo12345", **kw):
    return c.post("/api/auth/token", data={"username": u, "password": p, "grant_type": "password"}, **kw)


def bearer(t):
    return {"Authorization": f"Bearer {t}"}


def logs(c, acao):
    return c.get(f"/api/auditoria?acao={acao}", headers=auth(c, "admin", "admin12345")).json


# ---------- Fluxo OAuth2 Password ----------
def test_token_endpoint_form_and_json(client):
    r = login(client)
    assert r.status_code == 200
    d = r.json
    assert d["token_type"] == "bearer" and d["expires_in"] == 15 * 60
    assert d["refresh_token"].startswith(d["sid"] + ".") and d["refresh_expires_in"] > 6 * 86400
    assert "auditoria:read" not in d["scope"].split() and "diario:write" in d["scope"].split()
    assert client.post("/api/auth/token", json={"username": "demo", "password": "demo12345"}).status_code == 200
    me = client.get("/api/me", headers=bearer(d["access_token"])).json
    assert me["username"] == "demo" and me["sid"] == d["sid"] and "perfil:read" in me["scopes"]


# ---------- Scopes, 401 x 403 e permissões conferidas no banco ----------
def test_scopes_401_vs_403(client):
    assert client.get("/api/auditoria").status_code == 401                         # sem token
    assert client.get("/api/auditoria", headers=bearer("lixo")).status_code == 401  # token inválido
    r = client.get("/api/auditoria", headers=auth(client))
    assert r.status_code == 403 and "auditoria:read" in r.json["error"]           # autenticado sem scope
    negados = logs(client, "auth.denied")
    assert {x["resultado"] for x in negados} == {"falha"} and len(negados) >= 3
    assert any("motivo=scope" in x["detalhes"] for x in negados)


def test_demoted_admin_loses_admin_scopes_immediately(client):
    tok = login(client, "admin", "admin12345").json["access_token"]
    assert client.get("/api/admin/stats", headers=bearer(tok)).status_code == 200
    from app.models import db, User
    with client.application.app_context():
        User.query.filter_by(username="admin").one().role = "user"
        db.session.commit()
    assert client.get("/api/admin/stats", headers=bearer(tok)).status_code == 403  # mesmo token, papel novo


# ---------- Refresh token com rotação e revogação ----------
def test_refresh_rotation_and_reuse_detection(client):
    d = login(client).json
    r = client.post("/api/auth/refresh", json={"refresh_token": d["refresh_token"]})
    assert r.status_code == 200
    n = r.json
    assert n["sid"] == d["sid"] and n["refresh_token"] != d["refresh_token"]
    assert client.get("/api/me", headers=bearer(n["access_token"])).status_code == 200
    # reapresentar o refresh antigo = possível roubo: a sessão inteira é revogada
    r = client.post("/api/auth/refresh", json={"refresh_token": d["refresh_token"]})
    assert r.status_code == 401 and "reutilizado" in r.json["error"]
    assert client.get("/api/me", headers=bearer(n["access_token"])).status_code == 401
    assert client.post("/api/auth/refresh", json={"refresh_token": n["refresh_token"]}).status_code == 401
    assert logs(client, "auth.refresh_reuse")


def test_logout_revokes_session(client):
    d = login(client).json
    assert client.post("/api/auth/logout", headers=bearer(d["access_token"])).status_code == 200
    assert client.get("/api/me", headers=bearer(d["access_token"])).status_code == 401   # JWT ainda não expirou
    assert client.post("/api/auth/refresh", json={"refresh_token": d["refresh_token"]}).status_code == 401
    assert logs(client, "auth.logout")[0]["recurso_id"] == d["sid"]


def test_expired_access_token_is_renewed_with_refresh():
    from app import create_app
    app = create_app({"SQLALCHEMY_DATABASE_URI": "sqlite://", "TESTING": True, "TMDB_API_KEY": "",
                      "ACCESS_TOKEN_MINUTES": -1})  # access token já nasce expirado
    c = app.test_client()
    d = login(c).json
    r = c.get("/api/me", headers=bearer(d["access_token"]))
    assert r.status_code == 401 and r.json["error"] == "Token expirado"
    assert c.post("/api/auth/refresh", json={"refresh_token": d["refresh_token"]}).status_code == 200


# ---------- Sessão no backend, inatividade e auditoria ----------
def _age_session(client, sid, minutes):
    from datetime import timedelta
    from app.models import db, UserSession
    with client.application.app_context():
        s = db.session.get(UserSession, sid)
        s.last_activity -= timedelta(minutes=minutes)
        db.session.commit()


def test_idle_timeout_is_enforced_by_backend(client):
    d = login(client).json
    assert client.get("/api/me", headers=bearer(d["access_token"])).status_code == 200
    _age_session(client, d["sid"], 31)
    r = client.get("/api/me", headers=bearer(d["access_token"]))
    assert r.status_code == 401 and "inatividade" in r.json["error"]
    assert client.post("/api/auth/refresh", json={"refresh_token": d["refresh_token"]}).status_code == 401
    assert logs(client, "auth.session_timeout")[0]["recurso_id"] == d["sid"]


def test_activity_resets_idle_timer(client):
    d = login(client).json
    _age_session(client, d["sid"], 29)
    assert client.get("/api/me", headers=bearer(d["access_token"])).status_code == 200  # heartbeat
    _age_session(client, d["sid"], 29)
    assert client.get("/api/me", headers=bearer(d["access_token"])).status_code == 200


def test_crud_is_audited_with_resource_and_result(client):
    h = auth(client)
    client.put("/api/me/movies/603/rating", json={"score": 4}, headers=h)
    client.put("/api/me/movies/603/rating", json={"score": 5}, headers=h)
    client.delete("/api/me/ratings/999999", headers=h)
    rows = logs(client, "diario.")
    acoes = [(x["acao"], x["resultado"], x["usuario"]) for x in rows]
    assert ("diario.create", "sucesso", "demo") in acoes and ("diario.update", "sucesso", "demo") in acoes
    assert ("diario.delete", "falha", "demo") in acoes
    criado = next(x for x in rows if x["acao"] == "diario.create")
    assert criado["recurso"] == "diario" and criado["recurso_id"]


def test_auditoria_limit_and_deactivation_ends_sessions(client):
    ha = auth(client, "admin", "admin12345")
    assert len(client.get("/api/auditoria?limite=1", headers=ha).json) == 1
    d = login(client).json
    demo_id = client.get("/api/me", headers=bearer(d["access_token"])).json["id"]
    assert client.patch(f"/api/admin/users/{demo_id}", json={"active": False}, headers=ha).status_code == 200
    assert client.get("/api/me", headers=bearer(d["access_token"])).status_code == 401
    assert client.post("/api/auth/refresh", json={"refresh_token": d["refresh_token"]}).status_code == 401


# ---------- Scope pedido no login, header WWW-Authenticate e auditoria do refresh ----------
def test_requested_scopes_at_login(client):
    r = client.post("/api/auth/token", data={"username": "demo", "password": "demo12345", "scope": "diario:read"})
    assert r.status_code == 200 and r.json["scope"] == "diario:read"
    h = bearer(r.json["access_token"])
    assert client.get("/api/me/ratings", headers=h).status_code == 200
    assert client.put("/api/me/movies/603/watched", headers=h).status_code == 403   # não pediu diario:write
    r = client.post("/api/auth/token", data={"username": "demo", "password": "demo12345", "scope": "auditoria:read"})
    assert r.status_code == 400 and "auditoria:read" in r.json["error"]


def test_www_authenticate_challenge(client):
    r = client.get("/api/auditoria")
    assert r.status_code == 401 and r.headers["WWW-Authenticate"] == 'Bearer scope="auditoria:read"'
    r = client.get("/api/auditoria", headers=auth(client))
    assert r.status_code == 403 and r.headers["WWW-Authenticate"] == 'Bearer scope="auditoria:read"'


def test_refresh_success_and_failure_are_audited(client):
    d = login(client).json
    client.post("/api/auth/refresh", json={"refresh_token": d["refresh_token"]})
    client.post("/api/auth/refresh", json={"refresh_token": "x.y"})
    rows = logs(client, "auth.refresh")
    assert {(x["acao"], x["resultado"]) for x in rows} >= {("auth.refresh", "sucesso"), ("auth.refresh", "falha")}
