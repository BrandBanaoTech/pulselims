"""Add user token version for server-side session revocation."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e4f9a2c6b781"
down_revision: Union[str, Sequence[str], None] = "d2e7a4c91f63"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch_op:
        batch_op.add_column(
            sa.Column("token_version", sa.Integer(), nullable=False, server_default="0")
        )


def downgrade() -> None:
    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_column("token_version")
