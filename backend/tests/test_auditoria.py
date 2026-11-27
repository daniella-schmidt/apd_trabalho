"""Testes da auditoria no formato da V9 (recurso, recurso_id, resultado), do limite de
inatividade enviado ao frontend, de /me sem scope específico e da SECRET_KEY."""
import pytest
from app import create_app
from app.models import classificar


def make(**cfg):
    base = {"SQLALCHEMY_DATABASE_URI": "sqlite://", "TESTING": True, "TMDB_API_KEY": ""}
    return create_app({**base, **cfg})


def token(c, user="demo", pwd="demo12345", **extra):
    r = c.post("/api/auth/token", data={"username": user, "password": pwd, **extra})
    assert r.status_code == 200, r.get_data(as_text=True)
    return r.json


def bearer(t):
    return {"Authorization": f"Bearer {t}"}


@pytest.fixture()
def client():
    return make().test_client()


def auditoria(client, **filtros):
    ta = token(client, "admin", "admin12345")["access_token"]
    qs = "&".join(f"{k}={v}" for k, v in filtros.items())
    r = client.get(f"/api/auditoria?{qs}", headers=bearer(ta))
    assert r.status_code == 200
    return r.json


def test_classificar_eventos():
    assert classificar("auth.login_failed", "user=x") == ("autenticacao", "falha", None)
    assert classificar("auth.logout", "ip=1|sid=ab") == ("sessao", "encerrada", None)
    assert classificar("rating.create", "movie=603|score=4.0") == ("avaliacao", "sucesso", 603)
    assert classificar("rating.delete", "log_id=7|movie=603") == ("avaliacao", "sucesso", 7)
    assert classificar("list.add_item", "list=2|movie=5") == ("lista", "sucesso", 2)
    assert classificar("admin.list_delete", "list=9 Favoritos") == ("lista", "sucesso", 9)
    assert classificar("auth.denied", "path=/api/x|requer=admin:read")[:2] == ("acesso", "negado")


def test_auditoria_tem_recurso_e_resultado(client):
    client.post("/api/auth/login", json={"username": "demo", "password": "errada"})
    d = token(client)["access_token"]
    client.put("/api/me/movies/603/rating", json={"score": 4}, headers=bearer(d))
    rows = auditoria(client)
    falha = next(r for r in rows if r["action"] == "auth.login_failed")
    assert (falha["recurso"], falha["resultado"]) == ("autenticacao", "falha")
    ok = next(r for r in rows if r["action"] == "auth.login_ok")
    assert (ok["recurso"], ok["resultado"]) == ("autenticacao", "sucesso")
    av = next(r for r in rows if r["action"] == "rating.create")
    assert (av["recurso"], av["recurso_id"], av["resultado"]) == ("avaliacao", 603, "sucesso")


def test_acesso_negado_e_filtro_por_resultado(client):
    d = token(client)["access_token"]
    assert client.get("/api/admin/stats", headers=bearer(d)).status_code == 403
    negados = auditoria(client, resultado="negado")
    assert negados and all(r["resultado"] == "negado" for r in negados)
    assert auditoria(client, recurso="avaliacao") == []


def test_login_devolve_limite_de_inatividade():
    c = make(INACTIVITY_MINUTES=20).test_client()
    d = token(c)
    assert d["session_idle_seconds"] == 20 * 60
    r = c.post("/api/auth/refresh", json={"refresh_token": d["refresh_token"]})
    assert r.json["session_idle_seconds"] == 20 * 60


def test_me_nao_exige_scope_especifico(client):
    t = token(client, scope="registros:create")["access_token"]
    assert client.get("/api/me", headers=bearer(t)).status_code == 200
    assert client.get("/api/me/watchlist", headers=bearer(t)).status_code == 403


def test_secret_key_curta_e_recusada():
    with pytest.raises(RuntimeError):
        make(SECRET_KEY="curta")


def test_refresh_reutilizado_derruba_a_sessao(client):
    d = token(client)
    assert client.post("/api/auth/refresh", json={"refresh_token": d["refresh_token"]}).status_code == 200
    r = client.post("/api/auth/refresh", json={"refresh_token": d["refresh_token"]})
    assert r.status_code == 401 and r.json["code"] == "refresh_reused"


def test_me_lista_as_permissoes_do_usuario(client):
    t = token(client)["access_token"]
    me = client.get("/api/me", headers=bearer(t)).json
    assert me["role"] == "user" and "registros:delete" in me["scopes"] and "admin:read" not in me["scopes"]
    assert me["scope_info"]["registros:read"]
    ta = token(client, "admin", "admin12345")["access_token"]
    admin = client.get("/api/me", headers=bearer(ta)).json
    assert {"admin:read", "admin:users", "admin:lists", "auditoria:read"} <= set(admin["scopes"])


def test_me_reflete_o_escopo_pedido_no_login(client):
    t = token(client, scope="registros:read registros:update")["access_token"]
    me = client.get("/api/me", headers=bearer(t)).json
    assert sorted(me["scopes"]) == ["registros:read", "registros:update"]
    assert set(me["scope_info"]) == set(me["scopes"])