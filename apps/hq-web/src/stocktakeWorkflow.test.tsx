/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { StocktakeRegister } from './App.js';
import type { HQStocktakeSession } from './api.js';

it('keeps count entry blind and requires a recorded decision to post the reviewed version', async () => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const saved = vi.fn().mockResolvedValue(undefined);
  const session: HQStocktakeSession = {
    id: 'count-1', branch: 'branch', branch_name: 'Main branch', locations: ['store'],
    status: 'OPEN', scope: 'FULL', document_number: 'STK-001', start_time: null, end_time: null,
    created_by_username: 'counter', approved_by_username: null, created_at: '2026-11-21T10:00:00Z', updated_at: '2026-11-21T10:00:00Z',
    actions: ['COUNT', 'SUBMIT', 'CANCEL'],
    completeness: { snapshot_available: true, required_lines: 1, counted_lines: 1, missing_lines: [], unconfirmed_empty_location_ids: [], complete: true },
    counts: [{ id: 'line', location: 'store', location_name: 'Store', sku: 'sku', sku_code: 'ITEM-1', sku_name: 'Gauze',
      batch: null, batch_number: null, expected_quantity: null, counted_quantity: '4.0000', variance: null, reason: '', counter: '1', timestamp: null }],
  };
  let current = session;
  let revision = 0;
  vi.stubGlobal('fetch', vi.fn(async (path: string) => path.startsWith('/api/inventory/stocktakes/?')
    ? Response.json({ count: 1, results: [{ id: current.id, branch_name: current.branch_name, scope: current.scope, status: current.status,
      document_number: current.document_number, created_at: current.created_at, count_lines: current.counts.length }] })
    : Response.json(current)));
  const render = (value: HQStocktakeSession) => {
    current = value;
    revision += 1;
    root.render(<StocktakeRegister batches={[]} canManage csrfToken="csrf" locations={[]} onChanged={saved}
      refresh={revision} skus={[]} tenantId="tenant-a" />);
  };
  const details = () => document.querySelector('[role="dialog"]:not([aria-hidden])')!;
  const button = (label: string) => [...document.body.querySelectorAll('button')].find((item) => item.textContent === label);
  try {
    await act(async () => render(session));
    await act(async () => button('Open session')?.click());
    expect(details().querySelector('thead')?.textContent).not.toContain('Expected');
    expect([...details().querySelectorAll('tbody td')].map((cell) => cell.textContent)).toContain('4');
    expect(button('Approve and post')).toBeUndefined();
    await act(async () => button('Submit for review')?.click());
    expect(fetch).toHaveBeenCalledWith('/api/inventory/stocktakes/count-1/submit-review/', expect.anything());

    const reviewing: HQStocktakeSession = { ...session, status: 'REVIEW', actions: ['RETURN', 'CANCEL'],
      counts: [{ ...session.counts[0]!, expected_quantity: '5.0000', counted_quantity: '4.1250', variance: '-0.8750', first_count: '4.0000', recount: '4.1250' }] };
    await act(async () => render(reviewing));
    expect(details().querySelector('thead')?.textContent).toContain('Expected');
    expect([...details().querySelectorAll('tbody td')].map((cell) => cell.textContent)).toEqual(expect.arrayContaining(['5', '4.125', '-0.875', '— · first 4, recount 4.125']));
    expect(button('Record physical count')).toBeUndefined();
    expect(button('Approve and post')).toBeUndefined();
    await act(async () => render({ ...reviewing, actions: ['RETURN', 'POST'] }));
    act(() => button('Approve and post')?.click());
    const approvalDialog = details();
    expect(approvalDialog.textContent).toContain('Approve and post stocktake');
    const reason = approvalDialog.querySelector('textarea')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(reason, 'Verified missing unit');
      reason.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => approvalDialog.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(fetch).toHaveBeenLastCalledWith('/api/inventory/stocktakes/count-1/post-variances/', expect.objectContaining({
      body: JSON.stringify({ reason: 'Verified missing unit', expected_updated_at: session.updated_at }),
    }));
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
