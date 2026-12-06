"""LGPD: a exclusão da conta apaga a mídia do disco; a limpeza diária remove o que sobrou."""
import os
import time
from pathlib import Path

import fakeredis
from fastapi.testclient import TestClient

from app import cleanup, migrate
from app.core.config import settings
from app.routers import media

media._r = fakeredis.FakeRedis(decode_responses=True)
from app.main import app  # noqa: E402

migrate.main()
c = TestClient(app)
ROOT = Path(settings().media_root)
WAV = b"RIFF" + b"\0" * 40


def _user(email):
    r = c.post("/api/auth/register", json={"email": email, "name": "Teste", "password": "segredo123", "consent": True})
    if r.status_code == 409:
        r = c.post("/api/auth/login", json={"email": email, "password": "segredo123"})
    return {"Authorization": "Bearer " + r.json()["token"]}


def _stem(name):
    p = ROOT / "stems" / name / "vocals.wav"
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_bytes(WAV)
    return f"stems/{name}/vocals.wav"


def _comp(h, audio):
    comp = c.post("/api/compositions", json={"title": "Com voz"}, headers=h).json()
    score = comp["score"] | {"layers": [{"id": "v", "name": "Voz", "kind": "voice", "staff": "treble",
                                         "notes": [], "audio": audio}]}
    assert c.patch(f"/api/compositions/{comp['id']}", json={"score": score, "version": 1}, headers=h).status_code == 200


def test_excluir_conta_apaga_midia_do_disco():
    h = _user("lgpd@b.com")
    up = c.post("/api/assets", data={"kind": "audio"}, files={"file": ("a.wav", WAV, "audio/wav")}, headers=h).json()
    uid = up["path"].split("/")[0]
    so_meu, compartilhado = _stem("so-meu"), _stem("compartilhado")
    _comp(h, so_meu)
    _comp(h, compartilhado)
    _comp(_user("outra@b.com"), compartilhado)  # outra conta usa a mesma faixa: não pode sumir
    assert (ROOT / up["path"]).is_file()

    r = c.delete("/api/account", headers=h)
    assert r.status_code == 200 and r.json()["mediaFreedBytes"] > 0
    assert not (ROOT / uid).exists()
    assert not (ROOT / "stems" / "so-meu").exists()
    assert (ROOT / compartilhado).is_file()
    assert c.get("/api/media/" + up["path"]).status_code == 404


def test_limpeza_diaria():
    velho = time.time() - 30 * 86400
    orfa = ROOT / "u987654" / "audio" / "x.wav"
    orfa.parent.mkdir(parents=True, exist_ok=True); orfa.write_bytes(WAV)
    exp_velho, exp_novo = ROOT / "exports" / "velho", ROOT / "exports" / "novo"
    for d in (exp_velho, exp_novo):
        d.mkdir(parents=True, exist_ok=True); (d / "a.mid").write_bytes(b"MThd")
    os.utime(exp_velho, (velho, velho))
    usado = _stem("usado-velho")
    _comp(_user("dono@b.com"), usado)
    _stem("sem-uso-velho")
    for name in ("usado-velho", "sem-uso-velho"):
        os.utime(ROOT / "stems" / name, (velho, velho))

    out = cleanup.main()
    assert out["orphan_users"] >= 1 and out["exports"] >= 1 and out["stems"] >= 1
    assert not orfa.parent.parent.exists()
    assert not exp_velho.exists() and exp_novo.exists()
    assert (ROOT / usado).is_file()
    assert not (ROOT / "stems" / "sem-uso-velho").exists()
    assert cleanup.main()["orphan_users"] == 0  # idempotente
