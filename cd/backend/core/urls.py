from django.urls import re_path as r
from .views import auth, movies, me, admin
from .security import api


@api("GET")
def health(request):
    return {"status": "ok"}


@api("GET")
def docs(request):
    """Lista de endpoints com descrição."""
    return [{"path": str(u.pattern), "doc": (u.callback.__doc__ or "").strip()} for u in urlpatterns]


urlpatterns = [
    r(r"^api/health/?$", health), r(r"^api/docs/?$", docs),
    r(r"^api/auth/register/?$", auth.register), r(r"^api/auth/login/?$", auth.login),
    r(r"^api/movies/home/?$", movies.home), r(r"^api/movies/genres/?$", movies.genres),
    r(r"^api/movies/?$", movies.search), r(r"^api/movies/(?P<mid>\d+)/?$", movies.detail),
    r(r"^api/me/?$", me.profile),
    r(r"^api/me/movies/(?P<mid>\d+)/rating/?$", me.rating),
    r(r"^api/me/movies/(?P<mid>\d+)/watchlist/?$", me.watch),
    r(r"^api/me/ratings/?$", me.ratings), r(r"^api/me/watchlist/?$", me.watchlist),
    r(r"^api/me/activity/?$", me.activity), r(r"^api/me/lists/?$", me.lists),
    r(r"^api/me/lists/(?P<lid>\d+)/?$", me.list_detail),
    r(r"^api/me/lists/(?P<lid>\d+)/items/?$", me.list_add),
    r(r"^api/me/lists/(?P<lid>\d+)/items/(?P<mid>\d+)/?$", me.list_remove),
    r(r"^api/admin/stats/?$", admin.stats), r(r"^api/admin/users/?$", admin.users),
    r(r"^api/admin/users/(?P<uid>\d+)/?$", admin.edit_user), r(r"^api/admin/logs/?$", admin.logs),
    r(r"^api/admin/activity/?$", admin.activity), r(r"^api/admin/lists/?$", admin.lists),
    r(r"^api/admin/lists/(?P<lid>\d+)/?$", admin.del_list),
]
