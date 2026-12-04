/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LegacyItemSetup } from './LegacyItemSetup.js';
import type { LegacySetupPage } from './api.js';

let container: HTMLDivElement;
let root: Root;
const page: LegacySetupPage = {
  summary: { total: 686, positive_stock: 340, negative_stock: 13, details_complete: 0, excluded: 0 },
  count: 1, page: 1, pages: 1, source_date: '2026-10-09', can_edit: true, can_lock_catalogue: false,
  catalogue_lock: { is_locked: false, version: 0, item_count: 0, content_sha256: '', locked_at: null },
  results: [{ id: 'item-1', source_key: 'CODE:1', source_row: 1, legacy_code: '1', proposed_sku_code: 'TE-0001',
    source_name: 'Paracetamol 500mg', source_uom: 'pcs', source_cost: '0.47', source_price: '2.00', source_quantity: '30',
    source_product: { page: 1 }, source_stock: { page: 1 }, source_issues: [], review: {}, status: 'AWAITING_MANAGER',
    missing_details: ['Actual batches and expiry dates'], updated_at: '2026-10-11T07:00:00+03:00', saleable: false }],
};
beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it('opens the item catalogue in workbook order and keeps stock and prices in their workflow', async () => {
  const headings = ['#', 'Item No.', 'Item Description', 'Bar Code', 'Group Name', 'Preferred Vendor',
    'Supplier Name', 'Sub Category1', 'Sub Category2', 'Sub Category3', 'Brand', 'Formulation', 'Active Ingredient',
    'Controlled Products', 'Long Term Products', 'Purchase Category', 'Purchasing UoM', 'Pack Size', 'Sales UoM',
    'National Drug eTCD ID', 'PPB Registration Number'];
  const cells = ['1', '0001', 'Example tablets', '000000123456', 'Pharma', 'V-03', 'Example Vendor',
    'Group 1', 'Group 2', 'Group 3', 'Example', 'Tablet', 'Ingredient', 'No', 'Yes', 'Local', 'Box',
    '20', 'Strip', 'PH-101', 'REG-001'];
  const item = { ...page.results[0]!, catalogue_cells: cells,
    review: { counted_quantity: '7', confirmed_cost: '15', confirmed_price: '20' } };
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ...page, catalogue_headings: headings, results: [item] })));
  await act(async () => root.render(<LegacyItemSetup compact csrfToken="csrf-test" tenantId="tenant-a" />));
  await act(async () => { await vi.advanceTimersByTimeAsync(250); });
  const table = container.querySelector('table')!;
  expect(Array.from(table.querySelectorAll('th'), (cell) => cell.textContent)).toEqual(headings);
  expect(Array.from(table.querySelectorAll('td'), (cell) => cell.textContent)).toEqual(cells);
  act(() => Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Opening stock')!.click());
  await act(async () => { await vi.advanceTimersByTimeAsync(250); });
  expect(container.querySelector('table')?.getAttribute('aria-label')).toBe('Opening stock items');
  expect(container.querySelector('table')?.textContent).toContain('15 / 20');
});

it('shows a background catalogue suggestion and waits for the reviewer to save it', async () => {
  const item = { ...page.results[0]!, national_candidates: [{ code: 'ET-500', brand_name: 'Example',
    generic_name: 'Paracetamol', dosage_form: 'Tablet', strength: '500 mg', manufacturer_name: 'Example maker' }],
    review: { sales_unit: 'tablet', confirmed_cost: '0.80', confirmed_price: '2.50', counted_quantity: '50.0000',
      batches: [{ batch_number: 'B1', expiry_date: '2027-01-01', quantity: '2.5000' }] } };
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ ...page, results: [item] }), { status: 200 }))
    .mockResolvedValueOnce(new Response(JSON.stringify({ ...item, review: { master_catalogue_code: 'ET-500' } }), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  await act(async () => { root.render(<LegacyItemSetup csrfToken="csrf-test" tenantId="tenant-a" />); });
  await act(async () => { await vi.advanceTimersByTimeAsync(250); });
  const table = container.querySelector('table')!;
  expect(table.textContent).toContain('tablet');
  expect(table.textContent).toContain('Opening quantity50');
  expect(table.textContent).toContain('0.80 / 2.50');
  expect(table.textContent).not.toContain('0.47 / 2.00');
  act(() => [...container.querySelectorAll('button')].find((button) => button.textContent === 'Complete details')?.click());
  const dialog = document.body.querySelector('[role=dialog]')!;
  expect(dialog.textContent).toContain('Suggested references');
  expect(dialog.textContent).toContain('Example maker');
  expect([...dialog.querySelectorAll('input[type="number"]')].map((input) => (input as HTMLInputElement).value)).toEqual(expect.arrayContaining(['50', '2.5']));
  act(() => [...dialog.querySelectorAll('button')].find((button) => button.textContent === 'Set reference for review')?.click());
  expect(fetchMock).toHaveBeenCalledTimes(1);
  await act(async () => { dialog.querySelector('form[aria-label="Setup details"]')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
  expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body)).review.master_catalogue_code).toBe('ET-500');
});

it('filters the opening list to medicines needing a SKU and keeps stock forms out of draft preparation', async () => {
  const item = { ...page.results[0]!, status: 'DETAILS_COMPLETE', assigned_sku_code: 'PAR', missing_details: [],
    review: { item_kind: 'MEDICINE', sales_unit: 'tablet', counted_quantity: '10', confirmed_price: '2.00' } };
  const fetchMock = vi.fn(async (path: string) => {
    if (path.startsWith('/api/medicines/initial-setup/')) {
      return Response.json({ ...page, can_stage_opening_file: true, results: [item] });
    }
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fetchMock);
  const openDraft = vi.fn();
  await act(async () => root.render(<LegacyItemSetup csrfToken="csrf-test" tenantId="tenant-a" onCreateMedicineSku={openDraft} />));
  await act(async () => { await vi.advanceTimersByTimeAsync(250); });
  const filter = [...container.querySelectorAll('select')].find((select) =>
    [...select.options].some((option) => option.value === 'needs_medicine_sku'))!;
  act(() => {
    filter.value = 'needs_medicine_sku';
    filter.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await act(async () => { await vi.advanceTimersByTimeAsync(250); });
  expect(fetchMock.mock.calls[1]![0]).toContain('stock=needs_medicine_sku');
  act(() => [...container.querySelectorAll('button')].find((button) => button.textContent === 'Prepare SKU')!.click());
  await act(async () => { await vi.advanceTimersByTimeAsync(300); });
  const dialog = document.body.querySelector('[role=dialog]')!;
  expect(dialog.textContent).toContain('Reserved SKU PAR');
  expect(dialog.textContent).not.toContain('Quarantine custody');
  act(() => [...dialog.querySelectorAll('button')].find((button) => button.textContent === 'Create medicine SKU draft')!.click());
  expect(openDraft).toHaveBeenCalledWith(expect.objectContaining({ id: item.id, assigned_sku_code: 'PAR' }));
});

it('keeps imported stock separate and allows an auditable partial manager save', async () => {
  const saved = {
    ...page.results[0]!,
    status: 'IN_PROGRESS',
    missing_details: ['Reconfirm physical count today', 'Reviewed national medicine reference', 'Actual batches and expiry dates'],
    source_issues: ['Item type was not supplied; Manager classification is required.'],
  };
  const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(page), { status: 200 }))
    .mockResolvedValueOnce(new Response(JSON.stringify(saved), { status: 200 }))
    .mockResolvedValueOnce(new Response(JSON.stringify({ ...page, results: [saved] }), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  await act(async () => { root.render(<LegacyItemSetup csrfToken="csrf-test" />); });
  await act(async () => { await vi.advanceTimersByTimeAsync(250); });
  expect(container.textContent).toContain('340');
  expect(container.textContent).toContain('not saleable stock');
  const button = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Complete details');
  act(() => button?.click());
  expect(document.body.textContent).toContain('Actual opening-stock batches');
  expect(document.body.querySelectorAll('.legacy-batch').length).toBe(0);
  await act(async () => { document.body.querySelector('form[aria-label="Setup details"]')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
  const [url, options] = fetchMock.mock.calls[1] as [string, RequestInit];
  expect(url).toContain('/item-1/review/');
  expect(options.headers).toMatchObject({ 'X-CSRFToken': 'csrf-test' });
  expect(JSON.parse(String(options.body))).toEqual({ expected_updated_at: page.results[0]!.updated_at, review: {
    confirmed_price: null, confirmed_cost: null, counted_quantity: null, counted_on: null,
  } });
  expect(container.textContent).toContain('details saved');
  await act(async () => { await vi.advanceTimersByTimeAsync(250); });
  const blockers = container.querySelector('tr [aria-label="Still needed before staging"]');
  expect([...blockers!.querySelectorAll('li')].map((field) => field.textContent)).toEqual(saved.missing_details);
  expect(container.textContent).not.toContain(saved.source_issues[0]);
  expect([...container.querySelectorAll('button')].some((b) => b.textContent === 'Stage opening setup')).toBe(false);
  act(() => [...container.querySelectorAll('button')].find((b) => b.textContent === 'Complete details')?.click());
  const dialog = document.body.querySelector('[role=dialog]')!;
  expect(dialog.querySelector('section[aria-label="Still needed before staging"]')?.textContent).toContain('Reconfirm physical count today');
  expect(dialog.querySelector('details:not([open])')?.textContent).toContain(saved.source_issues[0]);
});

it('saves an editable display name separately from setup fields and shows it in the list', async () => {
  const item = page.results[0]!;
  const renamed = { ...item, display_name: 'Meloxicam 7.5 mg tablets', updated_at: '2026-11-29T09:31:00Z' };
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify(page), { status: 200 }))
    .mockResolvedValueOnce(new Response(JSON.stringify(renamed), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  await act(async () => { root.render(<LegacyItemSetup csrfToken="csrf-test" tenantId="tenant-a" />); });
  await act(async () => { await vi.advanceTimersByTimeAsync(250); });
  act(() => [...container.querySelectorAll('button')].find((button) => button.textContent === 'Complete details')?.click());
  const form = document.body.querySelector('form[aria-label="Item display name"]')!;
  const field = form.querySelector('input')!;
  expect(field.value).toBe(item.source_name);
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, renamed.display_name);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
  expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/medicines/initial-setup/item-1/display-name/');
  expect(fetchMock.mock.calls[1]?.[1]?.headers).toMatchObject({ 'X-Tenant-ID': 'tenant-a' });
  expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toEqual({
    display_name: renamed.display_name, expected_updated_at: item.updated_at,
  });
  expect(container.querySelector('tbody strong')?.textContent).toBe(renamed.display_name);
  expect(form.textContent).toContain(item.source_name);
  expect(form.textContent).toContain('Display name saved.');
});

it('does not expose edit controls to a reader', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ ...page, can_edit: false }), { status: 200 })));
  await act(async () => { root.render(<LegacyItemSetup csrfToken="csrf-test" />); });
  await act(async () => { await vi.advanceTimersByTimeAsync(250); });
  const button = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Complete details');
  expect(button?.disabled).toBe(true);
  expect(container.textContent).toContain('Read-only');
  expect([...container.querySelectorAll('button')].find((b) => b.textContent === 'Upload item list')?.disabled).toBe(true);
});

it('provides onboarding for a tenant with no imported items', async () => {
  const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ ...page,
    summary: { total: 0, positive_stock: 0, negative_stock: 0, details_complete: 0, excluded: 0 },
    count: 0, results: [], imports: [],
  }), { status: 200 })).mockResolvedValueOnce(new Response('item_code,item_name\nREF-001,Example', { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn().mockReturnValue('blob:starter') });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  await act(async () => { root.render(<LegacyItemSetup csrfToken="csrf-test" tenantId="tenant-a" />); });
  await act(async () => { await vi.advanceTimersByTimeAsync(250); });
  expect(container.textContent).toContain('No items to review yet');
  const starter = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Download starter item list');
  expect(starter?.disabled).toBe(false);
  await act(async () => starter?.click());
  expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/medicines/initial-setup/starter-item-template/?layout=item-master');
  expect(fetchMock.mock.calls[1]?.[1]?.headers).toMatchObject({ 'X-Tenant-ID': 'tenant-a' });
  expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe('tibatrace-starter-item-list.csv');
  click.mockRestore();
  const upload = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Upload item list');
  expect(upload?.disabled).toBe(false);
  act(() => upload?.click());
  expect(document.body.querySelector('[role=dialog]')?.textContent).toContain('Download universal template');
});

it('adds a single item and opens its existing setup with the pack prefilled', async () => {
  const added = {
    ...page.results[0]!, id: 'new-item', legacy_code: 'COT', proposed_sku_code: 'COT',
    source_name: 'Cotton pads', source_uom: 'piece', status: 'IN_PROGRESS',
    review: { item_kind: 'SUPPLY', sales_unit: 'piece', pack_description: 'One cotton pad' },
  };
  const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(page), { status: 200 }))
    .mockResolvedValueOnce(new Response(JSON.stringify(added), { status: 201 }))
    .mockResolvedValueOnce(new Response(JSON.stringify({ ...page, results: [added] }), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  await act(async () => { root.render(<LegacyItemSetup csrfToken="csrf-test" tenantId="tenant-a" />); });
  await act(async () => { await vi.advanceTimersByTimeAsync(250); });
  act(() => [...container.querySelectorAll('button')].find((b) => b.textContent === 'Add item')?.click());
  const dialog = document.body.querySelector('[role=dialog]')!;
  const form = dialog.querySelector('form')!;
  act(() => {
    const type = form.querySelector<HTMLSelectElement>('[name=item_kind]')!;
    type.value = 'SUPPLY';
    type.dispatchEvent(new Event('change', { bubbles: true }));
    form.querySelector<HTMLInputElement>('[name=name]')!.value = 'Cotton pads';
    form.querySelector<HTMLInputElement>('[name=sales_unit]')!.value = 'piece';
    form.querySelector<HTMLInputElement>('[name=pack_description]')!.value = 'One cotton pad';
  });
  await act(async () => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
  const [url, options] = fetchMock.mock.calls[1] as [string, RequestInit];
  expect(url).toBe('/api/medicines/initial-setup/add/');
  expect(options.headers).toMatchObject({ 'X-Tenant-ID': 'tenant-a', 'X-CSRFToken': 'csrf-test' });
  expect(JSON.parse(String(options.body))).toMatchObject({
    request_id: expect.any(String), item_kind: 'SUPPLY', name: 'Cotton pads', sales_unit: 'piece',
    pack_description: 'One cotton pad',
  });
  const setup = document.body.querySelector('[role=dialog]')!;
  expect(setup.textContent).toContain('Cotton pads');
  expect([...setup.querySelectorAll('input')].some((input) => input.value === 'One cotton pad')).toBe(true);
  expect(container.textContent).toContain('item code COT');
});

it('fills national medicine details and the new item name when both IDs match', async () => {
  const medicine = { code: 'PH100', licence_identifier: 'PPB-1', status: 'INACTIVE', brand_name: 'Example brand',
    generic_name: 'Paracetamol', strength: '500 mg', dosage_form: 'Tablet', manufacturer_name: 'Example manufacturer', route: 'Oral' };
  const fetchMock = vi.fn(async (path: string) => path.startsWith('/api/medicines/government-catalogue/')
    ? Response.json({ results: [medicine] }) : Response.json(page));
  vi.stubGlobal('fetch', fetchMock);
  await act(async () => root.render(<LegacyItemSetup csrfToken="csrf-test" tenantId="tenant-a" />));
  await act(async () => { await vi.advanceTimersByTimeAsync(250); });
  act(() => [...container.querySelectorAll('button')].find((button) => button.textContent === 'Add item')!.click());
  const form = document.body.querySelector<HTMLFormElement>('[role=dialog] form')!;
  act(() => {
    const kind = form.querySelector<HTMLSelectElement>('[name=item_kind]')!;
    kind.value = 'MEDICINE';
    kind.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const setInput = (name: string, value: string) => act(() => {
    const field = form.querySelector<HTMLInputElement>(`[name=${name}]`)!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  setInput('master_catalogue_code', ' PH100 ');
  await act(async () => { await vi.advanceTimersByTimeAsync(300); });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  setInput('ppb_registration_number', 'ppb-1');
  await act(async () => { await vi.advanceTimersByTimeAsync(300); });
  expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/medicines/government-catalogue/?exact_code=PH100');
  expect(form.textContent).toContain('Example manufacturer');
  expect(form.querySelector<HTMLInputElement>('[name=name]')?.value).toBe('Example brand 500 mg Tablet');
  expect(form.querySelector<HTMLInputElement>('[name=sales_unit]')?.value).toBe('');

  setInput('name', 'Existing pharmacy label');
  setInput('ppb_registration_number', 'PPB-2');
  expect(form.textContent).not.toContain('Example manufacturer');
  await act(async () => { await vi.advanceTimersByTimeAsync(300); });
  expect(form.textContent).toContain('The PPB registration does not match this eTCD ID.');
  expect(form.querySelector<HTMLInputElement>('[name=name]')?.value).toBe('Existing pharmacy label');
});

it('locks the item identity list with a recorded reason and disables future uploads', async () => {
  const lockedPage: LegacySetupPage = {
    ...page,
    can_lock_catalogue: true,
    catalogue_lock: { is_locked: true, version: 1, item_count: 686, content_sha256: 'a'.repeat(64), locked_at: '2026-10-12T09:00:00Z' },
  };
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ ...page, can_lock_catalogue: true }), { status: 200 }))
    .mockResolvedValueOnce(new Response(JSON.stringify(lockedPage.catalogue_lock), { status: 200 }))
    .mockResolvedValueOnce(new Response(JSON.stringify(lockedPage), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  await act(async () => { root.render(<LegacyItemSetup csrfToken="csrf-test" tenantId="tenant-a" />); });
  await act(async () => { await vi.advanceTimersByTimeAsync(250); });
  const lock = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Lock item list');
  expect(lock).toBeTruthy();
  await act(async () => { lock?.click(); });
  expect(document.body.querySelector('[role=dialog]')?.textContent).toContain('Lock tenant item list');
  const reason = document.body.querySelector<HTMLTextAreaElement>('[role=dialog] textarea')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(reason, 'Tenant item source reviewed');
    reason.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const form = document.body.querySelector<HTMLFormElement>('[role=dialog] form')!;
  await act(async () => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
  expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/medicines/initial-setup/catalogue-lock/');
  expect(String(fetchMock.mock.calls[1]?.[1]?.body)).toContain('"action":"lock"');
  expect(String(fetchMock.mock.calls[1]?.[1]?.body)).toContain('Tenant item source reviewed');
  await act(async () => { await vi.advanceTimersByTimeAsync(250); });
  expect(container.textContent).toContain('Item list locked · version 1');
  const upload = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Upload item list');
  expect(upload?.disabled).toBe(true);
});

it('does not turn blank uploaded values into confirmed zeroes', async () => {
  const item = { ...page.results[0]!, source_cost: '0', source_price: '0', source_quantity: '0',
    source_product: { format: 'TENANT_ITEM_CSV_V1', filename: 'opening-items.csv', source_row: 7,
      upload_canonical: { cost_price: null, selling_price: null, source_quantity: null, item_kind: 'SUPPLY', pack_description: 'Each' } },
    source_stock: {},
  };
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ ...page, results: [item] }), { status: 200 })));
  await act(async () => { root.render(<LegacyItemSetup csrfToken="csrf-test" tenantId="tenant-a" />); });
  await act(async () => { await vi.advanceTimersByTimeAsync(250); });
  expect(container.querySelector('table')?.textContent).toContain('— / —');
  expect(container.querySelector('table')?.textContent).toContain('Uncounted');
  act(() => [...container.querySelectorAll('button')].find((b) => b.textContent === 'Complete details')?.click());
  expect(document.body.textContent).toContain('opening-items.csv · row 7');
  expect(document.body.textContent).not.toContain('Products.pdf');
  const confirm = [...document.body.querySelectorAll('button')].find((b) => b.textContent === 'Confirm source cost and price');
  expect(confirm?.disabled).toBe(true);
});
