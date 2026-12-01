/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from './App.js';
import { WORKSPACE_PAGE_SIZE } from './api.js';
import type { HQOverview, PriceBookVersion, SessionState } from './api.js';

const tenantId = 'tenant-pricing';
const overview: HQOverview = {
  allowed_views: ['pricing'], attention_items: [], data_summary: [], metrics: [], network_items: [],
  generated_at: '2026-12-01T07:00:00Z', is_platform_overview: false, scope_description: '', scope_label: 'Tenant',
  tenant_id: tenantId, tenant_name: 'Test Pharmacy', user_name: 'Reviewer',
};
const session: SessionState = {
  authenticated: true, csrf_token: 'test-csrf',
  user: { display_name: 'Reviewer', username: 'reviewer', tenant_id: tenantId, tenant_name: overview.tenant_name, is_platform_admin: false },
};
const versions = (): PriceBookVersion[] => [2, 1].map((number) => ({
  id: `version-${number}`, price_book_code: 'DEFAULT-RETAIL', version_number: number,
  effective_from: '2026-12-01', effective_to: null, entry_count: number,
  status: 'UNDER_REVIEW', is_published: false, approved_at: null, published_at: null,
}));

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('scrollTo', vi.fn());
  window.location.hash = 'pricing';
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function mockPricing({ ownDraft = false, failEntries = false, extraEntries = 0 } = {}) {
  const records = versions();
  if (ownDraft) records[1] = { ...records[1]!, prepared_by_current_user: true };
  const decisions: Array<{ path: string; tenant: string | null }> = [];
  const stub = vi.fn(async (input: string, request?: RequestInit) => {
    const { pathname, searchParams } = new URL(input, window.location.origin);
    if (pathname === '/api/identity/session/') return Response.json(session);
    if (pathname === '/api/hq/overview/') return Response.json(overview);
    if (pathname === '/api/pricing/books/workspace/') {
      return Response.json({ can_manage: false, can_approve: true, can_publish: true, can_review_overrides: false, branches: [] });
    }
    if (pathname === '/api/pricing/books/') {
      return Response.json([{
        id: 'book-1', code: 'DEFAULT-RETAIL', name: 'Default Tenant Retail Book', currency: 'KES',
        is_active: true, scope_type: 'TENANT', price_type: 'RETAIL', priority: 100,
        live_version: records.find((version) => version.status === 'ACTIVE')?.version_number ?? null,
      }]);
    }
    if (pathname === '/api/pricing/versions/') return Response.json(records);
    if (pathname === '/api/pricing/entries/') {
      if (failEntries) {
        failEntries = false;
        return Response.json({}, { status: 503 });
      }
      const version = searchParams.get('version');
      const rows = [{
        id: version, sku_code: version === 'version-1' ? 'PST-1' : 'SYR-5',
        sku_name: version === 'version-1' ? 'Pregnancy Strip' : 'Disposable Syringes', sales_unit: 'each',
        unit_price: '50.00', minimum_quantity: '1.0000', maximum_quantity: null,
        minimum_allowed_price: null, tax_inclusive: true,
      }];
      for (let number = 1; number <= extraEntries; number += 1) {
        rows.push({ ...rows[0]!, id: `extra-${number}`, sku_code: `SKU-${number}`, sku_name: `Stock item ${number}` });
      }
      const search = searchParams.get('search')?.toLowerCase() ?? '';
      const matching = rows.filter((row) => row.sku_name.toLowerCase().includes(search) || row.sku_code.toLowerCase().includes(search));
      const start = (Number(searchParams.get('page') ?? '1') - 1) * WORKSPACE_PAGE_SIZE;
      return Response.json({ count: matching.length, results: matching.slice(start, start + WORKSPACE_PAGE_SIZE) });
    }
    if (request?.method === 'POST' && pathname.startsWith('/api/pricing/versions/')) {
      decisions.push({ path: pathname, tenant: new Headers(request.headers).get('X-Tenant-ID') });
      const [, , , , id, action] = pathname.split('/');
      const index = records.findIndex((version) => version.id === id);
      const updated = { ...records[index]!, status: action === 'approve' ? 'APPROVED' : 'ACTIVE' };
      records[index] = updated;
      return Response.json(updated);
    }
    return Response.json([]);
  });
  vi.stubGlobal('fetch', stub);
  return { decisions, stub };
}

function button(text: string, within: ParentNode = container) {
  const found = Array.from(within.querySelectorAll('button')).find((item) => item.textContent?.trim() === text);
  if (!found) throw new Error(`Missing button: ${text}`);
  return found;
}

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]:not([aria-hidden])')!;

async function closeDialog() {
  await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
}

it('keeps the reviewed version selected from approval through publication and opens the next review', async () => {
  const { decisions, stub } = mockPricing();
  await act(async () => root.render(<App />));
  expect(container.querySelector('.pricing-version-name')?.textContent).toContain('Version 1');
  expect(stub.mock.calls.some(([url]) => url.startsWith('/api/pricing/entries/'))).toBe(false);
  expect(container.textContent).not.toContain('Set retail price');
  await act(async () => button('View prices').click());
  expect(dialog().querySelector('.pricing-entry-table')?.textContent).toContain('Pregnancy Strip');
  await closeDialog();

  await act(async () => button('Approve version').click());
  const approval = document.querySelector('[role="dialog"]')!;
  expect(approval.textContent).toContain('DEFAULT-RETAIL');
  expect(approval.textContent).toContain('Version 1');
  await act(async () => button('Approve version', approval).click());
  expect(container.querySelector('.pricing-version-name')?.textContent).toContain('Version 1');
  expect(container.querySelector('.pricing-version-name')?.textContent).toContain('Ready to publish');

  await act(async () => button('Publish version').click());
  const publication = document.querySelector('[role="dialog"]')!;
  expect(publication.textContent).toContain('Version 1');
  await act(async () => button('Publish version', publication).click());
  expect(container.querySelector('.pricing-book-controls')?.textContent).toContain('Active v1');
  expect(decisions).toEqual([
    { path: '/api/pricing/versions/version-1/approve/', tenant: tenantId },
    { path: '/api/pricing/versions/version-1/publish/', tenant: tenantId },
  ]);

  await act(async () => button('Open v2 for review').click());
  expect(container.querySelector('.pricing-version-name')?.textContent).toContain('Version 2');
  await act(async () => button('View prices').click());
  expect(dialog().querySelector('.pricing-entry-table')?.textContent).toContain('Disposable Syringes');
});

it('offers a retry when prices fail to load and hides self-approval', async () => {
  mockPricing({ ownDraft: true, failEntries: true });
  await act(async () => root.render(<App />));
  await act(async () => button('View prices').click());
  expect(dialog().querySelector('[role="alert"]')?.textContent).toContain('Could not load version prices');
  await act(async () => button('Try again', dialog()).click());
  expect(dialog().querySelector('tbody')?.textContent).toContain('Disposable Syringes');
  await closeDialog();
  await act(async () => button('Versions 2').click());
  const ownVersion = Array.from(dialog().querySelectorAll<HTMLButtonElement>('.pricing-version-option'))
    .find((item) => item.textContent?.startsWith('Version 1'))!;
  await act(async () => ownVersion.click());
  expect(container.textContent).toContain('Another authorised user must approve this version.');
  expect(container.querySelector('.pricing-version-actions')?.textContent).not.toContain('Approve version');
});

it('pages prices in a modal and searches across the entire version from page one', async () => {
  const { stub } = mockPricing({ extraEntries: WORKSPACE_PAGE_SIZE + 5 });
  await act(async () => root.render(<App />));
  await act(async () => button('View prices').click());
  expect(container.querySelector('table')).toBeNull();
  expect(dialog().querySelectorAll('tbody tr')).toHaveLength(WORKSPACE_PAGE_SIZE);
  await act(async () => button('Next', dialog()).click());
  expect(dialog().querySelector('tbody')?.textContent).toContain('Stock item ' + WORKSPACE_PAGE_SIZE);
  const search = dialog().querySelector<HTMLInputElement>('input[type="search"]')!;
  const lastSku = `SKU-${WORKSPACE_PAGE_SIZE + 5}`;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, lastSku);
    search.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 240)); });
  expect(dialog().querySelectorAll('tbody tr')).toHaveLength(1);
  expect(dialog().querySelector('tbody')?.textContent).toContain(lastSku);
  expect(stub.mock.calls.at(-1)?.[0]).toContain(`page=1&page_size=${WORKSPACE_PAGE_SIZE}&search=${lastSku}`);
});
