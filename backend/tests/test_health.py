import json
import sqlite3
import unittest

from fastapi import Request
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError, SQLAlchemyError

from app.core.database import get_db
from app.main import app


class HealthCheckTests(unittest.TestCase):
    def tearDown(self):
        app.dependency_overrides.pop(get_db, None)

    def test_liveness_returns_request_correlation_id_without_database_access(self):
        def unexpected_database_access():
            raise AssertionError("Liveness must not use the database.")
            yield

        app.dependency_overrides[get_db] = unexpected_database_access
        response = TestClient(app).get("/health")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "healthy")
        self.assertTrue(response.headers["X-Request-ID"])

    def test_readiness_confirms_database_connectivity(self):
        class AvailableDatabase:
            def execute(self, statement):
                if str(statement) != "SELECT 1":
                    raise AssertionError("Readiness must use the minimal health query.")

        def available_database():
            yield AvailableDatabase()

        app.dependency_overrides[get_db] = available_database
        response = TestClient(app).get("/health/ready")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ready", "database": "connected"})

    def test_readiness_returns_service_unavailable_when_database_is_unreachable(self):
        class UnavailableDatabase:
            def execute(self, _statement):
                raise SQLAlchemyError("sensitive database details")

        def unavailable_database():
            yield UnavailableDatabase()

        app.dependency_overrides[get_db] = unavailable_database
        response = TestClient(app).get("/health/ready")

        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["detail"], "Database is unavailable.")
        self.assertNotIn("sensitive database details", response.text)
        self.assertTrue(response.headers["X-Request-ID"])

    def test_database_errors_log_sqlite_diagnostic_without_query_or_parameters(self):
        async def raise_database_error(_request: Request):
            raise OperationalError(
                "SELECT * FROM users WHERE email = ?",
                {"email": "private@example.com"},
                sqlite3.OperationalError("no such column: users.google_sub"),
            )

        app.add_api_route(
            "/_test/database-error", raise_database_error, methods=["GET"]
        )
        try:
            with self.assertLogs("app.main", level="ERROR") as captured_logs:
                response = TestClient(app, raise_server_exceptions=False).get(
                    "/_test/database-error"
                )
        finally:
            app.router.routes = [
                route
                for route in app.router.routes
                if getattr(route, "path", None) != "/_test/database-error"
            ]

        self.assertEqual(response.status_code, 500)
        self.assertEqual(
            captured_logs.records[0].database_error,
            "no such column: users.google_sub",
        )
        self.assertNotIn("private@example.com", captured_logs.output[0])
        self.assertNotIn("SELECT * FROM users", captured_logs.output[0])

    def test_unhandled_errors_return_a_safe_correlated_response(self):
        async def raise_error(_request: Request):
            raise RuntimeError("sensitive request details")

        app.add_api_route("/_test/unhandled-error", raise_error, methods=["GET"])
        try:
            with self.assertLogs("app.main", level="ERROR") as captured_logs:
                response = TestClient(app, raise_server_exceptions=False).get(
                    "/_test/unhandled-error"
                )
        finally:
            app.router.routes = [
                route
                for route in app.router.routes
                if getattr(route, "path", None) != "/_test/unhandled-error"
            ]

        self.assertEqual(response.status_code, 500)
        self.assertEqual(response.json()["request_id"], response.headers["X-Request-ID"])
        self.assertNotIn("sensitive request details", response.text)
        self.assertEqual(captured_logs.records[0].request_id, response.headers["X-Request-ID"])
        self.assertEqual(captured_logs.records[0].error_type, "RuntimeError")
        self.assertEqual(
            json.loads(captured_logs.records[0].getMessage())["event"],
            "unhandled_api_request",
        )
        self.assertNotIn("sensitive request details", captured_logs.output[0])


if __name__ == "__main__":
    unittest.main()
