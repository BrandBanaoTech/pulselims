import unittest

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models.authchallenge import AuthOTPChallenge
from app.services.otp_service import create_otp_challenge, verify_otp_challenge


class OTPServiceTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)

    def tearDown(self):
        self.db.close()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def test_otp_challenge_is_single_use(self):
        otp, token = create_otp_challenge(
            self.db,
            "person@example.com",
            purpose="login",
            expires_in_minutes=10,
        )

        self.assertTrue(
            verify_otp_challenge(self.db, "person@example.com", otp, token, "login")
        )
        self.assertFalse(
            verify_otp_challenge(self.db, "person@example.com", otp, token, "login")
        )

    def test_otp_challenge_is_locked_after_five_wrong_attempts(self):
        otp, token = create_otp_challenge(
            self.db,
            "person@example.com",
            purpose="password_reset",
            expires_in_minutes=10,
        )

        for _ in range(5):
            self.assertFalse(
                verify_otp_challenge(
                    self.db,
                    "person@example.com",
                    "000000" if otp != "000000" else "000001",
                    token,
                    "password_reset",
                )
            )

        challenge = self.db.execute(select(AuthOTPChallenge)).scalar_one()
        self.assertEqual(challenge.attempts, 5)
        self.assertIsNotNone(challenge.consumed_at)
        self.assertFalse(
            verify_otp_challenge(
                self.db,
                "person@example.com",
                otp,
                token,
                "password_reset",
            )
        )

    def test_otp_challenge_is_bound_to_target_and_purpose(self):
        otp, token = create_otp_challenge(
            self.db,
            "person@example.com",
            purpose="registration",
            expires_in_minutes=10,
        )

        self.assertFalse(
            verify_otp_challenge(
                self.db,
                "other@example.com",
                otp,
                token,
                "registration",
            )
        )
        self.assertFalse(
            verify_otp_challenge(
                self.db,
                "person@example.com",
                otp,
                token,
                "login",
            )
        )
        self.assertTrue(
            verify_otp_challenge(
                self.db,
                "person@example.com",
                otp,
                token,
                "registration",
            )
        )


if __name__ == "__main__":
    unittest.main()
