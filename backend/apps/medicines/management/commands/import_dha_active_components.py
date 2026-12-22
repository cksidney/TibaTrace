from __future__ import annotations

import hashlib
import json
import re
import unicodedata
from collections import defaultdict
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from apps.audit.models import AuditEvent
from apps.medicines.models import ActiveSubstance
from apps.tenancy.models import Tenant

DEFAULT_SNAPSHOT = Path(__file__).resolve().parents[2] / "data" / "dha_hpt_active_components_2026-10-14.json"
EXPECTED_SOURCE = "https://nhts.dha.go.ke/orgs/MOH-PPB/sources/HPT/2026-10-14/"
EXPECTED_VERSION = "2026-10-14"
EXPECTED_SOURCE_EXPORT_SHA256 = "b51f30e47ce29e7feb5cfccfd3daeb4977fcb0baecf5195c29767d96fe714318"
EXPECTED_CHAPTER_MEMBER_COUNT = 2632
EXPECTED_COUNT = 2631
EXPECTED_CONCEPT_SHA256 = "fb994b07643bea4a22d2664937d85dcf4954b4508b4ce9385f51cba36644daaa"
EXPECTED_RETIRED_CROSSWALKS = ({
    "code": "AC11098",
    "replacement_code": "AC10262",
    "reason": "duplicate; Acetylsalicylic Acid survives as AC10262",
},)
CODE_PATTERN = re.compile(r"^AC\d{5}$")
ALLOWED_SUBSTANCE_TYPES = {"ACTIVE_COMPONENT", "COMBINATION"}


def _normalise_name(value: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", value).strip().casefold().split())


def _load_snapshot(path: Path) -> tuple[dict, tuple[dict[str, str], ...], str]:
    try:
        raw = path.read_bytes()
        payload = json.loads(raw)
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise CommandError(f"Could not read the DHA HPT active-components snapshot: {exc}") from None

    if not isinstance(payload, dict):
        raise CommandError("The snapshot must be an object.")
    source = payload.get("source")
    if (
        not isinstance(source, dict)
        or source.get("url") != EXPECTED_SOURCE
        or source.get("version") != EXPECTED_VERSION
        or source.get("owner") != "MOH-PPB"
    ):
        raise CommandError("The snapshot does not match the reviewed MOH-PPB HPT release.")
    if payload.get("source_export_sha256") != EXPECTED_SOURCE_EXPORT_SHA256:
        raise CommandError("The snapshot source-export checksum differs from the downloaded DHA release.")
    if payload.get("chapter") != "Active Components":
        raise CommandError("The snapshot must contain the HPT Active Components chapter only.")
    if payload.get("chapter_member_count") != EXPECTED_CHAPTER_MEMBER_COUNT:
        raise CommandError(f"Expected {EXPECTED_CHAPTER_MEMBER_COUNT} published chapter members.")

    concepts = payload.get("concepts")
    if not isinstance(concepts, list) or payload.get("count") != EXPECTED_COUNT or len(concepts) != EXPECTED_COUNT:
        raise CommandError(f"Expected {EXPECTED_COUNT} active DHA component concepts.")
    concept_hash = hashlib.sha256(
        json.dumps(concepts, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()
    if concept_hash != EXPECTED_CONCEPT_SHA256:
        raise CommandError("The active-component content differs from the reviewed DHA HPT release.")

    clean: list[dict[str, str]] = []
    seen: set[str] = set()
    for row in concepts:
        if not isinstance(row, dict):
            raise CommandError("Every active-component entry must be an object.")
        code = str(row.get("code") or "").strip()
        display = str(row.get("display") or "").strip()
        substance_type = str(row.get("substance_type") or "").strip()
        if not CODE_PATTERN.fullmatch(code) or not display or substance_type not in ALLOWED_SUBSTANCE_TYPES:
            raise CommandError("The snapshot contains a blank name or invalid DHA component code/type.")
        if code in seen:
            raise CommandError(f"The snapshot contains duplicate DHA active-component code {code}.")
        seen.add(code)
        expected_type = "COMBINATION" if "/" in display else "ACTIVE_COMPONENT"
        if substance_type != expected_type:
            raise CommandError(f"The snapshot component type does not match the official display for {code}.")
        clean.append({"code": code, "display": display, "substance_type": substance_type})

    crosswalks = payload.get("retired_crosswalks")
    if not isinstance(crosswalks, list) or tuple(crosswalks) != EXPECTED_RETIRED_CROSSWALKS:
        raise CommandError("The retired-code crosswalk differs from the reviewed DHA retirement note.")
    for row in crosswalks:
        if row["replacement_code"] not in seen or row["code"] in seen:
            raise CommandError("A retired component must point to an active code in this snapshot.")

    return payload, tuple(clean), hashlib.sha256(raw).hexdigest()


class Command(BaseCommand):
    help = "Validate or import the published DHA HPT Active Components as shared ingredient references."

    def add_arguments(self, parser):
        parser.add_argument("snapshot", nargs="?", type=Path, default=DEFAULT_SNAPSHOT)
        parser.add_argument("--apply", action="store_true", help="Apply the validated snapshot; default is a dry run.")

    def handle(self, *args, **options):
        snapshot, concepts, snapshot_hash = _load_snapshot(options["snapshot"])
        codes = [row["code"] for row in concepts]

        existing = list(ActiveSubstance.all_objects.filter(code__in=codes).order_by("code", "pk"))
        by_code: dict[str, list[ActiveSubstance]] = defaultdict(list)
        for item in existing:
            by_code[item.code].append(item)

        collisions = [
            row["code"]
            for row in concepts
            for item in by_code.get(row["code"], [])
            if item.tenant_id is None and item.is_global
            if _normalise_name(item.canonical_name) != _normalise_name(row["display"])
        ]
        if collisions:
            raise CommandError(
                "DHA codes already belong to differently named TibaTrace substances; review these before import: "
                + ", ".join(sorted(set(collisions))[:20])
            )

        global_by_code: dict[str, ActiveSubstance] = {}
        for item in existing:
            if item.tenant_id is None and item.is_global:
                if item.code in global_by_code:
                    raise CommandError(f"Duplicate global TibaTrace active-substance code {item.code} needs review.")
                global_by_code[item.code] = item

        exact_unique_names: dict[str, dict[str, str]] = {}
        display_rows: dict[str, list[dict[str, str]]] = defaultdict(list)
        for row in concepts:
            display_rows[_normalise_name(row["display"])].append(row)
        exact_unique_names = {name: rows[0] for name, rows in display_rows.items() if len(rows) == 1}

        tenant_name_matches: dict[tuple[object, str], list[ActiveSubstance]] = defaultdict(list)
        for item in ActiveSubstance.all_objects.filter(tenant__isnull=False):
            key = _normalise_name(item.canonical_name)
            if key in exact_unique_names:
                tenant_name_matches[(item.tenant_id, key)].append(item)
        candidate_local = [
            (items[0], exact_unique_names[name]["code"])
            for (_, name), items in tenant_name_matches.items()
            if len(items) == 1 and items[0].code != exact_unique_names[name]["code"]
        ]
        matched_local = [
            (item, code)
            for item, code in candidate_local
            if not ActiveSubstance.all_objects.filter(tenant_id=item.tenant_id, code=code).exclude(pk=item.pk).exists()
        ]

        report = {
            "source": snapshot["source"]["url"],
            "source_version": snapshot["source"]["version"],
            "source_date": snapshot["source"].get("date", ""),
            "source_publisher": snapshot["source"].get("owner", ""),
            "source_export_sha256": EXPECTED_SOURCE_EXPORT_SHA256,
            "source_snapshot_sha256": snapshot_hash,
            "source_chapter_members": snapshot["chapter_member_count"],
            "source_active_concepts": len(concepts),
            "retired_codes": list(snapshot["retired_crosswalks"]),
            "combination_concepts": sum(row["substance_type"] == "COMBINATION" for row in concepts),
            "global_rows_to_add": sum(row["code"] not in global_by_code for row in concepts),
            "global_rows_already_present": len(global_by_code),
            "tenant_rows_with_exact_unique_name_match": len(matched_local),
            "tenant_rows_skipped_due_to_existing_dha_code": len(candidate_local) - len(matched_local),
            "controlled_classification": "UNASSESSED (not supplied by the DHA HPT source)",
            "product_status_or_sales_changes": 0,
        }

        if not options["apply"]:
            self.stdout.write(json.dumps({"mode": "dry_run", **report}, indent=2, sort_keys=True))
            return

        with transaction.atomic():
            crosswalks_by_tenant: dict[object, list[dict[str, str]]] = defaultdict(list)
            for item, new_code in matched_local:
                crosswalks_by_tenant[item.tenant_id].append({"from_code": item.code, "to_code": new_code})

            current = {
                item.code: item
                for item in ActiveSubstance.all_objects.select_for_update().filter(code__in=codes)
                if item.tenant_id is None and item.is_global
            }
            if len(current) != len(global_by_code):
                raise CommandError("The shared catalogue changed after preflight; run a new dry run before applying.")

            for item, new_code in matched_local:
                if ActiveSubstance.all_objects.filter(
                    tenant_id=item.tenant_id, code=new_code
                ).exclude(pk=item.pk).exists():
                    # A tenant may already have the exact global code. Keep the
                    # old local row intact; the API will omit it when the shared
                    # active DHA row is visible.
                    continue
                item.code = new_code
                item.save(update_fields=("code", "updated_at"))

            to_create = []
            to_update = []
            for row in concepts:
                item = current.get(row["code"])
                if item is None:
                    to_create.append(
                        ActiveSubstance(
                            tenant=None,
                            is_global=True,
                            code=row["code"],
                            canonical_name=row["display"],
                            display_name=row["display"],
                            search_name=_normalise_name(row["display"]),
                            substance_type=row["substance_type"],
                            controlled_classification="UNASSESSED",
                            status="ACTIVE",
                        )
                    )
                    continue

                changed = False
                for field, value in (
                    ("canonical_name", row["display"]),
                    ("display_name", row["display"]),
                    ("search_name", _normalise_name(row["display"])),
                    ("substance_type", row["substance_type"]),
                    ("status", "ACTIVE"),
                ):
                    if getattr(item, field) != value:
                        setattr(item, field, value)
                        changed = True
                if item.controlled_classification in {"", "NONE", "UNASSESSED"} and item.controlled_classification != "UNASSESSED":
                    item.controlled_classification = "UNASSESSED"
                    changed = True
                if changed:
                    item.updated_at = timezone.now()
                    to_update.append(item)

            if to_update:
                ActiveSubstance.all_objects.bulk_update(
                    to_update,
                    ("canonical_name", "display_name", "search_name", "substance_type", "status", "controlled_classification", "updated_at"),
                    batch_size=500,
                )
            if to_create:
                ActiveSubstance.all_objects.bulk_create(to_create, batch_size=500)

            retired_codes = {row["code"] for row in snapshot["retired_crosswalks"]}
            retired_global = ActiveSubstance.all_objects.filter(
                tenant__isnull=True, is_global=True, code__in=retired_codes
            ).update(status="RETIRED", updated_at=timezone.now())
            retired_tenant = ActiveSubstance.all_objects.filter(
                tenant__isnull=False, code__in=retired_codes
            ).update(status="RETIRED", updated_at=timezone.now())

            audit_metadata = {
                "source": snapshot["source"]["url"],
                "source_version": snapshot["source"]["version"],
                "source_export_sha256": EXPECTED_SOURCE_EXPORT_SHA256,
                "source_snapshot_sha256": snapshot_hash,
                "source_chapter_members": snapshot["chapter_member_count"],
                "records_created": len(to_create),
                "records_updated": len(to_update),
                "retired_global_rows": retired_global,
                "retired_tenant_rows": retired_tenant,
                "retired_code_crosswalks": list(snapshot["retired_crosswalks"]),
                "combination_concepts": report["combination_concepts"],
                "controlled_classification": "UNASSESSED",
                "product_status_or_sales_changes": 0,
            }
            for tenant in Tenant.objects.exclude(status=Tenant.STATUS_TERMINATED).only("id"):
                AuditEvent.all_objects.create(
                    tenant=tenant,
                    actor=None,
                    action="GLOBAL_DHA_HPT_ACTIVE_COMPONENTS_IMPORTED",
                    model_name="medicines.ActiveSubstance",
                    object_id=f"{snapshot['source']['version']}:{snapshot_hash[:16]}",
                    outcome="SUCCESS",
                    metadata={**audit_metadata, "tenant_code_crosswalks": crosswalks_by_tenant.get(tenant.id, [])},
                )

        self.stdout.write(json.dumps({"mode": "applied", "retired_global_rows": retired_global,
                                      "retired_tenant_rows": retired_tenant, **report}, indent=2, sort_keys=True))
