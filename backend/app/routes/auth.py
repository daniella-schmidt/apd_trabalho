from flask import Blueprint, jsonify, request
from ..models import db, User, Activity, AuditLog
from ..schemas import Register, Login
from ..security import hash_pw, check_pw, make_token

bp = Blueprint("auth", __name__, url_prefix="/api/auth")


@bp.post("/register")
def register():
    """Cria uma conta de usuário."""
    d = Register(**(request.get_json(silent=True) or {}))
    if User.query.filter((User.username == d.username) | (User.email == d.email)).first():
        return jsonify(error="Usuário ou e-mail já cadastrado"), 409
    u = User(username=d.username, email=d.email, password_hash=hash_pw(d.password))
    db.session.add(u)
    db.session.flush()
    db.session.add(Activity(user_id=u.id, kind="joined"))
    db.session.commit()
    return jsonify(token=make_token(u), user=u.to_dict()), 201


@bp.post("/login")
def login():
    """Autentica e devolve um token JWT."""
    d = Login(**(request.get_json(silent=True) or {}))
    u = User.query.filter_by(username=d.username).first()
    if not u or not u.active or not check_pw(u.password_hash, d.password):
        db.session.add(AuditLog(action="auth.login_failed", detail=d.username[:60]))
        db.session.commit()
        return jsonify(error="Credenciais inválidas"), 401
    return jsonify(token=make_token(u), user=u.to_dict())
