"""The tenant item list follows the Item Master workbook column order."""

import csv
import io
from itertools import islice

from apps.medicines.government_catalogue import SOURCE_NAME
from apps.medicines.models import Medicine
from apps.medicines.onboarding_upload import spreadsheet_literal

ITEM_LIST_COLUMNS = {
    "source_number": "#",
    "item_code": "Item No.",
    "item_name": "Item Description",
    "barcode": "Bar Code",
    "source_group": "Group Name",
    "preferred_vendor_code": "Preferred Vendor",
    "supplier_name": "Supplier Name",
    "category_level_1": "Sub Category1",
    "category_level_2": "Sub Category2",
    "category_level_3": "Sub Category3",
    "brand": "Brand",
    "formulation": "Formulation",
    "active_ingredient": "Active Ingredient",
    "controlled_product": "Controlled Products",
    "long_term_product": "Long Term Products",
    "purchase_category": "Purchase Category",
    "purchase_unit": "Purchasing UoM",
    "pack_size": "Pack Size",
    "sales_unit": "Sales UoM",
    "master_catalogue_code": "National Drug eTCD ID",
    "ppb_registration_number": "PPB Registration Number",
}


def _reviewed_identifiers(item):
    review = item.review
    if review.get("item_kind") != "MEDICINE" or any(review.get(key) for key in ("national_match_issue", "excluded", "discarded")):
        return "", ""
    return review.get("master_catalogue_code") or "", review.get("ppb_registration_number") or ""


def item_list_references(items):
    codes = {code for code, registration in map(_reviewed_identifiers, items) if code and registration}
    return {reference.code: reference for reference in Medicine.all_objects.filter(
        code__in=codes, tenant_id=None, is_global=True, source=SOURCE_NAME,
        status__in=[Medicine.STATUS_ACTIVE, Medicine.STATUS_INACTIVE],
    ).only("code", "licence_identifier", "brand_name", "dosage_form", "generic_name")}


def item_list_values(item, references=None):
    review = item.review
    source = item.source_product.get("upload_canonical") or {}
    raw = item.source_product.get("raw")
    # Opening-stock CSVs record raw evidence as a list of batch rows.
    source_columns = (raw.get("_source_columns") or {}) if isinstance(raw, dict) else {}
    references = item_list_references([item]) if references is None else references
    code, registration = _reviewed_identifiers(item)
    reference = references.get(code) if registration else None
    if reference and reference.licence_identifier.casefold() != registration.casefold():
        reference = None
    return {
        **source,
        "source_number": source_columns.get("#") or source_columns.get("Workbook item number", ""),
        "item_code": item.legacy_code or item.proposed_sku_code,
        "item_name": item.display_name,
        "barcode": review.get("barcode") or source_columns.get("Workbook barcode as supplied") or source.get("barcode"),
        "sales_unit": review.get("sales_unit") or item.source_uom,
        "master_catalogue_code": review.get("master_catalogue_code") or source.get("master_catalogue_code"),
        "ppb_registration_number": review.get("ppb_registration_number") or source.get("ppb_registration_number"),
        "brand": source.get("brand") or (reference.brand_name if reference else ""),
        "formulation": source.get("formulation") or (reference.dosage_form if reference else ""),
        "active_ingredient": source.get("active_ingredient") or (reference.generic_name if reference else ""),
    }


def item_list_cells(item, references=None):
    values = item_list_values(item, references)
    return [values.get(column) or "" for column in ITEM_LIST_COLUMNS]


def tenant_item_list_values(items):
    stream = iter(items)
    while batch := list(islice(stream, 500)):
        references = item_list_references(batch)
        for item in batch:
            yield item_list_values(item, references)


def item_list_csv(rows=()):
    output = io.StringIO(newline="")
    writer = csv.writer(output)
    writer.writerow(ITEM_LIST_COLUMNS.values())
    writer.writerows([spreadsheet_literal(row.get(column)) for column in ITEM_LIST_COLUMNS] for row in rows)
    return "\ufeff" + output.getvalue()
