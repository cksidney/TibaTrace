from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest
from rest_framework.test import APIClient
from tests.test_pos_retail_transactions import world  # noqa: F401

from apps.audit.models import AuditEvent
from apps.identity.models import User
from apps.inventory.models import InventoryBalance, InventoryBatch, InventoryBatchCost
from apps.inventory.recalls.models import RegulatoryAlert, RegulatoryTenantImpact
from apps.notifications.models import IntegrationNotification
from apps.platform.executive_dashboard import METRICS
from apps.pos_transactions.models import PosTransaction, RetailCashReceipt
from apps.prescription.payment_models import PaymentIntent, PaymentReversal, PaymentSettlement, PaymentTender
from apps.tenancy.models import Tenant

pytestmark = pytest.mark.django_db
URL = "/api/hq/executive/"


@pytest.fixture
def owner_client():
    actor = User.objects.create_user(username="executive-owner", is_platform_admin=True)
    client = APIClient()
    client.force_login(actor)
    return client


def stats(response):
    assert response.status_code == 200, response.data
    return {entry["key"]: entry for entry in response.json()["metrics"]}


def test_executive_dashboard_denies_tenant_roles_and_matches_every_drilldown(owner_client, cashier_user):
    client = APIClient()
    client.force_login(cashier_user)
    assert client.get(URL).status_code == 403
    assert client.get(URL + "pending_rx/").status_code == 403
    assert owner_client.get(URL, {"date": "tomorrow"}).status_code == 400
    assert owner_client.get(URL + "unknown/").status_code == 404
    overview = owner_client.get(URL)
    assert overview["Cache-Control"] == "private, no-store"
    widgets = stats(overview)
    assert set(widgets) == set(METRICS) and len(widgets) == 18
    for key, widget in widgets.items():
        page = owner_client.get(URL + key + "/", {"page": "invalid"})
        assert page.status_code == 200, key
        assert page["Cache-Control"] == "private, no-store"
        data = page.json()
        assert data["count"] == widget["count"] and data["page"] == 1, key
        assert len(data["results"]) == min(widget["count"], 8), key


def test_recall_scope_excludes_demo_and_distinguishes_notices_from_tenant_follow_up(owner_client, tenant_a, tenant_b):
    demo = Tenant.objects.create(name="Training only", slug="only-training", is_demo=True)
    alert = RegulatoryAlert.objects.create(alert_reference="PPB-EXEC", title="Synthetic scoped notice", severity="HIGH", status="ACTIVE")
    RegulatoryAlert.objects.create(alert_reference="PPB-DRAFT", title="Synthetic draft", severity="HIGH")
    for tenant in (tenant_a, tenant_b, demo):
        RegulatoryTenantImpact.all_objects.create(alert=alert, tenant=tenant)
    for number in range(11):
        extra = RegulatoryAlert.objects.create(alert_reference=f"PPB-FOLLOWUP-{number}", title="Second pharmacy queue", severity="LOW", status="ACTIVE")
        RegulatoryTenantImpact.all_objects.create(alert=extra, tenant=tenant_b)
    headers = {"HTTP_X_TENANT_ID": str(tenant_a.pk)}
    assert stats(owner_client.get(URL))["regulatory_actions"]["count"] == 13
    assert stats(owner_client.get(URL, **headers))["recalls"]["count"] == 1
    assert stats(owner_client.get(URL, **headers))["regulatory_actions"]["count"] == 1
    assert stats(owner_client.get(URL, HTTP_X_TENANT_ID=str(demo.pk)))["regulatory_actions"]["count"] == 1
    data = owner_client.get(URL + "regulatory_actions/", {"search": "PPB followup", "page": 2}).json()
    assert data["count"] == 11 and data["page"] == 2 and len(data["results"]) == 3
    assert {row["tenant_id"] for row in data["results"]} == {str(tenant_b.pk)}


def test_notification_acknowledgement_is_scoped_idempotent_and_audited(owner_client, tenant_a, tenant_b):
    notice = IntegrationNotification.all_objects.create(
        tenant=tenant_a, title="Synthetic operational notice", summary="Review the inventory hold.",
        category="REGULATORY_RECALL_ACTIVATED", severity="HIGH",
    )
    path = URL + f"notifications/{notice.pk}/acknowledge/"
    headers = {"HTTP_X_TENANT_ID": str(tenant_a.pk)}
    assert owner_client.post(path, HTTP_X_TENANT_ID=str(tenant_b.pk)).status_code == 404
    details = owner_client.get(URL + "platform_notifs/", **headers).json()
    assert details["results"][0]["message"] == notice.summary
    first = owner_client.post(path, **headers)
    second = owner_client.post(path, **headers)
    assert first.status_code == second.status_code == 200
    assert first.json() == second.json()
    notice.refresh_from_db()
    assert notice.is_acknowledged and notice.is_read
    assert owner_client.get(URL + "platform_notifs/", **headers).json()["count"] == 0
    assert AuditEvent.all_objects.filter(tenant=tenant_a, action="INTEGRATION_NOTIFICATION_ACKNOWLEDGED", object_id=str(notice.pk)).count() == 1


def test_on_hand_valuation_counts_unvalued_and_excludes_depleted_stock(owner_client, world):  # noqa: F811
    tenant = world["tenant"]
    sku = world["sku"]
    batch = InventoryBatch.all_objects.get(tenant=tenant)
    InventoryBatchCost.all_objects.create(tenant=tenant, batch=batch, unit_cost=Decimal("12.3456"), currency="USD", evidence="Synthetic")
    for number, quantity in enumerate((3, 0)):
        unknown = InventoryBatch.all_objects.create(
            tenant=tenant, sku=sku, manufactured_product=batch.manufactured_product,
            manufacturer_batch_number=f"TEST-UNVALUED-{number}", expiry_date=batch.expiry_date - timedelta(days=90),
        )
        InventoryBalance.all_objects.create(tenant=tenant, branch=world["branch"], location=world["store"], sku=sku,
                                            inventory_batch=unknown, quality_status="RELEASED", on_hand=quantity, available=quantity)
    headers = {"HTTP_X_TENANT_ID": str(tenant.pk)}
    rows = stats(owner_client.get(URL, **headers))
    assert rows["expiring_meds"]["count"] == 1
    value = rows["stock_value"]
    assert value["count"] == 2 and value["unvalued"] == 1
    assert value["amounts"][0]["currency"] == "USD" and Decimal(value["amounts"][0]["amount"]) == Decimal("98.7648")
    assert owner_client.get(URL + "stock_value/", **headers).json()["count"] == 2


def test_collections_use_local_day_and_count_canonical_settlements_once(owner_client, world):  # noqa: F811
    tenant, actor = world["tenant"], world["operator"]
    base = {key: world[key] for key in ("branch", "store", "register", "business_day", "operator_shift", "operator")}
    settled_at = datetime(2025, 12, 3, 21, tzinfo=timezone.utc)
    transaction = PosTransaction.all_objects.create(tenant=tenant, register_session=world["session"], device_id="POS-RETAIL-01", **base)
    previous = PosTransaction.all_objects.create(tenant=tenant, register_session=world["session"], device_id="POS-RETAIL-01", **base)
    for receipt_tx, timestamp, amount in ((transaction, settled_at, 100), (previous, settled_at - timedelta(seconds=1), 900)):
        RetailCashReceipt.all_objects.create(tenant=tenant, transaction=receipt_tx, amount=amount, cash_received=amount,
            change_due=0, created_by=actor, settled_at=timestamp, idempotency_key=str(receipt_tx.pk),
            lines_snapshot=[{"quantity": 1}], totals_snapshot={"amount": amount})
    intent = PaymentIntent.all_objects.create(tenant=tenant, retail_transaction=transaction, branch=world["branch"],
        amount_due=100, currency="KES", idempotency_key="executive-payment")
    PaymentIntent.all_objects.create(tenant=tenant, retail_transaction=previous, branch=world["branch"],
        amount_due=900, currency="KES", idempotency_key="executive-older-intent-without-settlement")
    tender = PaymentTender.all_objects.create(tenant=tenant, payment_intent=intent, tender_type="CASH", allocated_amount=100,
        idempotency_key="executive-tender")
    settlement = PaymentSettlement.all_objects.create(tenant=tenant, payment_tender=tender, amount=100,
        currency="KES", source="CASH", settled_at=settled_at, idempotency_key="executive-settlement")
    PaymentReversal.all_objects.create(tenant=tenant, settlement=settlement, status="COMPLETED", amount=15,
        requested_by=actor, idempotency_key="executive-reversal", completed_at=settled_at, reason="Synthetic reversal")
    headers = {"HTTP_X_TENANT_ID": str(tenant.pk)}
    new_day = stats(owner_client.get(URL, {"date": "2025-12-04"}, **headers))["revenue"]
    assert new_day["count"] == 2 and Decimal(new_day["amounts"][0]["amount"]) == 85
    prior_day = stats(owner_client.get(URL, {"date": "2025-12-03"}, **headers))["revenue"]
    assert prior_day["count"] == 1 and Decimal(prior_day["amounts"][0]["amount"]) == 900
    records = owner_client.get(URL + "revenue/", {"date": "2025-12-04"}, **headers).json()
    assert records["count"] == 1 and Decimal(records["results"][0]["gross"]) == 100
