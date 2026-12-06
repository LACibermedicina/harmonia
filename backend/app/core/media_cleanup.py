"""Remoção física de mídia (LGPD art. 18, VI — eliminação).

Onde a mídia mora (relativo a MEDIA_ROOT):
- `u{id}/…`        envios do usuário (áudio, foto, gravação) — tabela assets
- `stems/{uuid}/…` faixas separadas na transcrição; entram nas composições como `layers[].audio`
- `exports/{uuid}/…` arquivos exportados (links de download temporários)

`user_media_targets` + `remove_paths` rodam na exclusão da conta. `sweep` (python -m app.cleanup, diário) apaga pastas `u{id}`
de contas que não existem mais, exports antigos e stems antigos que nenhuma composição usa.
"""
from __future__ import annotations

import os
import shutil
import time
from pathlib import Path
from typing import Iterable

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Asset, Composition, User
from .config import settings

TEMP_TTL_DAYS = float(os.getenv("MEDIA_TEMP_TTL_DAYS", "7"))


def _root() -> Path:
    return Path(settings().media_root).resolve()


def _inside(base: Path, rel: str) -> Path | None:
    """Caminho absoluto de `rel` se estiver dentro de MEDIA_ROOT (nunca sai da pasta)."""
    if not rel:
        return None
    rel = rel.removeprefix("/api/media/").lstrip("/")
    p = (base / rel).resolve()
    return p if base in p.parents else None


def score_media(score: dict | None) -> set[str]:
    """Arquivos de mídia citados numa partitura (camadas com áudio)."""
    out: set[str] = set()
    for layer in (score or {}).get("layers", []) or []:
        a = layer.get("audio") if isinstance(layer, dict) else None
        if isinstance(a, str) and a:
            out.add(a.removeprefix("/api/media/").lstrip("/"))
    return out


def _composition_media(c: Composition) -> set[str]:
    refs = score_media(c.score)
    if c.preview_audio:
        refs.add(c.preview_audio.removeprefix("/api/media/").lstrip("/"))
    return refs


def _remove(p: Path) -> int:
    """Apaga arquivo ou pasta; devolve bytes liberados."""
    try:
        if p.is_dir():
            size = sum(f.stat().st_size for f in p.rglob("*") if f.is_file())
            shutil.rmtree(p, ignore_errors=True)
            return size
        if p.is_file():
            size = p.stat().st_size
            p.unlink(missing_ok=True)
            return size
    except OSError:
        pass
    return 0


def _stem_dir(base: Path, p: Path) -> Path:
    """stems/{uuid}/vocals.wav → stems/{uuid} (a pasta inteira pertence a uma transcrição)."""
    rel = p.relative_to(base).parts
    return base / rel[0] / rel[1] if len(rel) >= 3 and rel[0] in ("stems", "exports") else p


def user_media_targets(db: Session, user_id: int) -> set[Path]:
    """O que apagar do disco ao excluir a conta. Calcular ANTES de apagar as linhas do banco
    (as composições dizem quais stems são desta conta); apagar com `remove_paths` depois do commit."""
    base = _root()
    mine = list(db.scalars(select(Composition).where(Composition.owner_id == user_id)))
    targets: set[Path] = set()
    for a in db.scalars(select(Asset).where(Asset.owner_id == user_id)):
        if (p := _inside(base, a.path)):
            targets.add(p)
    others: set[str] = set()
    for c in db.scalars(select(Composition).where(Composition.owner_id != user_id)):
        others |= _composition_media(c)
    for c in mine:
        for rel in _composition_media(c):
            if rel in others:  # outra conta usa o mesmo arquivo: fica
                continue
            if (p := _inside(base, rel)):
                targets.add(_stem_dir(base, p))
    targets.add(base / f"u{user_id}")
    return targets


def remove_paths(targets: Iterable[Path]) -> int:
    """Apaga os caminhos; devolve bytes liberados."""
    return sum(_remove(p) for p in targets)


def _older_than(p: Path, days: float) -> bool:
    try:
        return time.time() - p.stat().st_mtime > days * 86400
    except OSError:
        return False


def sweep(db: Session, ttl_days: float = TEMP_TTL_DAYS) -> dict:
    """Limpeza periódica. Idempotente; nunca apaga mídia citada por uma composição existente."""
    base = _root()
    if not base.is_dir():
        return {"orphan_users": 0, "exports": 0, "stems": 0, "bytes": 0}
    users = set(db.scalars(select(User.id)))
    referenced: set[str] = set()
    for c in db.scalars(select(Composition)):
        referenced |= _composition_media(c)
    used_dirs = {"/".join(r.split("/")[:2]) for r in referenced}
    out = {"orphan_users": 0, "exports": 0, "stems": 0, "bytes": 0}

    for d in base.iterdir():  # u{id} de contas que já não existem (excluídas antes da v0.14)
        if d.is_dir() and d.name.startswith("u") and d.name[1:].isdigit() and int(d.name[1:]) not in users:
            out["bytes"] += _remove(d); out["orphan_users"] += 1
    for kind in ("exports", "stems"):
        for d in _children(base / kind):
            if f"{kind}/{d.name}" in used_dirs or not _older_than(d, ttl_days):
                continue
            out["bytes"] += _remove(d); out[kind] += 1
    return out


def _children(d: Path) -> Iterable[Path]:
    try:
        return [x for x in d.iterdir() if x.is_dir()]
    except OSError:
        return []
