import { useEffect, useRef, useState } from 'react';
import type { ComponentProps, FormEvent, ReactNode } from 'react';
import {
  HQApiError,
  addPatientIdentifier,
  createCustomer,
  createPatient,
  createPractitioner,
  executeHQBusinessAction,
  loadPatientRecord,
  loadPatientIdentifiers,
  setPatientRecordState,
  setPractitionerControlledAuthority,
  updatePatientProfile,
  verifyPatientIdentifier,
  verifyPractitioner,
} from './api.js';
import type { HQBusinessAction, HQWorkItem, PatientIdentifierItem, PatientProfileUpdate, PatientRecord, PatientRegisterRow } from './api.js';
import { Icon } from './icons.js';
import type { IconName } from './icons.js';
import { IntakeModal } from './IntakeModal.js';

export const PEOPLE_SECTIONS = {
  patients: { label: 'Patients', singular: 'Patient', register: 'Register patient', icon: 'patients' },
  practitioners: { label: 'Practitioners', singular: 'Practitioner', register: 'Register practitioner', icon: 'clinical' },
  customers: { label: 'Commercial customers', singular: 'Customer', register: 'Register commercial customer', icon: 'building' },
} as const satisfies Record<string, { label: string; singular: string; register: string; icon: IconName }>;

export type PeopleSection = keyof typeof PEOPLE_SECTIONS;

function peopleLabel(value: string) {
  return value.toUpperCase() === value && value !== 'NGO'
    ? value.toLowerCase().replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase())
    : value;
}

export function PeopleStatus({ value }: { readonly value: string }) {
  const active = ['ACTIVE', 'APPROVED', 'VERIFIED', 'VALID', 'GRANTED', 'LOW'].includes(value);
  const danger = ['BLOCKED', 'CRITICAL', 'DECLINED', 'EXPIRED', 'HIGH', 'REJECTED', 'REVOKED', 'SUSPENDED'].includes(value);
  const warning = ['CREDIT_HOLD', 'MANUAL_REVIEW', 'MEDIUM', 'PAYMENT_REQUIRED', 'UNDER_REVIEW', 'UNVERIFIED'].includes(value);
  return value ? <span className={`status-badge status-${active ? 'active' : danger ? 'suspended' : warning ? 'warning' : 'people-neutral'}`}><i />{peopleLabel(value)}</span> : <span className="muted-cell">—</span>;
}

export function peopleMetric(record: HQWorkItem, label: string) {
  return record.metrics.find((metric) => metric.label === label)?.value ?? '';
}

const dateFormatter = new Intl.DateTimeFormat('en-KE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Nairobi' });

export function PeopleDate({ value }: { readonly value: string | null }) {
  if (!value || !Number.isFinite(Date.parse(value))) return <span className="muted-cell">—</span>;
  return <time dateTime={value}>{dateFormatter.format(new Date(value))}</time>;
}

type DialogProps = {
  readonly csrfToken: string;
  readonly tenantId: string;
  readonly onClose: () => void;
  readonly onSaved: (message: string) => void;
};

type FormDialogProps = {
  readonly title: string;
  readonly description: string;
  readonly icon: IconName;
  readonly onClose: () => void;
  readonly children: ReactNode;
  readonly onSubmit: (fields: FormData) => Promise<void>;
  readonly submitLabel: string;
  readonly busyLabel?: string;
  readonly danger?: boolean;
  readonly wide?: boolean;
};

function FormDialog({ title, description, icon, onClose, wide, ...form }: FormDialogProps) {
  const [busy, setBusy] = useState(false);
  return (
    <IntakeModal busy={busy} className={`people-dialog${wide ? ' people-dialog-wide' : ''}`} description={description} icon={icon} onClose={onClose} returnFocusId="people-directory-title" title={title}>
      <PeopleForm {...form} busy={busy} onBack={onClose} onBusy={setBusy} />
    </IntakeModal>
  );
}

function PeopleForm({ children, submitLabel, busyLabel = 'Saving…', danger, onSubmit, onBack, busy, onBusy, backLabel = 'Cancel' }: Pick<FormDialogProps, 'children' | 'submitLabel' | 'busyLabel' | 'danger' | 'onSubmit'> & {
  readonly busy: boolean;
  readonly onBack: () => void;
  readonly onBusy: (busy: boolean) => void;
  readonly backLabel?: string;
}) {
  const inFlight = useRef(false);
  const [error, setError] = useState('');
  const errorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (inFlight.current) return;
    const form = event.currentTarget;
    const whitespace = Array.from(form.elements).find((field) =>
      (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)
        && field.required && !field.value.trim(),
    );
    if (whitespace instanceof HTMLElement) {
      whitespace.focus();
      setError('Complete the required fields before saving.');
      return;
    }
    const fields = new FormData(form);
    inFlight.current = true;
    onBusy(true);
    setError('');
    try {
      await onSubmit(fields);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'This change could not be saved. Try again.');
    } finally {
      inFlight.current = false;
      onBusy(false);
    }
  };

  return (
    <form className="people-dialog-form" onSubmit={(event) => void submit(event)}>
      <fieldset className="people-dialog-body" disabled={busy}>
        {children}
      </fieldset>
      <footer className="people-dialog-footer">
        {error ? <p className="business-dialog-error" ref={errorRef} role="alert" tabIndex={-1}><Icon name="alert" />{error}</p> : null}
        <div>
          <button className="secondary-button" disabled={busy} onClick={onBack} type="button">{backLabel}</button>
          <button className={danger ? 'primary-button people-danger-button' : 'primary-button'} disabled={busy} type="submit">{busy ? busyLabel : submitLabel}</button>
        </div>
      </footer>
    </form>
  );
}

type FieldProps = { readonly label: string; readonly optional?: boolean; readonly wide?: boolean };

function Field({ label, optional, wide, children }: FieldProps & { readonly children: ReactNode }) {
  return <label className={wide ? 'business-field people-field-wide' : 'business-field'}><span>{label}{optional ? <small>Optional</small> : null}</span>{children}</label>;
}

function TextField({ label, optional, wide, ...input }: FieldProps & ComponentProps<'input'>) {
  return <Field label={label} {...(optional ? { optional } : {})} {...(wide ? { wide } : {})}><input {...input} /></Field>;
}

type Choices = readonly (string | readonly [string, string])[];

function SelectField({ label, choices, ...select }: Omit<FieldProps, 'wide' | 'optional'> & ComponentProps<'select'> & { readonly choices: Choices }) {
  return <Field label={label}><select {...select}>{choices.map((choice) => {
    const [value, text] = typeof choice === 'string' ? [choice, peopleLabel(choice)] : choice;
    return <option key={value} value={value}>{text}</option>;
  })}</select></Field>;
}

function NoteField({ label, name, placeholder }: { readonly label: string; readonly name: string; readonly placeholder: string }) {
  return <Field label={label} wide><textarea maxLength={1000} name={name} placeholder={placeholder} required rows={3} /></Field>;
}

function FormGroup({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return <section className="people-form-group"><h3>{title}</h3><div className="people-form-grid">{children}</div></section>;
}

function DialogNote({ children, danger = false }: { readonly children: ReactNode; readonly danger?: boolean }) {
  return <p className={`people-dialog-note${danger ? ' people-dialog-note-danger' : ''}`}><Icon name={danger ? 'alert' : 'shield'} /><span>{children}</span></p>;
}

function RecordSummary({ record, tenantName }: { readonly record: HQWorkItem; readonly tenantName: string }) {
  return (
    <div className="people-dialog-record">
      <div><strong>{record.title}</strong><small>{[record.reference, record.tenant_name || tenantName].filter(Boolean).join(' · ')}</small></div>
      <PeopleStatus value={record.status} />
    </div>
  );
}

function fieldText(fields: FormData, name: string) {
  return String(fields.get(name) ?? '').trim();
}

const customerTypes = ['PHARMACY', 'HOSPITAL', 'CLINIC', 'WHOLESALER', 'DISTRIBUTOR', 'CORPORATE', 'INSURER', 'INDIVIDUAL', 'RETAIL', 'WHOLESALE', 'GOVERNMENT', 'NGO', 'INTERNAL'] as const;
const professions = ['DOCTOR', 'DENTIST', 'CLINICAL_OFFICER', 'NURSE_PRESCRIBER', 'VETERINARY_PRESCRIBER', 'OTHER_AUTHORIZED_PRESCRIBER'] as const;

export function RegistrationDialog({ section, tenantName, csrfToken, tenantId, onClose, onSaved }: DialogProps & {
  readonly section: PeopleSection;
  readonly tenantName: string;
}) {
  const config = PEOPLE_SECTIONS[section];

  async function register(fields: FormData) {
    const read = (name: string) => fieldText(fields, name);
    switch (section) {
      case 'patients':
        await createPatient({
          internal_reference_id: read('internal_reference_id'),
          patient_number: read('patient_number'),
          first_name: read('first_name'),
          last_name: read('last_name'),
          preferred_name: read('preferred_name'),
          date_of_birth: read('date_of_birth') || null,
          sex: read('sex'),
          phone: read('phone'),
          email: read('email'),
          preferred_language: read('preferred_language'),
          communication_preference: read('communication_preference'),
        }, csrfToken, tenantId);
        break;
      case 'practitioners':
        await createPractitioner({
          first_name: read('first_name'),
          last_name: read('last_name'),
          professional_name: read('professional_name'),
          registration_number: read('registration_number'),
          profession: read('profession'),
          licensing_body: read('licensing_body'),
          licence_issue_date: read('licence_issue_date') || null,
          licence_expiry_date: read('licence_expiry_date') || null,
          prescribing_scope: read('prescribing_scope').split(',').map((scope) => scope.trim()).filter(Boolean),
          organization: null,
          phone: read('phone'),
          email: read('email'),
        }, csrfToken, tenantId);
        break;
      case 'customers':
        await createCustomer({
          customer_number: read('customer_number'),
          legal_name: read('legal_name'),
          trading_name: read('trading_name') || undefined,
          customer_type: read('customer_type'),
          registration_number: read('registration_number') || undefined,
          tax_number: read('tax_number') || undefined,
          contact_email: read('email') || undefined,
          contact_phone: read('phone') || undefined,
          risk_classification: read('risk_classification'),
          controlled_medicine_eligible: fields.has('controlled_medicine_eligible'),
          cold_chain_capable: fields.has('cold_chain_capable'),
        }, csrfToken, tenantId);
        break;
    }
    onSaved(`${config.singular} registered.`);
  }

  return (
    <FormDialog busyLabel="Registering…" description={tenantName} icon={config.icon} onClose={onClose} onSubmit={register} submitLabel={section === 'practitioners' ? 'Register unverified' : config.register} title={config.register} wide>
      {section === 'patients' ? <PatientFields /> : section === 'practitioners' ? <PractitionerFields /> : <CustomerFields />}
    </FormDialog>
  );
}

export function PatientRecordDialog({ patient, tenantId, tenantName, csrfToken, onClose, onSaved, onIdentifiers }: DialogProps & {
  readonly patient: PatientRegisterRow;
  readonly tenantName: string;
  readonly onIdentifiers: () => void;
}) {
  const [record, setRecord] = useState<PatientRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [reason, setReason] = useState('');
  const [stateChange, setStateChange] = useState(false);
  const [stateReason, setStateReason] = useState('');
  const [draft, setDraft] = useState({
    first_name: '', last_name: '', preferred_name: '', date_of_birth: '', sex: 'UNKNOWN',
    preferred_language: '', communication_preference: '', phone: '', email: '',
  });

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    loadPatientRecord(patient.id, tenantId, controller.signal)
      .then((current) => {
        if (controller.signal.aborted) return;
        setRecord(current);
        setDraft({
          first_name: current.first_name,
          last_name: current.last_name,
          preferred_name: current.preferred_name,
          date_of_birth: current.date_of_birth ?? '',
          sex: current.sex,
          preferred_language: current.preferred_language,
          communication_preference: current.communication_preference,
          phone: current.phone ?? '',
          email: current.email ?? '',
        });
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Patient record could not be loaded.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [patient.id, retry, tenantId]);

  const update = (field: keyof typeof draft, value: string) => setDraft((current) => ({ ...current, [field]: value }));
  const canEdit = Boolean(record?.available_actions.includes('profile_edit'));
  const canChangeState = Boolean(record?.available_actions.includes('record_state'));
  const canViewIdentifiers = Boolean(record?.available_actions.includes('identifiers_view'));
  const canManageIdentifiers = Boolean(record?.available_actions.includes('identifiers_manage'));
  const dirty = Boolean(record && (
    draft.first_name !== record.first_name || draft.last_name !== record.last_name
    || draft.preferred_name !== record.preferred_name || draft.date_of_birth !== (record.date_of_birth ?? '')
    || draft.sex !== record.sex || draft.preferred_language !== record.preferred_language
    || draft.communication_preference !== record.communication_preference
    || (record.sensitive_fields_visible && (draft.phone !== (record.phone ?? '') || draft.email !== (record.email ?? '')))
  ));

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!record || busy) return;
    setBusy(true);
    setError('');
    try {
      const payload: PatientProfileUpdate = {
        first_name: draft.first_name,
        last_name: draft.last_name,
        preferred_name: draft.preferred_name,
        date_of_birth: draft.date_of_birth || null,
        sex: draft.sex,
        preferred_language: draft.preferred_language,
        communication_preference: draft.communication_preference,
        reason: reason.trim(),
        ...(record.sensitive_fields_visible ? { phone: draft.phone, email: draft.email } : {}),
      };
      await updatePatientProfile(record.id, payload, csrfToken, tenantId);
      onSaved('Patient profile updated.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Patient profile could not be updated.');
    } finally { setBusy(false); }
  };

  const changeRecordState = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!record || busy) return;
    setBusy(true);
    setError('');
    try {
      await setPatientRecordState(record.id, !record.is_active, stateReason.trim(), csrfToken, tenantId);
      onSaved(record.is_active ? 'Patient record archived. History remains available.' : 'Patient record restored.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Patient record state could not be changed.');
    } finally { setBusy(false); }
  };

  return <IntakeModal busy={busy} className="people-dialog people-dialog-wide patient-record-dialog" description={tenantName + ' · ' + (patient.patient_number || 'Patient number not assigned')} icon="patients" onClose={onClose} returnFocusId="people-directory-title" title={'Patient record · ' + patient.full_name}>
    {loading ? <div className="people-dialog-body"><p className="people-muted" role="status">Loading the current patient record…</p></div> : !record ? (
      <div className="people-dialog-body">
        <div className="people-directory-state"><Icon name="alert" /><p role="alert">{error || 'Patient record unavailable.'}</p><button className="secondary-button" onClick={() => setRetry((value) => value + 1)} type="button">Retry</button></div>
      </div>
    ) : <div className="people-dialog-body">
      <div className="patient-record-summary">
        <span><small>Record state</small><PeopleStatus value={record.is_active ? 'ACTIVE' : 'ARCHIVED'} /></span>
        <span><small>Identity review</small><PeopleStatus value={record.verification_status} /></span>
        <span><small>Consent</small><PeopleStatus value={record.consent_status} /></span>
        <span><small>Patient number</small><code>{record.patient_number || 'Not assigned'}</code></span>
      </div>
      <DialogNote>{canEdit ? 'Profile corrections require a reason and are audited. Patient number, consent, verification and clinical history are protected from direct edits.' : 'Read-only patient summary. Editing and record state actions need additional permission.'}</DialogNote>
      {!record.sensitive_fields_visible ? <p className="people-muted">Phone and email are hidden by your current access level.</p> : null}
      <form className="people-patient-profile" onSubmit={(event) => void saveProfile(event)}>
        <fieldset className="patient-profile-fields" disabled={!canEdit || busy}>
          <FormGroup title="Patient identity">
            <TextField autoComplete="given-name" label="First name" maxLength={120} name="first_name" onChange={(event) => update('first_name', event.target.value)} required value={draft.first_name} />
            <TextField autoComplete="family-name" label="Last name" maxLength={120} name="last_name" onChange={(event) => update('last_name', event.target.value)} required value={draft.last_name} />
            <TextField label="Preferred name" maxLength={160} name="preferred_name" onChange={(event) => update('preferred_name', event.target.value)} optional value={draft.preferred_name} />
            <TextField label="Date of birth" name="date_of_birth" onChange={(event) => update('date_of_birth', event.target.value)} optional type="date" value={draft.date_of_birth} />
            <SelectField choices={ [['UNKNOWN', 'Not recorded'], 'FEMALE', 'MALE', 'OTHER'] } label="Sex" name="sex" onChange={(event) => update('sex', event.target.value)} value={draft.sex} />
            <TextField label="Preferred language" maxLength={40} name="preferred_language" onChange={(event) => update('preferred_language', event.target.value)} optional value={draft.preferred_language} />
            <SelectField choices={ [['', 'Not specified'], 'PHONE', 'SMS', 'EMAIL'] } label="Communication preference" name="communication_preference" onChange={(event) => update('communication_preference', event.target.value)} value={draft.communication_preference} />
            {record.sensitive_fields_visible ? <>
              <TextField autoComplete="tel" label="Phone" maxLength={40} name="phone" onChange={(event) => update('phone', event.target.value)} optional type="tel" value={draft.phone} />
              <TextField autoComplete="email" label="Email" maxLength={254} name="email" onChange={(event) => update('email', event.target.value)} optional type="email" value={draft.email} />
            </> : null}
            {canEdit ? <Field label="Reason for profile correction" wide><textarea maxLength={500} onChange={(event) => setReason(event.target.value)} placeholder="For example, corrected spelling from a verified patient document" required rows={2} value={reason} /></Field> : null}
          </FormGroup>
        </fieldset>
        {error ? <p className="business-dialog-error" role="alert"><Icon name="alert" />{error}</p> : null}
        <footer className="people-dialog-footer"><div>
          {canViewIdentifiers ? <button className="secondary-button" onClick={onIdentifiers} type="button">{canManageIdentifiers ? 'Manage identifiers' : 'View identifiers'}</button> : null}
          {canChangeState ? <button className="secondary-button people-danger-link" onClick={() => { setStateChange((open) => !open); setStateReason(''); setError(''); }} type="button">{record.is_active ? 'Archive record' : 'Restore record'}</button> : null}
          <button className="secondary-button" onClick={onClose} type="button">Close</button>
          {canEdit ? <button className="primary-button" disabled={busy || !dirty || !reason.trim()} type="submit">{busy ? 'Saving…' : 'Save profile'}</button> : null}
        </div></footer>
      </form>
      {stateChange && canChangeState ? <form className="patient-record-state-form" onSubmit={(event) => void changeRecordState(event)}>
        <strong>{record.is_active ? 'Archive this patient record?' : 'Restore this patient record?'}</strong>
        <p>{record.is_active ? 'Archiving keeps the patient and all history. It does not permanently delete the record.' : 'Restoring returns this patient record to active status.'}</p>
        <Field label="Reason" wide><textarea maxLength={500} onChange={(event) => setStateReason(event.target.value)} required rows={2} value={stateReason} /></Field>
        <div><button className="secondary-button" disabled={busy} onClick={() => setStateChange(false)} type="button">Cancel</button><button className="primary-button" disabled={busy || !stateReason.trim()} type="submit">{busy ? 'Saving…' : record.is_active ? 'Confirm archive' : 'Confirm restore'}</button></div>
      </form> : null}
    </div>}
  </IntakeModal>;
}

function PatientFields() {
  return <>
    <DialogNote>Use a local reference for registration. Consent remains not recorded here. Add national IDs and insurance numbers under Protected identifiers after saving.</DialogNote>
    <FormGroup title="Patient details">
      <TextField autoComplete="off" label="Internal reference" maxLength={255} name="internal_reference_id" required wide />
      <TextField label="First name" maxLength={120} name="first_name" required />
      <TextField label="Last name" maxLength={120} name="last_name" required />
      <TextField label="Patient number" maxLength={80} name="patient_number" optional />
      <TextField label="Preferred name" maxLength={160} name="preferred_name" optional />
      <TextField label="Date of birth" name="date_of_birth" optional type="date" />
      <SelectField choices={ [['UNKNOWN', 'Not recorded'], 'FEMALE', 'MALE', 'OTHER'] } defaultValue="UNKNOWN" label="Sex" name="sex" />
    </FormGroup>
    <FormGroup title="Contact preferences">
      <TextField label="Phone" maxLength={40} name="phone" optional type="tel" />
      <TextField label="Email" maxLength={254} name="email" optional type="email" />
      <TextField label="Preferred language" maxLength={40} name="preferred_language" optional placeholder="e.g. Kiswahili" />
      <SelectField choices={ [['', 'Not specified'], 'PHONE', ['SMS', 'SMS'], 'EMAIL'] } label="Communication preference" name="communication_preference" />
    </FormGroup>
  </>;
}

function PractitionerFields() {
  return <>
    <DialogNote>The practitioner starts unverified. Review the licence before granting any controlled-medicine authority.</DialogNote>
    <FormGroup title="Practitioner details">
      <TextField label="First name" maxLength={100} name="first_name" required />
      <TextField label="Last name" maxLength={100} name="last_name" required />
      <TextField label="Professional name" maxLength={255} name="professional_name" optional />
      <SelectField choices={professions} label="Profession" name="profession" />
    </FormGroup>
    <FormGroup title="Licence">
      <TextField label="Registration / licence number" maxLength={100} name="registration_number" required />
      <TextField label="Licensing body" maxLength={100} name="licensing_body" required />
      <TextField label="Licence issue date" name="licence_issue_date" optional type="date" />
      <TextField label="Licence expiry date" name="licence_expiry_date" optional type="date" />
      <TextField label="Prescribing scope" name="prescribing_scope" optional placeholder="Comma-separated, e.g. General, Paediatric" wide />
    </FormGroup>
    <FormGroup title="Contact details">
      <TextField label="Phone" maxLength={40} name="phone" optional type="tel" />
      <TextField label="Email" maxLength={254} name="email" optional type="email" />
    </FormGroup>
  </>;
}

function CustomerFields() {
  return <>
    <DialogNote>New customers start under review. Approve the customer before activating the account.</DialogNote>
    <FormGroup title="Business details">
      <TextField label="Customer number" maxLength={64} name="customer_number" required />
      <SelectField choices={customerTypes} label="Customer type" name="customer_type" />
      <TextField label="Legal name" maxLength={255} name="legal_name" required />
      <TextField label="Trading name" maxLength={255} name="trading_name" optional />
      <TextField label="Registration number" maxLength={128} name="registration_number" optional />
      <TextField label="KRA tax PIN" maxLength={128} name="tax_number" optional />
      <TextField label="Contact email" maxLength={254} name="email" optional type="email" />
      <TextField label="Contact phone" maxLength={64} name="phone" optional type="tel" />
    </FormGroup>
    <FormGroup title="Risk and capabilities">
      <SelectField choices={['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']} defaultValue="MEDIUM" label="Risk classification" name="risk_classification" />
      <div className="people-field-wide people-checks">
        <label className="business-checkbox"><input name="controlled_medicine_eligible" type="checkbox" />Controlled medicines eligible</label>
        <label className="business-checkbox"><input name="cold_chain_capable" type="checkbox" />Cold-chain capable</label>
      </div>
    </FormGroup>
  </>;
}

const licenceStates = ['VALID', 'ACTIVE', 'UNVERIFIED', 'EXPIRED', 'SUSPENDED', 'REVOKED'] as const;

export function PractitionerReviewDialog({ record, csrfToken, tenantId, tenantName, onSaved, onClose }: DialogProps & {
  readonly record: HQWorkItem;
  readonly tenantName: string;
}) {
  const [decision, setDecision] = useState('');
  const availableStates = licenceStates.filter((state) => {
    const valid = state === 'VALID' || state === 'ACTIVE';
    return decision === 'VERIFIED' ? valid : decision === 'REJECTED' ? !valid : true;
  });
  const currentState = availableStates.find((state) => state === peopleMetric(record, 'Licence'));

  return (
    <FormDialog description="Record the verification decision and the source checked." icon="shield" onClose={onClose} onSubmit={async (fields) => {
      await verifyPractitioner(record.id, {
        verification_state: fieldText(fields, 'decision'),
        licence_status: fieldText(fields, 'licence_status'),
        verification_note: fieldText(fields, 'note'),
        evidence_reference: fieldText(fields, 'evidence'),
      }, csrfToken, tenantId);
      onSaved('Practitioner licence review recorded.');
    }} submitLabel="Record review" title="Review practitioner licence">
      <RecordSummary record={record} tenantName={tenantName} />
      <FormGroup title="Review decision">
        <SelectField choices={ [['', 'Select a decision'], 'VERIFIED', 'MANUAL_REVIEW', 'REJECTED'] } label="Decision" name="decision" onChange={(event) => setDecision(event.target.value)} required value={decision} />
        <SelectField choices={availableStates} defaultValue={currentState ?? availableStates[0]} key={decision} label="Licence status" name="licence_status" required />
        <NoteField label="Review note" name="note" placeholder="Describe what was checked and the basis for your decision" />
        <TextField label="Evidence reference" maxLength={255} name="evidence" optional={decision !== 'VERIFIED'} placeholder="Regulator register, document reference, or case number" required={decision === 'VERIFIED'} wide />
      </FormGroup>
    </FormDialog>
  );
}

export function PractitionerAuthorityDialog({ record, revoke, csrfToken, tenantId, tenantName, onSaved, onClose }: DialogProps & {
  readonly record: HQWorkItem;
  readonly revoke: boolean;
  readonly tenantName: string;
}) {
  const title = revoke ? 'Revoke controlled-medicine authority' : 'Grant controlled-medicine authority';
  return (
    <FormDialog danger={revoke} description="Controlled-medicine prescribing" icon={revoke ? 'alert' : 'shield'} onClose={onClose} onSubmit={async (fields) => {
      await setPractitionerControlledAuthority(record.id, {
        action: revoke ? 'REVOKE' : 'GRANT',
        reason: fieldText(fields, 'reason'),
        evidence_reference: fieldText(fields, 'evidence'),
      }, csrfToken, tenantId);
      onSaved(revoke ? 'Controlled-medicine authority revoked.' : 'Controlled-medicine authority granted.');
    }} submitLabel={revoke ? 'Revoke authority' : 'Grant authority'} title={title}>
      <RecordSummary record={record} tenantName={tenantName} />
      <DialogNote danger={revoke}>{revoke ? 'This immediately removes controlled-medicine prescribing authority for this practitioner.' : 'Use current regulator evidence to support the grant.'}</DialogNote>
      <FormGroup title="Decision details">
        <NoteField label="Reason" name="reason" placeholder="Record the reason for this decision" />
        {!revoke ? <TextField label="Evidence reference" maxLength={255} name="evidence" placeholder="Regulator evidence or approval reference" required wide /> : null}
      </FormGroup>
    </FormDialog>
  );
}

export function CustomerActionDialog({ action, record, csrfToken, tenantName, onSaved, onClose }: Omit<DialogProps, 'tenantId'> & {
  readonly action: HQBusinessAction;
  readonly record: HQWorkItem;
  readonly tenantName: string;
}) {
  return (
    <FormDialog danger={action.tone === 'danger'} description="Commercial customer governance" icon={action.tone === 'danger' ? 'alert' : 'building'} onClose={onClose} onSubmit={async (fields) => {
      await executeHQBusinessAction(action, record, csrfToken, { reason: fieldText(fields, 'reason') });
      onSaved('Customer status updated.');
    }} submitLabel={action.label} title={action.label}>
      <RecordSummary record={record} tenantName={tenantName} />
      <DialogNote danger={action.tone === 'danger'}>{action.confirm}</DialogNote>
      <NoteField label={action.fields.find((field) => field.name === 'reason')?.label || 'Reason'} name="reason" placeholder="Record the business reason for this decision" />
    </FormDialog>
  );
}

const identifierTypes: Choices = [ ['NATIONAL_ID', 'National ID'], 'PASSPORT', 'BIRTH_CERTIFICATE', 'HOSPITAL_NUMBER', 'INSURANCE_NUMBER', ['REFUGEE_ID', 'Refugee ID'], 'OTHER' ];
const identifierLabel = (type: string) => type === 'NATIONAL_ID' ? 'National ID' : type === 'REFUGEE_ID' ? 'Refugee ID' : peopleLabel(type);

export function PatientIdentifiersDialog({ record, tenantId, tenantName, csrfToken, canManage, onClose }: Omit<DialogProps, 'onSaved'> & {
  readonly record: HQWorkItem;
  readonly tenantName: string;
  readonly canManage: boolean;
}) {
  const [rows, setRows] = useState<readonly PatientIdentifierItem[] | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<'list' | 'add' | PatientIdentifierItem>('list');
  const [decision, setDecision] = useState('');
  const [notice, setNotice] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const stepBody = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    loadPatientIdentifiers(record.id, tenantId, controller.signal)
      .then((items) => { if (!controller.signal.aborted) setRows(items); })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof HQApiError && cause.status === 403 ? 'Your current access does not allow viewing these identifiers.' : 'Protected identifiers could not be loaded.');
        }
      });
    return () => controller.abort();
  }, [record.id, retry, tenantId]);

  useEffect(() => {
    if (step === 'list') heading.current?.focus({ preventScroll: true });
    else stepBody.current?.querySelector<HTMLElement>('select')?.focus({ preventScroll: true });
  }, [step]);

  const backToList = () => { setDecision(''); setStep('list'); };

  return (
    <IntakeModal busy={busy} className="people-dialog people-dialog-wide" description="Patient identity" icon="security" initialFocus="heading" onClose={onClose} returnFocusId="people-directory-title" title={step === 'list' ? 'Protected identifiers' : step === 'add' ? 'Add patient identifier' : 'Review patient identifier'}>
      {step === 'list' ? <>
        <div aria-labelledby="people-identifiers-heading" className="people-dialog-body" role="region" tabIndex={0}>
          <RecordSummary record={record} tenantName={tenantName} />
          <DialogNote>{canManage ? 'Identifier values are displayed in masked form. New identifiers start unverified.' : 'Identifier values are displayed in masked form.'}</DialogNote>
          <h3 className="people-identifier-heading" id="people-identifiers-heading" ref={heading} tabIndex={-1}>Recorded identifiers</h3>
          <div role="status" className={notice ? 'people-success' : 'sr-only'}>{notice}</div>
          {error ? <div className="people-directory-state"><p role="alert">{error}</p><button className="secondary-button" onClick={() => { setError(''); setRetry((value) => value + 1); }} type="button">Retry</button></div>
            : !rows ? <p className="people-muted" role="status">Loading protected identifiers…</p>
              : !rows.length ? <p className="people-muted">No identifiers have been recorded for this patient.</p>
                : <ul className="people-identifier-list">
                  {rows.map((item) => <li key={item.id}>
                    <div><strong>{identifierLabel(item.identifier_type)}</strong><code>{item.masked_value}</code>
                      {item.issuing_authority || item.system ? <small>{item.issuing_authority || item.system}</small> : null}
                      {item.expiry_date ? <small>Expires <PeopleDate value={item.expiry_date} /></small> : null}
                    </div>
                    <PeopleStatus value={item.verification_status} />
                    {canManage && item.verification_status === 'UNVERIFIED' ? <button aria-label={`Review ${identifierLabel(item.identifier_type)} ${item.masked_value}`} className="secondary-button" onClick={() => { setNotice(''); setStep(item); }} type="button">Review</button> : null}
                  </li>)}
                </ul>}
        </div>
        <footer className="people-dialog-footer"><div><button className="secondary-button" onClick={onClose} type="button">Done</button>
          {canManage && rows ? <button className="primary-button" onClick={() => { setNotice(''); setStep('add'); }} type="button"><Icon name="plus" /> Add identifier</button> : null}
        </div></footer>
      </> : (
        <PeopleForm backLabel="Back to identifiers" busy={busy} key={step === 'add' ? 'add' : step.id} onBack={backToList} onBusy={setBusy} onSubmit={async (fields) => {
          if (step === 'add') {
            const item = await addPatientIdentifier(record.id, {
              identifier_type: fieldText(fields, 'type'),
              value: fieldText(fields, 'value'),
              system: fieldText(fields, 'system'),
              issuing_authority: fieldText(fields, 'authority'),
              issue_date: fieldText(fields, 'issue_date') || null,
              expiry_date: fieldText(fields, 'expiry_date') || null,
            }, csrfToken, tenantId);
            setRows((current) => [item, ...(current ?? [])]);
            setNotice('Identifier added. It is ready for review.');
          } else {
            const item = await verifyPatientIdentifier(record.id, step.id, {
              verification_status: fieldText(fields, 'decision'),
              verification_note: fieldText(fields, 'note'),
              evidence_reference: fieldText(fields, 'evidence'),
            }, csrfToken, tenantId);
            setRows((current) => current?.map((row) => row.id === item.id ? item : row) ?? [item]);
            setNotice('Identifier review recorded.');
          }
          backToList();
        }} submitLabel={step === 'add' ? 'Save unverified identifier' : 'Record decision'}>
          <div className="people-identifier-step" ref={stepBody}>
            <RecordSummary record={record} tenantName={tenantName} />
            {step === 'add' ? <FormGroup title="Identifier details">
              <SelectField choices={identifierTypes} label="Identifier type" name="type" />
              <TextField autoComplete="off" label="Identifier value" maxLength={255} name="value" required spellCheck={false} />
              <TextField label="Issuing authority" maxLength={160} name="authority" optional />
              <TextField label="Identifier system" maxLength={255} name="system" optional />
              <TextField label="Issue date" name="issue_date" optional type="date" />
              <TextField label="Expiry date" name="expiry_date" optional type="date" />
            </FormGroup> : <>
              <DialogNote>{identifierLabel(step.identifier_type)} · {step.masked_value}</DialogNote>
              <FormGroup title="Review details">
                <SelectField choices={ [['', 'Select a decision'], 'VERIFIED', 'REJECTED', 'EXPIRED'] } label="Decision" name="decision" onChange={(event) => setDecision(event.target.value)} required value={decision} />
                <NoteField label="Review note" name="note" placeholder="Describe what was checked" />
                <TextField label="Evidence reference" maxLength={255} name="evidence" optional={decision !== 'VERIFIED'} required={decision === 'VERIFIED'} wide />
              </FormGroup>
            </>}
          </div>
        </PeopleForm>
      )}
    </IntakeModal>
  );
}
