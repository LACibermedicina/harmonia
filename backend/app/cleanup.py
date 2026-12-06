"""Limpeza periódica de mídia: `python -m app.cleanup` (cron diário na VPS e a cada deploy).

Apaga pastas de contas excluídas, exports com mais de MEDIA_TEMP_TTL_DAYS dias (padrão 7) e stems antigos
que nenhuma composição usa. Nunca toca em mídia citada por uma composição existente.
"""
import json

from .core.db import SessionLocal
from .core.media_cleanup import sweep
from .models import AuditLog


def main() -> dict:
    with SessionLocal() as db:
        out = sweep(db)
        if out["orphan_users"] or out["exports"] or out["stems"]:
            db.add(AuditLog(user_id=None, action="media_cleanup", detail=out))
            db.commit()
    print("[cleanup]", json.dumps(out))
    return out


if __name__ == "__main__":
    main()
