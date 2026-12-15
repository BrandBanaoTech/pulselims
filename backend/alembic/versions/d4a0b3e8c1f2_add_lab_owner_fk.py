"""Add the laboratory owner foreign key for PostgreSQL."""
from typing import Sequence, Union

from alembic import op


revision: str = "d4a0b3e8c1f2"
down_revision: Union[str, Sequence[str], None] = "82df71212772"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    if op.get_bind().dialect.name == "postgresql":
        op.create_foreign_key(
            "fk_lab_owner_id",
            "labs",
            "users",
            ["owner_id"],
            ["id"],
            ondelete="RESTRICT",
        )


def downgrade() -> None:
    if op.get_bind().dialect.name == "postgresql":
        op.drop_constraint("fk_lab_owner_id", "labs", type_="foreignkey")
