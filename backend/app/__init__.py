import json, logging, os, sys, time
from flask import Flask, jsonify, request, g
from flask_cors import CORS
from pydantic import ValidationError
from werkzeug.exceptions import HTTPException
from .models import db, AuditLog
from .services.tmdb import TMDBError, TMDBNotFound


class JsonFormatter(logging.Formatter):
    def format(self, r):
        d = {"ts": self.formatTime(r), "level": r.levelname, "msg": r.getMessage()}
        d.update(getattr(r, "extra_data", {}))
        return json.dumps(d, ensure_ascii=False)


def create_app(cfg=None):
    app = Flask(__name__)
    app.url_map.strict_slashes = False
    app.json.sort_keys = False  # mantém a ordem dos campos (as tabelas do admin seguem essa ordem)
    app.config.update(
        SQLALCHEMY_DATABASE_URI=os.getenv("DATABASE_URL", "sqlite:///cinelog.db"),
        SECRET_KEY=os.getenv("SECRET_KEY", "dev-secret-change-me"),
        TMDB_API_KEY=os.getenv("TMDB_API_KEY", ""),
        TMDB_BASE_URL="https://api.themoviedb.org/3",
        CORS_ORIGINS=os.getenv("CORS_ORIGINS", "http://localhost:5173"),
        SEED=os.getenv("SEED", "1") == "1",
        AUTO_INIT=os.getenv("AUTO_INIT", "1") == "1",
        # Sessão: validade do access token (min), do refresh token (dias) e limite de inatividade (min)
        ACCESS_TOKEN_MINUTES=int(os.getenv("ACCESS_TOKEN_MINUTES", "15")),
        REFRESH_TOKEN_DAYS=int(os.getenv("REFRESH_TOKEN_DAYS", "7")),
        SESSION_IDLE_MINUTES=int(os.getenv("SESSION_IDLE_MINUTES", "30")),
    )
    if cfg:
        app.config.update(cfg)
    h = logging.StreamHandler(sys.stdout)
    h.setFormatter(JsonFormatter())
    app.logger.handlers = [h]
    app.logger.setLevel(logging.INFO)
    CORS(app, origins=app.config["CORS_ORIGINS"].split(","))
    db.init_app(app)

    from .routes import auth, movies, me, admin, audit
    for m in (auth, movies, me, admin, audit):
        app.register_blueprint(m.bp)

    @app.before_request
    def _t():
        g.t0 = time.time()

    @app.after_request
    def _log(resp):
        app.logger.info("request", extra={"extra_data": {
            "method": request.method, "path": request.path, "status": resp.status_code,
            "ms": round((time.time() - g.get("t0", time.time())) * 1000, 1)}})
        return resp

    def _audit(action, detail):
        try:
            db.session.rollback()
            db.session.add(AuditLog(action=action, detail=detail[:500], result="falha"))
            db.session.commit()
        except Exception:
            db.session.rollback()

    @app.errorhandler(ValidationError)
    def _val(e):
        return jsonify(error="Dados inválidos", details=[f"{'.'.join(map(str, x['loc']))}: {x['msg']}" for x in e.errors()]), 422

    @app.errorhandler(TMDBError)
    def _tmdb(e):
        app.logger.warning("tmdb_unavailable", extra={"extra_data": {"detail": str(e)}})
        return jsonify(error="Serviço TMDB indisponível", detail=str(e)), 502

    @app.errorhandler(TMDBNotFound)
    def _tmdb_404(e):
        return jsonify(error="Filme não encontrado"), 404

    @app.errorhandler(HTTPException)
    def _http(e):
        resp = jsonify(error=e.description)
        resp.status_code = e.code
        if e.code in (401, 403) and g.get("www_authenticate"):
            resp.headers["WWW-Authenticate"] = g.www_authenticate
        return resp

    @app.errorhandler(Exception)
    def _any(e):
        app.logger.exception("unhandled")
        _audit("error.unhandled", f"{request.method} {request.path}: {e}")
        return jsonify(error="Erro interno"), 500

    @app.get("/api/health")
    def health():
        return jsonify(status="ok")

    @app.get("/api/docs")
    def docs():
        return jsonify([{"path": r.rule, "methods": sorted(r.methods - {"HEAD", "OPTIONS"}),
                         "doc": (app.view_functions[r.endpoint].__doc__ or "").strip()}
                        for r in app.url_map.iter_rules() if r.rule.startswith("/api")])

    def init_db():
        from .models import upgrade_schema
        db.create_all()
        upgrade_schema()
        if app.config["SEED"]:
            from .seed import seed
            seed()

    @app.cli.command("init-db")
    def init_db_cmd():
        """Cria as tabelas e aplica o seed (rodar uma vez antes de subir vários workers)."""
        init_db()
        print("Banco inicializado.")

    # Em desenvolvimento/testes inicializa sozinho. Com vários workers (Docker/gunicorn),
    # use AUTO_INIT=0 e rode `flask --app wsgi init-db` antes, para evitar corrida na criação.
    if app.config["AUTO_INIT"]:
        with app.app_context():
            init_db()
    return app
