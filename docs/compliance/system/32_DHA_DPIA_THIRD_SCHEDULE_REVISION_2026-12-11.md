<!-- TIBATRACE DOCUMENT BRANDING START -->
<p><img src="../brand/tibatrace-logo.jpeg" alt="TibaTrace logo" width="150"> &nbsp; <img src="../brand/esenai-group-logo.png" alt="Esenai Group logo" width="200"></p>

**TibaTrace · Esenai Group Ltd**<br>
Document control: version 0.6 · owner decision recorded 11 December 2026 · review at least annually and on material change
<!-- TIBATRACE DOCUMENT BRANDING END -->

# TibaTrace Data Protection Impact Assessment

**Owner decision: APPROVED FOR KONZA MIGRATION PREPARATION AND REMEDIATION**<br>
**Production decision: LIVE CUTOVER AND HIGH RISK PROCESSING APPROVAL PENDING**<br>
**Purpose:** DHA clarification response; restructured to follow the Third Schedule of the Data Protection (General) Regulations, 2021. The statutory headings and order are retained. Supplementary guidance mapping appears after the template sections.<br>
**Controller/processor scope:** TibaTrace product and Esenai Group Ltd service-provider processing. This does not replace any tenant/controller DPIA or confirm a tenant's purposes or lawful bases.<br>
**Accountable system owner:** Sidney Chepkwony for Esenai Group Ltd. The owner approved Konza as the target for TibaTrace production on 11 December 2026 and authorized preparation and remediation under this DPIA.<br>
**Privacy contact supplied by the operator:** srobia@esenai.co.ke. Appointment and monitoring route require verification.<br>
**ODPC registration detail supplied:** Esenai Group Ltd, Data Processor 890-695D-435E. Verify current scope and any additional role registration before submission.

> TibaTrace will be hosted at Konza National Data Centre, Kenya, after DHA approval and documented cutover acceptance. Konza's Nyeri County facility is the proposed offsite recovery site. TibaTrace service allocation, commissioning and verified recovery remain pending.

## Part 1 - Description of the processing operations

### Controller/processor details

| Field | Details |
|---|---|
| Legal entity | ESENAI GROUP LTD; company number PVT-LRUX9R6; incorporated 8 November 2020. The matching incorporation certificate was rendered and visually reviewed in the restricted evidence packet. Issuer registry verification remains outstanding. |
| Role | Product/service provider; role varies by the specific processing. For tenant patient-care records, the tenant's controller/processor roles and Esenai's processor or other role must be set by contract and actual decision-making. |
| ODPC registration | Data Processor 890-695D-435E; certificate serial 31078; valid 15 October 2026–15 October 2028. Matching certificate visually reviewed in the restricted evidence packet; issuer registry verification, current scope and any other role applicability remain open. |
| Postal address | Not stated on the incorporation certificate reviewed and not found in the restricted evidence summary or current compliance documents reviewed for this revision. Confirm the current registered/business address from an authoritative corporate record before submission. |
| Email | Privacy contact already supplied and recorded: srobia@esenai.co.ke. The contact is carried forward; verify DPO appointment/authority, monitored inbox and response ownership. |
| Telephone | No verified operational telephone appears in the reviewed certificate or compliance records. Confirm a monitored contact number if the DHA form requires one. |
| Project owner | Sidney Chepkwony for Esenai Group Ltd. Approved this DPIA for Konza migration preparation and remediation on 11 December 2026. The production decision is recorded separately in Part 5. |
| DPO/privacy lead | Contact supplied above; appointment and authority evidence pending |

### 1. Project name

TibaTrace - multi-tenant pharmacy management and digital health operations platform.

### 2. Need for a DPIA

A DPIA is required before high-risk processing at scale and before materially new health-data exchanges. TibaTrace is designed to process sensitive health data, patient and practitioner identifiers, prescriptions, dispensing and collection events, payment and stock transactions, and staff account data. Combining identifiable clinical data with pharmacy operations, the health context, possible children or other vulnerable people, and planned interoperability create a high impact if confidentiality, integrity, availability, access controls, tenant separation or retention fail. This is a system-level remedial assessment; it does not retrospectively authorize earlier processing.

### 3. Project outline

TibaTrace provides HQ web administration and reporting, Windows and Android point-of-sale clients, a Django API, PostgreSQL data storage, asynchronous Redis/Celery jobs, and clinical document storage. Functions include tenant and branch administration, user/role management, patient and practitioner workflows, prescription intake/review, dispensing, payments, inventory, procurement, audit, reporting, and configurable integration components. DHA, national catalogue, EMR/HIE, insurer, M-PESA/Daraja, card-terminal and eTIMS production connections remain disabled pending tenant-specific credentials, approvals and conformance. Malware scanning remains deferred; the DPIA records this as a material risk and does not claim quarantine or an alternative inspection control is active. Before any upload is relied on clinically, the owner must verify an approved scan or compensating control and limit unscanned content accordingly.

### 4. Personal data

| Category | Examples and sensitivity | Necessity / minimisation control |
|---|---|---|
| Patient identity and contact | Name, local identifiers, contact and demographic details; sensitive when linked to care | Collect only fields needed for the tenant workflow; tenant config and lawful purpose must be confirmed |
| Health and medication | Prescription, diagnosis/clinical notes where entered, allergy, review, dispensing, collection, batch/recall link | Role-restrict clinical access; avoid free-text where structured data suffices; keep integrations disabled until authorized |
| Practitioner and facility | Practitioner identifiers, licence/verification references, facility and branch context | Collect only credentials and references required for pharmacy governance |
| Payment and commercial | Sale, refund, tax, e-claim and payment-provider references; no card security code should be stored | Token/reference-based provider integration; minimize receipt and reconciliation fields |
| Workforce and security | User identity, role, authentication events, access, audit, device/terminal/IP and support records | Unique accounts, least privilege, restricted audit access and documented retention |
| Documents and attachments | Prescription image/PDF and related clinical attachments | Store only for an approved parent purpose; malware scanning is deferred, so this remains a material control gap |

### 5. Information flow

| Stage | Description and safeguards | Evidence / pending facts |
|---|---|---|
| Collection | Authorized tenant staff enter records in HQ/POS; direct prescription intake and document upload may be used; some catalogues, transactions and identities may be imported | Confirm each enabled collection route, notice, controller and lawful basis; include children/vulnerable people if applicable |
| Use | Tenant staff use records for pharmacy operations, prescription review, dispensing, payment, inventory, audit and service support | Tenant purpose, user population, annual volumes and provider's own purposes are not quantified in this assessment |
| Storage | Multi-tenant API and PostgreSQL, object storage and backups. The [Processing and Provider Register](28_PROCESSING_AND_PROVIDER_REGISTER.md) records Hetzner, GitHub Actions/GHCR and the routes that need country and contract reconciliation. | The signed 26 November Technical Specifications retain the 22 November rc87 production acceptance in Nuremberg, Germany. They identify Konza National Data Centre as the selected Kenya primary site after DHA approval and Konza's Nyeri County site as the proposed recovery location. TibaTrace's service order, location allocation, cutover and witnessed recovery evidence remain open. Confirm current primary, backup, support and key custody locations with provider records. |
| Retention | Apply the revised Data Retention and Disposal Policy (document 16); health records and health-data access audit trails must account for the 20-year requirements in the Digital Health (Health Information Management Procedures) Regulations, 2025; other classes have separate proposed periods | No automatic purge, legal-hold lifecycle or end-to-end restore reconciliation is claimed as implemented; controller/legal adoption and tests remain pending |
| Disclosure / transfers | No DHA/HIE/RX/national catalogue/insurer/Daraja/card/eTIMS production integration is enabled per retained configuration evidence; any support access or hosting transfer remains a disclosure/transfer to assess | Confirm each provider, recipient, purpose, country, agreement, safeguards and onward-transfer path. Cross-border data must be assessed under the Act and ODPC cross-border guidance; assess localization requirements before any transfer. |
| Deletion / exit | Proposed secure return, deletion or irreversible anonymization by authorized controller instruction, subject to statutory retention, holds and restore reconciliation | Implementable disposal workflow, provider evidence, hold testing and certificate-of-destruction process remain pending |

**Data subjects and scale:** patients, including possible children/vulnerable individuals; pharmacists and other practitioners; tenant employees; supplier contacts; and Esenai service personnel. A restricted, read-only production aggregate snapshot is already recorded in `artifacts/generated/compliance/dpia-2026-10-25/RUNTIME_EVIDENCE.json` and summarized in [the dated current review](21_DPIA_CURRENT_REVIEW_2026-10-25.md). At 25 October 2026, release 1.0.0-rc71, it measured 2 active tenants (1 designated demo tenant), 500 patient records (all 500 in the designated demo tenant), 50 records with a recorded date of birth indicating age under 18 (10% of those records), zero with unknown or future dates of birth, 23 active accounts and 2 active privileged accounts. Collection was read-only and exported zero patient rows. Demo designation does not prove synthetic provenance, and record totals do not establish unique people. These figures are a dated historical baseline, not current 11 December counts or annual volumes. Current counts, forecast/growth assumptions, facility count, and other vulnerable-group estimates still require refresh and accountable review before final scoring and approval.

### 6. Data protection principles

| Principle | Assessment and required proof |
|---|---|
| Lawfulness, fairness and transparency | Product supports tenant-specific processing, but purpose-by-purpose legal bases and health-data conditions have not been evidenced. Complete a controller/provider purpose register and align notice and contracts before use. |
| Purpose limitation | Clinical care, pharmacy operations, support, security and reporting must be separated. Optional exchange, analytics, claims, payment and tax connections remain disabled until separately approved. |
| Data minimisation | Limit fields, access and exports to workflow need; verify defaults and generated reports against the exact release. |
| Accuracy | Preserve source/provenance, correction history and controller confirmation; verify imported data before clinical reliance. |
| Storage limitation | Adopt the 20-year health record/audit minimum where applicable, specific periods for other classes, holds, archival, disposal and backup reconciliation. Do not apply a single seven-year period to all clinical data. |
| Integrity and confidentiality | Tenant isolation, RBAC, unique accounts, strong authentication, encryption, protected audit, restore and independent assessment evidence require release-specific proof. Privileged MFA is not yet activated; external WORM audit protection is unverified; malware scanning is deferred. |
| Accountability | Maintain this DPIA, records of processing, processor agreements, risk decisions, training, security/restore evidence, consultation and change review. Owner/DPO/legal sign-off remains pending. |

## Part 2 - Necessity and proportionality assessment

### Lawful basis and conditions

| Processing purpose | Data / necessity | Lawful basis and health-data condition |
|---|---|---|
| Tenant pharmacy care and dispensing | Prescription and patient data needed to verify, prepare, dispense and document a pharmacy service | **Pending each controller's documented basis and applicable health-data condition.** Do not infer consent or a universal basis. |
| Patient and practitioner administration | Identifiers and professional references needed to identify records and verify authorized practice | **Pending controller purpose/basis and source-specific authority.** |
| Payment, refund, tax and claims | Minimum transaction and reconciliation data for payment and required financial records | **Pending controller/provider role and exact statutory/contractual basis per purpose.** Card/Daraja, eTIMS and insurer integrations remain disabled. |
| Security, audit, support and service operation | Account, device, audit and limited support metadata needed for security, accountability and service delivery | **Pending provider-specific purpose and lawful basis; separate from tenant care basis.** Support access must be ticketed and logged. |
| Statutory reporting / DHA / HIE exchange | Only fields required by an approved reporting profile and authorized recipient | **Disabled.** Before activation, record legal authority, purpose, recipient, tenant instruction, required fields, data-sharing agreement, country and safeguards. |

### Necessity, alternatives and safeguards

TibaTrace is intended to reduce paper fragmentation and support traceable pharmacy workflows. Less intrusive alternatives include keeping optional patient identifiers out of retail-only sales, separating retail from prescription workflows, minimizing free text, suppressing unnecessary exports and keeping integrations off until authorized. Each tenant must configure only the functions necessary for its approved service. Where a workflow can operate with an internal reference rather than a national identifier, prefer the lesser identifier after clinical and legal review.

Before processing, provide an accessible privacy notice and rights route; define controller, processor and recipient responsibilities; use unique accounts, RBAC and least privilege; restrict support access; encrypt data and backups; minimize exports; keep tamper-resistant audit evidence; complete training and incident response; test tenant separation and restore; and apply retention/hold controls. Confirm the exact deployed controls and evidence for the release proposed for certification. An unimplemented control is not a safeguard merely because it appears in policy.

| Third Schedule proportionality factor | Assessment |
|---|---|
| Consent method, if consent is relied upon | No universal consent basis is assumed. Each controller must document when consent is the selected basis, how it is freely given and recorded, how it is withdrawn, and the effect on linked processing. A consent banner alone does not establish a lawful basis for every pharmacy workflow. |
| Data quality and minimisation | Preserve source/provenance, timestamp, correction history and accountable confirmer; validate identifiers and medicine references before clinical reliance. Limit mandatory fields to the approved purpose, avoid duplicate national identifiers, minimize free text and keep exports to the minimum record set. Exact field-by-field review is pending. |
| Data-subject notification and rights | The tenant/controller and Esenai's separate service privacy notices must identify purposes, roles, recipients, countries, retention, rights route and contact. Provide authenticated intake, controller routing, identity check, response deadline tracking, correction/objection/erasure restriction and outcome audit. The current end-to-end rights route has not been evidenced. |
| Parties, roles and responsibilities | Tenant/facility roles must be set by actual purpose and contract; Esenai's role for customer health data is not inferred solely from registration. Identify each controller, joint controller if any, processor, subprocessor, recipient and support-access role in the processing/provider register and signed agreements. |
| Measures demonstrating compliance | Maintain a processing register, tenant instructions and data-processing agreements, notices, access reviews, training, incident/rights records, release test evidence, audit reviews, provider due diligence, retention/hold records and change approvals. Several operational records and signatures remain outstanding. |
| Processing security safeguards | RBAC/tenant scoping, encryption, account controls, incident response, backups and application audit are documented; privileged MFA is not activated in the retained evidence, audit WORM and full read coverage are unverified, and malware scanning is deferred. Attach exact-release evidence before claiming effectiveness. |
| Cross-border safeguards | Record the applicable rules, lawful basis or condition, provider/country inventory, safeguards and transfer records for Germany hosting and any foreign backup, remote support or onward recipient. Konza is the approved target. Confirm any foreign copies or access that will continue during or after migration. Production integrations remain disabled. |

**Consultation:** Product, clinical/pharmacy, security/operations, privacy/legal, tenant/controller and patient/community consultation records were not found in the reviewed pack. Record consultees, dates, methods, concerns and changes before approval. Determine whether prior consultation with the Data Commissioner is required under section 31(3) and retain any submission/response.

## Part 3 - Risk assessment

The risks below are system-level. Provisional impact, likelihood and summed scores are carried forward from the 25 October 2026 review in [document 21](21_DPIA_CURRENT_REVIEW_2026-10-25.md), which used the Third Schedule approach. These are historical professional judgments, not measured probabilities, current scores or accepted residual risks. The accountable owner and DPO must revalidate them against refreshed scale, current controls and stakeholder evidence and record their decision.

| Risk / affected people | Impact | Likelihood | Score | Consequence | Risk owner | Current controls / evidence | Further action and target |
|---|---|---|---|---|---|---|---|
| Unauthorized viewing, disclosure or alteration of health data, including cross-tenant access | 5 | 3 | 8 (High) | Privacy harm, stigma, discrimination, unsafe care | System owner and tenant controller | Historical provisional residual score from 25 October; application tenant scoping and role controls exist; independent verification and full sensitive-read audit coverage are not evidenced here | Revalidate score; independent tenant/object authorization test; restrict and log support access; verify read/query/export audit; DPO review before sign-off |
| Ransomware, host compromise or privileged misuse makes health data unavailable or alters audit evidence | 5 | 3 | 8 (High) | Care interruption, missed therapy, loss of trust and investigation evidence | Security/operations owner | Historical provisional residual score from 25 October; separate immutable copy/custody and full production restore are not verified | Revalidate score; evidence 3-2-1/immutable copy, key separation, monitored alerts and witnessed full restore; record measured RPO/RTO |
| Exposure through cross-border hosting, backup, support or onward transfer | 5 | 4 | 9 (High) | Unlawful disclosure or localization breach | Operator, controller and DPO | Historical provisional score from 25 October. The reviewed deployment evidence locates production in Germany. Konza is the approved target and cutover evidence is pending. | Reconcile current provider and country records. Complete the transfer and localization assessment, verify the Konza deployment and reassess remaining foreign storage or access. |
| Unscanned prescription/clinical upload contains malware or malicious content | 4 | 4 | 8 (High) | Endpoint compromise, document corruption, clinical disruption | Security/operations owner | Historical provisional residual score from 25 October; malware scanning remains explicitly deferred and unscanned uploads are not represented as clean | Revalidate score; restrict untrusted files from clinical use until scanning is activated or a documented, approved compensating treatment is tested; set review date |
| Excessive retention or premature deletion of clinical, audit or financial records | 5 | 4 | 9 (High) | Legal noncompliance, avoidable exposure, loss of care/defense evidence | DPO, controller and records owner | Historical provisional residual score from 25 October; owner seven-year baseline is recorded in documents 16 and 26; class triggers, holds and lifecycle evidence remain open; health-audit retention is addressed separately | Revalidate score; approve class schedule and triggers; implement holds/archive/disposal; prove deletion and restore reconciliation; audit quarterly |
| Weak authentication, stale access or delayed privilege revocation | 5 | 3 | 8 (High) | Unauthorized access or alteration | Identity owner and tenant department heads | Historical provisional residual score from 25 October; individual accounts and RBAC exist; privileged MFA activation remains pending | Revalidate score; confirm MFA approval/rollout, session controls, account revocation interval, quarterly access review and audit evidence |
| Inaccurate/mismatched prescription, patient or product data | 5 | 3 | 8 (High) | Wrong medicine or dose, delay, financial harm | Clinical/product owner and tenant controller | Historical provisional residual score from 25 October; workflow review and traceability are designed; exact-release human-factors and conformance evidence is required | Revalidate score; complete clinical safety validation, source verification, override governance, usability testing and training; record owner acceptance |

## Part 5 - DPIA sign-off and outcome

**Earlier signed record:** On 21 November 2026, Sidney Chepkwony signed EG/TT/SYS/01 for internal governance and continued remediation. The signed cover expressly preserved the October technical finding and open evidence gaps. The source remains an earlier edition of this assessment.

| Role | Name / organization | Decision and conditions | Signature / date |
|---|---|---|---|
| Controller/service owner | ESENAI GROUP LTD (company PVT-LRUX9R6), represented by Sidney Chepkwony | Approved for Konza migration preparation and remediation. The decision on production cutover and acceptance of residual risks remains pending. | 11 December 2026, signed owner decision cover for this revision. |
| DPO/privacy lead | Contact supplied: srobia@esenai.co.ke; appointment/authority to verify | Contact carried forward; pending independent privacy review, verified appointment and consultation record | Pending |
| Clinical/pharmacy owner | To be appointed | Pending clinical safety and necessity review | Pending |
| Security/operations owner | To be appointed | Pending exact-release control and restore evidence | Pending |
| Legal reviewer | To be appointed | Pending basis, health-data condition, cross-border and localization review | Pending |
| Data Commissioner consultation | Esenai and the relevant controller, with privacy and legal review | If the DPIA indicates high risk to data subjects, consult the Data Commissioner before the relevant processing under section 31(3). Retain the consultation record and outcome. | Pending |

**Owner outcome:** APPROVED for Konza migration preparation and remediation. Preparation covers provider arrangements, environment setup and isolated testing with synthetic data. The production decision remains pending.

**Before production cutover:** Verify the TibaTrace service order and data processing terms for Konza and the allocated recovery site. Confirm support countries and the treatment of existing foreign copies. Validate access, audit and retention controls on the deployment, and complete a witnessed restore with measured data loss and recovery time. Update the processing scope, evidence and residual risk ratings. Record the privacy and legal reviews, the accountable production decision and any required Data Commissioner consultation. Apply the project's existing DHA approval and cutover conditions.

**Review schedule:** Review at least annually and after a material change in purpose, population, country, provider, architecture or applicable requirements, or after a material incident.

## Supplementary guidance mapping (at the tail of the Third Schedule form)

This revision follows the DPIA form in the Third Schedule of the Data Protection (General) Regulations, 2021 and addresses ODPC guidance on DPIAs, processing health data and cross-border transfers. The cross-border section records current-vs-planned locations separately and requires a transfer assessment/legal instrument where applicable. For each transfer, retain destination, recipient, purpose, data categories, legal basis, safeguards, onward transfers, retention and sign-off; do not rely on a generic hosting statement.

The Digital Health (Health Information Management Procedures) Regulations, 2025 contain additional health-data security, audit-log and retention duties, including minimum 20-year audit-log retention. This assessment does not treat a seven-year owner baseline as overriding those requirements. A reviewer request for 3-7 years for audit/security logs must be reconciled with the applicable 20-year health-data audit-log rule; keep health-data access audit logs at 20 years unless the competent legal/regulatory authority confirms a different rule.

### References

- [Data Protection Act, 2019, section 31](https://kenyalaw.org/akn/ke/act/2019/24)
- [Data Protection (General) Regulations, 2021, regulation 50 and Third Schedule](https://www.odpc.go.ke/wp-content/uploads/2024/03/THE-DATA-PROTECTION-GENERAL-REGULATIONS-2021-1.pdf)
- [ODPC Guidance Note on Data Protection Impact Assessment](https://www.odpc.go.ke/wp-content/uploads/2024/02/ODPC-Guidance-Note-on-Data-Protection-Impact-Assessment-1.pdf)
- [ODPC Guidance Note on the Processing of Health Data](https://www.odpc.go.ke/wp-content/uploads/2024/02/ODPC-Guidance-Note-on-Processing-of-Health-Data.pdf)
- [ODPC Guidance Notes for Cross-border Data Transfers, 2026](https://odpc.go.ke/wp-content/uploads/2026/09/ODPC-%E2%80%93-Guidance-Notes-for-Cross-border-Data-Transfers.pdf)
- [Digital Health (Health Information Management Procedures) Regulations, 2025](https://kenyalaw.org/akn/ke/act/ln/2025/76)

**Document owner:** Esenai Group Ltd. **Owner decision effective:** 11 December 2026. **Production cutover date:** pending documented acceptance.
