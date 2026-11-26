from typing import Optional
from flask import abort, request
from pydantic import BaseModel, Field

USERNAME = r"^[A-Za-z0-9_]+$"


def body():
    """Corpo JSON da requisição como dict. Corpo ausente vira {} (a validação acusa os campos);
    JSON que não seja objeto (lista, número, texto) é rejeitado com 400."""
    d = request.get_json(silent=True)
    if d is None:
        return {}
    if not isinstance(d, dict):
        abort(400, "JSON inválido: esperado um objeto")
    return d


class Register(BaseModel):
    username: str = Field(min_length=3, max_length=30, pattern=USERNAME)
    email: str = Field(max_length=120, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    password: str = Field(min_length=8, max_length=100)

class Login(BaseModel):
    username: str
    password: str
    scope: str = Field(default="", max_length=300)  # OAuth2: escopos pedidos, separados por espaço


class RefreshIn(BaseModel):
    refresh_token: str = Field(min_length=1, max_length=500)


class RatingIn(BaseModel):
    score: float = Field(ge=0.5, le=5)
    review: Optional[str] = Field(default="", max_length=2000)
    liked: Optional[bool] = None

class FavoritesIn(BaseModel):
    movie_ids: list[int] = Field(default_factory=list, max_length=4)
class ProfileIn(BaseModel):
    bio: Optional[str] = Field(default="", max_length=300)
    avatar_url: Optional[str] = Field(default="", max_length=500, pattern=r"^(https?://\S+)?$")
    username: Optional[str] = Field(default=None, min_length=3, max_length=30, pattern=USERNAME)

class ListIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    description: str = Field(default="", max_length=300)

class ItemIn(BaseModel):
    movie_id: int

class AdminUserIn(BaseModel):
    role: Optional[str] = Field(default=None, pattern="^(user|admin)$")
    active: Optional[bool] = None