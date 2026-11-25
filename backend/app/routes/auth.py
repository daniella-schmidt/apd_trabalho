from flask import Blueprint, jsonify, request
from sqlalchemy import func
from ..models import db, User, Activity, AuditLog
from ..schemas import Register, Login, body
from ..security import hash_pw, check_pw, make_token

bp = Blueprint("auth", __name__, url_prefix="/api/auth")


def _meta(username=""):
    """Formato lido pelo painel admin: user=...|ip=...|ua=..."""
    ip = request.headers.get("X-Forwarded-For", "").split(",")[0].strip() or request.remote_addr or ""
    clean = lambda s, n: s.replace("|", "/").replace("\n", " ")[:n]
    return f"user={clean(username, 40)}|ip={clean(ip, 45)}|ua={clean(request.headers.get('User-Agent', ''), 150)}"


@bp.post("/register")
def register():
    """Cria uma conta de usuário."""
    d = Register(**body())
    email = d.email.lower()
    if User.query.filter((User.username == d.username) | (func.lower(User.email) == email)).first():
        return jsonify(error="Usuário ou e-mail já cadastrado"), 409
    u = User(username=d.username, email=email, password_hash=hash_pw(d.password))
    db.session.add(u)
    db.session.flush()
    db.session.add(Activity(user_id=u.id, kind="joined"))
    db.session.add(AuditLog(actor_id=u.id, action="auth.register", detail=_meta(u.username)))
    db.session.commit()
    return jsonify(token=make_token(u), user=u.to_dict()), 201


@bp.post("/login")
def login():
    """Autentica e devolve um token JWT (registra sucesso e falha)."""
    d = Login(**body())
    ident = d.username.strip()
    # Aceita nome de usuário ou e-mail (e-mail sem diferenciar maiúsculas)
    u = User.query.filter((User.username == ident) | (func.lower(User.email) == ident.lower())).first()
    if not u or not u.active or not check_pw(u.password_hash, d.password):
        db.session.add(AuditLog(actor_id=u.id if u else None, action="auth.login_failed",
                                detail=_meta(d.username)))
        db.session.commit()
        return jsonify(error="Credenciais inválidas"), 401
    db.session.add(AuditLog(actor_id=u.id, action="auth.login_ok", detail=_meta(u.username)))
    db.session.commit()
    return jsonify(token=make_token(u), user=u.to_dict())