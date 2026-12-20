import unittest
from decimal import Decimal
from datetime import datetime, timedelta, timezone
import uuid

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.core.config import settings
from app.core.security import create_access_token
from app.main import app
from app.models import Lab, LabSubscription, PlatformBillingAudit, SubscriptionCoupon, SubscriptionPlan, User
from app.models.labmembership import LabMembership, MembershipStatus
from app.models.intake import Intake, SpecimenEvent
from app.models.labaccessaudit import LabAccessAuditLog
from app.models.lab import LabTest
from app.models.report import LabReport, LabTestParameterOverride, ReportVersionEvent
from app.models.testdictionary import DepartmentEnum, MasterCatalogParameter, SampleTypeEnum
from app.routers.billing import _quote
from app.services.subscription_access import get_lab_subscription_access
from app.schemas.intake import GenderEnum, IntakeStatusEnum, PriorityEnum
from app.routers.platform_admin import _require_platform_admin
from fastapi.testclient import TestClient


class SubscriptionBillingTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.session = Session(self.engine)
        self.plan = SubscriptionPlan(
            code="starter",
            name="Starter",
            description="",
            monthly_price=Decimal("1000.00"),
            yearly_price=Decimal("10000.00"),
            features=[],
            is_active=True,
        )
        self.session.add(self.plan)
        self.session.flush()
        self.coupon = SubscriptionCoupon(
            code="SAVE20",
            discount_type="percent",
            discount_value=Decimal("20"),
            max_redemptions=2,
            redemption_count=1,
            is_active=True,
        )
        self.session.add(self.coupon)
        self.session.commit()

    def tearDown(self):
        app.dependency_overrides.pop(get_db, None)
        self.session.close()
        self.engine.dispose()

    def create_platform_admin(self):
        admin = User(
            email="platform-admin@example.test",
            full_name="Platform Admin",
            hashed_password="unused",
            is_active=True,
            is_verified=True,
            is_platform_admin=True,
            token_version=0,
        )
        self.session.add(admin)
        self.session.commit()

        def override_get_db():
            yield self.session

        app.dependency_overrides[get_db] = override_get_db
        token = create_access_token(
            subject=admin.id,
            email=admin.email,
            mobile="",
            is_superadmin=True,
            token_version=admin.token_version,
        )
        return admin, {"Authorization": f"Bearer {token}"}

    def test_coupon_quote_computes_discount_on_server_without_consuming_redemption(self):
        list_price, discount, coupon = _quote(
            self.session,
            self.plan,
            "monthly",
            " save20 ",
        )

        self.assertEqual(list_price, Decimal("1000.00"))
        self.assertEqual(discount, Decimal("200.00"))
        self.assertEqual(coupon.id, self.coupon.id)
        self.assertEqual(self.coupon.redemption_count, 1)

    def test_coupon_quote_caps_flat_discount_at_plan_price(self):
        self.coupon.discount_type = "flat"
        self.coupon.discount_value = Decimal("2000.00")
        self.session.commit()

        _, discount, _ = _quote(self.session, self.plan, "monthly", self.coupon.code)

        self.assertEqual(discount, Decimal("1000.00"))

    def test_exhausted_coupon_is_rejected(self):
        self.coupon.redemption_count = 2
        self.session.commit()

        with self.assertRaises(HTTPException) as raised:
            _quote(self.session, self.plan, "monthly", self.coupon.code)

        self.assertEqual(raised.exception.status_code, 400)

    def test_subscription_access_transitions_from_trial_to_paid_to_read_only(self):
        now = datetime.now(timezone.utc)
        owner = User(
            email="trial-owner@example.com",
            full_name="Trial Owner",
            hashed_password="unused",
            is_active=True,
            is_verified=True,
        )
        self.session.add(owner)
        self.session.flush()
        lab = Lab(
            name="Trial Lab",
            support_email="trial@example.test",
            contact_phone="+15555550199",
            timezone="UTC",
            address={"street_1": "1 Road", "city": "Mumbai", "state": "MH", "postal_code": "400001", "country": "India"},
            owner_id=owner.id,
            trial_started_at=now - timedelta(days=2),
            trial_ends_at=now + timedelta(days=12),
        )
        self.session.add(lab)
        self.session.flush()
        owner.default_lab_id = lab.id
        self.session.add(
            LabMembership(
                user_id=owner.id,
                lab_id=lab.id,
                status=MembershipStatus.ACTIVE,
                permissions=["owner"],
            )
        )
        self.session.commit()

        trial_access = get_lab_subscription_access(
            self.session,
            lab.id,
            lab.trial_started_at,
            lab.trial_ends_at,
            now=now,
        )
        self.assertEqual(trial_access.access_status, "trialing")
        self.assertTrue(trial_access.can_write)
        self.assertEqual(trial_access.trial_days_remaining, 12)

        def override_get_db():
            yield self.session

        app.dependency_overrides[get_db] = override_get_db
        token = create_access_token(
            subject=owner.id,
            email=owner.email,
            mobile="",
            token_version=owner.token_version,
        )
        response = TestClient(app).get(
            "/api/v1/billing/access",
            headers={
                "Authorization": f"Bearer {token}",
                "X-Lab-ID": str(lab.id),
            },
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["access_status"], "trialing")

        subscription = LabSubscription(
            lab_id=lab.id,
            plan_id=self.plan.id,
            requested_by_id=owner.id,
            status="active",
            payment_status="paid",
            billing_interval="monthly",
            list_price=Decimal("1000.00"),
            discount_amount=Decimal("0.00"),
            amount_due=Decimal("1000.00"),
            period_start=now - timedelta(days=1),
            period_end=now + timedelta(days=29),
        )
        self.session.add(subscription)
        self.session.commit()
        paid_access = get_lab_subscription_access(
            self.session,
            lab.id,
            lab.trial_started_at,
            lab.trial_ends_at,
            now=now,
        )
        self.assertEqual(paid_access.access_status, "active")
        self.assertTrue(paid_access.can_write)

        subscription.period_end = now - timedelta(seconds=1)
        self.session.commit()
        expired_access = get_lab_subscription_access(
            self.session,
            lab.id,
            now - timedelta(days=20),
            now - timedelta(days=6),
            now=now,
        )
        self.assertEqual(expired_access.access_status, "read_only")
        self.assertFalse(expired_access.can_write)

    def test_platform_billing_admin_endpoints_require_bearer_authentication(self):
        def override_get_db():
            yield self.session

        app.dependency_overrides[get_db] = override_get_db
        response = TestClient(app).get("/api/v1/platform-admin/plans")

        self.assertEqual(response.status_code, 401)

    def test_platform_admin_can_create_plan_and_duplicate_code_is_rejected(self):
        _, headers = self.create_platform_admin()
        client = TestClient(app)
        payload = {
            "code": "growth-plan",
            "name": "Growth Plan",
            "description": "For growing laboratories.",
            "monthly_price": 2500,
            "yearly_price": 25000,
            "features": ["Unlimited tests", "Versioned reports"],
            "is_active": True,
        }

        created = client.post(
            "/api/v1/platform-admin/plans",
            headers=headers,
            json=payload,
        )

        self.assertEqual(created.status_code, 201, created.text)
        self.assertEqual(created.json()["code"], "growth-plan")
        self.assertEqual(created.json()["features"], payload["features"])
        duplicate = client.post(
            "/api/v1/platform-admin/plans",
            headers=headers,
            json=payload,
        )
        self.assertEqual(duplicate.status_code, 409, duplicate.text)

    def test_public_quote_endpoint_returns_inr_totals(self):
        def override_get_db():
            yield self.session

        app.dependency_overrides[get_db] = override_get_db
        response = TestClient(app).post(
            "/api/v1/billing/quote",
            json={
                "plan_id": str(self.plan.id),
                "interval": "monthly",
                "code": self.coupon.code,
            },
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {
            "list_price": "1000.00",
            "discount_amount": "200.00",
            "amount_due": "800.00",
            "currency": "INR",
        })

    def test_legacy_backend_admin_html_is_disabled_by_default(self):
        previous_portal_setting = settings.ADMIN_PORTAL_ENABLED
        previous_debug_setting = settings.DEBUG
        settings.ADMIN_PORTAL_ENABLED = True
        settings.DEBUG = False
        try:
            response = TestClient(app).get("/admin/login")
        finally:
            settings.ADMIN_PORTAL_ENABLED = previous_portal_setting
            settings.DEBUG = previous_debug_setting

        self.assertEqual(response.status_code, 404)

    def test_admin_dependency_rejects_missing_authorization(self):
        with self.assertRaises(HTTPException) as raised:
            _require_platform_admin(authorization=None, db=self.session)

        self.assertEqual(raised.exception.status_code, 401)

    def test_platform_operations_endpoints_require_platform_admin(self):
        def override_get_db():
            yield self.session

        app.dependency_overrides[get_db] = override_get_db
        client = TestClient(app)
        for path in (
            "/api/v1/platform-admin/overview",
            "/api/v1/platform-admin/users",
            "/api/v1/platform-admin/labs",
            "/api/v1/platform-admin/reports",
            "/api/v1/platform-admin/activity",
            "/api/v1/platform-admin/analytics",
            "/api/v1/platform-admin/master-tests",
        ):
            with self.subTest(path=path):
                self.assertEqual(client.get(path).status_code, 401)

    def test_platform_admin_master_catalog_crud_import_preview_and_safe_delete(self):
        admin, headers = self.create_platform_admin()
        client = TestClient(app)
        first_test = {
            "loinc_code": "1234-5",
            "official_name": "Serum sodium",
            "department": "Clinical Biochemistry",
            "sample_type": "Serum (SST)",
            "default_tat": "4 Hrs",
            "default_price": "250.00",
            "parameters": [
                {
                    "name": "Sodium",
                    "unit": "mmol/L",
                    "reference_low": "135",
                    "reference_high": "145",
                    "value_type": "numeric",
                    "is_required": True,
                    "display_order": 0,
                }
            ],
        }
        created = client.post(
            "/api/v1/platform-admin/master-tests",
            headers=headers,
            json=first_test,
        )
        self.assertEqual(created.status_code, 201, created.text)
        created_payload = created.json()
        self.assertEqual(created_payload["parameters"][0]["name"], "Sodium")
        self.assertEqual(created_payload["used_by_labs"], 0)
        self.assertEqual(
            client.post(
                "/api/v1/platform-admin/master-tests",
                headers=headers,
                json=first_test,
            ).status_code,
            409,
        )

        updated_import_row = {
            **first_test,
            "official_name": "Serum sodium, updated",
            "default_price": "275.00",
        }
        new_import_row = {
            "loinc_code": "6789-0",
            "official_name": "Serum potassium",
            "department": "Clinical Biochemistry",
            "sample_type": "Serum (SST)",
            "default_tat": "4 Hrs",
            "default_price": "275.00",
        }
        import_payload = {"tests": [updated_import_row, new_import_row]}
        preview = client.post(
            "/api/v1/platform-admin/master-tests/import/preview",
            headers=headers,
            json=import_payload,
        )
        self.assertEqual(preview.status_code, 200, preview.text)
        self.assertEqual(
            {key: preview.json()[key] for key in ("add", "update", "invalid")},
            {"add": 1, "update": 1, "invalid": 0},
        )
        imported = client.post(
            "/api/v1/platform-admin/master-tests/import",
            headers=headers,
            json=import_payload,
        )
        self.assertEqual(imported.status_code, 200, imported.text)
        self.assertEqual(imported.json(), {"added": 1, "updated": 1})

        listed = client.get(
            "/api/v1/platform-admin/master-tests?q=updated",
            headers=headers,
        )
        self.assertEqual(listed.status_code, 200, listed.text)
        self.assertEqual(listed.json()["items"][0]["default_price"], "275.00")
        self.assertEqual(listed.json()["items"][0]["parameters"][0]["name"], "Sodium")

        mixed_import = {
            "tests": [
                {
                    "loinc_code": "2222-2",
                    "official_name": "Should not partially import",
                    "department": "Clinical Biochemistry",
                    "sample_type": "Serum (SST)",
                    "default_tat": "24 Hrs",
                    "default_price": "100.00",
                },
                {
                    "official_name": "Invalid catalog row",
                    "department": "Not a department",
                    "sample_type": "Serum (SST)",
                    "default_tat": "24 Hrs",
                    "default_price": "100.00",
                },
            ]
        }
        invalid_preview = client.post(
            "/api/v1/platform-admin/master-tests/import/preview",
            headers=headers,
            json=mixed_import,
        )
        self.assertEqual(invalid_preview.status_code, 200, invalid_preview.text)
        self.assertEqual(invalid_preview.json()["invalid"], 1)
        rejected_import = client.post(
            "/api/v1/platform-admin/master-tests/import",
            headers=headers,
            json=mixed_import,
        )
        self.assertEqual(rejected_import.status_code, 422, rejected_import.text)
        self.assertEqual(
            client.get(
                "/api/v1/platform-admin/master-tests?q=Should%20not%20partially%20import",
                headers=headers,
            ).json()["total"],
            0,
        )

        owner = User(
            email="catalog-owner@example.test",
            full_name="Catalog Owner",
            hashed_password="unused",
            is_active=True,
            is_verified=True,
            token_version=0,
        )
        self.session.add(owner)
        self.session.flush()
        lab = Lab(
            name="Catalog Laboratory",
            support_email="catalog@example.test",
            contact_phone="+15555550100",
            address={"city": "Austin"},
            owner_id=owner.id,
            is_active=True,
        )
        self.session.add(lab)
        self.session.flush()
        linked_lab_test = LabTest(
                lab_id=lab.id,
                master_test_id=uuid.UUID(created_payload["id"]),
                code="NA",
                name="Sodium",
                department=DepartmentEnum.CLINICAL_BIOCHEMISTRY,
                sample_type=SampleTypeEnum.SERUM_SST,
                price=Decimal("250.00"),
                tat="4 Hrs",
            )
        self.session.add(linked_lab_test)
        self.session.flush()
        sodium_parameter = self.session.query(MasterCatalogParameter).filter_by(
            master_test_id=uuid.UUID(created_payload["id"]),
            name="Sodium",
        ).one()
        self.session.add(
            LabTestParameterOverride(
                lab_test_id=linked_lab_test.id,
                master_parameter_id=sodium_parameter.id,
                is_active=True,
            )
        )
        self.session.commit()

        remove_parameter = client.put(
            f"/api/v1/platform-admin/master-tests/{created_payload['id']}",
            headers=headers,
            json={
                **first_test,
                "official_name": "Serum sodium, updated",
                "default_price": "275.00",
                "parameters": [],
                "pdf_result_fields": [],
            },
        )
        self.assertEqual(remove_parameter.status_code, 409, remove_parameter.text)

        blocked_delete = client.delete(
            f"/api/v1/platform-admin/master-tests/{created_payload['id']}",
            headers=headers,
        )
        self.assertEqual(blocked_delete.status_code, 409, blocked_delete.text)
        usage = client.get(
            "/api/v1/platform-admin/master-tests?q=updated",
            headers=headers,
        ).json()["items"][0]["used_by_labs"]
        self.assertEqual(usage, 1)
        potassium = client.get(
            "/api/v1/platform-admin/master-tests?q=potassium",
            headers=headers,
        ).json()["items"][0]
        deleted = client.delete(
            f"/api/v1/platform-admin/master-tests/{potassium['id']}",
            headers=headers,
        )
        self.assertEqual(deleted.status_code, 204, deleted.text)

    def test_platform_admin_analytics_separates_verified_revenue_and_pending_value(self):
        admin, headers = self.create_platform_admin()
        owner = User(
            email="analytics-owner@example.test",
            full_name="Analytics Owner",
            hashed_password="unused",
            is_active=True,
            is_verified=True,
            token_version=0,
        )
        self.session.add(owner)
        self.session.flush()
        lab = Lab(
            name="Analytics Laboratory",
            support_email="analytics@example.test",
            contact_phone="+15555550100",
            address={"city": "Austin"},
            owner_id=owner.id,
            is_active=True,
        )
        self.session.add(lab)
        self.session.flush()
        now = datetime.now(timezone.utc)
        paid = LabSubscription(
            lab_id=lab.id,
            plan_id=self.plan.id,
            requested_by_id=owner.id,
            status="active",
            payment_status="paid",
            billing_interval="monthly",
            list_price=Decimal("1200.00"),
            discount_amount=Decimal("0.00"),
            amount_due=Decimal("1200.00"),
            created_at=now - timedelta(days=5),
        )
        pending = LabSubscription(
            lab_id=lab.id,
            plan_id=self.plan.id,
            requested_by_id=owner.id,
            status="pending_payment",
            payment_status="pending",
            billing_interval="yearly",
            list_price=Decimal("300.00"),
            discount_amount=Decimal("0.00"),
            amount_due=Decimal("300.00"),
            created_at=now - timedelta(days=2),
        )
        cancelled_unpaid = LabSubscription(
            lab_id=lab.id,
            plan_id=self.plan.id,
            requested_by_id=owner.id,
            status="cancelled",
            payment_status="pending",
            billing_interval="monthly",
            list_price=Decimal("900.00"),
            discount_amount=Decimal("0.00"),
            amount_due=Decimal("900.00"),
            created_at=now - timedelta(days=3),
        )
        self.session.add_all([paid, pending, cancelled_unpaid])
        self.session.flush()
        self.session.add(
            PlatformBillingAudit(
                actor_id=admin.id,
                action="subscription_updated",
                target_type="subscription",
                target_id=paid.id,
                details={
                    "before": {"payment_status": "pending"},
                    "after": {"payment_status": "paid"},
                },
                created_at=now - timedelta(days=1),
            )
        )
        self.session.commit()

        response = TestClient(app).get(
            "/api/v1/platform-admin/analytics?period_days=30",
            headers=headers,
        )

        self.assertEqual(response.status_code, 200, response.text)
        payload = response.json()
        self.assertEqual(payload["period_days"], 30)
        self.assertEqual(len(payload["series"]), 30)
        self.assertEqual(payload["summary"]["new_subscriptions"], 3)
        self.assertEqual(payload["summary"]["paid_subscription_payments"], 1)
        self.assertEqual(payload["summary"]["revenue_collected"], 1200.0)
        self.assertEqual(payload["summary"]["pending_subscriptions"], 1)
        self.assertEqual(payload["summary"]["pending_revenue"], 300.0)
        self.assertEqual(payload["summary"]["active_paid_subscriptions"], 1)
        self.assertEqual(payload["summary"]["estimated_monthly_recurring_revenue"], 1200.0)
        payment_day = (now - timedelta(days=1)).date().isoformat()
        payment_bucket = next(row for row in payload["series"] if row["date"] == payment_day)
        self.assertEqual(payment_bucket["paid_payments"], 1)
        self.assertEqual(payment_bucket["revenue_collected"], 1200.0)
        self.assertEqual(
            TestClient(app).get(
                "/api/v1/platform-admin/analytics?period_days=31",
                headers=headers,
            ).status_code,
            422,
        )

    def test_platform_admin_overview_and_activity_exclude_patient_details(self):
        admin, headers = self.create_platform_admin()
        owner = User(
            email="lab-owner@example.test",
            full_name="Lab Owner",
            hashed_password="unused",
            is_active=True,
            is_verified=True,
            token_version=0,
        )
        self.session.add(owner)
        self.session.flush()
        lab = Lab(
            name="North Laboratory",
            support_email="support@example.test",
            contact_phone="+15555550100",
            address={"city": "Austin"},
            owner_id=owner.id,
            is_active=True,
        )
        self.session.add(lab)
        self.session.flush()
        intake = Intake(
            lab_id=lab.id,
            accession_number="ACC-PRIVATE-1",
            patient_name="Protected Patient Name",
            patient_phone="+15555550101",
            patient_age=32,
            patient_gender=GenderEnum.MALE,
            priority=PriorityEnum.ROUTINE,
            test_ids=[],
            tests=[],
        )
        self.session.add(intake)
        self.session.flush()
        report = LabReport(
            lab_id=lab.id,
            intake_id=intake.id,
            version_number=1,
            status="released",
            clinical_notes="Protected clinical note",
            created_by_id=admin.id,
            updated_by_id=admin.id,
        )
        self.session.add(report)
        self.session.flush()
        self.session.add_all(
            [
                ReportVersionEvent(
                    report_id=report.id,
                    actor_id=admin.id,
                    actor_name=admin.full_name,
                    action="released",
                ),
                SpecimenEvent(
                    lab_id=lab.id,
                    intake_id=intake.id,
                    actor_id=admin.id,
                    actor_name=admin.full_name,
                    action="sample_received",
                    from_status=IntakeStatusEnum.REGISTERED.value,
                    to_status=IntakeStatusEnum.SAMPLE_RECEIVED.value,
                    reason="Protected specimen note",
                ),
                LabAccessAuditLog(
                    lab_id=lab.id,
                    actor_user_id=admin.id,
                    target_user_id=owner.id,
                    action="member_invited",
                    details={"email": owner.email},
                ),
            ]
        )
        self.session.commit()
        client = TestClient(app)

        overview = client.get("/api/v1/platform-admin/overview", headers=headers)
        reports = client.get("/api/v1/platform-admin/reports", headers=headers)
        activity = client.get("/api/v1/platform-admin/activity", headers=headers)
        labs = client.get("/api/v1/platform-admin/labs?q=North", headers=headers)

        self.assertEqual(overview.status_code, 200, overview.text)
        self.assertEqual(overview.json()["users_total"], 2)
        self.assertEqual(overview.json()["labs_total"], 1)
        self.assertEqual(overview.json()["reports_total"], 1)
        self.assertEqual(reports.status_code, 200, reports.text)
        report_payload = reports.json()["items"][0]
        self.assertEqual(report_payload["status"], "released")
        self.assertNotIn("patient_name", report_payload)
        self.assertNotIn("clinical_notes", report_payload)
        self.assertNotIn("accession_number", report_payload)
        self.assertEqual(labs.json()["items"][0]["owner_email"], owner.email)

        activity_payload = activity.json()["items"]
        self.assertEqual(
            {entry["source"] for entry in activity_payload},
            {"lab_access", "report", "specimen"},
        )
        serialized_activity = str(activity_payload)
        self.assertNotIn("Protected Patient Name", serialized_activity)
        self.assertNotIn("Protected clinical note", serialized_activity)
        self.assertNotIn("Protected specimen note", serialized_activity)
        self.assertNotIn(owner.email, serialized_activity)

    def test_platform_admin_status_actions_revoke_user_sessions_and_audit_changes(self):
        admin, headers = self.create_platform_admin()
        target = User(
            email="target-user@example.test",
            full_name="Target User",
            hashed_password="unused",
            is_active=True,
            is_verified=True,
            token_version=0,
        )
        self.session.add(target)
        self.session.flush()
        lab = Lab(
            name="Target Laboratory",
            support_email="support@example.test",
            contact_phone="+15555550100",
            address={"city": "Austin"},
            owner_id=target.id,
            is_active=True,
        )
        self.session.add(lab)
        self.session.commit()
        client = TestClient(app)

        user_response = client.patch(
            f"/api/v1/platform-admin/users/{target.id}/status",
            headers=headers,
            json={"is_active": False},
        )
        self.assertEqual(user_response.status_code, 200, user_response.text)
        self.session.refresh(target)
        self.assertFalse(target.is_active)
        self.assertEqual(target.token_version, 1)

        lab_response = client.patch(
            f"/api/v1/platform-admin/labs/{lab.id}/status",
            headers=headers,
            json={"is_active": False},
        )
        self.assertEqual(lab_response.status_code, 200, lab_response.text)
        self.session.refresh(lab)
        self.assertFalse(lab.is_active)

        self_response = client.patch(
            f"/api/v1/platform-admin/users/{admin.id}/status",
            headers=headers,
            json={"is_active": False},
        )
        self.assertEqual(self_response.status_code, 409, self_response.text)
        audit_entry = self.session.query(PlatformBillingAudit).filter_by(
            target_id=target.id,
            action="user_status_updated",
        ).one()
        self.assertEqual(audit_entry.actor_id, admin.id)
        lab_audit = self.session.query(PlatformBillingAudit).filter_by(
            target_id=lab.id,
            action="lab_status_updated",
        ).one()
        self.assertEqual(lab_audit.actor_id, admin.id)

    def test_signed_superadmin_claim_is_insufficient_without_database_admin_role(self):
        user = User(
            email="ordinary-user@example.test",
            full_name="Ordinary user",
            hashed_password="unused",
            is_active=True,
            is_platform_admin=False,
            token_version=0,
        )
        self.session.add(user)
        self.session.commit()
        token = create_access_token(
            subject=user.id,
            email=user.email,
            mobile="",
            is_superadmin=True,
            token_version=user.token_version,
        )

        with self.assertRaises(HTTPException) as raised:
            _require_platform_admin(authorization=f"Bearer {token}", db=self.session)

        self.assertEqual(raised.exception.status_code, 401)


if __name__ == "__main__":
    unittest.main()
