import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { downloadOpeningFileTemplate, loadInventoryLocations, runOpeningStockFile } from './api.js';
import type { HQInventoryLocationItem, OpeningStockResult } from './api.js';
import { downloadCsvRows, parseCsvForImport } from './bulkCsv.js';
import { IntakeModal } from './IntakeModal.js';
import { LocalSearchTable } from './SearchableList.js';
import { formatStockQuantity } from './stockQuantity.js';

const statuses: Record<string, string> = {
  STAGED: 'Price draft and quarantine', PRICE_REVIEW: 'Price draft', PENDING: 'Saved for follow-up',
  CORRECT: 'Correct the source row', ALREADY_STAGED: 'Already staged',
  READY: 'Eligible for release', BLOCKED: 'Release blocked', SKIPPED: 'Remains in quarantine',
};

export function OpeningStockFileDialog({ mode, csrfToken, tenantId, onClose, onApplied }: {
  readonly mode: 'upload' | 'release';
  readonly csrfToken: string;
  readonly tenantId: string;
  readonly onClose: () => void;
  readonly onApplied: () => void;
}) {
  const releasing = mode === 'release';
  const [locations, setLocations] = useState<readonly HQInventoryLocationItem[]>([]);
  const [branch, setBranch] = useState('');
  const [quarantine, setQuarantine] = useState('');
  const [destination, setDestination] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [result, setResult] = useState<OpeningStockResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    loadInventoryLocations(tenantId, controller.signal)
      .then((values) => {
        if (controller.signal.aborted) return;
        setLocations(values.filter((place) => place.status === 'ACTIVE'));
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load branch locations.');
      });
    return () => controller.abort();
  }, [tenantId]);

  const branchOptions = [...new Map(locations.map((place) => [place.branch, place.branch_name ?? place.branch]))];
  const quarantineOptions = locations.filter((place) => place.branch === branch && place.quarantine_capability);
  const saleableOptions = locations.filter((place) => place.branch === branch && ['STORE', 'PHARMACY', 'DISPENSARY'].includes(place.location_type) && !place.quarantine_capability && !place.returns_capability);
  const resetPreview = () => { setConfirmed(false); setSelected([]); setResult(null); };
  const download = async (source: 'blank' | 'pending' | 'starter') => {
    setBusy(true); setError('');
    try { await downloadOpeningFileTemplate(tenantId, source); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not download the template.'); }
    finally { setBusy(false); }
  };
  const run = async (event: FormEvent, apply: boolean) => {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      let upload: Readonly<Record<string, unknown>> = {};
      if (!releasing) {
        if (!file || file.size > 5 * 1024 * 1024) throw new Error('Choose a CSV file of up to 5 MB.');
        const parsed = parseCsvForImport(await file.text(), ['item_code', 'item_name', 'counted_on', 'counted_quantity']);
        if (parsed.error) throw new Error(parsed.error);
        if (parsed.rows.length > 5000) throw new Error('Use no more than 5,000 item or batch rows per CSV.');
        upload = {
          source_filename: file.name,
          rows: parsed.rows.map(({ line, values }) => ({ ...values, _source_row: line })),
        };
      }
      const saved = await runOpeningStockFile(mode, {
        ...upload, branch_id: branch, quarantine_location_id: quarantine, reason: reason.trim(),
        ...(releasing ? { destination_location_id: destination } : {}),
        ...(apply ? { preview_token: result?.preview_token } : {}),
        ...(releasing && apply ? { selected_ids: selected } : {}),
      }, csrfToken, tenantId);
      if (!apply) {
        setSelected([]);
        setConfirmed(false);
      }
      setResult(saved);
      if (!saved.dry_run) onApplied();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Opening stock could not be processed.');
      if (apply) resetPreview();
    } finally { setBusy(false); }
  };
  const hasInputs = Boolean(branch && quarantine && reason.trim() && (releasing ? destination : file));
  const canApply = Boolean(result?.dry_run && confirmed && (releasing ? selected.length : (result.staged ?? 0) + (result.pending ?? 0)));
  const exceptions = result?.items.filter((item) => item.issues.length) ?? [];

  return <IntakeModal title={releasing ? 'Review and release opening stock' : 'Upload items and verified opening stock'} busy={busy} onClose={onClose} className="opening-stock-dialog">
    {!releasing && <>
      <p>Use one CSV for the branch. Use a separate row for each medicine batch, repeating the item code. Enter the actual count, including a verified zero, in the selling unit. Leave unknown values blank. Dates use YYYY-MM-DD.</p>
      <p>The starter template includes the shared item list. Keep only the products you carry, up to 5,000 rows per upload. Use the pending template for items already entered. An exact national medicine code or a unique PPB registration number links a medicine to the national reference.</p>
      <div className="legacy-heading-actions">
        <button className="secondary-button" disabled={busy} type="button" onClick={() => void download('blank')}>Download blank template</button>
        <button className="secondary-button" disabled={busy} type="button" onClick={() => void download('pending')}>Download with pending items</button>
        <button className="secondary-button" disabled={busy} type="button" onClick={() => void download('starter')}>Download with starter items</button>
      </div>
    </>}
    {releasing && <p>Select the quarantine and saleable locations. Review the eligible items and their batch evidence before confirming the inspection. Items with outstanding approvals remain in quarantine.</p>}
    <form onSubmit={(event) => void run(event, false)}>
      <fieldset className="business-fields" disabled={busy}>
        <label className="business-field"><span>Branch</span><select required value={branch} onChange={(event) => {
          setBranch(event.target.value); setQuarantine(''); setDestination(''); resetPreview();
        }}><option value="">Select branch</option>{branchOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label className="business-field"><span>Quarantine location</span><select required value={quarantine} onChange={(event) => {
          setQuarantine(event.target.value); resetPreview();
        }}><option value="">Select quarantine location</option>{quarantineOptions.map((place) => <option key={place.id} value={place.id}>{place.name}</option>)}</select></label>
        {releasing ? <label className="business-field intake-wide"><span>Saleable location</span><select required value={destination} onChange={(event) => {
          setDestination(event.target.value); resetPreview();
        }}><option value="">Select saleable location</option>{saleableOptions.map((place) => <option key={place.id} value={place.id}>{place.name}</option>)}</select></label>
          : <label className="business-field intake-wide"><span>Opening-stock CSV</span><input required accept=".csv,text/csv" type="file" onChange={(event) => {
            setFile(event.target.files?.[0] ?? null); resetPreview();
          }} /></label>}
        <label className="business-field intake-wide"><span>{releasing ? 'Quality inspection evidence' : 'Source and verification note'}</span>
          <textarea value={reason} required maxLength={2000} rows={2} onChange={(event) => {
            setReason(event.target.value); resetPreview();
          }} />
        </label>
      </fieldset>
      {error && <p role="alert" className="legacy-error">{error}</p>}
      {result && <section aria-label="Opening stock results">
        <p role="status">{releasing
          ? `${result.ready} item(s) ${result.dry_run ? 'eligible for release' : 'released'}.`
          : `${result.staged} ${result.dry_run ? 'ready to stage' : 'staged'}, ${result.pending} pending, ${result.corrections} need source correction.`}
          {result.replayed ? ' This file was already applied.' : ''}
        </p>
        {!releasing && !result.dry_run && Boolean(result.staged) && <p>Review and publish the price draft in <a href="#pricing">Pricing</a>. A different authorized operator can then release the physical stock.</p>}
        {exceptions.length > 0 && <button className="secondary-button" type="button" onClick={() => downloadCsvRows('tibatrace-opening-stock-exceptions.csv', [
          ['row', 'item_code', 'status', 'follow_up'],
          ...exceptions.map((row) => [String(row.row ?? ''), /^[\s]*[=+@-]/.test(row.code) ? `'${row.code}` : row.code,
            statuses[row.status] ?? row.status, row.issues.join(' · ')]),
        ])}>Download exceptions CSV</button>}
        {releasing && result.dry_run && Boolean(result.ready) && <button type="button" className="secondary-button" disabled={busy}
          onClick={() => setSelected(result.items.flatMap((row) => row.status === 'READY' && row.id ? [row.id] : []))}>Select all inspected items</button>}
        {releasing && result.dry_run ? <p className="pricing-dialog-context" role="status">{selected.length} items selected for release</p> : null}
        <LocalSearchTable
          columns={['Item', 'Outcome', releasing ? 'Stock and batch evidence' : 'Details to follow up']}
          rows={result.items} label="Opening stock results" empty="No opening stock results."
          rowKey={(row) => `${row.code}-${row.id ?? row.row ?? 'item'}`}
          searchText={(row) => [row.code, row.name, row.row, statuses[row.status] ?? row.status, row.national_medicine_code,
            ...row.issues, ...(row.batches ?? []).map((batch) => batch.batch_number)].join(' ')}
          renderRow={(row) => <>
            <td>
              {releasing && result.dry_run && row.status === 'READY' && row.id && <input type="checkbox"
                aria-label={`Select ${row.code} for release`} checked={selected.includes(row.id)} disabled={busy}
                onChange={(event) => {
                  const id = row.id!;
                  setSelected(event.target.checked ? [...selected, id] : selected.filter((value) => value !== id));
                }} />}
              {row.row ? `Row ${row.row} · ` : ''}{row.code}{row.name && <small className="legacy-code">{row.name}</small>}
            </td>
            <td>{releasing && !result.dry_run && row.status === 'READY' ? 'Released' : statuses[row.status] ?? row.status}</td>
            <td>{releasing && <div>{formatStockQuantity(row.counted_quantity)} {row.sales_unit}{row.batches?.map((batch) =>
              <small className="legacy-code" key={batch.batch_number}>{batch.batch_number} · {formatStockQuantity(batch.quantity)} · expires {batch.expiry_date}</small>)}</div>}
              {row.national_medicine_code && <small className="legacy-code">National reference · {row.national_medicine_code}</small>}
              {row.issues.map((issue) => <small className="legacy-code" key={issue}>{issue}</small>)}
            </td>
          </>}
        />
      </section>}
      {result?.dry_run && <label className="opening-file-confirm">
        <input type="checkbox" disabled={busy} checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
        <span>{releasing ? 'I inspected the selected stock and verified its quantities, batches and destination.'
          : 'I verified the supplied values against the source, including the selling packs, prices, actual counts and any exact SKU matches.'}</span>
      </label>}
      <footer className="item-upload-actions">
        <button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Close</button>
        <button type="submit" className="secondary-button" disabled={busy || !hasInputs}>Preview</button>
        <button type="button" className="primary-button" disabled={busy || !canApply} onClick={(event) => {
          const form = event.currentTarget.form;
          if (form?.reportValidity()) void run(event, true);
        }}>{releasing ? 'Release eligible stock' : 'Save and stage verified items'}</button>
      </footer>
    </form>
  </IntakeModal>;
}
