# Tenant starter item catalogue

`tibatrace-starter-items-v1.csv` contains the 13,162 item identities from the supplied `Item Master Grouping.xlsx` workbook (SHA-256 `694baa875a6f6106f35c996cdec95cecfde3d1243aa94b41d7b2c892181d30cb`). This is a shared commercial reference for tenant item-list preparation. It is not the national medicines catalogue.

The CSV carries the source item codes, descriptions, grouping, brands, formulations, ingredients and pack/unit fields. Tenant prices, stock, tax, classifications, manufacturer barcodes and national medicine mappings start blank. Supplier details and source classifications that would require separate clinical review are excluded. The normal upload, review, pricing and stock-release controls apply to each tenant's copy.

To prepare a new version, run `scripts/generate_starter_item_catalogue.py` with `openpyxl` installed and the approved source workbook and output paths as arguments. Validate the new CSV against the tenant item import before replacing the versioned download.
