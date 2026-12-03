/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TenantItemUploadDialog } from './TenantItemUploadDialog.js';
import { downloadOpeningStocktakeTemplate, importTenantItemList } from './api.js';
import type { TenantItemImportResult } from './api.js';

vi.mock('./api.js', () => ({ importTenantItemList: vi.fn(), downloadOpeningStocktakeTemplate: vi.fn() }));

let container: HTMLDivElement;
let root: Root;
const imported = vi.fn();
const preview: TenantItemImportResult = {
  dry_run: true, received: 1, valid: true, errors: [], ready_to_stage: 1,
  created: 0, existing: 0, import_id: null, import_code: 'CSV-abc',
};

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.clearAllMocks();
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  act(() => root.render(<TenantItemUploadDialog tenantId="tenant-a" csrfToken="csrf" onClose={vi.fn()} onImported={imported} />));
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

function button(label: string): HTMLButtonElement {
  const found = [...container.querySelectorAll('button')].find((element) => element.textContent === label);
  if (!found) throw new Error(`Missing button: ${label}`);
  return found;
}

async function choose(csv: string, filename = 'items.csv') {
  const file = new File([csv], filename, { type: 'text/csv' });
  Object.defineProperty(file, 'text', { value: () => Promise.resolve(csv) });
  const input = container.querySelector<HTMLInputElement>('input[type=file]')!;
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
}

it('previews the exact tenant file before importing and downloading its populated count sheet', async () => {
  vi.mocked(importTenantItemList).mockResolvedValueOnce(preview).mockResolvedValueOnce({
    ...preview, dry_run: false, created: 1, import_id: 'import-1',
  });
  vi.mocked(downloadOpeningStocktakeTemplate).mockResolvedValue();
  expect(button('Import validated items').disabled).toBe(true);
  await choose('item_code,item_name,sales_unit,selling_price\n0001,Gauze,piece,\n');
  expect(container.textContent).toContain('0001');
  expect(button('Import validated items').disabled).toBe(true);
  await act(async () => { button('Preview import').click(); });
  expect(importTenantItemList).toHaveBeenLastCalledWith(
    [{ item_code: '0001', item_name: 'Gauze', sales_unit: 'piece', selling_price: '', _source_row: 2, _source_columns: {} }],
    expect.any(String), 'items.csv', true, 'csrf', 'tenant-a',
    { item_code: 'item_code', item_name: 'item_name', sales_unit: 'sales_unit', selling_price: 'selling_price' },
  );
  expect(button('Import validated items').disabled).toBe(false);
  await act(async () => { button('Import validated items').click(); });
  expect(imported).toHaveBeenCalledWith(expect.objectContaining({ import_id: 'import-1', created: 1 }));
  expect(container.textContent).toContain('Item list imported');
  await act(async () => { button('Download stock-take sheet').click(); });
  expect(downloadOpeningStocktakeTemplate).toHaveBeenCalledWith('tenant-a', 'import-1');
});

it('keeps the apply button disabled for row errors and invalidates a preview when metadata changes', async () => {
  vi.mocked(importTenantItemList).mockResolvedValueOnce({ ...preview, valid: false,
    errors: [{ row: 2, field: 'item_code', value: 'ITEM-1', message: 'Already exists in this tenant.' }],
  }).mockResolvedValueOnce(preview);
  await choose('item_code,item_name,sales_unit\nITEM-1,Gauze,piece\n');
  await act(async () => { button('Preview import').click(); });
  expect(container.textContent).toContain('Already exists in this tenant.');
  expect(button('Import validated items').disabled).toBe(true);
  await act(async () => { button('Preview import').click(); });
  expect(button('Import validated items').disabled).toBe(false);
  const date = container.querySelector<HTMLInputElement>('input[type=date]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(date, '2026-10-01');
    date.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(button('Import validated items').disabled).toBe(true);
  expect(imported).not.toHaveBeenCalled();
});

it('preserves unfamiliar source columns and invalidates preview when a replacement file is selected', async () => {
  vi.mocked(importTenantItemList).mockResolvedValue(preview);
  await choose('item_code,item_name,sales_unit\nITEM-1,Gauze,piece\n');
  await act(async () => { button('Preview import').click(); });
  expect(button('Import validated items').disabled).toBe(false);
  await choose('item_code,item_name,sales_unit,unexpected\nITEM-1,Gauze,piece,discard me\n');
  expect(container.textContent).toContain('unexpected');
  expect(container.textContent).toContain('Keep as source evidence');
  expect(button('Import validated items').disabled).toBe(true);
  await act(async () => { button('Preview import').click(); });
  expect(importTenantItemList).toHaveBeenLastCalledWith(
    [{ item_code: 'ITEM-1', item_name: 'Gauze', sales_unit: 'piece', _source_row: 2, _source_columns: { unexpected: 'discard me' } }],
    expect.any(String), 'items.csv', true, 'csrf', 'tenant-a',
    { item_code: 'item_code', item_name: 'item_name', sales_unit: 'sales_unit', unexpected: '' },
  );
});

it('maps Item Master headings and both regulatory IDs while preserving the workbook number', async () => {
  vi.mocked(importTenantItemList).mockResolvedValue(preview);
  await choose('#,Item No.,Item Description,Sales UoM,Bar Code,Group Name,National Drug eTCD ID,PPB Registration Number\n1,0001,Gauze,piece,00001234,NON-PHARMA,PH-100,00120\n');
  expect(container.textContent).toContain('0001');
  await act(async () => { button('Preview import').click(); });
  expect(importTenantItemList).toHaveBeenLastCalledWith(
    [{ item_code: '0001', item_name: 'Gauze', sales_unit: 'piece', barcode: '00001234', source_group: 'NON-PHARMA',
       master_catalogue_code: 'PH-100', ppb_registration_number: '00120', _source_row: 2, _source_columns: { '#': '1' } }],
    expect.any(String), 'items.csv', true, 'csrf', 'tenant-a',
    { '#': '', 'item no.': 'item_code', 'item description': 'item_name', 'sales uom': 'sales_unit', 'bar code': 'barcode',
      'group name': 'source_group', 'national drug etcd id': 'master_catalogue_code', 'ppb registration number': 'ppb_registration_number' },
  );
});

it('allows incomplete source units into setup only and shows server review warnings', async () => {
  vi.mocked(importTenantItemList).mockResolvedValue({
    ...preview,
    warnings: [{ row: 12, field: 'sales_unit', value: '', message: 'Sales unit is missing; confirm it before stocktaking or catalogue activation.' }],
  });
  await choose('Item No.,Item Description\nITEM-1,Gauze\n');
  await act(async () => { button('Preview import').click(); });
  expect(container.textContent).toContain('Sales unit is missing');
  expect(container.textContent).toContain('source warnings need review');
  expect(button('Import validated items').disabled).toBe(false);
});

it('keeps an idempotent retry usable without re-creating records', async () => {
  vi.mocked(importTenantItemList).mockResolvedValue({ ...preview, import_id: 'prior-import', existing: 1 });
  await choose('item_code,item_name,sales_unit\nITEM-1,Gauze,piece\n');
  await act(async () => { button('Preview import').click(); });
  expect(container.textContent).toContain('already imported');
  await act(async () => { button('Import validated items').click(); });
  expect(imported).toHaveBeenCalledWith(expect.objectContaining({ created: 0, existing: 1, import_id: 'prior-import' }));
});
