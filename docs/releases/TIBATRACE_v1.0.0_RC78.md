# TibaTrace 1.0.0-rc78 — universal tenant item intake

This candidate carries forward the universal tenant item intake and audited
catalogue lock from rc77. It adds migration `0007_tenant_item_catalogue_control`
to the exact release migration inventory, correcting the protected test gate
that rejected rc77. No rc76 or rc77 production image was published or deployed.

## Release scope

- The downloadable item template includes the supported clinical, retail,
  supplier, classification and purchasing source fields. Familiar legacy
  headings map automatically; operators can adjust mappings before preview.
- Unmapped source columns remain attached to immutable source evidence. Source
  categories and controlled-product indicators remain review candidates; they
  are not silently promoted to clinical classifications.
- The import accepts up to 20,000 rows per CSV file. The full source is
  validated before save, duplicate tenant item codes are rejected, and retries
  preserve manager work.
- Catalogue managers can lock tenant item identities as a numbered version
  with an item count and SHA-256 snapshot. New source imports and source
  discards are blocked until a catalogue manager unlocks with a reason.
  Manager detail review, stocktake, price approval and governed activation
  remain separate and available. Lock changes are audited.
- The additive `medicines.0007_tenant_item_catalogue_control` migration creates
  an empty per-tenant control table. It does not change existing products,
  prices or stock.

## TransElgon item-list handoff

The reviewed workbook has 13,162 rows. Save it as CSV UTF-8 and map its legacy
headings in the tenant item upload dialog. Its 70 blank sales units are flagged
as setup warnings and must be verified before stocktaking or activation. The
system must not guess these units. Import stages source evidence only; it does
not activate trading items, apply historical stock or publish prices. Physical
counts, actual medicine batches and expiry, catalogue review and price approval
remain required. Confirm the source belongs to TransElgon before importing it.

## Activation constraints

Keep malware scanning deferred and all external payment, tax and DHA/HIE
integrations disabled. This release does not change patient upload or provider
activation settings. Do not alter the live TransElgon item list as part of the
server deployment.

## Production gates

Build only from this exact tagged source through the protected Production
Images workflow. Require successful backend and PostgreSQL suites, HQ
typecheck/tests/build, migration inventory, runtime checks, security scans,
SBOM and signed provenance. Before VPS activation, verify the current baseline,
disk/memory, protected database/configuration/object-store backup, migration
plan, immutable image digests and deployment acceptance checklist. Keep the
previous accepted release available for rollback.
