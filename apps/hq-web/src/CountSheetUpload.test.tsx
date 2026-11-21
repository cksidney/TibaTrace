/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CountSheetUpload } from './CountSheetUpload.js';
import { inventoryCommand } from './api.js';
vi.mock('./api.js', () => ({ inventoryCommand: vi.fn() }));
let container: HTMLDivElement; let root: Root;
const saved = vi.fn();
beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.clearAllMocks(); container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  act(() => root.render(<CountSheetUpload opening path="/api/medicines/initial-setup/stocktake-upload/" csrfToken="csrf" tenantId="tenant-a" onClose={vi.fn()} onSaved={saved} />));
});
afterEach(() => { act(() => root.unmount()); container.remove(); });
const button = (text: string) => [...document.body.querySelectorAll('button')].find((item) => item.textContent === text)!;
async function choose(csv: string) {
  const file = new File([csv], 'count.csv', { type: 'text/csv' }); Object.defineProperty(file, 'text', { value: () => Promise.resolve(csv) });
  const input = document.body.querySelector<HTMLInputElement>('input[type=file]')!; Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
}
it('requires preview of exact tenant counts and invalidates it after selecting another sheet', async () => {
  vi.mocked(inventoryCommand).mockResolvedValue({ items: 1 });
  expect(button('Save validated counts').disabled).toBe(true);
  await choose('item_id,expected_updated_at,counted_quantity,counted_on\nitem-1,timestamp,0,2026-10-18\n');
  await act(async () => button('Validate counts').click());
  expect(inventoryCommand).toHaveBeenLastCalledWith('/api/medicines/initial-setup/stocktake-upload/', { rows: [{ item_id: 'item-1', expected_updated_at: 'timestamp', counted_quantity: '0', counted_on: '2026-10-18', _source_row: '2' }], dry_run: true }, 'csrf', 'tenant-a');
  expect(button('Save validated counts').disabled).toBe(false);
  await choose('item_id,expected_updated_at,counted_quantity,counted_on\nitem-2,timestamp,2,2026-10-18\n');
  expect(button('Save validated counts').disabled).toBe(true);
  await act(async () => button('Validate counts').click());
  await act(async () => button('Save validated counts').click());
  expect(saved).toHaveBeenCalledOnce();
});

it('previews completed rows from a large opening sheet while preserving its printed row numbers', async () => {
  vi.mocked(inventoryCommand).mockResolvedValue({ items: 1 });
  const blank = Array.from({ length: 13161 }, (_, id) => `item-${id},timestamp,,\n`).join('');
  await choose(`item_id,expected_updated_at,counted_quantity,counted_on\n${blank}counted,timestamp,0,2026-10-18\n`);
  await act(async () => button('Validate counts').click());
  expect(inventoryCommand).toHaveBeenCalledWith('/api/medicines/initial-setup/stocktake-upload/', {
    rows: [{ item_id: 'counted', expected_updated_at: 'timestamp', counted_quantity: '0', counted_on: '2026-10-18', _source_row: '13163' }], dry_run: true,
  }, 'csrf', 'tenant-a');
});
it('keeps the sheet open with server validation errors and prevents apply', async () => {
  vi.mocked(inventoryCommand).mockRejectedValue(new Error('Row 2: manager evidence changed. Download a new sheet.'));
  await choose('item_id,expected_updated_at,counted_quantity,counted_on\nitem-1,old,3,2026-10-18\n');
  await act(async () => button('Validate counts').click());
  expect(document.body.textContent).toContain('manager evidence changed');
  expect(button('Save validated counts').disabled).toBe(true); expect(saved).not.toHaveBeenCalled();
});

it('requires the physical observation time for a recurring count and revalidates after it changes', async () => {
  const path = '/api/inventory/stocktakes/session-one/upload-counts/';
  act(() => root.render(<CountSheetUpload path={path} csrfToken="csrf" tenantId="tenant-a" onClose={vi.fn()} onSaved={saved} />));
  vi.mocked(inventoryCommand).mockResolvedValue({ new_counts: 1 });
  await choose('session_id,location_id,sku_id,batch_id,counted_quantity\nsession-one,store,sku,,0\n');
  expect(button('Validate counts').disabled).toBe(true);
  const input = document.body.querySelector<HTMLInputElement>('input[type=datetime-local]')!;
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  const firstTime = '2026-10-18T10:15';
  act(() => {
    setValue.call(input, firstTime);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => button('Validate counts').click());
  expect(inventoryCommand).toHaveBeenCalledWith(path, {
    rows: [{ session_id: 'session-one', location_id: 'store', sku_id: 'sku', batch_id: '', counted_quantity: '0', _source_row: '2' }],
    observed_at: new Date(firstTime).toISOString(), dry_run: true,
  }, 'csrf', 'tenant-a');
  expect(button('Save validated counts').disabled).toBe(false);
  act(() => {
    setValue.call(input, '2026-10-18T10:30');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(button('Save validated counts').disabled).toBe(true);
});
