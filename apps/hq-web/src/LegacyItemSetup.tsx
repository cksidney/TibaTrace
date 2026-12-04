import { IntakeModal } from './IntakeModal.js';
import { ListPagination } from './SearchableList.js';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { WORKSPACE_PAGE_SIZE, addTenantSetupItem, confirmPreviousOpeningCount, downloadOpeningStocktakeTemplate, downloadStarterItemCatalogue, downloadTenantItemCatalogue, loadGovernmentCatalogue, loadInventoryLocations, loadLegacySetup, saveLegacySetupDisplayName, saveLegacySetupReview, setTenantItemCatalogueLock } from './api.js';
import type { GovernmentCatalogueMedicine } from './api.js';
import type { LegacySetupItem, LegacySetupPage, LegacySetupReview } from './api.js';
import './legacyItemSetup.css';
import { LegacySetupCompletion } from './LegacySetupCompletion.js';
import { CountSheetUpload } from './CountSheetUpload.js';
import { TenantItemUploadDialog } from './TenantItemUploadDialog.js';
import { OpeningStockFileDialog } from './OpeningStockFileDialog.js';
import { formatStockQuantity } from './stockQuantity.js';
import { Icon } from './icons.js';
import { NationalMedicineDetails, NationalMedicineIdentifiers, useNationalMedicineDetails } from './NationalMedicineDetails.js';

const labels: Record<string, string> = { AWAITING_MANAGER: 'Awaiting manager', IN_PROGRESS: 'In progress', DETAILS_COMPLETE: 'Details complete', EXCLUDED: 'Excluded' };
const setupColumns = ['Item / source code', 'Selling unit', 'Opening quantity', 'Cost / selling price (KES)', 'Setup status', 'Action'];

export function LegacyItemSetup({ csrfToken, tenantId = '', catalogueRevision = 0, compact = false, onCreateMedicineSku }: {
  readonly csrfToken: string; readonly tenantId?: string;
  readonly catalogueRevision?: number;
  readonly compact?: boolean;
  readonly onCreateMedicineSku?: (item: LegacySetupItem) => void;
}) {
  const [data, setData] = useState<LegacySetupPage | null>(null);
  const [view, setView] = useState<'items' | 'opening'>(compact ? 'items' : 'opening');
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [stock, setStock] = useState('');
  const [sort, setSort] = useState('');
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [selected, setSelected] = useState<LegacySetupItem | null>(null);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [completionItem, setCompletionItem] = useState<LegacySetupItem | null>(null);
  const [countUploadOpen, setCountUploadOpen] = useState(false);
  const [confirmCountOpen, setConfirmCountOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [openingFileMode, setOpeningFileMode] = useState<'upload' | 'release' | null>(null);
  const [importId, setImportId] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [downloadingStarter, setDownloadingStarter] = useState(false);
  const [downloadingItems, setDownloadingItems] = useState(false);
  const [catalogueAction, setCatalogueAction] = useState<'lock' | 'unlock' | null>(null);
  const [catalogueReason, setCatalogueReason] = useState('');
  const [catalogueBusy, setCatalogueBusy] = useState(false);
  const listContent = useRef<HTMLDivElement>(null);
  const catalogue = view === 'items';
  const effectiveSort = sort || (catalogue ? 'item_code' : '');

  useEffect(() => {
    if (selected) {
      const heading = document.getElementById('legacy-item-title');
      heading?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      heading?.focus({ preventScroll: true });
    }
  }, [selected]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const timer = window.setTimeout(() => {
      loadLegacySetup(query, stock, page, controller.signal, tenantId, compact ? WORKSPACE_PAGE_SIZE : undefined, effectiveSort).then((value) => {
        if (!controller.signal.aborted) setData(value);
      }).catch((err: unknown) => {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Could not load initial setup.');
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, stock, effectiveSort, page, refresh, tenantId, catalogueRevision, compact]);

  const downloadStocktake = async () => {
    if (downloading) return;
    setDownloading(true); setError('');
    try { await downloadOpeningStocktakeTemplate(tenantId, importId); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not download the stock-take sheet.'); }
    finally { setDownloading(false); }
  };

  const downloadStarter = async () => {
    if (downloadingStarter) return;
    setDownloadingStarter(true); setError('');
    try { await downloadStarterItemCatalogue(tenantId); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not download the starter item list.'); }
    finally { setDownloadingStarter(false); }
  };

  const downloadItems = async () => {
    setDownloadingItems(true); setError('');
    try { await downloadTenantItemCatalogue(tenantId, 'tenant'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not download the tenant item list.'); }
    finally { setDownloadingItems(false); }
  };

  const changeCatalogueLock = async (event: FormEvent) => {
    event.preventDefault();
    if (!catalogueAction || catalogueBusy || !catalogueReason.trim()) return;
    setCatalogueBusy(true); setError('');
    try {
      const action = catalogueAction;
      await setTenantItemCatalogueLock(action, catalogueReason, csrfToken, tenantId);
      setCatalogueAction(null); setCatalogueReason('');
      setRefresh((current) => current + 1);
      setNotice(action === 'lock'
        ? 'The item identity list is locked. Existing setup review and stocktake work can continue.'
        : 'The item list is unlocked. New item imports are now allowed.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The tenant item-list lock could not be changed.');
    } finally { setCatalogueBusy(false); }
  };

  const setupClassName = compact ? 'legacy-setup' : 'panel legacy-setup';
  if (!data && !error) return <article className={setupClassName}><p role="status">Loading initial item setup…</p></article>;
  const catalogueLocked = data?.catalogue_lock.is_locked ?? false;
  const overviewTools = <>
    <p className="legacy-explainer">Add one item or upload a list, then confirm prices and physical counts. Staging sends stock to quarantine for independent release.</p>
    <span className="status-badge status-warning">Setup only · not saleable stock</span>
    {data && data.summary.total > 0 ? <div className={`item-catalogue-lock ${catalogueLocked ? 'is-locked' : ''}`} role="status">
      <strong>{catalogueLocked ? `Item list locked · version ${data.catalogue_lock.version}` : 'Item list open for additions'}</strong>
      <span>{catalogueLocked
        ? `${data.catalogue_lock.item_count.toLocaleString()} source items are in the locked version. New imports and source discards are blocked; existing review, stocktake and governed activation continue.`
        : 'A catalogue manager can lock the current tenant list after reviewing its source items.'}</span>
    </div> : null}
    {data && data.summary.total > 0 ? <div className="item-onboarding-download">
      <div><strong>Opening stock-take sheet</strong><small>Includes all eligible items in the selected source, with counts left blank. Completed or excluded setup items are omitted.</small></div>
      <label><span>Item source</span><select value={importId} onChange={(event) => setImportId(event.target.value)} disabled={downloading}><option value="">All imported items</option>{data.imports?.map((batch) => <option key={batch.id} value={batch.id}>{batch.source_filename || batch.code} · {batch.source_date} · {batch.item_count} items</option>)}</select></label>
      <button className="secondary-button" type="button" disabled={!data.can_edit || downloading || loading} onClick={() => void downloadStocktake()}>{downloading ? 'Preparing sheet…' : 'Download stock-take sheet'}</button>
      <button className="secondary-button" type="button" disabled={!data.can_edit || loading} onClick={() => setCountUploadOpen(true)}>Upload completed count sheet</button>
      {data.can_edit && <button className="secondary-button" type="button" disabled={loading}
        onClick={() => setConfirmCountOpen(true)}>Confirm saved opening count</button>}
    </div> : null}
    {data && data.summary.total > 0 ? <div className="legacy-stats" aria-label="Initial setup progress">
      <div><strong>{data.summary.total}</strong><span>Imported items</span></div><div><strong>{data.summary.positive_stock}</strong><span>Positive source balances</span></div>
      <div><strong>{data.summary.negative_stock}</strong><span>Negative balances to recount</span></div><div><strong>{data.summary.details_complete}</strong><span>Details complete for catalogue review</span></div>
    </div> : null}
  </>;
  const changePage = (next: number) => {
    setPage(next);
    if (compact && listContent.current) listContent.current.scrollTop = 0;
  };
  const changeView = (next: 'items' | 'opening') => {
    setView(next);
    setStock('');
    setSort('');
    changePage(1);
  };

  return <article className={setupClassName} id="catalogue-initial-setup">
    <div className="legacy-setup-content" ref={listContent} tabIndex={compact ? 0 : undefined} role={compact ? 'region' : undefined} aria-label={compact ? 'Items and opening stock' : undefined}>
    <header className="legacy-heading">{!compact && <div><h2>Items &amp; opening stock</h2></div>}
      <nav className="segmented legacy-list-view" aria-label="Item list view">
        <button type="button" className={catalogue ? 'segmented-option is-active' : 'segmented-option'} aria-pressed={catalogue} onClick={() => changeView('items')}>Item catalogue</button>
        <button type="button" className={catalogue ? 'segmented-option' : 'segmented-option is-active'} aria-pressed={!catalogue} onClick={() => changeView('opening')}>Opening stock</button>
      </nav>
      <div className="legacy-heading-actions">
        <button className="primary-button" type="button" disabled={!data?.can_edit || loading || catalogueLocked} onClick={() => setAddOpen(true)}>Add item</button>
        {!catalogue && data?.can_stage_opening_file && <button className="secondary-button" type="button" disabled={loading}
          onClick={() => setOpeningFileMode('upload')}>Upload opening stock</button>}
        {!catalogue && data?.can_release_opening_file && <button className="secondary-button" type="button" disabled={loading}
          onClick={() => setOpeningFileMode('release')}>Release opening stock</button>}
        <button className="secondary-button" type="button" disabled={!data?.can_edit || downloadingStarter || loading}
          onClick={() => void downloadStarter()}>{downloadingStarter ? 'Preparing list…' : 'Download starter item list'}</button>
        {data?.can_lock_catalogue && data.summary.total > 0 ? <button className="secondary-button" type="button" disabled={loading}
          onClick={() => { setCatalogueAction(catalogueLocked ? 'unlock' : 'lock'); setCatalogueReason(''); }}>
          {catalogueLocked ? `Unlock list v${data.catalogue_lock.version}` : 'Lock item list'}
        </button> : null}
        <button className="secondary-button" type="button" disabled={!data?.can_edit || loading || catalogueLocked} onClick={() => setUploadOpen(true)}>Upload item list</button>
      </div></header>
    {!catalogue && (compact ? <details className="compact-opening-tools"><summary>Opening stock progress and count sheets</summary>{overviewTools}</details> : overviewTools)}
    {data && data.summary.total > 0 ? <div className="legacy-tools"><label>Find an item<input type="search" value={query} placeholder={catalogue ? 'Name, item code, barcode, eTCD or PPB' : 'Name, SKU or legacy code'} onChange={(e) => { setQuery(e.target.value); setPage(1); }} /></label>
      {!catalogue && <label>Show<select value={stock} onChange={(e) => { setStock(e.target.value); setPage(1); }}><option value="">All items</option><option value="needs_medicine_sku">Ready for medicine SKU</option><option value="positive">Positive source balances</option><option value="negative">Negative source balances</option></select></label>}
      <label>Sort by<select value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}><option value="">{catalogue ? 'Item No.' : 'Source balance'}</option><option value="recent">Recently updated</option></select></label>
      {catalogue ? <button type="button" className="secondary-button" disabled={downloadingItems || loading} onClick={() => void downloadItems()}><Icon name="docs" /> {downloadingItems ? 'Preparing list…' : 'Download item list'}</button>
        : <button type="button" className="secondary-button" disabled={loading} onClick={() => setRefresh((r) => r + 1)}>Refresh</button>}</div>
      : data ? <p className="item-onboarding-empty">No items to review yet.</p> : null}
    {error && <p role="alert" className="legacy-error">{error}</p>}{notice && <p role="status" className="legacy-notice">{notice}</p>}
    {!data?.can_edit && data && <p className="legacy-explainer">Read-only. A tenant administrator with inventory management access can complete these details.</p>}
    {catalogue && !!data?.results.length && data.catalogue_headings && <p className="tenant-item-list-hint">
      Scroll across for all {data.catalogue_headings.length} columns. Imported barcodes and medicine identifiers are reviewed during setup.
    </p>}
    {data && data.summary.total > 0 && (data.results.length ? catalogue && data.catalogue_headings ? (
      <div className="table-scroll tenant-item-list-scroll" tabIndex={0} role="region" aria-label="Item catalogue columns">
        <table className="tenant-item-list" aria-label="Tenant item catalogue" aria-busy={loading}>
          <thead><tr>{data.catalogue_headings.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead>
          <tbody>{data.results.map((item) => <tr key={item.id}>
            {data.catalogue_headings?.map((column, index) => {
              const value = item.catalogue_cells?.[index] || '—';
              return <td key={column}>{column === 'Item Description' && data.can_edit && !item.completion?.phase
                ? <button type="button" className="tenant-item-name-link" disabled={loading} onClick={() => { setSelected(item); setNotice(''); }}>{value}</button>
                : value}</td>;
            })}
          </tr>)}</tbody>
        </table>
      </div>
    ) : <table className="legacy-setup-table" role="table" aria-label="Opening stock items" aria-busy={loading}>
      <thead role="rowgroup"><tr role="row">{setupColumns.map((column) => <th key={column} role="columnheader" scope="col">{column}</th>)}</tr></thead>
      <tbody role="rowgroup">
      {data.results.map((item) => <tr key={item.id} role="row"><td role="cell" className="legacy-setup-name"><strong>{item.display_name ?? item.source_name}</strong>
        <small className="legacy-code">Item code {item.legacy_code || item.proposed_sku_code}{item.assigned_sku_code && !item.completion?.phase ? ` · Reserved SKU ${item.assigned_sku_code}` : ''}</small>
        {item.review.master_catalogue_code && <small className="legacy-code">National code {item.review.master_catalogue_code}</small>}</td>
        <td role="cell"><span className="legacy-setup-cell-label" aria-hidden="true">{setupColumns[1]}</span>{item.review.sales_unit || 'Unconfirmed'}</td>
        <td role="cell"><span className="legacy-setup-cell-label" aria-hidden="true">{setupColumns[2]}</span>{item.review.counted_quantity != null ? formatStockQuantity(item.review.counted_quantity) : 'Uncounted'}</td>
        <td role="cell"><span className="legacy-setup-cell-label" aria-hidden="true">{setupColumns[3]}</span>{item.review.confirmed_cost ?? '—'} / {item.review.confirmed_price ?? '—'}</td>
        <td role="cell">
          <span className="legacy-setup-cell-label" aria-hidden="true">{setupColumns[4]}</span>
          <span className="status-badge status-warning">{item.completion?.phase || labels[item.status] || item.status}</span>
          {item.completion?.sku_code && <small className="legacy-code">{item.completion.sku_code}</small>}
          {!item.completion?.phase && item.status === 'DETAILS_COMPLETE' && item.review.item_kind === 'MEDICINE' && !item.review.opening_sku_code && <small className="legacy-code">Selling-pack SKU needed</small>}
          {item.count_confirmation && !item.completion?.phase && <small className="legacy-code">Count from {item.count_confirmation.counted_on} confirmed</small>}
          {!item.completion?.phase && item.status === 'IN_PROGRESS' && item.missing_details.length > 0 && <details className="legacy-setup-issues">
            <summary tabIndex={0}>{item.missing_details.length} {item.missing_details.length === 1 ? 'detail' : 'details'} needed</summary>
            <ul className="legacy-code legacy-setup-blockers" aria-label="Still needed before staging">
              {item.missing_details.map((detail) => <li key={detail}>{detail}</li>)}
            </ul>
          </details>}
        </td>
        <td role="cell" className="legacy-setup-row-actions"><div className="legacy-setup-buttons">
          {!item.completion?.phase && <button type="button" className="secondary-button" disabled={!data.can_edit || loading} onClick={() => { setSelected(item); setNotice(''); }}>Complete details</button>}
          {((data.can_stage_opening_file && item.status === 'DETAILS_COMPLETE' && !item.completion?.phase) || (data.can_release_opening_file && item.completion?.phase === 'QUARANTINED')) && <button type="button" className="secondary-button" disabled={loading} onClick={() => { setSelected(null); setCompletionItem(item); }}>{item.completion?.phase === 'QUARANTINED' ? 'Independent release' : item.review.item_kind === 'MEDICINE' && !item.review.opening_sku_code ? 'Prepare SKU' : 'Stage opening setup'}</button>}
          </div>
          {item.completion?.price_version_id && <small className="legacy-code">Linked price version: {item.completion.price_version_id}. Review and publish in Pricing.</small>}
        </td></tr>)}
      </tbody>
    </table> : <p role="status">{loading ? 'Loading items…' : 'No items match this search.'}</p>)}
    </div>
    {data && data.summary.total > 0 && <nav className="legacy-pagination" aria-label={catalogue ? 'Item catalogue pages' : 'Opening stock pages'}>
      <span aria-live="polite">{data.count} matching items · Page {data.page} of {data.pages}{loading ? ' · Loading…' : ''}</span>
      <div><button type="button" className="secondary-button" disabled={loading || data.page <= 1} onClick={() => changePage(data.page - 1)}>Previous</button> <button type="button" className="secondary-button" disabled={loading || data.page >= data.pages} onClick={() => changePage(data.page + 1)}>Next</button></div>
    </nav>}
    {countUploadOpen && <CountSheetUpload opening path="/api/medicines/initial-setup/stocktake-upload/" csrfToken={csrfToken} tenantId={tenantId} onClose={() => setCountUploadOpen(false)} onSaved={() => { setCountUploadOpen(false); setRefresh((value) => value + 1); setNotice('Physical counts saved. Complete manager details, product mapping, prices and independent release next.'); }} />}
    {confirmCountOpen && createPortal(<ConfirmCountDialog csrfToken={csrfToken} tenantId={tenantId}
      onClose={() => setConfirmCountOpen(false)} onSaved={(message) => {
        setConfirmCountOpen(false); setNotice(message); setRefresh((value) => value + 1);
      }} />, document.body)}
    {openingFileMode && createPortal(<OpeningStockFileDialog mode={openingFileMode} csrfToken={csrfToken} tenantId={tenantId}
      onClose={() => setOpeningFileMode(null)} onApplied={() => setRefresh((value) => value + 1)} />, document.body)}
    {uploadOpen && createPortal(<TenantItemUploadDialog csrfToken={csrfToken} tenantId={tenantId} onClose={() => setUploadOpen(false)} onImported={(result) => {
      setImportId(result.import_id ?? ''); setQuery(''); setStock(''); setPage(1); setRefresh((current) => current + 1);
      setNotice(`${result.created} items imported; ${result.existing} existing items retained. Download the stock-take sheet for a current physical count.`);
    }} />, document.body)}
    {addOpen && createPortal(<AddItemDialog csrfToken={csrfToken} tenantId={tenantId} onClose={() => setAddOpen(false)} onSaved={(item) => {
      setAddOpen(false);
      setQuery(item.legacy_code); setStock(''); setPage(1); setRefresh((current) => current + 1);
      setNotice(`${item.display_name ?? item.source_name} added with item code ${item.proposed_sku_code}.`);
      if (!item.completion?.phase) setSelected(item);
    }} />, document.body)}
    {catalogueAction && createPortal(<IntakeModal title={catalogueAction === 'lock' ? 'Lock tenant item list' : 'Unlock tenant item list'} busy={catalogueBusy} onClose={() => setCatalogueAction(null)}>
      <form className="catalogue-lock-form" onSubmit={(event) => { void changeCatalogueLock(event); }}>
        <p>{catalogueAction === 'lock'
          ? 'This freezes the current imported item identities as an auditable version and blocks new source imports or discards. Manager review, current stocktake, pricing approval and governed activation remain available.'
          : 'Unlocking allows new item imports and source discards. Existing item source rows and completed setup evidence remain preserved.'}</p>
        <label className="business-field"><span>{catalogueAction === 'lock' ? 'Lock approval reason' : 'Unlock change reason'}</span>
          <textarea required maxLength={2000} rows={3} value={catalogueReason} onChange={(event) => setCatalogueReason(event.target.value)} /></label>
        <footer className="item-upload-actions"><button className="secondary-button" type="button" disabled={catalogueBusy} onClick={() => setCatalogueAction(null)}>Cancel</button>
          <button className="primary-button" type="submit" disabled={catalogueBusy || !catalogueReason.trim()}>{catalogueBusy ? 'Saving…' : catalogueAction === 'lock' ? 'Lock item list' : 'Unlock item list'}</button></footer>
      </form>
    </IntakeModal>, document.body)}
    {selected && createPortal(<ItemDetails key={selected.id} item={selected} csrfToken={csrfToken} tenantId={tenantId}
      onCancel={() => setSelected(null)} onRenamed={(item) => {
        setSelected(item);
        setData((current) => current && { ...current, results: current.results.map((row) => row.id === item.id ? item : row) });
      }} onSaved={(item) => {
      setSelected(null);
      if (item.status === 'DETAILS_COMPLETE' && data?.can_stage_opening_file) setCompletionItem(item);
      setNotice(`${item.display_name ?? item.source_name}: details saved. ${item.status === 'DETAILS_COMPLETE'
        ? 'Opening details are ready for staging.'
        : item.status === 'EXCLUDED' ? 'Item excluded from opening setup.' : 'See the item row for details still needed.'}`);
      setRefresh((r) => r + 1);
    }} />, document.body)}
    {completionItem && createPortal(<LegacySetupCompletion key={completionItem.id} item={completionItem} csrfToken={csrfToken} tenantId={tenantId}
      onClose={() => setCompletionItem(null)}
      onCreateMedicineSku={onCreateMedicineSku ? () => { setCompletionItem(null); onCreateMedicineSku(completionItem); } : undefined}
      onSaved={() => { setCompletionItem(null); setRefresh((current) => current + 1); setNotice('Opening stock step recorded. See the item’s status.'); }} />, document.body)}
  </article>;
}

function ConfirmCountDialog({ csrfToken, tenantId, onClose, onSaved }: {
  readonly csrfToken: string; readonly tenantId: string; readonly onClose: () => void;
  readonly onSaved: (message: string) => void;
}) {
  const [branches, setBranches] = useState<readonly [string, string][]>([]);
  const [branch, setBranch] = useState('');
  const [countedOn, setCountedOn] = useState('');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    loadInventoryLocations(tenantId, controller.signal).then((locations) => {
      if (controller.signal.aborted) return;
      const options = [...new Map(locations.filter((location) => location.status === 'ACTIVE')
        .map((location) => [location.branch, location.branch_name ?? location.branch])).entries()];
      setBranches(options);
      if (options.length === 1) setBranch(options[0]![0]);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Branches could not be loaded.');
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [tenantId]);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!branch || !countedOn || !reason.trim() || busy) return;
    setBusy(true); setError('');
    try {
      const result = await confirmPreviousOpeningCount({ branch_id: branch, counted_on: countedOn, reason: reason.trim() }, csrfToken, tenantId);
      onSaved(`${result.confirmed} opening counts confirmed from ${result.counted_on}.${result.skipped ? ` ${result.skipped} need count or batch corrections.` : ''}`);
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'The opening counts could not be confirmed.');
    } finally { setBusy(false); }
  };
  return <IntakeModal title="Confirm saved opening count" busy={busy} onClose={onClose}>
    <form onSubmit={(event) => void submit(event)}><fieldset className="intake-fields" disabled={loading || busy}>
      <p className="legacy-explainer">Use the original count date. HQ checks that the date is eligible and that no physical stock movements are recorded since then.</p>
      <div className="legacy-fields">
        <label>Branch<select required value={branch} onChange={(event) => setBranch(event.target.value)}>
          <option value="">{loading ? 'Loading branches…' : 'Select branch'}</option>
          {branches.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        <label>Actual count date<input required type="date" value={countedOn} onChange={(event) => setCountedOn(event.target.value)} /></label>
      </div>
      <label className="legacy-notes">Verification note<textarea required maxLength={2000} rows={3} value={reason}
        placeholder="Who verified the count and when?" onChange={(event) => setReason(event.target.value)} /></label>
      <label className="legacy-exclude"><input required type="checkbox" />The saved quantities and batches still reflect the stock at this branch.</label>
      {error && <p className="legacy-error" role="alert">{error}</p>}
      <footer className="legacy-actions"><button className="secondary-button" type="button" onClick={onClose}>Cancel</button>
        <button className="primary-button" type="submit">{busy ? 'Checking stock…' : 'Confirm saved counts'}</button></footer>
    </fieldset></form>
  </IntakeModal>;
}

function AddItemDialog({ csrfToken, tenantId, onClose, onSaved }: {
  readonly csrfToken: string; readonly tenantId: string; readonly onClose: () => void;
  readonly onSaved: (item: LegacySetupItem) => void;
}) {
  const [requestId] = useState(() => crypto.randomUUID());
  const [kind, setKind] = useState('');
  const [etcdId, setEtcdId] = useState('');
  const [ppb, setPpb] = useState('');
  const [enteredName, setEnteredName] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const nationalDetails = useNationalMedicineDetails(tenantId, kind === 'MEDICINE' ? etcdId : '', ppb);
  const medicine = nationalDetails.medicine;
  const productName = medicine?.brand_name || medicine?.generic_name || '';
  const suggestedName = medicine ? [productName, medicine.strength, medicine.dosage_form].filter(Boolean).join(' ') : '';
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (inFlight.current) return;
    const values = new FormData(event.currentTarget);
    const value = (key: string) => String(values.get(key) ?? '').trim();
    inFlight.current = true; setBusy(true); setError('');
    try {
      onSaved(await addTenantSetupItem({
        request_id: requestId, name: value('name'), item_kind: kind, sales_unit: value('sales_unit'),
        pack_description: value('pack_description'), barcode: value('barcode'),
        ppb_registration_number: kind === 'MEDICINE' ? ppb.trim() : '',
        ...(kind === 'MEDICINE' && etcdId.trim() ? { master_catalogue_code: etcdId.trim() } : {}),
      }, csrfToken, tenantId));
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'The item could not be added.');
    } finally { inFlight.current = false; setBusy(false); }
  };
  return <IntakeModal title="Add item" busy={busy} onClose={onClose} className="add-item-dialog">
    <form className="add-item-form" onSubmit={(event) => void submit(event)}>
      <div className="add-item-body">
        <fieldset className="intake-fields add-item-fields" disabled={busy}>
          <label className="business-field">
            <span>Item type</span>
            <span className="add-item-select">
              <select name="item_kind" value={kind} required onChange={(event) => setKind(event.target.value)}>
                <option value="">Select item type</option>
                <option value="MEDICINE">Medicine</option>
                <option value="SUPPLY">Supply / merchandise</option>
                <option value="SERVICE">Service</option>
              </select>
              <Icon name="chevron" />
            </span>
          </label>
          {kind === 'MEDICINE' && <>
            <NationalMedicineIdentifiers etcdId={etcdId} ppb={ppb} onEtcdChange={setEtcdId} onPpbChange={setPpb} />
            <NationalMedicineDetails {...nationalDetails} />
          </>}
          <label className="business-field">
            <span>Item name</span>
            <input name="name" placeholder="e.g. Paracetamol 500 mg" maxLength={255} autoComplete="off" required
              value={enteredName || (suggestedName.length <= 255 ? suggestedName : productName)} onChange={(event) => setEnteredName(event.target.value)} />
          </label>
          <label className="business-field">
            <span>Selling unit</span>
            <input name="sales_unit" placeholder="e.g. tablet, bottle, box" maxLength={50} required />
          </label>
          <label className="business-field">
            <span>Selling pack</span>
            <input name="pack_description" placeholder="e.g. bottle of 60 ml" maxLength={255} required />
          </label>
          {kind !== 'SERVICE' && <label className="business-field">
            <span>Pack barcode <small>Optional</small></span>
            <input name="barcode" placeholder="Enter pack barcode" maxLength={100} autoComplete="off" />
          </label>}
        </fieldset>
        <p className="add-item-next"><Icon name="inventory" />
          <span>TibaTrace assigns the item code. {kind === 'SERVICE' ? 'Pricing comes next.' : 'Prices and opening stock come next.'}</span>
        </p>
      </div>
      <footer className="add-item-footer">
        {error && <p className="business-dialog-error" role="alert">{error}</p>}
        <div className="add-item-actions">
          <button type="button" className="secondary-button" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Adding…' : 'Add and continue'}{!busy && <Icon name="arrow" />}</button>
        </div>
      </footer>
    </form>
  </IntakeModal>;
}

function sourceValue(item: LegacySetupItem, field: string, fallback: string): string {
  const uploaded = item.source_product.upload_canonical;
  return uploaded && uploaded[field] == null ? 'Not supplied' : fallback;
}

function ItemDetails({ item, csrfToken, tenantId, onCancel, onRenamed, onSaved }: {
  readonly item: LegacySetupItem;
  readonly csrfToken: string;
  readonly tenantId: string;
  readonly onCancel: () => void;
  readonly onRenamed: (item: LegacySetupItem) => void;
  readonly onSaved: (item: LegacySetupItem) => void;
}) {
  const [review, setReview] = useState<LegacySetupReview>(() => {
    const source = item.source_product.upload_canonical;
    const sourceCode = source?.item_code ?? item.legacy_code;
    const sourceBarcode = source?.barcode ?? '';
    const confirmedBarcodeCandidate = sourceBarcode && sourceCode
      && sourceBarcode.trim().toLowerCase() === sourceCode.trim().toLowerCase() ? '' : sourceBarcode;
    const existing = source ? { item_kind: source.item_kind ?? '', sales_unit: item.source_uom,
      pack_description: source.pack_description ?? '', tax_category: source.tax_category ?? '',
      barcode: confirmedBarcodeCandidate, master_catalogue_code: source.master_catalogue_code ?? '',
      ppb_registration_number: source.ppb_registration_number ?? '', ...item.review } : item.review;
    return { ...existing,
      ...(existing.counted_quantity != null ? { counted_quantity: formatStockQuantity(existing.counted_quantity) } : {}),
      ...(existing.batches ? { batches: existing.batches.map((batch) => ({ ...batch, quantity: formatStockQuantity(batch.quantity) })) } : {}),
    };
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const savedName = item.display_name ?? item.source_name;
  const [name, setName] = useState(savedName);
  const [nameNotice, setNameNotice] = useState('');
  const [nameError, setNameError] = useState('');
  const canLookup = !review.item_kind || review.item_kind === 'MEDICINE';
  const nationalDetails = useNationalMedicineDetails(tenantId, canLookup ? review.master_catalogue_code ?? '' : '', review.ppb_registration_number ?? '');
  const itemKind = review.item_kind || (nationalDetails.medicine ? 'MEDICINE' : '');
  const saveName = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || (name.trim() || item.source_name) === savedName) return;
    setBusy(true); setNameError(''); setNameNotice('');
    try {
      const saved = await saveLegacySetupDisplayName(item, name.trim(), csrfToken, tenantId);
      setName(saved.display_name ?? saved.source_name);
      onRenamed(saved);
      setNameNotice('Display name saved.');
    } catch (err) {
      setNameError(err instanceof Error ? err.message : 'Could not save the display name.');
    } finally {
      setBusy(false);
    }
  };
  const edit = (key: keyof LegacySetupReview, value: string) => setReview((r) => ({ ...r, [key]: value }));
  const batches = review.batches ?? [];
  const save = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    const payload = { ...review, ...(itemKind ? { item_kind: itemKind } : {}), confirmed_price: review.confirmed_price || null, confirmed_cost: review.confirmed_cost || null,
      counted_quantity: review.counted_quantity || null, counted_on: review.counted_on || null };
    try { onSaved(await saveLegacySetupReview(item, payload, csrfToken, tenantId)); }
    catch (err: unknown) { setError(err instanceof Error ? err.message : 'Could not save details.'); }
    finally { setBusy(false); }
  };
  return <IntakeModal title={`Complete item details — ${savedName}`} busy={busy} onClose={onCancel}><div className="legacy-detail">
    <div className="legacy-code" id="legacy-item-title" tabIndex={-1}>Item code {item.legacy_code || item.proposed_sku_code}{item.assigned_sku_code ? ` · Reserved SKU ${item.assigned_sku_code}` : ''}</div>
    <form aria-label="Item display name" className="legacy-rename" onSubmit={(event) => void saveName(event)}>
      <label>Display name<input maxLength={255} value={name} disabled={busy} onChange={(event) => {
        setName(event.target.value); setNameNotice(''); setNameError('');
      }} /><small>Imported name · {item.source_name}. Clear the field to restore it.</small></label>
      <button className="secondary-button" type="submit" disabled={busy || (name.trim() || item.source_name) === savedName}>Save display name</button>
      {nameNotice ? <p role="status">{nameNotice}</p> : null}
      {nameError ? <p role="alert" className="legacy-error">{nameError}</p> : null}
    </form>
    <p>Source: {item.source_product.filename || item.source_product.file || 'Product source'}{item.source_product.page ? ` · page ${item.source_product.page}` : ''}{item.source_product.source_row ? ` · row ${item.source_product.source_row}` : ''}{item.source_stock.page ? `; stock source page ${item.source_stock.page}` : ''}{item.source_date ? ` · ${item.source_date}` : ''}. Original values remain unchanged. The proposed item code is an internal reference, not a barcode.</p>
    {item.source_product.upload_canonical && item.source_product.format !== 'HQ_SINGLE_ITEM_V1' ? <p>Uploaded fields are shown as suggestions. Check them against the actual pack and sales unit before saving this review.</p> : null}
    {item.status !== 'EXCLUDED' && item.missing_details.length > 0 &&
      <section aria-label="Still needed before staging">
        <strong>Still needed before staging</strong>
        <ul className="legacy-issues">{item.missing_details.map((detail) => <li key={detail}>{detail}</li>)}</ul>
      </section>}
    {item.source_issues.length > 0 && <details className="item-upload-help">
      <summary>Original import warnings</summary>
      <ul>{item.source_issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>
    </details>}
    <form aria-label="Setup details" onSubmit={(e) => { void save(e); }}><fieldset disabled={busy}><p><button type="button" className="secondary-button" disabled={sourceValue(item, 'selling_price', item.source_price) === 'Not supplied' && sourceValue(item, 'cost_price', item.source_cost) === 'Not supplied'} onClick={() => setReview((r) => ({ ...r,
      ...(sourceValue(item, 'selling_price', item.source_price) !== 'Not supplied' ? { confirmed_price: item.source_price } : {}),
      ...(sourceValue(item, 'cost_price', item.source_cost) !== 'Not supplied' ? { confirmed_cost: item.source_cost } : {}),
    }))}>Confirm source cost and price</button> Only use supplied values after confirming the sales unit.</p><div className="legacy-fields">
      <label>Item type<select value={itemKind} onChange={(e) => edit('item_kind', e.target.value)}><option value="">Needs confirmation</option><option value="MEDICINE">Medicine</option><option value="SUPPLY">Supply / other merchandise</option><option value="SERVICE">Service</option></select></label>
      {canLookup && <>
        <NationalMedicineIdentifiers etcdId={review.master_catalogue_code ?? ''} ppb={review.ppb_registration_number ?? ''}
          onEtcdChange={(value) => edit('master_catalogue_code', value)} onPpbChange={(value) => edit('ppb_registration_number', value)} />
        <NationalMedicineDetails {...nationalDetails} />
      </>}
      <label>Confirmed sales unit<input value={review.sales_unit ?? ''} placeholder="e.g. tablet, strip, box, bottle" maxLength={80} onChange={(e) => edit('sales_unit', e.target.value)} /></label>
      <label>Pack description / unit conversion<input value={review.pack_description ?? ''} placeholder="e.g. box of 100 tablets, sold per tablet" maxLength={255} onChange={(e) => edit('pack_description', e.target.value)} /></label>
      <label>Confirmed selling price (KES per sales unit)<input type="number" min="0" step="0.0001" value={review.confirmed_price ?? ''} placeholder={`Source: ${sourceValue(item, 'selling_price', item.source_price)}`} onChange={(e) => edit('confirmed_price', e.target.value)} /></label>
      <label>Verified acquisition cost (KES per sales unit)<input type="number" min="0" step="0.0001" value={review.confirmed_cost ?? ''} placeholder={`Source: ${sourceValue(item, 'cost_price', item.source_cost)}`} onChange={(e) => edit('confirmed_cost', e.target.value)} /></label>
      <label>Tax treatment<select value={review.tax_category ?? ''} onChange={(e) => edit('tax_category', e.target.value)}><option value="">Needs confirmation</option><option value="STANDARD">Standard rated</option><option value="ZERO_RATED">Zero rated</option><option value="EXEMPT">Exempt</option></select></label>
      <label>Does the selling price include applicable tax?<select value={review.opening_tax_inclusive == null ? '' : String(review.opening_tax_inclusive)} onChange={(event) => {
        const value = event.target.value;
        setReview(({ opening_tax_inclusive: _, ...current }) => value ? { ...current, opening_tax_inclusive: value === 'true' } : current);
      }}><option value="">Needs confirmation</option><option value="true">Yes</option><option value="false">No</option></select></label>
      <label>Pack storage<select value={review.opening_storage ?? ''} onChange={(event) => {
        const value = event.target.value;
        setReview(({ opening_storage: _, ...current }) => value === 'AMBIENT' || value === 'COLD_CHAIN' ? { ...current, opening_storage: value } : current);
      }}><option value="">Confirm from the pack</option><option value="AMBIENT">Ambient</option><option value="COLD_CHAIN">Cold chain</option></select></label>
      <label>Current physical count (sales units)<input type="number" min="0" step="0.0001" value={review.counted_quantity ?? ''} placeholder="Enter today’s observed quantity" onChange={(e) => edit('counted_quantity', e.target.value)} onBlur={(e) => edit('counted_quantity', formatStockQuantity(e.currentTarget.value))} /></label>
      <label>Physical count date<input type="date" value={review.counted_on ?? ''} onChange={(e) => edit('counted_on', e.target.value)} /><small>Reconfirm the physical count on the day you stage opening setup.</small></label>
      <label>Actual manufacturer barcode (optional)<input value={review.barcode ?? ''} maxLength={100} onChange={(e) => edit('barcode', e.target.value)} /><small>Leave blank if none. Name and internal code lookup can be used after activation.</small></label>
    </div>{canLookup && !nationalDetails.medicine && <ReferenceSearch sourceName={savedName} candidates={item.national_candidates}
      onChoose={(code) => edit('master_catalogue_code', code)} />}<div className="legacy-batches"><h4>Actual opening-stock batches</h4><p>Split the physical count by batch. Quantities are in the confirmed sales unit. Do not copy a guessed batch number or expiry.</p>
      {batches.map((batch, index) => <div className="legacy-batch" key={index}>
        <label>Batch number<input required maxLength={120} value={batch.batch_number} onChange={(e) => setReview((r) => ({ ...r, batches: batches.map((b, i) => i === index ? { ...b, batch_number: e.target.value } : b) }))} /></label>
        <label>Expiry date<input required type="date" value={batch.expiry_date} onChange={(e) => setReview((r) => ({ ...r, batches: batches.map((b, i) => i === index ? { ...b, expiry_date: e.target.value } : b) }))} /></label>
        <label>Quantity<input required type="number" min="0.0001" step="0.0001" value={batch.quantity} onChange={(e) => {
          const quantity = e.currentTarget.value;
          setReview((r) => ({ ...r, batches: (r.batches ?? []).map((b, i) => i === index ? { ...b, quantity } : b) }));
        }} onBlur={() => setReview((r) => ({ ...r, batches: (r.batches ?? []).map((b, i) => i === index ? { ...b, quantity: formatStockQuantity(b.quantity) } : b) }))} /></label>
        <button type="button" className="secondary-button" aria-label={`Remove batch ${index + 1}`} onClick={() => setReview((r) => ({ ...r, batches: batches.filter((_, i) => i !== index) }))}>Remove</button></div>)}
      <button type="button" className="secondary-button" onClick={() => setReview((r) => ({ ...r, batches: [...batches, { batch_number: '', expiry_date: '', quantity: '' }] }))}>Add batch</button>
    </div><label className="legacy-notes">Manager notes<textarea rows={3} maxLength={4000} value={review.notes ?? ''} onChange={(e) => edit('notes', e.target.value)} /></label>
      <label className="legacy-exclude"><input type="checkbox" checked={review.excluded ?? false} onChange={(e) => setReview((r) => ({ ...r, excluded: e.target.checked }))} />Exclude from initial setup (source record retained)</label>
      {error && <p role="alert" className="legacy-error">{error}</p>}<footer className="legacy-actions"><button className="secondary-button" type="button" onClick={onCancel}>Cancel</button><button className="primary-button" type="submit">{busy ? 'Saving…' : 'Save setup details'}</button></footer>
    </fieldset></form></div></IntakeModal>;
}

function ReferenceSearch({ sourceName, candidates, onChoose }: {
  readonly sourceName: string;
  readonly candidates?: LegacySetupItem['national_candidates'];
  readonly onChoose: (code: string) => void;
}) {
  const [query, setQuery] = useState(sourceName.split(/\s+/)[0] ?? '');
  const [rows, setRows] = useState<readonly GovernmentCatalogueMedicine[] | null>(null);
  const [total, setTotal] = useState(0);
  const [referencePage, setReferencePage] = useState(1);
  const [appliedReferenceQuery, setAppliedReferenceQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const find = async (term = query, nextPage = 1) => {
    if (!term.trim() || busy) return;
    setBusy(true); setError('');
    try {
      const page = await loadGovernmentCatalogue({ query: term, page: nextPage, pageSize: WORKSPACE_PAGE_SIZE });
      setRows(page.results); setTotal(page.count); setReferencePage(page.page); setAppliedReferenceQuery(term);
    }
    catch (err: unknown) { setError(err instanceof Error ? err.message : 'Could not search the national catalogue.'); }
    finally { setBusy(false); }
  };
  const shown = rows ?? candidates ?? [];
  return <div className="legacy-reference"><h4>Find a national reference</h4><p>Compare the brand, strength, form and manufacturer against the actual pack before confirming a reference.</p>
    <div className="legacy-tools"><label>Reference search<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} /></label><button type="button" className="secondary-button" disabled={busy || !query.trim()} onClick={() => { void find(); }}>{busy ? 'Searching…' : 'Search references'}</button></div>
    {error && <p role="alert" className="legacy-error">{error}</p>}
    {rows ? <p>{total} reference candidate(s).</p>
      : shown.length > 0 && <h5>Suggested references</h5>}
    {shown.length > 0 && <div className="table-scroll pricing-entry-scroll"><table><thead><tr><th>Reference</th><th>Generic / brand</th><th>Strength / form</th><th>Manufacturer</th><th>Action</th></tr></thead><tbody>{shown.map((r) => <tr key={r.code}><td>{r.code}</td><td>{r.generic_name}<small className="legacy-code">{r.brand_name}</small></td><td>{r.strength} · {r.dosage_form}</td><td>{r.manufacturer_name || 'Not supplied'}</td><td><button type="button" className="secondary-button" onClick={() => onChoose(r.code)}>Set reference for review</button></td></tr>)}</tbody></table></div>}
    {rows && <ListPagination count={total} page={referencePage} onPage={(next) => void find(appliedReferenceQuery, next)} />}
  </div>;
}
