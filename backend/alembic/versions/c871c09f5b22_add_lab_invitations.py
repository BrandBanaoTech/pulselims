"""Store team invitations independently of user accounts."""
import uuid
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = "c871c09f5b22"
down_revision: Union[str, Sequence[str], None] = "5fc12ab482a1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "lab_invitations",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("lab_id", sa.Uuid(), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("role", sa.String(length=32), nullable=False),
        sa.Column("otp_hash", sa.String(length=255), nullable=True),
        sa.Column("otp_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("otp_attempts", sa.Integer(), server_default="0", nullable=False),
        sa.Column("created_by_id", sa.Uuid(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["created_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["lab_id"], ["labs.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("lab_id", "email", name="uix_lab_invitation_email"),
    )
    op.create_index(
        "ix_lab_invitations_id",
        "lab_invitations",
        ["id"],
        unique=False,
    )
    op.create_index(
        "ix_lab_invitations_lab_expiry",
        "lab_invitations",
        ["lab_id", "otp_expires_at"],
        unique=False,
    )

    connection = op.get_bind()
    legacy_memberships = sa.table(
        "lab_memberships",
        sa.column("id", sa.Uuid()),
        sa.column("user_id", sa.Uuid()),
        sa.column("lab_id", sa.Uuid()),
        sa.column("permissions", sa.JSON()),
        sa.column("status", sa.String()),
        sa.column("otp_hash", sa.String()),
        sa.column("otp_expires_at", sa.DateTime(timezone=True)),
        sa.column("otp_attempts", sa.Integer()),
        sa.column("account_setup_required", sa.Boolean()),
    )
    users = sa.table(
        "users",
        sa.column("id", sa.Uuid()),
        sa.column("email", sa.String()),
        sa.column("full_name", sa.String()),
        sa.column("is_active", sa.Boolean()),
    )
    labs = sa.table(
        "labs",
        sa.column("owner_id", sa.Uuid()),
    )
    audit_logs = sa.table(
        "lab_access_audit_logs",
        sa.column("target_user_id", sa.Uuid()),
    )
    invitation_table = sa.table(
        "lab_invitations",
        sa.column("id", sa.Uuid()),
        sa.column("lab_id", sa.Uuid()),
        sa.column("email", sa.String()),
        sa.column("role", sa.String()),
        sa.column("otp_hash", sa.String()),
        sa.column("otp_expires_at", sa.DateTime(timezone=True)),
        sa.column("otp_attempts", sa.Integer()),
        sa.column("created_by_id", sa.Uuid()),
    )
    legacy_rows = connection.execute(
        sa.select(
            legacy_memberships.c.id,
            legacy_memberships.c.user_id,
            legacy_memberships.c.lab_id,
            legacy_memberships.c.permissions,
            legacy_memberships.c.otp_hash,
            legacy_memberships.c.otp_expires_at,
            legacy_memberships.c.otp_attempts,
            legacy_memberships.c.account_setup_required,
            users.c.email,
            users.c.full_name,
            users.c.is_active,
        )
        .select_from(
            legacy_memberships.join(users, users.c.id == legacy_memberships.c.user_id)
        )
        .where(legacy_memberships.c.status == "PENDING")
    ).mappings()
    legacy_user_ids = set()
    for row in legacy_rows:
        permissions = row["permissions"] or []
        connection.execute(
            invitation_table.insert().values(
                id=uuid.uuid4(),
                lab_id=row["lab_id"],
                email=row["email"].strip().lower(),
                role=permissions[0] if permissions else "staff",
                otp_hash=row["otp_hash"],
                otp_expires_at=row["otp_expires_at"],
                otp_attempts=row["otp_attempts"] or 0,
                created_by_id=None,
            )
        )
        connection.execute(
            legacy_memberships.delete().where(legacy_memberships.c.id == row["id"])
        )
        if (
            row["account_setup_required"]
            and row["full_name"] == "Invited team member"
            and not row["is_active"]
        ):
            legacy_user_ids.add(row["user_id"])

    for user_id in legacy_user_ids:
        connection.execute(
            audit_logs.update()
            .where(audit_logs.c.target_user_id == user_id)
            .values(target_user_id=None)
        )
        connection.execute(
            users.delete()
            .where(users.c.id == user_id)
            .where(
                ~sa.exists(
                    sa.select(1).where(legacy_memberships.c.user_id == user_id)
                )
            )
            .where(~sa.exists(sa.select(1).where(labs.c.owner_id == user_id)))
        )


def downgrade() -> None:
    op.drop_index("ix_lab_invitations_lab_expiry", table_name="lab_invitations")
    op.drop_index("ix_lab_invitations_id", table_name="lab_invitations")
    op.drop_table("lab_invitations")
