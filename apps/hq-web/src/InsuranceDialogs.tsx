import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { createDraftClaimFromSupply, createInsuranceCoverageSetup, createInsurer, loadClaimIntakeSupplies, loadInsuranceCoverageSetupOptions } from './api.js';
import type { ClaimIntakeSupply, InsuranceClaim, InsuranceCoverage, InsuranceCoverageSetupInput, InsuranceCoverageSetupOptions } from './api.js';
import { Icon } from './icons.js';
import type { IconName } from './icons.js';
import { IntakeModal } from './IntakeModal.js';
import { ListSearch } from './SearchableList.js';
import { formatDateTime, titleCase } from './WorkspaceDisplay.js';

type DialogProps = { readonly csrfToken: string; readonly tenantId: string; readonly onClose: () => void };

function useInsuranceSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const submit = async (event: FormEvent, action: () => Promise<void>, fallback: string) => {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try { await action(); } catch (reason) { setError(reason instanceof Error ? reason.message : fallback); }
    finally { inFlight.current = false; setBusy(false); }
  };
  return { busy, error, submit };
}

function InsuranceForm({ title, description, icon, wide = false, busy, error, action, disabled, onClose, onSubmit, children }: {
  readonly title: string; readonly description: string; readonly icon: IconName; readonly wide?: boolean;
  readonly busy: boolean; readonly error: string; readonly action: string; readonly disabled?: boolean;
  readonly onClose: () => void; readonly onSubmit: (event: FormEvent) => void; readonly children: ReactNode;
}) {
  return <IntakeModal title={title} description={description} icon={icon} busy={busy} initialFocus="heading"
    className={`insurance-browser insurance-form${wide ? ' insurance-form-wide' : ''}`} onClose={onClose}>
    <form onSubmit={onSubmit}>
      <div className="insurance-dialog-body"><fieldset className="insurance-fields" disabled={busy}>{children}</fieldset></div>
      <footer>
        {error ? <p className="business-dialog-error" role="alert"><Icon name="alert" /> {error}</p> : null}
        <button className="secondary-button" type="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button className="primary-button" type="submit" disabled={busy || disabled}>{busy ? 'Saving…' : action}</button>
      </footer>
    </form>
  </IntakeModal>;
}

function ReadFailure({ text, onRetry }: { readonly text: string; readonly onRetry: () => void }) {
  return <div className="pricing-load-error" role="alert"><span>{text}</span><button className="secondary-button" type="button" onClick={onRetry}>Try again</button></div>;
}

export function InsurerDialog({ csrfToken, tenantId, onClose, onCreated }: DialogProps & { readonly onCreated: (name: string) => void }) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState('PUBLIC');
  const [adapter, setAdapter] = useState('SHA');
  const [environment, setEnvironment] = useState('SANDBOX');
  const { busy, error, submit } = useInsuranceSubmit();
  return <InsuranceForm title="Configure insurer" description="Choose the adapter and environment for this pharmacy." icon="building" busy={busy} error={error}
    action="Save insurer" disabled={!code.trim() || !name.trim()} onClose={onClose} onSubmit={(event) => void submit(event, async () => {
      const insurer = await createInsurer({ code: code.trim(), name: name.trim(), insurer_type: type, integration_adapter: adapter, environment, status: 'ACTIVE' }, csrfToken, tenantId);
      onCreated(insurer.name);
    }, 'Could not configure this insurer.')}>
    <div className="insurance-form-grid">
      <label className="business-field"><span>Insurer code</span><input required placeholder="e.g. SHA-KE" value={code} onChange={(event) => setCode(event.target.value)} /></label>
      <label className="business-field"><span>Insurer name</span><input required value={name} onChange={(event) => setName(event.target.value)} /></label>
      <label className="business-field"><span>Insurer type</span><select value={type} onChange={(event) => setType(event.target.value)}>
        <option value="PUBLIC">Public health financing</option><option value="PRIVATE">Private insurer</option><option value="EMPLOYER">Employer-funded scheme</option>
        <option value="TPA">Third-party administrator</option><option value="COMMUNITY">Community mutual fund</option>
      </select></label>
      <label className="business-field"><span>Adapter</span><select value={adapter} onChange={(event) => setAdapter(event.target.value)}>
        <option value="SHA">Social Health Authority (SHA)</option><option value="PRIVATE_REST">Private insurer REST API</option>
        <option value="BATCH_FILE">SFTP / batch file export</option><option value="MANUAL_PORTAL">Manual portal</option>
      </select></label>
      <label className="business-field"><span>Environment</span><select value={environment} onChange={(event) => setEnvironment(event.target.value)}>
        <option value="SANDBOX">Sandbox</option><option value="PRODUCTION">Production</option>
      </select></label>
    </div>
    <p className="business-dialog-confirm"><Icon name="shield" /> Connection endpoints and credentials are provisioned separately.</p>
  </InsuranceForm>;
}

const emptyMapping = { sku_id: '', insurer_item_code: '', insurer_item_name: '' };

type CoverageDraft = Omit<InsuranceCoverageSetupInput, 'item_mappings'>;
const defaultCoverage: CoverageDraft = {
  insurer_id: '', scheme_code: '', scheme_name: '', plan_code: '', plan_name: '', patient_id: '', membership_number: '', principal_name: '',
  contact_phone: '', email: '', valid_from: '', valid_to: '', relationship: 'SELF', dependent_code: '00', annual_limit: '', copay_amount: '0', coinsurance_percentage: '0',
};

export function InsuranceCoverageSetupDialog({ csrfToken, tenantId, onClose, onCreated }: DialogProps & { readonly onCreated: (coverage: InsuranceCoverage) => void }) {
  const [options, setOptions] = useState<InsuranceCoverageSetupOptions>();
  const [retry, setRetry] = useState(0);
  const [loadingError, setLoadingError] = useState('');
  const [draft, setDraft] = useState(defaultCoverage);
  const [patientSearch, setPatientSearch] = useState('');
  const [mappings, setMappings] = useState([{ ...emptyMapping, key: 0 }]);
  const nextKey = useRef(1);
  const { busy, error, submit } = useInsuranceSubmit();

  useEffect(() => {
    const controller = new AbortController();
    void loadInsuranceCoverageSetupOptions(tenantId, controller.signal).then((result) => {
      if (!controller.signal.aborted) {
        setOptions(result);
        if (result.insurers.length === 1) setDraft((current) => ({ ...current, insurer_id: result.insurers[0]?.id ?? '' }));
      }
    }).catch((reason: unknown) => {
      if (!controller.signal.aborted) setLoadingError(reason instanceof Error ? reason.message : 'Could not load coverage setup options.');
    });
    return () => controller.abort();
  }, [tenantId, retry]);

  const set = (field: keyof CoverageDraft, value: string) => setDraft((current) => ({ ...current, [field]: value }));
  const input = (field: keyof CoverageDraft, label: string, attrs: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> = {}) => (
    <label className="business-field"><span>{label}</span><input {...attrs} value={draft[field]} onChange={(event) => set(field, event.target.value)} /></label>
  );
  const update = (key: number, field: keyof typeof emptyMapping, value: string) => setMappings((current) => current.map((mapping) => mapping.key === key ? { ...mapping, [field]: value } : mapping));
  const required: readonly (keyof CoverageDraft)[] = ['insurer_id', 'patient_id', 'scheme_code', 'scheme_name', 'plan_code', 'plan_name', 'membership_number', 'principal_name', 'valid_from', 'valid_to', 'annual_limit', 'dependent_code'];
  const ready = options && options.insurers.length > 0 && options.patients.length > 0 && options.skus.length > 0;
  const canSave = ready && required.every((field) => draft[field].trim()) && mappings.every((item) => item.sku_id && item.insurer_item_code.trim() && item.insurer_item_name.trim());
  const patientTerm = patientSearch.trim().toLowerCase();
  const candidates = options?.patients.filter((patient) => patient.id === draft.patient_id || `${patient.full_name} ${patient.patient_number}`.toLowerCase().includes(patientTerm));
  return <InsuranceForm title="Set up member coverage" description="Link a patient to sandbox coverage and confirm the insurer’s item codes." icon="users" wide busy={busy} error={error}
    action="Save member coverage" disabled={!canSave} onClose={onClose} onSubmit={(event) => void submit(event, async () => {
      if (!canSave) return;
      onCreated(await createInsuranceCoverageSetup({ ...draft, item_mappings: mappings.map(({ sku_id, insurer_item_code, insurer_item_name }) => ({ sku_id, insurer_item_code, insurer_item_name })) }, tenantId, csrfToken));
    }, 'Could not configure member coverage.')}>
    {loadingError ? <ReadFailure text={loadingError} onRetry={() => { setLoadingError(''); setRetry((value) => value + 1); }} /> :
      !options ? <p className="pricing-message" role="status">Loading coverage setup options…</p> : !ready ?
        <p className="pricing-message">Set up an active sandbox insurer, patient record and active medicine SKU to continue.</p> : <>
          <section className="insurance-form-section" aria-label="Patient and insurer">
            <h3>Patient and insurer</h3><div className="insurance-form-grid">
              <label className="business-field"><span>Sandbox insurer</span><select required value={draft.insurer_id} onChange={(event) => set('insurer_id', event.target.value)}>
                <option value="">Choose an insurer</option>{options.insurers.map((insurer) => <option key={insurer.id} value={insurer.id}>{insurer.name}</option>)}
              </select></label>
              <label className="business-field"><span>Find patient</span><input type="search" placeholder="Name or patient number" value={patientSearch} onChange={(event) => setPatientSearch(event.target.value)} /></label>
              <label className="business-field"><span>Covered patient</span><select required value={draft.patient_id} onChange={(event) => set('patient_id', event.target.value)}>
                <option value="">{candidates?.length ? 'Choose a patient' : 'No matching patients'}</option>{candidates?.map((patient) => <option value={patient.id} key={patient.id}>{patient.full_name} · {patient.patient_number}</option>)}
              </select></label>
              {input('membership_number', 'Membership number', { required: true, maxLength: 128 })}
              {input('principal_name', 'Principal member name', { required: true, maxLength: 255 })}
              <label className="business-field"><span>Patient relationship</span><select value={draft.relationship} onChange={(event) => set('relationship', event.target.value)}>
                <option value="SELF">Principal member</option><option value="SPOUSE">Spouse</option><option value="CHILD">Child</option><option value="PARENT">Parent</option><option value="OTHER">Other dependent</option>
              </select></label>
              {input('dependent_code', 'Dependent code', { required: true, maxLength: 32 })}
            </div>
            <details className="insurance-optional"><summary>Member contact details (optional)</summary><div className="insurance-form-grid">
              {input('contact_phone', 'Phone', { type: 'tel', maxLength: 64 })}{input('email', 'Email', { type: 'email', maxLength: 254 })}
            </div></details>
          </section>
          <section className="insurance-form-section" aria-label="Plan and benefits">
            <h3>Plan and benefits</h3><div className="insurance-form-grid">
              {input('scheme_code', 'Scheme code', { required: true, maxLength: 64 })}{input('scheme_name', 'Scheme name', { required: true, maxLength: 255 })}
              {input('plan_code', 'Plan code', { required: true, maxLength: 64 })}{input('plan_name', 'Plan name', { required: true, maxLength: 255 })}
              {input('valid_from', 'Coverage starts', { required: true, type: 'date' })}{input('valid_to', 'Coverage ends', { required: true, type: 'date', min: draft.valid_from })}
              {input('annual_limit', 'Annual benefit limit (KES)', { type: 'number', required: true, min: 0, step: '0.01' })}
              {input('copay_amount', 'Copay (KES)', { type: 'number', min: 0, step: '0.01' })}
              {input('coinsurance_percentage', 'Coinsurance (%)', { type: 'number', min: 0, max: 100, step: '0.01' })}
            </div>
          </section>
          <section className="insurance-form-section" aria-label="Insurer medicine codes">
            <h3>Insurer medicine codes</h3>
            {mappings.map(({ key, ...mapping }) => <div className="insurance-mapping" key={key}>
              <label className="business-field"><span>Medicine SKU</span><select required value={mapping.sku_id} onChange={(event) => update(key, 'sku_id', event.target.value)}>
                <option value="">Choose a medicine</option>{options.skus.filter((sku) => sku.id === mapping.sku_id || !mappings.some((other) => other.sku_id === sku.id)).map((sku) => <option key={sku.id} value={sku.id}>{sku.sku_code} · {sku.display_name} · {sku.unit}</option>)}
              </select></label>
              <label className="business-field"><span>Insurer item code</span><input required maxLength={128} value={mapping.insurer_item_code} onChange={(event) => update(key, 'insurer_item_code', event.target.value)} /></label>
              <label className="business-field"><span>Insurer item name</span><input required maxLength={255} value={mapping.insurer_item_name} onChange={(event) => update(key, 'insurer_item_name', event.target.value)} /></label>
              <button type="button" className="icon-button" aria-label="Remove item mapping" disabled={mappings.length < 2} onClick={() => setMappings((current) => current.filter((item) => item.key !== key))}><Icon name="close" /></button>
            </div>)}
            <button className="secondary-button insurance-add-mapping" type="button" disabled={mappings.length >= 200 || mappings.length >= options.skus.length} onClick={() => {
              const key = nextKey.current++;
              setMappings((current) => [...current, { ...emptyMapping, key }]);
            }}><Icon name="plus" /> Add item code</button>
          </section>
        </>}
  </InsuranceForm>;
}

export function ClaimIntakeDialog({ csrfToken, tenantId, onClose, onCreated }: DialogProps & { readonly onCreated: (claim: InsuranceClaim) => void }) {
  const [supplies, setSupplies] = useState<readonly ClaimIntakeSupply[]>();
  const [loadingError, setLoadingError] = useState('');
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState('');
  const [supplyId, setSupplyId] = useState('');
  const [coverageId, setCoverageId] = useState('');
  const [claimNumber, setClaimNumber] = useState('');
  const [pricingReference, setPricingReference] = useState('');
  const [unitPrices, setUnitPrices] = useState<Record<string, string>>({});
  const { busy, error, submit } = useInsuranceSubmit();

  useEffect(() => {
    const controller = new AbortController();
    void loadClaimIntakeSupplies(tenantId, controller.signal).then((result) => {
      if (!controller.signal.aborted) setSupplies(result);
    }).catch((reason: unknown) => {
      if (!controller.signal.aborted) setLoadingError(reason instanceof Error ? reason.message : 'Supplied episodes could not be loaded.');
    });
    return () => controller.abort();
  }, [tenantId, retry]);

  const term = query.trim().toLowerCase();
  const ready = supplies?.filter((supply) => supply.coverage_options.length) ?? [];
  const matches = (supply: ClaimIntakeSupply) => `${supply.supply_number} ${supply.dispensing_number}`.toLowerCase().includes(term);
  const candidates = ready.filter((supply) => supply.id === supplyId || matches(supply));
  const blocked = supplies?.filter((supply) => !supply.coverage_options.length && matches(supply)) ?? [];
  const selected = ready.find((supply) => supply.id === supplyId);
  const skuLines = selected ? [...new Map(selected.lines.map((line) => [line.sku_id, line])).values()] : [];
  const canSave = selected && coverageId && claimNumber.trim() && pricingReference.trim() && skuLines.length > 0 && skuLines.every((line) => unitPrices[line.sku_id]);
  return <InsuranceForm title="Create draft claim" description="Choose a recorded supply and enter the insurer’s tariff. Drafts are saved for review." icon="insurance" busy={busy} error={error}
    action="Create draft claim" disabled={!canSave} onClose={onClose} onSubmit={(event) => void submit(event, async () => {
      if (!canSave || !selected) return;
      onCreated(await createDraftClaimFromSupply({ supply_id: selected.id, coverage_id: coverageId, claim_number: claimNumber.trim(), pricing_reference: pricingReference.trim(),
        unit_prices: Object.fromEntries(skuLines.map((line) => [line.sku_id, unitPrices[line.sku_id] ?? ''])) }, tenantId, csrfToken));
    }, 'Could not create the draft claim.')}>
    {loadingError ? <ReadFailure text={loadingError} onRetry={() => { setLoadingError(''); setRetry((value) => value + 1); }} /> :
      !supplies ? <p className="pricing-message" role="status">Loading unclaimed supply events…</p> : !supplies.length ?
        <p className="pricing-message">No unclaimed supply events. Claims need a recorded medicine supply.</p> : <>
          <ListSearch label="Find by supply or dispensing reference" value={query} onChange={setQuery} />
          <label className="business-field"><span>Supplied episode</span><select required value={supplyId} disabled={!candidates.length} onChange={(event) => {
            const next = ready.find((supply) => supply.id === event.target.value);
            setSupplyId(next?.id ?? '');
            setCoverageId(next?.coverage_options.length === 1 ? next.coverage_options[0]?.id ?? '' : '');
            setClaimNumber(next ? `CLM-${next.supply_number}`.slice(0, 64) : '');
            setUnitPrices({});
            setPricingReference('');
          }}><option value="">{candidates.length ? 'Choose a supply' : 'No eligible supplies match'}</option>
            {candidates.map((supply) => <option key={supply.id} value={supply.id}>{supply.supply_number} · {supply.dispensing_number} · {titleCase(supply.status)}</option>)}
          </select></label>
          {blocked.length ? <details className="insurance-optional" open={!ready.length}><summary>{blocked.length} {blocked.length === 1 ? 'supply needs' : 'supplies need'} coverage or item codes</summary>
            <ul className="insurance-blocked">{blocked.map((supply) => <li key={supply.id}><strong>{supply.supply_number}</strong><span>{supply.blocked_reason || 'Review member coverage and insurer item codes.'}</span></li>)}</ul>
          </details> : null}
        </>}
    {selected ? <>
      <p className="insurance-supply-date">Supplied {formatDateTime(selected.supplied_at)}</p>
      <div className="insurance-form-grid">
        <label className="business-field"><span>Current coverage</span><select required value={coverageId} onChange={(event) => setCoverageId(event.target.value)}>
          <option value="">Choose coverage</option>{selected.coverage_options.map((coverage) => <option key={coverage.id} value={coverage.id}>{coverage.insurer_name} · {coverage.scheme_name} · {coverage.membership_number}</option>)}
        </select></label>
        <label className="business-field"><span>Claim reference</span><input required maxLength={64} value={claimNumber} onChange={(event) => setClaimNumber(event.target.value)} /></label>
      </div>
      <section className="insurance-form-section" aria-label="Tariff unit prices"><h3>Tariff unit prices</h3>
        {skuLines.map((line) => <label className="business-field insurance-tariff" key={line.sku_id}>
          <span><strong>{line.display_name}</strong><small>{line.sku_code} · {line.quantity} {line.unit} supplied</small></span>
          <input aria-label={`Tariff unit price for ${line.display_name}`} required type="number" min="0.01" step="0.01" value={unitPrices[line.sku_id] ?? ''}
            onChange={(event) => setUnitPrices((current) => ({ ...current, [line.sku_id]: event.target.value }))} />
        </label>)}
        <label className="business-field"><span>Pricing basis / tariff reference</span><input required maxLength={160} placeholder="Tariff version or authorised price source" value={pricingReference} onChange={(event) => setPricingReference(event.target.value)} /></label>
      </section>
    </> : null}
  </InsuranceForm>;
}
