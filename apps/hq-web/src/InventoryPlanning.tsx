import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { LocalSearchTable } from './SearchableList.js';
import { IntakeModal } from './IntakeModal.js';
import { inventoryCommand, loadInventoryPlanningContext, loadReplenishment, loadReplenishmentPolicies, loadWarehouseTasks } from './api.js';
import type { HQInventoryLocationItem, InventoryPlanningContext, ReplenishmentItem, ReplenishmentPolicy, WarehouseItem } from './api.js';

type Dialog = { kind: 'policy'; policy?: ReplenishmentPolicy } | { kind: 'demand'; item: ReplenishmentItem; approve: boolean } | { kind: 'task' } | { kind: 'barcode' } | { kind: 'transition'; task: WarehouseItem; action: 'assign' | 'start' | 'complete' | 'cancel' | 'reopen' };
const taskNames: Record<string, string> = { RECEIVE: 'Receive delivery', INSPECT: 'Inspect quality', PUTAWAY: 'Put away released stock', PICK: 'Pick order', PACK: 'Pack order', DISPATCH: 'Dispatch order', TRANSFER_RECEIVE: 'Receive transfer', REPLENISH: 'Replenish stock', COUNT: 'Count stock' };

export function InventoryPlanning({ tenantId, csrfToken, locations }: { readonly tenantId: string; readonly csrfToken: string; readonly locations: readonly HQInventoryLocationItem[] }) {
  const [policies, setPolicies] = useState<readonly ReplenishmentPolicy[]>([]);
  const [demand, setDemand] = useState<readonly ReplenishmentItem[]>([]);
  const [tasks, setTasks] = useState<readonly WarehouseItem[]>([]);
  const [context, setContext] = useState<InventoryPlanningContext | null>(null);
  const [view, setView] = useState<'policies' | 'demand' | 'tasks'>('policies');
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [busy, setBusy] = useState(false);
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const results = await Promise.all([loadReplenishmentPolicies(tenantId, signal), loadReplenishment(tenantId, signal), loadWarehouseTasks(tenantId, signal), loadInventoryPlanningContext(tenantId, signal)]);
      if (!signal?.aborted) { setPolicies(results[0]); setDemand(results[1]); setTasks(results[2]); setContext(results[3]); }
    } catch (cause) { if (!signal?.aborted) setError(cause instanceof Error ? cause.message : 'Could not load stock planning.'); }
  }, [tenantId]);
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [load]);
  const open = (next: Dialog) => {
    setDialog(next); setError('');
    setValues(next.kind === 'policy' ? { sku: next.policy?.sku ?? '', destination: next.policy?.destination ?? '', safety_stock: next.policy?.safety_stock ?? '', reorder_point: next.policy?.reorder_point ?? '', target_stock: next.policy?.target_stock ?? '', order_multiple: String(next.policy?.order_multiple ?? 1), lead_days: String(next.policy?.lead_days ?? 1), enabled: String(next.policy?.enabled ?? true) } : next.kind === 'barcode' ? { sku: '', barcode: '', pack_conversion: '', is_active: 'true' } : next.kind === 'task' ? { task_type: 'RECEIVE', source_id: '' } : {});
  };
  const command = async (path: string, payload: unknown, message: string) => {
    if (busy) return; setBusy(true); setError('');
    try { await inventoryCommand(path, payload, csrfToken, tenantId); setDialog(null); setNotice(message); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not complete the operation.'); }
    finally { setBusy(false); }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault(); if (!dialog) return;
    if (dialog.kind === 'policy') {
      const destination = locations.find((row) => row.id === values.destination);
      void command('/api/inventory/replenishment-policies/', { ...values, branch: destination?.branch, order_multiple: Number(values.order_multiple), lead_days: Number(values.lead_days), enabled: values.enabled === 'true' }, 'Replenishment policy saved. Refresh recommendations to apply the current stock position.');
    } else if (dialog.kind === 'barcode') void command('/api/inventory/barcode-packs/', { ...values, is_active: values.is_active === 'true' }, 'Barcode conversion saved in confirmed stock units.');
    else if (dialog.kind === 'demand') void command(`/api/inventory/replenishment/${dialog.item.id}/decide/`, { approve: dialog.approve, reason: values.reason }, dialog.approve ? 'Purchase requisition submitted for independent procurement approval.' : 'Recommendation rejected with its review reason.');
    else if (dialog.kind === 'task') void command('/api/inventory/warehouse-tasks/', values, 'Warehouse task linked to its source workflow.');
    else void command(`/api/inventory/warehouse-tasks/${dialog.task.id}/transition/`, { action: dialog.action, ...(values.assignee ? { assignee: values.assignee } : {}), evidence: values.evidence ?? '' }, 'Warehouse task updated.');
  };
  const input = (name: string, label: string, type = 'text') => <label className="business-field" key={name}>{label}<input required type={type} step={type === 'number' ? '0.0001' : undefined} min={type === 'number' ? '0' : undefined} value={values[name] ?? ''} onChange={(event) => setValues({ ...values, [name]: event.target.value })} /></label>;
  return <section className="inventory-planning">
    <div className="stocktake-heading"><div><h3>Replenishment & pack units</h3><p className="panel-note">Configure verified safety, reorder and target levels per branch and selling unit. Planning includes pending requisitions, orders, quality holds and inbound transfers.</p></div><div className="tenant-row-actions"><button type="button" className="secondary-button" onClick={() => open({ kind: 'barcode' })}>Configure pack barcode</button><button type="button" className="secondary-button" onClick={() => open({ kind: 'policy' })}>Configure stock policy</button><button type="button" className="secondary-button" disabled={busy} onClick={() => void command('/api/inventory/replenishment/refresh/', {}, 'Recommendations refreshed.')}>Refresh recommendations</button></div></div>
    {notice && <p role="status">{notice}</p>}{error && !dialog && <p role="alert">{error}</p>}
    <div className="pricing-navigation compact-dialog-tabs" role="group" aria-label="Records to display">
      <button type="button" aria-pressed={view === 'policies'} onClick={() => setView('policies')}>Stock policies</button>
      <button type="button" aria-pressed={view === 'demand'} onClick={() => setView('demand')}>Demand review</button>
      <button type="button" aria-pressed={view === 'tasks'} onClick={() => setView('tasks')}>Warehouse tasks</button>
    </div>
    {view === 'policies' ? <>


      <LocalSearchTable key="policies" label="Stock policies" columns={['Item / destination', 'Safety / reorder / target', 'Order multiple', 'Status', 'Action']}
        empty="No reorder policy configured. Enter verified targets to enable planning." rows={policies} rowKey={(row) => row.id} searchText={(row) => [row.sku_code, row.destination_name, row.unit, row.enabled ? "Enabled" : "Paused"].join(" ")}
        renderRow={(row) => <><td>{row.sku_code}<small className="row-detail">{row.destination_name} · {row.unit}</small></td><td>{row.safety_stock} / {row.reorder_point} / {row.target_stock}</td><td>{row.order_multiple}</td><td>{row.enabled ? 'Enabled' : 'Paused'}</td><td><button type="button" className="secondary-button" onClick={() => open({ kind: 'policy', policy: row })}>Review policy</button></td></>} />
    </> : null}
    {view === 'demand' ? <>


      <LocalSearchTable key="demand" label="Demand review" columns={['Item', 'Proposed base units', 'Stock position', 'Status / requisition', 'Review']}
        empty="No replenishment recommendations." rows={demand} rowKey={(row) => row.id} searchText={(row) => [row.sku_code, row.status, row.requisition_number, row.reason].join(" ")}
        renderRow={(row) => <><td>{row.sku_code}</td><td>{row.recommended_quantity}</td><td>Available {row.snapshot.available ?? '—'} · Position {row.snapshot.inventory_position ?? '—'}</td><td>{row.status}<small className="row-detail">{row.requisition_number ?? row.reason}</small></td><td>{row.status === 'PENDING' && <><button type="button" className="secondary-button" onClick={() => open({ kind: 'demand', item: row, approve: true })}>Review demand</button><button type="button" className="secondary-button" onClick={() => open({ kind: 'demand', item: row, approve: false })}>Reject</button></>}</td></>} />
    </> : null}
    {view === 'tasks' ? <>

      <button type="button" className="secondary-button" onClick={() => open({ kind: "task" })}>Create warehouse task</button>
      <LocalSearchTable key="tasks" label="Warehouse tasks" columns={['Operation / document', 'Assigned operator', 'Status', 'Action']}
        empty="No warehouse tasks." rows={tasks} rowKey={(row) => row.id} searchText={(row) => [taskNames[row.task_type], row.assigned_name, row.status, row.source_type, context?.sources[row.task_type]?.find((item) => item.id === row.source_id)?.label].join(" ")}
        renderRow={(row) => <><td>{taskNames[row.task_type]}<small className="row-detail">{context?.sources[row.task_type]?.find((item) => item.id === row.source_id)?.label ?? row.source_type}</small></td><td>{row.assigned_name ?? 'Unassigned'}</td><td>{row.status}</td><td>{(['PENDING', 'ASSIGNED'].includes(row.status) ? ['assign', ...(row.status === 'ASSIGNED' ? ['start'] : []), 'cancel'] : row.status === 'IN_PROGRESS' ? ['complete', 'cancel'] : row.status === 'CANCELLED' ? ['reopen'] : []).map((action) => <button type="button" key={action} className="secondary-button" onClick={() => open({ kind: 'transition', task: row, action: action as 'assign' | 'start' | 'complete' | 'cancel' | 'reopen' })}>{action}</button>)}</td></>} />
    </> : null}
    {dialog && createPortal(<IntakeModal title={dialog.kind === 'policy' ? 'Configure replenishment' : dialog.kind === 'barcode' ? 'Configure barcode pack conversion' : dialog.kind === 'demand' ? 'Review replenishment demand' : dialog.kind === 'task' ? 'Create warehouse task' : `${dialog.action} warehouse task`} busy={busy} onClose={() => setDialog(null)}><form onSubmit={submit}><fieldset disabled={busy} style={{ border: 0, padding: 0 }}>
      {dialog.kind === 'barcode' && <><p>Enter the number of confirmed stock / selling units in one scanned pack. For example, a carton containing five sale packs converts one scan to five base units.</p><label className="business-field">Stock item / base unit<select required value={values.sku} onChange={(event) => setValues({ ...values, sku: event.target.value })}><option value="">Choose item</option>{context?.skus.map((row) => <option key={row.id} value={row.id}>{row.code} · {row.name} · {row.unit}</option>)}</select></label>{input('barcode', 'Exact barcode')}{input('pack_conversion', 'Base units per scanned pack', 'number')}<label className="business-checkbox"><input type="checkbox" checked={values.is_active === 'true'} onChange={(event) => setValues({ ...values, is_active: String(event.target.checked) })} />Active barcode mapping</label></>}
      {dialog.kind === 'policy' && <><label className="business-field">Stock item / selling unit<select required value={values.sku} onChange={(event) => setValues({ ...values, sku: event.target.value })}><option value="">Choose item</option>{context?.skus.map((row) => <option key={row.id} value={row.id}>{row.code} · {row.name} · {row.unit}</option>)}</select></label><label className="business-field">Branch stock destination<select required value={values.destination} onChange={(event) => setValues({ ...values, destination: event.target.value })}><option value="">Choose destination</option>{locations.filter((row) => row.status === 'ACTIVE' && !row.quarantine_capability && !['DAMAGED', 'EXPIRED', 'RETURNS'].includes(row.location_type)).map((row) => <option key={row.id} value={row.id}>{row.branch_name ? `${row.branch_name} · ` : ''}{row.name} · {row.location_code}</option>)}</select></label><div className="tenant-form-grid">{input('safety_stock', 'Safety stock (base units)', 'number')}{input('reorder_point', 'Reorder point (base units)', 'number')}{input('target_stock', 'Target stock (base units)', 'number')}{input('order_multiple', 'Order multiple (whole base units)', 'number')}{input('lead_days', 'Required delivery lead days', 'number')}</div><label className="business-checkbox"><input type="checkbox" checked={values.enabled === 'true'} onChange={(event) => setValues({ ...values, enabled: String(event.target.checked) })} />Enable planning</label></>}
      {dialog.kind === 'demand' && <><p>{dialog.item.sku_code} · {dialog.item.recommended_quantity} base units. Submission creates a requisition that still requires independent procurement approval.</p><dl>{Object.entries(dialog.item.snapshot).map(([key, value]) => <div key={key}><dt>{key.replaceAll('_', ' ')}</dt><dd>{value}</dd></div>)}</dl>{input('reason', 'Demand review reason')}</>}
      {dialog.kind === 'task' && <><label className="business-field">Operation<select value={values.task_type} onChange={(event) => setValues({ task_type: event.target.value, source_id: '' })}>{Object.entries(taskNames).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label><label className="business-field">Source workflow<select required value={values.source_id} onChange={(event) => setValues({ ...values, source_id: event.target.value })}><option value="">Choose document</option>{context?.sources[values.task_type ?? '']?.map((row) => <option key={row.id} value={row.id}>{row.label} · {row.status}</option>)}</select></label></>}
      {dialog.kind === 'transition' && (dialog.action === 'assign' ? <label className="business-field">Assigned warehouse operator<select required value={values.assignee ?? ''} onChange={(event) => setValues({ ...values, assignee: event.target.value })}><option value="">Choose operator</option>{context?.operators.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label> : dialog.action === 'start' ? <p>Start the task as its assigned operator. Complete the linked workflow before recording completion.</p> : input('evidence', dialog.action === 'complete' ? 'Completion evidence / document reference' : dialog.action === 'reopen' ? 'Reason to reopen' : 'Cancellation reason'))}
      {error && <p role="alert">{error}</p>}<footer><button type="button" className="secondary-button" onClick={() => setDialog(null)}>Close</button><button type="submit" className="primary-button">{busy ? 'Working…' : 'Record'}</button></footer>
    </fieldset></form></IntakeModal>, document.body)}
  </section>;
}
