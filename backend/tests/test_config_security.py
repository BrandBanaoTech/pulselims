import unittest

from app.core.config import validate_jwt_algorithm, validate_jwt_secret_key


class JwtConfigurationTests(unittest.TestCase):
    def test_accepts_supported_hmac_algorithms(self):
        for algorithm in ("HS256", "HS384", "HS512"):
            with self.subTest(algorithm=algorithm):
                self.assertEqual(validate_jwt_algorithm(algorithm), algorithm)

    def test_rejects_non_hmac_algorithms(self):
        for algorithm in ("none", "RS256", ""):
            with self.subTest(algorithm=algorithm):
                with self.assertRaises(ValueError):
                    validate_jwt_algorithm(algorithm)

    def test_requires_a_256_bit_signing_key(self):
        self.assertEqual(validate_jwt_secret_key("x" * 32), "x" * 32)
        with self.assertRaises(ValueError):
            validate_jwt_secret_key("x" * 31)


if __name__ == "__main__":
    unittest.main()
