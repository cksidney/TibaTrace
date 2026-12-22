# Tenant starter item catalogue

`tibatrace-starter-items-v1.csv` contains the 13,162 item identities from the supplied `Item Master Grouping.xlsx` workbook (SHA-256 `694baa875a6f6106f35c996cdec95cecfde3d1243aa94b41d7b2c892181d30cb`). This is a shared commercial reference for tenant item-list preparation. It is not the national medicines catalogue.

The CSV carries the source item codes, descriptions, grouping, brands, formulations, ingredients and pack/unit fields. Tenant prices, stock, tax, classifications, manufacturer barcodes and national medicine mappings start blank. Supplier details and source classifications that would require separate clinical review are excluded. The normal upload, review, pricing and stock-release controls apply to each tenant's copy.

To prepare a new version, run `scripts/generate_starter_item_catalogue.py` with `openpyxl` installed and the approved source workbook and output paths as arguments. Validate the new CSV against the tenant item import before replacing the versioned download.

## DHA active-component references

`dha_hpt_active_components_2026-10-14.json` is the compact, source-verified
active-component chapter from the public MOH-PPB HPT release in KNHTS. The
source ZIP was downloaded from the release's public Export action. Its SHA-256
is `b51f30e47ce29e7feb5cfccfd3daeb4977fcb0baecf5195c29767d96fe714318`.

The chapter has 2,632 published child links; DHA marks AC11098 as a duplicate
of AC10262, leaving 2,631 current selectable code/name pairs. The snapshot
preserves combination concepts as `COMBINATION`; current single-ingredient
intake displays these for reference but does not permit them as a single
ingredient. HPT does not supply controlled-drug classification, which stays
unassessed for newly imported concepts. This data does not activate a medicine,
SKU, stock or sale.

After deploying the code, run the management command first without flags to
review its tenant crosswalk and row-count report, then run it with `--apply` to
import. Re-running the command is idempotent. The command retires the withdrawn
AC11098 reference and preserves its DHA replacement crosswalk.
