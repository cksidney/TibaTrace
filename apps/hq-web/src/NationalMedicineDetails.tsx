import { useEffect, useState } from 'react';
import { loadGovernmentCatalogue } from './api.js';
import type { GovernmentCatalogueMedicine } from './api.js';

export function matchNationalMedicine(records: readonly GovernmentCatalogueMedicine[], code: string, ppb: string) {
  const registration = ppb.trim().toLowerCase();
  if (!code.trim() || !registration) return undefined;
  return records.find((record) => record.code === code.trim() &&
    record.licence_identifier.trim().toLowerCase() === registration && ['ACTIVE', 'INACTIVE'].includes(record.status));
}

type LookupResult = { readonly message: string; readonly medicine?: GovernmentCatalogueMedicine; readonly onRetry?: () => void };

export function useNationalMedicineDetails(tenantId: string, etcdId: string, ppb: string): LookupResult {
  const code = etcdId.trim();
  const registration = ppb.trim();
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify([tenantId, code, registration, attempt]);
  const [lookup, setLookup] = useState<(LookupResult & { readonly key: string }) | null>(null);

  useEffect(() => {
    if (!code || !registration) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      loadGovernmentCatalogue({ exactCode: code, tenantId }, controller.signal).then(({ results }) => {
        if (controller.signal.aborted) return;
        const medicine = matchNationalMedicine(results, code, registration);
        const reference = results.find((record) => record.code === code);
        if (medicine) setLookup({ key, medicine, message: '' });
        else setLookup({ key, message: !reference ? 'The eTCD ID was not found in the National Catalogue.'
          : reference.status === 'DISCONTINUED' ? 'The national reference is discontinued. Review the pack before choosing a reference.'
            : 'The PPB registration does not match this eTCD ID. Check both against the pack.' });
      }).catch(() => {
        if (!controller.signal.aborted) setLookup({ key, message: 'The National Catalogue could not be reached.', onRetry: () => setAttempt((current) => current + 1) });
      });
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [code, registration, key, tenantId]);

  if (!code || !registration) return { message: 'Enter both IDs to fill the medicine details.' };
  return lookup?.key === key ? lookup : { message: 'Checking the National Catalogue…' };
}

export function NationalMedicineIdentifiers({ etcdId, ppb, onEtcdChange, onPpbChange }: {
  readonly etcdId: string;
  readonly ppb: string;
  readonly onEtcdChange: (value: string) => void;
  readonly onPpbChange: (value: string) => void;
}) {
  return <div className="national-medicine-identifiers">
    <label className="business-field"><span>National Drug eTCD ID</span>
      <input name="master_catalogue_code" value={etcdId} maxLength={120} autoComplete="off" onChange={(event) => onEtcdChange(event.target.value)} />
    </label>
    <label className="business-field"><span>PPB registration number</span>
      <input name="ppb_registration_number" value={ppb} maxLength={160} autoComplete="off" onChange={(event) => onPpbChange(event.target.value)} />
    </label>
  </div>;
}

export function NationalMedicineDetails({ medicine, message, onRetry }: LookupResult) {
  if (!medicine) return <div className="national-medicine-details">
    <span role="status">{message}</span>
    {onRetry && <button type="button" className="secondary-button" onClick={onRetry}>Retry lookup</button>}
  </div>;
  const fields = [
    ['Generic medicine', medicine.generic_name], ['Brand', medicine.brand_name], ['Strength', medicine.strength],
    ['Dosage form', medicine.dosage_form], ['Manufacturer', medicine.manufacturer_name || 'Unlisted in the national record'],
    ['Route', medicine.route],
  ];
  return <section className="national-medicine-details" aria-label="National Catalogue match" aria-live="polite">
    <strong>National Catalogue match</strong>
    <dl>{fields.filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
  </section>;
}
