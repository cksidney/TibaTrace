# Changelog

## 1.0.0-rc137

- Fix the opening stock export test to check the count field directly. Timestamp microseconds could contain the same digits as the historical count and cause a false failure.
- Carry forward the DHA active-component catalogue import and lookup from rc136.

## 1.0.0-rc136

- Carry forward the complete MOH-PPB HPT active-component reference set and tenant catalogue lookup from rc135.
- Align the government-catalogue API response contract test with the new `active_component_code` field.

## 1.0.0-rc135

- Add the complete published MOH-PPB HPT active-component reference set to the tenant catalogue picker using the 2026-10-14 KNHTS release and a validated, versioned source snapshot.
- Expose and match national active-component codes exactly, including DHA's AC11098 → AC10262 retirement crosswalk; retain code/name conflicts for review rather than guessing.
- Keep the 515 DHA combination entries visible as reference-only in the single-ingredient intake and reject attempts to treat a combination as one ingredient.
- Audit shared-catalogue import provenance and make no clinical-product, SKU, stock, sale, integration or production-data changes during import.

## 1.0.0-rc134

- Add a searchable, paginated patient register with active and archived record filters and compact row actions.
- Add tenant-scoped patient record review, audited profile corrections, soft archive and restore workflows, and permission-gated protected identifiers.
- Record patient register searches, record views, and identifier views in the audit trail without recording search terms.
- Keep patient consent and identity verification states read-only in registration and profile editing; assert register-access audit behavior and its query budget.

## 1.0.0-rc133

- Candidate superseded before production activation after the existing patient-list query budget did not account for the new required audit insert.
- Add a searchable, paginated patient register with active and archived record filters and compact row actions.
- Add tenant-scoped patient record review, audited profile corrections, soft archive and restore workflows, and permission-gated protected identifiers.
- Record patient register searches, record views, and identifier views in the audit trail without recording search terms.
- Keep patient consent and identity verification states read-only in registration and profile editing; use a tenant-scoped, loaded-row Patients fixture.

## 1.0.0-rc132

- Candidate superseded before production activation after an identifier UI fixture ran before its asynchronous patient row was loaded.
- Add a searchable, paginated patient register with active and archived record filters and compact row actions.
- Add tenant-scoped patient record review, audited profile corrections, soft archive and restore workflows, and permission-gated protected identifiers.
- Record patient register searches, record views, and identifier views in the audit trail without recording search terms.
- Keep patient consent and identity verification states read-only in registration and profile editing; align and type the Patients API fixture.

## 1.0.0-rc131

- Candidate superseded before production activation after TypeScript flagged an optional Patients fixture array.
- Add a searchable, paginated patient register with active and archived record filters and compact row actions.
- Add tenant-scoped patient record review, audited profile corrections, soft archive and restore workflows, and permission-gated protected identifiers.
- Record patient register searches, record views, and identifier views in the audit trail without recording search terms.
- Keep patient consent and identity verification states read-only in registration and profile editing; align the Patients integration fixture with the paginated API.

## 1.0.0-rc130

- Candidate superseded before production activation after the application gate found an outdated Patients test fixture.
- Add a searchable, paginated patient register with active and archived record filters and compact row actions.
- Add tenant-scoped patient record review, audited profile corrections, soft archive and restore workflows, and permission-gated protected identifiers.
- Record patient register searches, record views, and identifier views in the audit trail without recording search terms.
- Keep patient consent and identity verification states read-only in registration and profile editing.

## 1.0.0-rc82

- Pin Kombu 5.6.2 to the Celery/Redis client combination verified in rc75, avoiding the incompatible Redis transport introduced by newly resolved Kombu 5.7.
- Require the built backend image to start a worker against a real, isolated Redis instance and answer a control ping before production image publication.
- Carry forward universal tenant item intake, column mapping, audited catalogue locks, and the patched Alpine runtime libraries from rc81.

## 1.0.0-rc81

- Upgrade Alpine `krb5-libs` in both runtime images to include current security fixes flagged by the rc80 protected image scan.
- Carry forward the universal tenant item intake, guided column mapping, catalogue lock and migration inventory from rc80.

## 1.0.0-rc80

- Upgrade Alpine musl-utils and zlib packages in both runtime images so current security fixes are included in scanned builds.
- Resolve the high severity musl-utils finding that blocked rc79 image publishing.
- Carry forward the universal tenant item intake, guided column mapping, catalogue lock and migration inventory from rc79.

## 1.0.0-rc79

- Upgrade Alpine zlib from the current stable repository so rolling security fixes do not leave an obsolete package pin that blocks image builds.
- Carry forward the universal tenant item intake, guided column mapping, catalogue lock and release migration inventory from rc78.

## 1.0.0-rc78

- Add the tenant catalogue-control migration to the protected release migration inventory.
- Carry forward the universal tenant item intake, guided column mapping and audited catalogue lock from rc77.

## 1.0.0-rc77

- Correct backend API import ordering flagged by the rc76 protected release lint gate.
- Carry forward the universal tenant item intake and audited catalogue lock changes from rc76.

## 1.0.0-rc76

- Add a universal tenant item CSV with guided source-column mapping, retained
  unmapped evidence, and support for legacy supplier, category, medicine and
  purchasing attributes.
- Raise the tenant source-item import limit to 20,000 rows per file.
- Add audited, versioned tenant item-list locks that block new imports and
  source discards until a catalogue manager unlocks with a reason.
- Preserve the separate physical stocktake, price approval and catalogue
  activation workflows.

## 0.1.0-alpha.1 - 2026-07-22

- Created the independent DawaTrace repository foundation.
- Extracted tenant-safe clinical, prescription, CDS, terminology and FHIR R4 core.
- Added independent migrations, crosswalks, object security, CI and Docker baseline.
- Added source provenance, architecture decisions and Phase 2 validation evidence.
