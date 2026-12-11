"""Can the product master and the sales surfaces be written without a service?

The medicines viewsets were ModelViewSets. That made the product master -- the
table every dispensing decision resolves against -- writable by POST, PATCH and
DELETE from any authenticated caller, with no service, no approval and no audit
trail. Sales and customers had the same shape as procurement did before it was
corrected: service actions for the legitimate transitions, and a generic PATCH
sitting next to them that wrote the same columns without the checks.

Reachability is asserted first. A 405 on a route that 404s for everyone would
pass a "writes are blocked" test while proving nothing.

Pricing is deliberately still writable; see the last class.
"""
import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.audit.service import log_audit
from apps.customers.models import Customer
from apps.identity.models import User
from apps.medicines.government_catalogue import SOURCE_NAME
from apps.medicines.models import (
    ActiveSubstance,
    ClinicalMedicinalProduct,
    CommercialSKU,
    DoseForm,
    ManufacturedMedicinalProduct,
    Manufacturer,
    Medicine,
    PackageDefinition,
)
from apps.medicines.onboarding import SKU_ASSIGNMENT_ACTION
from apps.medicines.onboarding_models import LegacyCatalogueImport, LegacyCatalogueItem
from apps.tenancy.models import Tenant

PASSWORD = "governance-password-long"


@pytest.mark.django_db
def test_reserved_medicine_sku_links_only_to_its_reviewed_opening_pack(admin_user):
    tenant = Tenant.objects.create(name="Opening SKU tenant", slug="opening-sku-tenant")
    source = LegacyCatalogueImport.all_objects.create(
        tenant=tenant, code="OPENING", source_date=timezone.localdate(), imported_by=admin_user,
    )
    reference = Medicine.all_objects.create(
        is_global=True, code="NATIONAL-TEST", generic_name="Verified medicine",
        source=SOURCE_NAME, source_version="fixture",
    )
    opening = LegacyCatalogueItem.all_objects.create(
        tenant=tenant, import_batch=source, source_key="OLD-ITEM", source_row=1, legacy_code="OLD-ITEM",
        proposed_sku_code="OLD-ITEM", source_name="Opening medicine", source_cost=0, source_price=0, source_quantity=0,
        review={"item_kind": "MEDICINE", "master_catalogue_code": reference.code,
                "sales_unit": "tablet", "tax_category": "EXEMPT"},
    )
    log_audit(tenant_id=tenant.pk, actor_id=admin_user.pk, action=SKU_ASSIGNMENT_ACTION,
              model_name="LegacyCatalogueItem", object_id=opening.pk, metadata={"sku_code": "OPE"})
    substance = ActiveSubstance.all_objects.create(
        tenant=tenant, code="OPENING-ING", canonical_name="Synthetic ingredient", display_name="Synthetic ingredient",
    )
    manufacturer = Manufacturer.all_objects.create(tenant=tenant, code="OPENING-MF", legal_name="Synthetic maker")
    dose = DoseForm.objects.create(code="OPENING-FORM", name="Synthetic tablet")
    package = PackageDefinition.objects.create(code="OPENING-PACK", description="Synthetic pack", unit_of_measure="tablet")
    client = APIClient()
    client.force_login(admin_user)
    payload = {
        "clinical_code": "OPENING-CLINICAL", "canonical_name": reference.generic_name,
        "dose_form_id": str(dose.pk), "active_substance_id": str(substance.pk), "strength_value": "5",
        "strength_unit": "mg", "manufactured_code": "OPENING-MANUFACTURED", "brand_name": "Synthetic medicine",
        "manufacturer_id": str(manufacturer.pk), "sku_code": "OPE", "display_name": opening.display_name,
        "package_definition_id": str(package.pk), "tax_category": "EXEMPT",
    }
    path = "/api/medicines/skus/intake/"
    denied = client.post(path, payload, format="json", HTTP_X_TENANT_ID=str(tenant.pk))
    assert denied.status_code == 400 and "reserved for another" in str(denied.data)
    bound = {**payload, "opening_item_id": str(opening.pk), "opening_expected_updated_at": opening.updated_at.isoformat()}
    denied = client.post(path, {**bound, "sku_code": "OPE1"}, format="json", HTTP_X_TENANT_ID=str(tenant.pk))
    assert denied.status_code == 400 and "Use the reserved SKU OPE" in str(denied.data)
    created = client.post(path, bound, format="json", HTTP_X_TENANT_ID=str(tenant.pk))
    assert created.status_code == 201, created.data
    assert created.data["status"] == "DRAFT"
    opening.refresh_from_db()
    assert opening.review["opening_sku_code"] == "OPE" and not opening.completion


@pytest.mark.django_db
@pytest.mark.parametrize("reference_scope", ["tenant", "global", "other-substance", "other-manufacturer"])
def test_intake_accepts_only_visible_catalogue_references(admin_user, reference_scope):
    tenant = Tenant.objects.create(name="Intake tenant", slug="intake-tenant")
    other = Tenant.objects.create(name="Other intake tenant", slug="other-intake-tenant")
    substance_owner = None if reference_scope == "global" else other if reference_scope == "other-substance" else tenant
    manufacturer_owner = None if reference_scope == "global" else other if reference_scope == "other-manufacturer" else tenant
    substance = ActiveSubstance.all_objects.create(
        tenant=substance_owner, is_global=substance_owner is None,
        code="INTAKE-INGREDIENT", canonical_name="Synthetic intake ingredient", display_name="Synthetic ingredient",
    )
    manufacturer = Manufacturer.all_objects.create(
        tenant=manufacturer_owner, is_global=manufacturer_owner is None,
        code="INTAKE-MANUFACTURER", legal_name="Synthetic manufacturer",
    )
    dose = DoseForm.objects.create(code="INTAKE-TAB", name="Synthetic tablet")
    package = PackageDefinition.objects.create(code="INTAKE-PACK", description="Synthetic pack", unit_of_measure="tablet")
    client = APIClient()
    client.force_login(admin_user)
    response = client.post("/api/medicines/skus/intake/", {
        "clinical_code": "INTAKE-CLINICAL", "canonical_name": "Synthetic intake medicine",
        "dose_form_id": str(dose.pk), "active_substance_id": str(substance.pk),
        "strength_value": "5", "strength_unit": "mg", "manufactured_code": "INTAKE-MANUFACTURED",
        "brand_name": "Synthetic brand", "manufacturer_id": str(manufacturer.pk),
        "sku_code": "INTAKE-SKU", "display_name": "Synthetic intake SKU",
        "package_definition_id": str(package.pk),
    }, format="json", HTTP_X_TENANT_ID=str(tenant.pk))
    if reference_scope.startswith("other-"):
        assert response.status_code == 400, response.content
        key = "active_substance_id" if reference_scope == "other-substance" else "manufacturer_id"
        assert key in response.data
        assert not CommercialSKU.all_objects.filter(tenant=tenant).exists()
    else:
        assert response.status_code == 201, response.content
        sku = CommercialSKU.all_objects.get(tenant=tenant)
        assert sku.status == "DRAFT"
        assert sku.manufactured_product.manufacturer_id == manufacturer.pk


@pytest.fixture(autouse=True)
def clear_throttle():
    from django.core.cache import cache

    cache.clear()
    yield
    cache.clear()


@pytest.fixture
def world(db):
    tenant = Tenant.objects.create(name="Gov Tenant", slug="gov-tenant")
    User.objects.create_user(username="gov-user", password=PASSWORD, tenant=tenant)
    manufacturer = Manufacturer.all_objects.create(
        tenant=tenant, code="MF-G", legal_name="Gov Pharma"
    )
    dose = DoseForm.objects.get_or_create(code="TAB", defaults={"name": "Tablet"})[0]
    pack = PackageDefinition.objects.get_or_create(
        code="PK-G", defaults={"description": "Pack", "unit_of_measure": "tablet"}
    )[0]
    clinical = ClinicalMedicinalProduct.all_objects.create(
        tenant=tenant, code="CMP-G", canonical_name="Metformin 500mg", dose_form=dose
    )
    manufactured = ManufacturedMedicinalProduct.all_objects.create(
        tenant=tenant, code="MP-G", brand_name="Glucophage",
        clinical_product=clinical, manufacturer=manufacturer,
    )
    sku = CommercialSKU.all_objects.create(
        tenant=tenant, sku_code="SKU-G", display_name="Glucophage 500mg",
        manufactured_product=manufactured, package_definition=pack,
    )
    customer = Customer.all_objects.create(
        tenant=tenant, customer_number="CUS-G", legal_name="Retail Buyer Ltd",
        customer_type="RETAIL",
    )
    client = APIClient()
    assert client.post(
        "/api/identity/session/",
        {"username": "gov-user", "password": PASSWORD}, format="json",
    ).status_code == 200
    return {
        "tenant": tenant, "sku": sku, "clinical": clinical,
        "customer": customer, "client": client,
    }


class TestTheseRoutesAreReachable:
    """Otherwise every assertion below passes for the wrong reason."""

    def test_the_sku_detail_route_resolves(self, world):
        response = world["client"].get(f"/api/medicines/skus/{world['sku'].pk}/")
        assert response.status_code == 200
        assert response.json()["sku_code"] == "SKU-G"

    def test_the_customer_detail_route_resolves(self, world):
        response = world["client"].get(
            f"/api/customers/customers/{world['customer'].pk}/"
        )
        assert response.status_code == 200


class TestTheProductMasterIsNotWritable:
    def test_a_sku_cannot_be_patched(self, world):
        response = world["client"].patch(
            f"/api/medicines/skus/{world['sku'].pk}/",
            {"display_name": "Renamed by PATCH"}, format="json",
        )
        world["sku"].refresh_from_db()
        assert response.status_code in (403, 405)
        assert world["sku"].display_name == "Glucophage 500mg"

    def test_a_sku_cannot_be_deleted(self, world):
        # A SKU is referenced by ledger entries, receipts and dispensing lines.
        # Removing the row does not remove the history that points at it.
        response = world["client"].delete(f"/api/medicines/skus/{world['sku'].pk}/")
        assert response.status_code in (403, 405)
        assert CommercialSKU.all_objects.filter(pk=world["sku"].pk).exists()

    def test_a_sku_cannot_be_created(self, world):
        before = CommercialSKU.all_objects.count()
        response = world["client"].post(
            "/api/medicines/skus/",
            {"sku_code": "SKU-SNEAK", "display_name": "Unapproved"}, format="json",
        )
        assert response.status_code in (403, 405)
        assert CommercialSKU.all_objects.count() == before

    def test_a_clinical_product_cannot_be_patched(self, world):
        response = world["client"].patch(
            f"/api/medicines/clinical-products/{world['clinical'].pk}/",
            {"canonical_name": "Something else"}, format="json",
        )
        world["clinical"].refresh_from_db()
        assert response.status_code in (403, 405)
        assert world["clinical"].canonical_name == "Metformin 500mg"


class TestServiceActionsStillWork:
    """Blocking the generic write must not block the governed path."""

    def test_the_activate_action_is_still_routed(self, world):
        response = world["client"].post(
            f"/api/medicines/clinical-products/{world['clinical'].pk}/activate/"
        )
        # It runs the service. Whether the service permits the transition is its
        # business; what matters here is that the route exists and is not a 405.
        assert response.status_code != 405


class TestCustomersAreNotWritable:
    def test_a_customer_cannot_be_patched(self, world):
        response = world["client"].patch(
            f"/api/customers/customers/{world['customer'].pk}/",
            {"legal_name": "Renamed"}, format="json",
        )
        world["customer"].refresh_from_db()
        assert response.status_code in (403, 405)
        assert world["customer"].legal_name == "Retail Buyer Ltd"


class TestPricingIsStillWritableOnPurpose:
    """The one surface left open, and the reason is now established.

    PriceListEntry is the live business-to-business price table -- price_line in
    apps/sales/services.py bills every quotation and sales-order line from it,
    so closing it would stop price maintenance.

    The test exists so the exception reads as deliberate rather than as an
    oversight, and so that closing it later has to be an edit to a test that
    says why.
    """

    def test_the_price_list_route_still_accepts_writes(self, world):
        response = world["client"].post(
            "/api/sales/price-lists/", {"name": "Probe"}, format="json"
        )
        assert response.status_code != 405, (
            "Pricing has been made read-only, which stops B2B price "
            "maintenance. See docs/PRICING_AUTHORITY_DECISION.md."
        )
