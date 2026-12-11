<!-- TIBATRACE DOCUMENT BRANDING START -->
<p><img src="../brand/tibatrace-logo.jpeg" alt="TibaTrace logo" width="150"> &nbsp; <img src="../brand/esenai-group-logo.png" alt="Esenai Group logo" width="200"></p>

**TibaTrace · Esenai Group Ltd**<br>
Document control: version 1.1 · prepared 11 December 2026 · annual review and after material change
<!-- TIBATRACE DOCUMENT BRANDING END -->

# TibaTrace Data Retention and Disposal Policy

**Status: DRAFT FOR APPROVAL - NOT ADOPTED; disposal automation is not authorized by this document.**<br>
**Owner:** Esenai Group Ltd; accountable approval owner nominated by operator: Sidney Chepkwony.<br>
**Privacy contact supplied:** srobia@esenai.co.ke; appointment and route verification pending.<br>
**Effective date:** date of authorized adoption; blank until signed.<br>
**Review schedule:** at least annually; sooner after a material law, purpose, provider, storage, system or incident change.

## 1. Purpose and scope

This policy sets retention, archival, legal-hold, return, secure deletion and destruction rules for paper and electronic information processed by TibaTrace and Esenai Group Ltd. It covers HQ and POS applications; databases; APIs and gateways; application, operating-system, security and audit logs; object/file storage; backups, replicas and snapshots; employee and supplier records; cloud services, virtual machines, physical devices and media; support systems; and third-party hosted or accessed assets. It applies to Esenai staff and contractors and to tenant users to the extent Esenai operates as their processor. Each tenant/controller remains responsible for its own purposes, lawful basis, clinical retention instructions and holds. Processor agreements must define instruction, return, deletion, backup expiry and evidence duties.

The policy implements storage limitation and accountability under the Data Protection Act, 2019 (including section 25), the applicable health and financial rules, the Digital Health Act and its regulations, and signed controller instructions. The period in a law or valid hold takes precedence. This draft must be reviewed by counsel and each controller before adoption. It does not claim an automated lifecycle currently runs.

## 2. Roles and controls

- **Controller / tenant:** identifies purpose, lawful basis, data subjects, clinical and statutory retention, legal holds, and authorized disposition; approves patient-record instructions.
- **Esenai records owner:** maintains the inventory, retention schedule, processor instructions and disposal evidence; blocks unapproved deletion.
- **DPO/privacy lead:** reviews necessity, rights, holds, exceptions, cross-border/subprocessor changes and disposal audit; role appointment requires verification.
- **System/security administrator:** executes approved access restriction, archive, return and disposal through a logged change; cannot approve their own exception or alter audit history.
- **Legal/clinical/finance owner:** supplies a written hold or class-specific rule and confirms when the hold or business need ends.

Apply unique accounts, role-based least privilege, MFA where enabled, encryption at rest and in transit, restricted backup access, audit logging, protected physical rooms, locked media storage and documented chain of custody. A policy statement is not proof that the control is technically active. Repository access, encryption, immutability and lifecycle jobs must be verified against each provider and release.

## 3. Retention schedule

The periods below are the proposed operating schedule for review. Where the reviewer specified a period, it is reflected here; legal counsel/controller must verify the applicable start trigger and any stricter rule. Health data must not be disposed of before the applicable 20-year requirement. Health-data access audit trails are retained for at least 20 years under regulation 12 of the Digital Health (Health Information Management Procedures) Regulations, 2025. Regulation 15 provides for archiving after 20 years of inactivity and separate treatment after a data subject's death; archival is not automatic authorization to erase. Confirm applicable records, trigger and deceased-subject rules with DHA/counsel.

| Record class | Retention trigger | Proposed period | Disposition and exception |
|---|---|---|---|
| Patient health/clinical record, prescription, dispensing and collection record | Last update or last relevant care event; confirm precise trigger under applicable health rules and controller instruction | At least 20 years; do not shorten on a general seven-year rule | Restrict and archive when inactive as lawfully required; no deletion without controller/legal/DHA rule and documented disposition authority. Minors and deceased-subject rules require legal review. |
| Health-data access and clinical audit trail | Event time; preserve linkage to the governed record and investigation | Minimum 20 years for health-data audit logs under the 2025 Regulations | Tamper-resistant restricted archive; access/review quarterly. This takes precedence over a conflicting 3-7-year reviewer target for these logs unless DHA/counsel confirms otherwise. |
| Other security / operational logs not recording health-data access | Event time or incident closure | 3-7 years as approved by security/legal owner; routine high-volume telemetry may be shorter where justified | Minimize identifiers; preserve incident evidence under hold; distinguish these logs from the 20-year health access trail. Final class periods require owner approval. |
| Financial, billing, tax, payment and e-claims records | End of financial year in which final transaction, adjustment or claim is closed | 5-7 years, subject to tax, accounting, insurer, contract and legal rules | Retain only needed transaction evidence; remove credentials and unnecessary clinical details. Confirm class-specific law with finance/legal. |
| Employee and contractor personnel records | Termination of employment/contract | 7 years after termination, unless a longer claim/benefit/health and safety rule or hold applies | Revoke account access promptly; retention of evidence does not keep the account active. Separate sensitive occupational-health data. |
| Practitioner, facility and licence verification records | End of verified relationship or expiry/withdrawal of credential | 7 years proposed, subject to applicable professional/health rule and active investigation | Keep provenance and minimum necessary proof; review redundant source documents for earlier removal. |
| Inventory batch, purchase, returns, recall and supplier records | Last movement, final recall/investigation closure or financial close, whichever is later | 7 years proposed or longer if health/safety or financial rule requires | Maintain active recall/legal hold and traceability; do not purge associated health access audit trail. |
| User identity, role, authorization and account history | Employment/contract end or final related investigation | 7 years proposed | Disable/revoke access immediately on termination/transfer; preserve minimum attributable history. |
| CCTV, if deployed | Capture date | Normally no more than 60 days, unless incident/legal hold | Restrict viewing, record access, overwrite securely and isolate relevant footage under authorized hold. TibaTrace CCTV deployment has not been verified. |
| Support tickets, routine application diagnostics and infrastructure events | Ticket closure / event time | 90 days proposed for routine data; preserve selected incident evidence for the incident period | Remove patient content from support tickets; minimize identifiers; do not treat this as the health-audit schedule. |
| Clinical attachments, export files and integration journals | Parent health record / approved exchange event | Parent record period for clinical source; temporary exports removed when task ends; minimum necessary exchange journal retained under the applicable audit class | No production integrations are enabled in the reviewed evidence. Before enabling, define payload, recipient, country, retention and deletion. |
| Backup, snapshot, replica and disaster-recovery copies | Creation/replacement of recovery set | Proposed schedule: 7 daily, 4 weekly and 3 monthly sets; must be aligned to approved recovery targets | Encrypt before transfer/storage; isolated immutable/off-site copy; access limited; expire only after hold check; reconcile restored data against later deletion/hold journal. No such lifecycle is asserted active by this policy. |
| Synthetic test/demo data | Exercise completion | 30 days proposed | Keep only sanitized test evidence required for release/certification; ensure fixtures contain no real patient data. |
| Research / public-health secondary use | End of approved protocol or legal/ethics period | Protocol-specific; no extension by default | Require documented purpose, lawful basis, ethics/authority approval where applicable, de-identification, access control and approved end date. |
| System configuration, image and state backups | Superseded image / recovery point | Match approved recovery schedule; archive only where needed for reproducibility or legal hold | Remove secrets; apply encrypted access and secure disposal controls. |

**Conflict rule:** A longer statutory/health retention or documented legal hold takes precedence. A shorter period may be used only where counsel and controller document authority and ensure any required health-data archive and audit trail remain intact. The reviewer requested 3-7 years for audit/security logs; that period is limited to non-health operational/security records. Health-data access audit logs remain at least 20 years under the 2025 health-information regulation unless the competent authority confirms otherwise in writing.

## 4. Archive, access and 3-2-1 backup controls

Inactive records remain encrypted, integrity checked and searchable only by specifically authorized personnel for a defined purpose. Restrict physical media to logged, access-controlled rooms. Restrict electronic repositories to named backup administrators using RBAC and MFA when available; audit read, restore, export and deletion operations. Keep system administrators from viewing raw clinical content unless a logged, approved support case requires it.

For critical data, the design target is three copies across at least two media/service types, with one isolated or off-site copy that is protected from the primary credentials and ransomware. Backups must be encrypted with AES-256 or an equivalent approved strong cipher at rest and in transit. Full snapshots, incremental/differential captures and transaction-log backups must run automatically on an approved schedule. Exact schedule, locations, provider countries, immutable object-lock/WORM settings, key custody, alert routes and retention remain to be evidenced. The owner reports that Konza has offsite recovery; this is not evidence that TibaTrace backups are connected there. Confirm the Konza contract, location/country, copy isolation, access, encryption and restore proof.

Before archiving, validate checksum/readability and apply the approved retention label. Apply automated lifecycle management only after dry-run, hold validation and controller approval. Alert operations immediately on failed backup, capacity threshold, stale recovery point or window overrun. No expired copy may be purged while a hold is active.

## 5. Legal holds, rights and secure disposal

Only the DPO/privacy lead or authorized legal counsel may approve a hold or its release, in consultation with the controller and clinical/finance owner where relevant. A hold record contains scope, reason, authority, owner, start, review date, custodians, storage locations and release approval. Review holds at least quarterly. Preserve only records within scope; prevent normal archive expiry and purge; record release; then return data to its schedule. A tenant departure, account closure or data-subject request does not override a statutory record duty or lawful hold.

On expiry, confirm the schedule, controller instruction, hold clearance, linked objects, replicas, exports, indexes, caches and backups. Prefer irreversible anonymization where a retained analytical record is independently approved and cannot reasonably be linked back. For electronic media use cryptographic erasure only when every key and recoverable copy is accounted for; otherwise sanitize media using an approved current method and record the method, device, serial, operator and verification. The reviewer cited NIST SP 800-88 Rev. 1, which NIST superseded with Rev. 2 in September 2025. Use [NIST SP 800-88 Rev. 2](https://csrc.nist.gov/pubs/sp/800/88/r2/final) unless DHA specifically directs otherwise. Physically destroy media where sanitization cannot be validated. Disposal vendors require a data-processing/confidentiality agreement, controlled chain of custody, verified destruction and a signed certificate of destruction.

Routine disposal audit records include authority, record classes, date range, record count, data locations, holds checked, method, job/version, operator, independent reviewer, failures/retries, verification and vendor certificate. Keep the minimum non-identifying destruction evidence under the approved audit schedule.

## 6. Restoration and reconciliation

Restore only under an incident/recovery authorization. Procedures must cover (1) a single file/object, (2) point-in-time database restore, and (3) complete system/image recovery. Verify requester, case, target tenant, restore point and destination; isolate restored data; validate checksum and malware status; replay/reconcile transactions; reapply later deletion, hold and access revocation decisions; obtain clinical/business validation; and record release to service. Never restore a deleted record to active use solely because an old backup contains it. Record actual achieved RPO/RTO and deviations. Full restore evidence and production tests are separate required artifacts.

## 7. Adoption and assurance gates

Before this policy takes effect, Esenai's accountable owner, DPO/privacy lead, legal reviewer, security/operations owner, finance/HR owner and each tenant controller for its records must review and sign the applicable sections. Legal must verify the retention trigger and period for each class and reconcile the reviewer request with health regulations. Engineering must map repositories, demonstrate encryption/access controls, implement approved schedules and holds, dry-run lifecycle actions, test disposal and post-restore reconciliation, and document alerts. A signed adoption record and actual test records are required. Discipline and contractual/legal remedies apply to unauthorized alteration, deletion, disclosure, destruction or failure to perform assigned retention duties, subject to applicable law and employment/contract procedures.

### Approval record

| Role | Name | Approval / conditions | Signature and date |
|---|---|---|---|
| Accountable operator | Sidney Chepkwony (nominated; verify authority) | Pending | Pending |
| DPO/privacy lead | srobia@esenai.co.ke (appointment/authority to verify) | Pending | Pending |
| Legal reviewer | To be appointed | Pending class-by-class legal review | Pending |
| Security/operations owner | To be appointed | Pending technical implementation and evidence | Pending |
| Finance/HR owner | To be appointed | Pending financial/personnel schedule validation | Pending |
| Tenant controller | Per tenant and processing scope | Tenant schedule/instruction pending | Pending |

## References

- [Data Protection Act, 2019, including section 25](https://kenyalaw.org/akn/ke/act/2019/24)
- [Data Protection (General) Regulations, 2021](https://www.odpc.go.ke/wp-content/uploads/2024/03/THE-DATA-PROTECTION-GENERAL-REGULATIONS-2021-1.pdf)
- [Digital Health (Health Information Management Procedures) Regulations, 2025](https://kenyalaw.org/akn/ke/act/ln/2025/76)
- [ODPC guidance notes](https://www.odpc.go.ke/guidelines-2/index.html)
