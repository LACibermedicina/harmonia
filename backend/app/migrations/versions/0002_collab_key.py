"""colaboração ao vivo: chave da sala por composição

Revision ID: 0002_collab_key
Revises: 0001_baseline
Create Date: 2026-12-06
"""
import sqlalchemy as sa
from alembic import op

revision = "0002_collab_key"
down_revision = "0001_baseline"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("compositions") as b:
        b.add_column(sa.Column("collab_key", sa.String(32), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("compositions") as b:
        b.drop_column("collab_key")
