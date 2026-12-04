/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { HQOverview } from './api.js';
import { RegulatoryWorkspace } from './RegulatoryWorkspace.js';

const overview: HQOverview = {
  allowed_views: ['overview', 'regulatory'], is_platform_owner: false,
  attention_items: [], data_summary: [], metrics: [], network_items: [],
  generated_at: '2026-10-14T10:00:00Z', is_platform_overview: false,
  scope_description: 'Tenant workspace', scope_label: 'Tenant', tenant_id: 'tenant-a',
  tenant_name: 'Tenant A', user_name: 'Tenant manager',
};
let container: HTMLDivElement;
let root: Root;
let requests: string[];

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  requests = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    requests.push(String(url));
    return new Response(JSON.stringify([]), { status: 200 });
  }));
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it('keeps tenant response but hides global regulator tabs/actions and never fetches the owner register', async () => {
  await act(async () => root.render(<RegulatoryWorkspace csrfToken="synthetic-csrf" overview={overview} />));
  expect(container.querySelectorAll('.gov-queue')).toHaveLength(2);
  expect(container.querySelector('#regulatory-tenant')?.textContent).toContain('Tenant response');
  expect(container.textContent).not.toContain('Ingest alert');
  expect(requests).toEqual(['/api/nif/recalls/impacts/']);
});

it('retains global regulator tools for an explicit owner inside a selected tenant', async () => {
  await act(async () => root.render(<RegulatoryWorkspace csrfToken="synthetic-csrf" overview={{ ...overview, is_platform_owner: true }} />));
  expect(container.querySelectorAll('.gov-queue')).toHaveLength(3);
  expect(container.textContent).toContain('Ingest alert');
  expect(requests).toContain('/api/nif/platform/recalls/');
});

it('removes an open owner-only intake dialog when fresh grants revoke ownership', async () => {
  await act(async () => root.render(<RegulatoryWorkspace csrfToken="synthetic-csrf" overview={{ ...overview, is_platform_owner: true }} />));
  act(() => container.querySelector<HTMLButtonElement>('.regulatory-header-actions .primary-button')!.click());
  expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();
  await act(async () => root.render(<RegulatoryWorkspace csrfToken="synthetic-csrf" overview={overview} />));
  expect(document.body.querySelector('[role="dialog"]')).toBeNull();
  expect(container.querySelectorAll('.gov-queue')).toHaveLength(2);
  expect(container.querySelector('#regulatory-alerts')).toBeNull();
});

it('records verified no impact in tenant scope and shows the evidence after refresh', async () => {
  let state = 'PENDING';
  const posts: Record<string, unknown>[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, request?: RequestInit) => {
    if (url.endsWith('/not-affected/')) {
      expect(new Headers(request?.headers).get('X-Tenant-ID')).toBe('tenant-a');
      posts.push(JSON.parse(String(request?.body)));
      state = 'NOT_AFFECTED';
      return Response.json({ state });
    }
    return Response.json([{ id: 'case-1', alert_reference: 'PPB-001', alert_title: 'Test notice', state, tenant: 'tenant-a', tenant_name: 'Tenant A',
      alert_severity: 'HIGH', quarantined_stock_count: 0, affected_batches: [], actions: [], notes: state === 'NOT_AFFECTED' ? 'Evidence: TRACE-1' : '', can_manage: true }]);
  }));
  await act(async () => root.render(<RegulatoryWorkspace csrfToken="test" overview={overview} />));
  const modal = () => document.querySelector<HTMLElement>('[role="dialog"]:not([aria-hidden])')!;
  const click = async (label: string) => act(async () => [...modal().querySelectorAll('button')].find((item) => item.textContent?.trim() === label)?.click());
  await act(async () => { container.querySelector<HTMLButtonElement>('#regulatory-tenant')!.click(); });
  await click('Test notice');
  await click('Mark not affected');
  const dialog = modal();
  dialog.querySelector<HTMLInputElement>('[name="evidence_reference"]')!.value = 'TRACE-1';
  dialog.querySelector<HTMLTextAreaElement>('[name="notes"]')!.value = 'Inventory and prior dispensing checked.';
  dialog.querySelector<HTMLInputElement>('[name="checked_prior_dispensing"]')!.checked = true;
  await click('Save assessment');
  expect(posts).toEqual([{ evidence_reference: 'TRACE-1', notes: 'Inventory and prior dispensing checked.', checked_prior_dispensing: true }]);
  expect(modal().textContent).toContain('Evidence: TRACE-1');
  expect(modal().textContent).not.toContain('Mark not affected');
});
