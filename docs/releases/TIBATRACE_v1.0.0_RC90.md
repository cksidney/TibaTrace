# TibaTrace server 1.0.0-rc90

- Tenants can download the shared starter item list in the verified opening-stock upload format. It prepopulates item identities and source unit information for the products the tenant selects.
- Saving a medicine review or applying an opening-stock file links the row to a national reference when an exact eTCD code is selected or a PPB registration number identifies one product. Ambiguous or conflicting records remain pending for review.
- Opening files report missing governed SKU, storage or tax-inclusive price confirmation as pending. Existing price approval, stock quarantine and independent release controls continue to apply.
- This release has no database migrations. Rollback restores the prior server image digests and preserves audited tenant changes.
