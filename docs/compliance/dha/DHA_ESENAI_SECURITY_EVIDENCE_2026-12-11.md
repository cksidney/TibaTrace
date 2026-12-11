<!-- TIBATRACE DOCUMENT BRANDING START -->
<p><img src="../brand/tibatrace-logo.jpeg" alt="TibaTrace logo" width="150"> &nbsp; <img src="../brand/esenai-group-logo.png" alt="Esenai Group logo" width="200"></p>

**TibaTrace · Esenai Group Ltd**<br>
Document control: Esenai evidence review v1.4 · prepared 11 December 2026 · review before each assessment or retest
<!-- TIBATRACE DOCUMENT BRANDING END -->

# TibaTrace security evidence index for Ezekiel

**Application** APP-2026-TNS9J5<br>
**Prepared** 11 December 2026, Africa/Nairobi<br>
**Scope** Esenai’s retained engineering evidence for its review of the Penetration Testing and Vulnerability Assessment reports.

The current VPS release and Windows POS package were verified read-only on 11 December 2026. Ezekiel and the independent assessor should use the exact current identifiers recorded in E11, subject to written test authorization and a confirmed non-production test environment. Earlier build scans remain historical evidence only. Obtain the independent signed reports before re-upload.

## Release and assessment references

| Ref | Retained evidence | What to use it for |
|---|---|---|
| E01 | `output/deployments/rc104/ACCEPTANCE.json` and `evidence/RELEASE_MANIFEST.json` | Historical server release 1.0.0-rc104, source `ee6412638b8b1b9a81a262b5c522889793fe7d8b`, accepted 2 December 2026 at 09:23 EAT. Superseded for current testing by the live rc126 verification in E11. |
| E02 | `output/deployments/rc104/workflow.json`, `attestation-backend.json`, `attestation-hq_web.json` and `evidence/sbom-*.spdx.json` | CI run [46758537059](https://github.com/cksidney/TibaTrace/actions/runs/46758537059) completed with 21 successful jobs. These attestations and SBOMs describe rc104 only; do not attribute them to rc126. |
| E03 | `output/deployments/rc104/evidence/scan-backend.json` and `scan-hq.json` | Historical rc104 scans: backend has 3 Unknown entries; HQ has 1 Medium and 3 Unknown entries. The scans reported zero High and Critical entries within those image scopes. No rc126 scan is included; scan and disposition of the assessed build remain open. |
| E04 | Main TibaTrace checkout, `outputs/security-assessment-2026-10-19/SECURITY_ASSESSMENT.md` and `outputs/security-remediation-2026-10-19/verification-summary.json`, `scope-manifest.json` and `final-security-tests.xml` | Historical internal repairs and synthetic SQLite retests. The final security and separate migration suites each recorded 90 passing cases. The broader 2,261-case run recorded 1 Git baseline assertion failure. Separate Git baseline reruns passed. These are overlapping suites on the historical working source. |
| E05 | `output/deployments/rc104/recovery/REPORT.json` | Synthetic PostgreSQL 16 recovery matched database, objects and keys before and after. Production recovery time, data loss and separate custody remain to be demonstrated. |
| E06 | `output/deployments/rc96/android-pos/POS_ACCEPTANCE.json` and `TibaTrace-POS-Android-1.1.1.apk` | Historical accepted APK for Android POS 1.1.1, build 8. Confirm the Android package actually in scope separately; this old record is not proof of the current Android release. |
| E07 | `output/deployments/rc96/windows-pos/POS_ACCEPTANCE.json`, `verified.json` and `release-manifest.json` | The two 1.1.2 hashes refer to different layers of one managed package: the accepted outer ZIP and the inner EXE. They reconcile and are not conflicting installer hashes. The current Windows target is 1.1.4 build 21, independently recorded in E11. |
| E08 | `artifacts/generated/compliance/rc75-deployment-2026-10-26/acceptance/MFA_RUNTIME_ACCEPTANCE.json`, [Technical DPIA control delivery](../system/25_TECHNICAL_DPIA_CONTROL_DELIVERY_2026-10-26.md), and [revised DPIA](../system/32_DHA_DPIA_THIRD_SCHEDULE_REVISION_2026-12-11.md) | Historical MFA and audit evidence, and the planned move to Konza. Confirm deployed MFA, external audit protection and hosting before treating these controls as active. |
| E09 | `output/tibatrace-dha-catalogue-evidence.json` | 11 December DHA sandbox client check, with 2 Pass and 11 Pending entries. It supports only the sandbox checks recorded. Production integration state must be confirmed against the current release before making a live claim. |
| E10 | `output/pdf/DHA_Portal_Replies_APP-2026-TNS9J5.md` | 11 December reviewer requests and response status. The penetration and vulnerability report slots still required replacements at the last portal check. |
| E11 | `docs/compliance/dha/DHA_LIVE_RELEASE_VERIFICATION_2026-12-11.md` | Read-only live VPS check on 11 December 2026: current symlink, running image labels/digests, previous retained rollback release, and Windows POS 1.1.4 build 21 package/inner-installer hashes and signing metadata. This verifies version identity, not independent security testing or end-to-end authenticated download. |

## Identity checks Esenai can record

| Artifact | Recorded SHA-256 |
|---|---|
| Live rc126 source commit | `6b7241cddf23531e79a6ecb712d5d71791ca3724` |
| Live rc126 backend image digest | `sha256:59ae77f7f9f8c90f03c2519b2435b4160b300f84e925e5aa3627a437ebc2c668` |
| Live rc126 HQ image digest | `sha256:3d69786d3e8cbdbc05de2c7e7ba3be25e26e72d9f43435215dbd1bd2e175b048` |
| Windows POS 1.1.4 build 21 managed ZIP | `2b5cac0e896e78ef2d7f50c48e7b39cdf12cdaa7f0d29d9e0f9373c839b6c3e1` |
| Windows POS 1.1.4 installer inside managed ZIP | `e8376951ad022f55a4b57f3b139ba361469afbb83ca8ee2b43d7ec610605ae43` |
| Windows POS signing certificate SHA-256 | `4c60fdc90f8bf35c2fd698ae0962adbbc015659a7cb294595195faa992affe02` |
| Historical rc104 backend image digest | `6e6eb31c1aeb9532d4f370fed08c1c48833b7c55321b2066c26cf4479edfe7d7` |
| Historical rc104 HQ image digest | `139b972edfea444faf30a333e702fba4fc26752214c25a647b8c49f41dc4485e` |
| Android POS 1.1.1 build 8, retained APK | `19f4c3506515023f0dd98ac3d3b304a6edef45fd6a8bb4747f81987834bc0955` |
| Historical Windows POS 1.1.2 build 19, managed ZIP (acceptance record) | `991c0e46cba4b69083d36965270eb474d5099631231edc1250d8a9fe5dde620e` |
| Historical Windows POS 1.1.2 installer EXE inside that ZIP (release manifest) | `f728481f83708c204d7bd755368c98d07aa59509e62043b8ee9b7c4afcbcaa93` |

The two 1.1.2 hashes reconcile because `POS_ACCEPTANCE.json` and `verified.json` hash the 108,219,162-byte ZIP package, while `release-manifest.json` hashes the 108,203,376-byte installer EXE inside it. The accepted managed distribution was the ZIP; its inner EXE matched the manifest. The build 19 acceptance record is therefore not a second installer binary.

**Assessor test baseline:** use the currently deployed server release **1.0.0-rc126**, source commit and container digests in E11, plus the Windows managed installer **1.1.4 build 21**, ZIP SHA-256 `2b5cac0e896e78ef2d7f50c48e7b39cdf12cdaa7f0d29d9e0f9373c839b6c3e1`, and embedded EXE SHA-256 `e8376951ad022f55a4b57f3b139ba361469afbb83ca8ee2b43d7ec610605ae43`. The 1.1.4 package is cryptographically signed and timestamped, but the manifest says public trust is false and certificate enrollment is required. Test the managed installation in the authorized test VM with the signing certificate enrolled; independently record signature and channel behavior. Do not use 1.1.2 as the current test build. The authorized download route still needs an assessor-side authenticated download check.

E11 was gathered by read-only SSH on 11 December 2026. It confirms version identity only. It is not an independent security assessment, a current vulnerability scan, or proof of an authenticated download test. The historical packet matched all 18 source-file checksums in its verification summary. Against rc104, 15 files differ and 3 paths are absent; this comparison is historical and is not a substitute for testing rc126.
