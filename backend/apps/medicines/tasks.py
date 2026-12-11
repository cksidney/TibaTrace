from celery import shared_task
from django.db import OperationalError
from redis.exceptions import RedisError

from apps.core.tenant_context import reset_current_tenant_id, set_current_tenant_id
from apps.medicines.national_matching import pending_items, reconcile_tenant_references
from apps.tenancy.models import Tenant


@shared_task(ignore_result=True)
def dispatch_national_catalogue_matching():
    for tenant_id in pending_items().filter(tenant__status=Tenant.STATUS_ACTIVE).order_by().values_list("tenant_id", flat=True).distinct().iterator():
        match_tenant_national_catalogue.delay(str(tenant_id))


@shared_task(ignore_result=True, autoretry_for=(OperationalError, RedisError), retry_backoff=True, max_retries=3)
def match_tenant_national_catalogue(tenant_id):
    if not tenant_id:
        raise ValueError("A tenant is required for catalogue matching.")
    tenant = Tenant.objects.filter(pk=tenant_id, status=Tenant.STATUS_ACTIVE).first()
    if tenant is None:
        return {"linked": 0, "suggested": 0}
    token = set_current_tenant_id(tenant.pk)
    try:
        return reconcile_tenant_references(tenant)
    finally:
        reset_current_tenant_id(token)
