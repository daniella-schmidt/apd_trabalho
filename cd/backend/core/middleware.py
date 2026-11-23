import json, logging, time
from django.http import JsonResponse
from pydantic import ValidationError
from .security import ApiError
from .services.tmdb import TMDBError

log = logging.getLogger("cinelog")
if not log.handlers:
    h = logging.StreamHandler()
    h.setFormatter(logging.Formatter("%(message)s"))
    log.addHandler(h)
    log.setLevel(logging.INFO)


def jlog(level, msg, **kw):
    log.log(level, json.dumps({"level": logging.getLevelName(level), "msg": msg, **kw}, ensure_ascii=False))


class CoreMiddleware:
    """Logs JSON por requisição e tratamento centralizado de erros."""
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        t = time.time()
        resp = self.get_response(request)
        jlog(logging.INFO, "request", method=request.method, path=request.path, status=resp.status_code,
             ms=round((time.time() - t) * 1000, 1))
        return resp

    def process_exception(self, request, exc):
        if isinstance(exc, ApiError):
            return JsonResponse({"error": exc.msg}, status=exc.status)
        if isinstance(exc, ValidationError):
            det = [f"{'.'.join(map(str, x['loc']))}: {x['msg']}" for x in exc.errors()]
            return JsonResponse({"error": "Dados inválidos", "details": det}, status=422)
        if isinstance(exc, TMDBError):
            jlog(logging.WARNING, "tmdb_unavailable", detail=str(exc))
            return JsonResponse({"error": "Serviço TMDB indisponível", "detail": str(exc)}, status=502)
        from .models import AuditLog
        jlog(logging.ERROR, "unhandled", path=request.path, error=str(exc))
        AuditLog.objects.create(action="error.unhandled", detail=f"{request.method} {request.path}: {exc}"[:500])
        return JsonResponse({"error": "Erro interno"}, status=500)
