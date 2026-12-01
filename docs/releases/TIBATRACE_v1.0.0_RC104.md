# TibaTrace 1.0.0-rc104

Items & opening stock shows the saved selling unit, counted quantity, cost, selling price and national code. Select Recently updated to find changes across the item list. These are the details saved during opening-stock setup. POS picks up the governed SKU, effective price and independently released stock.

An audited confirmation on a count date explicitly approved for a tenant can be used after midnight. HQ and stock staging still check the observation fingerprint, original date and branch stock movements. By default, tenant confirmations of yesterday's count still apply on the day they are made.

This release requires no database migration.
