from collections import Counter
from datetime import timedelta
from flask import Blueprint, jsonify, request, g, abort
from sqlalchemy import func
from ..models import (db, User, Movie, Genre, Rating, MovieList, Activity, AuditLog,
                      Like, Watchlist, Watched, Favorite, movie_genres, utcnow, iso)
from ..schemas import AdminUserIn, body
from ..security import auth_required, end_user_sessions

bp = Blueprint("admin", __name__, url_prefix="/api/admin")
LOGIN_OK, LOGIN_FAIL = "auth.login_ok", "auth.login_failed"


def _parse(detail):
    """Lê 'user=..|ip=..|ua=..'; registros antigos têm só o nome de usuário."""
    detail = detail or ""
    if "=" not in detail:
        return {"user": detail}
    out = {}
    for part in detail.split("|"):
        k, _, v = part.partition("=")
        out[k] = v
    return out


def _browser(ua):
    ua = ua or ""
    b = next((n for k, n in [("Edg/", "Edge"), ("OPR/", "Opera"), ("Firefox/", "Firefox"),
                             ("Chrome/", "Chrome"), ("Safari/", "Safari")] if k in ua), "")
    o = next((n for k, n in [("Android", "Android"), ("iPhone", "iOS"), ("iPad", "iOS"),
                             ("Windows", "Windows"), ("Mac OS", "macOS"), ("Linux", "Linux")] if k in ua), "")
    return " / ".join(x for x in (b, o) if x) or ua[:30] or "—"


@bp.get("/stats")
@auth_required(scopes=["admin:read"])
def stats():
    """Indicadores simples (mantido por compatibilidade)."""
    return jsonify(users=User.query.count(), movies=Movie.query.count(), ratings=Rating.query.count(),
                   lists=MovieList.query.count(), activities=Activity.query.count(),
                   errors=AuditLog.query.filter(AuditLog.action.like("error.%")).count(),
                   failed_logins=AuditLog.query.filter_by(action=LOGIN_FAIL).count())


@bp.get("/analytics")
@auth_required(scopes=["admin:read"])
def analytics():
    """Dados do dashboard: totais, séries diárias, rankings, distribuições e mapa de calor."""
    days = min(max(request.args.get("days", 30, type=int), 7), 365)
    tz = request.args.get("tz", 0, type=int)  # getTimezoneOffset() do navegador (minutos)
    since = utcnow().replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=days - 1)
    day_list = [(since + timedelta(days=i)).date() for i in range(days)]

    def per_day(col, *flt):
        c = Counter(r[0].date() for r in db.session.query(col).filter(col >= since, *flt).all())
        return [dict(label=d.strftime("%d/%m"), value=c.get(d, 0)) for d in day_list]

    count = lambda model, **kw: model.query.filter_by(**kw).count()
    login_count = lambda action, since_=None: AuditLog.query.filter(
        AuditLog.action == action, *([AuditLog.created_at >= since_] if since_ else [])).count()

    totals = dict(
        users=User.query.count(), active_users=count(User, active=True), movies=Movie.query.count(),
        ratings=Rating.query.count(), reviews=Rating.query.filter(Rating.review != "").count(),
        lists=MovieList.query.count(), likes=Like.query.count(), watchlist=Watchlist.query.count(),
        watched=Watched.query.count(), favorites=Favorite.query.count(), activities=Activity.query.count(),
        logins_ok=login_count(LOGIN_OK), logins_failed=login_count(LOGIN_FAIL),
        errors=AuditLog.query.filter(AuditLog.action.like("error.%")).count())
    period = dict(
        new_users=User.query.filter(User.created_at >= since).count(),
        new_ratings=Rating.query.filter(Rating.watched_at >= since).count(),
        active_users=db.session.query(func.count(func.distinct(Activity.user_id)))
        .filter(Activity.created_at >= since).scalar() or 0,
        logins_ok=login_count(LOGIN_OK, since), logins_failed=login_count(LOGIN_FAIL, since))

    # histograma de notas
    dist = dict(db.session.query(Rating.score, func.count(Rating.id)).group_by(Rating.score).all())
    histogram = [dict(label=f"{s:g}", value=dist.get(s, 0)) for s in [i * 0.5 for i in range(1, 11)]]

    # atividade por tipo (no período)
    kinds = (db.session.query(Activity.kind, func.count(Activity.id))
             .filter(Activity.created_at >= since).group_by(Activity.kind).all())

    # rankings
    by_movie = (db.session.query(Movie.title, func.count(Rating.id), func.avg(Rating.score))
                .join(Rating, Rating.movie_id == Movie.id).group_by(Movie.id, Movie.title)
                .order_by(func.count(Rating.id).desc()).limit(60).all())
    genres = (db.session.query(Genre.name, func.count(Rating.id))
              .join(movie_genres, movie_genres.c.genre_id == Genre.id)
              .join(Rating, Rating.movie_id == movie_genres.c.movie_id)
              .group_by(Genre.name).order_by(func.count(Rating.id).desc()).limit(8).all())
    top_users = (db.session.query(User.username, func.count(Rating.id))
                 .join(Rating, Rating.user_id == User.id).group_by(User.id, User.username)
                 .order_by(func.count(Rating.id).desc()).limit(8).all())

    # mapa de calor (dia da semana x hora), no fuso do navegador
    heat = [[0] * 24 for _ in range(7)]
    for (t,) in db.session.query(Activity.created_at).filter(Activity.created_at >= since):
        lt = t - timedelta(minutes=tz)
        heat[lt.weekday()][lt.hour] += 1

    # segurança: falhas de login por IP e por conta
    fails = (AuditLog.query.filter(AuditLog.action == LOGIN_FAIL, AuditLog.created_at >= since)
             .limit(5000).all())
    parsed = [_parse(f.detail) for f in fails]
    ips = Counter((p.get("ip") or "?") for p in parsed)
    targets = Counter((p.get("user") or "?")[:30] for p in parsed)

    return jsonify(
        days=days, totals=totals, period=period,
        avg_score=float(db.session.query(func.avg(Rating.score)).scalar() or 0),
        signups=per_day(User.created_at),
        ratings_per_day=per_day(Rating.watched_at),
        logins_ok=per_day(AuditLog.created_at, AuditLog.action == LOGIN_OK),
        logins_failed=per_day(AuditLog.created_at, AuditLog.action == LOGIN_FAIL),
        histogram=histogram,
        activity_kinds=[dict(label=k, value=v) for k, v in kinds],
        user_status=[dict(label="Usuários", value=User.query.filter_by(role="user", active=True).count()),
                     dict(label="Admins", value=User.query.filter_by(role="admin", active=True).count()),
                     dict(label="Desativados", value=count(User, active=False))],
        top_movies=[dict(label=t, value=c) for t, c, _ in by_movie[:8]],
        scatter=[dict(label=t, x=c, y=round(float(a or 0), 2)) for t, c, a in by_movie],
        top_genres=[dict(label=n, value=c) for n, c in genres],
        top_users=[dict(label=n, value=c) for n, c in top_users],
        heatmap=heat,
        failed_by_ip=[dict(label=k, value=v) for k, v in ips.most_common(6)],
        failed_by_user=[dict(label=k, value=v) for k, v in targets.most_common(6)])


@bp.get("/logins")
@auth_required(scopes=["admin:read"])
def logins():
    """Histórico de logins (status: all|ok|failed, q: usuário ou IP)."""
    status = request.args.get("status", "all")
    q = request.args.get("q", "").strip().lower()
    actions = {"ok": [LOGIN_OK], "failed": [LOGIN_FAIL]}.get(status, [LOGIN_OK, LOGIN_FAIL])
    rows = AuditLog.query.filter(AuditLog.action.in_(actions)).order_by(AuditLog.id.desc()).limit(500).all()
    ids = {r.actor_id for r in rows if r.actor_id}
    names = {u.id: u.username for u in User.query.filter(User.id.in_(ids))} if ids else {}
    out = []
    for r in rows:
        p = _parse(r.detail)
        name = names.get(r.actor_id) or p.get("user", "")
        if q and q not in f"{name} {p.get('ip', '')}".lower():
            continue
        out.append(dict(id=r.id, quando=iso(r.created_at),
                        status="sucesso" if r.action == LOGIN_OK else "falha",
                        usuario=name, ip=p.get("ip", ""), navegador=_browser(p.get("ua", ""))))
    return jsonify(out[:200])


@bp.get("/users")
@auth_required(scopes=["admin:read"])
def users():
    """Lista usuários (filtro q)."""
    q = request.args.get("q", "").strip()
    qs = User.query
    if q:
        qs = qs.filter(User.username.ilike(f"%{q}%") | User.email.ilike(f"%{q}%"))
    return jsonify([u.to_dict() for u in qs.order_by(User.id).limit(200)])


@bp.patch("/users/<int:uid>")
@auth_required(scopes=["admin:users"])
def edit_user(uid):
    """Altera perfil/ativação (auditado)."""
    u = db.session.get(User, uid) or abort(404, "Usuário não encontrado")
    if u.id == g.user.id:
        abort(400, "Você não pode alterar a própria conta")
    d = AdminUserIn(**body())
    if d.role:
        u.role = d.role
    if d.active is not None:
        u.active = d.active
    if u.active is False:  # conta desativada perde as sessões abertas na hora
        end_user_sessions(u.id, "desativada")
    db.session.add(AuditLog(actor_id=g.user.id, action="admin.user_update",
                            detail=f"user={u.username} role={u.role} active={u.active}"))
    db.session.commit()
    return jsonify(u.to_dict())


@bp.get("/logs")
@auth_required(scopes=["admin:read"])
def logs():
    """Auditoria e erros (filtro action)."""
    a = request.args.get("action", "").strip()
    qs = AuditLog.query
    if a:
        qs = qs.filter(AuditLog.action.like(f"{a}%"))
    return jsonify([l.to_dict() for l in qs.order_by(AuditLog.id.desc()).limit(200)])


@bp.get("/activity")
@auth_required(scopes=["admin:read"])
def activity():
    """Atividades de todos os usuários."""
    return jsonify([x.to_dict() for x in Activity.query.order_by(Activity.id.desc()).limit(200)])


@bp.get("/lists")
@auth_required(scopes=["admin:read"])
def lists():
    """Listas de todos os usuários."""
    ls = MovieList.query.order_by(MovieList.id.desc()).limit(200).all()
    ids = {l.user_id for l in ls}
    owners = {u.id: u.username for u in User.query.filter(User.id.in_(ids))} if ids else {}
    return jsonify([dict(id=l.id, name=l.name, owner=owners.get(l.user_id, "—"), items=len(l.items))
                    for l in ls])


@bp.delete("/lists/<int:lid>")
@auth_required(scopes=["admin:lists"])
def del_list(lid):
    """Remove lista (auditado)."""
    l = db.session.get(MovieList, lid) or abort(404, "Lista não encontrada")
    db.session.add(AuditLog(actor_id=g.user.id, action="admin.list_delete", detail=f"list={l.id} {l.name}"))
    db.session.delete(l)
    db.session.commit()
    return "", 204