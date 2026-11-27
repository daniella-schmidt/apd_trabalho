from flask import Blueprint, jsonify, request
from ..models import AuditLog, User, iso
from ..security import auth_required

bp = Blueprint("auditoria", __name__, url_prefix="/api/auditoria")


@bp.get("")
@auth_required(scopes=["auditoria:read"])
def consultar():
    """Consulta a auditoria (V9). Exige o escopo auditoria:read.
    Filtros: action (prefixo, ex.: auth. ou rating.), recurso, resultado, q (texto no detalhe) e limit (máx. 500)."""
    action = request.args.get("action", "").strip()
    q = request.args.get("q", "").strip()
    recurso = request.args.get("recurso", "").strip()
    resultado = request.args.get("resultado", "").strip()
    limit = min(max(request.args.get("limit", 200, type=int), 1), 500)
    qs = AuditLog.query
    if action:
        qs = qs.filter(AuditLog.action.like(f"{action}%"))
    if recurso:
        qs = qs.filter(AuditLog.recurso == recurso)
    if resultado:
        qs = qs.filter(AuditLog.resultado == resultado)
    if q:
        qs = qs.filter(AuditLog.detail.ilike(f"%{q}%"))
    rows = qs.order_by(AuditLog.id.desc()).limit(limit).all()
    ids = {r.actor_id for r in rows if r.actor_id}
    nomes = {u.id: u.username for u in User.query.filter(User.id.in_(ids))} if ids else {}
    return jsonify([dict(id=r.id, created_at=iso(r.created_at), usuario=nomes.get(r.actor_id, "—"),
                         action=r.action, recurso=r.recurso, recurso_id=r.recurso_id,
                         resultado=r.resultado, detail=r.detail) for r in rows])