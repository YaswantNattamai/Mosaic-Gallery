"""album covers: a chosen photo or an uploaded image

Revision ID: 5c1d2e3f4a6b
Revises: 13a2efbbd5ae
Create Date: 2026-12-02 18:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '5c1d2e3f4a6b'
down_revision: Union[str, Sequence[str], None] = '13a2efbbd5ae'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('albums', schema=None) as batch_op:
        batch_op.add_column(sa.Column('cover_photo_id', sa.String(length=36), nullable=True))
        batch_op.add_column(sa.Column('cover_key', sa.String(length=200), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table('albums', schema=None) as batch_op:
        batch_op.drop_column('cover_key')
        batch_op.drop_column('cover_photo_id')
