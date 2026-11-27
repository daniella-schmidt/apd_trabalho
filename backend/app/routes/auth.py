from flask import Blueprint, current_app, jsonify, request
from sqlalchemy import func
from ..models import db, User, Activity, AuditLog, UserSession, RefreshToken, utcnow
from ..schemas import Register, Login, RefreshIn, body
from ..security import (hash_pw, check_pw, start_session, token_response, new_refresh, end_session,
                        check_session, session_from_access, hash_token, scopes_for, audit, kv,
                        client_ip, ApiError, END_MESSAGES)

bp = Blueprint("auth", __name__, url_prefix="/api/auth")


def _meta(username=""):
    """Formato lido pelo painel admin: user=...|ip=...|ua=..."""
    clean = lambda s, n: s.replace("|", "/").replace("\n", " ")[:n]
    return f"user={clean(username, 40)}|ip={clean(client_ip(), 45)}|ua={clean(request.headers.get('User-Agent', ''), 150)}"


@bp.post("/register")
def register():
    """Cria uma conta de usuário e já abre a sessão (devolve access e refresh token)."""
    d = Register(**body())
    email = d.email.lower()
    if User.query.filter((User.username == d.username) | (func.lower(User.email) == email)).first():
        return jsonify(error="Usuário ou e-mail já cadastrado"), 409
    u = User(username=d.username, email=email, password_hash=hash_pw(d.password))
    db.session.add(u)
    db.session.flush()
    data, s = start_session(u)
    db.session.add(Activity(user_id=u.id, kind="joined"))
    db.session.add(AuditLog(actor_id=u.id, action="auth.register", detail=f"{_meta(u.username)}|sid={s.id}"))
    db.session.commit()
    return jsonify(data), 201


def _creds():
    """Aceita o formulário do OAuth2 Password (x-www-form-urlencoded) ou JSON."""
    if request.is_json:
        d = Login(**body())
        return d.username, d.password, d.scope
    f = request.form
    return f.get("username", ""), f.get("password", ""), f.get("scope", "")


def _login():
    username, password, scope = _creds()
    ident = username.strip()
    # Aceita nome de usuário ou e-mail (e-mail sem diferenciar maiúsculas)
    u = User.query.filter((User.username == ident) | (func.lower(User.email) == ident.lower())).first() if ident else None
    if not u or not u.active or not check_pw(u.password_hash, password):
        db.session.add(AuditLog(actor_id=u.id if u else None, action="auth.login_failed", detail=_meta(username)))
        db.session.commit()
        return jsonify(error="Credenciais inválidas", code="invalid_credentials"), 401
    data, s = start_session(u, scope.split() or None)
    db.session.add(AuditLog(actor_id=u.id, action="auth.login_ok", detail=f"{_meta(u.username)}|sid={s.id}"))
    db.session.commit()
    return jsonify(data)


@bp.post("/token")
def token():
    """OAuth2 Password (V6): POST /token com username, password (e scope opcional) em formulário.
    Devolve access token (15 min), refresh token (7 dias) e os escopos concedidos."""
    return _login()


@bp.post("/login")
def login():
    """Mesmo fluxo de /token, aceitando JSON (usado pelo frontend antigo e pelos testes)."""
    return _login()


@bp.post("/refresh")
def refresh():
    """Troca um refresh token válido por um novo par de tokens (rotação).
    O refresh antigo é revogado; reutilizá-lo encerra a sessão inteira."""
    raw = RefreshIn(**body()).refresh_token
    row = RefreshToken.query.filter_by(token_hash=hash_token(raw)).first()
    if not row:
        raise ApiError(401, "Refresh token inválido", "refresh_invalid")
    s = db.session.get(UserSession, row.sid)
    u = db.session.get(User, s.user_id)

    if row.revoked_at:
        if row.replaced_by is None:  # revogado por logout/encerramento da sessão
            check_session(s)
            raise ApiError(401, "Refresh token revogado", "refresh_invalid")
        # Já foi rotacionado e alguém o apresentou de novo: possível vazamento -> derruba a sessão
        end_session(s, "reuso")
        audit("auth.refresh_reuse", kv(ip=client_ip()), actor_id=u.id, commit=True)
        raise ApiError(401, END_MESSAGES["reuso"], "refresh_reused")

    if row.expires_at <= utcnow():
        raise ApiError(401, "Refresh token expirado", "refresh_expired")
    check_session(s)  # sessão encerrada ou parada por mais que o limite de inatividade
    if not u.active:
        end_session(s, "desativada")
        db.session.commit()
        raise ApiError(401, END_MESSAGES["desativada"], "account_disabled")

    # Reivindica o token de forma atômica: se duas requisições chegarem juntas com o mesmo refresh,
    # só uma consegue revogá-lo; a outra é tratada como reutilização.
    ganhou = RefreshToken.query.filter_by(id=row.id, revoked_at=None).update(
        {"revoked_at": utcnow()}, synchronize_session=False)
    if not ganhou:
        end_session(s, "reuso")
        audit("auth.refresh_reuse", kv(ip=client_ip()), actor_id=u.id, commit=True)
        raise ApiError(401, END_MESSAGES["reuso"], "refresh_reused")
    novo_raw, novo = new_refresh(s.id)
    db.session.flush()
    row.replaced_by = novo.id
    s.last_activity = utcnow()
    # Os escopos da sessão são preservados, limitados ao que o perfil permite agora (V7)
    escopos = [x for x in s.scope.split() if x in scopes_for(u.role)]
    audit("auth.refresh", kv(ip=client_ip(), sid=s.id), actor_id=u.id)
    db.session.commit()
    return jsonify(token_response(u, s, escopos, novo_raw))


@bp.post("/logout")
def logout():
    """Encerra a sessão: revoga os refresh tokens e faz o backend recusar os access tokens do `sid`.
    Identifica a sessão pelo refresh token (corpo) ou pelo access token (cabeçalho), mesmo expirado."""
    s = None
    d = body()
    raw = d.get("refresh_token")
    # O contador do frontend envia reason="inatividade" quando o limite zera: vira "sessão expirada" na auditoria
    motivo = "inatividade" if d.get("reason") == "inatividade" else "logout"
    if isinstance(raw, str):
        row = RefreshToken.query.filter_by(token_hash=hash_token(raw)).first()
        s = db.session.get(UserSession, row.sid) if row else None
    if not s:
        h = request.headers.get("Authorization", "")
        if h.startswith("Bearer "):
            s = session_from_access(h[7:])
    if s and not s.ended_at:
        end_session(s, motivo)
        if motivo == "inatividade":
            audit("auth.session_expired", kv(ip=client_ip(), sid=s.id, origem="contador_frontend",
                                             limite_min=current_app.config["INACTIVITY_MINUTES"]), actor_id=s.user_id)
        else:
            audit("auth.logout", kv(ip=client_ip(), sid=s.id), actor_id=s.user_id)
        db.session.commit()
    return "", 204