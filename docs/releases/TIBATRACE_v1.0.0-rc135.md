# TibaTrace 1.0.0-rc135 release note

## Scope

Adds the complete published MOH-PPB HPT Active Components chapter from the
2026-10-14 KNHTS release to the tenant catalogue intake. The source chapter has
2,632 child links; DHA explicitly retires AC11098 as a duplicate of AC10262, so
the selectable current set contains 2,631 distinct component code/name pairs.
The original chapter membership and DHA retirement note are retained in the
versioned JSON snapshot and import report.

Catalogue entry now searches the shared reference list by name or DHA AC code,
shows both values, and maps a matched national product using its exact active
component code. It does not substitute a different local ingredient when a
national code cannot be resolved. The 515 combination concepts remain visible
as reference-only and cannot be submitted through the one-ingredient intake;
they need a governed multi-ingredient workflow. Controlled-drug classifications
remain unassessed because the HPT active-component chapter does not provide
those classifications.

The import command defaults to dry-run, validates the source version, counts,
hashes and retirement crosswalk, then applies idempotently with tenant audit
records. It can crosswalk a tenant's unique exact ingredient-name match to its
DHA AC code without changing foreign keys. The import does not modify product
activation, SKUs, prices, stock, saleability or integration settings.

## Database and integrations

No schema migration is included. The source is the public KNHTS MOH-PPB HPT
release, not a live API integration. DHA production and sandbox integrations
remain disabled. To populate the production shared ingredient references after
activation, run:

```sh
python manage.py import_dha_active_components
python manage.py import_dha_active_components --apply
```

Review the dry-run counts and tenant exact-name crosswalk count before applying.
The command can be rerun safely after later source-refresh code is added.

## Release gates

The `Production Images` workflow must pass for the exact tagged source before
activation. It checks backend lint and business suites, PostgreSQL validation,
frontend type checking and tests, migrations, image startup and security
evidence.

## Production acceptance

After activation, verify the import command's row counts and source hashes,
search for a known single ingredient by name and DHA code in tenant catalogue
intake, resolve a national medicine to its exact DHA component code, confirm a
combination record is review-only, and confirm existing tenant products, sale
availability and integration states are unchanged.
