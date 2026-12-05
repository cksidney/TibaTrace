import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import { CollectionPanel } from './CounsellingAndCollection.js';

it('releases a refused collection without remounting or losing the collector details', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  const root = createRoot(container);
  document.body.append(container);
  try {
    let complete: ((value: unknown) => void) | undefined;
    const submit = vi.fn().mockImplementationOnce(() =>
      new Promise(resolve => { complete = resolve; })).mockResolvedValue({ kind: 'ok' });
    await act(async () => root.render(<CollectionPanel canConfirm blockedReason=""
      collectedAt={null} collectorName="" busy={false} onConfirm={submit} />));
    const name = container.querySelector('input')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(name, 'Synthetic Collector');
      name.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const confirm = container.querySelector('button')!;
    act(() => { confirm.click(); confirm.click(); });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(confirm.disabled).toBe(true);
    await act(async () => complete?.({ kind: 'blocked', message: 'Record counselling first' }));
    expect(confirm.disabled).toBe(false);
    await act(async () => confirm.click());
    expect(submit).toHaveBeenCalledTimes(2);
    expect(submit).toHaveBeenLastCalledWith('Synthetic Collector', '', 'SELF');
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
