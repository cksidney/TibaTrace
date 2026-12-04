import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AttentionItem, HQOverview } from './api.js';
import { loadOverviewQueue, WORKSPACE_PAGE_SIZE } from './api.js';
import { Icon } from './icons.js';
import type { IconName } from './icons.js';
import { IntakeModal } from './IntakeModal.js';
import { canOpenHqDestination } from './navigationAccess.js';
import { OverviewTelemetry } from './OverviewTelemetry.js';
import { ListPagination, ListSearch, useLocalList, useWorkspacePage } from './SearchableList.js';
import { formatDateTime, StatusBadge } from './WorkspaceDisplay.js';
import './OverviewWorkspace.css';

const formatCount = new Intl.NumberFormat('en-KE');
const signalIcons: Record<string, IconName> = {
  recalls: 'shield', 'missing-z': 'alert', 'quality-holds': 'inventory', prescriptions: 'clinical',
  'sales-orders': 'store', 'purchase-orders': 'docs', 'open-tills': 'activity',
};
const metricIcons: Readonly<Record<string, IconName>> = {
  navy: 'building', teal: 'patients', amber: 'clinical', violet: 'inventory',
};

export interface OverviewShortcut {
  readonly href: string;
  readonly title: string;
  readonly description: string;
  readonly icon: IconName;
}

export function attentionSignals(overview: HQOverview) {
  return overview.attention_items.filter((signal) => signal.tone !== 'teal' && signal.value > 0
    && !!signal.href && canOpenHqDestination(overview, signal.href));
}

type GoToWorkflow = (href: string, tenantId?: string) => Promise<void>;
type OverviewDialog = 'attention' | 'records' | 'workspaces' | 'telemetry';

export function OverviewWorkspace({ overview, shortcuts, refreshing, scopePending, onRefresh, onOpen }: {
  readonly overview: HQOverview;
  readonly shortcuts: readonly OverviewShortcut[];
  readonly refreshing: boolean;
  readonly scopePending: boolean;
  readonly onRefresh: () => Promise<void>;
  readonly onOpen: GoToWorkflow;
}) {
  const [dialog, setDialog] = useState<OverviewDialog | null>(null);
  const [selectedQueue, setSelectedQueue] = useState<string>();
  const signals = attentionSignals(overview);
  const openAttention = (key?: string) => { setSelectedQueue(key); setDialog('attention'); };
  const close = () => setDialog(null);
  const availableShortcuts = shortcuts.filter((link) => canOpenHqDestination(overview, link.href));
  const showMore = overview.data_summary.length > 0 || availableShortcuts.length > 0 || overview.is_platform_owner;

  return <div className="overview-workspace">
    <header className="overview-heading">
      <div>
        <h1>Overview</h1>
        <p><Icon name="building" /> {overview.tenant_name}</p>
      </div>
      <div className="overview-heading-actions">
        <span className="overview-updated">Updated <time dateTime={overview.generated_at}>{formatDateTime(overview.generated_at)}</time></span>
        <button className="secondary-button" disabled={refreshing} type="button" onClick={() => void onRefresh()}>
          <Icon className={refreshing ? 'spin' : ''} name="refresh" /> {scopePending ? 'Switching workspace…' : refreshing ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>
    </header>

    {overview.metrics.length > 0 ? <section aria-label="Overview totals" className="overview-metric-grid">
      {overview.metrics.map((metric) => {
        const href = metric.href && canOpenHqDestination(overview, metric.href) ? metric.href : '';
        const content = <>
          <span className="overview-metric-top"><Icon name={metricIcons[metric.accent] ?? 'overview'} />{metric.label}</span>
          <strong>{formatCount.format(metric.value)}</strong>
          <small>{metric.detail}</small>
        </>;
        if (metric.queue) return <button key={metric.label} className="overview-metric" data-tone={metric.accent} type="button" disabled={scopePending}
          aria-haspopup="dialog" onClick={() => openAttention(metric.queue)}>{content}<Icon className="overview-metric-arrow" name="arrow" /></button>;
        if (href) return <OverviewLink key={metric.label} className="overview-metric" tone={metric.accent} disabled={scopePending} href={href} onOpen={onOpen}>
          {content}<Icon className="overview-metric-arrow" name="arrow" />
        </OverviewLink>;
        return <div key={metric.label} className="overview-metric" data-tone={metric.accent}>{content}</div>;
      })}
    </section> : null}

    <section className="overview-attention" aria-labelledby="overview-attention-heading">
      <header>
        <div><h2 id="overview-attention-heading">Needs attention</h2><p>{signals.length ? `${signals.length} ${signals.length === 1 ? 'queue' : 'queues'} with open work` : 'Open work across your authorised queues'}</p></div>
        {signals.length ? <button type="button" className="secondary-button" disabled={scopePending} aria-haspopup="dialog" onClick={() => openAttention()}>Review queues <Icon name="arrow" /></button> : null}
      </header>
      {scopePending ? <p className="overview-state" role="status">Loading the selected workspace…</p> : signals.length > 0 ?
        <div className="overview-attention-grid">{signals.map((signal) => (
          <button className="overview-signal" data-tone={signal.tone} type="button" aria-haspopup="dialog" key={signal.key ?? signal.label}
            onClick={() => openAttention(signal.key ?? signal.label)}>
            <span className="overview-signal-icon"><Icon name={signalIcons[signal.key ?? ''] ?? 'activity'} /></span>
            <span><strong>{signal.label}</strong><small>{signal.detail}</small></span>
            <b>{formatCount.format(signal.value)}</b>
            <Icon name="chevron" className="overview-signal-arrow" />
          </button>
        ))}</div> : <p className="overview-state"><Icon name="check" /> {overview.attention_items.length ? 'No items need attention in your accessible queues.' : 'No operational queues are available to your role.'}</p>}
    </section>

    {showMore ? <section className="overview-tools" aria-label="Overview tools">
      {availableShortcuts.length ? <Tool title="Workspaces" description="Find a workspace you can open" icon="overview" disabled={scopePending} onClick={() => setDialog('workspaces')} /> : null}
      {overview.data_summary.length ? <Tool title="Record totals" description="Browse counts for this workspace" icon="database" disabled={scopePending} onClick={() => setDialog('records')} /> : null}
      {overview.is_platform_owner ? <Tool title="Service and device status" description="Review API checks and till heartbeats" icon="activity" disabled={scopePending} onClick={() => setDialog('telemetry')} /> : null}
    </section> : null}

    {dialog === 'attention' && <OverviewAttentionDialog overview={overview} initial={selectedQueue} onOpen={onOpen} onClose={close} />}
    {dialog === 'records' && <OverviewDirectory mode="records" overview={overview} shortcuts={availableShortcuts} onOpen={onOpen} onClose={close} />}
    {dialog === 'workspaces' && <OverviewDirectory mode="workspaces" overview={overview} shortcuts={availableShortcuts} onOpen={onOpen} onClose={close} />}
    {dialog === 'telemetry' && overview.is_platform_owner && <OverviewTelemetry overview={overview} onClose={close} />}
  </div>;
}

function Tool({ title, description, icon, disabled, onClick }: {
  readonly title: string; readonly description: string; readonly icon: IconName; readonly disabled: boolean; readonly onClick: () => void;
}) {
  return <button className="overview-tool" type="button" aria-haspopup="dialog" disabled={disabled} onClick={onClick}>
    <span className="overview-tool-icon"><Icon name={icon} /></span><span><strong>{title}</strong><small>{description}</small></span><Icon name="chevron" />
  </button>;
}

function OverviewLink({ href, className, children, disabled, tone, onOpen }: {
  readonly href: string; readonly className?: string; readonly children: React.ReactNode; readonly disabled?: boolean; readonly tone?: string;
  readonly onOpen: GoToWorkflow;
}) {
  if (disabled) return <span className={className} data-tone={tone}>{children}</span>;
  if (!href.startsWith('#')) return <a className={className} data-tone={tone} href={href} {...(href.startsWith('/api/') ? { target: '_blank', rel: 'noreferrer' } : {})}>{children}</a>;
  return <a className={className} data-tone={tone} href={href} onClick={(event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void onOpen(href);
  }}>{children}</a>;
}

export function OverviewAttentionDialog({ overview, initial, onOpen, onClose }: {
  readonly overview: HQOverview; readonly initial?: string | undefined; readonly onOpen: GoToWorkflow; readonly onClose: () => void;
}) {
  const signals = attentionSignals(overview);
  const [selected, setSelected] = useState(initial ?? (signals.length === 1 ? signals[0]?.key ?? signals[0]?.label : undefined));
  const signal = signals.find((item) => (item.key ?? item.label) === selected)
    ?? overview.attention_items.find((item) => item.key && item.key === selected && item.href && canOpenHqDestination(overview, item.href));
  const [pending, setPending] = useState('');
  const busy = useRef(false);
  const [failure, setFailure] = useState('');
  const changeQueue = (key?: string) => {
    setSelected(key);
    setFailure('');
    window.requestAnimationFrame(() => {
      const body = document.querySelector('.overview-alerts-dialog:not([inert]) .overview-dialog-body');
      body?.querySelector<HTMLElement>(key ? 'input' : 'button')?.focus();
    });
  };
  const go = async (href: string, tenantId?: string, reference = 'workflow') => {
    if (busy.current) return;
    busy.current = true;
    setPending(reference);
    setFailure('');
    try {
      await onOpen(href, tenantId);
      onClose();
    } catch {
      setFailure('Could not open the selected workspace. Try again.');
    } finally {
      busy.current = false;
      setPending('');
    }
  };

  return createPortal(<IntakeModal title={signal?.label ?? 'Operational notifications'} description={overview.tenant_name}
    icon={signal ? signalIcons[signal.key ?? ''] ?? 'activity' : 'alert'} className="overview-dialog overview-alerts-dialog"
    initialFocus="heading" busy={!!pending} onClose={onClose}>
    {signal?.key ? <OverviewQueue key={signal.key} overview={overview} signal={signal} pending={pending} failure={failure}
      onBack={signals.length > 1 ? () => changeQueue() : undefined} go={go} />
    : <div className="overview-dialog-body">
      {signal?.href ? <><p>{signal.detail}</p><button type="button" className="primary-button" onClick={() => void go(signal.href!)}>{signal.workflow ?? 'Open workspace'}</button></>
        : signals.length ? <ul className="overview-dialog-list">
          {signals.map((item) => <li key={item.key ?? item.label}><button className="overview-choice" type="button"
            onClick={() => changeQueue(item.key ?? item.label)}>
            <span><strong>{item.label}</strong><small>{item.detail}</small></span><b>{formatCount.format(item.value)}</b><Icon name="chevron" />
          </button></li>)}
        </ul> : <p className="overview-state"><Icon name="check" /> No items need attention in your accessible queues.</p>}
      {failure ? <p className="overview-dialog-error" role="alert">{failure}</p> : null}
    </div>}
  </IntakeModal>, document.body);
}

function OverviewQueue({ overview, signal, pending, failure, onBack, go }: {
  readonly overview: HQOverview; readonly signal: AttentionItem; readonly pending: string; readonly failure: string;
  readonly onBack: (() => void) | undefined; readonly go: (href: string, tenantId?: string, flag?: string) => Promise<void>;
}) {
  const list = useWorkspacePage(loadOverviewQueue, overview.tenant_id, signal.key, Date.parse(overview.generated_at) || 0);
  const href = signal.href ?? '';
  const qualityHref = '#operations/quality';
  const canReviewQuality = signal.key === 'quality-holds' && canOpenHqDestination(overview, qualityHref);
  const lastPage = list.data ? Math.max(1, Math.ceil(list.data.count / WORKSPACE_PAGE_SIZE)) : list.page;
  useEffect(() => {
    if (list.page > lastPage) list.setPage(lastPage);
  }, [lastPage, list.page, list.setPage]);
  return <>
    <div className="overview-dialog-body">
      <p className="overview-work-description">{signal.detail}</p>
      <div className="overview-list-controls">
        <ListSearch label="Find reference, location or status" value={list.search} onChange={list.setSearch} />
        <span role="status" className="overview-result-count">{list.count === undefined ? '' : `${formatCount.format(list.count)} ${list.count === 1 ? 'result' : 'results'}`}</span>
      </div>
      {list.data === null ? <div className="overview-dialog-error" role="alert">
        <span>Could not load the latest queue.</span><button type="button" className="secondary-button" onClick={list.retry}>Try again</button>
      </div> : list.data === undefined ? <p className="overview-state" role="status">Loading queue…</p>
        : list.data.rows.length ? <ul className="overview-dialog-list">
          {list.data.rows.map((row) => <li className="overview-work-row" key={row.id}>
            <div><strong>{row.reference}</strong><small>{[overview.is_platform_overview ? row.tenant_name : '', row.context].filter(Boolean).join(' · ')}</small></div>
            <div><StatusBadge value={row.status} /><time dateTime={row.updated_at}>{formatDateTime(row.updated_at)}</time></div>
            {overview.is_platform_overview && href ? <button type="button" className="secondary-button overview-row-open" disabled={!!pending}
              aria-label={`Open workflow for ${row.reference} in ${row.tenant_name}`} onClick={() => void go(href, row.tenant_id, row.id)}>
              {pending === row.id ? 'Opening…' : 'Open workflow'} <Icon name="arrow" />
            </button> : null}
          </li>)}
        </ul> : <p className="overview-state" role="status">{list.search.trim() ? 'No work matches your search.' : 'This queue is clear.'}</p>}
      <ListPagination count={list.count} onPage={list.setPage} page={list.page} />
      {failure ? <p className="overview-dialog-error" role="alert">{failure}</p> : null}
    </div>
    {onBack || (!overview.is_platform_overview && href) ? <footer className="overview-dialog-footer">
      {onBack ? <button type="button" className="secondary-button" disabled={!!pending} onClick={onBack}>All queues</button> : null}
      {!overview.is_platform_overview && canReviewQuality ? <button type="button" className="secondary-button" disabled={!!pending}
        onClick={() => void go(qualityHref, undefined, 'quality')}>{pending === 'quality' ? 'Opening…' : 'Review supplier batches'}</button> : null}
      {!overview.is_platform_overview && href ? <button type="button" className="primary-button" disabled={!!pending} onClick={() => void go(href)}>
        {pending ? 'Opening…' : signal.workflow ?? 'Open workflow'} <Icon name="arrow" />
      </button> : null}
    </footer> : null}
  </>;
}

function OverviewDirectory({ mode, overview, shortcuts, onOpen, onClose }: {
  readonly mode: 'records' | 'workspaces'; readonly overview: HQOverview; readonly shortcuts: readonly OverviewShortcut[];
  readonly onOpen: GoToWorkflow; readonly onClose: () => void;
}) {
  const records = mode === 'records';
  const directory = records ? overview.data_summary.map((item) => ({
    href: item.href ?? '', title: item.label, description: formatCount.format(item.value), icon: 'database' as const,
  })) : shortcuts;
  const list = useLocalList(directory, (item) => records ? item.title : `${item.title} ${item.description}`);
  return createPortal(<IntakeModal title={records ? 'Record totals' : 'Open a workspace'} description={overview.tenant_name}
    icon={records ? 'database' : 'overview'} onClose={onClose} className="overview-dialog">
    <div className="overview-dialog-body">
      <ListSearch label={records ? 'Find a record type' : 'Find a workspace'} value={list.search} onChange={list.setSearch} />
      {list.rows.length ? <ul className="overview-dialog-list">{list.rows.map((item) => {
        const href = item.href && canOpenHqDestination(overview, item.href) ? item.href : '';
        const label = <><Icon name={item.icon} /><strong>{item.title}</strong></>;
        const content = records ? <>{label}<b>{item.description}</b></> : <><Icon name={item.icon} />
          <span><strong>{item.title}</strong><small>{item.description}</small></span><Icon name={href.startsWith('/api/') ? 'external' : 'chevron'} /></>;
        return <li key={item.title}>{href ? <OverviewLink href={href} className="overview-directory-row"
          onOpen={async (destination) => { await onOpen(destination); onClose(); }}>{content}</OverviewLink>
          : <div className="overview-directory-row">{content}</div>}</li>;
      })}</ul> : <p className="overview-state" role="status">No results match your search.</p>}
      <ListPagination page={list.page} count={list.count} onPage={list.setPage} />
    </div>
  </IntakeModal>, document.body);
}
