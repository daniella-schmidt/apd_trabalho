from flask import Blueprint, jsonify, request, g, abort
from ..models import db, User, Movie, Rating, MovieList, Activity, AuditLog
from ..schemas import AdminUserIn
from ..security import auth_required

bp = Blueprint("admin", __name__, url_prefix="/api/admin")


@bp.get("/stats")
@auth_required("admin")
def stats():
    """Indicadores do dashboard."""
    return jsonify(users=User.query.count(), movies=Movie.query.count(), ratings=Rating.query.count(),
                   lists=MovieList.query.count(), activities=Activity.query.count(),
                   errors=AuditLog.query.filter(AuditLog.action.like("error.%")).count(),
                   failed_logins=AuditLog.query.filter_by(action="auth.login_failed").count())


@bp.get("/users")
@auth_required("admin")
def users():
    """Lista usuários (filtro q)."""
    q = request.args.get("q", "").strip()
    qs = User.query
    if q:
        qs = qs.filter(User.username.ilike(f"%{q}%") | User.email.ilike(f"%{q}%"))
    return jsonify([u.to_dict() for u in qs.order_by(User.id).limit(200)])


@bp.patch("/users/<int:uid>")
@auth_required("admin")
def edit_user(uid):
    """Altera perfil/ativação (auditado)."""
    u = db.session.get(User, uid) or abort(404, "Usuário não encontrado")
    if u.id == g.user.id:
        abort(400, "Você não pode alterar a própria conta")
    d = AdminUserIn(**(request.get_json(silent=True) or {}))
    if d.role:
        u.role = d.role
    if d.active is not None:
        u.active = d.active
    db.session.add(AuditLog(actor_id=g.user.id, action="admin.user_update",
                            detail=f"user={u.username} role={u.role} active={u.active}"))
    db.session.commit()
    return jsonify(u.to_dict())


@bp.get("/logs")
@auth_required("admin")
def logs():
    """Auditoria e erros (filtro action)."""
    a = request.args.get("action", "").strip()
    qs = AuditLog.query
    if a:
        qs = qs.filter(AuditLog.action.like(f"{a}%"))
    return jsonify([l.to_dict() for l in qs.order_by(AuditLog.id.desc()).limit(200)])


@bp.get("/activity")
@auth_required("admin")
def activity():
    """Atividades de todos os usuários."""
    return jsonify([x.to_dict() for x in Activity.query.order_by(Activity.id.desc()).limit(200)])


@bp.get("/lists")
@auth_required("admin")
def lists():
    """Listas de todos os usuários."""
    return jsonify([dict(id=l.id, name=l.name, owner=db.session.get(User, l.user_id).username,
                         items=len(l.items)) for l in MovieList.query.order_by(MovieList.id.desc()).limit(200)])


@bp.delete("/lists/<int:lid>")
@auth_required("admin")
def del_list(lid):
    """Remove lista (auditado)."""
    l = db.session.get(MovieList, lid) or abort(404, "Lista não encontrada")
    db.session.add(AuditLog(actor_id=g.user.id, action="admin.list_delete", detail=f"list={l.id} {l.name}"))
    db.session.delete(l)
    db.session.commit()
    return "", 204
