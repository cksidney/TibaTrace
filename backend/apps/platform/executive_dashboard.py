"""Source-backed executive metrics and minimum-necessary operational drilldowns."""
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, time, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.core.paginator import Paginator
from django.db.models import (
    Case,
    CharField,
    Count,
    DecimalField,
    Exists,
    F,
    OuterRef,
    Q,
    QuerySet,
    Subquery,
    Sum,
    Value,
    When,
)
from django.utils import timezone
from django.utils.cache import patch_cache_control
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.audit.service import log_platform_audit
from apps.core.permissions import PlatformOwnerRequired
from apps.insurance.models import PrescriptionClaim
from apps.integrations.dha_models import DhaConnection
from apps.integrations.models import ActivationState, ProviderConfiguration, ProviderHealthSnapshot
from apps.inventory.models import (
    InventoryBalance,
    InventoryBatch,
    InventoryChangeRequest,
    InventoryReservation,
    ReplenishmentRecommendation,
    StockTransfer,
)
from apps.inventory.recalls.models import AlertStatus, RegulatoryAlert, RegulatoryTenantImpact
from apps.notifications.models import IntegrationNotification
from apps.notifications.service import acknowledge_notification
from apps.platform.overview_work import QUEUES
from apps.platform.reporting.payment_facts import legacy_retail_receipts
from apps.pos_transactions.models import RetailCashRefund
from apps.prescription.models import MedicineSupply, Prescription
from apps.prescription.payment_models import PaymentReversal, PaymentSettlement
from apps.procurement.models import GoodsReceipt
from apps.tenancy.models import Tenant

PAGE_SIZE = 8
WARNING_DAYS = 60
REPORTING_ZONE = "Africa/Nairobi"


class ExecutiveScope:
    def __init__(self, request):
        self.tenant_id = getattr(request, "tenant_id", None) or request.user.tenant_id
        self.tenant = Tenant.objects.get(pk=self.tenant_id) if self.tenant_id else None
        try:
            self.zone = ZoneInfo(self.tenant.time_zone if self.tenant else REPORTING_ZONE)
        except (ZoneInfoNotFoundError, ValueError):
            self.zone = ZoneInfo(REPORTING_ZONE)
        self.now = timezone.now()
        self.today = self.now.astimezone(self.zone).date()
        self.day = self.today
        if day := request.query_params.get("date"):
            self.day = serializers.DateField().run_validation(day)
            if self.day > self.today:
                raise ValidationError({"date": "Choose today or an earlier date."})
        self.start = datetime.combine(self.day, time.min, tzinfo=self.zone)
        self.end = datetime.combine(self.day + timedelta(days=1), time.min, tzinfo=self.zone)
        self.warning = self.today + timedelta(days=WARNING_DAYS)

    def scoped(self, source, *, include_platform=False, tenant="tenant"):
        if self.tenant_id:
            return source.filter(**{f"{tenant}__pk": self.tenant_id})
        eligible = Q(**{f"{tenant}__is_demo": False})
        if include_platform:
            eligible |= Q(**{f"{tenant}__isnull": True})
        return source.filter(eligible)

    def on_day(self, source, field):
        return source.filter(**{f"{field}__gte": self.start, f"{field}__lt": self.end})


@dataclass(frozen=True)
class Metric:
    title: str
    group: str
    basis: str
    source: str
    href: str
    action: str
    day_only: bool = False
    priority: bool = False


METRICS = {
    "dispensing": Metric("Medicine supply", "Clinical", "Recorded supply events on the selected day. Fully reversed supplies are excluded.", "Medicine supply", "#clinical/episodes", "Open dispensing episodes", day_only=True),
    "pending_rx": Metric("Prescriptions awaiting review", "Clinical", "Received, intake review, legal validation, clinical review, dependent intervention or hold. Includes current work from earlier dates.", "Prescription workflow", "#clinical/prescriptions", "Open prescription review", priority=True),
    "insurance": Metric("Claims awaiting insurer decision", "Clinical", "Submitted or transport-accepted claims with adjudication still pending.", "Insurance claims", "#insurance/awaiting", "Open claims awaiting decision", priority=True),
    "recalls": Metric("Active recall notices", "Regulatory", "Active or under-review regulator notices. A tenant view includes only notices with an assessment for that tenant.", "Regulator notices", "#regulatory/alerts", "Open regulator notices", priority=True),
    "expiring_meds": Metric("Expiring on-hand batches", "Stock and supply", "Distinct batches with positive on-hand stock and expiry from today through the next 60 days.", "Inventory balances and batch register", "#inventory/batches", "Open batches and expiries", priority=True),
    "expiring_licences": Metric("Premises licences to review", "Regulatory", "Trading pharmacies with missing or expired premises evidence, or expiry within 60 days. Based on details recorded in HQ.", "Pharmacy network register", "#network", "Open pharmacy network", priority=True),
    "nif_health": Metric("National integration status", "Regulatory", "Production activation and latest recorded checks for platform providers, or branch DHA configuration in the selected tenant.", "Provider and DHA connection registers", "#integration/providers", "Open integration status"),
    "regulatory_actions": Metric("Open recall responses", "Regulatory", "Tenant assessments, holds, reviews and withdrawal resolutions awaiting final stock release.", "Tenant recall responses", "#regulatory/tenant", "Open tenant response cases", priority=True),
    "revenue": Metric("Net settled collections", "Finance", "Payment settlements and legacy retail receipts, less completed reversals and refunds on the selected day. Currency totals stay separate.", "Settlement and refund records", "#reports/sales-period", "Open gross collections report", day_only=True),
    "stock_value": Metric("On-hand stock at approved cost", "Finance", "Positive on-hand balances valued using approved batch acquisition costs. Unvalued balances are counted and stock in transit is excluded.", "Inventory balances and acquisition costs", "#inventory/operations", "Open inventory valuation"),
    "stock_risk": Metric("Replenishment review", "Stock and supply", "Pending recommendations generated from configured branch stock policies. Coverage depends on those policies and the latest planning run.", "Replenishment recommendations", "#inventory/planning", "Open replenishment"),
    "fefo_violations": Metric("FEFO reservation review", "Stock and supply", "Open reservations for expiry-tracked items, including missing assignments. Review the batch and expiry against available stock.", "Inventory reservations", "#inventory/reservations", "Open reservations"),
    "quarantined_stock": Metric("Quarantined or recalled stock", "Stock and supply", "Balance lines with a positive quarantine or recall quantity. Quantities remain in the individual SKU's base unit.", "Inventory balances", "#inventory/balances", "Open stock balances", priority=True),
    "transfers": Metric("Outstanding stock transfers", "Stock and supply", "Submitted, approved, allocated, dispatched, in transit or partly received stock transfers.", "Stock transfer register", "#inventory/transfers", "Open stock transfers"),
    "purchase_orders": Metric("Open purchase orders", "Stock and supply", "Submitted or committed purchase orders with approval, supplier dispatch or receipt outstanding.", "Purchase orders", "#operations/orders", "Open purchase orders"),
    "goods_receipts": Metric("Goods receipts to complete", "Stock and supply", "Receiving, received, under inspection or partly accepted goods receipts awaiting completion.", "Goods receipts", "#operations/receiving", "Open receiving and quality"),
    "approvals": Metric("Stock and cost approvals", "Stock and supply", "Independent approval requests for stock changes, write-offs, destruction, transfer loss and acquisition costs.", "Inventory change requests", "#inventory/operations", "Open pending approvals", priority=True),
    "platform_notifs": Metric("Operational notifications", "Regulatory", "Unacknowledged notifications for the selected scope. Acknowledgement records who reviewed the alert.", "Integration notifications", "", "Review notification", priority=True),
}


@dataclass(frozen=True)
class Rows:
    source: QuerySet
    reference: str
    status: str
    context: str
    location: str | None = None
    date: str = "updated_at"
    tenant_id: str = "tenant_id"
    tenant_name: str = "tenant__name"
    extra: tuple[str, ...] = ()


def notification_source(scope):
    return scope.scoped(IntegrationNotification.all_objects.all(), include_platform=True)


def metric_source(key, scope):
    scope_query = scope.scoped
    if key in {"purchase_orders", "regulatory_actions"}:
        queue = QUEUES["purchase-orders" if key == "purchase_orders" else "recalls"]
        return Rows(scope_query(queue.queryset), queue.reference, queue.state, queue.context)
    if key == "dispensing":
        source = scope.on_day(scope_query(MedicineSupply.all_objects.exclude(status="REVERSED")), "supplied_at")
        return Rows(source, "supply_number", "status", "episode__branch__name", date="supplied_at")
    if key == "pending_rx":
        source = Prescription.all_objects.filter(status__in=(
            "RECEIVED", "INTAKE_REVIEW", "LEGALLY_VALIDATED", "CLINICAL_REVIEW", "ON_HOLD", "INTERVENTION_REQUIRED",
        ))
        return Rows(scope_query(source), "prescription_number", "status", "location__name")
    if key == "insurance":
        claim = PrescriptionClaim
        source = claim.all_objects.filter(
            submission_state__in=(claim.SubmissionState.SUBMITTED, claim.SubmissionState.TRANSPORT_ACCEPTED),
            adjudication_state=claim.AdjudicationState.PENDING,
        )
        return Rows(scope_query(source), "claim_number", "adjudication_state", "episode__branch__name")
    if key == "recalls":
        notices = RegulatoryAlert.objects.filter(status__in=(AlertStatus.ACTIVE, AlertStatus.UNDER_REVIEW))
        if scope.tenant_id:
            impacts = RegulatoryTenantImpact.all_objects.filter(tenant_id=scope.tenant_id, alert_id=OuterRef("pk"))
            return Rows(notices.filter(Exists(impacts)), "alert_reference", "status", "title", tenant_id="", tenant_name="")
        return Rows(notices, "alert_reference", "status", "title", tenant_id="", tenant_name="")
    if key == "expiring_meds":
        positive = InventoryBalance.all_objects.filter(
            tenant_id=OuterRef("tenant_id"), inventory_batch_id=OuterRef("pk"), on_hand__gt=0,
        )
        source = InventoryBatch.all_objects.filter(expiry_date__range=(scope.today, scope.warning)).filter(Exists(positive))
        return Rows(scope_query(source), "manufacturer_batch_number", "quality_status", "sku__display_name", date="expiry_date")
    if key == "expiring_licences":
        requirements = (
            Q(pharmacy_profile__ppb_licence_expiry__isnull=True)
            | Q(pharmacy_profile__ppb_premises_licence_number="")
            | Q(pharmacy_profile__ppb_licence_expiry__lte=scope.warning)
        )
        source = Tenant.objects.filter(status=Tenant.STATUS_ACTIVE).filter(requirements)
        source = source.filter(pk=scope.tenant_id) if scope.tenant_id else source.filter(is_demo=False)
        source = source.annotate(record_state=Case(
            When(Q(pharmacy_profile__ppb_licence_expiry__isnull=True) | Q(pharmacy_profile__ppb_premises_licence_number=""), then=Value("MISSING")),
            When(pharmacy_profile__ppb_licence_expiry__lt=scope.today, then=Value("EXPIRED")),
            default=Value("EXPIRING"), output_field=CharField(),
        ))
        return Rows(source, "name", "record_state", "pharmacy_profile__licence_source", date="pharmacy_profile__ppb_licence_expiry", tenant_id="pk", tenant_name="name")
    if key == "nif_health":
        if scope.tenant_id:
            source = scope_query(DhaConnection.all_objects.all())
            return Rows(source, "environment", "state", "branch__name", date="validated_at", extra=("revision", "validated_revision"))
        latest = ProviderHealthSnapshot.objects.filter(provider_id=OuterRef("pk")).order_by("-checked_at", "-pk")
        source = ProviderConfiguration.objects.filter(environment="PRODUCTION").annotate(
            last_check=Subquery(latest.values("checked_at")[:1]), reachable=Subquery(latest.values("is_reachable")[:1]),
        )
        return Rows(source, "display_name", "activation_state", "truth_label", date="last_check", tenant_id="", tenant_name="", extra=("reachable",))
    if key == "stock_value":
        source = scope_query(InventoryBalance.all_objects.filter(on_hand__gt=0)).annotate(
            approved_value=F("on_hand") * F("inventory_batch__acquisition_cost__unit_cost"),
        )
        return Rows(source, "sku__sku_code", "quality_status", "sku__display_name", "location__name",
                    extra=("approved_value", "inventory_batch__acquisition_cost__currency", "inventory_batch__manufacturer_batch_number"))
    if key == "stock_risk":
        source = scope_query(ReplenishmentRecommendation.all_objects.filter(status="PENDING"))
        return Rows(source, "sku__sku_code", "status", "sku__display_name", "branch__name", extra=("recommended_quantity",))
    if key == "fefo_violations":
        source = scope_query(InventoryReservation.all_objects.filter(
            status__in=("PENDING", "ALLOCATED", "PARTIALLY_FULFILLED"), sku__expiry_tracking_required=True,
        ))
        return Rows(source, "sku__sku_code", "status", "sku__display_name", "source_location__name",
                    date="batch__expiry_date", extra=("batch__manufacturer_batch_number", "allocated_quantity", "unit"))
    if key == "quarantined_stock":
        source = InventoryBalance.all_objects.filter(Q(quarantined__gt=0) | Q(recalled__gt=0))
        return Rows(scope_query(source), "sku__sku_code", "quality_status", "sku__display_name", "location__name",
                    extra=("quarantined", "recalled", "inventory_batch__manufacturer_batch_number"))
    if key == "transfers":
        source = scope_query(StockTransfer.all_objects.filter(status__in=(
            "SUBMITTED", "APPROVED", "ALLOCATED", "DISPATCHED", "IN_TRANSIT", "PARTIALLY_RECEIVED",
        )))
        return Rows(source, "transfer_number", "status", "source_branch__name", "destination_branch__name")
    if key == "goods_receipts":
        source = scope_query(GoodsReceipt.all_objects.filter(status__in=("RECEIVING", "RECEIVED", "UNDER_INSPECTION", "PARTIALLY_ACCEPTED")))
        return Rows(source, "grn_number", "status", "receiving_branch__name", date="arrival_time")
    if key == "approvals":
        source = scope_query(InventoryChangeRequest.all_objects.filter(status="PENDING"))
        return Rows(source, "kind", "status", "tenant__name", date="created_at")
    if key == "platform_notifs":
        source = notification_source(scope).filter(is_acknowledged=False)
        return Rows(source, "title", "severity", "category", date="created_at", extra=("summary", "truth_label"))
    raise NotFound("Unknown executive metric.")


def money_rows(scope):
    """Keep settlement and refund facts separate until aggregation by tenant and currency."""
    ledger = PaymentSettlement.all_objects
    sources = (
        (ledger.all(), "settled_at", "currency", "gross"),
        (legacy_retail_receipts(), "settled_at", "currency", "gross"),
        (PaymentReversal.all_objects.filter(status=PaymentReversal.Status.COMPLETED), "completed_at", "settlement__currency", "refunds"),
        (RetailCashRefund.all_objects.all(), "completed_at", "currency", "refunds"),
    )
    totals = {}
    for source, date, currency, key in sources:
        rows = scope.on_day(scope.scoped(source), date).order_by().values("tenant_id", "tenant__name", currency)
        for row in rows.annotate(amount=Sum("amount"), records=Count("pk")):
            tenant, code = str(row["tenant_id"]), row[currency]
            item = totals.setdefault((tenant, code), {
                "id": f"{tenant}:{code}", "tenant_id": tenant, "tenant_name": row["tenant__name"],
                "reference": code, "status": "", "context": "", "date": scope.day, "location": "",
                "gross": Decimal(0), "refunds": Decimal(0), "records": 0,
            })
            item[key] += row["amount"]
            item["records"] += row["records"]
    rows = sorted(totals.values(), key=lambda r: (r["tenant_name"].casefold(), r["reference"], r["id"]))
    return [{**row, "amount": row["gross"] - row["refunds"]} for row in rows]


def metric_header(key, scope):
    definition = METRICS[key]
    href, action = definition.href, definition.action
    if key == "nif_health" and scope.tenant_id:
        href, action = "#integration/dha", "Open tenant DHA connections"
    return {
        "key": key, "title": definition.title, "group": definition.group, "basis": definition.basis, "source": definition.source,
        "href": href, "action": action, "day_only": definition.day_only, "priority": definition.priority,
    }


def totals_by_currency(rows, currency_key, field):
    totals = defaultdict(Decimal)
    for row in rows:
        totals[row[currency_key]] += row[field]
    return [{"currency": code, "amount": str(amount)} for code, amount in sorted(totals.items())]


def metric_summary(key, scope):
    header = metric_header(key, scope)
    if key == "revenue":
        rows = money_rows(scope)
        return {**header, "count": sum(row["records"] for row in rows), "amounts": totals_by_currency(rows, "reference", "amount")}
    spec = metric_source(key, scope)
    if key == "stock_value":
        fields = "inventory_batch__acquisition_cost__currency"
        rows = list(spec.source.order_by().values(fields).annotate(
            amount=Sum("approved_value", output_field=DecimalField(max_digits=30, decimal_places=8)), records=Count("pk"),
        ))
        return {
            **header, "count": sum(row["records"] for row in rows), "unvalued": sum(row["records"] for row in rows if row["amount"] is None),
            "amounts": totals_by_currency((row for row in rows if row["amount"] is not None), fields, "amount"),
        }
    if key == "nif_health":
        if scope.tenant_id:
            enabled = Q(environment="PRODUCTION", state="ACTIVE", validated_revision=F("revision"))
        else:
            enabled = Q(activation_state=ActivationState.ACTIVE)
        counts = spec.source.aggregate(count=Count("pk"), active=Count("pk", filter=enabled))
        return {**header, **counts}
    return {**header, "count": spec.source.count()}


def present_row(key, spec, row, scope):
    record = {
        "id": str(row["pk"]), "reference": row[spec.reference] or "—", "context": row[spec.context] or "",
        "status": row[spec.status], "location": row[spec.location] or "" if spec.location else "", "date": row[spec.date],
        "tenant_id": str(row.get(spec.tenant_id) or ""), "tenant_name": row.get(spec.tenant_name) or "",
    }
    if key == "stock_value":
        value = row["approved_value"]
        record.update(amount=str(value) if value is not None else None, currency=row[spec.extra[1]], batch=row[spec.extra[2]] or "")
    elif key == "nif_health" and not scope.tenant_id:
        record["detail"] = (
            ("Reachable at last check" if row["reachable"] else "Last check failed") if row["last_check"] else "No recorded health check"
        )
    elif key == "nif_health":
        record["detail"] = "Configuration revision validated" if row["revision"] == row["validated_revision"] else "Configuration validation required"
    elif key == "platform_notifs":
        record.update(message=row["summary"][:2000], detail=row["truth_label"])
    elif key == "stock_risk":
        record["detail"] = f"Suggested quantity {row['recommended_quantity']}"
    elif key == "fefo_violations":
        record["detail"] = f"Batch {row[spec.extra[0]] or 'unassigned'} · Allocated {row[spec.extra[1]]} {row[spec.extra[2]]}"
    elif key == "quarantined_stock":
        record["detail"] = f"Batch {row[spec.extra[2]] or 'unassigned'} · Quarantined {row['quarantined']} · Recalled {row['recalled']}"
    return record


def metric_page(key, scope, request):
    search = request.query_params.get("search", "").strip()[:120]
    page_number = request.query_params.get("page", "1")
    if key == "revenue":
        entries = money_rows(scope)
        entries = [row for row in entries if search.casefold() in f"{row['tenant_name']} {row['reference']}".casefold()]
        page = Paginator(entries, PAGE_SIZE).get_page(page_number)
        return page.paginator.count, page.number, [
            {**row, **{field: str(row[field]) for field in ("gross", "refunds", "amount")}} for row in page.object_list
        ]

    spec = metric_source(key, scope)
    items = spec.source
    fields = tuple(dict.fromkeys(filter(None, (
        "pk", spec.reference, spec.status, spec.context, spec.location, spec.date, spec.tenant_id, spec.tenant_name, *spec.extra,
    ))))
    if search:
        search_fields = set(filter(None, (spec.reference, spec.context, spec.status, spec.location, spec.tenant_name)))
        for term in search.split()[:10]:
            predicate = Q()
            for field in search_fields:
                predicate |= Q(**{f"{field}__icontains": term})
            items = items.filter(predicate)
    oldest_first = key in {"expiring_meds", "expiring_licences", "fefo_violations"}
    date_sort = F(spec.date).asc(nulls_first=True) if oldest_first else F(spec.date).desc(nulls_last=True)
    page = Paginator(items.order_by(date_sort, "pk").values(*fields), PAGE_SIZE).get_page(page_number)
    rows = [present_row(key, spec, row, scope) for row in page.object_list]
    if key in {"pending_rx", "dispensing", "insurance"}:
        log_platform_audit(
            actor_id=request.user.pk, action="EXECUTIVE_RESTRICTED_QUEUE_VIEWED", model_name="ExecutiveDashboard", object_id=key,
            metadata={"tenant_id": str(scope.tenant_id or ""), "record_ids": [row["id"] for row in rows]},
        )
    return page.paginator.count, page.number, rows


class ExecutiveDashboardView(APIView):
    permission_classes = [IsAuthenticated, PlatformOwnerRequired]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, metric=None):
        scope = ExecutiveScope(request)
        if metric is None:
            payload = {
                "tenant_id": str(scope.tenant_id or ""), "tenant_name": scope.tenant.name if scope.tenant else "All non-demo tenants",
                "demo": bool(scope.tenant and scope.tenant.is_demo), "date": scope.day, "today": scope.today,
                "time_zone": scope.zone.key, "generated_at": scope.now,
                "period_start": scope.start, "period_end": scope.end - timedelta(microseconds=1), "metrics": [metric_summary(key, scope) for key in METRICS],
            }
        else:
            if metric not in METRICS:
                raise NotFound("Unknown executive metric.")
            count, page, entries = metric_page(metric, scope, request)
            payload = {"count": count, "page": page, "results": entries}
        response = Response(payload)
        patch_cache_control(response, private=True, no_store=True)
        return response


class ExecutiveNotificationAcknowledgeView(APIView):
    permission_classes = [IsAuthenticated, PlatformOwnerRequired]

    @extend_schema(request=None, responses=OpenApiTypes.OBJECT)
    def post(self, request, notification_id):
        scope = ExecutiveScope(request)
        notification = acknowledge_notification(notification_source(scope), notification_id, request.user)
        if notification is None:
            raise NotFound("This notification is outside the selected workspace.")
        response = Response({"id": str(notification.pk), "acknowledged_at": notification.acknowledged_at})
        patch_cache_control(response, private=True, no_store=True)
        return response
