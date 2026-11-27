# backend/app/seed.py
import os
from .models import db, User, Genre, Movie, Rating, Watched
from .security import hash_pw

GENRES = {28: "Ação", 12: "Aventura", 16: "Animação", 35: "Comédia", 80: "Crime",
          99: "Documentário", 18: "Drama", 10751: "Família", 14: "Fantasia",
          36: "História", 27: "Terror", 10402: "Música", 9648: "Mistério",
          10749: "Romance", 878: "Ficção científica", 53: "Thriller",
          10752: "Guerra", 37: "Faroeste"}
MOVIES = [(238, "O Poderoso Chefão", "1972-03-14", 8.7, [18, 80]),
          (550, "Clube da Luta", "1999-10-15", 8.4, [18]),
          (680, "Pulp Fiction", "1994-09-10", 8.5, [53, 80]),
          (129, "A Viagem de Chihiro", "2001-07-20", 8.5, [16, 14]),
          (603, "Matrix", "1999-03-30", 8.2, [28, 878]),
          (11, "Star Wars", "1977-05-25", 8.2, [12, 28, 878])]


def seed():
    # Gêneros — upsert simples
    for i, n in GENRES.items():
        if not db.session.get(Genre, i):
            db.session.add(Genre(id=i, name=n))
    db.session.flush()

    # SEMPRE garante admin e demo (mesmo que já existam outros usuários)
    if not User.query.filter_by(username="admin").first():
        db.session.add(User(username="admin", email="admin@cinelog.dev",
                            password_hash=hash_pw(os.getenv("ADMIN_INITIAL_PASSWORD", "admin12345")), role="admin"))
    if not User.query.filter_by(username="demo").first():
        db.session.add(User(username="demo", email="demo@cinelog.dev",
                            password_hash=hash_pw("demo12345")))
    db.session.flush()

    for mid, t, d, v, gs in MOVIES:
        if not db.session.get(Movie, mid):
            db.session.add(Movie(id=mid, title=t, release_date=d, vote=v,
                                 genres=[db.session.get(Genre, g) for g in gs]))

    # Dados antigos: todo filme com registro no diário precisa constar como visto
    rated = db.session.query(Rating.user_id, Rating.movie_id).distinct().all()
    seen = set(db.session.query(Watched.user_id, Watched.movie_id).all())
    for uid, mid in rated:
        if (uid, mid) not in seen:
            db.session.add(Watched(user_id=uid, movie_id=mid))
    db.session.commit()