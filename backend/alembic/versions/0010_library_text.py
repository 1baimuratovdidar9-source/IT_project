"""library file text content for search

Revision ID: 0010
Revises: 0009
Create Date: 2027-01-01 00:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0010'
down_revision: Union[str, None] = '0009'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('library_files') as batch_op:
        batch_op.add_column(sa.Column('text_content', sa.Text(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table('library_files') as batch_op:
        batch_op.drop_column('text_content')
