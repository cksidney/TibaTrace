"""Verified opening stock intake. Valid lines can progress independently."""

import csv
import hashlib
import io
import json
from collections import defaultdict
from decimal import Decimal

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from apps.medicines.models import CommercialSKU, Medicine
from apps.medicines.onboarding import StaleSetupReview, missing_details, save_review
from apps.medicines.onboarding_completion import _require, _storage, release_opening_setup, stage_opening_setup
from apps.medicines.onboarding_models import LegacyCatalogueImport, LegacyCatalogueItem, TenantItemCatalogueControl
from apps.medicines.onboarding_upload import _decimal, spreadsheet_literal
from apps.medicines.opening_count_confirmation import count_confirmation, opening_count_evidence
from apps.pos_shift.business_days import require_branch_access
from apps.tenancy.models import Tenant
from apps.workflows.service import emit_event

REVIEW_COLUMNS = {
    "item_kind": "item_kind", "sales_unit": "sales_unit", "pack_description": "pack_description",
    "acquisition_cost": "confirmed_cost", "selling_price": "confirmed_price", "tax_category": "tax_category",
    "national_medicine_code": "master_catalogue_code", "ppb_registration_number": "ppb_registration_number",
    "barcode": "barcode", "notes": "notes",
    "governed_sku_code": "opening_sku_code", "storage_requirement": "opening_storage",
    "tax_inclusive": "opening_tax_inclusive",
}
OPENING_COLUMNS = (
    "item_code", "item_name", "item_kind", "sales_unit", "pack_description", "acquisition_cost",
    "selling_price", "tax_category", "tax_inclusive", "national_medicine_code", "governed_sku_code",
    "barcode", "storage_requirement", "counted_on", "counted_quantity", "batch_number", "expiry_date",
    "notes", "expected_updated_at", "ppb_registration_number",
)
COUNT_COLUMNS = ("counted_on", "counted_quantity", "batch_number", "expiry_date")


def _batch_totals_disagree(review):
    quantity = review.get("counted_quantity")
    batches = review.get("batches", [])
    return quantity is not None and bool(batches) and Decimal(str(quantity)) != sum(
        (Decimal(str(batch["quantity"])) for batch in batches), Decimal(0),
    )


def opening_file_csv(items=(), *, starter_rows=()):
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(stream, fieldnames=OPENING_COLUMNS)
    writer.writeheader()
    for row in starter_rows:
        source_pack = " · ".join(value for value in (row["purchase_unit"], row["pack_size"]) if value)
        writer.writerow({
            "item_code": row["item_code"], "item_name": row["item_name"], "sales_unit": row["sales_unit"],
            "notes": f"Source purchase unit and pack size: {source_pack}. Verify against the physical pack." if source_pack else "",
        })
    for item in items:
        review = item.review
        existing = {column: review.get(field, "") for column, field in REVIEW_COLUMNS.items()}
        if isinstance(existing["tax_inclusive"], bool):
            existing["tax_inclusive"] = str(existing["tax_inclusive"]).lower()
        existing.update(
            item_code=item.legacy_code or item.proposed_sku_code,
            item_name=item.display_name,
            expected_updated_at=item.updated_at.isoformat(),
        )
        if review.get("counted_on") == timezone.localdate().isoformat() and not _batch_totals_disagree(review):
            existing["counted_on"] = review["counted_on"]
            batches = review.get("batches", [])
            if batches:
                for batch in batches:
                    writer.writerow({key: spreadsheet_literal(value) for key, value in existing.items()} | {
                        "batch_number": spreadsheet_literal(batch["batch_number"]),
                        "expiry_date": batch["expiry_date"], "counted_quantity": _decimal(batch["quantity"], allow_negative=False),
                    })
                continue
            existing["counted_quantity"] = _decimal(review.get("counted_quantity"), allow_negative=False)
        writer.writerow({key: spreadsheet_literal(value) for key, value in existing.items()})
    return "\ufeff" + stream.getvalue()


def _digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":"), default=str).encode()).hexdigest()


def _group_rows(rows):
    grouped = defaultdict(list)
    invalid = []
    for number, row in enumerate(rows, 2):
        reported = row.get("_source_row")
        if isinstance(reported, int) and not isinstance(reported, bool) and 1 <= reported <= 2147483647:
            number = reported
        code = row.get("item_code", "")
        code = code.strip() if isinstance(code, str) else ""
        problems = []
        if row.keys() - (set(OPENING_COLUMNS) | {"_source_row"}):
            problems.append("Use the column headings in the opening-stock template.")
        if any(not isinstance(value, str) or len(value) > 4000 or "\x00" in value
               for key, value in row.items() if key != "_source_row"):
            problems.append("Cells must be text of up to 4,000 characters.")
        if not code or len(code) > 120:
            invalid.append({"row": number, "code": "", "status": "CORRECT", "issues": ["Enter an item code of up to 120 characters."]})
            continue
        clean = {key: value.strip() for key, value in row.items() if isinstance(value, str)}
        grouped[code.casefold()].append((number, clean, problems))
    return grouped, invalid


def _review_for(entries, item, branch_id, location_id):
    """Capture supplied fields and preserve saved values when a cell is blank."""
    from apps.medicines.api.onboarding import ReviewInput

    review = dict(item.review) if item else {}
    original_unit = review.get("sales_unit")
    existing_branch = review.get("opening_branch")
    if existing_branch and existing_branch != str(branch_id):
        raise ValidationError("This opening row belongs to a different branch.")

    value_columns = ("item_name", "expected_updated_at", *REVIEW_COLUMNS)
    supplied = {}
    for column in value_columns:
        values = {line.get(column) for _, line, _ in entries if line.get(column)}
        if len(values) > 1:
            raise ValidationError(f"Use the same {column} for all batches of this item.")
        if values:
            supplied[column] = values.pop()
    if original_unit and supplied.get("sales_unit") and supplied["sales_unit"].casefold() != original_unit.casefold():
        for key in ("counted_quantity", "counted_on", "batches", "confirmed_cost", "confirmed_price", "opening_sku_code"):
            review.pop(key, None)
    if review.get("item_kind") and supplied.get("item_kind") and supplied["item_kind"] != review["item_kind"]:
        for key in ("counted_quantity", "counted_on", "batches", "opening_sku_code", "master_catalogue_code"):
            review.pop(key, None)
    review.update({field: supplied[column] for column, field in REVIEW_COLUMNS.items() if column in supplied})
    review.update(opening_branch=str(branch_id), opening_quarantine=str(location_id))
    pending = []
    if any(any(line.get(column) for column in COUNT_COLUMNS) for _, line, _ in entries):
        counts, dates, batches, seen_batches = [], set(), [], set()
        for number, line, _ in entries:
            try:
                count = _decimal(line.get("counted_quantity"), allow_negative=False)
            except (ArithmeticError, ValueError) as exc:
                raise ValidationError(f"Row {number}: Enter a nonnegative count with up to four decimals.") from exc
            if count is None:
                pending.append(f"Row {number}: Enter a verified physical quantity.")
            else:
                counts.append(Decimal(count))
            if line.get("counted_on"):
                dates.add(line["counted_on"])
            else:
                pending.append(f"Row {number}: Enter the count date.")
            batch, expiry = line.get("batch_number"), line.get("expiry_date")
            if batch and expiry and count is not None and Decimal(count) > 0:
                if batch.casefold() in seen_batches:
                    raise ValidationError(f"Row {number}: A batch number repeats for this item.")
                seen_batches.add(batch.casefold())
                batches.append({"batch_number": batch, "expiry_date": expiry, "quantity": count})
            elif batch or expiry or len(entries) > 1:
                pending.append(f"Row {number}: Enter a distinct actual batch, expiry and positive quantity.")
        if len(dates) > 1:
            raise ValidationError("All batches for an item must have the same physical count date.")
        if not pending and _batch_totals_disagree(review) and review.get("counted_on") in dates:
            def entries_by_lot(rows):
                return sorted((b["batch_number"], b["expiry_date"] or "", Decimal(str(b["quantity"]))) for b in rows)

            if entries_by_lot(batches) == entries_by_lot(review["batches"]):
                raise ValidationError("The saved physical count and batch totals disagree. Reconcile the verified count or batch quantities in HQ.")
        # Incomplete observations must not become an apparent zero or reuse an old count.
        review.update(counted_on=next(iter(dates), None), counted_quantity=None, batches=batches)
        if not pending:
            review["counted_quantity"] = str(sum(counts, Decimal(0)))
    validator = ReviewInput(data=review)
    if not validator.is_valid():
        fields = ", ".join(validator.errors)
        raise ValidationError(f"Correct the invalid values for {fields}. Use YYYY-MM-DD for dates.")
    return dict(validator.data), supplied, pending


def _stage_from_review(item, actor, reason, count_evidence):
    review = item.review
    sku = None
    code = review.get("opening_sku_code", "")
    if code:
        sku = CommercialSKU.all_objects.filter(tenant_id=item.tenant_id, sku_code=code).first()
        if sku is None:
            raise ValidationError("The governed SKU code does not match a SKU in this tenant.")
    return stage_opening_setup(
        item=item, actor=actor, expected_updated_at=item.updated_at.isoformat(), count_evidence=count_evidence,
        values={
            "sku_id": str(sku.pk) if sku else None,
            "branch_id": review["opening_branch"], "quarantine_location_id": review["opening_quarantine"],
            "product_match_confirmed": True, "unit_match_confirmed": True,
            "storage_requirement": review["opening_storage"], "tax_inclusive": review["opening_tax_inclusive"],
            "reason": reason,
        },
    )


@transaction.atomic
def process_opening_file(*, tenant_id, actor, rows, source_filename, branch_id, quarantine_location_id, reason, preview_token=None):
    if tenant_id is None:
        raise PermissionDenied("Select a tenant workspace.")
    _require(actor, tenant_id, "inventory.manage", "catalogue.manage", "pricing.price_book.manage")
    require_branch_access(actor, branch_id)
    tenant = Tenant.objects.select_for_update().filter(pk=tenant_id, status=Tenant.STATUS_ACTIVE).first()
    if tenant is None:
        raise ValidationError("An active tenant workspace is required.")
    _storage(tenant.pk, branch_id, quarantine_location_id, quarantine=True)
    code = "OPEN-" + _digest([str(tenant_id), str(branch_id), str(quarantine_location_id), reason, rows])
    prior = LegacyCatalogueImport.all_objects.filter(tenant=tenant, code=code).first()
    if prior:
        if not preview_token:
            return {**prior.provenance["result"], "replayed": True}
        if preview_token != prior.provenance["result"]["preview_token"]:
            raise StaleSetupReview("Preview the current file before importing.")
        return {**prior.provenance["result"], "replayed": True}

    count_evidence = opening_count_evidence(tenant, branch_id, lock_stock=True)
    groups, outcomes = _group_rows(rows)
    matches = defaultdict(set)
    existing = {}
    queryset = LegacyCatalogueItem.all_objects.filter(tenant=tenant).filter(
        ~Q(review__has_key="discarded") | Q(review__discarded=False),
    ).values_list("id", "legacy_code", "proposed_sku_code")
    for item_id, legacy_code, sku_code in queryset:
        for key in {legacy_code.casefold(), sku_code.casefold()} & groups.keys():
            matches[key].add(item_id)
    targets = {item_id for ids in matches.values() for item_id in ids}
    for item in LegacyCatalogueItem.all_objects.select_for_update().filter(tenant=tenant, pk__in=targets).order_by("id"):
        existing[item.pk] = item
    versions = [(str(item.pk), item.updated_at.isoformat()) for item in existing.values()]
    locked = TenantItemCatalogueControl.all_objects.filter(tenant=tenant, is_locked=True).exists()
    batch = LegacyCatalogueImport.all_objects.create(
        tenant=tenant, code=code, source_date=timezone.localdate(), imported_by=actor,
        provenance={"format": "VERIFIED_OPENING_STOCK_V1", "source_filename": source_filename, "branch_id": str(branch_id)},
    )
    seen = set()
    for key, entries in sorted(groups.items()):
        number, first, _ = entries[0]
        display_code = first["item_code"]
        result = {"row": number, "code": display_code, "status": "CORRECT", "issues": []}
        outcomes.append(result)
        try:
            issues = [problem for _, _, problems in entries for problem in problems]
            if issues:
                raise ValidationError(issues)
            ids = matches[key]
            if len(ids) > 1 or ids & seen:
                raise ValidationError("The code matches more than one opening row in the file or tenant. Resolve the duplicate.")
            seen.update(ids)
            item = existing[next(iter(ids))] if ids else None
            if item and item.completion:
                if item.completion.get("branch_id") != str(branch_id):
                    raise ValidationError("This opening row was staged for another branch.")
                result["status"] = "ALREADY_STAGED"
                continue
            if item and item.review.get("excluded"):
                raise ValidationError("The item was excluded from opening setup. Review that decision in HQ.")
            review, supplied, pending = _review_for(entries, item, branch_id, quarantine_location_id)
            if item and supplied.get("expected_updated_at"):
                try:
                    expected = parse_datetime(supplied["expected_updated_at"])
                except ValueError:
                    expected = None
                if expected != item.updated_at:
                    raise ValidationError("Saved details changed since the template was downloaded. Use the latest template for this item.")
            name = supplied.get("item_name", "")
            if item and name:
                known_names = (item.source_name, item.display_name)
                matches_name = any(name.casefold() in (value.strip().casefold(), spreadsheet_literal(value).strip().casefold())
                                   for value in known_names)
                if not matches_name:
                    raise ValidationError("The item name differs from the catalogue row with this code.")
            if not item and (locked or not name or len(name) > 255):
                raise ValidationError("Unlock the item list before adding new codes." if locked else "Enter an item name of up to 255 characters.")
            reference = review["master_catalogue_code"]
            if reference and not Medicine.all_objects.filter(is_global=True, tenant__isnull=True, code=reference).exists():
                review["master_catalogue_code"] = item.review.get("master_catalogue_code", "") if item else ""
                pending.append("Verify the supplied national medicine code against the national catalogue.")
            if review["counted_on"] and review["counted_on"] > timezone.localdate().isoformat():
                raise ValidationError("A physical count cannot be dated in the future.")
            if item is None:
                item = LegacyCatalogueItem.all_objects.create(
                    tenant=tenant, import_batch=batch, source_key=display_code, source_row=number,
                    legacy_code=display_code, proposed_sku_code=display_code, source_name=name,
                    source_uom=review["sales_unit"], source_cost=review.get("confirmed_cost") or 0,
                    source_price=review.get("confirmed_price") or 0, source_quantity=0,
                    source_product={"format": "VERIFIED_OPENING_STOCK_V1", "filename": source_filename, "raw": [line for _, line, _ in entries]},
                )
            item = save_review(item=item, actor=actor, review=review, expected_updated_at=item.updated_at.isoformat())
            if item.review.get("master_catalogue_code") and not item.review.get("national_match_issue"):
                result["national_medicine_code"] = item.review["master_catalogue_code"]
            if item.review.get("item_kind") == "MEDICINE" and not item.review.get("opening_sku_code"):
                pending.append("Link the exact active medicine SKU for the verified selling pack.")
            if not item.review.get("opening_storage"):
                pending.append("Confirm the storage requirement.")
            if "opening_tax_inclusive" not in item.review:
                pending.append("Confirm whether the selling price includes tax.")
            result["status"] = "PENDING"
            result["issues"] = list(dict.fromkeys(pending + missing_details(
                item, previous_count=count_confirmation(item, count_evidence),
            )))
            if result["issues"]:
                continue
            staged = _stage_from_review(item, actor, reason, count_evidence)
            result["status"] = "STAGED" if staged.completion["phase"] == "QUARANTINED" else "PRICE_REVIEW"
            if preview_token:
                result["price_version_id"] = staged.completion["price_version_id"]
        except ValidationError as exc:
            result["issues"] = list(exc.messages)

    outcomes.sort(key=lambda result: result["row"])
    token = _digest([code, versions, [{key: value for key, value in row.items() if key != "price_version_id"} for row in outcomes]])
    result = {
        "preview_token": token, "dry_run": not preview_token, "replayed": False, "items": outcomes,
        "staged": sum(row["status"] in {"STAGED", "PRICE_REVIEW"} for row in outcomes),
        "pending": sum(row["status"] == "PENDING" for row in outcomes),
        "corrections": sum(row["status"] == "CORRECT" for row in outcomes),
    }
    if not preview_token:
        transaction.set_rollback(True)
    elif token != preview_token:
        raise StaleSetupReview("The opening setup changed. Preview the file again before applying it.")
    else:
        batch.provenance["result"] = result
        batch.save(update_fields=["provenance"])
        emit_event(tenant_id=tenant.pk, aggregate_type="LEGACY_CATALOGUE_SETUP", aggregate_id=str(batch.pk),
                   event_type="OpeningStockFileApplied", payload={"branch_id": str(branch_id), "reason": reason,
                   "actor_id": str(actor.pk), "staged": result["staged"], "pending": result["pending"], "corrections": result["corrections"]})
    return result


@transaction.atomic
def release_opening_file_stock(*, tenant_id, actor, branch_id, quarantine_location_id, destination_location_id, reason,
                               preview_token=None, selected_ids=()):
    if tenant_id is None:
        raise PermissionDenied("Select a tenant workspace.")
    _require(actor, tenant_id, "inventory.manage", "quality.release")
    require_branch_access(actor, branch_id)
    if not Tenant.objects.select_for_update().filter(pk=tenant_id, status=Tenant.STATUS_ACTIVE).first():
        raise ValidationError("An active tenant workspace is required.")
    _storage(tenant_id, branch_id, quarantine_location_id, quarantine=True)
    _storage(tenant_id, branch_id, destination_location_id, quarantine=False)
    items = list(LegacyCatalogueItem.all_objects.select_for_update().filter(
        tenant_id=tenant_id, completion__phase="QUARANTINED",
        completion__quarantine_location_id=str(quarantine_location_id), completion__branch_id=str(branch_id),
    ).order_by("id")[:5001])
    if len(items) > 5000:
        raise ValidationError("This location has more than 5,000 pending items. Use individual release until the group is smaller.")
    versions = [(str(item.pk), item.updated_at.isoformat()) for item in items]
    outcomes = []
    selected = {str(item_id) for item_id in selected_ids}
    if preview_token and not selected:
        raise ValidationError("Select the inspected items to release.")
    for item in items:
        item_id = str(item.pk)
        result = {
            "id": item_id, "code": item.completion["sku_code"], "name": item.display_name, "status": "READY",
            "issues": [], "counted_quantity": item.review.get("counted_quantity", ""),
            "sales_unit": item.review.get("sales_unit", ""), "batches": item.review.get("batches", []),
        }
        try:
            with transaction.atomic():
                release_opening_setup(
                    item=item, actor=actor, expected_updated_at=item.updated_at.isoformat(),
                    destination_location_id=destination_location_id, reason=reason,
                )
                if not preview_token or item_id not in selected:
                    transaction.set_rollback(True)
        except ValidationError as exc:
            result.update(status="BLOCKED", issues=list(exc.messages))
        outcomes.append(result)
    token = _digest([str(actor.pk), str(destination_location_id), reason, versions, outcomes])
    eligible = {row["id"] for row in outcomes if row["status"] == "READY"}
    if preview_token and (preview_token != token or not selected <= eligible):
        raise StaleSetupReview("The stock or approvals changed. Preview the release again.")
    if preview_token:
        for row in outcomes:
            if row["id"] in eligible - selected:
                row["status"] = "SKIPPED"
    return {
        "preview_token": token, "dry_run": not preview_token, "items": outcomes,
        "ready": len(selected if preview_token else eligible),
    }
