"""Filtered clinical governance history and HQ snapshot projections."""
from functools import reduce
from operator import or_

from django.db.models import Q
from rest_framework import serializers
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView

from apps.audit.service import log_audit
from apps.cds.models import ClinicalKnowledgeRelease
from apps.clinical.models import ClinicalCondition, ClinicalEncounter, ClinicalObservation
from apps.fhir.models import FHIRIdempotencyRecord
from apps.patients.models import Patient
from apps.prescription.models import ClinicalSubstitution, DispensingEpisode, DispensingLabel
from apps.terminology.models import FHIRCodeSystemRegistration, FHIRValueSetRegistration


def _knowledge_releases(release):
    return {
        "id": str(release.id),
        "code": release.code,
        "version": release.version,
        "source": release.source,
        "source_version": release.source_version,
        "licence": release.licence,
        "effective_date": release.effective_date,
        "expires_at": release.expires_at,
        "is_active": release.is_active,
        "classification": release.content_classification,
        # Truncated for list view; full digest available for particulars.
        "checksum": (release.checksum_sha256 or "")[:12],
        "checksum_full": release.checksum_sha256 or "",
    }


def _code_systems(system):
    return {
        "id": str(system.id),
        "name": system.name,
        "title": system.title,
        "url": system.url,
        "version": system.version.version if system.version_id else "",
        "content_mode": system.content_mode,
        "is_global": system.is_global,
        "concept_count": len(system.concepts_json or []),
        "sample_concepts": [
            {
                "code": str(concept.get("code") or ""),
                "display": str(concept.get("display") or concept.get("code") or ""),
            }
            for concept in (system.concepts_json or [])[:8]
            if isinstance(concept, dict)
        ],
    }


def _value_sets(value_set):
    return {
        "id": str(value_set.id),
        "name": value_set.name,
        "title": value_set.title,
        "url": value_set.url,
        "version": value_set.version.version if value_set.version_id else "",
        "is_global": value_set.is_global,
        "compose": value_set.compose_json or {},
    }


def _encounters(encounter):
    return {
        "id": str(encounter.id),
        "patient_name": (
            " ".join(
                p for p in (encounter.patient.first_name, encounter.patient.last_name) if p
            ).strip()
            or encounter.patient.patient_number
        )
        if encounter.patient
        else None,
        "patient_number": encounter.patient.patient_number if encounter.patient else "",
        "status": encounter.status,
        "encounter_class": encounter.encounter_class,
        "practitioner_name": (
            (encounter.practitioner.professional_name or "").strip()
            or " ".join(
                p
                for p in (
                    encounter.practitioner.first_name,
                    encounter.practitioner.last_name,
                )
                if p
            ).strip()
        )
        if encounter.practitioner
        else None,
        "organization_name": encounter.organization.name if encounter.organization else "",
        "location_name": encounter.location.name if encounter.location else "",
        "start_time": encounter.start_time,
        "end_time": encounter.end_time,
        "reason_code": encounter.reason_code or "",
    "patient_id": str(encounter.patient_id),
    }


def _conditions(condition):
    return {
        "id": str(condition.id),
        "patient_name": (
            " ".join(
                p for p in (condition.patient.first_name, condition.patient.last_name) if p
            ).strip()
            or condition.patient.patient_number
        )
        if condition.patient
        else None,
        "clinical_status": condition.clinical_status,
        "verification_status": condition.verification_status,
        "category": condition.category or "",
        "code": condition.code,
        "system": condition.system or "",
        "display": condition.display or condition.code,
        "onset_date": condition.onset_date,
        "recorded_date": condition.recorded_date,
        "encounter_id": str(condition.encounter_id) if condition.encounter_id else "",
    "patient_id": str(condition.patient_id),
    "patient_number": condition.patient.patient_number,
    }


def _observations(observation):
    return {
        "id": str(observation.id),
        "patient_name": (
            " ".join(
                p
                for p in (observation.patient.first_name, observation.patient.last_name)
                if p
            ).strip()
            or observation.patient.patient_number
        )
        if observation.patient
        else None,
        "status": observation.status,
        "category": observation.category or "",
        "code": observation.code,
        "system": observation.system or "",
        "display": observation.display or observation.code,
        "effective_time": observation.effective_time,
        "value_quantity": (
            str(observation.value_quantity) if observation.value_quantity is not None else ""
        ),
        "value_unit": observation.value_unit or "",
        "value_string": observation.value_string or "",
        "interpretation": observation.interpretation or "",
        "encounter_id": str(observation.encounter_id) if observation.encounter_id else "",
    "patient_id": str(observation.patient_id),
    "patient_number": observation.patient.patient_number,
    }


def _fhir_idempotency_records(record):
    return {
        "id": str(record.id),
        "key": record.key,
        "resource_type": record.resource_type,
        "operation": record.operation,
        "resource_id": str(record.resource_id) if record.resource_id else "",
        "state": record.state,
        "response_status": record.response_status,
        "request_hash": (record.request_hash or "")[:16],
        "request_hash_full": record.request_hash or "",
        "actor": record.actor.username if record.actor else "System",
        "created_at": record.created_at,
    }

def _patient(patient):
    return {"id": str(patient.pk), "full_name": patient.full_name, "patient_number": patient.patient_number}


def _episode(episode):
    return {
        "id": str(episode.pk), "reference": episode.dispensing_number,
        "prescription": episode.prescription.prescription_number, "status": episode.status,
        "payment": episode.payment_state, "created_at": episode.created_at,
    }


def _substitution(substitution):
    return {
        "id": str(substitution.pk), "reference": substitution.prescription.prescription_number,
        "proposed_sku": substitution.proposed_sku.sku_code, "status": substitution.status,
        "reason": substitution.reason, "equivalence_basis": substitution.equivalence_basis,
        "created_at": substitution.created_at,
    }


def _label(label):
    return {
        "id": str(label.pk), "reference": label.document_number, "episode": label.episode.dispensing_number,
        "revision": label.revision, "label_size": label.label_size, "generated_at": label.generated_at,
        "document_hash": label.document_hash,
    }


RECORDS = {
    "knowledge_releases": (ClinicalKnowledgeRelease, ('cds.read', 'clinical.read', 'prescriptions.read', 'dispensing.read'), ('code', 'version', 'source', 'source_version'), True,
        lambda qs: qs.order_by('-effective_date', 'pk'), _knowledge_releases),
    "code_systems": (FHIRCodeSystemRegistration, ('terminology.read', 'clinical.read', 'cds.read'), ('name', 'title', 'url'), True,
        lambda qs: qs.select_related('version').order_by('name', 'pk'), _code_systems),
    "value_sets": (FHIRValueSetRegistration, ('terminology.read', 'clinical.read', 'cds.read'), ('name', 'title', 'url'), True,
        lambda qs: qs.select_related('version').order_by('name', 'pk'), _value_sets),
    "encounters": (ClinicalEncounter, ('clinical.read',), ('patient__first_name', 'patient__last_name', 'patient__patient_number', 'encounter_class', 'status', 'reason_code'), False,
        lambda qs: qs.select_related('patient', 'practitioner', 'organization', 'location').order_by('-start_time', 'pk'), _encounters),
    "conditions": (ClinicalCondition, ('clinical.read',), ('patient__first_name', 'patient__last_name', 'patient__patient_number', 'display', 'code', 'clinical_status'), False,
        lambda qs: qs.select_related('patient', 'encounter').order_by('-recorded_date', 'pk'), _conditions),
    "observations": (ClinicalObservation, ('clinical.read',), ('patient__first_name', 'patient__last_name', 'patient__patient_number', 'display', 'code', 'status'), False,
        lambda qs: qs.select_related('patient', 'encounter').order_by('-effective_time', '-id'), _observations),
    "fhir_idempotency_records": (FHIRIdempotencyRecord, ('audit.read',), ('resource_type', 'operation', 'state', 'key', 'actor__username'), False,
        lambda qs: qs.select_related('actor').order_by('-created_at', 'pk'), _fhir_idempotency_records),
    "patients": (Patient, ("clinical.write",), ("patient_number", "first_name", "last_name"), False,
        lambda qs: qs.order_by("first_name", "last_name", "pk"), _patient),
    "episodes": (DispensingEpisode, ("dispensing.read",), ("dispensing_number", "prescription__prescription_number", "status", "payment_state"), False,
        lambda qs: qs.select_related("prescription").order_by("-created_at", "pk"), _episode),
    "substitutions": (ClinicalSubstitution, ("dispensing.read",), ("prescription__prescription_number", "proposed_sku__sku_code", "status"), False,
        lambda qs: qs.select_related("prescription", "proposed_sku").order_by("-created_at", "pk"), _substitution),
    "labels": (DispensingLabel, ("dispensing.read",), ("document_number", "episode__dispensing_number"), False,
        lambda qs: qs.select_related("episode").order_by("-generated_at", "pk"), _label),
}


def clinical_snapshot(dataset, queryset):
    *_, order, serialize = RECORDS[dataset]
    return [serialize(row) for row in order(queryset)[:50]]


class ClinicalPagePagination(PageNumberPagination):
    page_size = 8
    page_size_query_param = "page_size"
    max_page_size = 25


class ClinicalGovernancePageView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, dataset):
        if dataset not in RECORDS:
            raise NotFound()
        tenant_id = getattr(request, "tenant_id", None) or request.user.tenant_id
        if not tenant_id:
            raise PermissionDenied("Select a tenant workspace to browse clinical records.")
        model, required, search_fields, include_global, order, serialize = RECORDS[dataset]
        capabilities = request.user.effective_capabilities(tenant_id=tenant_id)
        if "*" not in capabilities and (
            not set(required).intersection(capabilities)
            or (dataset == "patients" and "patients.read" not in capabilities)
        ):
            raise PermissionDenied("Your role cannot access this clinical register.")
        scope = Q(tenant_id=tenant_id)
        if include_global:
            scope |= Q(is_global=True)
        queryset = model.all_objects.filter(scope)
        if dataset == "patients":
            queryset = queryset.filter(is_active=True, is_deceased=False)
        patient = request.query_params.get("patient", "")
        if patient and dataset == "encounters":
            queryset = queryset.filter(patient_id=serializers.UUIDField().run_validation(patient))
        if search := request.query_params.get("search", "").strip()[:120]:
            for term in search.split()[:12]:
                queryset = queryset.filter(reduce(or_, (Q(**{f"{field}__icontains": term}) for field in search_fields)))
        paginator = ClinicalPagePagination()
        rows = paginator.paginate_queryset(order(queryset), request, view=self)
        if dataset in {"patients", "encounters", "conditions", "observations", "episodes", "substitutions", "labels"}:
            log_audit(tenant_id=tenant_id, actor_id=request.user.pk, action="CLINICAL_REGISTER_VIEWED",
                      model_name=model.__name__, object_id="", metadata={"record_ids": [str(row.pk) for row in rows]})
        response = paginator.get_paginated_response([serialize(row) for row in rows])
        response["Cache-Control"] = "private, no-store"
        return response
