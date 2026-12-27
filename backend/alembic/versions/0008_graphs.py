"""graphs saved on the server with an optional read-only share link

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-27 20:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0008'
down_revision: Union[str, None] = '0007'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'graphs',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=200), nullable=False),
        sa.Column('state', sa.JSON(), nullable=False),
        sa.Column('share_token_hash', sa.String(length=64), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_graphs_user_id', 'graphs', ['user_id'])
    op.create_index('ix_graphs_share_token_hash', 'graphs', ['share_token_hash'], unique=True)


def downgrade() -> None:
    op.drop_index('ix_graphs_share_token_hash', table_name='graphs')
    op.drop_index('ix_graphs_user_id', table_name='graphs')
    op.drop_table('graphs')
