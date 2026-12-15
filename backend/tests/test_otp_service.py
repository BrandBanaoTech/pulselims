import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models.authchallenge import AuthOTPChallenge
from app.services.otp_service import create_otp_challenge, verify_otp_challenge


@pytest.fixture
def db():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        yield session
    Base.metadata.drop_all(engine)
    engine.dispose()


def test_otp_challenge_is_single_use(db):
    otp, token = create_otp_challenge(
        db,
        "person@example.com",
        purpose="login",
        expires_in_minutes=10,
    )

    assert verify_otp_challenge(db, "person@example.com", otp, token, "login")
    assert not verify_otp_challenge(db, "person@example.com", otp, token, "login")


def test_otp_challenge_is_locked_after_five_wrong_attempts(db):
    otp, token = create_otp_challenge(
        db,
        "person@example.com",
        purpose="password_reset",
        expires_in_minutes=10,
    )

    for _ in range(5):
        assert not verify_otp_challenge(
            db,
            "person@example.com",
            "000000" if otp != "000000" else "000001",
            token,
            "password_reset",
        )

    challenge = db.execute(select(AuthOTPChallenge)).scalar_one()
    assert challenge.attempts == 5
    assert challenge.consumed_at is not None
    assert not verify_otp_challenge(
        db,
        "person@example.com",
        otp,
        token,
        "password_reset",
    )


def test_otp_challenge_is_bound_to_target_and_purpose(db):
    otp, token = create_otp_challenge(
        db,
        "person@example.com",
        purpose="registration",
        expires_in_minutes=10,
    )

    assert not verify_otp_challenge(
        db,
        "other@example.com",
        otp,
        token,
        "registration",
    )
    assert not verify_otp_challenge(
        db,
        "person@example.com",
        otp,
        token,
        "login",
    )
    assert verify_otp_challenge(
        db,
        "person@example.com",
        otp,
        token,
        "registration",
    )
