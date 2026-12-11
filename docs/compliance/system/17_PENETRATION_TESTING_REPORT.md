<!-- TIBATRACE DOCUMENT BRANDING START -->
<p><img src="../brand/tibatrace-logo.jpeg" alt="TibaTrace logo" width="150"> &nbsp; <img src="../brand/esenai-group-logo.png" alt="Esenai Group logo" width="200"></p>

**TibaTrace · Esenai Group Ltd**<br>
Document control: Esenai evidence review v1.4 · prepared 11 December 2026 · review on each test or retest
<!-- TIBATRACE DOCUMENT BRANDING END -->

# TibaTrace Independent Penetration Testing Report

**Application:** APP-2026-TNS9J5<br>
**Review copy:** Version 1.4, 11 December 2026. Prepared against the DHA reviewer’s request of 11 December 2026.<br>
**Status:** ESENAI REVIEW COPY. Internal evidence is filled in. The executed external report and both sign-offs are pending.<br>
**Operator:** Esenai Group Ltd<br>
**Proposed Esenai technical reviewer:** Ezekiel. Confirm full name, role and authority before signing.<br>
**Purpose:** Record the information DHA requested for the completed independent penetration test and identify the evidence needed for re-upload.

## 1. Executive summary - assessor to complete

| Required item | Actual result |
|---|---|
| Independent test organization, accreditation and independence declaration | **Not supplied**. Include the legal entity, credential or accreditation evidence and engagement reference. |
| Lead security auditor and testers, certifications and relevant experience | **Not supplied**. Include evidence of role and qualifications. |
| Actual audit start and end, report issue date, revision and time zone | **Not supplied**. Check the execution dates against DHA’s 12-month requirement before submission. |
| Tested TibaTrace release, source/build and client hashes | External test identity pending. Read-only live check found server 1.0.0-rc126, commit `6b7241cddf23531e79a6ecb712d5d71791ca3724`; current Windows managed POS is 1.1.4 build 21. Record exact tested hashes in the assessor report (E11). |
| Tested environment, hosting region and restrictions | Authorize and record the assessment environment. The retained operations evidence and the planned Konza deployment are separate records (E01, E08). |
| Targets (domains, public IPs, APIs, mobile builds and Windows clients) | Confirm the scoped asset inventory below with Ezekiel. Independent coverage is pending. |
| Overall conclusion and assurance limitations | **Not assessable; no independent test result found** |
| Findings by severity and status | **Not supplied; do not interpret blank as zero findings** |

The prior owner sign-off acknowledged the assessment scope. This revision records pending fields for the independent auditor’s signed findings, assessment dates and retest evidence.

### Esenai build and environment evidence

The current VPS release was verified read-only on 11 December 2026 as **1.0.0-rc126**, commit `6b7241cddf23531e79a6ecb712d5d71791ca3724`, with backend digest `sha256:59ae77f7f9f8c90f03c2519b2435b4160b300f84e925e5aa3627a437ebc2c668` and HQ digest `sha256:3d69786d3e8cbdbc05de2c7e7ba3be25e26e72d9f43435215dbd1bd2e175b048` (E11). rc104 is historical; its acceptance, CI and attestations do not prove rc126 security. No current rc126 penetration-test result or vulnerability scan is included here. The assessor should test the exact authorized rc126 target and record environment, source and image identities. See the [evidence index](../dha/DHA_ESENAI_SECURITY_EVIDENCE_2026-12-11.md) for current and historical evidence boundaries.

Ezekiel should choose and authorize the engagement environment and reconcile it with the submitted architecture. Earlier production evidence locates the host in Nuremberg, Germany. Konza National Data Centre remains the planned target after DHA approval and verified cutover; this check confirms that the VPS still serves rc126 and does not confirm a Konza cutover. Record the actual test environment and configuration. Production integration state must be confirmed against rc126; rc104 integration observations and the later DHA national-catalogue sandbox check are historical/separate evidence (E08-E11).

| Component | Esenai evidence available | Confirm in the independent report |
|---|---|---|
| HQ, API and worker | Current rc126 live image identities in E11; rc104 CI/attestations in E02 are historical | Test the authorized rc126 image digests in the agreed non-production environment; record roles, tenants, configuration and coverage |
| Android POS | Retained acceptance is for historical 1.1.1 build 8 (E06); current installed/download build not verified in this review | Confirm the exact current Android package, hash, signer and test device, or explicitly exclude it |
| Windows POS | Current managed Windows POS 1.1.4 build 21, ZIP SHA-256 `2b5cac0e896e78ef2d7f50c48e7b39cdf12cdaa7f0d29d9e0f9373c839b6c3e1`; inner EXE SHA-256 `e8376951ad022f55a4b57f3b139ba361469afbb83ca8ee2b43d7ec610605ae43` (E11). Historical 1.1.2 ZIP and EXE hashes reconcile as separate layers (E07). | Test the 1.1.4 managed ZIP and embedded EXE in an authorized clean Windows VM; verify signature after enrolling its certificate, and check the authenticated download route. Record both hashes and actual behavior. |
| Data stores, clinical files, backup and provider boundaries | Architecture and rc104 synthetic recovery are historical; recovery used synthetic data. Konza cutover is unconfirmed (E05, E08, E11). | Confirm current database, queue, storage, infrastructure and third-party boundaries, and list excluded systems. |

## 2. Independence and competence

The assessor must be an external, suitably independent security testing firm. Record legal name, address, engagement reference, conflict/independence statement, insurance or accreditation if applicable, lead tester names, certifications (for example OSCP, CREST or equivalent where held), relevant health/pharmacy platform experience, subcontractors and report signatory. Attach credential evidence in the restricted DHA route. Esenai authors must not represent their own engineering review as an independent test.

## 3. Authorization, dates and environment

Before execution, obtain signed authorization from the system owner and each environment owner. Record actual start/end dates and time zone, application version/source commit/container digests, configuration profile, tenant/role fixtures, test accounts, allowed source IPs, rate limits, data-handling rules, emergency stop conditions, incident contacts and exclusions. Use synthetic data in isolated staging/UAT unless DHA and the owner separately authorize other scope. Do not use live patient data, real payments or external DHA/EMR/insurer endpoints without written authorization. Production integrations remain disabled.

## 4. Exact target inventory - assessor and owner to complete

| Target class | Exact hostname/IP/API/build identifier | Environment / region | In scope? | Evidence / approval |
|---|---|---|---|---|
| HQ web application | Current rc126 image `sha256:3d69786d3e8cbdbc05de2c7e7ba3be25e26e72d9f43435215dbd1bd2e175b048` (E11) | Confirm approved test environment | Pending assessor | E11 |
| Public API and API gateway/reverse proxy | Current rc126 backend image `sha256:59ae77f7f9f8c90f03c2519b2435b4160b300f84e925e5aa3627a437ebc2c668` (E11) | Confirm approved gateway and environment | Pending assessor | E11 |
| Authentication, recovery and privileged workflows | Pending | Pending | Pending | Pending |
| Windows POS installer/build and update channel | Current managed 1.1.4 build 21; ZIP `2b5cac0e896e78ef2d7f50c48e7b39cdf12cdaa7f0d29d9e0f9373c839b6c3e1`, embedded EXE `e8376951ad022f55a4b57f3b139ba361469afbb83ca8ee2b43d7ec610605ae43` (E11) | Confirm managed certificate enrollment, authenticated channel and test VM | Pending assessor | E11 |
| Android POS package/build/signing identity | Retained 1.1.1 build 8 APK matches acceptance | Confirm current APK and test device | Confirm build or exclusion | E06 |
| Tenant/branch separation and clinical record routes | Pending scoped test tenants | Pending | Pending | Pending |
| Document upload, storage, preview, export and download | Pending | Pending | Pending | Pending |
| Databases, queues, object storage, backup and admin surfaces | Pending provider/asset inventory | Pending | Pending | Pending |
| DHA/national catalogue/EMR-HIE/insurer/payment/tax endpoints | Disabled; excluded unless separately authorized | Not applicable | No by default | Written endpoint authority required |

Do not publish sensitive infrastructure details in an unrestricted copy; submit target inventory through the DHA's approved confidential channel.

## 5. Method and minimum coverage

The assessor shall cite methodology and exact version, including applicable OWASP Web Security Testing Guide/OWASP Top 10, OWASP API Security Top 10, OWASP Mobile Application Security Testing Guide where mobile is in scope, and NIST SP 800-115 or an equivalent documented method. State test tool versions/database dates, automated scanning versus manual testing hours and techniques, authenticated role coverage, tenant fixtures, limitations and exclusions. Validate business/clinical workflow abuse in addition to generic vulnerability scanning.

Minimum coverage includes authentication and account recovery; session control and MFA state; authorization/RBAC/least privilege; cross-tenant and object-level access; PHI search/read/view/export and attachment access; injection and input validation; upload content and malware-safe handling; cryptography/key management; secrets and local device storage; offline synchronization/replay; payment/collection idempotency and retry; inventory/recall/stock integrity; callbacks/webhooks; audit tampering; rate limiting/DoS resilience; security headers/TLS; dependency/container/host exposure; backup/restore access; and deployment/update/signature validation. Disabled integrations are design-reviewed only unless sandbox access and test authority are provided.

## 6. Findings summary - assessor to complete

| Severity | Open | Remediated, awaiting retest | Closed after retest | Accepted risk |
|---|---:|---:|---:|---:|
| Critical | Pending | Pending | Pending | Pending |
| High | Pending | Pending | Pending | Pending |
| Medium | Pending | Pending | Pending | Pending |
| Low | Pending | Pending | Pending | Pending |
| Informational | Pending | Pending | Pending | Pending |

Use CVSS 3.1 or 4.0 consistently and state version, vector, score and rationale. Complete the severity totals from the assessor’s actual findings. Record each finding ID, affected asset and build, likelihood, technical and business impact, assessor evidence reference, remediation, owner, due date, retest build and date, result and residual risk. Attach developer remediation evidence and an assessor-signed retest before recording a Critical or High finding as closed. Keep sensitive evidence in the controlled assessor record.

### Finding record (duplicate for each actual finding)

| Field | Assessor entry |
|---|---|
| ID / title / severity / CVSS version, score and vector | Pending actual result |
| Asset, environment, release and affected tenant/role | Pending actual result |
| Finding, prerequisites and likelihood | Pending actual result |
| Impact, including privacy, clinical and business consequences | Pending actual result |
| Assessor evidence reference and sanitized supporting evidence | Pending actual result |
| Remediation owner, action, date and evidence | Pending actual result |
| Retest build/date/result, signed by assessor | Pending actual result |
| Residual risk decision, named owner, plan and due date | Pending actual result |

## 7. Remediation and retest register

### Esenai internal remediation evidence

The 19–20 October engineering packet documents repairs to F1 through F3 on frozen local rc66 working source. The final security and separate migration security runs each recorded 90 passes with synthetic fixtures. Those runs overlap. The frozen source differs from current rc126, so the controls need verification on the assessed build (E04).

| Internal finding | Esenai repair or disposition | Independent check and decision |
|---|---|---|
| F1 Business operation permissions | Explicit tenant capabilities for customer, procurement and insurance operations, with separate review authority and service-level checks. Local retest recorded. | Check tenant isolation and permission enforcement for the affected operations on the approved release. Record coverage and outcome. |
| F2 Sign-in throttling | Shared per-client and per-account limits across authentication paths. Local retest recorded. | Verify the policy and shared cache behavior on the assessed environment, including consistency across workers and clients. Record outcome. |
| F3 Login request integrity | Applied login request protection before authentication. Local retest recorded. | Verify the deployed browser login control in its expected uses. Record outcome. |
| F4 Dependency advisories | Outside the October repair. rc104 image scan records are historical only (E03); no rc126 image scan is included. | Scan rc126 and its dependencies in the approved assessment scope. Record applicability, open findings, remediation and signed retests. |

### Independent remediation and retest register

For each independent finding, record the original severity, action, owner, target date, fixed build and date, assessor retest result and residual risk. The assessor fills this register from the signed report.

## 8. Assessor conclusion and sign-off

**Assessor’s conclusion:** Pending signed independent report.<br>
**Limitations and exclusions:** Pending confirmed test scope.<br>
**Residual findings and risk owners:** Pending actual results.

| Signatory | Name and capacity | What the signatory confirms | Signature and date |
|---|---|---|---|
| Lead Security Auditor | External firm and named auditor pending | Execution, scope, methods, findings, limitations and signed retest for the stated report revision | Pending auditor signature and date |
| Vendor Technical Lead | Ezekiel, proposed. Confirm full name, title and authority | TibaTrace release and system scope, receipt of findings and accuracy of Esenai’s remediation record | Pending Ezekiel’s signature and date |

Record the exact signed report revision and the evidence reference for each sign-off. Both signatories should sign the completed version in their stated capacities.

## 9. Submission decision

| Before re-upload | Responsible person | Evidence to return |
|---|---|---|
| Confirm vendor details and authorize scope | Ezekiel or Esenai’s authorized technical lead | Name and title, approved release and targets, Windows installer identity or exclusion, and references to vendor fixes. |
| Verify and report the work performed | Independent lead security auditor | Firm and independence evidence, credentials, actual audit dates within the reviewer’s window, approved scope and exclusions, methods, findings and retest results. Include the build, date and signed result for any Critical or High finding recorded as closed. |
| Sign the same final report revision | Independent lead security auditor and authorized Esenai technical lead | Auditor signs for the executed test and findings. Esenai signs for technical scope and remediation evidence. Both give names, roles and dates. |
| Replace the portal document | Authorized applicant | Check the signed original, file size, revision and attachments. Upload in the Penetration Testing Report slot and verify the recorded version. |
