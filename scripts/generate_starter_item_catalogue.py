"""Convert the shared Item Master Grouping workbook into the HQ starter CSV.

Run with openpyxl available. The supplier workbook is an input to this tool,
not a runtime dependency or a file distributed to tenants.
"""

import argparse
import csv
from pathlib import Path

from openpyxl import load_workbook


SOURCE_COLUMNS = {
    "item_code": "Item No.",
    "item_name": "Item Description",
    "sales_unit": "Sales UoM",
    "source_group": "Group Name",
    "category_level_1": "Sub Category1",
    "category_level_2": "Sub Category2",
    "category_level_3": "Sub Category3",
    "brand": "Brand",
    "formulation": "Formulation",
    "active_ingredient": "Active Ingredient",
    "purchase_unit": "Purchasing UoM",
    "pack_size": "Pack Size",
}
TENANT_COLUMNS = (
    "item_kind", "pack_description", "cost_price", "selling_price", "tax_category",
    "barcode", "master_catalogue_code", "source_quantity",
)
PLACEHOLDERS = {"-", "none", "n/a", "na"}


def field_text(value, *, required=False):
    value = "" if value is None else str(value).strip()
    if not required and value.casefold() in PLACEHOLDERS:
        return ""
    if value.startswith(("=", "+", "-", "@")):
        # Spreadsheet apps must interpret source text literally.
        return "'" + value
    return value


def export_catalogue(source, output):
    workbook = load_workbook(source, read_only=True, data_only=True)
    try:
        records = workbook["Item Master Grouping"].values
        headings = next(records)
        indexes = {field: headings.index(name) for field, name in SOURCE_COLUMNS.items()}
        codes = set()
        rows = []
        for number, record in enumerate(records, start=2):
            if not any(value is not None for value in record):
                continue
            row = {field: field_text(record[index], required=field in {"item_code", "item_name"})
                   for field, index in indexes.items()}
            code = row["item_code"].casefold()
            if not code or not row["item_name"] or code in codes:
                raise ValueError(f"Missing item name/code or repeated item code at source row {number}.")
            codes.add(code)
            rows.append(row)
    finally:
        workbook.close()
    if not rows:
        raise ValueError("The source workbook contains no catalogue rows.")
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=[*SOURCE_COLUMNS, *TENANT_COLUMNS], lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    return len(rows)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    print(f"Exported {export_catalogue(args.source, args.output):,} starter items.")
