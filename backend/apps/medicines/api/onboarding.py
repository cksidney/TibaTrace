import csv
import logging
from decimal import Decimal
from pathlib import Path

from django.core.cache import cache
from django.core.exceptions import PermissionDenied, ValidationError
from django.core.paginator import Paginator
from django.db.models import Count, Q
from django.http import FileResponse, HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.text import slugify
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from redis.exceptions import RedisError
from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.renderers import JSONRenderer
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.tenant_context import get_current_tenant_id
from apps.medicines.item_catalogue_control import catalogue_lock_state, set_catalogue_lock
from apps.medicines.item_list import (
    ITEM_LIST_COLUMNS,
    item_list_cells,
    item_list_csv,
    item_list_references,
    tenant_item_list_values,
)
from apps.medicines.national_matching import candidate_cache_key
from apps.medicines.onboarding import (
    StaleSetupReview,
    add_setup_item,
    assert_setup_access,
    assigned_setup_skus,
    missing_details,
    rename_setup_item,
    save_review,
    setup_status,
)
from apps.medicines.onboarding_completion import release_opening_setup, stage_opening_setup
from apps.medicines.onboarding_models import LegacyCatalogueImport, LegacyCatalogueItem
from apps.medicines.onboarding_upload import import_item_upload, opening_stocktake_csv
from apps.medicines.opening_count_confirmation import (
    confirm_previous_opening_counts,
    count_confirmation,
    opening_count_evidence,
)
from apps.tenancy.models import Tenant

STARTER_ITEM_CATALOGUE = Path(__file__).resolve().parents[1] / "data" / "tibatrace-starter-items-v1.csv"
DISCARDED_ITEM_FILTER = ~Q(review__has_key="discarded") | Q(review__discarded=False)
ITEM_LIST_CAPABILITIES = ("inventory.manage", "pricing.manage", "catalogue.manage")
logger = logging.getLogger(__name__)


class BatchInput(serializers.Serializer):
    batch_number = serializers.CharField(max_length=120)
    expiry_date = serializers.DateField()
    quantity = serializers.DecimalField(max_digits=18, decimal_places=4, min_value=Decimal("0.0001"))


class ReviewInput(serializers.Serializer):
    item_kind = serializers.ChoiceField(choices=["", "MEDICINE", "SUPPLY", "SERVICE"], default="", allow_blank=True)
    sales_unit = serializers.CharField(max_length=80, default="", allow_blank=True)
    pack_description = serializers.CharField(max_length=255, default="", allow_blank=True)
    confirmed_price = serializers.DecimalField(max_digits=18, decimal_places=4, min_value=Decimal(0), required=False, allow_null=True)
    confirmed_cost = serializers.DecimalField(max_digits=18, decimal_places=4, min_value=Decimal(0), required=False, allow_null=True)
    counted_quantity = serializers.DecimalField(max_digits=18, decimal_places=4, min_value=Decimal(0), required=False, allow_null=True)
    counted_on = serializers.DateField(required=False, allow_null=True)
    tax_category = serializers.ChoiceField(choices=["", "STANDARD", "ZERO_RATED", "EXEMPT"], default="", allow_blank=True)
    master_catalogue_code = serializers.CharField(max_length=120, default="", allow_blank=True)
    ppb_registration_number = serializers.CharField(max_length=160, required=False, allow_blank=True)
    barcode = serializers.CharField(max_length=100, default="", allow_blank=True)
    notes = serializers.CharField(max_length=4000, default="", allow_blank=True)
    excluded = serializers.BooleanField(default=False)
    batches = BatchInput(many=True, default=list)
    opening_sku_code = serializers.CharField(max_length=100, required=False, allow_blank=True)
    opening_storage = serializers.ChoiceField(choices=["AMBIENT", "COLD_CHAIN"], required=False)
    opening_tax_inclusive = serializers.BooleanField(required=False)
    opening_branch = serializers.UUIDField(required=False)
    opening_quarantine = serializers.UUIDField(required=False)

    def validate(self, attrs):
        if len(attrs["batches"]) > 100:
            raise serializers.ValidationError("At most 100 batches per item.")
        pairs = [(b["batch_number"], b["expiry_date"]) for b in attrs["batches"]]
        if len(set(pairs)) != len(pairs):
            raise serializers.ValidationError("Combine repeated batch/expiry rows instead of duplicating them.")
        if attrs["item_kind"] == "SERVICE" and attrs["batches"]:
            raise serializers.ValidationError("Services cannot have physical stock batches.")
        return attrs


def serialise(item, assigned_sku_code=None, count_evidence=None, national_references=None):
    if assigned_sku_code is None:
        assigned_sku_code = assigned_setup_skus(item.tenant_id, [item.pk]).get(str(item.pk), "")
    if count_evidence is None:
        count_evidence = opening_count_evidence(item.tenant) if not item.completion and item.review.get("counted_on") else {}
    previous = count_confirmation(item, count_evidence)
    return {"id":str(item.pk), "source_key":item.source_key, "source_row":item.source_row,
            "import_id":str(item.import_batch_id), "import_code":item.import_batch.code,
            "source_date":item.import_batch.source_date.isoformat(),
            "legacy_code":item.legacy_code, "proposed_sku_code":item.proposed_sku_code, "assigned_sku_code":assigned_sku_code,
            "source_name":item.source_name, "display_name":item.display_name, "source_uom":item.source_uom,
            "source_cost":str(item.source_cost), "source_price":str(item.source_price),
            "source_quantity":str(item.source_quantity), "source_product":item.source_product,
            "source_stock":item.source_stock, "source_issues":item.source_issues,
            "catalogue_cells":item_list_cells(item, national_references),
            "review":item.review, "status":setup_status(item, previous_count=previous),
            "missing_details":missing_details(item, previous_count=previous),
            "count_confirmation": {key: previous[key] for key in ("branch_id", "branch", "counted_on", "confirmed_at")} if previous else None,
            "updated_at":item.updated_at.isoformat(), "completion":item.completion, "saleable":False}


class SetupScope(APIView):
    permission_classes = [IsAuthenticated]

    def tenant_id(self, request):
        return get_current_tenant_id() or getattr(request, "tenant_id", None) or request.user.tenant_id

    def scoped(self, request):
        tenant_id = self.tenant_id(request)
        if tenant_id is None:
            return LegacyCatalogueItem.all_objects.none()
        return LegacyCatalogueItem.all_objects.filter(tenant_id=tenant_id)


class LegacyItemList(SetupScope):
    def get(self, request):
        tenant_id = self.tenant_id(request)
        if not any(request.user.has_capability(cap, tenant_id=tenant_id) for cap in ITEM_LIST_CAPABILITIES):
            return Response({"detail": "Catalogue setup authority is required."}, status=403)
        qs = self.scoped(request)
        count_evidence = opening_count_evidence(Tenant.objects.filter(pk=tenant_id).first() if tenant_id else None)
        if request.query_params.get("include_discarded") != "true":
            qs = qs.filter(DISCARDED_ITEM_FILTER)
        summary = qs.aggregate(
            total=Count("pk"),
            positive_stock=Count("pk", filter=Q(source_quantity__gt=0)),
            negative_stock=Count("pk", filter=Q(source_quantity__lt=0)),
            excluded=Count("pk", filter=Q(review__excluded=True)),
        )
        stock = request.query_params.get("stock", "")
        needs_medicine_sku = stock == "needs_medicine_sku"
        reviewed = qs.exclude(review={}).only(*(("review", "completion") if needs_medicine_sku else ("review",)))
        sku_candidates = []
        summary["details_complete"] = 0
        for item in reviewed.iterator():
            if setup_status(item, previous_count=count_confirmation(item, count_evidence)) != "DETAILS_COMPLETE":
                continue
            summary["details_complete"] += 1
            if needs_medicine_sku and not item.completion and item.review.get("item_kind") == "MEDICINE" and not item.review.get("opening_sku_code"):
                sku_candidates.append(item.pk)
        if needs_medicine_sku:
            qs = qs.filter(pk__in=sku_candidates)
        source_date = qs.order_by("pk").values_list("import_batch__source_date", flat=True).first()
        query = request.query_params.get("q", "").strip()[:200]
        if query:
            matching_codes = [item_id for item_id, sku in assigned_setup_skus(tenant_id).items()
                              if query.casefold() in sku.casefold()]
            qs = qs.filter(Q(source_name__icontains=query) | Q(review__display_name__icontains=query)
                           | Q(legacy_code__icontains=query) | Q(proposed_sku_code__icontains=query) | Q(pk__in=matching_codes)
                           | Q(review__barcode__icontains=query) | Q(source_product__upload_canonical__barcode__icontains=query)
                           | Q(**{"source_product__raw___source_columns__Workbook barcode as supplied__icontains": query})
                           | Q(review__master_catalogue_code__icontains=query) | Q(review__ppb_registration_number__icontains=query)
                           | Q(source_product__upload_canonical__master_catalogue_code__icontains=query)
                           | Q(source_product__upload_canonical__ppb_registration_number__icontains=query)
                           | Q(source_product__upload_canonical__brand__icontains=query)
                           | Q(source_product__upload_canonical__active_ingredient__icontains=query))
        if stock == "positive":
            qs = qs.filter(source_quantity__gt=0)
        elif stock == "negative":
            qs = qs.filter(source_quantity__lt=0)
        ordering = {"recent": "-updated_at", "item_code": "legacy_code"}.get(
            request.query_params.get("sort"), "-source_quantity"
        )
        qs = qs.order_by(ordering, "source_row", "pk")
        try:
            size = max(1, min(25, int(request.query_params.get("page_size", 25))))
        except (TypeError, ValueError):
            size = 25
        page = Paginator(qs.select_related("import_batch"), size).get_page(request.query_params.get("page", 1))
        assigned_codes = assigned_setup_skus(tenant_id, [item.pk for item in page])
        national_references = item_list_references(page)
        candidate_keys = {item.pk: candidate_cache_key(item) for item in page if not item.completion and
                          not (item.review.get("master_catalogue_code") and not item.review.get("national_match_issue"))}
        try:
            candidates = cache.get_many(candidate_keys.values()) if candidate_keys else {}
        except RedisError:
            logger.warning("National catalogue suggestions cache is unavailable.")
            candidates = {}
        imports = LegacyCatalogueImport.all_objects.filter(tenant_id=self.tenant_id(request)).annotate(item_count=Count("items", filter=~Q(items__review__discarded=True) | ~Q(items__review__has_key="discarded"))).filter(item_count__gt=0).order_by("-created_at", "id")
        return Response({"catalogue_headings": list(ITEM_LIST_COLUMNS.values()),
                         "summary":summary, "count":page.paginator.count, "page":page.number,
                         "pages":page.paginator.num_pages, "can_edit":bool(self.tenant_id(request) and
                          request.user.has_capability("inventory.manage", tenant_id=self.tenant_id(request))),
                         "can_lock_catalogue":bool(self.tenant_id(request) and
                          request.user.has_capability("catalogue.manage", tenant_id=self.tenant_id(request))),
                         "can_stage_opening_file":bool(self.tenant_id(request) and all(
                             request.user.has_capability(cap, tenant_id=self.tenant_id(request))
                             for cap in ("inventory.manage", "catalogue.manage", "pricing.price_book.manage"))),
                         "can_release_opening_file":bool(self.tenant_id(request) and all(
                             request.user.has_capability(cap, tenant_id=self.tenant_id(request))
                             for cap in ("inventory.manage", "quality.release"))),
                         "catalogue_lock":catalogue_lock_state(self.tenant_id(request)) if self.tenant_id(request) else
                          {"is_locked":False, "version":0, "item_count":0, "content_sha256":"", "locked_at":None},
                         "source_date":source_date.isoformat() if source_date else None,
                         "imports":[{"id":str(batch.pk), "code":batch.code, "source_date":batch.source_date.isoformat(),
                                     "source_filename":batch.provenance.get("source_filename", ""), "item_count":batch.item_count} for batch in imports],
                         "results":[{**serialise(item, assigned_codes.get(str(item.pk), ""), count_evidence, national_references),
                                     "national_candidates": candidates.get(candidate_keys.get(item.pk), [])} for item in page]})


class ItemUploadInput(serializers.Serializer):
    rows = serializers.ListField(child=serializers.JSONField())
    source_date = serializers.DateField()
    source_filename = serializers.CharField(max_length=255)
    dry_run = serializers.BooleanField(default=True)
    column_mapping = serializers.JSONField(default=dict)

    def validate_column_mapping(self, value):
        if not isinstance(value, dict) or len(value) > 100:
            raise serializers.ValidationError("Column mapping must contain at most 100 source headings.")
        if any(not isinstance(key, str) or len(key) > 200 or not isinstance(mapped, str) or len(mapped) > 100
               for key, mapped in value.items()):
            raise serializers.ValidationError("Column mapping headings and destinations must be text.")
        return value

    def validate_source_date(self, value):
        if value > timezone.localdate():
            raise serializers.ValidationError("The source-data date cannot be in the future.")
        return value

    def validate_source_filename(self, value):
        if "\x00" in value:
            raise serializers.ValidationError("Remove null characters from the filename.")
        return value


class LegacyItemUpload(SetupScope):
    def post(self, request):
        tenant_id = self.tenant_id(request)
        if tenant_id is None:
            return Response({"detail":"Select an explicit tenant workspace before uploading item data."}, status=403)
        try:
            assert_setup_access(request.user, tenant_id)
        except PermissionDenied as exc:
            return Response({"detail":str(exc)}, status=403)
        payload = ItemUploadInput(data=request.data)
        payload.is_valid(raise_exception=True)
        tenant = get_object_or_404(Tenant, pk=tenant_id)
        try:
            result = import_item_upload(tenant=tenant, actor=request.user, **payload.validated_data)
        except ValidationError as exc:
            return Response({"detail":" ".join(exc.messages)}, status=400)
        return Response(result, headers={"Cache-Control":"no-store"})


class CatalogueLockInput(serializers.Serializer):
    action = serializers.ChoiceField(choices=["lock", "unlock"])
    reason = serializers.CharField(max_length=2000, allow_blank=False)


class LegacyItemCatalogueLock(SetupScope):
    def post(self, request):
        tenant_id = self.tenant_id(request)
        if tenant_id is None:
            return Response({"detail":"Select a tenant workspace before changing its item-list lock."}, status=403)
        payload = CatalogueLockInput(data=request.data)
        payload.is_valid(raise_exception=True)
        try:
            control = set_catalogue_lock(tenant_id=tenant_id, actor=request.user, **payload.validated_data)
        except PermissionDenied as exc:
            return Response({"detail":str(exc)}, status=403)
        except ValidationError as exc:
            return Response({"detail":" ".join(exc.messages)}, status=400)
        return Response(catalogue_lock_state(control.tenant_id), headers={"Cache-Control":"no-store"})


class CsvSetupDownload(SetupScope):
    renderer_classes = [JSONRenderer]

    def perform_content_negotiation(self, request, force=False):
        # The successful HttpResponse supplies its CSV content type. Accept a
        # CSV attachment request while retaining JSON for permission/API errors.
        return super().perform_content_negotiation(request, force=True)


class StarterItemCatalogueDownload(CsvSetupDownload):
    @extend_schema(responses={(200, "text/csv"): OpenApiTypes.BINARY})
    def get(self, request):
        tenant_id = self.tenant_id(request)
        if tenant_id is None:
            return Response({"detail": "Select a tenant workspace before downloading the starter item list."}, status=403)
        assert_setup_access(request.user, tenant_id)
        if request.query_params.get("layout") != "item-master":
            response = FileResponse(STARTER_ITEM_CATALOGUE.open("rb"), as_attachment=True,
                                    content_type="text/csv; charset=utf-8")
            response["Cache-Control"] = "private, no-store"
            return response
        with STARTER_ITEM_CATALOGUE.open(encoding="utf-8-sig", newline="") as source:
            rows = ({**row, "source_number": number} for number, row in enumerate(csv.DictReader(source), 1))
            return item_list_response(item_list_csv(rows), "tibatrace-starter-item-list.csv")


def item_list_response(content, filename):
    response = HttpResponse(content, content_type="text/csv; charset=utf-8")
    response["Content-Disposition"] = f'attachment; filename="{filename}"'
    response["Cache-Control"] = "private, no-store"
    return response


class TenantItemCatalogueDownload(CsvSetupDownload):
    @extend_schema(responses={(200, "text/csv"): OpenApiTypes.BINARY})
    def get(self, request):
        tenant_id = self.tenant_id(request)
        if not tenant_id or not any(
                request.user.has_capability(cap, tenant_id=tenant_id) for cap in ITEM_LIST_CAPABILITIES):
            return Response({"detail": "Catalogue setup authority in a tenant workspace is required."}, status=403)
        if request.query_params.get("source") == "blank":
            return item_list_response(item_list_csv(), "tibatrace-universal-items-template.csv")
        tenant = get_object_or_404(Tenant, pk=tenant_id)
        items = self.scoped(request).filter(DISCARDED_ITEM_FILTER).order_by("legacy_code", "source_row", "pk")
        return item_list_response(item_list_csv(tenant_item_list_values(items.iterator())),
                                  f"tibatrace-item-list-{slugify(tenant.slug) or 'tenant'}.csv")


class LegacyOpeningStocktakeTemplate(CsvSetupDownload):
    def get(self, request):
        tenant_id = self.tenant_id(request)
        if tenant_id is None:
            return Response({"detail":"Select an explicit tenant workspace before downloading a count sheet."}, status=403)
        try:
            assert_setup_access(request.user, tenant_id)
        except PermissionDenied as exc:
            return Response({"detail":str(exc)}, status=403)
        tenant = get_object_or_404(Tenant, pk=tenant_id)
        items = self.scoped(request)
        import_id = request.query_params.get("import_id")
        if import_id:
            try:
                batch = get_object_or_404(LegacyCatalogueImport.all_objects, tenant=tenant, pk=import_id)
            except (ValidationError, ValueError):
                return Response({"detail":"Import not found."}, status=404)
            items = items.filter(import_batch=batch)
        content = opening_stocktake_csv(items.order_by("import_batch__created_at", "source_row", "id").iterator())
        response = HttpResponse(content, content_type="text/csv; charset=utf-8")
        filename = f"tibatrace-opening-stocktake-{slugify(tenant.slug) or 'tenant'}.csv"
        response["Content-Disposition"] = f'attachment; filename="{filename}"'
        response["Cache-Control"] = "no-store"
        return response


class AddSetupItemInput(serializers.Serializer):
    request_id = serializers.UUIDField()
    name = serializers.CharField(max_length=255)
    item_kind = serializers.ChoiceField(choices=["MEDICINE", "SUPPLY", "SERVICE"])
    sales_unit = serializers.CharField(max_length=50)
    pack_description = serializers.CharField(max_length=255)
    barcode = serializers.CharField(max_length=100, allow_blank=True, default="")
    ppb_registration_number = serializers.CharField(max_length=160, allow_blank=True, default="")
    master_catalogue_code = serializers.CharField(max_length=120, allow_blank=True, default="")

    def validate(self, attrs):
        if attrs["ppb_registration_number"] and attrs["item_kind"] != "MEDICINE":
            raise serializers.ValidationError({"ppb_registration_number": "A medicine registration number only applies to medicines."})
        if attrs["master_catalogue_code"] and attrs["item_kind"] != "MEDICINE":
            raise serializers.ValidationError({"master_catalogue_code": "An eTCD ID only applies to medicines."})
        return attrs


class LegacyItemAdd(SetupScope):
    @extend_schema(request=AddSetupItemInput)
    def post(self, request):
        tenant_id = self.tenant_id(request)
        if tenant_id is None:
            raise PermissionDenied("Select a tenant workspace before adding an item.")
        payload = AddSetupItemInput(data=request.data)
        payload.is_valid(raise_exception=True)
        try:
            item, created = add_setup_item(tenant_id=tenant_id, actor=request.user, **payload.validated_data)
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=403)
        except ValidationError as exc:
            return Response({"detail": " ".join(exc.messages)}, status=400)
        return Response(serialise(item), status=201 if created else 200, headers={"Cache-Control": "no-store"})


class LegacyItemReview(SetupScope):
    def post(self, request, pk):
        item = get_object_or_404(self.scoped(request), pk=pk)
        try:
            assert_setup_access(request.user, item.tenant_id)
        except PermissionDenied as exc:
            return Response({"detail":str(exc)}, status=403)
        serializer = ReviewInput(data=request.data.get("review", {}))
        serializer.is_valid(raise_exception=True)
        # JSON-safe canonical values; preserve Decimal precision as strings.
        review = dict(serializer.data)
        try:
            item = save_review(item=item, actor=request.user, review=review,
                               expected_updated_at=request.data.get("expected_updated_at"), prefer_explicit_reference=True)
        except StaleSetupReview as exc:
            return Response({"detail":str(exc)}, status=409)
        except ValidationError as exc:
            return Response({"detail":" ".join(exc.messages)}, status=400)
        return Response(serialise(item))


class RenameSetupItemInput(serializers.Serializer):
    display_name = serializers.CharField(max_length=255, allow_blank=True)
    expected_updated_at = serializers.CharField(max_length=64)


class LegacyItemRename(SetupScope):
    @extend_schema(request=RenameSetupItemInput)
    def post(self, request, pk):
        item = get_object_or_404(self.scoped(request), pk=pk)
        payload = RenameSetupItemInput(data=request.data)
        payload.is_valid(raise_exception=True)
        try:
            item = rename_setup_item(item=item, actor=request.user, **payload.validated_data)
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=403)
        except StaleSetupReview as exc:
            return Response({"detail": str(exc)}, status=409)
        except ValidationError as exc:
            return Response({"detail": " ".join(exc.messages)}, status=400)
        return Response(serialise(item))


class StageSetupInput(serializers.Serializer):
    expected_updated_at = serializers.CharField()
    sku_id = serializers.UUIDField(required=False, allow_null=True)
    branch_id = serializers.UUIDField()
    quarantine_location_id = serializers.UUIDField()
    product_match_confirmed = serializers.BooleanField()
    unit_match_confirmed = serializers.BooleanField()
    tax_inclusive = serializers.BooleanField()
    storage_requirement = serializers.ChoiceField(choices=["AMBIENT", "COLD_CHAIN"])
    reason = serializers.CharField(max_length=2000, allow_blank=False)


class LegacyItemStage(SetupScope):
    def post(self, request, pk):
        item = get_object_or_404(self.scoped(request), pk=pk)
        payload = StageSetupInput(data=request.data)
        payload.is_valid(raise_exception=True)
        values = dict(payload.validated_data)
        expected = values.pop("expected_updated_at")
        try:
            item = stage_opening_setup(item=item, actor=request.user, expected_updated_at=expected, values=values)
        except StaleSetupReview as exc:
            return Response({"detail":str(exc)}, status=409)
        except PermissionDenied as exc:
            return Response({"detail":str(exc)}, status=403)
        except ValidationError as exc:
            return Response({"detail":" ".join(exc.messages)}, status=400)
        return Response(serialise(item))


class ReleaseSetupInput(serializers.Serializer):
    expected_updated_at = serializers.CharField()
    destination_location_id = serializers.UUIDField()
    reason = serializers.CharField(max_length=2000, allow_blank=False)


class LegacyItemRelease(SetupScope):
    def post(self, request, pk):
        item = get_object_or_404(self.scoped(request), pk=pk)
        payload = ReleaseSetupInput(data=request.data)
        payload.is_valid(raise_exception=True)
        try:
            item = release_opening_setup(item=item, actor=request.user, **payload.validated_data)
        except StaleSetupReview as exc:
            return Response({"detail":str(exc)}, status=409)
        except PermissionDenied as exc:
            return Response({"detail":str(exc)}, status=403)
        except ValidationError as exc:
            return Response({"detail":" ".join(exc.messages)}, status=400)
        return Response(serialise(item))


class LegacyOpeningCountUpload(SetupScope):
    def post(self, request):
        from apps.medicines.onboarding_counts import import_opening_counts
        class CountsInput(serializers.Serializer):
            rows = serializers.ListField(child=serializers.DictField(), min_length=1, max_length=5000)
            dry_run = serializers.BooleanField(default=True)
        payload = CountsInput(data=request.data)
        payload.is_valid(raise_exception=True)
        try:
            result = import_opening_counts(tenant_id=self.tenant_id(request), actor=request.user, **payload.validated_data)
        except PermissionDenied as exc:
            return Response({'detail': str(exc)}, status=403)
        except StaleSetupReview as exc:
            return Response({'detail': str(exc)}, status=409)
        except ValidationError as exc:
            return Response({'detail': ' '.join(exc.messages)}, status=400)
        return Response(result)


class OpeningStockFileInput(serializers.Serializer):
    rows = serializers.ListField(child=serializers.DictField(), min_length=1, max_length=5000)
    source_filename = serializers.CharField(max_length=255)
    branch_id = serializers.UUIDField()
    quarantine_location_id = serializers.UUIDField()
    reason = serializers.CharField(max_length=2000)
    preview_token = serializers.CharField(max_length=64, required=False)


class ConfirmOpeningCountInput(serializers.Serializer):
    branch_id = serializers.UUIDField()
    counted_on = serializers.DateField()
    reason = serializers.CharField(max_length=2000)


class OpeningCountConfirmation(SetupScope):
    @extend_schema(request=ConfirmOpeningCountInput)
    def post(self, request):
        payload = ConfirmOpeningCountInput(data=request.data)
        payload.is_valid(raise_exception=True)
        values = payload.validated_data
        try:
            result = confirm_previous_opening_counts(
                tenant_id=self.tenant_id(request), actor=request.user, branch_id=values["branch_id"],
                expected_count_date=values["counted_on"].isoformat(), reason=values["reason"],
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=403)
        except ValidationError as exc:
            return Response({"detail": " ".join(exc.messages)}, status=400)
        return Response(result, headers={"Cache-Control": "no-store"})


class OpeningStockFile(SetupScope):
    def post(self, request):
        from apps.medicines.opening_file import process_opening_file

        payload = OpeningStockFileInput(data=request.data)
        payload.is_valid(raise_exception=True)
        try:
            result = process_opening_file(
                tenant_id=self.tenant_id(request), actor=request.user, **payload.validated_data,
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=403)
        except StaleSetupReview as exc:
            return Response({"detail": str(exc)}, status=409)
        except ValidationError as exc:
            return Response({"detail": " ".join(exc.messages)}, status=400)
        return Response(result, headers={"Cache-Control": "no-store"})


class OpeningStockFileTemplate(CsvSetupDownload):
    @extend_schema(responses={(200, "text/csv"): OpenApiTypes.BINARY})
    def get(self, request):
        from apps.medicines.opening_file import opening_file_csv

        tenant_id = self.tenant_id(request)
        if tenant_id is None:
            return Response({"detail": "Select a tenant workspace."}, status=403)
        assert_setup_access(request.user, tenant_id)
        items = self.scoped(request).filter(completion={}).filter(
            ~Q(review__has_key="excluded") | Q(review__excluded=False),
        )
        starter = request.query_params.get("source") == "starter"
        if starter:
            with STARTER_ITEM_CATALOGUE.open(encoding="utf-8-sig", newline="") as source:
                content = opening_file_csv(starter_rows=csv.DictReader(source))
        else:
            content = opening_file_csv(
                items.order_by("source_name", "id").iterator() if request.query_params.get("prefill") == "true" else (),
            )
        response = HttpResponse(content, content_type="text/csv; charset=utf-8")
        filename = "tibatrace-starter-opening-stock.csv" if starter else "tibatrace-opening-stock-upload.csv"
        response["Content-Disposition"] = f'attachment; filename="{filename}"'
        response["Cache-Control"] = "private, no-store"
        return response


class OpeningStockFileRelease(SetupScope):
    def post(self, request):
        from apps.medicines.opening_file import release_opening_file_stock

        class Input(serializers.Serializer):
            branch_id = serializers.UUIDField()
            quarantine_location_id = serializers.UUIDField()
            destination_location_id = serializers.UUIDField()
            reason = serializers.CharField(max_length=2000)
            preview_token = serializers.CharField(max_length=64, required=False)
            selected_ids = serializers.ListField(child=serializers.UUIDField(), max_length=5000, required=False)

        payload = Input(data=request.data)
        payload.is_valid(raise_exception=True)
        try:
            result = release_opening_file_stock(
                tenant_id=self.tenant_id(request), actor=request.user, **payload.validated_data,
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=403)
        except StaleSetupReview as exc:
            return Response({"detail": str(exc)}, status=409)
        except ValidationError as exc:
            return Response({"detail": " ".join(exc.messages)}, status=400)
        return Response(result, headers={"Cache-Control": "no-store"})


class LegacyImportDiscard(SetupScope):
    def post(self, request, pk):
        from django.db import transaction

        from apps.medicines.onboarding_discard import discard_import
        class Input(serializers.Serializer):
            reason = serializers.CharField(max_length=2000)
            expected_items = serializers.IntegerField(min_value=1)
        data = Input(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            with transaction.atomic():
                batch = get_object_or_404(LegacyCatalogueImport.all_objects, pk=pk, tenant_id=self.tenant_id(request))
                result = discard_import(batch=batch, actor=request.user, **data.validated_data)
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=403)
        except ValidationError as exc:
            return Response({"detail": exc.messages}, status=400)
        return Response(result)
