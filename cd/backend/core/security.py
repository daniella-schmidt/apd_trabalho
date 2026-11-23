import json
from datetime import datetime, timedelta, timezone
from functools import wraps
import jwt
from django.conf import settings
from django.contrib.auth.hashers import make_password, check_password
from django.http import HttpResponse, JsonResponse
from .models import User

hash_pw, check_pw = make_password, check_password


class ApiError(Exception):
    def __init__(self, status, msg):
        self.status, self.msg = status, msg


def make_token(u):
    exp = datetime.now(timezone.utc) + timedelta(hours=12)
    return jwt.encode({"sub": str(u.id), "role": u.role, "exp": exp}, settings.SECRET_KEY, "HS256")


def current_user(request):
    h = request.headers.get("Authorization", "")
    if not h.startswith("Bearer "):
        return None
    try:
        data = jwt.decode(h[7:], settings.SECRET_KEY, ["HS256"])
    except jwt.PyJWTError:
        return None
    return User.objects.filter(pk=int(data["sub"]), active=True).first()


def api(*methods, auth=None):
    """Decorador: valida método, autenticação (auth='user'|'admin'), lê JSON e serializa a resposta."""
    def deco(fn):
        @wraps(fn)
        def inner(request, *a, **k):
            if request.method not in methods:
                return JsonResponse({"error": "Método não permitido"}, status=405)
            request.me = current_user(request)
            if auth and not request.me:
                raise ApiError(401, "Autenticação necessária")
            if auth == "admin" and request.me.role != "admin":
                raise ApiError(403, "Permissão insuficiente")
            try:
                request.json = json.loads(request.body or "{}")
            except ValueError:
                request.json = {}
            out = fn(request, *a, **k)
            if isinstance(out, HttpResponse):
                return out
            data, status = out if isinstance(out, tuple) else (out, 200)
            return HttpResponse(status=status) if data is None else JsonResponse(data, status=status, safe=False)
        return inner
    return deco
