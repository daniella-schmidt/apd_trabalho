import json
from django.db import models
from django.utils import timezone

IMG = "https://image.tmdb.org/t/p/"


def img(path, size):
    return f"{IMG}{size}{path}" if path else None


class User(models.Model):
    username = models.CharField(max_length=30, unique=True)
    email = models.CharField(max_length=120, unique=True)
    password_hash = models.CharField(max_length=255)
    role = models.CharField(max_length=10, default="user")
    active = models.BooleanField(default=True)
    bio = models.CharField(max_length=300, blank=True, default="")
    created_at = models.DateTimeField(default=timezone.now)

    def to_dict(self):
        return dict(id=self.id, username=self.username, email=self.email, role=self.role,
                    active=self.active, bio=self.bio, created_at=self.created_at.isoformat())


class Genre(models.Model):
    id = models.IntegerField(primary_key=True)
    name = models.CharField(max_length=50)


class Movie(models.Model):
    id = models.IntegerField(primary_key=True)  # id do TMDB
    title = models.CharField(max_length=300)
    original_title = models.CharField(max_length=300, null=True, blank=True)
    overview = models.TextField(blank=True, default="")
    poster_path = models.CharField(max_length=100, null=True, blank=True)
    backdrop_path = models.CharField(max_length=100, null=True, blank=True)
    release_date = models.CharField(max_length=10, null=True, blank=True)
    runtime = models.IntegerField(null=True, blank=True)
    vote = models.FloatField(default=0)
    director = models.CharField(max_length=200, null=True, blank=True)
    cast_json = models.TextField(default="[]")
    fetched_at = models.DateTimeField(null=True, blank=True)
    genres = models.ManyToManyField(Genre, blank=True)

    def summary(self):
        return dict(id=self.id, title=self.title, poster=img(self.poster_path, "w342"),
                    year=(self.release_date or "")[:4], vote=round(self.vote or 0, 1))

    def to_dict(self):
        d = self.summary()
        d.update(original_title=self.original_title, overview=self.overview, backdrop=img(self.backdrop_path, "w1280"),
                 runtime=self.runtime, director=self.director, genres=[g.name for g in self.genres.all()],
                 cast=json.loads(self.cast_json or "[]"))
        return d


class Rating(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    movie = models.ForeignKey(Movie, on_delete=models.CASCADE)
    score = models.FloatField()
    review = models.TextField(blank=True, default="")
    watched_at = models.DateTimeField(default=timezone.now)

    class Meta:
        unique_together = ("user", "movie")


class Watchlist(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    movie = models.ForeignKey(Movie, on_delete=models.CASCADE)
    added_at = models.DateTimeField(default=timezone.now)

    class Meta:
        unique_together = ("user", "movie")


class MovieList(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    name = models.CharField(max_length=100)
    description = models.CharField(max_length=300, blank=True, default="")
    created_at = models.DateTimeField(default=timezone.now)


class ListItem(models.Model):
    list = models.ForeignKey(MovieList, on_delete=models.CASCADE, related_name="items")
    movie = models.ForeignKey(Movie, on_delete=models.CASCADE)
    position = models.IntegerField(default=0)

    class Meta:
        unique_together = ("list", "movie")


class Activity(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    kind = models.CharField(max_length=30)
    movie = models.ForeignKey(Movie, null=True, blank=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(default=timezone.now)

    def to_dict(self):
        return dict(id=self.id, kind=self.kind, user=self.user.username, created_at=self.created_at.isoformat(),
                    movie=self.movie.summary() if self.movie else None)


class AuditLog(models.Model):
    actor = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL)
    action = models.CharField(max_length=60)
    detail = models.CharField(max_length=500, blank=True, default="")
    created_at = models.DateTimeField(default=timezone.now)

    def to_dict(self):
        return dict(id=self.id, actor_id=self.actor_id, action=self.action, detail=self.detail,
                    created_at=self.created_at.isoformat())
