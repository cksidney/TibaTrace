# TibaTrace 1.0.0-rc82 — tenant item intake and verified worker runtime

This candidate carries forward universal tenant item intake, guided column
mapping, audited catalogue locks and patched Alpine libraries. It pins Kombu
5.6.2 alongside Celery 5.4.0 and redis-py 5.2.0, the combination verified in the
accepted rc75 runtime. The unpinned Kombu dependency resolved to 5.7.0 in rc81,
whose Redis transport requires redis-py 6.1.0 or newer.

## rc81 activation and recovery

rc81 passed its original protected gates, including both image scans. Production
acceptance then detected that its worker could not start. The application images
and configuration were restored to rc75, with public health, worker ping and
unchanged business-data counts verified. No database restore or migration
reversal was performed. The empty additive
`medicines.0007_tenant_item_catalogue_control` table remains in production, so the
live rc82 migration plan should have no pending operation for that table.

## Additional publication gate

The built backend image must start a Celery worker against an isolated Redis
instance and answer a real broker control ping. The gate records the exact
Celery, Kombu and redis-py versions in `WORKER_RUNTIME.json`, captures worker logs
and removes its synthetic containers and network. It uses no production
credentials and performs no clinical, stock or financial task writes. Failure
blocks publication.

## Tenant item intake

- The universal CSV supports up to 20,000 rows and guided source-column mapping.
  Unmapped fields remain immutable source evidence.
- A catalogue manager can lock imported identities as a numbered, audited
  snapshot. New imports and source discards require an explicit unlock reason.
- Import stages source items. Manager review, current physical counts, real
  medicine batches and expiry, price approval and governed stock release remain
  required before trading.
- The prepared TransElgon file contains 13,162 rows. Backend validation found no
  row errors, with 70 missing sales units and barcode review warnings. Do not
  infer missing prices, tax treatment, item types or physical counts.

## Activation and rollback

Use only the exact protected tagged images after all original gates and the new
worker runtime gate pass. Verify checksums, scans, SBOMs and signed provenance;
review the live migration plan; create a fresh protected backup; and pin the
published immutable digests. Record the actual rc75 rollback image references
from the live containers rather than relying on legacy rollback examples in the
CI manifest. Preserve the additive table and accepted transactions on rollback.

Keep malware scanning deferred and external payment, tax and DHA/HIE integrations
disabled. Preserve the approved patient-upload settings. Do not alter the live
TransElgon item list as part of the server deployment.
