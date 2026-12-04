import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { clinicalPageLoader } from './api.js';
import type { HQCodeSystem, HQCondition, HQEncounter, HQFhirIdempotencyRecord, HQKnowledgeRelease, HQObservation, HQOverview, HQValueSet, HQWorkspaceData } from './api.js';
import { ClinicalIntakeDialog } from './ClinicalIntakeDialog.js';
import { Icon } from './icons.js';
import type { IconName } from './icons.js';
import { useIngestionWorkspace } from './IngestionWorkspace.js';
import { IntakeModal } from './IntakeModal.js';
import { PrescriptionOrigination } from './PrescriptionOrigination.js';
import { SearchableList } from './SearchableList.js';
import { formatDateTime, StatusBadge, titleCase } from './WorkspaceDisplay.js';
import './GovernanceWorkspace.css';

const sections = {
  prescriptions: { label: 'Prescription review', hint: 'Intake, legal checks, clinical review and verification', icon: 'shield' },
  episodes: { label: 'Dispensing episodes', hint: 'Track status and payment', icon: 'clinical' },
  encounters: { label: 'Encounters', hint: 'Visits and care episodes', icon: 'patients' },
  conditions: { label: 'Conditions', hint: 'Diagnoses and problems', icon: 'clinical' },
  observations: { label: 'Observations', hint: 'Clinical measurements and findings', icon: 'activity' },
  substitutions: { label: 'Clinical substitutions', hint: 'Proposals and pharmacist decisions', icon: 'refresh' },
  labels: { label: 'Dispensing labels', hint: 'Label records and revisions', icon: 'docs' },
  releases: { label: 'Knowledge releases', hint: 'Clinical decision support references', icon: 'shield' },
  terminology: { label: 'Terminology', hint: 'Code systems and value sets', icon: 'database' },
  fhir: { label: 'FHIR writes', hint: 'Protected exchange records', icon: 'security' },
} satisfies Record<string, { label: string; hint: string; icon: IconName }>;

type Section = keyof typeof sections;

function clinicalSectionFromHash(): Section | null {
  const [view, target] = window.location.hash.split('/');
  return view === '#clinical' && target && Object.hasOwn(sections, target) ? target as Section : null;
}
type Register = Exclude<Section, 'prescriptions' | 'terminology'> | 'systems' | 'values';
type PlainRecord = Readonly<Record<string, string | number | null>> & { readonly id: string; readonly reference: string };
type ClinicalSelection =
  | { kind: 'release'; row: HQKnowledgeRelease } | { kind: 'code_system'; row: HQCodeSystem } | { kind: 'value_set'; row: HQValueSet }
  | { kind: 'encounter'; row: HQEncounter } | { kind: 'condition'; row: HQCondition } | { kind: 'observation'; row: HQObservation }
  | { kind: 'fhir'; row: HQFhirIdempotencyRecord } | { kind: 'dispensing'; title: string; row: PlainRecord };

const loaders = {
  releases: clinicalPageLoader<HQKnowledgeRelease>('knowledge_releases'),
  systems: clinicalPageLoader<HQCodeSystem>('code_systems'), values: clinicalPageLoader<HQValueSet>('value_sets'),
  encounters: clinicalPageLoader<HQEncounter>('encounters'), conditions: clinicalPageLoader<HQCondition>('conditions'),
  observations: clinicalPageLoader<HQObservation>('observations'), fhir: clinicalPageLoader<HQFhirIdempotencyRecord>('fhir_idempotency_records'),
  episodes: clinicalPageLoader<PlainRecord>('episodes'), substitutions: clinicalPageLoader<PlainRecord>('substitutions'), labels: clinicalPageLoader<PlainRecord>('labels'),
};

export function ClinicalWorkspace({ csrfToken, tenantId, data, overview, onChanged, workflow }: {
  readonly csrfToken: string; readonly tenantId: string; readonly data: HQWorkspaceData | null; readonly overview: HQOverview;
  readonly onChanged: () => Promise<void>; readonly workflow: ReactNode;
}) {
  const [section, setSection] = useState(clinicalSectionFromHash);
  const [terminology, setTerminology] = useState<'systems' | 'values'>('systems');
  const [selection, setSelection] = useState<ClinicalSelection | null>(null);
  const [intake, setIntake] = useState(false);
  const [notice, setNotice] = useState('');
  const [refresh, setRefresh] = useState(0);
  const openInWorkspace = useIngestionWorkspace();
  const previousTenant = useRef(tenantId);
  useEffect(() => {
    if (previousTenant.current && previousTenant.current !== tenantId) { setSelection(null); setSection(null); setIntake(false); setNotice(''); }
    previousTenant.current = tenantId;
  }, [tenantId]);
  useEffect(() => {
    const openLinkedSection = () => { setSelection(null); setSection(clinicalSectionFromHash()); };
    window.addEventListener('hashchange', openLinkedSection);
    return () => window.removeEventListener('hashchange', openLinkedSection);
  }, []);
  const counts = data?.clinical.counts;
  const quantities: Partial<Record<Section, number | undefined>> = {
    prescriptions: overview.metrics.find((metric) => metric.label === 'Open prescriptions')?.value,
    encounters: counts?.encounters, conditions: counts?.conditions, observations: counts?.observations,
  };
  const saved = (label: string) => {
    setIntake(false); setNotice(`${label} saved.`); setRefresh((value) => value + 1);
    void onChanged().catch(() => setNotice(`${label} saved. Refresh the workspace to update its totals.`));
  };
  const openSection = (next: Section) => { setNotice(''); setSection(next); };
  const selected = section ? sections[section] : null;
  const feedback = notice ? <p className="gov-feedback" role="status"><Icon name="check" /> {notice}</p> : null;
  return <div className="compact-workspace governed-workspace clinical-workspace">
    <header className="panel compact-workspace-header">
      <div><h1>Clinical Governance</h1><p className="gov-scope"><Icon name="building" /> {overview.tenant_name || 'Pharmacy workspace'}</p></div>
      <div className="compact-dialog-actions">
        <button className="secondary-button" type="button" onClick={() => openInWorkspace(() => openSection('prescriptions'))} aria-haspopup="dialog"><Icon name="docs" /> Prescription workflow</button>
        <button className="primary-button" type="button" onClick={() => openInWorkspace(() => { setNotice(''); setIntake(true); })} aria-haspopup="dialog"><Icon name="plus" /> Add clinical record</button>
      </div>
    </header>
    {!section ? feedback : null}
    <PrescriptionOrigination csrfToken={csrfToken} tenantId={tenantId} onChanged={onChanged} embedded />
    <section className="gov-queue-grid" aria-label="Clinical work queues">
      {(['prescriptions', 'encounters', 'conditions', 'observations'] as const).map((key) => <button className="gov-queue" type="button" key={key} id={`clinical-${key}`} aria-haspopup="dialog"
        onClick={() => openInWorkspace(() => openSection(key))}>
        <span className="gov-queue-heading"><span><Icon name={sections[key].icon} /></span>{quantities[key] !== undefined ? <b>{quantities[key]}</b> : null}<Icon name="arrow" /></span>
        <strong>{sections[key].label}</strong><small>{sections[key].hint}</small>
      </button>)}
    </section>
    <section className="panel compact-workspace-tools gov-tools" aria-label="Clinical registers">
      <h2>Dispensing and standards</h2>
      <div className="gov-tool-grid">
        {(['episodes', 'substitutions', 'labels', 'releases', 'terminology', 'fhir'] as const).map((key) => <button className="gov-tool" key={key} type="button" id={`clinical-${key}`} aria-haspopup="dialog" onClick={() => openInWorkspace(() => openSection(key))}>
          <Icon name={sections[key].icon} /><span><strong>{sections[key].label}</strong><small>{sections[key].hint}</small></span><Icon name="chevron" />
        </button>)}
      </div>
    </section>
    {section && selected && tenantId ? createPortal(<IntakeModal key={`${tenantId}:${section}`} title={selected.label} icon={selected.icon} className="gov-dialog gov-browser" initialFocus="heading"
      returnFocusId={`clinical-${section}`} onClose={() => {
        if (clinicalSectionFromHash()) window.history.replaceState(null, '', '#clinical');
        setSection(null);
      }}>
      <div className="gov-dialog-body">
        {feedback}
        {section === 'prescriptions' ? workflow : <>
          {section === 'terminology' ? <nav className="segmented" aria-label="Terminology type">
            <button className={terminology === 'systems' ? 'segmented-option is-active' : 'segmented-option'} type="button" aria-pressed={terminology === 'systems'} onClick={() => setTerminology('systems')}>Code systems</button>
            <button className={terminology === 'values' ? 'segmented-option is-active' : 'segmented-option'} type="button" aria-pressed={terminology === 'values'} onClick={() => setTerminology('values')}>Value sets</button>
          </nav> : null}
          {section === 'fhir' && overview.is_platform_owner ? <a className="gov-meta-link" href="/api/fhir/r4/metadata" target="_blank" rel="noreferrer">FHIR R4 capability statement <Icon name="external" /></a> : null}
          <ClinicalRegister key={section === 'terminology' ? terminology : section} section={section === 'terminology' ? terminology : section} tenantId={tenantId} refresh={refresh} onSelect={setSelection} />
        </>}
      </div>
    </IntakeModal>, document.body) : null}
    {selection ? createPortal(<ClinicalDetails selection={selection} onClose={() => setSelection(null)} />, document.body) : null}
    {intake && tenantId ? createPortal(<ClinicalIntakeDialog key={tenantId} tenantId={tenantId} csrfToken={csrfToken} onCreated={saved} onClose={() => setIntake(false)} />, document.body) : null}
  </div>;
}

function ClinicalRegister({ section, tenantId, refresh, onSelect }: {
  readonly section: Register; readonly tenantId: string; readonly refresh: number; readonly onSelect: (record: ClinicalSelection) => void;
}) {
  const common = { tenantId, refresh, searchLabel: 'Search this register', empty: 'No records in this register.' };
  const link = (label: string, record: ClinicalSelection) => <button className="gov-record-link" aria-haspopup="dialog" type="button" onClick={() => onSelect(record)}>{label || 'View record'}</button>;
  switch (section) {
    case 'encounters': return <SearchableList {...common} label="Encounters" loader={loaders.encounters} columns={['Patient', 'Class', 'Practitioner', 'Started', 'Status']}
      renderRow={(row) => <><td>{link(row.patient_name || row.patient_number || '', { kind: 'encounter', row })}<small className="row-detail">{row.patient_number}</small></td><td>{row.encounter_class}</td><td>{row.practitioner_name || '—'}</td><td>{formatDateTime(row.start_time)}</td><td><StatusBadge value={row.status} /></td></>} />;
    case 'conditions': return <SearchableList {...common} label="Conditions" loader={loaders.conditions} columns={['Condition', 'Patient', 'Code', 'Clinical status', 'Verification']}
      renderRow={(row) => <><td>{link(row.display || row.code, { kind: 'condition', row })}</td><td>{row.patient_name || '—'}</td><td><code>{row.code}</code></td><td><StatusBadge value={row.clinical_status} /></td><td><StatusBadge value={row.verification_status} /></td></>} />;
    case 'observations': return <SearchableList {...common} label="Observations" loader={loaders.observations} columns={['Observation', 'Patient', 'Value', 'Effective', 'Status']}
      renderRow={(row) => <><td>{link(row.display || row.code, { kind: 'observation', row })}</td><td>{row.patient_name || '—'}</td><td>{row.value_string || [row.value_quantity, row.value_unit].filter(Boolean).join(' ') || '—'}</td><td>{formatDateTime(row.effective_time)}</td><td><StatusBadge value={row.status} /></td></>} />;
    case 'releases': return <SearchableList {...common} label="Knowledge releases" loader={loaders.releases} columns={['Release', 'Version', 'Source', 'Effective', 'Status']}
      renderRow={(row) => <><td>{link(row.code, { kind: 'release', row })}</td><td>{row.version}</td><td>{row.source || '—'}</td><td>{row.effective_date || '—'}</td><td><StatusBadge value={row.is_active ? 'ACTIVE' : 'INACTIVE'} /></td></>} />;
    case 'systems': return <SearchableList {...common} label="Code systems" loader={loaders.systems} columns={['Name', 'Title', 'Version', 'Concepts']}
      renderRow={(row) => <><td>{link(row.name, { kind: 'code_system', row })}</td><td>{row.title || '—'}</td><td>{row.version || '—'}</td><td>{row.concept_count}</td></>} />;
    case 'values': return <SearchableList {...common} label="Value sets" loader={loaders.values} columns={['Name', 'Title', 'Version', 'Scope']}
      renderRow={(row) => <><td>{link(row.name, { kind: 'value_set', row })}</td><td>{row.title || '—'}</td><td>{row.version || '—'}</td><td>{row.is_global ? 'Global' : 'Tenant'}</td></>} />;
    case 'fhir': return <SearchableList {...common} label="FHIR writes" loader={loaders.fhir} columns={['Resource', 'Operation', 'State', 'Actor', 'Created']}
      renderRow={(row) => <><td>{link(row.resource_type, { kind: 'fhir', row })}</td><td>{row.operation}</td><td><StatusBadge value={row.state} /></td><td>{row.actor}</td><td>{formatDateTime(row.created_at)}</td></>} />;
    case 'episodes': return <SearchableList {...common} label="Dispensing episodes" loader={loaders.episodes} columns={['Episode', 'Prescription', 'Status', 'Payment', 'Opened']}
      renderRow={(row) => <><td>{link(row.reference, { kind: 'dispensing', title: 'Dispensing episode', row })}</td><td>{row.prescription}</td><td><StatusBadge value={String(row.status)} /></td><td>{titleCase(String(row.payment))}</td><td>{formatDateTime(String(row.created_at))}</td></>} />;
    case 'substitutions': return <SearchableList {...common} label="Clinical substitutions" loader={loaders.substitutions} columns={['Prescription', 'Proposed SKU', 'Status', 'Recorded']}
      renderRow={(row) => <><td>{link(row.reference, { kind: 'dispensing', title: 'Clinical substitution', row })}</td><td>{row.proposed_sku}</td><td><StatusBadge value={String(row.status)} /></td><td>{formatDateTime(String(row.created_at))}</td></>} />;
    case 'labels': return <SearchableList {...common} label="Dispensing labels" loader={loaders.labels} columns={['Label', 'Episode', 'Revision', 'Generated']}
      renderRow={(row) => <><td>{link(row.reference, { kind: 'dispensing', title: 'Dispensing label', row })}</td><td>{row.episode}</td><td>{row.revision}</td><td>{formatDateTime(String(row.generated_at))}</td></>} />;
  }
}

function ClinicalDetails({ selection, onClose }: { readonly selection: ClinicalSelection; readonly onClose: () => void }) {
  const title = selection.kind === 'dispensing' ? selection.title : ({ release: 'Knowledge release', code_system: 'Code system', value_set: 'Value set', encounter: 'Clinical encounter', condition: 'Condition', observation: 'Observation', fhir: 'FHIR write record' })[selection.kind];
  return <IntakeModal title={title} icon="docs" initialFocus="heading" className="gov-dialog gov-detail" onClose={onClose}>
    <div className="gov-dialog-body"><dl className="gov-facts">{clinicalParticulars(selection).map((field) => <div key={field.label}><dt>{field.label}</dt><dd>{field.value}</dd></div>)}</dl></div>
  </IntakeModal>;
}

const formatDate = (value: string | null) => value || '—';
const formatNumber = (value: number) => new Intl.NumberFormat('en-KE').format(value);

function clinicalParticulars(selection: ClinicalSelection): readonly { readonly label: string; readonly value: string }[] {
  switch (selection.kind) {
    case 'dispensing':
      return Object.entries(selection.row).map(([field, value]) => ({
        label: field === 'id' ? 'Record ID' : titleCase(field),
        value: !value ? (value === 0 ? '0' : '—') : field.endsWith('_at') ? formatDateTime(String(value)) : String(value),
      }));
    case 'release':
      return [
        { label: 'Code', value: selection.row.code },
        { label: 'Version', value: selection.row.version },
        { label: 'Source', value: selection.row.source || '—' },
        { label: 'Source version', value: selection.row.source_version || '—' },
        { label: 'Licence', value: selection.row.licence || '—' },
        { label: 'Classification', value: selection.row.classification || '—' },
        { label: 'Effective', value: formatDate(selection.row.effective_date) },
        { label: 'Expires', value: formatDate(selection.row.expires_at) },
        { label: 'State', value: selection.row.is_active ? 'ACTIVE' : 'INACTIVE' },
        { label: 'Checksum (full)', value: selection.row.checksum_full || selection.row.checksum || '—' },
        { label: 'Record id', value: selection.row.id },
      ];
    case 'code_system':
      return [
        { label: 'Name', value: selection.row.name },
        { label: 'Title', value: selection.row.title || '—' },
        { label: 'URL', value: selection.row.url || '—' },
        { label: 'Version', value: selection.row.version || '—' },
        { label: 'Content mode', value: selection.row.content_mode || '—' },
        { label: 'Scope', value: selection.row.is_global ? 'Global' : 'Tenant' },
        { label: 'Concepts', value: formatNumber(selection.row.concept_count) },
        {
          label: 'Sample concepts',
          value: selection.row.sample_concepts?.length
            ? selection.row.sample_concepts.map((c) => `${c.code}${c.display && c.display !== c.code ? ` — ${c.display}` : ''}`).join('; ')
            : '—',
        },
        { label: 'Record id', value: selection.row.id },
      ];
    case 'value_set':
      return [
        { label: 'Name', value: selection.row.name },
        { label: 'Title', value: selection.row.title || '—' },
        { label: 'URL', value: selection.row.url || '—' },
        { label: 'Version', value: selection.row.version || '—' },
        { label: 'Scope', value: selection.row.is_global ? 'Global' : 'Tenant' },
        {
          label: 'Compose',
          value: selection.row.compose && Object.keys(selection.row.compose).length
            ? JSON.stringify(selection.row.compose)
            : '—',
        },
        { label: 'Record id', value: selection.row.id },
      ];
    case 'encounter':
      return [
        { label: 'Patient', value: selection.row.patient_name || 'Not recorded' },
        { label: 'Patient number', value: selection.row.patient_number || '—' },
        { label: 'Class', value: selection.row.encounter_class || '—' },
        { label: 'Status', value: selection.row.status },
        { label: 'Practitioner', value: selection.row.practitioner_name || 'Not recorded' },
        { label: 'Organization', value: selection.row.organization_name || '—' },
        { label: 'Location', value: selection.row.location_name || '—' },
        { label: 'Started', value: formatDateTime(selection.row.start_time) },
        { label: 'Ended', value: formatDateTime(selection.row.end_time) },
        { label: 'Reason', value: selection.row.reason_code || '—' },
        { label: 'Record id', value: selection.row.id },
      ];
    case 'condition':
      return [
        { label: 'Patient', value: selection.row.patient_name || 'Not recorded' },
        { label: 'Display', value: selection.row.display || selection.row.code },
        { label: 'Code', value: selection.row.code },
        { label: 'System', value: selection.row.system || '—' },
        { label: 'Category', value: selection.row.category || '—' },
        { label: 'Clinical status', value: selection.row.clinical_status },
        { label: 'Verification', value: selection.row.verification_status },
        { label: 'Onset', value: formatDateTime(selection.row.onset_date) },
        { label: 'Recorded', value: formatDateTime(selection.row.recorded_date) },
        { label: 'Encounter', value: selection.row.encounter_id || '—' },
        { label: 'Record id', value: selection.row.id },
      ];
    case 'observation':
      return [
        { label: 'Patient', value: selection.row.patient_name || 'Not recorded' },
        { label: 'Display', value: selection.row.display || selection.row.code },
        { label: 'Code', value: selection.row.code },
        { label: 'System', value: selection.row.system || '—' },
        { label: 'Category', value: selection.row.category || '—' },
        { label: 'Status', value: selection.row.status },
        {
          label: 'Value',
          value: selection.row.value_string
            || (selection.row.value_quantity
              ? `${selection.row.value_quantity}${selection.row.value_unit ? ` ${selection.row.value_unit}` : ''}`
              : '—'),
        },
        { label: 'Interpretation', value: selection.row.interpretation || '—' },
        { label: 'Effective', value: formatDateTime(selection.row.effective_time) },
        { label: 'Encounter', value: selection.row.encounter_id || '—' },
        { label: 'Record id', value: selection.row.id },
      ];
    case 'fhir':
      return [
        { label: 'Resource', value: selection.row.resource_type },
        { label: 'Operation', value: selection.row.operation },
        { label: 'State', value: selection.row.state },
        { label: 'HTTP status', value: selection.row.response_status != null ? String(selection.row.response_status) : '—' },
        { label: 'Resource id', value: selection.row.resource_id || '—' },
        { label: 'Idempotency key', value: selection.row.key },
        { label: 'Request hash', value: selection.row.request_hash_full || selection.row.request_hash || '—' },
        { label: 'Actor', value: selection.row.actor },
        { label: 'Created', value: formatDateTime(selection.row.created_at) },
        { label: 'Record id', value: selection.row.id },
      ];
  }
}
