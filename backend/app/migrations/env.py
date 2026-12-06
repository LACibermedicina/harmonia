"""Ambiente do Alembic do harmonIA.

A configuração é montada em código (app.migrate.alembic_config) — não há alembic.ini, para funcionar igual
no container (/srv/app), no CI e no desenvolvimento local. A conexão vem do engine do app (DATABASE_URL).
"""
from alembic import context

from app.core.db import Base, engine
import app.models  # noqa: F401  (registra as tabelas no metadata)

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    context.configure(url=str(engine.url), target_metadata=target_metadata, literal_binds=True,
                      render_as_batch=engine.url.get_backend_name() == "sqlite")
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    conn = context.config.attributes.get("connection")
    if conn is not None:
        _run(conn)
        return
    with engine.begin() as conn:
        _run(conn)


def _run(conn) -> None:
    # SQLite não tem ALTER TABLE completo: "batch mode" recria a tabela quando preciso.
    context.configure(connection=conn, target_metadata=target_metadata, compare_type=True,
                      render_as_batch=conn.dialect.name == "sqlite")
    with context.begin_transaction():
        context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
