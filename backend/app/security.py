from datetime import datetime, timedelta, timezone
from functools import wraps
import jwt
from flask import current_app, g, request, abort
from werkzeug.security import generate_password_hash, check_password_hash
from .models import db, User

hash_pw, check_pw = generate_password_hash, check_password_hash


def make_token(u):
    exp = datetime.now(timezone.utc) + timedelta(hours=12)
    return jwt.encode({"sub": str(u.id), "role": u.role, "exp": exp}, current_app.config["SECRET_KEY"], "HS256")


def _user():
    h = request.headers.get("Authorization", "")
    if not h.startswith("Bearer "):
        return None
    try:
        data = jwt.decode(h[7:], current_app.config["SECRET_KEY"], ["HS256"])
    except jwt.PyJWTError:
        return None
    u = db.session.get(User, int(data["sub"]))
    return u if u and u.active else None


def optional_user():
    return _user()


def auth_required(role=None):
    def deco(fn):
        @wraps(fn)
        def inner(*a, **k):
            u = _user()
            if not u:
                abort(401, "Autenticação necessária")
            if role and u.role != role:
                abort(403, "Permissão insuficiente")
            g.user = u
            return fn(*a, **k)
        return inner
    return deco
