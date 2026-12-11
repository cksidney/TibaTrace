<!-- TIBATRACE DOCUMENT BRANDING START -->
<p><img src="../brand/tibatrace-logo.jpeg" alt="TibaTrace logo" width="150"> &nbsp; <img src="../brand/esenai-group-logo.png" alt="Esenai Group logo" width="200"></p>

**TibaTrace · Esenai Group Ltd**<br>
Prepared 11 December 2026 · internal response draft · portal submission not performed
<!-- TIBATRACE DOCUMENT BRANDING END -->

# DHA Certification Clarification Response Pack

**Application:** APP-2026-TNS9J5<br>
**Applicant:** ESENAI GROUP LTD<br>
**Status:** draft response text for application APP-2026-TNS9J5. This edition records the owner's 11 December decision approving the DPIA for Konza migration preparation and remediation. Submission and DHA review remain pending.

**Earlier signed documents:** The 21 November archive records owner sign-off across its 29 PDFs. Its DPIA cover approves that edition for internal governance and continued remediation, with the October assessment and its findings preserved. The 26 November re-upload pack contains five separately owner signed revisions. Archived copies establish their signature scope. The public tracker records an upload on 1 December 2026 at 15:42 without identifying the exact file bytes.

## What was changed for the returned documents

| DHA item / clarification | Document prepared | What is now addressed | What still prevents a complete re-upload |
|---|---|---|---|
| DPIA and ODPC guidance | [DPIA Third Schedule revision](../system/32_DHA_DPIA_THIRD_SCHEDULE_REVISION_2026-12-11.md) | Revision 0.6 records the owner's approval for Konza migration preparation and remediation. It preserves the dated evidence and risk assessment. Konza National Data Centre is the selected production site and Konza's Nyeri County site is the proposed recovery site. | Production cutover, current residual risk review, allocation and provider terms, witnessed recovery, processing decisions and any required ODPC consultation remain pending. |
| Data Retention and Disposal Policy | [Revised retention policy](../system/16_DATA_RETENTION_AND_DISPOSAL_POLICY.md) | Defines systems/third parties, class schedule and triggers, inactive archive, holds, disposal, NIST sanitization, vendor certificates, restore reconciliation and governance | Legal/controller verification, signed adoption, provider/offsite inventory, tested lifecycle and restore evidence. Resolves the health-audit conflict by separating 20-year health-access logs from non-health security telemetry, but seek DHA/legal confirmation. |
| Audit Trail Specification (previous clarification thread) | [Revised audit trail specification](../system/09_AUDIT_TRAIL_SPECIFICATION.md) | Adds document control, system/module boundary, actor/privilege, UTC milliseconds, source, target, before/after, PHI create/update/delete, query/view/export, account/security events, immutability and retention requirements; clearly marks implementation gaps | Exact release inventory and event samples; complete patient-read/query/export capture; verified source/role/time context; database/OS/cloud events; external WORM or equivalent, custody, delivery monitoring and 20-year health-audit retention evidence. Do not claim full compliance yet. |
| Vulnerability Assessment Report | [Revised report and completion matrix](../system/18_VULNERABILITY_ASSESSMENT_REPORT.md) | Preserves only actual historical internal evidence; gives the assessor fields requested for independent firm, tester credentials, dates, scope, environment, method/tooling, CVSS, findings, mitigation, retest and residual risk | Independent, signed assessment with exact in-scope inventory, actual dates/build/environment, severity counts and findings, remediation dates and signed High/Critical retest. Owner's prior “passed” statement is not the report. |
| Penetration Testing Report re-upload | [External penetration report requirements](../system/17_PENETRATION_TESTING_REPORT.md) | Sets a report structure and independent scope/acceptance criteria, including assets, methods, manual/automated coverage, PoC, remediation and signed retesting | No independent test execution/report was found. This template is explicitly NOT a completed report and must not be uploaded as a pass. |
| Backup and Recovery clarification | Earlier local record cites a 2 December resolution. The 11 December tracker also lists two Backup and Recovery return events. | Preserve both dated records. | Check the current authenticated thread and returned document status before claiming closure. |

## Draft portal response text

### DPIA

> We have revised the TibaTrace system DPIA using the Third Schedule form in the Data Protection (General) Regulations, 2021. Esenai Group Ltd has approved the assessment for Konza migration preparation and remediation. TibaTrace will be hosted at Konza National Data Centre, Kenya, after DHA approval and verified cutover. Konza's Nyeri County site is the proposed recovery location. We will document the service allocation and processing terms, provide witnessed recovery and control evidence, reassess the residual risks, and record any required consultation before the affected processing begins.

### Data Retention and Disposal Policy

> We have expanded the policy to cover physical, electronic, cloud, database and third-party records; explicit class schedules and start triggers; inactive archiving; access restrictions; legal holds; secure disposal, cryptographic erasure, media destruction and certificates; restore reconciliation; and periodic review. We distinguish health-data access audit logs from other operational/security telemetry. The Digital Health (Health Information Management Procedures) Regulations, 2025 specify minimum 20-year retention for health audit logs; we therefore retain that minimum for health-data audit trails and request clarification on applying the requested 3-7-year period to non-health operational logs. The policy is a draft pending legal/controller adoption and technical lifecycle/restore evidence.

### Audit Trail Specification

> We have expanded the specification to define covered clients, modules, application services, data stores, gateways, operating systems and provider systems, and the minimum event fields and categories. It now explicitly requires millisecond UTC timestamps, actor and privilege, source IP/terminal/application, target record ID, before/after changes, PHI creation/update/deletion and audit entries on read/query/view/export, as well as authentication, privilege and break-glass events. Existing application audit models and signed checkpoint tooling are described only within their verified limits. Complete read coverage and independently protected append-only/WORM storage remain implementation/evidence gaps; we will not claim these as active until tested and evidenced.

### Vulnerability Assessment / Penetration Testing

> We have updated the report requirements to capture independent firm and tester qualifications, actual test dates within the required window, precise targets and environment, methodology/tooling, automated/manual balance, CVSS findings and counts, sanitized proof, impact, mitigation, retest, and named residual-risk ownership. The retained rc75 internal scan/release evidence is dated and clearly separated from independent testing. We have not located the signed external assessment or penetration report and will provide those reports after an independent firm completes the authorized assessment and retest. We do not report blank findings as zero findings.

Do not send these draft responses until the linked evidence is final, signed where required and the current portal status has been checked. If DHA requires an immediate partial response, state explicitly which factual evidence is outstanding and ask for an extension/confirmation rather than asserting completion.

## Remaining owner evidence and actions

1. **DPIA facts:** the operator identity, company number, ODPC Processor certificate/validity, privacy email, nominated owner, seven-year baseline, dated 25 October aggregate counts and a provisional risk matrix are already recorded and carried into the revised DPIA. Remaining factual work is to refresh current/annual unique-subject and facility estimates; record forecast assumptions and other vulnerable groups; approve each purpose's lawful basis and health-data condition or controller instruction and role; reconcile the existing provider register to current providers, contracts, countries and support/key access; and have the owner/DPO revalidate the provisional risk scores. A current postal address and telephone were not present in the certificates or compliance records reviewed; supply authoritative corporate/contact evidence only if the portal requires these fields.
2. **DPIA decisions:** The owner approved Konza migration preparation and remediation on 11 December 2026. Record the privacy, clinical, security and legal reviews, the accountable decision for cutover and residual risks, and any required consultation.
3. **Hosting and transfers:** reconcile the retained Germany production evidence with the planned Konza move. The owner reports Konza has offsite recovery; obtain the Konza provider/location, backup architecture and isolation, contract, country and full restore evidence, plus support-country inventory and transfer assessment/legal instruments. Do not claim a TibaTrace cutover or serving copy until verified.
4. **Retention:** legal/controller signoff, schedule mapped to repositories, encrypted/offsite/immutable backup proof, actual holds, disposal dry-run, deletion certificate and restore reconciliation. Confirm the scope of the 20-year health-audit log requirement with DHA/legal; do not lower that health-data period to seven years based only on the older owner baseline.
5. **Audit:** exact submitted release and asset inventory; sanitized samples for all required events (especially read-only patient search/view/export); timestamp precision and trusted source fields; database/OS/cloud logs; WORM/object-lock and independent credentials/custody; sequence-gap/failed-delivery alerts; review evidence.
6. **Independent security:** contract an independent qualified firm, authorize exact targets, test in an approved environment, remediate findings, and obtain signed retest for Critical/High items. Provide actual findings and residual owners/dates. Do not upload the internal rc75 report as an independent pass.
7. **Portal check:** sign into APP-2026-TNS9J5 and verify each thread's current state, the exact returned-document list and upload limits. The notices reviewed for this draft were emails; portal submission and status verification were not performed.

## Current safety and scope state

Malware scanning remains deferred. DHA, HIE/EMR, national catalogue, insurer, M-PESA/Daraja, card-terminal and eTIMS production integrations remain disabled until tenant credentials, legal/controller approvals and conformance evidence are supplied. This response pack does not enable them. No independent test or production test was performed while authoring these clarification documents.


