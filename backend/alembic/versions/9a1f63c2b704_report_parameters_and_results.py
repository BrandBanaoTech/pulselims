"""Add structured test parameters and persisted reports.

Revision ID: 9a1f63c2b704
Revises: 1c73720a6e7b
Create Date: 2026-12-12
"""
import json
import uuid
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "9a1f63c2b704"
down_revision: Union[str, Sequence[str], None] = "1c73720a6e7b"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "master_catalog_parameters",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("master_test_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("unit", sa.String(length=50), nullable=True),
        sa.Column("reference_value", sa.String(length=100), nullable=True),
        sa.Column("reference_low", sa.Numeric(precision=12, scale=4), nullable=True),
        sa.Column("reference_high", sa.Numeric(precision=12, scale=4), nullable=True),
        sa.Column("value_type", sa.String(length=16), nullable=False),
        sa.Column("is_required", sa.Boolean(), nullable=False),
        sa.Column("display_order", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["master_test_id"],
            ["master_catalog_tests.id"],
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("master_test_id", "name", name="uq_master_parameter_name"),
    )
    op.create_index(
        "ix_master_catalog_parameters_master_test_id",
        "master_catalog_parameters",
        ["master_test_id"],
    )
    op.create_index(
        "ix_master_parameter_test_order",
        "master_catalog_parameters",
        ["master_test_id", "display_order"],
    )

    op.create_table(
        "lab_test_parameter_overrides",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("lab_test_id", sa.Uuid(), nullable=False),
        sa.Column("master_parameter_id", sa.Uuid(), nullable=False),
        sa.Column("unit", sa.String(length=50), nullable=True),
        sa.Column("reference_value", sa.String(length=100), nullable=True),
        sa.Column("reference_low", sa.Numeric(precision=12, scale=4), nullable=True),
        sa.Column("reference_high", sa.Numeric(precision=12, scale=4), nullable=True),
        sa.ForeignKeyConstraint(["lab_test_id"], ["lab_tests.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["master_parameter_id"],
            ["master_catalog_parameters.id"],
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "lab_test_id",
            "master_parameter_id",
            name="uq_lab_test_parameter_override",
        ),
    )
    op.create_index(
        "ix_lab_test_parameter_overrides_test",
        "lab_test_parameter_overrides",
        ["lab_test_id"],
    )

    op.create_table(
        "lab_reports",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("lab_id", sa.Uuid(), nullable=False),
        sa.Column("intake_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("clinical_notes", sa.Text(), nullable=True),
        sa.Column("created_by_id", sa.Uuid(), nullable=False),
        sa.Column("approved_by_id", sa.Uuid(), nullable=True),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("status IN ('draft', 'approved')", name="ck_lab_report_status"),
        sa.ForeignKeyConstraint(["lab_id"], ["labs.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["intake_id"], ["intakes.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["created_by_id"], ["users.id"]),
        sa.ForeignKeyConstraint(["approved_by_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("intake_id"),
    )
    op.create_index("ix_lab_reports_lab_status", "lab_reports", ["lab_id", "status"])

    op.create_table(
        "lab_report_results",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("report_id", sa.Uuid(), nullable=False),
        sa.Column("lab_test_id", sa.Uuid(), nullable=False),
        sa.Column("master_parameter_id", sa.Uuid(), nullable=False),
        sa.Column("parameter_name", sa.String(length=150), nullable=False),
        sa.Column("unit", sa.String(length=50), nullable=True),
        sa.Column("reference_value", sa.String(length=100), nullable=True),
        sa.Column("reference_low", sa.Numeric(precision=12, scale=4), nullable=True),
        sa.Column("reference_high", sa.Numeric(precision=12, scale=4), nullable=True),
        sa.Column("value_type", sa.String(length=16), nullable=False),
        sa.Column("result_value", sa.Text(), nullable=False),
        sa.Column("flag", sa.String(length=16), nullable=False),
        sa.Column("is_required", sa.Boolean(), nullable=False),
        sa.Column("display_order", sa.Integer(), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["report_id"], ["lab_reports.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["lab_test_id"], ["lab_tests.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(
            ["master_parameter_id"],
            ["master_catalog_parameters.id"],
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "report_id",
            "lab_test_id",
            "master_parameter_id",
            name="uq_lab_report_parameter_result",
        ),
    )
    op.create_index(
        "ix_lab_report_results_report",
        "lab_report_results",
        ["report_id"],
    )

    connection = op.get_bind()
    parameter_table = sa.table(
        "master_catalog_parameters",
        sa.column("id", sa.Uuid()),
        sa.column("master_test_id", sa.Uuid()),
        sa.column("name", sa.String()),
        sa.column("value_type", sa.String()),
        sa.column("is_required", sa.Boolean()),
        sa.column("display_order", sa.Integer()),
    )
    existing_tests = connection.execute(
        sa.text("SELECT id, pdf_result_fields FROM master_catalog_tests")
    )
    rows = []
    for master_test_id, fields in existing_tests:
        if isinstance(fields, str):
            try:
                fields = json.loads(fields)
            except json.JSONDecodeError:
                continue
        if not isinstance(fields, list):
            continue
        for index, field_name in enumerate(fields):
            if not isinstance(field_name, str) or not field_name.strip():
                continue
            rows.append(
                {
                    "id": uuid.uuid4(),
                    "master_test_id": uuid.UUID(str(master_test_id)),
                    "name": field_name.strip(),
                    "value_type": "text",
                    "is_required": True,
                    "display_order": index,
                }
            )
    if rows:
        connection.execute(parameter_table.insert(), rows)


def downgrade() -> None:
    op.drop_index("ix_lab_report_results_report", table_name="lab_report_results")
    op.drop_table("lab_report_results")
    op.drop_index("ix_lab_reports_lab_status", table_name="lab_reports")
    op.drop_table("lab_reports")
    op.drop_index("ix_lab_test_parameter_overrides_test", table_name="lab_test_parameter_overrides")
    op.drop_table("lab_test_parameter_overrides")
    op.drop_index("ix_master_parameter_test_order", table_name="master_catalog_parameters")
    op.drop_index(
        "ix_master_catalog_parameters_master_test_id",
        table_name="master_catalog_parameters",
    )
    op.drop_table("master_catalog_parameters")
