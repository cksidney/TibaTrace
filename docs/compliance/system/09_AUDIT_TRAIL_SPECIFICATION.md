<!-- TIBATRACE DOCUMENT BRANDING START -->
<p><img src="../brand/tibatrace-logo.jpeg" alt="TibaTrace logo" width="150"> &nbsp; <img src="../brand/esenai-group-logo.png" alt="Esenai Group logo" width="200"></p>

**TibaTrace · Esenai Group Ltd**<br>
Document control: version 1.1 · prepared 11 December 2026 · annual review; quarterly log review
<!-- TIBATRACE DOCUMENT BRANDING END -->

# TibaTrace Audit Trail Specification

**Document owner:** Esenai Group Ltd; accountable owner nominated: Sidney Chepkwony.<br>
**Privacy contact supplied:** srobia@esenai.co.ke; appointment/route confirmation pending.<br>
**Effective date:** on authorized adoption; not assigned by this draft.<br>
**Status:** UPDATED REQUIREMENTS AND AS-BUILT GAP MATRIX - not evidence that every requirement is implemented. External append-only/WORM delivery and complete sensitive-read coverage remain unverified.

## 1. Purpose and control boundary

The audit trail must provide attributable, time-ordered evidence of who accessed or changed protected information, what operation occurred, the target record, the source context, the result and, for changes, the before/after state. It supports patient privacy, clinical accountability, security investigation, financial integrity and regulatory review. It supplements domain ledgers and does not replace database, operating-system, network, cloud-provider or payment-provider security logs.

## 2. Systems and modules in scope

| Boundary | Included systems/modules | Required audit source | Inventory status |
|---|---|---|---|
| User-facing clients | HQ web portal; Windows POS; Android POS; login, account recovery, session, clinical, inventory, procurement, cash/finance, insurance/claims, governance, regulatory and reporting workspaces | Client/app event context and authenticated API request; offline sync must retain origin and actor | These clients/modules are in product scope. Exact deployed build, OS/browser versions and per-module event matrix must be tied to each certification release. |
| Application services | Django API, authentication/authorization, tenant/branch resolution, domain services, task/worker services and scheduled tasks | Central event writer with correlation/request/task IDs; service identity and initiating actor retained | Application code contains AuditEvent, PlatformAuditEvent and DocumentAccessEvent plus domain ledgers. Completeness by route/job not independently verified. |
| Data stores | PostgreSQL application/audit/domain databases; Redis/Celery queue/cache; clinical document/object storage; backups and replicas | Database administrative/DDL/access audit, application audit, object access and backup/restore events | Current production database/host/object provider versions and external audit destinations require live inventory. Application rows alone do not cover privileged database/host access. |
| Network and platform | TLS ingress/reverse proxy/API gateway, host OS, container/runtime, network controls and cloud control plane | Source IP, trusted forwarded-header chain, terminal/device, user agent, gateway rule, host identity, admin activity, time sync and security alerts | Exact gateway, operating-system, cloud-account and version inventory must be recorded for each tested release. Do not infer coverage from application logs. |
| Third parties | DHA, national catalogue, EMR/HIE, insurer, Daraja/M-PESA, card terminal, eTIMS, email/support and hosting providers | Request/response correlation, provider event IDs, activation/credential changes, callbacks, reconciliation and provider audit evidence | Production integrations are disabled in retained configuration evidence. Enable only after tenant approval; provider and country inventory required before activation. |

## 3. Required event record

Every event must capture, at minimum:

1. Unique event ID; event type/action; success, denial or failure; UTC timestamp with millisecond precision; sequence/correlation/request/trace ID; tenant and branch where applicable.
2. Unique human actor ID and contemporaneous privilege/role/capability level. For jobs, use a named service identity and record the initiating user/request where one exists. Never use a shared/generic account as the attributable actor.
3. Source IP as observed at the trusted ingress, terminal/device/register identifier, application/client version and browser/user-agent. Preserve a clear distinction between observed and client-supplied values.
4. Target type and immutable unique target record ID, plus the parent record/tenant context needed to interpret the event.
5. Operation, reason and result. For a modification, record the original and new values for protected fields, with field-level masking/tokenization for secrets and unnecessary identifiers. Include soft delete, hard delete and failed deletion attempts.
6. For a data export, report, document download or integration: scope/query or filter, record count, destination/recipient, export format, initiating actor, approval/ticket if required, and outcome. Do not copy full clinical payloads into audit metadata.

Timestamp sources must be synchronized to an approved time source; store UTC at millisecond precision and display the timezone explicitly in reports. Do not replace a source timestamp with a later queue-processing time; preserve both if asynchronous.

## 4. Mandatory event coverage

| Event group | Events that must create an audit record |
|---|---|
| Sensitive health-record access | Successful/denied query, search result reveal, patient/practitioner record open/view, attachment preview/download, export, print and API read of protected health data. Querying or viewing alone is auditable even when no value changes. |
| Protected data lifecycle | Create, update, correction, merge, import, link/unlink, soft delete, hard delete, restore, archive, retention/hold change and denied attempt. Change records contain before/after values for protected fields or an approved secure reference to the field-level change set. |
| Authentication/session | Successful and failed login; logoff; automatic timeout; password change/reset; recovery challenge; session create/revoke; account lock/unlock; device trust change; MFA enroll/disable/challenge when enabled. |
| Identity and privilege | Account create/disable/delete; role/permission/capability grant/revoke; tenant/branch reassignment; privilege escalation; administrator access; service-account/key creation, rotation or revocation; break-glass activation and expiry. |
| Clinical workflow | Prescription intake/source, validation, screening, pharmacist review, override/reason, preparation, final check, payment eligibility, supply, collection, cancellation, correction and clinical attachment access. |
| Financial / operational ledger | Sale, payment attempt/result/retry, refund, void, reconciliation, shift open/close, inventory receipt/adjustment/transfer, batch/expiry changes, recall/quarantine/release, procurement/receipt/return and price approval/publish/release. |
| System and integration administration | Configuration change; tenant/provider activation; endpoint, mapping or certificate change; import/export; scheduled job change; policy change; support impersonation or privileged access; audit export; backup, restore, archive and disposal actions. |

## 5. Integrity, protection and retention requirements

- Audit writes are append-only to application users. Updates/deletes are prohibited by application/database controls and monitored as security events. Failed mandatory audit write blocks the sensitive read/change or moves it to a fail-closed workflow; any justified exception is recorded and reviewed.
- Export/hash checkpoint signing is useful integrity evidence but does not prevent a privileged database/host administrator from changing source rows before checkpoint creation. Production assurance requires a separately administered remote append-only destination with WORM/object lock or equivalent, independent credentials, deletion protection, sequence continuity, delivery acknowledgements and alerts. **This external WORM/immutable delivery is not evidenced as active.**
- Encrypt audit data and backups in transit and at rest; restrict audit read/export/administration; separate audit administration from clinical administration; use unique accounts and MFA for administrators when activated. Do not log passwords, tokens, payment secrets or full clinical content.
- Health-data access audit logs must be retained for at least 20 years under regulation 12 of the Digital Health (Health Information Management Procedures) Regulations, 2025, subject to counsel/DHA confirmation of scope. This conflicts with the reviewer request for 3-7 years for audit/security logs. Apply 20 years to health-data access trails; place non-health operational/security telemetry in a separately governed 3-7-year class, and request DHA clarification for any remaining conflict. See [retention and disposal policy](16_DATA_RETENTION_AND_DISPOSAL_POLICY.md).
- Review security alerts daily and privileged/sensitive access records at least quarterly. Record reviewer, period, scope, exception, follow-up and closure. Protect reports from alteration and retain under the approved class schedule.

## 6. As-built evidence and open implementation matrix

| Requirement | Existing evidence located | Status for certification |
|---|---|---|
| Tenant application event model | `AuditEvent` records tenant, actor, action, model/object ID, correlation ID, outcome, metadata and timestamp; application save/delete methods prevent update/deletion | Partial; exact deployed source and route coverage need release mapping |
| Platform-owner event model | `PlatformAuditEvent` records explicit platform-owner actions; application write service restricts actor | Partial; independent database/host protection not shown |
| Clinical document access | `DocumentAccessEvent` includes tenant, document, actor, upload/download, outcome and timestamp | Partial; preview/read/print/export coverage and all document routes must be proven |
| Domain ledgers | Separate payment, dispensing, stock, shift, recall, integration and configuration events may exist | Must map event IDs and prove completeness for each target release |
| Millisecond UTC time | Application records include timestamps | Exact precision, UTC normalization, clock-source and ingress/terminal context not verified for every path |
| Unique actor plus privilege snapshot | Actor identity exists on selected records | Role/capability snapshot and service-initiator propagation are not verified for all records |
| IP, terminal and app/browser agent | Not established on every event in the reviewed model | Open; implement trusted source capture and prove spoofing resistance |
| Record ID and before/after PHI | Model/object IDs exist for some writes; protected-field change set not proven complete | Open; provide field-level change examples and masking review |
| Query/view/export audit | Access record covers upload/download; complete patient read/query/export logging not verified | Open and material. Demonstrate read-only snooping detection before claiming complete coverage. |
| Login, failure, logout, timeout, reset | Authentication/security events are intended in the system | Open until event mapping and retained samples prove every required event |
| Privilege/account/break-glass | Platform and domain action records exist in selected workflows | Open until grants, escalations, account lifecycle and break-glass tests are mapped |
| External immutability | Signed checkpoint command `audit_checkpoint` was previously documented in rc75 release evidence | Partial only; no active independent WORM sink, custody, delivery acknowledgement or sequence-monitor evidence confirmed |
| Retention and review | Schedule described in document 16 | Adoption, automated lifecycle, quarterly review logs and 20-year health-audit archive not evidenced |

## 7. Operational acceptance and evidence required

For the exact certification build, attach: (a) signed system/component inventory with API gateway, databases, operating systems and client builds; (b) event-to-route and event-to-field matrix; (c) sanitized examples of login success/failure/logout/timeout/reset, privilege change, PHI create/update/delete and a read-only patient query/view/export; (d) timestamp precision/time-sync evidence; (e) proof of trusted IP/terminal/agent capture; (f) database/host/cloud coverage; (g) append-only/WORM configuration, separate roles/keys, sequence/receipt alert test and restore; (h) quarterly review evidence; and (i) retention/access-control approval. Redact real patient data and secrets.

Until these are attached and gaps closed, this document is a specification with honest implementation boundaries, not a certification that the audit system meets every requirement. Owner, privacy and security approval are required before use as a controlled specification.

### Approval

| Role | Name | Decision | Signature/date |
|---|---|---|---|
| Document owner | Esenai Group Ltd | Pending adoption | Pending |
| Privacy lead | srobia@esenai.co.ke (appointment to verify) | Pending review | Pending |
| Security/operations lead | To be appointed | Pending technical evidence | Pending |

## References

- [Digital Health (Health Information Management Procedures) Regulations, 2025](https://kenyalaw.org/akn/ke/act/ln/2025/76)
- [Data Protection Act, 2019](https://kenyalaw.org/akn/ke/act/2019/24)
- [DHA certification programme](https://certification.dha.go.ke/)
