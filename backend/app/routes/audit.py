from flask import Blueprint, jsonify, request
from ..models import AuditLog, User, iso
from ..security import auth_required

bp = Blueprint("auditoria", __name__, url_prefix="/api/auditoria")


@bp.get("")
@auth_required("auditoria:read")
def auditoria():
    """Registros de auditoria, do mais recente ao mais antigo (scope auditoria:read).
    Parâmetros: limite (1 a 500, padrão 100), acao (prefixo, ex.: auth.), resultado (sucesso|falha)."""
    limite = min(max(request.args.get("limite", 100, type=int), 1), 500)
    qs = AuditLog.query
    acao = request.args.get("acao", "").strip()
    if acao:
        qs = qs.filter(AuditLog.action.like(f"{acao}%"))
    resultado = request.args.get("resultado", "").strip()
    if resultado in ("sucesso", "falha"):
        qs = qs.filter(AuditLog.result == resultado)
    rows = qs.order_by(AuditLog.id.desc()).limit(limite).all()
    ids = {r.actor_id for r in rows if r.actor_id}
    names = {u.id: u.username for u in User.query.filter(User.id.in_(ids))} if ids else {}
    return jsonify([dict(id=r.id, quando=iso(r.created_at), usuario=names.get(r.actor_id, "—"),
                         acao=r.action, recurso=r.resource or "", recurso_id=r.resource_id or "",
                         resultado=r.result or "sucesso", detalhes=r.detail or "") for r in rows])
