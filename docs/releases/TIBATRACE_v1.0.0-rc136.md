# TibaTrace 1.0.0-rc136 release note

## Scope

Carries forward rc135's published MOH-PPB HPT Active Components reference,
tenant catalogue search by DHA component code or name, exact national-product
linking, retired-code handling and review-only combination concepts. This
candidate also updates the government-catalogue API contract test to include
the new `active_component_code` response field.

## Database and integrations

No schema migration is included. DHA production and sandbox integrations remain
disabled. The shared ingredient references are applied separately with the
idempotent `import_dha_active_components` management command after release
acceptance.

## Release gates

The `Production Images` workflow must pass for this exact tagged source before
activation. It checks backend lint and business suites, PostgreSQL validation,
frontend checks, migrations, image startup and security evidence.

## Production acceptance

Verify the release health and import dry-run counts before applying the import.
Confirm tenant product details, prices, stock, sale availability and integration
states are unchanged, then verify component search by name and DHA code and
ensure HPT combination entries remain reference-only.
