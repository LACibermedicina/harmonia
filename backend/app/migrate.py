"""Aplica as migrações do banco (Alembic) e cria o administrador inicial.

Uso: `python -m app.migrate` (o deploy roda a cada atualização; é idempotente).

- Banco novo: `alembic upgrade head` cria tudo a partir de app/migrations/versions.
- Banco anterior à v0.14 (criado por `create_all`, sem a tabela alembic_version): completa as tabelas que
  faltarem como antes, carimba a revisão baseline e segue com as migrações novas — nada é recriado.

Nova migração (desenvolvimento): `cd backend && python -m app.migrate revision "descrição"`
(gera o arquivo comparando os modelos com o banco local; revise antes de commitar).
"""
import sys
from datetime import datetime, timezone
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import inspect, select

from .core.config import settings
from .core.db import Base, SessionLocal, engine
from .core.security import email_index, encrypt, hash_password
from .models import User

BASELINE = "0001_baseline"


def alembic_config(conn=None) -> Config:
    cfg = Config()
    cfg.set_main_option("script_location", str(Path(__file__).parent / "migrations"))
    cfg.set_main_option("sqlalchemy.url", str(engine.url).replace("%", "%%"))
    if conn is not None:
        cfg.attributes["connection"] = conn
    return cfg


def upgrade(eng=None) -> str:
    """Leva o schema à última revisão. Devolve o que foi feito: 'novo', 'legado' ou 'ok'."""
    with (eng or engine).begin() as conn:
        cfg = alembic_config(conn)
        tables = set(inspect(conn).get_table_names())
        state = "ok"
        if "alembic_version" not in tables:
            if "users" in tables:  # banco criado por create_all (≤ v0.13)
                Base.metadata.create_all(conn)
                command.stamp(cfg, BASELINE)
                state = "legado"
            else:
                state = "novo"
        command.upgrade(cfg, "head")
    return state


def ensure_admin() -> None:
    s = settings()
    if not (s.admin_email and s.admin_password):
        return
    with SessionLocal() as db:
        if not db.scalar(select(User).where(User.email_idx == email_index(s.admin_email))):
            db.add(User(email_idx=email_index(s.admin_email), email_enc=encrypt(s.admin_email.lower()),
                        name_enc=encrypt("Administrador"), password_hash=hash_password(s.admin_password),
                        role="admin", consent_at=datetime.now(timezone.utc), consent_version="admin", workspace={}))
            db.commit()
            print("[migrate] admin criado")


def main():
    state = upgrade()
    if state == "legado":
        print(f"[migrate] banco existente carimbado em {BASELINE}")
    ensure_admin()
    print("[migrate] schema ok")


if __name__ == "__main__":
    if len(sys.argv) >= 3 and sys.argv[1] == "revision":
        command.revision(alembic_config(), message=" ".join(sys.argv[2:]), autogenerate=True)
    else:
        main()
