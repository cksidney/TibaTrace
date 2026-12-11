<!-- TIBATRACE DOCUMENT BRANDING START -->
<p><img src="../brand/tibatrace-logo.jpeg" alt="TibaTrace logo" width="150"> &nbsp; <img src="../brand/esenai-group-logo.png" alt="Esenai Group logo" width="200"></p>

**TibaTrace · Esenai Group Ltd**<br>
Document edition: 2 November 2026. Evidence dates and recorded approval decisions remain controlling.
<!-- TIBATRACE DOCUMENT BRANDING END -->

# TibaTrace Backup and Recovery Policy

**Prepared:** 2 November 2026<br>
**Operator:** Esenai Group Ltd<br>
**Accountable approval owner:** Sidney Chepkwony<br>
**Privacy contact:** srobia@esenai.co.ke<br>
**Evidence baseline:** server 1.0.0-rc75, source `39f3e0651fc21f1e9f017db6e9bbaaf3992640bf`, accepted 26 October 2026. This document review does not establish a fresh live inspection on 2 November.<br>

**Status:** Operating design prepared for adoption; recurring jobs and separate custody are not established by the accepted evidence.

## Recovery scope and verified evidence

Protect PostgreSQL, clinical objects, configuration/secret references, required
key versions, audit and immutable release metadata as a coordinated recovery set.
Prevent duplicate provider delivery during recovery. Public installers remain a
separately managed asset excluded from the clinical archive.

The rc75 production backup passed ciphertext/manifest authentication, database
archive parsing and decrypted object/configuration inventories. It did not perform
a full production restore. The synthetic PostgreSQL 16 rehearsal restored database,
objects and keys and rejected tampering/wrong keys. Its tiny restore took 2.641
seconds and is not a production RTO. See the [verification report](29_RECOVERY_VERIFICATION_REPORT.md).

## Proposed schedule and custody

| Control | Proposed operating requirement | Current evidence |
|---|---|---|
| Database and clinical objects | Coordinated encrypted backup every 4 hours; quiesce writers or use a proven consistent snapshot procedure | Release-specific coordinated backup evidenced; recurring schedule not activated |
| Before migration or key change | Verified coordinated recovery point and rollback decision | rc75 predeployment archive integrity evidenced |
| Backup copies | Primary restricted copy plus encrypted separate-failure-domain copy; verify upload checksum and location | Inspected archives and key material share the VPS; separate destination not accepted |
| Operational backup retention | 7 daily recovery sets, 4 weekly sets and 3 monthly sets, subject to approved hold and contract schedule | Proposal only; this is not a seven-year archive promise |
| Key recovery | Separate restricted custody with designated primary/alternate custodians and tested two-person access | Separate custody not proven |
| Recovery objectives | Proposed RPO 4 hours and RTO 8 hours; approve only after capacity review and witnessed exercise | Production RPO/RTO not measured |
| Monitoring | Verify each job; notify failure immediately through tested route; daily review and escalation | Recurring monitoring evidence outstanding |
| Exercises | Quarterly isolated restore and annual full separate-domain service recovery | Synthetic rehearsal only; production-scope exercise outstanding |

Adopt the schedule and accept the destination's location/contract before scheduling.
Keep statutory records in the governed primary/archive service; rolling recovery
copies do not establish seven-year archiving. Reconcile expired data before reopening
a restored service.

## Backup procedure

1. Record release/digests, migration level, start time, tenant scope and configured
   integration states. Confirm disk, capacity and recovery destination.
2. Coordinate database, objects and keys/configuration references. Stop writers
   under an approved maintenance window or prove the alternative consistency model.
3. Encrypt before copying outside the protected source; create authenticated
   manifests and validate ciphertext and decrypted archive structure without
   printing secrets. Resume writers only after the safe point is recorded.
4. Transfer the encrypted set to the approved separate destination, verify
   hashes/authentication and retain a job result. Keep recovery keys out of the
   ordinary archive and primary-host-only custody.
5. Apply approved retention and holds. Record disposal of expired copies and
   independent recovery-key treatment without exposing key values.

## Recovery and reconciliation

Declare the event, preserve the original and restore into isolated clean capacity
from a trusted release. Block external provider egress, schedulers and public access.
Recover the matching database, object set and key versions. Verify tenant counts,
clinical object hashes, identifier lookups, authentication/recovery, access boundaries,
payment/stock ledgers and audit continuity. Reapply holds, rights decisions and
deletions after the backup point. Reconcile queued deliveries before enabling any
provider. Obtain clinical, privacy/security and service-owner acceptance before
traffic switch. Record actual elapsed recovery, recovery point/data loss, defects,
witness and authorization in the disaster recovery report.

## Capacity and failures

Monitor backup duration, growth, available space, age of last verified recovery
point and destination reachability. A failed or stale backup is an incident/task;
do not mark it successful because an archive file exists. No new recurring jobs,
destinations, key rotations or deletion rules are activated by writing this policy.
