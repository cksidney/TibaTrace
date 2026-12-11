"""DHA onboarding stages and de-identified operational evidence."""

from django.core.exceptions import ValidationError
from django.db.models import Count

from apps.integrations.dha_models import DhaExchange
from apps.integrations.dha_security import approved_product_url, readiness, sandbox_uat_allowed


def activation_fields(environment):
    fields = ("sandbox_uat", "security_review", "system_dpia", "facility_approval")
    if environment == "PRODUCTION":
        fields += ("dha_approval", "production_access")
    return fields


def onboarding_report(connection, *, is_owner):
    check = readiness(connection)
    blocked = list(check["blockers"])
    product_blocker = ""
    try:
        approved_product_url(connection, "/product")
    except ValidationError as exc:
        product_blocker = exc.messages[0]
    evidence = connection.approval_evidence
    testing = bool(evidence.get("sandbox_test_authorization"))
    eligible_environment = sandbox_uat_allowed(connection)
    can_start = (
        is_owner and eligible_environment and check["ready"] and bool(connection.validated_at)
        and connection.state in {"DISABLED", "SUSPENDED"} and not evidence.get("sandbox_uat")
    )
    states = DhaExchange.all_objects.filter(
        connection=connection, connection_revision=connection.revision,
    ).values("state").annotate(total=Count("pk")).order_by("state")
    return {
        "branch": connection.branch.name,
        "environment": connection.environment,
        "revision": connection.revision,
        "state": connection.state,
        "connectivity_validated_at": connection.validated_at if connection.validated_revision == connection.revision else None,
        "connection_blockers": blocked,
        "product_catalogue": {"available": check["connected"] and not product_blocker, "setup_blocker": product_blocker},
        "exchange_enabled": check["connected"],
        "sandbox_uat": {"permitted_on_server": eligible_environment, "test_mode": testing, "can_start": can_start},
        "approval_references_recorded": {field: bool(evidence.get(field)) for field in activation_fields(connection.environment)},
        "exchange_counts": {row["state"]: row["total"] for row in states},
    }
