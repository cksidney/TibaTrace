# TibaTrace 1.0.0-rc128

Release candidate based on production rc126.

- DHA National Product Catalogue sandbox lookups parse endpoint-specific response collections and report an unsupported response shape instead of presenting it as an empty catalogue.
- Refresh the DHA evidence, clarification, and system document sources for review and packaging.
- Upgrade the backend runtime SQLite libraries to the fixed Alpine package revision reported by the rc127 image security scan.
- No database migration is introduced. Production DHA integrations and tenant connections remain disabled; this release does not enable credentials or start production exchanges.

This release candidate is built and accepted only after the protected Production Images workflow and production acceptance checks pass.
