import { useEffect, useRef, useState } from 'react';
import { HQApiError, loadHQWorkspace, loadPatientPage } from './api.js';
import type { HQBusinessAction, HQBusinessModule, HQOverview, HQWorkItem, HQWorkspaceData, PatientPageQuery, PatientRegisterRow } from './api.js';
import { Icon } from './icons.js';
import { useIngestionWorkspace } from './IngestionWorkspace.js';
import {
  CustomerActionDialog,
  PatientRecordDialog,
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
  | { readonly type: 'patient'; readonly record: PatientRegisterRow; readonly scope: string }
  | ({ readonly record: HQWorkItem; readonly scope: string } & (
    | { readonly type: 'identifiers'; readonly canManage: boolean }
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

function patientWorkItem(patient: PatientRegisterRow, scope: string, tenantName: string): HQWorkItem {
  return {
    actions: [],
    detail: 'Consent: ' + patient.consent_status,
    id: patient.id,
    metrics: [{ label: 'Updated', value: patient.updated_at }, { label: 'Active', value: patient.is_active ? 'Yes' : 'No' }],
    reference: patient.patient_number,
    status: patient.verification_status,
    tenant_id: scope,
    tenant_name: tenantName,
    title: patient.full_name,
  };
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
  const [patientRefresh, setPatientRefresh] = useState(0);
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
    setPatientRefresh((version) => version + 1);
    void onWorkspaceChanged();
  };

  const recordDialog = dialog && dialog.type !== 'register' && dialog.scope === scope ? dialog : null;
  const context = { csrfToken, onClose: close, onSaved: saved, tenantName };
  const recordContext = recordDialog && recordDialog.type !== 'patient'
    ? { ...context, record: recordDialog.record, tenantId: recordDialog.record.tenant_id || scope }
    : null;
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
      {section === 'patients' && scope ? <PatientDirectory
        key={`directory/${scope}/patients`}
        onOpen={setDialog}
        onRegister={canRegister.patients ? () => openInWorkspace(() => setDialog({ type: 'register', section: 'patients' })) : undefined}
        refresh={patientRefresh}
        scope={scope}
        tenantName={tenantName}
      /> : <PeopleDirectory
        data={data}
        key={`directory/${scope}/${section}`}
        onOpen={setDialog}
        onRegister={canRegister[section] ? () => openInWorkspace(() => setDialog({ type: 'register', section })) : undefined}
        scope={scope}
        section={section}
      />}
      {dialog?.type === 'register' && scope && canRegister[dialog.section] ? <RegistrationDialog {...context} key={`registration/${scope}/${dialog.section}`} section={dialog.section} tenantId={scope} /> : null}
      {recordDialog?.type === 'patient' ? <PatientRecordDialog
        {...context}
        patient={recordDialog.record}
        tenantId={recordDialog.scope}
        onIdentifiers={() => setDialog({
          type: 'identifiers',
          record: patientWorkItem(recordDialog.record, recordDialog.scope, tenantName),
          canManage: recordDialog.record.available_actions.includes('identifiers_manage'),
          scope: recordDialog.scope,
        })}
      /> : null}
      {recordDialog && recordDialog.type !== 'patient' && recordContext && recordContext.tenantId ? (
        recordDialog.type === 'identifiers' ? <PatientIdentifiersDialog {...recordContext} canManage={recordDialog.canManage} onClose={() => { close(); setPatientRefresh((version) => version + 1); void onWorkspaceChanged(); }} />
          : recordDialog.type === 'licence' ? <PractitionerReviewDialog {...recordContext} />
            : recordDialog.type === 'authority' ? <PractitionerAuthorityDialog {...recordContext} revoke={recordDialog.revoke} />
              : <CustomerActionDialog {...recordContext} action={recordDialog.action} />
      ) : null}
    </section>
  );
}

function PatientDirectory({ scope, tenantName, onOpen, onRegister, refresh }: {
  readonly scope: string;
  readonly tenantName: string;
  readonly onOpen: (dialog: RecordDialog) => void;
  readonly onRegister: (() => void) | undefined;
  readonly refresh: number;
}) {
  const [input, setInput] = useState('');
  const [page, setPage] = useState(1);
  const [state, setState] = useState<PatientPageQuery['state']>('active');
  const [verification, setVerification] = useState('');
  const [retry, setRetry] = useState(0);
  const [rows, setRows] = useState<readonly PatientRegisterRow[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const query = input.trim();

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError('');
      void loadPatientPage(scope, { page, search: query, state, verification }, controller.signal)
        .then((result) => {
          if (controller.signal.aborted) return;
          const lastPage = Math.max(1, Math.ceil(result.count / 25));
          if (page > lastPage) {
            setPage(lastPage);
            return;
          }
          setRows(result.rows);
          setCount(result.count);
        })
        .catch((cause: unknown) => {
          if (!controller.signal.aborted) {
            if (cause instanceof HQApiError && cause.status === 404 && page > 1) {
              setPage((current) => Math.max(1, current - 1));
              return;
            }
            setRows([]);
            setCount(0);
            setError(cause instanceof HQApiError && cause.status === 403
              ? 'Your current access does not allow viewing the patient register.'
              : 'Patient records could not be loaded. Try again.');
          }
        })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, query ? 200 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [page, query, refresh, retry, scope, state, verification]);

  const clearSearch = () => { setInput(''); setPage(1); search.current?.focus(); };
  const pageCount = Math.max(1, Math.ceil(count / 25));

  return <article aria-labelledby="people-directory-title" className="panel people-directory people-section-patients">
    <header className="people-directory-header" aria-label="Patient register">
      <div><h2 id="people-directory-title" tabIndex={-1}>Patient registry</h2><p>Search and manage patient records in {tenantName || 'the current pharmacy workspace'}.</p></div>
      {onRegister ? <button className="primary-button" onClick={onRegister} type="button"><Icon name="plus" />Register patient</button> : null}
    </header>
    <div className="people-directory-toolbar patient-directory-toolbar">
      <div className="people-search">
        <label><Icon name="search" /><span className="sr-only">Find by name or patient reference</span><input maxLength={120} onChange={(event) => { setInput(event.target.value); setPage(1); }} placeholder="Find by name or patient reference" ref={search} type="search" value={input} /></label>
        {input ? <button aria-label="Clear search" onClick={clearSearch} type="button"><Icon name="close" /></button> : null}
      </div>
      <label className="patient-directory-filter"><span className="sr-only">Patient record state</span><select onChange={(event) => { setState(event.target.value as PatientPageQuery['state']); setPage(1); }} value={state}><option value="active">Active records</option><option value="inactive">Archived records</option><option value="all">All records</option></select></label>
      <label className="patient-directory-filter"><span className="sr-only">Identity verification status</span><select onChange={(event) => { setVerification(event.target.value); setPage(1); }} value={verification}><option value="">Any verification</option><option value="UNVERIFIED">Unverified</option><option value="VERIFIED">Verified</option></select></label>
      <span aria-live="polite" className="people-results">{loading ? 'Loading…' : error ? '' : number.format(count) + (count === 1 ? ' record' : ' records')}</span>
    </div>

    {loading ? <div className="people-directory-state"><p role="status">Loading patient records…</p></div> : error ? (
      <div className="people-directory-state"><Icon name="alert" /><p role="alert">{error}</p><button className="secondary-button" onClick={() => setRetry((value) => value + 1)} type="button">Retry</button></div>
    ) : !rows.length ? (
      <div className="people-directory-state"><Icon name={query ? 'search' : 'patients'} /><div><strong>{query || state !== 'active' || verification ? 'No matching patients' : 'No patient records'}</strong><p>{query || state !== 'active' || verification ? 'Change the search or filters to find another patient.' : 'Registered patients will appear here.'}</p></div>{query ? <button className="secondary-button" onClick={clearSearch} type="button">Clear search</button> : null}</div>
    ) : <div className="people-table-wrap patient-table-wrap">
      <table aria-labelledby="people-directory-title" className="people-table patient-register-table" role="table">
        <thead><tr><th scope="col">Patient</th><th scope="col">Record</th><th scope="col">Verification</th><th scope="col">Consent</th><th scope="col">Updated</th><th scope="col">Actions</th></tr></thead>
        <tbody>{rows.map((patient) => <tr key={patient.id}>
          <th scope="row"><div className="people-row-title"><span aria-hidden="true" className="people-row-icon"><Icon name="patients" /></span><div><strong>{patient.full_name || 'Name not recorded'}</strong><small>{patient.patient_number || 'No patient number'}</small></div></div></th>
          <td data-label="Record"><PeopleStatus value={patient.is_active ? 'ACTIVE' : 'ARCHIVED'} /></td>
          <td data-label="Verification"><PeopleStatus value={patient.verification_status} /></td>
          <td data-label="Consent"><PeopleStatus value={patient.consent_status} /></td>
          <td data-label="Updated"><PeopleDate value={patient.updated_at} /></td>
          <td data-label="Actions"><div className="people-row-actions">
            {patient.available_actions.includes('open_record') ? <button className="secondary-button" onClick={() => onOpen({ type: 'patient', record: patient, scope })} type="button">Open record</button> : null}
            {patient.available_actions.includes('identifiers_view') ? <button className="secondary-button" onClick={() => onOpen({
              type: 'identifiers', record: patientWorkItem(patient, scope, tenantName), scope,
              canManage: patient.available_actions.includes('identifiers_manage'),
            })} type="button">Identifiers</button> : null}
            {!patient.available_actions.includes('open_record') && !patient.available_actions.includes('identifiers_view') ? <span className="muted-cell">—</span> : null}
          </div></td>
        </tr>)}</tbody>
      </table>
    </div>}

    <nav aria-label="Patient register pages" className="people-pagination">
      <span>{number.format(count)} patients · Page {number.format(page)} of {number.format(pageCount)}</span>
      <div><button className="secondary-button" disabled={loading || page <= 1} onClick={() => setPage((value) => value - 1)} type="button">Previous</button><button className="secondary-button" disabled={loading || page >= pageCount} onClick={() => setPage((value) => value + 1)} type="button">Next</button></div>
    </nav>
  </article>;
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
        <button aria-label={`Protected identifiers for ${record.title}`} className="secondary-button" onClick={() => onOpen({ type: 'identifiers', record, canManage: permissions?.manage_identifiers ?? true, scope })} type="button">Identifiers</button>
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
