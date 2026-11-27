"""Testes das versões 4 a 9 do roteiro: JWT, perfis, OAuth2 Password, scopes,
refresh token com rotação, sessão com inatividade e auditoria."""
import time

import pytest
from app import create_app
from app.models import AuditLog, UserSession, db


def make(**cfg):
    base = {"SQLALCHEMY_DATABASE_URI": "sqlite://", "TESTING": True, "TMDB_API_KEY": ""}
    return create_app({**base, **cfg})


def token(c, user="demo", pwd="demo12345", **extra):
    """OAuth2 Password (V6): formulário em POST /api/auth/token."""
    r = c.post("/api/auth/token", data={"username": user, "password": pwd, **extra})
    assert r.status_code == 200, r.get_data(as_text=True)
    return r.json


def bearer(t):
    return {"Authorization": f"Bearer {t}"}


def actions(app):
    with app.app_context():
        return [a.action for a in AuditLog.query.order_by(AuditLog.id)]


@pytest.fixture()
def app():
    return make()


@pytest.fixture()
def client(app):
    return app.test_client()


# ---------- V4 / V6: cadastro, JWT e /token ----------
def test_register_returns_token_pair_and_hashes_password(app, client):
    r = client.post("/api/auth/register", json={"username": "ana", "email": "ana@x.com", "password": "senha1234"})
    assert r.status_code == 201 and r.json["access_token"] and r.json["refresh_token"]
    with app.app_context():
        from app.models import User
        assert User.query.filter_by(username="ana").first().password_hash != "senha1234"


def test_oauth2_password_form_and_wrong_password(client):
    d = token(client)
    assert d["token_type"] == "bearer" and d["expires_in"] == 15 * 60 and d["refresh_expires_in"] == 7 * 86400
    r = client.post("/api/auth/token", data={"username": "demo", "password": "errada"})
    assert r.status_code == 401 and r.json["code"] == "invalid_credentials"


# ---------- V5 / V7: perfis e scopes (401 x 403) ----------
def test_401_without_token_and_403_without_scope(client):
    assert client.get("/api/me").status_code == 401
    t = token(client)["access_token"]
    r = client.get("/api/admin/stats", headers=bearer(t))
    assert r.status_code == 403 and r.json["code"] == "insufficient_scope"
    assert client.get("/api/auditoria", headers=bearer(t)).status_code == 403
    ta = token(client, "admin", "admin12345")["access_token"]
    assert client.get("/api/auditoria", headers=bearer(ta)).status_code == 200


def test_scopes_requested_at_login_are_enforced(client):
    t = token(client, scope="registros:read")["access_token"]
    assert client.get("/api/me/watchlist", headers=bearer(t)).status_code == 200
    assert client.put("/api/me/movies/603/watchlist", headers=bearer(t)).status_code == 403


def test_put_rating_needs_create_scope_to_create(client):
    t = token(client, scope="registros:read registros:update")["access_token"]
    r = client.put("/api/me/movies/603/rating", json={"score": 4}, headers=bearer(t))
    assert r.status_code == 403 and "registros:create" in r.json["error"]


def test_role_change_takes_effect_with_old_token(client):
    ta = token(client, "admin", "admin12345")["access_token"]
    demo = token(client, "admin", "admin12345")  # sessão extra do mesmo admin
    uid = client.get("/api/admin/users?q=demo", headers=bearer(ta)).json[0]["id"]
    dt = token(client)["access_token"]
    assert client.get("/api/admin/stats", headers=bearer(dt)).status_code == 403
    assert client.patch(f"/api/admin/users/{uid}", json={"role": "admin"}, headers=bearer(ta)).status_code == 200
    # o token antigo do demo não ganha escopo admin (foi emitido sem ele)
    assert client.get("/api/admin/stats", headers=bearer(dt)).status_code == 403
    assert demo["access_token"]


# ---------- V8: refresh com rotação, logout, access expirado ----------
def test_refresh_rotation_and_reuse_kills_session(app, client):
    d = token(client)
    r = client.post("/api/auth/refresh", json={"refresh_token": d["refresh_token"]})
    assert r.status_code == 200 and r.json["refresh_token"] != d["refresh_token"]
    novo = r.json
    # reutilizar o refresh antigo derruba a sessão inteira
    r2 = client.post("/api/auth/refresh", json={"refresh_token": d["refresh_token"]})
    assert r2.status_code == 401 and r2.json["code"] == "refresh_reused"
    assert client.get("/api/me", headers=bearer(novo["access_token"])).status_code == 401
    assert "auth.refresh_reuse" in actions(app)


def test_refresh_token_is_stored_only_as_hash(app, client):
    d = token(client)
    with app.app_context():
        from app.models import RefreshToken
        assert all(d["refresh_token"] not in (r.token_hash or "") and len(r.token_hash) == 64
                   for r in RefreshToken.query.all())


def test_logout_revokes_session_and_refresh(app, client):
    d = token(client)
    assert client.post("/api/auth/logout", json={"refresh_token": d["refresh_token"]}).status_code == 204
    r = client.get("/api/me", headers=bearer(d["access_token"]))
    assert r.status_code == 401 and r.json["code"] == "session_ended"
    assert client.post("/api/auth/refresh", json={"refresh_token": d["refresh_token"]}).status_code == 401
    assert "auth.logout" in actions(app)


def test_expired_access_token_is_not_audited_as_invalid():
    app = make(ACCESS_MINUTES=-1)
    c = app.test_client()
    d = token(c)
    r = c.get("/api/me", headers=bearer(d["access_token"]))
    assert r.status_code == 401 and r.json["code"] == "token_expired"
    assert "auth.denied" not in actions(app)  # expiração normal não é tentativa inválida


# ---------- V9: inatividade, sid e auditoria ----------
def test_backend_inactivity_limit_and_audit():
    app = make(INACTIVITY_MINUTES=0.01, ACTIVITY_THROTTLE_S=0)
    c = app.test_client()
    d = token(c)
    time.sleep(1)
    r = c.get("/api/me", headers=bearer(d["access_token"]))
    assert r.status_code == 401 and r.json["code"] == "session_inactive"
    assert "auth.session_expired" in actions(app)


def test_refresh_refused_after_inactivity():
    app = make(INACTIVITY_MINUTES=0.01)
    c = app.test_client()
    d = token(c)
    time.sleep(1)
    r = c.post("/api/auth/refresh", json={"refresh_token": d["refresh_token"]})
    assert r.status_code == 401 and r.json["code"] == "session_inactive"


def test_frontend_idle_logout_is_recorded_as_session_expired(app, client):
    d = token(client)
    client.post("/api/auth/logout", json={"refresh_token": d["refresh_token"], "reason": "inatividade"})
    with app.app_context():
        assert UserSession.query.first().end_reason == "inatividade"
    assert "auth.session_expired" in actions(app)
    r = client.get("/api/me", headers=bearer(d["access_token"]))
    assert r.json["code"] == "session_inactive"


def test_tokens_carry_sid_and_invalid_token_is_audited(app, client):
    import jwt
    d = token(client)
    assert jwt.decode(d["access_token"], options={"verify_signature": False})["sid"]
    assert client.get("/api/me", headers=bearer("lixo")).status_code == 401
    assert client.get("/api/me").status_code == 401
    assert actions(app).count("auth.denied") == 2


def test_audit_route_filters_and_has_session_events(app, client):
    d = token(client)
    client.put("/api/me/movies/603/watchlist", headers=bearer(d["access_token"]))
    client.put("/api/me/movies/603/watched", headers=bearer(d["access_token"]))
    client.put("/api/me/movies/603/like", headers=bearer(d["access_token"]))
    ta = token(client, "admin", "admin12345")["access_token"]
    rows = client.get("/api/auditoria?action=watchlist.", headers=bearer(ta)).json
    assert rows and rows[0]["usuario"] == "demo" and "sid=" in rows[0]["detail"]
    acts = actions(app)
    for a in ("auth.login_ok", "watchlist.add", "movie.watched", "movie.like"):
        assert a in acts


def test_deactivated_account_loses_session_immediately(client):
    ta = token(client, "admin", "admin12345")["access_token"]
    d = token(client)
    uid = client.get("/api/admin/users?q=demo", headers=bearer(ta)).json[0]["id"]
    client.patch(f"/api/admin/users/{uid}", json={"active": False}, headers=bearer(ta))
    r = client.get("/api/me", headers=bearer(d["access_token"]))
    assert r.status_code == 401 and r.json["code"] in ("account_disabled", "session_ended")


# ---------- PATCH parcial não apaga campos ----------
def test_partial_patch_keeps_bio_and_avatar(client):
    h = bearer(token(client)["access_token"])
    client.patch("/api/me", json={"bio": "minha bio", "avatar_url": "https://ex.com/a.png"}, headers=h)
    r = client.patch("/api/me", json={"username": "demo_2"}, headers=h)
    assert r.json["bio"] == "minha bio" and r.json["avatar_url"] == "https://ex.com/a.png"


# ---------- Escopo pedido no login e desafio WWW-Authenticate ----------
def test_login_with_disallowed_scope_is_400(client):
    r = client.post("/api/auth/token", data={"username": "demo", "password": "demo12345",
                                            "scope": "registros:read auditoria:read"})
    assert r.status_code == 400 and r.json["code"] == "invalid_scope"
    assert "auditoria:read" in r.json["error"] and "registros:read" not in r.json["error"]


def test_www_authenticate_reports_required_scope(client):
    r = client.get("/api/auditoria")
    assert r.status_code == 401 and r.headers["WWW-Authenticate"] == 'Bearer scope="auditoria:read"'
    t = token(client)["access_token"]
    r = client.get("/api/auditoria", headers=bearer(t))
    assert r.status_code == 403
    assert r.headers["WWW-Authenticate"] == 'Bearer scope="auditoria:read", error="insufficient_scope"'
