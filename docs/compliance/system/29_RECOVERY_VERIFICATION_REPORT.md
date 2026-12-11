<!-- TIBATRACE DOCUMENT BRANDING START -->
<p><img src="../brand/tibatrace-logo.jpeg" alt="TibaTrace logo" width="150"> &nbsp; <img src="../brand/esenai-group-logo.png" alt="Esenai Group logo" width="200"></p>

**TibaTrace · Esenai Group Ltd**<br>
Document edition: 2 November 2026. Evidence dates and recorded approval decisions remain controlling.
<!-- TIBATRACE DOCUMENT BRANDING END -->

# TibaTrace Backup and Recovery Verification Report

**Prepared:** 2 November 2026<br>
**Operator:** Esenai Group Ltd<br>
**Accountable approval owner:** Sidney Chepkwony<br>
**Privacy contact:** srobia@esenai.co.ke<br>
**Evidence baseline:** server 1.0.0-rc75, source `39f3e0651fc21f1e9f017db6e9bbaaf3992640bf`, accepted 26 October 2026. This document review does not establish a fresh live inspection on 2 November.<br>

**Report type:** Internal evidence review of recorded 26 October checks.<br>
**Conclusion:** Production archive integrity and synthetic recovery passed within their stated scope. Full production recovery and RPO RTO acceptance remain outstanding.

## Recorded results

| Verification | Actual recorded result | Limitation |
|---|---|---|
| rc75 production recovery point | Coordinated encrypted database/configuration/clinical backup captured with writers stopped; archive authentication/parsing/inventory passed; writers resumed | Archive checks only; no restored production service demonstrated |
| PostgreSQL synthetic rehearsal | PostgreSQL major 16 matched production major; database, objects, identifier and MFA keys restored; before/after checks matched | Synthetic fixture, not production volume/population |
| Negative recovery tests | Wrong key and tampered archive rejected | Does not prove independent custody or recovery after primary-host loss |
| Provider isolation | Providers disabled during rehearsal; malware scanning deferred | No live provider transaction or integration certification |
| Timing | Restore 2.641 seconds; total rehearsal 219.531 seconds | Production RPO/RTO not measured |
| Custody witness and acceptance | Separate custody not proven; independent witness/owner acceptance required | Full exercise stays open |

## Evidence integrity

The 2 November document review recalculated all 70 files in the rc75 restricted
evidence index with no mismatch. The recovery source is `recovery/REPORT.json`;
the production archive disposition is `acceptance/BACKUP_VERIFICATION.json`.
The [deployment acceptance](../../releases/RC75_DEPLOYMENT_2026-10-26.md)
describes their original scope and date. Do not include encryption keys, patient
payloads or production configuration in an ordinary submission ZIP.

## Full production exercise procedure

Obtain the actual prior exercise report the owner says exists, or execute the
approved [disaster recovery plan](11_DISASTER_RECOVERY_PLAN.md) in isolated capacity.
Record authorized scope, source release and coordinated recovery set, custodian
access, environment/country and provider egress block. Restore database, objects
and all necessary key versions. Validate clinical object hashes and identifier
readback, tenant and role separation, session/device state, clinical and payment/
inventory ledger consistency, holds/deletions and background delivery reconciliation.
Use a qualified witness and record any excluded domain with its impact.

## Execution and acceptance form

This section is an unexecuted form for the actual exercise. Complete it from
observed evidence; do not copy synthetic timing into production results.

| Field | Actual entry to record |
|---|---|
| Exercise authorization and participants | Name, role, approval reference and signature |
| Release backup and environment | Exact source/digests, schema, backup ID, keys by reference, country and capacity |
| Declaration restore and acceptance times | Actual timestamps with timezone and elapsed recovery |
| Recovery point and lost interval | Last safely recovered transaction time, actual RPO/data loss |
| Data and workflow checks | Database/object/tenant/key/clinical/financial/rights/audit results and artifact references |
| Safety and provider isolation | Network/scheduler controls and absence of duplicate live deliveries |
| Defects and retest | Findings, remedies, exact retest results and residual restrictions |
| Witness and service acceptance | Independent witness plus clinical, privacy/security and owner decision/date/signature |

**Full production exercise outcome:** Not supplied or executed in this preparation.
The form is ready to use, while the report's recorded results above remain factual.
