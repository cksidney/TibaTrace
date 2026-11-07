"""Versioned tenant lock for imported item identity lists."""
import hashlib
import json

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from apps.audit.service import log_audit
from apps.medicines.onboarding_models import LegacyCatalogueItem, TenantItemCatalogueControl
from apps.tenancy.models import Tenant


def _require_catalogue_authority(actor, tenant_id):
    if not actor.is_active or not actor.has_capability("catalogue.manage", tenant_id=tenant_id):
        raise PermissionDenied("Catalogue management permission is required to lock the tenant item list.")


def catalogue_lock_state(tenant_id):
    control = TenantItemCatalogueControl.all_objects.filter(tenant_id=tenant_id).first()
    if control is None:
        return {"is_locked": False, "version": 0, "item_count": 0, "content_sha256": "", "locked_at": None}
    return {
        "is_locked": control.is_locked,
        "version": control.version,
        "item_count": control.item_count,
        "content_sha256": control.content_sha256,
        "locked_at": control.locked_at.isoformat() if control.locked_at else None,
    }


def _source_snapshot(tenant_id):
    rows = (LegacyCatalogueItem.all_objects.filter(tenant_id=tenant_id)
            .filter(~Q(review__has_key="discarded") | Q(review__discarded=False))
            .order_by("import_batch_id", "source_row", "id")
            .values_list("import_batch_id", "source_row", "source_key", "legacy_code", "proposed_sku_code",
                         "source_name", "source_uom", "source_product"))
    digest = hashlib.sha256()
    count = 0
    for row in rows.iterator(chunk_size=1000):
        digest.update(json.dumps(row, sort_keys=True, separators=(",", ":"), ensure_ascii=False, default=str).encode())
        digest.update(b"\n")
        count += 1
    return count, digest.hexdigest()


@transaction.atomic
def set_catalogue_lock(*, tenant_id, actor, action, reason=""):
    _require_catalogue_authority(actor, tenant_id)
    # Import writes and lock changes serialize on the tenant row.
    tenant = Tenant.objects.select_for_update().get(pk=tenant_id)
    control = (TenantItemCatalogueControl.all_objects.select_for_update()
               .filter(tenant_id=tenant.pk).first())
    if control is None:
        control = TenantItemCatalogueControl(tenant=tenant)
    reason = str(reason or "").strip()
    if not reason:
        raise ValidationError("Enter the approval reason for this catalogue change.")

    if action == "lock":
        if control.is_locked:
            return control
        count, digest = _source_snapshot(tenant.pk)
        if count == 0:
            raise ValidationError("Import and review the tenant item list before locking it.")
        control.is_locked = True
        control.version += 1
        control.item_count = count
        control.content_sha256 = digest
        control.locked_at = timezone.now()
        control.locked_by = actor
        control.change_reason = reason
        control.save()
        log_audit(tenant_id=tenant.pk, actor_id=actor.pk, action="TENANT_ITEM_CATALOGUE_LOCKED",
                  model_name="TenantItemCatalogueControl", object_id=control.pk,
                  metadata={"version": control.version, "item_count": count, "content_sha256": digest, "reason": reason})
        return control

    if action == "unlock":
        if not control.pk or not control.is_locked:
            raise ValidationError("The tenant item list is not locked.")
        previous = {"version": control.version, "item_count": control.item_count, "content_sha256": control.content_sha256}
        control.is_locked = False
        control.change_reason = reason
        control.save(update_fields=["is_locked", "change_reason", "updated_at"])
        log_audit(tenant_id=tenant.pk, actor_id=actor.pk, action="TENANT_ITEM_CATALOGUE_UNLOCKED",
                  model_name="TenantItemCatalogueControl", object_id=control.pk,
                  metadata={**previous, "reason": reason})
        return control

    raise ValidationError("Choose lock or unlock.")
