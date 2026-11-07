# TibaTrace 1.0.0-rc76 — universal tenant item intake

This candidate adds tenant-specific, auditable item-list locking and a universal
CSV intake template with guided column mapping for legacy item exports.

## Release scope

- The downloadable item template now includes the supported clinical, retail,
  supplier, classification and purchasing source fields. Familiar legacy
  headings map automatically; the operator can adjust mappings before preview.
- Unmapped source columns remain attached to the immutable source evidence.
  Source categories and controlled-product indicators remain review candidates;
  they are not silently promoted to clinical classifications.
- The import accepts up to 20,000 rows per CSV file. The full source is validated
  before save, duplicate tenant item codes are rejected, and retries preserve
  manager work.
- Catalogue managers can lock a tenant's item identities as a numbered version
  with an item count and SHA-256 snapshot. New source imports and source discards
  are blocked while locked. Manager detail review, stocktake, price approval and
  governed activation remain separate and available. Lock/unlock changes require
  reasons and are audited.
- The additive `medicines.0007_tenant_item_catalogue_control` migration creates
  an empty per-tenant control table. It does not change existing products, prices
  or stock.

## TransElgon item-list handoff

The reviewed source workbook has 13,162 rows and can be exported as CSV UTF-8,
then mapped in the tenant item upload dialog. Its 70 blank sales units are
flagged as setup warnings and must be verified before stocktaking or activation.
The system must not guess these units. Importing stages unverified source evidence only; it does not
activate trading items, apply historical stock, or publish prices. Physical
counts, actual medicine batches and expiry, catalogue review and price approval
remain required. Confirm the source belongs to TransElgon before importing it.

## Activation constraints

Keep malware scanning deferred and all external payment, tax and DHA/HIE
integrations disabled. This release does not change patient upload or provider
activation settings. Do not alter the live TransElgon item list as part of the
server deployment.

## Production gates

Build only from this exact tagged source through the protected Production Images
workflow. Require successful backend and PostgreSQL suites, HQ typecheck/tests/
build, migration inventory, runtime checks, security scans, SBOM and signed
provenance. Before VPS activation, verify the current baseline, disk/memory,
protected database/configuration/object-store backup, migration plan, immutable
image digests and deployment acceptance checklist. Keep the previous accepted
release available for rollback.
