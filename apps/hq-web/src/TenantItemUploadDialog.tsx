import { useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { IntakeModal } from './IntakeModal.js';
import { downloadOpeningStocktakeTemplate, downloadTenantItemCatalogue, importTenantItemList } from './api.js';
import type { TenantItemImportResult } from './api.js';
import { parseCsvForImport } from './bulkCsv.js';
import type { CsvImportRow } from './bulkCsv.js';

export const ITEM_UPLOAD_COLUMNS = [
  'item_code', 'item_name', 'sales_unit', 'item_kind', 'pack_description',
  'cost_price', 'selling_price', 'tax_category', 'barcode', 'master_catalogue_code', 'source_quantity',
  'source_group', 'preferred_vendor_code', 'supplier_name', 'category_level_1', 'category_level_2',
  'category_level_3', 'brand', 'formulation', 'active_ingredient', 'controlled_product',
  'long_term_product', 'purchase_category', 'purchase_unit', 'pack_size', 'ppb_registration_number',
] as const;
type ItemColumn = typeof ITEM_UPLOAD_COLUMNS[number];

const REQUIRED_COLUMNS: readonly ItemColumn[] = ['item_code', 'item_name'];
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 20000;
const PRESERVE_SOURCE = '';
const HEADER_ALIASES: Readonly<Record<ItemColumn, readonly string[]>> = {
  item_code: ['item code', 'item no', 'item number', 'stock code', 'sku', 'product code', 'code'],
  item_name: ['item name', 'item description', 'description', 'product name', 'product description'],
  sales_unit: ['sales uom', 'sales unit', 'selling unit', 'unit of sale', 'uom'],
  item_kind: ['item kind', 'item type', 'product type'],
  pack_description: ['pack description', 'packaging description'],
  cost_price: ['cost price', 'unit cost', 'purchase price'],
  selling_price: ['selling price', 'retail price', 'unit price'],
  tax_category: ['tax category', 'tax treatment'],
  barcode: ['bar code', 'barcode', 'gtin', 'ean'],
  master_catalogue_code: ['national drug eTCD ID', 'eTCD ID', 'master catalogue code', 'national catalogue code', 'catalogue code'],
  ppb_registration_number: ['PPB registration number', 'PPB no', 'PPB registration'],
  source_quantity: ['source quantity', 'old quantity', 'historical quantity', 'balance'],
  source_group: ['group name', 'item group', 'group'],
  preferred_vendor_code: ['preferred vendor', 'preferred vendor code', 'vendor code'],
  supplier_name: ['supplier name', 'supplier'],
  category_level_1: ['sub category1', 'sub category 1', 'subcategory 1', 'category level 1'],
  category_level_2: ['sub category2', 'sub category 2', 'subcategory 2', 'category level 2'],
  category_level_3: ['sub category3', 'sub category 3', 'subcategory 3', 'category level 3'],
  brand: ['brand', 'brand name'],
  formulation: ['formulation', 'dose form'],
  active_ingredient: ['active ingredient', 'active ingredients', 'ingredient'],
  controlled_product: ['controlled product', 'controlled products', 'controlled medicine'],
  long_term_product: ['long term product', 'long term products'],
  purchase_category: ['purchase category', 'purchasing category'],
  purchase_unit: ['purchasing uom', 'purchase uom', 'purchase unit', 'purchasing unit'],
  pack_size: ['pack size', 'units per pack'],
};

function headerKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function detectedColumn(header: string): ItemColumn | typeof PRESERVE_SOURCE {
  const key = headerKey(header);
  return ITEM_UPLOAD_COLUMNS.find((column) =>
    headerKey(column) === key || HEADER_ALIASES[column].some((alias) => headerKey(alias) === key),
  ) ?? PRESERVE_SOURCE;
}

function columnLabel(column: ItemColumn): string {
  if (column === 'master_catalogue_code') return 'National Drug eTCD ID';
  if (column === 'ppb_registration_number') return 'PPB Registration Number';
  return column.replaceAll('_', ' ');
}

function today(): string {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function TenantItemUploadDialog({ csrfToken, tenantId, onClose, onImported }: {
  readonly csrfToken: string;
  readonly tenantId: string;
  readonly onClose: () => void;
  readonly onImported: (result: TenantItemImportResult) => void;
}) {
  const [sourceDate, setSourceDate] = useState(today());
  const [filename, setFilename] = useState('');
  const [sourceRows, setSourceRows] = useState<readonly CsvImportRow[]>([]);
  const [sourceHeaders, setSourceHeaders] = useState<readonly string[]>([]);
  const [columnMapping, setColumnMapping] = useState<Readonly<Record<string, ItemColumn | typeof PRESERVE_SOURCE>>>({});
  const [error, setError] = useState('');
  const [result, setResult] = useState<TenantItemImportResult | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState<'read' | 'preview' | 'save' | 'download' | null>(null);
  const inFlight = useRef(false);
  const readVersion = useRef(0);

  const mappingIssue = useMemo(() => {
    const destinations = Object.values(columnMapping).filter((value): value is ItemColumn => Boolean(value));
    const duplicate = destinations.find((destination, index) => destinations.indexOf(destination) !== index);
    if (duplicate) return `Map only one source column to ${columnLabel(duplicate)}.`;
    const missing = REQUIRED_COLUMNS.filter((column) => !destinations.includes(column));
    return missing.length ? `Map source columns to the required fields: ${missing.map(columnLabel).join(', ')}.` : '';
  }, [columnMapping]);

  const rows = useMemo(() => sourceRows.map((row) => {
    const values: Record<string, unknown> = {};
    const preserved: Record<string, string> = {};
    for (const header of sourceHeaders) {
      const value = row.values[header] ?? '';
      const destination = columnMapping[header] ?? PRESERVE_SOURCE;
      if (destination) values[destination] = value;
      else if (value) preserved[header] = value;
    }
    values._source_row = row.line;
    values._source_columns = preserved;
    return values;
  }), [sourceHeaders, sourceRows, columnMapping]);

  const selectFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    const version = ++readVersion.current;
    setSourceRows([]); setSourceHeaders([]); setColumnMapping({}); setResult(null); setSaved(false); setError('');
    setFilename(file?.name ?? '');
    if (!file) { setBusy(null); return; }
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setError('Save the item list as CSV UTF-8 (.csv) in Excel or your current system, then choose that file.');
      setBusy(null);
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError('The file is larger than 5 MB. Reduce or split it before uploading.');
      setBusy(null);
      return;
    }
    setBusy('read');
    try {
      const parsed = parseCsvForImport(await file.text(), []);
      if (version !== readVersion.current) return;
      if (parsed.error) { setError(parsed.error); return; }
      if (parsed.rows.length > MAX_ROWS) { setError(`Upload at most ${MAX_ROWS.toLocaleString()} item rows per file.`); return; }
      const headers = Object.keys(parsed.rows[0]?.values ?? {});
      setSourceRows(parsed.rows);
      setSourceHeaders(headers);
      setColumnMapping(Object.fromEntries(headers.map((header) => [header, detectedColumn(header)])));
    } catch {
      if (version === readVersion.current) setError('The file could not be read. Save it as CSV UTF-8 and try again.');
    } finally {
      if (version === readVersion.current) setBusy(null);
    }
  };

  const runImport = async (dryRun: boolean) => {
    if (!rows.length || !sourceDate || mappingIssue || inFlight.current || (!dryRun && !result?.valid)) return;
    inFlight.current = true;
    setBusy(dryRun ? 'preview' : 'save'); setError('');
    try {
      const imported = await importTenantItemList(
        rows, sourceDate, filename, dryRun, csrfToken, tenantId, columnMapping,
      );
      setResult(imported);
      if (!dryRun && imported.valid && !imported.errors.length && imported.import_id) {
        setSaved(true);
        onImported(imported);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The import outcome could not be confirmed. Preview the same file again before retrying.');
      setResult(null);
    } finally { inFlight.current = false; setBusy(null); }
  };

  const downloadSheet = async () => {
    if (!result?.import_id || inFlight.current) return;
    inFlight.current = true; setBusy('download'); setError('');
    try { await downloadOpeningStocktakeTemplate(tenantId, result.import_id); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'The stock-take sheet could not be downloaded.'); }
    finally { inFlight.current = false; setBusy(null); }
  };

  const downloadTemplate = async () => {
    setBusy('download'); setError('');
    try { await downloadTenantItemCatalogue(tenantId, 'blank'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'The item template could not be downloaded.'); }
    finally { setBusy(null); }
  };

  const issues = result?.errors ?? [];
  const warnings = result?.warnings ?? [];
  const hasMappedRequired = Boolean(rows[0]?.item_code && rows[0]?.item_name);
  return <IntakeModal title="Upload tenant item list" busy={busy !== null} onClose={onClose}>
    <p className="panel-note">Use the universal fields or map your source headings. Imports enter the setup queue; they do not activate catalogue items, prices or stock.</p>
    {!saved ? <>
      <div className="bulk-import-template">
        <div><strong>1. Prepare your item list</strong><p>Enter Item No. and Item Description for each row. Confirm Sales UoM before stocktake or activation.</p></div>
        <button className="secondary-button" type="button" disabled={busy !== null} onClick={() => void downloadTemplate()}>
          {busy === 'download' ? 'Preparing template…' : 'Download universal template'}
        </button>
      </div>
      <details className="item-upload-help"><summary>Column guidance</summary>
        <p>Save Excel sheets as CSV UTF-8. Keep item codes and barcodes as text to preserve leading zeros. Use one row per item with a unique code. Unmapped columns are retained as source evidence for review.</p>
        <p>Enter the National Drug eTCD ID and PPB Registration Number when available. Imported identifiers are reviewed before activation.</p>
        <p>Record current quantities, batches and expiry on the separate physical stocktake sheet.</p>
      </details>
      <fieldset className="item-upload-fields" disabled={busy !== null}>
        <label className="business-field"><span>Date of source data</span><input type="date" required max={today()} value={sourceDate} onChange={(event) => { setSourceDate(event.target.value); setResult(null); }} /></label>
        <label className="business-field"><span>2. Choose item CSV</span><input type="file" accept=".csv,text/csv" onChange={(event) => void selectFile(event)} />
          <small>{filename ? `${filename} · ${sourceRows.length.toLocaleString()} item rows read` : 'CSV UTF-8 · up to 5 MB and 20,000 items per file'}</small></label>
      </fieldset>
      {sourceHeaders.length ? <section className="item-upload-mapping" aria-label="Map source columns">
        <div><strong>3. Map source columns</strong><p>We matched familiar headings automatically. Keep unrelated fields as source evidence.</p></div>
        <div className="item-upload-mapping-list">{sourceHeaders.map((header) => <label key={header}>
          <span>{header}</span><select value={columnMapping[header] ?? PRESERVE_SOURCE} onChange={(event) => {
            setColumnMapping((current) => ({ ...current, [header]: event.target.value as ItemColumn | typeof PRESERVE_SOURCE }));
            setResult(null);
          }}>
            <option value={PRESERVE_SOURCE}>Keep as source evidence</option>
            {ITEM_UPLOAD_COLUMNS.map((column) => <option key={column} value={column}>{columnLabel(column)}</option>)}
          </select>
        </label>)}</div>
        {mappingIssue ? <p role="alert" className="business-dialog-error">{mappingIssue}</p> : null}
      </section> : null}
      {sourceRows.length ? <div className="table-scroll item-upload-preview"><table><caption>First 3 of {sourceRows.length.toLocaleString()} items after mapping</caption><thead><tr><th>Item code</th><th>Name</th><th>Sales unit</th></tr></thead><tbody>{rows.slice(0, 3).map((row, index) => <tr key={sourceRows[index]?.line}>
        <td><code>{String(row.item_code ?? '')}</code></td><td>{String(row.item_name ?? '')}</td><td>{String(row.sales_unit ?? '')}</td>
      </tr>)}</tbody></table>{hasMappedRequired ? null : <small>Map the item code and item name columns to preview this list.</small>}</div> : null}
    </> : null}
    {error ? <p className="business-dialog-error" role="alert">{error}</p> : null}
    {result ? <div className={`bulk-import-result${issues.length ? ' has-errors' : warnings.length ? ' has-warnings' : ''}`} role="status">
      <strong>{saved ? 'Item list imported' : issues.length ? 'Correct the listed rows' : 'Validation complete'}</strong>
      <p>{issues.length ? `${result.received} rows checked; ${issues.length} issues need correction. Nothing was imported.`
        : saved ? `${result.created} items added to setup. ${result.existing} already imported items retained their existing review details.`
          : result.existing ? `${result.existing} items are already imported. Confirm to use the existing item list and download its stock-take sheet.`
            : `${result.ready_to_stage} items are ready for the setup queue.`}</p>
      {issues.length ? <ul className="item-upload-errors">{issues.slice(0, 20).map((issue, index) => <li key={`${issue.row}-${issue.field}-${index}`}><b>{issue.row ? `Row ${issue.row}` : 'File'} · {issue.field}</b>: {issue.message}{issue.value ? <code>{issue.value}</code> : null}</li>)}</ul> : null}
      {issues.length > 20 ? <small>Showing the first 20 issues. Correct the file and preview again.</small> : null}
      {warnings.length ? <><p>{warnings.length.toLocaleString()} source warnings need review before affected items can be stocked or activated.</p>
        <ul className="item-upload-warnings">{warnings.slice(0, 20).map((warning, index) => <li key={`${warning.row}-${warning.field}-${index}`}><b>Row {warning.row} · {warning.field}</b>: {warning.message}{warning.value ? <code>{warning.value}</code> : null}</li>)}</ul>
        {warnings.length > 20 ? <small>Showing the first 20 warnings. All warnings remain attached to source evidence.</small> : null}</> : null}
      {saved ? <p>Next, count each item in its sales unit. For medicines, record each actual batch and expiry on a separate row. Enter zero for items with no physical stock. Keep the item IDs with the sheet, then complete details for review.</p> : null}
    </div> : null}
    <footer className="item-upload-actions"><button className="secondary-button" type="button" disabled={busy !== null} onClick={onClose}>{saved ? 'Done' : 'Cancel'}</button>
      {saved ? <button className="primary-button" type="button" disabled={busy !== null} onClick={() => void downloadSheet()}>{busy === 'download' ? 'Preparing sheet…' : 'Download stock-take sheet'}</button> : <>
        <button className="secondary-button" type="button" disabled={!rows.length || !sourceDate || !!mappingIssue || busy !== null} onClick={() => void runImport(true)}>{busy === 'preview' ? 'Validating…' : 'Preview import'}</button>
        <button className="primary-button" type="button" disabled={!result?.valid || issues.length > 0 || busy !== null} onClick={() => void runImport(false)}>{busy === 'save' ? 'Importing…' : 'Import validated items'}</button>
      </>}
    </footer>
  </IntakeModal>;
}
