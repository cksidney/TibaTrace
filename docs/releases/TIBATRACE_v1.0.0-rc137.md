# TibaTrace 1.0.0-rc137 release note

Carries forward the DHA active-component catalogue and exact lookup changes
from rc136. Corrects the opening stock export test to check the CSV count field
directly. A timestamp containing the digits 999 previously caused a false
failure on PostgreSQL.

No schema migration is included. DHA integrations remain disabled. After the
exact-source release workflow passes, verify the production backup and activate
the published immutable images. Run `import_dha_active_components` in dry-run
mode before applying it. Verify ingredient search, tenant data invariants and
integration states after import. The import leaves stock, prices and saleability
unchanged.
