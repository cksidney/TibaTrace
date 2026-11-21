import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { IntakeModal } from './IntakeModal.js';
import { inventoryCommand } from './api.js';
import { parseCsvForImport } from './bulkCsv.js';

const OPENING_COUNT_FIELDS = ['counted_quantity', 'counted_on', 'batch_number', 'expiry_date', 'notes'] as const;
const STOCKTAKE_COUNT_FIELDS = ['counted_quantity', 'reason'] as const;
const MAX_COUNT_ROWS = 5000;

export function CountSheetUpload({ path, opening = false, csrfToken, tenantId, onClose, onSaved }: {
  readonly path: string; readonly opening?: boolean; readonly csrfToken: string; readonly tenantId: string;
  readonly onClose: () => void; readonly onSaved: () => void;
}) {
  const [rows, setRows] = useState<readonly Readonly<Record<string, string>>[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(false);
  const [result, setResult] = useState('');
  const [observationTime, setObservationTime] = useState('');
  const version = useRef(0);
  const hasObservationTime = opening || Number.isFinite(Date.parse(observationTime));
  const run = async (dryRun: boolean) => {
    if (busy || !rows.length || !hasObservationTime || !dryRun && !preview) return;
    setBusy(true); setError('');
    try {
      const observation = opening ? {} : { observed_at: new Date(observationTime).toISOString() };
      const response = await inventoryCommand<{ items?: number; new_counts?: number; existing_counts?: number }>(path, { rows, dry_run: dryRun, ...observation }, csrfToken, tenantId);
      setPreview(dryRun); setResult(`${rows.length} rows validated${response.items ? ` for ${response.items} items` : ''}. ${response.existing_counts ? `${response.existing_counts} unchanged counts recognised.` : ''}`);
      if (!dryRun) onSaved();
    } catch (cause) { setPreview(false); setError(cause instanceof Error ? cause.message : 'The count sheet could not be processed.'); }
    finally { setBusy(false); }
  };
  return createPortal(<IntakeModal title={opening ? 'Upload opening stock count' : 'Upload stocktake count sheet'} busy={busy} onClose={onClose}>
    <p className="panel-note">Use the downloaded CSV and keep its IDs unchanged. Enter observed quantities, including explicit zeroes. Leave uncounted rows blank. Upload up to 5,000 completed rows at a time. {opening ? 'Keep all batches of an item in the same upload.' : 'Use one row per location, SKU and batch. Change existing observations through an audited recount.'}</p>
    <label className="business-field">Completed CSV<input type="file" accept=".csv,text/csv" disabled={busy} onChange={(event) => {
      const file = event.target.files?.[0]; const readVersion = ++version.current;
      setRows([]); setPreview(false); setResult(''); setError('');
      if (!file) return;
      if (!file.name.toLowerCase().endsWith('.csv') || file.size > 5 * 1024 * 1024) { setError('Choose a CSV file no larger than 5 MB.'); return; }
      setBusy(true);
      void file.text().then((content) => {
        if (readVersion !== version.current) return;
        const parsed = parseCsvForImport(content, opening ? ['item_id', 'expected_updated_at', 'counted_quantity', 'counted_on'] : ['session_id', 'location_id', 'sku_id', 'batch_id', 'counted_quantity']);
        if (parsed.error) { setError(parsed.error); return; }
        const countFields = opening ? OPENING_COUNT_FIELDS : STOCKTAKE_COUNT_FIELDS;
        const completed = parsed.rows.filter(({ values }) => countFields.some((field) => values[field]));
        if (!completed.length || completed.length > MAX_COUNT_ROWS) { setError('Enter between 1 and 5,000 completed count rows.'); return; }
        setRows(completed.map(({ line, values }) => ({ ...values, _source_row: String(line) })));
      }).catch(() => setError('The CSV could not be read.')).finally(() => setBusy(false));
    }} /></label>
    {!opening && <label className="business-field">
      Earliest physical observation (local time)
      <input type="datetime-local" step="1" value={observationTime} disabled={busy} onChange={(event) => {
        setObservationTime(event.target.value); setPreview(false); setResult(''); setError('');
      }} />
      <small>Use the time when counting began for these rows. Recount any item that moved after that time and upload it separately.</small>
    </label>}
    {rows.length > 0 && <p>{rows.length} rows ready for validation.</p>}
    {result && <p role="status">{result}</p>}{error && <p className="business-dialog-error" role="alert">{error}</p>}
    <footer><button className="secondary-button" type="button" disabled={busy} onClick={onClose}>Close</button><button className="secondary-button" type="button" disabled={busy || !rows.length || !hasObservationTime} onClick={() => void run(true)}>Validate counts</button><button className="primary-button" type="button" disabled={busy || !preview} onClick={() => void run(false)}>{busy ? 'Working…' : 'Save validated counts'}</button></footer>
  </IntakeModal>, document.body);
}
