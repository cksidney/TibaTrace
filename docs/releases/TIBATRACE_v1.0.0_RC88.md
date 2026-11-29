# TibaTrace 1.0.0-rc88

HQ can download an opening-stock CSV, preview it against the selected branch, and stage complete item, selling price and stock rows from the same file. The template can include the tenant's existing setup item codes and names. Incomplete rows stay pending with actionable reasons. Medicines require verified batch and expiry details before opening stock can be released.

A separate authorized reviewer approves prices and releases eligible opening stock. A later import can complete pending records while released items remain available at POS. The workflow keeps existing catalogue locks, tenant boundaries and independent approval checks in place.

The production baseline is `214e9444e4063aacf735fdf4aec434f95f0b4a14`. This release adds no database migrations. Keep the prior immutable images and the pre-release backup for rollback. Existing integration and malware scanning settings carry forward.
