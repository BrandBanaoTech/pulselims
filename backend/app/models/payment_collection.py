import uuid

from sqlalchemy import (
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    String,
    Uuid,
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from ..core.database import Base


class PaymentCollection(Base):
    __tablename__ = "payment_collections"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    lab_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("labs.id", ondelete="CASCADE"),
        nullable=False,
    )
    intake_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("intakes.id", ondelete="CASCADE"),
        nullable=False,
    )
    collected_by_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    amount = Column(Numeric(10, 2), nullable=False)
    payment_method = Column(String(32), nullable=False)
    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    collector = relationship("User")

    __table_args__ = (
        CheckConstraint("amount > 0", name="ck_payment_collections_positive_amount"),
        Index("ix_payment_collections_lab_created", "lab_id", "created_at"),
        Index("ix_payment_collections_intake_created", "intake_id", "created_at"),
    )
