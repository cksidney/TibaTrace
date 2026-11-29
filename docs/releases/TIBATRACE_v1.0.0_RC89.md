# TibaTrace 1.0.0-rc89

Inventory managers can save a display name on a pending imported catalogue item in HQ. The display name is searchable and appears in opening stock and count worksheets. A name change is audited and preserves the original source, item code, and stock review. Clearing the name restores the imported label. Medicines continue to use their separately governed selling SKU for POS.

The production baseline is `7c70583fa5ae2f130cf17052f554f7ddf97f658c`. This release adds no migrations. Retain the rc88 images and pre-release backup for rollback. Existing integration and malware scanning settings carry forward.
