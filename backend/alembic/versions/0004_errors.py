"""error reasons on attempts

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-26 18:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0004'
down_revision: Union[str, None] = '0003'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('attempts', schema=None) as batch_op:
        batch_op.add_column(sa.Column('error_type', sa.String(length=30), nullable=True))
        batch_op.add_column(sa.Column('error_note', sa.Text(), nullable=True))
        batch_op.add_column(sa.Column('suggested_error_type', sa.String(length=30), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table('attempts', schema=None) as batch_op:
        batch_op.drop_column('suggested_error_type')
        batch_op.drop_column('error_note')
        batch_op.drop_column('error_type')
