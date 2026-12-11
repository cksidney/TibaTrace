<!-- TIBATRACE DOCUMENT BRANDING START -->
<p><img src="../brand/tibatrace-logo.jpeg" alt="TibaTrace logo" width="150"> &nbsp; <img src="../brand/esenai-group-logo.png" alt="Esenai Group logo" width="200"></p>

**TibaTrace · Esenai Group Ltd**<br>
Document control: Esenai live release verification v1.0 · verified 11 December 2026 · verify again before test execution
<!-- TIBATRACE DOCUMENT BRANDING END -->

# TibaTrace Live Release Verification

**Application:** APP-2026-TNS9J5<br>
**Verification time:** 11 December 2026, EAT<br>
**Method:** Read-only SSH inspection of the configured production VPS, release symlink, running container image labels, release manifest, Windows POS receipt and installer archive. No files or services were changed.

## Current server release

The live release symlink resolves to `/opt/tibatrace/releases/tibatrace-1.0.0-rc126-6b7241cd`. The API, worker and beat containers report version `1.0.0-rc126` and source revision `6b7241cddf23531e79a6ecb712d5d71791ca3724`; HQ reports the same release and source revision. The only previous release directory retained is `tibatrace-1.0.0-rc124-33f1c02e`, kept as the rollback candidate. rc104 is historical and is not the live release.

| Running component | Image digest | Version | Source revision |
|---|---|---|---|
| API, worker and beat | `sha256:59ae77f7f9f8c90f03c2519b2435b4160b300f84e925e5aa3627a437ebc2c668` | `1.0.0-rc126` | `6b7241cddf23531e79a6ecb712d5d71791ca3724` |
| HQ web | `sha256:3d69786d3e8cbdbc05de2c7e7ba3be25e26e72d9f43435215dbd1bd2e175b048` | `1.0.0-rc126` | `6b7241cddf23531e79a6ecb712d5d71791ca3724` |

The server release manifest SHA-256 is `9633f83f03bec0568fc8444edc9c137f447ec678c61af7e0ab7c726d2a4b2057`. The direct live check verifies release identity only. It does not establish a penetration-test result, current vulnerability findings, tenant workflow correctness, or a Konza hosting cutover.

## Current Windows POS package

The VPS Windows verification receipt identifies release `68199127-cd19-520b-a48d-9465249f7a8f`, Windows POS `1.1.4` build `21`, filename `TibaTrace-POS-Managed-Install-1.1.4.zip`, 108,220,191 bytes. The archive is present at `/opt/tibatrace/incoming/TibaTrace-POS-Managed-Install-1.1.4.zip`. The receipt SHA-256 is `02bf192d724d6bd57b4d785d59f4b893c9d8a71d2e5b9a08b3da30d35655a4d5`.

| Hash layer | SHA-256 | Evidence |
|---|---|---|
| Managed distribution ZIP | `2b5cac0e896e78ef2d7f50c48e7b39cdf12cdaa7f0d29d9e0f9373c839b6c3e1` | Recomputed on the VPS; agrees with its POS verification receipt |
| Installer EXE inside ZIP | `e8376951ad022f55a4b57f3b139ba361469afbb83ca8ee2b43d7ec610605ae43` | Recomputed from ZIP contents; agrees with `release-manifest.json` |
| Signing certificate | `4c60fdc90f8bf35c2fd698ae0962adbbc015659a7cb294595195faa992affe02` | Manifest identifies Esenai Group Ltd; package is signed and timestamped |

The release manifest says the signature is cryptographic and timestamped, but public trust is false and certificate enrollment is required. The assessor should test this exact managed package in an authorized clean Windows test VM after the package certificate is enrolled, independently verify the Windows signature, and record the authenticated download route and observed trust prompts. The artifact hash verification on the VPS is not an end-to-end authenticated download test.

## Reconciliation of the two POS 1.1.2 hashes

The historical POS 1.1.2 build 19 records describe two different files in the same distribution:

| File | Size | SHA-256 | Record |
|---|---:|---|---|
| Outer `TibaTrace-POS-Managed-Install-1.1.2.zip` | 108,219,162 bytes | `991c0e46cba4b69083d36965270eb474d5099631231edc1250d8a9fe5dde620e` | `POS_ACCEPTANCE.json` and `verified.json` |
| Inner `TibaTrace-POS-Setup-1.1.2.exe` | 108,203,376 bytes | `f728481f83708c204d7bd755368c98d07aa59509e62043b8ee9b7c4afcbcaa93` | `release-manifest.json` |

The accepted package checksum is for the ZIP. The release manifest checksum is for the executable inside that ZIP. Both are consistent; neither indicates a second 1.1.2 build. POS 1.1.2 is superseded. The assessor’s current Windows target is 1.1.4 build 21 above, not either 1.1.2 file.

## Assessor scope boundary

Use server rc126 and Windows POS 1.1.4 build 21 as the candidate current test baseline only after Esenai authorizes the exact targets and selects a non-production assessment environment with the same image and client hashes. Do not test production without separate written authorization. The rc104 CI, SBOM, scan and recovery evidence elsewhere in this pack remains historical and must not be reported as current rc126 validation. The independent assessor supplies actual methods, findings, severity, remediation/retest outcomes, limitations and signatures.
