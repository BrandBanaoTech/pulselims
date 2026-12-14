"""Add doctor directory, report sharing, and patient contact fields."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a7c29e4b1f60"
down_revision: Union[str, Sequence[str], None] = "f1a6c8d3e902"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "doctors" not in inspector.get_table_names():
        op.create_table(
            "doctors",
            sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
            sa.Column("lab_id", sa.Uuid(as_uuid=True), nullable=False),
            sa.Column("name", sa.String(length=150), nullable=False),
            sa.Column("email", sa.String(length=255), nullable=True),
            sa.Column("phone", sa.String(length=20), nullable=True),
            sa.Column("registration_number", sa.String(length=100), nullable=True),
            sa.Column("clinic_name", sa.String(length=180), nullable=True),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column(
                "created_at",
                sa.DateTime(timezone=True),
                nullable=False,
                server_default=sa.func.now(),
            ),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
            sa.ForeignKeyConstraint(["lab_id"], ["labs.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("lab_id", "email", name="uq_doctor_lab_email"),
        )
    else:
        existing_columns = {column["name"] for column in inspector.get_columns("doctors")}
        with op.batch_alter_table("doctors") as batch_op:
            if "email" not in existing_columns:
                batch_op.add_column(sa.Column("email", sa.String(length=255), nullable=True))
            if "phone" not in existing_columns:
                batch_op.add_column(sa.Column("phone", sa.String(length=20), nullable=True))
            if "registration_number" not in existing_columns:
                batch_op.add_column(sa.Column("registration_number", sa.String(length=100), nullable=True))
            if "clinic_name" not in existing_columns:
                batch_op.add_column(sa.Column("clinic_name", sa.String(length=180), nullable=True))
            if "is_active" not in existing_columns:
                batch_op.add_column(
                    sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true())
                )
            if "created_at" not in existing_columns:
                batch_op.add_column(
                    sa.Column(
                        "created_at",
                        sa.DateTime(timezone=True),
                        nullable=False,
                        server_default=sa.func.now(),
                    )
                )
            if "updated_at" not in existing_columns:
                batch_op.add_column(sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True))

    doctor_indexes = {index["name"] for index in sa.inspect(bind).get_indexes("doctors")}
    if "ix_doctors_lab_id" not in doctor_indexes:
        op.create_index("ix_doctors_lab_id", "doctors", ["lab_id"])
    if "ix_doctors_lab_name" not in doctor_indexes:
        op.create_index("ix_doctors_lab_name", "doctors", ["lab_id", "name"])
    doctor_uniques = {
        tuple(constraint["column_names"])
        for constraint in sa.inspect(bind).get_unique_constraints("doctors")
    }
    if ("lab_id", "email") not in doctor_uniques:
        with op.batch_alter_table("doctors") as batch_op:
            batch_op.create_unique_constraint("uq_doctor_lab_email", ["lab_id", "email"])

    intake_columns = {column["name"] for column in sa.inspect(bind).get_columns("intakes")}
    if "patient_email" not in intake_columns:
        op.add_column("intakes", sa.Column("patient_email", sa.String(length=255), nullable=True))
        op.create_index("ix_intakes_patient_email", "intakes", ["patient_email"])
    if "referring_doctor_id" not in intake_columns:
        op.add_column("intakes", sa.Column("referring_doctor_id", sa.Uuid(as_uuid=True), nullable=True))
        with op.batch_alter_table("intakes") as batch_op:
            batch_op.create_foreign_key(
                "fk_intakes_referring_doctor_id_doctors",
                "doctors",
                ["referring_doctor_id"],
                ["id"],
                ondelete="SET NULL",
            )

    op.create_table(
        "report_shares",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("report_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("intake_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("lab_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("doctor_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("created_by_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("consented_by_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("recipient_type", sa.String(length=16), nullable=False),
        sa.Column("recipient_email", sa.String(length=255), nullable=False),
        sa.Column("recipient_name", sa.String(length=150), nullable=False),
        sa.Column("purpose", sa.String(length=16), nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("otp_hash", sa.String(length=64), nullable=False),
        sa.Column("otp_attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("otp_consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consented_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consent_version", sa.String(length=32), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("accessed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.ForeignKeyConstraint(["report_id"], ["lab_reports.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["intake_id"], ["intakes.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["lab_id"], ["labs.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["doctor_id"], ["doctors.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["created_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["consented_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("token_hash", name="uq_report_shares_token_hash"),
    )
    op.create_index("ix_report_shares_lab_created", "report_shares", ["lab_id", "created_at"])
    op.create_index("ix_report_shares_report_active", "report_shares", ["report_id", "revoked_at"])

    op.create_table(
        "report_review_notes",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("share_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.ForeignKeyConstraint(["share_id"], ["report_shares.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_report_review_notes_share_created",
        "report_review_notes",
        ["share_id", "created_at"],
    )

    op.create_table(
        "patient_portal_challenges",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("otp_hash", sa.String(length=64), nullable=False),
        sa.Column("otp_attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_patient_portal_challenges_email",
        "patient_portal_challenges",
        ["email"],
    )
    op.create_index(
        "ix_patient_portal_challenge_email_created",
        "patient_portal_challenges",
        ["email", "created_at"],
    )
    op.create_table(
        "patient_portal_sessions",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_patient_portal_sessions_email", "patient_portal_sessions", ["email"])
    op.create_index(
        "ix_patient_portal_sessions_email_created",
        "patient_portal_sessions",
        ["email", "created_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_patient_portal_sessions_email_created", table_name="patient_portal_sessions")
    op.drop_index("ix_patient_portal_sessions_email", table_name="patient_portal_sessions")
    op.drop_table("patient_portal_sessions")
    op.drop_index(
        "ix_patient_portal_challenge_email_created",
        table_name="patient_portal_challenges",
    )
    op.drop_index(
        "ix_patient_portal_challenges_email",
        table_name="patient_portal_challenges",
    )
    op.drop_table("patient_portal_challenges")
    op.drop_index("ix_report_review_notes_share_created", table_name="report_review_notes")
    op.drop_table("report_review_notes")
    op.drop_index("ix_report_shares_report_active", table_name="report_shares")
    op.drop_index("ix_report_shares_lab_created", table_name="report_shares")
    op.drop_table("report_shares")
    with op.batch_alter_table("intakes") as batch_op:
        batch_op.drop_constraint("fk_intakes_referring_doctor_id_doctors", type_="foreignkey")
        batch_op.drop_column("referring_doctor_id")
    op.drop_index("ix_intakes_patient_email", table_name="intakes")
    op.drop_column("intakes", "patient_email")
    op.drop_index("ix_doctors_lab_name", table_name="doctors")
    doctor_uniques = {
        constraint["name"]
        for constraint in sa.inspect(op.get_bind()).get_unique_constraints("doctors")
    }
    if "uq_doctor_lab_email" in doctor_uniques:
        with op.batch_alter_table("doctors") as batch_op:
            batch_op.drop_constraint("uq_doctor_lab_email", type_="unique")
    # The doctors table may predate this migration; retain it and its data on downgrade.
