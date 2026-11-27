"""Autenticação e autorização da API.

- Senhas guardadas com hash (Werkzeug)
- Papéis user/admin, que definem as permissões (scopes)
- Login no padrão OAuth2 Password (POST /auth/token)
- Scopes no JWT exigidos por rota: 401 = não autenticado, 403 = sem permissão
- Access token curto + refresh token com rotação e revogação
- Sessão no banco (sid no JWT), limite de inatividade validado no servidor
  e auditoria dos acessos negados
"""
import hashlib
import hmac
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from functools import wraps

import jwt
from flask import current_app, g, request, abort
from werkzeug.security import generate_password_hash, check_password_hash

from .models import db, User, AuditLog, UserSession, utcnow

hash_pw, check_pw = generate_password_hash, check_password_hash

# ---------- Scopes (permissões por papel) ----------
USER_SCOPES = ("perfil:read", "perfil:write", "diario:read", "diario:write", "listas:read", "listas:write")
ADMIN_SCOPES = USER_SCOPES + ("admin:read", "admin:write", "auditoria:read")


def scopes_for(role):
    """Permissões que o papel ATUAL do usuário permite (conferidas a cada requisição)."""
    return ADMIN_SCOPES if role == "admin" else USER_SCOPES


# ---------- Auditoria ----------
def audit(action, *, result="sucesso", resource=None, resource_id=None, detail="", actor_id=None):
    """Adiciona um registro à sessão atual do banco. Quem chama faz o commit, assim a
    operação e o seu log são confirmados juntos (ou nenhum dos dois)."""
    if actor_id is None and g.get("user") is not None:
        actor_id = g.user.id
    db.session.add(AuditLog(actor_id=actor_id, action=action, result=result, resource=resource,
                            resource_id=None if resource_id is None else str(resource_id),
                            detail=(detail or "")[:500]))


# ---------- Tokens e sessão ----------
def _cfg(k):
    return current_app.config[k]


def _hash(secret):
    return hashlib.sha256(secret.encode()).hexdigest()


def _new_refresh(s):
    """Gera um refresh token novo para a sessão e guarda só o hash (rotação)."""
    secret = secrets.token_urlsafe(32)
    s.refresh_hash = _hash(secret)
    return f"{s.id}.{secret}"  # o sid na frente permite achar a sessão e detectar reuso


def scopes_for_token(role, requested):
    """Scopes concedidos no login: sem pedido, todos os do papel; pedido com algum
    scope não permitido ao papel é recusado com 400."""
    allowed = scopes_for(role)
    asked = [x for x in dict.fromkeys(requested or []) if x]
    if not asked:
        return list(allowed)
    denied = [x for x in asked if x not in allowed]
    if denied:
        abort(400, f"Escopos não permitidos para este perfil: {', '.join(denied)}")
    return asked


def open_session(u, scopes=None):
    """Cria a sessão do login: sid novo, scopes concedidos e validade do refresh token."""
    s = UserSession(id=uuid.uuid4().hex, user_id=u.id, scopes=" ".join(scopes or scopes_for(u.role)),
                    refresh_expires_at=utcnow() + timedelta(days=_cfg("REFRESH_TOKEN_DAYS")),
                    last_activity=utcnow())
    refresh = _new_refresh(s)
    db.session.add(s)
    return s, refresh


def make_access(u, s):
    now = datetime.now(timezone.utc)
    return jwt.encode({"sub": str(u.id), "role": u.role, "scope": s.scopes, "sid": s.id, "type": "access",
                       "iat": now, "exp": now + timedelta(minutes=_cfg("ACCESS_TOKEN_MINUTES"))},
                      _cfg("SECRET_KEY"), "HS256")


def token_response(u, s, refresh):
    """Resposta padrão OAuth2 (access_token + token_type) com os dados da sessão."""
    return dict(access_token=make_access(u, s), token_type="bearer",
                expires_in=_cfg("ACCESS_TOKEN_MINUTES") * 60,
                refresh_token=refresh,
                refresh_expires_in=int((s.refresh_expires_at - utcnow()).total_seconds()),
                idle_timeout=_cfg("SESSION_IDLE_MINUTES") * 60,
                scope=s.scopes, sid=s.id, user=u.to_dict())


def session_from_refresh(token):
    """Sessão dona do refresh token informado (conferindo o segredo), ou None."""
    sid, _, secret = (token or "").partition(".")
    s = db.session.get(UserSession, sid) if sid and secret else None
    return s if s and hmac.compare_digest(s.refresh_hash, _hash(secret)) else None


def rotate_refresh(token):
    """Valida o refresh token e devolve (usuário, sessão, refresh novo).
    Erros viram 401; reuso de um token já rotacionado encerra a sessão."""
    sid, _, secret = (token or "").partition(".")
    s = db.session.get(UserSession, sid) if sid and secret else None

    def fail(action, msg, detail, reason=None):
        if s and reason:
            revoke(s, reason)
        audit(action, result="falha", resource="sessao", resource_id=s.id if s else None,
              actor_id=s.user_id if s else None, detail=detail)
        db.session.commit()
        abort(401, msg)

    if not s or s.revoked_at:
        fail("auth.refresh", "Refresh token inválido ou sessão encerrada", "Refresh token inválido ou sessão encerrada")
    if not hmac.compare_digest(s.refresh_hash, _hash(secret)):
        fail("auth.refresh_reuse", "Refresh token reutilizado; sessão encerrada por segurança",
             "Refresh token já usado foi reapresentado; sessão revogada", "reuso_refresh")
    if utcnow() > s.refresh_expires_at:
        fail("auth.session_expired", "Sessão expirada; faça login novamente",
             "Refresh token expirado", "refresh_expirado")
    if _idle(s):
        _timeout(s)
    u = db.session.get(User, s.user_id)
    if not u or not u.active:
        fail("auth.refresh", "Usuário inexistente ou desativado", "Usuário inexistente ou desativado", "usuario_inativo")
    # mantém os scopes da sessão, limitados ao que o papel atual permite
    s.scopes = " ".join(x for x in s.scopes.split() if x in scopes_for(u.role))
    audit("auth.refresh", resource="sessao", resource_id=s.id, actor_id=u.id, detail="Tokens renovados (rotação)")
    return u, s, _new_refresh(s)


def revoke(s, reason):
    if not s.revoked_at:
        s.revoked_at, s.revoked_reason = utcnow(), reason


def revoke_user_sessions(user_id, reason):
    for s in UserSession.query.filter_by(user_id=user_id, revoked_at=None):
        revoke(s, reason)


def _idle(s):
    return utcnow() - s.last_activity > timedelta(minutes=_cfg("SESSION_IDLE_MINUTES"))


def _timeout(s):
    """Inatividade estourada: revoga a sessão, audita e responde 401."""
    revoke(s, "inatividade")
    audit("auth.session_timeout", result="falha", resource="sessao", resource_id=s.id, actor_id=s.user_id,
          detail=f"Sem atividade há mais de {_cfg('SESSION_IDLE_MINUTES')} min")
    db.session.commit()
    abort(401, "Sessão encerrada por inatividade")


def decode_access(verify_exp=True):
    """Lê o Bearer token. Devolve (payload, None) ou (None, motivo)."""
    h = request.headers.get("Authorization", "")
    if not h.startswith("Bearer "):
        return None, "ausente"
    try:
        data = jwt.decode(h[7:], _cfg("SECRET_KEY"), ["HS256"], options={"verify_exp": verify_exp})
    except jwt.ExpiredSignatureError:
        return None, "expirado"
    except jwt.PyJWTError:
        return None, "invalido"
    if data.get("type") != "access" or not data.get("sid"):
        return None, "invalido"
    return data, None


def _resolve(data):
    """Confere no banco a sessão (sid) e o usuário do token. Devolve (user, sessão, motivo)."""
    s = db.session.get(UserSession, data["sid"])
    if not s or s.revoked_at:
        return None, None, "sessao_encerrada"
    u = db.session.get(User, int(data["sub"]))
    if not u or not u.active or s.user_id != u.id:
        return None, None, "usuario_inativo"
    if _idle(s):
        return u, s, "inatividade"
    return u, s, None


DENY_MSG = {"ausente": "Autenticação necessária", "expirado": "Token expirado",
            "invalido": "Token inválido", "sessao_encerrada": "Sessão encerrada; faça login novamente",
            "usuario_inativo": "Usuário inexistente ou desativado"}


def _deny(code, reason, actor_id=None, msg=None):
    """Registra o acesso negado na auditoria e responde 401/403."""
    audit("auth.denied", result="falha", actor_id=actor_id, resource="rota",
          detail=f"{request.method} {request.path} motivo={reason}")
    db.session.commit()
    abort(code, msg or DENY_MSG.get(reason, "Não autorizado"))


def optional_user():
    """Usuário do token, se houver e for válido (rotas públicas). Também conta como atividade."""
    data, err = decode_access()
    if err:
        return None
    u, s, err = _resolve(data)
    if err:
        return None
    s.last_activity = utcnow()
    db.session.commit()
    return u


def auth_required(*scopes):
    """Exige token válido, sessão ativa e TODOS os scopes informados.
    401 = não autenticado (sem token, token inválido/expirado, sessão encerrada ou inativa);
    403 = autenticado, mas sem a permissão necessária."""
    def deco(fn):
        @wraps(fn)
        def inner(*a, **k):
            # desafio OAuth2 enviado nas respostas 401/403 (header WWW-Authenticate)
            g.www_authenticate = "Bearer" + (f' scope="{" ".join(scopes)}"' if scopes else "")
            data, err = decode_access()
            if err:
                _deny(401, err)
            u, s, err = _resolve(data)
            if err == "inatividade":
                _timeout(s)
            if err:
                _deny(401, err)
            granted = [x for x in (data.get("scope") or "").split() if x in scopes_for(u.role)]
            missing = [x for x in scopes if x not in granted]
            if missing:
                _deny(403, "scope", actor_id=u.id, msg=f"Permissão insuficiente: requer {', '.join(missing)}")
            s.last_activity = utcnow()  # heartbeat: reinicia o prazo de inatividade
            db.session.commit()
            g.user, g.sess, g.scopes = u, s, granted
            return fn(*a, **k)
        return inner
    return deco
