"""Migrações Alembic: banco novo, banco legado (create_all ≤ v0.13) e ausência de divergência modelos × migrações."""
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine, inspect, text

from app import migrate
from app.core.db import Base


def _engine(tmp_path, name):
    return create_engine(f"sqlite:///{tmp_path / name}")


def _head():
    return ScriptDirectory.from_config(migrate.alembic_config()).get_current_head()


def test_banco_novo_sem_divergencia(tmp_path):
    eng = _engine(tmp_path, "novo.db")
    assert migrate.upgrade(eng) == "novo"
    with eng.connect() as conn:
        assert conn.execute(text("select version_num from alembic_version")).scalar() == _head()
        diff = compare_metadata(MigrationContext.configure(conn), Base.metadata)
    # se falhar: um modelo mudou sem migração — gere com `python -m app.migrate revision "…"`
    assert diff == [], diff
    assert migrate.upgrade(eng) == "ok"  # idempotente


def test_banco_legado_e_carimbado_sem_perder_dados(tmp_path):
    eng = _engine(tmp_path, "legado.db")
    with eng.begin() as conn:  # schema da v0.13 (= baseline), sem a tabela alembic_version
        command.upgrade(migrate.alembic_config(conn), migrate.BASELINE)
        conn.execute(text("drop table alembic_version"))
    with eng.begin() as conn:
        conn.execute(text("insert into audit_log (action, detail, at) values ('x', '{}', '2026-01-01')"))
    assert migrate.upgrade(eng) == "legado"
    with eng.connect() as conn:
        assert conn.execute(text("select version_num from alembic_version")).scalar() == _head()
        assert conn.execute(text("select count(*) from audit_log")).scalar() == 1
    assert "collab_key" in {c["name"] for c in inspect(eng).get_columns("compositions")}
    assert migrate.upgrade(eng) == "ok"
