from django.core.management.base import BaseCommand
from core.models import User, Genre, Movie
from core.security import hash_pw

GENRES = {28: "Ação", 12: "Aventura", 16: "Animação", 35: "Comédia", 80: "Crime", 99: "Documentário",
          18: "Drama", 10751: "Família", 14: "Fantasia", 36: "História", 27: "Terror", 10402: "Música",
          9648: "Mistério", 10749: "Romance", 878: "Ficção científica", 53: "Thriller", 10752: "Guerra", 37: "Faroeste"}
MOVIES = [(238, "O Poderoso Chefão", "1972-03-14", 8.7, [18, 80]), (550, "Clube da Luta", "1999-10-15", 8.4, [18]),
          (680, "Pulp Fiction", "1994-09-10", 8.5, [53, 80]), (129, "A Viagem de Chihiro", "2001-07-20", 8.5, [16, 14]),
          (603, "Matrix", "1999-03-30", 8.2, [28, 878]), (11, "Star Wars", "1977-05-25", 8.2, [12, 28, 878])]


class Command(BaseCommand):
    help = "Dados iniciais: gêneros, usuários de demonstração e catálogo offline mínimo."

    def handle(self, *a, **k):
        if User.objects.exists():
            return
        for i, n in GENRES.items():
            Genre.objects.create(id=i, name=n)
        User.objects.create(username="admin", email="admin@cinelog.dev", password_hash=hash_pw("admin12345"), role="admin")
        User.objects.create(username="demo", email="demo@cinelog.dev", password_hash=hash_pw("demo12345"))
        for mid, t, d, v, gs in MOVIES:
            Movie.objects.create(id=mid, title=t, release_date=d, vote=v).genres.set(gs)
        self.stdout.write("seed ok")
