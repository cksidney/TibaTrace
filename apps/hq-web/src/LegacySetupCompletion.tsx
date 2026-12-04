import { IntakeModal } from './IntakeModal.js';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { loadInventoryLocations, releaseLegacySetup, searchTenantSkus, stageLegacySetup } from './api.js';
import type { HQInventoryLocationItem, HQSku, LegacySetupItem } from './api.js';
import { formatStockQuantity } from './stockQuantity.js';

export function LegacySetupCompletion({ item, tenantId, csrfToken, onClose, onSaved, onCreateMedicineSku }: {
  readonly item: LegacySetupItem; readonly tenantId: string; readonly csrfToken: string;
  readonly onClose: () => void; readonly onSaved: () => void; readonly onCreateMedicineSku?: (() => void) | undefined;
}) {
  const [skus, setSkus] = useState<readonly HQSku[]>([]);
  const [locations, setLocations] = useState<readonly HQInventoryLocationItem[]>([]);
  const [skuId, setSkuId] = useState('');
  const savedSkuCode = item.review.opening_sku_code ?? '';
  const name = item.display_name ?? item.source_name;
  const [skuQuery, setSkuQuery] = useState(savedSkuCode || item.review.barcode ||
    (item.review.item_kind === 'MEDICINE' ? name.trim().split(/\s+/)[0] ?? '' : ''));
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const confirmedBranchId = item.review.opening_branch || item.count_confirmation?.branch_id;
  const [branchId, setBranchId] = useState(item.completion?.branch_id ?? confirmedBranchId ?? '');
  const [locationId, setLocationId] = useState(item.completion?.phase === 'QUARANTINED' ? '' : item.review.opening_quarantine ?? '');
  const [productConfirmed, setProductConfirmed] = useState(false);
  const [unitConfirmed, setUnitConfirmed] = useState(false);
  const [storage, setStorage] = useState<string>(item.review.opening_storage ?? '');
  const [taxInclusive, setTaxInclusive] = useState(item.review.opening_tax_inclusive == null ? '' : String(item.review.opening_tax_inclusive));
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const nonmedicine = item.review.item_kind === "SUPPLY" || item.review.item_kind === "SERVICE";
  const releasing = item.completion?.phase === 'QUARANTINED';
  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    loadInventoryLocations(tenantId, controller.signal)
      .then((places) => {
        if (!controller.signal.aborted) setLocations(places.filter((place) => place.status === 'ACTIVE'));
      })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Setup options could not be loaded.'); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [tenantId]);
  useEffect(() => {
    const query = skuQuery.trim();
    if (releasing || !query) {
      setSkus([]); setSearching(false);
      return;
    }
    const controller = new AbortController();
    setSearching(true); setSearchError('');
    const timer = window.setTimeout(() => {
      searchTenantSkus(tenantId, query, controller.signal).then((products) => {
        if (controller.signal.aborted) return;
        const active = products.filter((sku) => sku.status === 'ACTIVE' && sku.is_saleable
          && (sku.product_kind ?? 'MEDICINE') === item.review.item_kind
          && sku.sales_unit?.trim().toLowerCase() === item.review.sales_unit?.trim().toLowerCase()
          && sku.tax_category === item.review.tax_category);
        setSkus(active);
        setSkuId(active.find((sku) => sku.sku_code === savedSkuCode)?.id ?? '');
      }).catch((cause: unknown) => {
        if (!controller.signal.aborted) setSearchError(cause instanceof Error ? cause.message : 'Could not find tenant SKUs.');
      }).finally(() => { if (!controller.signal.aborted) setSearching(false); });
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [tenantId, item.review.item_kind, item.review.sales_unit, item.review.tax_category, releasing, savedSkuCode, skuQuery]);
  const branches = [...new Map(locations.map((location) => [location.branch, location.branch_name ?? location.branch])).entries()];
  const selectedBranchId = branchId || (branches.length === 1 ? branches[0]?.[0] ?? '' : '');
  const selectedSku = skus.find((sku) => sku.id === skuId);
  const selectingMedicineSku = !releasing && !nonmedicine && !selectedSku;
  const storageChoices = locations.filter((place) => place.branch === selectedBranchId && Boolean(place.quarantine_capability) !== releasing
    && !place.returns_capability && !['DAMAGED', 'EXPIRED', 'TRANSIT'].includes(place.location_type)
    && (storage !== 'COLD_CHAIN' || place.cold_chain_capability));
  const selectedLocationId = storageChoices.some((place) => place.id === locationId) ? locationId
    : (!releasing && storageChoices.length === 1 ? storageChoices[0]?.id ?? '' : '');
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || searching || searchError || selectingMedicineSku) return;
    setBusy(true); setError('');
    try {
      if (releasing) await releaseLegacySetup(item, selectedLocationId, reason.trim(), csrfToken, tenantId);
      else await stageLegacySetup(item, { sku_id: skuId || null, branch_id: selectedBranchId, quarantine_location_id: selectedLocationId, product_match_confirmed: productConfirmed, unit_match_confirmed: unitConfirmed, storage_requirement: storage, tax_inclusive: taxInclusive === 'true', reason: reason.trim() }, csrfToken, tenantId);
      onSaved();
    } catch (cause: unknown) { setError(cause instanceof Error ? cause.message : 'Opening setup could not be completed.'); }
    finally { setBusy(false); }
  };
  return <IntakeModal title={releasing ? 'Independent opening-stock release' : selectingMedicineSku && !savedSkuCode ? 'Prepare medicine SKU' : 'Stage opening setup'} busy={busy} onClose={onClose}><div className="legacy-detail">
    <p><strong>{name}</strong> · confirmed {formatStockQuantity(item.review.counted_quantity)} {item.review.sales_unit}, KES {item.review.confirmed_price} per sales unit.</p>
    {!releasing && item.count_confirmation && <p>Verified physical count from {item.count_confirmation.counted_on} · {item.count_confirmation.branch}</p>}
    {!releasing && item.assigned_sku_code && <p>Reserved SKU <strong>{item.assigned_sku_code}</strong></p>}
    <p>{releasing ? 'The linked price version must be independently approved, published and effective. A different quality-authorized user then confirms the actual batches and moves quarantine stock into saleable storage.' : nonmedicine ? 'Use a matching governed supply/service SKU, or create one from the confirmed manager details. Supplies enter quarantine with an internal custody lot when no manufacturer batch is tracked. Services create no physical stock.' : 'Create and activate the exact reviewed medicine/pack in the catalogue first. This step creates only a price draft and quarantined opening stock; it does not approve a price or release stock. Imported quantities are never used automatically.'}</p>
    <form onSubmit={(event) => void submit(event)}><fieldset disabled={busy}><div className="legacy-fields">
      {!releasing && <>
        <label>Find a tenant SKU<input type="search" value={skuQuery} placeholder="SKU, name or barcode" onChange={(event) => {
          setSkuQuery(event.target.value); setSkuId(''); setSkus([]); setSearchError('');
        }} /></label>
        <label>Governed tenant SKU<select required={!nonmedicine} disabled={searching} value={skuId} onChange={(event) => setSkuId(event.target.value)}><option value="">{nonmedicine ? "Create reviewed supply/service SKU" : "Select the exact product/pack"}</option>{skus.map((sku) => <option key={sku.id} value={sku.id}>{sku.sku_code} · {sku.display_name} · {sku.sales_unit}</option>)}</select>
          {selectedSku ? <small>{selectedSku.package_description} · {selectedSku.tax_category}</small>
            : <small>{searching ? 'Searching…' : skuQuery.trim() && skus.length === 0 && !searchError ? 'No active SKU matches this search, selling unit and VAT category.' : 'Choose the same selling pack as the verified count.'}</small>}
        </label>
        {!selectingMedicineSku && <label>Confirmed pack storage requirement<select required value={storage} onChange={(event) => setStorage(event.target.value)}><option value="">Confirm from actual pack</option><option value="AMBIENT">Ambient</option><option value="COLD_CHAIN">Cold chain</option></select></label>}</>}
      {!selectingMedicineSku && <>
      <label>Branch<select required disabled={releasing || Boolean(confirmedBranchId)} value={selectedBranchId} onChange={(event) => { setBranchId(event.target.value); setLocationId(''); }}><option value="">Select branch</option>{branches.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
      <label>{releasing ? 'Saleable destination' : 'Quarantine custody'}<select required value={selectedLocationId} onChange={(event) => setLocationId(event.target.value)}><option value="">Select storage location</option>{storageChoices.map((place) => <option key={place.id} value={place.id}>{place.name} · {place.location_code}</option>)}</select><small>{storageChoices.length ? 'Storage capability is checked on staging or release.' : 'Select a branch with suitable storage.'}</small></label>
      {!releasing && <label>Does the selling price include applicable tax?<select required value={taxInclusive} onChange={(event) => setTaxInclusive(event.target.value)}><option value="">Confirm tax inclusion</option><option value="true">Yes</option><option value="false">No</option></select></label>}
      </>}
    </div>
      {!releasing && !selectingMedicineSku && <><label className="legacy-exclude"><input required type="checkbox" checked={productConfirmed} onChange={(event) => setProductConfirmed(event.target.checked)} />{nonmedicine ? "I verified the supply/service identity and sales pack. This item has no clinical medicine identity and cannot be dispensed as a prescription." : "I compared the actual pack and reviewed national reference with this exact SKU, strength, form and manufacturer."}</label>
        <label className="legacy-exclude"><input required type="checkbox" checked={unitConfirmed} onChange={(event) => setUnitConfirmed(event.target.checked)} />Confirmed quantities and prices use the same selling unit as this SKU.</label></>}
      {!selectingMedicineSku && <label className="legacy-notes">{releasing ? 'Quality inspection evidence / release reason' : 'Mapping evidence / setup reason'}<textarea required maxLength={2000} value={reason} onChange={(event) => setReason(event.target.value)} /></label>}
      {(error || searchError) && <p className="legacy-error" role="alert">{error || searchError}</p>}
      {selectingMedicineSku && savedSkuCode && !searching && skus.length === 0 && !searchError && <p>Check that {savedSkuCode} is active in Commercial SKUs before staging.</p>}
      <footer className="legacy-actions">
        <button className="secondary-button" type="button" onClick={onClose}>Close</button>
        {selectingMedicineSku && onCreateMedicineSku && !savedSkuCode && skuQuery.trim() && !searching && !searchError && skus.length === 0
          && <button className="primary-button" type="button" onClick={onCreateMedicineSku}>Create medicine SKU draft</button>}
        {!selectingMedicineSku && <button className="primary-button" type="submit" disabled={searching || Boolean(searchError)}>{busy ? 'Working…' : releasing ? 'Release verified opening stock' : 'Stage for approval'}</button>}
      </footer>
    </fieldset></form>
  </div></IntakeModal>;
}
