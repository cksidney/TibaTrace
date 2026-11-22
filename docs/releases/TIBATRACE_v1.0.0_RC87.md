# TibaTrace 1.0.0-rc87

Tenants can download the shared 13,162-item starter CSV in HQ, edit it, and import their own selection into the opening setup queue. Imports retain the existing item review, price approval and stock release controls. The starter template does not contain tenant prices, balances, supplier details, tax assignments or national medicine mappings.

Recurring stocktakes now move from blind physical counts to independent review. A reviewer may return observations for recount or approve and post variances with recorded evidence. Posting rechecks coverage, reservations and later movements, including movements with an unchanged ending balance. The reconciliation report links the evidence to ledger entries. Undocumented medicine stock is directed through traceable receiving or quarantined adjustment. HQ also records reasons for rejecting or cancelling transfers before dispatch and uses a stable key when retrying a transfer receipt.

Recurring count-sheet uploads use the earliest declared physical observation time and reject lines affected by subsequent movements. Every submitter remains ineligible to approve, including after the stocktake has returned to counting and been resubmitted.

Deployment baseline is `8c553aa47eace2aa46c2eeb2dfb8c4cd797af2d0`. The additive inventory migrations `0009_stocktake_review_record` and `0010_transfer_decision_evidence` add review and decision fields to existing tables. They create no inventory, transfer, or catalogue transactions. Apply forward with the release images. If activation fails, restore the rc82 images and environment while keeping the additive columns in place. Restore archived data only under a separate recovery plan. Preserve existing malware scanning and integration states.

The protected release runs the synthetic recovery rehearsal on Ubuntu 24.04 with the production PostgreSQL major version (16). The migration inventory test uses an immutable historical commit range. The release gate still compares the candidate with the configured production baseline.

The HQ runtime uses the patched NGINX 1.30.7 image for the November 2026 NGINX security updates.
