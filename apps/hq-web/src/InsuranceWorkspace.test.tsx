/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { InsuranceWorkspace } from './InsuranceWorkspace.js';
import { WORKSPACE_PAGE_SIZE } from './api.js';
import type { ClaimIntakeSupply, InsuranceClaim } from './api.js';

const tenantId = 'sample-pharmacy';
const claim: InsuranceClaim = {
  id: 'claim-1', claim_number: 'CLM-01', insurer_code: 'TEST', membership_number: '****1234', currency: 'KES',
  submission_state: 'TRANSPORT_ACCEPTED', adjudication_state: 'APPROVED', payment_state: 'PARTIALLY_PAID', reconciliation_state: 'UNRECONCILED',
  claimed_gross_amount: '180.30', approved_amount: '150.30', patient_copay_amount: '30.00', insurer_payable_amount: '150.30',
  paid_amount: '150.20', outstanding_amount: '0.10', is_receivable: true,
};
const supply: ClaimIntakeSupply = { id: 'supply-1', supply_number: 'S-1', dispensing_number: 'DSP-1', supplied_at: '2026-12-03T08:00:00Z', status: 'COMPLETE', blocked_reason: '',
  lines: [{ sku_id: 'item-1', sku_code: 'SKU-01', display_name: 'Example medicine', quantity: '1', unit: 'box' }],
  coverage_options: [{ id: 'cover-1', insurer_code: 'TEST', insurer_name: 'Example insurer', scheme_name: 'Example scheme', membership_number: '****1234' }],
};

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  window.history.replaceState(null, '', '#insurance');
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); vi.unstubAllGlobals(); });
const render = () => act(async () => root.render(<InsuranceWorkspace tenantId={tenantId} tenantName="Sample Pharmacy" csrfToken="csrf-test" />));
const modal = () => document.querySelector<HTMLElement>('[role="dialog"]:not([aria-hidden])')!;
const button = (text: string, parent: ParentNode = modal()) => [...parent.querySelectorAll('button')].find((item) => item.textContent?.trim() === text)!;
const click = (element: HTMLElement) => act(async () => element.click());
const escape = () => act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
function enter(field: HTMLInputElement, value: string) {
  return act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
function choose(field: HTMLSelectElement, value: string) {
  return act(async () => { field.value = value; field.dispatchEvent(new Event('change', { bubbles: true })); });
}

it('shows exact receivables per currency and allows other queues to open when one fails', async () => {
  let failed = false;
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.endsWith('/approved-unpaid/')) return Response.json([claim, { ...claim, id: 'claim-2', currency: 'KES', outstanding_amount: '0.20' }, { ...claim, id: 'claim-3', currency: 'USD', outstanding_amount: '50.15' }]);
    if (url.endsWith('/needs-attention/') && !failed) { failed = true; return Response.json({}, { status: 503 }); }
    if (url.endsWith('/awaiting-decision/') || url.endsWith('/needs-attention/')) return Response.json([claim]);
    return Response.json([]);
  }));
  await render();
  expect(container.querySelector('.insurance-receivable')?.textContent).toContain('KES 0.30');
  expect(container.querySelector('.insurance-receivable')?.textContent).toContain('USD 50.15');
  await click(document.getElementById('insurance-awaiting')!);
  expect(modal().textContent).toContain('CLM-01');
  await escape();
  await click(document.getElementById('insurance-attention')!);
  expect(modal().querySelector('[role="alert"]')?.textContent).toContain('Could not load');
  await click(button('Try again'));
  expect(modal().textContent).toContain('CLM-01');
});

it('filters the complete register in tenant scope, paginates, and opens separate claim states in a detail dialog', async () => {
  const requests: string[] = [];
  const claims = Array.from({ length: WORKSPACE_PAGE_SIZE + 2 }, (_, index) => ({ ...claim, id: `claim-${index}`, claim_number: index === WORKSPACE_PAGE_SIZE + 1 ? 'TARGET-12' : `CLAIM-${index}` }));
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith('/api/insurance/claims/?') || url === '/api/insurance/claims/') {
      expect(new Headers(init?.headers).get('X-Tenant-ID')).toBe(tenantId);
      requests.push(url);
      return Response.json(claims);
    }
    return Response.json([]);
  }));
  await render();
  expect(requests).toHaveLength(0);
  await click(document.getElementById('insurance-register')!);
  await choose(modal().querySelector('select')!, 'TRANSPORT_ACCEPTED');
  expect(requests.at(-1)).toContain('submission_state=TRANSPORT_ACCEPTED');
  expect(modal().querySelectorAll('tbody tr')).toHaveLength(WORKSPACE_PAGE_SIZE);
  await click(button('Next'));
  const target = button('TARGET-12'); target.focus();
  await click(target);
  expect(modal().textContent).toContain('Reconciliation');
  expect(modal().textContent).toContain('Unreconciled');
  expect(modal().textContent).toContain('KES 150.20');
  await escape();
  expect(document.activeElement).toBe(target);
  await enter(modal().querySelector('input[type="search"]')!, 'target-12');
  expect(modal().querySelectorAll('tbody tr')).toHaveLength(1);
});

it('makes the operator choose a supplied episode and keeps tariff values on a refused draft', async () => {
  const posts: Record<string, unknown>[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/intake-supplies/')) return Response.json([supply, { ...supply, id: 'blocked', supply_number: 'S-2', coverage_options: [], blocked_reason: 'Confirm item mappings' }]);
    if (url.endsWith('/from-supply/')) {
      expect(new Headers(init?.headers).get('X-Tenant-ID')).toBe(tenantId);
      posts.push(JSON.parse(String(init?.body)));
      return posts.length === 1 ? Response.json({ detail: 'Check the pricing basis.' }, { status: 400 }) : Response.json({ ...claim, claim_number: 'CLM-S-1' });
    }
    return Response.json([]);
  }));
  await render();
  await click(button('Create draft claim', container));
  expect(button('Create draft claim').disabled).toBe(true);
  expect(modal().textContent).toContain('Confirm item mappings');
  await choose(modal().querySelector('select')!, supply.id);
  const price = modal().querySelector<HTMLInputElement>('input[type="number"]')!;
  await enter(price, '25.50');
  await enter(modal().querySelector('input[maxlength="160"]')!, 'Tariff A');
  await click(button('Create draft claim'));
  expect(modal().querySelector('[role="alert"]')?.textContent).toContain('Check the pricing basis.');
  expect(price.value).toBe('25.50');
  await click(button('Create draft claim'));
  expect(posts.at(-1)).toEqual({ supply_id: 'supply-1', coverage_id: 'cover-1', claim_number: 'CLM-S-1', pricing_reference: 'Tariff A', unit_prices: { 'item-1': '25.50' } });
  expect(container.textContent).toContain('Draft CLM-S-1 created');
});

it('requires an explicit patient and submits the sandbox coverage setup in one tenant-scoped request', async () => {
  let payload: Record<string, unknown> | undefined;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/setup-options/')) return Response.json({
      insurers: [{ id: 'insurer-1', name: 'Sample Sandbox' }],
      patients: [{ id: 'patient-1', full_name: 'Sample Patient', patient_number: 'P-1' }],
      skus: [{ id: 'sku-1', sku_code: 'SKU-1', display_name: 'Sample item', unit: 'box' }],
    });
    if (url.endsWith('/setup-coverage/')) {
      expect(new Headers(init?.headers).get('X-Tenant-ID')).toBe(tenantId);
      payload = JSON.parse(String(init?.body));
      return Response.json({ id: 'cover-1' });
    }
    return Response.json([]);
  }));
  await render();
  await click(button('Set up member coverage', container));
  const select = [...modal().querySelectorAll('select')];
  expect(select[0]?.value).toBe('insurer-1');
  expect(select[1]?.value).toBe('');
  expect(button('Save member coverage').disabled).toBe(true);
  const fields = new Map([...modal().querySelectorAll('.business-field')].map((label) => [label.querySelector('span')?.textContent, label.querySelector<HTMLInputElement>('input')]));
  for (const [label, value] of Object.entries({ 'Membership number': 'MEM-1', 'Principal member name': 'Sample Member',
    'Scheme code': 'SCH', 'Scheme name': 'Scheme', 'Plan code': 'PLAN', 'Plan name': 'Plan', 'Coverage starts': '2026-12-04',
    'Coverage ends': '2027-12-03', 'Annual benefit limit (KES)': '400.00', 'Insurer item code': 'ITEM-1', 'Insurer item name': 'Mapped item' })) {
    await enter(fields.get(label)!, value);
  }
  await choose(select[1]!, 'patient-1');
  await choose(select[3]!, 'sku-1');
  await click(button('Save member coverage'));
  expect(payload).toMatchObject({ insurer_id: 'insurer-1', patient_id: 'patient-1', membership_number: 'MEM-1', annual_limit: '400.00',
    item_mappings: [{ sku_id: 'sku-1', insurer_item_code: 'ITEM-1', insurer_item_name: 'Mapped item' }] });
  expect(container.textContent).toContain('Member coverage and insurer item codes saved.');
});
