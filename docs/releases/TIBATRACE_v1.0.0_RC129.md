# TibaTrace 1.0.0-rc129

- Display the records returned by each DHA National Product Catalogue sandbox endpoint and distinguish unsupported response formats from empty results.
- Update source documents for the DHA clarification and evidence pack.
- Upgrade Django to 5.2.20 and refresh the backend SQLite runtime package to address findings from the release audits.
- Use rc126 as the production baseline and rollback. This release introduces no database migration and keeps production DHA integrations disabled.
