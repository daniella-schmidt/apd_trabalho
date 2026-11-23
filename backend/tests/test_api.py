import pytest
from app import create_app


@pytest.fixture()
def client():
    app = create_app({"SQLALCHEMY_DATABASE_URI": "sqlite://", "TESTING": True, "TMDB_API_KEY": ""})
    return app.test_client()


def auth(c, u, p):
    t = c.post("/api/auth/login", json={"username": u, "password": p}).json["token"]
    return {"Authorization": f"Bearer {t}"}


def test_register_validation(client):
    assert client.post("/api/auth/register", json={"username": "a", "email": "x", "password": "1"}).status_code == 422
    r = client.post("/api/auth/register", json={"username": "ana", "email": "ana@x.com", "password": "senha1234"})
    assert r.status_code == 201
    assert client.post("/api/auth/register", json={"username": "ana", "email": "ana@x.com", "password": "senha1234"}).status_code == 409


def test_login_fail_is_audited(client):
    assert client.post("/api/auth/login", json={"username": "demo", "password": "errada"}).status_code == 401
    assert client.get("/api/admin/logs", headers=auth(client, "admin", "admin12345")).json[0]["action"] == "auth.login_failed"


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
