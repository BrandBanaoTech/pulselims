import json
import sqlite3
import unittest

from fastapi import Request
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError, ProgrammingError, SQLAlchemyError

from app.core.database import get_db
from app.main import app
from app.routers.health import ALEMBIC_HEAD_REVISION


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
        class RevisionResult:
            def scalars(self):
                return self

            def all(self):
                return [ALEMBIC_HEAD_REVISION]

        class AvailableDatabase:
            def execute(self, statement):
                if str(statement) == "SELECT 1":
                    return None
                if str(statement) == "SELECT version_num FROM alembic_version":
                    return RevisionResult()
                else:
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
        self.assertEqual(response.json()["detail"], "Database schema is unavailable.")
        self.assertNotIn("sensitive database details", response.text)
        self.assertTrue(response.headers["X-Request-ID"])

    def test_readiness_rejects_an_uninitialized_schema(self):
        class UninitializedDatabase:
            def execute(self, statement):
                if str(statement) == "SELECT 1":
                    return None
                class EmptyResult:
                    def scalars(self):
                        return self

                    def all(self):
                        return []

                return EmptyResult()

        def uninitialized_database():
            yield UninitializedDatabase()

        app.dependency_overrides[get_db] = uninitialized_database
        response = TestClient(app).get("/health/ready")

        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["detail"], "Database schema is not up to date.")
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

    def test_database_errors_log_postgresql_diagnostics_without_query_or_parameters(self):
        class PostgreSQLDiagnostic:
            sqlstate = "42703"
            schema_name = "public"
            table_name = "intakes"
            column_name = "sample_received_at"
            constraint_name = None

        class PostgreSQLError(Exception):
            pgcode = "42703"
            diag = PostgreSQLDiagnostic()

        async def raise_database_error(_request: Request):
            raise ProgrammingError(
                "SELECT patient_name FROM intakes WHERE patient_phone = %(phone)s",
                {"phone": "private-patient-phone"},
                PostgreSQLError("column intakes.sample_received_at does not exist"),
            )

        app.add_api_route(
            "/_test/postgresql-database-error", raise_database_error, methods=["GET"]
        )
        try:
            with self.assertLogs("app.main", level="ERROR") as captured_logs:
                response = TestClient(app, raise_server_exceptions=False).get(
                    "/_test/postgresql-database-error"
                )
        finally:
            app.router.routes = [
                route
                for route in app.router.routes
                if getattr(route, "path", None) != "/_test/postgresql-database-error"
            ]

        self.assertEqual(response.status_code, 500)
        record = captured_logs.records[0]
        self.assertEqual(record.database_sqlstate, "42703")
        self.assertEqual(record.database_table_name, "intakes")
        self.assertEqual(record.database_column_name, "sample_received_at")
        self.assertNotIn("private-patient-phone", captured_logs.output[0])
        self.assertNotIn("SELECT patient_name", captured_logs.output[0])
        self.assertNotIn("does not exist", captured_logs.output[0])

    def test_operational_errors_log_redacted_driver_message_without_query_or_parameters(self):
        async def raise_database_error(_request: Request):
            raise OperationalError(
                "SELECT * FROM users WHERE email = %(email)s",
                {"email": "private@example.com"},
                Exception(
                    "connection failed for "
                    "postgresql://postgres:secret-password@db.example.com:5432/postgres"
                ),
            )

        app.add_api_route(
            "/_test/postgresql-operational-error",
            raise_database_error,
            methods=["GET"],
        )
        try:
            with self.assertLogs("app.main", level="ERROR") as captured_logs:
                response = TestClient(app, raise_server_exceptions=False).get(
                    "/_test/postgresql-operational-error"
                )
        finally:
            app.router.routes = [
                route
                for route in app.router.routes
                if getattr(route, "path", None) != "/_test/postgresql-operational-error"
            ]

        self.assertEqual(response.status_code, 500)
        self.assertIn("[REDACTED]", captured_logs.records[0].database_error)
        self.assertNotIn("secret-password", captured_logs.output[0])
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
