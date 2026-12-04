import pytest
from rest_framework.test import APIClient

from apps.identity.models import User
from apps.inventory.recalls.models import RegulatoryAlert, RegulatoryTenantImpact
from apps.platform.overview_work import QUEUES

pytestmark = pytest.mark.django_db


@pytest.fixture
def overview_owner():
    return User.objects.create_user(username="overview-owner", is_platform_admin=True)


def test_recall_overview_and_drilldown_count_the_same_tenant_work(tenant_a, tenant_b, overview_owner, cashier_user):
    alert = RegulatoryAlert.objects.create(alert_reference="PPB-SEARCH", title="Scoped assessment", severity="HIGH")
    completed = RegulatoryAlert.objects.create(alert_reference="PPB-COMPLETE", title="Closed assessment", severity="HIGH")
    RegulatoryTenantImpact.all_objects.create(tenant=tenant_a, alert=alert)
    RegulatoryTenantImpact.all_objects.create(tenant=tenant_b, alert=alert)
    RegulatoryTenantImpact.all_objects.create(tenant=tenant_a, alert=completed, state="NOT_AFFECTED")
    client = APIClient()
    client.force_login(overview_owner)

    headers = {"HTTP_X_TENANT_ID": str(tenant_a.pk)}
    overview = client.get("/api/hq/overview/", **headers)
    assert overview.status_code == 200
    assert overview["Cache-Control"] == "private, no-store"
    signal = next(item for item in overview.json()["attention_items"] if item["key"] == "recalls")
    assert signal["value"] == 1
    scoped = client.get("/api/hq/overview/queues/recalls/", {"search": "ppb search"}, **headers)
    assert scoped.status_code == 200
    assert scoped["Cache-Control"] == "private, no-store"
    assert scoped.json()["count"] == signal["value"]
    assert {row["tenant_id"] for row in scoped.json()["results"]} == {str(tenant_a.pk)}
    assert scoped.json()["results"][0]["reference"] == "PPB-SEARCH"

    assert client.get("/api/hq/overview/queues/recalls/").json()["count"] == 2
    client.force_login(cashier_user)
    assert client.get("/api/hq/overview/queues/recalls/").status_code == 403
    assert not any(item.get("key") == "recalls" for item in client.get("/api/hq/overview/").json()["attention_items"])
    assert client.get("/api/hq/overview/queues/recalls/", HTTP_X_TENANT_ID=str(tenant_b.pk)).status_code == 403


def test_empty_work_queues_are_searchable_and_read_only(overview_owner):
    client = APIClient()
    client.force_login(overview_owner)
    for key in QUEUES:
        path = f"/api/hq/overview/queues/{key}/"
        assert client.get(path, {"page": "bad"}).json() == {"count": 0, "page": 1, "results": []}
        assert client.post(path, {}).status_code == 405
    assert client.get("/api/hq/overview/queues/missing/").status_code == 404


def test_work_queue_searches_beyond_the_first_page(tenant_a, overview_owner):
    for number in range(12):
        alert = RegulatoryAlert.objects.create(
            alert_reference=f"PPB-CASE-{number:02}", title="Named case" if number == 0 else "Synthetic case", severity="HIGH",
        )
        RegulatoryTenantImpact.all_objects.create(tenant=tenant_a, alert=alert)
    client = APIClient()
    client.force_login(overview_owner)
    endpoint = "/api/hq/overview/queues/recalls/"
    first = client.get(endpoint).json()
    last = client.get(endpoint, {"page": 2}).json()
    assert first["count"] == last["count"] == 12
    assert len(first["results"]) == 8
    assert len(last["results"]) == 4
    assert {row["id"] for row in first["results"]}.isdisjoint(row["id"] for row in last["results"])
    result = client.get(endpoint, {"search": "Named pending"}).json()
    assert result["count"] == 1
    assert result["results"][0]["reference"] == "PPB-CASE-00"
