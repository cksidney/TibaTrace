import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  acknowledgeExecutiveNotification, formatMoney, loadExecutivePage, loadExecutiveSnapshot, WORKSPACE_PAGE_SIZE,
} from './api.js';
import type { ExecutiveMetric, ExecutiveRecord, ExecutiveSnapshot } from './api.js';
import { Icon } from './icons.js';
import type { IconName } from './icons.js';
import { IntakeModal } from './IntakeModal.js';
import { ListPagination, ListSearch, useLocalList, useWorkspacePage } from './SearchableList.js';
import { formatDateTime, StatusBadge, titleCase } from './WorkspaceDisplay.js';
import './ExecutiveDashboard.css';

type OpenWorkflow = (href: string, tenantId?: string) => Promise<void>;

interface ExecutiveDashboardProps {
  readonly csrfToken: string;
  readonly tenantId: string;
  readonly scopePending?: boolean;
  readonly onNavigate: OpenWorkflow;
}

const groups = ['At a glance', 'Clinical', 'Stock and supply', 'Finance', 'Regulatory', 'All metrics'] as const;
const primary = ['revenue', 'dispensing', 'stock_value', 'platform_notifs'];
const icons: Record<string, IconName> = {
  Clinical: 'clinical', 'Stock and supply': 'inventory', Finance: 'database', Regulatory: 'shield',
};
const formatCount = new Intl.NumberFormat('en-KE');

function calendarDate(value: string) {
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function money(value: string | number, currency: string) {
  return formatMoney(String(value), currency);
}

function metricValue(metric: ExecutiveMetric) {
  if (metric.key === 'stock_value' && !metric.amounts?.length && metric.unvalued) return 'Cost missing';
  if (metric.amounts) {
    if (!metric.amounts.length) return 'No activity';
    const first = metric.amounts[0]!;
    return money(first.amount, first.currency);
  }
  if (metric.active !== undefined) return `${formatCount.format(metric.active)} of ${formatCount.format(metric.count)}`;
  return formatCount.format(metric.count);
}

function metricNote(metric: ExecutiveMetric) {
  if (metric.key === 'stock_value') return metric.unvalued
    ? `${formatCount.format(metric.unvalued)} ${metric.unvalued === 1 ? 'balance' : 'balances'} missing approved cost`
    : 'Approved acquisition cost';
  if (metric.key === 'nif_health') return 'Production configurations active';
  if (metric.day_only) return 'Selected reporting date';
  return 'Current snapshot';
}

export function ExecutiveDashboard({ csrfToken, tenantId, scopePending = false, onNavigate }: ExecutiveDashboardProps) {
  const [requestedDate, setRequestedDate] = useState('');
  const [update, setUpdate] = useState(0);
  const [last, setLast] = useState<ExecutiveSnapshot>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [group, setGroup] = useState<(typeof groups)[number]>('At a glance');
  const [selected, setSelected] = useState('');
  const [notice, setNotice] = useState('');
  const activeMetric = last?.metrics.find((metric) => metric.key === selected);
  const reload = () => setUpdate((value) => value + 1);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    void loadExecutiveSnapshot(tenantId, requestedDate, controller.signal).then((next) => {
      if (!controller.signal.aborted && next.tenant_id === tenantId) setLast(next);
    }).catch(() => {
      if (!controller.signal.aborted) setError('Could not update the Executive Dashboard.');
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [requestedDate, tenantId, update]);

  const snapshot = last?.tenant_id === tenantId ? last : undefined;
  const metrics = snapshot?.metrics ?? [];
  const list = useLocalList(metrics.filter((metric) => group === 'All metrics' || metric.group === group),
    (metric) => `${metric.title} ${metric.source}`);
  const urgent = metrics.filter((metric) => metric.priority && metric.count > 0 && !primary.includes(metric.key));
  const displayed = group === 'At a glance' ? primary.flatMap((key) => metrics.filter((metric) => metric.key === key)) : list.rows;
  const blocked = scopePending || (loading && !!requestedDate && requestedDate !== snapshot?.date);
  const open = (key: string) => { setNotice(''); setSelected(key); };
  const chooseGroup = (value: (typeof groups)[number]) => { setGroup(value); list.setSearch(''); };

  return <section className="executive-dashboard" aria-label="Executive Dashboard">
    <header className="executive-header">
      <div className="executive-heading">
        <h1>Executive Dashboard</h1>
        {snapshot ? <p><Icon name="building" /> {snapshot.tenant_name}{snapshot.demo ? <span className="executive-demo">Demo workspace</span> : null}</p> : null}
      </div>
      <div className="executive-controls">
        {snapshot ? <label className="executive-date"><span>Reporting date</span>
          <input type="date" max={snapshot.today} value={requestedDate || snapshot.date} onChange={(event) => setRequestedDate(event.target.value)} disabled={scopePending} />
        </label> : null}
        <button className="secondary-button" type="button" disabled={scopePending || loading} onClick={reload}>
          <Icon className={loading ? 'spin' : ''} name="refresh" /> {scopePending ? 'Switching…' : loading ? 'Loading…' : 'Refresh'}
        </button>
      </div>
    </header>
    {snapshot ? <div className="executive-time">
      <span>Reporting time zone <strong>{snapshot.time_zone}</strong></span>
      <span>Updated <time dateTime={snapshot.generated_at}>{formatDateTime(snapshot.generated_at)}</time></span>
    </div> : null}
    {error ? <div className="overview-dialog-error executive-feedback" role="alert">
      <span>{error}{snapshot ? ` Showing the last verified snapshot for ${calendarDate(snapshot.date)}.` : ''}</span>
      <button className="secondary-button" type="button" onClick={reload}>Try again</button>
    </div> : null}
    {notice ? <p className="overview-state executive-feedback" role="status"><Icon name="check" /> {notice}</p> : null}
    {!snapshot && !error ? <p className="overview-state" role="status">Loading operational metrics…</p> : null}
    {snapshot ? <>
      <nav className="executive-groups" aria-label="Metric groups">
        {groups.map((value) => <button type="button" className="executive-group" aria-pressed={group === value} key={value}
          disabled={scopePending} onClick={() => chooseGroup(value)}>{value}</button>)}
      </nav>

      {group === 'All metrics' ? <ListSearch label="Find a metric" value={list.search} onChange={list.setSearch} /> : null}
      {displayed.length ? <div className="executive-grid" aria-label={group === 'At a glance' ? 'Headline metrics' : group}>
        {displayed.map((metric) => <button className="executive-card" id={`executive-metric-${metric.key}`} data-group={metric.group}
          key={metric.key} type="button" aria-haspopup="dialog" disabled={blocked} onClick={() => open(metric.key)}>
          <span className="executive-card-head"><span className="executive-icon"><Icon name={icons[metric.group] ?? 'overview'} /></span><strong>{metric.title}</strong><Icon name="arrow" /></span>
          {metric.amounts && metric.amounts.length > 1 ? <span className="executive-card-value executive-card-currency">
            {metric.amounts.slice(0, 2).map((item) => <b key={item.currency}>{money(item.amount, item.currency)}</b>)}
            {metric.amounts.length > 2 ? <small>+{formatCount.format(metric.amounts.length - 2)} currencies</small> : null}
          </span> : <b className="executive-card-value">{metricValue(metric)}</b>}
          <small>{metricNote(metric)}</small>
        </button>)}
      </div> : <p className="overview-state" role="status">No metrics match your search.</p>}
      {group !== 'At a glance' ? <ListPagination page={list.page} count={list.count} onPage={list.setPage} /> : null}
      {group === 'At a glance' ? <section className="executive-priority" aria-labelledby="exec-priority-heading">
        <header><h2 id="exec-priority-heading">Priority queues</h2><button className="secondary-button" type="button" onClick={() => chooseGroup('All metrics')}>Browse all metrics <Icon name="arrow" /></button></header>
        {urgent.length ? <div className="executive-priority-grid">{urgent.map((metric) =>
          <button className="executive-queue" id={`executive-metric-${metric.key}`} key={metric.key} type="button" aria-haspopup="dialog" disabled={blocked} onClick={() => open(metric.key)}>
            <Icon name={icons[metric.group] ?? 'alert'} /><span>{metric.title}</span><b>{formatCount.format(metric.count)}</b><Icon name="chevron" />
          </button>)}</div> : <p className="overview-state"><Icon name="check" /> No open work in these priority queues.</p>}
      </section> : null}
    </> : null}
    {snapshot && activeMetric && <ExecutiveMetricDialog key={`${snapshot.tenant_id}:${snapshot.date}:${activeMetric.key}`}
      csrfToken={csrfToken} metric={activeMetric} snapshot={snapshot} onNavigate={onNavigate} onClose={() => setSelected('')}
      onAcknowledged={() => { setNotice('Acknowledgement recorded.'); reload(); }} />}
  </section>;
}

interface ExecutiveMetricDialogProps {
  readonly csrfToken: string;
  readonly metric: ExecutiveMetric;
  readonly snapshot: ExecutiveSnapshot;
  readonly onNavigate: OpenWorkflow;
  readonly onClose: () => void;
  readonly onAcknowledged: () => void;
}

function ExecutiveMetricDialog({ csrfToken, metric, snapshot, onNavigate, onClose, onAcknowledged }: ExecutiveMetricDialogProps) {
  const [notice, setNotice] = useState<ExecutiveRecord>();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const active = useRef(false);
  const queue = useWorkspacePage(loadExecutivePage, snapshot.tenant_id, `${metric.key}:${snapshot.date}`, Date.parse(snapshot.generated_at));
  const pageCount = queue.data ? Math.max(1, Math.ceil(queue.data.count / WORKSPACE_PAGE_SIZE)) : queue.page;
  useEffect(() => {
    if (queue.page > pageCount) queue.setPage(pageCount);
  }, [pageCount, queue.page, queue.setPage]);

  async function perform(key: string, work: () => Promise<void>, completed: () => void, failure: string) {
    if (active.current) return;
    active.current = true;
    setBusy(key);
    setError('');
    try { await work(); completed(); }
    catch { setError(failure); }
    finally { active.current = false; setBusy(''); }
  }

  const navigate = (record?: ExecutiveRecord, href = metric.href) => {
    const scope = record?.tenant_id || snapshot.tenant_id;
    const target = metric.key === 'revenue' ? `${href}?${new URLSearchParams({ from: snapshot.period_start, to: snapshot.period_end })}` : href;
    void perform(record?.id ?? 'workflow', () => onNavigate(target, scope), onClose, 'Could not open the workflow. Try again.');
  };
  const acknowledge = (record: ExecutiveRecord) => void perform(record.id, async () => {
    await acknowledgeExecutiveNotification(record.id, record.tenant_id || snapshot.tenant_id, csrfToken);
  }, () => {
    setNotice(undefined);
    queue.retry();
    onAcknowledged();
  }, 'Could not acknowledge the notification. Try again.');

  const rowLink = !snapshot.tenant_id && metric.href && !['recalls', 'nif_health'].includes(metric.key);
  const scopeLink = metric.href && (snapshot.tenant_id || ['recalls', 'nif_health'].includes(metric.key));
  const amounts = metric.amounts?.map((entry) => <span key={entry.currency}>{money(entry.amount, entry.currency)}</span>);
  return <>
    {createPortal(<IntakeModal title={metric.title} icon={icons[metric.group] ?? 'docs'}
      description={metric.day_only ? `${snapshot.tenant_name} · ${calendarDate(snapshot.date)}` : `${snapshot.tenant_name} · Current snapshot`}
      className="overview-dialog executive-dialog" initialFocus="heading" returnFocusId={`executive-metric-${metric.key}`} busy={!!busy && !notice} onClose={onClose}>
      <div className="overview-dialog-body">
        <div className="executive-basis">
          <strong>{metric.source}</strong><p>{metric.basis}</p>
          {amounts?.length ? <div className="executive-currency-totals">{amounts}</div> : null}
          {metric.unvalued ? <p>{formatCount.format(metric.unvalued)} balances have no approved cost.</p> : null}
          {metric.key === 'revenue' ? <p>{formatCount.format(metric.count)} settlement and refund events · grouped by tenant and currency</p> : null}
        </div>
        <div className="overview-list-controls">
          <ListSearch label={metric.key === 'revenue' ? 'Find tenant or currency' : 'Search records'} value={queue.search} onChange={queue.setSearch} />
          <span className="overview-result-count" role="status">{queue.count === undefined ? '' : `${formatCount.format(queue.count)} ${queue.count === 1 ? 'record' : 'records'}`}</span>
        </div>
        {queue.data === undefined ? <p className="overview-state" role="status">Loading records…</p>
          : queue.data === null ? <div className="overview-dialog-error" role="alert">Could not load the records.
            <button className="secondary-button" type="button" onClick={queue.retry}>Try again</button>
          </div> : queue.data.rows.length > 0 ? <ul className="overview-dialog-list">
            {queue.data.rows.map((row) => <li key={row.id} className="executive-record">
              <div className="executive-record-name">
                <strong>{row.reference}</strong>
                {[!snapshot.tenant_id && row.tenant_name !== row.reference ? row.tenant_name : '', row.context, row.location].filter(Boolean).length ?
                  <small>{[!snapshot.tenant_id && row.tenant_name !== row.reference ? row.tenant_name : '', row.context, row.location].filter(Boolean).join(' · ')}</small> : null}
                {row.batch ? <small>Batch {row.batch}</small> : null}
                {row.detail && metric.key !== 'platform_notifs' ? <small>{row.detail}</small> : null}
                {row.gross !== undefined && row.refunds !== undefined ? <small>Gross {money(row.gross, row.reference)} · Refunds {money(row.refunds, row.reference)}</small> : null}
              </div>
              <div className="executive-record-state">
                {row.amount !== undefined ? <strong>{row.amount === null ? 'Cost missing' : money(row.amount, row.currency || row.reference)}</strong> : null}
                {row.status ? <StatusBadge value={row.status} /> : null}
                {row.date ? <time dateTime={row.date}>{row.date.includes('T') ? formatDateTime(row.date) : calendarDate(row.date)}</time> : null}
              </div>
              {metric.key === 'platform_notifs' ? <button type="button" className="secondary-button" aria-haspopup="dialog" disabled={!!busy} onClick={() => { setError(''); setNotice(row); }}>Review</button> : null}
              {rowLink && row.tenant_id ? <button type="button" className="secondary-button" disabled={!!busy} onClick={() => navigate(row)}>
                {busy === row.id ? 'Opening…' : 'Open workflow'} <Icon name="arrow" />
              </button> : null}
            </li>)}
          </ul> : <p className="overview-state" role="status">{queue.search.trim() ? 'No records match your search.' : 'No records in this scope.'}</p>}
        <ListPagination page={queue.page} count={queue.count} onPage={queue.setPage} />
        {!notice && error ? <p className="overview-dialog-error" role="alert">{error}</p> : null}
      </div>
      {scopeLink ? <footer className="overview-dialog-footer">
        {metric.key === 'revenue' ? <button className="secondary-button" type="button" disabled={!!busy}
          onClick={() => navigate(undefined, '#reports/sales-refunds')}>Open refunds report</button> : null}
        <button className="primary-button" type="button" disabled={!!busy}
        onClick={() => navigate()}>{busy ? 'Opening…' : metric.action} <Icon name="arrow" /></button></footer> : null}
    </IntakeModal>, document.body)}
    {notice ? createPortal(<IntakeModal title="Review operational notification" description={notice.tenant_name || 'Platform'}
      icon="alert" className="overview-dialog executive-notice-dialog" initialFocus="heading" busy={!!busy} onClose={() => { setNotice(undefined); setError(''); }}>
      <div className="overview-dialog-body">
        <div className="executive-basis"><strong>{notice.reference}</strong><p>{notice.message || 'No additional details recorded.'}</p></div>
        <div className="executive-notice-meta"><StatusBadge value={notice.status} /><span>{titleCase(notice.context)}</span>
          {notice.date ? <time dateTime={notice.date}>{formatDateTime(notice.date)}</time> : null}</div>
        <p className="overview-state">Acknowledgement records your review. Follow-up actions remain in their respective workspaces.</p>
        {error ? <p className="overview-dialog-error" role="alert">{error}</p> : null}
      </div>
      <footer className="overview-dialog-footer">
        <button type="button" className="secondary-button" disabled={!!busy} onClick={() => { setNotice(undefined); setError(''); }}>Back</button>
        <button type="button" className="primary-button" disabled={!!busy} onClick={() => acknowledge(notice)}>
          <Icon name="check" /> {busy ? 'Acknowledging…' : 'Acknowledge'}
        </button>
      </footer>
    </IntakeModal>, document.body) : null}
  </>;
}
