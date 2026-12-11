<!-- TIBATRACE DOCUMENT BRANDING START -->
<p><img src="../brand/tibatrace-logo.jpeg" alt="TibaTrace logo" width="150"> &nbsp; <img src="../brand/esenai-group-logo.png" alt="Esenai Group logo" width="200"></p>

**TibaTrace · Esenai Group Ltd**<br>
Document edition: 2 November 2026. Evidence dates and recorded approval decisions remain controlling.
<!-- TIBATRACE DOCUMENT BRANDING END -->

# TibaTrace Disaster Recovery Plan

**Prepared:** 2 November 2026<br>
**Operator:** Esenai Group Ltd<br>
**Accountable approval owner:** Sidney Chepkwony<br>
**Privacy contact:** srobia@esenai.co.ke<br>
**Evidence baseline:** server 1.0.0-rc75, source `39f3e0651fc21f1e9f017db6e9bbaaf3992640bf`, accepted 26 October 2026. This document review does not establish a fresh live inspection on 2 November.<br>

**Status:** Procedure prepared for adoption; full production recovery acceptance remains outstanding.

## Objective and authority

Restore safe tenant service after host loss, corruption, ransomware, key loss or
serious deployment failure. Sidney Chepkwony is the proposed commander and accountable
service owner. The privacy contact is srobia@esenai.co.ke; name the infrastructure
operator, alternate commander, evidence custodian and clinical/tenant approver in
the restricted exercise/change record before use. Establish tested alternate contact
and key access routes outside the failed VPS.

The proposed objectives are **RPO 4 hours** and **RTO 8 hours**, subject to owner,
clinical, capacity and legal approval and an actual exercise. They are not measured
production performance or a customer guarantee. The synthetic 2.641-second restore
does not validate them.

## Activation and continuity

The commander declares recovery when normal repair cannot safely meet the agreed
service objective or integrity is uncertain. Record declaration time, incident,
affected tenants, last safe recovery point and clinical impact. The responsible
pharmacist/tenant manager authorizes any paper-continuity process. Do not dispense
against uncertain stock/patient information or take an unknown payment again as a
new sale. Log continuity transactions for controlled later reconciliation.

## Recovery sequence

| Order | Action | Evidence required before moving on |
|---|---|---|
| 1 | Preserve compromised source and isolate unsafe access | Incident authority, collection hashes and containment record |
| 2 | Provision clean approved capacity and location | Provider/country acceptance, hardened access, storage and capacity checks |
| 3 | Obtain release, coordinated backup and keys through separate custody | Trusted image digests, authenticated manifest and authorized key-access record |
| 4 | Restore PostgreSQL, clinical objects and matching key versions | Schema compatibility, counts, object/identifier integrity and wrong-key rejection |
| 5 | Start services with providers, schedulers and public ingress blocked | Recorded isolation and non-delivery evidence |
| 6 | Validate clinical, authentication, tenant, inventory, payment and audit workflows | Synthetic controlled scenarios, ledger reconciliation and defect disposition |
| 7 | Reapply holds, post-backup disposal decisions and session/device revocation | Rights/hold reconciliation and no reintroduction of expired access |
| 8 | Approve traffic switch and controlled queue/provider recovery | Commander, privacy/security and affected clinical/service-owner signatures |
| 9 | Monitor, reconcile continuity records and close exercise/incident | Actual RPO/RTO, final balances, communication and corrective actions |

Never overwrite a production database with an older snapshot over accepted newer
transactions without a reviewed reconciliation decision. Retain old key versions
needed to read accepted data. Rollback to software without enforced MFA requires
an authentication risk decision once enrollment/enforcement is active.

## Validation and exercise record

Use synthetic fixtures where possible and restricted real-backup handling only
under explicit authorized scope. Capture backup/release identifiers, start and end
times, storage country, object count/hash reconciliation, tenant boundaries, clinical
and financial scenarios, key recovery and revoked access. Record provider isolation,
RPO as the gap to the last safe recoverable point, and RTO from declared disruption
to accepted safe service. Preserve actual results, defects, remediation and an
independent witness. The [recovery report](29_RECOVERY_VERIFICATION_REPORT.md)
records the evidence currently available and provides the full-exercise acceptance form.

## Communications and maintenance

Issue factual service updates through approved tenant contacts, with known impact,
continuity advice and next update. Run privacy breach assessment in parallel where
required. Exercise quarterly at component level and annually at full service level
under the proposed cadence. Review after host/key/schema changes, incidents or a
failed exercise. Store the approved plan and contact/key recovery routes in a
separate protected location accessible during primary-host failure.

## Adoption and evidence record

This is a completed proposal for accountable review. It takes effect only when
Sidney Chepkwony records adoption and the privacy, clinical and technical reviewers
complete the applicable checks in the [policy adoption record](31_POLICY_ADOPTION_AND_APPROVAL_RECORD.md).
The effective date is the recorded adoption date; review is annual and after a
material incident, processing change or regulator instruction. Proposed targets
are not representations of current service performance. Unverified controls stay
open in the [submission checklist](27_DHA_ATTACHMENT_COMPLETION_CHECKLIST.md).
