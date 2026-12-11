// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { DhaWorkspace } from './DhaWorkspace.js';

vi.mock('./api.js', () => ({ getHQTenantContext: () => 'tenant-one' }));
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
afterEach(async () => { if (root) await act(async () => root.unmount()); container?.remove(); vi.unstubAllGlobals(); });

it('shows concrete readiness blockers and keeps activation disabled without credentials', async () => {
  const fetcher = vi.fn(async (url: string, options: RequestInit) => {
    expect((options.headers as Record<string, string>)['X-Tenant-ID']).toBe('tenant-one');
    return new Response(JSON.stringify(url.endsWith('/connections/') ? [{ id: 'connection-one', branch: 'branch-one', branch_name: 'Apex', environment: 'SANDBOX', state: 'DISABLED', configuration: {}, revision: 1, validated_revision: 0,
      readiness: { ready: false, connected: false, blockers: ['Supply client_secret_ref through the server secrets manager.'] } }] : []), { status: 200 });
  });
  vi.stubGlobal('fetch', fetcher);
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => { root.render(<DhaWorkspace csrfToken="csrf" />); });
  expect(container.textContent).toContain('Supply client_secret_ref');
  const activate = [...container.querySelectorAll('button')].find(b => b.textContent === 'Review activation evidence');
  expect(activate?.disabled).toBe(true);
  expect(container.textContent).toContain('Activation pending');
  expect(fetcher.mock.calls.some(([p]) => p.includes('/activate/'))).toBe(false);
});

it('opens sandbox evidence and shows a scanned pack returned by DHA', async () => {
  let catalogueData: Record<string, unknown> = { catalog: [{ brandName: 'Sandbox pack', scanCode: '00012345678905' }] };
  const fetcher = vi.fn(async (url: string, options: RequestInit) => {
    let data: unknown = [];
    if (url.endsWith('/connections/')) data = [{ id: 'connection-one', branch: 'branch-one', branch_name: 'UAT pharmacy',
      environment: 'SANDBOX', state: 'SANDBOX', configuration: { product_catalogue_base_url: 'https://example.invalid' },
      revision: 2, validated_revision: 2, readiness: { ready: true, connected: true, blockers: [] } }];
    if (url.endsWith('/onboarding/')) data = {
      branch: 'UAT pharmacy', environment: 'SANDBOX', revision: 2, state: 'SANDBOX',
      connectivity_validated_at: '2026-12-04T08:00:00Z', connection_blockers: [],
      product_catalogue: { available: true, setup_blocker: '' }, exchange_enabled: true,
      sandbox_uat: { permitted_on_server: true, test_mode: true, can_start: false },
      approval_references_recorded: { sandbox_uat: false }, exchange_counts: { CONFIRMED: 1 },
    };
    if (url.endsWith('/product-catalogue/')) {
      expect(JSON.parse(String(options.body))).toMatchObject({ kind: 'catalog', filters: { scan_code: '00012345678905', page: 1 } });
      data = { state: 'CONFIRMED', response: { IsSuccess: true, Data: catalogueData } };
    }
    return new Response(JSON.stringify(data), { status: 200 });
  });
  vi.stubGlobal('fetch', fetcher);
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => { root.render(<DhaWorkspace csrfToken="csrf" />); });
  const button = (name: string) => [...container.querySelectorAll('button')].find(b => b.textContent === name);
  await act(async () => { button('Onboarding & evidence')?.click(); });
  expect(container.querySelector('[role="dialog"]')?.textContent).toContain('Sandbox UAT enabled');
  expect(button('Download readiness summary')).toBeDefined();
  await act(async () => { container.querySelector<HTMLButtonElement>('button[aria-label="Close DHA onboarding & evidence"]')?.click(); });
  await act(async () => { button('Look up products')?.click(); });
  const field = container.querySelector<HTMLInputElement>('[role="dialog"] input')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, '00012345678905');
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => { button('Look up')?.click(); });
  const results = container.querySelector('[aria-label="DHA catalogue results"]');
  expect(results?.querySelector('article dl')?.textContent).toContain('Sandbox pack');
  expect(results?.querySelector('[role="status"]')?.textContent).toBe('1 result on this page');

  catalogueData = { catalog: [] };
  await act(async () => { button('Look up')?.click(); });
  expect(container.querySelector('[aria-label="DHA catalogue results"] [role="status"]')?.textContent)
    .toBe('No matching catalogue records on this page.');

  catalogueData = { unexpected: [] };
  await act(async () => { button('Look up')?.click(); });
  expect(container.querySelector('[aria-label="DHA catalogue results"] [role="alert"]')?.textContent)
    .toBe('DHA returned a catalogue format this screen could not read.');
});
