# TibaTrace 1.0.0-rc81 — universal tenant item intake

This candidate carries forward the universal tenant item intake and audited
catalogue lock from rc80. It upgrades Alpine `krb5-libs` in both runtime images
alongside the existing runtime package refresh. The rc80 protected image scan
found `krb5-libs` 1.22.2-r1 with high severity findings fixed in 1.22.3-r0.
rc81 must pass the full protected scan before release images can be published.
No rc76 through rc80 production image was published or deployed.

## Release scope

- The downloadable tenant item template supports clinical, retail, supplier,
  classification and purchasing source fields. Familiar legacy headings map
  automatically, and operators can adjust mappings before preview.
- Unmapped source columns remain attached to immutable source evidence. Source
  categories and controlled-product indicators remain review candidates; they
  are not silently promoted to clinical classifications.
- Imports accept up to 20,000 rows per CSV file. Duplicate tenant item codes
  are rejected, validation runs before save, and retries preserve manager work.
- Catalogue managers can lock tenant item identities as a numbered version
  with an item count and SHA-256 snapshot. New source imports and source
  discards are blocked until a manager unlocks with a reason. Lock changes are
  audited; stocktake, price approval and governed activation remain separate.
- The additive `medicines.0007_tenant_item_catalogue_control` migration creates
  an empty per-tenant control table and does not alter products, prices or stock.

## TransElgon item-list handoff

The reviewed workbook has 13,162 rows. Convert it to CSV UTF-8 and map the
legacy headings in the tenant item upload dialog. Its 70 blank sales units
must be verified before stocktaking or activation. The system must not guess
units, apply historical stock or publish prices. Confirm the source belongs to
TransElgon before importing it. Import stages source evidence only; physical
counts, actual medicine batches and expiry, catalogue review and price
approval remain required.

## Activation constraints

Keep malware scanning deferred and external payment, tax and DHA/HIE
integrations disabled. This release does not change patient upload or provider
activation settings. Do not alter the live TransElgon item list as part of the
server deployment.

## Production gates

Build only from this exact tagged source through the protected Production
Images workflow. Require the backend and PostgreSQL suites, HQ typecheck/tests/
build, migration inventory, runtime checks, security scans, SBOM and signed
provenance to pass. Before VPS activation, verify the live baseline,
disk/memory, protected database/configuration/object-store backup, migration
plan, immutable image digests and deployment acceptance checklist. Keep the
previous accepted release available for rollback.
