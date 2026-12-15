import hashlib
import hmac
import secrets
import string
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from ..core.config import settings
from ..models.authchallenge import AuthOTPChallenge

MAX_OTP_ATTEMPTS = 5
CHALLENGE_RETENTION = timedelta(days=1)


def _keyed_hash(value: str) -> str:
    return hmac.new(
        settings.SECRET_KEY.encode("utf-8"),
        value.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def _target_hash(target: str) -> str:
    return _keyed_hash(target.strip().lower())


def create_otp_challenge(
    db: Session,
    target: str,
    purpose: str,
    expires_in_minutes: int,
) -> tuple[str, str]:
    if expires_in_minutes <= 0:
        raise ValueError("OTP expiry must be a positive number of minutes.")

    now = datetime.now(timezone.utc)
    target_digest = _target_hash(target)
    otp = "".join(secrets.choice(string.digits) for _ in range(6))
    verification_token = secrets.token_urlsafe(32)

    db.execute(
        update(AuthOTPChallenge)
        .where(
            AuthOTPChallenge.target_hash == target_digest,
            AuthOTPChallenge.purpose == purpose,
            AuthOTPChallenge.consumed_at.is_(None),
        )
        .values(consumed_at=now)
    )
    db.execute(
        delete(AuthOTPChallenge).where(
            AuthOTPChallenge.created_at < now - CHALLENGE_RETENTION
        )
    )
    db.add(
        AuthOTPChallenge(
            token_hash=hashlib.sha256(verification_token.encode("utf-8")).hexdigest(),
            target_hash=target_digest,
            purpose=purpose,
            otp_hash=_keyed_hash(otp),
            expires_at=now + timedelta(minutes=expires_in_minutes),
        )
    )
    db.commit()
    return otp, verification_token


def verify_otp_challenge(
    db: Session,
    target: str,
    plain_otp: str,
    verification_token: str,
    purpose: str,
) -> bool:
    if not verification_token or len(verification_token) > 256:
        return False

    token_hash = hashlib.sha256(verification_token.encode("utf-8")).hexdigest()
    challenge = db.execute(
        select(AuthOTPChallenge)
        .where(AuthOTPChallenge.token_hash == token_hash)
        .with_for_update()
    ).scalar_one_or_none()
    if challenge is None or challenge.consumed_at is not None:
        return False

    expires_at = challenge.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    now = datetime.now(timezone.utc)
    if expires_at <= now:
        return False

    if (
        challenge.purpose != purpose
        or not hmac.compare_digest(challenge.target_hash, _target_hash(target))
    ):
        return False

    if challenge.attempts >= MAX_OTP_ATTEMPTS:
        challenge.consumed_at = now
        db.commit()
        return False

    if (
        len(plain_otp) != 6
        or not plain_otp.isdigit()
        or not hmac.compare_digest(challenge.otp_hash, _keyed_hash(plain_otp))
    ):
        challenge.attempts += 1
        if challenge.attempts >= MAX_OTP_ATTEMPTS:
            challenge.consumed_at = now
        db.commit()
        return False

    challenge.consumed_at = now
    db.commit()
    return True