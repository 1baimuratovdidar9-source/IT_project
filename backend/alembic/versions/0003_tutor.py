"""ai tutor messages

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-26 12:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0003'
down_revision: Union[str, None] = '0002'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'tutor_messages',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('skill_id', sa.Integer(), nullable=True),
        sa.Column('question_id', sa.Integer(), nullable=True),
        sa.Column('topic_id', sa.Integer(), nullable=True),
        sa.Column('mode', sa.String(length=20), nullable=False),
        sa.Column('role', sa.String(length=10), nullable=False),
        sa.Column('content', sa.Text(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['skill_id'], ['skills.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['question_id'], ['questions.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['topic_id'], ['topics.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
    )
    with op.batch_alter_table('tutor_messages', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_tutor_messages_user_id'), ['user_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_tutor_messages_skill_id'), ['skill_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_tutor_messages_question_id'), ['question_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_tutor_messages_topic_id'), ['topic_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_tutor_messages_created_at'), ['created_at'], unique=False)


def downgrade() -> None:
    with op.batch_alter_table('tutor_messages', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_tutor_messages_created_at'))
        batch_op.drop_index(batch_op.f('ix_tutor_messages_topic_id'))
        batch_op.drop_index(batch_op.f('ix_tutor_messages_question_id'))
        batch_op.drop_index(batch_op.f('ix_tutor_messages_skill_id'))
        batch_op.drop_index(batch_op.f('ix_tutor_messages_user_id'))
    op.drop_table('tutor_messages')
