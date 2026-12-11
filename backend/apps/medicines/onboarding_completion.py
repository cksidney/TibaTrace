"""Explicit, linked source-to-stock workflow; no guesses or auto activation.

The Manager links an already governed SKU and confirmed selling unit. Opening
quantities enter quarantine only. Price publication and an independent quality
release are separate controls. All writes share one transaction and source row
lock; retries return the original facts rather than doubling opening stock.
"""
import hashlib
import json
from datetime import date
from decimal import Decimal

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from apps.audit.service import log_audit
from apps.inventory.models import InventoryBatch, InventoryLedgerEntry, InventoryLocation
from apps.inventory.services import InventoryLedgerService
from apps.medicines.models import CommercialSKU, PackageDefinition
from apps.medicines.onboarding import StaleSetupReview, assigned_setup_skus, missing_details
from apps.medicines.onboarding_models import LegacyCatalogueItem
from apps.medicines.opening_count_confirmation import count_confirmation, opening_count_evidence
from apps.medicines.services import BranchAssortmentService
from apps.pos_shift.business_days import require_branch_access
from apps.pricing.models import PriceBookEntry, PriceBookVersion
from apps.pricing.versioning import PriceBookVersionService
from apps.tenancy.models import Tenant


def _require(actor, tenant_id, *capabilities):
    if actor is None or not actor.is_active or any(not actor.has_capability(cap, tenant_id=tenant_id) for cap in capabilities):
        raise PermissionDenied("Required authority: " + ", ".join(capabilities))


def _lock(item, expected):
    # Reviewer is optional; PostgreSQL cannot lock its nullable outer join.
    # The source row and tenant remain locked for the governed completion step.
    locked = LegacyCatalogueItem.all_objects.select_for_update(of=("self", "tenant")).select_related("tenant", "reviewed_by").get(pk=item.pk, tenant_id=item.tenant_id)
    if parse_datetime(expected or "") != locked.updated_at:
        raise StaleSetupReview("Setup changed. Reload before continuing.")
    return locked


def _sku(tenant_id, sku_id):
    sku = CommercialSKU.all_objects.select_related("package_definition", "manufactured_product__clinical_product").filter(tenant_id=tenant_id, pk=sku_id).first()
    if sku is None or sku.status != "ACTIVE" or not sku.is_saleable or not sku.package_definition.is_active or (sku.product_kind == "MEDICINE" and (not sku.manufactured_product_id or sku.manufactured_product.clinical_product.status != "ACTIVE")):
        raise ValidationError("Select an active, governed tenant SKU. Create and activate its reviewed product/pack in the catalogue first.")
    from apps.medicines.provisioning import CatalogueFitnessService
    CatalogueFitnessService.assert_assortable(sku)
    return sku


def _storage(tenant_id, branch_id, location_id, *, quarantine):
    location = InventoryLocation.all_objects.filter(tenant_id=tenant_id, branch_id=branch_id, pk=location_id, status="ACTIVE", branch__status="ACTIVE").first()
    if location is None or location.quarantine_capability != quarantine or location.damaged_goods_capability or location.expiry_hold_capability or location.returns_capability:
        raise ValidationError("Select an active " + ("quarantine" if quarantine else "saleable") + " storage location in the selected branch.")
    return location


def _check_storage(sku, location, storage_requirement):
    if storage_requirement == "COLD_CHAIN" and not location.cold_chain_capability:
        raise ValidationError("This SKU requires cold-chain capable storage.")
    if sku.manufactured_product_id and sku.manufactured_product.clinical_product.controlled_classification not in ("", "NONE") and not location.controlled_drug_capability:
        raise ValidationError("This controlled medicine requires controlled-drug storage.")


@transaction.atomic
def stage_opening_setup(*, item, actor, expected_updated_at, values, count_evidence=None):
    _require(actor, item.tenant_id, "inventory.manage", "catalogue.manage", "pricing.price_book.manage")
    require_branch_access(actor, values["branch_id"])
    tenant = Tenant.objects.select_for_update().get(pk=item.tenant_id)
    fingerprint = hashlib.sha256(json.dumps(values, sort_keys=True, default=str).encode()).hexdigest()
    locked = LegacyCatalogueItem.all_objects.select_for_update().get(pk=item.pk, tenant_id=item.tenant_id)
    if locked.completion:
        if locked.completion.get("request_hash") == fingerprint:
            return locked
        raise ValidationError("This source row has already been staged with different details.")
    locked = _lock(locked, expected_updated_at)
    if locked.review.get("discarded"):
        raise ValidationError("This source was discarded. Add verified item details before staging stock.")
    review = locked.review
    previous_count = None
    if review.get("counted_on") and review["counted_on"] != timezone.localdate().isoformat():
        if count_evidence is None:
            count_evidence = opening_count_evidence(tenant, values["branch_id"], lock_stock=True)
        previous_count = count_confirmation(locked, count_evidence)
        if previous_count and previous_count["branch_id"] != str(values["branch_id"]):
            previous_count = None
    blockers = missing_details(locked, previous_count=previous_count)
    if blockers:
        raise ValidationError("Manager details are incomplete: " + "; ".join(blockers))
    if review.get("opening_branch") and review["opening_branch"] != str(values["branch_id"]):
        raise ValidationError("The verified opening count belongs to a different branch.")
    price = Decimal(str(review["confirmed_price"]))
    price_for_book = price.quantize(Decimal("0.01"))
    if price_for_book != price or price >= Decimal("10000000000000"):
        raise ValidationError("Enter a selling price that fits a two-decimal KES amount.")
    if not values.get("product_match_confirmed") or not values.get("unit_match_confirmed"):
        raise ValidationError("Explicit product and one-to-one sales-unit confirmation is required.")
    if not values.get("sku_id") and review["item_kind"] in {"SUPPLY", "SERVICE"}:
        sku_code = assigned_setup_skus(locked.tenant_id, [locked.pk]).get(str(locked.pk)) or locked.proposed_sku_code
        if len(review["sales_unit"]) > 50 or len(sku_code) > 100:
            raise ValidationError("The confirmed sales unit must fit 50 characters and SKU code 100 characters. Correct manager details before staging.")
        if review.get("barcode") and CommercialSKU.all_objects.filter(tenant_id=locked.tenant_id, default_barcode=review["barcode"]).exists():
            raise ValidationError("This barcode already identifies a tenant SKU. Verify and select the existing SKU instead.")
        package, _ = PackageDefinition.objects.get_or_create(code="UNIT-" + hashlib.sha256((review["sales_unit"] + "|" + review["pack_description"]).encode()).hexdigest()[:24], defaults={"description": review["pack_description"], "unit_of_measure": review["sales_unit"]})
        if CommercialSKU.all_objects.filter(tenant_id=locked.tenant_id, sku_code__iexact=sku_code).exists():
            raise ValidationError("That SKU code already exists. Select and verify the existing product instead.")
        sku, created = CommercialSKU.all_objects.get_or_create(tenant_id=locked.tenant_id, sku_code=sku_code, defaults={"display_name": locked.display_name, "product_kind": review["item_kind"], "package_definition": package,
            "default_barcode": review.get("barcode", ""), "tax_category": review["tax_category"], "stock_tracking_required": review["item_kind"] == "SUPPLY", "batch_tracking_required": False, "expiry_tracking_required": False, "is_dispensable": False, "status": "ACTIVE"})
        if not created:
            raise ValidationError("That SKU code already exists. Select and verify the existing product instead.")
    else:
        sku = _sku(locked.tenant_id, values.get("sku_id"))
    if LegacyCatalogueItem.all_objects.filter(
        tenant_id=locked.tenant_id, completion__sku_id=str(sku.pk), completion__branch_id=str(values["branch_id"]),
    ).exclude(pk=locked.pk).exists():
        raise ValidationError("This SKU already has opening setup for this branch. Use an inventory movement for later stock.")
    if sku.product_kind != review["item_kind"]:
        raise ValidationError("The reviewed item type must match the governed SKU type.")
    if review["sales_unit"].strip().casefold() != sku.package_definition.unit_of_measure.strip().casefold():
        raise ValidationError("Confirmed sales unit does not match the SKU unit. Govern the correct package; do not invent a conversion.")
    if review["tax_category"] != sku.tax_category:
        raise ValidationError("Confirmed tax treatment differs from the SKU. Resolve catalogue governance first.")
    location = _storage(locked.tenant_id, values["branch_id"], values["quarantine_location_id"], quarantine=True)
    _check_storage(sku, location, values["storage_requirement"])
    quantity = Decimal(review["counted_quantity"])
    batches = []
    batch_details = review.get("batches", [])
    if sku.product_kind == "SUPPLY" and quantity > 0 and not batch_details:
        batch_details = [{"batch_number": f"OPEN-{locked.pk}", "expiry_date": None, "quantity": str(quantity)}]
    for details in batch_details:
        if InventoryBatch.all_objects.filter(tenant_id=locked.tenant_id, sku=sku, manufacturer_batch_number=details["batch_number"]).exists():
            raise ValidationError("A confirmed batch already exists. Reconcile it with stocktake/receiving rather than posting duplicate opening stock.")
        batch = InventoryBatch(tenant_id=locked.tenant_id, sku=sku, manufactured_product=sku.manufactured_product,
            manufacturer_batch_number=details["batch_number"], expiry_date=date.fromisoformat(details["expiry_date"]) if details["expiry_date"] else None, lot_kind="MANUFACTURER" if sku.product_kind == "MEDICINE" else "INTERNAL", quality_status=InventoryBatch.QualityStatus.QUARANTINED)
        batch.full_clean()
        batches.append((batch, Decimal(details["quantity"])))
    assortment = BranchAssortmentService.enable_sku_for_branch(tenant=locked.tenant, location=location.branch, sku=sku, actor=actor)
    price_entry, _ = PriceBookVersionService.save_tenant_retail_draft(tenant_id=locked.tenant_id, sku_code=sku.sku_code,
        unit_price=price_for_book, tax_inclusive=values["tax_inclusive"], actor=actor)
    lineage = []
    for batch, batch_quantity in batches:
        batch.save()
        entry = InventoryLedgerService.post_entry(tenant=locked.tenant, branch=location.branch, location=location, sku=sku,
            inventory_batch=batch, entry_type=InventoryLedgerEntry.EntryType.RECEIPT, quantity_delta=batch_quantity,
            base_quantity_delta=batch_quantity, unit=review["sales_unit"], effective_timestamp=timezone.now(),
            source_document_type="LEGACY_OPENING_SETUP", source_document_id=str(locked.pk), source_line_id=str(batch.pk),
            idempotency_key=f"legacy-opening:{locked.pk}:{batch.pk}", actor=actor, reason_code="CONFIRMED_OPENING_COUNT", notes=values["reason"])
        lineage.append({"batch_id": str(batch.pk), "quantity": str(batch_quantity), "entry_id": str(entry.pk)})
    locked.completion = {"confirmed_cost": review.get("confirmed_cost"), "phase": "QUARANTINED" if quantity else "PRICE_REVIEW", "sku_id": str(sku.pk), "sku_code": sku.sku_code,
        "branch_id": str(location.branch_id), "quarantine_location_id": str(location.pk), "assortment_id": str(assortment.pk),
        "price_version_id": str(price_entry.version_id), "staged_by": str(actor.pk), "staged_at": timezone.now().isoformat(),
        "batches": lineage, "request_hash": fingerprint, "reason": values["reason"], "storage_requirement": values["storage_requirement"]}
    if previous_count:
        locked.completion["counted_on"] = review["counted_on"]
        locked.completion["opening_count_confirmation"] = previous_count["event_id"]
    locked.save(update_fields=["completion", "updated_at"])
    log_audit(tenant_id=locked.tenant_id, action="LEGACY_OPENING_SETUP_STAGED", model_name="LegacyCatalogueItem", object_id=locked.pk,
        actor_id=actor.pk, metadata=locked.completion)
    return locked


@transaction.atomic
def release_opening_setup(*, item, actor, expected_updated_at, destination_location_id, reason):
    _require(actor, item.tenant_id, "inventory.manage", "quality.release")
    Tenant.objects.select_for_update().get(pk=item.tenant_id)
    locked = LegacyCatalogueItem.all_objects.select_for_update().get(pk=item.pk, tenant_id=item.tenant_id)
    completion = dict(locked.completion)
    if completion.get("branch_id"):
        require_branch_access(actor, completion["branch_id"])
    if completion.get("phase") == "RELEASED":
        if completion.get("destination_location_id") != str(destination_location_id):
            raise ValidationError("This opening stock was already released to another location.")
        return locked
    locked = _lock(locked, expected_updated_at)
    if completion.get("phase") != "QUARANTINED":
        raise ValidationError("Only staged quarantined opening stock can be released.")
    if str(actor.pk) in (completion["staged_by"], str(locked.reviewed_by_id)):
        raise ValidationError("An independent quality reviewer must release opening stock, not its Manager/author.")
    entry = PriceBookEntry.all_objects.select_related("version").filter(
        tenant_id=locked.tenant_id, version_id=completion["price_version_id"], sku_id=completion["sku_id"], minimum_quantity=1,
    ).first()
    if entry is None:
        raise ValidationError("The linked draft has no price for this SKU.")
    if entry.version.status not in {*PriceBookVersion.PUBLISHED_STATES, PriceBookVersion.Status.SUPERSEDED}:
        raise ValidationError("The linked price draft must be independently approved, published and effective before opening stock release.")
    effective_date = timezone.localdate()
    effective = PriceBookVersion.all_objects.filter(
        Q(effective_to__isnull=True) | Q(effective_to__gte=effective_date),
        tenant_id=locked.tenant_id, price_book_id=entry.version.price_book_id,
        effective_from__lte=effective_date, status__in=(PriceBookVersion.Status.ACTIVE, PriceBookVersion.Status.SCHEDULED),
    ).order_by("-effective_from", "-version_number").first()
    carried_price = PriceBookEntry.all_objects.filter(
        tenant_id=locked.tenant_id, version=effective, sku_id=completion["sku_id"], minimum_quantity=1,
        unit_price=entry.unit_price, tax_inclusive=entry.tax_inclusive,
    )
    if effective is None or (effective.pk != entry.version_id and not carried_price.exists()):
        raise ValidationError("The linked price draft must be independently approved, published and effective before opening stock release.")
    sku = _sku(locked.tenant_id, completion["sku_id"])
    source = _storage(locked.tenant_id, completion["branch_id"], completion["quarantine_location_id"], quarantine=True)
    destination = _storage(locked.tenant_id, completion["branch_id"], destination_location_id, quarantine=False)
    _check_storage(sku, destination, completion["storage_requirement"])
    for line in completion["batches"]:
        batch = InventoryBatch.all_objects.select_for_update().get(tenant_id=locked.tenant_id, pk=line["batch_id"], sku=sku)
        if (batch.expiry_date and batch.expiry_date <= timezone.localdate()) or batch.recall_status != InventoryBatch.RecallStatus.NONE or batch.quality_status != InventoryBatch.QualityStatus.QUARANTINED:
            raise ValidationError("An opening batch is expired, recalled or no longer quarantined; quality release is blocked.")
        if completion.get("confirmed_cost") is not None:
            from apps.inventory.models import InventoryBatchCost
            InventoryBatchCost.all_objects.get_or_create(tenant_id=locked.tenant_id, batch=batch, defaults={"unit_cost": completion["confirmed_cost"], "evidence": f"Independently released opening count {locked.pk}; reviewer {actor.pk}: {reason}"})
        quantity = Decimal(line["quantity"])
        common = dict(tenant=locked.tenant, branch=source.branch, sku=sku, inventory_batch=batch, unit=locked.review["sales_unit"],
            effective_timestamp=timezone.now(), source_document_type="LEGACY_OPENING_RELEASE", source_document_id=str(locked.pk),
            source_line_id=str(batch.pk), actor=actor, reason_code="INDEPENDENT_OPENING_RELEASE", notes=reason)
        InventoryLedgerService.post_entry(**common, location=source, entry_type=InventoryLedgerEntry.EntryType.TRANSFER_OUT,
            quantity_delta=-quantity, base_quantity_delta=-quantity, idempotency_key=f"legacy-release-out:{locked.pk}:{batch.pk}")
        batch.quality_status = InventoryBatch.QualityStatus.RELEASED
        batch.save(update_fields=["quality_status", "updated_at"])
        InventoryLedgerService.post_entry(**common, location=destination, entry_type=InventoryLedgerEntry.EntryType.TRANSFER_IN,
            quantity_delta=quantity, base_quantity_delta=quantity, idempotency_key=f"legacy-release-in:{locked.pk}:{batch.pk}")
    locked.completion = {**completion, "phase": "RELEASED", "released_by": str(actor.pk), "released_at": timezone.now().isoformat(),
        "destination_location_id": str(destination.pk), "release_reason": reason}
    locked.save(update_fields=["completion", "updated_at"])
    log_audit(tenant_id=locked.tenant_id, action="LEGACY_OPENING_SETUP_RELEASED", model_name="LegacyCatalogueItem", object_id=locked.pk, actor_id=actor.pk, metadata=locked.completion)
    return locked
