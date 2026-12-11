<!-- TIBATRACE DOCUMENT BRANDING START -->
<p><img src="../brand/tibatrace-logo.jpeg" alt="TibaTrace logo" width="150"> &nbsp; <img src="../brand/esenai-group-logo.png" alt="Esenai Group logo" width="200"></p>

**TibaTrace · Esenai Group Ltd**<br>
Document edition: 2 November 2026. Evidence dates and recorded approval decisions remain controlling.
<!-- TIBATRACE DOCUMENT BRANDING END -->

# TibaTrace System Architecture

**Type:** As-built reference diagram  
**Document review:** 2 November 2026; last accepted server evidence 26 October 2026<br>
**Production evidence boundary:** server rc75, source `39f3e0651fc21f1e9f017db6e9bbaaf3992640bf`, accepted 26 October 2026 at Hetzner Nuremberg, Germany. Identifier remediation shipped in rc74 and MFA/checkpoint/recovery tooling in rc75. No fresh 2 November live audit is claimed.

```mermaid
flowchart LR
  subgraph Users[People and external systems]
    HQUser[Platform owner / tenant staff]
    POSUser[Cashier / pharmacist]
    External[Approved regulator, insurer, payment, or health exchange]
  end

  subgraph Clients[Client applications]
    HQ[HQ web app<br/>React + TypeScript]
    Win[Windows POS<br/>Electron + React]
    Android[Android POS<br/>React Native]
    BrowserPOS[Legacy browser POS routes]
  end

  Internet((Internet / HTTPS))
  Edge[Shared Caddy edge<br/>TLS termination / reverse proxy]
  HQStatic[HQ static web container]
  API[Django REST API<br/>Gunicorn]
  Worker[Celery worker]
  Beat[Celery beat scheduler]
  PG[(PostgreSQL<br/>system of record)]
  Redis[(TibaTrace Redis<br/>cache / broker / results)]
  Objects[(Clinical document volume<br/>tenant-keyed files + hashes)]
  CI[GitHub Actions<br/>build / scan / attest]
  Registry[GHCR immutable images]
  Ops[Release directory / secrets / backups]

  HQUser --> HQ
  POSUser --> Win
  POSUser --> Android
  POSUser --> BrowserPOS
  HQ --> Internet
  Win --> Internet
  Android --> Internet
  BrowserPOS --> Internet
  Internet --> Edge
  Edge --> HQStatic
  Edge --> API
  API --> PG
  API --> Redis
  API --> Objects
  Worker --> PG
  Worker --> Redis
  Beat --> Redis
  External -. configured, authenticated adapter only .-> API
  CI --> Registry
  Registry --> Ops
  Ops --> Edge
```

## Production deployment shape documented for Esenai

- A shared Caddy edge terminates public HTTPS and routes to TibaTrace services.
- API, worker, beat, and HQ are containerized from immutable backend/HQ images. Release records identify image digests and source revisions.
- The current documented single-host deployment uses a dedicated PostgreSQL 16 database with TLS and a TibaTrace-specific Redis service. PostgreSQL is the system of record; Redis supports cache and asynchronous work.
- Clinical attachments are stored in the `clinical-objects` Docker volume. Current source encrypts new object bytes with AES-256-GCM using a versioned keyring, but the deployment keyring and migration of legacy objects must be verified. Docker volume configuration does not prove host/volume or backup encryption; those controls remain independent.
- Secrets are injected from `/opt/tibatrace/secrets/.env.production`; the release runbook requires restrictive file permissions and keeps it outside release directories.
- CI builds and scans artifacts, publishes them to GHCR and records provenance. Production pulls by digest rather than a floating tag.

## Trust boundaries and data flow

1. A person signs in through HQ session/CSRF authentication or a native POS authentication flow. Requests reach the API through HTTPS.
2. The API resolves the authenticated actor and tenant context, applies capabilities and tenant scoping, then reads/writes PostgreSQL. Workers carry explicit tenant identity for queued work.
3. Clinical attachments are authorized, token-bound to tenant/actor, authenticated-encrypted at rest for new writes, integrity-checked, and audited on access. Legacy files require the documented encryption migration.
4. External integrations are separate trust boundaries. They require an approved endpoint, credentials held outside the database, contract/profile, sandbox validation, and explicit activation. Templates alone do not send data.

## Deployment evidence boundary

The accepted rc75 release retains the previously reviewed Germany deployment; no Kenya deployment is evidenced. This diagram does not prove physical/database at-rest encryption, approved recovery objectives, native-client version, or a live national-system integration. DHA/RX/checkout activation remains disabled in the reviewed production configuration. Identifier-key separation was accepted in rc74; separate custody and full recovery remain open.
