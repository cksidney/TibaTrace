<!-- TIBATRACE DOCUMENT BRANDING START -->
<p><img src="../brand/tibatrace-logo.jpeg" alt="TibaTrace logo" width="150"> &nbsp; <img src="../brand/esenai-group-logo.png" alt="Esenai Group logo" width="200"></p>

**TibaTrace · Esenai Group Ltd**<br>
Document edition: 2 November 2026. Evidence dates and recorded approval decisions remain controlling.
<!-- TIBATRACE DOCUMENT BRANDING END -->

# TibaTrace DHA document and evidence register

**Updated:** 11 December 2026; evidence snapshot remains dated 2 November 2026<br>
**Last verified production evidence boundary:** server `1.0.0-rc75`, source `39f3e0651fc21f1e9f017db6e9bbaaf3992640bf` (accepted 26 October 2026); no fresh live production verification is claimed here<br>
**Status:** Evidence index only. It is not a DHA application, regulator finding, certificate or go-live approval.

The owner states that TibaTrace is DHA certified. The certificate number, copy, scope, conditions and facility go-live evidence were not located in the reviewed material. This is therefore **owner-declared, not verified in this evidence set**; the missing attachment does not prove the declaration false. The system DPIA remains **NOT APPROVED**. Do not use old `AVAILABLE`, score, or `COMPLIANT_EVIDENCED` labels in historical DHA files as present-day proof.

## 11 December 2026 clarification status

Latest clarification emails reviewed for application APP-2026-TNS9J5 request a restructured DPIA using the Third Schedule and ODPC guidance, a detailed Data Retention and Disposal Policy, a Vulnerability Assessment Report and a Penetration Testing Report. The earlier Audit Trail Specification clarification is also included in the current working response set. Revised drafts are linked below. The private portal's current state and upload checklist were not reverified, and no upload was made in this update. See [DHA clarification response pack](DHA_CLARIFICATION_RESPONSE_PACK_2026-12-11.md).

## Corporate and privacy evidence

| Item | Current evidence status | Required action |
|---|---|---|
| Registered operator | Esenai Group Ltd incorporation certificate visually reviewed in restricted evidence packet | Confirm current address and issuer record; keep copy/hash and current service contracting entity in restricted register |
| ODPC registration | Data Processor `890-695D-435E` certificate visually reviewed; reported validity 15 Oct 2026–15 Oct 2028 | Verify issuer/current scope, other required role registrations and the controller/processor role analysis |
| DPO/privacy contact | Contact supplied by owner; identity/address kept in restricted packet | Verify appointment, monitoring, rights route and breach escalation |
| TibaTrace system DPIA | Prior v0.4 NOT APPROVED; [11 Dec Third Schedule revision](../system/32_DHA_DPIA_THIRD_SCHEDULE_REVISION_2026-12-11.md) is a draft and NOT APPROVED | Verify scale, controller/provider roles and lawful bases, countries/providers, scoring, consultation and authorized signatures |
| Tenant/controller DPIAs | Not maintained by this product-level file | Each controller determines and records its own purposes, bases, population, retention and disclosures |
| PPB/facility licences | Scope and current copies not established here | Verify product/operator obligations separately from each customer facility's licence and superintendent credentials |

## Technical and operational documents

| Evidence group | Documents prepared | Current limitation / next evidence |
|---|---|---|
| Product and architecture | System architecture, technical specification, user manual, API/FHIR documents | Production server evidence boundary is rc75, accepted 26 October. Verify current signed Windows/Android installers and physical device behavior; older DHA package contents are historical |
| Security and privacy | DPIA revision, privacy-policy draft, information-security and access-control drafts, encryption specification, revised audit specification | DPIA and policies are unapproved; privileged MFA, malware scanner (deferred), at-rest protection, key custody, patient read/query/export coverage, external WORM audit custody and independent assurance remain open |
| Recovery | Backup/recovery policy and disaster-recovery plan | Owner reports a restore exercise and that Konza has offsite recovery; matching full restore report, Konza TibaTrace configuration, RPO/RTO, recurring coordinated backups and independent copy remain unverified |
| Retention and rights | [Revised retention/disposal draft](../system/16_DATA_RETENTION_AND_DISPOSAL_POLICY.md) and evidence checklist | Proposed health record/audit 20-year treatment and other class schedules require legal/controller review, adoption and lifecycle/hold/restore proof; distinguish non-health 3-7-year security logs |
| Health reporting/interoperability | Disease, IDSR and terminology specifications; FHIR and DHA interface materials | No live MoH/KNHTS/DHA/RX/checkout integration was verified as active. Keep disabled pending authorization and endpoint conformance |
| Independent assurance | [Penetration report requirements](../system/17_PENETRATION_TESTING_REPORT.md); [vulnerability assessment report](../system/18_VULNERABILITY_ASSESSMENT_REPORT.md) | Internal rc75 evidence is historical only. No signed independent report/provider/date/scope/findings/retest evidence was located; both are not ready as completed external reports |
| DHA pack | Classification draft, requirements catalogue, traceability matrix, scorecard, test plan, demonstration script, change policy | Internal planning materials only. Current category, authority certificate, current exact-release conformance and laboratory/production acceptance are not established by these files |

## DHA certificate verification checklist

Obtain and securely record: certificate/reference number; issuer-verifiable copy or portal record; exact legal system/operator name; system category; assessed product version/build; certificate issue/expiry; conditions and exclusions; approved integrations; facility/tenant scope; and written go-live/production credentials or approval if separate. Ask DHA to resolve any mismatch. Do not infer certification from a submitted application, an internal test plan, or the user's statement alone.

The [DHA certification guide](https://certification.dha.go.ke/regulatory-guide), [current program](https://certification.dha.go.ke/) and [system categories](https://certification.dha.go.ke/systems) are the authority references for the owner to recheck at submission time. DHA determines the applicable category and current workflow.
