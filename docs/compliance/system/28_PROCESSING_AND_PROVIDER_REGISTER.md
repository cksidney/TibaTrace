<!-- TIBATRACE DOCUMENT BRANDING START -->
<p><img src="../brand/tibatrace-logo.jpeg" alt="TibaTrace logo" width="150"> &nbsp; <img src="../brand/esenai-group-logo.png" alt="Esenai Group logo" width="200"></p>

**TibaTrace · Esenai Group Ltd**<br>
Document edition: 2 November 2026. Evidence dates and recorded approval decisions remain controlling.
<!-- TIBATRACE DOCUMENT BRANDING END -->

# TibaTrace Processing and Provider Register

**Prepared:** 2 November 2026<br>
**Operator:** Esenai Group Ltd<br>
**Accountable approval owner:** Sidney Chepkwony<br>
**Privacy contact:** srobia@esenai.co.ke<br>
**Evidence baseline:** server 1.0.0-rc75, source `39f3e0651fc21f1e9f017db6e9bbaaf3992640bf`, accepted 26 October 2026. This document review does not establish a fresh live inspection on 2 November.<br>

**Status:** Known facts and proposed instruction records prepared for privacy and contract review.

## Processing inventory

| Purpose | Data and role | Authority and recipient decision |
|---|---|---|
| Pharmacy care and clinical dispensing | Patient/practitioner identity, clinical screening, prescriptions, supply and attachments; tenant normally controller, Esenai processor under instructions | Controller supplies health-data condition and lawful basis, notice and care/professional authority; disclose only to authorized staff/approved care recipient |
| Stock procurement recalls and safety | Catalogue, suppliers, batches, movements and recall decisions; role follows tenant/business purpose | Record controller instructions and applicable pharmacy/safety authority; no automatic regulator disclosure |
| Sales payments and tax records | Sale/refund ledgers and necessary references; roles follow service/merchant contract | Record transaction/accounting authority; no card secrets or integration credentials in records; integrated checkout disabled in baseline |
| Platform accounts workforce and support | Named users, devices, role/session data and minimum support evidence; Esenai role requires activity-specific analysis | Verify contract/employment/security basis and notice; restrict support purpose/time/tenant and record approval |
| Security audit and incident response | Minimal event/actor/reference, access decisions and incident evidence | Document necessity, applicable legal obligation or assessed lawful basis; restrict recipients and evidence access |
| External health reporting and exchange | Intended identifiers, codes, reporting/claim payloads and delivery journals | Disabled; require tenant authority, recipient agreement, legal basis/condition, profile and conformance before disclosure |

Do not infer a universal lawful basis from this register. Before activation,
record the exact controller instruction, basis/health-data condition, necessity,
fields, subjects including children, recipient, country, retention and notice.
Sidney owns completion; privacy/legal and the relevant controller verify the record.

## Providers locations and contracts

| Provider or route | Evidence and data boundary | Required contract or location evidence |
|---|---|---|
| Hetzner hosted VPS | Nuremberg Germany in last reviewed deployment; application database, clinical objects and inspected release backups on VPS | Verify contracting entity, order/region, DPA, support access/countries, subprocessors and security/storage encryption evidence |
| GitHub Actions and GHCR | Source/build, image publication and synthetic release evidence in pipeline; no production health payload is established by reviewed release material | Verify contracted entities, processing/support regions, retention and access; prohibit uploading live patient data/secrets to CI artifacts |
| Domain TLS edge and administration | HTTPS/reverse proxy documented; DNS/support contracts not inventoried completely | Record registrant/service entities, admin/support access and logging countries |
| Separate backup and key custody | Not yet accepted; existing copies/key material on VPS do not provide separate failure-domain recovery | Select location/provider/custodians, DPA, encryption, retention/immutability, access and recovery tests |
| Kenya host or serving copy | No accepted Kenya deployment evidence | Procurement, architecture, provider/country and tested migration/acceptance or documented legal applicability decision |
| DHA HIE registries terminology EMR and RX | Per-tenant adapters/configuration supported; no active connection in accepted evidence | Authority, official profile/mapping, recipient/country, sandbox acceptance and secure credentials before activation |
| Daraja cards VSCU and other checkout | Per-tenant readiness; credentials/provider and activation acceptance outstanding | Merchant/provider contract, authoritative settlement/tax profile, country/retention and tests; no automatic enablement |

## Proposed contract requirements

Each processor/subprocessor agreement should identify purpose, duration, data and
subjects, controller instructions, confidentiality, technical controls, authorized
support, subprocessors/locations, rights assistance, incident notice, audit evidence,
return/deletion and lawful-transfer safeguards. Record the signed agreement reference,
effective/review date and owner. This register is not an executed DPA.

## New recipient or purpose review

Before adding a provider, compare the actual payload and access to this inventory,
review necessity, health-data authority, localization/transfer, retention, security
and contract, and update the notice/DPIA as applicable. Obtain owner/controller
approval and recipient validation before activation. Review the inventory quarterly
under the proposed cadence and after a provider, country, purpose or support change.
