from django.db.models import Q
from ..models import User, Activity, AuditLog
from ..schemas import Register, Login
from ..security import api, hash_pw, check_pw, make_token, ApiError


@api("POST")
def register(request):
    """Cria uma conta de usuário."""
    d = Register(**request.json)
    if User.objects.filter(Q(username=d.username) | Q(email=d.email)).exists():
        raise ApiError(409, "Usuário ou e-mail já cadastrado")
    u = User.objects.create(username=d.username, email=d.email, password_hash=hash_pw(d.password))
    Activity.objects.create(user=u, kind="joined")
    return {"token": make_token(u), "user": u.to_dict()}, 201


@api("POST")
def login(request):
    """Autentica e devolve um token JWT."""
    d = Login(**request.json)
    u = User.objects.filter(username=d.username).first()
    if not u or not u.active or not check_pw(d.password, u.password_hash):
        AuditLog.objects.create(action="auth.login_failed", detail=d.username[:60])
        raise ApiError(401, "Credenciais inválidas")
    return {"token": make_token(u), "user": u.to_dict()}
