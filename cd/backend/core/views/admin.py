from django.db.models import Q
from ..models import User, Movie, Rating, MovieList, Activity, AuditLog
from ..schemas import AdminUserIn
from ..security import api, ApiError


@api("GET", auth="admin")
def stats(request):
    """Indicadores do dashboard."""
    return dict(users=User.objects.count(), movies=Movie.objects.count(), ratings=Rating.objects.count(),
                lists=MovieList.objects.count(), activities=Activity.objects.count(),
                errors=AuditLog.objects.filter(action__startswith="error.").count(),
                failed_logins=AuditLog.objects.filter(action="auth.login_failed").count())


@api("GET", auth="admin")
def users(request):
    """Lista usuários (filtro q)."""
    q = request.GET.get("q", "").strip()
    qs = User.objects.filter(Q(username__icontains=q) | Q(email__icontains=q)) if q else User.objects.all()
    return [u.to_dict() for u in qs.order_by("id")[:200]]


@api("PATCH", auth="admin")
def edit_user(request, uid):
    """Altera perfil/ativação (auditado)."""
    u = User.objects.filter(pk=uid).first() or (_ for _ in ()).throw(ApiError(404, "Usuário não encontrado"))
    if u.id == request.me.id:
        raise ApiError(400, "Você não pode alterar a própria conta")
    d = AdminUserIn(**request.json)
    if d.role:
        u.role = d.role
    if d.active is not None:
        u.active = d.active
    u.save()
    AuditLog.objects.create(actor=request.me, action="admin.user_update",
                            detail=f"user={u.username} role={u.role} active={u.active}")
    return u.to_dict()


@api("GET", auth="admin")
def logs(request):
    """Auditoria e erros (filtro action)."""
    a = request.GET.get("action", "").strip()
    qs = AuditLog.objects.filter(action__startswith=a) if a else AuditLog.objects.all()
    return [l.to_dict() for l in qs.order_by("-id")[:200]]


@api("GET", auth="admin")
def activity(request):
    """Atividades de todos os usuários."""
    return [a.to_dict() for a in Activity.objects.select_related("movie", "user").order_by("-id")[:200]]


@api("GET", auth="admin")
def lists(request):
    """Listas de todos os usuários."""
    return [dict(id=l.id, name=l.name, owner=l.user.username, items=l.items.count())
            for l in MovieList.objects.select_related("user").order_by("-id")[:200]]


@api("DELETE", auth="admin")
def del_list(request, lid):
    """Remove lista (auditado)."""
    l = MovieList.objects.filter(pk=lid).first() or (_ for _ in ()).throw(ApiError(404, "Lista não encontrada"))
    AuditLog.objects.create(actor=request.me, action="admin.list_delete", detail=f"list={l.id} {l.name}")
    l.delete()
    return None, 204
