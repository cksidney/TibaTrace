/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ClinicalWorkspace } from './ClinicalWorkspace.js';
import type { HQOverview } from './api.js';

const overview: HQOverview = { allowed_views: ['clinical'], attention_items: [], data_summary: [], metrics: [], network_items: [],
  generated_at: '2026-12-04T06:00:00Z', is_platform_overview: false, scope_description: 'Tenant', scope_label: 'Tenant', tenant_id: 'tenant-a', tenant_name: 'Sample Pharmacy', user_name: 'Clinician' };
let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); vi.unstubAllGlobals(); });
const modal = () => document.querySelector<HTMLElement>('[role="dialog"]:not([aria-hidden])')!;
const button = (title: string, parent: ParentNode = modal()) => [...parent.querySelectorAll('button')].find((element) => element.textContent?.trim() === title)!;
const click = (element: HTMLElement) => act(async () => element.click());
const choose = (element: HTMLSelectElement, value: string) => act(async () => { element.value = value; element.dispatchEvent(new Event('change', { bubbles: true })); });
const enter = (element: HTMLInputElement, value: string) => act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(element, value); element.dispatchEvent(new Event('input', { bubbles: true })); });
const render = () => act(async () => root.render(<ClinicalWorkspace csrfToken="csrf-test" tenantId="tenant-a" data={null} overview={overview} onChanged={async () => {}} workflow={null} />));
const encounter = { id: 'encounter-a', patient_name: 'Sample Person', patient_number: 'P-1', start_time: '2026-12-04T06:00:00Z', encounter_class: 'AMB', status: 'IN_PROGRESS', reason_code: 'REVIEW' };

it('requires explicit patient selection, links a decimal observation to that patient’s encounter, and writes in tenant scope', async () => {
  let posted: Record<string, unknown> | undefined;
  vi.stubGlobal('fetch', vi.fn(async (path: string, request?: RequestInit) => {
    expect(new Headers(request?.headers).get('X-Tenant-ID')).toBe('tenant-a');
    if (path.startsWith('/api/hq/clinical/patients/')) return Response.json({ count: 1, results: [{ id: 'patient-a', full_name: 'Sample Person', patient_number: 'P-1' }] });
    if (path.startsWith('/api/hq/clinical/encounters/')) {
      expect(path).toContain('patient=patient-a');
      return Response.json({ count: 1, results: [encounter] });
    }
    if (path === '/api/clinical/observations/') posted = JSON.parse(String(request?.body));
    return Response.json({ id: 'created' });
  }));
  await render();
  await click(button('Add clinical record', container));
  const select = () => [...modal().querySelectorAll('select')];
  expect(select()[1]?.value).toBe('');
  expect(button('Save clinical record').disabled).toBe(true);
  await choose(select()[0]!, 'observations');
  await choose(select()[1]!, 'patient-a');
  await choose(select()[2]!, 'encounter-a');
  await enter(modal().querySelector('input[maxlength="100"][required]')!, 'TEST-OBS');
  await enter(modal().querySelector('input[type="number"]')!, '37.2');
  await enter(modal().querySelector('input[maxlength="50"]')!, 'Cel');
  await click(button('Save clinical record'));
  expect(posted).toMatchObject({ patient_id: 'patient-a', encounter_id: 'encounter-a', code: 'TEST-OBS', value_quantity: '37.2', value_unit: 'Cel' });
  expect(container.textContent).toContain('Observation saved.');
});
