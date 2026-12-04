/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import { ExecutiveDashboard } from './ExecutiveDashboard.js';

it('opens a scoped, searchable metric and records an acknowledgement once', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const requests: { path: string; method: string; tenant: string | null }[] = [];
  let acknowledged = false;
  vi.stubGlobal('fetch', vi.fn(async (path: string, input?: RequestInit) => {
    const resource = path.split('?')[0] ?? '';
    requests.push({ path, method: input?.method ?? 'GET', tenant: new Headers(input?.headers).get('X-Tenant-ID') });
    const fields = { group: 'Regulatory', basis: 'Live queue basis', source: 'Source register', day_only: false, priority: true };
    if (resource === '/api/hq/executive/') return Response.json({
      tenant_id: '', tenant_name: 'All non-demo tenants', date: '2026-12-04', today: '2026-12-04',
      time_zone: 'Africa/Nairobi', generated_at: '2026-12-04T09:00:00Z', metrics: [
        { ...fields, key: 'platform_notifs', title: 'Operational notifications', count: acknowledged ? 0 : 1, href: '', action: 'Review' },
        { ...fields, key: 'recalls', title: 'Active recall notices', count: 1, href: '#regulatory/alerts', action: 'Open regulator notices' },
      ],
    });
    if (input?.method === 'POST') {
      acknowledged = true;
      return Response.json({ id: 'notice-1', acknowledged_at: '2026-12-04T09:05:00Z' });
    }
    return Response.json({ count: acknowledged ? 0 : 1, results: acknowledged ? [] : [{
      id: 'notice-1', tenant_id: 'tenant-a', tenant_name: 'Pharmacy A', reference: 'Notice title', message: 'Official response outstanding',
      date: '2026-12-04T09:00:00Z', context: 'RECALL', status: 'HIGH',
    }] });
  }));
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const onNavigate = vi.fn(async () => undefined);
  const active = () => document.querySelector<HTMLElement>('[role=dialog]:not([inert])');
  const press = async (text: string, where: ParentNode = document) => {
    const button = Array.from(where.querySelectorAll('button')).find((item) => item.textContent?.trim() === text);
    expect(button).toBeDefined();
    await act(async () => button?.click());
  };
  try {
    await act(async () => root.render(<ExecutiveDashboard csrfToken="test" tenantId="" onNavigate={onNavigate} />));
    expect(container.textContent).toContain('All non-demo tenants');
    await act(async () => container.querySelector<HTMLButtonElement>('#executive-metric-platform_notifs')?.click());
    expect(active()?.textContent).toContain('Source register');
    await press('Review', active()!);
    expect(active()?.textContent).toContain('Official response outstanding');
    await press('Acknowledge', active()!);
    expect(requests.filter((entry) => entry.method === 'POST')).toEqual([{
      path: '/api/hq/executive/notifications/notice-1/acknowledge/', method: 'POST', tenant: 'tenant-a',
    }]);
    expect(container.textContent).toContain('Acknowledgement recorded');
    expect(active()?.textContent).toContain('No records');
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
