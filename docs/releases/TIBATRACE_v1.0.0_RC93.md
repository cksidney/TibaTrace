# TibaTrace server 1.0.0-rc93

- Add a single-item HQ intake with tenant-scoped short codes, verified pack review and a direct path to staging.
- Carry the verified prior-day opening count forward after a branch stock check, preserving its observation date and audit evidence.
- Reuse reserved opening SKU codes for merchant stock and for medicine drafts tied to an exact pack.
- Guard the opening-file round trip against unreconciled lot totals and retain independent release.
- Improve HQ tenant user editing and account recovery controls.

The release uses the existing database schema and POS clients.
