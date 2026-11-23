from django.core.management import call_command
from django.test import TestCase, override_settings


@override_settings(TMDB_API_KEY="")
class ApiTests(TestCase):
    def setUp(self):
        call_command("seed")

    def post(self, url, data, h=None, method="post"):
        return getattr(self.client, method)(url, data, content_type="application/json", headers=h or {})

    def auth(self, u, p):
        t = self.post("/api/auth/login", {"username": u, "password": p}).json()["token"]
        return {"Authorization": f"Bearer {t}"}

    def test_register_validation(self):
        self.assertEqual(self.post("/api/auth/register", {"username": "a", "email": "x", "password": "1"}).status_code, 422)
        ok = {"username": "ana", "email": "ana@x.com", "password": "senha1234"}
        self.assertEqual(self.post("/api/auth/register", ok).status_code, 201)
        self.assertEqual(self.post("/api/auth/register", ok).status_code, 409)

    def test_login_fail_is_audited(self):
        self.assertEqual(self.post("/api/auth/login", {"username": "demo", "password": "x"}).status_code, 401)
        r = self.client.get("/api/admin/logs", headers=self.auth("admin", "admin12345"))
        self.assertEqual(r.json()[0]["action"], "auth.login_failed")

    def test_rate_and_watchlist(self):
        h = self.auth("demo", "demo12345")
        self.assertEqual(self.post("/api/me/movies/603/watchlist", None, h, "put").status_code, 204)
        self.assertEqual(len(self.client.get("/api/me/watchlist", headers=h).json()), 1)
        self.assertEqual(self.post("/api/me/movies/603/rating", {"score": 4.5}, h, "put").status_code, 200)
        self.assertEqual(self.client.get("/api/me/watchlist", headers=h).json(), [])
        self.assertEqual(self.post("/api/me/movies/603/rating", {"score": 9}, h, "put").status_code, 422)

    def test_degraded_home_and_permissions(self):
        self.assertTrue(self.client.get("/api/movies/home").json()["degraded"])
        self.assertEqual(self.client.get("/api/admin/stats", headers=self.auth("demo", "demo12345")).status_code, 403)
        self.assertEqual(self.client.get("/api/admin/stats").status_code, 401)
        self.assertEqual(self.client.get("/api/admin/stats", headers=self.auth("admin", "admin12345")).json()["users"], 2)
