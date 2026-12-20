# TibaTrace 1.0.0-rc130 release note

> Superseded before production activation. The rc130 application gate exposed
> an outdated Patients test fixture; rc131 carries the same scoped product
> change with the fixture aligned to the paginated patient register API.

## Scope

This release updates the Patients register and its record actions only. It adds
a compact, searchable, paginated, tenant-scoped patient list with active and
archived filters. The record dialog supports permission-gated profile review,
reasoned profile corrections, soft archive and restore, and access to protected
identifiers. Profile changes, archive/restore actions, register queries, record
views and identifier views are audited. Search audit entries omit the entered
search text.

Patient consent, identity verification, patient number and clinical history
remain protected from direct profile editing. Protected phone, email and
identifier search remains permission-gated. The existing identifier review
workflow remains authoritative.

## Database and integrations

No database migration is included. No DHA, HIE, payment, eTIMS, malware scanner
or other integration state changes in this release.

## Release gates

The `Production Images` workflow must pass for the exact tagged source before
activation. It checks backend lint and business suites, PostgreSQL validation,
frontend type checking and tests, migration consistency, image startup and
security evidence.

## Production acceptance

After activation, record the immutable image digests and verify API health,
authenticated HQ loading, tenant-scoped patient search and paging, patient
record view, permissions for profile and identifier actions, reason-required
profile correction, and archive/restore. Confirm patient data, consent values,
integration settings, and the existing rollback release remain intact.
