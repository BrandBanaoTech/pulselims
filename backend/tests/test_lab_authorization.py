import unittest
import uuid
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
from datetime import datetime, timedelta, timezone

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
import jwt
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from app.api.deps import get_current_token_payload, require_lab_permission
from app.core.database import Base, get_db
from app.core.config import settings
from app.core.rate_limit import limiter
from app.core.security import create_access_token, get_password_hash, verify_password
from app.models.lab import Lab
from app.models.labaccessaudit import LabAccessAuditLog
from app.models.labmembership import LabMembership, MembershipStatus
from app.models.doctor import Doctor
from app.models.patientportal import PatientPortalAccessSession, PatientPortalChallenge
from app.models.payment_collection import PaymentCollection
from app.models.reportshare import ReportShare
from app.models.intake import Intake
from app.models.lab import LabTest
from app.models.report import LabReport, LabReportResult, LabTestParameterOverride
from app.models.testdictionary import (
    DepartmentEnum,
    MasterCatalogParameter,
    MasterCatalogTest,
    SampleTypeEnum,
)
from app.routers.intake import router as intake_router
from app.routers.lab import get_lab_details, router as lab_router
from app.routers.membership import router as membership_router
from app.routers.doctors import router as doctors_router
from app.routers.reports import (
    PORTAL_ROUTER,
    _report_verification_signature,
    _secret_hash,
    router as reports_router,
)
from app.schemas.intake import (
    DiscountTypeEnum,
    GenderEnum,
    IntakeStatusEnum,
    PaymentMethodEnum,
    PaymentStatusEnum,
    PriorityEnum,
)
from app.routers.templates import router as templates_router
from app.routers.auth import router as auth_router
from app.routers.testdictionary import update_lab_test
from app.models.user import User
from app.schemas.testdictionary import LabParameterOverrideInput, LabTestUpdate


class LabAuthorizationTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)

        self.owner = User(
            id=uuid.uuid4(),
            email="owner@example.com",
            full_name="Lab Owner",
            hashed_password="not-used",
            is_active=True,
            is_verified=True,
        )
        self.other_owner = User(
            id=uuid.uuid4(),
            email="other@example.com",
            full_name="Other Owner",
            hashed_password="not-used",
            is_active=True,
            is_verified=True,
        )
        self.db.add_all([self.owner, self.other_owner])
        self.db.flush()

        self.lab = Lab(
            id=uuid.uuid4(),
            name="Primary Lab",
            support_email="primary@example.com",
            contact_phone="+15555550101",
            timezone="UTC",
            address={
                "street_1": "1 Laboratory Road",
                "city": "Mumbai",
                "state": "Maharashtra",
                "postal_code": "400001",
                "country": "India",
            },
            owner_id=self.owner.id,
        )
        self.other_lab = Lab(
            id=uuid.uuid4(),
            name="Other Lab",
            support_email="other@example.com",
            contact_phone="+15555550102",
            timezone="UTC",
            address={
                "street_1": "2 Laboratory Road",
                "city": "Pune",
                "state": "Maharashtra",
                "postal_code": "411001",
                "country": "India",
            },
            owner_id=self.other_owner.id,
        )
        self.db.add_all([self.lab, self.other_lab])
        self.db.flush()
        self.owner.default_lab_id = self.lab.id
        self.db.add_all(
            [
                LabMembership(
                    user_id=self.owner.id,
                    lab_id=self.lab.id,
                    status=MembershipStatus.ACTIVE,
                    permissions=["view_intakes"],
                ),
                LabMembership(
                    user_id=self.other_owner.id,
                    lab_id=self.other_lab.id,
                    status=MembershipStatus.ACTIVE,
                    permissions=["owner"],
                ),
            ]
        )
        self.db.commit()
        self.payload = SimpleNamespace(sub=str(self.owner.id))

    def tearDown(self):
        self.db.close()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def create_api_client(self, *routers):
        app = FastAPI()
        app.state.limiter = limiter
        app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
        for router in routers:
            app.include_router(router)

        def override_db():
            yield self.db

        app.dependency_overrides[get_db] = override_db
        client_id = id(self)
        client_host = f"127.{(client_id >> 16) & 255}.{(client_id >> 8) & 255}.{client_id & 255}"
        port = 1024 + client_id % 64000
        return TestClient(app, client=(client_host, port))

    def access_token(self, user):
        return create_access_token(
            subject=user.id,
            email=user.email,
            mobile=user.mobile or "",
            token_version=user.token_version,
        )

    def set_non_owner_role(self, role):
        self.other_owner.default_lab_id = self.lab.id
        self.db.add(
            LabMembership(
                user_id=self.other_owner.id,
                lab_id=self.lab.id,
                status=MembershipStatus.ACTIVE,
                permissions=[role],
            )
        )
        self.db.commit()
        return SimpleNamespace(sub=str(self.other_owner.id))

    def create_approved_report(self, email, accession_number="ACC-PORTAL-1"):
        master_test = MasterCatalogTest(
            official_name="Complete Blood Count",
            department=DepartmentEnum.HEMATOLOGY,
            sample_type=SampleTypeEnum.WHOLE_BLOOD_EDTA,
        )
        self.db.add(master_test)
        self.db.flush()
        parameter = MasterCatalogParameter(
            master_test_id=master_test.id,
            name="Hemoglobin",
            unit="g/dL",
            reference_low=12,
            reference_high=16,
            value_type="numeric",
            is_required=True,
            display_order=0,
        )
        self.db.add(parameter)
        self.db.flush()
        lab_test = LabTest(
            lab_id=self.lab.id,
            master_test_id=master_test.id,
            code=f"CBC-{accession_number}",
            name="Complete Blood Count",
            department=DepartmentEnum.HEMATOLOGY,
            sample_type=SampleTypeEnum.WHOLE_BLOOD_EDTA,
            price=500,
            tat="24 Hrs",
            is_active=True,
        )
        self.db.add(lab_test)
        self.db.flush()
        intake = Intake(
            lab_id=self.lab.id,
            accession_number=accession_number,
            patient_name="Patient Example",
            patient_phone="+919876543210",
            patient_email=email,
            patient_age=32,
            patient_gender=GenderEnum.MALE,
            priority=PriorityEnum.ROUTINE,
            test_ids=[str(lab_test.id)],
            tests=[lab_test.code],
            payment_status=PaymentStatusEnum.PAID,
            payment_method=PaymentMethodEnum.UPI,
            discount_type=DiscountTypeEnum.NONE,
            discount_value=0,
            gross_amount=500,
            discount_amount=0,
            net_amount=500,
            paid_amount=500,
            balance_due=0,
        )
        self.db.add(intake)
        self.db.flush()
        report = LabReport(
            lab_id=self.lab.id,
            intake_id=intake.id,
            version_number=1,
            status="released",
            created_by_id=self.owner.id,
            updated_by_id=self.owner.id,
            approved_by_id=self.owner.id,
            approved_at=datetime.now(timezone.utc),
            released_by_id=self.owner.id,
            released_at=datetime.now(timezone.utc),
            clinical_notes="",
        )
        self.db.add(report)
        self.db.flush()
        self.db.add(
            LabReportResult(
                report_id=report.id,
                lab_test_id=lab_test.id,
                master_parameter_id=parameter.id,
                parameter_name=parameter.name,
                unit=parameter.unit,
                reference_value="12 - 16",
                reference_low=12,
                reference_high=16,
                show_reference=True,
                is_active=True,
                value_type="numeric",
                result_value="14",
                flag="Normal",
                is_required=True,
                display_order=0,
            )
        )
        self.db.commit()
        return intake, report

    def test_registration_verifies_email_otp_before_creating_account(self):
        client = self.create_api_client(auth_router)
        with patch("app.routers.auth.send_registration_otp", new_callable=AsyncMock) as send_otp:
            requested = client.post(
                "/auth/request-otp",
                json={"email": "new-owner@example.com", "mobile": "+15555550201"},
            )
            self.assertEqual(requested.status_code, 200, requested.text)
            otp = send_otp.await_args.args[1]

            registration = {
                "email": "new-owner@example.com",
                "full_name": "New Lab Owner",
                "mobile": "+15555550201",
                "password": "StrongPassword1!",
                "mobile_otp": "",
                "email_otp": otp,
                "mobile_verification_token": "",
                "email_verification_token": requested.json()["email_verification_token"],
            }
            invalid = dict(registration, email_otp="000000" if otp != "000000" else "000001")
            rejected = client.post("/auth/register", json=invalid)
            self.assertEqual(rejected.status_code, 400, rejected.text)

            created = client.post("/auth/register", json=registration)

        self.assertEqual(created.status_code, 201, created.text)
        self.assertEqual(created.json()["email"], "new-owner@example.com")
        self.assertTrue(created.json()["is_verified"])
        self.assertIsNotNone(
            self.db.query(User).filter_by(email="new-owner@example.com").one_or_none()
        )

    def test_password_recovery_changes_password_and_revokes_existing_tokens(self):
        self.owner.mobile = "+15555550301"
        self.owner.hashed_password = get_password_hash("OldStrongPassword1!")
        self.db.commit()
        initial_token_version = self.owner.token_version
        client = self.create_api_client(auth_router)

        with patch("app.routers.auth.send_password_reset_otp", new_callable=AsyncMock) as send_otp:
            requested = client.post(
                "/auth/password-reset/request",
                json={"email": self.owner.email},
            )
            self.assertEqual(requested.status_code, 200, requested.text)
            otp = send_otp.await_args.args[1]
            reset = {
                "email": self.owner.email,
                "otp": otp,
                "verification_token": requested.json()["verification_token"],
                "new_password": "NewStrongPassword2!",
            }
            rejected = client.post(
                "/auth/password-reset/confirm",
                json=dict(reset, otp="000000" if otp != "000000" else "000001"),
            )
            self.assertEqual(rejected.status_code, 400, rejected.text)
            self.assertEqual(self.owner.token_version, initial_token_version)

            confirmed = client.post("/auth/password-reset/confirm", json=reset)

        self.assertEqual(confirmed.status_code, 200, confirmed.text)
        self.db.refresh(self.owner)
        self.assertTrue(verify_password("NewStrongPassword2!", self.owner.hashed_password))
        self.assertEqual(self.owner.token_version, initial_token_version + 1)
        replayed = client.post(
            "/auth/password-reset/confirm",
            json=reset,
        )
        self.assertEqual(replayed.status_code, 400, replayed.text)

    def test_login_otp_is_one_time_and_uses_sign_in_email(self):
        self.owner.mobile = "+15555550399"
        self.owner.hashed_password = get_password_hash("OldStrongPassword1!")
        self.db.commit()
        client = self.create_api_client(auth_router)

        with patch("app.routers.auth.send_login_otp", new_callable=AsyncMock) as send_otp:
            requested = client.post(
                "/auth/request-login-otp",
                json={
                    "mobile": self.owner.mobile,
                    "password": "OldStrongPassword1!",
                },
            )
            self.assertEqual(requested.status_code, 200, requested.text)
            send_otp.assert_awaited_once()
            otp = send_otp.await_args.args[1]
            verification = {
                "mobile": self.owner.mobile,
                "mobile_otp": otp,
                "mobile_verification_token": requested.json()["mobile_verification_token"],
            }
            authenticated = client.post("/auth/login", json=verification)
            replayed = client.post("/auth/login", json=verification)

        self.assertEqual(authenticated.status_code, 200, authenticated.text)
        self.assertEqual(replayed.status_code, 401, replayed.text)

    def test_password_change_invalidates_an_outstanding_login_otp(self):
        self.owner.mobile = "+15555550401"
        self.owner.hashed_password = get_password_hash("OldStrongPassword1!")
        self.db.commit()
        client = self.create_api_client(auth_router)

        with patch("app.routers.auth.send_login_otp", new_callable=AsyncMock) as send_otp:
            requested = client.post(
                "/auth/request-login-otp",
                json={
                    "mobile": self.owner.mobile,
                    "password": "OldStrongPassword1!",
                },
            )
            self.assertEqual(requested.status_code, 200, requested.text)
            otp = send_otp.await_args.args[1]

        self.owner.hashed_password = get_password_hash("NewStrongPassword2!")
        self.db.commit()
        rejected = client.post(
            "/auth/login",
            json={
                "mobile": self.owner.mobile,
                "mobile_otp": otp,
                "mobile_verification_token": requested.json()["mobile_verification_token"],
            },
        )
        self.assertEqual(rejected.status_code, 401, rejected.text)

    def test_patient_intake_creation_records_patient_tests_and_unpaid_balance(self):
        existing_intake, _ = self.create_approved_report(None, "ACC-INTAKE-CREATION-TEST")
        test_id = existing_intake.test_ids[0]
        self.db.query(LabMembership).filter(
            LabMembership.user_id == self.owner.id,
            LabMembership.lab_id == self.lab.id,
        ).update({"permissions": ["manage_intakes", "view_intakes"]})
        self.db.commit()
        client = self.create_api_client(intake_router)
        response = client.post(
            "/intakes",
            headers={
                "Authorization": f"Bearer {self.access_token(self.owner)}",
                "X-Lab-ID": str(self.lab.id),
            },
            json={
                "patient": {
                    "name": "New Patient",
                    "age": 28,
                    "gender": "F",
                    "phone": "+919876543211",
                    "email": "patient@example.com",
                },
                "clinical": {
                    "priority": "Routine",
                    "test_ids": [test_id],
                },
                "billing": {
                    "payment_status": "Unpaid",
                    "payment_method": "none",
                    "discount_type": "none",
                    "discount_value": 0,
                    "paid_amount": 0,
                },
            },
        )

        self.assertEqual(response.status_code, 201, response.text)
        created = response.json()
        self.assertEqual(created["patient_name"], "New Patient")
        self.assertEqual(created["test_ids"], [test_id])
        self.assertEqual(created["payment_status"], "Unpaid")
        self.assertGreater(Decimal(created["balance_due"]), 0)

    def test_lab_test_edit_preserves_parameter_rows_and_detects_real_code_conflicts(self):
        master_test = MasterCatalogTest(
            official_name="Complete Blood Count",
            department=DepartmentEnum.HEMATOLOGY,
            sample_type=SampleTypeEnum.WHOLE_BLOOD_EDTA,
        )
        self.db.add(master_test)
        self.db.flush()
        parameter = MasterCatalogParameter(
            master_test_id=master_test.id,
            name="Hemoglobin",
            unit="g/dL",
            value_type="numeric",
            is_required=True,
            display_order=0,
        )
        self.db.add(parameter)
        self.db.flush()

        test = LabTest(
            lab_id=self.lab.id,
            master_test_id=master_test.id,
            code="CBC-LOCAL",
            name="Complete Blood Count",
            department=DepartmentEnum.HEMATOLOGY,
            sample_type=SampleTypeEnum.WHOLE_BLOOD_EDTA,
            price=500,
            tat="24 Hrs",
            parameter_overrides=[
                LabTestParameterOverride(
                    master_parameter_id=parameter.id,
                    unit="g/dL",
                    is_active=True,
                )
            ],
        )
        duplicate = LabTest(
            lab_id=self.lab.id,
            code="CBC-OTHER",
            name="Other CBC",
            department=DepartmentEnum.HEMATOLOGY,
            sample_type=SampleTypeEnum.WHOLE_BLOOD_EDTA,
            price=500,
            tat="24 Hrs",
        )
        self.db.add_all([test, duplicate])
        self.db.commit()
        override_id = test.parameter_overrides[0].id

        updated = update_lab_test(
            test.id,
            LabTestUpdate(
                price=600,
                parameter_overrides=[
                    LabParameterOverrideInput(
                        master_parameter_id=parameter.id,
                        unit="g/L",
                        is_active=True,
                    )
                ],
            ),
            self.db,
            self.payload,
        )

        self.assertEqual(updated.price, Decimal("600"))
        self.assertEqual(updated.parameter_overrides[0].id, override_id)
        self.assertEqual(updated.parameter_overrides[0].unit, "g/L")

        with self.assertRaises(HTTPException) as raised:
            update_lab_test(
                test.id,
                LabTestUpdate(code="CBC-OTHER"),
                self.db,
                self.payload,
            )
        self.assertEqual(raised.exception.status_code, 409)
        self.assertIn("Billing code conflict", raised.exception.detail)

    def test_denies_cross_lab_header_even_when_target_lab_exists(self):
        checker = require_lab_permission("view_intakes")

        with self.assertRaises(HTTPException) as raised:
            checker(str(self.other_lab.id), self.db, self.payload)

        self.assertEqual(raised.exception.status_code, 403)

    def test_intake_api_rejects_cross_lab_context(self):
        app = FastAPI()
        app.include_router(intake_router)

        def override_db():
            yield self.db

        app.dependency_overrides[get_db] = override_db
        token = create_access_token(
            subject=self.owner.id,
            email=self.owner.email,
            mobile="",
            token_version=self.owner.token_version,
        )

        response = TestClient(app).get(
            "/intakes",
            headers={
                "Authorization": f"Bearer {token}",
                "X-Lab-ID": str(self.other_lab.id),
            },
        )

        self.assertEqual(response.status_code, 403)

    def test_completed_history_searches_filters_and_paginates(self):
        first_intake, first_report = self.create_approved_report(
            None,
            "ACC-HISTORY-ALPHA",
        )
        second_intake, second_report = self.create_approved_report(
            None,
            "ACC-HISTORY-BETA",
        )
        first_intake.status = IntakeStatusEnum.COMPLETED
        second_intake.status = IntakeStatusEnum.COMPLETED
        first_report.released_at = datetime(2026, 1, 5, 12, tzinfo=timezone.utc)
        second_report.released_at = datetime(2026, 2, 6, 12, tzinfo=timezone.utc)
        active_intake, _ = self.create_approved_report(
            None,
            "ACC-HISTORY-ACTIVE",
        )
        active_intake.status = IntakeStatusEnum.PROCESSING
        self.db.commit()
        client = self.create_api_client(intake_router)
        headers = {
            "Authorization": f"Bearer {self.access_token(self.owner)}",
            "X-Lab-ID": str(self.lab.id),
        }

        filtered = client.get(
            "/intakes/history",
            params={
                "search": "cbc-acc-history-alpha",
                "date_from": "2026-01-05",
                "date_to": "2026-01-05",
                "limit": 1,
            },
            headers=headers,
        )
        self.assertEqual(filtered.status_code, 200, filtered.text)
        self.assertEqual(filtered.json()["total"], 1)
        self.assertEqual(
            filtered.json()["items"][0]["intake"]["id"],
            str(first_intake.id),
        )
        self.assertEqual(filtered.json()["items"][0]["report_version_number"], 1)

        second_page = client.get(
            "/intakes/history",
            params={"search": "cbc-acc-history", "limit": 1, "offset": 1},
            headers=headers,
        )
        self.assertEqual(second_page.status_code, 200, second_page.text)
        self.assertEqual(second_page.json()["total"], 2)
        self.assertEqual(len(second_page.json()["items"]), 1)

        active_queue = client.get(
            "/intakes",
            params={"exclude_completed": "true", "limit": 200},
            headers=headers,
        )
        self.assertEqual(active_queue.status_code, 200, active_queue.text)
        active_ids = {item["id"] for item in active_queue.json()}
        self.assertIn(str(active_intake.id), active_ids)
        self.assertNotIn(str(first_intake.id), active_ids)

        invalid_dates = client.get(
            "/intakes/history",
            params={"date_from": "2026-02-01", "date_to": "2026-01-01"},
            headers=headers,
        )
        self.assertEqual(invalid_dates.status_code, 422)

    def test_templates_api_is_lab_scoped_and_requires_settings_access(self):
        self.db.query(LabMembership).filter(
            LabMembership.user_id == self.owner.id,
            LabMembership.lab_id == self.lab.id,
        ).update({"permissions": ["read_lab_settings"]})
        self.db.commit()

        app = FastAPI()
        app.include_router(templates_router)

        def override_db():
            yield self.db

        app.dependency_overrides[get_db] = override_db
        token = create_access_token(
            subject=self.owner.id,
            email=self.owner.email,
            mobile="",
            token_version=self.owner.token_version,
        )
        client = TestClient(app)
        headers = {"Authorization": f"Bearer {token}"}

        denied = client.get(
            "/templates",
            headers={**headers, "X-Lab-ID": str(self.other_lab.id)},
        )
        self.assertEqual(denied.status_code, 403)

        response = client.get(
            "/templates",
            headers={**headers, "X-Lab-ID": str(self.lab.id)},
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json())
        self.assertEqual({template["lab_id"] for template in response.json()}, {str(self.lab.id)})

    def test_team_invitation_role_change_suspension_and_removal(self):
        self.db.query(LabMembership).filter(
            LabMembership.user_id == self.owner.id,
            LabMembership.lab_id == self.lab.id,
        ).update({"permissions": ["owner"]})
        self.db.commit()
        client = self.create_api_client(membership_router, intake_router)
        owner_headers = {
            "Authorization": f"Bearer {self.access_token(self.owner)}",
            "X-Lab-ID": str(self.lab.id),
        }
        issued_codes = []

        async def fake_send_invitation(_email, otp, _lab_name, _lab_id, _expires):
            issued_codes.append(otp)

        with patch("app.routers.membership.send_lab_invitation_otp", fake_send_invitation):
            invite_response = client.post(
                f"/labs/{self.lab.id}/staff/invite",
                headers=owner_headers,
                json={"email": "new.staff@example.com", "role": "staff"},
            )

        self.assertEqual(invite_response.status_code, 201)
        self.assertEqual(len(issued_codes), 1)
        new_user = self.db.query(User).filter_by(email="new.staff@example.com").one()
        membership = self.db.query(LabMembership).filter_by(
            user_id=new_user.id,
            lab_id=self.lab.id,
        ).one()
        self.assertEqual(membership.status, MembershipStatus.PENDING)
        self.assertTrue(membership.account_setup_required)

        accepted = client.post(
            f"/labs/{self.lab.id}/staff/accept",
            json={
                "email": new_user.email,
                "otp": issued_codes[0],
                "full_name": "New Staff",
                "mobile": "+919876543210",
                "password": "SecurePassw0rd!",
            },
        )
        self.assertEqual(accepted.status_code, 200, accepted.text)
        self.db.refresh(new_user)
        self.db.refresh(membership)
        self.assertTrue(new_user.is_active)
        self.assertTrue(new_user.is_verified)
        self.assertEqual(new_user.default_lab_id, self.lab.id)
        self.assertEqual(membership.status, MembershipStatus.ACTIVE)

        listed = client.get(
            f"/labs/{self.lab.id}/staff",
            headers=owner_headers,
        )
        self.assertEqual(listed.status_code, 200, listed.text)
        staff_row = next(item for item in listed.json() if item["user_id"] == str(new_user.id))
        self.assertEqual(staff_row["role"], "staff")
        self.assertEqual(staff_row["email"], new_user.email)

        changed = client.patch(
            f"/labs/{self.lab.id}/staff/{new_user.id}",
            headers=owner_headers,
            json={"role": "reviewer", "status": "SUSPENDED"},
        )
        self.assertEqual(changed.status_code, 200, changed.text)
        self.assertEqual(changed.json()["role"], "reviewer")
        new_user_headers = {
            "Authorization": f"Bearer {self.access_token(new_user)}",
            "X-Lab-ID": str(self.lab.id),
        }
        revoked = client.get("/intakes", headers=new_user_headers)
        self.assertEqual(revoked.status_code, 403)

        audit = client.get(
            f"/labs/{self.lab.id}/staff/audit",
            headers=owner_headers,
        )
        self.assertEqual(audit.status_code, 200, audit.text)
        self.assertEqual(
            {event["action"] for event in audit.json()},
            {"invitation.sent", "invitation.accepted", "membership.updated"},
        )

        removed = client.delete(
            f"/labs/{self.lab.id}/staff/{new_user.id}",
            headers=owner_headers,
        )
        self.assertEqual(removed.status_code, 204)
        self.db.refresh(new_user)
        self.assertIsNone(new_user.default_lab_id)

    def test_team_routes_reject_path_lab_mismatch(self):
        self.db.query(LabMembership).filter(
            LabMembership.user_id == self.owner.id,
            LabMembership.lab_id == self.lab.id,
        ).update({"permissions": ["owner"]})
        self.db.commit()
        client = self.create_api_client(membership_router)

        response = client.get(
            f"/labs/{self.other_lab.id}/staff",
            headers={
                "Authorization": f"Bearer {self.access_token(self.owner)}",
                "X-Lab-ID": str(self.lab.id),
            },
        )

        self.assertEqual(response.status_code, 404)

    def test_admin_cannot_assign_admin_role(self):
        admin = User(
            id=uuid.uuid4(),
            email="admin@example.com",
            full_name="Lab Admin",
            hashed_password="not-used",
            is_active=True,
            is_verified=True,
            default_lab_id=self.lab.id,
        )
        self.db.add(admin)
        self.db.flush()
        self.db.add(
            LabMembership(
                user_id=admin.id,
                lab_id=self.lab.id,
                status=MembershipStatus.ACTIVE,
                permissions=["admin"],
            )
        )
        self.db.commit()
        client = self.create_api_client(membership_router)
        issued_codes = []

        async def fake_send_invitation(_email, otp, _lab_name, _lab_id, _expires):
            issued_codes.append(otp)

        with patch("app.routers.membership.send_lab_invitation_otp", fake_send_invitation):
            response = client.post(
                f"/labs/{self.lab.id}/staff/invite",
                headers={
                    "Authorization": f"Bearer {self.access_token(admin)}",
                    "X-Lab-ID": str(self.lab.id),
                },
                json={"email": "new.admin@example.com", "role": "admin"},
            )

        self.assertEqual(response.status_code, 403)
        self.assertEqual(issued_codes, [])
        self.assertIsNone(
            self.db.query(User).filter_by(email="new.admin@example.com").first()
        )

    def test_invitation_otp_is_locked_after_five_failed_attempts(self):
        self.db.query(LabMembership).filter(
            LabMembership.user_id == self.owner.id,
            LabMembership.lab_id == self.lab.id,
        ).update({"permissions": ["owner"]})
        self.db.commit()
        client = self.create_api_client(membership_router)

        async def fake_send_invitation(_email, _otp, _lab_name, _lab_id, _expires):
            return None

        with (
            patch("app.routers.membership.send_lab_invitation_otp", fake_send_invitation),
            patch("app.routers.membership.secrets.randbelow", return_value=123),
        ):
            invite_response = client.post(
                f"/labs/{self.lab.id}/staff/invite",
                headers={
                    "Authorization": f"Bearer {self.access_token(self.owner)}",
                    "X-Lab-ID": str(self.lab.id),
                },
                json={"email": "locked.staff@example.com", "role": "staff"},
            )
        self.assertEqual(invite_response.status_code, 201)

        for _ in range(5):
            invalid = client.post(
                f"/labs/{self.lab.id}/staff/accept",
                json={
                    "email": "locked.staff@example.com",
                    "otp": "999999",
                },
            )
            self.assertEqual(invalid.status_code, 400)

        member = self.db.query(User).filter_by(email="locked.staff@example.com").one()
        membership = self.db.query(LabMembership).filter_by(
            user_id=member.id,
            lab_id=self.lab.id,
        ).one()
        self.assertEqual(membership.otp_attempts, 5)
        self.assertIsNone(membership.otp_hash)
        self.assertEqual(membership.status, MembershipStatus.PENDING)

    def test_undelivered_new_invitation_can_be_retried(self):
        self.db.query(LabMembership).filter(
            LabMembership.user_id == self.owner.id,
            LabMembership.lab_id == self.lab.id,
        ).update({"permissions": ["owner"]})
        self.db.commit()
        client = self.create_api_client(membership_router)
        headers = {
            "Authorization": f"Bearer {self.access_token(self.owner)}",
            "X-Lab-ID": str(self.lab.id),
        }

        async def fail_delivery(*_args):
            raise RuntimeError("mail provider unavailable")

        with patch("app.routers.membership.send_lab_invitation_otp", fail_delivery):
            failed = client.post(
                f"/labs/{self.lab.id}/staff/invite",
                headers=headers,
                json={"email": "retry.staff@example.com", "role": "staff"},
            )
        self.assertEqual(failed.status_code, 503)

        user = self.db.query(User).filter_by(email="retry.staff@example.com").one()
        membership = self.db.query(LabMembership).filter_by(
            user_id=user.id,
            lab_id=self.lab.id,
        ).one()
        self.assertFalse(user.is_active)
        self.assertIsNone(membership.otp_hash)

        async def deliver(*_args):
            return None

        with patch("app.routers.membership.send_lab_invitation_otp", deliver):
            retried = client.post(
                f"/labs/{self.lab.id}/staff/invite",
                headers=headers,
                json={"email": "retry.staff@example.com", "role": "staff"},
            )
        self.assertEqual(retried.status_code, 201, retried.text)
        self.db.refresh(membership)
        self.assertIsNotNone(membership.otp_hash)

    def test_allows_permission_for_active_default_lab(self):
        checker = require_lab_permission("view_intakes")

        result = checker(str(self.lab.id), self.db, self.payload)

        self.assertIs(result, self.payload)

    def test_lab_settings_lookup_uses_the_lab_uuid(self):
        lab = get_lab_details(self.lab.id, self.db, self.payload)

        self.assertEqual(lab.id, self.lab.id)

    def test_lab_settings_lookup_does_not_return_another_lab(self):
        with self.assertRaises(HTTPException) as raised:
            get_lab_details(self.other_lab.id, self.db, self.payload)

        self.assertEqual(raised.exception.status_code, 404)

    def test_named_staff_role_grants_only_its_defined_permissions(self):
        payload = self.set_non_owner_role("staff")
        checker = require_lab_permission("manage_lab_settings")

        with self.assertRaises(HTTPException) as raised:
            checker(str(self.lab.id), self.db, payload)

        self.assertEqual(raised.exception.status_code, 403)

    def test_reviewer_can_review_reports_but_cannot_approve_or_manage_settings(self):
        payload = self.set_non_owner_role("reviewer")

        review_checker = require_lab_permission("review_reports")
        self.assertIs(review_checker(str(self.lab.id), self.db, payload), payload)

        approve_checker = require_lab_permission("approve_reports")
        with self.assertRaises(HTTPException) as approval_denied:
            approve_checker(str(self.lab.id), self.db, payload)
        self.assertEqual(approval_denied.exception.status_code, 403)

        settings_checker = require_lab_permission("manage_lab_settings")
        with self.assertRaises(HTTPException) as raised:
            settings_checker(str(self.lab.id), self.db, payload)

        self.assertEqual(raised.exception.status_code, 403)

    def test_admin_can_manage_users_without_owner_wildcard(self):
        payload = self.set_non_owner_role("admin")

        manage_users = require_lab_permission("manage_users")
        self.assertIs(manage_users(str(self.lab.id), self.db, payload), payload)

        owner_only = require_lab_permission("owner")
        with self.assertRaises(HTTPException) as raised:
            owner_only(str(self.lab.id), self.db, payload)

        self.assertEqual(raised.exception.status_code, 403)

    def test_owner_role_string_cannot_grant_ownership_without_lab_ownership(self):
        self.other_owner.default_lab_id = self.lab.id
        self.db.add(
            LabMembership(
                user_id=self.other_owner.id,
                lab_id=self.lab.id,
                status=MembershipStatus.ACTIVE,
                permissions=["owner"],
            )
        )
        self.db.commit()
        checker = require_lab_permission("manage_users")
        payload = SimpleNamespace(sub=str(self.other_owner.id))

        with self.assertRaises(HTTPException) as raised:
            checker(str(self.lab.id), self.db, payload)

        self.assertEqual(raised.exception.status_code, 403)

    def test_lab_admin_can_update_settings_but_staff_cannot(self):
        self.set_non_owner_role("admin")
        client = self.create_api_client(lab_router)
        headers = {
            "Authorization": f"Bearer {self.access_token(self.other_owner)}",
            "X-Lab-ID": str(self.lab.id),
        }

        updated = client.patch(
            f"/labs/{self.lab.id}",
            headers=headers,
            json={"name": "Updated Primary Lab"},
        )
        self.assertEqual(updated.status_code, 200, updated.text)
        self.assertEqual(updated.json()["name"], "Updated Primary Lab")

        self.db.query(LabMembership).filter(
            LabMembership.user_id == self.other_owner.id,
            LabMembership.lab_id == self.lab.id,
        ).update({"permissions": ["staff"]})
        self.db.commit()
        forbidden = client.patch(
            f"/labs/{self.lab.id}",
            headers=headers,
            json={"name": "Unauthorized Edit"},
        )
        self.assertEqual(forbidden.status_code, 403)

    def test_token_version_revokes_previously_issued_sessions(self):
        token = create_access_token(
            subject=self.owner.id,
            email=self.owner.email,
            mobile="",
            token_version=self.owner.token_version,
        )
        self.assertEqual(get_current_token_payload(token, self.db).sub, str(self.owner.id))

        self.owner.token_version += 1
        self.db.commit()
        with self.assertRaises(HTTPException) as raised:
            get_current_token_payload(token, self.db)

        self.assertEqual(raised.exception.status_code, 401)

    def test_doctor_directory_cannot_read_or_modify_another_labs_doctor(self):
        self.db.query(LabMembership).filter(
            LabMembership.user_id == self.owner.id,
            LabMembership.lab_id == self.lab.id,
        ).update({"permissions": ["manage_doctors"]})
        foreign_doctor = Doctor(
            lab_id=self.other_lab.id,
            name="Other Lab Doctor",
            email="doctor@other.example",
            is_active=True,
        )
        self.db.add(foreign_doctor)
        self.db.commit()
        client = self.create_api_client(doctors_router)
        headers = {
            "Authorization": f"Bearer {self.access_token(self.owner)}",
            "X-Lab-ID": str(self.lab.id),
        }

        listed = client.get("/doctors", headers=headers)
        edited = client.patch(
            f"/doctors/{foreign_doctor.id}",
            headers=headers,
            json={"name": "Unauthorized"},
        )

        self.assertEqual(listed.status_code, 200)
        self.assertEqual(listed.json(), [])
        self.assertEqual(edited.status_code, 404)

    def test_create_doctor_accepts_blank_optional_fields(self):
        self.db.query(LabMembership).filter(
            LabMembership.user_id == self.owner.id,
            LabMembership.lab_id == self.lab.id,
        ).update({"permissions": ["manage_doctors"]})
        self.db.commit()
        client = self.create_api_client(doctors_router)
        headers = {
            "Authorization": f"Bearer {self.access_token(self.owner)}",
            "X-Lab-ID": str(self.lab.id),
        }

        created = client.post(
            "/doctors",
            headers=headers,
            json={
                "name": "Dr. Example",
                "email": "doctor@example.com",
                "phone": "",
                "registration_number": " ",
                "clinic_name": "",
            },
        )

        self.assertEqual(created.status_code, 201, created.text)
        self.assertIsNone(created.json()["phone"])
        self.assertIsNone(created.json()["registration_number"])
        self.assertIsNone(created.json()["clinic_name"])

    def test_report_share_requires_released_report_and_recorded_consent(self):
        self.db.query(LabMembership).filter(
            LabMembership.user_id == self.owner.id,
            LabMembership.lab_id == self.lab.id,
        ).update({"permissions": ["share_reports"]})
        self.db.commit()
        intake = SimpleNamespace(
            id=uuid.uuid4(),
            patient_email="patient@example.com",
            patient_name="Patient",
            patient_phone="+919876543210",
        )
        report = SimpleNamespace(id=uuid.uuid4(), status="draft")
        context = (self.owner, self.lab, intake, [], report)
        client = self.create_api_client(reports_router)
        headers = {
            "Authorization": f"Bearer {self.access_token(self.owner)}",
            "X-Lab-ID": str(self.lab.id),
        }

        with patch("app.routers.reports._get_report_context", return_value=context):
            draft = client.post(
                f"/reports/{intake.id}/share",
                headers=headers,
                json={"recipient_type": "patient", "patient_consent_confirmed": True},
            )
            report.status = "released"
            no_consent = client.post(
                f"/reports/{intake.id}/share",
                headers=headers,
                json={"recipient_type": "patient", "patient_consent_confirmed": False},
            )
            intake.patient_email = None
            missing_email = client.post(
                f"/reports/{intake.id}/share",
                headers=headers,
                json={"recipient_type": "patient", "patient_consent_confirmed": True},
            )

        self.assertEqual(draft.status_code, 409)
        self.assertEqual(no_consent.status_code, 422)
        self.assertEqual(missing_email.status_code, 422)

    def test_report_review_rejects_missing_required_results(self):
        intake, report = self.create_approved_report(None, "ACC-MISSING-RESULT")
        report.status = "draft"
        report.released_by_id = None
        report.released_at = None
        report.approved_by_id = None
        report.approved_at = None
        report.results[0].result_value = ""
        self.db.query(LabMembership).filter(
            LabMembership.user_id == self.owner.id,
            LabMembership.lab_id == self.lab.id,
        ).update({"permissions": ["review_reports"]})
        self.db.commit()
        client = self.create_api_client(reports_router)

        response = client.post(
            f"/reports/{intake.id}/review",
            headers={"Authorization": f"Bearer {self.access_token(self.owner)}"},
        )

        self.assertEqual(response.status_code, 409, response.text)
        self.assertIn("Enter a result", response.json()["detail"])
        self.db.refresh(report)
        self.assertEqual(report.status, "draft")

    def test_report_moves_through_review_approval_and_release_with_audit_history(self):
        intake, report = self.create_approved_report(None, "ACC-REPORT-LIFECYCLE")
        intake.status = IntakeStatusEnum.PROCESSING
        report.status = "draft"
        report.released_by_id = None
        report.released_at = None
        report.approved_by_id = None
        report.approved_at = None
        self.db.query(LabMembership).filter(
            LabMembership.user_id == self.owner.id,
            LabMembership.lab_id == self.lab.id,
        ).update(
            {
                "permissions": [
                    "review_reports",
                    "approve_reports",
                    "release_reports",
                ]
            }
        )
        self.db.commit()
        client = self.create_api_client(reports_router)
        headers = {"Authorization": f"Bearer {self.access_token(self.owner)}"}

        reviewed = client.post(f"/reports/{intake.id}/review", headers=headers)
        approved = client.post(f"/reports/{intake.id}/approve", headers=headers)
        released = client.post(f"/reports/{intake.id}/release", headers=headers)

        self.assertEqual(reviewed.status_code, 200, reviewed.text)
        self.assertEqual(reviewed.json()["status"], "reviewed")
        self.assertEqual(approved.status_code, 200, approved.text)
        self.assertEqual(approved.json()["status"], "approved")
        self.assertEqual(released.status_code, 200, released.text)
        self.assertEqual(released.json()["status"], "released")
        self.assertEqual(
            [event["action"] for event in released.json()["history"]],
            ["reviewed", "approved", "released"],
        )
        self.assertEqual(released.json()["history"][-1]["actor_name"], self.owner.full_name)
        self.db.refresh(intake)
        self.assertEqual(intake.status, IntakeStatusEnum.COMPLETED)
        self.assertIsNotNone(intake.report_released_at)

    def test_specimen_workflow_records_rejections_and_turnaround_deadline(self):
        intake, report = self.create_approved_report(None, "ACC-SPECIMEN-WORKFLOW")
        intake.status = IntakeStatusEnum.REGISTERED
        report.status = "draft"
        report.approved_by_id = None
        report.approved_at = None
        report.released_by_id = None
        report.released_at = None
        self.db.query(LabMembership).filter(
            LabMembership.user_id == self.owner.id,
            LabMembership.lab_id == self.lab.id,
        ).update({"permissions": ["manage_intakes", "view_intakes"]})
        self.db.commit()
        client = self.create_api_client(intake_router)
        headers = {
            "Authorization": f"Bearer {self.access_token(self.owner)}",
            "X-Lab-ID": str(self.lab.id),
        }

        collected = client.put(
            f"/intakes/{intake.id}",
            headers=headers,
            json={"status": "sample_collected"},
        )
        missing_reason = client.put(
            f"/intakes/{intake.id}",
            headers=headers,
            json={"status": "sample_rejected"},
        )
        rejected = client.put(
            f"/intakes/{intake.id}",
            headers=headers,
            json={
                "status": "sample_rejected",
                "rejection_reason": "Specimen was hemolyzed.",
            },
        )
        recollected = client.put(
            f"/intakes/{intake.id}",
            headers=headers,
            json={"status": "sample_collected"},
        )
        received = client.put(
            f"/intakes/{intake.id}",
            headers=headers,
            json={"status": "sample_received"},
        )
        processing = client.put(
            f"/intakes/{intake.id}",
            headers=headers,
            json={"status": "processing"},
        )
        events = client.get(
            f"/intakes/{intake.id}/specimen-events",
            headers=headers,
        )

        self.assertEqual(collected.status_code, 200, collected.text)
        self.assertEqual(missing_reason.status_code, 422, missing_reason.text)
        self.assertEqual(rejected.status_code, 200, rejected.text)
        self.assertEqual(rejected.json()["rejection_reason"], "Specimen was hemolyzed.")
        self.assertEqual(recollected.status_code, 200, recollected.text)
        self.assertEqual(received.status_code, 200, received.text)
        self.assertGreater(
            datetime.fromisoformat(received.json()["turnaround_due_at"]),
            datetime.fromisoformat(received.json()["sample_received_at"]),
        )
        self.assertEqual(processing.status_code, 200, processing.text)
        self.assertEqual(events.status_code, 200, events.text)
        self.assertEqual(
            [event["action"] for event in events.json()],
            [
                "sample_collected",
                "sample_rejected",
                "sample_collected",
                "sample_received",
                "processing",
            ],
        )
        self.assertTrue(all(event["actor_name"] == self.owner.full_name for event in events.json()))

    def test_released_unpaid_report_stays_ready_until_balance_is_settled(self):
        intake, report = self.create_approved_report(None, "ACC-READY-PAYMENT")
        intake.status = IntakeStatusEnum.PROCESSING
        intake.payment_status = PaymentStatusEnum.UNPAID
        intake.payment_method = PaymentMethodEnum.NONE
        intake.paid_amount = 0
        intake.balance_due = 500
        report.status = "draft"
        report.approved_by_id = None
        report.approved_at = None
        report.released_by_id = None
        report.released_at = None
        self.db.query(LabMembership).filter(
            LabMembership.user_id == self.owner.id,
            LabMembership.lab_id == self.lab.id,
        ).update(
            {
                "permissions": [
                    "manage_intakes",
                    "view_intakes",
                    "review_reports",
                    "approve_reports",
                    "release_reports",
                ]
            }
        )
        self.db.commit()
        client = self.create_api_client(reports_router)
        headers = {"Authorization": f"Bearer {self.access_token(self.owner)}"}

        reviewed = client.post(f"/reports/{intake.id}/review", headers=headers)
        approved = client.post(f"/reports/{intake.id}/approve", headers=headers)
        released = client.post(f"/reports/{intake.id}/release", headers=headers)

        self.assertEqual(reviewed.status_code, 200, reviewed.text)
        self.assertEqual(approved.status_code, 200, approved.text)
        self.assertEqual(released.status_code, 200, released.text)
        self.db.refresh(intake)
        self.assertEqual(intake.status, IntakeStatusEnum.READY)
        self.assertEqual(intake.balance_due, 500)

        intake_client = self.create_api_client(intake_router)
        awaiting_payment = intake_client.get(
            "/intakes/history",
            params={"record_type": "completed"},
            headers={
                "Authorization": f"Bearer {self.access_token(self.owner)}",
                "X-Lab-ID": str(self.lab.id),
            },
        )
        self.assertEqual(awaiting_payment.status_code, 200, awaiting_payment.text)
        self.assertEqual(awaiting_payment.json()["total"], 0)
        amended_report = LabReport(
            lab_id=self.lab.id,
            intake_id=intake.id,
            version_number=2,
            amended_from_id=report.id,
            status="released",
            created_by_id=self.owner.id,
            updated_by_id=self.owner.id,
            released_by_id=self.owner.id,
            released_at=datetime.now(timezone.utc),
        )
        self.db.add(amended_report)
        self.db.commit()

        settled = intake_client.put(
            f"/intakes/{intake.id}",
            headers={
                **headers,
                "X-Lab-ID": str(self.lab.id),
            },
            json={"additional_payment": 500, "payment_method": "UPI"},
        )
        self.assertEqual(settled.status_code, 200, settled.text)
        self.assertEqual(settled.json()["status"], "completed")
        self.assertEqual(float(settled.json()["balance_due"]), 0)
        self.assertEqual(settled.json()["payment_status"], "Paid")
        payments = intake_client.get(
            f"/intakes/{intake.id}/payments",
            headers={
                "Authorization": f"Bearer {self.access_token(self.owner)}",
                "X-Lab-ID": str(self.lab.id),
            },
        )
        self.assertEqual(payments.status_code, 200, payments.text)
        self.assertEqual(len(payments.json()), 1)
        self.assertEqual(float(payments.json()[0]["amount"]), 500)
        self.assertEqual(payments.json()[0]["collector_name"], self.owner.full_name)
        history = intake_client.get(
            "/intakes/history",
            params={"record_type": "completed"},
            headers={
                **headers,
                "X-Lab-ID": str(self.lab.id),
            },
        )
        self.assertEqual(history.status_code, 200, history.text)
        self.assertEqual(history.json()["total"], 1)

    def test_dashboard_analytics_are_lab_scoped_and_use_recorded_collections(self):
        intake, _ = self.create_approved_report(None, "ACC-ANALYTICS")
        self.db.add(
            PaymentCollection(
                lab_id=self.lab.id,
                intake_id=intake.id,
                collected_by_id=self.owner.id,
                amount=Decimal("125.50"),
                payment_method=PaymentMethodEnum.CASH.value,
            )
        )
        self.db.commit()
        client = self.create_api_client(intake_router)
        response = client.get(
            "/intakes/analytics",
            params={"period_days": 7},
            headers={
                "Authorization": f"Bearer {self.access_token(self.owner)}",
                "X-Lab-ID": str(self.lab.id),
            },
        )

        self.assertEqual(response.status_code, 200, response.text)
        data = response.json()
        self.assertEqual(data["metrics"]["intakes_registered"], 1)
        self.assertEqual(data["metrics"]["reports_released"], 1)
        self.assertEqual(float(data["metrics"]["payments_collected"]), 125.5)
        self.assertEqual(data["metrics"]["active_queue"], 1)
        self.assertEqual(data["top_tests"][0]["name"], "Complete Blood Count")
        self.assertEqual(len(data["daily_activity"]), 7)

    def test_released_report_qr_verification_detects_result_changes(self):
        _, report = self.create_approved_report(None, "ACC-VERIFY-QR")
        client = self.create_api_client(reports_router)
        signature = _report_verification_signature(report)
        route = f"/reports/verify/{report.id}/{report.version_number}"

        valid = client.get(route, params={"signature": signature})
        self.assertEqual(valid.status_code, 200, valid.text)
        self.assertTrue(valid.json()["valid"])
        self.assertEqual(valid.json()["lab_name"], self.lab.name)
        self.assertEqual(valid.json()["version_number"], report.version_number)
        self.assertNotIn("patient_name", valid.json())

        report.results[0].result_value = "15"
        self.db.commit()
        changed = client.get(route, params={"signature": signature})
        self.assertEqual(changed.status_code, 200, changed.text)
        self.assertFalse(changed.json()["valid"])
        self.assertIsNone(changed.json()["lab_name"])

    def test_cancelled_intakes_are_archived_and_released_reports_cannot_be_cancelled(self):
        cancelled_intake, cancelled_report = self.create_approved_report(
            None,
            "ACC-CANCELLED-HISTORY",
        )
        cancelled_intake.status = IntakeStatusEnum.VERIFICATION
        cancelled_report.status = "draft"
        cancelled_report.approved_by_id = None
        cancelled_report.approved_at = None
        cancelled_report.released_by_id = None
        cancelled_report.released_at = None
        released_intake, _ = self.create_approved_report(None, "ACC-RELEASED-LOCK")
        self.db.query(LabMembership).filter(
            LabMembership.user_id == self.owner.id,
            LabMembership.lab_id == self.lab.id,
        ).update({"permissions": ["manage_intakes", "view_intakes"]})
        self.db.commit()
        headers = {
            "Authorization": f"Bearer {self.access_token(self.owner)}",
            "X-Lab-ID": str(self.lab.id),
        }
        client = self.create_api_client(intake_router)

        cancelled = client.delete(f"/intakes/{cancelled_intake.id}", headers=headers)
        released = client.delete(f"/intakes/{released_intake.id}", headers=headers)
        history = client.get(
            "/intakes/history",
            params={"record_type": "cancelled", "search": "ACC-CANCELLED-HISTORY"},
            headers=headers,
        )

        self.assertEqual(cancelled.status_code, 204, cancelled.text)
        self.assertEqual(released.status_code, 409, released.text)
        self.assertEqual(history.status_code, 200, history.text)
        self.assertEqual(history.json()["total"], 1)
        self.assertEqual(
            history.json()["items"][0]["intake"]["status"],
            "cancelled",
        )
        self.assertIsNotNone(history.json()["items"][0]["intake"]["cancelled_at"])

    def test_active_intake_details_can_be_updated_until_completion(self):
        intake, _ = self.create_approved_report(None, "ACC-INTAKE-EDIT")
        intake.status = IntakeStatusEnum.PROCESSING
        self.db.query(LabMembership).filter(
            LabMembership.user_id == self.owner.id,
            LabMembership.lab_id == self.lab.id,
        ).update({"permissions": ["manage_intakes"]})
        self.db.commit()
        client = self.create_api_client(intake_router)

        updated = client.put(
            f"/intakes/{intake.id}",
            headers={
                "Authorization": f"Bearer {self.access_token(self.owner)}",
                "X-Lab-ID": str(self.lab.id),
            },
            json={
                "patient_name": "Updated Patient",
                "patient_phone": "+919876543211",
                "patient_age": 34,
                "patient_gender": "F",
                "patient_email": "updated@example.com",
                "patient_address": "Updated address",
                "priority": "Urgent",
            },
        )

        self.assertEqual(updated.status_code, 200, updated.text)
        self.assertEqual(updated.json()["patient_name"], "Updated Patient")
        self.assertEqual(updated.json()["patient_phone"], "+919876543211")
        self.assertEqual(updated.json()["patient_age"], 34)
        self.assertEqual(updated.json()["patient_gender"], "F")
        self.assertEqual(updated.json()["patient_email"], "updated@example.com")
        self.assertEqual(updated.json()["patient_address"], "Updated address")
        self.assertEqual(updated.json()["priority"], "Urgent")

    def test_intake_cannot_be_marked_completed_without_releasing_report(self):
        intake, _ = self.create_approved_report(None, "ACC-INTAKE-STATUS")
        intake.status = IntakeStatusEnum.PROCESSING
        self.db.query(LabMembership).filter(
            LabMembership.user_id == self.owner.id,
            LabMembership.lab_id == self.lab.id,
        ).update({"permissions": ["manage_intakes"]})
        self.db.commit()
        client = self.create_api_client(intake_router)

        response = client.put(
            f"/intakes/{intake.id}",
            headers={
                "Authorization": f"Bearer {self.access_token(self.owner)}",
                "X-Lab-ID": str(self.lab.id),
            },
            json={"status": "completed"},
        )

        self.assertEqual(response.status_code, 409, response.text)
        self.db.refresh(intake)
        self.assertEqual(intake.status, IntakeStatusEnum.PROCESSING)

    def test_report_approval_requires_approval_permission(self):
        intake, report = self.create_approved_report(None, "ACC-UNAUTHORIZED-APPROVAL")
        report.status = "reviewed"
        report.reviewed_by_id = self.owner.id
        report.reviewed_at = datetime.now(timezone.utc)
        self.set_non_owner_role("staff")
        client = self.create_api_client(reports_router)

        response = client.post(
            f"/reports/{intake.id}/approve",
            headers={"Authorization": f"Bearer {self.access_token(self.other_owner)}"},
        )

        self.assertEqual(response.status_code, 403, response.text)
        self.db.refresh(report)
        self.assertEqual(report.status, "reviewed")

    def test_report_amendment_creates_editable_version_without_changing_release(self):
        intake, released = self.create_approved_report(None, "ACC-AMENDMENT")
        original_result = released.results[0]
        original_value = original_result.result_value
        self.db.query(LabMembership).filter(
            LabMembership.user_id == self.owner.id,
            LabMembership.lab_id == self.lab.id,
        ).update({"permissions": ["manage_intakes"]})
        self.db.commit()
        client = self.create_api_client(reports_router)
        headers = {"Authorization": f"Bearer {self.access_token(self.owner)}"}

        locked = client.put(
            f"/reports/{intake.id}",
            headers=headers,
            json={"clinical_notes": "Must remain locked", "results": []},
        )
        self.assertEqual(locked.status_code, 409, locked.text)

        created = client.post(f"/reports/{intake.id}/amendment", headers=headers)
        self.assertEqual(created.status_code, 201, created.text)
        amendment = created.json()
        self.assertEqual(amendment["status"], "draft")
        self.assertEqual(amendment["version_number"], 2)
        self.assertEqual(amendment["amended_from_id"], str(released.id))
        self.assertEqual(amendment["groups"][0]["parameters"][0]["result_value"], original_value)

        changed = client.put(
            f"/reports/{intake.id}",
            headers=headers,
            json={
                "clinical_notes": "Corrected version",
                "results": [
                    {
                        "lab_test_id": amendment["groups"][0]["lab_test_id"],
                        "parameter_id": amendment["groups"][0]["parameters"][0]["id"],
                        "result_value": "15",
                    }
                ],
            },
        )
        self.assertEqual(changed.status_code, 200, changed.text)
        self.db.refresh(released)
        self.assertEqual(released.status, "released")
        self.assertEqual(released.results[0].result_value, original_value)
        self.assertEqual(changed.json()["groups"][0]["parameters"][0]["result_value"], "15")

    def test_released_report_uses_saved_result_units_and_reference_interval(self):
        intake, released = self.create_approved_report(None, "ACC-REPORT-SNAPSHOT")
        parameter = self.db.query(MasterCatalogParameter).filter_by(
            id=released.results[0].master_parameter_id
        ).one()
        parameter.unit = "changed unit"
        parameter.reference_low = 1
        parameter.reference_high = 2
        self.db.query(LabMembership).filter(
            LabMembership.user_id == self.owner.id,
            LabMembership.lab_id == self.lab.id,
        ).update({"permissions": ["view_intakes"]})
        self.db.commit()
        client = self.create_api_client(reports_router)

        response = client.get(
            f"/reports/{intake.id}",
            headers={"Authorization": f"Bearer {self.access_token(self.owner)}"},
        )

        self.assertEqual(response.status_code, 200, response.text)
        parameter_result = response.json()["groups"][0]["parameters"][0]
        self.assertEqual(parameter_result["result_value"], "14")
        self.assertEqual(parameter_result["unit"], "g/dL")
        self.assertEqual(parameter_result["reference_value"], "12 - 16")

    def test_secure_doctor_share_verification_review_and_revocation(self):
        self.db.query(LabMembership).filter(
            LabMembership.user_id == self.owner.id,
            LabMembership.lab_id == self.lab.id,
        ).update({"permissions": ["share_reports"]})
        doctor = Doctor(
            lab_id=self.lab.id,
            name="Reviewing Doctor",
            email="reviewer@clinic.example",
            phone="+919876543210",
            is_active=True,
        )
        self.db.add(doctor)
        intake, report = self.create_approved_report("patient@example.com", "ACC-SHARE-1")
        self.db.commit()
        issued_codes = []

        async def send_code(_email, _name, _lab, code, _url, _expires):
            issued_codes.append(code)

        client = self.create_api_client(reports_router)
        headers = {
            "Authorization": f"Bearer {self.access_token(self.owner)}",
            "X-Lab-ID": str(self.lab.id),
        }
        with patch("app.routers.reports.send_report_share_email", send_code):
            created = client.post(
                f"/reports/{intake.id}/share",
                headers=headers,
                json={
                    "recipient_type": "doctor",
                    "doctor_id": str(doctor.id),
                    "patient_consent_confirmed": True,
                },
            )

        self.assertEqual(created.status_code, 201, created.text)
        self.assertEqual(len(issued_codes), 1)
        self.assertNotIn(issued_codes[0], created.json()["whatsapp_message"])
        share = self.db.query(ReportShare).filter_by(report_id=report.id).one()
        token = created.json()["secure_url"].split("#", 1)[1]
        verified = client.post(
            "/reports/share-access/verify",
            json={"token": token, "code": issued_codes[0]},
        )
        self.assertEqual(verified.status_code, 200, verified.text)
        self.assertEqual(verified.json()["purpose"], "doctor_review")
        repeated_verification = client.post(
            "/reports/share-access/verify",
            json={"token": token, "code": issued_codes[0]},
        )
        self.assertEqual(repeated_verification.status_code, 400)
        external_headers = {"Authorization": f"Bearer {verified.json()['access_token']}"}

        shared_report = client.get("/reports/share-access/report", headers=external_headers)
        review = client.post(
            "/reports/share-access/review",
            headers=external_headers,
            json={"message": "Please correlate these results clinically."},
        )
        self.assertEqual(shared_report.status_code, 200, shared_report.text)
        self.assertEqual(review.status_code, 201, review.text)

        self.other_owner.default_lab_id = self.other_lab.id
        self.db.commit()
        foreign_revoke = client.post(
            f"/reports/{intake.id}/shares/{share.id}/revoke",
            headers={
                "Authorization": f"Bearer {self.access_token(self.other_owner)}",
                "X-Lab-ID": str(self.other_lab.id),
            },
        )
        self.assertEqual(foreign_revoke.status_code, 404)

        revoked = client.post(
            f"/reports/{intake.id}/shares/{share.id}/revoke",
            headers=headers,
        )
        inaccessible = client.get("/reports/share-access/report", headers=external_headers)
        self.assertEqual(revoked.status_code, 204)
        self.assertEqual(inaccessible.status_code, 410)

    def test_patient_portal_only_returns_reports_for_verified_email(self):
        self.create_approved_report("patient@example.com", "ACC-PORTAL-1")
        self.create_approved_report("someone-else@example.com", "ACC-PORTAL-2")
        issued_codes = []

        async def send_code(_email, code, _expires):
            issued_codes.append(code)

        client = self.create_api_client(PORTAL_ROUTER)
        with patch("app.routers.reports.send_patient_portal_otp", send_code):
            requested = client.post(
                "/patient-portal/request-code",
                json={"email": "patient@example.com"},
            )
        self.assertEqual(requested.status_code, 200, requested.text)
        self.assertEqual(len(issued_codes), 1)

        verified = client.post(
            "/patient-portal/verify-code",
            json={"email": "patient@example.com", "code": issued_codes[0]},
        )
        self.assertEqual(verified.status_code, 200, verified.text)
        token = verified.json()["access_token"]
        response = client.get(
            "/patient-portal/reports",
            headers={"Authorization": f"Bearer {token}"},
        )

        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["analytics"]["report_count"], 1)
        self.assertEqual(len(response.json()["reports"]), 1)
        self.assertEqual(response.json()["reports"][0]["intake"]["patient_name"], "Patient Example")

    def test_patient_portal_locks_code_after_five_invalid_attempts(self):
        challenge = PatientPortalChallenge(
            email="patient@example.com",
            otp_hash=_secret_hash("123456"),
            otp_attempts=0,
            expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
        )
        self.db.add(challenge)
        self.db.commit()
        client = self.create_api_client(PORTAL_ROUTER)

        for _ in range(5):
            response = client.post(
                "/patient-portal/verify-code",
                json={"email": "patient@example.com", "code": "999999"},
            )
            self.assertEqual(response.status_code, 400)

        self.db.refresh(challenge)
        self.assertEqual(challenge.otp_attempts, 5)
        self.assertIsNotNone(challenge.consumed_at)

    def test_completed_intake_rejects_all_detail_updates(self):
        intake, _ = self.create_approved_report(None, "ACC-CONTACT-1")
        intake.status = IntakeStatusEnum.COMPLETED
        self.db.query(LabMembership).filter(
            LabMembership.user_id == self.owner.id,
            LabMembership.lab_id == self.lab.id,
        ).update({"permissions": ["manage_intakes"]})
        self.db.commit()
        client = self.create_api_client(intake_router)
        email_update = client.put(
            f"/intakes/{intake.id}",
            headers={
                "Authorization": f"Bearer {self.access_token(self.owner)}",
                "X-Lab-ID": str(self.lab.id),
            },
            json={"patient_email": "patient@example.com"},
        )
        details_update = client.put(
            f"/intakes/{intake.id}",
            headers={
                "Authorization": f"Bearer {self.access_token(self.owner)}",
                "X-Lab-ID": str(self.lab.id),
            },
            json={"patient_name": "Changed after completion"},
        )

        self.assertEqual(email_update.status_code, 400, email_update.text)
        self.assertEqual(details_update.status_code, 400, details_update.text)
        cancellation = client.delete(
            f"/intakes/{intake.id}",
            headers={
                "Authorization": f"Bearer {self.access_token(self.owner)}",
                "X-Lab-ID": str(self.lab.id),
            },
        )
        self.assertEqual(cancellation.status_code, 409, cancellation.text)

    def test_archived_history_blocks_all_report_mutations(self):
        intake, report = self.create_approved_report(None, "ACC-HISTORY-LOCK")
        intake.status = IntakeStatusEnum.COMPLETED
        self.db.query(LabMembership).filter(
            LabMembership.user_id == self.owner.id,
            LabMembership.lab_id == self.lab.id,
        ).update(
            {"permissions": ["manage_intakes", "review_reports", "approve_reports", "release_reports"]}
        )
        self.db.commit()
        client = self.create_api_client(reports_router)
        headers = {"Authorization": f"Bearer {self.access_token(self.owner)}"}

        report.status = "draft"
        self.db.commit()
        draft_edit = client.put(
            f"/reports/{intake.id}",
            headers=headers,
            json={"clinical_notes": "Changed after completion", "results": []},
        )
        review = client.post(f"/reports/{intake.id}/review", headers=headers)
        self.assertEqual(draft_edit.status_code, 409, draft_edit.text)
        self.assertEqual(review.status_code, 409, review.text)

        report.status = "reviewed"
        self.db.commit()
        approval = client.post(f"/reports/{intake.id}/approve", headers=headers)
        self.assertEqual(approval.status_code, 409, approval.text)

        report.status = "approved"
        self.db.commit()
        release = client.post(f"/reports/{intake.id}/release", headers=headers)
        self.assertEqual(release.status_code, 409, release.text)

        report.status = "released"
        self.db.commit()
        amendment = client.post(f"/reports/{intake.id}/amendment", headers=headers)
        self.assertEqual(amendment.status_code, 409, amendment.text)
        self.assertEqual(amendment.json()["detail"], "Archived history records are read-only.")

        intake.status = IntakeStatusEnum.CANCELLED
        report.status = "draft"
        self.db.commit()
        cancelled_edit = client.put(
            f"/reports/{intake.id}",
            headers=headers,
            json={"clinical_notes": "Changed after cancellation", "results": []},
        )
        self.assertEqual(cancelled_edit.status_code, 409, cancelled_edit.text)

    def test_patient_report_share_can_use_email_entered_for_this_share(self):
        self.db.query(LabMembership).filter(
            LabMembership.user_id == self.owner.id,
            LabMembership.lab_id == self.lab.id,
        ).update({"permissions": ["share_reports"]})
        intake, report = self.create_approved_report(None, "ACC-SHARE-PATIENT-OVERRIDE")
        issued_codes = []

        async def send_code(email, _name, _lab, code, _url, _expires):
            issued_codes.append((email, code))

        client = self.create_api_client(reports_router)
        headers = {
            "Authorization": f"Bearer {self.access_token(self.owner)}",
            "X-Lab-ID": str(self.lab.id),
        }
        with patch("app.routers.reports.send_report_share_email", send_code):
            created = client.post(
                f"/reports/{intake.id}/share",
                headers=headers,
                json={
                    "recipient_type": "patient",
                    "recipient_email": "patient@example.com",
                    "patient_consent_confirmed": True,
                },
            )

        self.assertEqual(created.status_code, 201, created.text)
        self.assertEqual(created.json()["recipient_email"], "patient@example.com")
        self.assertEqual(issued_codes[0][0], "patient@example.com")
        self.assertNotIn(issued_codes[0][1], created.json()["whatsapp_message"])
        share = self.db.query(ReportShare).filter_by(report_id=report.id).one()
        self.assertEqual(share.recipient_email, "patient@example.com")

    def test_patient_portal_logout_revokes_the_server_session(self):
        email = "patient@example.com"
        expires_at = datetime.now(timezone.utc) + timedelta(minutes=30)
        portal_session = PatientPortalAccessSession(email=email, expires_at=expires_at)
        self.db.add(portal_session)
        self.db.commit()
        token = jwt.encode(
            {
                "sub": email,
                "scope": "patient_portal",
                "jti": str(portal_session.id),
                "exp": expires_at,
            },
            settings.SECRET_KEY,
            algorithm=settings.ALGORITHM,
        )
        client = self.create_api_client(PORTAL_ROUTER)
        headers = {"Authorization": f"Bearer {token}"}

        logged_out = client.post("/patient-portal/logout", headers=headers)
        after_logout = client.get("/patient-portal/reports", headers=headers)

        self.assertEqual(logged_out.status_code, 204)
        self.assertEqual(after_logout.status_code, 401)


if __name__ == "__main__":
    unittest.main()
