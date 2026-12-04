import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { clinicalPageLoader, ingestClinicalRecord } from './api.js';
import type { ClinicalIntakeInput, ClinicalIntakeKind, HQEncounter, WorkspacePage, WorkspacePageQuery } from './api.js';
import { IntakeModal } from './IntakeModal.js';
import { Icon } from './icons.js';
import { ListPagination, ListSearch, useWorkspacePage } from './SearchableList.js';
import { formatDateTime, titleCase } from './WorkspaceDisplay.js';

export function ClinicalIntakeDialog({
  csrfToken,
  tenantId,
  onClose,
  onCreated,
}: {
  readonly csrfToken: string;
  readonly tenantId: string;
  readonly onClose: () => void;
  readonly onCreated: (label: string) => void;
}) {
  const inFlight = useRef(false);
  const [kind, setKind] = useState<ClinicalIntakeKind>('encounters');
  const [patientId, setPatientId] = useState('');
  const [encounterId, setEncounterId] = useState('');
  const [status, setStatus] = useState('IN_PROGRESS');
  const [encounterClass, setEncounterClass] = useState('AMB');
  const [code, setCode] = useState('');
  const [system, setSystem] = useState('');
  const [display, setDisplay] = useState('');
  const [category, setCategory] = useState('');
  const [verificationStatus, setVerificationStatus] = useState('UNCONFIRMED');
  const [reasonCode, setReasonCode] = useState('');
  const [startTime, setStartTime] = useState(() => localDateTimeValue());
  const [endTime, setEndTime] = useState('');
  const [onsetDate, setOnsetDate] = useState('');
  const [effectiveTime, setEffectiveTime] = useState(() => localDateTimeValue());
  const [valueKind, setValueKind] = useState<'quantity' | 'string'>('quantity');
  const [valueQuantity, setValueQuantity] = useState('');
  const [valueUnit, setValueUnit] = useState('');
  const [valueString, setValueString] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const changeKind = (next: ClinicalIntakeKind) => {
    setKind(next);
    setEncounterId('');
    setCode('');
    setSystem('');
    setDisplay('');
    setCategory('');
    setStatus(next === 'encounters' ? 'IN_PROGRESS' : next === 'conditions' ? 'ACTIVE' : 'FINAL');
    setError('');
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (inFlight.current || !patientId) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      let payload: ClinicalIntakeInput;
      if (kind === 'encounters') {
        payload = {
          patient_id: patientId,
          status,
          encounter_class: encounterClass,
          ...(startTime ? { start_time: new Date(startTime).toISOString() } : {}),
          ...(endTime ? { end_time: new Date(endTime).toISOString() } : {}),
          ...(reasonCode.trim() ? { reason_code: reasonCode.trim() } : {}),
        };
      } else if (kind === 'conditions') {
        payload = {
          patient_id: patientId,
          ...(encounterId ? { encounter_id: encounterId } : {}),
          clinical_status: status,
          verification_status: verificationStatus,
          code: code.trim(),
          ...(system.trim() ? { system: system.trim() } : {}),
          ...(display.trim() ? { display: display.trim() } : {}),
          ...(category.trim() ? { category: category.trim() } : {}),
          ...(onsetDate ? { onset_date: new Date(onsetDate).toISOString() } : {}),
        };
      } else {
        payload = {
          patient_id: patientId,
          status,
          ...(encounterId ? { encounter_id: encounterId } : {}),
          code: code.trim(),
          ...(system.trim() ? { system: system.trim() } : {}),
          ...(display.trim() ? { display: display.trim() } : {}),
          ...(category.trim() ? { category: category.trim() } : {}),
          ...(effectiveTime ? { effective_time: new Date(effectiveTime).toISOString() } : {}),
          ...(valueKind === 'quantity'
            ? { value_quantity: valueQuantity, value_unit: valueUnit.trim() }
            : { value_string: valueString.trim() }),
        };
      }
      await ingestClinicalRecord(kind, payload, csrfToken, tenantId);
      onCreated(kind === 'encounters' ? 'Encounter' : kind === 'conditions' ? 'Condition' : 'Observation');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The clinical record could not be saved.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return <IntakeModal title="Add clinical record" icon="clinical" description="Choose the patient and enter the actual clinical record." busy={busy} initialFocus="heading" className="gov-dialog gov-form" onClose={onClose}>
    <form onSubmit={(event) => void submit(event)}>
      <div className="gov-dialog-body"><fieldset className="gov-fields" disabled={busy}>
        <div className="clinical-intake-grid">
              <label className="business-field">
                <span>Record type</span>
                <select onChange={(event) => changeKind(event.target.value as ClinicalIntakeKind)} value={kind}>
                  <option value="encounters">Encounter</option>
                  <option value="conditions">Condition</option>
                  <option value="observations">Observation</option>
                </select>
              </label>
        </div>
        <ClinicalChoice label="Patient" required load={loadPatients} tenantId={tenantId} value={patientId} onChange={(value) => { setPatientId(value); setEncounterId(''); }}
          describe={(row) => `${row.full_name} · ${row.patient_number}`} />
        {kind !== 'encounters' && patientId ? <ClinicalChoice key={patientId} label="Related encounter" scope={patientId} load={loadEncounters} tenantId={tenantId} value={encounterId} onChange={setEncounterId}
          describe={(row) => `${formatDateTime(row.start_time)} · ${row.encounter_class} · ${titleCase(row.status)}`} /> : null}
            {kind === 'encounters' ? (
              <>
                <div className="clinical-intake-grid">
                  <label className="business-field">
                    <span>Encounter status</span>
                    <select onChange={(event) => setStatus(event.target.value)} value={status}>
                      {['PLANNED', 'ARRIVED', 'TRIAGED', 'IN_PROGRESS', 'ONLEAVE', 'FINISHED', 'CANCELLED'].map((item) => <option key={item} value={item}>{titleCase(item)}</option>)}
                    </select>
                  </label>
                  <label className="business-field">
                    <span>Encounter class</span>
                    <select onChange={(event) => setEncounterClass(event.target.value)} value={encounterClass}>
                      {Object.entries(encounterClasses).map(([item, label]) => <option key={item} value={item}>{label}</option>)}
                    </select>
                  </label>
                </div>
                <div className="clinical-intake-grid">
                  <label className="business-field"><span>Start time</span><input onChange={(event) => setStartTime(event.target.value)} type="datetime-local" value={startTime} /></label>
                  <label className="business-field"><span>End time <small>Required when finished</small></span><input onChange={(event) => setEndTime(event.target.value)} type="datetime-local" min={startTime} required={status === 'FINISHED'} value={endTime} /></label>
                </div>
                <label className="business-field"><span>Reason code <small>Optional</small></span><input maxLength={100} onChange={(event) => setReasonCode(event.target.value)} value={reasonCode} /></label>
              </>
            ) : (
              <>
                <div className="clinical-intake-grid">
                  <label className="business-field">
                    <span>{kind === 'conditions' ? 'Clinical status' : 'Observation status'}</span>
                    <select onChange={(event) => setStatus(event.target.value)} value={status}>
                      {(kind === 'conditions'
                        ? ['ACTIVE', 'RECURRENCE', 'RELAPSE', 'INACTIVE', 'REMISSION', 'RESOLVED']
                        : ['REGISTERED', 'PRELIMINARY', 'FINAL', 'AMENDED', 'CORRECTED', 'CANCELLED', 'UNKNOWN']
                      ).map((item) => <option key={item} value={item}>{titleCase(item)}</option>)}
                    </select>
                  </label>
                  {kind === 'conditions' ? (
                    <label className="business-field">
                      <span>Verification</span>
                      <select onChange={(event) => setVerificationStatus(event.target.value)} value={verificationStatus}>
                        {['UNCONFIRMED', 'PROVISIONAL', 'DIFFERENTIAL', 'CONFIRMED', 'REFUTED', 'ENTERED_IN_ERROR'].map((item) => <option key={item} value={item}>{titleCase(item)}</option>)}
                      </select>
                    </label>
                  ) : (
                    <label className="business-field"><span>Category <small>Optional</small></span><input maxLength={100} onChange={(event) => setCategory(event.target.value)} value={category} /></label>
                  )}
                </div>
                {kind === 'conditions' ? (
                  <label className="business-field"><span>Category <small>Optional</small></span><input maxLength={100} onChange={(event) => setCategory(event.target.value)} value={category} /></label>
                ) : null}
                <div className="clinical-intake-grid">
                  <label className="business-field"><span>Code</span><input maxLength={100} onChange={(event) => setCode(event.target.value)} required value={code} /></label>
                  <label className="business-field"><span>Code system <small>Optional</small></span><input maxLength={255} onChange={(event) => setSystem(event.target.value)} placeholder="https://…" value={system} /></label>
                </div>
                <label className="business-field"><span>Display text <small>Optional</small></span><input maxLength={255} onChange={(event) => setDisplay(event.target.value)} value={display} /></label>
                {kind === 'conditions' ? (
                  <label className="business-field"><span>Onset time <small>Optional</small></span><input onChange={(event) => setOnsetDate(event.target.value)} type="datetime-local" value={onsetDate} /></label>
                ) : (
                  <>
                    <label className="business-field"><span>Effective time</span><input onChange={(event) => setEffectiveTime(event.target.value)} type="datetime-local" value={effectiveTime} /></label>
                    <div className="clinical-intake-grid">
                      <label className="business-field"><span>Value type</span><select onChange={(event) => setValueKind(event.target.value as 'quantity' | 'string')} value={valueKind}><option value="quantity">Measured quantity</option><option value="string">Text value</option></select></label>
                      {valueKind === 'quantity' ? (
                        <label className="business-field"><span>Value</span><input inputMode="decimal" onChange={(event) => setValueQuantity(event.target.value)} required type="number" step="0.0001" value={valueQuantity} /></label>
                      ) : (
                        <label className="business-field"><span>Value</span><input maxLength={255} onChange={(event) => setValueString(event.target.value)} required value={valueString} /></label>
                      )}
                    </div>
                    {valueKind === 'quantity' ? <label className="business-field"><span>Unit</span><input maxLength={50} onChange={(event) => setValueUnit(event.target.value)} required value={valueUnit} /></label> : null}
                  </>
                )}
              </>
            )}

      </fieldset></div>
      <footer>
        {error ? <p className="business-dialog-error" role="alert"><Icon name="alert" /> {error}</p> : null}
        <button className="secondary-button" disabled={busy} onClick={onClose} type="button">Cancel</button>
        <button className="primary-button" disabled={busy || !patientId} type="submit">{busy ? 'Saving…' : 'Save clinical record'}</button>
      </footer>
    </form>
  </IntakeModal>;
}

const encounterClasses = {
  AMB: 'Ambulatory', EMER: 'Emergency', FLD: 'Field', HH: 'Home health', IMP: 'Inpatient',
  OBSENC: 'Observation', PRENC: 'Pre-admission', SS: 'Short stay', VR: 'Virtual',
};

const loadPatients = clinicalPageLoader<{ id: string; full_name: string; patient_number: string }>('patients');
const loadEncounters = clinicalPageLoader<HQEncounter>('encounters');

function ClinicalChoice<Row extends { id: string }>({ label, load, tenantId, scope = '', required = false, value, onChange, describe }: {
  readonly label: string; readonly tenantId: string; readonly scope?: string; readonly required?: boolean; readonly value: string;
  readonly load: (tenantId: string, query: WorkspacePageQuery, signal: AbortSignal) => Promise<WorkspacePage<Row>>;
  readonly onChange: (value: string) => void; readonly describe: (row: Row) => string;
}) {
  const list = useWorkspacePage(load, tenantId, scope);
  const [selectedLabel, setSelectedLabel] = useState('');
  const rows = list.data?.rows ?? [];
  return <div className="gov-choice">
    <ListSearch label={`Find ${label.toLowerCase()}`} value={list.search} onChange={list.setSearch} />
    <label className="business-field"><span>{label}{required ? '' : ' (optional)'}</span>
      <select required={required} value={value} onChange={(event) => {
        const id = event.target.value;
        const row = rows.find((candidate) => candidate.id === id);
        if (row) setSelectedLabel(describe(row));
        onChange(id);
      }}>
        <option value="">{list.data === undefined ? 'Loading…' : !rows.length ? 'No matches' : `Choose ${label.toLowerCase()}`}</option>
        {value && !rows.some((row) => row.id === value) ? <option value={value}>{selectedLabel}</option> : null}
        {rows.map((row) => <option key={row.id} value={row.id}>{describe(row)}</option>)}
      </select>
    </label>
    {list.data === null ? <div className="pricing-load-error" role="alert"><span>Could not load this list.</span><button className="secondary-button" type="button" onClick={list.retry}>Try again</button></div> : null}
    <ListPagination page={list.page} count={list.count} onPage={list.setPage} />
  </div>;
}

function localDateTimeValue(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
