from flask import Blueprint, jsonify, request
from sqlalchemy import func
from ..models import db, User, Activity, UserSession
from ..schemas import Register, Login, body
from ..security import (hash_pw, check_pw, open_session, token_response, rotate_refresh,
                        revoke, audit, decode_access, session_from_refresh, scopes_for_token)

bp = Blueprint("auth", __name__, url_prefix="/api/auth")


def _meta(username=""):
    """Formato lido pelo painel admin: user=...|ip=...|ua=..."""
    ip = request.headers.get("X-Forwarded-For", "").split(",")[0].strip() or request.remote_addr or ""
    clean = lambda s, n: s.replace("|", "/").replace("\n", " ")[:n]
    return f"user={clean(username, 40)}|ip={clean(ip, 45)}|ua={clean(request.headers.get('User-Agent', ''), 150)}"


def _payload():
    """Aceita formulário (padrão OAuth2 Password) ou JSON."""
    return request.form.to_dict() if request.form else body()


@bp.post("/register")
def register():
    """Cria uma conta de usuário e já abre uma sessão."""
    d = Register(**body())
    email = d.email.lower()
    if User.query.filter((User.username == d.username) | (func.lower(User.email) == email)).first():
        return jsonify(error="Usuário ou e-mail já cadastrado"), 409
    u = User(username=d.username, email=email, password_hash=hash_pw(d.password))
    db.session.add(u)
    db.session.flush()
    db.session.add(Activity(user_id=u.id, kind="joined"))
    s, refresh = open_session(u)
    audit("auth.register", actor_id=u.id, resource="usuario", resource_id=u.id, detail=_meta(u.username))
    db.session.commit()
    return jsonify(token_response(u, s, refresh)), 201


@bp.post("/token")
def token():
    """Login no padrão OAuth2 Password: username (ou e-mail), password e scope opcional, por
    formulário ou JSON. Devolve access_token (curto), refresh_token (longo), scopes e o sid."""
    p = _payload()
    d = Login(**p)
    ident = d.username.strip()
    # Aceita nome de usuário ou e-mail (e-mail sem diferenciar maiúsculas)
    u = User.query.filter((User.username == ident) | (func.lower(User.email) == ident.lower())).first()
    if not u or not u.active or not check_pw(u.password_hash, d.password):
        audit("auth.login_failed", result="falha", actor_id=u.id if u else None, resource="usuario",
              resource_id=u.id if u else None, detail=_meta(d.username))
        db.session.commit()
        return jsonify(error="Credenciais inválidas"), 401
    # campo "scope" do OAuth2 (separado por espaços): permite pedir só parte das permissões
    s, refresh = open_session(u, scopes_for_token(u.role, str(p.get("scope") or "").split()))
    audit("auth.login_ok", actor_id=u.id, resource="sessao", resource_id=s.id, detail=_meta(u.username))
    db.session.commit()
    return jsonify(token_response(u, s, refresh))


# Alias mantido por compatibilidade
bp.add_url_rule("/login", "login", token, methods=["POST"])


@bp.post("/refresh")
def refresh():
    """Troca um refresh token válido por um novo par de tokens (rotação). Mantém o mesmo sid."""
    u, s, new_refresh = rotate_refresh(_payload().get("refresh_token"))
    db.session.commit()
    return jsonify(token_response(u, s, new_refresh))


@bp.post("/logout")
def logout():
    """Encerra a sessão no servidor (revoga o refresh token e invalida os access tokens dela).
    Aceita o access token mesmo expirado (a assinatura é conferida) ou o refresh token."""
    data, _ = decode_access(verify_exp=False)
    p = _payload()
    s = db.session.get(UserSession, data["sid"]) if data else session_from_refresh(p.get("refresh_token"))
    # motivo informado pelo frontend: saída normal ou contador local de inatividade
    motivo = "inatividade" if p.get("motivo") == "inatividade" else "logout"
    if s and not s.revoked_at:
        revoke(s, motivo)
        audit("auth.logout", actor_id=s.user_id, resource="sessao", resource_id=s.id, detail=f"motivo={motivo}")
        db.session.commit()
    return jsonify(mensagem="Sessão encerrada")
