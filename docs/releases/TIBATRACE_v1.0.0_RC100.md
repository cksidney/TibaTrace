# TibaTrace server 1.0.0-rc100

- Enforce assigned procurement approval permissions for supplier and licence decisions, purchase approvals and release, quotation awards, and supplier return credit closure. Require the quality-release capability for batch decisions and release.
- Attribute supplier-licence submissions to their authors so verification requires a different authorized reviewer for newly submitted evidence.
- Refuse repeat supplier invoice matches across purchase orders and receipts. Compare references without case or surrounding spaces and serialize submissions for the same supplier.

Deployment baseline is 1.0.0-rc99. The database schema is unchanged.
