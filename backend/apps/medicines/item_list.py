"""The tenant item list follows the Item Master workbook column order."""

import csv
import io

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


def item_list_values(item):
    review = item.review
    source = item.source_product.get("upload_canonical") or {}
    raw = item.source_product.get("raw")
    # Opening-stock CSVs record raw evidence as a list of batch rows.
    source_columns = (raw.get("_source_columns") or {}) if isinstance(raw, dict) else {}
    return {
        **source,
        "source_number": source_columns.get("#") or source_columns.get("Workbook item number", ""),
        "item_code": item.legacy_code or item.proposed_sku_code,
        "item_name": item.display_name,
        "barcode": review.get("barcode") or source_columns.get("Workbook barcode as supplied") or source.get("barcode"),
        "sales_unit": review.get("sales_unit") or item.source_uom,
        "master_catalogue_code": review.get("master_catalogue_code") or source.get("master_catalogue_code"),
        "ppb_registration_number": review.get("ppb_registration_number") or source.get("ppb_registration_number"),
    }


def item_list_cells(item):
    values = item_list_values(item)
    return [values.get(column) or "" for column in ITEM_LIST_COLUMNS]


def item_list_csv(rows=()):
    output = io.StringIO(newline="")
    writer = csv.writer(output)
    writer.writerow(ITEM_LIST_COLUMNS.values())
    writer.writerows([spreadsheet_literal(row.get(column)) for column in ITEM_LIST_COLUMNS] for row in rows)
    return "\ufeff" + output.getvalue()
