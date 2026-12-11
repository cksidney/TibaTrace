<!-- TIBATRACE DOCUMENT BRANDING START -->
<p><img src="../brand/tibatrace-logo.jpeg" alt="TibaTrace logo" width="150"> &nbsp; <img src="../brand/esenai-group-logo.png" alt="Esenai Group logo" width="200"></p>

**TibaTrace · Esenai Group Ltd**<br>
Document edition: 2 November 2026. Evidence dates and recorded approval decisions remain controlling.
<!-- TIBATRACE DOCUMENT BRANDING END -->

# TibaTrace Incident Response Plan

**Prepared:** 2 November 2026<br>
**Operator:** Esenai Group Ltd<br>
**Accountable approval owner:** Sidney Chepkwony<br>
**Privacy contact:** srobia@esenai.co.ke<br>
**Evidence baseline:** server 1.0.0-rc75, source `39f3e0651fc21f1e9f017db6e9bbaaf3992640bf`, accepted 26 October 2026. This document review does not establish a fresh live inspection on 2 November.<br>

**Status:** Procedure prepared for adoption; contact-route and exercise acceptance remain open.

## Purpose and response authority

Protect patients, contain exposure and unsafe processing, preserve evidence and
restore service under accountable approval. Sidney Chepkwony is the proposed incident
commander and approval owner. The privacy route is **srobia@esenai.co.ke**. This route
is documented but has not been demonstrated as continuously monitored. Before
operational adoption, record a tested telephone/on-call backup, named infrastructure
responder and alternate commander in the restricted contact record. Each affected
tenant appoints its controller/pharmacist contact. Do not treat this document as
proof that a twenty-four-hour response service has been staffed.

## Reporting and severity

Immediately report suspected cross-tenant disclosure, compromised account/device,
malware, ransomware, unexpected exports, altered clinical/stock/payment data,
missing audit events, failed recovery or unauthorized provider callbacks. The
reporter sends the service, time, tenant, observed symptom and safe correlation ID;
do not email patient records, secrets or unredacted findings.

| Severity | Trigger | Proposed internal response |
|---|---|---|
| Critical | Active broad disclosure, ransomware, unsafe clinical integrity or cross-tenant compromise | Page commander and privacy lead immediately; proposed acknowledgement within 15 minutes once on-call arrangements are accepted |
| High | Confirmed limited exposure, privileged misuse or material clinical/service outage | Notify commander, privacy and tenant lead immediately; proposed acknowledgement within one hour |
| Moderate | Contained suspected vulnerability without confirmed exposure | Triage during the same business day and track remediation |
| Low | Benign alert or ordinary support issue | Record and validate through support |

These targets are proposed internal objectives. They are not current service-level
guarantees and do not extend a statutory notification deadline. Use the higher
plausible severity until evidence resolves uncertainty.

## Response sequence

1. Open an incident record and record discovery time, awareness time, reporter,
   affected services/tenants, severity, evidence owner and next update. Use UTC for
   evidence timestamps and retain the original local offset.
2. Contain through the narrowest effective authorized action: revoke an account or
   device, isolate an affected service, pause an unsafe workflow or block a provider.
   Preserve logs and original media; do not destroy evidence or wipe the host.
3. Assess confidentiality, integrity, availability and patient/financial safety.
   Establish data types, subject count, children/vulnerable groups, exposure window,
   recipients/countries, likely harm and protection actually effective at the time.
4. The privacy/legal lead determines whether notification is required, records the
   basis and informs the controller through its agreed route. Under section 43 of
   the Data Protection Act, apply the controller's without-delay and 72-hour rule
   where its statutory conditions are met; the processor notifies the controller
   without delay and, where reasonably practicable, within 48 hours. Record actual
   awareness, submission times, reasons for delay and decisions about data-subject
   communication. Confirm current legal applicability; this procedure is not an
   automatic notification sent on behalf of a tenant.
5. Eradicate the cause, patch or rebuild from verified images, review keys and
   access, and recover only from an isolated verified recovery point. Keep provider
   egress and schedulers blocked during restore validation.
6. Reconcile clinical objects and keys, tenant isolation, ledgers, incomplete payments,
   stock, legal holds and deletion decisions. The commander, security/privacy
   reviewers and affected clinical/service owner authorize return to service.
7. Record the timeline, cause, notifications, impact, evidence hashes, remedies,
   retest and residual risks. Hold a review within five working days of stabilization
   under the proposed procedure; assign each corrective action an owner and due date.

## Evidence and communications

The evidence custodian records collection time, origin, hash, access and transfer
history in restricted storage. Preserve source logs before redaction; share sanitized
copies for routine review. Only the authorized commander/controller spokesperson
communicates externally. Statements must distinguish verified facts and uncertainty
and provide the next update and approved contact route. Follow legal holds before
routine evidence expiry.

## Exercise and acceptance record

Exercise lost POS device, cross-tenant access, ransomware/restore and compromised
callback scenarios at least annually and after major changes under the proposed
cadence. Record participants, start/end times, decisions, notification deadlines,
route tests, measured outcomes and defects. No completed incident exercise is
asserted by this plan. Keep its dated execution report with the approval record.

## Adoption and evidence record

This is a completed proposal for accountable review. It takes effect only when
Sidney Chepkwony records adoption and the privacy, clinical and technical reviewers
complete the applicable checks in the [policy adoption record](31_POLICY_ADOPTION_AND_APPROVAL_RECORD.md).
The effective date is the recorded adoption date; review is annual and after a
material incident, processing change or regulator instruction. Proposed targets
are not representations of current service performance. Unverified controls stay
open in the [submission checklist](27_DHA_ATTACHMENT_COMPLETION_CHECKLIST.md).
