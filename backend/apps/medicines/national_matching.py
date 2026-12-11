"""Reconcile reviewed national identifiers and prepare candidate references for HQ."""

import re
import unicodedata
from collections import defaultdict
from itertools import islice

from django.core.cache import cache
from django.db import transaction
from django.db.models import Q

from apps.medicines.government_catalogue import SOURCE_NAME
from apps.medicines.models import Medicine, TenantCatalogueProduct
from apps.medicines.onboarding import _resolve_national_reference
from apps.medicines.onboarding_models import LegacyCatalogueItem
from apps.medicines.services import TenantCatalogueService
from apps.workflows.service import emit_event

_DOSE_UNIT = r"(?:mcg|mg|kg|g|ml|iu|%)(?![a-z])"
_DECIMAL = r"\d+(?:[.,]\d+)?"
_STRENGTH = re.compile(rf"{_DECIMAL}\s*{_DOSE_UNIT}(?:\s*/\s*(?:{_DECIMAL}\s*)?{_DOSE_UNIT})*")
_FORM_ALIASES = {
    "tab": "tablet", "tabs": "tablet", "tablets": "tablet",
    "cap": "capsule", "caps": "capsule", "capsules": "capsule",
    "susp": "suspension", "soln": "solution", "inj": "injection", "supp": "suppository",
    "xr": "extended", "er": "extended", "sr": "extended", "retard": "extended",
}
_FORM_QUALIFIERS = {"extended", "delayed", "disintegrating", "chewable", "effervescent", "dispersible", "powder"}


def pending_items():
    return LegacyCatalogueItem.all_objects.filter(completion={}).filter(
        ~Q(review__has_key="discarded") | Q(review__discarded=False),
        ~Q(review__has_key="excluded") | Q(review__excluded=False),
        ~Q(review__has_key="item_kind") | Q(review__item_kind__in=("", "MEDICINE")),
    )


def _text(value):
    return unicodedata.normalize("NFKC", value).casefold().replace("μg", "mcg")


def _words(value):
    return re.findall(r"[^\W_]+", _text(value))


def _form(words):
    return {_FORM_ALIASES.get(word, word) for word in words}


def _strength(value):
    return tuple(re.sub(r"\s+", "", match).replace(",", ".") for match in _STRENGTH.findall(_text(value)))


def _candidate(reference):
    return {field: reference[field] for field in ("code", "generic_name", "brand_name", "dosage_form", "strength")} | {
        "manufacturer_name": reference["metadata__manufacturer_name"] or "",
    }


def _suggestion_index(references):
    index = defaultdict(list)
    for reference in references:
        if reference["status"] == Medicine.STATUS_DISCONTINUED:
            continue
        form = _form(_words(reference["dosage_form"])) - {"for", "release"}
        # The source display has the fully formatted strength for combinations.
        display = reference["metadata__source_record__brand_display_name"] or ""
        strength = _strength(display) or _strength(reference["strength"])
        if not strength or not form:
            continue
        candidate = _candidate(reference)
        for name, preference in ((reference["brand_name"], 0), (reference["generic_name"], 1)):
            alias = _words(name)
            if alias:
                index[strength, alias[0]].append((" ".join(alias), form, preference, candidate))
    return index


def _suggest(item, index, by_code):
    source = item.source_product.get("upload_canonical", {})
    supplied = by_code.get(source.get("master_catalogue_code"))
    suggestions = []
    if supplied is not None and supplied["status"] != Medicine.STATUS_DISCONTINUED:
        suggestions.append(_candidate(supplied))
    words = _words(item.display_name)
    strength = _strength(item.display_name)
    form = _form(words)
    name = f" {' '.join(words)} "
    matches = []
    for token in set(words):
        for alias, required_form, preference, candidate in index.get((strength, token), ()):
            if f" {alias} " in name and required_form <= form and form & _FORM_QUALIFIERS == required_form & _FORM_QUALIFIERS:
                matches.append((preference, candidate["code"], candidate))
    seen = {entry["code"] for entry in suggestions}
    for _, code, candidate in sorted(matches, key=lambda match: match[:2]):
        if code not in seen:
            seen.add(code)
            suggestions.append(candidate)
        if len(suggestions) == 5:
            break
    return suggestions


def candidate_cache_key(item):
    return f"national-catalogue-candidates-v1:{item.tenant_id}:{item.pk}:{item.updated_at.isoformat()}"


@transaction.atomic
def _reconcile_review(item, tenant, selected_codes, by_code):
    item = pending_items().select_for_update().filter(pk=item.pk, tenant_id=tenant.pk, updated_at=item.updated_at).first()
    if item is None:
        return False
    actor = item.reviewed_by
    if not actor or not actor.is_active or not all(actor.has_capability(cap, tenant_id=tenant.pk)
                                                  for cap in ("inventory.manage", "catalogue.manage")):
        return False
    if item.review.get("item_kind") != "MEDICINE":
        return False
    before = dict(item.review)
    current = item.review.get("master_catalogue_code")
    if current and current not in by_code and item.review.get("national_match_method") != "PPB_REGISTRATION":
        return False
    reference = _resolve_national_reference(item.review, before)
    created = False
    if reference is not None and reference.code not in selected_codes:
        _, created = TenantCatalogueService.select_master_product(
            tenant=tenant, master_medicine=reference, actor=actor, preserve_existing=True,
        )
        selected_codes.add(reference.code)
    if item.review != before:
        item.save(update_fields=["review", "updated_at"])
    if created or item.review != before:
        emit_event(tenant_id=tenant.pk, aggregate_type="LEGACY_CATALOGUE_SETUP", aggregate_id=str(item.pk),
                   event_type="LegacyCatalogueNationalReferenceReconciled", payload={
                       "method": "BACKGROUND_RECONCILIATION", "evidence_recorded_by": str(actor.pk),
                       "previous_code": before.get("master_catalogue_code"),
                       "national_code": item.review.get("master_catalogue_code"),
                       "review_issue": item.review.get("national_match_issue"),
                   })
    return bool(reference is not None and (created or item.review != before))


def reconcile_tenant_references(tenant):
    references = Medicine.all_objects.filter(is_global=True, tenant__isnull=True, source=SOURCE_NAME).values(
        "code", "generic_name", "brand_name", "dosage_form", "strength", "status",
        "metadata__manufacturer_name", "metadata__source_record__brand_display_name",
    ).iterator(chunk_size=500)
    by_code = {reference["code"]: reference for reference in references}
    if not by_code:
        return {"linked": 0, "suggested": 0}
    index = _suggestion_index(by_code.values())
    selected_codes = set(TenantCatalogueProduct.all_objects.filter(tenant=tenant).values_list("master_medicine__code", flat=True))
    items = pending_items().filter(tenant=tenant).only("tenant", "source_name", "source_product", "review", "updated_at")
    stream = items.order_by("pk").iterator(chunk_size=200)
    linked = suggested = 0
    while batch := list(islice(stream, 200)):
        suggestions = {}
        for item in batch:
            reviewed = item.review.get("master_catalogue_code")
            inferred = item.review.get("national_match_method") == "PPB_REGISTRATION"
            registration = item.review.get("ppb_registration_number")
            if inferred or (registration and not reviewed) or (reviewed in by_code and reviewed not in selected_codes):
                linked += _reconcile_review(item, tenant, selected_codes, by_code)
            if not reviewed or item.review.get("national_match_issue"):
                entries = _suggest(item, index, by_code)
                # Even an empty result clears an earlier suggestion after a source update.
                suggestions[candidate_cache_key(item)] = entries
                suggested += bool(entries)
        if suggestions:
            cache.set_many(suggestions, timeout=3600)
    return {"linked": linked, "suggested": suggested}
