/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CashControlWorkspace } from './CashControlWorkspace.js';
import { WORKSPACE_PAGE_SIZE } from './api.js';
import type { CashMovementItem, ShiftReportSummary } from './api.js';

const tenantId = 'tenant-cash';
const recordedAt = '2026-12-03T08:00:00Z';
const pending: CashMovementItem = {
  id: 'movement-5', register_session_id: 'shift-1', register_code: 'REG-01', kind: 'SAFE_DROP',
  amount: '1200.00', signed_amount: '-1200.00', affects_expected_cash: true, currency: 'KES',
  reason_code: 'END_OF_SHIFT', description: 'Sealed in safe', reference: 'SAFE-42', created_by_username: 'Cashier',
  created_at: recordedAt, approved_at: null, approved_by_username: '',
};
const report: ShiftReportSummary = {
  id: 'report-1', report_number: 'Z-001', report_type: 'Z', register_code: 'REG-01', business_date: '2026-12-03',
  generated_at: recordedAt, generated_by_username: 'Cashier', closure_type: 'FORCED', closure_reason: 'Shift handover',
  reprint_count: 0, cash_exception_review: null, snapshot: {},
};

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  window.history.replaceState(null, '', '#cash');
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); vi.unstubAllGlobals(); });

const modal = () => document.querySelector<HTMLElement>('[role="dialog"]:not([aria-hidden])')!;
const render = () => act(async () => root.render(<CashControlWorkspace tenantName="Example Pharmacy" tenantId={tenantId} csrfToken="csrf-test" installers={null} />));
const click = (button: HTMLElement) => act(async () => button.click());
const named = (name: string) => [...modal().querySelectorAll('button')].find((button) => button.textContent?.trim() === name)!;
const escape = () => act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
function enter(selector: string, value: string) {
  const field = modal().querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
  const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  return act(async () => {
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

it('opens a deep link into a paginated, searchable list and restores focus when closed', async () => {
  window.history.replaceState(null, '', '#cash/tills');
  const registers = Array.from({ length: WORKSPACE_PAGE_SIZE + 2 }, (_, index) => ({
    id: `till-${index}`, code: `TILL-${index}`, name: index === WORKSPACE_PAGE_SIZE + 1 ? 'North counter' : `Till ${index}`,
    device_id: '', state: 'AVAILABLE', expected_float: '0.00', currency: 'KES', last_synchronised_at: null,
  }));
  vi.stubGlobal('fetch', vi.fn(async (url: string) => Response.json(url.endsWith('/registers/') ? registers : [])));
  await render();
  expect(modal().querySelector('tbody')?.rows.length).toBe(WORKSPACE_PAGE_SIZE);
  await click(named('Next'));
  expect(modal().querySelector('table')?.textContent).toContain('North counter');
  await enter('[type="search"]', 'north');
  expect(modal().querySelector('tbody')?.rows.length).toBe(1);
  await escape();
  expect(window.location.hash).toBe('#cash');
  expect(document.activeElement?.id).toBe('cash-tills');
});

it('preserves the movement approval after refusal and posts in the selected tenant', async () => {
  let movement = pending;
  const posts: Array<string | null> = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, request?: RequestInit) => {
    if (url.endsWith('/approve/')) {
      posts.push(new Headers(request?.headers).get('X-Tenant-ID'));
      if (posts.length === 1) return Response.json({ detail: 'A different authorised operator is required.' }, { status: 403 });
      movement = { ...movement, approved_at: recordedAt, approved_by_username: 'Reviewer' };
      return Response.json(movement);
    }
    return Response.json(url.endsWith('/cash-movements/') ? [movement] : []);
  }));
  await render();
  await click(document.getElementById('cash-movements')!);
  const list = modal();
  await click(named('Review approval'));
  expect(list.hasAttribute('inert')).toBe(true);
  expect(modal().textContent).toContain('SAFE-42');
  await click(named('Approve movement'));
  expect(modal().querySelector('[role="alert"]')?.textContent).toContain('A different authorised operator');
  await click(named('Approve movement'));
  expect(modal()).toBe(list);
  expect(list.textContent).toContain('approved by Reviewer');
  expect(list.textContent).toContain('No cash movements await approval');
  expect(posts).toEqual([tenantId, tenantId]);
});

it('updates both exception lists after investigation and shows the resolution record', async () => {
  let current: ShiftReportSummary = report;
  const writes: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, request?: RequestInit) => {
    if (request?.method === 'POST') {
      expect(new Headers(request.headers).get('X-Tenant-ID')).toBe(tenantId);
      writes.push(url);
      const note = JSON.parse(String(request.body)).note as string;
      const review = current.cash_exception_review
        ? { ...current.cash_exception_review, status: 'RESOLVED' as const, resolution_note: note, resolved_by_username: 'Manager', resolved_at: recordedAt }
        : { id: 'case-1', status: 'UNDER_REVIEW' as const, report_number: report.report_number, opened_by_username: 'Reviewer', opened_at: recordedAt,
          opening_note: note, resolved_by_username: '', resolved_at: null, resolution_note: '' };
      current = { ...current, cash_exception_review: review };
      return Response.json(review);
    }
    return Response.json(url.endsWith('/variances/') || url.endsWith('/forced-closures/') ? [current] : []);
  }));
  await render();
  await click(document.getElementById('cash-forced')!);
  await click(named('Review report'));
  expect(modal().textContent).toContain('Shift handover');
  await enter('textarea', 'Check the deposit record.');
  await click(named('Start investigation'));
  await escape();
  await click(document.getElementById('cash-variances')!);
  await click(named('Review report'));
  expect(modal().textContent).toContain('Check the deposit record.');
  await enter('textarea', 'Confirmed against the deposit slip.');
  await click(named('Resolve investigation'));
  await click(named('View resolution'));
  expect(modal().textContent).toContain('Confirmed against the deposit slip.');
  expect(modal().textContent).toContain('Manager');
  expect(writes).toEqual(['/api/pos/shift/reports/report-1/start-cash-review/', '/api/pos/shift/reports/report-1/resolve-cash-review/']);
});
