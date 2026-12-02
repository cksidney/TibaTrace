import { useEffect, useRef, useState } from 'react';
import { HQApiError, loadHQWorkspace } from './api.js';
import type { HQBusinessAction, HQBusinessModule, HQOverview, HQWorkItem, HQWorkspaceData } from './api.js';
import { Icon } from './icons.js';
import { useIngestionWorkspace } from './IngestionWorkspace.js';
import {
  CustomerActionDialog,
  PatientIdentifiersDialog,
  PEOPLE_SECTIONS,
  PeopleDate,
  PeopleStatus,
  peopleMetric,
  PractitionerAuthorityDialog,
  PractitionerReviewDialog,
  RegistrationDialog,
} from './PeopleDialogs.js';
import type { PeopleSection } from './PeopleDialogs.js';

const sections = Object.keys(PEOPLE_SECTIONS) as PeopleSection[];
const number = new Intl.NumberFormat('en-KE');

const DIRECTORY = {
  patients: { title: 'Patient registry', help: 'Search by name or patient reference', columns: ['Verification', 'Consent', 'Updated'] },
  practitioners: { title: 'Practitioner directory', help: 'Search by name or licence number', columns: ['Licence', 'Verification', 'Controlled authority'] },
  customers: { title: 'Customer directory', help: 'Search by name or customer number', columns: ['Status', 'Risk', 'Credit', 'Capabilities'] },
} as const;

type Dialog =
  | { readonly type: 'register'; readonly section: PeopleSection }
  | ({ readonly record: HQWorkItem; readonly scope: string } & (
    | { readonly type: 'identifiers' }
    | { readonly type: 'licence' }
    | { readonly type: 'authority'; readonly revoke: boolean }
    | { readonly type: 'customer'; readonly action: HQBusinessAction }
  ));
type RecordDialog = Exclude<Dialog, { type: 'register' }>;

function sectionFromHash(): PeopleSection {
  const section = window.location.hash.split('/')[1];
  return sections.find((key) => section === key) ?? 'patients';
}

function directoryModule(workspace: HQWorkspaceData, section: PeopleSection) {
  return workspace.business_modules.find((module) => module.domain === 'people' && module.key === section);
}

export function PeopleWorkspace({ csrfToken, data, failed, overview, onWorkspaceChanged }: {
  readonly csrfToken: string;
  readonly data: HQWorkspaceData | null;
  readonly failed: boolean;
  readonly overview: HQOverview;
  readonly onWorkspaceChanged: () => Promise<void>;
}) {
  const [section, setSection] = useState(sectionFromHash);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [notice, setNotice] = useState<{ readonly text: string; readonly scope: string } | null>(null);
  const openInWorkspace = useIngestionWorkspace();
  const { tenant_id: scope, tenant_name: tenantName } = overview;

  useEffect(() => {
    const navigate = () => setSection(sectionFromHash());
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, []);

  // Registration may be queued by the tenant picker while the new workspace loads.
  useEffect(() => {
    setDialog((current) => current?.type !== 'register' && current?.scope !== scope ? null : current);
  }, [scope]);

  if (failed) return <section className="panel people-directory-state"><p role="alert">People records could not be loaded.</p><button className="secondary-button" onClick={() => void onWorkspaceChanged()} type="button">Retry</button></section>;
  if (!data) return <section className="panel people-directory-state"><p role="status">Loading Patients &amp; People…</p></section>;

  const { counts, permissions } = data.people;
  const summaries = {
    patients: `${number.format(counts.active_patients)} active`,
    practitioners: `${number.format(counts.verified_practitioners)} verified`,
    customers: `${number.format(counts.active_customers)} active`,
  };
  const canRegister = {
    patients: permissions?.register_patient ?? true,
    practitioners: permissions?.register_practitioner ?? true,
    customers: permissions?.register_customer ?? true,
  };

  const close = () => setDialog(null);
  const saved = (message: string) => {
    close();
    setNotice({ text: message, scope });
    void onWorkspaceChanged();
  };

  const recordDialog = dialog && dialog.type !== 'register' && dialog.scope === scope ? dialog : null;
  const context = { csrfToken, onClose: close, onSaved: saved, tenantName };
  const recordContext = recordDialog ? { ...context, record: recordDialog.record, tenantId: recordDialog.record.tenant_id || scope } : null;
  const visibleNotice = notice?.scope === scope ? notice.text : '';

  return (
    <section className="people-workspace" aria-label="Patients and People">
      <nav className="people-sections" aria-label="People directories">
        {sections.map((key) => (
          <a aria-current={section === key ? 'page' : undefined} className={`people-section-link people-section-${key}`} href={`#people/${key}`} key={key}
            onClick={(event) => { if (!event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) setSection(key); }}>
            <span className="people-section-icon"><Icon name={PEOPLE_SECTIONS[key].icon} /></span>
            <span className="people-section-text"><strong>{PEOPLE_SECTIONS[key].label}</strong><small>{summaries[key]}</small></span>
            <span className="people-section-total">{number.format(counts[key])}</span>
            <Icon className="people-section-arrow" name="chevron" />
          </a>
        ))}
      </nav>
      <div className={visibleNotice ? 'people-success' : 'sr-only'} role="status">
        {visibleNotice ? <><Icon name="check" />{visibleNotice}<button aria-label="Dismiss confirmation" onClick={() => setNotice(null)} type="button"><Icon name="close" /></button></> : null}
      </div>
      <PeopleDirectory
        data={data}
        key={`directory/${scope}/${section}`}
        onOpen={setDialog}
        onRegister={canRegister[section] ? () => openInWorkspace(() => setDialog({ type: 'register', section })) : undefined}
        scope={scope}
        section={section}
      />
      {dialog?.type === 'register' && scope && canRegister[dialog.section] ? <RegistrationDialog {...context} key={`registration/${scope}/${dialog.section}`} section={dialog.section} tenantId={scope} /> : null}
      {recordDialog && recordContext && recordContext.tenantId ? (
        recordDialog.type === 'identifiers' ? <PatientIdentifiersDialog {...recordContext} canManage={permissions?.manage_identifiers ?? true} />
          : recordDialog.type === 'licence' ? <PractitionerReviewDialog {...recordContext} />
            : recordDialog.type === 'authority' ? <PractitionerAuthorityDialog {...recordContext} revoke={recordDialog.revoke} />
              : <CustomerActionDialog {...recordContext} action={recordDialog.action} />
      ) : null}
    </section>
  );
}

type DirectoryResult = {
  readonly source: HQWorkspaceData;
  readonly query: string;
  readonly page: number;
  readonly retry: number;
} & ({ readonly module: HQBusinessModule } | { readonly error: string });

function PeopleDirectory({ data, scope, section, onOpen, onRegister }: {
  readonly data: HQWorkspaceData;
  readonly scope: string;
  readonly section: PeopleSection;
  readonly onOpen: (dialog: RecordDialog) => void;
  readonly onRegister: (() => void) | undefined;
}) {
  const [input, setInput] = useState('');
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<DirectoryResult | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const query = input.trim();
  const initial = !query && page === 1 && retry === 0;
  const current = result?.source === data && result.query === query && result.page === page && result.retry === retry ? result : null;
  const active = initial ? directoryModule(data, section) : current && 'module' in current ? current.module : null;
  const loading = !initial && !current;
  const error = current && 'error' in current ? current.error : '';
  const records = active?.records ?? [];
  const pages = active?.pages ?? 1;
  const currentPage = active?.page ?? page;
  const total = active?.count ?? records.length;
  const config = DIRECTORY[section];
  const { permissions } = data.people;

  useEffect(() => {
    if (initial) return;
    const controller = new AbortController();
    const request = { source: data, query, page, retry };
    const timer = window.setTimeout(async () => {
      try {
        const workspace = await loadHQWorkspace(controller.signal, { module: section, q: query, page }, scope);
        if (controller.signal.aborted) return;
        const module = directoryModule(workspace, section);
        if (module) setResult({ ...request, module });
        else setResult({ ...request, error: 'This directory is currently unavailable.' });
      } catch (cause) {
        if (!controller.signal.aborted) setResult({ ...request, error: cause instanceof HQApiError && cause.status === 403
          ? 'Your current access does not allow viewing this directory.' : 'Records could not be loaded. Try again.' });
      }
    }, 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [data, initial, page, query, retry, scope, section]);

  const updateSearch = (value: string) => { setInput(value); setPage(1); setRetry(0); };
  const clearSearch = () => { updateSearch(''); search.current?.focus(); };

  function rowActions(record: HQWorkItem) {
    if (!record.tenant_id && !scope) return null;
    if (section === 'patients') {
      return scope && (permissions?.view_identifiers ?? true) ? (
        <button aria-label={`Protected identifiers for ${record.title}`} className="secondary-button" onClick={() => onOpen({ type: 'identifiers', record, scope })} type="button">Identifiers</button>
      ) : null;
    }
    if (section === 'practitioners') {
      if (!(permissions?.review_practitioner ?? true)) return null;
      const authority = peopleMetric(record, 'Controlled medicines');
      const revoke = authority === 'Authorised';
      const grant = authority === 'Not authorised' && record.status === 'VERIFIED' && ['VALID', 'ACTIVE'].includes(peopleMetric(record, 'Licence'));
      return <>
        <button aria-label={`Review licence for ${record.title}`} className="secondary-button" onClick={() => onOpen({ type: 'licence', record, scope })} type="button">Review licence</button>
        {revoke || grant ? <button aria-label={`${revoke ? 'Revoke' : 'Grant'} authority for ${record.title}`} className={`secondary-button${revoke ? ' people-danger-link' : ''}`} onClick={() => onOpen({ type: 'authority', record, revoke, scope })} type="button">{revoke ? 'Revoke authority' : 'Grant authority'}</button> : null}
      </>;
    }
    const action = record.actions[0];
    if (!action || !(action.key === 'begin-customer-review' ? permissions?.register_customer ?? true : permissions?.approve_customer ?? true)) return null;
    return <button aria-label={`${action.label} · ${record.title}`} className={`secondary-button${action.tone === 'danger' ? ' people-danger-link' : ''}`} onClick={() => onOpen({ type: 'customer', action, record, scope })} type="button">{action.label}</button>;
  }

  return (
    <article aria-labelledby="people-directory-title" className={`panel people-directory people-section-${section}`}>
      <header className="people-directory-header" aria-label="People intake">
        <div>
          <h2 id="people-directory-title" tabIndex={-1}>{config.title}</h2>
          <p>{!scope && section === 'patients' ? 'Select a pharmacy workspace to open protected identifiers.' : scope ? 'Records in the current pharmacy workspace.' : 'Records across pharmacy workspaces.'}</p>
        </div>
        {onRegister ? <button className="primary-button" onClick={onRegister} type="button"><Icon name="plus" />{PEOPLE_SECTIONS[section].register}</button> : null}
      </header>
      <div className="people-directory-toolbar">
        <div className="people-search">
          <label><Icon name="search" /><span className="sr-only">{config.help}</span><input maxLength={200} onChange={(event) => updateSearch(event.target.value)} placeholder={config.help} ref={search} type="search" value={input} /></label>
          {input ? <button aria-label="Clear search" onClick={clearSearch} type="button"><Icon name="close" /></button> : null}
        </div>
        <span aria-live="polite" className="people-results">{loading ? 'Searching…' : error ? '' : `${number.format(total)} ${total === 1 ? 'record' : 'records'}`}</span>
      </div>

      {loading ? <div className="people-directory-state"><p role="status">Loading records…</p></div> : error ? (
        <div className="people-directory-state"><Icon name="alert" /><p role="alert">{error}</p><button className="secondary-button" onClick={() => setRetry((value) => value + 1)} type="button">Retry</button></div>
      ) : records.length === 0 ? (
        <div className="people-directory-state">
          <Icon name={query ? 'search' : PEOPLE_SECTIONS[section].icon} />
          <div><strong>{query ? 'No matching records' : `No ${PEOPLE_SECTIONS[section].label.toLowerCase()} to display`}</strong>
            <p>{query ? 'Check the spelling or try a shorter search.' : 'Records available to your workspace will appear here.'}</p></div>
          {query ? <button className="secondary-button" onClick={clearSearch} type="button">Clear search</button> : null}
        </div>
      ) : (
        <div className="people-table-wrap">
          <table aria-labelledby="people-directory-title" className="people-table" role="table">
            <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">{PEOPLE_SECTIONS[section].singular}</th>{config.columns.map((column) => <th key={column} role="columnheader" scope="col">{column}</th>)}<th role="columnheader" scope="col">Actions</th></tr></thead>
            <tbody role="rowgroup">{records.map((record) => (
              <tr key={record.id} role="row">
                <th role="rowheader" scope="row">
                  <div className="people-row-title"><span aria-hidden="true" className="people-row-icon"><Icon name={PEOPLE_SECTIONS[section].icon} /></span>
                    <div><strong>{record.title}</strong><small>{[record.reference, section === 'patients' ? '' : record.detail].filter(Boolean).join(' · ')}</small>
                      {section === 'patients' && peopleMetric(record, 'Active') === 'No' ? <small>Inactive patient</small> : null}
                      {section === 'customers' && peopleMetric(record, 'Trading name') && peopleMetric(record, 'Trading name') !== record.title ? <small>{peopleMetric(record, 'Trading name')}</small> : null}
                      {!scope && record.tenant_name ? <small>{record.tenant_name}</small> : null}
                    </div>
                  </div>
                </th>
                <DirectoryCells record={record} section={section} />
                <td role="cell" data-label="Actions"><div className="people-row-actions">{rowActions(record) ?? <span className="muted-cell">—</span>}</div></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {pages > 1 || page > 1 ? (
        <nav aria-label="Directory pages" className="people-pagination">
          <span>Page {number.format(currentPage)}{active ? ` of ${number.format(pages)}` : ''}</span>
          <div><button className="secondary-button" disabled={loading || currentPage <= 1} onClick={() => setPage(currentPage - 1)} type="button">Previous</button>
            <button className="secondary-button" disabled={loading || currentPage >= pages} onClick={() => setPage(currentPage + 1)} type="button">Next</button></div>
        </nav>
      ) : null}
    </article>
  );
}

function DirectoryCells({ section, record }: { readonly section: PeopleSection; readonly record: HQWorkItem }) {
  if (section === 'patients') return <>
    <td role="cell" data-label="Verification"><PeopleStatus value={record.status} /></td>
    <td role="cell" data-label="Consent"><PeopleStatus value={record.detail.replace(/^Consent:\s*/, '')} /></td>
    <td role="cell" data-label="Updated"><PeopleDate value={peopleMetric(record, 'Updated')} /></td>
  </>;
  if (section === 'practitioners') {
    const authority = peopleMetric(record, 'Controlled medicines');
    return <>
      <td role="cell" data-label="Licence"><PeopleStatus value={peopleMetric(record, 'Licence')} /></td>
      <td role="cell" data-label="Verification"><PeopleStatus value={record.status} /></td>
      <td role="cell" data-label="Controlled authority">{authority ? <PeopleStatus value={authority === 'Authorised' ? 'GRANTED' : 'NOT_GRANTED'} /> : '—'}</td>
    </>;
  }
  const controlled = peopleMetric(record, 'Controlled medicines');
  const coldChain = peopleMetric(record, 'Cold chain');
  return <>
    <td role="cell" data-label="Status"><PeopleStatus value={record.status} /></td>
    <td role="cell" data-label="Risk"><PeopleStatus value={peopleMetric(record, 'Risk')} /></td>
    <td role="cell" data-label="Credit"><PeopleStatus value={peopleMetric(record, 'Credit')} /></td>
    <td role="cell" data-label="Capabilities">{controlled === 'Yes' || coldChain === 'Yes'
      ? [controlled === 'Yes' ? 'Controlled medicines' : '', coldChain === 'Yes' ? 'Cold chain' : ''].filter(Boolean).join(' · ')
      : controlled && coldChain ? 'Standard' : '—'}</td>
  </>;
}
