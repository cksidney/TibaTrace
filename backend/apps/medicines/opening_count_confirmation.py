"""Confirm saved opening observations with auditable branch evidence."""
import hashlib
import json
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from apps.audit.models import AuditEvent
from apps.audit.service import log_audit
from apps.inventory.custody_lock import lock_custody
from apps.inventory.models import InventoryLedgerEntry, InventoryLocation
from apps.medicines.onboarding_models import LegacyCatalogueItem
from apps.organizations.models import Location
from apps.pos_shift.business_days import require_branch_access
from apps.tenancy.models import Tenant

ACTION = "OPENING_PRIOR_DAY_COUNTS_ATTESTED"
APPROVED_COUNT_DATES = "opening_count_confirmation_dates"


def opening_count_dates(tenant):
    try:
        zone = ZoneInfo(tenant.time_zone)
    except ZoneInfoNotFoundError:
        zone = timezone.get_default_timezone()
    today = timezone.localtime(timezone=zone).date()
    previous = today - timedelta(days=1)
    return previous.isoformat(), datetime.combine(previous, time.min, zone), datetime.combine(today, time.min, zone)


def _configured_count_dates(tenant, today):
    dates = set()
    configured = (tenant.metadata or {}).get(APPROVED_COUNT_DATES)
    if isinstance(configured, list):
        for value in configured:
            try:
                counted_on = date.fromisoformat(value)
            except (TypeError, ValueError):
                continue
            if counted_on < today:
                dates.add(counted_on.isoformat())
    return dates


def _approved_count_dates(tenant, yesterday, today):
    return {yesterday} | _configured_count_dates(tenant, today)


def _quantity(value):
    return str(Decimal(str(value)).quantize(Decimal("0.0001")))


def _fingerprint(item):
    review = item.review
    lots = sorted(
        (batch["batch_number"], batch["expiry_date"], _quantity(batch["quantity"]))
        for batch in review.get("batches", [])
    )
    values = (str(item.pk), review.get("counted_on"), _quantity(review["counted_quantity"]),
              review.get("sales_unit"), review.get("pack_description"), lots)
    return hashlib.sha256(json.dumps(values).encode()).hexdigest()


def count_confirmation(item, evidence):
    review = item.review
    if not evidence or review.get("counted_quantity") is None:
        return None
    record = evidence.get(str(item.pk))
    if not record or review.get("counted_on") != record["counted_on"]:
        return None
    if review.get("opening_branch") not in (None, "", record["branch_id"]):
        return None
    return record if _fingerprint(item) == record["digest"] else None


def _stock_has_moved(tenant_id, branch_id, earliest):
    return InventoryLedgerEntry.all_objects.filter(
        tenant_id=tenant_id, branch_id=branch_id,
    ).filter(Q(effective_timestamp__gte=earliest) | Q(transaction_timestamp__gte=earliest)).exclude(
        Q(source_document_type="LEGACY_OPENING_SETUP", entry_type=InventoryLedgerEntry.EntryType.RECEIPT)
        | Q(source_document_type="LEGACY_OPENING_RELEASE",
            entry_type__in=(InventoryLedgerEntry.EntryType.TRANSFER_IN, InventoryLedgerEntry.EntryType.TRANSFER_OUT))
        | Q(entry_type__in=(InventoryLedgerEntry.EntryType.RESERVATION, InventoryLedgerEntry.EntryType.RESERVATION_RELEASE)),
    ).exists()


def _lock_branch_stock(tenant_id, branch_ids):
    lock_custody(InventoryLocation.all_objects.filter(
        tenant_id=tenant_id, branch_id__in=branch_ids,
    ).values_list("pk", flat=True), posting_stocktake=True)


def opening_count_evidence(tenant, branch_id=None, *, lock_stock=False):
    """Read unaltered attestations for HQ setup and custody posting."""
    if tenant is None:
        return {}
    yesterday, _, start_today = opening_count_dates(tenant)
    configured_dates = _configured_count_dates(tenant, start_today.date())
    entries = AuditEvent.all_objects.filter(
        tenant=tenant, action=ACTION, model_name="Location", outcome="SUCCESS",
        metadata__counted_on__in={yesterday} | configured_dates,
    ).filter(
        Q(created_at__gte=start_today) | Q(metadata__counted_on__in=configured_dates),
    )
    if branch_id:
        entries = entries.filter(object_id=str(branch_id))
    latest = {}
    for entry in entries.order_by("-created_at", "-pk"):
        latest.setdefault((entry.object_id, entry.metadata["counted_on"]), entry)
    if not latest:
        return {}
    branch_ids = {branch_key for branch_key, _ in latest}
    if lock_stock:
        _lock_branch_stock(tenant.pk, branch_ids)
    branches = {str(pk): name for pk, name in Location.all_objects.filter(
        tenant=tenant, pk__in=branch_ids, status="ACTIVE",
    ).values_list("pk", "name")}
    result = {}
    for (key, counted_on), event in latest.items():
        earliest = datetime.combine(date.fromisoformat(counted_on), time.min, start_today.tzinfo)
        if key not in branches or _stock_has_moved(tenant.pk, key, earliest):
            continue
        for item_id, digest in event.metadata["items"].items():
            result.setdefault(item_id, {
                "branch_id": key, "branch": branches[key], "counted_on": counted_on, "digest": digest,
                "confirmed_at": event.created_at.isoformat(), "event_id": str(event.pk),
            })
    return result


@transaction.atomic
def confirm_previous_opening_counts(*, tenant_id, actor, branch_id, expected_count_date, reason):
    if not tenant_id or not actor.is_active or not actor.has_capability("inventory.manage", tenant_id=tenant_id):
        raise PermissionDenied("Inventory management access is required to confirm an opening count.")
    require_branch_access(actor, branch_id)
    tenant = Tenant.objects.select_for_update().filter(pk=tenant_id, status=Tenant.STATUS_ACTIVE).first()
    if tenant is None:
        raise ValidationError("Select an active tenant.")
    branch = Location.all_objects.filter(tenant=tenant, pk=branch_id, status="ACTIVE").first()
    if branch is None:
        raise ValidationError("Select an active branch in this tenant.")
    reason = reason.strip()
    if not reason:
        raise ValidationError("Record who verified the previous count and confirmed that stock has not moved.")
    yesterday, _, start_today = opening_count_dates(tenant)
    counted_on = expected_count_date
    if counted_on not in _approved_count_dates(tenant, yesterday, start_today.date()):
        raise ValidationError("Enter yesterday’s count date or an earlier count date specifically approved for this tenant.")
    earliest = datetime.combine(date.fromisoformat(counted_on), time.min, start_today.tzinfo)
    _lock_branch_stock(tenant.pk, [branch.pk])
    if _stock_has_moved(tenant.pk, branch.pk, earliest):
        raise ValidationError("HQ found stock movements after the start of the count date. Reconcile those movements before staging.")

    active_branches = Location.all_objects.filter(tenant=tenant, status="ACTIVE")
    branch_scope = Q(review__opening_branch=str(branch.pk))
    if not active_branches.exclude(pk=branch.pk).exists():
        branch_scope |= Q(review__opening_branch="") | ~Q(review__has_key="opening_branch")
    items = LegacyCatalogueItem.all_objects.filter(tenant=tenant, completion={}, review__counted_on=counted_on).filter(
        branch_scope, ~Q(review__has_key="discarded") | Q(review__discarded=False),
        ~Q(review__has_key="excluded") | Q(review__excluded=False),
    )
    fingerprints = {}
    skipped = 0
    for item in items.order_by("pk"):
        review = item.review
        raw = review.get("counted_quantity")
        lots = review.get("batches", [])
        if raw is None or (lots and sum((Decimal(batch["quantity"]) for batch in lots), Decimal(0)) != Decimal(raw)):
            skipped += 1
            continue
        fingerprints[str(item.pk)] = _fingerprint(item)
    if not fingerprints:
        raise ValidationError("There are no eligible saved counts for this branch on the selected date.")

    prior = AuditEvent.all_objects.filter(
        tenant=tenant, action=ACTION, model_name="Location", object_id=str(branch.pk), outcome="SUCCESS",
        created_at__gte=start_today, metadata__counted_on=counted_on,
    ).order_by("-created_at", "-pk").first()
    if prior and prior.actor_id == actor.pk and prior.metadata["items"] == fingerprints and prior.metadata["reason"] == reason:
        event = prior
    else:
        event = log_audit(
            tenant_id=tenant.pk, actor_id=actor.pk, action=ACTION, model_name="Location", object_id=branch.pk,
            metadata={"counted_on": counted_on, "items": fingerprints, "skipped": skipped, "reason": reason},
        )
    return {"counted_on": counted_on, "confirmed": len(fingerprints), "skipped": skipped,
            "event_id": str(event.pk), "branch_id": str(branch.pk)}
