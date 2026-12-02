import pytest
from rest_framework.test import APIClient

from apps.identity.models import User
from apps.patients.models import Patient, PatientIdentifier
from apps.practitioners.models import Practitioner, PractitionerLicence
from apps.tenancy.models import Tenant

pytestmark = pytest.mark.django_db


@pytest.fixture
def workspace():
    tenant = Tenant.objects.create(name="Registration pharmacy", slug="registration-pharmacy")
    actor = User.objects.create_superuser(username="registration-tester")
    client = APIClient()
    client.force_login(actor)
    client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    return tenant, client


def test_duplicate_identifier_has_a_field_error_and_preserves_its_original_owner(workspace):
    tenant, client = workspace
    patient = Patient.all_objects.create(tenant=tenant, internal_reference_id="P-ONE")
    other = Patient.all_objects.create(tenant=tenant, internal_reference_id="P-TWO")
    raw_value = "LOCAL-TEST-0731"
    original = client.post(
        f"/api/patients/{patient.id}/identifiers/", {"identifier_type": "NATIONAL_ID", "value": raw_value}, format="json",
    )
    assert original.status_code == 201
    repeated = client.post(
        f"/api/patients/{other.id}/identifiers/",
        {"identifier_type": "NATIONAL_ID", "value": "local-test- 0731"},
        format="json",
    )
    assert repeated.status_code == 400
    assert "already recorded" in repeated.json()["value"][0]
    assert raw_value not in repeated.content.decode()
    identifiers = PatientIdentifier.all_objects.filter(tenant=tenant)
    assert [identifier.patient_id for identifier in identifiers] == [patient.id]


def test_practitioner_registration_retries_only_for_the_same_identity(workspace):
    tenant, client = workspace
    payload = {
        "first_name": "Amina",
        "last_name": "Kamau",
        "registration_number": "LIC-0731",
        "licensing_body": "Local test board",
        "profession": "DOCTOR",
    }
    first = client.post("/api/practitioners/", payload, format="json")
    assert first.status_code == 201
    retry = client.post("/api/practitioners/", {**payload, "first_name": "amina"}, format="json")
    assert retry.status_code == 201
    assert retry.json()["id"] == first.json()["id"]

    conflict = client.post("/api/practitioners/", {**payload, "last_name": "Otieno"}, format="json")
    assert conflict.status_code == 400
    assert "already registered" in conflict.json()["registration_number"][0]
    assert Practitioner.all_objects.get(tenant=tenant).last_name == "Kamau"
    assert PractitionerLicence.all_objects.filter(tenant=tenant).count() == 1
