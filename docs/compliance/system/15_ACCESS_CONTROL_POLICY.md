<!-- TIBATRACE DOCUMENT BRANDING START -->
<p><img src="../brand/tibatrace-logo.jpeg" alt="TibaTrace logo" width="150"> &nbsp; <img src="../brand/esenai-group-logo.png" alt="Esenai Group logo" width="200"></p>

**TibaTrace · Esenai Group Ltd**<br>
Document edition: 2 November 2026. Evidence dates and recorded approval decisions remain controlling.
<!-- TIBATRACE DOCUMENT BRANDING END -->

# TibaTrace Access Control Policy

**Prepared:** 2 November 2026<br>
**Operator:** Esenai Group Ltd<br>
**Accountable approval owner:** Sidney Chepkwony<br>
**Privacy contact:** srobia@esenai.co.ke<br>
**Evidence baseline:** server 1.0.0-rc75, source `39f3e0651fc21f1e9f017db6e9bbaaf3992640bf`, accepted 26 October 2026. This document review does not establish a fresh live inspection on 2 November.<br>

**Status:** Prepared for adoption; production MFA enforcement and recurring review acceptance remain open.

## Scope and ownership

Apply to HQ, API/FHIR, native POS, administrators, support, devices, jobs and future
provider identities. Sidney Chepkwony approves platform privilege and appoints
custodians. Tenant managers approve named staff access within their tenant/branch;
pharmacist roles require verified professional authority where applicable. The
privacy contact reviews sensitive access and exceptions. Capability definitions and
server checks govern actual permissions; a menu or policy table grants no capability.

## Role boundaries

| Role | Permitted purpose | Separation requirement |
|---|---|---|
| Cashier | Assigned register, retail checkout, shift and receipt work | No pharmacist approval or clinical override; supervisor checks for governed refunds/voids |
| Pharmacist | Authorized clinical screening, verification and dispensing | Required professional authority, clinical rationale and independent checks where configured |
| Inventory operator | Receipt, batch, movement and count work in assigned location | Approver reviews adjustments, quarantine release and material variance where required |
| Tenant administrator | Own organization users, branches, devices and settings | Cannot grant platform authority or access another tenant |
| Platform owner | Explicitly assigned platform operations | No routine tenant clinical browsing; document authorized support purpose and scope |
| Service identity | Specific scheduled/integration task | Tenant/purpose scope, expiry, noninteractive secret custody and least privilege |

## Joiners movers and leavers

Before access, record identity, employment/contract purpose, tenant/branch, required
role, approving manager, training and confidentiality acknowledgement. Verify
professional authority separately from account creation. Issue individual accounts
through the protected onboarding route; use the secure account-password replacement
flow when required. Register POS devices only to an approved tenant, branch and register.

For role changes, remove obsolete access, reassess conflicts and revoke/reissue
sessions where needed. Disable leavers at the approved effective termination time;
revoke devices/tokens and recover local exports. Immediately contain verified lost
devices or suspected compromise. Record completion and reviewer.

## Authentication and recovery

Use the approved HQ session/CSRF or native token/device flow, unique credentials,
rate limits, lock/logout and protected local storage. rc75 includes TOTP enrollment,
recovery and session/token enforcement code. In the accepted deployment, enforcement
was false, keyring unconfigured and no live user enrolled. Activation requires
approved custodians, supervised enrollment, two-operator lost-device recovery,
signed compatible native clients and dated positive/negative/replay/session tests.
Never claim live MFA solely because the code is deployed.

Do not send credentials, seeds, recovery codes or tokens through documents/support
mail. Recovery must verify identity and tenant, invalidate the old recovery path,
revoke affected sessions and preserve attributable evidence. Emergency access is
time-limited and purpose-bound, approved by the accountable owner and reviewed
immediately after use; it must not bypass immutable clinical/financial history.

## Review and evidence

Proposed cadence: monthly privileged-user and service-identity review, quarterly
all-account/device review, and review on every leaver, incident or material role
change. Check active owner, tenant/branch scope, professional authority, last need,
MFA/session/device state, conflicts and expiry. Record removals and independent
verification. Review sensitive reveals, exports and denied tenant requests daily
with critical alerting after monitored operating routes are accepted. Keep review
records under the approved retention policy. Contact-route, review and MFA evidence
remain separately required before this policy can be represented as operational.

## Adoption and evidence record

This is a completed proposal for accountable review. It takes effect only when
Sidney Chepkwony records adoption and the privacy, clinical and technical reviewers
complete the applicable checks in the [policy adoption record](31_POLICY_ADOPTION_AND_APPROVAL_RECORD.md).
The effective date is the recorded adoption date; review is annual and after a
material incident, processing change or regulator instruction. Proposed targets
are not representations of current service performance. Unverified controls stay
open in the [submission checklist](27_DHA_ATTACHMENT_COMPLETION_CHECKLIST.md).
