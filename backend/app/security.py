"""Autenticação e autorização.

V4  hash de senha + JWT Bearer
V5  perfis (RBAC): admin e user
V7  scopes por rota (401 = não autenticado, 403 = sem permissão)
V8  access token curto (15 min) + refresh token opaco (7 dias), com hash guardado e rotação
V9  sessão controlada pelo backend: `sid` nos tokens, limite de inatividade (30 min),
    revogação no logout e auditoria dos eventos de sessão
"""
import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from functools import wraps

import jwt
from flask import current_app, g, request
from werkzeug.security import generate_password_hash, check_password_hash

from .models import db, User, UserSession, RefreshToken, AuditLog, utcnow

hash_pw, check_pw = generate_password_hash, check_password_hash

# ---------- Scopes (V7) ----------
USER_SCOPES = ("registros:read", "registros:create", "registros:update", "registros:delete")
ADMIN_SCOPES = USER_SCOPES + ("admin:read", "admin:users", "admin:lists", "auditoria:read")


# Descrição de cada permissão (mostrada no perfil do usuário)
SCOPES = {
    "registros:read": "Consultar seus registros (diário, watchlist, listas)",
    "registros:create": "Criar registros (visto, avaliação, curtida, watchlist, listas)",
    "registros:update": "Editar avaliações e o perfil",
    "registros:delete": "Excluir registros",
    "admin:read": "Ver o painel administrativo",
    "admin:users": "Alterar perfil e ativação de usuários",
    "admin:lists": "Excluir listas de qualquer usuário",
    "auditoria:read": "Consultar a auditoria",
}


def scopes_for(role):
    """Permissões vigentes de um perfil. Perfil desconhecido recebe só as de usuário comum."""
    return list(ADMIN_SCOPES if role == "admin" else USER_SCOPES)


class ApiError(Exception):
    """Erro de autenticação/autorização com `code` legível pelo frontend."""

    def __init__(self, status, message, code, scope=""):
        super().__init__(message)
        self.status, self.message, self.code = status, message, code
        self.scope = scope  # scopes exigidos pela rota, enviados no header WWW-Authenticate


END_MESSAGES = {
    "logout": "Sessão encerrada",
    "inatividade": "Sessão encerrada por inatividade",
    "desativada": "Conta desativada",
    "reuso": "Sessão encerrada por segurança (refresh token reutilizado)",
}


def _cfg(key):
    return current_app.config[key]


def hash_token(raw):
    return hashlib.sha256(raw.encode()).hexdigest()


def client_ip():
    return (request.headers.get("X-Forwarded-For", "").split(",")[0].strip() or request.remote_addr or "")[:45]


# ---------- Auditoria (V9) ----------
def kv(**campos):
    """Monta 'chave=valor|chave=valor' (valores sem '|' nem quebra de linha)."""
    return "|".join(f"{k}={str(v).replace('|', '/').replace(chr(10), ' ')}" for k, v in campos.items())


def audit(action, detail="", actor_id=None, commit=False):
    """Registra um evento em AuditLog. Sem commit, grava junto com a transação da rota."""
    if actor_id is None and g.get("user") is not None:
        actor_id = g.user.id
    if g.get("sid") and "sid=" not in detail:
        detail = f"{detail}|sid={g.sid}" if detail else f"sid={g.sid}"
    db.session.add(AuditLog(actor_id=actor_id, action=action, detail=detail[:500]))
    if commit:
        db.session.commit()


# ---------- Tokens ----------
def make_access(u, sid, scopes):
    agora = datetime.now(timezone.utc)
    exp = agora + timedelta(minutes=_cfg("ACCESS_MINUTES"))
    payload = {"sub": str(u.id), "role": u.role, "scopes": scopes, "sid": sid,
               "typ": "access", "iat": agora, "exp": exp}
    return jwt.encode(payload, _cfg("SECRET_KEY"), "HS256")


def new_refresh(sid):
    """Gera um refresh token aleatório; guarda apenas o hash. Devolve (token_em_claro, linha)."""
    raw = secrets.token_urlsafe(48)
    row = RefreshToken(sid=sid, token_hash=hash_token(raw),
                       expires_at=utcnow() + timedelta(days=_cfg("REFRESH_DAYS")))
    db.session.add(row)
    return raw, row


def token_response(u, s, scopes, refresh_raw):
    access = make_access(u, s.id, scopes)
    return dict(access_token=access, token=access,  # `token`: nome antigo, mantido por compatibilidade
                refresh_token=refresh_raw, token_type="bearer",
                expires_in=_cfg("ACCESS_MINUTES") * 60,
                refresh_expires_in=_cfg("REFRESH_DAYS") * 86400,  # o frontend usa para mostrar a validade do refresh
                session_idle_seconds=int(_cfg("INACTIVITY_MINUTES") * 60),  # limite de inatividade (contador do frontend)
                scope=" ".join(scopes), user=u.to_dict())


def start_session(u, requested=None):
    """Abre a sessão e emite o par de tokens. Não faz commit. Devolve (resposta, sessão)."""
    allowed = scopes_for(u.role)
    # Sem pedido: todos os escopos do perfil. Pedido com algum escopo não permitido: 400.
    negados = [s for s in (requested or []) if s not in allowed]
    if negados:
        raise ApiError(400, f"Escopos não permitidos para este perfil: {', '.join(negados)}", "invalid_scope")
    scopes = [s for s in allowed if s in requested] if requested else allowed
    s = UserSession(id=uuid.uuid4().hex, user_id=u.id, scope=" ".join(scopes))
    db.session.add(s)
    raw, _ = new_refresh(s.id)
    return token_response(u, s, scopes, raw), s


def make_token(u):
    """Compatibilidade: abre uma sessão e devolve só o access token."""
    data, _ = start_session(u)
    db.session.commit()
    return data["access_token"]


def session_from_access(token):
    """Sessão de um access token, mesmo expirado (usado só no logout)."""
    try:
        data = jwt.decode(token, _cfg("SECRET_KEY"), ["HS256"], options={"verify_exp": False})
        sid = data.get("sid")
        return db.session.get(UserSession, sid) if isinstance(sid, str) else None
    except jwt.PyJWTError:
        return None


# ---------- Sessão (V9) ----------
def end_session(s, reason):
    """Encerra a sessão e revoga todos os refresh tokens dela. Não faz commit."""
    if s.ended_at:
        return
    s.ended_at = utcnow()
    s.end_reason = reason
    RefreshToken.query.filter_by(sid=s.id, revoked_at=None).update({"revoked_at": s.ended_at})


def end_user_sessions(user_id, reason):
    for s in UserSession.query.filter_by(user_id=user_id, ended_at=None).all():
        end_session(s, reason)


def check_session(s):
    """Levanta 401 se a sessão foi encerrada ou passou do limite de inatividade."""
    if s.ended_at:
        inativa = s.end_reason == "inatividade"
        raise ApiError(401, END_MESSAGES.get(s.end_reason, "Sessão encerrada"),
                       "session_inactive" if inativa else "session_ended")
    limite = timedelta(minutes=_cfg("INACTIVITY_MINUTES"))
    if utcnow() - s.last_activity > limite:
        end_session(s, "inatividade")
        audit("auth.session_expired", kv(user_id=s.user_id, ip=client_ip(), limite_min=_cfg("INACTIVITY_MINUTES")),
              actor_id=s.user_id, commit=True)
        raise ApiError(401, END_MESSAGES["inatividade"], "session_inactive")


def _touch(s):
    agora = utcnow()
    if (agora - s.last_activity).total_seconds() >= _cfg("ACTIVITY_THROTTLE_S"):
        s.last_activity = agora
        db.session.commit()


def _negar(motivo, msg, code):
    """401 por token ausente ou inválido: fica na auditoria como acesso negado (V9).
    A expiração normal do access token NÃO passa por aqui (não é tentativa inválida)."""
    audit("auth.denied", kv(path=request.path, method=request.method, motivo=motivo, ip=client_ip()), commit=True)
    return ApiError(401, msg, code)


def _authenticate(required=True):
    h = request.headers.get("Authorization", "")
    if not h.startswith("Bearer "):
        if required:
            raise _negar("token_ausente", "Autenticação necessária", "missing_token")
        return None
    invalido = lambda: _negar("token_invalido", "Token inválido", "invalid_token")
    try:
        data = jwt.decode(h[7:], _cfg("SECRET_KEY"), ["HS256"])
        uid = int(data["sub"])
    except jwt.ExpiredSignatureError:
        raise ApiError(401, "Access token expirado", "token_expired")
    except (jwt.PyJWTError, KeyError, ValueError, TypeError):
        raise invalido()
    sid = data.get("sid")
    if data.get("typ") != "access" or not isinstance(sid, str):
        raise invalido()
    s, u = db.session.get(UserSession, sid), db.session.get(User, uid)
    if not s or not u or s.user_id != u.id:
        raise invalido()
    check_session(s)
    if not u.active:
        end_session(s, "desativada")
        db.session.commit()
        raise ApiError(401, END_MESSAGES["desativada"], "account_disabled")
    _touch(s)
    # Interseção: o que o token declara, o que foi concedido no login e o que o perfil permite HOJE
    # (se o admin rebaixar alguém, o efeito é imediato, mesmo com token antigo).
    permitidos, concedidos = set(scopes_for(u.role)), set(s.scope.split())
    g.user, g.sid = u, s.id
    g.scopes = [x for x in data.get("scopes", []) if x in permitidos and x in concedidos]
    return u


def optional_user():
    """Usuário do token, se houver. Token enviado porém inválido/expirado levanta 401."""
    return _authenticate(required=False)


def auth_required(role=None, scopes=()):
    """Exige token válido; `role` restringe o perfil e `scopes` lista permissões exigidas pela rota."""
    def deco(fn):
        @wraps(fn)
        def inner(*a, **k):
            exigidos = " ".join(scopes)
            try:
                u = _authenticate()
            except ApiError as e:
                e.scope = exigidos  # o 401 também informa o que a rota exige
                raise
            falta = None
            if role and u.role != role:
                falta = f"perfil {role}"
            else:
                falta = next((s for s in scopes if s not in g.scopes), None)
            if falta:
                audit("auth.denied", kv(path=request.path, method=request.method, requer=falta, ip=client_ip()),
                      commit=True)
                msg = f"Permissão insuficiente: requer '{falta}'" if ":" in falta else "Permissão insuficiente"
                raise ApiError(403, msg, "insufficient_scope", exigidos)
            return fn(*a, **k)
        return inner
    return deco