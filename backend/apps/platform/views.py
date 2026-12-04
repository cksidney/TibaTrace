from django.conf import settings
from django.core.management import call_command
from django.db import connection
from django.http import JsonResponse
from django.shortcuts import render
from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.platform.admin_shell import (
    build_hq_dashboard_context,
    build_hq_workspace_context,
)


def pos_terminal_view(request):
    """Installer handoff only; the retired browser till cannot transact."""
    return render(
        request,
        "pos/installers.html",
        {"product_version": settings.DAWATRACE_VERSION},
    )


class PosDemoSeedView(APIView):
    """DEBUG-only: replenish multi-scenario POS queue data for the signed-in tenant."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        if not settings.DEBUG:
            return Response(
                {"detail": "Demo seeding is disabled outside DEBUG deployments."},
                status=status.HTTP_403_FORBIDDEN,
            )
        tenant = getattr(request.user, "tenant", None)
        slug = getattr(tenant, "slug", None) or "tibatrace-demo"
        call_command("seed_pos_dispensing_demo", tenant=slug, verbosity=0)
        return Response({"ok": True, "tenant": slug})


def health(request):
    with connection.cursor() as cursor:
        cursor.execute("SELECT 1")
        database_ok = cursor.fetchone() == (1,)
    return JsonResponse(
        {
            "status": "ok" if database_ok else "degraded",
            "product": settings.DAWATRACE_PRODUCT_NAME,
            "vendor": settings.DAWATRACE_VENDOR,
            "fhir_version": settings.FHIR_VERSION,
        },
        status=200 if database_ok else 503,
    )


class PlatformInfoSerializer(serializers.Serializer):
    product = serializers.CharField()
    vendor = serializers.CharField()
    api = serializers.CharField()
    tenant_id = serializers.CharField()


class PlatformInfoView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(responses=PlatformInfoSerializer)
    def get(self, request):
        return Response(
            {
                "product": settings.DAWATRACE_PRODUCT_NAME,
                "vendor": settings.DAWATRACE_VENDOR,
                "api": "DawaTrace API",
                "tenant_id": str(getattr(request, "tenant_id", "")),
            }
        )


class HQOverviewSerializer(serializers.Serializer):
    allowed_views = serializers.ListField(child=serializers.CharField())
    is_platform_owner = serializers.BooleanField()
    show_pos_handoff = serializers.BooleanField()
    attention_items = serializers.ListField(child=serializers.DictField())
    data_summary = serializers.ListField(child=serializers.DictField())
    generated_at = serializers.DateTimeField()
    is_platform_overview = serializers.BooleanField()
    metrics = serializers.ListField(child=serializers.DictField())
    network_items = serializers.ListField(child=serializers.DictField())
    scope_description = serializers.CharField()
    scope_label = serializers.CharField()
    tenant_id = serializers.CharField(allow_blank=True)
    tenant_name = serializers.CharField()
    user_name = serializers.CharField()


class HQOverviewView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(responses=HQOverviewSerializer)
    def get(self, request):
        tenant_id = getattr(request, "tenant_id", None) or request.user.tenant_id
        response = Response(build_hq_dashboard_context(request.user, tenant_id))
        response["Cache-Control"] = "private, no-store"
        return response


class HQWorkspaceSerializer(serializers.Serializer):
    generated_at = serializers.DateTimeField()
    business_modules = serializers.ListField(child=serializers.DictField())
    people = serializers.DictField()
    catalogue = serializers.DictField()
    commerce = serializers.DictField()
    governance = serializers.DictField()


class HQWorkspaceView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(responses=HQWorkspaceSerializer)
    def get(self, request):
        tenant_id = getattr(request, "tenant_id", None) or request.user.tenant_id
        if not tenant_id and not (
            request.user.is_superuser or request.user.is_platform_admin
        ):
            return Response(
                {"detail": "A tenant workspace is required."},
                status=403,
            )
        return Response(build_hq_workspace_context(tenant_id, actor=request.user, business_query={
            "module": request.query_params.get("business_module", ""),
            "q": request.query_params.get("business_q", ""),
            "page": request.query_params.get("business_page", "1"),
            "page_size": request.query_params.get("business_page_size"),
        }))
