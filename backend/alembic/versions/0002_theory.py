"""theory cards

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-24 19:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0002'
down_revision: Union[str, None] = '0001'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('topics', schema=None) as batch_op:
        batch_op.add_column(sa.Column('grade', sa.Integer(), nullable=True))

    op.create_table(
        'theory_cards',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('owner_id', sa.Integer(), nullable=True),
        sa.Column('topic_id', sa.Integer(), nullable=True),
        sa.Column('skill_id', sa.Integer(), nullable=True),
        sa.Column('title', sa.String(length=200), nullable=False),
        sa.Column('body', sa.Text(), nullable=False),
        sa.Column('formulas', sa.JSON(), nullable=False),
        sa.Column('examples', sa.JSON(), nullable=False),
        sa.Column('diagrams', sa.JSON(), nullable=False),
        sa.Column('position', sa.Integer(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['owner_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['topic_id'], ['topics.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['skill_id'], ['skills.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    with op.batch_alter_table('theory_cards', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_theory_cards_owner_id'), ['owner_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_theory_cards_topic_id'), ['topic_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_theory_cards_skill_id'), ['skill_id'], unique=False)


def downgrade() -> None:
    with op.batch_alter_table('theory_cards', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_theory_cards_skill_id'))
        batch_op.drop_index(batch_op.f('ix_theory_cards_topic_id'))
        batch_op.drop_index(batch_op.f('ix_theory_cards_owner_id'))
    op.drop_table('theory_cards')
    with op.batch_alter_table('topics', schema=None) as batch_op:
        batch_op.drop_column('grade')
