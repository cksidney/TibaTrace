import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { formatDecimal } from '@dawatrace/shared/money.js';
import {
  CLAIM_STATES, formatMoney, loadApprovedUnpaidClaims, loadClaims, loadClaimsAwaitingDecision,
  loadClaimsNeedingAttention, loadCoverages, loadInsurers, loadRejections, loadRemittances,
} from './api.js';
import type { ClaimFilters, InsuranceClaim } from './api.js';
import { ClaimIntakeDialog, InsurerDialog, InsuranceCoverageSetupDialog } from './InsuranceDialogs.js';
import { Icon } from './icons.js';
import type { IconName } from './icons.js';
import { IntakeModal } from './IntakeModal.js';
import { LocalSearchTable } from './SearchableList.js';
import { formatDateTime, StatusBadge, titleCase } from './WorkspaceDisplay.js';
import './InsuranceWorkspace.css';

const sections = {
  attention: { title: 'Claims needing attention', hint: 'Validation failures, rejections and information requests', icon: 'alert' },
  awaiting: { title: 'Awaiting insurer decision', hint: 'Submitted claims pending adjudication', icon: 'activity' },
  unpaid: { title: 'Approved and unpaid', hint: 'Approved claims with payment pending', icon: 'check' },
  register: { title: 'Claims register', hint: 'Search and filter claims across all stages', icon: 'docs' },
  rejections: { title: 'Unresolved rejections', hint: 'Reasons and next actions recorded by the insurer', icon: 'alert' },
  remittances: { title: 'Remittances', hint: 'Payment references and unmatched lines', icon: 'overview' },
  coverages: { title: 'Member coverages', hint: 'Validity, benefit balances and patient contribution', icon: 'users' },
  insurers: { title: 'Configured insurers', hint: 'Environments and adapter availability', icon: 'building' },
} satisfies Record<string, { title: string; hint: string; icon: IconName }>;

type Section = keyof typeof sections;
type Form = 'claim' | 'coverage' | 'insurer';
type Loader<T> = (tenantId: string, signal: AbortSignal) => Promise<readonly T[]>;

function useInsuranceList<T>(load: Loader<T>, tenantId: string, refresh: number) {
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ refresh: number; retry: number; rows: readonly T[] | null }>();
  useEffect(() => {
    const controller = new AbortController();
    const update = (rows: readonly T[] | null) => { if (!controller.signal.aborted) setResult({ refresh, retry, rows }); };
    void load(tenantId, controller.signal).then(update).catch(() => update(null));
    return () => controller.abort();
  }, [load, tenantId, refresh, retry]);
  return {
    rows: result?.refresh === refresh && result.retry === retry ? result.rows : undefined,
    retry: () => setRetry((value) => value + 1),
  };
}

function ListResult<T>({ rows, label, retry, children }: {
  readonly rows: readonly T[] | null | undefined;
  readonly label: string;
  readonly retry: () => void;
  readonly children: (rows: readonly T[]) => ReactNode;
}) {
  if (rows === undefined) return <p className="pricing-message" role="status">Loading {label}…</p>;
  if (rows === null) return <div className="pricing-load-error" role="alert"><span>Could not load {label}.</span><button className="secondary-button" type="button" onClick={retry}>Try again</button></div>;
  return children(rows);
}

// Keep decimal cents exact and report each currency in its own total.
function receivableTotals(claims: readonly InsuranceClaim[]) {
  const cents = new Map<string, bigint>();
  for (const claim of claims) {
    const currency = claim.currency || 'KES';
    const amount = formatDecimal(claim.outstanding_amount);
    if (amount) cents.set(currency, (cents.get(currency) ?? 0n) + BigInt(amount.replace('.', '')));
  }
  if (!cents.size) return [formatMoney('0.00')];
  return [...cents.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([currency, amount]) => {
    const digits = String(amount < 0n ? -amount : amount).padStart(3, '0');
    return formatMoney(`${amount < 0n ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`, currency);
  });
}

function sectionFromHash(): Section | null {
  const [view, section] = window.location.hash.split('/');
  return view === '#insurance' && section && Object.hasOwn(sections, section) ? section as Section : null;
}

export function InsuranceWorkspace({ csrfToken, tenantId, tenantName }: {
  readonly csrfToken: string;
  readonly tenantId: string;
  readonly tenantName: string;
}) {
  const [refresh, setRefresh] = useState(0);
  const [section, setSection] = useState(sectionFromHash);
  const [form, setForm] = useState<Form | null>(null);
  const [claim, setClaim] = useState<InsuranceClaim | null>(null);
  const [notice, setNotice] = useState('');
  const awaiting = useInsuranceList(loadClaimsAwaitingDecision, tenantId, refresh);
  const unpaid = useInsuranceList(loadApprovedUnpaidClaims, tenantId, refresh);
  const attention = useInsuranceList(loadClaimsNeedingAttention, tenantId, refresh);
  const queues = { awaiting, unpaid, attention };
  const loading = Object.values(queues).some((queue) => queue.rows === undefined);
  const selected = section ? sections[section] : null;
  const closeForm = () => setForm(null);
  const reload = () => setRefresh((value) => value + 1);
  const saved = (message: string) => { closeForm(); setNotice(message); reload(); };

  useEffect(() => {
    const navigate = () => { setSection(sectionFromHash()); setForm(null); setClaim(null); };
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, []);

  const closeSection = () => {
    if (sectionFromHash()) window.history.replaceState(window.history.state, '', '#insurance');
    setSection(null);
  };
  const openForm = (next: Form) => { setNotice(''); setForm(next); };
  const message = notice ? <p className="insurance-feedback" role="status"><Icon name="check" /> {notice}</p> : null;
  return <div className="compact-workspace insurance-workspace">
    <header className="panel compact-workspace-header">
      <div><h1>Insurance &amp; Claims</h1>{tenantName ? <p className="insurance-scope"><Icon name="building" /> {tenantName}</p> : null}</div>
      <div className="compact-dialog-actions">
        <button className="secondary-button" type="button" disabled={loading} onClick={reload}><Icon name="refresh" /> {loading ? 'Refreshing…' : 'Refresh'}</button>
        <button className="secondary-button" type="button" aria-haspopup="dialog" onClick={() => openForm('coverage')}>Set up member coverage</button>
        <button className="primary-button" type="button" aria-haspopup="dialog" onClick={() => openForm('claim')}><Icon name="plus" /> Create draft claim</button>
      </div>
    </header>
    {!section && !form ? message : null}
    <section className="insurance-queues" aria-label="Claims queues">
      {(['attention', 'awaiting', 'unpaid'] as const).map((key) => {
        const item = sections[key];
        const rows = queues[key].rows;
        return <button id={`insurance-${key}`} key={key} className="insurance-queue" data-attention={key === 'attention' && Boolean(rows?.length)} aria-haspopup="dialog" type="button" onClick={() => setSection(key)}>
          <span className="insurance-queue-heading"><span><Icon name={item.icon} /></span><b>{rows?.length ?? '—'}</b><Icon name="arrow" /></span>
          <strong>{item.title}</strong><small>{rows === null ? 'Data unavailable' : item.hint}</small>
        </button>;
      })}
      <article className="insurance-queue insurance-receivable">
        <span className="insurance-queue-heading"><span><Icon name="building" /></span><strong>Outstanding receivable</strong></span>
        <div>{unpaid.rows ? receivableTotals(unpaid.rows).map((total) => <b key={total}>{total}</b>) : <b>—</b>}</div>
        <small>{unpaid.rows === null ? 'Data unavailable' : 'Remaining balance on approved claims'}</small>
      </article>
    </section>
    <section className="panel insurance-tools" aria-labelledby="insurance-workspace-tools">
      <h2 id="insurance-workspace-tools">Claims and insurance records</h2>
      <div>
        {(['register', 'rejections', 'remittances', 'coverages', 'insurers'] as const).map((key) => {
          const item = sections[key];
          return <button id={`insurance-${key}`} key={key} className="insurance-tool" type="button" aria-haspopup="dialog" onClick={() => setSection(key)}>
            <Icon name={item.icon} /><span><strong>{item.title}</strong><small>{item.hint}</small></span><Icon name="chevron" />
          </button>;
        })}
      </div>
    </section>
    {section && selected ? createPortal(
      <IntakeModal key={section} className="insurance-browser" title={selected.title} icon={selected.icon} initialFocus="heading" returnFocusId={`insurance-${section}`} onClose={closeSection}>
        <div className="insurance-dialog-body">
          {!form ? message : null}
          {section === 'attention' || section === 'awaiting' || section === 'unpaid' ? <ListResult {...queues[section]} label={selected.title.toLowerCase()}>
            {(rows) => <ClaimsTable rows={rows} label={selected.title} onOpen={setClaim} />}
          </ListResult> : section === 'register' ? <ClaimsRegister tenantId={tenantId} refresh={refresh} onOpen={setClaim} /> :
            <InsuranceRecords section={section} tenantId={tenantId} refresh={refresh} onConfigure={() => openForm('insurer')} />}
        </div>
      </IntakeModal>, document.body,
    ) : null}
    {claim ? createPortal(<ClaimDetails claim={claim} onClose={() => setClaim(null)} />, document.body) : null}
    {form ? createPortal(
      form === 'claim' ? <ClaimIntakeDialog csrfToken={csrfToken} onClose={closeForm} tenantId={tenantId}
        onCreated={(draft) => saved(`Draft ${draft.claim_number} created for ${formatMoney(draft.claimed_gross_amount, draft.currency)}. It is ready for review.`)} /> :
        form === 'coverage' ? <InsuranceCoverageSetupDialog csrfToken={csrfToken} onClose={closeForm} tenantId={tenantId}
          onCreated={() => saved('Member coverage and insurer item codes saved.')} /> :
          <InsurerDialog csrfToken={csrfToken} onClose={closeForm} tenantId={tenantId} onCreated={(name) => saved(`${name} configuration saved.`)} />,
      document.body,
    ) : null}
  </div>;
}

const claimFilters = [
  { key: 'submission_state', label: 'Submission', values: CLAIM_STATES.submission },
  { key: 'adjudication_state', label: 'Adjudication', values: CLAIM_STATES.adjudication },
  { key: 'payment_state', label: 'Payment', values: CLAIM_STATES.payment },
] as const;

function ClaimsRegister({ tenantId, refresh, onOpen }: { readonly tenantId: string; readonly refresh: number; readonly onOpen: (claim: InsuranceClaim) => void }) {
  const [filters, setFilters] = useState<ClaimFilters>({});
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ filters: ClaimFilters; refresh: number; retry: number; rows: readonly InsuranceClaim[] | null }>();
  useEffect(() => {
    const controller = new AbortController();
    const update = (rows: readonly InsuranceClaim[] | null) => { if (!controller.signal.aborted) setResult({ filters, refresh, retry, rows }); };
    void loadClaims(tenantId, filters, controller.signal).then(update).catch(() => update(null));
    return () => controller.abort();
  }, [tenantId, filters, refresh, retry]);
  return <>
    <div className="insurance-register-filters">
      {claimFilters.map(({ key, label, values }) => <label className="business-field" key={key}><span>{label}</span>
        <select value={filters[key] ?? ''} onChange={(event) => setFilters({ ...filters, [key]: event.target.value })}>
          <option value="">All</option>{values.map((value) => <option key={value} value={value}>{titleCase(value)}</option>)}
        </select>
      </label>)}
      <button className="secondary-button" type="button" disabled={!Object.values(filters).some(Boolean)} onClick={() => setFilters({})}>Clear filters</button>
    </div>
    <ListResult label="the claims register" rows={result?.filters === filters && result.refresh === refresh && result.retry === retry ? result.rows : undefined} retry={() => setRetry((value) => value + 1)}>
      {(rows) => <ClaimsTable rows={rows} label="Claims register" onOpen={onOpen} />}
    </ListResult>
  </>;
}

function ClaimsTable({ rows, label, onOpen }: { readonly rows: readonly InsuranceClaim[]; readonly label: string; readonly onOpen: (claim: InsuranceClaim) => void }) {
  return <LocalSearchTable columns={['Claim', 'Insurer', 'Submission', 'Adjudication', 'Payment', 'Outstanding']} label={label} empty="No claims in this view." rows={rows} rowKey={(row) => row.id}
    searchText={(row) => [row.claim_number, row.insurer_code, row.membership_number, titleCase(row.submission_state), titleCase(row.adjudication_state), titleCase(row.payment_state)].join(' ')}
    renderRow={(row) => <>
      <td><button className="insurance-record-link" type="button" aria-haspopup="dialog" onClick={() => onOpen(row)}>{row.claim_number}</button></td>
      <td>{row.insurer_code}</td><td><StatusBadge value={row.submission_state} /></td><td><StatusBadge value={row.adjudication_state} /></td><td><StatusBadge value={row.payment_state} /></td>
      <td className="pricing-number"><strong>{formatMoney(row.outstanding_amount, row.currency)}</strong></td>
    </>} />;
}

function ClaimDetails({ claim, onClose }: { readonly claim: InsuranceClaim; readonly onClose: () => void }) {
  const states = [ ['Submission', claim.submission_state], ['Adjudication', claim.adjudication_state], ['Payment', claim.payment_state], ['Reconciliation', claim.reconciliation_state] ];
  const amounts = [ ['Claimed', claim.claimed_gross_amount], ['Approved', claim.approved_amount], ['Patient copay', claim.patient_copay_amount],
    ['Insurer payable', claim.insurer_payable_amount], ['Received', claim.paid_amount], ['Outstanding', claim.outstanding_amount] ];
  return <IntakeModal title={`Claim ${claim.claim_number}`} icon="docs" initialFocus="heading" className="insurance-browser insurance-claim-details" onClose={onClose}>
    <div className="insurance-dialog-body">
      <dl className="insurance-facts"><div><dt>Insurer</dt><dd>{claim.insurer_code}</dd></div><div><dt>Membership</dt><dd>{claim.membership_number || '—'}</dd></div></dl>
      <dl className="insurance-facts">{states.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ? <StatusBadge value={value} /> : '—'}</dd></div>)}</dl>
      <dl className="insurance-facts insurance-amounts">{amounts.map(([label, amount]) => <div key={label}><dt>{label}</dt><dd>{formatMoney(amount, claim.currency)}</dd></div>)}</dl>
      <footer><button className="secondary-button" onClick={onClose} type="button">Close</button></footer>
    </div>
  </IntakeModal>;
}

const loadUnresolvedRejections = (tenantId: string, signal: AbortSignal) => loadRejections(tenantId, true, signal);

type Records = Exclude<Section, 'attention' | 'awaiting' | 'unpaid' | 'register'>;
type RecordProps = { readonly tenantId: string; readonly refresh: number };

function InsuranceRecords({ section, onConfigure, ...scope }: RecordProps & { readonly section: Records; readonly onConfigure: () => void }) {
  switch (section) {
    case 'insurers': return <Insurers {...scope} onConfigure={onConfigure} />;
    case 'coverages': return <Coverages {...scope} />;
    case 'rejections': return <Rejections {...scope} />;
    case 'remittances': return <Remittances {...scope} />;
  }
}

function Insurers({ tenantId, refresh, onConfigure }: RecordProps & { readonly onConfigure: () => void }) {
  const data = useInsuranceList(loadInsurers, tenantId, refresh);
  return <ListResult {...data} label="insurers">{(rows) => <LocalSearchTable label="Insurers" empty="No insurers are configured for this pharmacy." rows={rows} rowKey={(row) => row.id}
    actions={<button className="primary-button" type="button" aria-haspopup="dialog" onClick={onConfigure}><Icon name="plus" /> Configure insurer</button>}
    columns={['Insurer', 'Adapter', 'Environment', 'Status', 'Adapter availability']}
    searchText={(row) => [row.code, row.name, titleCase(row.integration_adapter), row.environment, row.status].join(' ')}
    renderRow={(row) => <><td><strong>{row.name}</strong><small className="row-detail"><code>{row.code}</code></small></td><td>{titleCase(row.integration_adapter)}</td>
      <td>{titleCase(row.environment)}</td><td><StatusBadge value={row.status} /></td><td>{row.adapter_registered ? 'Registered' : 'Unavailable'}</td></>} />}</ListResult>;
}

function Coverages({ tenantId, refresh }: RecordProps) {
  const data = useInsuranceList(loadCoverages, tenantId, refresh);
  return <ListResult {...data} label="member coverages">{(rows) => <LocalSearchTable label="Member coverages" empty="No member coverages are recorded." rows={rows} rowKey={(row) => row.id}
    columns={['Membership', 'Relationship', 'Validity', 'Remaining benefit', 'Patient contribution', 'Status']}
    searchText={(row) => [row.membership_number, row.relationship, row.valid_from, row.valid_to, row.status].join(' ')}
    renderRow={(row) => <><td><code>{row.membership_number}</code></td><td>{titleCase(row.relationship)}</td><td>{row.valid_from} – {row.valid_to || 'Ongoing'}</td>
      <td className="pricing-number">{formatMoney(row.remaining_limit)}</td><td>{formatMoney(row.copay_amount)} copay<small className="row-detail">{row.coinsurance_percentage}% coinsurance</small></td><td><StatusBadge value={row.status} /></td></>} />}</ListResult>;
}

function Rejections({ tenantId, refresh }: RecordProps) {
  const data = useInsuranceList(loadUnresolvedRejections, tenantId, refresh);
  return <ListResult {...data} label="unresolved rejections">{(rows) => <LocalSearchTable label="Unresolved rejections" empty="There are no unresolved rejections." rows={rows} rowKey={(row) => row.id}
    columns={['Claim', 'Reason', 'Resubmission', 'Next action']}
    searchText={(row) => [row.claim_number, row.rejection_code, row.reason_description, row.operator_action].join(' ')}
    renderRow={(row) => <><td><code>{row.claim_number}</code><small className="row-detail">{formatDateTime(row.created_at)}</small></td>
      <td className="insurance-wrap"><code>{row.rejection_code}</code><small className="row-detail">{row.reason_description}</small></td>
      <td><StatusBadge value={row.resubmission_eligible ? 'Eligible' : 'Final'} tone={row.resubmission_eligible ? 'active' : 'warning'} /></td>
      <td className="insurance-wrap">{row.operator_action || 'Review claim data'}</td></>} />}</ListResult>;
}

function Remittances({ tenantId, refresh }: RecordProps) {
  const data = useInsuranceList(loadRemittances, tenantId, refresh);
  return <ListResult {...data} label="remittances">{(rows) => <LocalSearchTable label="Remittances" empty="No remittances have been recorded." rows={rows} rowKey={(row) => row.id}
    columns={['Remittance', 'Insurer', 'Remitted', 'Payment reference', 'Date', 'Unmatched lines', 'Status']}
    searchText={(row) => [row.remittance_number, row.insurer_code, row.payment_reference, row.remittance_date, titleCase(row.status)].join(' ')}
    renderRow={(row) => <><td><code>{row.remittance_number}</code></td><td>{row.insurer_code}</td><td className="pricing-number">{formatMoney(row.total_remitted_amount)}</td>
      <td><code>{row.payment_reference || '—'}</code></td><td>{row.remittance_date}</td><td>{row.unmatched_lines > 0 ? <StatusBadge value={`${row.unmatched_lines} unmatched`} tone="warning" /> : '0'}</td>
      <td><StatusBadge value={row.status} /></td></>} />}</ListResult>;
}
