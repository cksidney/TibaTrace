"""AfyaConnect Product Catalogue query and response contracts."""

from django.core.exceptions import ValidationError


# The Product Catalogue uses a separate facade published at
# https://afyaconnect.dha.go.ke/hie-api/terminologyService.
PRODUCT_FILTERS = {
    "generic-concept": (
        "search", "generic_concept_id", "generic_concept_code", "active_component_id",
        "active_component_code", "form_id", "form_code", "route_id", "route_code", "atc_code",
    ),
    "product": (
        "search", "etcd_product_id", "generic_concept_id", "generic_concept_code", "form_id",
        "form_code", "route_id", "route_code", "ppb_registration_code", "level_of_use", "keml_status",
    ),
    "catalog": ("scan_code",),
    "package": ("search", "etcd_product_id", "package_code", "scan_code", "admin_unit_id"),
    "unit": ("search", "unit_code", "ucum_code"),
    "form": ("search", "form_code"),
    "route": ("search", "route_code"),
}
PAGINATED = {"generic-concept", "product", "catalog", "package"}
PRODUCT_OPERATIONS = {kind: "npc_" + kind.replace("-", "_") for kind in PRODUCT_FILTERS}


def product_query(kind, payload):
    filter_fields = PRODUCT_FILTERS[kind]
    page_fields = {"page", "limit"} if kind in PAGINATED else set()
    if set(payload) - set(filter_fields) - page_fields:
        raise ValidationError("Use the published filters for this DHA catalogue lookup.")
    query = {}
    for field in filter_fields:
        if field not in payload:
            continue
        value = payload[field]
        if not isinstance(value, str) or not value.strip() or len(value) > 120 or not value.isprintable():
            raise ValidationError(f"Enter a valid {field.replace('_', ' ')}.")
        query[field] = value.strip()
    if not query:
        raise ValidationError("Enter a medicine, barcode, code or other catalogue filter.")
    if page_fields:
        page, limit = payload.get("page", 1), payload.get("limit", 20)
        if type(page) is not int or not 1 <= page <= 10000 or type(limit) is not int or not 1 <= limit <= 50:
            raise ValidationError("Use a page between 1 and 10,000 and a page size between 1 and 50.")
        query.update(page=page, limit=limit)
    return query
