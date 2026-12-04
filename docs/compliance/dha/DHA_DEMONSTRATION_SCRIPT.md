<!-- TIBATRACE DOCUMENT BRANDING START -->
<p><img src="../brand/tibatrace-logo.jpeg" alt="TibaTrace logo" width="150"> &nbsp; <img src="../brand/esenai-group-logo.png" alt="Esenai Group logo" width="200"></p>

**TibaTrace · Esenai Group Ltd**<br>
Document edition 4 December 2026. Evidence dates and recorded approval decisions remain controlling.
<!-- TIBATRACE DOCUMENT BRANDING END -->

# TibaTrace DHA demonstration

Certification is in progress. Confirm the submitted application scope and use
the current DPIA decision and release evidence approved for that submission.
This agenda follows the [DHA certification guide](https://certification.dha.go.ke/regulatory-guide),
[HIE go-live process](https://hie-docs.dha.go.ke/docs/goLive) and the
[AfyaConnect onboarding guide](https://afyaconnect.dha.go.ke/get-started).

## Release and rehearsal record

| Evidence | Verified on 4 December 2026 |
| --- | --- |
| Live TibaTrace | Server `1.0.0-rc121`. API and HQ containers healthy. Zero enabled DHA connections. |
| Workspace changes | DHA Product Catalogue lookup, first-run Sandbox UAT and downloadable branch readiness evidence are in the workspace. The three new routes are absent from the live API. |
| Internal rehearsal | 135 backend tests and 6 HQ tests passed with synthetic fixtures and controlled provider responses. Coverage includes medicine lookups, consent, national prescription import and prior fills, dispensing and record read-back, batch allocation and recall holds, offline package integrity, insurance safeguards and HQ modals. |
| DHA-witnessed UAT | Pending. DHA test credentials, assigned records and an isolated UAT build are required for the connect-to-DHA walkthrough. |

Backend rehearsal JUnit SHA-256
`c430806236b28235ad4d0bc84b175f396331dd5db30546e6927bc81631799adb`.
Run the [named test suites below](#repeat-the-internal-rehearsal) against the
packaged UAT build and retain the new result with that build’s identity.

## Before the session

1. Confirm DHA's pharmacy category, API products, FHIR profiles, facility code,
   test cases and applicable SHA fund workflows. Assign the pharmacy operator,
   pharmacist, Platform Owner and evidence recorder.
2. Package the workspace changes into an isolated UAT build. Record the server
   commit and image digest, database migration level, signed POS client version
   and hash, OS/device model and branch. Follow [DHA tenant activation](../../integrations/DHA_TENANT_ACTIVATION.md#first-sandbox-uat).
3. Obtain DHA sandbox credentials and synthetic records. Prepare a test
   patient and practitioner, a prescription with a prior partial fill, a
   national pack mapped to a governed local SKU, two eligible batches and a
   separate batch for the quarantine case. Use a simulated or authorised sandbox
   payment if the test calls for payment. Keep production integrations disabled.
4. Rehearse the exact demo build. Record approval and applicability of privacy,
   security and recovery evidence, including open controls. Keep file upload
   malware-scan cases blocked while scanning is deferred. Use synthetic data
   throughout and redact identifiers, OTPs and credentials from captures.

## Walkthrough

| Time | Operator action | Evidence to capture |
| --- | --- | --- |
| 0–2 min | Open the test branch in HQ **National Integrations → Tenant DHA connections**. Show the sandbox connection and **Onboarding & evidence**. | Build ID, branch, sandbox revision and validated connectivity. |
| 2–5 min | Open **Look up products** and scan the DHA test pack. Compare the returned eTCD, PPB identifier and pack with the existing governed tenant SKU. | National response and mapped local selling pack. Verify that leading zeroes survive scanning. |
| 5–9 min | Find the synthetic patient, establish consent, and retrieve the prescription for pharmacist review. Show the remaining quantity after the prior national fill. | Consent outcome, source reference, prior fill, remaining quantity and screening decision. |
| 9–13 min | In the POS, screen and verify the prescription, select the earliest eligible expiry, verify batch and expiry, then complete the final check and supply. | Named approvals, batch, quantity supplied and inventory movement. |
| 13–16 min | Submit the medication supply Bundle through the documented DHA command. In HQ, open the exchange journal and choose **Confirm stored records** after DHA processes it. | Exchange ID, provider acknowledgement, resource identifiers and result of read-back. Record acceptance and confirmation separately. |
| 16–19 min | Repeat with refused or expired consent. Put the separate test batch on hold and try to supply it. Show a simulated interruption and the reconciliation status of an uncertain write. | Access denial, blocked batch with audit event, and an uncertain exchange awaiting reconciliation with its original request. |
| 19–20 min | Download the branch readiness summary. Review each result and the evidence identifier with the reviewer. | Summary, exceptions, follow-up owner and written DHA disposition when available. |

Use a separate segment for applicable SHA eligibility, preauthorisation, claim
submission and reconciliation cases. Ask DHA to confirm the PHC, SHIF and ECCIF
cases that apply to the pharmacy submission. Use the [certification test plan](DHA_CERTIFICATION_TEST_PLAN.md)
for supplementary identity, role, privacy, recovery, device and hardware cases.

If DHA credentials are pending, use controlled provider responses for the local
rehearsal and label those cases **Simulated**. Leave live sandbox outcomes pending
until the assigned DHA sandbox confirms them.

## Repeat the internal rehearsal

Run this command from the backend directory with the test settings and a
synthetic database.

```sh
python -m pytest --no-migrations tests/test_dha*.py \
  tests/test_pos_enterprise_dispensing.py tests/inventory/test_fefo_allocation.py \
  tests/inventory/test_regulatory_workflow.py tests/test_pos_offline_package_signing.py \
  tests/test_insurance_claims.py --junitxml=/tmp/tibatrace-dha-rehearsal.xml
```

Run the HQ tests from the repository root.

```sh
npm run test --workspace @dawatrace/hq-web -- DhaWorkspace.test.tsx IntakeModal.test.tsx
```

## Record each outcome

| Criterion and case | Build and fixture | Expected result | Actual result | Evidence and SHA-256 | Tester, witness and date | Result or follow-up |
| --- | --- | --- | --- | --- | --- | --- |
| [DHA reference and scenario] | [server, POS, synthetic case ID] | [expected] | [observed] | [redacted capture and hash] | [names and date] | [pass, fail, blocked or out of scope] |

Store captures in the restricted compliance repository. Record the scope
decision and reviewer acceptance separately from engineering test results.
