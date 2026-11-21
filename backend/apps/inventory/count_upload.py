import csv
import io
from decimal import Decimal

from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone

from apps.inventory.models import (
    InventoryBalance,
    InventoryBatch,
    InventoryLedgerEntry,
    InventoryLocation,
    StocktakeCount,
    StocktakeSession,
)
from apps.inventory.reconciliation import PHYSICAL_TYPES
from apps.inventory.services import StocktakeService
from apps.medicines.models import CommercialSKU

COLUMNS = [
    "session_id",
    "location_id",
    "location_name",
    "sku_id",
    "sku_code",
    "sku_name",
    "stock_unit",
    "batch_id",
    "batch_number",
    "batch_expiry",
    "counted_quantity",
    "reason",
]


def _write_row(writer, values):
    writer.writerow(["'" + value if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")) else value for value in values])


def stocktake_template(session):
    if session.status != "OPEN":
        raise ValidationError("Download a count sheet only for an open stocktake.")
    if session.scope == "FULL" and not isinstance(session.scope_snapshot, list):
        raise ValidationError("This full stocktake has no opening snapshot. Reopen it before counting.")
    rows = (
        InventoryBalance.all_objects.filter(
            tenant_id=session.tenant_id, branch_id=session.branch_id, location__stocktake_sessions=session, on_hand__gt=0,
        )
        .select_related("sku__package_definition", "inventory_batch", "location")
        .order_by("location_id", "sku_id", "inventory_batch_id")
    )
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(COLUMNS)
    candidates = {}
    if session.scope == "FULL":
        for item in session.scope_snapshot:
            key = (item["location_id"], item["sku_id"], item.get("batch_id") or "")
            candidates[key] = {
                "location_id": item["location_id"],
                "location_name": item["location_name"],
                "sku_id": item["sku_id"],
                "sku_code": item["sku_code"],
                "sku_name": item.get("sku_name", ""),
                "stock_unit": item.get("stock_unit", ""),
                "batch_id": item.get("batch_id") or "",
                "batch_number": item.get("batch_number") or "",
                "batch_expiry": item.get("batch_expiry", ""),
            }
    for balance in rows:
        key = (str(balance.location_id), str(balance.sku_id), str(balance.inventory_batch_id or ""))
        candidates[key] = {
            "location_id": str(balance.location_id),
            "location_name": balance.location.name,
            "sku_id": str(balance.sku_id),
            "sku_code": balance.sku.sku_code,
            "sku_name": balance.sku.display_name,
            "stock_unit": balance.sku.package_definition.unit_of_measure,
            "batch_id": str(balance.inventory_batch_id) if balance.inventory_batch_id else "",
            "batch_number": balance.inventory_batch.manufacturer_batch_number if balance.inventory_batch else "",
            "batch_expiry": balance.inventory_batch.expiry_date if balance.inventory_batch else "",
        }
    for item in candidates.values():
        _write_row(writer, [str(session.pk), *(item[name] for name in COLUMNS[1:-2]), "", ""])
    return "\ufeff" + output.getvalue()


def stocktake_report(session):
    if session.status not in {"REVIEW", "POSTED", "CLOSED"}:
        raise ValidationError("Submit the count for review before downloading its reconciliation report.")
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "session_id", "reference", "branch", "scope", "status", "submitted_at", "submitted_by", "posted_at", "approved_by",
        "approval_reason", "line_type", "location", "sku_code", "sku_name", "batch", "stock_unit", "observed_at", "counter",
        "expected_quantity", "first_count", "recount", "counted_quantity", "variance", "final_approved_count", "line_evidence", "ledger_entry_id",
    ])
    prefix = [session.pk, session.document_number, session.branch.name, session.scope, session.status, session.submitted_at,
              session.counted_by.username if session.counted_by_id else "", session.end_time,
              session.approved_by.username if session.approved_by_id else "", session.posting_reason]
    ledger_ids = dict(InventoryLedgerEntry.all_objects.filter(
        tenant_id=session.tenant_id, source_document_type="STOCKTAKE", source_document_id=str(session.pk),
    ).values_list("source_line_id", "pk"))
    counts = StocktakeCount.all_objects.filter(tenant_id=session.tenant_id, session=session).select_related(
        "location", "sku__package_definition", "batch", "counter",
    ).order_by("location__location_code", "sku__sku_code", "batch_id", "created_at")
    for count in counts:
        _write_row(writer, [*prefix, "VOIDED" if count.voided else "COUNT", count.location.location_code,
                            count.sku.sku_code, count.sku.display_name, count.batch.manufacturer_batch_number if count.batch_id else "",
                            count.sku.package_definition.unit_of_measure, count.timestamp, count.counter.username if count.counter_id else "",
                            count.expected_quantity, count.first_count, count.recount, count.counted_quantity, count.variance,
                            count.final_approved_count, count.void_reason if count.voided else count.reason, ledger_ids.get(str(count.pk), "")])
    locations = {str(location.pk): location.location_code for location in InventoryLocation.all_objects.filter(
        tenant_id=session.tenant_id, stocktake_sessions=session,
    )}
    for location_id, evidence in session.empty_location_confirmations.items():
        _write_row(writer, [*prefix, "EMPTY_LOCATION", locations.get(location_id, location_id), "", "", "", "",
                            evidence.get("confirmed_at", ""), evidence.get("actor_id", ""), "", "", "", "", "", "", evidence["reason"], ""])
    return "\ufeff" + output.getvalue()


@transaction.atomic
def upload_counts(*, session, actor, rows, dry_run, observed_at):
    StocktakeService._require_authority(session.tenant_id, actor)
    session = StocktakeSession.all_objects.select_for_update().get(pk=session.pk, tenant_id=session.tenant_id)
    if session.status != "OPEN" or not isinstance(rows, list) or not 0 < len(rows) <= 5000:
        raise ValidationError("Upload 1–5,000 count rows to an open stocktake.")
    opened_at = (session.start_time or session.created_at).replace(microsecond=0)
    if not timezone.is_aware(observed_at) or not opened_at <= observed_at <= timezone.now():
        raise ValidationError("Enter the earliest physical observation time for the uploaded rows, between opening the stocktake and now.")
    seen = set()
    prepared = []
    for index, row in enumerate(rows, 2):
        line = str(row.get("_source_row", ""))
        if len(line) <= 7 and line.isascii() and line.isdecimal() and int(line) >= 2:
            index = int(line)
        try:
            location = InventoryLocation.all_objects.get(
                tenant_id=session.tenant_id,
                pk=row.get("location_id"),
                branch_id=session.branch_id,
                stocktake_sessions=session,
            )
            sku = CommercialSKU.all_objects.get(tenant_id=session.tenant_id, pk=row.get("sku_id"))
            batch = (
                InventoryBatch.all_objects.get(tenant_id=session.tenant_id, pk=row["batch_id"], sku=sku)
                if row.get("batch_id")
                else None
            )
            quantity = Decimal(str(row.get("counted_quantity", "")))
            normalized_quantity = quantity.normalize() if quantity else Decimal(0)
            if (
                str(session.pk) != row.get("session_id")
                or not quantity.is_finite()
                or quantity < 0
                or normalized_quantity.as_tuple().exponent < -4
                or quantity >= Decimal("100000000000")
            ):
                raise ValueError
            if sku.product_kind == "SERVICE" or sku.batch_tracking_required and batch is None:
                raise ValueError
        except (
            ValueError,
            ArithmeticError,
            ValidationError,
            InventoryLocation.DoesNotExist,
            CommercialSKU.DoesNotExist,
            InventoryBatch.DoesNotExist,
        ):
            raise ValidationError(
                f"Row {index}: check session, scoped location/SKU/batch and nonnegative physical count."
            ) from None
        key = (location.pk, sku.pk, batch.pk if batch else None)
        if key in seen:
            raise ValidationError(
                f"Row {index}: duplicate count identity. Combine quantities or use the recount workflow."
            )
        seen.add(key)
        reason = str(row.get("reason", "")).strip()[:1000]
        existing = StocktakeCount.all_objects.filter(
            tenant_id=session.tenant_id, session=session, location=location, sku=sku, batch=batch, voided=False
        ).first()
        if existing and (
            existing.counted_quantity != quantity or existing.reason != reason or existing.counter_id != actor.pk
            or existing.timestamp != observed_at
        ):
            raise ValidationError(
                f"Row {index}: this line has already been counted. Use the audited recount workflow to change it."
            )
        if not existing:
            prepared.append((index, location, sku, batch, quantity, reason))
    if prepared:
        moved = set(InventoryLedgerEntry.all_objects.filter(
            tenant_id=session.tenant_id, branch_id=session.branch_id, entry_type__in=PHYSICAL_TYPES,
            transaction_timestamp__gt=observed_at, location_id__in={row[1].pk for row in prepared},
            sku_id__in={row[2].pk for row in prepared},
        ).order_by().values_list("location_id", "sku_id", "inventory_batch_id").distinct())
        for index, location, sku, batch, _, _ in prepared:
            if (location.pk, sku.pk, batch.pk if batch else None) in moved:
                raise ValidationError(
                    f"Row {index}: stock moved after the declared observation time. Recount it and upload that observation separately."
                )
    if not dry_run:
        for _, location, sku, batch, quantity, reason in prepared:
            StocktakeService.record_count(
                session=session,
                location=location,
                sku=sku,
                batch=batch,
                counted_quantity=quantity,
                counter=actor,
                reason=reason,
                observed_at=observed_at,
            )
    return {
        "dry_run": dry_run,
        "rows": len(rows),
        "new_counts": len(prepared),
        "existing_counts": len(rows) - len(prepared),
    }
