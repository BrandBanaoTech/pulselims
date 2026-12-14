import unittest

from fastapi.testclient import TestClient

from app.patient_portal_main import app


class PatientPortalApiTests(unittest.TestCase):
    def test_dedicated_api_exposes_only_portal_routes_and_health(self):
        client = TestClient(app)

        self.assertEqual(client.get("/health").status_code, 200)
        self.assertEqual(client.get("/health/ready").status_code, 200)
        self.assertEqual(client.get("/api/v1/patient-portal/reports").status_code, 401)
        self.assertEqual(client.get("/api/v1/auth/login").status_code, 404)
        self.assertEqual(client.get("/api/v1/reports/example").status_code, 404)

    def test_liveness_identifies_dedicated_service(self):
        response = TestClient(app).get("/health")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(),
            {"status": "healthy", "service": "patient-portal-api"},
        )
        self.assertTrue(response.headers.get("X-Request-ID"))


if __name__ == "__main__":
    unittest.main()
