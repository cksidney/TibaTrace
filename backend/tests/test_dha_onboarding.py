# ruff: noqa: F811 -- imported shared pytest fixture is injected by name.
import json
from unittest.mock import patch

import pytest
from tests.authority_helpers import grant_capabilities
from tests.test_dha_integration import BASE, world  # noqa: F401
from tests.test_dha_transport import Response, transport

from apps.identity.models import User
from apps.integrations.dha_client import DhaClient
from apps.integrations.dha_models import DhaExchange

pytestmark = pytest.mark.django_db
MIDDLEWARE = "https://ilm-dev.dha.go.ke/uat-middleware/api/v1"
FACADE = "https://ilm-dev.dha.go.ke/adapter/facade/hie/api/v1/terminology-service"


def prepare_catalogue(world, monkeypatch):
    connection = world["connection"]
    connection.configuration["product_catalogue_base_url"] = FACADE
    connection.save(update_fields=["configuration"])
    monkeypatch.setenv("TIBATRACE_DHA_PRODUCT_BASES", json.dumps({"SANDBOX": [FACADE]}))
    return f"{BASE}{connection.pk}/product-catalogue/"


def test_product_lookup_uses_published_facade_and_replays_the_same_exchange(world, monkeypatch):
    url = prepare_catalogue(world, monkeypatch)
    result = {"IsSuccess": True, "Data": {"items": [{"scanCode": "00012345678905", "packageCode": "TEST-PACK"}]}}
    calls = transport(monkeypatch, [
        Response({"access_token": "sandbox-token", "token_type": "Bearer", "expires_in": 300}),
        Response(result),
    ])
    payload = {"kind": "catalog", "filters": {"scan_code": "00012345678905"}, "idempotency_key": "catalogue-replay-001"}
    first = world["client"].post(url, payload, format="json")
    second = world["client"].post(url, payload, format="json")
    assert first.status_code == second.status_code == 200
    assert first.json()["state"] == "CONFIRMED"
    assert second.json()["id"] == first.json()["id"]
    assert first.json()["response"] == result
    assert [(method, url) for method, url, _ in calls] == [
        ("POST", f"{MIDDLEWARE}/tenants/token"), ("GET", f"{FACADE}/catalog"),
    ]
    assert calls[1][2]["params"] == {"scan_code": "00012345678905", "page": 1, "limit": 20}
    assert calls[1][2]["headers"]["Authorization"] == "Bearer sandbox-token"
    assert "TEST-PACK" not in DhaExchange.all_objects.get(pk=first.json()["id"]).protected_response


@pytest.mark.parametrize(("kind", "field"), [
    ("generic-concept", "atc_code"), ("product", "ppb_registration_code"), ("package", "package_code"),
    ("unit", "ucum_code"), ("form", "form_code"), ("route", "route_code"),
])
def test_published_product_lookup_types(world, monkeypatch, kind, field):
    url = prepare_catalogue(world, monkeypatch)
    query = {"kind": kind, "filters": {field: "TEST-1"}, "idempotency_key": "catalogue-query-001"}
    with patch.object(DhaClient, "call", return_value=({"IsSuccess": True, "Data": []}, 200)) as call:
        response = world["client"].post(url, query, format="json")
    assert response.json()["state"] == "CONFIRMED"
    _, path, params = call.call_args.args
    assert path == f"/{kind}" and params[field] == "TEST-1"


def test_product_lookup_rejects_unknown_filters_unapproved_facade_and_provider_errors(world, monkeypatch):
    url = prepare_catalogue(world, monkeypatch)
    payload = {"kind": "product", "filters": {"etcd_product_id": "TEST-1"}, "idempotency_key": "catalogue-query-002"}
    with patch.object(DhaClient, "call", return_value=({"IsSuccess": False, "Errors": ["internal details"]}, 200)) as call:
        for filters in ({}, {"page": 1}, {"search": "TEST", "limit": 200}, {"search": "TEST", "url": "/patients"}):
            assert world["client"].post(url, {**payload, "filters": filters}, format="json").status_code == 400
        response = world["client"].post(url, payload, format="json")
        assert response.json()["state"] == "FAILED"
        assert response.json()["error_code"] == "CATALOGUE_LOOKUP_REJECTED"
        assert b"internal details" not in response.content
        monkeypatch.setenv("TIBATRACE_DHA_PRODUCT_BASES", json.dumps({"SANDBOX": [FACADE], "PRODUCTION": [FACADE]}))
        assert world["client"].post(url, {**payload, "idempotency_key": "new-catalogue-query-002"}, format="json").status_code == 400
        assert call.call_count == 1


def test_first_uat_requires_a_validated_revision_and_a_server_authorised_sandbox(world, monkeypatch):
    connection = world["connection"]
    connection.state = "DISABLED"
    connection.save(update_fields=["state"])
    base = f"{BASE}{connection.pk}/"
    data = {"revision": 1, "authorization_reference": "isolated-pharmacy-test-reference"}
    monkeypatch.delenv("TIBATRACE_DHA_UAT_BRANCHES", raising=False)
    assert world["client"].post(f"{base}start-sandbox-uat/", data, format="json").status_code == 403
    monkeypatch.setenv("TIBATRACE_DHA_UAT_BRANCHES", json.dumps([str(connection.branch_id)]))
    assert world["client"].post(f"{base}start-sandbox-uat/", {**data, "revision": 2}, format="json").status_code == 400
    owner = world["actor"]
    operator = User.objects.create_user(username="dha-tenant-only", tenant=connection.tenant)
    grant_capabilities(operator, "dha.configure")
    world["client"].force_authenticate(operator)
    assert world["client"].post(f"{base}start-sandbox-uat/", data, format="json").status_code == 403
    world["client"].force_authenticate(owner)
    assert world["client"].post(f"{base}start-sandbox-uat/", data, format="json").status_code == 200
    assert world["client"].post(f"{base}start-sandbox-uat/", data, format="json").status_code == 200
    report = world["client"].get(f"{base}onboarding/")
    assert report.json()["sandbox_uat"]["test_mode"] is True
    assert not report.json()["approval_references_recorded"]["sandbox_uat"]
    assert data["authorization_reference"].encode() not in report.content
    assert b"client_secret_ref" not in report.content

    monkeypatch.setenv("TIBATRACE_DHA_UAT_BRANCHES", "[]")
    command = {"operation": "security_labels", "idempotency_key": "after-uat-revoked"}
    with patch.object(DhaClient, "call") as call:
        assert world["client"].post(f"{base}commands/", command, format="json").status_code == 400
    call.assert_not_called()


def test_sandbox_start_cannot_open_production(world, monkeypatch):
    connection = world["connection"]
    connection.environment = "PRODUCTION"
    connection.state = "DISABLED"
    connection.save(update_fields=["environment", "state"])
    monkeypatch.setenv("TIBATRACE_DHA_UAT_BRANCHES", json.dumps([str(connection.branch_id)]))
    base = f"{BASE}{connection.pk}/"
    data = {"revision": connection.revision, "authorization_reference": "isolated-test-reference"}
    assert world["client"].post(f"{base}start-sandbox-uat/", data, format="json").status_code == 403
    sandbox_evidence = {key: "only-sandbox-signoff" for key in ("sandbox_uat", "system_dpia", "security_review", "facility_approval")}
    assert world["client"].post(f"{base}activate/", {"evidence": sandbox_evidence}, format="json").status_code == 400
    connection.refresh_from_db()
    assert connection.state == "DISABLED"
