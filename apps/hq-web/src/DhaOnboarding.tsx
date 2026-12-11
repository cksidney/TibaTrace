import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { IntakeModal } from './IntakeModal.js';
import './DhaOnboarding.css';

type Request = (path: string, body?: unknown, method?: string, signal?: AbortSignal) => Promise<unknown>;
type RecordValue = Record<string, unknown>;

interface ReadinessReport {
  branch: string;
  environment: string;
  revision: number;
  state: string;
  connectivity_validated_at: string | null;
  connection_blockers: string[];
  product_catalogue: { available: boolean; setup_blocker: string };
  exchange_enabled: boolean;
  sandbox_uat: { permitted_on_server: boolean; test_mode: boolean; can_start: boolean };
  approval_references_recorded: Record<string, boolean>;
  exchange_counts: Record<string, number>;
}

const approvalLabels: Record<string, string> = {
  sandbox_uat: 'Sandbox UAT', security_review: 'Security review', system_dpia: 'System DPIA',
  facility_approval: 'Facility approval', dha_approval: 'DHA approval', production_access: 'Production access',
};

function downloadReport(report: ReadinessReport) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `tibatrace-dha-${report.environment.toLowerCase()}-revision-${report.revision}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function DhaOnboarding({ path, request, onClose, onChange }: {
  path: string; request: Request; onClose: () => void; onChange: () => Promise<void>;
}) {
  const [report, setReport] = useState<ReadinessReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    void request(`${path}onboarding/`, undefined, 'GET', controller.signal)
      .then(data => { if (!controller.signal.aborted) setReport(data as ReadinessReport); })
      .catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [path, request]);

  async function startUat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!report || busy) return;
    const reference = String(new FormData(event.currentTarget).get('authorization_reference') ?? '').trim();
    setError('');
    setBusy(true);
    try {
      await request(`${path}start-sandbox-uat/`, { revision: report.revision, authorization_reference: reference });
      setReport(await request(`${path}onboarding/`) as ReadinessReport);
      await onChange();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to confirm sandbox UAT. Refresh the readiness report.');
    } finally {
      setBusy(false);
    }
  }

  return <IntakeModal title="DHA onboarding & evidence" className="dha-onboarding-modal" busy={busy} onClose={onClose} initialFocus="heading">
    {error && <p role="alert" className="business-dialog-error">{error}</p>}
    {!report && !error && <p role="status">Loading branch readiness…</p>}
    {report && <>
      <div className="dha-context"><strong>{report.branch}</strong><span>{report.environment === 'SANDBOX' ? 'Sandbox' : 'Production'} · Revision {report.revision}</span></div>
      <div className="dha-stage-grid">
        <article data-ready={Boolean(report.connectivity_validated_at)}><h3>Connectivity</h3><p>{report.connectivity_validated_at ? 'Facility and credentials validated' : 'Validation pending'}</p></article>
        <article data-ready={report.exchange_enabled}><h3>Data exchange</h3><p>{report.exchange_enabled ? (report.sandbox_uat.test_mode ? 'Sandbox UAT enabled' : 'Enabled') : 'Disabled'}</p></article>
        <article data-ready={report.product_catalogue.available}><h3>Product Catalogue</h3><p>{report.product_catalogue.available ? 'Lookup available' : 'Setup pending'}</p></article>
      </div>
      {!!report.connection_blockers.length && <ul className="dha-blockers">{report.connection_blockers.map(item => <li key={item}>{item}</li>)}</ul>}
      {report.product_catalogue.setup_blocker && <p>{report.product_catalogue.setup_blocker}</p>}
      {report.sandbox_uat.can_start && <form className="dha-uat-form" onSubmit={startUat}>
        <h3>Start the first sandbox UAT</h3>
        <p>Use DHA-assigned test records in this isolated environment.</p>
        <label className="business-field"><span>Sandbox test authorisation reference</span><input name="authorization_reference" minLength={5} maxLength={250} required /></label>
        <button type="submit" className="primary-button" disabled={busy}>Start sandbox UAT</button>
      </form>}
      {report.environment === 'SANDBOX' && !report.sandbox_uat.permitted_on_server && !report.exchange_enabled &&
        <p>First-run UAT is available on an isolated server for a branch authorised by the Platform Owner.</p>}
      <div className="dha-evidence-grid">
        <section><h3>Approval references</h3><dl>{Object.entries(report.approval_references_recorded).map(([key, present]) =>
          <div key={key}><dt>{approvalLabels[key] ?? key}</dt><dd>{present ? 'Recorded' : 'Pending'}</dd></div>)}</dl></section>
        <section><h3>Exchanges for this revision</h3>{Object.keys(report.exchange_counts).length ?
          <dl>{Object.entries(report.exchange_counts).map(([key, count]) =>
            <div key={key}><dt>{key.toLowerCase().replaceAll('_', ' ')}</dt><dd>{count}</dd></div>)}</dl> :
          <p>No exchanges recorded.</p>}</section>
      </div>
      <p className="dha-note">Use this summary alongside the formal DHA UAT results and approval records.</p>
      <footer><button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Close</button>
        <button type="button" className="primary-button" disabled={busy} onClick={() => downloadReport(report)}>Download readiness summary</button></footer>
    </>}
  </IntakeModal>;
}

const lookupTypes = {
  catalog: { label: 'Scan a barcode', fields: { scan_code: 'Barcode' }, paged: true },
  product: { label: 'Find a product', fields: { search: 'Product name', etcd_product_id: 'eTCD product ID', ppb_registration_code: 'PPB registration number' }, paged: true },
  package: { label: 'Find a selling pack', fields: { package_code: 'Pack code', scan_code: 'Barcode', etcd_product_id: 'eTCD product ID' }, paged: true },
  'generic-concept': { label: 'Find a generic medicine', fields: { search: 'Generic medicine name', atc_code: 'ATC code' }, paged: true },
  unit: { label: 'Find a unit of measure', fields: { search: 'Unit name', unit_code: 'Unit code', ucum_code: 'UCUM code' }, paged: false },
  form: { label: 'Find a dosage form', fields: { search: 'Dosage form name', form_code: 'Dosage form code' }, paged: false },
  route: { label: 'Find a route of administration', fields: { search: 'Route name', route_code: 'Route code' }, paged: false },
};
type LookupKind = keyof typeof lookupTypes;
interface LookupResult { state: string; error_code?: string; response?: { Data?: unknown; data?: unknown } }
interface LookupQuery { kind: LookupKind; filters: Record<string, string | number>; idempotency_key: string }

const catalogueResultKeys: Record<LookupKind, string> = {
  catalog: 'catalog', product: 'products', package: 'packages', 'generic-concept': 'gc',
  unit: 'units', form: 'forms', route: 'routes',
};
const legacyResultKeys = ['items', 'data', 'results', 'records', 'content'];

function lookupRows(kind: LookupKind, value: unknown): RecordValue[] | null {
  const isRecord = (item: unknown): item is RecordValue => !!item && typeof item === 'object' && !Array.isArray(item);
  if (Array.isArray(value)) return value.every(isRecord) ? value : null;
  if (!isRecord(value)) return null;
  const fields = new Map(Object.entries(value).map(([key, contents]) => [key.toLowerCase(), contents]));
  for (const key of [catalogueResultKeys[kind], ...legacyResultKeys]) {
    if (fields.has(key)) return lookupRows(kind, fields.get(key));
  }
  return null;
}

const catalogueLabels: Record<string, string> = {
  brandname: 'Brand name', genericname: 'Generic name', displayname: 'Display name', etcdproductid: 'eTCD product ID',
  ppbregistrationcode: 'PPB registration number', packagecode: 'Pack code', scancode: 'Barcode', ucumcode: 'UCUM code',
};

function showField(key: string) {
  const label = catalogueLabels[key.replaceAll('_', '').toLowerCase()];
  const words = key.replaceAll('_', ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return label ?? words.charAt(0).toUpperCase() + words.slice(1);
}

export function DhaProductLookup({ path, request, onClose }: { path: string; request: Request; onClose: () => void }) {
  const [kind, setKind] = useState<LookupKind>('catalog');
  const [field, setField] = useState('scan_code');
  const [term, setTerm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [previous, setPrevious] = useState<LookupQuery | null>(null);
  const [result, setResult] = useState<LookupResult | null>(null);
  const type = lookupTypes[kind];
  const parsedRows = lookupRows(kind, result?.response?.Data ?? result?.response?.data);
  const rows = parsedRows ?? [];
  const matchesQuery = previous?.kind === kind && previous.filters[field] === term.trim();
  const page = matchesQuery ? Number(previous.filters.page ?? 1) : 1;
  const pending = Boolean(previous && (!result || ['PENDING', 'IN_FLIGHT', 'RETRY'].includes(result.state)));
  const fieldOptions = Object.entries(type.fields);

  async function search(pageNumber: number, recheck = false) {
    if (busy || !term.trim()) return;
    setError('');
    setResult(null);
    setBusy(true);
    const query = recheck && previous ? previous : { kind, idempotency_key: crypto.randomUUID(),
      filters: { [field]: term.trim(), ...(type.paged ? { page: pageNumber } : {}) } };
    setPrevious(query);
    try {
      setResult(await request(`${path}product-catalogue/`, query) as LookupResult);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The catalogue lookup could not be confirmed.');
    } finally {
      setBusy(false);
    }
  }

  return <IntakeModal title="Look up the DHA Product Catalogue" className="dha-onboarding-modal" busy={busy} onClose={onClose}>
    <p>Check a barcode, eTCD identifier or PPB number against the national catalogue.</p>
    <form className="dha-search-form" onSubmit={event => { event.preventDefault(); void search(1, matchesQuery && pending); }}>
      <label className="business-field"><span>Lookup</span><select value={kind} disabled={busy} onChange={event => {
        const next = event.target.value as LookupKind;
        setKind(next); setField(Object.keys(lookupTypes[next].fields)[0] ?? ''); setTerm(''); setResult(null); setPrevious(null); setError('');
      }}>{Object.entries(lookupTypes).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}</select></label>
      {fieldOptions.length > 1 && <label className="business-field"><span>Search by</span><select disabled={busy} value={field} onChange={event => {
        setField(event.target.value); setTerm(''); setResult(null); setPrevious(null); setError('');
      }}>{fieldOptions.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>}
      <label className="business-field"><span>{fieldOptions.find(([key]) => key === field)?.[1] ?? 'Search term'}</span>
        <input value={term} required maxLength={120} disabled={busy} autoComplete="off" onChange={event => { setTerm(event.target.value); setResult(null); setPrevious(null); setError(''); }} /></label>
      <button type="submit" className="primary-button" disabled={busy || !term.trim()}>{matchesQuery && pending ? 'Check lookup' : 'Look up'}</button>
    </form>
    {busy && <p role="status">Checking DHA…</p>}
    {error && <p role="alert" className="business-dialog-error">{error}</p>}
    {result && result.state !== 'CONFIRMED' && <p role="status">
      {pending ? 'DHA lookup is pending. Use Check lookup to see the latest result.' : `DHA could not confirm the lookup${result.error_code ? ` (${result.error_code.replaceAll('_', ' ').toLowerCase()})` : ''}.`}
    </p>}
    {result?.state === 'CONFIRMED' && <section aria-label="DHA catalogue results">
      {parsedRows === null
        ? <p role="alert">DHA returned a catalogue format this screen could not read.</p>
        : <p role="status">{rows.length ? `${rows.length} ${rows.length === 1 ? 'result' : 'results'} on this page` : 'No matching catalogue records on this page.'}</p>}
      <div className="dha-result-grid">{rows.slice(0, 50).map((row, index) => <article key={index}><dl>
        {Object.entries(row).filter(([, value]) => ['string', 'number', 'boolean'].includes(typeof value)).slice(0, 12)
          .map(([key, value]) => <div key={key}><dt>{showField(key)}</dt><dd>{String(value)}</dd></div>)}
        </dl><details><summary>View DHA record</summary><pre>{JSON.stringify(row, null, 2)}</pre></details>
      </article>)}</div>
      {type.paged && <div className="dha-pager" aria-label="Catalogue result pages">
        <button type="button" className="secondary-button" disabled={busy || page === 1} onClick={() => void search(page - 1)}>Previous</button>
        <span>Page {page}</span>
        <button type="button" className="secondary-button" disabled={busy || page === 10000 || rows.length < 20} onClick={() => void search(page + 1)}>Next</button>
      </div>}
    </section>}
    <footer><button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Close</button></footer>
  </IntakeModal>;
}
