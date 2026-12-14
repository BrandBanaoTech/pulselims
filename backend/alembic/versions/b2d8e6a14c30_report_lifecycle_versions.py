"""Add immutable report versions and approval lifecycle audit."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "b2d8e6a14c30"
down_revision: Union[str, Sequence[str], None] = "a7c29e4b1f60"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    report_uniques = [
        constraint
        for constraint in sa.inspect(bind).get_unique_constraints("lab_reports")
        if constraint["column_names"] == ["intake_id"]
    ]

    with op.batch_alter_table(
        "lab_reports",
        recreate="always",
        naming_convention={"uq": "uq_%(table_name)s_%(column_0_name)s"},
    ) as batch_op:
        for constraint in report_uniques:
            batch_op.drop_constraint(
                constraint["name"] or "uq_lab_reports_intake_id",
                type_="unique",
            )
        batch_op.drop_constraint("ck_lab_report_status", type_="check")
        batch_op.add_column(
            sa.Column("version_number", sa.Integer(), nullable=False, server_default="1")
        )
        batch_op.add_column(sa.Column("amended_from_id", sa.Uuid(), nullable=True))
        batch_op.add_column(sa.Column("updated_by_id", sa.Uuid(), nullable=True))
        batch_op.add_column(sa.Column("reviewed_by_id", sa.Uuid(), nullable=True))
        batch_op.add_column(sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column("released_by_id", sa.Uuid(), nullable=True))
        batch_op.add_column(sa.Column("released_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.create_foreign_key(
            "fk_lab_reports_amended_from_id_lab_reports",
            "lab_reports",
            ["amended_from_id"],
            ["id"],
            ondelete="RESTRICT",
        )
        batch_op.create_foreign_key(
            "fk_lab_reports_updated_by_id_users", "users", ["updated_by_id"], ["id"]
        )
        batch_op.create_foreign_key(
            "fk_lab_reports_reviewed_by_id_users", "users", ["reviewed_by_id"], ["id"]
        )
        batch_op.create_foreign_key(
            "fk_lab_reports_released_by_id_users", "users", ["released_by_id"], ["id"]
        )
        batch_op.create_check_constraint(
            "ck_lab_report_status",
            "status IN ('draft', 'reviewed', 'approved', 'released')",
        )
        batch_op.create_unique_constraint(
            "uq_lab_report_version", ["intake_id", "version_number"]
        )

    op.execute(
        """
        UPDATE lab_reports
        SET status = 'released',
            released_by_id = approved_by_id,
            released_at = approved_at
        WHERE status = 'approved'
        """
    )

    op.create_table(
        "lab_report_version_events",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("report_id", sa.Uuid(), nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=True),
        sa.Column("actor_name", sa.String(length=255), nullable=False),
        sa.Column("action", sa.String(length=32), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.ForeignKeyConstraint(["report_id"], ["lab_reports.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["actor_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_lab_report_version_events_report",
        "lab_report_version_events",
        ["report_id", "created_at"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_lab_report_version_events_report",
        table_name="lab_report_version_events",
    )
    op.drop_table("lab_report_version_events")
    op.execute(
        """
        UPDATE lab_reports
        SET status = CASE
            WHEN status = 'released' THEN 'approved'
            WHEN status = 'reviewed' THEN 'draft'
            ELSE status
        END
        """
    )
    with op.batch_alter_table("lab_reports", recreate="always") as batch_op:
        batch_op.drop_constraint("uq_lab_report_version", type_="unique")
        batch_op.drop_constraint("ck_lab_report_status", type_="check")
        batch_op.drop_constraint(
            "fk_lab_reports_amended_from_id_lab_reports", type_="foreignkey"
        )
        batch_op.drop_constraint("fk_lab_reports_updated_by_id_users", type_="foreignkey")
        batch_op.drop_constraint("fk_lab_reports_reviewed_by_id_users", type_="foreignkey")
        batch_op.drop_constraint("fk_lab_reports_released_by_id_users", type_="foreignkey")
        batch_op.drop_column("released_at")
        batch_op.drop_column("released_by_id")
        batch_op.drop_column("reviewed_at")
        batch_op.drop_column("reviewed_by_id")
        batch_op.drop_column("updated_by_id")
        batch_op.drop_column("amended_from_id")
        batch_op.drop_column("version_number")
        batch_op.create_check_constraint(
            "ck_lab_report_status", "status IN ('draft', 'approved')"
        )
        batch_op.create_unique_constraint("uq_lab_reports_intake_id", ["intake_id"])
