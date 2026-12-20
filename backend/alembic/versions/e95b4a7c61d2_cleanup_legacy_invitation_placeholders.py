"""Remove orphaned placeholder accounts left by legacy team invitations."""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = "e95b4a7c61d2"
down_revision: Union[str, Sequence[str], None] = "c871c09f5b22"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    connection = op.get_bind()
    metadata = sa.MetaData()
    metadata.reflect(bind=connection)
    users = metadata.tables["users"]
    memberships = metadata.tables["lab_memberships"]
    labs = metadata.tables["labs"]
    audit_logs = metadata.tables["lab_access_audit_logs"]
    user_defaults = users.alias("user_defaults")

    placeholders = connection.execute(
        sa.select(users.c.id).where(
            users.c.full_name == "Invited team member",
            users.c.is_active.is_(False),
            users.c.is_verified.is_(False),
            ~sa.exists(
                sa.select(1).where(memberships.c.user_id == users.c.id)
            ),
            ~sa.exists(sa.select(1).where(labs.c.owner_id == users.c.id)),
            ~sa.exists(
                sa.select(1).where(user_defaults.c.default_lab_id == users.c.id)
            ),
        )
    ).scalars().all()

    inspector = sa.inspect(connection)
    foreign_keys_by_table = {
        table_name: inspector.get_foreign_keys(table_name)
        for table_name in inspector.get_table_names()
    }

    for user_id in placeholders:
        connection.execute(
            audit_logs.update()
            .where(audit_logs.c.target_user_id == user_id)
            .values(target_user_id=None)
        )

        has_other_references = False
        for table_name, foreign_keys in foreign_keys_by_table.items():
            table = metadata.tables.get(table_name)
            if table is None:
                continue
            for foreign_key in foreign_keys:
                if foreign_key.get("referred_table") != "users":
                    continue
                for column_name in foreign_key.get("constrained_columns") or []:
                    if (
                        table_name == "lab_access_audit_logs"
                        and column_name == "target_user_id"
                    ):
                        continue
                    reference = connection.execute(
                        sa.select(1)
                        .select_from(table)
                        .where(table.c[column_name] == user_id)
                        .limit(1)
                    ).first()
                    if reference:
                        has_other_references = True
                        break
                if has_other_references:
                    break
            if has_other_references:
                break

        if not has_other_references:
            connection.execute(users.delete().where(users.c.id == user_id))


def downgrade() -> None:
    pass
