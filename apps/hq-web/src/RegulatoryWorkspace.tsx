import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { FormEvent } from 'react';

import type { HQOverview, RegulatoryAction, RegulatoryAlert, RegulatoryImpact } from './api.js';
import {
  activateRegulatoryAlert,
  closeRegulatoryImpact,
  ingestRegulatoryAlert,
  loadRegulatoryAlert,
  loadRegulatoryAlerts,
  loadRegulatoryImpacts,
  quarantineRegulatoryBatches,
  quarantineTenantRegulatoryImpact,
  recordRegulatoryAction,
  recordRegulatoryNoImpact,
} from './api.js';
import { Icon } from './icons.js';
import { IntakeModal } from './IntakeModal.js';
import { LocalSearchTable } from './SearchableList.js';
import { formatDateTime, titleCase } from './WorkspaceDisplay.js';
import './GovernanceWorkspace.css';

interface RegulatoryWorkspaceProps {
  csrfToken: string;
  overview: HQOverview;
}

type RegulatoryTab = 'alerts' | 'tenant' | 'guide';
function linkedQueue(): RegulatoryTab | null {
  const [view, target] = window.location.hash.split('/');
  return view === '#regulatory' && (target === 'alerts' || target === 'tenant') ? target : null;
}

type RecallActionType = 'PATIENT_CONTACT' | 'PRODUCT_RETURN' | 'DESTRUCTION' | 'REGULATORY_REPORT' | 'STOCK_RELEASE';

type DialogMode =
  | { readonly kind: 'ingest' }
  | { readonly kind: 'activate'; readonly alert: RegulatoryAlert }
  | { readonly kind: 'platform-quarantine'; readonly alert: RegulatoryAlert }
  | { readonly kind: 'tenant-quarantine'; readonly impact: RegulatoryImpact }
  | { readonly kind: 'action'; readonly impact: RegulatoryImpact; readonly actionType: RecallActionType }
  | { readonly kind: 'close' | 'not-affected'; readonly impact: RegulatoryImpact }
  | null;

const ACTION_LABELS: Readonly<Record<RecallActionType, string>> = {
  PATIENT_CONTACT: 'Prior dispense trace & patient contact',
  PRODUCT_RETURN: 'Product returned to supplier',
  DESTRUCTION: 'Product destroyed',
  REGULATORY_REPORT: 'Regulatory report submitted',
  STOCK_RELEASE: 'Release recalled stock',
};

export function RegulatoryWorkspace({ csrfToken, overview }: RegulatoryWorkspaceProps) {
  const isOwner = overview.is_platform_owner === true;
  const selectableTenants = useMemo(
    () => overview.network_items.filter((tenant) => tenant.status === 'ACTIVE'),
    [overview.network_items],
  );
  const [choice, setChoice] = useState('');
  const tenantId = (isOwner && selectableTenants.some((tenant) => tenant.id === choice) ? choice : '') || overview.tenant_id || (isOwner ? selectableTenants[0]?.id ?? '' : '');
  const [activeTab, setActiveTab] = useState<RegulatoryTab | null>(linkedQueue);
  const [alertRecord, setAlertRecord] = useState<RegulatoryAlert | null>(null);
  const [caseId, setCaseId] = useState('');
  const [refresh, setRefresh] = useState(0);
  const alerts = useRegulatoryRows(isOwner ? 'owner' : '', refresh, listAlerts);
  const impacts = useRegulatoryRows(tenantId, refresh, loadRegulatoryImpacts);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState<DialogMode>(null);
  const permittedDialog = dialog && (isOwner || ['tenant-quarantine', 'action', 'close', 'not-affected'].includes(dialog.kind))
    && (!('impact' in dialog) || dialog.impact.tenant === tenantId) ? dialog : null;
  const activeCase = impacts.rows?.find((impact) => impact.id === caseId);

  useEffect(() => {
    if (!isOwner) {
      setAlertRecord(null);
      setActiveTab((current) => current === 'alerts' ? null : current);
      setDialog((current) => current && ['ingest', 'activate', 'platform-quarantine'].includes(current.kind) ? null : current);
    }
  }, [isOwner]);

  useEffect(() => { setCaseId(''); }, [tenantId]);
  useEffect(() => {
    const openTenantQueue = () => {
      if (linkedQueue()) { setCaseId(''); setAlertRecord(null); setActiveTab(linkedQueue()); }
    };
    window.addEventListener('hashchange', openTenantQueue);
    return () => window.removeEventListener('hashchange', openTenantQueue);
  }, []);

  const run = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!permittedDialog || inFlight.current) return;
    const dialog = permittedDialog;
    const values = new FormData(event.currentTarget);
    const field = (name: string) => String(values.get(name) ?? '').trim();
    inFlight.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (dialog.kind === 'ingest') {
        await ingestRegulatoryAlert({
          alert_reference: field('alert_reference'),
          title: field('title'),
          severity: field('severity'),
          issuing_regulator: field('issuing_regulator') || 'PPB',
          regulator_issue_date: field('regulator_issue_date') || null,
          ppb_registration_number: field('ppb_registration_number'),
          gtin: field('gtin'),
          product_name: field('product_name'),
          manufacturer_name: field('manufacturer_name'),
          affected_batches: field('affected_batches').split(/[\n,]+/).map((value) => value.trim()).filter(Boolean),
          description: field('description'),
          recommended_action: field('recommended_action'),
        }, csrfToken);
        setNotice('Draft alert ingested. Review the source and activate it to create tenant assessments.');
      } else if (dialog.kind === 'activate') {
        await activateRegulatoryAlert(dialog.alert.id, csrfToken);
        setNotice(`${dialog.alert.alert_reference} activated. An assessment case is now available for each active tenant.`);
      } else if (dialog.kind === 'platform-quarantine') {
        const batches = field('affected_batches').split(/[\n,]+/).map((value) => value.trim()).filter(Boolean);
        await quarantineRegulatoryBatches(dialog.alert.id, {
          tenant_id: field('tenant_id'),
          affected_batches: batches,
          prior_dispense_trace_required: values.get('prior_dispense_trace_required') === 'on',
        }, csrfToken);
        setNotice(`${batches.length} batch number${batches.length === 1 ? '' : 's'} sent for an inventory recall hold.`);
      } else if (dialog.kind === 'tenant-quarantine') {
        const batches = field('affected_batches').split(/[\n,]+/).map((value) => value.trim()).filter(Boolean);
        await quarantineTenantRegulatoryImpact(dialog.impact.id, {
          affected_batches: batches,
          prior_dispense_trace_required: values.get('prior_dispense_trace_required') === 'on',
        }, csrfToken, tenantId);
        setNotice(`${batches.length} batch number${batches.length === 1 ? '' : 's'} sent for an inventory recall hold.`);
      } else if (dialog.kind === 'not-affected') {
        await recordRegulatoryNoImpact(dialog.impact.id, {
          evidence_reference: field('evidence_reference'), notes: field('notes'),
          checked_prior_dispensing: values.get('checked_prior_dispensing') === 'on',
        }, csrfToken, tenantId);
        setNotice(`${dialog.impact.alert_reference} marked not affected with assessment evidence.`);
      } else if (dialog.kind === 'action') {
        const evidenceReference = field('evidence_reference');
        await recordRegulatoryAction(
          dialog.impact.id,
          {
            action_type: dialog.actionType,
            notes: field('notes'),
            evidence_payload: dialog.actionType === 'PATIENT_CONTACT'
              ? { reference: evidenceReference, patient_count: Number(field('patient_count')) }
              : evidenceReference ? { reference: evidenceReference } : {},
          },
          csrfToken,
          tenantId,
        );
        setNotice(`${ACTION_LABELS[dialog.actionType]} recorded with audit evidence.`);
      } else if (dialog.kind === 'close') {
        await closeRegulatoryImpact(dialog.impact.id, {
          regulator_withdrawal_reference: field('regulator_withdrawal_reference'),
          compliance_review_notes: field('compliance_review_notes'),
        }, csrfToken, tenantId);
        setNotice(`${dialog.impact.alert_reference} closed. Releasing held stock remains a separate action.`);
      }

      setDialog(null);
      setRefresh((value) => value + 1);
    } catch (cause) {
      setError(cause instanceof Error
        ? cause.message
        : 'The regulatory workflow action could not be completed.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const openDialog = (next: Exclude<DialogMode, null>) => {
    setError('');
    setDialog(next);
  };

  const pendingCount = impacts.rows?.filter((impact) => ['PENDING', 'QUARANTINED', 'UNDER_REVIEW'].includes(impact.state)).length;
  const activeAlerts = alerts.rows?.filter((alert) => alert.status === 'ACTIVE').length;
  const scopeName = selectableTenants.find((tenant) => tenant.id === tenantId)?.name || overview.tenant_name;
  const feedback = notice ? <p className="gov-feedback" role="status"><Icon name="check" /> {notice}</p> : null;
  const closeQueue = () => {
    if (linkedQueue()) window.history.replaceState(null, '', '#regulatory');
    setActiveTab(null); setCaseId(''); setAlertRecord(null);
  };
  const tab = activeTab === 'alerts' && isOwner ? 'alerts' : activeTab === 'alerts' ? null : activeTab;

  return <div className="compact-workspace governed-workspace">
    <header className="panel compact-workspace-header">
      <div><h1>Regulatory Workspace</h1><p className="gov-scope"><Icon name="shield" /> Manual regulator notices · {scopeName || 'Platform'}</p></div>
      <div className="compact-dialog-actions regulatory-header-actions">
        {isOwner && selectableTenants.length > 1 ? <label className="business-field"><span>Tenant response queue</span><select value={tenantId} disabled={busy} onChange={(event) => { setChoice(event.target.value); setNotice(''); }}>
          {selectableTenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}
        </select></label> : null}
        <button className="secondary-button" type="button" onClick={() => setRefresh((value) => value + 1)}><Icon name="refresh" /> Refresh</button>
        {isOwner ? <button className="primary-button" type="button" aria-haspopup="dialog" onClick={() => openDialog({ kind: 'ingest' })}><Icon name="plus" /> Ingest alert</button> : null}
      </div>
    </header>
    {!tab && !permittedDialog ? feedback : null}
    <section className="gov-queue-grid" aria-label="Regulatory work queues">
      {isOwner ? <QueueButton id="regulatory-alerts" title="Regulator alerts" icon="shield" detail="Review, activate and match notices" count={activeAlerts} onOpen={() => setActiveTab('alerts')} /> : null}
      <QueueButton id="regulatory-tenant" title="Tenant response" icon="building" detail="Assess impact, record evidence and close" count={pendingCount} onOpen={() => setActiveTab('tenant')} />
      <QueueButton id="regulatory-guide" title="Recall workflow guide" icon="docs" detail="From notice intake to stock release" onOpen={() => setActiveTab('guide')} />
    </section>
    {tab ? createPortal(<IntakeModal title={tab === 'alerts' ? 'Regulator alerts' : tab === 'tenant' ? 'Tenant response cases' : 'Recall workflow guide'} icon="shield"
      className={`gov-dialog ${tab === 'guide' ? 'gov-detail' : 'gov-browser'}`} initialFocus="heading" returnFocusId={`regulatory-${tab}`} onClose={closeQueue}>
      <div className="gov-dialog-body">
        {feedback}
        {tab === 'guide' ? <ol className="gov-guide"><li><strong>Capture and verify the notice.</strong> Save the source reference and product identifiers, then activate the reviewed notice.</li>
          <li><strong>Assess the tenant.</strong> Confirm actual affected batches, or document verified stock and dispensing checks when the tenant is unaffected.</li>
          <li><strong>Respond and record evidence.</strong> Hold stock, document patient contact where required, and record returns, destruction or reporting.</li>
          <li><strong>Close and release separately.</strong> Record the regulator withdrawal evidence. A separate release action applies to held stock eligible for release.</li></ol> :
        tab === 'alerts' ? <RegulatoryRows rows={alerts.rows} label="regulator alerts" retry={alerts.retry}>{(rows) => <LocalSearchTable label="Regulator alerts" rows={rows} rowKey={(row) => row.id} empty="No regulator notices captured."
          columns={['Notice', 'Product', 'Issued', 'Severity', 'Status']} searchText={(row) => [row.alert_reference, row.title, row.product_name, row.ppb_registration_number, row.gtin, row.status].join(' ')}
          renderRow={(row) => <><td><button className="gov-record-link" type="button" aria-haspopup="dialog" onClick={() => setAlertRecord(row)}>{row.title}</button><small className="row-detail">{row.alert_reference}</small></td>
            <td className="gov-wrap">{row.product_name || '—'}</td><td>{row.regulator_issue_date || '—'}</td><td><StatusPill value={row.severity} /></td><td><StatusPill value={row.status} /></td></>} />}</RegulatoryRows> :
          !tenantId ? <p className="pricing-message">Select an active pharmacy to view response cases.</p> : <RegulatoryRows rows={impacts.rows} label="tenant response cases" retry={impacts.retry}>
            {(rows) => <LocalSearchTable label="Tenant response cases" rows={rows} rowKey={(row) => row.id} empty="No tenant response cases. Active notices will appear here."
              columns={['Notice', 'Severity', 'Matching batch records', 'State']} searchText={(row) => [row.alert_reference, row.alert_title, row.state, ...row.affected_batches].join(' ')}
              renderRow={(row) => <><td><button className="gov-record-link" type="button" aria-haspopup="dialog" onClick={() => setCaseId(row.id)}>{row.alert_title}</button><small className="row-detail">{row.alert_reference}</small></td><td><StatusPill value={row.alert_severity} /></td>
                <td>{row.quarantined_stock_count}</td><td><StatusPill value={row.state} /></td></>} />}
          </RegulatoryRows>}
      </div>
    </IntakeModal>, document.body) : null}
    {alertRecord && isOwner ? createPortal(<AlertDetails alert={alertRecord} onClose={() => setAlertRecord(null)} refreshed={refresh} onAction={openDialog} tenantAvailable={Boolean(tenantId)} />, document.body) : null}
    {caseId && (activeCase || impacts.rows === undefined) ? createPortal(<IntakeModal title={activeCase?.alert_title || 'Response case'} icon="shield" className="gov-dialog gov-detail" initialFocus="heading" onClose={() => setCaseId('')}>
      <div className="gov-dialog-body">{feedback}{activeCase ? <CaseDetails impact={activeCase} onAction={openDialog} /> : <p className="pricing-message" role="status">Updating response case…</p>}</div>
    </IntakeModal>, document.body) : null}
    {permittedDialog ? createPortal(<RegulatoryDialog busy={busy} dialog={permittedDialog} error={error} onClose={() => setDialog(null)} onSubmit={(event) => void run(event)} selectedTenantId={tenantId} tenants={selectableTenants} />, document.body) : null}
  </div>;
}

const listAlerts = (_scope: string, signal: AbortSignal) => loadRegulatoryAlerts(signal);

function useRegulatoryRows<Row>(scope: string, refresh: number, load: (scope: string, signal: AbortSignal) => Promise<readonly Row[]>) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ key: string; rows: readonly Row[] | null }>();
  const key = `${scope}/${refresh}/${attempt}`;
  useEffect(() => {
    if (!scope) return;
    const controller = new AbortController();
    const update = (rows: readonly Row[] | null) => { if (!controller.signal.aborted) setState({ key, rows }); };
    void load(scope, controller.signal).then(update).catch(() => update(null));
    return () => controller.abort();
  }, [scope, key, load]);
  return { rows: state?.key === key ? state.rows : undefined, retry: () => setAttempt((value) => value + 1) };
}

function RegulatoryRows<Row>({ rows, label, retry, children }: { rows: readonly Row[] | null | undefined; label: string; retry: () => void; children: (rows: readonly Row[]) => React.ReactNode }) {
  if (rows === null) return <div className="pricing-load-error" role="alert"><span>Could not load {label}.</span><button className="secondary-button" type="button" onClick={retry}>Try again</button></div>;
  if (!rows) return <p role="status" className="pricing-message">Loading {label}…</p>;
  return children(rows);
}

function QueueButton({ id, title, detail, count, icon, onOpen }: { id: string; title: string; detail: string; count?: number | undefined; icon: 'shield' | 'building' | 'docs'; onOpen: () => void }) {
  return <button id={id} className="gov-queue" type="button" aria-haspopup="dialog" onClick={onOpen}>
    <span className="gov-queue-heading"><span><Icon name={icon} /></span>{count !== undefined ? <b>{count}</b> : null}<Icon name="arrow" /></span><strong>{title}</strong><small>{detail}</small>
  </button>;
}

function AlertDetails({ alert, onClose, onAction, refreshed, tenantAvailable }: { alert: RegulatoryAlert; onClose: () => void; onAction: (mode: Exclude<DialogMode, null>) => void; refreshed: number; tenantAvailable: boolean }) {
  const [attempt, setAttempt] = useState(0);
  const [detail, setDetail] = useState<RegulatoryAlert | null>();
  useEffect(() => {
    const controller = new AbortController();
    setDetail(undefined);
    void loadRegulatoryAlert(alert.id, controller.signal).then((item) => { if (!controller.signal.aborted) setDetail(item); }).catch(() => { if (!controller.signal.aborted) setDetail(null); });
    return () => controller.abort();
  }, [alert.id, refreshed, attempt]);
  return <IntakeModal title={alert.title} icon="shield" className="gov-dialog gov-detail" initialFocus="heading" onClose={onClose}>
    <div className="gov-dialog-body">
      <RegulatoryRows rows={detail === null ? null : detail === undefined ? undefined : [detail]} label="notice details" retry={() => setAttempt((value) => value + 1)}>{([notice]) => notice ? <>
        <dl className="gov-facts"><div><dt>Reference</dt><dd>{notice.alert_reference}</dd></div><div><dt>Authority</dt><dd>{notice.issuing_regulator || '—'}</dd></div><div><dt>Issue date</dt><dd>{notice.regulator_issue_date || '—'}</dd></div><div><dt>Status</dt><dd><StatusPill value={notice.status} /></dd></div>
          <div><dt>Product</dt><dd>{notice.product_name || '—'}</dd></div><div><dt>Manufacturer</dt><dd>{notice.manufacturer_name || '—'}</dd></div><div><dt>GTIN</dt><dd>{notice.gtin || '—'}</dd></div><div><dt>PPB registration</dt><dd>{notice.ppb_registration_number || '—'}</dd></div></dl>
        {notice.affected_batches?.length ? <p className="gov-note"><strong>Listed batches</strong> {notice.affected_batches.join(', ')}</p> : null}
        {notice.description ? <p className="gov-note">{notice.description}</p> : null}
        {notice.recommended_action ? <p className="gov-note"><strong>Recommended action</strong> {notice.recommended_action}</p> : null}
        <p className="gov-note">Manually captured regulator notice</p>
        <div className="gov-actions">
          {['DRAFT', 'UNDER_REVIEW'].includes(notice.status) ? <button className="primary-button" type="button" onClick={() => onAction({ kind: 'activate', alert: notice })}>Activate alert</button> : null}
          {notice.status === 'ACTIVE' && tenantAvailable ? <button className="secondary-button" type="button" onClick={() => onAction({ kind: 'platform-quarantine', alert: notice })}>Quarantine batches</button> : null}
        </div>
      </> : null}</RegulatoryRows>
    </div>
  </IntakeModal>;
}

function CaseDetails({ impact, onAction }: { readonly impact: RegulatoryImpact; readonly onAction: (mode: Exclude<DialogMode, null>) => void }) {
  const held = ['QUARANTINED', 'UNDER_REVIEW'].includes(impact.state);
  const canManage = impact.can_manage !== false;
  const traceRecorded = impact.actions.some((action) => action.action_type === 'PATIENT_CONTACT' && typeof action.evidence_payload.patient_count === 'number'
    && typeof action.evidence_payload.reference === 'string' && action.evidence_payload.reference.trim()
    && (!impact.quarantined_at || new Date(action.performed_at).getTime() >= new Date(impact.quarantined_at).getTime()));
  const choices: RecallActionType[] = held ? ['PATIENT_CONTACT', 'PRODUCT_RETURN', 'DESTRUCTION', 'REGULATORY_REPORT'] : impact.state === 'RESOLVED' ? ['STOCK_RELEASE'] : [];
  return <>
    <dl className="gov-facts"><div><dt>Reference</dt><dd>{impact.alert_reference}</dd></div><div><dt>Tenant</dt><dd>{impact.tenant_name}</dd></div><div><dt>Severity</dt><dd><StatusPill value={impact.alert_severity} /></dd></div>
      <div><dt>State</dt><dd><StatusPill value={impact.state} /></dd></div><div><dt>Matching batch records</dt><dd>{impact.quarantined_stock_count}</dd></div><div><dt>Manufacturer batch numbers</dt><dd>{impact.affected_batches.join(', ') || '—'}</dd></div></dl>
    {impact.notes ? <p className="gov-note">{impact.notes}</p> : null}
    {impact.prior_dispense_trace_required && !traceRecorded ? <p className="business-dialog-confirm"><Icon name="shield" /> Record the prior dispensing trace and evidence reference before closing the case.</p> : null}
    {impact.closure ? <dl className="gov-facts"><div><dt>Withdrawal reference</dt><dd>{impact.closure.regulator_withdrawal_reference}</dd></div><div><dt>Closed</dt><dd>{formatDateTime(impact.closure.closed_at)}</dd></div><div><dt>Compliance review</dt><dd>{impact.closure.compliance_review_notes}</dd></div></dl> : null}
    {impact.actions.length ? <div className="regulatory-action-history"><strong>Response log</strong>{impact.actions.map((action) => <ActionRow action={action} key={action.id} />)}</div> : null}
    {canManage ? <div className="gov-actions">
      {['PENDING', 'NOT_AFFECTED'].includes(impact.state) || held ? <button className="secondary-button" type="button" onClick={() => onAction({ kind: 'tenant-quarantine', impact })}>{held ? 'Add affected batches' : 'Confirm affected batches'}</button> : null}
      {impact.state === 'PENDING' ? <button className="secondary-button" type="button" onClick={() => onAction({ kind: 'not-affected', impact })}>Mark not affected</button> : null}
      {choices.map((actionType) => <button className="secondary-button" type="button" key={actionType} onClick={() => onAction({ kind: 'action', impact, actionType })}>{ACTION_LABELS[actionType]}</button>)}
      {held && (!impact.prior_dispense_trace_required || traceRecorded) ? <button className="primary-button" type="button" onClick={() => onAction({ kind: 'close', impact })}>Close with withdrawal evidence</button> : null}
    </div> : null}
  </>;
}

function ActionRow({ action }: { readonly action: RegulatoryAction }) {
  const reference = action.evidence_payload.reference;
  const patientCount = action.evidence_payload.patient_count;
  return <div className="regulatory-action-row"><span><strong>{ACTION_LABELS[action.action_type as RecallActionType] ?? action.action_type.replaceAll('_', ' ')}</strong><small>{action.performed_by_name} · {formatDateTime(action.performed_at)}{typeof patientCount === 'number' ? ` · ${patientCount} patients traced` : ''}</small></span>{typeof reference === 'string' ? <code>{reference}</code> : null}{action.notes ? <p className="gov-note">{action.notes}</p> : null}</div>;
}

function RegulatoryDialog({
  busy,
  dialog,
  error,
  onClose,
  onSubmit,
  selectedTenantId,
  tenants,
}: {
  readonly busy: boolean;
  readonly dialog: Exclude<DialogMode, null>;
  readonly error: string;
  readonly onClose: () => void;
  readonly onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  readonly selectedTenantId: string;
  readonly tenants: readonly HQOverview['network_items'][number][];
}) {
  const title = dialog.kind === 'ingest' ? 'Ingest regulator notice'
    : dialog.kind === 'activate' ? `Activate ${dialog.alert.alert_reference}`
      : dialog.kind === 'platform-quarantine' || dialog.kind === 'tenant-quarantine' ? 'Quarantine affected batches'
        : dialog.kind === 'action' ? ACTION_LABELS[dialog.actionType]
          : dialog.kind === 'not-affected' ? 'Record no impact' : `Close ${dialog.impact.alert_reference}`;
  const isConfirmation = dialog.kind === 'activate';

  return <IntakeModal title={title} icon="shield" busy={busy} initialFocus="heading" className="gov-dialog gov-form" onClose={onClose}>
    <form onSubmit={onSubmit}>
      <div className="gov-dialog-body"><fieldset className="gov-fields" disabled={busy}>
        {isConfirmation ? <p className="business-dialog-confirm"><Icon name="shield" /> Activation publishes this manual notice and creates a response assessment for each active tenant. It does not assume a batch match.</p> : null}
        {dialog.kind === 'action' && dialog.actionType === 'STOCK_RELEASE' ? <p className="business-dialog-confirm"><Icon name="shield" /> The impact must already be closed with a regulator withdrawal reference. This action updates matching inventory batches and records a release event.</p> : null}
        {dialog.kind === 'close' ? <p className="business-dialog-confirm"><Icon name="shield" /> Closing does not release recalled stock. Record the separate stock release after closure if the regulator confirms withdrawal.</p> : null}
          {dialog.kind === 'ingest' ? <IngestFields /> : null}
          {dialog.kind === 'platform-quarantine' || dialog.kind === 'tenant-quarantine' ? <>
            {dialog.kind === 'platform-quarantine' ? <label className="business-field"><span>Tenant receiving the recall hold</span><select name="tenant_id" required defaultValue={selectedTenantId || tenants[0]?.id || ''}>{tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}</select></label> : null}
            <label className="business-field"><span>Manufacturer batch numbers<b>Required</b></span><textarea name="affected_batches" placeholder="One batch number per line or comma-separated" required rows={3} defaultValue={dialog.kind === 'platform-quarantine' ? dialog.alert.affected_batches?.join('\n') ?? '' : dialog.impact.affected_batches.join('\n')} /></label>
            <label className="business-checkbox"><input name="prior_dispense_trace_required" type="checkbox" defaultChecked={dialog.kind === 'tenant-quarantine' && dialog.impact.prior_dispense_trace_required} /><span>Mark prior dispensing trace as required</span></label>
            <p className="form-hint">Each batch must exist in the selected tenant’s inventory. This creates an append-only recall hold and blocks eligible stock allocation.</p>
          </> : null}
          {dialog.kind === 'not-affected' ? <>
            <p className="business-dialog-confirm"><Icon name="shield" /> Use this outcome only when stock and prior dispensing checks found no affected items.</p>
            <label className="business-field"><span>Assessment evidence reference</span><input name="evidence_reference" maxLength={200} required /></label>
            <label className="business-field"><span>Assessment notes</span><textarea name="notes" rows={3} maxLength={4000} required /></label>
            <label className="business-checkbox"><input name="checked_prior_dispensing" type="checkbox" required /><span>I checked the affected batches against inventory and dispensing history.</span></label>
          </> : null}
          {dialog.kind === 'action' ? <>
            <label className="business-field"><span>Response notes<b>Required</b></span><textarea name="notes" placeholder="Describe what was done, when, and by whom." required rows={3} /></label>
            {dialog.actionType === 'PATIENT_CONTACT' ? <label className="business-field"><span>Patients identified in trace<b>Required</b></span><input min="0" name="patient_count" placeholder="0" required step="1" type="number" /></label> : null}
            <label className="business-field"><span>{dialog.actionType === 'PATIENT_CONTACT' ? 'Trace / contact evidence reference' : 'Evidence reference'}{dialog.actionType === 'PATIENT_CONTACT' ? <b>Required</b> : null}</span><input name="evidence_reference" placeholder="Document ID, supplier return, report reference" required={dialog.actionType === 'PATIENT_CONTACT'} /></label>
          </> : null}
          {dialog.kind === 'close' ? <>
            <label className="business-field"><span>Regulator withdrawal reference<b>Required</b></span><input name="regulator_withdrawal_reference" maxLength={200} placeholder="PPB withdrawal or clearance reference" required /></label>
            <label className="business-field"><span>Compliance review notes<b>Required</b></span><textarea name="compliance_review_notes" placeholder="Record review outcome and supporting evidence." required rows={3} /></label>
          </> : null}
      </fieldset></div>
      <footer>
        {error ? <p className="business-dialog-error" role="alert"><Icon name="alert" /> {error}</p> : null}
        <button className="secondary-button" disabled={busy} onClick={onClose} type="button">Cancel</button>
        <button className="primary-button" disabled={busy} type="submit">{busy ? 'Saving…' : dialog.kind === 'activate' ? 'Activate alert' : dialog.kind === 'platform-quarantine' || dialog.kind === 'tenant-quarantine' ? 'Create inventory hold' : dialog.kind === 'close' ? 'Close response case' : dialog.kind === 'not-affected' ? 'Save assessment' : dialog.kind === 'action' ? 'Record response' : 'Save draft alert'}</button>
      </footer>
    </form>
  </IntakeModal>;
}

function IngestFields() {
  return <>
    <div className="regulatory-form-grid">
      <label className="business-field"><span>Regulator reference<b>Required</b></span><input name="alert_reference" maxLength={100} placeholder="PPB/REC/2026/001" required /></label>
      <label className="business-field"><span>Severity<b>Required</b></span><select name="severity" required defaultValue="HIGH"><option value="CRITICAL">Critical</option><option value="HIGH">High</option><option value="MEDIUM">Medium</option><option value="LOW">Low</option></select></label>
      <label className="business-field"><span>Issue date</span><input name="regulator_issue_date" type="date" /></label>
      <label className="business-field"><span>Product name</span><input name="product_name" maxLength={300} /></label>
      <label className="business-field"><span>GTIN from notice</span><input name="gtin" maxLength={14} inputMode="numeric" pattern="[0-9]{14}" placeholder="14 digits, when provided" /></label>
      <label className="business-field"><span>Issuing regulator</span><input name="issuing_regulator" defaultValue="PPB" maxLength={80} /></label>
      <label className="business-field"><span>PPB registration</span><input name="ppb_registration_number" maxLength={80} /></label>
      <label className="business-field"><span>Manufacturer</span><input name="manufacturer_name" maxLength={200} /></label>
    </div>
    <label className="business-field"><span>Notice title<b>Required</b></span><input name="title" maxLength={300} placeholder="Product safety alert or recall title" required /></label>
    <label className="business-field"><span>Affected batch numbers</span><textarea name="affected_batches" placeholder="One batch number per line" rows={2} /></label>
    <label className="business-field"><span>Notice details</span><textarea name="description" maxLength={10240} placeholder="Copy the relevant notice details and source context." rows={3} /></label>
    <label className="business-field"><span>Recommended action</span><textarea name="recommended_action" maxLength={10240} placeholder="Regulator instructions for pharmacies" rows={2} /></label>
    <p className="form-hint">Verify the regulator source before activating this draft.</p>
  </>;
}

function StatusPill({ value }: { readonly value: string }) {
  const tone = value === 'CRITICAL' || value === 'RECALLED' ? 'rose'
    : ['HIGH', 'QUARANTINED', 'UNDER_REVIEW'].includes(value) ? 'amber'
      : ['ACTIVE', 'RELEASED', 'RESOLVED', 'NOT_AFFECTED'].includes(value) ? 'teal' : 'neutral';
  return <span className={`regulatory-status status-${tone}`}>{titleCase(value)}</span>;
}
