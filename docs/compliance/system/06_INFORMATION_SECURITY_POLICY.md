<!-- TIBATRACE DOCUMENT BRANDING START -->
<p><img src="../brand/tibatrace-logo.jpeg" alt="TibaTrace logo" width="150"> &nbsp; <img src="../brand/esenai-group-logo.png" alt="Esenai Group logo" width="200"></p>

**TibaTrace · Esenai Group Ltd**<br>
Document edition: 2 November 2026. Evidence dates and recorded approval decisions remain controlling.
<!-- TIBATRACE DOCUMENT BRANDING END -->

# TibaTrace Information Security Policy

**Prepared:** 2 November 2026<br>
**Operator:** Esenai Group Ltd<br>
**Accountable approval owner:** Sidney Chepkwony<br>
**Privacy contact:** srobia@esenai.co.ke<br>
**Evidence baseline:** server 1.0.0-rc75, source `39f3e0651fc21f1e9f017db6e9bbaaf3992640bf`, accepted 26 October 2026. This document review does not establish a fresh live inspection on 2 November.<br>

**Status:** Prepared for adoption; operation must be supported by the evidence register.

## Scope and accountability

This policy governs the hosted service, HQ, Windows and Android POS, clinical
objects, staff, support, suppliers, source/build pipeline, backups and approved
interfaces. Sidney Chepkwony is accountable for service approval, resource decisions
and appointment of operating custodians. The privacy contact is srobia@esenai.co.ke.
The responsible pharmacist reviews clinical safety; tenant managers approve local
users and devices. A specialist operator may execute a task, but must be named in
its change or incident record. The approval record contains the actual appointments.

## Information handling

Treat patient records, prescriptions, identifiers and practitioner evidence as
restricted health information. Treat credentials, encryption/signing keys and
recovery codes as restricted secrets. Treat business ledgers, account/device data,
support records and internal reports as confidential. Publish only material approved
for public release. Use synthetic information for development, demonstrations and
routine tests. Restrict exports and keep an inventory of authorized copies.

## Identity and device controls

Use named users, least privilege, tenant and branch boundaries, independent
clinical/payment approvals and register/device activation. Review privileged access
monthly and all user/device access quarterly under the proposed cadence. Disable
leavers at the approved termination time and revoke lost-device access immediately
after verification. Review suspected account compromise under the incident plan.
Privileged MFA is required by this proposed policy; rc75 supports it, but enforcement,
keys and enrollment were not activated in the accepted production evidence. Record
that gap and complete supervised enrollment/recovery and signed native-client
acceptance before enforcement. Do not claim MFA is already operational.

## Cryptography and infrastructure

Use authenticated HTTPS, approved libraries and separate versioned keys by purpose.
Restrict secret material to the approved runtime channel and designated custodians;
never place it in source, documents, chat, support tickets or screenshots. Prove
host/database/object/backup protection separately, preserve legacy read keys until
approved expiry, and test rotation and isolated recovery before changing production
keys. Keep key recovery independent of the primary VPS. Harden OS, database and
network access, maintain time synchronization, restrict administrative entry and
record patch/configuration changes. Hardware/provider encryption is not established
by application field encryption alone.

## Secure development and change

Every release requires exact-source business tests, dependency/image scans, migration
review, protected backup, immutable image references, checksums, provenance and dated
acceptance. Reject failed release gates. Triage critical/high findings immediately;
proposed targets are containment within one day and a verified fix or reviewed
restriction within seven days, with medium findings reviewed within thirty days.
Targets require adoption and do not waive clinical safety or regulator requirements.
Preserve assessment scope and retest evidence. Independent testing must be authorized
and carried out by a suitably qualified independent assessor.

## Documents and integrations

Validate upload size/type, authorization, tenant ownership and integrity. Restrict
downloads and retain truthful scan provenance. The instructed malware-scan deferral
continues; the separate exception records exposure, controls, review and acceptance
criteria. Do not approve that exception by omission or label a deferred object clean.
Keep national, health, payment and prescription feeds disabled until recipient,
authority, payload, endpoint, credentials, sandbox results and activation approval
are recorded per tenant. Configuration scaffolding is not a provider certification.

## Logging and continuity

Record high-risk actions without excess patient data or secrets. Review critical
alerts daily under the proposed operating cadence. Protect checkpoints/log delivery
outside routine administrator control and monitor continuity. Follow the retention,
backup and disaster recovery documents. Approve achievable RPO/RTO after a witnessed
production-scope restore. A release backup integrity check is not proof of recovery.

## Suppliers people and incidents

Approve contracts, confidentiality obligations, locations, support access and
subprocessors before access or disclosure. Train staff before granting access and
annually thereafter. Record attendance and confidentiality acknowledgement. Use the
incident plan for containment, evidence preservation, controller notification and
recovery. Review exceptions weekly while open; each needs an owner, expiry/review
date, reason, compensating controls and recorded residual-risk decision.

## Control evidence and review

Retain access reviews, training, scans/retests, release approvals, contracts,
key-custody records, backup/restore results, audit review and incident exercises.
The rc75 [internal assessment](18_VULNERABILITY_ASSESSMENT_REPORT.md) reports the
available release evidence and outstanding operating controls. This policy establishes
requirements for adoption; it does not assert that the requirements have all been met.

## Adoption and evidence record

This is a completed proposal for accountable review. It takes effect only when
Sidney Chepkwony records adoption and the privacy, clinical and technical reviewers
complete the applicable checks in the [policy adoption record](31_POLICY_ADOPTION_AND_APPROVAL_RECORD.md).
The effective date is the recorded adoption date; review is annual and after a
material incident, processing change or regulator instruction. Proposed targets
are not representations of current service performance. Unverified controls stay
open in the [submission checklist](27_DHA_ATTACHMENT_COMPLETION_CHECKLIST.md).
