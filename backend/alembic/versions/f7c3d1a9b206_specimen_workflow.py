"""Add specimen lifecycle, audit events, and turnaround tracking."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "f7c3d1a9b206"
down_revision: Union[str, Sequence[str], None] = "d8e2a4f6b139"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        with op.get_context().autocommit_block():
            for value in (
                "SAMPLE_RECEIVED",
                "SAMPLE_REJECTED",
                "VERIFICATION",
                "READY",
            ):
                op.execute(
                    sa.text(
                        f"ALTER TYPE intakestatusenum ADD VALUE IF NOT EXISTS '{value}'"
                    )
                )

    with op.batch_alter_table("intakes") as batch_op:
        batch_op.add_column(sa.Column("sample_received_at", sa.DateTime(timezone=True)))
        batch_op.add_column(sa.Column("processing_started_at", sa.DateTime(timezone=True)))
        batch_op.add_column(sa.Column("verification_started_at", sa.DateTime(timezone=True)))
        batch_op.add_column(sa.Column("ready_at", sa.DateTime(timezone=True)))
        batch_op.add_column(sa.Column("completed_at", sa.DateTime(timezone=True)))
        batch_op.add_column(sa.Column("cancelled_at", sa.DateTime(timezone=True)))
        batch_op.add_column(sa.Column("report_released_at", sa.DateTime(timezone=True)))
        batch_op.add_column(sa.Column("turnaround_due_at", sa.DateTime(timezone=True)))
        batch_op.add_column(sa.Column("rejection_reason", sa.String(length=500)))

    op.create_table(
        "specimen_events",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("lab_id", sa.Uuid(), nullable=False),
        sa.Column("intake_id", sa.Uuid(), nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=True),
        sa.Column("actor_name", sa.String(length=255), nullable=False),
        sa.Column("action", sa.String(length=48), nullable=False),
        sa.Column("from_status", sa.String(length=32), nullable=True),
        sa.Column("to_status", sa.String(length=32), nullable=False),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["lab_id"], ["labs.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["intake_id"], ["intakes.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["actor_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_specimen_events_intake_created",
        "specimen_events",
        ["intake_id", "created_at"],
    )
    op.create_index(
        "ix_specimen_events_lab_created",
        "specimen_events",
        ["lab_id", "created_at"],
    )

    op.execute(
        """
        UPDATE intakes
        SET report_released_at = (
            SELECT MAX(lab_reports.released_at)
            FROM lab_reports
            WHERE lab_reports.intake_id = intakes.id
              AND lab_reports.status = 'released'
        )
        WHERE EXISTS (
            SELECT 1
            FROM lab_reports
            WHERE lab_reports.intake_id = intakes.id
              AND lab_reports.status = 'released'
        )
        """
    )
    op.execute(
        """
        UPDATE intakes
        SET status = 'READY'
            , ready_at = report_released_at
        WHERE status = 'COMPLETED'
          AND balance_due > 0
          AND report_released_at IS NOT NULL
        """
    )
    op.execute(
        """
        UPDATE intakes
        SET completed_at = report_released_at
        WHERE status = 'COMPLETED'
          AND report_released_at IS NOT NULL
        """
    )
    op.execute(
        """
        UPDATE intakes
        SET cancelled_at = COALESCE(updated_at, intake_date)
        WHERE status = 'CANCELLED'
        """
    )


def downgrade() -> None:
    op.execute(
        """
        UPDATE intakes
        SET status = CASE
            WHEN status IN ('SAMPLE_RECEIVED', 'SAMPLE_REJECTED') THEN 'SAMPLE_COLLECTED'
            WHEN status IN ('VERIFICATION', 'READY') THEN 'PROCESSING'
            ELSE status
        END
        """
    )
    op.drop_index("ix_specimen_events_lab_created", table_name="specimen_events")
    op.drop_index("ix_specimen_events_intake_created", table_name="specimen_events")
    op.drop_table("specimen_events")
    with op.batch_alter_table("intakes") as batch_op:
        batch_op.drop_column("rejection_reason")
        batch_op.drop_column("turnaround_due_at")
        batch_op.drop_column("report_released_at")
        batch_op.drop_column("cancelled_at")
        batch_op.drop_column("completed_at")
        batch_op.drop_column("ready_at")
        batch_op.drop_column("verification_started_at")
        batch_op.drop_column("processing_started_at")
        batch_op.drop_column("sample_received_at")
