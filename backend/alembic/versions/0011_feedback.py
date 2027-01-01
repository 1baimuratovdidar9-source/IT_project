"""feedback messages

Revision ID: 0011
Revises: 0010
Create Date: 2027-01-01 00:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0011'
down_revision: Union[str, None] = '0010'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'feedback_messages',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('name', sa.String(length=120), nullable=False, server_default=''),
        sa.Column('email', sa.String(length=255), nullable=False, server_default=''),
        sa.Column('page', sa.String(length=200), nullable=False, server_default=''),
        sa.Column('message', sa.Text(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index('ix_feedback_messages_created_at', 'feedback_messages', ['created_at'])


def downgrade() -> None:
    op.drop_index('ix_feedback_messages_created_at', table_name='feedback_messages')
    op.drop_table('feedback_messages')
