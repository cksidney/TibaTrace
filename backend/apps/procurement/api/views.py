import uuid

from django.core.exceptions import PermissionDenied as DjangoPermissionDenied
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Exists, OuterRef
from django.utils import timezone
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.permissions import CapabilityPermission
from apps.core.tenant_context import get_current_tenant_id
from apps.inventory.models import InventoryLocation
from apps.inventory.services import InventoryReceiptService
from apps.medicines.models import CommercialSKU
from apps.organizations.models import Location
from apps.procurement.api.serializers import (
    BatchReleaseSerializer,
    GoodsReceiptCreateSerializer,
    GoodsReceiptSerializer,
    PostGoodsReceiptSerializer,
    PurchaseOrderCreateSerializer,
    PurchaseOrderSerializer,
    PurchaseRequisitionCreateSerializer,
    PurchaseRequisitionSerializer,
    QualityDecisionSerializer,
    QuarantineReleaseSerializer,
    QuotationAwardSerializer,
    QuotationSubmitSerializer,
    ReceiveBatchSerializer,
    ReceivedBatchSerializer,
    ReceivingInspectionCreateSerializer,
    ReceivingInspectionSerializer,
    ReceivingScanCreateSerializer,
    ReceivingScanSerializer,
    ReceivingSessionOpenSerializer,
    ReceivingSessionSerializer,
    RequestForQuotationSerializer,
    RFQCreateSerializer,
    SupplierProductAgreementSerializer,
    SupplierQualificationSerializer,
    SupplierQuotationSerializer,
    SupplierReturnCreateSerializer,
    SupplierReturnSerializer,
    SupplierSerializer,
    ThreeWayMatchCreateSerializer,
    ThreeWayMatchSerializer,
)
from apps.procurement.models import (
    GoodsReceipt,
    PurchaseOrder,
    PurchaseOrderLine,
    PurchaseRequisition,
    ReceivedBatch,
    ReceivingInspection,
    ReceivingSession,
    RequestForQuotation,
    Supplier,
    SupplierProductAgreement,
    SupplierQualification,
    SupplierQuotation,
    SupplierReturn,
    SupplierReturnLine,
    ThreeWayMatch,
)
from apps.procurement.services import (
    BatchReceivingService,
    GoodsReceivingService,
    PurchaseOrderService,
    PurchaseRequisitionService,
    QualityService,
    ReceivingService,
    SourcingService,
    SupplierGovernanceService,
    SupplierQualificationService,
    SupplierReturnService,
    ThreeWayMatchService,
)
from apps.procurement.services.three_way_match_service import DuplicateInvoiceMatch
from apps.tenancy.models import Tenant


def _error_payload(exc):
    if isinstance(exc, DjangoValidationError):
        if hasattr(exc, "message_dict"):
            return exc.message_dict
        return {"detail": list(getattr(exc, "messages", [str(exc)]))}
    return {"detail": str(exc)}


def _service_error(exc):
    error_status = (
        status.HTTP_403_FORBIDDEN
        if isinstance(exc, DjangoPermissionDenied)
        else status.HTTP_400_BAD_REQUEST
    )
    return Response(_error_payload(exc), status=error_status)


class ProcurementContextView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        tenant_id = (
            get_current_tenant_id()
            or getattr(request, "tenant_id", None)
            or getattr(request.user, "tenant_id", None)
        )
        if not tenant_id:
            raise ValidationError({"tenant": "Select a tenant workspace first."})
        return Response(
            {
                "locations": [
                    {
                        "id": str(location.pk),
                        "code": location.code,
                        "name": location.name,
                        "location_type": location.location_type,
                        "status": location.status,
                    }
                    for location in Location.all_objects.filter(
                        tenant_id=tenant_id
                    ).order_by("name")
                ],
                "inventory_locations": [
                    {
                        "id": str(location.pk),
                        "branch": str(location.branch_id),
                        "name": location.name,
                        "location_type": location.location_type,
                        "status": location.status,
                        "quarantine_capability": location.quarantine_capability,
                    }
                    for location in InventoryLocation.all_objects.filter(
                        tenant_id=tenant_id
                    ).order_by("name")
                ],
                "skus": [
                    {
                        "id": str(sku.pk),
                        "sku_code": sku.sku_code,
                        "display_name": sku.display_name,
                        "status": sku.status,
                        "expiry_tracking_required": sku.expiry_tracking_required,
                        "unit": sku.package_definition.unit_of_measure,
                    }
                    for sku in CommercialSKU.all_objects.filter(
                        tenant_id=tenant_id,
                        is_purchasable=True,
                    ).order_by("display_name", "sku_code")
                ],
                "suppliers": [
                    {
                        "id": str(supplier.pk),
                        "supplier_code": supplier.supplier_code,
                        "legal_name": supplier.legal_name,
                        "status": supplier.status,
                    }
                    for supplier in Supplier.all_objects.filter(
                        tenant_id=tenant_id
                    ).order_by("legal_name", "supplier_code")
                ],
                "orders": [
                    {
                        "id": str(order.pk),
                        "po_number": order.po_number,
                        "supplier": str(order.supplier_id),
                        "status": order.status,
                    }
                    for order in PurchaseOrder.all_objects.filter(
                        tenant_id=tenant_id
                    ).order_by("-created_at")
                ],
            }
        )


class BaseProcurementViewSet(viewsets.ReadOnlyModelViewSet):
    """Read, plus the service-routed actions each subclass declares.

    Read-only deliberately. These were ModelViewSets, which put a generic
    PATCH and DELETE alongside the approve, send and close actions -- writing
    the same columns with none of the checks. A PATCH setting status to APPROVED
    skipped approve_purchase_order and with it the re-check that refuses a
    supplier suspended between drafting and approval; a DELETE removed a
    purchase order outright, when cancellation is a state and deleting the row
    loses what was committed to.

    Every state change goes through an @action that calls a service. Nothing
    reaches these columns any other way.
    """

    permission_classes = [permissions.IsAuthenticated]
    action_capabilities: dict[str, tuple[str, ...]] = {}

    def get_permissions(self):
        checks = super().get_permissions()
        self.required_capabilities = self.action_capabilities.get(self.action, ())
        if self.required_capabilities:
            checks.append(CapabilityPermission())
        return checks

    def get_queryset(self):
        tenant_id = get_current_tenant_id() or getattr(self.request, "tenant_id", None)
        if not tenant_id and hasattr(self.request.user, "tenant_id"):
            tenant_id = self.request.user.tenant_id
        if tenant_id:
            # all_objects with an explicit tenant filter, not the default
            # manager. The default is tenant-strict and returns nothing unless
            # tenant context has been set on the thread, which does not happen
            # for an ordinary API request -- so every list came back empty and
            # every detail route 404'd for data that exists.
            return self.model.all_objects.filter(tenant_id=tenant_id)
        return self.model.all_objects.none()

    def perform_create(self, serializer):
        tenant_id = get_current_tenant_id() or getattr(self.request, "tenant_id", None) or getattr(self.request.user, "tenant_id", None)
        serializer.save(tenant_id=tenant_id)

    def current_tenant(self):
        tenant_id = (
            get_current_tenant_id()
            or getattr(self.request, "tenant_id", None)
            or getattr(self.request.user, "tenant_id", None)
        )
        if not tenant_id:
            raise ValidationError({"tenant": "Select a tenant workspace first."})
        try:
            return Tenant.objects.get(pk=tenant_id)
        except Tenant.DoesNotExist as exc:
            raise ValidationError({"tenant": "The selected tenant does not exist."}) from exc

    def tenant_object(self, model, object_id, field):
        try:
            return model.all_objects.get(tenant=self.current_tenant(), pk=object_id)
        except model.DoesNotExist as exc:
            raise ValidationError({field: "The selected record is outside this tenant."}) from exc


class SupplierViewSet(BaseProcurementViewSet):
    action_capabilities = {"approve": ("procurement.approve",), "suspend": ("procurement.approve",)}
    model = Supplier
    serializer_class = SupplierSerializer

    def get_queryset(self):
        today = timezone.localdate()
        valid_qualifications = SupplierQualification.all_objects.filter(
            supplier_id=OuterRef("pk"),
            verification_status=(
                SupplierQualification.QualificationVerificationStatus.VERIFIED
            ),
            effective_date__lte=today,
            expiry_date__gte=today,
        )
        return super().get_queryset().annotate(
            has_valid_business_registration=Exists(
                valid_qualifications.filter(
                    qualification_type=(
                        SupplierQualification.QualificationType.BUSINESS_REGISTRATION
                    )
                )
            ),
            has_valid_wholesale_dealer_licence=Exists(
                valid_qualifications.filter(
                    qualification_type=(
                        SupplierQualification.QualificationType.WHOLESALE_DEALER_LICENCE
                    )
                )
            ),
        )

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = dict(serializer.validated_data)
        supplier_code = values.pop("supplier_code")
        legal_name = values.pop("legal_name")
        try:
            supplier = SupplierGovernanceService.create_supplier(
                tenant=self.current_tenant(),
                supplier_code=supplier_code,
                legal_name=legal_name,
                **values,
            )
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(self.get_serializer(supplier).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="approve")
    def approve(self, request, pk=None):
        supplier = self.get_object()
        try:
            updated = SupplierGovernanceService.approve_supplier(
                supplier=supplier,
                approver=request.user,
                reason=request.data.get("reason", "Approved via API"),
            )
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(SupplierSerializer(updated).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"], url_path="suspend")
    def suspend(self, request, pk=None):
        supplier = self.get_object()
        reason = request.data.get("reason", "Suspended via API")
        try:
            updated = SupplierGovernanceService.suspend_supplier(
                supplier=supplier,
                reason=reason,
            )
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(SupplierSerializer(updated).data, status=status.HTTP_200_OK)


class SupplierQualificationViewSet(BaseProcurementViewSet):
    action_capabilities = {"verify": ("procurement.approve",)}
    model = SupplierQualification
    serializer_class = SupplierQualificationSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        supplier = serializer.validated_data["supplier"]
        if str(supplier.tenant_id) != str(self.current_tenant().pk):
            raise ValidationError({"supplier": "Supplier is outside this tenant."})
        qualification = serializer.save(
            tenant=self.current_tenant(), submitted_by=request.user, submitted_at=timezone.now(),
        )
        return Response(self.get_serializer(qualification).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="verify")
    def verify(self, request, pk=None):
        qual = self.get_object()
        try:
            updated = SupplierQualificationService.verify_qualification(
                qualification=qual,
                verifier=request.user,
            )
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(SupplierQualificationSerializer(updated).data, status=status.HTTP_200_OK)


class SupplierProductAgreementViewSet(BaseProcurementViewSet):
    model = SupplierProductAgreement
    serializer_class = SupplierProductAgreementSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        tenant = self.current_tenant()
        supplier = serializer.validated_data["supplier"]
        sku = serializer.validated_data["sku"]
        if str(supplier.tenant_id) != str(tenant.pk) or str(sku.tenant_id) != str(tenant.pk):
            raise ValidationError({"detail": "Supplier and SKU must belong to the selected tenant."})
        agreement = serializer.save(tenant=tenant)
        return Response(self.get_serializer(agreement).data, status=status.HTTP_201_CREATED)


class PurchaseRequisitionViewSet(BaseProcurementViewSet):
    action_capabilities = {"approve": ("procurement.approve",)}
    model = PurchaseRequisition
    serializer_class = PurchaseRequisitionSerializer

    def create(self, request, *args, **kwargs):
        serializer = PurchaseRequisitionCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        tenant = self.current_tenant()
        branch = self.tenant_object(
            Location,
            serializer.validated_data["requesting_branch"],
            "requesting_branch",
        )
        lines = []
        for item in serializer.validated_data["lines"]:
            lines.append(
                {
                    **item,
                    "sku": self.tenant_object(CommercialSKU, item["sku"], "sku"),
                }
            )
        try:
            requisition = PurchaseRequisitionService.create_requisition(
                tenant=tenant,
                requesting_branch=branch,
                requester=request.user,
                requested_delivery_date=serializer.validated_data["requested_delivery_date"],
                priority=serializer.validated_data["priority"],
                justification=serializer.validated_data["justification"],
                lines_data=lines,
            )
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(
            self.get_serializer(requisition).data,
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["post"], url_path="submit")
    def submit(self, request, pk=None):
        req = self.get_object()
        try:
            updated = PurchaseRequisitionService.submit_requisition(requisition=req)
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(
            PurchaseRequisitionSerializer(updated).data,
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["post"], url_path="approve")
    def approve(self, request, pk=None):
        req = self.get_object()
        try:
            updated = PurchaseRequisitionService.approve_requisition(
                requisition=req,
                approver=request.user,
            )
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(PurchaseRequisitionSerializer(updated).data, status=status.HTTP_200_OK)


class PurchaseOrderViewSet(BaseProcurementViewSet):
    action_capabilities = {"approve": ("procurement.approve",), "send": ("procurement.approve",)}
    model = PurchaseOrder
    serializer_class = PurchaseOrderSerializer

    def create(self, request, *args, **kwargs):
        serializer = PurchaseOrderCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        tenant = self.current_tenant()
        supplier = self.tenant_object(
            Supplier,
            serializer.validated_data["supplier"],
            "supplier",
        )
        branch = self.tenant_object(
            Location,
            serializer.validated_data["ordering_branch"],
            "ordering_branch",
        )
        requisition_id = serializer.validated_data.get("originating_requisition")
        try:
            if requisition_id:
                requisition = self.tenant_object(
                    PurchaseRequisition,
                    requisition_id,
                    "originating_requisition",
                )
                purchase_order = PurchaseOrderService.create_priced_po_from_requisition(
                    tenant=tenant,
                    supplier=supplier,
                    requisition=requisition,
                    ordering_branch=branch,
                    creator=request.user,
                    lines_data=serializer.validated_data["lines"],
                    order_date=serializer.validated_data.get("order_date"),
                    expected_delivery_date=serializer.validated_data["expected_delivery_date"],
                    currency=serializer.validated_data["currency"],
                )
            else:
                lines = [
                    {
                        **item,
                        "sku": self.tenant_object(CommercialSKU, item["sku"], "sku"),
                    }
                    for item in serializer.validated_data["lines"]
                ]
                SupplierGovernanceService.assert_can_receive_purchase_order(
                    supplier=supplier,
                    on_date=serializer.validated_data.get("order_date"),
                    cold_chain=any(item.get("requires_cold_chain") for item in lines),
                )
                purchase_order = PurchaseOrderService.create_purchase_order(
                    tenant=tenant,
                    supplier=supplier,
                    ordering_branch=branch,
                    lines_data=lines,
                    created_by=request.user,
                    order_date=serializer.validated_data.get("order_date"),
                    expected_delivery_date=serializer.validated_data["expected_delivery_date"],
                    currency=serializer.validated_data["currency"],
                )
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(self.get_serializer(purchase_order).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="approve")
    def approve(self, request, pk=None):
        po = self.get_object()
        try:
            updated = PurchaseOrderService.approve_po(
                purchase_order=po,
                approver=request.user,
            )
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(PurchaseOrderSerializer(updated).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"], url_path="send")
    def send(self, request, pk=None):
        po = self.get_object()
        try:
            updated = PurchaseOrderService.send_po(purchase_order=po)
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(PurchaseOrderSerializer(updated).data, status=status.HTTP_200_OK)


class GoodsReceiptViewSet(BaseProcurementViewSet):
    model = GoodsReceipt
    serializer_class = GoodsReceiptSerializer

    def create(self, request, *args, **kwargs):
        serializer = GoodsReceiptCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        tenant = self.current_tenant()
        purchase_order = self.tenant_object(
            PurchaseOrder,
            serializer.validated_data["purchase_order"],
            "purchase_order",
        )
        branch = self.tenant_object(
            Location,
            serializer.validated_data["receiving_branch"],
            "receiving_branch",
        )
        try:
            receipt = GoodsReceivingService.start_goods_receipt(
                tenant=tenant,
                grn_number=f"GRN-{timezone.now():%Y%m%d}-{uuid.uuid4().hex[:8].upper()}",
                purchase_order=purchase_order,
                receiving_branch=branch,
                receiver=request.user,
                delivery_note_number=serializer.validated_data["delivery_note_number"],
            )
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(self.get_serializer(receipt).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="receive-batch")
    def receive_batch(self, request, pk=None):
        serializer = ReceiveBatchSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        receipt = self.get_object()
        po_line = self.tenant_object(
            PurchaseOrderLine,
            serializer.validated_data["po_line"],
            "po_line",
        )
        if po_line.purchase_order_id != receipt.purchase_order_id:
            raise ValidationError({"po_line": "Line does not belong to this purchase order."})
        try:
            batch = GoodsReceivingService.receive_batch(
                goods_receipt=receipt,
                po_line=po_line,
                manufacturer_batch_number=serializer.validated_data[
                    "manufacturer_batch_number"
                ],
                manufacture_date=serializer.validated_data.get("manufacture_date"),
                expiry_date=serializer.validated_data["expiry_date"],
                received_quantity=serializer.validated_data["received_quantity"],
                discrepancy_reason=serializer.validated_data["discrepancy_reason"],
                idempotency_key=serializer.validated_data["idempotency_key"],
            )
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(ReceivedBatchSerializer(batch).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def inspect(self, request, pk=None):
        serializer = ReceivingInspectionCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            inspection = QualityService.record_inspection(
                goods_receipt=self.get_object(),
                inspector=request.user,
                decision=serializer.validated_data["decision"],
                reason=serializer.validated_data["reason"],
                temperature_excursion=serializer.validated_data[
                    "temperature_excursion"
                ],
            )
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(
            ReceivingInspectionSerializer(inspection).data,
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["post"], url_path="close")
    def close_receipt(self, request, pk=None):
        grn = self.get_object()
        try:
            updated = GoodsReceivingService.close_goods_receipt(goods_receipt=grn)
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(GoodsReceiptSerializer(updated).data, status=status.HTTP_200_OK)


class ReceivedBatchViewSet(BaseProcurementViewSet):
    action_capabilities = {"quality_decision": ("quality.release",), "release": ("quality.release",)}
    model = ReceivedBatch
    serializer_class = ReceivedBatchSerializer

    @action(detail=True, methods=["post"], url_path="quarantine-stock")
    def quarantine_stock(self, request, pk=None):
        from apps.inventory.receiving import stage_quarantine
        serializer = BatchReleaseSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if not serializer.validated_data.get("inventory_location"):
            raise ValidationError("Choose quarantine custody.")
        try:
            stage_quarantine(tenant=self.current_tenant(), batch=self.get_object(), actor=request.user,
                location=self.tenant_object(InventoryLocation, serializer.validated_data["inventory_location"], "inventory_location"), reason=serializer.validated_data["reason"])
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(self.get_serializer(self.get_object()).data)

    @action(detail=True, methods=["post"], url_path="quality-decision")
    def quality_decision(self, request, pk=None):
        from rest_framework import serializers

        from apps.procurement.models import QualityDecision
        from apps.procurement.services.batch_quality_service import BatchQualityDecisionService
        class Input(serializers.Serializer):
            outcome = serializers.ChoiceField(choices=QualityDecision.Outcome.choices)
            reason = serializers.CharField(max_length=2000)
            evidence_reference = serializers.CharField(max_length=255, required=False, allow_blank=True)
            supersedes_id = serializers.UUIDField(required=False, allow_null=True)
        data = Input(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            decision = BatchQualityDecisionService.record_decision(batch=self.get_object(), inspector=request.user, decision_by=request.user, **data.validated_data)
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(QualityDecisionSerializer(decision).data, status=201)

    @action(detail=True, methods=["post"], url_path="release")
    def release(self, request, pk=None):
        serializer = BatchReleaseSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if not serializer.validated_data.get("idempotency_key"):
            raise ValidationError({"idempotency_key": "Provide a stable retry key for this quality-release command."})
        batch = self.get_object()
        try:
            with transaction.atomic():
                inventory_location_id = serializer.validated_data.get("inventory_location")
                if not inventory_location_id:
                    raise DjangoValidationError("Select the saleable inventory destination for release.")
                inventory_location = self.tenant_object(InventoryLocation, inventory_location_id, "inventory_location")
                updated = BatchReceivingService.release_batch(
                    batch=batch,
                    actor=request.user,
                    reason=serializer.validated_data["reason"],
                    quantity=serializer.validated_data.get("quantity"),
                    receiving_location=inventory_location,
                    idempotency_key=serializer.validated_data.get("idempotency_key", ""),
                )
                inventory_location_id = serializer.validated_data.get("inventory_location")
                if inventory_location_id and updated.quality_status in {ReceivedBatch.QualityStatus.RELEASED, ReceivedBatch.QualityStatus.PARTIALLY_RELEASED}:
                    inventory_location = self.tenant_object(
                        InventoryLocation,
                        inventory_location_id,
                        "inventory_location",
                    )
                    InventoryReceiptService.post_receipt(
                        tenant=self.current_tenant(),
                        received_batch=updated,
                        receiving_location=inventory_location,
                        actor=request.user,
                    )
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(ReceivedBatchSerializer(updated).data, status=status.HTTP_200_OK)


class ReceivingInspectionViewSet(BaseProcurementViewSet):
    model = ReceivingInspection
    serializer_class = ReceivingInspectionSerializer


class SupplierReturnViewSet(BaseProcurementViewSet):
    action_capabilities = {
        action_name: ("procurement.approve",) for action_name in ("approve", "reject", "close_credit")
    }
    model = SupplierReturn
    serializer_class = SupplierReturnSerializer

    def create(self, request, *args, **kwargs):
        serializer = SupplierReturnCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        tenant = self.current_tenant()
        receipt = self.tenant_object(
            GoodsReceipt,
            serializer.validated_data["goods_receipt"],
            "goods_receipt",
        )
        try:
            with transaction.atomic():
                supplier_return = SupplierReturnService.request_return(
                    tenant=tenant,
                    return_number=serializer.validated_data["return_number"],
                    goods_receipt=receipt,
                    reason=serializer.validated_data["reason"],
                    requested_by=request.user,
                    expected_credit=serializer.validated_data.get("expected_credit"),
                    return_category=serializer.validated_data["return_category"],
                )
                existing_lines = list(SupplierReturnLine.all_objects.filter(tenant=tenant, supplier_return=supplier_return))
                if existing_lines:
                    expected = sorted((str(line["sku"]), line["quantity"], str(line.get("batch") or ""), str(line.get("source_location") or "")) for line in serializer.validated_data["lines"])
                    actual = sorted((str(line.sku_id), line.quantity, str(line.batch_id or ""), str(line.source_location_id or "")) for line in existing_lines)
                    if expected != actual or supplier_return.expected_credit != serializer.validated_data.get("expected_credit"):
                        raise DjangoValidationError("Return number already has different lines or credit expectations.")
                else:
                    for item in serializer.validated_data["lines"]:
                        SupplierReturnService.add_line(
                            supplier_return=supplier_return,
                            sku=self.tenant_object(CommercialSKU, item["sku"], "sku"),
                            quantity=item["quantity"],
                            reason=serializer.validated_data["reason"],
                            batch=self.tenant_object(ReceivedBatch, item["batch"], "batch") if item.get("batch") else None,
                            source_location=self.tenant_object(InventoryLocation, item["source_location"], "source_location") if item.get("source_location") else None,
                        )
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(self.get_serializer(supplier_return).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        try:
            supplier_return = SupplierReturnService.approve(
                supplier_return=self.get_object(),
                approver=request.user,
            )
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(self.get_serializer(supplier_return).data)

    @action(detail=True, methods=["post"], url_path="dispatch")
    def dispatch_return(self, request, pk=None):
        try:
            supplier_return = SupplierReturnService.dispatch(
                supplier_return=self.get_object(), actor=request.user
            )
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(self.get_serializer(supplier_return).data)


    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        from rest_framework import serializers
        class Input(serializers.Serializer):
            reason = serializers.CharField(max_length=2000)
        payload = Input(data=request.data)
        payload.is_valid(raise_exception=True)
        try:
            item = SupplierReturnService.reject(supplier_return=self.get_object(), actor=request.user, reason=payload.validated_data["reason"])
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(self.get_serializer(item).data)

    @action(detail=True, methods=["post"], url_path="record-credit")
    def record_credit(self, request, pk=None):
        from rest_framework import serializers
        class Input(serializers.Serializer):
            amount = serializers.DecimalField(max_digits=18, decimal_places=4, min_value=0)
            reference = serializers.CharField(max_length=128)
            variance_reason = serializers.CharField(max_length=2000, default="", allow_blank=True)
        payload = Input(data=request.data)
        payload.is_valid(raise_exception=True)
        try:
            item = SupplierReturnService.record_credit(supplier_return=self.get_object(), actor=request.user, **payload.validated_data)
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(self.get_serializer(item).data)

    @action(detail=True, methods=["post"], url_path="close-credit")
    def close_credit(self, request, pk=None):
        try:
            item = SupplierReturnService.close_credit(supplier_return=self.get_object(), actor=request.user)
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(self.get_serializer(item).data)


class ThreeWayMatchViewSet(BaseProcurementViewSet):
    action_capabilities = {"create": ("procurement.write",)}
    model = ThreeWayMatch
    serializer_class = ThreeWayMatchSerializer

    def create(self, request, *args, **kwargs):
        serializer = ThreeWayMatchCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        purchase_order = self.tenant_object(
            PurchaseOrder,
            serializer.validated_data["purchase_order"],
            "purchase_order",
        )
        goods_receipt = self.tenant_object(
            GoodsReceipt,
            serializer.validated_data["goods_receipt"],
            "goods_receipt",
        )
        try:
            match = ThreeWayMatchService.perform_three_way_match(
                purchase_order=purchase_order,
                goods_receipt=goods_receipt,
                invoice_reference=serializer.validated_data["invoice_reference"],
                invoice_amount=serializer.validated_data["invoice_amount"],
            )
        except DuplicateInvoiceMatch as exc:
            return Response({"detail": exc.messages[0]}, status=status.HTTP_409_CONFLICT)
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(self.get_serializer(match).data, status=status.HTTP_201_CREATED)

class RequestForQuotationViewSet(BaseProcurementViewSet):
    """Competitive sourcing: raise, receive quotations, award.

    Read-only over the collection with every state change behind a service
    action, like the rest of procurement. There is no generic PATCH on status:
    awarding is the decision this module exists to govern, and it must not be
    reachable by writing a column.
    """

    action_capabilities = {"award": ("procurement.approve",)}

    model = RequestForQuotation
    serializer_class = RequestForQuotationSerializer

    def create(self, request, *args, **kwargs):
        serializer = RFQCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        tenant = self.current_tenant()
        lines = []
        for row in serializer.validated_data["lines"]:
            sku = CommercialSKU.all_objects.filter(
                tenant=tenant, pk=row.get("sku_id")
            ).first()
            if sku is None:
                return Response(
                    {"lines": [f"Unknown product {row.get('sku_id')}."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            lines.append({"sku": sku, "requested_quantity": row.get("requested_quantity")})
        try:
            rfq = SourcingService.create_rfq(
                tenant=tenant,
                title=serializer.validated_data["title"],
                closing_date=serializer.validated_data["closing_date"],
                lines_data=lines,
                actor=request.user,
            )
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(self.get_serializer(rfq).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["get"], url_path="quotations")
    def quotations(self, request, pk=None):
        """Every quotation on this tender, dearest last.

        Ordered by total so the comparison an award is judged on is the first
        thing the screen can show.
        """
        rfq = self.get_object()
        quotations = (
            SupplierQuotation.all_objects.filter(rfq=rfq)
            .select_related("supplier")
            .order_by("total_quoted_cost")
        )
        return Response(SupplierQuotationSerializer(quotations, many=True).data)

    @action(detail=True, methods=["post"], url_path="quotations/submit")
    def submit_quotation(self, request, pk=None):
        serializer = QuotationSubmitSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        rfq = self.get_object()
        tenant = self.current_tenant()
        supplier = Supplier.all_objects.filter(
            tenant=tenant, pk=serializer.validated_data["supplier_id"]
        ).first()
        if supplier is None:
            return Response(
                {"supplier_id": ["Unknown supplier."]}, status=status.HTTP_400_BAD_REQUEST
            )
        lines = []
        for row in serializer.validated_data["lines"]:
            sku = CommercialSKU.all_objects.filter(
                tenant=tenant, pk=row.get("sku_id")
            ).first()
            if sku is None:
                return Response(
                    {"lines": [f"Unknown product {row.get('sku_id')}."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            lines.append({
                "sku": sku,
                "quoted_quantity": row.get("quoted_quantity"),
                "quoted_unit_cost": row.get("quoted_unit_cost"),
            })
        try:
            quotation = SourcingService.submit_quotation(
                rfq=rfq, supplier=supplier,
                quotation_reference=serializer.validated_data["quotation_reference"],
                valid_until=serializer.validated_data["valid_until"],
                lines_data=lines, actor=request.user,
            )
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(
            SupplierQuotationSerializer(quotation).data, status=status.HTTP_201_CREATED
        )

    @action(detail=True, methods=["post"], url_path="award")
    def award(self, request, pk=None):
        serializer = QuotationAwardSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        rfq = self.get_object()
        # Fetched without filtering on this RFQ on purpose: the service refuses a
        # quotation from another tender by name, and that refusal is the control.
        # Filtering here would hide it behind a generic "not found".
        quotation = SupplierQuotation.all_objects.filter(
            tenant_id=rfq.tenant_id, pk=serializer.validated_data["quotation_id"]
        ).first()
        if quotation is None:
            return Response(
                {"quotation_id": ["Unknown quotation."]}, status=status.HTTP_400_BAD_REQUEST
            )
        try:
            SourcingService.award_quotation(
                rfq=rfq, winning_quotation=quotation, awarded_by=request.user,
                justification=serializer.validated_data["justification"],
            )
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        rfq.refresh_from_db()
        return Response(self.get_serializer(rfq).data, status=status.HTTP_200_OK)


class ReceivingSessionViewSet(BaseProcurementViewSet):
    """Scan-based receiving.

    The service existed with no route, so a delivery could only be received by
    keying quantities against order lines. Scanning is what catches the case the
    keyed path cannot: goods that were never on this order, and batches that
    arrive already expired.
    """

    action_capabilities = {"release_quarantine": ("quality.release",)}

    model = ReceivingSession
    serializer_class = ReceivingSessionSerializer

    def create(self, request, *args, **kwargs):
        serializer = ReceivingSessionOpenSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        purchase_order = self.tenant_object(
            PurchaseOrder, serializer.validated_data["purchase_order"], "purchase_order"
        )
        branch = self.tenant_object(Location, serializer.validated_data["branch"], "branch")
        try:
            session = ReceivingService.open_receiving_session(
                tenant=self.current_tenant(),
                purchase_order=purchase_order,
                branch=branch,
                delivery_note_number=serializer.validated_data["delivery_note_number"],
                received_by=request.user,
            )
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(self.get_serializer(session).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="scan")
    def scan(self, request, pk=None):
        serializer = ReceivingScanCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        session = self.get_object()
        sku = self.tenant_object(CommercialSKU, serializer.validated_data["sku_id"], "sku_id")
        try:
            scan = ReceivingService.record_scan(
                session=session,
                sku=sku,
                scanned_barcode=serializer.validated_data["scanned_barcode"],
                batch_number=serializer.validated_data["batch_number"],
                expiry_date=serializer.validated_data["expiry_date"],
                scanned_quantity=serializer.validated_data["scanned_quantity"],
            )
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(ReceivingScanSerializer(scan).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="post-grn")
    def post_grn(self, request, pk=None):
        """Turn the scanned session into a goods receipt.

        Separate from scanning: the scans are what arrived, and posting is the
        act of accepting them into stock.
        """
        serializer = PostGoodsReceiptSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        session = self.get_object()
        destination = self.tenant_object(
            Location, serializer.validated_data["destination_location"], "destination_location"
        )
        try:
            receipt = ReceivingService.post_goods_receipt_note(
                session=session, destination_location=destination, actor=request.user
            )
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(GoodsReceiptSerializer(receipt).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="release-quarantine")
    def release_quarantine(self, request, pk=None):
        """Record a quality decision releasing a quarantined batch.

        QualityService.release_quarantined_batch had no route, so QualityDecision
        was a table nothing could write. Quarantined stock could therefore only
        be released through the routine batch release, which records no decision
        and names nobody -- and quarantine exists precisely because somebody has
        to decide.
        """
        serializer = QuarantineReleaseSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        session = self.get_object()
        receipt = GoodsReceipt.all_objects.filter(
            tenant_id=session.tenant_id, purchase_order=session.purchase_order
        ).first()
        if receipt is None:
            return Response(
                {"detail": "This session has no posted goods receipt yet."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        batch = self.tenant_object(
            ReceivedBatch, serializer.validated_data["batch_id"], "batch_id"
        )
        try:
            decision = QualityService.release_quarantined_batch(
                goods_receipt=receipt,
                batch=batch,
                decision_by=request.user,
                decision_notes=serializer.validated_data["decision_notes"],
            )
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            return _service_error(exc)
        return Response(QualityDecisionSerializer(decision).data, status=status.HTTP_201_CREATED)
