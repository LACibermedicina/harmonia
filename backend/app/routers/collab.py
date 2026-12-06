"""Colaboração ao vivo na partitura.

O dono gera um convite (link) para a composição. Quem abre o link (logado) recebe um passe curto, assinado
com o JWT_SECRET, que o serviço realtime exige para entrar na sala `score:{id}:{chave}`. As edições viajam
pelo WebSocket; só o navegador do dono grava no banco (autosave), então não há disputa de versão.
Encerrar (ou gerar outro link) troca a chave: convites e passes antigos deixam de valer.
"""
import secrets
import time

import jwt
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..core.config import settings
from ..core.db import get_db
from ..core.security import current_user, decrypt, require
from ..models import AuditLog, Composition, User

router = APIRouter(prefix="/api", tags=["collab"])

INVITE_TTL = 7 * 86400   # link de convite
GRANT_TTL = 12 * 3600    # passe para entrar na sala


def _sign(payload: dict, ttl: int) -> str:
    now = int(time.time())
    return jwt.encode({**payload, "iat": now, "exp": now + ttl}, settings().jwt_secret, algorithm="HS256")


def _room(c: Composition) -> str:
    return f"score:{c.id}:{c.collab_key}"


def _grant(c: Composition, user: User) -> str:
    return _sign({"kind": "collab", "sub": str(user.id), "room": _room(c), "cid": c.id}, GRANT_TTL)


def _first_name(u: User | None) -> str:
    try:
        return decrypt(u.name_enc).split(" ")[0] if u else "?"
    except Exception:
        return "?"


class StartIn(BaseModel):
    rotate: bool = False  # True: novo link, os anteriores param de funcionar


@router.post("/compositions/{cid}/collab")
def start(cid: int, body: StartIn | None = None, user: User = Depends(require("compose")),
          db: Session = Depends(get_db)):
    c = db.get(Composition, cid)
    if not c or c.owner_id != user.id:
        raise HTTPException(404, "Composição não encontrada")
    if not c.collab_key or (body and body.rotate):
        c.collab_key = secrets.token_hex(8)
        db.add(AuditLog(user_id=user.id, action="collab_start", detail={"composition": c.id}))
        db.commit()
    invite = _sign({"kind": "collab-invite", "cid": c.id, "key": c.collab_key}, INVITE_TTL)
    return {"room": _room(c), "grant": _grant(c, user), "invite": invite,
            "inviteUrl": f"{settings().public_base}/colab/{invite}", "expiresIn": INVITE_TTL}


@router.delete("/compositions/{cid}/collab")
def stop(cid: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    c = db.get(Composition, cid)
    if not c or c.owner_id != user.id:
        raise HTTPException(404, "Composição não encontrada")
    if c.collab_key:
        c.collab_key = None
        db.add(AuditLog(user_id=user.id, action="collab_stop", detail={"composition": c.id}))
        db.commit()
    return {"ok": True}


class JoinIn(BaseModel):
    invite: str


@router.post("/collab/join")
def join(body: JoinIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    try:
        inv = jwt.decode(body.invite, settings().jwt_secret, algorithms=["HS256"])
    except jwt.ExpiredSignatureError:
        raise HTTPException(410, "Este convite expirou — peça um link novo a quem compartilhou.")
    except jwt.PyJWTError:
        raise HTTPException(400, "Convite inválido")
    if inv.get("kind") != "collab-invite":
        raise HTTPException(400, "Convite inválido")
    c = db.get(Composition, int(inv.get("cid", 0)))
    if not c or not c.collab_key or not secrets.compare_digest(c.collab_key, str(inv.get("key", ""))):
        raise HTTPException(410, "A sessão de colaboração foi encerrada por quem compartilhou.")
    return {"room": _room(c), "grant": _grant(c, user), "compositionId": c.id, "title": c.title,
            "score": c.score, "version": c.version, "owner": _first_name(db.get(User, c.owner_id)),
            "isOwner": c.owner_id == user.id}
