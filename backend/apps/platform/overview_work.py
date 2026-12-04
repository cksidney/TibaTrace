"""Read-only drilldowns for the same work counted on the HQ overview."""
from collections import defaultdict
from dataclasses import dataclass

from django.core.paginator import Paginator
from django.db.models import Q, QuerySet
from django.utils.cache import patch_cache_control
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.audit.service import log_audit
from apps.inventory.models import InventoryBatch
from apps.inventory.recalls.models import RegulatoryTenantImpact
from apps.platform.navigation_access import TENANT_VIEWS
from apps.pos_shift.models import RegisterSession, ShiftReport
from apps.prescription.models import Prescription
from apps.procurement.models import PurchaseOrder
from apps.sales.models import SalesOrder


@dataclass(frozen=True)
class OverviewQueue:
    label: str
    detail: str
    href: str
    workflow: str
    tone: str
    capabilities: tuple[str, ...]
    queryset: QuerySet
    reference: str
    state: str
    context: str


INVENTORY = InventoryBatch.QualityStatus
PO = PurchaseOrder.Status
ORDER = SalesOrder.Status
RECALL = RegulatoryTenantImpact.ImpactState
PRESCRIPTION_READ = ("prescriptions.read", "dispensing.read")
CASH_READ = TENANT_VIEWS["cash"]

QUEUES = {
    "recalls": OverviewQueue(
        "Recall response", "Assess affected stock, record evidence or complete release.",
        "#regulatory/tenant", "Open tenant response", "rose", TENANT_VIEWS["regulatory"],
        RegulatoryTenantImpact.all_objects.filter(state__in=(RECALL.PENDING, RECALL.QUARANTINED, RECALL.UNDER_REVIEW, RECALL.RESOLVED)),
        "alert__alert_reference", "state", "alert__title",
    ),
    "missing-z": OverviewQueue(
        "Missing final Z reports", "Closing or closed sessions still need final cash reconciliation.",
        "#cash/unclosed", "Open missing Z reports", "rose", CASH_READ,
        RegisterSession.all_objects.filter(state__in=("CLOSING", "CLOSED")).exclude(reports__report_type=ShiftReport.TYPE_Z),
        "register__code", "state", "register__location__name",
    ),
    "quality-holds": OverviewQueue(
        "Inventory quality holds", "Quarantined batches awaiting review or disposition.",
        "#inventory/batches", "Open batches and expiries", "rose", TENANT_VIEWS["inventory"],
        InventoryBatch.all_objects.filter(quality_status=INVENTORY.QUARANTINED),
        "manufacturer_batch_number", "quality_status", "sku__display_name",
    ),
    "prescriptions": OverviewQueue(
        "Prescription workflow", "Prescriptions progressing through review or dispensing.",
        "#clinical/prescriptions", "Open prescription review", "amber", PRESCRIPTION_READ,
        Prescription.all_objects.exclude(status__in=("CANCELLED", "CLOSED", "COMPLETED", "DISPENSED", "EXPIRED", "REJECTED", "SUPPLIED")),
        "prescription_number", "status", "location__name",
    ),
    "purchase-orders": OverviewQueue(
        "Open purchase orders", "Submitted orders awaiting approval, dispatch to the supplier or receipt.",
        "#operations/orders", "Open purchase orders", "amber", TENANT_VIEWS["operations"],
        PurchaseOrder.all_objects.filter(status__in=(PO.SUBMITTED, PO.APPROVED, PO.SENT, PO.ACKNOWLEDGED, PO.PARTIALLY_RECEIVED)),
        "po_number", "status", "ordering_branch__name",
    ),
    "sales-orders": OverviewQueue(
        "Open sales orders", "Orders at review, allocation or fulfilment stages.",
        "#commerce/orders", "Open sales orders", "amber", TENANT_VIEWS["commerce"],
        SalesOrder.all_objects.exclude(status__in=(ORDER.DRAFT, ORDER.CLOSED, ORDER.CANCELLED, ORDER.DELIVERED, ORDER.REJECTED)),
        "order_number", "status", "branch__name",
    ),
    "open-tills": OverviewQueue(
        "Tills still trading", "Open register sessions that need cash oversight.",
        "#cash/sessions", "Open register sessions", "amber", CASH_READ,
        RegisterSession.all_objects.filter(state="OPEN"),
        "register__code", "state", "register__location__name",
    ),
}


def overview_queue_source(queue, tenant_id, capabilities, *, is_owner):
    if "*" not in capabilities and not capabilities.intersection(queue.capabilities):
        return None
    if tenant_id:
        return queue.queryset.filter(tenant_id=tenant_id)
    if is_owner:
        return queue.queryset.filter(tenant_id__isnull=False)
    return None


def overview_attention(tenant_id, capabilities, *, is_owner):
    rows = []
    for key, queue in QUEUES.items():
        source = overview_queue_source(queue, tenant_id, capabilities, is_owner=is_owner)
        if source is not None:
            rows.append({
                "key": key, "label": queue.label, "detail": queue.detail, "href": queue.href,
                "workflow": queue.workflow, "tone": queue.tone, "value": source.count(),
            })
    return rows


class OverviewWorkItemSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    tenant_id = serializers.UUIDField()
    tenant_name = serializers.CharField()
    reference = serializers.CharField()
    status = serializers.CharField()
    context = serializers.CharField()
    updated_at = serializers.DateTimeField()


class OverviewQueuePageSerializer(serializers.Serializer):
    count = serializers.IntegerField()
    page = serializers.IntegerField()
    results = OverviewWorkItemSerializer(many=True)


class HQOverviewQueueView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(responses=OverviewQueuePageSerializer)
    def get(self, request, queue):
        definition = QUEUES.get(queue)
        if definition is None:
            raise NotFound("This Overview queue does not exist.")
        actor = request.user
        tenant_id = getattr(request, "tenant_id", None) or actor.tenant_id
        capabilities = actor.effective_capabilities(tenant_id=tenant_id)
        source = overview_queue_source(
            definition, tenant_id, capabilities,
            is_owner=actor.is_superuser or actor.is_platform_admin,
        )
        if source is None:
            raise PermissionDenied("You do not have access to this Overview queue.")
        search = request.query_params.get("search", "").strip()[:160]
        for term in search.split()[:10]:
            source = source.filter(
                Q(**{f"{definition.reference}__icontains": term})
                | Q(**{f"{definition.context}__icontains": term})
                | Q(**{f"{definition.state}__icontains": term.replace('-', '_')})
                | Q(tenant__name__icontains=term)
            )
        values = source.order_by("-updated_at", "pk").values(
            "pk", "tenant_id", "tenant__name", "updated_at", definition.reference, definition.state, definition.context,
        )
        page = Paginator(values, 8).get_page(request.query_params.get("page", "1"))
        records = list(page.object_list)
        if queue == "prescriptions":
            records_by_tenant = defaultdict(list)
            for record in records:
                records_by_tenant[record["tenant_id"]].append(str(record["pk"]))
            if tenant_id and not records_by_tenant:
                records_by_tenant[tenant_id] = []
            for scope, record_ids in records_by_tenant.items():
                log_audit(tenant_id=scope, actor_id=actor.pk, action="OVERVIEW_PRESCRIPTION_QUEUE_VIEWED",
                          model_name="Prescription", object_id="", metadata={"record_ids": record_ids})
        response = Response({
            "count": page.paginator.count,
            "page": page.number,
            "results": [{
                "id": str(row["pk"]), "tenant_id": str(row["tenant_id"]), "tenant_name": row["tenant__name"],
                "reference": row[definition.reference], "status": row[definition.state],
                "context": row[definition.context], "updated_at": row["updated_at"],
            } for row in records],
        })
        patch_cache_control(response, private=True, no_store=True)
        return response
