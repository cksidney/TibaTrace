from __future__ import annotations

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.utils import timezone

from apps.audit.service import log_audit
from apps.patients.identifier_crypto import PatientIdentifierProtector
from apps.patients.models import (
    Patient,
    PatientAllergy,
    PatientClinicalSummary,
    PatientIdentifier,
)
from apps.workflows.service import emit_event


def _has_capability(actor, tenant_id, *capabilities):
    return bool(
        actor
        and any(
            actor.has_capability(capability, tenant_id=tenant_id)
            for capability in capabilities
        )
    )


def _require_capability(actor, tenant_id, *capabilities):
    if not _has_capability(actor, tenant_id, *capabilities):
        raise PermissionDenied(f"Capability {capabilities[0]} is required.")


class PatientGovernanceService:
    @staticmethod
    @transaction.atomic
    def create_patient(*, tenant, actor, patient_number, internal_reference_id, **data):
        _require_capability(actor, tenant.id, "patients.create", "patients.write")
        patient_number = str(patient_number or "").strip()
        internal_reference_id = str(internal_reference_id or "").strip()
        if not patient_number or not internal_reference_id:
            raise ValidationError(
                {
                    "patient_number": "Patient number is required.",
                    "internal_reference_id": "Internal reference is required.",
                }
            )
        patient = Patient.all_objects.create(
            tenant=tenant,
            patient_number=patient_number,
            internal_reference_id=internal_reference_id,
            created_by=actor,
            **data,
        )
        log_audit(
            tenant_id=tenant.id,
            action="PATIENT_CREATED",
            model_name="Patient",
            object_id=patient.id,
            actor_id=actor.id,
            metadata={"patient_number": patient.patient_number},
        )
        emit_event(
            tenant_id=tenant.id,
            aggregate_type="Patient",
            aggregate_id=patient.id,
            event_type="PatientCreated",
            payload={
                "tenant": str(tenant.id),
                "actor": str(actor.id),
                "patient": str(patient.id),
                "event_version": 1,
                "timestamp": timezone.now().isoformat(),
            },
        )
        return patient

    @staticmethod
    @transaction.atomic
    def update_profile(*, patient, actor, reason, **changes):
        _require_capability(actor, patient.tenant_id, "patients.write")
        reason = str(reason or "").strip()
        if not reason:
            raise ValidationError({"reason": "Record why the patient profile is being corrected."})
        if not changes:
            raise ValidationError("Change at least one patient profile field.")
        sensitive_fields = {"phone", "email"}
        if sensitive_fields.intersection(changes) and not _has_capability(
            actor, patient.tenant_id, "patients.sensitive.view"
        ):
            raise PermissionDenied("Sensitive patient contact details require patients.sensitive.view.")

        locked = Patient.all_objects.select_for_update().get(pk=patient.pk, tenant_id=patient.tenant_id)
        changed_fields = []
        for field, value in changes.items():
            if getattr(locked, field) != value:
                setattr(locked, field, value)
                changed_fields.append(field)
        if not changed_fields:
            raise ValidationError("No patient profile values changed.")
        locked.save(update_fields=[*changed_fields, "updated_at"])
        log_audit(
            tenant_id=locked.tenant_id,
            action="PATIENT_PROFILE_UPDATED",
            model_name="Patient",
            object_id=locked.id,
            actor_id=actor.id,
            metadata={"changed_fields": sorted(changed_fields), "reason": reason},
        )
        emit_event(
            tenant_id=locked.tenant_id,
            aggregate_type="Patient",
            aggregate_id=locked.id,
            event_type="PatientProfileUpdated",
            payload={
                "tenant": str(locked.tenant_id),
                "actor": str(actor.id),
                "patient": str(locked.id),
                "changed_fields": sorted(changed_fields),
                "event_version": 1,
                "timestamp": timezone.now().isoformat(),
            },
        )
        return locked

    @staticmethod
    @transaction.atomic
    def set_record_active(*, patient, actor, is_active, reason):
        _require_capability(actor, patient.tenant_id, "patients.write")
        reason = str(reason or "").strip()
        if not reason:
            raise ValidationError({"reason": "Record why the patient record is being archived or restored."})
        locked = Patient.all_objects.select_for_update().get(pk=patient.pk, tenant_id=patient.tenant_id)
        is_active = bool(is_active)
        if locked.is_active == is_active:
            raise ValidationError("The patient record is already in that state.")
        locked.is_active = is_active
        locked.save(update_fields=["is_active", "updated_at"])
        action = "PATIENT_RECORD_RESTORED" if is_active else "PATIENT_RECORD_ARCHIVED"
        log_audit(
            tenant_id=locked.tenant_id,
            action=action,
            model_name="Patient",
            object_id=locked.id,
            actor_id=actor.id,
            metadata={"before": {"is_active": not is_active}, "after": {"is_active": is_active}, "reason": reason},
        )
        emit_event(
            tenant_id=locked.tenant_id,
            aggregate_type="Patient",
            aggregate_id=locked.id,
            event_type="PatientRecordRestored" if is_active else "PatientRecordArchived",
            payload={
                "tenant": str(locked.tenant_id),
                "actor": str(actor.id),
                "patient": str(locked.id),
                "is_active": is_active,
                "event_version": 1,
                "timestamp": timezone.now().isoformat(),
            },
        )
        return locked

    @staticmethod
    @transaction.atomic
    def add_identifier(
        *,
        patient,
        actor,
        identifier_type,
        value,
        system="",
        verification_status="UNVERIFIED",
        issuing_authority="",
        issue_date=None,
        expiry_date=None,
    ):
        _require_capability(
            actor,
            patient.tenant_id,
            "patients.identity.manage",
            "patients.write",
        )
        identifier_type = str(identifier_type or "OTHER").upper()
        if verification_status != "UNVERIFIED":
            raise ValidationError(
                "A new patient identifier starts unverified. Use the evidence-backed review workflow to change its status."
            )
        if issue_date and expiry_date and expiry_date < issue_date:
            raise ValidationError({"expiry_date": "An identifier cannot expire before it was issued."})
        protected_fields = PatientIdentifierProtector.storage_fields(
            tenant_id=patient.tenant_id, identifier_type=identifier_type,
            value=value, system=system or identifier_type,
        )
        try:
            identifier = PatientIdentifier.all_objects.create(
                tenant_id=patient.tenant_id,
                patient=patient,
                system=system or identifier_type,
                identifier_type=identifier_type,
                **protected_fields,
                verification_status=verification_status,
                issuing_authority=issuing_authority,
                issue_date=issue_date,
                expiry_date=expiry_date,
                verified_by=actor if verification_status == "VERIFIED" else None,
            )
        except ValidationError as exc:
            if getattr(exc, "code", None) != "duplicate_patient_identifier":
                raise
            raise ValidationError({"value": "This identifier is already recorded in this pharmacy workspace."}) from exc
        log_audit(
            tenant_id=patient.tenant_id,
            action="PATIENT_IDENTIFIER_ADDED",
            model_name="PatientIdentifier",
            object_id=identifier.id,
            actor_id=actor.id,
            metadata={
                "patient_id": str(patient.id),
                "identifier_type": identifier_type,
                "masked_value": identifier.masked_value,
            },
        )
        return identifier

    @staticmethod
    @transaction.atomic
    def verify_identifier(
        *, identifier, actor, verification_status, verification_note, evidence_reference=""
    ):
        _require_capability(
            actor,
            identifier.tenant_id,
            "patients.identity.manage",
            "patients.write",
        )
        verification_note = str(verification_note or "").strip()
        evidence_reference = str(evidence_reference or "").strip()
        if not verification_note:
            raise ValidationError({"verification_note": "A review note is required."})
        if verification_status == "VERIFIED" and not evidence_reference:
            raise ValidationError({"evidence_reference": "Verification requires an evidence reference."})
        if verification_status not in {"VERIFIED", "REJECTED", "EXPIRED"}:
            raise ValidationError({"verification_status": "Choose a review outcome."})

        from apps.tenancy.models import Tenant

        Tenant.objects.select_for_update(no_key=True).get(pk=identifier.tenant_id)
        locked = PatientIdentifier.all_objects.select_for_update().get(
            pk=identifier.pk,
            tenant_id=identifier.tenant_id,
        )
        today = timezone.localdate()
        if verification_status == "VERIFIED":
            if locked.expiry_date and locked.expiry_date < today:
                raise ValidationError("An expired patient identifier cannot be marked verified.")
            if locked.issue_date and locked.issue_date > today:
                raise ValidationError("A future-dated patient identifier cannot be marked verified.")
        locked.verification_status = verification_status
        locked.verified_by = actor if verification_status == "VERIFIED" else None
        locked.save(update_fields=["verification_status", "verified_by", "updated_at"])
        log_audit(
            tenant_id=locked.tenant_id,
            action="PATIENT_IDENTIFIER_REVIEWED",
            model_name="PatientIdentifier",
            object_id=locked.id,
            actor_id=actor.id,
            metadata={
                "patient_id": str(locked.patient_id),
                "verification_status": verification_status,
                "verification_note": verification_note,
                "evidence_reference": evidence_reference,
                "masked_value": locked.masked_value,
            },
        )
        emit_event(
            tenant_id=locked.tenant_id,
            aggregate_type="PatientIdentifier",
            aggregate_id=locked.id,
            event_type="PatientIdentifierReviewed",
            payload={
                "tenant": str(locked.tenant_id),
                "actor": str(actor.id),
                "patient": str(locked.patient_id),
                "identifier": str(locked.id),
                "verification_status": verification_status,
                "evidence_reference": evidence_reference,
                "event_version": 1,
                "timestamp": timezone.now().isoformat(),
            },
        )
        return locked

    @staticmethod
    def reveal_identifier(*, identifier, actor, reason):
        _require_capability(
            actor,
            identifier.tenant_id,
            "patients.identity.view",
            "patients.sensitive.view",
        )
        reason = str(reason or "").strip()
        if not reason:
            raise ValidationError({"reason": "An access reason is required."})
        value = PatientIdentifierProtector.verified_plaintext(identifier)
        log_audit(
            tenant_id=identifier.tenant_id,
            action="PATIENT_IDENTIFIER_REVEALED",
            model_name="PatientIdentifier",
            object_id=identifier.id,
            actor_id=actor.id,
            metadata={"reason": reason, "patient_id": str(identifier.patient_id)},
        )
        return value

    @staticmethod
    @transaction.atomic
    def record_allergy(*, patient, actor, **data):
        _require_capability(
            actor,
            patient.tenant_id,
            "patients.allergy.record",
            "patients.write",
        )
        allergy = PatientAllergy.all_objects.create(
            tenant_id=patient.tenant_id,
            patient=patient,
            recorded_by=actor,
            **data,
        )
        log_audit(
            tenant_id=patient.tenant_id,
            action="PATIENT_ALLERGY_RECORDED",
            model_name="PatientAllergy",
            object_id=allergy.id,
            actor_id=actor.id,
            metadata={"patient_id": str(patient.id), "severity": allergy.severity},
        )
        emit_event(
            tenant_id=patient.tenant_id,
            aggregate_type="Patient",
            aggregate_id=patient.id,
            event_type="PatientAllergyRecorded",
            payload={
                "tenant": str(patient.tenant_id),
                "actor": str(actor.id),
                "patient": str(patient.id),
                "allergy": str(allergy.id),
                "event_version": 1,
                "timestamp": timezone.now().isoformat(),
            },
        )
        return allergy


class PatientClinicalSummaryService:
    @staticmethod
    @transaction.atomic
    def update_summary(*, patient, actor, source, verification_status, **data):
        _require_capability(
            actor,
            patient.tenant_id,
            "patients.clinical_summary.manage",
            "patients.write",
        )
        summary, _ = PatientClinicalSummary.all_objects.update_or_create(
            tenant_id=patient.tenant_id,
            patient=patient,
            defaults={
                **data,
                "source": source,
                "verification_status": verification_status,
                "verified_by": actor
                if verification_status == "CLINICIAN_VERIFIED"
                else None,
                "verified_at": timezone.now()
                if verification_status == "CLINICIAN_VERIFIED"
                else None,
            },
        )
        log_audit(
            tenant_id=patient.tenant_id,
            action="PATIENT_CLINICAL_SUMMARY_UPDATED",
            model_name="PatientClinicalSummary",
            object_id=summary.id,
            actor_id=actor.id,
            metadata={"patient_id": str(patient.id), "source": source},
        )
        return summary
