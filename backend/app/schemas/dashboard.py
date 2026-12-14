from datetime import date, datetime
from decimal import Decimal
from typing import Optional
from uuid import UUID

from pydantic import BaseModel

from .intake import IntakeStatusEnum, PaymentStatusEnum


class DashboardMetrics(BaseModel):
    intakes_registered: int
    reports_released: int
    payments_collected: Decimal
    outstanding_balance: Decimal
    active_queue: int
    ready_queue: int
    average_turnaround_hours: Optional[float]


class DashboardDailyActivity(BaseModel):
    date: date
    intake_count: int
    reports_released: int
    payments_collected: Decimal


class DashboardStatusCount(BaseModel):
    status: IntakeStatusEnum
    count: int


class DashboardTopTest(BaseModel):
    name: str
    count: int


class DashboardRecentIntake(BaseModel):
    id: UUID
    accession_number: str
    patient_name: str
    status: IntakeStatusEnum
    intake_date: datetime
    payment_status: PaymentStatusEnum
    balance_due: Decimal


class DashboardAnalyticsResponse(BaseModel):
    period_days: int
    start_date: date
    end_date: date
    metrics: DashboardMetrics
    daily_activity: list[DashboardDailyActivity]
    workflow: list[DashboardStatusCount]
    top_tests: list[DashboardTopTest]
    recent_intakes: list[DashboardRecentIntake]
