import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  approveCashMovement, createPosRegister, formatMoney, loadBusinessDays, loadCashDeclarations,
  loadCashMovements, loadCashVariances, loadForcedClosures, loadInventoryBranches,
  loadOpenRegisterSessions, loadPosRegisters, loadUnclosedRegisterSessions,
  resolveCashExceptionReview, startCashExceptionReview,
} from './api.js';
import type { CashExceptionReview, CashMovementItem, HQInventoryBranch, RegisterSessionSummary, ShiftReportSummary } from './api.js';
import { Icon } from './icons.js';
import type { IconName } from './icons.js';
import { IntakeModal } from './IntakeModal.js';
import { LocalSearchTable } from './SearchableList.js';
import { formatDateTime, StatusBadge, titleCase } from './WorkspaceDisplay.js';
import './CashControlWorkspace.css';

const sections = {
  sessions: { id: 'cash-open-sessions', title: 'Open register sessions', hint: 'Tills currently trading', icon: 'activity' },
  movements: { id: 'cash-movements', title: 'Cash movements', hint: 'Awaiting independent approval', icon: 'shield' },
  unclosed: { id: 'cash-unclosed', title: 'Missing final Z reports', hint: 'Investigate before banking or reopening a till', icon: 'alert' },
  tills: { id: 'cash-tills', title: 'Physical tills', hint: 'Register a till and check device assignment', icon: 'store' },
  variances: { id: 'cash-variances', title: 'Cash variances', hint: 'Review discrepancies on signed Z reports', icon: 'alert' },
  forced: { id: 'cash-forced', title: 'Forced closures', hint: 'Review shifts closed by another operator', icon: 'shield' },
  declarations: { id: 'cash-declarations', title: 'Cash declarations', hint: 'Opening and closing cash counts', icon: 'docs' },
  days: { id: 'cash-business-days', title: 'Business days', hint: 'Accounting dates and reopen reasons', icon: 'overview' },
  installers: { id: 'cash-installers', title: 'POS installers', hint: 'Windows and Android packages', icon: 'inventory' },
  guide: { id: 'cash-guide', title: 'Cash control guide', hint: '', icon: 'docs' },
} satisfies Record<string, { id: string; title: string; hint: string; icon: IconName }>;

type Section = keyof typeof sections;
type Detail = { kind: 'register' } | { kind: 'report'; report: ShiftReportSummary } | { kind: 'movement'; movement: CashMovementItem };

type Scope = { readonly csrfToken: string; readonly tenantId: string };

async function loadCashOverview(tenantId: string, signal: AbortSignal) {
  const read = <T,>(request: Promise<T>) => request.catch(() => null);
  const [sessions, unclosed, tills, variances, forced, movements, declarations, days] = await Promise.all([
    read(loadOpenRegisterSessions(tenantId, signal)), read(loadUnclosedRegisterSessions(tenantId, signal)),
    read(loadPosRegisters(tenantId, signal)), read(loadCashVariances(tenantId, signal)),
    read(loadForcedClosures(tenantId, signal)), read(loadCashMovements(tenantId, signal)),
    read(loadCashDeclarations(tenantId, signal)), read(loadBusinessDays(tenantId, signal)),
  ]);
  return { sessions, unclosed, tills, variances, forced, movements, declarations, days };
}

type CashOverview = Awaited<ReturnType<typeof loadCashOverview>>;

function sectionFromHash(): Section | null {
  const [view, section] = window.location.hash.split('/');
  return view === '#cash' && section && Object.hasOwn(sections, section) ? section as Section : null;
}

export function CashControlWorkspace({ csrfToken, tenantId, tenantName, installers }: Scope & {
  readonly tenantName: string;
  readonly installers: ReactNode;
}) {
  const [snapshot, setSnapshot] = useState<CashOverview>();
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [section, setSection] = useState(sectionFromHash);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    void loadCashOverview(tenantId, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setSnapshot(result);
      setLoading(false);
    });
    return () => controller.abort();
  }, [refresh, tenantId]);

  useEffect(() => {
    const navigate = () => setSection(sectionFromHash());
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, []);

  const reload = () => { setLoading(true); setRefresh((value) => value + 1); };
  const handleSaved = (message: string) => { setDetail(null); setNotice(message); reload(); };
  const closeSection = () => {
    if (sectionFromHash()) window.history.replaceState(window.history.state, '', '#cash');
    setSection(null);
  };
  const openSection = (next: Section) => { setNotice(''); setSection(next); };
  const quantities = {
    sessions: snapshot?.sessions?.length,
    movements: snapshot?.movements?.filter((item) => !item.approved_at).length,
    unclosed: snapshot?.unclosed?.length,
  };
  const available = section ? sections[section] : null;
  const pendingCount = quantities.movements;
  const missingCount = quantities.unclosed;

  return (
    <section className="cash-workspace" aria-label="Finance and cash control">
      <header className="panel cash-workspace-header">
        <div>
          <h1>Finance &amp; Cash Control</h1>
          {tenantName ? <p><Icon name="building" /> {tenantName}</p> : null}
        </div>
        <div className="cash-header-actions">
          <button id={sections.guide.id} className="secondary-button" type="button" aria-haspopup="dialog" onClick={() => openSection('guide')}><Icon name="docs" /> Cash control guide</button>
          <button className="secondary-button" type="button" onClick={reload} disabled={loading}><Icon name="refresh" /> {loading ? 'Refreshing…' : 'Refresh'}</button>
        </div>
      </header>
      {notice && !section ? <p className="cash-feedback" role="status"><Icon name="check" /> {notice}</p> : null}
      <section className="cash-priorities" aria-label="Shift accountability">
        {(['sessions', 'movements', 'unclosed'] as const).map((key) => {
          const item = sections[key];
          const quantity = quantities[key];
          const label = key === 'movements' ? 'Pending approvals' : item.title;
          return (
            <button id={item.id} className="cash-priority" data-attention={key !== 'sessions' && !!quantity} type="button" key={key} aria-haspopup="dialog" onClick={() => openSection(key)}>
              <span className="cash-tile-icon"><Icon name={item.icon} /></span>
              <span className="cash-tile-copy"><strong>{label}</strong><small>{quantity === undefined && !loading ? 'Data unavailable' : item.hint}</small></span>
              <span className="cash-count" aria-label={quantity === undefined ? 'Count unavailable' : `${quantity} records`}>{quantity ?? '—'}</span>
              <Icon className="cash-tile-arrow" name="arrow" />
            </button>
          );
        })}
      </section>
      <section className="panel cash-registers" aria-labelledby="cash-register-heading">
        <h3 id="cash-register-heading">Registers &amp; reconciliation</h3>
        <div className="cash-tools">
          {(['tills', 'variances', 'forced', 'declarations', 'days', 'installers'] as const).map((key) => {
            const item = sections[key];
            return <button id={item.id} className="cash-tool" key={key} type="button" aria-haspopup="dialog" onClick={() => openSection(key)}>
              <span className="cash-tile-icon"><Icon name={item.icon} /></span>
              <span className="cash-tile-copy"><strong>{item.title}</strong><small>{item.hint}</small></span>
              <Icon className="cash-tile-arrow" name="chevron" />
            </button>;
          })}
        </div>
      </section>
      {section && available ? createPortal(
        <IntakeModal key={section} className={`cash-browser${section === 'guide' ? ' cash-guide' : ''}`} icon={available.icon}
          title={available.title} initialFocus="heading" returnFocusId={available.id} onClose={closeSection}>
          <div className="cash-dialog-body">
            {notice ? <p className="cash-feedback" role="status"><Icon name="check" /> {notice}</p> : null}
            {section === 'guide' ? <CashGuide /> : section === 'installers' ? installers : (
              <>
                {section === 'unclosed' && missingCount ? <p className="business-dialog-confirm"><Icon name="alert" /> Investigate these sessions before banking or reopening the till. A final Z report is required.</p> : null}
                {section === 'movements' && pendingCount ? <p className="cash-list-note">{pendingCount} awaiting a second authorised operator.</p> : null}
                <CashSectionList section={section} data={snapshot} retry={reload} loading={loading} onDetail={setDetail} />
              </>
            )}
          </div>
        </IntakeModal>, document.body,
      ) : null}
      {detail ? createPortal(
        detail.kind === 'register' ? <RegisterTillDialog csrfToken={csrfToken} tenantId={tenantId} onClose={() => setDetail(null)} onSaved={handleSaved} /> :
          detail.kind === 'movement' ? <MovementDialog csrfToken={csrfToken} tenantId={tenantId} movement={detail.movement}
            onClose={() => setDetail(null)} onSaved={(movement) => {
              setSnapshot((current) => current ? { ...current, movements: current.movements?.map((row) => row.id === movement.id ? movement : row) ?? null } : current);
              handleSaved(`${titleCase(movement.kind)} on ${movement.register_code} approved by ${movement.approved_by_username}.`);
            }} /> :
            <InvestigationDialog csrfToken={csrfToken} tenantId={tenantId} report={detail.report} onClose={() => setDetail(null)} onSaved={(review) => {
              const update = (rows: readonly ShiftReportSummary[] | null) => rows?.map((report) => report.id === detail.report.id ? { ...report, cash_exception_review: review } : report) ?? null;
              setSnapshot((current) => current ? { ...current, variances: update(current.variances), forced: update(current.forced) } : current);
              handleSaved(`${review.report_number} cash investigation is now ${titleCase(review.status).toLowerCase()}.`);
            }} />,
        document.body,
      ) : null}
    </section>
  );
}

function CashGuide() {
  return <ol className="cash-steps">
    <li><strong>Open the till</strong><p>The operator enters a blind count by denomination before trading starts.</p></li>
    <li><strong>Record cash movements</strong><p>Enter the reason for safe drops, banking and other non-sale movements. A second authorised operator verifies custody before approving.</p></li>
    <li><strong>Close the till</strong><p>The operator enters a blind closing count. The final Z report records expected and declared cash and reveals the variance.</p></li>
    <li><strong>Reconcile in HQ</strong><p>Investigate variances, forced closures and sessions missing a final Z report. A second authorised reviewer signs off the investigation.</p></li>
  </ol>;
}

function CashSectionList({ section, data, loading, retry, onDetail }: {
  readonly section: Exclude<Section, 'guide' | 'installers'>;
  readonly data?: CashOverview | undefined;
  readonly loading: boolean;
  readonly retry: () => void;
  readonly onDetail: (detail: Detail) => void;
}) {
  const label = sections[section].title;
  if (!data || (loading && data[section] === null)) return <p className="pricing-message" role="status">Loading {label.toLowerCase()}…</p>;
  if (data[section] === null) return <div className="pricing-load-error" role="alert"><span>Could not load {label.toLowerCase()}.</span><button className="secondary-button" type="button" onClick={retry}>Try again</button></div>;
  switch (section) {
    case 'sessions': return <SessionsTable rows={data.sessions ?? []} />;
    case 'unclosed': return <SessionsTable rows={data.unclosed ?? []} unclosed />;
    case 'tills': return <LocalSearchTable label={label} rows={data.tills ?? []} rowKey={(row) => row.id} empty="No physical tills configured."
      actions={<button className="primary-button" type="button" aria-haspopup="dialog" onClick={() => onDetail({ kind: 'register' })}><Icon name="plus" /> Register a till</button>}
      columns={['Register', 'Device', 'Opening float', 'Last synchronised', 'Status']}
      searchText={(row) => [row.code, row.name, row.device_id, titleCase(row.state)].join(' ')}
      renderRow={(row) => <><td><strong>{row.name}</strong><small className="row-detail"><code>{row.code}</code></small></td>
        <td><code>{row.device_id || 'Unbound'}</code></td><td className="pricing-number">{formatMoney(row.expected_float, row.currency)}</td>
        <td>{row.last_synchronised_at ? formatDateTime(row.last_synchronised_at) : 'Never'}</td>
        <td><StatusBadge value={row.state} tone={row.state === 'AVAILABLE' || row.state === 'OPEN' ? 'active' : 'suspended'} /></td></>} />;
    case 'variances': return <ReportsTable rows={data.variances ?? []} onDetail={onDetail} />;
    case 'forced': return <ReportsTable rows={data.forced ?? []} onDetail={onDetail} forced />;
    case 'movements': return <MovementsTable rows={data.movements ?? []} onDetail={onDetail} />;
    case 'declarations': return <LocalSearchTable label={label} rows={data.declarations ?? []} rowKey={(row) => row.id} empty="No cash declarations recorded."
      columns={['Register', 'Count', 'Declared cash', 'Attempt', 'Declared by', 'Confirmed']}
      searchText={(row) => [row.register_code, titleCase(row.kind), row.declared_by_username, row.confirmed_at].join(' ')}
      renderRow={(row) => <><td><code>{row.register_code}</code></td><td>{titleCase(row.kind)}</td><td className="pricing-number">{formatMoney(row.declared_amount, row.currency)}</td>
        <td>{row.attempt}</td><td>{row.declared_by_username}</td><td>{row.confirmed_at ? formatDateTime(row.confirmed_at) : 'Unconfirmed'}</td></>} />;
    case 'days': return <LocalSearchTable label={label} rows={data.days ?? []} rowKey={(row) => row.id} empty="No business days recorded."
      columns={['Business date', 'Opened', 'Closed', 'Status', 'Reopen reason']}
      searchText={(row) => [row.business_date, titleCase(row.state), row.reopen_reason].join(' ')}
      renderRow={(row) => <><td><strong>{row.business_date}</strong></td><td>{formatDateTime(row.opened_at)}</td><td>{formatDateTime(row.closed_at)}</td>
        <td><StatusBadge value={row.state} tone={row.state === 'OPEN' ? 'active' : 'warning'} /></td><td>{row.reopen_reason || '—'}</td></>} />;
  }
}

function SessionsTable({ rows, unclosed = false }: { readonly rows: readonly RegisterSessionSummary[]; readonly unclosed?: boolean }) {
  return <LocalSearchTable label={unclosed ? sections.unclosed.title : sections.sessions.title} rows={rows} rowKey={(row) => row.id}
    columns={['Register', 'Business date', 'Opened by', 'Opened', 'Customers served', 'Final Z', 'Status']}
    empty={unclosed ? 'No closing sessions are missing a final Z report.' : 'No register sessions are currently trading.'}
    searchText={(row) => [row.register_code, row.business_date, row.opened_by_username, titleCase(row.state)].join(' ')}
    renderRow={(row) => <><td><code>{row.register_code}</code></td><td>{row.business_date}</td><td>{row.opened_by_username}</td>
      <td>{formatDateTime(row.opened_at)}</td><td className="pricing-number">{row.served_customer_count ?? 0}</td>
      <td>{row.has_final_report ? 'Recorded' : unclosed ? 'Missing' : 'Pending closure'}</td><td><StatusBadge value={row.state} /></td></>} />;
}

function ReportsTable({ rows, forced = false, onDetail }: {
  readonly rows: readonly ShiftReportSummary[];
  readonly forced?: boolean;
  readonly onDetail: (detail: Detail) => void;
}) {
  const [filter, setFilter] = useState('all');
  const listed = filter === 'all' ? rows : rows.filter((row) => (row.cash_exception_review?.status === 'RESOLVED') === (filter === 'resolved'));
  return <>
    <label className="business-field cash-filter"><span>Review status</span><select value={filter} onChange={(event) => setFilter(event.target.value)}>
      <option value="all">All reports</option><option value="pending">Needs review</option><option value="resolved">Resolved</option>
    </select></label>
    <LocalSearchTable key={filter} label={forced ? sections.forced.title : sections.variances.title} rows={listed} rowKey={(row) => row.id}
      columns={['Report', 'Register', 'Business date', forced ? 'Closed by' : 'Variance', 'Review status', 'Action']}
      empty={!rows.length ? (forced ? 'No forced closures recorded.' : 'No cash variances recorded.') : 'No reports in this view.'}
      searchText={(row) => [row.report_number, row.register_code, row.business_date, row.generated_by_username, row.closure_reason, titleCase(row.cash_exception_review?.status ?? 'Unreviewed')].join(' ')}
      renderRow={(row) => <><td><code>{row.report_number}</code></td><td>{row.register_code}</td><td>{row.business_date}</td>
        <td>{forced ? row.generated_by_username : <strong className="cash-amount">{formatMoney(row.snapshot?.variance?.difference)}</strong>}</td>
        <td><StatusBadge tone={row.cash_exception_review?.status === 'RESOLVED' ? 'active' : 'warning'} value={row.cash_exception_review?.status ?? 'Unreviewed'} /></td>
        <td><button className="secondary-button" type="button" aria-haspopup="dialog" onClick={() => onDetail({ kind: 'report', report: row })}>
          {row.cash_exception_review?.status === 'RESOLVED' ? 'View resolution' : 'Review report'}
        </button></td></>} />
  </>;
}

function MovementsTable({ rows, onDetail }: { readonly rows: readonly CashMovementItem[]; readonly onDetail: (detail: Detail) => void }) {
  const [filter, setFilter] = useState(rows.some((movement) => !movement.approved_at) ? 'pending' : 'all');
  const listed = filter === 'all' ? rows : rows.filter((row) => Boolean(row.approved_at) === (filter === 'approved'));
  return <>
    <label className="business-field cash-filter"><span>Approval status</span><select value={filter} onChange={(event) => setFilter(event.target.value)}>
      <option value="pending">Awaiting approval</option><option value="all">All movements</option><option value="approved">Approved</option>
    </select></label>
    <LocalSearchTable key={filter} label="Cash movements" rows={listed} rowKey={(row) => row.id}
      columns={['Register', 'Movement', 'Amount', 'Recorded by', 'Status', 'Action']}
      empty={filter === 'pending' ? 'No cash movements await approval.' : 'No cash movements in this view.'}
      searchText={(row) => [row.register_code, titleCase(row.kind), row.reference, row.reason_code, row.description, row.created_by_username, row.approved_by_username, row.created_at].join(' ')}
      renderRow={(row) => <><td><code>{row.register_code}</code></td><td>{titleCase(row.kind)}<small className="row-detail">{formatDateTime(row.created_at)}</small></td>
        <td className="pricing-number"><strong>{formatMoney(row.amount, row.currency)}</strong></td><td>{row.created_by_username}</td>
        <td><StatusBadge value={row.approved_at ? 'Approved' : 'Awaiting approval'} /></td>
        <td><button className="secondary-button" type="button" aria-haspopup="dialog" onClick={() => onDetail({ kind: 'movement', movement: row })}>{row.approved_at ? 'View movement' : 'Review approval'}</button></td></>} />
  </>;
}

type DialogProps = Scope & { readonly onClose: () => void };

function useCashSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const submit = async (event: FormEvent, action: () => Promise<void>, message: string) => {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try { await action(); } catch (reason) { setError(reason instanceof Error ? reason.message : message); }
    finally { inFlight.current = false; setBusy(false); }
  };
  return { busy, error, submit };
}

function CashDialogFooter({ onClose, busy = false, error, action, disabled = false }: {
  readonly onClose: () => void;
  readonly busy?: boolean;
  readonly error?: string;
  readonly action?: string;
  readonly disabled?: boolean;
}) {
  return <>
    {error ? <p className="business-dialog-error" role="alert"><Icon name="alert" /> {error}</p> : null}
    <footer>
      <button className="secondary-button" type="button" onClick={onClose} disabled={busy}>{action ? 'Cancel' : 'Close'}</button>
      {action ? <button className="primary-button" type="submit" disabled={busy || disabled}>{busy ? 'Saving…' : action}</button> : null}
    </footer>
  </>;
}

function RegisterTillDialog({ csrfToken, tenantId, onClose, onSaved }: DialogProps & { readonly onSaved: (message: string) => void }) {
  const [branches, setBranches] = useState<readonly HQInventoryBranch[] | null>();
  const [retry, setRetry] = useState(0);
  const [branchId, setBranchId] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [float, setFloat] = useState('0.00');
  const { busy, error, submit } = useCashSubmit();
  useEffect(() => {
    const controller = new AbortController();
    void loadInventoryBranches(tenantId, controller.signal).then((rows) => {
      if (!controller.signal.aborted) {
        setBranches(rows);
        setBranchId((current) => rows.some((branch) => branch.id === current) ? current : rows[0]?.id ?? '');
      }
    }).catch(() => { if (!controller.signal.aborted) setBranches(null); });
    return () => controller.abort();
  }, [tenantId, retry]);

  return <IntakeModal title="Register a physical till" description="Use this code when activating the POS device." icon="store" busy={busy} onClose={onClose}>
    <form className="cash-action-form" onSubmit={(event) => void submit(event, async () => {
      const created = await createPosRegister(tenantId, csrfToken, { code: code.trim().toUpperCase(), name: name.trim(), branch_id: branchId, expected_float: float.trim() || '0.00' });
      onSaved(`${created.name} (${created.code}) is now registered.`);
    }, 'The till could not be registered.')}>
      <fieldset disabled={busy} className="intake-fields cash-form-grid">
        <label className="business-field"><span>Branch</span><select disabled={!branches?.length} required value={branchId} onChange={(event) => setBranchId(event.target.value)}>
          <option value="">{branches === undefined ? 'Loading branches…' : branches?.length ? 'Select branch' : 'No branches available'}</option>
          {branches?.map((branch) => <option key={branch.id} value={branch.id}>{branch.name} ({branch.code})</option>)}
        </select></label>
        <label className="business-field"><span>Register code</span><input required maxLength={40} placeholder="e.g. REG-02" value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} /></label>
        <label className="business-field"><span>Display name</span><input required maxLength={120} placeholder="e.g. Dispensary counter" value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label className="business-field"><span>Expected opening float (KES)</span><input type="number" min="0" step="0.01" value={float} onChange={(event) => setFloat(event.target.value)} /></label>
      </fieldset>
      {branches === null ? <div className="pricing-load-error" role="alert"><span>Could not load branches.</span><button className="secondary-button" type="button" onClick={() => { setBranches(undefined); setRetry((value) => value + 1); }}>Try again</button></div> : null}
      {branches?.length === 0 ? <p className="pricing-message">Set up a branch before registering a till.</p> : null}
      <CashDialogFooter onClose={onClose} busy={busy} error={error} action="Register till" disabled={!branches?.length || !branchId || !code.trim() || !name.trim()} />
    </form>
  </IntakeModal>;
}

function CashFacts({ entries }: { readonly entries: ReadonlyArray<readonly [string, ReactNode]> }) {
  return <dl className="cash-facts">{entries.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

function MovementDialog({ csrfToken, tenantId, movement, onClose, onSaved }: DialogProps & {
  readonly movement: CashMovementItem;
  readonly onSaved: (movement: CashMovementItem) => void;
}) {
  const { busy, error, submit } = useCashSubmit();
  const approved = Boolean(movement.approved_at);
  return <IntakeModal title={approved ? 'Cash movement details' : 'Approve cash movement'} icon="shield" initialFocus="heading" busy={busy} onClose={onClose}>
    <form className="cash-action-form" onSubmit={(event) => void submit(event, async () => {
      if (!approved) onSaved(await approveCashMovement(movement.id, csrfToken, tenantId));
    }, 'The cash movement could not be approved.')}>
      <div className="cash-detail-heading"><div><h3>{titleCase(movement.kind)}</h3><span>{movement.register_code}</span></div><strong>{formatMoney(movement.amount, movement.currency)}</strong></div>
      <CashFacts entries={[
        ['Recorded by', movement.created_by_username], ['Recorded at', formatDateTime(movement.created_at)],
        ['Reason', movement.reason_code || '—'], ['Reference', movement.reference || '—'],
        ['Description', movement.description || '—'], ['Expected cash effect', formatMoney(movement.signed_amount, movement.currency)],
        ...(approved ? [['Approved by', movement.approved_by_username], ['Approved at', formatDateTime(movement.approved_at)]] as const : []),
      ]} />
      {!approved ? <p className="business-dialog-confirm"><Icon name="shield" /> Only a different authorised operator who verified the custody event can approve it.</p> : null}
      <CashDialogFooter onClose={onClose} error={error} busy={busy} {...(!approved ? { action: 'Approve movement' } : {})} />
    </form>
  </IntakeModal>;
}

function InvestigationDialog({ csrfToken, tenantId, report, onClose, onSaved }: DialogProps & {
  readonly report: ShiftReportSummary;
  readonly onSaved: (review: CashExceptionReview) => void;
}) {
  const [note, setNote] = useState('');
  const { busy, error, submit } = useCashSubmit();
  const review = report.cash_exception_review;
  const resolved = review?.status === 'RESOLVED';
  const action = review ? 'Resolve investigation' : 'Start investigation';
  const variance = report.snapshot?.variance;
  return <IntakeModal title={resolved ? 'Cash investigation resolution' : action} icon="docs" initialFocus="heading" busy={busy} onClose={onClose}>
    <form className="cash-action-form" onSubmit={(event) => void submit(event, async () => {
      if (resolved || !note.trim()) return;
      const save = review ? resolveCashExceptionReview : startCashExceptionReview;
      onSaved(await save(report.id, note.trim(), csrfToken, tenantId));
    }, 'The cash investigation could not be saved.')}>
      <div className="cash-detail-heading"><div><h3>{report.report_number}</h3><span>{report.register_code} · {report.business_date}</span></div>
        <StatusBadge tone={resolved ? 'active' : 'warning'} value={review?.status ?? 'Unreviewed'} /></div>
      {variance ? <CashFacts entries={[
        ['Expected', formatMoney(variance.expected)], ['Counted', formatMoney(variance.declared)], ['Difference', formatMoney(variance.difference)],
      ]} /> : null}
      <CashFacts entries={[
        ['Closed by', report.generated_by_username], ['Report generated', formatDateTime(report.generated_at)],
        ...(report.closure_type === 'FORCED' ? [['Forced closure reason', report.closure_reason || '—']] as const : []),
        ...(review ? [['Opened by', review.opened_by_username], ['Opened at', formatDateTime(review.opened_at)], ['Opening note', review.opening_note]] as const : []),
        ...(resolved ? [['Resolved by', review.resolved_by_username], ['Resolved at', formatDateTime(review.resolved_at)], ['Resolution note', review.resolution_note]] as const : []),
      ]} />
      {!resolved ? <>
        <label className="business-field"><span>{review ? 'Resolution and evidence' : 'Investigation note'}</span>
          <textarea required disabled={busy} rows={3} value={note} onChange={(event) => setNote(event.target.value)}
            placeholder={review ? 'Record the cause, evidence and corrective action' : 'Record what to check and who holds the evidence'} />
        </label>
        <p className="business-dialog-confirm"><Icon name="shield" /> {review ? 'A different authorised reviewer must sign off.' : 'The Z report generator cannot investigate their own exception.'}</p>
      </> : null}
      <CashDialogFooter onClose={onClose} error={error} busy={busy} disabled={!note.trim()} {...(!resolved ? { action } : {})} />
    </form>
  </IntakeModal>;
}
