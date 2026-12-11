<!-- TIBATRACE DOCUMENT BRANDING START -->
<p><img src="../brand/tibatrace-logo.jpeg" alt="TibaTrace logo" width="150"> &nbsp; <img src="../brand/esenai-group-logo.png" alt="Esenai Group logo" width="200"></p>

**TibaTrace · Esenai Group Ltd**<br>
Document edition: 2 November 2026. Evidence dates and recorded approval decisions remain controlling.
<!-- TIBATRACE DOCUMENT BRANDING END -->

# Encryption Implementation Specification

**Status:** As-built source specification with production evidence gaps<br>
**Current production evidence:** accepted rc75, `39f3e0651fc21f1e9f017db6e9bbaaf3992640bf`, 26 October 2026; [deployment acceptance](../../releases/RC75_DEPLOYMENT_2026-10-26.md). Identifier key separation was accepted in rc74. The [25 October review](21_DPIA_CURRENT_REVIEW_2026-10-25.md) is the historical rc71 snapshot. See the [rollout guide](23_IDENTIFIER_KEY_REMEDIATION_AND_ROLLOUT.md) for future migrations/rotations.

## 1. Current controls

| Data/transport | Current implementation evidenced in source/docs | Limit |
|---|---|---|
| Public browser/API transport | HTTPS at Caddy; Django production settings enable redirect, HSTS, secure session/CSRF cookies and security headers | Live public HTTPS/certificate, HSTS, nosniff and frame denial observed; retest per deployment |
| PostgreSQL transport | Documented Esenai host requires PostgreSQL TLS; Django production expects secure production settings | Live TLS 1.3 observed with sslmode=require; hostname verification is not required by this setting; verify-full and trust-chain plan remain to assess |
| Patient identifiers | rc74 uses separate versioned encryption/lookup keyrings with tenant/purpose binding and explicit legacy-read compatibility; provisioning, additive migration and synthetic readback verified | Independent review, separate custody, ongoing rotation and full isolated recovery remain open |
| Passwords | Django authentication password-hashing framework | Confirm deployed hasher configuration and upgrade policy from runtime settings |
| Windows POS credentials | Windows DPAPI protection is documented for native client credential material | Device recovery/rotation and local cache scope require client-specific validation |
| Android POS credentials | Android Keystore-backed token handling is documented; release cleartext is disabled | Confirm signing/release configuration and device reset/revocation behavior |
| Clinical attachments | Source now encrypts new object bytes with AES-256-GCM using an external, versioned keyring and the tenant/object key as authenticated context; SHA-256 verifies plaintext, reads remain capability/token/tenant-bound and audited | Live keyring valid; no stored clinical documents at audit, so no legacy migration/readback/rotation population to verify. Host/database at-rest and recovery/key custody remain open |
| Backups | Encrypted rc74 pre/post DB/environment/clinical-data archives have verified inventories and active configuration readback; backup key and archives are on the same VPS | Recurring coordinated schedule, separate protected copy/key custody, retention and full restore report remain open; owner says a separate restore exercise exists |
| Secrets | Production rejects unsafe default secret; secret file is outside releases and is documented with restrictive permissions | Runtime secret manager, access audit, rotation and break-glass process require operational evidence |

## 2. Patient identifier cryptography

The deployed rc71 implementation used:

1. Normalize the identifier by trimming, upper-casing and removing whitespace.
2. Derive a Fernet key from `SHA-256(SECRET_KEY + ":patient-identifier:" + tenant_id)`, URL-safe Base64 encoded. Fernet provides authenticated encryption with AES-128-CBC and HMAC-SHA256 through the `cryptography` library.
3. Derive a separate lookup digest using HMAC-SHA256 keyed by `SECRET_KEY + ":" + tenant_id`, over `identifier_type + ":" + normalized_value`.
4. Store ciphertext, digest and last four characters; clear the plaintext field. Decryption requires a separately authorized reveal workflow and records an audit event.

Because `SECRET_KEY` is a root dependency for this scheme and other Django functions, changing it without an explicit migration can make historical identifiers undecryptable and digests unmatchable. Do not rotate it as a routine text replacement.

## 3. Key management and rotation

Clinical-object keys are configured as a JSON key-ID map in the protected deployment secret file. The active key encrypts new objects; old key IDs must remain available to decrypt existing objects and retained backups. Changing the active key ID allows new writes to use a fresh key while reads continue to use old IDs. Before production certification or key rotation, the service owner must evidence:

- protected storage and access audit for the keyring, separate from source images and database/object volumes;
- named key owner, backup and recovery route, separation of duties, rotation triggers, revocation and compromise response;
- migration dry-run and integrity-checked object re-encryption using `migrate_clinical_objects_encryption`, with rollback from a verified database/object backup;
- evidence that old key IDs are retained for all encrypted objects and backups until their approved expiry;
- tested restore of encrypted data and re-encryption after restore where required;
- explicit key ownership when a tenant leaves service and lawful deletion/return process.

Historical rc71 patient identifier keys were derived from Django `SECRET_KEY`. rc74 replaces that root dependency with separately provisioned, versioned encryption and lookup keys; historical service secrets remain explicit legacy-read material. No KMS-managed encryption is claimed.

### 26 October deployed remediation

The rc74 remediation replaces this patient-identifier root dependency with
independently provisioned versioned encryption and lookup keyrings, tenant/purpose
separation, explicit legacy compatibility and atomic tenant-scoped rotation. It
also protects direct FHIR writes and preserves external identifier namespace and
case. See [implementation and controlled rollout](23_IDENTIFIER_KEY_REMEDIATION_AND_ROLLOUT.md)
for configuration, tests and migration/rollback requirements. Production
provisioning, migration, synthetic readback and encrypted configuration recovery
are recorded in rc74 acceptance. The historical rc71 record is preserved;
host/database encryption, separate custody, full recovery and independent review
remain open.

## 4. Clinical object encryption and legacy migration

`LocalClinicalObjectStorage` encrypts newly stored files using AES-256-GCM. The authenticated context binds ciphertext to its tenant-qualified object key. SHA-256 and stored size are checked after decryption, and replacement writes use an atomic temporary file with restrictive permissions. Document downloads continue to require signed actor/tenant-bound short-lived tokens and a read capability.

The deployment environment must provide a valid active keyring; production settings and the upload path fail closed without one. The migration command performs a complete integrity-checked dry run by default, then atomically encrypts legacy plaintext objects or rotates objects to the active key when run with `--apply`. It is idempotent and does not delete objects. The audit found no stored clinical objects, so no production migration was needed or claimed. Before using it for a future population, run only after a protected database/object backup and verify dry-run/apply, readback and key/backup retention. Application encryption does not prove that production or backup volumes are themselves encrypted; verify those separately.

Production requires CLEAN only when the required-scan policy is enabled. The current required-scan flag is false and no scanner endpoint is configured, following the earlier owner deferral; deferred uploads are NOT_SCANNED. This remains an open DPIA control gap, not a clean-scan result.

## 5. Cryptographic operations and approval

- Use approved libraries and algorithms; do not design custom encryption.
- Never log plaintext identifiers, secrets, access tokens, private key material or full clinical payloads.
- Keep encryption keys and backup keys separate from encrypted data and ordinary application credentials.
- Validate TLS certificates and modern protocol/cipher policy at the edge and database boundary.
- Document every key rotation before execution, with verified backup, dual-read strategy, canary, rollback and integrity checks.

**Security owner approval:** pending<br>
**Deployment evidence:** TLS and runtime object keyring verified in restricted packet; no stored objects at audit. Host/database at-rest proof, separate key custody, rotation/recovery, scanner operation and complete restore remain pending.

## Current key custody and evidence requirements

The rc75 MFA credential table and AES-GCM keyring support were deployed. Keys,
enrollment and enforcement were not configured. MFA key custody must be accepted
before enrollment. The coordinated backup runner and synthetic key/object/database
recovery were accepted within their limited scope. Host/database storage encryption,
separate custody and a witnessed production recovery remain unproven. Keep key IDs
and custodian references in evidence; never put key bytes in this specification.

For each layer record algorithm/provider, protected data, environment, key owner,
access and rotation/recovery evidence, backup treatment, test result and reviewer.
TLS success alone does not prove client hostname verification for a database link;
verify the configured trust/name policy separately. Do not infer provider storage
encryption from ext4 or application field encryption.
