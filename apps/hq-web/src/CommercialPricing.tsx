import { createPortal } from 'react-dom';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { commandCommercialList, loadCommercialEntries, loadCommercialLists, loadCommercialPriceOptions, saveCommercialEntry, saveCommercialList } from './api.js';
import type { CommercialPriceEntry, CommercialPriceList, CommercialPriceOptions } from './api.js';
import './CommercialPricing.css';
import { IntakeModal } from './IntakeModal.js';
import { SearchableList, PricingSkuPicker } from './SearchableList.js';

export function CommercialPricing({ tenantId, csrfToken, onClose }: {
  readonly tenantId: string;
  readonly csrfToken: string;
  readonly onClose?: () => void;
}) {
  const inFlight = useRef(false);
  const [modal, setModal] = useState<'entry' | 'list' | null>(null);
  const [lists, setLists] = useState<readonly CommercialPriceList[]>([]);
  const [options, setOptions] = useState<CommercialPriceOptions | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reason, setReason] = useState('');
  const [key, setKey] = useState(() => window.crypto.randomUUID());
  const [code, setCode] = useState(''); const [name, setName] = useState(''); const [from, setFrom] = useState(''); const [isDefault, setDefault] = useState(false);
  const [editingEntry, setEditingEntry] = useState<CommercialPriceEntry | null>(null); const [sku, setSku] = useState(''); const [price, setPrice] = useState(''); const [minimum, setMinimum] = useState('1');
  const [entryFrom, setEntryFrom] = useState(''); const [entryTo, setEntryTo] = useState(''); const [active, setActive] = useState(true);
  const resetEntry = () => { setEditingEntry(null); setSku(''); setPrice(''); setMinimum('1'); setEntryFrom(''); setEntryTo(''); setActive(true); };
  useEffect(() => { setModal(null); setSelectedId(''); setLists([]); setOptions(null); setNotice(''); setReason(''); setCode(''); setName(''); setFrom(''); setDefault(false); resetEntry(); setKey(window.crypto.randomUUID()); }, [tenantId]);
  useEffect(() => { resetEntry(); setReason(''); setCode(''); setName(''); setFrom(''); setDefault(false); setKey(window.crypto.randomUUID()); }, [selectedId]);
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setError('');
    void Promise.allSettled([loadCommercialLists(tenantId, controller.signal), loadCommercialPriceOptions(tenantId, controller.signal)])
      .then(([loadedLists, loadedOptions]) => {
        if (controller.signal.aborted) return;
        if (loadedLists.status === 'fulfilled') setLists(loadedLists.value);
        if (loadedOptions.status === 'fulfilled') setOptions(loadedOptions.value);
        const failed = [loadedLists, loadedOptions].find((result) => result.status === 'rejected');
        if (failed) setError(failed.reason instanceof Error ? failed.reason.message : 'Commercial prices could not be loaded.');
        setLoading(false);
      });
    return () => controller.abort();
  }, [tenantId, refresh]);
  const selected = lists.find((list) => list.id === selectedId);
  const editId = editingEntry?.id ?? '';
  const execute = async (operation: () => Promise<unknown>) => {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setError(''); setNotice('');
    try { await operation(); setModal(null); setKey(window.crypto.randomUUID()); setRefresh((value) => value + 1); setNotice('Commercial pricing step recorded. Publication still requires current independent approval.'); }
    catch (cause: unknown) { setError(`${cause instanceof Error ? cause.message : 'Command failed.'} Refresh the record before retrying an uncertain result; the command key is retained.`); }
    finally { inFlight.current = false; setBusy(false); }
  };
  const create = (event: FormEvent) => { event.preventDefault(); void execute(async () => {
    const payload = { code, name, effective_from: from, is_default: isDefault, reason, idempotency_key: key, change_reason: reason };
    const result = selected && selected.status !== 'DRAFT'
      ? await commandCommercialList(selected.id, 'new-draft', payload, tenantId, csrfToken)
      : await saveCommercialList({ ...payload, currency: 'KES' }, tenantId, csrfToken);
    setSelectedId(result.id);
  }); };
  const edit = (entry: CommercialPriceEntry) => { setModal('entry'); setEditingEntry(entry); setSku(entry.sku); setPrice(entry.unit_price); setMinimum(entry.minimum_quantity); setEntryFrom(entry.effective_from); setEntryTo(entry.effective_to ?? ''); setActive(entry.is_active); };
  const review = (operation: string) => { if (selected) void execute(() => commandCommercialList(selected.id, 'govern', {
    operation, reason, idempotency_key: key, expected_content_hash: selected.governance.content_hash,
  }, tenantId, csrfToken)); };
  const content = <article className={onClose ? 'commercial-pricing' : 'panel commercial-pricing'}>
    {!onClose ? <h2>Commercial B2B price lists</h2> : null}
    {error && <p role="alert" className="inline-alert">{error}</p>}{notice && <p role="status" className="inline-success">{notice}</p>}
    {loading && <p role="status">Loading commercial price records…</p>}
    {!options ? <p role="status">{error ? 'Commercial workspace unavailable.' : 'Loading commercial pricing…'}</p> : <fieldset disabled={busy || loading}>
      <label className="business-field">Commercial list<select value={selectedId} onChange={(event) => { setSelectedId(event.target.value); setEditingEntry(null); }}><option value="">Choose list or create</option>{lists.map((list) => <option key={list.id} value={list.id}>{list.code} · {list.name} · {list.governance.state}</option>)}</select></label>
      <label className="business-field">Specific change/review reason<input required value={reason} onChange={(event) => setReason(event.target.value)} maxLength={1000} /></label>
      {selected && <><p>{selected.currency} · {selected.effective_from} to {selected.effective_to ?? 'open-ended'} · {selected.is_default ? 'Default' : 'Customer-assigned'} · {selected.governance.state}</p>
        {selected.status === 'DRAFT' && <div className="button-row">
          {options.can_edit && <button type="button" disabled={!reason.trim()} onClick={() => review('submit')}>Submit exact draft</button>}
          {options.can_approve && selected.governance.state === 'SUBMITTED' && <><button type="button" disabled={!reason.trim()} onClick={() => review('approve')}>Independent approval</button><button type="button" disabled={!reason.trim()} onClick={() => review('reject')}>Reject draft</button></>}
          {options.can_publish && selected.governance.state === 'APPROVED' && <button type="button" disabled={!reason.trim()} onClick={() => review('publish')}>Publish approved prices</button>}
        </div>}
        {selected.status === 'ACTIVE' && options.can_publish && <button type="button" disabled={!reason.trim()} onClick={() => void execute(() => commandCommercialList(selected.id, 'archive', { reason }, tenantId, csrfToken))}>Archive list with reason</button>}
        {selected.status === 'DRAFT' && options.can_edit && <button type="button" onClick={() => { resetEntry(); setModal('entry'); }}>Add draft price</button>}
        <SearchableList
          columns={['Item / SKU', 'Unit price', 'Minimum quantity', 'Effective dates', 'Active', ...(selected.status === 'DRAFT' && options.can_edit ? ['Actions'] : [])]}
          empty="No prices in this list."
          key={selected.id}
          label="Commercial list prices"
          loader={loadCommercialEntries}
          refresh={refresh}
          scope={selected.id}
          searchLabel="Find item or SKU"
          tenantId={tenantId}
          renderRow={(entry) => (
            <>
              <td><strong>{entry.sku_name}</strong><code>{entry.sku_code}</code></td>
              <td className="pricing-number">{selected.currency} {entry.unit_price}</td>
              <td>{entry.minimum_quantity}</td>
              <td>{entry.effective_from} → {entry.effective_to ?? 'No end date'}</td>
              <td>{entry.is_active ? 'Yes' : 'No'}</td>
              {selected.status === 'DRAFT' && options.can_edit ? <td><button className="secondary-button" type="button" onClick={() => edit(entry)}>Edit draft entry</button></td> : null}
            </>
          )}
        />
        {selected.status === 'DRAFT' && options.can_edit && modal === 'entry' && createPortal(<IntakeModal title={editId ? 'Edit draft price' : 'Add draft price'} busy={busy} onClose={() => setModal(null)}><form onSubmit={(event) => { event.preventDefault(); void execute(() => saveCommercialEntry(editId, { price_list: selected.id, sku, unit_price: price, minimum_quantity: minimum, effective_from: entryFrom, effective_to: entryTo || null, is_active: active, change_reason: reason, idempotency_key: key }, tenantId, csrfToken)); }}>
          <label className="business-field">Specific change reason<input required value={reason} onChange={(event) => setReason(event.target.value)} maxLength={1000} /></label>
          {error && <p role="alert" className="business-dialog-error">{error}</p>}
          <h3>{editId ? 'Edit draft entry' : 'Add draft price'}</h3><div className="stocktake-form-grid">
            <PricingSkuPicker
              tenantId={tenantId}
              value={sku}
              valueKey="id"
              {...(editingEntry ? { selectedLabel: `${editingEntry.sku_name} · ${editingEntry.sku_code}` } : {})}
              onChange={setSku}
            />
            <label className="business-field">Price in {selected.currency}<input required type="number" min="0.01" step="0.01" value={price} onChange={(event) => setPrice(event.target.value)} /></label>
            <label className="business-field">Minimum quantity<input required type="number" min="0.0001" step="0.0001" value={minimum} onChange={(event) => setMinimum(event.target.value)} /></label>
            <label className="business-field">Entry effective from<input required type="date" value={entryFrom} onChange={(event) => setEntryFrom(event.target.value)} /></label><label className="business-field">Entry effective to<input type="date" value={entryTo} onChange={(event) => setEntryTo(event.target.value)} /></label>
          </div><label><input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} /> Active draft entry</label>
          <button type="submit" disabled={!reason.trim()}>Save draft price</button><button type="button" onClick={resetEntry}>New entry</button>
        <button type="button" disabled={busy} onClick={() => setModal(null)}>Cancel</button></form></IntakeModal>, document.body)}
      </>}
      {options.can_edit && <button type="button" onClick={() => setModal('list')}>{selected && selected.status !== 'DRAFT' ? 'Clone into a new draft' : 'Create commercial list'}</button>}
      {options.can_edit && modal === 'list' && createPortal(<IntakeModal title={selected && selected.status !== 'DRAFT' ? 'Clone commercial list' : 'Create commercial list'} busy={busy} onClose={() => setModal(null)}><form onSubmit={create}>
        <label className="business-field">Specific change reason<input required value={reason} onChange={(event) => setReason(event.target.value)} maxLength={1000} /></label>
        {error && <p role="alert" className="business-dialog-error">{error}</p>}<h3>{selected && selected.status !== 'DRAFT' ? 'Clone into a new draft' : 'Create commercial draft (KES)'}</h3><div className="stocktake-form-grid">
        <label className="business-field">Unique list code<input required value={code} onChange={(event) => setCode(event.target.value)} maxLength={64} /></label><label className="business-field">List name<input required value={name} onChange={(event) => setName(event.target.value)} maxLength={255} /></label><label className="business-field">Confirmed list start date<input required type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
      </div><label><input type="checkbox" checked={isDefault} onChange={(event) => setDefault(event.target.checked)} /> Use as tenant default after approved publication</label><button type="submit" disabled={!reason.trim()}>{selected && selected.status !== 'DRAFT' ? 'Clone as unapproved draft' : 'Create unapproved draft'}</button><button type="button" disabled={busy} onClick={() => setModal(null)}>Cancel</button></form></IntakeModal>, document.body)}
      {!options.can_edit && !options.can_approve && !options.can_publish && <p>Read-only commercial pricing access.</p>}
    </fieldset>}
    <button type="button" disabled={busy} onClick={() => setRefresh((value) => value + 1)}>Refresh commercial prices</button>
  </article>;
  return onClose ? (
    <IntakeModal className="pricing-dialog commercial-pricing-dialog" title="Commercial price lists" busy={busy} onClose={onClose}>
      {content}
    </IntakeModal>
  ) : content;
}
