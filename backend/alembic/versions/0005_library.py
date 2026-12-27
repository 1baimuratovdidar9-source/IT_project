"""library files

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-26 23:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0005'
down_revision: Union[str, None] = '0004'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'library_files',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('owner_id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=255), nullable=False),
        sa.Column('content_type', sa.String(length=100), nullable=False),
        sa.Column('size_bytes', sa.Integer(), nullable=False),
        sa.Column('data', sa.LargeBinary(), nullable=False),
        sa.Column('subject_id', sa.Integer(), nullable=True),
        sa.Column('topic_id', sa.Integer(), nullable=True),
        sa.Column('skill_id', sa.Integer(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['owner_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['subject_id'], ['subjects.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['topic_id'], ['topics.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['skill_id'], ['skills.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_library_files_owner_id', 'library_files', ['owner_id'])
    op.create_index('ix_library_files_subject_id', 'library_files', ['subject_id'])
    op.create_index('ix_library_files_topic_id', 'library_files', ['topic_id'])
    op.create_index('ix_library_files_skill_id', 'library_files', ['skill_id'])
    op.create_index('ix_library_files_created_at', 'library_files', ['created_at'])


def downgrade() -> None:
    op.drop_index('ix_library_files_created_at', table_name='library_files')
    op.drop_index('ix_library_files_skill_id', table_name='library_files')
    op.drop_index('ix_library_files_topic_id', table_name='library_files')
    op.drop_index('ix_library_files_subject_id', table_name='library_files')
    op.drop_index('ix_library_files_owner_id', table_name='library_files')
    op.drop_table('library_files')
