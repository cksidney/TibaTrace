# ruff: noqa: F811
import csv
import io
from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.utils import timezone
from tests.test_pos_retail_transactions import world  # noqa: F401

from apps.inventory.models import InventoryBalance, InventoryLedgerEntry, InventoryLocation
from apps.medicines.government_catalogue import SOURCE_NAME
from apps.medicines.models import CommercialSKU, Medicine, TenantCatalogueProduct
from apps.medicines.national_matching import candidate_cache_key
from apps.medicines.onboarding_models import LegacyCatalogueImport, LegacyCatalogueItem
from apps.medicines.opening_file import opening_file_csv
from apps.medicines.tasks import match_tenant_national_catalogue
from apps.pricing.models import PriceBookVersion
from apps.pricing.versioning import PriceBookVersionService
from apps.tenancy.models import Tenant
from apps.workflows.models import DomainEvent

URL = "/api/medicines/initial-setup/opening-file/"


def test_background_reconciles_reviewed_identifiers_and_suggests_name_matches(client, world):
    tenant, operator = (world[key] for key in ("tenant", "operator"))
    other = Tenant.objects.create(slug="background-matching-other", name="Other tenant")
    batch = LegacyCatalogueImport.all_objects.create(tenant=tenant, code="MATCH", source_date=timezone.localdate(), imported_by=operator)
    foreign_batch = LegacyCatalogueImport.all_objects.create(tenant=other, code="MATCH", source_date=timezone.localdate(), imported_by=operator)

    def item(code, name, review, source_batch=batch):
        return LegacyCatalogueItem.all_objects.create(
            tenant_id=source_batch.tenant_id, import_batch=source_batch, source_key=code, source_row=2,
            legacy_code=code, proposed_sku_code=code, source_name=name, source_cost=0, source_price=0,
            source_quantity=0, review=review, reviewed_by=operator if review else None,
        )

    reviewed = item("REVIEWED", "New reference", {"item_kind": "MEDICINE", "ppb_registration_number": "ppb-fresh"})
    candidate = item("CANDIDATE", "Meloxicam 7.5mg tabs 30s", {})
    missing_dose = item("NO-DOSE", "Meloxicam tabs", {})
    foreign = item("FOREIGN", candidate.source_name, {}, foreign_batch)
    for code, dosage, form, registration in (
        ("NAT-NEW", "1 mg", "Tablet", "PPB-FRESH"),
        ("NAT-75", "7.5 mg", "Tablet", "REG-75"),
        ("NAT-15", "15 mg", "Tablet", "REG-15"),
        ("NAT-CAP", "7.5 mg", "Capsule", "REG-CAP"),
        ("NAT-XR", "7.5 mg", "Tablet, Extended Release", "REG-XR"),
    ):
        Medicine.all_objects.create(is_global=True, source=SOURCE_NAME, source_version="fixture", code=code,
                                    brand_name="Meloxicam", generic_name="Meloxicam", strength=dosage,
                                    dosage_form=form, licence_identifier=registration, status=Medicine.STATUS_INACTIVE)

    assert match_tenant_national_catalogue(str(tenant.pk)) == {"linked": 1, "suggested": 1}
    reviewed.refresh_from_db()
    assert reviewed.review["master_catalogue_code"] == "NAT-NEW"
    assert TenantCatalogueProduct.all_objects.get(tenant=tenant).master_medicine.code == "NAT-NEW"
    assert reviewed.completion == {}
    assert match_tenant_national_catalogue(str(tenant.pk))["linked"] == 0
    assert DomainEvent.all_objects.filter(tenant=tenant, event_type="LegacyCatalogueNationalReferenceReconciled").count() == 1
    assert not cache.get(candidate_cache_key(missing_dose)) and not cache.get(candidate_cache_key(foreign))
    client.force_login(operator)
    response = client.get("/api/medicines/initial-setup/", {"q": candidate.legacy_code})
    row, = response.json()["results"]
    assert row["updated_at"] == candidate.updated_at.isoformat() and not row["review"]
    assert [entry["code"] for entry in row["national_candidates"]] == ["NAT-75"]
    assert not InventoryLedgerEntry.all_objects.filter(tenant=tenant).exists()

    Medicine.all_objects.create(is_global=True, code="NAT-SHARED", generic_name="Other registered product",
                                source=SOURCE_NAME, source_version="fixture", licence_identifier="PPB-FRESH")
    assert match_tenant_national_catalogue(str(tenant.pk))["linked"] == 0
    reviewed.refresh_from_db()
    assert not reviewed.review["master_catalogue_code"]
    assert "shares this PPB" in reviewed.review["national_match_issue"]
    assert not TenantCatalogueProduct.all_objects.filter(tenant=tenant, master_medicine__code="NAT-SHARED").exists()


def test_starter_opening_template_leaves_branch_observations_blank(client, world):
    client.force_login(world["operator"])
    response = client.get(f"{URL}template/", {"source": "starter"})
    assert response.status_code == 200
    assert response["Content-Disposition"] == 'attachment; filename="tibatrace-starter-opening-stock.csv"'
    rows = list(csv.DictReader(io.StringIO(response.content.decode("utf-8-sig"))))
    assert len(rows) == 13162
    assert len({row["item_code"] for row in rows}) == len(rows)
    fields = ("acquisition_cost", "selling_price", "counted_on", "counted_quantity", "batch_number", "expiry_date",
              "tax_category", "national_medicine_code", "ppb_registration_number", "governed_sku_code")
    assert all(row["item_name"] and all(not row[field] for field in fields) for row in rows)


def test_opening_export_preserves_fractional_counts_without_padding():
    from types import SimpleNamespace

    today = timezone.localdate().isoformat()
    expiry = (timezone.localdate() + timedelta(days=30)).isoformat()
    item = SimpleNamespace(legacy_code="RX", display_name="Example", updated_at=timezone.now(), review={
        "counted_on": today,
        "batches": [{"batch_number": "FIRST", "expiry_date": expiry, "quantity": "50.0000"},
                    {"batch_number": "SECOND", "expiry_date": expiry, "quantity": "0.1250"}],
    })
    rows = list(csv.DictReader(io.StringIO(opening_file_csv([item]).lstrip("\ufeff"))))
    assert [row["counted_quantity"] for row in rows] == ["50", "0.125"]
    item.review = {"counted_on": today, "counted_quantity": "0.0000"}
    row, = csv.DictReader(io.StringIO(opening_file_csv([item]).lstrip("\ufeff")))
    assert row["counted_quantity"] == "0"


def test_exact_registration_links_pending_medicine_without_activating_stock(client, world):
    tenant, operator, branch = (world[key] for key in ("tenant", "operator", "branch"))
    quarantine = InventoryLocation.all_objects.create(
        tenant=tenant, branch=branch, location_code="NAT-Q", name="Opening quarantine",
        location_type="QUARANTINE", quarantine_capability=True,
    )
    exact, shared, _ = [Medicine.all_objects.create(
        is_global=True, code=code, generic_name="Meloxicam", licence_identifier=registration,
        source=SOURCE_NAME, source_version="fixture", status=Medicine.STATUS_INACTIVE,
    ) for code, registration in (("ET1", "PPB-A"), ("ET2", "PPB-B"), ("ET3", "PPB-B"))]
    client.force_login(operator)
    payload = {
        "branch_id": str(branch.pk), "quarantine_location_id": str(quarantine.pk),
        "source_filename": "national-opening.csv", "reason": "Checked actual packaging",
        "rows": [
            {"item_code": "RX-ONE", "item_name": "Meloxicam", "item_kind": "MEDICINE", "ppb_registration_number": "ppb-a"},
            {"item_code": "RX-TWO", "item_name": "Meloxicam", "item_kind": "MEDICINE", "ppb_registration_number": "PPB-B"},
            {"item_code": "RX-THREE", "item_name": "Meloxicam", "item_kind": "MEDICINE"},
            {"item_code": "RX-FOUR", "item_name": "Meloxicam", "item_kind": "MEDICINE",
             "national_medicine_code": shared.code, "ppb_registration_number": "PPB-A"},
        ],
    }
    preview = client.post(URL, payload, content_type="application/json").json()
    assert preview["staged"] == 0 and preview["pending"] == 4
    assert preview["items"][0]["national_medicine_code"] == exact.code
    assert any("shares this PPB" in issue for issue in preview["items"][1]["issues"])
    assert "national_medicine_code" not in preview["items"][2]
    assert any("do not match" in issue for issue in preview["items"][3]["issues"])
    assert not TenantCatalogueProduct.all_objects.filter(tenant=tenant).exists()

    response = client.post(URL, {**payload, "preview_token": preview["preview_token"]}, content_type="application/json")
    assert response.status_code == 200, response.json()
    first = LegacyCatalogueItem.all_objects.get(tenant=tenant, legacy_code="RX-ONE")
    assert first.review["national_match_method"] == "PPB_REGISTRATION"
    second = LegacyCatalogueItem.all_objects.get(tenant=tenant, legacy_code="RX-TWO")
    review = {"item_kind": "MEDICINE", "master_catalogue_code": shared.code, "ppb_registration_number": "PPB-B"}
    response = client.post(f"/api/medicines/initial-setup/{second.pk}/review/", {
        "expected_updated_at": second.updated_at.isoformat(), "review": review,
    }, content_type="application/json")
    assert response.status_code == 200 and not response.json()["review"].get("national_match_issue")
    assert set(TenantCatalogueProduct.all_objects.filter(tenant=tenant).values_list("master_medicine__code", flat=True)) == {exact.code, shared.code}
    assert not InventoryLedgerEntry.all_objects.filter(location=quarantine).exists()
    assert not CommercialSKU.all_objects.filter(tenant=tenant, sku_code__startswith="RX-").exists()


def test_manager_can_rename_pending_item_without_changing_source_or_count(client, world):
    tenant, operator, branch = (world[key] for key in ("tenant", "operator", "branch"))
    source = LegacyCatalogueImport.all_objects.create(
        tenant=tenant, code="RENAME-SOURCE", source_date=timezone.localdate(), imported_by=operator,
    )
    item = LegacyCatalogueItem.all_objects.create(
        tenant=tenant, import_batch=source, source_key="RX-66", source_row=2, legacy_code="RX-66",
        proposed_sku_code="RX-66", source_name="Meloxicam tabs", source_uom="tablet",
        source_cost=2, source_price=3, source_quantity=42,
    )
    client.force_login(operator)
    root = "/api/medicines/initial-setup/"
    rename = f"{root}{item.pk}/display-name/"
    previous = item.updated_at.isoformat()
    same = client.post(rename, {"display_name": "Meloxicam tabs", "expected_updated_at": previous},
                       content_type="application/json")
    assert same.status_code == 200
    assert same.json()["updated_at"] == previous
    response = client.post(rename, {"display_name": "  Meloxicam 7.5 mg tablets ", "expected_updated_at": previous},
                           content_type="application/json")
    assert response.status_code == 200, response.json()
    body = response.json()
    assert body["display_name"] == "Meloxicam 7.5 mg tablets"
    assert body["source_name"] == "Meloxicam tabs"
    assert body["legacy_code"] == "RX-66" and body["status"] == "AWAITING_MANAGER"
    result = client.get(root, {"q": "7.5 mg"}).json()
    assert [row["id"] for row in result["results"]] == [str(item.pk)]
    assert client.get(root, {"q": "Meloxicam tabs"}).json()["count"] == 1
    event = DomainEvent.all_objects.get(tenant=tenant, aggregate_id=str(item.pk),
                                        event_type="LegacyCatalogueDisplayNameChanged")
    assert event.payload == {"actor_id": str(operator.pk), "before": "Meloxicam tabs",
                             "after": "Meloxicam 7.5 mg tablets"}
    assert client.post(rename, {"display_name": "Stale name", "expected_updated_at": previous},
                       content_type="application/json").status_code == 409
    item.refresh_from_db()
    assert item.reviewed_by_id is None and item.source_quantity == 42 and not item.completion
    review = client.post(f"{root}{item.pk}/review/", {
        "expected_updated_at": body["updated_at"], "review": {"sales_unit": "tablet", "counted_quantity": "3"},
    }, content_type="application/json")
    assert review.status_code == 200
    assert review.json()["display_name"] == body["display_name"]
    exported = client.get(f"{URL}template/", {"prefill": "true"}).content.decode("utf-8-sig")
    assert "Meloxicam 7.5 mg tablets" in exported
    quarantine = InventoryLocation.all_objects.create(
        tenant=tenant, branch=branch, location_code="RENAME-Q", name="Opening quarantine",
        location_type="QUARANTINE", quarantine_capability=True,
    )
    for name in ("Meloxicam tabs", body["display_name"]):
        upload = client.post(URL, {
            "branch_id": str(branch.pk), "quarantine_location_id": str(quarantine.pk),
            "source_filename": "pending.csv", "reason": "Check the matched setup row",
            "rows": [{"item_code": "RX-66", "item_name": name}],
        }, content_type="application/json")
        assert upload.status_code == 200 and upload.json()["pending"] == 1
    restored = client.post(rename, {"display_name": "", "expected_updated_at": review.json()["updated_at"]},
                           content_type="application/json")
    assert restored.status_code == 200 and restored.json()["display_name"] == item.source_name
    assert restored.json()["review"]["counted_quantity"] == "3.0000"


def test_verified_opening_file_releases_ready_rows_while_other_items_remain_pending(client, world):
    tenant, operator, branch = (world[key] for key in ("tenant", "operator", "branch"))
    reviewer = get_user_model().objects.create_user(username="opening-file-reviewer", tenant=tenant, is_superuser=True)
    quarantine = InventoryLocation.all_objects.create(
        tenant=tenant, branch=branch, location_code="FILE-Q", name="Opening quarantine",
        location_type="QUARANTINE", quarantine_capability=True,
    )
    Medicine.all_objects.create(
        is_global=True, code="NAT-FO", generic_name="Verified example", source="test", source_version="fixture",
    )
    old_batch = LegacyCatalogueImport.all_objects.create(
        tenant=tenant, code="OLDER-LIST", source_date=timezone.localdate(), imported_by=operator,
    )
    old_item = LegacyCatalogueItem.all_objects.create(
        tenant=tenant, import_batch=old_batch, source_key="RX-1", source_row=2, legacy_code="RX-1",
        proposed_sku_code="RX-1", source_name="Verified medicine", source_uom="pack",
        source_cost=1, source_price=2, source_quantity=999,
    )
    today = timezone.localdate()
    common = {
        "item_kind": "SUPPLY", "sales_unit": "piece", "pack_description": "Sold each",
        "acquisition_cost": "5", "selling_price": "12", "tax_category": "STANDARD",
        "tax_inclusive": "false", "storage_requirement": "AMBIENT", "counted_on": today.isoformat(),
    }
    medicine = {
        **common, "item_code": "RX-1", "item_name": "Verified medicine",
        "item_kind": "MEDICINE", "sales_unit": "pack", "pack_description": "Retail pack",
        "national_medicine_code": "NAT-FO", "governed_sku_code": world["sku"].sku_code,
        "expiry_date": (today + timedelta(days=365)).isoformat(),
        "expected_updated_at": old_item.updated_at.isoformat(),
    }
    payload = {
        "branch_id": str(branch.pk), "quarantine_location_id": str(quarantine.pk),
        "source_filename": "verified-opening.csv", "reason": "Checked against counted stock and the original packs",
        "rows": [
            {**common, "item_code": "SUP-OK", "item_name": "Verified supplies", "counted_quantity": "5"},
            {**medicine, "batch_number": "ACTUAL-BATCH-1", "counted_quantity": "2"},
            {**medicine, "batch_number": "ACTUAL-BATCH-2", "counted_quantity": "3"},
            {**common, "item_code": "SUP-PENDING", "item_name": "Awaiting count", "counted_quantity": ""},
            {**common, "item_code": "SUP-FIX", "item_name": "Malformed count", "counted_quantity": "-1"},
        ],
    }
    client.force_login(operator)
    template = client.get(f"{URL}template/", {"prefill": "true"}).content.decode("utf-8-sig")
    assert "Verified medicine" in template
    assert "999" not in template
    response = client.post(URL, payload, content_type="application/json")
    assert response.status_code == 200, response.json()
    preview = response.json()
    assert (preview["staged"], preview["pending"], preview["corrections"]) == (2, 1, 1), preview
    assert not InventoryBalance.all_objects.filter(location=quarantine).exists()
    assert not CommercialSKU.all_objects.filter(tenant=tenant, sku_code="SUP-OK").exists()
    apply = client.post(URL, {**payload, "preview_token": preview["preview_token"]}, content_type="application/json")
    assert apply.status_code == 200, apply.json()
    old_item.refresh_from_db()
    assert old_item.source_quantity == Decimal("999")
    assert Decimal(str(old_item.review["counted_quantity"])) == 5
    assert len(old_item.completion["batches"]) == 2
    assert LegacyCatalogueItem.all_objects.get(tenant=tenant, source_key="SUP-PENDING").review["counted_quantity"] is None
    assert not CommercialSKU.all_objects.filter(tenant=tenant, sku_code="SUP-PENDING").exists()
    assert InventoryLedgerEntry.all_objects.filter(source_document_type="LEGACY_OPENING_SETUP").count() == 3
    assert all(balance.available == 0 for balance in InventoryBalance.all_objects.filter(location=quarantine))
    retry = client.post(URL, {**payload, "preview_token": preview["preview_token"]}, content_type="application/json")
    assert retry.json()["replayed"] is True
    assert InventoryLedgerEntry.all_objects.filter(source_document_type="LEGACY_OPENING_SETUP").count() == 3

    release_payload = {
        "branch_id": str(branch.pk), "quarantine_location_id": str(quarantine.pk),
        "destination_location_id": str(world["store"].pk), "reason": "Inspected recorded batches and quantities",
    }
    blocked = client.post(f"{URL}release/", release_payload, content_type="application/json").json()
    assert blocked["ready"] == 0
    assert all("independent" in item["issues"][0] for item in blocked["items"])
    client.force_login(reviewer)
    waiting_for_price = client.post(f"{URL}release/", release_payload, content_type="application/json").json()
    assert waiting_for_price["ready"] == 0
    assert all("published" in item["issues"][0] for item in waiting_for_price["items"])
    version = PriceBookVersion.all_objects.get(pk=old_item.completion["price_version_id"])
    PriceBookVersionService.submit(version=version, actor=operator)
    PriceBookVersionService.approve(version=version, actor=reviewer)
    PriceBookVersionService.publish(version=version, actor=reviewer)
    ready = client.post(f"{URL}release/", release_payload, content_type="application/json").json()
    assert ready["ready"] == 2
    assert sum(InventoryBalance.all_objects.filter(location=quarantine).values_list("on_hand", flat=True)) == 10
    selected = [row["id"] for row in ready["items"] if row["code"] == "SUP-OK"]
    release = client.post(f"{URL}release/", {
        **release_payload, "preview_token": ready["preview_token"], "selected_ids": selected,
    }, content_type="application/json")
    assert release.status_code == 200, release.json()
    sku = CommercialSKU.all_objects.get(tenant=tenant, sku_code="SUP-OK")
    assert InventoryBalance.all_objects.get(location=world["store"], sku=sku).available == 5
    assert sum(InventoryBalance.all_objects.filter(location=quarantine).values_list("on_hand", flat=True)) == 5
    assert LegacyCatalogueItem.all_objects.get(tenant=tenant, source_key="SUP-PENDING").completion == {}
    search = world["client"].post("/api/pos/retail/catalogue/search/", {
        "device_id": "POS-RETAIL-01", "store_id": str(world["store"].pk), "query": "SUP-OK",
    }, format="json")
    assert search.status_code == 200, search.json()
    assert [row["sku_code"] for row in search.json()] == ["SUP-OK"]

    # Later items can be staged and published without losing the first price
    # or stranding a quarantined item from the earlier price version.
    client.force_login(operator)
    followup = {
        **payload, "rows": [{**payload["rows"][3], "counted_quantity": "4"}],
    }
    next_preview = client.post(URL, followup, content_type="application/json").json()
    assert (next_preview["staged"], next_preview["pending"]) == (1, 0)
    assert client.post(URL, {**followup, "preview_token": next_preview["preview_token"]},
                       content_type="application/json").status_code == 200
    pending = LegacyCatalogueItem.all_objects.get(tenant=tenant, source_key="SUP-PENDING")
    new_version = PriceBookVersion.all_objects.get(pk=pending.completion["price_version_id"])
    PriceBookVersionService.submit(version=new_version, actor=operator)
    PriceBookVersionService.approve(version=new_version, actor=reviewer)
    PriceBookVersionService.publish(version=new_version, actor=reviewer)
    client.force_login(reviewer)
    next_release = client.post(f"{URL}release/", release_payload, content_type="application/json").json()
    assert {item["code"] for item in next_release["items"] if item["status"] == "READY"} == {"POS-001", "SUP-PENDING"}
    search_after_publication = world["client"].post("/api/pos/retail/catalogue/search/", {
        "device_id": "POS-RETAIL-01", "store_id": str(world["store"].pk), "query": "SUP-OK",
    }, format="json")
    assert [row["sku_code"] for row in search_after_publication.json()] == ["SUP-OK"]
