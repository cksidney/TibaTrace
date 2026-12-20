from django.core.exceptions import PermissionDenied as DjangoPermissionDenied
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError
from django.db.models import Q
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.exceptions import MethodNotAllowed, NotFound, PermissionDenied, ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response

from apps.audit.service import log_audit
from apps.core.api.viewsets import TenantModelViewSet
from apps.patients.api.serializers import (
    PatientAllergySerializer,
    PatientClinicalSummarySerializer,
    PatientIdentifierCreateSerializer,
    PatientIdentifierSerializer,
    PatientIdentifierVerificationSerializer,
    PatientMedicationHistorySerializer,
    PatientProfileUpdateSerializer,
    PatientRecordStateSerializer,
    PatientRegisterSerializer,
    PatientSerializer,
)
from apps.patients.models import Patient, PatientClinicalSummary, PatientIdentifier
from apps.patients.services import (
    PatientClinicalSummaryService,
    PatientGovernanceService,
)
from apps.prescription.models import PatientMedicationHistory
from apps.tenancy.models import Tenant


class OptionalPatientRegisterPagination(PageNumberPagination):
    page_size = 25
    page_size_query_param = "page_size"
    max_page_size = 25

    def paginate_queryset(self, queryset, request, view=None):
        if self.page_query_param not in request.query_params:
            return None
        return super().paginate_queryset(queryset, request, view)


class PatientViewSet(TenantModelViewSet):
    queryset = Patient.all_objects.select_related("clinical_summary").prefetch_related(
        "identifiers",
        "allergies",
        "medication_statements",
    )
    serializer_class = PatientSerializer
    pagination_class = OptionalPatientRegisterPagination
    read_capability = "patients.read"
    write_capability = "patients.write"
    action_capabilities = {
        "create": ("patients.read", "patients.create"),
        "identifiers": (
            "patients.identity.view",
            "patients.identity.manage",
        ),
        "verify_identifier": (
            "patients.identity.manage",
            "patients.identity.manage",
        ),
        "allergies": (
            "patients.sensitive.view",
            "patients.allergy.record",
        ),
        "medication_history": (
            "patients.sensitive.view",
            "patients.sensitive.view",
        ),
        "clinical_summary": (
            "patients.sensitive.view",
            "patients.clinical_summary.manage",
        ),
    }
    search_fields = (
        "internal_reference_id",
        "patient_number",
        "external_patient_reference",
        "first_name",
        "last_name",
        "phone",
    )

    def get_permissions(self):
        capabilities = self.action_capabilities.get(self.action)
        if capabilities:
            self.read_capability, self.write_capability = capabilities
        return super().get_permissions()

    def get_serializer_class(self):
        if self._is_register_query():
            return PatientRegisterSerializer
        return super().get_serializer_class()

    def _is_register_query(self):
        return self.action == "list" and "page" in self.request.query_params

    def _log_patient_access(self, *, action, object_id, metadata=None):
        request = self.request
        log_audit(
            tenant_id=request.tenant_id,
            action=action,
            model_name="Patient",
            object_id=str(object_id),
            actor_id=request.user.id,
            metadata={
                **(metadata or {}),
                "source_ip": request.META.get("REMOTE_ADDR") or "",
                "user_agent": (request.META.get("HTTP_USER_AGENT") or "")[:512],
            },
        )

    def list(self, request, *args, **kwargs):
        response = super().list(request, *args, **kwargs)
        page = response.data if isinstance(response.data, dict) else {}
        rows = page.get("results", response.data if isinstance(response.data, list) else [])
        self._log_patient_access(
            action="PATIENT_REGISTER_QUERIED",
            object_id="register",
            metadata={
                "page": request.query_params.get("page", "1")[:20],
                "page_size": len(rows),
                "result_count": page.get("count", len(rows)),
                "record_state_filter": request.query_params.get(
                    "state", "active" if self._is_register_query() else "all"
                ),
                "verification_filter": request.query_params.get("verification", ""),
                "search_used": self._is_register_query()
                and bool(request.query_params.get("q", "").strip()),
            },
        )
        return response

    def retrieve(self, request, *args, **kwargs):
        response = super().retrieve(request, *args, **kwargs)
        self._log_patient_access(
            action="PATIENT_RECORD_VIEWED",
            object_id=response.data["id"],
            metadata={"access_surface": "patient_record_dialog"},
        )
        return response

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return Patient.all_objects.none()
        queryset = Patient.all_objects.filter(tenant_id=self.request.tenant_id)
        if self._is_register_query():
            state = self.request.query_params.get("state", "active").strip().lower()
            if state == "active":
                queryset = queryset.filter(is_active=True)
            elif state == "inactive":
                queryset = queryset.filter(is_active=False)
            elif state != "all":
                raise ValidationError({"state": "Choose active, inactive or all."})
            verification = self.request.query_params.get("verification", "").strip().upper()
            if verification:
                if len(verification) > 50 or not verification.replace("_", "").isalnum():
                    raise ValidationError({"verification": "Enter a valid verification state."})
                queryset = queryset.filter(verification_status=verification)
            query = self.request.query_params.get("q", "").strip()
            if query:
                if len(query) > 120:
                    raise ValidationError({"q": "Search text must be 120 characters or fewer."})
                search = (
                    Q(first_name__icontains=query)
                    | Q(last_name__icontains=query)
                    | Q(preferred_name__icontains=query)
                    | Q(patient_number__icontains=query)
                )
                name_tokens = query.split()
                if len(name_tokens) > 1:
                    full_name_match = Q()
                    for token in name_tokens:
                        full_name_match &= (
                            Q(first_name__icontains=token)
                            | Q(last_name__icontains=token)
                            | Q(preferred_name__icontains=token)
                        )
                    search |= full_name_match
                capabilities = getattr(self.request, "effective_capabilities", set())
                if "*" in capabilities or "patients.sensitive.view" in capabilities:
                    search |= Q(phone__icontains=query) | Q(email__icontains=query)
                if "*" in capabilities or "patients.identity.view" in capabilities:
                    search |= Q(internal_reference_id__icontains=query) | Q(external_patient_reference__icontains=query)
                queryset = queryset.filter(search)
            queryset = queryset.order_by("-updated_at", "-pk")
        capabilities = getattr(
            self.request,
            "effective_capabilities",
            set(),
        )
        if not self._is_register_query() and (
            "*" in capabilities or "patients.sensitive.view" in capabilities
        ):
            queryset = queryset.select_related(
                "clinical_summary"
            ).prefetch_related("allergies", "medication_statements")
        if not self._is_register_query() and (
            "*" in capabilities or "patients.identity.view" in capabilities
        ):
            queryset = queryset.prefetch_related("identifiers")
        return queryset

    def update(self, request, *args, **kwargs):
        raise MethodNotAllowed(request.method, detail="Use the audited patient profile workflow.")

    def partial_update(self, request, *args, **kwargs):
        raise MethodNotAllowed(request.method, detail="Use the audited patient profile workflow.")

    def destroy(self, request, *args, **kwargs):
        raise MethodNotAllowed(request.method, detail="Patient records are archived; permanent deletion is not available here.")

    @action(detail=True, methods=["patch"])
    def profile(self, request, pk=None):
        patient = self.get_object()
        serializer = PatientProfileUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = dict(serializer.validated_data)
        reason = values.pop("reason")
        try:
            patient = PatientGovernanceService.update_profile(
                patient=patient,
                actor=request.user,
                reason=reason,
                **values,
            )
        except DjangoValidationError as exc:
            raise ValidationError(getattr(exc, "message_dict", None) or exc.messages) from exc
        except DjangoPermissionDenied as exc:
            raise PermissionDenied(str(exc)) from exc
        return Response(PatientSerializer(patient, context=self.get_serializer_context()).data)

    @action(detail=True, methods=["post"], url_path="record-state")
    def record_state(self, request, pk=None):
        patient = self.get_object()
        serializer = PatientRecordStateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            patient = PatientGovernanceService.set_record_active(
                patient=patient,
                actor=request.user,
                **serializer.validated_data,
            )
        except DjangoValidationError as exc:
            raise ValidationError(getattr(exc, "message_dict", None) or exc.messages) from exc
        except DjangoPermissionDenied as exc:
            raise PermissionDenied(str(exc)) from exc
        return Response(PatientSerializer(patient, context=self.get_serializer_context()).data)

    def perform_create(self, serializer):
        values = dict(serializer.validated_data)
        internal_reference_id = values.pop("internal_reference_id")
        patient_number = values.pop("patient_number", "") or internal_reference_id
        try:
            serializer.instance = PatientGovernanceService.create_patient(
                tenant=Tenant.objects.get(id=self.request.tenant_id),
                actor=self.request.user,
                patient_number=patient_number,
                internal_reference_id=internal_reference_id,
                **values,
            )
        except DjangoValidationError as exc:
            raise ValidationError(getattr(exc, "message_dict", None) or exc.messages) from exc
        except DjangoPermissionDenied as exc:
            raise PermissionDenied(str(exc)) from exc
        except IntegrityError as exc:
            tenant_id = self.request.tenant_id
            if Patient.all_objects.filter(
                tenant_id=tenant_id,
                internal_reference_id=internal_reference_id,
            ).exists():
                raise ValidationError(
                    {"internal_reference_id": "This internal reference already exists in the tenant."}
                ) from exc
            if patient_number and Patient.all_objects.filter(
                tenant_id=tenant_id,
                patient_number=patient_number,
            ).exists():
                raise ValidationError(
                    {"patient_number": "This patient number already exists in the tenant."}
                ) from exc
            raise

    @action(detail=True, methods=["get", "post"])
    def identifiers(self, request, pk=None):
        patient = self.get_object()
        if request.method == "GET":
            serializer = PatientIdentifierSerializer(
                patient.identifiers.all(),
                many=True,
                context=self.get_serializer_context(),
            )
            self._log_patient_access(
                action="PATIENT_IDENTIFIERS_VIEWED",
                object_id=patient.id,
                metadata={"access_surface": "patient_identifiers_dialog"},
            )
            return Response(serializer.data)
        input_serializer = PatientIdentifierCreateSerializer(data=request.data)
        input_serializer.is_valid(raise_exception=True)
        try:
            identifier = PatientGovernanceService.add_identifier(
                patient=patient,
                actor=request.user,
                **input_serializer.validated_data,
            )
        except DjangoValidationError as exc:
            raise ValidationError(getattr(exc, "message_dict", None) or exc.messages) from exc
        except DjangoPermissionDenied as exc:
            raise PermissionDenied(str(exc)) from exc
        return Response(
            PatientIdentifierSerializer(identifier).data,
            status=status.HTTP_201_CREATED,
        )

    @action(
        detail=True,
        methods=["post"],
        url_path=r"identifiers/(?P<identifier_id>[^/.]+)/verify",
    )
    def verify_identifier(self, request, pk=None, identifier_id=None):
        patient = self.get_object()
        identifier = PatientIdentifier.all_objects.filter(
            tenant_id=request.tenant_id,
            patient=patient,
            pk=identifier_id,
        ).first()
        if identifier is None:
            raise NotFound("Patient identifier was not found in this patient record.")
        serializer = PatientIdentifierVerificationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            identifier = PatientGovernanceService.verify_identifier(
                identifier=identifier,
                actor=request.user,
                **serializer.validated_data,
            )
        except DjangoValidationError as exc:
            raise ValidationError(getattr(exc, "message_dict", None) or exc.messages) from exc
        except DjangoPermissionDenied as exc:
            raise PermissionDenied(str(exc)) from exc
        return Response(PatientIdentifierSerializer(identifier).data)

    @action(detail=True, methods=["get", "post"])
    def allergies(self, request, pk=None):
        patient = self.get_object()
        if request.method == "GET":
            return Response(
                PatientAllergySerializer(
                    patient.allergies.all(),
                    many=True,
                ).data
            )
        serializer = PatientAllergySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        allergy = PatientGovernanceService.record_allergy(
            patient=patient,
            actor=request.user,
            **serializer.validated_data,
        )
        return Response(
            PatientAllergySerializer(allergy).data,
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["get"], url_path="medication-history")
    def medication_history(self, request, pk=None):
        patient = self.get_object()
        history = PatientMedicationHistory.all_objects.filter(
            tenant_id=request.tenant_id,
            patient=patient,
        ).order_by("-supplied_at")
        return Response(
            PatientMedicationHistorySerializer(history, many=True).data
        )

    @action(detail=True, methods=["get", "put"], url_path="clinical-summary")
    def clinical_summary(self, request, pk=None):
        patient = self.get_object()
        if request.method == "GET":
            summary = PatientClinicalSummary.all_objects.filter(
                tenant_id=request.tenant_id,
                patient=patient,
            ).first()
            if not summary:
                return Response(status=status.HTTP_204_NO_CONTENT)
            return Response(PatientClinicalSummarySerializer(summary).data)
        serializer = PatientClinicalSummarySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = dict(serializer.validated_data)
        summary = PatientClinicalSummaryService.update_summary(
            patient=patient,
            actor=request.user,
            source=values.pop("source", "NOT_RECORDED"),
            verification_status=values.pop("verification_status", "UNVERIFIED"),
            **values,
        )
        return Response(PatientClinicalSummarySerializer(summary).data)
