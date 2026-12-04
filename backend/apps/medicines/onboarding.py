"""Audited, tenant-scoped initial setup. Never activates products or posts stock."""
from datetime import date
from decimal import Decimal

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from apps.audit.models import AuditEvent
from apps.medicines.government_catalogue import SOURCE_NAME
from apps.medicines.models import CommercialSKU, Medicine
from apps.medicines.onboarding_models import LegacyCatalogueImport, LegacyCatalogueItem, TenantItemCatalogueControl
from apps.medicines.services import TenantCatalogueService
from apps.tenancy.models import Tenant
from apps.workflows.service import emit_event

SKU_ASSIGNMENT_ACTION = "LEGACY_OPENING_SKU_CODE_ASSIGNED"


def assigned_setup_skus(tenant_id, item_ids=None):
    assignments = AuditEvent.all_objects.filter(
        tenant_id=tenant_id, action=SKU_ASSIGNMENT_ACTION, model_name="LegacyCatalogueItem", outcome="SUCCESS",
    )
    if item_ids is not None:
        assignments = assignments.filter(object_id__in=map(str, item_ids))
    result = {}
    for item_id, metadata in assignments.order_by("created_at", "pk").values_list("object_id", "metadata"):
        code = metadata.get("sku_code")
        if isinstance(code, str) and code:
            result[item_id] = code
    return result


def assert_setup_access(actor, tenant_id):
    if not actor.is_active or not actor.has_capability("inventory.manage", tenant_id=tenant_id):
        raise PermissionDenied("Inventory management permission is required to complete initial item setup.")


@transaction.atomic
def add_setup_item(*, tenant_id, actor, request_id, name, item_kind, sales_unit, pack_description,
                   barcode="", ppb_registration_number="", master_catalogue_code=""):
    assert_setup_access(actor, tenant_id)
    tenant = Tenant.objects.select_for_update().get(pk=tenant_id)
    if tenant.status != Tenant.STATUS_ACTIVE:
        raise ValidationError("Select an active tenant workspace to add an item.")
    entered = {"name": name, "item_kind": item_kind, "sales_unit": sales_unit,
               "pack_description": pack_description, "barcode": barcode,
               "ppb_registration_number": ppb_registration_number}
    if master_catalogue_code:
        entered["master_catalogue_code"] = master_catalogue_code
    code = f"HQ-ITEM-{request_id}"
    items = LegacyCatalogueItem.all_objects.filter(tenant=tenant)
    existing = items.filter(import_batch__code=code).select_related("import_batch").first()
    if existing:
        if existing.review.get("discarded") or existing.import_batch.provenance.get("entered") != entered:
            raise ValidationError("This add-item request was already used. Reopen Add item to start a new entry.")
        return existing, False
    if TenantItemCatalogueControl.all_objects.filter(tenant=tenant, is_locked=True).exists():
        raise ValidationError("A catalogue manager must unlock the tenant item list before you can add an item.")

    items = items.filter(~Q(review__has_key="discarded") | Q(review__discarded=False))
    skus = CommercialSKU.all_objects.filter(tenant=tenant)
    same_item = items.filter(Q(source_name__iexact=name) | Q(review__display_name__iexact=name)).filter(
        Q(review__sales_unit__iexact=sales_unit, review__pack_description__iexact=pack_description)
        | Q(source_uom__iexact=sales_unit, source_product__upload_canonical__pack_description__iexact=pack_description)
    )
    same_sku = skus.filter(display_name__iexact=name, package_definition__unit_of_measure__iexact=sales_unit,
                           package_definition__description__iexact=pack_description)
    if same_item.exists() or same_sku.exists():
        raise ValidationError("This name and selling pack already exist. Find and review the existing item.")
    if barcode and (skus.filter(default_barcode__iexact=barcode).exists() or items.filter(
        Q(review__barcode__iexact=barcode) | Q(source_product__upload_canonical__barcode__iexact=barcode),
    ).exists()):
        raise ValidationError("This barcode is already recorded in the tenant catalogue. Check the existing item.")

    prefix = "".join(char for char in name.upper() if char.isalnum())[:3]
    if not prefix:
        raise ValidationError("Enter an item name containing a letter or number.")
    used = {value.casefold() for value in skus.filter(sku_code__istartswith=prefix).values_list("sku_code", flat=True)}
    used.update(value.casefold() for pair in items.filter(
        Q(legacy_code__istartswith=prefix) | Q(proposed_sku_code__istartswith=prefix),
    ).values_list("legacy_code", "proposed_sku_code") for value in pair)
    used.update(code.casefold() for code in assigned_setup_skus(tenant.pk).values())
    sku_code, suffix = prefix, 0
    while sku_code.casefold() in used:
        suffix += 1
        sku_code = f"{prefix}{suffix}"
    today = timezone.localdate()
    review = {key: value for key, value in entered.items() if key != "name"}
    provenance = {"format": "HQ_SINGLE_ITEM_V1", "source_filename": "HQ manual entry", "entered": entered}
    import_source(tenant=tenant, actor=actor, apply=True, payload={
        "tenant_slug": tenant.slug, "tenant_name": tenant.name, "import_code": code, "source_date": today,
        "provenance": provenance, "expected_rows": 1,
        "items": [{
            "source_key": sku_code, "source_row": 1, "legacy_code": sku_code, "proposed_sku_code": sku_code,
            "source_name": name, "source_uom": sales_unit, "source_cost": 0, "source_price": 0, "source_quantity": 0,
            "source_product": {"format": provenance["format"], "filename": "HQ manual entry",
                               "upload_canonical": {"item_code": sku_code, **review}},
            "source_stock": {"format": "NO_OPENING_COUNT"}, "source_issues": [],
        }],
    })
    item = items.get(import_batch__code=code)
    return save_review(item=item, actor=actor, review=review, expected_updated_at=item.updated_at.isoformat()), True


def missing_details(item, *, previous_count=None):
    review = item.review or {}
    if review.get("excluded"):
        return ["Excluded from initial setup"]
    missing = []
    for key, label in (("item_kind", "Item type"), ("sales_unit", "Confirmed sales unit"),
                       ("pack_description", "Pack description"), ("tax_category", "Tax treatment")):
        if not review.get(key):
            missing.append(label)
    if review.get("confirmed_price") is None:
        missing.append("Confirmed selling price")
    if review.get("item_kind") in {"MEDICINE", "SUPPLY"} and review.get("confirmed_cost") is None:
        missing.append("Verified acquisition cost per selling unit")
    quantity = review.get("counted_quantity")
    if quantity is None or not review.get("counted_on"):
        missing.append("Current physical count and count date")
    elif date.fromisoformat(review["counted_on"]) != timezone.localdate() and previous_count is None:
        missing.append("Reconfirm physical count today")
    if review.get("item_kind") in {"MEDICINE", "SUPPLY"}:
        if review.get("item_kind") == "MEDICINE":
            if review.get("national_match_issue"):
                missing.append(review["national_match_issue"])
            elif not review.get("master_catalogue_code"):
                missing.append("Reviewed national medicine reference")
        if quantity is not None:
            batches = review.get("batches", [])
            if review.get("item_kind") == "MEDICINE" and Decimal(str(quantity)) > 0 and not batches:
                missing.append("Actual batches and expiry dates")
            elif batches and sum((Decimal(str(b["quantity"])) for b in batches), Decimal(0)) != Decimal(str(quantity)):
                missing.append("Batch quantities must equal physical count")
            if any(date.fromisoformat(b["expiry_date"]) <= timezone.localdate() for b in batches):
                missing.append("Expired stock must be separated; it cannot be released")
    if review.get("item_kind") == "SERVICE" and quantity is not None and Decimal(str(quantity)) != 0:
        missing.append("Service items must not be loaded as physical stock")
    return missing


def setup_status(item, *, previous_count=None):
    if (item.review or {}).get("excluded"):
        return "EXCLUDED"
    if not (item.review or {}).keys() - {"display_name"}:
        return "AWAITING_MANAGER"
    return "DETAILS_COMPLETE" if not missing_details(item, previous_count=previous_count) else "IN_PROGRESS"


class StaleSetupReview(Exception):
    pass


def _lock_editable_item(item, actor, expected_updated_at):
    assert_setup_access(actor, item.tenant_id)
    locked = LegacyCatalogueItem.all_objects.select_for_update().get(pk=item.pk, tenant_id=item.tenant_id)
    if locked.review.get("discarded"):
        raise ValidationError("This unverified source was discarded. Upload a corrected item list to restart setup.")
    try:
        expected = parse_datetime(expected_updated_at or "")
    except (TypeError, ValueError):
        expected = None
    if expected is None or expected != locked.updated_at:
        raise StaleSetupReview("This item changed since you opened it. Reload before saving.")
    if locked.completion:
        raise ValidationError("Opening setup has already been staged. Its Manager evidence is immutable; use audited stock corrections for later changes.")
    return locked


def lock_medicine_sku_setup(*, tenant, actor, item_id, expected_updated_at, sku_code, manufacturer, package, tax_category):
    """Bind a reviewed opening pack to its reserved code when creating a draft."""
    codes = assigned_setup_skus(tenant.pk)
    if any(code.casefold() == sku_code.casefold() and pk != str(item_id) for pk, code in codes.items()):
        raise ValidationError("This SKU is reserved for another opening item. Open that item's setup to use it.")
    reserved = codes.get(str(item_id))
    if reserved and sku_code != reserved:
        raise ValidationError(f"Use the reserved SKU {reserved} for this opening item.")
    if item_id is None:
        return None
    item = LegacyCatalogueItem.all_objects.filter(tenant=tenant, pk=item_id).first()
    if item is None:
        raise ValidationError("This opening item does not exist in the selected tenant.")
    item = _lock_editable_item(item, actor, expected_updated_at)
    review = item.review
    if (review.get("excluded") or review.get("item_kind") != "MEDICINE" or
            not review.get("master_catalogue_code") or review.get("national_match_issue")):
        raise ValidationError("Review the medicine's exact National Catalogue match before creating its SKU.")
    if review.get("opening_sku_code"):
        raise ValidationError(f"The item already has a linked SKU ({review['opening_sku_code']}). Review that SKU.")
    if not manufacturer or review.get("sales_unit", "").strip().casefold() != package.unit_of_measure.strip().casefold():
        raise ValidationError("Select the verified manufacturer and a package with the reviewed selling unit.")
    if review.get("tax_category") != tax_category:
        raise ValidationError("The SKU must use the reviewed VAT category.")
    return item


@transaction.atomic
def rename_setup_item(*, item, actor, display_name, expected_updated_at):
    locked = _lock_editable_item(item, actor, expected_updated_at)
    before = locked.display_name
    if (display_name or locked.source_name) == before:
        return locked
    if display_name and display_name != locked.source_name:
        locked.review["display_name"] = display_name
    else:
        locked.review.pop("display_name", None)
    locked.save(update_fields=["review", "updated_at"])
    emit_event(tenant_id=locked.tenant_id, aggregate_type="LEGACY_CATALOGUE_SETUP", aggregate_id=str(locked.pk),
               event_type="LegacyCatalogueDisplayNameChanged",
               payload={"actor_id": str(actor.pk), "before": before, "after": locked.display_name})
    return locked


def _resolve_national_reference(review, previous, *, prefer_explicit_reference=False):
    code = review.get("master_catalogue_code", "")
    registration = review.get("ppb_registration_number", "")
    review.pop("national_match_method", None)
    review.pop("national_match_issue", None)
    # When an operator submits both identifiers, preserve the entered code so a changed PPB number raises a mismatch.
    explicit_pair = prefer_explicit_reference and code and registration
    if not explicit_pair and previous.get("national_match_method") == "PPB_REGISTRATION" and code == previous.get("master_catalogue_code"):
        code = ""
        review["master_catalogue_code"] = ""
    references = Medicine.all_objects.filter(is_global=True, tenant__isnull=True)
    reference = references.filter(code=code).first() if code else None
    if code and reference is None:
        raise ValidationError("The national reference code does not exist. Leave it blank until reviewed.")
    if review.get("item_kind") != "MEDICINE" or review.get("excluded"):
        return None

    if reference is not None:
        if registration and (reference.source != SOURCE_NAME or reference.licence_identifier.casefold() != registration.casefold()):
            review["national_match_issue"] = "The PPB registration number and national medicine code do not match. Check both against the pack."
        elif reference.status == Medicine.STATUS_DISCONTINUED:
            review["national_match_issue"] = "The national reference is discontinued. Review the exact medicine in the national catalogue."
        return reference if reference.source == SOURCE_NAME and not review.get("national_match_issue") else None

    if not registration:
        return None
    matches = list(references.filter(source=SOURCE_NAME, licence_identifier__iexact=registration).order_by("pk")[:2])
    if len(matches) != 1 or matches[0].status == Medicine.STATUS_DISCONTINUED:
        review["national_match_issue"] = (
            "More than one national product shares this PPB registration number. Choose the exact national medicine code."
            if len(matches) > 1 else "No eligible national reference matches this PPB registration number. Check the pack or choose the exact code."
        )
        return None
    review["master_catalogue_code"] = matches[0].code
    review["national_match_method"] = "PPB_REGISTRATION"
    return matches[0]


@transaction.atomic
def save_review(*, item, actor, review, expected_updated_at, prefer_explicit_reference=False):
    locked = _lock_editable_item(item, actor, expected_updated_at)
    today = timezone.localdate()
    if review.get("counted_on") and date.fromisoformat(review["counted_on"]) > today:
        raise ValidationError("A physical count cannot be dated in the future.")
    before = locked.review
    review = dict(review)
    reference = _resolve_national_reference(review, before, prefer_explicit_reference=prefer_explicit_reference)
    if reference is not None and actor.has_capability("catalogue.manage", tenant_id=locked.tenant_id):
        TenantCatalogueService.select_master_product(
            tenant=locked.tenant, master_medicine=reference, actor=actor, preserve_existing=True,
        )
    if "display_name" in before:
        review["display_name"] = before["display_name"]
    locked.review = review
    locked.reviewed_by = actor
    locked.save(update_fields=["review", "reviewed_by", "updated_at"])
    emit_event(tenant_id=locked.tenant_id, aggregate_type="LEGACY_CATALOGUE_SETUP", aggregate_id=str(locked.pk),
               event_type="LegacyCatalogueDetailsSaved", payload={"actor_id":str(actor.pk), "before":before,
               "after":review, "status":setup_status(locked), "saleable":False})
    return locked


@transaction.atomic
def import_source(*, tenant, actor, payload, apply=False):
    assert_setup_access(actor, tenant.pk)
    if payload.get("tenant_slug") != tenant.slug or payload.get("tenant_name") != tenant.name:
        raise ValidationError("Source tenant identity must match the exact target tenant.")
    rows = payload.get("items", [])
    if not rows or len(rows) != payload.get("expected_rows") or len(rows) > 5000:
        raise ValidationError("Source item count is missing or does not reconcile.")
    keys = [row["source_key"] for row in rows]
    if len(set(keys)) != len(keys):
        raise ValidationError("Duplicate source keys; nothing was imported.")
    prior = LegacyCatalogueImport.all_objects.select_for_update().filter(tenant=tenant, code=payload["import_code"]).first()
    if prior:
        if prior.provenance != payload["provenance"] or LegacyCatalogueItem.all_objects.filter(tenant=tenant, import_batch=prior).count() != len(rows):
            raise ValidationError("Import code already exists with different provenance or incomplete rows.")
        # A retry must not overwrite manager work or change immutable sources.
        return {"dry_run":not apply, "created":0, "existing":len(rows), "count":len(rows)}
    # full_clean performs no writes and makes the dry run validate real columns.
    batch = LegacyCatalogueImport(tenant=tenant, code=payload["import_code"], source_date=payload["source_date"],
                                  provenance=payload["provenance"], imported_by=actor)
    batch.full_clean()
    items = []
    fields = ("source_key", "source_row", "legacy_code", "proposed_sku_code", "source_name", "source_uom",
              "source_cost", "source_price", "source_quantity", "source_product", "source_stock", "source_issues")
    for row in rows:
        obj = LegacyCatalogueItem(tenant=tenant, import_batch=batch, **{k:row[k] for k in fields})
        obj.full_clean(exclude=["import_batch"])
        items.append(obj)
    if apply:
        batch.save()
        LegacyCatalogueItem.all_objects.bulk_create(items)
        emit_event(tenant_id=tenant.pk, aggregate_type="LEGACY_CATALOGUE_SETUP", aggregate_id=str(batch.pk),
                   event_type="LegacyCatalogueSourceImported", payload={"actor_id":str(actor.pk),
                   "import_code":batch.code, "count":len(items), "provenance":batch.provenance, "saleable":False})
    return {"dry_run":not apply, "created":len(items) if apply else 0, "ready_to_stage":len(items), "count":len(items)}
