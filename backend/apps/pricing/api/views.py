"""Pricing workbench, governed version actions and price-resolution query.

Collections remain read-only. Explicit actions save only to a draft, submit it
for review, require independent approval and publish the approved version.
`resolve` answers "what would this cost here today" and writes nothing -- no
snapshot, no lock, no override. A quote is not a sale, and an endpoint that
recorded one every time somebody looked at a price would fill the applied-price
table with charges that never happened.

Resolution refuses rather than guessing. Both refusals are 409 rather than 200
with a null price: a client that receives a price field is entitled to treat it
as a price, and there is no value that safely means "we could not work this
out".
"""
from __future__ import annotations

from datetime import date
from decimal import Decimal, InvalidOperation

from django.core.exceptions import PermissionDenied, ValidationError
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import filters, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.core.api.pagination import OptionalPageNumberPagination
from apps.core.money import format_money
from apps.organizations.models import Location
from apps.prescription.pos_permissions import PosReadCapabilityPermission
from apps.pricing.catalogue import PriceCatalogue
from apps.pricing.models import (
    AppliedPriceSnapshot,
    ManualPriceOverride,
    PriceAssignment,
    PriceBook,
    PriceBookEntry,
    PriceBookVersion,
    PriceLock,
)
from apps.pricing.resolution import AmbiguousPricing, NoPriceFound, PricingContext, PricingError
from apps.pricing.versioning import (
    APPROVE_CAPABILITY,
    MANAGE_CAPABILITY,
    PUBLISH_CAPABILITY,
    PriceBookVersionService,
)

from .serializers import (
    AppliedPriceSnapshotSerializer,
    ManualPriceOverrideSerializer,
    PriceAssignmentSerializer,
    PriceBookEntrySerializer,
    PriceBookSerializer,
    PriceBookVersionSerializer,
    PriceLockSerializer,
)


class TenantScopedReadOnly(viewsets.ReadOnlyModelViewSet):
    """Read-only and tenant-scoped by construction.

    The scoping lives here rather than in each subclass, so adding an endpoint
    cannot leak by forgetting a filter.
    """

    permission_classes = [permissions.IsAuthenticated, PosReadCapabilityPermission]
    pos_read_capabilities = (
        "pricing.read", "pricing.price_book.manage", "pricing.price_book.approve",
        "pricing.price_book.publish",
    )
    model = None

    def tenant_id(self):
        request = self.request
        return (
            getattr(request, "tenant_id", None)
            or getattr(getattr(request, "tenant", None), "pk", None)
            or getattr(request.user, "tenant_id", None)
        )

    def get_queryset(self):
        tenant_id = self.tenant_id()
        if tenant_id is None:
            # A price list is commercially sensitive. No tenant, no rows.
            return self.model.all_objects.none()
        return self.model.all_objects.filter(tenant_id=tenant_id)


class PriceBookViewSet(TenantScopedReadOnly):
    model = PriceBook
    serializer_class = PriceBookSerializer

    @action(detail=False, methods=["get"])
    def workspace(self, request):
        tenant_id = self.tenant_id()
        if not tenant_id:
            return Response({"detail": "Tenant workspace required."}, status=status.HTTP_400_BAD_REQUEST)
        capabilities = request.user.effective_capabilities(tenant_id=tenant_id)
        branches = Location.all_objects.filter(
            tenant_id=tenant_id, status="ACTIVE", organization__status="ACTIVE",
        ).order_by("name", "code").values("id", "name", "code")
        return Response({
            "can_manage": "*" in capabilities or MANAGE_CAPABILITY in capabilities,
            "can_approve": "*" in capabilities or APPROVE_CAPABILITY in capabilities,
            "can_publish": "*" in capabilities or PUBLISH_CAPABILITY in capabilities,
            "can_review_overrides": "*" in capabilities or "pricing.manual_override.approve" in capabilities,
            "branches": list(branches),
        })


class PriceBookVersionViewSet(TenantScopedReadOnly):
    model = PriceBookVersion
    serializer_class = PriceBookVersionSerializer

    def get_queryset(self):
        queryset = super().get_queryset().select_related("price_book")
        book = self.request.query_params.get("price_book")
        if book:
            queryset = queryset.filter(price_book_id=book)
        return queryset

    def _transition(self, request, service):
        try:
            version = service(version=self.get_object(), actor=request.user)
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValidationError as exc:
            return Response(
                {"detail": " ".join(exc.messages)},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response(self.get_serializer(version).data)

    @action(detail=True, methods=["post"])
    def submit(self, request, pk=None):
        return self._transition(request, PriceBookVersionService.submit)

    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        return self._transition(request, PriceBookVersionService.approve)

    @action(detail=True, methods=["post"])
    def publish(self, request, pk=None):
        return self._transition(request, PriceBookVersionService.publish)


class SearchablePricingViewSet(TenantScopedReadOnly):
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    pagination_class = OptionalPageNumberPagination


class PriceBookEntryViewSet(SearchablePricingViewSet):
    model = PriceBookEntry
    serializer_class = PriceBookEntrySerializer
    search_fields = ["sku__sku_code", "sku__display_name", "sku__package_definition__unit_of_measure"]

    def get_queryset(self):
        queryset = super().get_queryset().select_related("sku__package_definition", "version").order_by(
            "sku__sku_code", "minimum_quantity", "pk"
        )
        version = self.request.query_params.get("version")
        if version:
            queryset = queryset.filter(version_id=version)
        sku = self.request.query_params.get("sku")
        if sku:
            queryset = queryset.filter(sku_id=sku)
        return queryset


class PriceAssignmentViewSet(SearchablePricingViewSet):
    model = PriceAssignment
    serializer_class = PriceAssignmentSerializer
    search_fields = ["price_book__code", "branch__code", "branch__name", "scope_type",
                     "branch_group", "region", "customer_segment"]

    def get_queryset(self):
        queryset = super().get_queryset().select_related("price_book", "branch").order_by("price_book__code", "pk")
        branch = self.request.query_params.get("branch")
        if branch:
            queryset = queryset.filter(branch_id=branch)
        return queryset


class AppliedPriceViewSet(SearchablePricingViewSet):
    """What lines were actually charged.

    The audit surface. It exists so somebody can answer what a customer paid
    without re-resolving today's prices against yesterday's sale.
    """

    model = AppliedPriceSnapshot
    serializer_class = AppliedPriceSnapshotSerializer
    search_fields = ["sku__sku_code", "sku__display_name", "line_reference", "line_type", "source"]

    def get_queryset(self):
        queryset = super().get_queryset().select_related("sku").order_by("-resolved_at", "pk")
        for parameter, field in (("sku", "sku_id"), ("branch", "branch_id"),
                                 ("line", "line_reference")):
            value = self.request.query_params.get(parameter)
            if value:
                queryset = queryset.filter(**{field: value})
        return queryset


class ManualPriceOverrideViewSet(SearchablePricingViewSet):
    """Override history.

    Requesting and approving happen through PriceOverrideService, which checks
    the floor, the capability and that the approver is not the requester. This
    endpoint is how somebody reviews what was granted.
    """

    model = ManualPriceOverride
    serializer_class = ManualPriceOverrideSerializer
    search_fields = ["sku__sku_code", "sku__display_name", "transaction_reference", "reason_code",
                     "requested_by__username", "approved_by__username", "status"]

    def get_queryset(self):
        queryset = (
            super().get_queryset()
            .select_related("sku", "requested_by", "approved_by")
            .order_by("-created_at", "pk")
        )
        if self.request.query_params.get("pending") == "true":
            queryset = queryset.filter(status=ManualPriceOverride.Status.REQUESTED)
        return queryset

    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        override = self.get_object()
        from apps.pricing.overrides import PriceOverrideService
        try:
            approved = PriceOverrideService.approve(override=override, approver=request.user)
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValidationError as exc:
            return Response({"detail": " ".join(exc.messages)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(ManualPriceOverrideSerializer(approved).data)

    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        override = self.get_object()
        from apps.pricing.overrides import PriceOverrideService
        reason = request.data.get("reason", "")
        try:
            rejected = PriceOverrideService.reject(override=override, approver=request.user, reason=reason)
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValidationError as exc:
            return Response({"detail": " ".join(exc.messages)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(ManualPriceOverrideSerializer(rejected).data)


class PriceLockViewSet(SearchablePricingViewSet):
    model = PriceLock
    serializer_class = PriceLockSerializer
    search_fields = ["sku__sku_code", "sku__display_name", "basket_reference", "line_reference", "status"]

    def get_queryset(self):
        queryset = super().get_queryset().select_related("sku").order_by("-locked_at", "pk")
        basket = self.request.query_params.get("basket")
        if basket:
            queryset = queryset.filter(basket_reference=basket)
        return queryset


class PriceResolutionViewSet(viewsets.ViewSet):
    """Ask what something costs, without recording that you asked."""

    permission_classes = [permissions.IsAuthenticated]

    @action(detail=False, methods=["get"], url_path="resolve")
    def resolve(self, request):
        """Resolve a price for a branch, item, quantity and date.

        A GET, because it changes nothing. Making it a POST would invite an
        implementation that records the quote, and a quote is not a sale.
        """
        tenant_id = (
            getattr(request, "tenant_id", None)
            or getattr(getattr(request, "tenant", None), "pk", None)
            or getattr(request.user, "tenant_id", None)
        )
        params = request.query_params

        try:
            quantity = Decimal(str(params.get("quantity", "1")))
        except (InvalidOperation, ValueError):
            return Response(
                {"detail": "quantity must be a decimal number."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        service_date = params.get("service_date")
        try:
            resolved_date = date.fromisoformat(service_date) if service_date else date.today()
        except ValueError:
            return Response(
                {"detail": "service_date must be an ISO date."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            context = PricingContext(
                tenant_id=str(tenant_id or ""),
                branch_id=params.get("branch", ""),
                sku_id=params.get("sku", ""),
                service_date=resolved_date,
                quantity=quantity,
                currency=params.get("currency", "KES"),
                customer_id=params.get("customer") or None,
                customer_segment=params.get("customer_segment") or None,
                insurer_id=params.get("insurer") or None,
                branch_group_id=params.get("branch_group") or None,
            )
        except PricingError as exc:
            # Missing branch, tenant or date. Refusing beats resolving from an
            # item alone, which is how one branch's price reaches another's till.
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        try:
            resolved = PriceCatalogue.price(context=context)
        except AmbiguousPricing as exc:
            # 409: the configuration is in conflict and a human must fix it.
            return Response(
                {"detail": str(exc), "code": "AMBIGUOUS_PRICING"},
                status=status.HTTP_409_CONFLICT,
            )
        except NoPriceFound as exc:
            # Also 409, not 200 with a null. A client receiving a price field is
            # entitled to treat it as a price.
            return Response(
                {"detail": str(exc), "code": "NO_PRICE_FOUND"},
                status=status.HTTP_409_CONFLICT,
            )

        return Response(
            {
                "unit_price": format_money(resolved.unit_price),
                "currency": resolved.currency,
                "source": resolved.source,
                "source_reference": resolved.reference,
                "tax_inclusive": resolved.tax_inclusive,
                "explanation": resolved.explain(),
                "considered": list(resolved.considered),
                "context_hash": resolved.context_hash,
            }
        )

    @action(detail=False, methods=["post"], url_path="set-price")
    def set_price(self, request):
        tenant_id = (
            getattr(request, "tenant_id", None)
            or getattr(getattr(request, "tenant", None), "pk", None)
            or getattr(request.user, "tenant_id", None)
        )
        if not tenant_id:
            return Response({"detail": "Tenant workspace required."}, status=status.HTTP_400_BAD_REQUEST)

        sku_code = request.data.get("sku_code")
        unit_price = request.data.get("unit_price")
        if not sku_code or unit_price in (None, ""):
            return Response({"detail": "sku_code and unit_price are required."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            entry, created = PriceBookVersionService.save_tenant_retail_draft(
                tenant_id=tenant_id,
                sku_code=sku_code,
                unit_price=unit_price,
                minimum_allowed_price=request.data.get("minimum_allowed_price"),
                tax_inclusive=request.data.get("tax_inclusive", True),
                actor=request.user,
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValidationError as exc:
            return Response({"detail": " ".join(exc.messages)}, status=status.HTTP_400_BAD_REQUEST)

        return Response({
            "status": "DRAFT",
            "sku_code": entry.sku.sku_code,
            "unit_price": format_money(entry.unit_price),
            "minimum_allowed_price": format_money(entry.minimum_allowed_price) if entry.minimum_allowed_price else None,
            "tax_inclusive": entry.tax_inclusive,
            "price_book": entry.version.price_book.code,
            "version_id": str(entry.version_id),
            "version_number": entry.version.version_number,
            "created": created,
        }, status=status.HTTP_200_OK)

    @action(detail=False, methods=["post"], url_path="import-draft")
    def import_draft(self, request):
        """Preview or atomically load prices into the editable tenant draft.

        The browser parses CSV locally and submits structured rows, so files
        containing commercial data are never persisted merely for an import.
        The service still validates every row against the tenant SKU catalogue
        and never writes to an active price-book version.
        """
        tenant_id = (
            getattr(request, "tenant_id", None)
            or getattr(getattr(request, "tenant", None), "pk", None)
            or getattr(request.user, "tenant_id", None)
        )
        if not tenant_id:
            return Response(
                {"detail": "Tenant workspace required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        dry_run = request.data.get("dry_run", True)
        if not isinstance(dry_run, bool):
            return Response(
                {"detail": "dry_run must be true or false."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            result = PriceBookVersionService.import_tenant_retail_draft(
                tenant_id=tenant_id,
                rows=request.data.get("rows"),
                actor=request.user,
                dry_run=dry_run,
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValidationError as exc:
            return Response(
                {"detail": " ".join(exc.messages)},
                status=status.HTTP_400_BAD_REQUEST,
            )
        # A dry run deliberately returns a complete row-level validation report
        # with 200.  A non-dry run remains a failed request when invalid, so a
        # client can never mistake a rejected file for a saved draft.
        if result["errors"]:
            return Response(
                result,
                status=status.HTTP_200_OK if dry_run else status.HTTP_400_BAD_REQUEST,
            )
        return Response(result, status=status.HTTP_200_OK)
