# Initial catalogue and stock setup

## One-file opening stock

For a branch with verified stock evidence, use **Medicine catalogue → Upload
items & prepare stock take → Upload opening stock**. Download the blank template
for new items or **Download with pending items** to reuse existing codes and saved
manager details. The template uses CSV UTF-8 and a maximum of 5,000 item or batch
rows per upload. Choose the branch and quarantine location once in HQ.

- Use one row per supply or service and one row per actual medicine batch. Repeat
  the same item code for all batches of an item. The counted quantity is the
  quantity in the selling unit for that row. Enter an explicit zero only for a
  verified zero. Record dates as YYYY-MM-DD. Leave unknown values blank.
- Confirm the item type, selling unit and pack, acquisition cost and selling price
  per selling unit, tax category, whether the price includes tax, and ambient or
  cold-chain storage. For a medicine, provide the exact national reference and
  the active governed SKU for that selling pack. Use an actual barcode where
  supplied. Keep the version column unchanged on a prefilled file.
- Preview, verify the evidence and apply. Ready items create a draft price and
  place their physical stock in quarantine. Missing details stay in the setup
  queue. Use **Download exceptions CSV** for items that need follow-up. Correct
  the listed source errors before resubmitting those rows.
- Independently approve and publish the price version in **Pricing**. In
  **Release opening stock**, a different authorized reviewer selects the same
  quarantine location and the saleable destination, previews the eligible lots,
  confirms the inspection and releases them together. Each completed group can
  trade while later items remain in setup.

## Separate item list and count sheet

Legacy exports are imported into a separate source-review queue. They do not
create clinical medicines, commercial SKUs, published prices, available stock,
or fabricated barcodes. This also supports non-medicine merchandise and services
without misclassifying them as clinical products.

In HQ, select the tenant and open **Medicine catalogue → Upload items & prepare
stock take**. All imported items are shown, with positive source balances first;
search by name or legacy code, or filter positive / negative balances. Select
**Complete details** to review an item.

## Tenant CSV upload and opening stock take

1. Choose **Upload item list → Download universal template**, or export the
   existing system's sheet as CSV UTF-8. Keep codes and barcodes as text so
   leading zeros survive Excel.
2. Fill `item_code` and `item_name` for every row. Provide `sales_unit` when
   known; missing units are imported with a review warning and must be confirmed
   before stocktaking or catalogue activation. The template
   also supports classification, packaging, price/tax candidates, barcode,
   national catalogue code, historical balance, supplier, category levels,
   brand, formulation, active ingredient, controlled-product flag, purchasing
   unit, and pack size. Unmapped columns are retained as source evidence.
   Use one row per item, with a unique item code. Omit unverified values.
3. Choose the source-data date and CSV. Map source headings to the canonical
   fields; familiar headings are mapped automatically. Preview the result before
   import. Up to 20,000 items and 5 MB are accepted per file. Correct every row
   error; a file with errors writes nothing. Import stages the complete source
   file. A source group is evidence only; it does not automatically classify an
   item as medicine, supply, or service.
4. Choose **Download stock-take sheet** in the confirmation, or choose an item
   source and download it later from the setup panel. The sheet includes every
   eligible item from that source across all pages and ignores table searches.
   Completed and excluded setup items are omitted. Leave item IDs with the sheet.
5. Count physical stock in each item's sales unit. Enter an explicit zero for an
   observed zero balance. For medicines, duplicate the item row for each actual
   batch and enter its batch number, expiry date and quantity. Record the count
   date and notes. Historical balances and prices are omitted for blind counting.
6. Use **Complete details** to enter and review the verified quantities and batch
   details from the worksheet. This release downloads the worksheet; it does not
   bulk-upload completed counts. Existing governed staging, independent release,
   and price publication remain the steps that prepare items for trading.

`item_kind` accepts `MEDICINE`, `SUPPLY`, or `SERVICE`. `tax_category` accepts
`STANDARD`, `ZERO_RATED`, or `EXEMPT`. Prices are per sales unit and accept up to
four decimal places. Source quantities may be negative because they preserve
the old system's evidence; actual counted quantities must be non-negative.
Blank monetary and quantity cells remain distinguishable from reported zero.
Uploaded fields are review candidates and are not marked as confirmed.

Repeating the same canonical file and date returns its existing import and
preserves all manager work, even if the filename or row order changed. A
different upload that reuses an existing item code is rejected for review,
rather than creating a second item. Imports and downloads require the tenant's
`inventory.manage` capability. Neither creates saleable products or posts stock.

### Lock the tenant item list

A user with `catalogue.manage` can lock the current tenant item identity list
with a reason. The lock records a version, row count and SHA-256 snapshot, then
blocks new source imports and source discards. Manager detail review, physical
counts, price approval, and governed activation can continue. Unlocking requires
the same authority and a recorded reason; every lock change is audited. Locking
does not make items saleable or change prices or stock.

An inventory manager can save partial work and return later. Confirm the sales
unit, pack description, price, tax treatment, today's physical count, and item
type. For medicines, confirm the exact national reference and enter each actual
batch, expiry date and quantity. No barcode is required for initial setup.

The original product and stock values remain unchanged, including negative
balances and zero prices. Proposed `TE-…` codes are internal references, not
GTINs. Blank legacy codes receive stable source-row references instead of being
merged by name. Every manager save records the actor and before/after values in
a domain event. Stale edits are rejected with HTTP 409 rather than overwriting
another manager's work. Cross-tenant reads and saves are scoped explicitly.

**Details complete** means ready for catalogue review, not ready to trade.
Governed clinical/manufactured product and package provisioning, branch
assortment, independent price approval/publication, and opening-stock ledger
posting remain separate steps. Expired medicine batches and unreconciled batch
quantities cannot be marked complete. No missing manufacturer, authorization,
composition, batch or expiry is inferred from a similar name.

## Operator-assisted PDF / JSON import

Extract PDF tables, join by exact legacy code (or a unique normalized name for
missing codes), preserve raw rows and PDF page numbers, and reconcile all totals
against the source footer. Include source file SHA-256 digests in provenance.

Run `import_legacy_item_setup SOURCE.json --tenant-slug SLUG --actor-email EMAIL`
for validation only. Add `--apply` after validation. Tenant slug and exact tenant
name must match the source manifest. The import is atomic. Repeating the same
import code and provenance does not duplicate rows or overwrite manager work.

Access to manager saves uses the existing `inventory.manage` capability; this
does not grant catalogue publication or price approval authority. Source records
have no generic create/update/delete API. Both new tables are additive so the
previous application remains compatible for application rollback.

### Re-upload the completed physical count

Use **HQ → Catalogue → Upload items & prepare stock take → Upload completed count sheet**. Keep `item_id` and `expected_updated_at` unchanged, record explicit quantities (including zero) and today's `counted_on`. For medicine stock, duplicate a row for each distinct actual batch and expiry; the batch quantities are summed for that item. Preview validation first, then save. An invalid or stale row rejects the whole upload. Counts update only manager evidence; units, price, medicine mapping, price approval and independent quality release still follow.

Supplies can now be staged from confirmed manager details as nondispensable supply SKUs, without clinical medicine records. Non-expiring supplies receive an explicitly labelled internal custody lot. Services create no physical stock. Select the matching item type and exact sales unit; confirm product, unit, tax and storage before staging. A supplied acquisition cost is approved as part of independent opening-stock release; an omitted cost stays unvalued.
