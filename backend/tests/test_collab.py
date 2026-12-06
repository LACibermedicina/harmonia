"""Colaboração ao vivo: convite, passe para a sala e revogação."""
import fakeredis
import jwt
from fastapi.testclient import TestClient

from app import migrate
from app.core.config import settings
from app.routers import media

media._r = fakeredis.FakeRedis(decode_responses=True)
from app.main import app  # noqa: E402

migrate.main()
c = TestClient(app)


def _user(email):
    r = c.post("/api/auth/register", json={"email": email, "name": "Ana Teste", "password": "segredo123", "consent": True})
    if r.status_code == 409:
        r = c.post("/api/auth/login", json={"email": email, "password": "segredo123"})
    body = r.json()
    return {"Authorization": "Bearer " + body["token"]}, body["user"]["id"]


def _grant(token):
    return jwt.decode(token, settings().jwt_secret, algorithms=["HS256"])


def test_convite_passe_e_revogacao():
    dono, dono_id = _user("colab-dono@b.com")
    conv, conv_id = _user("colab-conv@b.com")
    cid = c.post("/api/compositions", json={"title": "A quatro mãos"}, headers=dono).json()["id"]

    assert c.post(f"/api/compositions/{cid}/collab", headers=conv).status_code == 404  # só o dono convida
    s = c.post(f"/api/compositions/{cid}/collab", headers=dono).json()
    assert s["room"].startswith(f"score:{cid}:") and "/colab/" in s["inviteUrl"]
    g = _grant(s["grant"])
    assert g["kind"] == "collab" and g["room"] == s["room"] and g["sub"] == str(dono_id)
    assert c.post(f"/api/compositions/{cid}/collab", headers=dono).json()["room"] == s["room"]  # mesma sala

    j = c.post("/api/collab/join", json={"invite": s["invite"]}, headers=conv).json()
    assert j["room"] == s["room"] and j["compositionId"] == cid and j["owner"] == "Ana" and not j["isOwner"]
    assert j["score"]["title"] == "A quatro mãos"
    assert _grant(j["grant"])["sub"] == str(conv_id)
    # o passe e o convite não servem como login
    for tok in (j["grant"], s["invite"]):
        assert c.get("/api/compositions", headers={"Authorization": "Bearer " + tok}).status_code == 401

    assert c.post("/api/collab/join", json={"invite": "lixo"}, headers=conv).status_code == 400
    assert c.post("/api/collab/join", json={"invite": s["invite"]}).status_code == 401

    novo = c.post(f"/api/compositions/{cid}/collab", json={"rotate": True}, headers=dono).json()
    assert novo["room"] != s["room"]
    assert c.post("/api/collab/join", json={"invite": s["invite"]}, headers=conv).status_code == 410
    assert c.post("/api/collab/join", json={"invite": novo["invite"]}, headers=conv).status_code == 200

    assert c.delete(f"/api/compositions/{cid}/collab", headers=dono).status_code == 200
    assert c.post("/api/collab/join", json={"invite": novo["invite"]}, headers=conv).status_code == 410
